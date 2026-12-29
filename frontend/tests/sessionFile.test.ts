import { describe, expect, test } from 'vitest';
import { errorText } from '../src/api/client';
import { createDemoSession } from '../src/domain/demo';
import { SessionData } from '../src/domain/session';
import type { Sample } from '../src/domain/types';
import {
  InvalidSessionFileError,
  parseSessionFile,
  toSessionFile,
  type SessionFile,
} from '../src/share/sessionFile';

const SECRETS = ['nas.home.lan', '192.168.1.20', 'Dad NAS', 'Router', 'a1b2'];

function privateSession(): SessionData {
  const samples = [
    // The API sends extra fields; they must not leak into exports.
    { targetId: 'a1b2', t: 0, status: 'ok', connectMs: 3.5, dnsMs: 1, note: 'nas.home.lan' } as Sample,
    { targetId: 'c', t: 10, status: 'refused', connectMs: null } as Sample,
    { targetId: 'a1b2', t: 1000, status: 'timeout', connectMs: null } as Sample,
  ];
  return new SessionData(
    { id: 'secret-session', name: 'Dad NAS', source: 'live', startedAt: 1_700_000_000_000 },
    [
      { id: 'a1b2', name: 'Dad NAS', host: 'nas.home.lan', port: 445, intervalMs: 1000 },
      { id: 'c', name: 'Router', host: '192.168.1.20', port: 80, intervalMs: 1000 },
    ],
    samples,
    2000,
  );
}

describe('anonymized export', () => {
  test('contains no names, hosts, addresses or internal ids', () => {
    const text = JSON.stringify(toSessionFile(privateSession(), true));
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  test('keeps the measurements and marks the file', () => {
    const file = toSessionFile(privateSession(), true);
    expect(file.anonymized).toBe(true);
    expect(file.source).toBe('live');
    expect(file.targets.map((t) => [t.id, t.name, t.port])).toEqual([
      ['t1', 'Target 1', 445],
      ['t2', 'Target 2', 80],
    ]);
    expect(file.samples).toEqual([
      { targetId: 't1', t: 0, status: 'ok', connectMs: 3.5 },
      { targetId: 't2', t: 10, status: 'refused', connectMs: null },
      { targetId: 't1', t: 1000, status: 'timeout', connectMs: null },
    ]);
  });

  test('leaves the open session untouched', () => {
    const session = privateSession();
    toSessionFile(session, true);
    expect(session.targets[0]!.host).toBe('nas.home.lan');
  });

  test('can be turned off explicitly', () => {
    expect(toSessionFile(privateSession(), false).targets[0]!.host).toBe('nas.home.lan');
  });
});

describe('session file import', () => {
  test('round trip keeps every sample and stays labelled as demo', () => {
    const demo = createDemoSession('intermittent');
    const copy = parseSessionFile(JSON.stringify(toSessionFile(demo, false)));
    expect(copy.meta.source).toBe('demo');
    expect(copy.durationMs).toBe(demo.durationMs);
    expect(copy.series.map((s) => s.samples)).toEqual(demo.series.map((s) => s.samples));
  });

  const valid = () => structuredClone(toSessionFile(privateSession(), true));
  const cases: [string, (f: SessionFile) => unknown][] = [
    ['wrong format', (f) => ({ ...f, format: 'other' })],
    ['newer version', (f) => ({ ...f, version: 2 })],
    ['unknown source', (f) => ({ ...f, source: 'cloud' })],
    ['bad start time', (f) => ({ ...f, startedAt: 'yesterday' })],
    ['no duration', (f) => ({ ...f, durationMs: 0 })],
    ['no targets', (f) => ({ ...f, targets: [] })],
    ['no samples', (f) => ({ ...f, samples: [] })],
    ['duplicate target id', (f) => ({ ...f, targets: [f.targets[0], f.targets[0]] })],
    ['port out of range', (f) => ({ ...f, targets: f.targets.map((t) => ({ ...t, port: 70_000 })) })],
    ['name too long', (f) => ({ ...f, targets: f.targets.map((t) => ({ ...t, name: 'x'.repeat(61) })) })],
    ['unknown target', (f) => ({ ...f, samples: [{ ...f.samples[0]!, targetId: 'zz' }] })],
    ['sample after the end', (f) => ({ ...f, samples: [{ ...f.samples[0]!, t: 9999 }] })],
    ['fractional time', (f) => ({ ...f, samples: [{ ...f.samples[0]!, t: 0.5 }] })],
    ['unknown status', (f) => ({ ...f, samples: [{ ...f.samples[0]!, status: 'lost' }] })],
    ['success without a time', (f) => ({ ...f, samples: [{ ...f.samples[0]!, connectMs: null }] })],
    ['negative time', (f) => ({ ...f, samples: [{ ...f.samples[0]!, connectMs: -1 }] })],
    ['failure with a time', (f) => ({ ...f, samples: [{ ...f.samples[1]!, connectMs: 5 }] })],
    ['duplicate sample', (f) => ({ ...f, samples: [f.samples[0], f.samples[0]] })],
    ['array', () => []],
    ['null', () => null],
  ];
  test.each(cases)('rejects: %s', (_name, change) => {
    expect(() => parseSessionFile(JSON.stringify(change(valid())))).toThrow(InvalidSessionFileError);
  });

  test('rejects text that is not JSON', () => {
    expect(() => parseSessionFile('{"format":')).toThrow('not valid JSON');
  });
});

describe('API error messages', () => {
  test('are readable', () => {
    expect(errorText({ detail: 'Unknown target' }, 404)).toBe('Unknown target');
    expect(
      errorText({ detail: [{ loc: ['body', 'host'], msg: 'Value error, Enter a hostname' }] }, 422),
    ).toBe('Enter a hostname');
    expect(errorText({ detail: [{ loc: ['body', 'port'], msg: 'Too small' }] }, 422)).toBe('port: Too small');
    expect(errorText(null, 500)).toContain('500');
  });
});
