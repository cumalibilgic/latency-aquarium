import { lerp } from '../math';

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Integer hash to 0-1. Stable across machines, so every tank looks the same. */
function hash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (n: number, period: number) => (period ? ((n % period) + period) % period : n);

/** Smooth value noise, 0-1. A `period` makes it repeat after that many cells. */
export function noise3(x: number, y: number, z: number, seed = 0, period = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const w = fade(z - zi);
  // Written out rather than looped: start-up calls this more than a million times.
  const x0 = wrap(xi, period);
  const x1 = wrap(xi + 1, period);
  const y0 = wrap(yi, period);
  const y1 = wrap(yi + 1, period);
  const z0 = wrap(zi, period);
  const near = lerp(
    lerp(hash(x0, y0, z0, seed), hash(x1, y0, z0, seed), u),
    lerp(hash(x0, y1, z0, seed), hash(x1, y1, z0, seed), u),
    v,
  );
  if (w === 0) return near;
  const z1 = wrap(zi + 1, period);
  const far = lerp(
    lerp(hash(x0, y0, z1, seed), hash(x1, y0, z1, seed), u),
    lerp(hash(x0, y1, z1, seed), hash(x1, y1, z1, seed), u),
    v,
  );
  return lerp(near, far, w);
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
