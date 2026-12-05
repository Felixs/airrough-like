// Balance lab runner: plays experiments with scripted players over many seeds and writes a report.
//   node scripts/balance.mjs [experiment ...|all] [--seeds 30] [--workers N] [--first-seed 1] [--out balance-report]
// Compiles src/sim (pure TypeScript) with the project's TypeScript into .balance/, then plays in worker threads.
// Experiments, players and targets: src/sim/lab/, explained in docs/balance-lab.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(root, '.balance');
const lab = () => createRequire(import.meta.url)(join(build, 'out', 'sim', 'lab', 'index.js'));

if (!isMainThread) {
  const { runTask } = lab();
  parentPort.on('message', (task) => {
    if (task === null) process.exit(0);
    parentPort.postMessage({ ...runTask(task), experiment: task.experiment });
  });
  parentPort.postMessage('ready');
} else {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    if (i < 0) return fallback;
    const value = args.splice(i, 2)[1];
    if (value === undefined || value.startsWith('--')) {
      console.error(`--${name} needs a value`);
      process.exit(2);
    }
    return value;
  };
  /** A whole-number flag of at least 1; anything else stops the run before it starts. */
  const count = (name, fallback) => {
    const value = Number(opt(name, fallback));
    if (!Number.isSafeInteger(value) || value < 1) {
      console.error(`--${name} needs a whole number of at least 1`);
      process.exit(2);
    }
    return value;
  };
  const seeds = count('seeds', 30);
  const firstSeed = count('first-seed', 1);
  // every core on CI; locally half of them, so the machine stays usable (e.g. a Raspberry Pi that serves other things)
  const cores = Math.max(1, availableParallelism());
  const workers = count('workers', process.env.CI ? cores : Math.max(1, Math.floor(cores / 2)));
  const out = resolve(root, opt('out', 'balance-report'));

  mkdirSync(build, { recursive: true });
  writeFileSync(
    join(build, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'CommonJS',
          strict: true,
          skipLibCheck: true,
          outDir: 'out',
          rootDir: '../src',
          types: [],
        },
        include: ['../src/sim/**/*.ts'],
        exclude: ['../src/sim/**/*.test.ts'],
      },
      null,
      2,
    ),
  );
  execFileSync(
    process.execPath,
    [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(build, 'tsconfig.json')],
    { stdio: 'inherit' },
  );
  writeFileSync(join(build, 'out', 'package.json'), '{ "type": "commonjs" }\n');

  const { EXPERIMENTS, tasksFor, summarize, markdown, html } = lab();
  // each experiment once (a repeated id would play its Runs twice under the same seed count)
  const ids = !args.length || args.includes('all') ? EXPERIMENTS.map((e) => e.id) : [...new Set(args)];
  const unknown = ids.filter((id) => !EXPERIMENTS.some((e) => e.id === id));
  if (unknown.length) {
    console.error(`Unknown experiment: ${unknown.join(', ')} (known: ${EXPERIMENTS.map((e) => e.id).join(', ')})`);
    process.exit(2);
  }
  const tasks = ids.flatMap((id) => tasksFor(id, seeds, firstSeed));
  if (!tasks.length) {
    console.error('Nothing to play.');
    process.exit(2);
  }
  console.log(`Balance lab: ${ids.join(', ')} · ${seeds} seeds · ${tasks.length} Runs on ${workers} workers`);

  const results = [];
  const started = Date.now();
  await new Promise((done) => {
    let next = 0;
    let running = 0;
    for (let w = 0; w < Math.min(workers, tasks.length); w++) {
      const worker = new Worker(fileURLToPath(import.meta.url));
      running++;
      const feed = () => worker.postMessage(next < tasks.length ? tasks[next++] : null);
      worker.on('message', (msg) => {
        if (msg !== 'ready') {
          results.push(msg);
          if (results.length % 10 === 0 || results.length === tasks.length) {
            const s = (Date.now() - started) / 1000;
            console.log(`  ${results.length}/${tasks.length} Runs · ${s.toFixed(0)} s`);
          }
        }
        feed();
      });
      worker.on('exit', () => --running === 0 && done());
      worker.on('error', (e) => {
        console.error(e);
        process.exitCode = 1;
      });
    }
  });

  // a worker that failed lost the Run it was playing: win rates over fewer seeds would mislead, so no report
  if (results.length !== tasks.length) {
    console.error(`Only ${results.length} of ${tasks.length} Runs finished: no report written.`);
    process.exit(1);
  }

  mkdirSync(out, { recursive: true });
  const sections = ids.map((id) => {
    const exp = EXPERIMENTS.find((e) => e.id === id);
    const mine = results.filter((r) => r.experiment === id);
    // keep the experiment's order of players and variants
    const order = (r) => exp.players.indexOf(r.player) * 100 + exp.variants.findIndex((v) => v.label === r.variant);
    const rows = summarize(mine).sort((a, b) => order(a) - order(b));
    return { exp, rows, seeds, results: mine };
  });
  const buildId = process.env.GITHUB_SHA?.slice(0, 7) ?? 'local';
  writeFileSync(
    join(out, 'index.html'),
    html(sections, { build: buildId, date: new Date().toISOString().slice(0, 16).replace('T', ' ') }),
  );
  const md = sections.map((s) => markdown(s.exp, s.rows, seeds)).join('\n\n');
  writeFileSync(join(out, 'summary.md'), `${md}\n`);
  writeFileSync(
    join(out, 'results.json'),
    JSON.stringify(
      sections.map((s) => ({ experiment: s.exp.id, rows: s.rows, runs: s.results })),
      null,
      1,
    ),
  );
  if (process.env.GITHUB_STEP_SUMMARY)
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, `# Balance lab\n\n${md}\n`, { flag: 'a' });
  console.log(`\n${md}\n\nReport: ${join(out, 'index.html')}`);
}
