import './style.css';
import { airportBounds } from './render/bounds';
import { AirportView } from './render/view';
import { advance, formatClock, isDayOver, MINUTES_PER_SECOND_AT_1X, REAL_TIME, STEP_MINUTES, stepFraction, type Speed } from './sim/clock';
import { buyUpgrade } from './sim/plan';
import { continueEndless, dayPlan, dayTwists, endDay, runInfo, rerollContracts, setBonusTwist, signContract, skipContracts, startLiveDay, startRun, type RunState } from './sim/run';
import { showContractOffer } from './ui/contracts';
import { acknowledgeAlert, daySettled, resolveFuel, finishDay, runTo, useAction, type Simulation } from './sim/simulation';
import { dayName, showScoreScreen } from './ui/dayEnd';
import { mountLiveDay } from './ui/liveDay';
import { applyTheme, showOptionsDialog } from './ui/options';
import { showPlanMode } from './ui/planMode';
import { mountTopBar } from './ui/topBar';
import { MusicPlayer } from './audio/music';
import { type Options, browserStore, clearRun, loadMeta, loadOptions, loadRun, reduceMotion, resetProgress, saveMeta, saveOptions, saveRun } from './sim/save';
import { awardRun } from './sim/meta';
import { showMainMenu } from './ui/mainMenu';
import { showDayReport } from './ui/dayReport';
import { showNotice } from './ui/resume';
import { BUILD, copyText } from './ui/seed';
import { createLayout, TILE_SIZE, type Structure } from './sim/layout';
import { analyseDay, createTally, standsWaitingNow, tallyStep, type DayTally, type Moment, type ReplayWindow } from './sim/analysis';
import { advanceReplay, createRecording, recordInput, recordStep, replayAt, type DayInput, type ReplayCursor } from './sim/replay';
import { mountLiveInsight, REPLAY_SPEEDS } from './ui/liveInsight';
import type { CongestionCell } from './render/congestion';
import type { CameraState } from './render/view';

/** Highlights: how slow a fast Day plays for a moment (game minutes per real second), how long, and how often. */
const HIGHLIGHT = { minutesPerSecond: 1, ms: 2600, gapMs: 6000, captionMs: 1800, radius: 150, quietAfterDragMs: 4000 } as const;
const HIGHLIGHT_KINDS: ReadonlySet<Moment['kind']> = new Set(['crash', 'incident', 'taxiIncident', 'mayday', 'jam', 'stands', 'holding']);

// `?seed=123` makes every New Run use that seed (used for README screenshots and bug reports).
const fixedSeed = Number(new URLSearchParams(location.search).get('seed'));
const newSeed = () => (Number.isFinite(fixedSeed) && fixedSeed > 0 ? fixedSeed : Math.floor(Math.random() * 2 ** 31));

async function start(): Promise<void> {
  const appEl = document.querySelector<HTMLElement>('#app')!;
  const mapEl = document.querySelector<HTMLElement>('#map')!;
  // the airfield in 3D (Babylon.js), with a free camera
  const view = new AirportView(mapEl, 'live');

  const store = browserStore();
  let meta = loadMeta(store);
  let options = loadOptions(store);
  applyTheme(options);
  const music = new MusicPlayer();
  const applyMusic = () => {
    music.setVolume((options.musicVolume ?? 40) / 100);
    music.setChoice(options.music ?? 'random');
  };
  applyMusic();
  // browsers start audio only after a click or key press
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => music.unlock());
  document.addEventListener('visibilitychange', () => music.setHidden(document.hidden && !options.runInBackground));
  let run: RunState = startRun(newSeed(), meta);
  let sim: Simulation = startLiveDay(run);
  let quota = dayPlan(run).quota;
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
    card.innerHTML = '<div class="card" role="status"><h2>Preparing the airfield…</h2><p class="lead">Getting every building and aircraft ready to draw.</p></div>';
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
    director = { next: 0, until: 0, quietUntil: 0, saved: null, caption: null, captionUntil: 0 };
    topBar.setSpeed(options.defaultSpeed);
    quota = dayPlan(run).quota;
    ended = false;
    const twists = dayTwists(run);
    dayLabel.textContent = dayName(run.week, run.weekday) + (run.endless ? ' · Endless' : '') + twists.map((t) => ` · ${t.name}`).join('');
    dayLabel.title = [...twists.map((t) => `${t.name}: ${t.description}`), runInfo(run, BUILD)].join('\n');
    mountAirfield();
  };
  const openPlan = () => {
    saveRun(store, run);
    // a won Week: pick an Airline Contract first
    if (run.contractOffer?.length) {
      showContractOffer(appEl, run, (index) => {
        run = index === 'reroll' ? rerollContracts(run) : index === null ? skipContracts(run) : signContract(run, index);
        saveRun(store, run);
        openPlan(); // after a reroll: the new offer
      });
      return;
    }
    dayLabel.textContent = dayName(run.week, run.weekday);
    mountAirfield();
    showPlanMode(appEl, run, {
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
      onStartDay: beginDay,
    });
  };
  const showScore = () => {
    meta = awardRun(meta, run);
    saveMeta(store, meta);
    showScoreScreen(appEl, run, {
      onFinish() {
        clearRun(store);
        openMenu();
      },
      onEndless() {
        run = continueEndless(run);
        openPlan();
      },
    });
  };

  // Something broke: tell the Player, with the bug-report info to send along.
  const reportError = (message: string) => {
    const info = runInfo(run, BUILD);
    showNotice(appEl, `Something went wrong: ${message}. Bug-report info (copied): ${info}`);
    void copyText(`${info}\nError: ${message}`);
  };
  window.addEventListener('error', (e) => reportError(e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(String((e as PromiseRejectionEvent).reason)));

  const openMenu = () => {
    ended = true;
    const saved = loadRun(store);
    if (saved.kind === 'discarded') showNotice(appEl, saved.reason);
    showMainMenu(appEl, { meta, saved: saved.kind === 'run' ? saved.run : null, options }, {
      onContinue() {
        if (saved.kind !== 'run') return;
        run = saved.run;
        if (run.status === 'won') showScore();
        else openPlan();
      },
      onNewRun(seed) {
        clearRun(store);
        run = startRun(seed ?? newSeed(), meta);
        openPlan();
      },
      onMeta(next) {
        meta = next;
        saveMeta(store, meta);
      },
      onOptions: (next) => applyOptions(next),
      onResetProgress() {
        resetProgress(store);
        meta = loadMeta(store);
        openMenu();
      },
    });
  };
  openMenu();

  // Reduce motion (Options, else the system setting), refreshed when the system setting changes
  let calmLights = reduceMotion(options);
  if (typeof matchMedia === 'function') matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => (calmLights = reduceMotion(options)));

  /** Takes new Options from the Main Menu or the in-game dialog. */
  const applyOptions = (next: Options) => {
    options = next;
    saveOptions(store, options);
    autoSlow.checked = options.autoSlow;
    calmLights = reduceMotion(options);
    applyMusic();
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
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if ((e.key === 'o' || e.key === 'O') && !e.ctrlKey && !e.metaKey && !e.altKey && !['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)
      && !document.querySelector('.menu') && !document.querySelector('.options-dialog')) openOptions();
  });

  // Live Day keys: Space pause/resume, 1–5 Live / 1× / 2× / 4× / 8×, D / M answer a low-fuel decision, V resets the camera
  const SPEED_KEYS: Record<string, Speed> = { '1': REAL_TIME, '2': 1, '3': 2, '4': 4, '5': 8 };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea')) return;
    if (replay) {
      if (e.key === 'Escape') closeReplay();
      else if (e.key === ' ' && !target.closest('button')) {
        e.preventDefault();
        toggleReplay();
      } else if (e.key.toLowerCase() === 'v') view.resetCamera();
      return;
    }
    if (ended) return;
    const key = e.key.toLowerCase();
    if (sim.pendingAlert?.kind === 'fuel' && (key === 'd' || key === 'm')) {
      e.preventDefault();
      input((s) => resolveFuel(s, key === 'd' ? 'divert' : 'mayday'));
    } else if (e.key === ' ' && !target.closest('button')) {
      e.preventDefault();
      topBar.setSpeed(speed === 0 ? lastRunning : 0);
    } else if (SPEED_KEYS[e.key] !== undefined) {
      topBar.setSpeed(SPEED_KEYS[e.key]!);
    } else if (key === 'v') {
      view.resetCamera();
    }
  });

  /** Runs the Day on by `realMs` of real time. */
  const play = (realMs: number) => {
    // Auto-slow: watch landings and takeoffs at 1×, rush through the quiet minutes.
    const moving = sim.flights.some((f) => f.phase === 'landing' || f.phase === 'takeoff');
    const highlight = !ended && speed !== 0 && performance.now() < director.until;
    const effective: number = highlight ? Math.min(speed, HIGHLIGHT.minutesPerSecond / MINUTES_PER_SECOND_AT_1X) : autoSlow.checked && moving && speed > 1 ? 1 : speed;
    document.querySelector('.speed')?.classList.toggle('slowed', effective !== speed);
    if (!ended) {
      sim = runTo(sim, advance(sim.clock, realMs, effective), (prev, next) => {
        tallyStep(tally, prev, next);
        recordStep(recording, next);
      });
    }
    // Nothing left to happen today (last departure gone, the rest parked for the night): end the Day now.
    if (!ended && !sim.pendingAlert && daySettled(sim)) sim = finishDay(sim);
  };

  // ---- Highlights: a fast Day slows down for a moment and the camera looks at what matters
  let director: { next: number; until: number; quietUntil: number; saved: CameraState | null; caption: Moment | null; captionUntil: number } =
    { next: 0, until: 0, quietUntil: 0, saved: null, caption: null, captionUntil: 0 };
  const severity = { danger: 2, warn: 1, info: 0 } as const;
  const direct = () => {
    const now = performance.now();
    if (director.saved && now >= director.until) {
      // the moment is over: back to where the camera was (unless the Player has taken it since)
      if (view.touched < director.until - HIGHLIGHT.ms) view.flyTo(director.saved, 700);
      director.saved = null;
    }
    if (director.next >= tally.moments.length) return;
    const fresh = tally.moments.slice(director.next);
    director.next = tally.moments.length;
    if (ended) return;
    const best = fresh.reduce((a, b) => (severity[b.severity] > severity[a.severity] ? b : a));
    director.caption = best;
    director.captionUntil = now + HIGHLIGHT.captionMs;
    const on = options.highlights !== false && speed >= 2;
    if (!on || !HIGHLIGHT_KINDS.has(best.kind) || now < director.quietUntil) return;
    director.until = now + HIGHLIGHT.ms;
    director.quietUntil = now + HIGHLIGHT.gapMs;
    director.captionUntil = director.until;
    const recentlyDragged = now - view.touched < HIGHLIGHT.quietAfterDragMs;
    if (best.focus && !recentlyDragged) {
      director.saved ??= view.cameraState();
      view.flyTo({ x: best.focus.x * TILE_SIZE, y: best.focus.y * TILE_SIZE, radius: HIGHLIGHT.radius }, 600);
    }
  };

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
    const cells: CongestionCell[] = [];
    for (const [key, v] of t.heat) {
      const level = Math.min(1, v / 30);
      if (level < 0.1) continue;
      const [x, y] = key.split(',').map(Number) as [number, number];
      cells.push({ x: x - 1, y: y - 1, w: 3, h: 3, level });
    }
    for (const [group, n] of standsWaitingNow(t)) {
      const [serves, size] = group.split(':');
      for (const st of run.layout.stands) if (st.serves === serves && st.size === size) cells.push({ x: st.x, y: st.y, w: st.w, h: st.h, level: Math.min(1, 0.25 + 0.15 * n) });
    }
    view.congestion.set(cells);
  };

  // ---- replays of the Day just played (from the Day report)
  let replay: { window: ReplayWindow; cursor: ReplayCursor; minute: number; playing: boolean; speed: number; tally: DayTally; reopen: () => void } | null = null;
  const insight = mountLiveInsight(mapEl, {
    onReplayToggle: () => toggleReplay(),
    onReplaySpeed(i) {
      if (replay) replay.speed = i;
    },
    onReplayAgain() {
      if (replay) startReplay(replay.window, replay.reopen);
    },
    onReplayClose: () => closeReplay(),
  });
  const startReplay = (w: ReplayWindow, reopen: () => void) => {
    const cursor = replayAt(recording, w.from);
    // the airfield as it was that Day (Plan Mode may have built since)
    if (!replay) view.setLayout(cursor.sim.layout);
    replay = { window: w, cursor, minute: cursor.sim.clock.minute, playing: true, speed: replay?.speed ?? 1, tally: createTally(cursor.sim), reopen };
    document.body.classList.add('replaying');
    if (w.focus) view.flyTo({ x: w.focus.x * TILE_SIZE, y: w.focus.y * TILE_SIZE, radius: HIGHLIGHT.radius * 1.2 }, 900);
    else view.resetCamera();
  };
  const toggleReplay = () => {
    if (!replay) return;
    if (!replay.playing && replay.minute >= replay.window.to) startReplay(replay.window, replay.reopen);
    else replay.playing = !replay.playing;
  };
  const closeReplay = () => {
    if (!replay) return;
    const { reopen } = replay;
    replay = null;
    document.body.classList.remove('replaying');
    insight.showReplay(null);
    insight.showNow(null);
    showCongestion(null, -1);
    view.setLayout(run.layout);
    view.resetCamera();
    reopen();
  };
  const stepReplay = (ms: number) => {
    if (!replay) return;
    if (replay.playing) {
      replay.minute = Math.min(replay.window.to, replay.minute + (REPLAY_SPEEDS[replay.speed]!.perSecond * ms) / 1000);
      const r = replay;
      const target = Math.floor(r.minute / STEP_MINUTES + 1e-9) * STEP_MINUTES;
      r.cursor = advanceReplay(recording, r.cursor, target, (prev, next) => tallyStep(r.tally, prev, next));
      if (r.minute >= r.window.to) r.playing = false;
    }
  };
  // A hidden tab gets no animation frames, so the Day stops; with "Keep running in the background" a timer runs it
  // on by the real time that passed (drawing catches up when the tab is shown again).
  let lastBackground = performance.now();
  setInterval(() => {
    const now = performance.now();
    const elapsed = now - lastBackground;
    lastBackground = now;
    if (document.hidden && options.runInBackground) play(Math.min(elapsed, 5_000));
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
    Object.assign(window, { aab: { view, sim: () => sim, layout: () => run.layout, frames: () => drawn, showLayout, tally: () => tally } });
  }
  view.onFrame((ms) => {
    lastBackground = performance.now();
    play(Math.min(ms, 100));
    direct();
    stepReplay(Math.min(ms, 100));
    view.aircraft.calm = calmLights;
    view.aircraft.highlight = liveDay.highlighted();
    // a replay draws the Day again as it was (without its Alerts); otherwise the Day itself
    const shown = replay ? { ...replay.cursor.sim, pendingAlert: null } : sim;
    const fraction = replay ? Math.min(1, Math.max(0, (replay.minute - shown.clock.minute) / STEP_MINUTES)) : stepFraction(sim.clock);
    const darkness = view.setTime(ended && !replay ? null : shown.clock.minute);
    // Radar view: at 4× and 8× (outside a Highlight) moving aircraft become markers with trails; parked ones stay 3D
    const radar = !replay && !ended && speed >= 4 && performance.now() >= director.until && options.radarView !== false;
    if (radar) {
      const parked = (f: (typeof shown.flights)[number]) => f.phase === 'onStand' || f.phase === 'inBay';
      view.aircraft.update(shown.flights.filter(parked), darkness, performance.now(), shown.clock.minute, fraction, view.cabinLight());
      view.radar?.update(shown.flights.filter((f) => f.position && !parked(f)), shown.clock.minute);
    } else {
      view.radar?.hide();
      view.aircraft.update(shown.flights, darkness, performance.now(), shown.clock.minute, fraction, view.cabinLight());
    }
    // between Days the Day report and Plan Mode cover the map: keep its last picture instead of drawing, and build the
    // aircraft models a Day may need (and a spare aircraft of each), one every few frames, so none stutters on first sight
    view.paused = ended && !replay;
    if (ended && !replay && ++frames % 5 === 0) view.aircraft.prewarmStep();
    topBar.showClock(formatClock(shown.clock), !replay && isDayOver(sim.clock));
    liveDay.update(shown, quota);
    const live = replay ? replay.tally : ended ? null : tally;
    insight.showNow(live);
    showCongestion(live, shown.clock.minute);
    insight.showHighlight(!replay && !ended && performance.now() < director.captionUntil ? director.caption : null);
    insight.showReplay(replay ? { window: replay.window, minute: replay.minute, playing: replay.playing, speed: replay.speed } : null);
    if (!ended && isDayOver(sim.clock)) {
      ended = true;
      run = endDay(run, sim, analyseDay(tally, sim));
      replayable = true;
      if (run.status === 'lost') clearRun(store);
      if (run.status === 'won') saveRun(store, run);
      // Every Day ends with its report; a lost or won Run goes on to the Score Screen.
      if (director.saved) view.flyTo(director.saved, 1);
      director.saved = null;
      showDayReport(appEl, run, () => {
        if (run.status === 'lost' || run.status === 'won') showScore();
        else openPlan();
      }, startReplay);
    }
  });
}

void start();
