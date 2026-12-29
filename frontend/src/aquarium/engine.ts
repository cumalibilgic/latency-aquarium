import type { PlaybackClock } from '../domain/playback';
import type { SessionData } from '../domain/session';
import { Fish, type Tank } from './fish';
import { drawFish } from './fishArt';
import { clamp } from './math';
import { drawCaption, drawLabel, labelText } from './overlay';
import { Scene } from './scene';
import { separation } from './spacing';
import type { AquariumView2D, CaptureSurface, ExportOverlay } from './view';

const REDUCED_MOTION_REDRAW_MS = 500;
const SLOW_FRAME_MS = 26;
/** Horizontal room a name label needs next to its neighbour. */
const LABEL_REACH = 165;
const LABEL_HEIGHT = 36;

/** The Canvas 2D renderer. Works everywhere, including where WebGL does not. */
export class AquariumEngine implements AquariumView2D {
  readonly kind = '2d';
  private readonly ctx: CanvasRenderingContext2D;
  private readonly scene = new Scene();
  private readonly observer: ResizeObserver;
  private readonly frameListeners = new Set<() => void>();
  private fish: Fish[] = [];
  private session: SessionData | null = null;
  private clock: PlaybackClock | null = null;
  private seen: number[] = [];
  private tank: Tank = { width: 1, height: 1, floorY: 1, fishLength: 1 };
  private raf = 0;
  private last = 0;
  private time = 12;
  private lastDraw = 0;
  private dirty = true;
  private reducedMotion = false;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private overlay: ExportOverlay | null = null;
  private slowFrames = 0;
  private lowQuality = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available in this browser');
    this.ctx = ctx;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
    // Labels drawn before the font arrives would keep the fallback until resumed.
    void document.fonts?.ready.then(() => this.invalidate());
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.frameListeners.clear();
  }

  onFrame(listener: () => void): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  setSession(session: SessionData, clock: PlaybackClock): void {
    const sameTank =
      this.session?.targets.length === session.targets.length &&
      this.session.targets.every((t, i) => t.id === session.targets[i]!.id);
    this.session = session;
    this.clock = clock;
    if (!sameTank) {
      this.fish = session.targets.map((t, i) => new Fish(t.id, i, session.targets.length));
      this.layout();
      this.readConditions();
      this.fish.forEach((f) => f.settle(this.tank));
    }
    this.seen = session.series.map((s) => s.indexAt(clock.position));
    this.invalidate();
  }

  setReducedMotion(on: boolean): void {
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

  snapshot(overlay: ExportOverlay): HTMLCanvasElement {
    const still = document.createElement('canvas');
    still.width = this.canvas.width;
    still.height = this.canvas.height;
    const capture = this.startCapture(overlay);
    still.getContext('2d')!.drawImage(this.canvas, 0, 0);
    capture.stop();
    return still;
  }

  /** The 2D tank shows the overlay itself while it is being recorded. */
  startCapture(overlay: ExportOverlay): CaptureSurface {
    this.overlay = overlay;
    // The first captured frame must already show the overlay.
    this.drawNow();
    return {
      canvas: this.canvas,
      stop: () => {
        this.overlay = null;
        this.invalidate();
      },
    };
  }

  invalidate(): void {
    this.dirty = true;
  }

  /** Draw immediately, e.g. right before reading pixels for an export. */
  private drawNow(): void {
    this.readConditions();
    this.draw();
  }

  hitTest(x: number, y: number): string | null {
    let best: { id: string; distance: number } | null = null;
    for (const f of this.fish) {
      const dx = Math.abs(x - f.pose.x) / (f.pose.length * 0.62);
      const below = y > f.pose.y ? f.halfHeight + 42 : f.halfHeight + 12;
      const dy = Math.abs(y - f.pose.y) / below;
      const distance = Math.max(dx, dy);
      if (distance <= 1 && (!best || distance < best.distance)) best = { id: f.targetId, distance };
    }
    return best?.id ?? null;
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const dpr = this.lowQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.scene.resize(w, h, dpr);
    this.tank = { width: w, height: h, floorY: this.scene.floorY, fishLength: 1 };
    this.layout();
    // Setting the size cleared the canvas; repaint before the browser shows it.
    this.drawNow();
  }

  private layout(): void {
    const { width, height } = this.tank;
    const crowd = Math.sqrt(6 / Math.max(6, this.fish.length));
    this.tank.fishLength = clamp(Math.min(width * 0.16, height * 0.29) * crowd, 44, 210);
    this.fish.forEach((f) => f.place(this.tank));
  }

  private readConditions(): void {
    const { session, clock } = this;
    if (!session || !clock) return;
    this.fish.forEach((f, i) => {
      f.condition = session.series[i]!.stateAt(clock.position, session.durationMs).condition;
    });
  }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = this.last ? now - this.last : 16;
    this.last = now;
    this.clock?.tick(elapsed);
    for (const listener of this.frameListeners) listener();

    const playing = this.clock?.playing ?? false;
    if (this.reducedMotion) {
      if (!this.dirty && (!playing || now - this.lastDraw < REDUCED_MOTION_REDRAW_MS)) return;
      this.readConditions();
      this.fish.forEach((f) => f.rest(this.tank));
    } else if (playing) {
      const dt = Math.min(elapsed, 100) / 1000;
      this.time += dt;
      this.step(dt);
      this.watchFrameRate(elapsed);
    } else {
      if (!this.dirty) return;
      this.readConditions();
      this.fish.forEach((f) => f.settle(this.tank));
    }
    this.lastDraw = now;
    this.dirty = false;
    this.draw();
  };

  private step(dt: number): void {
    this.readConditions();
    this.scene.update(dt);
    const { session, clock } = this;
    this.fish.forEach((f, i) => {
      f.update(this.tank, dt, this.time);
      if (!session || !clock) return;
      // Every successful connection leaves a breath of bubbles.
      const index = session.series[i]!.indexAt(clock.position);
      const fresh = index === this.seen[i]! + 1;
      this.seen[i] = index;
      if (fresh && session.series[i]!.samples[index]!.status === 'ok') {
        const mouth = f.pose.x + f.pose.heading * f.pose.length * 0.48;
        this.scene.emitBubbles(mouth, f.pose.y, f.condition === 'recovering' ? 7 : 1);
      }
    });
    this.separate(dt);
  }

  /** Keep fish and their labels from piling up, mostly near the sand. */
  private separate(dt: number): void {
    for (let i = 0; i < this.fish.length; i++) {
      for (let j = i + 1; j < this.fish.length; j++) {
        const a = this.fish[i]!;
        const b = this.fish[j]!;
        const push = separation(a.pose, b.pose, {
          x: Math.max((a.pose.length + b.pose.length) * 0.56, LABEL_REACH),
          y: a.halfHeight + b.halfHeight + LABEL_HEIGHT,
        });
        if (!push) continue;
        a.nudge(-push.x * dt, -push.y * dt);
        b.nudge(push.x * dt, push.y * dt);
      }
    }
    const floor = this.tank.floorY - 8;
    for (const f of this.fish) {
      const margin = f.pose.length * 0.5;
      f.pose.x = clamp(f.pose.x, margin, this.tank.width - margin);
      f.pose.y = Math.min(f.pose.y, floor - f.halfHeight * 0.4);
    }
  }

  /** Drop to 1x resolution without light rays if the machine cannot keep up. */
  private watchFrameRate(elapsed: number): void {
    if (this.lowQuality || document.hidden || elapsed > 250) return;
    this.slowFrames = Math.max(0, this.slowFrames + (elapsed > SLOW_FRAME_MS ? 1 : -1));
    if (this.slowFrames > 90) {
      this.lowQuality = true;
      this.resize();
    }
  }

  private draw(): void {
    const { ctx, scene, time } = this;
    scene.drawBack(ctx, time, !this.lowQuality);
    const order = [...this.fish].sort((a, b) => a.pose.depth - b.pose.depth);
    for (const f of order) {
      if (f.targetId === this.selectedId) this.drawHalo(f);
      drawFish(ctx, f.species, f.pose);
    }
    scene.drawFront(ctx, time);
    for (const f of order) this.drawLabel(f);
    if (this.overlay) drawCaption(ctx, this.overlay.caption, this.tank.height);
  }

  private drawHalo(f: Fish): void {
    const { ctx } = this;
    const r = f.pose.length * 0.85;
    const g = ctx.createRadialGradient(f.pose.x, f.pose.y, 0, f.pose.x, f.pose.y, r);
    g.addColorStop(0, 'rgba(130,245,240,0.38)');
    g.addColorStop(1, 'rgba(130,245,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(f.pose.x - r, f.pose.y - r, r * 2, r * 2);
  }

  private drawLabel(f: Fish): void {
    const { session, clock } = this;
    if (!session || !clock) return;
    const text = labelText(session, this.fish.indexOf(f), clock.position, this.overlay?.anonymize);
    const active = f.targetId === this.selectedId || f.targetId === this.hoveredId;
    const label = { ...text, active, x: f.pose.x, top: f.pose.y + f.halfHeight + 10 };
    drawLabel(this.ctx, label, this.tank);
  }
}
