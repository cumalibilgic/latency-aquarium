export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/**
 * Position on a session timeline. The clock owns no timer: callers feed it
 * elapsed time, which keeps it deterministic and trivially testable.
 */
export class PlaybackClock {
  position = 0;
  playing = false;
  speed: Speed = 1;
  /** True while the position is pinned to the growing end of a live session. */
  followingLive = false;

  constructor(
    public duration = 0,
    private readonly options: { live?: boolean; loop?: boolean } = {},
  ) {
    if (options.live) this.goLive();
  }

  get live(): boolean {
    return this.options.live ?? false;
  }

  get atEnd(): boolean {
    return this.position >= this.duration;
  }

  play(): void {
    if (this.atEnd && !this.live) this.position = 0;
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
    // Measurements keep arriving while the view is paused, so it falls behind.
    this.followingLive = false;
  }

  reset(): void {
    this.position = 0;
    this.playing = false;
    this.followingLive = false;
  }

  seek(position: number): void {
    this.position = Math.min(Math.max(position, 0), this.duration);
    this.followingLive = false;
  }

  goLive(): void {
    if (!this.live) return;
    this.followingLive = true;
    this.playing = true;
    this.speed = 1;
    this.position = this.duration;
  }

  tick(elapsedMs: number): void {
    if (!this.playing) return;
    if (this.followingLive) {
      this.position = this.duration;
      return;
    }
    const next = this.position + Math.max(0, elapsedMs) * this.speed;
    if (next < this.duration) {
      this.position = next;
    } else if (this.live) {
      this.goLive();
    } else if (this.options.loop && this.duration > 0) {
      this.position = next % this.duration;
    } else {
      this.position = this.duration;
      this.playing = false;
    }
  }
}
