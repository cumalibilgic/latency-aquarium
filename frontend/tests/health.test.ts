import { describe, expect, test } from 'vitest';
import { classifyLatency, TargetSeries } from '../src/domain/health';
import { adjacentStart, findIssues, SessionData, statsUntil } from '../src/domain/session';
import type { Sample, SampleStatus, Target } from '../src/domain/types';

const target: Target = { id: 'a', name: 'A', host: 'a.test', port: 443, intervalMs: 1000 };
const ok = (t: number, connectMs = 20): Sample => ({ targetId: 'a', t, status: 'ok', connectMs });
const fail = (t: number, status: SampleStatus = 'timeout'): Sample => ({
  targetId: 'a',
  t,
  status,
  connectMs: null,
});

function seriesOf(samples: Sample[]): TargetSeries {
  const series = new TargetSeries(target);
  samples.forEach((s) => series.push(s));
  return series;
}
const steady = (n: number, ms = 20) => Array.from({ length: n }, (_, i) => ok(i * 1000, ms));

describe('fish condition', () => {
  test('a slow but consistent target is steady', () => {
    expect(classifyLatency(300, 290)).toBe('steady');
    expect(classifyLatency(300, 20)).toBe('high');
    expect(classifyLatency(90, 20)).toBe('elevated');
  });

  test('fixed limits apply before a baseline exists', () => {
    expect(classifyLatency(50, null)).toBe('steady');
    expect(classifyLatency(250, null)).toBe('elevated');
    expect(classifyLatency(900, null)).toBe('high');
  });

  test('an incident does not redefine normal until it has lasted a while', () => {
    const slow = Array.from({ length: 70 }, (_, i) => ok(10_000 + i * 1000, 500));
    const series = seriesOf([...steady(10), ...slow]);
    expect(series.stateAt(60_000, 90_000).condition).toBe('high');
    expect(series.stateAt(79_000, 90_000).condition).toBe('steady');
  });

  test('waits, fails, recovers and settles', () => {
    const series = seriesOf([
      ...steady(6),
      fail(6000),
      ok(7000),
      ok(8000),
      ok(9000),
      ok(10000),
    ]);
    const at = (t: number) => series.stateAt(t, 10_500).condition;
    expect(at(-1)).toBe('waiting');
    expect(at(5500)).toBe('steady');
    expect(at(6000)).toBe('offline');
    expect(at(7000)).toBe('recovering');
    expect(at(9999)).toBe('recovering');
    expect(at(10000)).toBe('steady');
  });

  test.each(['timeout', 'refused', 'dns_error', 'error'] as const)('%s means offline', (status) => {
    expect(seriesOf([fail(0, status)]).stateAt(0, 500).condition).toBe('offline');
  });

  test('missing data is reported instead of holding the last value', () => {
    const series = seriesOf([ok(0), ok(1000), ok(31_000)]);
    expect(series.stateAt(1500, 32_000).condition).toBe('steady');
    expect(series.stateAt(2000, 32_000).condition).toBe('nodata');
    expect(series.stateAt(31_000, 32_000).condition).not.toBe('nodata');
  });

  test('out-of-order and duplicate samples are ignored', () => {
    const series = seriesOf([ok(1000), ok(1000), ok(500)]);
    expect(series.samples).toHaveLength(1);
  });
});

describe('session analysis', () => {
  test('merges neighbouring trouble and separates kinds', () => {
    const session = new SessionData(
      { id: 's', name: 's', source: 'live', startedAt: 0 },
      [target],
      [...steady(6), fail(6000), fail(7000), ok(8000), ok(40_000)],
      41_000,
    );
    expect(findIssues(session)).toEqual([
      { targetId: 'a', kind: 'failure', from: 6000, to: 8000 },
      { targetId: 'a', kind: 'gap', from: 9000, to: 40_000 },
    ]);
  });

  test('a flapping target is one problem, not one per failure', () => {
    const session = new SessionData(
      { id: 's', name: 's', source: 'live', startedAt: 0 },
      [target],
      [...steady(6), fail(6000), ok(7000), ok(8000), fail(9000), ok(10_000)],
      11_000,
    );
    expect(findIssues(session)).toEqual([
      { targetId: 'a', kind: 'failure', from: 6000, to: 10_000 },
    ]);
  });

  test('moving between problems', () => {
    const starts = [1000, 5000, 9000];
    expect(adjacentStart(starts, 5000, 1, false)).toBe(9000);
    expect(adjacentStart(starts, 9000, 1, false)).toBeUndefined();
    // Shortly after jumping to a problem, "previous" means the one before it.
    expect(adjacentStart(starts, 5800, -1, false)).toBe(1000);
    // Watching live, a problem that began a moment ago is the previous one.
    expect(adjacentStart(starts, 9400, -1, true)).toBe(9000);
  });

  test('statistics only cover what happened up to the position', () => {
    const series = seriesOf([ok(0, 10), ok(1000, 30), fail(2000), ok(3000, 20)]);
    expect(statsUntil(series, 1)).toMatchObject({ attempts: 2, failures: 0, failureRate: 0 });
    expect(statsUntil(series, 3)).toMatchObject({ attempts: 4, failureRate: 0.25, medianMs: 20 });
    expect(statsUntil(series, -1).failureRate).toBeNull();
  });
});

describe('running summary', () => {
  test('averages successes and counts failures up to a moment, not beyond it', () => {
    const series = seriesOf([ok(0, 10), ok(1000, 30), fail(2000), ok(3000, 50)]);
    expect(series.summaryAt(-1)).toEqual({ meanMs: null, failureRate: null });
    expect(series.summaryAt(1)).toEqual({ meanMs: 20, failureRate: 0 });
    expect(series.summaryAt(2).failureRate).toBeCloseTo(1 / 3);
    expect(series.summaryAt(3)).toEqual({ meanMs: 30, failureRate: 0.25 });
  });

  test('has no average when nothing ever connected', () => {
    expect(seriesOf([fail(0), fail(1000)]).summaryAt(1)).toEqual({ meanMs: null, failureRate: 1 });
  });
});
