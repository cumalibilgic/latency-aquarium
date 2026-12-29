import type { Condition, Sample, Target } from './types';

/**
 * How many earlier normal samples form the baseline. Slow samples are kept out
 * of it, so an incident cannot redefine "usual" while it is still going on. After
 * this many slow samples in a row the new level is accepted as normal.
 */
const BASELINE_WINDOW = 60;
/** Below this many samples there is no usable baseline yet; fixed limits apply. */
const BASELINE_MIN = 5;
const FIXED_ELEVATED_MS = 200;
const FIXED_HIGH_MS = 400;
/** Successful samples after a failure that still count as "recovering". */
const RECOVERY_SAMPLES = 3;

export type SampleCondition = Exclude<Condition, 'waiting' | 'nodata'>;

/** Median of the last `size` values. Stays sorted, so long recordings load quickly. */
class RollingMedian {
  private readonly queue: number[] = [];
  private readonly sorted: number[] = [];

  constructor(private readonly size: number) {}

  get count(): number {
    return this.sorted.length;
  }

  push(value: number): void {
    this.queue.push(value);
    this.sorted.splice(this.rank(value), 0, value);
    if (this.queue.length > this.size) this.sorted.splice(this.rank(this.queue.shift()!), 1);
  }

  get value(): number {
    const mid = this.sorted.length >> 1;
    return this.sorted.length % 2
      ? this.sorted[mid]!
      : (this.sorted[mid - 1]! + this.sorted[mid]!) / 2;
  }

  /** Index of the first element that is not smaller than `value`. */
  private rank(value: number): number {
    let lo = 0;
    let hi = this.sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.sorted[mid]! < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

/**
 * Compare a connect time with the target's own recent median, so a far-away
 * server that always takes 180 ms counts as steady while a LAN host doing the
 * same does not.
 */
export function classifyLatency(connectMs: number, baseline: number | null): SampleCondition {
  if (baseline === null) {
    if (connectMs > FIXED_HIGH_MS) return 'high';
    return connectMs > FIXED_ELEVATED_MS ? 'elevated' : 'steady';
  }
  if (connectMs > Math.max(baseline * 4, baseline + 200)) return 'high';
  return connectMs > Math.max(baseline * 1.8, baseline + 40) ? 'elevated' : 'steady';
}

/** Silence longer than this between two samples is reported as missing data. */
export function gapThresholdMs(intervalMs: number): number {
  // A slow attempt (DNS plus two address attempts) may legitimately take ~9 s.
  return Math.max(intervalMs * 3, intervalMs + 10_000);
}

export interface TargetState {
  condition: Condition;
  sample: Sample | null;
  baseline: number | null;
}

/** Append-only samples of one target together with their derived conditions. */
export class TargetSeries {
  readonly samples: Sample[] = [];
  readonly conditions: SampleCondition[] = [];
  private readonly baselines: (number | null)[] = [];
  /** Running count and sum of successful attempts, so averages need no scan. */
  private readonly okCount: number[] = [];
  private readonly okTotal: number[] = [];
  private normal = new RollingMedian(BASELINE_WINDOW);
  private slowRun: number[] = [];
  private okSinceFailure = Infinity;
  readonly gapMs: number;

  constructor(readonly target: Target) {
    this.gapMs = gapThresholdMs(target.intervalMs);
  }

  /** Samples must arrive in time order; duplicates and late ones are dropped. */
  push(sample: Sample): boolean {
    const last = this.samples.at(-1);
    if (last && sample.t <= last.t) return false;

    const baseline = this.normal.count >= BASELINE_MIN ? this.normal.value : null;
    let condition: SampleCondition;
    if (sample.status !== 'ok' || sample.connectMs === null) {
      condition = 'offline';
      this.okSinceFailure = 0;
    } else {
      this.okSinceFailure += 1;
      const level = classifyLatency(sample.connectMs, baseline);
      condition = this.okSinceFailure <= RECOVERY_SAMPLES ? 'recovering' : level;
      this.learn(sample.connectMs, level === 'steady' || baseline === null);
    }
    this.samples.push(sample);
    this.conditions.push(condition);
    this.baselines.push(baseline);
    const n = this.okCount.length;
    const ms = condition === 'offline' ? null : sample.connectMs;
    this.okCount.push((this.okCount[n - 1] ?? 0) + (ms === null ? 0 : 1));
    this.okTotal.push((this.okTotal[n - 1] ?? 0) + (ms ?? 0));
    return true;
  }

  private learn(connectMs: number, isNormal: boolean): void {
    if (isNormal) {
      this.normal.push(connectMs);
      this.slowRun = [];
      return;
    }
    this.slowRun.push(connectMs);
    if (this.slowRun.length >= BASELINE_WINDOW) {
      this.slowRun.forEach((ms) => this.normal.push(ms));
      this.slowRun = [];
    }
  }

  /** Average connect time and share of failed attempts, up to and including sample `last`. */
  summaryAt(last: number): { meanMs: number | null; failureRate: number | null } {
    if (last < 0) return { meanMs: null, failureRate: null };
    const ok = this.okCount[last]!;
    return { meanMs: ok ? this.okTotal[last]! / ok : null, failureRate: 1 - ok / (last + 1) };
  }

  /** Index of the last sample at or before `t`, or -1. */
  indexAt(t: number): number {
    let lo = 0;
    let hi = this.samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid]!.t <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  /** End of the period sample `i` speaks for: the next sample, or the start of a gap. */
  coverageEnd(i: number, sessionEnd: number): number {
    const start = this.samples[i]!.t;
    const next = this.samples[i + 1]?.t ?? sessionEnd;
    return next - start > this.gapMs ? start + this.target.intervalMs : next;
  }

  stateAt(t: number, sessionEnd: number): TargetState {
    const i = this.indexAt(t);
    if (i < 0) {
      const first = this.samples[0]?.t ?? sessionEnd;
      return { condition: first > this.gapMs ? 'nodata' : 'waiting', sample: null, baseline: null };
    }
    const sample = this.samples[i]!;
    const baseline = this.baselines[i]!;
    const covered = this.coverageEnd(i, sessionEnd);
    if (covered < sessionEnd && t >= covered) {
      return { condition: 'nodata', sample, baseline };
    }
    return { condition: this.conditions[i]!, sample, baseline };
  }
}
