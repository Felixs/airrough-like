// fonts are bundled with the game (no request to a font service; works offline and on a LAN-only Pi)
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './style.css';
import { airportBounds } from './render/bounds';
import { AirportView } from './render/view';
import { advance, formatClock, isDayOver, MINUTES_PER_SECOND_AT_1X, stepFraction, type Speed } from './sim/clock';
import { buyUpgrade } from './sim/plan';
import {
  continueEndless,
  dayPlan,
  dayTwists,
  MAX_SEED,
  parseSeed,
  runInfo,
  runScore,
  rerollContracts,
  setBonusTwist,
  setPledge,
  signContract,
  skipContracts,
  startLiveDay,
  startRun,
  type RunState,
} from './sim/run';
import { randomAirportName } from './sim/airportNames';
import { createRandom } from './sim/random';
import { showContractOffer } from './ui/contracts';
import {
  acknowledgeAlert,
  daySettled,
  resolveFuel,
  finishDay,
  runTo,
  useAction,
  type Simulation,
} from './sim/simulation';
import { dayName, showScoreScreen } from './ui/dayEnd';
import { mountLiveDay } from './ui/liveDay';
import { applyTheme, showOptionsDialog } from './ui/options';
import { showPlanMode } from './ui/planMode';
import { mountTopBar } from './ui/topBar';
import { MusicPlayer } from './audio/music';
import { SfxPlayer } from './audio/sfx';
import { stepSounds } from './app/soundCues';
import {
  type Options,
  browserStore,
  clearRun,
  loadOptions,
  loadRun,
  reduceMotion,
  resetProgress,
  readMeta,
  saveOptions,
  saveRun,
  KEYS,
} from './sim/save';
import { emptyMeta } from './sim/meta';
import { showMainMenu } from './ui/mainMenu';
import { showDayReport } from './ui/dayReport';
import { showErrorReport, showNotice } from './ui/resume';
import { BUILD, copyText } from './ui/seed';
import { createLayout, TILE_SIZE, type Structure } from './sim/layout';
import { analyseDay, createTally, tallyStep, type DayTally, type ReplayWindow } from './sim/analysis';
import { createRecording, recordInput, recordStep, type DayInput } from './sim/replay';
import { mountLiveInsight } from './ui/liveInsight';
import { congestionCells } from './app/congestion';
import { HIGHLIGHT, HighlightDirector } from './app/highlights';
import { claimsKey, keyCommand, type KeyCommand } from './app/keys';
import { ReplayPlayer } from './app/replayPlayer';
import { buy, payRun, type ProgressChange } from './app/progress';
import { bookDay } from './app/endOfDay';
import { loadSeenTips, momentTip, saveSeenTips, TipQueue, TIPS, type TipId } from './app/tips';
import { mountTipCard } from './ui/tips';
import { stretchGoals, type StretchGoal } from './sim/stretch';
import type { FixIt } from './sim/fixIt';
import { dailyDate, dailySeed, loadDailyBests, recordDaily } from './app/daily';

// `?seed=123` makes every New Run use that seed (used for README screenshots and bug reports); read like a typed seed.
const fixedSeed = parseSeed(new URLSearchParams(location.search).get('seed'));
const newSeed = () => fixedSeed ?? 1 + Math.floor(Math.random() * MAX_SEED);
/** Every Run gets its own id, so a Run on a seed played before still pays its Air Miles. */
const newRunId = () => `${Date.now().toString(36)}-${Math.floor(Math.random() * 2 ** 32).toString(36)}`;

async function start(): Promise<void> {
  const appEl = document.querySelector<HTMLElement>('#app')!;
  const mapEl = document.querySelector<HTMLElement>('#map')!;
  // the airfield in 3D (Babylon.js), with a free camera
  const view = new AirportView(mapEl, 'live');

  const store = browserStore();
  // read (with any notice about it) when the Main Menu opens
  let meta = emptyMeta();
  let options = loadOptions(store);
  applyTheme(options);
  const music = new MusicPlayer();
  const applyMusic = () => {
    music.setVolume((options.musicVolume ?? 40) / 100);
    music.setChoice(options.music ?? 'random');
  };
  const sfx = new SfxPlayer();
  const applySfx = () => {
    sfx.setVolume((options.sfxVolume ?? 60) / 100);
    sfx.setVoice(options.atcVoice !== false);
  };
  applySfx();
  applyMusic();
  // browsers start audio only after a click or key press
  for (const type of ['pointerdown', 'keydown'] as const)
    window.addEventListener(type, () => {
      music.unlock();
      sfx.unlock();
    });
  document.addEventListener('visibilitychange', () => {
    music.setHidden(document.hidden && !options.runInBackground);
    sfx.setHidden(document.hidden);
  });
  // New Run name suggestions; with `?seed=` the same ones every time (screenshots)
  const nameRandom = createRandom(newSeed());
  let run: RunState = startRun(newSeed(), meta);
  let sim: Simulation = startLiveDay(run);
  let quota = dayPlan(run).quota;
  let stretch: StretchGoal[] = [];
  let ended = true; // the Run opens in Plan Mode
  // The Day is recorded as it plays: where aircraft waited (the report's "Where the Day went", the overlay, the
  // Highlights) and keyframes plus the Player's inputs (replays).
  let tally: DayTally = createTally(sim);
  /** The recording below is of the last Day in the Run's history (not after a reload, nor once a new Day starts). */
  let replayable = false;
  let recording = createRecording(sim);
  /** Applies a Player input to the Day, recorded so replays play it again. */
  const input = (apply: DayInput) => {
    sim = recordInput(recording, sim, apply);
  };

  // ---- first-time Tips (app/tips.ts): each shows once, ever, and never pauses the Day
  const tips = new TipQueue(loadSeenTips(store));
  const showNextTip = () => {
    if (!tips.next()) return;
    tipCard.show(TIPS[tips.current!]);
    saveSeenTips(store, tips.seenIds);
  };
  const tipCard = mountTipCard(
    () => {
      tips.dismiss();
      tipCard.show(null);
      showNextTip();
    },
    () => applyOptions({ ...options, tips: false }),
  );
  const tip = (id: TipId) => {
    if (options.tips === false) return;
    tips.trigger(id);
    showNextTip();
  };
  /** How many of the Day's Highlight moments have been looked at for Tips. */
  let tipMoments = 0;
  // the Build tab of Plan Mode
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-tab="build"]')) tip('build');
  });

  /** Shows the Run's layout (rebuilt only when it changed), framed to the whole airport. */
  const mountAirfield = () => {
    view.setLayout(run.layout);
    view.fit(airportBounds(run.layout));
  };
  mountAirfield();
  document.querySelector('#view-reset')!.addEventListener('click', () => view.resetCamera());

  let speed: Speed = 1;
  let lastRunning: Speed = 1; // what Space resumes to
  let speedReady = false;
  const topBar = mountTopBar(document.querySelector<HTMLElement>('#top-bar')!, speed, (s) => {
    speed = s;
    if (s !== 0) lastRunning = s;
    // Remember the last speed played at (not a pause, not Live), so the next Day starts at it.
    if (speedReady && (s === 1 || s === 2 || s === 4 || s === 8) && s !== options.defaultSpeed) {
      options = { ...options, defaultSpeed: s };
      saveOptions(store, options);
    }
  });
  speedReady = true;
  const dayLabel = document.querySelector<HTMLElement>('#day-name')!;
  const airportLabel = document.querySelector<HTMLElement>('#airport-name')!;
  const autoSlow = document.querySelector<HTMLInputElement>('#auto-slow')!;
  autoSlow.checked = options.autoSlow;
  autoSlow.addEventListener('change', () => {
    options = { ...options, autoSlow: autoSlow.checked };
    saveOptions(store, options);
  });
  const liveDay = mountLiveDay(appEl, {
    onAction(id, targetId) {
      if (ended) return;
      try {
        input((s) => useAction(s, id, targetId));
        liveDay.message('');
      } catch (e) {
        liveDay.message((e as Error).message);
      }
    },
    onFuelChoice(choice) {
      if (!ended) input((s) => resolveFuel(s, choice));
    },
    onAcknowledgeAlert() {
      if (!ended) input(acknowledgeAlert);
    },
  });

  // The first Day after loading the page waits until the airfield is prepared (shaders compiled behind the menus and
  // Plan Mode); usually it already is, otherwise a short card says so instead of a frozen first second.
  const beginDay = () => {
    if (view.warm) return startDay();
    const card = document.createElement('div');
    card.className = 'overlay loading';
    card.innerHTML =
      '<div class="card" role="status"><h2>Preparing the airfield…</h2><p class="lead">Getting every building and aircraft ready to draw.</p></div>';
    appEl.append(card);
    void view.whenWarm().then(() => {
      card.remove();
      startDay();
    });
  };
  const startDay = () => {
    sim = { ...startLiveDay(run), pauseOnEvents: options.eventPopups };
    tally = createTally(sim);
    replayable = false;
    recording = createRecording(sim);
    director.reset();
    tipMoments = 0;
    topBar.setSpeed(options.defaultSpeed);
    const plan = dayPlan(run);
    // a Quota Pledge is the Day's Quota to beat (stretch goals stay measured from the normal Quota)
    quota = run.pledge ?? plan.quota;
    stretch = stretchGoals(plan.quota, plan.demand, run.week).filter((g) => g.movements > quota);
    ended = false;
    const twists = dayTwists(run);
    airportLabel.textContent = run.airportName ?? '';
    dayLabel.textContent =
      dayName(run.week, run.weekday) + (run.endless ? ' · Endless' : '') + twists.map((t) => ` · ${t.name}`).join('');
    dayLabel.title = [...twists.map((t) => `${t.name}: ${t.description}`), runInfo(run, BUILD)].join('\n');
    mountAirfield();
    tip('liveDay');
  };
  /** Plan Mode (after any Airline Contract pick); with a Fix-it from the Day report, opened at that fix. */
  const openPlan = (fix?: FixIt) => {
    saveRun(store, run);
    // a won Week: pick an Airline Contract first
    if (run.contractOffer?.length) {
      showContractOffer(appEl, run, (index) => {
        run =
          index === 'reroll' ? rerollContracts(run) : index === null ? skipContracts(run) : signContract(run, index);
        saveRun(store, run);
        openPlan(fix); // after a reroll: the new offer
      });
      tip('contract');
      return;
    }
    dayLabel.textContent = dayName(run.week, run.weekday);
    mountAirfield();
    showPlanMode(
      appEl,
      run,
      {
        onBuy(id) {
          run = buyUpgrade(run, id);
          saveRun(store, run);
          return run;
        },
        onOpenOptions: () => openOptions(),
        // the last Day can be replayed while this page keeps its recording
        watch: () => (replayable ? startReplay : undefined),
        onBuilt(next) {
          run = next;
          saveRun(store, run);
          mountAirfield();
        },
        onBonusTwist(on) {
          run = setBonusTwist(run, on);
          saveRun(store, run);
          return run;
        },
        onPledge(pledge) {
          run = setPledge(run, pledge);
          saveRun(store, run);
          return run;
        },
        onStartDay: beginDay,
      },
      fix,
    );
    tip('plan');
  };
  /**
   * Pays the Run's Air Miles (again is harmless: a Run only ever tops up). Reads the saved progress first, so what
   * another tab earned or bought meanwhile isn't overwritten.
   */
  const takeProgress = (change: ProgressChange) => {
    meta = change.meta;
    if (change.problem) showNotice(appEl, change.problem);
    return meta;
  };
  const award = (r: RunState) => takeProgress(payRun(store, meta, r));
  // another tab saved progress (or cleared all storage, key null): take it over
  window.addEventListener('storage', (e) => {
    if (e.key !== KEYS.meta && e.key !== null) return;
    const r = readMeta(store);
    if (r.kind === 'ok') meta = r.meta;
    if (r.kind === 'none') meta = emptyMeta(); // Reset Progress there
  });
  const showScore = () => {
    award(run);
    const daily = run.daily ? recordDaily(store, run.daily, runScore(run)) : undefined;
    showScoreScreen(
      appEl,
      run,
      {
        onFinish() {
          clearRun(store);
          openMenu();
        },
        onEndless() {
          run = continueEndless(run);
          openPlan();
        },
      },
      daily,
    );
  };

  // Something broke: tell the Player, with the bug-report info to send along (once per message, so an error that
  // repeats every frame neither piles up notices nor keeps overwriting the clipboard).
  const reported = new Set<string>();
  const reportError = (message: string) => {
    if (reported.has(message)) return;
    reported.add(message);
    const info = runInfo(run, BUILD);
    // no click started this, so the browser may refuse the clipboard: then the notice stays with its own Copy button
    const report = `${info}\nError: ${message}`;
    void copyText(report, { quiet: true }).then((ok) =>
      ok
        ? showNotice(appEl, `Something went wrong: ${message}. Bug-report info (copied): ${info}`)
        : showErrorReport(appEl, `Something went wrong: ${message}. Bug-report info: ${info}`, () => copyText(report)),
    );
  };
  window.addEventListener('error', (e) => reportError(e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(String((e as PromiseRejectionEvent).reason)));

  const openMenu = () => {
    ended = true;
    const today = dailyDate(new Date());
    const saved = loadRun(store);
    if (saved.kind === 'discarded') showNotice(appEl, saved.reason);
    const progress = readMeta(store);
    if (progress.kind === 'ok') meta = progress.meta;
    if (progress.kind === 'newer' || progress.kind === 'discarded') showNotice(appEl, progress.reason);
    showMainMenu(
      appEl,
      {
        meta,
        saved: saved.kind === 'run' ? saved.run : null,
        options,
        suggestName: () => randomAirportName(nameRandom),
        daily: { date: today, best: loadDailyBests(store)[today] ?? null },
      },
      {
        onContinue() {
          if (saved.kind !== 'run') return;
          run = saved.run;
          if (run.status === 'won') showScore();
          else openPlan();
        },
        onNewRun(seed, airportName) {
          // the Run given up still pays what it earned
          if (saved.kind === 'run') award(saved.run);
          clearRun(store);
          run = { ...startRun(seed ?? newSeed(), meta, airportName), runId: newRunId() };
          openPlan();
        },
        onDailyRun(airportName) {
          if (saved.kind === 'run') award(saved.run);
          clearRun(store);
          // no Unlockables or Boosts: everyone plays the same Run
          run = { ...startRun(dailySeed(today), emptyMeta(), airportName), runId: newRunId(), daily: today };
          openPlan();
        },
        onBuy: (purchase) => takeProgress(buy(store, meta, purchase)),
        onOptions: (next) => applyOptions(next),
        onResetProgress() {
          resetProgress(store);
          meta = emptyMeta();
          openMenu();
        },
      },
    );
  };
  openMenu();

  // Reduce motion (Options, else the system setting), refreshed when the system setting changes
  let calmLights = reduceMotion(options);
  if (typeof matchMedia === 'function')
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener(
      'change',
      () => (calmLights = reduceMotion(options)),
    );

  /** Takes new Options from the Main Menu or the in-game dialog. */
  const applyOptions = (next: Options) => {
    options = next;
    saveOptions(store, options);
    autoSlow.checked = options.autoSlow;
    calmLights = reduceMotion(options);
    applyMusic();
    applySfx();
    if (options.tips === false) {
      tips.dismiss();
      tipCard.show(null);
    }
    if (!ended) {
      const pause = options.eventPopups;
      input((s) => ({ ...s, pauseOnEvents: pause }));
    }
  };
  /** The Options over the game (Plan Mode or a Live Day); a running Day pauses while it is open. */
  const openOptions = () => {
    if (document.querySelector('.options-dialog')) return;
    const before = speed;
    if (!ended) topBar.setSpeed(0);
    showOptionsDialog(document.body, options, applyOptions, () => {
      if (!ended && before !== 0) topBar.setSpeed(before);
    });
  };
  document.querySelector('#options-button')!.addEventListener('click', openOptions);
  // the ⚙ Options buttons on the Day report, the Score Screen and the Contract pick
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.corner[data-options]')) openOptions();
  });
  // the keyboard (see app/keys.ts)
  const runCommand = (c: KeyCommand) => {
    switch (c.kind) {
      case 'options':
        return openOptions();
      case 'resetCamera':
        return view.resetCamera();
      case 'togglePause':
        return topBar.setSpeed(speed === 0 ? lastRunning : 0);
      case 'speed':
        return topBar.setSpeed(c.speed);
      case 'fuel':
        return input((s) => resolveFuel(s, c.choice));
      case 'toggleReplay':
        return toggleReplay();
      case 'closeReplay':
        return closeReplay();
    }
  };
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    const command = keyCommand(
      {
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        inField: !!target.closest('input, select, textarea'),
        onButton: !!target.closest('button'),
      },
      {
        menuOpen: !!document.querySelector('.menu'),
        optionsOpen: !!document.querySelector('.options-dialog'),
        replaying: !!replays.current,
        dayRunning: !ended,
        fuelAlert: sim.pendingAlert?.kind === 'fuel',
      },
    );
    if (!command) return;
    if (claimsKey(command)) e.preventDefault();
    runCommand(command);
  });

  /** Runs the Day on by `realMs` of real time. */
  const play = (realMs: number) => {
    // Auto-slow: watch landings and takeoffs at 1×, rush through the quiet minutes.
    const moving = sim.flights.some((f) => f.phase === 'landing' || f.phase === 'takeoff');
    const highlight = !ended && speed !== 0 && director.active(performance.now());
    const effective: number = highlight
      ? director.slowSpeed(speed, MINUTES_PER_SECOND_AT_1X)
      : autoSlow.checked && moving && speed > 1
        ? 1
        : speed;
    document.querySelector('.speed')?.classList.toggle('slowed', effective !== speed);
    if (!ended) {
      sim = runTo(sim, advance(sim.clock, realMs, effective), (prev, next) => {
        tallyStep(tally, prev, next);
        recordStep(recording, next);
        const sounds = stepSounds(prev, next, quota, stretch);
        if (sounds.cues.length || sounds.lines.length) sfx.play(sounds.cues, sounds.lines);
      });
    }
    // Nothing left to happen today (last departure gone, the rest parked for the night): end the Day now.
    if (!ended && !sim.pendingAlert && daySettled(sim)) sim = finishDay(sim);
    if (!ended && isDayOver(sim.clock)) endLiveDay();
  };

  /**
   * Books the Day that just ended (also from the background timer, so a hidden tab keeps its result) and shows its
   * report. A lost Run pays its Air Miles before its save goes, so closing the tab on the report loses nothing.
   */
  const endLiveDay = () => {
    ended = true;
    // Every Day ends with its report; a lost or won Run goes on to the Score Screen.
    const next = (fix?: FixIt) => {
      if (run.status === 'lost' || run.status === 'won') showScore();
      else openPlan(fix);
    };
    // the Day's result (app/endOfDay.ts); only if it can't be booked at all back to the Main Menu
    const booked = bookDay(run, sim, () => analyseDay(tally, sim));
    for (const message of booked.errors) reportError(message);
    if (!booked.run) {
      openMenu();
      return;
    }
    run = booked.run;
    replayable = true;
    // saved at once, so a tab closed (or discarded by the browser) on the report keeps the Day
    if (run.status === 'lost') {
      award(run);
      clearRun(store);
    } else saveRun(store, run);
    try {
      director.endDay();
      showDayReport(appEl, run, next, startReplay);
      tip('report');
    } catch (e) {
      // without its report the game would stand still: say what broke and go on
      reportError((e as Error).message);
      next();
    }
  };

  // ---- Highlights: a fast Day slows down for a moment and the camera looks at what matters (app/highlights.ts)
  const director = new HighlightDirector(view);

  // ---- the congestion overlay: red where aircraft stand waiting, and over the Stands they wait for
  let overlayAt = -1;
  const showCongestion = (t: DayTally | null, minute: number) => {
    if (!view.congestion) return;
    if (!t || options.congestionOverlay === false) {
      if (overlayAt !== -2) view.congestion.clear();
      overlayAt = -2;
      return;
    }
    if (minute === overlayAt) return;
    overlayAt = minute;
    view.congestion.set(congestionCells(t, run.layout));
  };

  // ---- replays of the Day just played (from the Day report; app/replayPlayer.ts)
  const replays = new ReplayPlayer();
  const insight = mountLiveInsight(mapEl, {
    onReplayToggle: () => toggleReplay(),
    onReplaySpeed: (i) => replays.setSpeed(i),
    onReplayAgain() {
      const r = replays.current;
      if (r) startReplay(r.window, r.reopen);
    },
    onReplayClose: () => closeReplay(),
  });
  const startReplay = (w: ReplayWindow, reopen: () => void) => {
    const first = !replays.current;
    const r = replays.start(recording, w, reopen);
    // the airfield as it was that Day (Plan Mode may have built since)
    if (first) view.setLayout(r.cursor.sim.layout);
    document.body.classList.add('replaying');
    if (w.focus)
      view.flyTo({ x: w.focus.x * TILE_SIZE, y: w.focus.y * TILE_SIZE, radius: HIGHLIGHT.radius * 1.2 }, 900);
    else view.resetCamera();
  };
  const toggleReplay = () => {
    const r = replays.current;
    if (r && replays.finished) startReplay(r.window, r.reopen);
    else replays.togglePlaying();
  };
  const closeReplay = () => {
    const closed = replays.close();
    if (!closed) return;
    document.body.classList.remove('replaying');
    insight.showReplay(null);
    insight.showNow(null);
    showCongestion(null, -1);
    view.setLayout(run.layout);
    view.resetCamera();
    closed.reopen();
  };
  // A hidden tab gets no animation frames, so the Day stops; with "Keep running in the background" a timer runs it
  // on by the real time that passed (drawing catches up when the tab is shown again). Browsers fire a hidden tab's
  // timers as rarely as once a minute, so each tick catches up to two minutes, in 100 ms slices like animation frames
  // (so Auto-slow and Highlights are decided afresh as landings start and end).
  let lastBackground = performance.now();
  setInterval(() => {
    const now = performance.now();
    const elapsed = now - lastBackground;
    lastBackground = now;
    if (!document.hidden || !options.runInBackground) return;
    for (let left = Math.min(elapsed, 120_000); left > 0 && !ended; left -= 100) play(Math.min(left, 100));
  }, 1_000);
  let frames = 0;
  // `?debug` hands the view and the Run to scripts (the README screenshots aim the camera and fix the quality with it).
  // `showLayout(structures)` draws other structures in place of the Run's (only the picture: the Day plays on with the
  // Run's layout) until the next Day or Plan Mode, or `showLayout()`, which draws the Run's layout again.
  if (new URLSearchParams(location.search).has('debug')) {
    let drawn = 0;
    view.onFrame(() => drawn++);
    const showLayout = (structures?: readonly Structure[]) =>
      view.setLayout(structures ? createLayout(run.layout.width, run.layout.height, structures) : run.layout);
    Object.assign(window, {
      aab: { view, sim: () => sim, layout: () => run.layout, frames: () => drawn, showLayout, tally: () => tally },
    });
  }
  view.onFrame((ms) => {
    lastBackground = performance.now();
    play(Math.min(ms, 100));
    director.step(performance.now(), tally.moments, { running: !ended, speed, enabled: options.highlights !== false });
    if (!ended) for (const m of tally.moments.slice(tipMoments)) tip(momentTip(m.kind));
    tipMoments = tally.moments.length;
    replays.step(recording, Math.min(ms, 100));
    const replay = replays.current;
    view.aircraft.calm = calmLights;
    view.aircraft.highlight = liveDay.highlighted();
    // a replay draws the Day again as it was (without its Alerts); otherwise the Day itself
    const { sim: shown, fraction } = replays.shown() ?? { sim, fraction: stepFraction(sim.clock) };
    const darkness = view.setTime(ended && !replay ? null : shown.clock.minute);
    // Radar view: at 4× and 8× (outside a Highlight) moving aircraft become markers with trails; parked ones stay 3D
    const radar = !replay && !ended && speed >= 4 && !director.active(performance.now()) && options.radarView !== false;
    if (radar) {
      const parked = (f: (typeof shown.flights)[number]) => f.phase === 'onStand' || f.phase === 'inBay';
      view.aircraft.update(
        shown.flights.filter(parked),
        darkness,
        performance.now(),
        shown.clock.minute,
        fraction,
        view.cabinLight(),
      );
      view.radar?.update(
        shown.flights.filter((f) => f.position && !parked(f)),
        shown.clock.minute,
      );
    } else {
      view.radar?.hide();
      view.aircraft.update(shown.flights, darkness, performance.now(), shown.clock.minute, fraction, view.cabinLight());
    }
    // between Days the Day report and Plan Mode cover the map: keep its last picture instead of drawing, and build the
    // aircraft models a Day may need (and a spare aircraft of each), one every few frames, so none stutters on first sight
    view.paused = ended && !replay;
    if (ended && !replay && ++frames % 5 === 0) view.aircraft.prewarmStep();
    topBar.showClock(formatClock(shown.clock), !replay && isDayOver(sim.clock));
    liveDay.update(shown, quota, stretch);
    const live = replay ? replay.tally : ended ? null : tally;
    insight.showNow(live);
    showCongestion(live, shown.clock.minute);
    insight.showHighlight(!replay && !ended ? director.captionAt(performance.now()) : null);
    insight.showReplay(
      replay ? { window: replay.window, minute: replay.minute, playing: replay.playing, speed: replay.speed } : null,
    );
  });
}

void start();
