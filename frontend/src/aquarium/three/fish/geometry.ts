import { BufferAttribute, BufferGeometry, Color } from 'three';
import { clamp, lerp, spline } from '../../math';
import type { FinShape, Species3D } from './species';

/** Tells the shaders how a vertex moves and what it is made of. */
export const PART = { body: 0, eye: 1, median: 2, tail: 3, pectoral: 4, pelvic: 5 } as const;

/** Side-on window of the skin texture, in body lengths. */
export const SKIN = { length: 1.02, height: 0.72 } as const;

const RINGS = 56;
const SIDES = 36;

interface Vertex {
  /** Distance from the nose along the body, height, and distance from the middle plane. */
  s: number;
  y: number;
  z: number;
  u: number;
  v: number;
  part: number;
  hinge?: readonly [number, number, number];
  flex?: number;
  color?: Color;
}

class Builder {
  private readonly position: number[] = [];
  private readonly uv: number[] = [];
  private readonly part: number[] = [];
  private readonly hinge: number[] = [];
  private readonly flex: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  get count(): number {
    return this.part.length;
  }

  add(p: Vertex): void {
    this.position.push(0.5 - p.s, p.y, p.z);
    this.uv.push(p.u, p.v);
    this.part.push(p.part);
    const h = p.hinge ?? [p.s, p.y, p.z];
    this.hinge.push(0.5 - h[0], h[1], h[2]);
    this.flex.push(p.flex ?? 0);
    const c = p.color;
    this.color.push(c?.r ?? 1, c?.g ?? 1, c?.b ?? 1);
  }

  /** Vertices `start...` laid out as rows of `columns`. */
  sheet(start: number, rows: number, columns: number, flip = false, closed = false): void {
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < (closed ? columns : columns - 1); i++) {
        const a = start + j * columns + i;
        const b = start + j * columns + ((i + 1) % columns);
        const c = a + columns;
        const d = b + columns;
        if (flip) this.index.push(a, c, b, b, c, d);
        else this.index.push(a, b, c, b, d, c);
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    const attribute = (name: string, data: number[], size: number) =>
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    attribute('position', this.position, 3);
    attribute('uv', this.uv, 2);
    attribute('aPart', this.part, 1);
    attribute('aHinge', this.hinge, 3);
    attribute('aFlex', this.flex, 1);
    attribute('color', this.color, 3);
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** Rounds the very front, so the snout ends in a curve instead of a blade. */
function snout(s: number): number {
  const x = clamp(s / 0.075, 0, 1);
  return Math.sqrt(1 - (1 - x) * (1 - x));
}

export interface Outline {
  top(s: number): number;
  bottom(s: number): number;
  width(s: number): number;
}

export function outline(species: Species3D): Outline {
  const at = (points: readonly number[]) => (s: number) =>
    Math.max(0, spline(points, clamp(s, 0, 1))) * snout(s);
  return { top: at(species.top), bottom: at(species.bottom), width: at(species.width) };
}

/** Half-width of the body at a height, following the same cross-section as the mesh. */
function sideAt(shape: Outline, s: number, y: number): number {
  const half = y > 0 ? shape.top(s) : shape.bottom(s);
  const k = clamp(Math.abs(y) / Math.max(half, 1e-4), 0, 1);
  return shape.width(s) * Math.sqrt(1 - k * k) ** 0.92;
}

/** Body and eyes. */
export function buildBody(species: Species3D): BufferGeometry {
  const shape = outline(species);
  const builder = new Builder();
  for (let j = 0; j <= RINGS; j++) {
    // Rings sit closer together at the head, where the outline curves most.
    const t = j / RINGS;
    const s = lerp(t * t, t, 0.45 + 0.55 * t);
    const top = shape.top(s);
    const bottom = shape.bottom(s);
    const width = shape.width(s);
    for (let i = 0; i < SIDES; i++) {
      const angle = (i / SIDES) * Math.PI * 2;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const y = sin > 0 ? sin * top : sin * bottom;
      const z = width * Math.sign(cos) * Math.abs(cos) ** 0.92;
      builder.add({ s, y, z, u: s / SKIN.length, v: y / SKIN.height + 0.5, part: PART.body });
    }
  }
  builder.sheet(0, RINGS + 1, SIDES, false, true);

  const { eye } = species;
  const segments = 14;
  const slices = 18;
  for (const side of [1, -1]) {
    const start = builder.count;
    const z = sideAt(shape, eye.s, eye.y) - eye.r * 0.3;
    for (let j = 0; j <= segments; j++) {
      const polar = (j / segments) * Math.PI;
      for (let i = 0; i < slices; i++) {
        const around = (i / slices) * Math.PI * 2;
        const dx = Math.sin(polar) * Math.cos(around);
        const dy = Math.sin(polar) * Math.sin(around);
        const dz = Math.cos(polar);
        builder.add({
          s: eye.s + dx * eye.r,
          y: eye.y + dy * eye.r,
          z: side * (z + dz * eye.r * 0.72),
          // Measured from the optical axis: 0 in the middle of the pupil.
          u: dz > 0 ? dx : 2,
          v: dz > 0 ? dy : 2,
          part: PART.eye,
        });
      }
    }
    builder.sheet(start, segments + 1, slices, side < 0, true);
  }
  return builder.build();
}

function finHeight(fin: FinShape, a: number): number {
  const edge = a < fin.peak ? (a / fin.peak) ** fin.rise : ((1 - a) / (1 - fin.peak)) ** fin.fall;
  const notch = fin.notch ? 1 - fin.notch * Math.exp(-(((a - 0.56) / 0.12) ** 2)) : 1;
  return fin.height * edge * notch;
}

/** All fins as thin sheets. `uv.x` counts across the rays, `uv.y` runs from base to edge. */
export function buildFins(species: Species3D): BufferGeometry {
  const shape = outline(species);
  const builder = new Builder();
  const base = new Color(species.fin.base);
  const tip = new Color(species.fin.tip);
  const blend = (b: number) => base.clone().lerp(tip, b);

  const median = (fin: FinShape, side: 1 | -1) => {
    const columns = 34;
    const rows = 9;
    const start = builder.count;
    for (let j = 0; j < rows; j++) {
      const b = j / (rows - 1);
      for (let i = 0; i < columns; i++) {
        const a = i / (columns - 1);
        const s0 = lerp(fin.from, fin.to, a);
        const height = finHeight(fin, a);
        const root = (side > 0 ? shape.top(s0) : shape.bottom(s0)) - 0.012;
        const s = s0 + fin.sweep * height * b ** 1.35;
        const y = side * (root + (height + 0.012) * b);
        builder.add({
          s, y, z: 0,
          u: a * (fin.to - fin.from) * 46, v: b,
          part: PART.median, hinge: [s0, side * root, 0], flex: b, color: blend(b),
        });
      }
    }
    builder.sheet(start, rows, columns);
  };
  median(species.dorsal, 1);
  median(species.anal, -1);

  const { tail, tailColor } = species;
  {
    const columns = 33;
    const rows = 12;
    const start = builder.count;
    const root = shape.top(1);
    const inner = new Color(tailColor.base);
    const outer = new Color(tailColor.tip);
    const margin = new Color(tailColor.margin);
    for (let j = 0; j < rows; j++) {
      const b = j / (rows - 1);
      for (let i = 0; i < columns; i++) {
        const a = (i / (columns - 1)) * 2 - 1;
        const k = Math.abs(a);
        const length = tail.length * (1 - tail.fork * (1 - k ** 1.5)) + tail.streamer * k ** 9;
        const y = lerp(root * a, tail.spread * a, Math.sin((b * Math.PI) / 2) ** 0.9);
        const edge = clamp((k - (1 - tailColor.marginWidth)) / 0.05, 0, 1);
        builder.add({
          s: 0.975 + length * b, y, z: 0,
          u: a * 9, v: b * 0.86,
          part: PART.tail, hinge: [0.975, root * a, 0], flex: b,
          color: inner.clone().lerp(outer, b).lerp(margin, edge),
        });
      }
    }
    builder.sheet(start, rows, columns);
  }

  const { pectoral, pelvic } = species;
  for (const side of [1, -1]) {
    const columns = 15;
    const rows = 8;
    let start = builder.count;
    const hinge = [pectoral.s, pectoral.y, side * sideAt(shape, pectoral.s, pectoral.y) * 0.93] as const;
    for (let j = 0; j < rows; j++) {
      const b = j / (rows - 1);
      for (let i = 0; i < columns; i++) {
        const a = (i / (columns - 1)) * 2 - 1;
        const angle = a * pectoral.fan - 0.18;
        // The upper rays lead the stroke and are the longest.
        const reach = 0.52 + 0.48 * Math.sin(Math.PI * clamp(0.1 + (a + 1) * 0.31, 0, 0.62)) ** 1.6;
        const length = pectoral.length * 1.12 * reach * (0.06 + 0.94 * b);
        builder.add({
          s: hinge[0] + Math.cos(angle) * length,
          y: hinge[1] + Math.sin(angle) * length,
          z: hinge[2],
          u: a * 6, v: b,
          part: PART.pectoral, hinge, flex: b, color: blend(0.2 + 0.5 * b),
        });
      }
    }
    builder.sheet(start, rows, columns, side < 0);

    start = builder.count;
    const y0 = -shape.bottom(pelvic.s) + 0.014;
    const z0 = side * shape.width(pelvic.s) * 0.28;
    for (let j = 0; j < rows; j++) {
      const b = j / (rows - 1);
      for (let i = 0; i < 7; i++) {
        const a = i / 6;
        const taper = Math.sin(Math.PI * clamp(0.16 + b * 0.84, 0, 1)) ** 0.6;
        builder.add({
          s: pelvic.s + a * pelvic.width * (0.4 + taper) + b * pelvic.length * 0.72,
          y: y0 - b * pelvic.length * (0.7 - 0.16 * a),
          z: z0 + side * b * pelvic.length * 0.22,
          u: a * 4, v: b,
          part: PART.pelvic, hinge: [pelvic.s, y0, z0], flex: b, color: blend(b),
        });
      }
    }
    builder.sheet(start, rows, 7, side < 0);
  }
  return builder.build();
}
