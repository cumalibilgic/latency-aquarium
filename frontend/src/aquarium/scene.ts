import { seededRandom } from '../domain/demo';
import { lerp, mix, rgba, TAU, type Rgb } from './math';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return [canvas, canvas.getContext('2d')!];
}

function glowSprite(color: Rgb): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, rgba(color, 1));
  g.addColorStop(0.25, rgba(color, 0.55));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

function bubbleSprite(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(48, 48);
  const g = ctx.createRadialGradient(24, 24, 8, 24, 24, 22);
  g.addColorStop(0, 'rgba(160,230,255,0.04)');
  g.addColorStop(0.8, 'rgba(160,230,255,0.16)');
  g.addColorStop(0.95, 'rgba(215,248,255,0.75)');
  g.addColorStop(1, 'rgba(215,248,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 48, 48);
  ctx.beginPath();
  ctx.ellipse(17, 16, 5, 3, -0.7, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
  return canvas;
}

/** A soft-edged shaft of light; far cheaper to stretch than to blur every frame. */
function raySprite(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(96, 256);
  const across = ctx.createLinearGradient(0, 0, 96, 0);
  across.addColorStop(0, 'rgba(140,235,255,0)');
  across.addColorStop(0.35, 'rgba(150,238,255,0.55)');
  across.addColorStop(0.5, 'rgba(190,248,255,0.9)');
  across.addColorStop(0.7, 'rgba(150,238,255,0.4)');
  across.addColorStop(1, 'rgba(140,235,255,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 96, 256);
  ctx.globalCompositeOperation = 'destination-in';
  const down = ctx.createLinearGradient(0, 0, 0, 256);
  down.addColorStop(0, 'rgba(0,0,0,1)');
  down.addColorStop(0.45, 'rgba(0,0,0,0.45)');
  down.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = down;
  ctx.fillRect(0, 0, 96, 256);
  return canvas;
}

interface Kelp {
  x: number;
  height: number;
  phase: number;
  width: number;
  color: Rgb;
}

interface Mote {
  x: number;
  y: number;
  depth: number;
  phase: number;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  phase: number;
  age: number;
}

const MAX_BUBBLES = 140;

/** Water, light, plants and bubbles: everything in the tank except the fish. */
export class Scene {
  private readonly random = seededRandom(20260);
  private readonly mote = glowSprite([150, 240, 250]);
  private readonly bubble = bubbleSprite();
  private readonly ray = raySprite();
  private backdrop: HTMLCanvasElement | null = null;
  private vignette: HTMLCanvasElement | null = null;
  private backKelp: Kelp[] = [];
  private frontKelp: Kelp[] = [];
  private motes: Mote[] = [];
  private bubbles: Bubble[] = [];
  private nextAmbient = 0;
  private w = 1;
  private h = 1;

  get floorY(): number {
    return this.h * 0.86;
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.backdrop = this.paintBackdrop(dpr);
    this.vignette = this.paintVignette();
    this.bubbles = [];

    const random = seededRandom(77);
    const strand = (x: number, scale: number, color: Rgb): Kelp => ({
      x,
      height: h * scale * (0.7 + random() * 0.5),
      phase: random() * TAU,
      width: 5 + random() * 5,
      color,
    });
    const clusters = [0.07, 0.2, 0.34, 0.71, 0.83, 0.94];
    this.backKelp = clusters.flatMap((c, i) =>
      Array.from({ length: w < 600 ? 2 : 4 }, (_, k) =>
        strand(
          w * c + (k - 1.5) * 15 + random() * 10,
          i % 5 === 0 ? 0.46 : 0.26,
          mix([10, 92, 112], [28, 150, 128], random()),
        ),
      ),
    );
    this.frontKelp = [-0.005, 0.022, 0.05, 0.955, 0.98, 1.004].map((x) =>
      strand(w * x, 0.44, [4, 34, 58]),
    );
    this.motes = Array.from({ length: Math.round(Math.min(110, (w * h) / 9000)) }, () => ({
      x: random(),
      y: random(),
      depth: random(),
      phase: random() * TAU,
    }));
  }

  private paintBackdrop(dpr: number): HTMLCanvasElement {
    const { w, h } = this;
    const [canvas, ctx] = makeCanvas(w * dpr, h * dpr);
    ctx.scale(dpr, dpr);
    const random = seededRandom(4242);

    const water = ctx.createLinearGradient(0, 0, 0, h);
    water.addColorStop(0, '#1580a6');
    water.addColorStop(0.16, '#0d5c8c');
    water.addColorStop(0.48, '#083665');
    water.addColorStop(0.8, '#05204a');
    water.addColorStop(1, '#041534');
    ctx.fillStyle = water;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.42, -h * 0.1, 0, w * 0.42, -h * 0.1, h * 1.05);
    glow.addColorStop(0, 'rgba(120,244,240,0.55)');
    glow.addColorStop(0.35, 'rgba(52,190,214,0.22)');
    glow.addColorStop(1, 'rgba(20,110,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Rock ridges fade into the water with distance.
    const ridge = (base: number, amp: number, color: Rgb, alpha: number) => {
      const p = [random() * 9, random() * 9, random() * 9] as const;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 6; x += 6) {
        const n = (x / w) * TAU;
        const y =
          Math.sin(n * 1.1 + p[0]) * 0.55 +
          Math.sin(n * 2.7 + p[1]) * 0.3 +
          Math.sin(n * 6.3 + p[2]) * 0.12;
        ctx.lineTo(x, h * (base - amp * Math.max(-0.5, y)));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, h * (base - amp), 0, h);
      fill.addColorStop(0, rgba(color, alpha));
      fill.addColorStop(1, rgba(mix(color, [3, 20, 46], 0.6), alpha));
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ridge(0.72, 0.17, [18, 92, 136], 0.42);
    ridge(0.79, 0.13, [11, 66, 108], 0.62);
    ridge(0.86, 0.09, [8, 48, 84], 0.85);

    // Sand.
    const sandY = (x: number) =>
      h * (0.875 + 0.012 * Math.sin((x / w) * 7) + 0.007 * Math.sin((x / w) * 17 + 2));
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) ctx.lineTo(x, sandY(x));
    ctx.lineTo(w, h);
    ctx.closePath();
    const sand = ctx.createLinearGradient(0, h * 0.86, 0, h);
    sand.addColorStop(0, '#3d7f97');
    sand.addColorStop(0.3, '#235a7c');
    sand.addColorStop(1, '#0a2850');
    ctx.fillStyle = sand;
    ctx.fill();
    for (let i = 0; i < w * 0.9; i++) {
      const x = random() * w;
      const y = lerp(sandY(x) + 3, h, random());
      ctx.fillStyle = random() > 0.5 ? 'rgba(190,240,245,0.13)' : 'rgba(2,14,38,0.2)';
      ctx.fillRect(x, y, 1 + random() * 1.6, 1);
    }

    const unit = Math.min(h, w * 0.75);
    for (const [x, size] of [
      [0.13, 0.12],
      [0.185, 0.07],
      [0.62, 0.075],
      [0.79, 0.13],
      [0.87, 0.085],
    ] as const) {
      this.paintRock(ctx, x * w, sandY(x * w) + h * 0.025, size * unit, random);
    }
    const corals: [number, number, Rgb][] = [
      [0.235, 0.12, [226, 104, 134]],
      [0.09, 0.1, [84, 210, 196]],
      [0.575, 0.085, [240, 150, 104]],
      [0.735, 0.1, [150, 122, 232]],
      [0.9, 0.12, [226, 104, 134]],
    ];
    for (const [x, size, color] of corals) {
      const y = sandY(x * w) + h * 0.03;
      const tint = mix(color, [9, 58, 100], 0.42);
      for (let k = -2; k <= 2; k++) {
        this.paintCoral(ctx, x * w + k * 3, y, -Math.PI / 2 + k * 0.3, size * unit * 0.36, 5, tint, random);
      }
    }
    return canvas;
  }

  private paintRock(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    random: () => number,
  ): void {
    const points = Array.from({ length: 9 }, (_, i) => {
      const a = Math.PI + (i / 8) * Math.PI;
      const r = size * (0.78 + random() * 0.32);
      return [x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 0.8] as const;
    });
    ctx.beginPath();
    ctx.moveTo(points[0]![0], y);
    for (let i = 0; i < points.length - 1; i++) {
      const [px, py] = points[i]!;
      const [nx, ny] = points[i + 1]!;
      ctx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
    }
    ctx.lineTo(points.at(-1)![0], y);
    ctx.closePath();
    const g = ctx.createLinearGradient(x - size * 0.4, y - size, x + size * 0.5, y);
    g.addColorStop(0, '#3b88a4');
    g.addColorStop(0.35, '#1a4f78');
    g.addColorStop(1, '#071f44');
    ctx.fillStyle = g;
    ctx.fill();
  }

  private paintCoral(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    length: number,
    level: number,
    color: Rgb,
    random: () => number,
  ): void {
    if (level === 0) return;
    const nx = x + Math.cos(angle) * length;
    const ny = y + Math.sin(angle) * length;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(nx, ny);
    ctx.lineCap = 'round';
    ctx.lineWidth = level * 1.35;
    ctx.strokeStyle = rgba(mix(color, [255, 255, 255], (5 - level) * 0.07));
    ctx.stroke();
    const spread = 0.24 + random() * 0.22;
    const shrink = 0.68 + random() * 0.12;
    this.paintCoral(ctx, nx, ny, angle - spread, length * shrink, level - 1, color, random);
    this.paintCoral(ctx, nx, ny, angle + spread, length * shrink, level - 1, color, random);
  }

  private paintVignette(): HTMLCanvasElement {
    const [canvas, ctx] = makeCanvas(this.w / 4, this.h / 4);
    const { width: w, height: h } = canvas;
    const g = ctx.createRadialGradient(w / 2, h * 0.42, h * 0.35, w / 2, h * 0.5, w * 0.72);
    g.addColorStop(0, 'rgba(2,10,30,0)');
    g.addColorStop(1, 'rgba(2,10,30,0.62)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return canvas;
  }

  emitBubbles(x: number, y: number, count: number): void {
    for (let i = 0; i < count && this.bubbles.length < MAX_BUBBLES; i++) {
      this.bubbles.push({
        x: x + (this.random() - 0.5) * 8,
        y: y + (this.random() - 0.5) * 6,
        r: 1.6 + this.random() ** 2 * 4.6,
        phase: this.random() * TAU,
        age: 0,
      });
    }
  }

  update(dt: number): void {
    this.nextAmbient -= dt;
    if (this.nextAmbient <= 0) {
      this.nextAmbient = 0.25 + this.random() * 1.1;
      const x = this.random() > 0.45 ? 0.795 : 0.155;
      this.emitBubbles(this.w * x, this.floorY, 1 + Math.floor(this.random() * 3));
    }
    for (const b of this.bubbles) {
      b.age += dt;
      b.y -= (24 + b.r * 9) * dt;
      b.x += Math.sin(b.age * 3.2 + b.phase) * 9 * dt;
    }
    this.bubbles = this.bubbles.filter((b) => b.y > 8);
  }

  drawBack(ctx: CanvasRenderingContext2D, time: number, rays: boolean): void {
    const { w, h } = this;
    if (this.backdrop) ctx.drawImage(this.backdrop, 0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (rays) {
      for (let i = 0; i < 9; i++) {
        const sway = Math.sin(time * 0.13 + i * 1.7);
        ctx.save();
        ctx.translate(w * (0.02 + i * 0.115) + sway * w * 0.025, -h * 0.06);
        ctx.rotate(0.3 - i * 0.055 + sway * 0.03);
        ctx.globalAlpha = 0.05 + 0.1 * (0.5 + 0.5 * Math.sin(time * 0.31 + i * 2.3));
        const width = w * (0.06 + 0.035 * Math.sin(i * 5.1));
        ctx.drawImage(this.ray, -width / 2, 0, width, h * 1.02);
        ctx.restore();
      }
    }
    this.drawMotes(ctx, time, 0, 0.6);
    ctx.restore();
    for (const k of this.backKelp) this.drawKelp(ctx, k, time, 0.78);
    this.drawCaustics(ctx, time);
  }

  drawFront(ctx: CanvasRenderingContext2D, time: number): void {
    const { w, h } = this;
    for (const b of this.bubbles) {
      const fade = Math.min(1, b.age * 4) * Math.min(1, b.y / 40);
      ctx.globalAlpha = 0.85 * fade;
      ctx.drawImage(this.bubble, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.drawMotes(ctx, time, 0.6, 1);
    this.drawSurface(ctx, time);
    ctx.restore();
    for (const k of this.frontKelp) this.drawKelp(ctx, k, time * 0.8, 0.92);
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, w, h);
  }

  private drawMotes(ctx: CanvasRenderingContext2D, time: number, from: number, to: number): void {
    const { w, h } = this;
    for (const m of this.motes) {
      if (m.depth < from || m.depth >= to) continue;
      const speed = 0.0025 + m.depth * 0.006;
      const x = ((m.x + time * speed + Math.sin(time * 0.2 + m.phase) * 0.006) % 1) * w;
      const y = ((((m.y - time * speed * 0.45) % 1) + 1) % 1) * h * 0.9;
      const r = 1.2 + m.depth * m.depth * 4.2;
      ctx.globalAlpha = 0.16 + 0.22 * (0.5 + 0.5 * Math.sin(time * 0.8 + m.phase));
      ctx.drawImage(this.mote, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  private drawKelp(ctx: CanvasRenderingContext2D, k: Kelp, time: number, alpha: number): void {
    const base = this.h * 0.9;
    const steps = 13;
    const xAt = (s: number) =>
      k.x +
      Math.sin(time * 0.55 + k.phase + s * 2.6) * 17 * s * s +
      Math.sin(time * 0.23 + k.phase * 2) * 13 * s;
    ctx.fillStyle = rgba(k.color, alpha);
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      ctx.lineTo(xAt(s) - k.width * 0.3 * (1 - s), base - s * k.height);
    }
    for (let i = steps; i >= 0; i--) {
      const s = i / steps;
      ctx.lineTo(xAt(s) + k.width * 0.3 * (1 - s), base - s * k.height);
    }
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    for (let i = 1; i <= steps; i++) {
      const s = i / steps;
      const side = i % 2 ? 1 : -1;
      const x = xAt(s);
      const y = base - s * k.height;
      const len = k.width * (2.7 - s * 1.5);
      const lift = 4 + Math.sin(time * 0.7 + k.phase + i) * 3;
      ctx.moveTo(x, y + 3);
      ctx.quadraticCurveTo(x + side * len * 0.7, y + 5 - lift, x + side * len, y - lift * 1.9);
      ctx.quadraticCurveTo(x + side * len * 0.35, y - lift, x, y - 3);
    }
    ctx.fill();
  }

  /** Dancing light net on the sand. */
  private drawCaustics(ctx: CanvasRenderingContext2D, time: number): void {
    const { w, h } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let row = 0; row < 10; row++) {
      // Neighbouring rows run in opposite directions and cross into a net.
      const depth = (row >> 1) / 4;
      const way = row % 2 ? -1 : 1;
      const y0 = h * lerp(0.888, 0.99, depth ** 1.2);
      const amp = lerp(2, 9, depth);
      const freq = lerp(0.05, 0.022, depth);
      ctx.beginPath();
      for (let x = 0; x <= w + 9; x += 9) {
        const y =
          y0 +
          amp *
            way *
            Math.sin(x * freq + time * 0.5 * way + row * 1.3) *
            (0.6 + 0.4 * Math.sin(x * freq * 0.43 - time * 0.45 + row));
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const glow = 0.035 + 0.02 * Math.sin(time * 0.9 + row * 1.9);
      ctx.strokeStyle = `rgba(140,240,245,${glow})`;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Underside of the water surface. */
  private drawSurface(ctx: CanvasRenderingContext2D, time: number): void {
    const { w } = this;
    for (let layer = 0; layer < 3; layer++) {
      const depth = 9 + layer * 8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= w + 10; x += 10) {
        ctx.lineTo(
          x,
          depth +
            Math.sin(x * 0.012 + time * (0.8 - layer * 0.17) + layer * 2) * 4.5 +
            Math.sin(x * 0.031 - time * 0.6 + layer) * 2.2,
        );
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = `rgba(150,245,250,${0.11 - layer * 0.025})`;
      ctx.fill();
    }
  }
}
