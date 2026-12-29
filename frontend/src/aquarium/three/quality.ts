import type { Quality } from '../view';

export interface QualityProfile {
  /** Upper limit for the device pixel ratio, and for the pixels drawn per frame. */
  pixelRatio: number;
  maxPixels: number;
  /** Multisampling of edges. */
  samples: number;
  /** Texture sizes; 0 switches the effect off. */
  shadows: number;
  caustics: number;
  /** Samples per pixel through the light shafts. */
  shafts: number;
  particles: number;
  /** Share of the plants that are drawn. */
  plants: number;
}

export const PROFILES: Record<Quality, QualityProfile> = {
  low: { pixelRatio: 1, maxPixels: 0.9e6, samples: 0, shadows: 0, caustics: 0, shafts: 0, particles: 140, plants: 0.45 },
  medium: { pixelRatio: 1.5, maxPixels: 2.4e6, samples: 4, shadows: 0, caustics: 384, shafts: 14, particles: 420, plants: 0.75 },
  high: { pixelRatio: 2, maxPixels: 5.2e6, samples: 4, shadows: 2048, caustics: 512, shafts: 26, particles: 900, plants: 1 },
};

const LADDER: readonly Quality[] = ['low', 'medium', 'high'];

/** Pixel ratio for a canvas of this size, within the limits of a profile. */
export function pixelRatioFor(profile: QualityProfile, width: number, height: number, device: number): number {
  const wanted = Math.min(Math.max(device, 0.5), profile.pixelRatio);
  return Math.min(wanted, Math.sqrt(profile.maxPixels / Math.max(1, width * height)));
}

const WINDOW_FRAMES = 60;
/** The first frames compile shaders and say nothing about the machine. */
const WARM_UP_FRAMES = 45;
const TOO_SLOW_MS = 24;
/** Slow windows in a row before giving up a level, so one hiccup does not count. */
const SLOW_WINDOWS = 2;
const HOPELESS_MS = 60;

/**
 * Picks a level from measured frame times. It starts high and only steps down:
 * going back up would show the viewer a scene that keeps changing its mind.
 */
export class AdaptiveQuality {
  level: Quality = 'high';
  private frames: number[] = [];
  private skip = WARM_UP_FRAMES;
  private slow = 0;

  /** Returns true when the level changed. */
  feed(frameMs: number): boolean {
    // Long pauses are background tabs or sleeping laptops, not slow drawing.
    if (frameMs > 1000 || this.level === 'low') return false;
    if (this.skip > 0) {
      this.skip -= 1;
      return false;
    }
    this.frames.push(frameMs);
    // Do not make a struggling machine wait for a full window.
    const sum = this.frames.reduce((a, b) => a + b, 0);
    if (this.frames.length < WINDOW_FRAMES && sum < 2500) return false;
    const median = [...this.frames].sort((a, b) => a - b)[this.frames.length >> 1]!;
    this.frames = [];
    this.slow = median > TOO_SLOW_MS ? this.slow + 1 : 0;
    if (this.slow < SLOW_WINDOWS && median < HOPELESS_MS) return false;
    this.level = median >= HOPELESS_MS ? 'low' : LADDER[LADDER.indexOf(this.level) - 1]!;
    this.slow = 0;
    this.skip = WARM_UP_FRAMES;
    return true;
  }
}
