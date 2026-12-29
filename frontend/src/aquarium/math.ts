export type Rgb = readonly [number, number, number];

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Frame-rate independent easing towards a goal. `rate` is roughly 1/seconds. */
export const damp = (value: number, goal: number, rate: number, dt: number) =>
  lerp(goal, value, Math.exp(-rate * dt));

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export const rgba = (c: Rgb, alpha = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

export function hex(value: string): Rgb {
  const n = Number.parseInt(value.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** Rotate a colour's hue, keeping its perceived weight roughly intact. */
export function rotateHue(c: Rgb, degrees: number): Rgb {
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const [r, g, b] = c;
  const k = (1 - cos) / 3;
  const s = Math.sqrt(1 / 3) * sin;
  return [
    clamp(r * (cos + k) + g * (k - s) + b * (k + s), 0, 255),
    clamp(r * (k + s) + g * (cos + k) + b * (k - s), 0, 255),
    clamp(r * (k - s) + g * (k + s) + b * (cos + k), 0, 255),
  ];
}

/** Catmull-Rom through evenly spaced control points; `u` runs from 0 to 1. */
export function spline(points: readonly number[], u: number): number {
  const x = clamp(u, 0, 1) * (points.length - 1);
  const i = Math.min(Math.floor(x), points.length - 2);
  const t = x - i;
  const p1 = points[i]!;
  const p2 = points[i + 1]!;
  const p0 = points[i - 1] ?? p1;
  const p3 = points[i + 2] ?? p2;
  return (
    0.5 *
    (2 * p1 +
      (p2 - p0) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
  );
}
