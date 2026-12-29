import { TargetSeries, type SampleCondition } from './health';
import type { Sample, SessionSource, Target } from './types';

export interface SessionMeta {
  id: string;
  name: string;
  source: SessionSource;
  /** Epoch milliseconds; null for demo data, which never happened. */
  startedAt: number | null;
}

export type IssueKind = 'failure' | 'latency' | 'gap';

export interface Issue {
  targetId: string;
  kind: IssueKind;
  from: number;
  to: number;
}

export interface TargetStats {
  attempts: number;
  failures: number;
  /** Share of connection attempts that failed, 0-1. This is not packet loss. */
  failureRate: number | null;
  medianMs: number | null;
  p95Ms: number | null;
}

function issueKind(condition: SampleCondition): IssueKind | null {
  if (condition === 'offline') return 'failure';
  return condition === 'elevated' || condition === 'high' ? 'latency' : null;
}

/**
 * One timeline of measurements. Demo, live, recorded and imported sessions all
 * become a SessionData, which is what lets them share the replay controls.
 */
export class SessionData {
  readonly series: readonly TargetSeries[];
  private readonly byId: ReadonlyMap<string, TargetSeries>;
  private end: number;
  /** Increments with every accepted sample; cheap change detection for the UI. */
  revision = 0;

  constructor(
    readonly meta: SessionMeta,
    readonly targets: readonly Target[],
    samples: Iterable<Sample> = [],
    durationMs = 0,
  ) {
    this.series = targets.map((target) => new TargetSeries(target));
    this.byId = new Map(this.series.map((s) => [s.target.id, s]));
    this.end = durationMs;
    for (const sample of samples) this.append(sample);
  }

  get durationMs(): number {
    return this.end;
  }

  extendTo(durationMs: number): void {
    this.end = Math.max(this.end, durationMs);
  }

  append(sample: Sample): boolean {
    const accepted = this.byId.get(sample.targetId)?.push(sample) ?? false;
    if (accepted) {
      this.extendTo(sample.t);
      this.revision += 1;
    }
    return accepted;
  }

  seriesFor(targetId: string): TargetSeries | undefined {
    return this.byId.get(targetId);
  }

  get sampleCount(): number {
    return this.series.reduce((sum, s) => sum + s.samples.length, 0);
  }
}

/**
 * Stretches of trouble, ordered by start time. Failures separated only by a
 * short recovery are one problem: a flapping target should not read as twenty.
 */
export function findIssues(session: SessionData): Issue[] {
  const issues: Issue[] = [];
  const end = session.durationMs;
  for (const series of session.series) {
    const targetId = series.target.id;
    let open: Issue | null = null;
    let bridge = 0;
    const push = (kind: IssueKind, from: number, to: number) => {
      if (open?.kind === kind && open.to >= from - bridge) {
        open.to = to;
      } else {
        open = { targetId, kind, from, to };
        issues.push(open);
      }
    };
    const first = series.samples[0]?.t ?? end;
    if (first > series.gapMs) push('gap', 0, first);
    for (let i = 0; i < series.samples.length; i++) {
      const from = series.samples[i]!.t;
      const covered = series.coverageEnd(i, end);
      const kind = issueKind(series.conditions[i]!);
      if (kind) push(kind, from, covered);
      bridge = series.conditions[i] === 'recovering' ? bridge + covered - from : 0;
      const next = series.samples[i + 1]?.t ?? end;
      if (covered < next) push('gap', covered, next);
    }
  }
  return issues.sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Playback moves on between two presses, so "previous" skips a problem just entered. */
const REPEAT_PRESS_MS = 1500;

/** The next or previous problem start in an ascending list. */
export function adjacentStart(
  starts: readonly number[],
  position: number,
  direction: 1 | -1,
  atLiveEdge: boolean,
): number | undefined {
  if (direction > 0) return starts.find((s) => s > position + 1);
  // At the live edge nothing was entered by a press: even the newest problem counts.
  const allowance = atLiveEdge ? 0 : REPEAT_PRESS_MS;
  return starts.findLast((s) => s < position - allowance);
}

/** Statistics up to and including sample `last`, so replay never leaks the future. */
export function statsUntil(series: TargetSeries, last: number): TargetStats {
  const attempts = last + 1;
  const times: number[] = [];
  for (let i = 0; i < attempts; i++) {
    const ms = series.samples[i]!.connectMs;
    if (ms !== null) times.push(ms);
  }
  times.sort((a, b) => a - b);
  const quantile = (q: number) =>
    times.length ? times[Math.min(times.length - 1, Math.floor(q * times.length))]! : null;
  const failures = attempts - times.length;
  return {
    attempts,
    failures,
    failureRate: attempts ? failures / attempts : null,
    medianMs: quantile(0.5),
    p95Ms: quantile(0.95),
  };
}
