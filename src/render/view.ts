/**
 * The 3D airport view (Babylon.js): sunlight and night lighting that follow the Day's clock, and quality that drops by
 * itself when frames get slow. In a Live Day the camera is free (orbit, zoom, pan) and starts close over the airport;
 * Build Mode looks straight down, without perspective, and can zoom and pan.
 */
import {
  ArcRotateCamera,
  CascadedShadowGenerator,
  Camera,
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  GlowLayer,
  HemisphericLight,
  ImageProcessingConfiguration,
  Matrix,
  Mesh,
  MeshBuilder,
  PointLight,
  ReflectionProbe,
  RenderTargetTexture,
  Scene,
  ShadowGenerator,
  SSAO2RenderingPipeline,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
  type LinesMesh,
  type Node,
} from '@babylonjs/core';
import { DAY_START_MINUTE, daylight, NIGHT_DARKNESS } from '../sim/clock';
import { TILE_SIZE, type AirportLayout, type TileRect } from '../sim/layout';
import { AircraftLayer } from './aircraftLayer';
import { buildAirfield, type Airfield } from './airfield';
import { buildLightPools, type LightPools } from './lightPools';
import { CongestionLayer } from './congestion';
import { RadarLayer } from './radar';
import { PerfOverlay } from './perfOverlay';
import { clamp } from './units';

const GROUND_NIGHT = new Color3(0.02, 0.025, 0.03);
const GROUND_DAY = new Color3(0.42, 0.46, 0.4);
const T = TILE_SIZE;

/** Quality levels, best first; the view steps down when it can't keep up. */
const TIERS = [
  { name: 'high', scale: 1.5, shadow: 2048, msaa: 4, bloom: true },
  { name: 'medium', scale: 1, shadow: 1024, msaa: 1, bloom: false },
  { name: 'low', scale: 0.67, shadow: 0, msaa: 1, bloom: false },
] as const;

/** The sky's reflections are drawn again once a sky colour has moved this much (0…1 per channel), at most every 300 ms. */
const PROBE_CHANGE = 0.03;
const PROBE_GAP_MS = 300;
/** After the cover lifts, slow frames don't count against the quality level for this long. */
const CALM_AFTER_COVER_MS = 1500;
/** A Day starts at the latest this long after Start Day, prepared or not. */
const WARM_TIMEOUT_MS = 8000;

/**
 * Airfield parts that move after they are built: everything else gets a fixed position (its world matrix is frozen, so
 * it isn't worked out again every frame). Jet bridges swing out; a new moving part needs a name starting "jet-bridge"
 * or `metadata.moves = true`.
 */
const moves = (n: Node): boolean =>
  n.name.startsWith('jet-bridge') || !!(n.metadata as { moves?: boolean } | null)?.moves;

export type ViewMode = 'live' | 'build';

/** Where the free camera looks from: its target on the ground (world x, z), distance and angles. */
export interface CameraState {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly alpha: number;
  readonly beta: number;
}

export class AirportView {
  readonly canvas: HTMLCanvasElement;
  readonly engine: Engine;
  readonly scene: Scene;
  readonly aircraft: AircraftLayer;
  /** Live Day: where aircraft stand waiting (null in Build Mode). */
  readonly congestion: CongestionLayer | null;
  /** Live Day at 4× and 8×: moving aircraft as markers with trails (null in Build Mode). */
  readonly radar: RadarLayer | null;
  private readonly camera: ArcRotateCamera;
  /** A camera move in progress (Highlights, replays); a drag or wheel by the Player cancels it. */
  private tween: { from: CameraState; to: CameraState; t: number; ms: number } | null = null;
  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphericLight;
  private readonly shadows: ShadowGenerator;
  private readonly glow: GlowLayer;
  private readonly pipeline: DefaultRenderingPipeline;
  private readonly dome: Mesh;
  private readonly probe: ReflectionProbe | null;
  private ssao: SSAO2RenderingPipeline | null = null;
  private floods: PointLight[] = [];
  private pools: LightPools | null = null;
  /** Live Day: where "Reset view" goes back to; null until the first framing. */
  private home: TileRect | null = null;
  private moved = false;
  private airfield: Airfield | null = null;
  private airfieldItems: Array<{ dispose(): void }> = [];
  private layout: AirportLayout | null = null;
  private view = { x: 0, z: 0, h: 400 };
  private area: TileRect | null = null;
  private light = { darkness: -1, warmth: -1, hour: -1 };
  /** The sky colours now and when the reflections were last drawn (−1: never). */
  private readonly skyHorizon = new Color3(-1, -1, -1);
  private readonly skyZenith = new Color3(-1, -1, -1);
  private readonly skyGround = new Color3(0, 0, 0);
  private readonly probeHorizon = new Color3(-1, -1, -1);
  private readonly probeZenith = new Color3(-1, -1, -1);
  private probeDue = false;
  private probeAt = -Infinity;
  /** The sky dome's vertex heights (0…1) and its colour buffer, reused for every repaint. */
  private skyHeights: Float32Array | null = null;
  private skyColours: Float32Array | null = null;
  /** `?perf`: frame-time overlay. */
  private readonly perf: PerfOverlay | null;
  private tier = 0;
  /** A quality level fixed by `?quality=` or setQuality(): no automatic stepping down. */
  private lockedTier: number | null = null;
  private slowFor = 0;
  private frameHandlers: Array<(ms: number) => void> = [];
  private readonly observer: ResizeObserver;

  constructor(
    host: HTMLElement,
    readonly mode: ViewMode,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.touchAction = 'none';
    host.appendChild(this.canvas);
    this.engine = new Engine(this.canvas, true, { stencil: true, antialias: true, preserveDrawingBuffer: true }, false);
    const scene = (this.scene = new Scene(this.engine));
    // nothing in the scene is clicked on (Build Mode works out tiles from the camera ray), so pointers never pick meshes
    scene.skipPointerMovePicking = true;
    scene.skipPointerDownPicking = true;
    scene.skipPointerUpPicking = true;
    scene.clearColor = new Color4(0.05, 0.07, 0.06, 1);
    const cam = (this.camera = new ArcRotateCamera(
      'camera',
      -Math.PI / 2 - 0.35,
      mode === 'live' ? 0.95 : 0.0001,
      3000,
      Vector3.Zero(),
      scene,
    ));
    this.hemi = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
    this.sun = new DirectionalLight('sun', new Vector3(-0.4, -1, 0.3), scene);
    if (mode === 'live') {
      // free camera: drag to orbit, right-drag or two fingers to pan, wheel or pinch to zoom
      cam.fov = 0.75;
      cam.minZ = 1;
      cam.maxZ = 9000;
      cam.lowerRadiusLimit = 18;
      cam.lowerBetaLimit = 0.12;
      cam.upperBetaLimit = 1.38;
      cam.wheelDeltaPercentage = 0.01;
      cam.pinchDeltaPercentage = 0.004;
      cam.panningSensibility = 40;
      cam.attachControl(this.canvas, true);
      // once the Player moves the camera, resizing the window no longer re-frames it
      for (const ev of ['pointerdown', 'wheel'] as const) {
        this.canvas.addEventListener(
          ev,
          () => {
            this.moved = true;
            this.tween = null;
            this.touched = performance.now();
          },
          { passive: true },
        );
      }
      cam.onViewMatrixChangedObservable.add(() => this.clampTarget());
      scene.fogMode = Scene.FOGMODE_EXP2;
      scene.fogDensity = 0.00035;
      const csm = new CascadedShadowGenerator(2048, this.sun);
      csm.numCascades = 3;
      csm.lambda = 0.85;
      csm.shadowMaxZ = 1400;
      csm.stabilizeCascades = true;
      this.shadows = csm;
    } else {
      cam.mode = Camera.ORTHOGRAPHIC_CAMERA;
      cam.minZ = 10;
      cam.maxZ = 8000;
      this.shadows = new ShadowGenerator(2048, this.sun);
    }
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    this.shadows.bias = 0.002;
    this.shadows.normalBias = 0.02;
    this.shadows.darkness = 0.15;
    this.glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.4, blurKernelSize: 32 });
    // sky dome: unseen from above, but its colours light the reflections on paint and glass
    this.dome = MeshBuilder.CreateSphere(
      'sky',
      { diameter: 7000, segments: 20, sideOrientation: Mesh.BACKSIDE, updatable: true },
      scene,
    );
    const dm = new StandardMaterial('sky', scene);
    dm.disableLighting = true;
    dm.emissiveColor = Color3.White();
    dm.backFaceCulling = false;
    dm.fogEnabled = false;
    this.dome.material = dm;
    this.dome.isPickable = false;
    this.dome.infiniteDistance = true;
    this.dome.setVerticesData(VertexBuffer.ColorKind, new Float32Array(this.dome.getTotalVertices() * 4), true);
    let probe: ReflectionProbe | null = null;
    try {
      probe = new ReflectionProbe('reflections', 128, scene, true);
      probe.renderList!.push(this.dome);
      probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      probe.position = new Vector3(0, 30, 0);
      scene.environmentTexture = probe.cubeTexture;
    } catch {
      probe = null;
    }
    this.probe = probe;
    this.pipeline = new DefaultRenderingPipeline('post', true, scene, [this.camera]);
    this.pipeline.imageProcessingEnabled = true;
    this.pipeline.imageProcessing.toneMappingEnabled = true;
    this.pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    this.pipeline.imageProcessing.contrast = 1.12;
    this.pipeline.bloomThreshold = 0.85;
    this.pipeline.bloomWeight = 0.25;
    this.pipeline.bloomKernel = 48;
    this.pipeline.bloomScale = 0.5;
    this.aircraft = new AircraftLayer(
      scene,
      (m) => this.glow.addIncludedOnlyMesh(m),
      (m) => this.shadows.addShadowCaster(m, false),
    );
    this.congestion = mode === 'live' ? new CongestionLayer(scene) : null;
    this.radar = mode === 'live' ? new RadarLayer(scene, (m) => this.glow.addIncludedOnlyMesh(m)) : null;
    const asked = TIERS.findIndex((t) => t.name === new URLSearchParams(location.search).get('quality'));
    if (asked >= 0) this.lockedTier = asked;
    this.setTier(asked >= 0 ? asked : 0);
    this.setTime(null);
    this.perf = new URLSearchParams(location.search).has('perf') ? new PerfOverlay(host, scene) : null;
    let last = performance.now();
    this.engine.runRenderLoop(() => {
      const now = performance.now();
      const ms = now - last;
      last = now;
      for (const h of this.frameHandlers) h(ms);
      this.stepTween(ms);
      this.perf?.setShown(!this.paused);
      if (this.paused) {
        this.warmUp();
        this.wasPaused = true;
        return;
      }
      // the first frames after the cover lifts may still be slow (a last shader, a resize): not a reason to step down
      if (this.wasPaused) this.calmUntil = now + CALM_AFTER_COVER_MS;
      this.wasPaused = false;
      if (now >= this.calmUntil) this.watchSpeed(ms);
      this.refreshProbe(now);
      scene.render();
      this.perf?.frame(ms, TIERS[this.tier]!.name);
    });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
  }

  /** While true the view keeps its last picture and draws nothing (e.g. while Plan Mode covers it). */
  paused = false;

  private wasPaused = false;
  private calmUntil = 0;
  /** The airfield whose shaders are compiled and drawn once ('warm'), being prepared, or not yet. */
  private warmth: { layout: AirportLayout | null; state: 'cold' | 'warming' | 'warm' } = {
    layout: null,
    state: 'cold',
  };
  private warmWaiters: Array<() => void> = [];

  /** True once the current airfield has been prepared (its shaders compiled, drawn once behind the cover). */
  get warm(): boolean {
    return this.warmth.state === 'warm' && this.warmth.layout === this.layout;
  }

  /** Resolves once the current airfield is prepared (at most WARM_TIMEOUT_MS: a slow machine still gets its Day). */
  whenWarm(): Promise<void> {
    if (this.warm) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.warmWaiters = this.warmWaiters.filter((w) => w !== done);
        resolve();
      }, WARM_TIMEOUT_MS);
      this.warmWaiters.push(done);
    });
  }

  /**
   * While the view is covered (menus, Plan Mode): prepares the airfield for the Day so its first frames don't stall.
   * Compiling every material's shaders (with shadows, glow and instancing) and drawing the shadow map, reflections
   * and post-processing for the first time take a second or more; done here, the Player doesn't see it. Draws once at
   * night (the Day starts at 05:00: lit windows, light pools) and once by day, then goes back to the covered picture.
   */
  private warmUp(): void {
    if (this.mode !== 'live' || !this.layout || this.warmth.state === 'warming' || this.warm) return;
    const layout = this.layout;
    this.warmth = { layout, state: 'warming' };
    const finish = () => {
      if (this.layout !== layout) {
        this.warmth = { layout: null, state: 'cold' }; // the airfield changed meanwhile: start again
        return;
      }
      try {
        const minute = this.lastMinute;
        for (const at of [DAY_START_MINUTE, 13 * 60]) {
          this.setTime(at);
          this.probeAt = -Infinity;
          this.refreshProbe(performance.now());
          this.scene.render();
        }
        this.setTime(minute);
      } catch {
        // a frame that can't be drawn now will be drawn when the Day starts
      }
      this.warmth = { layout, state: 'warm' };
      const waiters = this.warmWaiters;
      this.warmWaiters = [];
      for (const w of waiters) w();
    };
    this.scene.whenReadyAsync(true).then(finish, finish);
  }

  /** Runs `handler` once per frame, before drawing, with the real milliseconds since the last frame. */
  onFrame(handler: (ms: number) => void): void {
    this.frameHandlers.push(handler);
  }

  /** Builds the airfield for a layout (only when it changed). */
  setLayout(layout: AirportLayout): void {
    if (layout === this.layout) return;
    this.layout = layout;
    if (this.warmth.state !== 'warming') this.warmth = { layout: null, state: 'cold' };
    for (const item of this.airfieldItems) item.dispose();
    const s = this.scene;
    const before = new Set<object>([...s.meshes, ...s.materials, ...s.textures, ...s.transformNodes]);
    this.airfield = buildAirfield(
      {
        scene: s,
        caster: (m) => this.shadows.addShadowCaster(m, false),
        glow: (m) => this.glow.addIncludedOnlyMesh(m),
        dressing: this.mode === 'live',
      },
      layout,
    );
    // painted pools of light on the ground at night (under every flood mast, on Stands, along building fronts)
    this.pools = this.mode === 'live' ? buildLightPools(s, layout, this.airfield.floods) : null;
    this.airfieldItems = [...s.meshes, ...s.materials, ...s.textures, ...s.transformNodes].filter(
      (x) => !before.has(x),
    );
    this.freezeStatic();
    this.aircraft.bridges = this.airfield.bridges;
    // floodlights over the aprons (a few real lights; the other masts only glow)
    for (const f of this.floods) f.dispose();
    this.floods = (this.mode === 'live' ? this.airfield.floods.slice(0, 4) : []).map((p, i) => {
      const light = new PointLight(`flood${i}`, p, s);
      light.diffuse = Color3.FromHexString('#ffe2b0');
      light.specular = light.diffuse;
      light.range = 120;
      light.intensity = 0;
      return light;
    });
    this.light = { darkness: -1, warmth: -1, hour: -1 };
    this.applyLight(this.lastMinute);
  }

  /**
   * Frames a tile area: in Build Mode the whole map; in a Live Day the airport, close and tilted (only the first time,
   * or after Reset view; later calls just move where Reset view goes).
   */
  fit(area: TileRect): void {
    this.area = area;
    if (this.mode === 'live') {
      const first = !this.home;
      this.home = area;
      if (first) this.resetCamera();
      return;
    }
    const aspect = this.aspect();
    const tilt = Math.cos(this.camera.beta);
    const w = area.w * T;
    const d = area.h * T;
    this.view = {
      x: (area.x + area.w / 2) * T,
      z: -(area.y + area.h / 2) * T,
      h: Math.max(d * tilt, w / aspect) * 1.02,
    };
    this.applyCamera();
  }

  private lastMinute: number | null = null;

  private lastDarkness = 0;

  /**
   * Lights the scene for a minute of the Day (null: plain daylight, as in Plan Mode). Returns the darkness. The light
   * changes once per whole minute: called every frame, it does nothing until the minute turns.
   */
  setTime(minute: number | null): number {
    const whole = minute === null ? null : Math.floor(minute);
    if (whole === this.lastMinute && this.light.darkness >= 0) return this.lastDarkness;
    this.lastMinute = whole;
    this.lastDarkness = this.applyLight(whole);
    return this.lastDarkness;
  }

  private applyLight(minute: number | null): number {
    const { darkness, warmth } = minute === null ? { darkness: 0, warmth: 0 } : daylight(minute);
    const aircraftGlow = clamp((darkness - 0.1) / 0.25, 0, 1);
    const hour = minute === null ? 13 : minute / 60;
    // the sun also moves through the day while darkness and warmth stay put
    const same =
      Math.abs(darkness - this.light.darkness) < 0.002 &&
      Math.abs(warmth - this.light.warmth) < 0.01 &&
      Math.abs(hour - this.light.hour) < 0.05;
    if (same) return darkness;
    this.light = { darkness, warmth, hour };
    const day = 1 - darkness / NIGHT_DARKNESS;
    const arc = clamp((hour - 6) / 14, 0, 1);
    const az = Math.PI * arc;
    const elDeg = 5 + 53 * Math.sin(Math.PI * arc);
    const el = elDeg * (Math.PI / 180);
    // golden hour: how low the sun is (follows its height, so the light changes smoothly through sunrise and sunset)
    const golden = minute === null ? 0 : clamp((34 - elDeg) / 22, 0, 1) ** 0.8;
    const sunCol = Color3.Lerp(new Color3(1, 0.96, 0.9), new Color3(1, 0.66, 0.36), golden);
    if (day > 0.15) {
      this.sun.direction = new Vector3(
        -Math.cos(az) * Math.cos(el),
        -Math.sin(el),
        Math.sin(az) * Math.cos(el),
      ).normalize();
      this.sun.diffuse = sunCol;
      // a low sun stays strong (long, crisp shadows; golden light on the walls that face it)
      this.sun.intensity = 3.5 * day ** 1.2 * (1 + 0.45 * golden);
    } else {
      this.sun.direction = new Vector3(0.33, -0.56, 0.46).normalize();
      this.sun.diffuse = new Color3(0.55, 0.65, 0.95);
      this.sun.intensity = 0.35;
    }
    this.sun.specular = this.sun.diffuse;
    this.sun.position = this.sun.direction.scale(-1500);
    // the sky stays blue overhead at sunrise and sunset (a cool fill in the shadows); only the horizon glows gold
    const zenith = Color3.Lerp(
      new Color3(0.012, 0.018, 0.045),
      Color3.Lerp(new Color3(0.2, 0.44, 0.84), new Color3(0.2, 0.36, 0.7), golden),
      day,
    );
    const glowGold = new Color3(1, 0.74, 0.48).scale(0.45 + 0.55 * day);
    let horizon = Color3.Lerp(new Color3(0.035, 0.045, 0.09), new Color3(0.7, 0.8, 0.93), day);
    horizon = Color3.Lerp(horizon, glowGold, golden * 0.75);
    // haze: pale and clean (a light peach at golden hour, never brown), a little thinner when the sun is low
    const hazeDay = Color3.Lerp(new Color3(0.74, 0.81, 0.91), new Color3(0.93, 0.82, 0.72), golden * 0.85);
    const haze = Color3.Lerp(new Color3(0.03, 0.04, 0.08), hazeDay, day ** 0.8);
    this.hemi.intensity = 0.05 + 0.15 * day;
    this.hemi.diffuse = Color3.Lerp(zenith, Color3.White(), 0.4);
    this.hemi.groundColor = Color3.Lerp(new Color3(0.04, 0.05, 0.04), new Color3(0.3, 0.32, 0.26), day);
    // less sky fill than sun, more so when the sun is low: deeper shadows, more contrast
    this.scene.environmentIntensity = 0.12 + day * (0.68 - 0.2 * golden);
    this.scene.clearColor = new Color4(haze.r, haze.g, haze.b, 1);
    this.scene.fogColor = haze;
    this.scene.fogDensity = 0.00035 * (1 - 0.25 * golden * day);
    for (const f of this.floods) f.intensity = 1.6 * aircraftGlow;
    this.pools?.setStrength(aircraftGlow);
    Color3.LerpToRef(GROUND_NIGHT, GROUND_DAY, day, this.skyGround);
    this.paintSky(horizon, zenith, this.skyGround);
    for (const l of this.airfield?.lights ?? [])
      l.mat.emissiveColor = l.colour.scale(l.day + (1 - l.day) * aircraftGlow);
    for (const g of this.airfield?.litGlass ?? []) g.emissiveColor = Color3.White().scale(1.3 * aircraftGlow);
    this.glow.intensity = 0.35 + 0.9 * aircraftGlow;
    // a little brighter at golden hour: the low sun leaves much of a wide view in shadow
    this.pipeline.imageProcessing.exposure = 1 + 0.4 * aircraftGlow + 0.22 * golden * day;
    this.pipeline.imageProcessing.contrast = 1.12 + 0.08 * day;
    return darkness;
  }

  /** Windows in the aircraft cabins: how brightly they glow (0 by day). */
  cabinLight(): number {
    return 1.3 * clamp((this.light.darkness - 0.1) / 0.25, 0, 1);
  }

  /** Colours the sky dome from the horizon up to the zenith (reusing its buffers) and asks for new reflections if it changed enough. */
  private paintSky(horizon: Color3, zenith: Color3, ground: Color3): void {
    if (!this.skyHeights || !this.skyColours) {
      const pos = this.dome.getVerticesData('position');
      if (!pos) return;
      const n = pos.length / 3;
      // ≥ 0: how far towards the zenith colour; < 0: how far towards the ground colour (below the horizon the dome
      // turns only part way to a dull ground colour, so glass seen from above still reads as sky)
      this.skyHeights = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const y = pos[i * 3 + 1]! / 3500;
        this.skyHeights[i] = y >= 0 ? Math.pow(Math.min(y, 1), 0.45) : -0.45 * clamp(-y / 0.3, 0, 1);
      }
      this.skyColours = new Float32Array(n * 4);
    }
    const k = this.skyHeights;
    const col = this.skyColours;
    for (let i = 0; i < k.length; i++) {
      const t = k[i]!;
      const to = t >= 0 ? zenith : ground;
      const f = Math.abs(t);
      col[i * 4] = horizon.r + (to.r - horizon.r) * f;
      col[i * 4 + 1] = horizon.g + (to.g - horizon.g) * f;
      col[i * 4 + 2] = horizon.b + (to.b - horizon.b) * f;
      col[i * 4 + 3] = 1;
    }
    this.dome.updateVerticesData(VertexBuffer.ColorKind, col);
    this.skyHorizon.copyFrom(horizon);
    this.skyZenith.copyFrom(zenith);
    const moved = (a: Color3, b: Color3) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
    if (moved(horizon, this.probeHorizon) > PROBE_CHANGE || moved(zenith, this.probeZenith) > PROBE_CHANGE)
      this.probeDue = true;
  }

  /** Draws the sky's reflections again when they are due and the last time was long enough ago. */
  private refreshProbe(now: number): void {
    if (!this.probeDue || !this.probe || now - this.probeAt < PROBE_GAP_MS) return;
    this.probe.cubeTexture.resetRefreshCounter();
    this.probeHorizon.copyFrom(this.skyHorizon);
    this.probeZenith.copyFrom(this.skyZenith);
    this.probeDue = false;
    this.probeAt = now;
  }

  /** Fixes the world matrices of the airfield parts that never move, so they aren't worked out again every frame. */
  private freezeStatic(): void {
    for (const item of this.airfieldItems) {
      if (!(item instanceof TransformNode) || moves(item)) continue;
      let parent = item.parent;
      while (parent && !moves(parent)) parent = parent.parent;
      if (!parent) item.freezeWorldMatrix();
    }
  }

  private aspect(): number {
    return this.engine.getRenderWidth() / Math.max(1, this.engine.getRenderHeight());
  }

  private applyCamera(): void {
    const aspect = this.aspect();
    const c = this.camera;
    c.setTarget(new Vector3(this.view.x, 0, this.view.z), false, false, true);
    c.alpha = -Math.PI / 2;
    c.radius = 3000;
    c.orthoTop = this.view.h / 2;
    c.orthoBottom = -this.view.h / 2;
    c.orthoLeft = (-this.view.h * aspect) / 2;
    c.orthoRight = (this.view.h * aspect) / 2;
    if (this.mode === 'build') {
      // where tile (0, 0) is and how big a tile is on screen (CSS pixels), for scripts that click on the map
      const cssW = this.canvas.clientWidth;
      const cssH = this.canvas.clientHeight;
      const viewW = this.view.h * aspect;
      this.canvas.dataset.tiles = JSON.stringify({
        x: ((0 - (this.view.x - viewW / 2)) / viewW) * cssW,
        y: ((this.view.z + this.view.h / 2) / this.view.h) * cssH,
        size: (T / viewW) * cssW,
      });
      // the tile grid fades in as tiles get big enough to aim at (faint when the whole map shows)
      const tilePx = (T / viewW) * cssW;
      if (this.grid)
        this.grid.color = Color3.Lerp(
          new Color3(0.3, 0.42, 0.2),
          new Color3(0.85, 0.9, 0.85),
          0.15 + 0.6 * clamp((tilePx - 8) / 16, 0, 1),
        );
      this.placePlotLabels();
    }
  }

  /** Puts each Land Plot price over the middle of its plot, sized to it (hidden when the plot is too small to read). */
  private placePlotLabels(): void {
    const at = this.canvas.dataset.tiles
      ? (JSON.parse(this.canvas.dataset.tiles) as { x: number; y: number; size: number })
      : null;
    if (!at) return;
    const left = this.canvas.offsetLeft;
    const top = this.canvas.offsetTop;
    for (const { el, r, small } of this.plotLabels) {
      const w = r.w * at.size;
      el.style.display = w < (small ? 24 : 70) ? 'none' : '';
      el.style.left = `${left + at.x + (r.x + r.w / 2) * at.size}px`;
      el.style.top = `${top + at.y + (r.y + r.h / 2) * at.size}px`;
      if (!small) el.style.fontSize = `${Math.round(clamp(w * 0.07, 10, 16))}px`;
    }
  }

  private resize(): void {
    this.engine.resize();
    if (this.mode === 'build' && this.area) this.fit(this.area);
    if (this.mode === 'live' && !this.moved) this.resetCamera();
  }

  /** Live Day: back to the starting view over the whole airport. */
  resetCamera(): void {
    const a = this.home;
    if (!a) return;
    this.moved = false;
    const c = this.camera;
    const aspect = Math.max(0.5, this.aspect());
    const half = Math.tan(c.fov / 2);
    // the whole airport in view, tilted
    const radius = Math.max((a.w * T) / 2 / (half * aspect), (a.h * T) / 2 / half) * 1.05;
    c.upperRadiusLimit = radius * 3.5;
    // the target first: moving it works the angles and distance out again from where the camera stands
    c.setTarget(new Vector3((a.x + a.w / 2) * T, 0, -(a.y + a.h / 2) * T), false, false, true);
    c.alpha = -Math.PI / 2 - 0.35;
    c.beta = 0.95;
    c.radius = radius;
  }

  /** Keeps the free camera over the map. */
  private clampTarget(): void {
    if (!this.area) return;
    const t = this.camera.target;
    const margin = 20 * T;
    const x = clamp(t.x, this.area.x * T - margin, (this.area.x + this.area.w) * T + margin);
    const z = clamp(t.z, -(this.area.y + this.area.h) * T - margin, -this.area.y * T + margin);
    if (x !== t.x || z !== t.z || t.y !== 0) this.camera.setTarget(new Vector3(x, 0, z), false, false, true);
  }

  /** The tile under a point on the canvas (CSS pixels from its top-left). */
  tileAt(px: number, py: number): { x: number; y: number } | null {
    const ray = this.scene.createPickingRay(px, py, Matrix.Identity(), this.camera);
    if (Math.abs(ray.direction.y) < 1e-6) return null;
    const t = -ray.origin.y / ray.direction.y;
    const p = ray.origin.add(ray.direction.scale(t));
    return { x: Math.floor(p.x / T), y: Math.floor(-p.z / T) };
  }

  /** Build Mode: zooms by `factor` (< 1 zooms in) keeping the point under (px, py) in place. */
  zoomAt(px: number, py: number, factor: number): void {
    if (!this.area) return;
    const before = this.groundAt(px, py);
    const aspect = this.aspect();
    const maxH = Math.max(this.area.h * T, (this.area.w * T) / aspect) * 1.05;
    this.view.h = clamp(this.view.h * factor, (12 * T) / aspect, maxH);
    this.applyCamera();
    const after = this.groundAt(px, py);
    if (before && after) {
      this.view.x += before.x - after.x;
      this.view.z += before.z - after.z;
    }
    this.clampView();
    this.applyCamera();
  }

  /** Build Mode: moves the map by a drag of (dx, dy) CSS pixels. */
  pan(dx: number, dy: number): void {
    const perPx = this.view.h / Math.max(1, this.canvas.clientHeight);
    this.view.x -= dx * perPx;
    this.view.z += (dy * perPx) / Math.max(0.2, Math.cos(this.camera.beta));
    this.clampView();
    this.applyCamera();
  }

  /** Build Mode: back to the whole map. */
  refit(): void {
    if (this.area) this.fit(this.area);
  }

  private clampView(): void {
    if (!this.area) return;
    const a = this.area;
    this.view.x = clamp(this.view.x, a.x * T, (a.x + a.w) * T);
    this.view.z = clamp(this.view.z, -(a.y + a.h) * T, -a.y * T);
  }

  private groundAt(px: number, py: number): Vector3 | null {
    const ray = this.scene.createPickingRay(px, py, Matrix.Identity(), this.camera);
    if (Math.abs(ray.direction.y) < 1e-6) return null;
    return ray.origin.add(ray.direction.scale(-ray.origin.y / ray.direction.y));
  }

  private setTier(i: number): void {
    this.tier = i;
    const t = TIERS[i]!;
    const dpr = window.devicePixelRatio || 1;
    this.engine.setHardwareScalingLevel(1 / Math.min(dpr, t.scale));
    if (t.shadow) {
      this.sun.shadowEnabled = true;
      if (this.mode === 'build') this.shadows.getShadowMap()?.resize(t.shadow);
      this.shadows.filteringQuality = t.shadow >= 2048 ? ShadowGenerator.QUALITY_MEDIUM : ShadowGenerator.QUALITY_LOW;
    } else {
      this.sun.shadowEnabled = false;
    }
    this.pipeline.samples = t.msaa > 1 && this.engine.webGLVersion >= 2 ? t.msaa : 1;
    this.pipeline.fxaaEnabled = t.msaa <= 1;
    this.pipeline.bloomEnabled = t.bloom;
    // ambient occlusion (soft contact shadows) only at the best quality, and only with perspective
    const wantAo = i === 0 && this.mode === 'live' && this.engine.webGLVersion >= 2;
    if (wantAo && !this.ssao) {
      try {
        const ao = new SSAO2RenderingPipeline('ao', this.scene, { ssaoRatio: 0.5, blurRatio: 1 }, [this.camera]);
        ao.radius = 1.5;
        ao.totalStrength = 1;
        ao.samples = 16;
        ao.maxZ = 600;
        ao.expensiveBlur = true;
        this.ssao = ao;
      } catch {
        this.ssao = null;
      }
    } else if (!wantAo && this.ssao) {
      this.ssao.dispose(true);
      this.ssao = null;
    }
    this.engine.resize();
    if (this.mode === 'build' && this.area) this.fit(this.area);
  }

  /** Steps quality down after two seconds below 45 fps (only while the tab is shown; very slow frames count too). */
  private watchSpeed(ms: number): void {
    if (document.hidden || this.lockedTier !== null) return;
    const frame = Math.min(ms, 1000);
    this.slowFor = frame > 1000 / 45 ? this.slowFor + frame : Math.max(0, this.slowFor - frame * 0.5);
    if (this.slowFor > 2000 && this.tier < TIERS.length - 1) {
      this.slowFor = 0;
      this.setTier(this.tier + 1);
    }
  }

  /** Fixes the quality level ('high', 'medium' or 'low'), or with null lets it step down on slow frames again. */
  setQuality(name: string | null): void {
    const i = TIERS.findIndex((t) => t.name === name);
    this.lockedTier = i >= 0 ? i : null;
    this.slowFor = 0;
    if (i >= 0 && i !== this.tier) this.setTier(i);
  }

  /**
   * Live Day: aims the camera at a point of the map (sim world units), from `radius` away, turned `alpha` around and
   * tilted `beta` down from straight above (radians). Counts as the Player moving the camera.
   */
  lookAt(x: number, y: number, radius: number, alpha: number, beta: number): void {
    this.moved = true;
    const c = this.camera;
    c.setTarget(new Vector3(x, 0, -y), false, false, true);
    c.alpha = alpha;
    c.beta = clamp(beta, c.lowerBetaLimit ?? 0, c.upperBetaLimit ?? Math.PI / 2);
    c.radius = Math.max(radius, c.lowerRadiusLimit ?? 0);
  }

  /** When the Player last dragged or zoomed the camera (performance.now(); 0: never). */
  touched = 0;

  /** Live Day: where the camera is, to come back to after a Highlight or a replay. */
  cameraState(): CameraState {
    const c = this.camera;
    return { x: c.target.x, z: c.target.z, radius: c.radius, alpha: c.alpha, beta: c.beta };
  }

  /**
   * Live Day: glides the camera over `ms` to look at a point of the map (sim world units, as lookAt), or back to a
   * state from cameraState(). Doesn't count as the Player moving it.
   */
  flyTo(to: CameraState | { x: number; y: number; radius: number }, ms = 700): void {
    const c = this.camera;
    const target: CameraState =
      'z' in to
        ? to
        : {
            x: to.x,
            z: -to.y,
            radius: Math.max(to.radius, c.lowerRadiusLimit ?? 0),
            alpha: c.alpha,
            beta: clamp(0.9, c.lowerBetaLimit ?? 0, c.upperBetaLimit ?? Math.PI / 2),
          };
    this.tween = { from: this.cameraState(), to: target, t: 0, ms: Math.max(1, ms) };
  }

  private stepTween(ms: number): void {
    const tw = this.tween;
    if (!tw) return;
    tw.t = Math.min(1, tw.t + ms / tw.ms);
    const k = tw.t < 0.5 ? 2 * tw.t * tw.t : 1 - (-2 * tw.t + 2) ** 2 / 2; // ease in and out
    const lerp = (a: number, b: number) => a + (b - a) * k;
    const c = this.camera;
    c.setTarget(new Vector3(lerp(tw.from.x, tw.to.x), 0, lerp(tw.from.z, tw.to.z)), false, false, true);
    c.alpha = lerp(tw.from.alpha, tw.to.alpha);
    c.beta = lerp(tw.from.beta, tw.to.beta);
    c.radius = lerp(tw.from.radius, tw.to.radius);
    if (tw.t >= 1) this.tween = null;
  }

  /** The quality level in use (for bug reports). */
  quality(): string {
    return TIERS[this.tier]!.name;
  }

  // ---- Build Mode overlay: grid, Land Plots, no-build zones, placement ghost

  private overlay: Array<{ dispose(): void }> = [];
  /** Build Mode: Land Plot prices as page text over the map (always crisp and readable, whatever the 3D light does). */
  private plotLabels: Array<{ el: HTMLElement; r: TileRect; small?: boolean }> = [];
  private grid: LinesMesh | null = null;
  private ghost: Array<{ dispose(): void }> = [];

  private overlayMat(name: string, hex: string, alpha: number): StandardMaterial {
    const m = new StandardMaterial(name, this.scene);
    m.disableLighting = true;
    m.emissiveColor = Color3.FromHexString(hex);
    m.alpha = alpha;
    m.backFaceCulling = false;
    return m;
  }

  private flat(name: string, r: TileRect, mat: StandardMaterial, list: Array<{ dispose(): void }>): Mesh {
    const m = MeshBuilder.CreateGround(name, { width: r.w * T, height: r.h * T }, this.scene);
    m.position.set((r.x + r.w / 2) * T, 1, -(r.y + r.h / 2) * T);
    m.material = mat;
    m.renderingGroupId = 1;
    m.isPickable = false;
    list.push(m, mat);
    return m;
  }

  private lines(
    name: string,
    lines: Vector3[][],
    hex: string,
    alpha: number,
    list: Array<{ dispose(): void }>,
  ): LinesMesh {
    const m = MeshBuilder.CreateLineSystem(name, { lines }, this.scene);
    m.color = Color3.FromHexString(hex);
    m.alpha = alpha;
    m.renderingGroupId = 1;
    m.isPickable = false;
    list.push(m);
    return m;
  }

  /** Draws the tile grid, Land Plots not owned yet (dimmed, with their price) and the no-build zones past Runway ends. */
  /**
   * Build Mode's overlay: grid, Land Plots (unowned dimmed, with their price), Runway end zones (red hatching) and
   * `marks`: Stands away from their building, outlined in amber with how much slower they work (e.g. "+45%").
   */
  setOverlay(
    world: TileRect,
    plotSize: { w: number; h: number },
    unowned: readonly TileRect[],
    plotLabel: string,
    endZones: readonly TileRect[],
    marks: ReadonlyArray<{ readonly r: TileRect; readonly label: string }> = [],
  ): void {
    for (const o of this.overlay) o.dispose();
    this.overlay = [];
    const y = 1.2;
    const grid: Vector3[][] = [];
    const plots: Vector3[][] = [];
    for (let x = world.x; x <= world.x + world.w; x++)
      ((x - world.x) % plotSize.w ? grid : plots).push([
        new Vector3(x * T, y, -world.y * T),
        new Vector3(x * T, y, -(world.y + world.h) * T),
      ]);
    for (let r = world.y; r <= world.y + world.h; r++)
      ((r - world.y) % plotSize.h ? grid : plots).push([
        new Vector3(world.x * T, y, -r * T),
        new Vector3((world.x + world.w) * T, y, -r * T),
      ]);
    this.grid = this.lines('grid', grid, '#ffffff', 1, this.overlay);
    this.applyCamera();
    this.lines('plots', plots, '#ffc845', 0.6, this.overlay);
    const dim = this.overlayMat('unowned', '#000000', 0.55);
    this.plotLabels = [];
    for (const p of unowned) {
      this.flat('unowned', p, dim, this.overlay);
      const el = document.createElement('div');
      el.className = 'plot-label';
      el.textContent = plotLabel;
      this.canvas.parentElement?.append(el);
      this.plotLabels.push({ el, r: p });
      this.overlay.push({ dispose: () => el.remove() });
    }
    this.placePlotLabels();
    const zone = this.overlayMat('end-zone', '#ff6b5e', 0.16);
    const hatch: Vector3[][] = [];
    for (const z of endZones) {
      this.flat('end-zone', z, zone, this.overlay);
      for (let d = 0; d < z.w + z.h; d++) {
        hatch.push([
          new Vector3((z.x + Math.min(d, z.w)) * T, y, -(z.y + Math.max(0, d - z.w)) * T),
          new Vector3((z.x + Math.max(0, d - z.h)) * T, y, -(z.y + Math.min(d, z.h)) * T),
        ]);
      }
    }
    if (hatch.length) this.lines('hatch', hatch, '#ff6b5e', 0.6, this.overlay);
    if (marks.length) {
      const amber = this.overlayMat('stand-mark', '#f0b54a', 0.22);
      const outlines: Vector3[][] = [];
      for (const { r, label } of marks) {
        this.flat('stand-mark', r, amber, this.overlay);
        const x0 = r.x * T;
        const x1 = (r.x + r.w) * T;
        const z0 = -r.y * T;
        const z1 = -(r.y + r.h) * T;
        outlines.push([
          new Vector3(x0, y, z0),
          new Vector3(x1, y, z0),
          new Vector3(x1, y, z1),
          new Vector3(x0, y, z1),
          new Vector3(x0, y, z0),
        ]);
        const el = document.createElement('div');
        el.className = 'plot-label stand-mark-label';
        el.textContent = label;
        this.canvas.parentElement?.append(el);
        this.plotLabels.push({ el, r, small: true });
        this.overlay.push({ dispose: () => el.remove() });
      }
      this.lines('stand-marks', outlines, '#f0b54a', 1, this.overlay);
      this.placePlotLabels();
    }
  }

  /** The placement ghost: rectangles in green (fits) or red (doesn't), a lead-in line, and the thing being moved. */
  setGhost(
    rects: readonly TileRect[],
    ok: boolean | 'warn',
    leadIn: { from: [number, number]; to: [number, number] } | null,
    moving: TileRect | null,
  ): void {
    for (const g of this.ghost) g.dispose();
    this.ghost = [];
    // green: fits; amber: fits, but works slower (a Stand away from its building); red: doesn't fit
    const colour = ok === 'warn' ? '#f0b54a' : ok ? '#6fd08c' : '#ff6b5e';
    const y = 1.6;
    const outline: Vector3[][] = [];
    const box = (r: TileRect) => {
      const x0 = r.x * T;
      const x1 = (r.x + r.w) * T;
      const z0 = -r.y * T;
      const z1 = -(r.y + r.h) * T;
      return [
        new Vector3(x0, y, z0),
        new Vector3(x1, y, z0),
        new Vector3(x1, y, z1),
        new Vector3(x0, y, z1),
        new Vector3(x0, y, z0),
      ];
    };
    if (rects.length) {
      const fill = this.overlayMat('ghost', colour, 0.32);
      for (const r of rects) {
        this.flat('ghost', r, fill, this.ghost);
        outline.push(box(r));
      }
      this.lines('ghost-outline', outline, colour, 1, this.ghost);
    }
    if (leadIn) {
      this.lines(
        'ghost-lead-in',
        [
          [
            new Vector3(leadIn.from[0] * T, y, -leadIn.from[1] * T),
            new Vector3(leadIn.to[0] * T, y, -leadIn.to[1] * T),
          ],
        ],
        '#f0d24a',
        1,
        this.ghost,
      );
    }
    if (moving) this.lines('moving', [box(moving)], '#f0b54a', 1, this.ghost);
  }

  /** Where a tile corner is on the canvas (CSS pixels), for labels drawn over the map. */
  screenOf(tx: number, ty: number): { x: number; y: number } {
    const p = Vector3.Project(
      new Vector3(tx * T, 0, -ty * T),
      Matrix.Identity(),
      this.scene.getTransformMatrix(),
      this.camera.viewport.toGlobal(this.canvas.clientWidth, this.canvas.clientHeight),
    );
    return { x: p.x, y: p.y };
  }

  dispose(): void {
    this.observer.disconnect();
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
    this.canvas.remove();
  }
}
