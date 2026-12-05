# Working on Airport Auto Battler

- Domain language is in `CONTEXT.md` (a glossary only); decisions in `docs/adr/`, design notes in `docs/`.
- `docs/game-design.md` is the spec of the game as built.
- Game logic lives in `src/sim/` (pure TypeScript, unit-tested); `src/render/` and `src/ui/` only draw it.
  `src/main.ts` wires them together into the game's screens; the parts of that wiring with logic of their own
  (keyboard, Highlights, replays, the congestion overlay, booking a Day, Air Miles payouts and purchases) live in `src/app/` and are unit-tested too.

## Dependencies

`package-lock.json` pins every version, so all builds (local, CI, Pages, Screenshots, Balance lab, Docker) get the same
Babylon. Install with `npm ci`. Adding or upgrading a dependency (`npm install <pkg>`) updates the lockfile; commit
both files together.
Dependabot (`.github/dependabot.yml`) proposes updates; the Dependabot merge workflow merges minor, patch and Docker
digest updates once CI passes on them. Major versions, and new Docker image tags (Node stays on its LTS line, nginx on
stable), wait for review.

## Formatting and lint

Biome formats and lints `src/`, `scripts/` and the root TS/JSON files (`biome.json`); CI fails on any finding.
`npm ci` turns on a pre-commit hook (`.githooks/pre-commit`) that checks the staged files; `npm run format` fixes
them. A formatting-only commit goes into `.git-blame-ignore-revs` (merge such a PR with a merge commit, not a squash,
so the listed hash stays on main).

## Screenshots

The [Screenshots workflow](.github/workflows/screenshots.yml) is manual (Actions → Screenshots → Run workflow on a
branch); it regenerates `docs/screenshots/*.png` and commits them to that branch. Nothing waits on it. Keep it working:
if a screen is added, renamed or its flow changes, update `scripts/screenshots.mjs` and the gallery in
`docs/screenshots.md` in the same change. The README shows only the four main views (Live Day, Plan Mode, Build Mode,
Day report) under a prominent Play link; keep it that short.

## Balance

Tuning changes are checked with the balance lab (`docs/balance-lab.md`): `node scripts/balance.mjs <experiment>`
locally or the manual Balance lab workflow; it reports win rates of scripted players against the targets there.

## Tests

Locally, run the tests for the area you changed (plus a typecheck). CI runs the full suite on every PR; that run is the
gate before merging.

## Keep the design docs in step with the game

The docs are the game's portable spec: someone moving the game to another engine (e.g. Godot) should be able to
rebuild it from `docs/game-design.md`, `CONTEXT.md` and the tuning tables in `src/sim/` alone. So every change to
rules, numbers, flows or visuals updates the doc that describes it **in the same change**, in engine-neutral terms
(what happens and what the player sees, not how the TypeScript does it). New terms go into `CONTEXT.md`; a doc that a
change makes wrong is corrected, not appended to. Docs that are also in the claude.ai Project get the same update there.

## Deploying

Pages is the `pages` job of CI (`.github/workflows/ci.yml`): it deploys main once `check` has passed on it, only
for the newest commit on main. Keep `[skip ci]` out of every commit message:
a squash merge copies all branch commit messages into the merge commit, and `[skip ci]` there skips the deploy.
Commits pushed by a workflow (e.g. a screenshots run) start no workflows, so run CI on such a branch head by hand
(`gh api -X POST repos/Felixs/airrough-like/actions/workflows/ci.yml/dispatches -f ref=<branch>`).
