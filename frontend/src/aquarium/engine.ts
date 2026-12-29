import { anonymousName } from '../domain/anonymize';
import type { PlaybackClock } from '../domain/playback';
import type { SessionData } from '../domain/session';
import { CONDITION_LABEL, STATUS_LABEL, type Condition } from '../domain/types';
import { Fish, type Tank } from './fish';
import { drawFish } from './fishArt';
import { clamp, TAU } from './math';
import { Scene } from './scene';

const FONT = '"Figtree Variable", system-ui, sans-serif';
/** Status mark colours. Shape and wording carry the same information. */
export const CONDITION_COLOR: Record<Condition, string> = {
  waiting: '#a9c1d9',
  steady: '#4fe3c8',
  elevated: '#ffd166',
  high: '#ff9f5a',
  offline: '#ff7d8e',
  recovering: '#8fd0ff',
  nodata: '#a9c1d9',
};

const REDUCED_MOTION_REDRAW_MS = 500;
const SLOW_FRAME_MS = 26;
/** Horizontal room a name label needs next to its neighbour. */
const LABEL_REACH = 165;

export interface ExportOverlay {
  /** Replace names on fish labels. */
  anonymize: boolean;
  /** Burned into the picture so an export always says what it shows. */
  caption: string;
}

/**
 * Owns the canvas and the animation loop. React hands over a session and a
 * clock and never takes part in drawing a frame.
 */
export class AquariumEngine {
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

  /** Called after the clock moved, once per animation frame. */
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

  setOverlay(overlay: ExportOverlay | null): void {
    this.overlay = overlay;
    this.invalidate();
  }

  invalidate(): void {
    this.dirty = true;
  }

  /** Draw immediately, e.g. right before reading pixels for an export. */
  drawNow(): void {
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
        const reachX = Math.max((a.pose.length + b.pose.length) * 0.56, LABEL_REACH);
        const reachY = a.halfHeight + b.halfHeight + 26;
        const dx = b.pose.x - a.pose.x || 0.01;
        const dy = b.pose.y - a.pose.y || 0.01;
        const overlap = Math.min(1 - Math.abs(dx) / reachX, 1 - Math.abs(dy) / reachY);
        if (overlap <= 0) continue;
        const push = overlap * 95 * dt;
        a.nudge(-Math.sign(dx) * push, -Math.sign(dy) * push * 0.55);
        b.nudge(Math.sign(dx) * push, Math.sign(dy) * push * 0.55);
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
    if (this.overlay) this.drawCaption(this.overlay.caption);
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

  private labelText(f: Fish): [name: string, value: string] {
    const { session, clock } = this;
    const index = this.fish.indexOf(f);
    const series = session?.series[index];
    if (!series || !session || !clock) return ['', ''];
    const name = this.overlay?.anonymize ? anonymousName(index) : series.target.name;
    const { condition, sample } = series.stateAt(clock.position, session.durationMs);
    const measured = sample?.connectMs != null && condition !== 'nodata';
    return [
      name.length > 22 ? `${name.slice(0, 21)}…` : name,
      measured
        ? formatMs(sample.connectMs!)
        : condition === 'offline' && sample
          ? STATUS_LABEL[sample.status]
          : CONDITION_LABEL[condition],
    ];
  }

  private drawLabel(f: Fish): void {
    const { ctx } = this;
    const [name, value] = this.labelText(f);
    const active = f.targetId === this.selectedId || f.targetId === this.hoveredId;
    const color = CONDITION_COLOR[f.condition];
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.font = `600 12.5px ${FONT}`;
    const nameWidth = ctx.measureText(name).width;
    ctx.font = `700 12.5px ${FONT}`;
    const width = 26 + nameWidth + 8 + ctx.measureText(value).width + 11;
    const x = clamp(f.pose.x - width / 2, 6, Math.max(6, this.tank.width - width - 6));
    const y = clamp(f.pose.y + f.halfHeight + 10, 6, this.tank.height - 30);
    ctx.beginPath();
    ctx.roundRect(x, y, width, 24, 12);
    ctx.fillStyle = active ? 'rgba(3,18,46,0.9)' : 'rgba(3,18,46,0.68)';
    ctx.fill();
    ctx.lineWidth = active ? 1.6 : 1;
    ctx.strokeStyle = active ? 'rgba(130,245,240,0.95)' : 'rgba(150,215,240,0.2)';
    ctx.stroke();
    drawConditionGlyph(ctx, f.condition, x + 14, y + 12, color);
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillStyle = '#eaf6ff';
    ctx.fillText(name, x + 25, y + 12.5);
    ctx.font = `700 12.5px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x + 25 + nameWidth + 8, y + 12.5);
    ctx.restore();
  }

  private drawCaption(text: string): void {
    const { ctx, tank } = this;
    ctx.save();
    ctx.font = `600 13px ${FONT}`;
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width + 24;
    ctx.beginPath();
    ctx.roundRect(12, tank.height - 40, width, 28, 14);
    ctx.fillStyle = 'rgba(3,18,46,0.82)';
    ctx.fill();
    ctx.fillStyle = '#d5ecfa';
    ctx.fillText(text, 24, tank.height - 25.5);
    ctx.restore();
  }
}

export function formatMs(ms: number): string {
  return ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
}

/** Each condition has its own shape, so colour is never the only cue. */
export function drawConditionGlyph(
  ctx: CanvasRenderingContext2D,
  condition: Condition,
  x: number,
  y: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  switch (condition) {
    case 'steady':
      ctx.arc(0, 0, 4, 0, TAU);
      ctx.fill();
      break;
    case 'elevated':
      ctx.moveTo(0, -4.5);
      ctx.lineTo(5, 4);
      ctx.lineTo(-5, 4);
      ctx.closePath();
      ctx.fill();
      break;
    case 'high':
      ctx.rect(-4.5, -4.5, 9, 9);
      ctx.fill();
      break;
    case 'offline':
      ctx.moveTo(-3.5, -3.5);
      ctx.lineTo(3.5, 3.5);
      ctx.moveTo(3.5, -3.5);
      ctx.lineTo(-3.5, 3.5);
      ctx.stroke();
      break;
    case 'recovering':
      ctx.moveTo(0, 4);
      ctx.lineTo(0, -4);
      ctx.moveTo(-3.5, -0.8);
      ctx.lineTo(0, -4.3);
      ctx.lineTo(3.5, -0.8);
      ctx.stroke();
      break;
    default:
      ctx.arc(0, 0, 3.6, 0, TAU);
      ctx.stroke();
  }
  ctx.restore();
}
