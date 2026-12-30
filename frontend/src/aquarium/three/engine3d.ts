import {
  BackSide,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import type { PlaybackClock } from '../../domain/playback';
import type { SessionData } from '../../domain/session';
import { clamp } from '../math';
import { drawCaption, drawLabel, labelText } from '../overlay';
import type {
  AquariumView3D,
  CaptureSurface,
  ExportOverlay,
  Insets,
  LabelAnchor,
  Quality,
  SceneOptions,
} from '../view';
import { CameraRig } from './camera';
import { Caustics } from './caustics';
import { buildFishModel, Fish3D, type FishModel } from './fish/fish';
import { createSkin } from './fish/skin';
import { settleSchool, stepSchool, type Volume } from './fish/swim';
import { besideFish, chooseSides, layoutLabels, type Sides } from './labels';
import { Particles } from './particles';
import { Picker } from './picking';
import { Post } from './post';
import { AdaptiveQuality, pixelRatioFor, PROFILES } from './quality';
import { Reef } from './reef/reef';
import { floorAt } from './reef/terrain';
import { createWaterBody } from './surface';
import { createWaterUniforms } from './water';

const STANDARD_LENGTH = 2.75;
/** How quickly a new condition shows, in 1/seconds. Faster playback shortens it. */
const EASE = 1.15;
const REDUCED_REDRAW_MS = 500;
const PICTURE_LONG_EDGE = 1920;
const CLIP_LONG_EDGE = 1280;

export interface Engine3DOptions {
  /** The view cannot continue: the browser took the graphics context, or a shader failed. */
  onLost: (reason: string) => void;
  /** Reports the automatic choice, so the interface can show it. */
  onQuality: (quality: Quality) => void;
}

/**
 * The WebGL renderer: owns the canvas, the animation loop and every GPU
 * resource. Conditions come from the session; nothing here can change them.
 */
export class AquariumEngine3D implements AquariumView3D {
  readonly kind = '3d';
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly water = createWaterUniforms();
  private readonly caustics = new Caustics();
  private readonly reef: Reef;
  private readonly waterBody = createWaterBody(this.water);
  private readonly particles = new Particles(this.water);
  private readonly post: Post;
  private readonly sun = new DirectionalLight(0xfff1d6, 3.6);
  private readonly rig = new CameraRig();
  private readonly picker = new Picker();
  private readonly adaptive = new AdaptiveQuality();
  private environment: WebGLRenderTarget | null = null;
  private readonly models = new Map<number, FishModel>();
  private fish: Fish3D[] = [];
  private unpainted: FishModel[] = [];
  /** False until the shaders have compiled. Nothing is drawn and no data time passes before. */
  private ready = false;
  private compiling = false;
  private session: SessionData | null = null;
  private clock: PlaybackClock | null = null;
  private seen: number[] = [];
  private readonly volume: Volume = { minX: -7, maxX: 7, minZ: -2.6, maxZ: 2.2, maxY: 8.5, floorAt };

  private readonly frameListeners = new Set<() => void>();
  private readonly drawnListeners = new Set<(anchors: readonly LabelAnchor[]) => void>();
  private readonly observer: ResizeObserver;
  private readonly visibility: IntersectionObserver;
  private onScreen = true;
  private raf = 0;
  private stopped = false;
  private last = 0;
  private lastDraw = 0;
  private dirty = true;
  /** Time of the fish and of the water. Both are independent of the measurements. */
  private time = 0;
  private waterTime = 40;
  private width = 1;
  private height = 1;
  private pixelHeight = 1;
  /** Half the width of the swimming room and the standard fish length that fit the view. */
  private room = { half: 7, length: STANDARD_LENGTH };
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private options: SceneOptions = { quality: 'auto', waterMotion: true, cameraDrift: true };
  private reducedMotion = false;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private followedId: string | null = null;
  private capture: { canvas: HTMLCanvasElement; overlay: ExportOverlay; sides: Sides } | null = null;
  quality: Quality = 'high';

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly callbacks: Engine3DOptions,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
      console.error('Shader failed', gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment));
      this.stop('The graphics driver rejected a 3D effect.');
    };

    this.sun.position.copy(this.water.uSun.value).multiplyScalar(26);
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -15;
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = 15;
    this.sun.shadow.camera.near = 4;
    this.sun.shadow.camera.far = 44;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.radius = 3.5;
    this.scene.add(this.sun, this.sun.target, new HemisphereLight(0x9fe6ee, 0x2b3a3a, 0.5));
    this.environment = this.createEnvironment();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.85;

    this.reef = new Reef(this.water);
    this.scene.add(this.waterBody, this.reef.group, this.particles.group);
    this.post = new Post(this.water, PROFILES.high);
    this.applyQuality('high');

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.visibility = new IntersectionObserver(([entry]) => {
      this.onScreen = entry?.isIntersecting ?? true;
    });
    this.visibility.observe(canvas);
    canvas.addEventListener('webglcontextlost', this.lost);
    document.addEventListener('visibilitychange', this.wake);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Bright above, dark below: reflections and soft light for everything in the tank. */
  private createEnvironment(): WebGLRenderTarget {
    const surroundings = new Scene();
    const dome = new Mesh(new SphereGeometry(20, 32, 24), new MeshBasicMaterial({ side: BackSide }));
    dome.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDir;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDir = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDir;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          vec3 d = normalize(vDir);
          vec3 light = mix(vec3(0.05, 0.2, 0.28), vec3(0.42, 0.95, 1.05), smoothstep(0.0, 0.85, d.y));
          light = mix(light, vec3(0.075, 0.085, 0.08), 1.0 - smoothstep(-0.55, 0.05, d.y));
          light += vec3(3.4, 3.6, 3.3) * smoothstep(0.86, 0.98, dot(d, normalize(vec3(-0.36, 1.0, 0.4))));
          diffuseColor.rgb = light;`,
        );
    };
    surroundings.add(dome);
    const generator = new PMREMGenerator(this.renderer);
    const target = generator.fromScene(surroundings, 0.03);
    generator.dispose();
    dome.geometry.dispose();
    dome.material.dispose();
    return target;
  }

  dispose(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.visibility.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    document.removeEventListener('visibilitychange', this.wake);
    this.frameListeners.clear();
    this.drawnListeners.clear();
    this.fish.forEach((f) => f.dispose());
    for (const model of this.models.values()) {
      model.body.dispose();
      model.fins.dispose();
      model.skin.dispose();
    }
    this.models.clear();
    this.reef.dispose();
    this.waterBody.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      o.material.dispose();
    });
    this.particles.dispose();
    this.caustics.dispose();
    this.post.dispose();
    this.picker.dispose();
    this.environment?.dispose();
    this.sun.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private readonly lost = (event: Event): void => {
    event.preventDefault();
    this.stop('The browser stopped the 3D view.');
  };

  private stop(reason: string): void {
    if (this.stopped) return;
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    // Not from inside a draw call: the interface disposes this object in response.
    queueMicrotask(() => this.callbacks.onLost(reason));
  }

  /** Browsers stop animation frames in hidden tabs; repaint at once on return. */
  private readonly wake = (): void => {
    if (!document.hidden) this.invalidate();
  };

  /** What the graphics card holds right now. Used to check that nothing leaks. */
  get resources(): { geometries: number; textures: number; calls: number; triangles: number } {
    const { memory, render } = this.renderer.info;
    return { geometries: memory.geometries, textures: memory.textures, calls: render.calls, triangles: render.triangles };
  }

  onFrame(listener: () => void): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  onDrawn(listener: (anchors: readonly LabelAnchor[]) => void): () => void {
    this.drawnListeners.add(listener);
    this.invalidate();
    return () => this.drawnListeners.delete(listener);
  }

  setSession(session: SessionData, clock: PlaybackClock): void {
    const sameTank =
      this.session?.targets.length === session.targets.length &&
      this.session.targets.every((t, i) => t.id === session.targets[i]!.id);
    this.session = session;
    this.clock = clock;
    if (!sameTank) {
      for (const f of this.fish) {
        this.scene.remove(f.group);
        f.dispose();
      }
      this.fish = session.targets.map((t, i) => new Fish3D(t.id, i, session.targets.length, this.model(i), this.water));
      for (const f of this.fish) this.scene.add(f.group);
      if (this.ready) this.paintSkins();
      else this.compiling = false;
      this.layout(true);
      this.readConditions();
      settleSchool(this.swimmers, this.volume);
      if (this.followedId && !this.fish.some((f) => f.id === this.followedId)) this.follow(null);
      else this.follow(this.followedId);
    }
    this.seen = session.series.map((s) => s.indexAt(clock.position));
    this.invalidate();
  }

  private get swimmers() {
    return this.fish.map((f) => f.swimmer);
  }

  private model(index: number): FishModel {
    let model = this.models.get(index);
    if (!model) {
      model = buildFishModel(index, (species, hue) => createSkin(this.renderer, species, hue));
      this.models.set(index, model);
      this.unpainted.push(model);
    }
    return model;
  }

  private paintSkins(): void {
    for (const model of this.unpainted) model.skin.paint();
    this.unpainted = [];
  }

  /** Waits for the graphics driver, which compiles on threads of its own. */
  private prepared(): boolean {
    if (this.ready) return true;
    if (!this.session) return false;
    // Only now: the settings that arrive with the session replace some shaders.
    if (!this.compiling) {
      this.compiling = true;
      this.post.compile(this.renderer, this.scene, this.rig.camera);
    }
    // Missing from the published types, but what Three.js itself polls in compileAsync().
    const programs = (this.renderer.info.programs ?? []) as unknown as { isReady(): boolean }[];
    if (!programs.every((program) => program.isReady())) return false;
    this.becomeReady();
    return true;
  }

  private becomeReady(): void {
    this.ready = true;
    this.rig.place();
    this.paintSkins();
  }

  setReducedMotion(on: boolean): void {
    if (on !== this.reducedMotion && on) {
      this.fitRoom(1);
      this.readConditions();
      settleSchool(this.swimmers, this.volume);
    }
    this.reducedMotion = on;
    this.invalidate();
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.invalidate();
  }

  setHovered(id: string | null): void {
    if (id === this.hoveredId) return;
    this.hoveredId = id;
    this.invalidate();
  }

  setOptions(options: SceneOptions): void {
    this.options = options;
    this.rig.drift = options.cameraDrift;
    this.applyQuality(options.quality === 'auto' ? this.adaptive.level : options.quality);
    this.invalidate();
  }

  setInsets(insets: Insets): void {
    this.insets = insets;
    this.resize();
  }

  follow(id: string | null): void {
    this.followedId = id;
    for (const f of this.fish) f.swimmer.featured = f.id === id;
    const swimmer = this.fish.find((f) => f.id === id)?.swimmer;
    this.rig.follow(swimmer ? () => swimmer : null);
    this.invalidate();
  }

  orbit(dx: number, dy: number): void {
    this.rig.orbit(dx, dy);
    this.invalidate();
  }

  zoom(factor: number): void {
    this.rig.zoom(factor);
    this.invalidate();
  }

  resetCamera(): void {
    this.follow(null);
    this.rig.reset();
    this.invalidate();
  }

  invalidate(): void {
    this.dirty = true;
  }

  hitTest(x: number, y: number): string | null {
    return this.picker.pick((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, this.rig.camera, this.fish);
  }

  private applyQuality(quality: Quality): void {
    const profile = PROFILES[quality];
    this.quality = quality;
    this.post.setProfile(profile);
    this.water.uCausticStrength.value = profile.caustics ? 1 : 0;
    this.water.uCaustics.value = profile.caustics ? this.caustics.target.texture : null;
    this.caustics.setSize(profile.caustics);
    this.particles.setCount(profile.particles);
    this.reef.plants.setDensity(profile.plants);
    this.sun.castShadow = profile.shadows > 0;
    this.renderer.shadowMap.enabled = profile.shadows > 0;
    if (profile.shadows) this.sun.shadow.mapSize.set(profile.shadows, profile.shadows);
    this.callbacks.onQuality(quality);
    this.resize();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.rig.resize(w, h, this.insets);
    this.applyPixels(w, h, pixelRatioFor(PROFILES[this.quality], w, h, window.devicePixelRatio || 1));
    this.layout();
    // Changing the size cleared the canvas; repaint before the browser shows it.
    this.draw(0);
  }

  private applyPixels(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const pixels = { width: Math.floor(width * ratio), height: Math.floor(height * ratio) };
    this.post.resize(pixels.width, pixels.height);
    this.pixelHeight = pixels.height;
  }

  /** Fit the swimming room and the fish to what the camera can see. */
  private layout(atOnce = false): void {
    if (!this.fish.length) return;
    const crowd = Math.sqrt(6 / Math.max(6, this.fish.length));
    const narrow = clamp(this.rig.aspect / 1.3, 0.72, 1);
    const length = STANDARD_LENGTH * crowd * narrow;
    const half = clamp(this.rig.halfWidthAt(this.volume.maxZ) - length * 0.72, 1.6, 8.6);
    this.volume.maxY = 8.7;
    this.room = { half, length };
    if (atOnce || !this.ready || this.reducedMotion) {
      this.fitRoom(1);
      for (const { swimmer } of this.fish) swimmer.confine(this.volume);
    }
    if (this.reducedMotion) settleSchool(this.swimmers, this.volume);
  }

  /** Move towards the wanted room by a share of what is missing, so nobody is pushed by a jumping wall. */
  private fitRoom(share: number): void {
    const { volume, room } = this;
    volume.maxX += (room.half - volume.maxX) * share;
    volume.minX = -volume.maxX;
    for (const { swimmer } of this.fish) {
      swimmer.length += (room.length * swimmer.species.size - swimmer.length) * share;
    }
  }

  private readConditions(): void {
    const { session, clock } = this;
    if (!session || !clock) return;
    this.fish.forEach((f, i) => {
      f.swimmer.condition = session.series[i]!.stateAt(clock.position, session.durationMs).condition;
    });
  }

  private readonly frame = (now: number): void => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = this.last ? now - this.last : 16;
    this.last = now;
    if (!this.prepared()) return;
    this.clock?.tick(elapsed);
    for (const listener of this.frameListeners) listener();
    // Playback goes on while the tank is scrolled away; drawing does not.
    if (!this.onScreen && !this.capture) return;

    if (this.reducedMotion) {
      const playing = this.clock?.playing ?? false;
      if (!this.dirty && (!playing || now - this.lastDraw < REDUCED_REDRAW_MS)) return;
      this.readConditions();
      settleSchool(this.swimmers, this.volume);
      this.draw(0);
    } else {
      if (this.options.quality === 'auto' && !document.hidden && this.adaptive.feed(elapsed)) {
        this.applyQuality(this.adaptive.level);
      }
      const dt = Math.min(elapsed, 100) / 1000;
      this.step(dt);
      this.draw(dt);
    }
    this.lastDraw = now;
    this.dirty = false;
  };

  /** Fish keep swimming while playback is paused; their conditions stand still. */
  private step(dt: number): void {
    this.time += dt;
    this.fitRoom(1 - Math.exp(-dt * 3));
    this.readConditions();
    const { session, clock } = this;
    const speed = clock?.playing ? clock.speed : 1;
    stepSchool(this.swimmers, this.volume, dt, this.time, EASE * Math.max(1, speed) ** 0.7);
    if (session && clock) {
      this.fish.forEach(({ swimmer: s }, i) => {
        // Every successful connection leaves a breath of bubbles.
        const index = session.series[i]!.indexAt(clock.position);
        const fresh = index === this.seen[i]! + 1;
        this.seen[i] = index;
        if (!fresh || session.series[i]!.samples[index]!.status !== 'ok') return;
        const reach = s.length * 0.52;
        this.particles.emit(
          s.x + Math.cos(s.yaw) * reach, s.y + 0.04, s.z - Math.sin(s.yaw) * reach,
          s.condition === 'recovering' ? 7 : 1, s.condition === 'recovering' ? 0.085 : 0.055,
        );
      });
    }
    if (this.options.waterMotion) this.waterTime += dt;
    this.particles.update(dt, this.options.waterMotion);
  }

  private draw(dt: number): void {
    if (!this.ready) return;
    this.water.uTime.value = this.waterTime;
    for (const f of this.fish) {
      f.apply(f.id === this.selectedId ? 1 : f.id === this.hoveredId ? 0.6 : 0, dt || 1);
    }
    this.rig.update(dt, this.reducedMotion);
    this.particles.setScale((this.rig.camera.projectionMatrix.elements[5]! * this.pixelHeight) / 2);
    this.renderer.info.reset();
    if (PROFILES[this.quality].caustics) this.caustics.render(this.renderer, this.waterTime);
    this.post.render(this.renderer, this.scene, this.rig.camera);
    const anchors = this.anchors(this.width, this.height);
    for (const listener of this.drawnListeners) listener(anchors);
    if (this.capture) this.compose(this.capture.canvas, this.capture.overlay, this.capture.sides, anchors);
  }

  private anchors(width: number, height: number): LabelAnchor[] {
    const { camera } = this.rig;
    const point = new Vector3();
    return this.fish.map(({ id, swimmer: s }) => {
      point.set(s.x, s.y, s.z).project(camera);
      const x = (point.x * 0.5 + 0.5) * width;
      const y = (0.5 - point.y * 0.5) * height;
      const visible = point.z < 1;
      point.set(s.x, s.y - s.drop * s.length, s.z).project(camera);
      const drop = (0.5 - point.y * 0.5) * height - y;
      const scale = drop / (s.drop * s.length);
      const top = Math.max(...s.species.top) + s.species.dorsal.height * 0.6;
      const half = (0.6 * Math.abs(Math.cos(s.yaw)) + 0.1) * s.length * scale;
      return { id, x, y, drop, rise: top * s.length * scale, half, visible };
    });
  }

  /** Copy the free part of the view and burn in what the HTML labels show. */
  private compose(canvas: HTMLCanvasElement, overlay: ExportOverlay, sides: Sides, anchors: readonly LabelAnchor[]): void {
    const { session, clock } = this;
    const ctx = canvas.getContext('2d');
    if (!ctx || !session || !clock) return;
    const { free } = this.rig;
    const ratio = this.canvas.width / this.width;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(
      this.canvas,
      free.x * ratio, free.y * ratio, free.width * ratio, free.height * ratio,
      0, 0, canvas.width, canvas.height,
    );
    // Lay out in CSS pixels, so text keeps its size relative to the picture.
    const scale = canvas.width / free.width;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const texts = anchors.map((_, i) => labelText(session, i, clock.position, overlay.anonymize));
    const shown = anchors.flatMap((a, i) => {
      const x = a.x - free.x;
      const y = a.y - free.y;
      if (!a.visible || x < 0 || x > free.width || y < 0 || y > free.height) return [];
      const width = 60 + (texts[i]!.name.length + texts[i]!.value.length) * 7;
      return [{ ...a, x, y, width, height: 24 }];
    });
    const area = { left: 8, top: 8, right: free.width - 8, bottom: free.height - 48 };
    chooseSides(shown, area, sides);
    const places = layoutLabels(shown.map((s) => besideFish(s, sides)), area);
    anchors.forEach((a, i) => {
      const place = places.get(a.id);
      if (place) drawLabel(ctx, { ...texts[i]!, x: place.x, top: place.y, active: a.id === this.selectedId }, free);
    });
    drawCaption(ctx, overlay.caption, free.height);
  }

  private surfaceFor(longEdge: number): HTMLCanvasElement {
    const { width, height } = this.rig.free;
    const scale = longEdge / Math.max(width, height);
    const canvas = document.createElement('canvas');
    // Video encoders want even sizes.
    canvas.width = Math.round((width * scale) / 2) * 2;
    canvas.height = Math.round((height * scale) / 2) * 2;
    return canvas;
  }

  /**
   * Draw one extra frame at picture size and copy it in the same task. The
   * drawing buffer is still intact then, so it never has to be preserved.
   */
  snapshot(overlay: ExportOverlay): HTMLCanvasElement {
    if (!this.ready) this.becomeReady();
    const picture = this.surfaceFor(PICTURE_LONG_EDGE);
    const { width, height } = this;
    this.applyPixels(width, height, Math.min(picture.width / this.rig.free.width, 3));
    this.capture = { canvas: picture, overlay, sides: new Map() };
    try {
      this.draw(0);
    } finally {
      this.capture = null;
      this.resize();
    }
    return picture;
  }

  startCapture(overlay: ExportOverlay): CaptureSurface {
    const canvas = this.surfaceFor(CLIP_LONG_EDGE);
    const capture = { canvas, overlay, sides: new Map() as Sides };
    this.capture = capture;
    this.draw(0);
    return {
      canvas,
      stop: () => {
        if (this.capture === capture) this.capture = null;
        // Give the pixels back at once instead of waiting for garbage collection.
        canvas.width = canvas.height = 0;
      },
    };
  }
}
