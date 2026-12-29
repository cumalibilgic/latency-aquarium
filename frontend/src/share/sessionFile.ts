import { anonymizeTargets } from '../domain/anonymize';
import { SessionData } from '../domain/session';
import { SAMPLE_STATUSES, type Sample, type SampleStatus, type Target } from '../domain/types';

export const FILE_FORMAT = 'latency-aquarium/session';
export const FILE_VERSION = 1;
export const MAX_FILE_BYTES = 40_000_000;

const MAX_TARGETS = 64;
const MAX_SAMPLES = 500_000;
const MAX_DURATION_MS = 31 * 24 * 3600 * 1000;

export interface SessionFile {
  format: typeof FILE_FORMAT;
  version: typeof FILE_VERSION;
  /** `demo` means the numbers are simulated. */
  source: 'demo' | 'live';
  anonymized: boolean;
  startedAt: number | null;
  durationMs: number;
  targets: Target[];
  samples: Sample[];
}

export function toSessionFile(session: SessionData, anonymize: boolean): SessionFile {
  const targets = anonymize ? anonymizeTargets(session.targets) : session.targets;
  return {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    source: session.meta.source,
    anonymized: anonymize,
    startedAt: session.meta.startedAt,
    durationMs: Math.round(session.durationMs),
    // Copy field by field, so nothing unexpected ends up in a shared file.
    targets: targets.map(({ id, name, host, port, intervalMs }) => ({ id, name, host, port, intervalMs })),
    samples: session.series
      .flatMap((series, i) =>
        series.samples.map(({ t, status, connectMs }) => ({
          targetId: targets[i]!.id,
          t,
          status,
          connectMs,
        })),
      )
      .sort((a, b) => a.t - b.t),
  };
}

export class InvalidSessionFileError extends Error {}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new InvalidSessionFileError(message);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isText = (v: unknown, max: number): v is string =>
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\u0000-\u001f]/.test(v);

function parseTarget(value: unknown, i: number): Target {
  const where = `Target ${i + 1}`;
  check(isRecord(value), `${where} is not an object`);
  const { id, name, host, port, intervalMs } = value;
  check(isText(id, 64), `${where} has no valid id`);
  check(isText(name, 60), `${where} has no valid name`);
  check(isText(host, 253), `${where} has no valid host`);
  check(isInt(port, 1, 65_535), `${where} has no valid port`);
  check(isInt(intervalMs, 100, 3_600_000), `${where} has no valid interval`);
  return { id, name, host, port, intervalMs };
}

function parseSample(value: unknown, i: number, ids: ReadonlySet<string>, durationMs: number): Sample {
  const where = `Sample ${i + 1}`;
  check(isRecord(value), `${where} is not an object`);
  const { targetId, t, status, connectMs } = value;
  check(typeof targetId === 'string' && ids.has(targetId), `${where} refers to an unknown target`);
  check(isInt(t, 0, durationMs), `${where} is outside the session`);
  check(SAMPLE_STATUSES.includes(status as SampleStatus), `${where} has an unknown status`);
  if (status === 'ok') {
    check(
      typeof connectMs === 'number' && Number.isFinite(connectMs) && connectMs >= 0,
      `${where} succeeded but has no connect time`,
    );
    return { targetId, t, status, connectMs };
  }
  check(connectMs === null, `${where} failed but has a connect time`);
  return { targetId, t, status: status as SampleStatus, connectMs: null };
}

/** Parse and fully validate an exported session. Throws InvalidSessionFileError. */
export function parseSessionFile(text: string): SessionData {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new InvalidSessionFileError('This file is not valid JSON');
  }
  check(isRecord(data) && data.format === FILE_FORMAT, 'This is not a Latency Aquarium session file');
  check(data.version === FILE_VERSION, 'This file was made by an unsupported version');
  const { source, startedAt, durationMs, targets, samples } = data;
  check(source === 'demo' || source === 'live', 'The file does not say where its data comes from');
  check(startedAt === null || isInt(startedAt, 0, 8.64e15), 'The start time is not valid');
  check(isInt(durationMs, 1, MAX_DURATION_MS), 'The session length is not valid');
  check(
    Array.isArray(targets) && targets.length > 0 && targets.length <= MAX_TARGETS,
    `A session needs between 1 and ${MAX_TARGETS} targets`,
  );
  check(
    Array.isArray(samples) && samples.length > 0 && samples.length <= MAX_SAMPLES,
    `A session needs between 1 and ${MAX_SAMPLES} samples`,
  );
  const parsedTargets = targets.map(parseTarget);
  const ids = new Set(parsedTargets.map((t) => t.id));
  check(ids.size === parsedTargets.length, 'Two targets share the same id');
  const parsedSamples = samples
    .map((s, i) => parseSample(s, i, ids, durationMs))
    .sort((a, b) => a.t - b.t);
  const session = new SessionData(
    { id: `file-${crypto.randomUUID()}`, name: 'Opened file', source, startedAt },
    parsedTargets,
    parsedSamples,
    durationMs,
  );
  check(session.sampleCount === parsedSamples.length, 'A target has two samples at the same time');
  return session;
}
