import { describe, expect, test } from 'vitest';
import { captionAt, createDemoSession, DEMO_DURATION_MS, SCENARIOS } from '../src/domain/demo';
import { findIssues } from '../src/domain/session';

const at = (id: Parameters<typeof createDemoSession>[0], target: string, t: number) => {
  const session = createDemoSession(id);
  return session.seriesFor(target)!.stateAt(t, session.durationMs).condition;
};

describe('demo scenarios', () => {
  test.each(SCENARIOS.map((s) => s.id))('%s is deterministic and labelled as demo', (id) => {
    const a = createDemoSession(id);
    const b = createDemoSession(id);
    expect(a.series.map((s) => s.samples)).toEqual(b.series.map((s) => s.samples));
    expect(a.meta.source).toBe('demo');
    expect(a.meta.startedAt).toBeNull();
    expect(a.durationMs).toBe(DEMO_DURATION_MS);
  });

  test('stable has no issues', () => {
    expect(findIssues(createDemoSession('stable'))).toEqual([]);
  });

  test('latency spike slows the database without any failure', () => {
    expect(at('spike', 'db', 5_000)).toBe('steady');
    expect(at('spike', 'db', 25_000)).toBe('high');
    expect(at('spike', 'cache', 25_000)).toBe('steady');
    expect(at('spike', 'db', 80_000)).toBe('steady');
    const kinds = new Set(findIssues(createDemoSession('spike')).map((i) => i.kind));
    expect(kinds).toEqual(new Set(['latency']));
  });

  test('intermittent has distinct failure types and an explicit gap', () => {
    const session = createDemoSession('intermittent');
    const statuses = (id: string) => new Set(session.seriesFor(id)!.samples.map((s) => s.status));
    expect(statuses('mail')).toEqual(new Set(['ok', 'timeout']));
    expect(statuses('cache')).toEqual(new Set(['ok', 'refused']));
    expect(findIssues(session).filter((i) => i.kind === 'gap')).toHaveLength(1);
    expect(at('intermittent', 'backup', 55_000)).toBe('nodata');
  });

  test('recovery takes every target offline and brings it back', () => {
    for (const { id } of createDemoSession('recovery').targets) {
      expect(at('recovery', id, 20_000)).toBe('offline');
      expect(at('recovery', id, 85_000)).toBe('steady');
    }
    expect(at('recovery', 'cache', 31_000)).toBe('recovering');
  });

  test('captions follow the position', () => {
    expect(captionAt('recovery', 0)).toMatch(/connected/);
    expect(captionAt('recovery', 9_000)).toMatch(/drops/);
  });
});
