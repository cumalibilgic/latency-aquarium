import { hex, rotateHue, type Rgb } from './math';

export interface Fin {
  /** Start and end along the body, 0 = nose, 1 = tail base. */
  from: number;
  to: number;
  height: number;
  /** How far the tips sweep backwards, relative to their height. */
  sweep: number;
  /** Where the fin is tallest, 0-1 along its base. */
  peak: number;
}

export interface Palette {
  back: Rgb;
  body: Rgb;
  belly: Rgb;
  fin: Rgb;
  tail: Rgb;
  mark: Rgb;
}

export interface Species {
  /** Body length relative to the tank's standard fish. */
  size: number;
  /** Half-heights from nose to tail base, in body lengths. */
  top: readonly number[];
  bottom: readonly number[];
  dorsal: Fin;
  anal: Fin;
  tail: { kind: 'fork' | 'fan' | 'veil'; length: number; spread: number };
  pattern: 'tang' | 'bands' | 'bars' | 'shimmer' | 'stripe' | 'spots';
  palette: Palette;
}

const palette = (...c: [string, string, string, string, string, string]): Palette => ({
  back: hex(c[0]),
  body: hex(c[1]),
  belly: hex(c[2]),
  fin: hex(c[3]),
  tail: hex(c[4]),
  mark: hex(c[5]),
});

const SPECIES: readonly Species[] = [
  {
    size: 1,
    top: [0.012, 0.13, 0.2, 0.225, 0.215, 0.17, 0.09, 0.036],
    bottom: [0.012, 0.1, 0.17, 0.205, 0.2, 0.155, 0.08, 0.036],
    dorsal: { from: 0.22, to: 0.93, height: 0.1, sweep: 0.7, peak: 0.6 },
    anal: { from: 0.45, to: 0.93, height: 0.085, sweep: 0.7, peak: 0.55 },
    tail: { kind: 'fork', length: 0.27, spread: 0.72 },
    pattern: 'tang',
    palette: palette('#1b3fae', '#2f86ff', '#7fd0ff', '#2a62e0', '#ffcf4d', '#0a1747'),
  },
  {
    size: 0.86,
    top: [0.02, 0.125, 0.17, 0.185, 0.175, 0.145, 0.1, 0.066],
    bottom: [0.02, 0.105, 0.155, 0.175, 0.165, 0.135, 0.095, 0.066],
    dorsal: { from: 0.27, to: 0.9, height: 0.095, sweep: 0.8, peak: 0.7 },
    anal: { from: 0.56, to: 0.9, height: 0.09, sweep: 0.8, peak: 0.55 },
    tail: { kind: 'fan', length: 0.22, spread: 0.66 },
    pattern: 'bands',
    palette: palette('#d9480f', '#ff7a2b', '#ffb066', '#ff7f32', '#ff8a3d', '#fff5e6'),
  },
  {
    size: 0.92,
    top: [0.012, 0.13, 0.23, 0.3, 0.31, 0.24, 0.12, 0.036],
    bottom: [0.012, 0.11, 0.21, 0.285, 0.3, 0.23, 0.115, 0.036],
    dorsal: { from: 0.4, to: 0.93, height: 0.3, sweep: 1.25, peak: 0.42 },
    anal: { from: 0.42, to: 0.93, height: 0.32, sweep: 1.2, peak: 0.4 },
    tail: { kind: 'fan', length: 0.25, spread: 0.6 },
    pattern: 'bars',
    palette: palette('#d79a2b', '#f3e3b4', '#fffaf0', '#f2c14e', '#f6d277', '#14284a'),
  },
  {
    size: 0.95,
    top: [0.014, 0.085, 0.12, 0.135, 0.13, 0.11, 0.08, 0.05],
    bottom: [0.014, 0.075, 0.12, 0.135, 0.125, 0.1, 0.075, 0.05],
    dorsal: { from: 0.42, to: 0.92, height: 0.24, sweep: 0.95, peak: 0.55 },
    anal: { from: 0.4, to: 0.95, height: 0.23, sweep: 0.9, peak: 0.6 },
    tail: { kind: 'veil', length: 0.5, spread: 0.92 },
    pattern: 'shimmer',
    palette: palette('#5b1a9e', '#a63df0', '#ff7ad1', '#d646d8', '#e24fc4', '#ffc2f1'),
  },
  {
    size: 1.12,
    top: [0.01, 0.07, 0.108, 0.125, 0.12, 0.095, 0.056, 0.024],
    bottom: [0.01, 0.065, 0.1, 0.118, 0.112, 0.085, 0.05, 0.024],
    dorsal: { from: 0.33, to: 0.72, height: 0.1, sweep: 1.1, peak: 0.25 },
    anal: { from: 0.6, to: 0.88, height: 0.075, sweep: 1.1, peak: 0.3 },
    tail: { kind: 'fork', length: 0.25, spread: 0.78 },
    pattern: 'stripe',
    palette: palette('#0c6f7d', '#25c7c4', '#dcfff6', '#49d6cf', '#ffe169', '#ffe169'),
  },
  {
    size: 0.8,
    top: [0.03, 0.15, 0.22, 0.25, 0.245, 0.2, 0.12, 0.05],
    bottom: [0.03, 0.14, 0.215, 0.245, 0.24, 0.19, 0.11, 0.05],
    dorsal: { from: 0.62, to: 0.9, height: 0.12, sweep: 0.9, peak: 0.45 },
    anal: { from: 0.66, to: 0.9, height: 0.11, sweep: 0.9, peak: 0.45 },
    tail: { kind: 'fan', length: 0.2, spread: 0.55 },
    pattern: 'spots',
    palette: palette('#c98a12', '#ffd23f', '#fff3b8', '#ffc233', '#ffca45', '#6b3d07'),
  },
];

/** Species for the n-th target. Beyond six, the shapes repeat in new colours. */
export function speciesFor(index: number): Species {
  const species = SPECIES[index % SPECIES.length]!;
  const round = Math.floor(index / SPECIES.length);
  if (round === 0) return species;
  const turn = (c: Rgb) => rotateHue(c, 75 * round);
  const p = species.palette;
  return {
    ...species,
    palette: {
      back: turn(p.back),
      body: turn(p.body),
      belly: turn(p.belly),
      fin: turn(p.fin),
      tail: turn(p.tail),
      mark: turn(p.mark),
    },
  };
}
