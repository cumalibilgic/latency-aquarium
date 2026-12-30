/** A fin along the back or belly, in body lengths. `from` and `to` run nose to tail. */
export interface FinShape {
  from: number;
  to: number;
  height: number;
  /** Where along its base the fin is tallest, 0-1. */
  peak: number;
  /** Steepness before and after the peak; small values make a long, even fin. */
  rise: number;
  fall: number;
  /** How far the tips lean back, relative to the height. */
  sweep: number;
  /** Depth of a notch between the spiny and the soft part, 0-1. */
  notch?: number;
}

export interface Species3D {
  name: string;
  /** Body length relative to the standard fish. */
  size: number;
  /** Half-heights and half-widths from nose to tail base, evenly spaced, in body lengths. */
  top: readonly number[];
  bottom: readonly number[];
  width: readonly number[];
  eye: { s: number; y: number; r: number; iris: string };
  dorsal: FinShape;
  anal: FinShape;
  /** Positive forks cut into the tail, negative ones round it off. */
  tail: { length: number; spread: number; fork: number; streamer: number };
  pectoral: { s: number; y: number; length: number; fan: number };
  pelvic: { s: number; length: number; width: number };
  fin: { base: string; tip: string; edge: string; edgeWidth: number; opacity: number };
  tailColor: { base: string; tip: string; margin: string; marginWidth: number };
  /** Selects the skin painted in skin.ts. */
  skin: 0 | 1 | 2 | 3 | 4 | 5;
  scale: number;
  swim: {
    /** Tail beats per second relative to the standard fish. */
    beat: number;
    /** Sideways travel of the body wave. */
    amplitude: number;
    /** Radians of wave along one body length: high for slender fish, low for stiff ones. */
    wave: number;
    /** How much the fish rows with its pectoral fins. */
    flap: number;
    pace: number;
    /** Vertical wandering. */
    bob: number;
  };
}

export const SPECIES_3D: readonly Species3D[] = [
  {
    name: 'Blue tang',
    size: 1,
    top: [0.046, 0.128, 0.19, 0.228, 0.243, 0.238, 0.212, 0.164, 0.102, 0.052, 0.04],
    bottom: [0.042, 0.1, 0.156, 0.196, 0.216, 0.216, 0.194, 0.15, 0.092, 0.048, 0.037],
    width: [0.032, 0.058, 0.076, 0.084, 0.084, 0.078, 0.066, 0.049, 0.032, 0.019, 0.014],
    eye: { s: 0.15, y: 0.052, r: 0.026, iris: '#2b3f7d' },
    dorsal: { from: 0.19, to: 0.95, height: 0.09, peak: 0.55, rise: 0.4, fall: 0.35, sweep: 0.7 },
    anal: { from: 0.45, to: 0.95, height: 0.08, peak: 0.45, rise: 0.45, fall: 0.4, sweep: 0.7 },
    tail: { length: 0.25, spread: 0.2, fork: 0.24, streamer: 0.02 },
    pectoral: { s: 0.29, y: -0.035, length: 0.17, fan: 0.55 },
    pelvic: { s: 0.33, length: 0.11, width: 0.045 },
    fin: { base: '#1742c4', tip: '#2d6bf0', edge: '#04081c', edgeWidth: 0.16, opacity: 0.94 },
    tailColor: { base: '#f6c61c', tip: '#ffdc48', margin: '#070d24', marginWidth: 0.2 },
    skin: 0,
    scale: 0.0125,
    swim: { beat: 1, amplitude: 0.85, wave: 4.6, flap: 1, pace: 1, bob: 1 },
  },
  {
    name: 'Clownfish',
    size: 0.8,
    top: [0.05, 0.124, 0.17, 0.196, 0.205, 0.202, 0.186, 0.158, 0.122, 0.092, 0.084],
    bottom: [0.05, 0.11, 0.155, 0.184, 0.195, 0.19, 0.17, 0.142, 0.11, 0.086, 0.079],
    width: [0.042, 0.076, 0.096, 0.104, 0.102, 0.094, 0.08, 0.062, 0.044, 0.03, 0.023],
    eye: { s: 0.135, y: 0.04, r: 0.027, iris: '#c4621d' },
    dorsal: { from: 0.24, to: 0.92, height: 0.125, peak: 0.3, rise: 0.5, fall: 0.3, sweep: 0.55, notch: 0.42 },
    anal: { from: 0.55, to: 0.92, height: 0.12, peak: 0.5, rise: 0.5, fall: 0.4, sweep: 0.6 },
    tail: { length: 0.23, spread: 0.165, fork: -0.2, streamer: 0 },
    pectoral: { s: 0.31, y: -0.03, length: 0.2, fan: 0.78 },
    pelvic: { s: 0.34, length: 0.15, width: 0.07 },
    fin: { base: '#f0600d', tip: '#ff8a26', edge: '#120806', edgeWidth: 0.2, opacity: 0.95 },
    tailColor: { base: '#f26a12', tip: '#ff8f2c', margin: '#120806', marginWidth: 0.12 },
    skin: 1,
    scale: 0.017,
    swim: { beat: 1.45, amplitude: 1.05, wave: 3.6, flap: 1.7, pace: 0.85, bob: 1.7 },
  },
  {
    name: 'Angelfish',
    size: 0.94,
    top: [0.034, 0.1, 0.178, 0.246, 0.29, 0.3, 0.27, 0.205, 0.124, 0.06, 0.047],
    bottom: [0.034, 0.088, 0.16, 0.228, 0.276, 0.29, 0.262, 0.198, 0.118, 0.057, 0.045],
    width: [0.024, 0.05, 0.066, 0.073, 0.072, 0.066, 0.055, 0.041, 0.027, 0.017, 0.013],
    eye: { s: 0.145, y: 0.034, r: 0.029, iris: '#c23a1c' },
    dorsal: { from: 0.38, to: 0.94, height: 0.4, peak: 0.6, rise: 1.25, fall: 0.75, sweep: 0.72 },
    anal: { from: 0.4, to: 0.94, height: 0.42, peak: 0.52, rise: 1.2, fall: 0.8, sweep: 0.78 },
    tail: { length: 0.3, spread: 0.19, fork: 0.12, streamer: 0.1 },
    pectoral: { s: 0.32, y: -0.03, length: 0.17, fan: 0.5 },
    pelvic: { s: 0.33, length: 0.42, width: 0.018 },
    fin: { base: '#cfa24a', tip: '#f1dca4', edge: '#dfe8e4', edgeWidth: 0.05, opacity: 0.78 },
    tailColor: { base: '#d8b463', tip: '#f4e7bf', margin: '#c6cfcd', marginWidth: 0.08 },
    skin: 2,
    scale: 0.0135,
    swim: { beat: 0.72, amplitude: 0.62, wave: 3.4, flap: 1.35, pace: 0.8, bob: 1.35 },
  },
  {
    name: 'Royal gramma',
    size: 0.86,
    top: [0.04, 0.1, 0.138, 0.158, 0.166, 0.162, 0.146, 0.122, 0.094, 0.07, 0.063],
    bottom: [0.04, 0.09, 0.126, 0.148, 0.157, 0.152, 0.136, 0.112, 0.086, 0.066, 0.06],
    width: [0.036, 0.062, 0.078, 0.084, 0.083, 0.077, 0.066, 0.051, 0.036, 0.025, 0.02],
    eye: { s: 0.13, y: 0.035, r: 0.026, iris: '#6b3a8c' },
    dorsal: { from: 0.23, to: 0.95, height: 0.12, peak: 0.72, rise: 0.4, fall: 0.6, sweep: 1.0 },
    anal: { from: 0.5, to: 0.95, height: 0.115, peak: 0.6, rise: 0.5, fall: 0.6, sweep: 1.0 },
    tail: { length: 0.31, spread: 0.18, fork: 0.3, streamer: 0.1 },
    pectoral: { s: 0.29, y: -0.03, length: 0.16, fan: 0.6 },
    pelvic: { s: 0.33, length: 0.22, width: 0.035 },
    fin: { base: '#7a22c9', tip: '#d64fd0', edge: '#ff9ee6', edgeWidth: 0.1, opacity: 0.86 },
    tailColor: { base: '#ffc12e', tip: '#ffd968', margin: '#ff9d3a', marginWidth: 0.1 },
    skin: 3,
    scale: 0.0135,
    swim: { beat: 1.15, amplitude: 1.05, wave: 5.2, flap: 1.2, pace: 1, bob: 1.1 },
  },
  {
    name: 'Yellowtail fusilier',
    size: 1.12,
    top: [0.026, 0.07, 0.1, 0.12, 0.128, 0.124, 0.109, 0.085, 0.056, 0.031, 0.024],
    bottom: [0.026, 0.064, 0.094, 0.114, 0.122, 0.117, 0.101, 0.077, 0.05, 0.029, 0.022],
    width: [0.02, 0.046, 0.062, 0.07, 0.071, 0.066, 0.056, 0.042, 0.027, 0.016, 0.012],
    eye: { s: 0.105, y: 0.018, r: 0.024, iris: '#8a9a94' },
    dorsal: { from: 0.3, to: 0.86, height: 0.085, peak: 0.16, rise: 0.6, fall: 0.6, sweep: 0.9 },
    anal: { from: 0.6, to: 0.87, height: 0.07, peak: 0.2, rise: 0.6, fall: 0.7, sweep: 0.9 },
    tail: { length: 0.29, spread: 0.19, fork: 0.62, streamer: 0.02 },
    pectoral: { s: 0.25, y: -0.02, length: 0.16, fan: 0.36 },
    pelvic: { s: 0.33, length: 0.09, width: 0.03 },
    fin: { base: '#63c4d6', tip: '#c2ecee', edge: '#e6fbfb', edgeWidth: 0.04, opacity: 0.72 },
    tailColor: { base: '#f5cf2e', tip: '#ffe163', margin: '#c79a10', marginWidth: 0.1 },
    skin: 4,
    scale: 0.0115,
    swim: { beat: 1.3, amplitude: 1, wave: 6.2, flap: 0.5, pace: 1.3, bob: 0.7 },
  },
  {
    name: 'Butterflyfish',
    size: 0.82,
    top: [0.02, 0.052, 0.142, 0.222, 0.266, 0.276, 0.256, 0.204, 0.13, 0.062, 0.047],
    bottom: [0.02, 0.046, 0.12, 0.19, 0.232, 0.244, 0.228, 0.184, 0.116, 0.057, 0.043],
    width: [0.016, 0.035, 0.06, 0.071, 0.072, 0.067, 0.056, 0.042, 0.028, 0.017, 0.013],
    eye: { s: 0.17, y: 0.038, r: 0.028, iris: '#3a2408' },
    dorsal: { from: 0.27, to: 0.95, height: 0.12, peak: 0.72, rise: 0.45, fall: 0.35, sweep: 0.55 },
    anal: { from: 0.52, to: 0.95, height: 0.125, peak: 0.6, rise: 0.5, fall: 0.4, sweep: 0.5 },
    tail: { length: 0.2, spread: 0.15, fork: -0.08, streamer: 0 },
    pectoral: { s: 0.31, y: -0.03, length: 0.16, fan: 0.5 },
    pelvic: { s: 0.34, length: 0.14, width: 0.04 },
    fin: { base: '#f3b50c', tip: '#ffd63e', edge: '#fff2c0', edgeWidth: 0.07, opacity: 0.92 },
    tailColor: { base: '#f0b010', tip: '#fff0b8', margin: '#ffe27a', marginWidth: 0.08 },
    skin: 5,
    scale: 0.0145,
    swim: { beat: 0.95, amplitude: 0.72, wave: 3.8, flap: 1.3, pace: 0.9, bob: 1.2 },
  },
];

/** Species of the n-th target, and the hue shift that tells repeated species apart. */
export function species3dFor(index: number): { species: Species3D; hue: number } {
  const round = Math.floor(index / SPECIES_3D.length);
  return { species: SPECIES_3D[index % SPECIES_3D.length]!, hue: round * 75 };
}
