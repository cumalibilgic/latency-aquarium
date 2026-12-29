import { lerp } from '../math';

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Integer hash to 0-1. Stable across machines, so every tank looks the same. */
function hash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0-1. A `period` makes it repeat after that many cells. */
export function noise3(x: number, y: number, z: number, seed = 0, period = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const w = fade(z - zi);
  const wrap = (n: number) => (period ? ((n % period) + period) % period : n);
  const at = (i: number, j: number, k: number) => hash(wrap(xi + i), wrap(yi + j), wrap(zi + k), seed);
  return lerp(
    lerp(lerp(at(0, 0, 0), at(1, 0, 0), u), lerp(at(0, 1, 0), at(1, 1, 0), u), v),
    lerp(lerp(at(0, 0, 1), at(1, 0, 1), u), lerp(at(0, 1, 1), at(1, 1, 1), u), v),
    w,
  );
}

/** Layered noise around 0.5. */
export function fbm(x: number, y: number, z: number, octaves: number, seed = 0, period = 0): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  let scale = 1;
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise3(x * scale, y * scale, z * scale, seed + i * 17, period * scale);
    total += weight;
    weight *= 0.5;
    scale *= 2;
  }
  return sum / total;
}

/** Sharp crests instead of soft hills, 0-1. */
export function ridged(x: number, y: number, z: number, octaves: number, seed = 0, period = 0): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  let scale = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise3(x * scale, y * scale, z * scale, seed + i * 31, period * scale) * 2 - 1);
    sum += weight * n * n;
    total += weight;
    weight *= 0.5;
    scale *= 2;
  }
  return sum / total;
}
