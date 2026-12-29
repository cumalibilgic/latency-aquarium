import { clamp, lerp, mix, rgba, spline, TAU, type Rgb } from './math';
import type { Fin, Species } from './species';

export interface FishPose {
  x: number;
  y: number;
  /** Body length in CSS pixels. */
  length: number;
  /** -1 facing left, 1 facing right; values in between are mid-turn. */
  heading: number;
  tilt: number;
  /** Swim cycle in radians and how strongly the body bends. */
  phase: number;
  bend: number;
  /** 1 = full colour, 0 = drained. */
  vitality: number;
  alpha: number;
  /** 0 = far away in the haze, 1 = close to the glass. */
  depth: number;
  /** 0 = eye open, 1 = closed. */
  lid: number;
  /** Outline only, for targets without data. */
  ghost: number;
}

const DRAINED: Rgb = [104, 128, 152];
const HAZE: Rgb = [18, 74, 120];
const SEGMENTS = 20;
const NOSE_X = 0.46;
const BODY_LENGTH = 0.92;

interface Spine {
  x: Float64Array;
  mid: Float64Array;
  top: Float64Array;
  bottom: Float64Array;
}

const spine: Spine = {
  x: new Float64Array(SEGMENTS + 1),
  mid: new Float64Array(SEGMENTS + 1),
  top: new Float64Array(SEGMENTS + 1),
  bottom: new Float64Array(SEGMENTS + 1),
};

/** Travelling wave: the head barely moves, the tail base swings the most. */
const wave = (u: number, phase: number, bend: number) =>
  bend * (0.006 + 0.05 * u * u) * Math.sin(phase - u * 3.4);

function buildSpine(species: Species, pose: FishPose): void {
  for (let i = 0; i <= SEGMENTS; i++) {
    const u = i / SEGMENTS;
    const mid = wave(u, pose.phase, pose.bend);
    spine.x[i] = NOSE_X - u * BODY_LENGTH;
    spine.mid[i] = mid;
    spine.top[i] = mid - Math.max(0.004, spline(species.top, u));
    spine.bottom[i] = mid + Math.max(0.004, spline(species.bottom, u));
  }
}

function bodyPath(ctx: CanvasRenderingContext2D): void {
  const { x, top, bottom } = spine;
  ctx.beginPath();
  ctx.moveTo(NOSE_X + 0.012, spine.mid[0]!);
  for (let i = 0; i < SEGMENTS; i++) {
    ctx.quadraticCurveTo(x[i]!, top[i]!, (x[i]! + x[i + 1]!) / 2, (top[i]! + top[i + 1]!) / 2);
  }
  ctx.lineTo(x[SEGMENTS]!, top[SEGMENTS]!);
  ctx.lineTo(x[SEGMENTS]!, bottom[SEGMENTS]!);
  for (let i = SEGMENTS; i > 0; i--) {
    ctx.quadraticCurveTo(
      x[i]!,
      bottom[i]!,
      (x[i]! + x[i - 1]!) / 2,
      (bottom[i]! + bottom[i - 1]!) / 2,
    );
  }
  ctx.quadraticCurveTo(x[0]!, bottom[0]!, NOSE_X + 0.012, spine.mid[0]!);
  ctx.closePath();
}

const at = (values: Float64Array, u: number) => {
  const p = clamp(u, 0, 1) * SEGMENTS;
  const i = Math.min(Math.floor(p), SEGMENTS - 1);
  return lerp(values[i]!, values[i + 1]!, p - i);
};

/** Dorsal (`side` -1) and anal (`side` 1) fins grow out of the body outline. */
function drawFin(
  ctx: CanvasRenderingContext2D,
  fin: Fin,
  side: -1 | 1,
  pose: FishPose,
  color: Rgb,
): void {
  const edge = side < 0 ? spine.top : spine.bottom;
  const steps = 14;
  const base: [number, number][] = [];
  const tips: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const u = lerp(fin.from, fin.to, s);
    const rise = s < fin.peak ? s / fin.peak : (1 - s) / (1 - fin.peak);
    const h = fin.height * Math.sin((clamp(rise, 0, 1) * Math.PI) / 2) ** 0.8;
    const flutter = Math.sin(pose.phase * 0.8 - s * 4) * h * 0.13 * pose.bend;
    const bx = at(spine.x, u);
    const by = at(edge, u) - side * 0.014;
    base.push([bx, by]);
    tips.push([bx - h * fin.sweep + flutter, by + side * h]);
  }
  ctx.beginPath();
  base.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  for (let i = steps; i > 0; i--) {
    const [x, y] = tips[i]!;
    const [nx, ny] = tips[i - 1]!;
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  ctx.closePath();
  const root = at(edge, (fin.from + fin.to) / 2);
  const gradient = ctx.createLinearGradient(0, root, 0, root + side * fin.height);
  gradient.addColorStop(0, rgba(color, 0.95));
  gradient.addColorStop(1, rgba(mix(color, [255, 255, 255], 0.3), 0.5));
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  for (let i = 1; i < steps; i += 1) {
    ctx.moveTo(...base[i]!);
    ctx.lineTo(lerp(base[i]![0], tips[i]![0], 0.92), lerp(base[i]![1], tips[i]![1], 0.92));
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 0.004;
  ctx.stroke();
}

function drawTail(
  ctx: CanvasRenderingContext2D,
  species: Species,
  pose: FishPose,
  color: Rgb,
): void {
  const { kind, length, spread } = species.tail;
  const sway = Math.cos(pose.phase - 3.4) * pose.bend;
  ctx.save();
  ctx.translate(spine.x[SEGMENTS]! + 0.02, spine.mid[SEGMENTS]!);
  ctx.rotate(sway * 0.2);
  // Seen from the side, a sideways beat mostly shortens and widens the fin.
  ctx.scale(0.86 + 0.14 * Math.sin(pose.phase - 4.2) * Math.min(1, pose.bend), 1);
  const steps = 16;
  const edge: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * 2 - 1;
    const a = Math.abs(s);
    let r = length;
    let angle = s * spread;
    if (kind === 'fork') r *= 0.42 + 0.72 * a ** 1.5;
    else if (kind === 'fan') r *= 1 - 0.1 * a ** 3 + 0.025 * Math.cos(s * 14);
    else {
      r *= 0.94 + 0.08 * Math.cos(s * 9 + pose.phase * 0.5) - 0.16 * a ** 4;
      angle += Math.sin(pose.phase * 0.7 - 1.4 - s * 1.3) * 0.13 * pose.bend + 0.12;
    }
    edge.push([-Math.cos(angle) * r, Math.sin(angle) * r]);
  }
  const root = spine.bottom[SEGMENTS]! - spine.mid[SEGMENTS]!;
  const first = edge[0]!;
  const last = edge[steps]!;
  ctx.beginPath();
  ctx.moveTo(0.02, -root);
  ctx.quadraticCurveTo(first[0] * 0.45, first[1] * 0.35 - root * 0.4, first[0], first[1]);
  for (let i = 1; i < steps; i++) {
    const [x, y] = edge[i]!;
    const [nx, ny] = edge[i + 1]!;
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  ctx.lineTo(last[0], last[1]);
  ctx.quadraticCurveTo(last[0] * 0.45, last[1] * 0.35 + root * 0.4, 0.02, root);
  ctx.closePath();
  const gradient = ctx.createLinearGradient(0, 0, -length, 0);
  gradient.addColorStop(0, rgba(color, 1));
  gradient.addColorStop(0.5, rgba(color, 0.88));
  gradient.addColorStop(1, rgba(mix(color, [255, 255, 255], 0.35), 0.45));
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  for (let i = 1; i < steps; i++) {
    const [x, y] = edge[i]!;
    ctx.moveTo(x * 0.12, y * 0.12);
    ctx.quadraticCurveTo(x * 0.5, y * 0.42, x * 0.92, y * 0.92);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.17)';
  ctx.lineWidth = 0.0045;
  ctx.stroke();
  ctx.restore();
}

/** Vertical band across the body whose edges follow the bend. */
function band(ctx: CanvasRenderingContext2D, u: number, width: number, bow: number): void {
  const x0 = NOSE_X - (u - width / 2) * BODY_LENGTH;
  const x1 = NOSE_X - (u + width / 2) * BODY_LENGTH;
  const mid = at(spine.mid, u);
  ctx.beginPath();
  ctx.moveTo(x0, mid - 0.4);
  ctx.quadraticCurveTo(x0 + bow, mid, x0, mid + 0.4);
  ctx.lineTo(x1, mid + 0.4);
  ctx.quadraticCurveTo(x1 + bow, mid, x1, mid - 0.4);
  ctx.closePath();
}

function drawPattern(ctx: CanvasRenderingContext2D, species: Species, mark: Rgb, pose: FishPose) {
  switch (species.pattern) {
    case 'tang': {
      const y = at(spine.mid, 0.5);
      ctx.beginPath();
      ctx.moveTo(0.33, y - 0.09);
      ctx.bezierCurveTo(0.2, y - 0.24, -0.12, y - 0.24, -0.46, y - 0.03);
      ctx.lineTo(-0.46, y + 0.02);
      ctx.bezierCurveTo(-0.22, y + 0.05, -0.2, y + 0.13, -0.02, y + 0.08);
      ctx.bezierCurveTo(0.08, y + 0.04, 0.02, y - 0.07, 0.12, y - 0.09);
      ctx.bezierCurveTo(0.2, y - 0.1, 0.24, y - 0.05, 0.33, y - 0.09);
      ctx.fillStyle = rgba(mark, 0.82);
      ctx.fill();
      break;
    }
    case 'bands':
      for (const [u, w, bow] of [
        [0.27, 0.105, 0.05],
        [0.57, 0.12, 0.07],
        [0.93, 0.07, 0.01],
      ] as const) {
        band(ctx, u, w, bow);
        ctx.fillStyle = rgba(mark, 0.96);
        ctx.fill();
        ctx.strokeStyle = rgba([40, 14, 10], 0.65 * pose.vitality + 0.1);
        ctx.lineWidth = 0.013;
        ctx.stroke();
      }
      break;
    case 'bars':
      for (const [u, w, a] of [
        [0.13, 0.045, 0.75],
        [0.4, 0.075, 0.85],
        [0.7, 0.085, 0.85],
        [0.97, 0.05, 0.7],
      ] as const) {
        band(ctx, u, w, 0.03);
        ctx.fillStyle = rgba(mark, a);
        ctx.fill();
      }
      break;
    case 'shimmer':
      ctx.lineWidth = 0.007;
      for (let row = -2; row <= 2; row++) {
        ctx.beginPath();
        for (let i = 4; i <= SEGMENTS; i++) {
          const y = spine.mid[i]! + row * 0.04 * (1 - i / SEGMENTS / 2);
          if (i === 4) ctx.moveTo(spine.x[i]!, y);
          else ctx.lineTo(spine.x[i]!, y);
        }
        ctx.strokeStyle = rgba(mark, 0.34 - Math.abs(row) * 0.06);
        ctx.stroke();
      }
      break;
    case 'stripe':
      ctx.beginPath();
      for (let i = 2; i <= SEGMENTS; i++) ctx.lineTo(spine.x[i]!, spine.mid[i]! - 0.032);
      for (let i = SEGMENTS; i >= 2; i--) {
        ctx.lineTo(spine.x[i]!, spine.mid[i]! + 0.012 * Math.sin((i / SEGMENTS) * Math.PI) - 0.008);
      }
      ctx.closePath();
      ctx.fillStyle = rgba(mark, 0.92);
      ctx.fill();
      break;
    case 'spots':
      ctx.fillStyle = rgba(mark, 0.62);
      for (let i = 0; i < 26; i++) {
        // Golden-angle scatter: even coverage without visible rows.
        const r = 0.33 * Math.sqrt((i + 1) / 26);
        const a = i * 2.39996;
        const px = -0.07 + Math.cos(a) * r * 1.05;
        const u = (NOSE_X - px) / BODY_LENGTH;
        if (u < 0.3) continue;
        ctx.beginPath();
        ctx.arc(px, at(spine.mid, u) + Math.sin(a) * r * 0.72, 0.013 + (i % 4) * 0.0028, 0, TAU);
        ctx.fill();
      }
      break;
  }
}

function drawScales(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  for (let row = -5; row <= 5; row++) {
    for (let col = 0; col < 13; col++) {
      const u = 0.32 + col * 0.052 + (row & 1) * 0.026;
      const x = NOSE_X - u * BODY_LENGTH;
      const y = at(spine.mid, u) + row * 0.044;
      ctx.moveTo(x, y - 0.022);
      ctx.quadraticCurveTo(x - 0.026, y, x, y + 0.022);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 0.004;
  ctx.stroke();
}

function drawEye(ctx: CanvasRenderingContext2D, species: Species, pose: FishPose, skin: Rgb) {
  const u = 0.135;
  const x = NOSE_X - u * BODY_LENGTH;
  const y = at(spine.mid, u) - spline(species.top, u) * 0.26;
  const r = 0.034;
  const live = pose.vitality;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.18, 0, TAU);
  ctx.fillStyle = rgba(mix(DRAINED, [250, 253, 255], live), 1);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 0.004, y, r * 0.82, 0, TAU);
  ctx.fillStyle = '#0a1226';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 0.013, y - 0.012, r * 0.28, 0, TAU);
  ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.7 * live})`;
  ctx.fill();
  if (pose.lid > 0.02) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r * 1.22, 0, TAU);
    ctx.clip();
    ctx.fillStyle = rgba(skin, 1);
    ctx.fillRect(x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6 * pose.lid * 0.72);
    ctx.restore();
  }
}

function drawPectoral(ctx: CanvasRenderingContext2D, species: Species, pose: FishPose, color: Rgb) {
  const u = 0.33;
  ctx.save();
  ctx.translate(NOSE_X - u * BODY_LENGTH, at(spine.mid, u) + spline(species.bottom, u) * 0.36);
  ctx.rotate(-0.45 + Math.sin(pose.phase * 0.62) * 0.34 * Math.min(1, pose.bend + 0.25));
  ctx.beginPath();
  ctx.moveTo(0.012, -0.02);
  ctx.bezierCurveTo(-0.05, -0.05, -0.14, -0.036, -0.165, 0.012);
  ctx.bezierCurveTo(-0.14, 0.055, -0.05, 0.05, 0.012, 0.02);
  ctx.closePath();
  const gradient = ctx.createLinearGradient(0, 0, -0.16, 0);
  gradient.addColorStop(0, rgba(color, 0.95));
  gradient.addColorStop(1, rgba(mix(color, [255, 255, 255], 0.4), 0.5));
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(-0.015, i * 0.006);
    ctx.lineTo(-0.14, 0.008 + i * 0.015);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.004;
  ctx.stroke();
  ctx.restore();
}

export function drawFish(ctx: CanvasRenderingContext2D, species: Species, pose: FishPose): void {
  const haze = (1 - pose.depth) * 0.42;
  const tone = (c: Rgb) => mix(mix(mix(DRAINED, c, 0.12), c, pose.vitality), HAZE, haze);
  const p = species.palette;
  const body = tone(p.body);
  const back = tone(p.back);
  const belly = tone(p.belly);
  const fin = tone(p.fin);

  // A turn passes through a narrow front view instead of vanishing.
  const facing = pose.heading >= 0 ? 1 : -1;
  const width = facing * Math.max(0.16, Math.abs(pose.heading));

  buildSpine(species, pose);
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.scale(width * pose.length, pose.length);
  ctx.rotate(pose.tilt);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pose.ghost > 0.5) {
    ctx.globalAlpha = pose.alpha;
    bodyPath(ctx);
    ctx.fillStyle = 'rgba(120,170,205,0.12)';
    ctx.fill();
    ctx.setLineDash([0.035, 0.03]);
    ctx.strokeStyle = 'rgba(170,210,235,0.85)';
    ctx.lineWidth = 0.011;
    ctx.stroke();
    ctx.beginPath();
    const x = spine.x[SEGMENTS]!;
    ctx.moveTo(x, -0.03);
    ctx.lineTo(x - 0.2, -0.14);
    ctx.lineTo(x - 0.13, 0);
    ctx.lineTo(x - 0.2, 0.14);
    ctx.lineTo(x, 0.03);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.globalAlpha = pose.alpha;
  drawTail(ctx, species, pose, tone(p.tail));
  drawFin(ctx, species.dorsal, -1, pose, fin);
  drawFin(ctx, species.anal, 1, pose, fin);

  bodyPath(ctx);
  const top = -Math.max(...species.top);
  const bottom = Math.max(...species.bottom);
  const shade = ctx.createLinearGradient(0, top, 0, bottom);
  shade.addColorStop(0, rgba(back));
  shade.addColorStop(0.38, rgba(body));
  shade.addColorStop(0.72, rgba(mix(body, belly, 0.55)));
  shade.addColorStop(1, rgba(belly));
  ctx.fillStyle = shade;
  ctx.fill();

  ctx.save();
  ctx.clip();
  drawPattern(ctx, species, tone(p.mark), pose);
  drawScales(ctx);
  // Light falls from above; the belly picks up a little bounce from the sand.
  const light = ctx.createLinearGradient(0, top, 0, bottom);
  light.addColorStop(0, `rgba(190,245,255,${0.42 * pose.depth})`);
  light.addColorStop(0.22, 'rgba(190,245,255,0.06)');
  light.addColorStop(0.62, 'rgba(3,16,44,0)');
  light.addColorStop(1, 'rgba(3,16,44,0.42)');
  ctx.fillStyle = light;
  ctx.fillRect(-0.6, top - 0.1, 1.2, bottom - top + 0.2);
  // Gill cover.
  const gillX = NOSE_X - 0.245 * BODY_LENGTH;
  const gillY = at(spine.mid, 0.245);
  ctx.beginPath();
  ctx.ellipse(gillX + 0.055, gillY + 0.005, 0.07, spline(species.top, 0.245) * 0.72, 0, 2.2, 4.1);
  ctx.strokeStyle = 'rgba(3,16,44,0.3)';
  ctx.lineWidth = 0.009;
  ctx.stroke();
  ctx.restore();

  // Mouth.
  ctx.beginPath();
  ctx.moveTo(NOSE_X + 0.006, spine.mid[0]! + 0.008);
  ctx.quadraticCurveTo(NOSE_X - 0.022, spine.mid[0]! + 0.02, NOSE_X - 0.036, spine.mid[0]! + 0.016);
  ctx.strokeStyle = 'rgba(3,16,44,0.45)';
  ctx.lineWidth = 0.007;
  ctx.stroke();

  drawPectoral(ctx, species, pose, fin);
  drawEye(ctx, species, pose, body);
  ctx.restore();
}
