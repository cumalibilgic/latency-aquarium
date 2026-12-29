import { SessionData } from './session';
import type { Sample, SampleStatus, Target } from './types';

export type ScenarioId = 'stable' | 'spike' | 'intermittent' | 'recovery';

export interface Caption {
  at: number;
  text: string;
}

export interface Scenario {
  id: ScenarioId;
  name: string;
  summary: string;
  captions: readonly Caption[];
}

export const DEMO_DURATION_MS = 90_000;
const INTERVAL_MS = 1000;

/** Invented names. `.example` is reserved by RFC 2606 and never resolves. */
const SERVICES: readonly { target: Target; baseMs: number }[] = [
  { id: 'web', name: 'Web shop', host: 'shop.example', port: 443, baseMs: 24 },
  { id: 'api', name: 'Public API', host: 'api.example', port: 443, baseMs: 38 },
  { id: 'db', name: 'Database', host: 'db.example', port: 5432, baseMs: 9 },
  { id: 'cache', name: 'Cache', host: 'cache.example', port: 6379, baseMs: 5 },
  { id: 'mail', name: 'Mail relay', host: 'mail.example', port: 587, baseMs: 62 },
  { id: 'backup', name: 'Offsite backup', host: 'backup.example', port: 22, baseMs: 148 },
].map(({ baseMs, ...rest }) => ({ baseMs, target: { ...rest, intervalMs: INTERVAL_MS } }));

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'stable',
    name: 'Stable Network',
    summary: 'Every service answers in its usual time.',
    captions: [
      { at: 0, text: 'Six services, six fish. Every connection succeeds, so they cruise.' },
      { at: 30_000, text: 'Offsite backup always takes about 150 ms. That is normal for it, so it stays calm.' },
      { at: 60_000, text: 'Small jitter is not a problem worth marking on the timeline.' },
    ],
  },
  {
    id: 'spike',
    name: 'Latency Spike',
    summary: 'The database slows down and drags two services with it.',
    captions: [
      { at: 0, text: 'Each fish is a service. All of them connect quickly.' },
      { at: 8_000, text: 'Database connections slow down. Its fish tires and sinks.' },
      { at: 16_000, text: 'Public API and Web shop depend on it, so they slow down too.' },
      { at: 46_000, text: 'The database speeds up again and the others follow.' },
      { at: 60_000, text: 'Back to normal. Drag the timeline to watch the spike again.' },
    ],
  },
  {
    id: 'intermittent',
    name: 'Intermittent Connection',
    summary: 'Two services flap and one stops reporting for a while.',
    captions: [
      { at: 0, text: 'A quiet start.' },
      { at: 7_000, text: 'Mail relay times out now and then. Its fish fades with each failure.' },
      { at: 24_000, text: 'Cache refuses some connections. A refusal is recorded separately from a timeout.' },
      { at: 45_000, text: 'Offsite backup has no measurements here. The gap is shown, not filled in.' },
      { at: 64_000, text: 'Data returns, but mail relay is still unreliable.' },
    ],
  },
  {
    id: 'recovery',
    name: 'Network Recovery',
    summary: 'A full outage, then services return one by one.',
    captions: [
      { at: 0, text: 'Everything is connected.' },
      { at: 8_000, text: 'The network drops. Lookups fail, connections time out, fish fade.' },
      { at: 30_000, text: 'First signs of life: Cache and Database are back.' },
      { at: 38_000, text: 'Web shop and Public API return, slowly at first.' },
      { at: 52_000, text: 'Mail relay and Offsite backup are the last to recover.' },
      { at: 64_000, text: 'All six fish are swimming normally again.' },
    ],
  },
];

/** mulberry32: a tiny seeded generator, so every visitor sees identical data. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 0 → 1 → 0 bump with ramps of `ramp` ms at both ends. */
function envelope(t: number, from: number, to: number, ramp: number): number {
  const x = Math.min((t - from) / ramp, (to - t) / ramp, 1);
  return x <= 0 ? 0 : x * x * (3 - 2 * x);
}

interface Effect {
  /** Multiplies the usual connect time. */
  slow?: number;
  status?: SampleStatus;
  skip?: boolean;
}

type Script = (targetId: string, t: number, roll: number) => Effect;

const OUTAGE_END: Record<string, number> = {
  cache: 30_000,
  db: 32_000,
  web: 38_000,
  api: 41_000,
  mail: 52_000,
  backup: 56_000,
};

const SCRIPTS: Record<ScenarioId, Script> = {
  stable: () => ({}),
  spike: (id, t) => {
    if (id === 'db') return { slow: 1 + 46 * envelope(t, 7_000, 54_000, 9_000) };
    if (id === 'api') return { slow: 1 + 8 * envelope(t, 15_000, 57_000, 8_000) };
    if (id === 'web') return { slow: 1 + 4.5 * envelope(t, 17_000, 59_000, 8_000) };
    return {};
  },
  intermittent: (id, t, roll) => {
    if (id === 'mail' && t >= 7_000 && roll < 0.36) return { status: 'timeout' };
    if (id === 'cache' && t >= 24_000 && t < 44_000 && roll < 0.45) return { status: 'refused' };
    if (id === 'backup' && t >= 45_000 && t < 64_000) return { skip: true };
    return {};
  },
  recovery: (id, t) => {
    const start = id === 'cache' || id === 'db' ? 10_000 : 8_000;
    const end = OUTAGE_END[id]!;
    if (t >= start && t < end) {
      return { status: t < 16_000 && (id === 'web' || id === 'api') ? 'dns_error' : 'timeout' };
    }
    return t >= end ? { slow: 1 + 4 * Math.max(0, 1 - (t - end) / 9_000) } : {};
  },
};

export function createDemoSession(id: ScenarioId): SessionData {
  const scenario = SCENARIOS.find((s) => s.id === id)!;
  const samples: Sample[] = [];
  SERVICES.forEach(({ target, baseMs }, index) => {
    const random = seededRandom(1009 * (index + 1) + id.length);
    // Spread the targets out so they do not all report in the same instant.
    const phase = index * 140;
    for (let t = phase; t < DEMO_DURATION_MS; t += INTERVAL_MS) {
      const jitter = 0.88 + random() * 0.24;
      const effect = SCRIPTS[id](target.id, t, random());
      if (effect.skip) continue;
      const status = effect.status ?? 'ok';
      samples.push({
        targetId: target.id,
        t,
        status,
        connectMs:
          status === 'ok' ? Math.round(baseMs * jitter * (effect.slow ?? 1) * 10) / 10 : null,
      });
    }
  });
  return new SessionData(
    { id: `demo-${id}`, name: scenario.name, source: 'demo', startedAt: null },
    SERVICES.map((s) => s.target),
    samples,
    DEMO_DURATION_MS,
  );
}

export function captionAt(id: ScenarioId, t: number): string {
  const captions = SCENARIOS.find((s) => s.id === id)!.captions;
  return captions.findLast((c) => c.at <= t)?.text ?? '';
}
