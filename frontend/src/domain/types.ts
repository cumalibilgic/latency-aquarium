/** Outcome of one TCP connection attempt. */
export type SampleStatus = 'ok' | 'timeout' | 'refused' | 'dns_error' | 'error';

export const SAMPLE_STATUSES: readonly SampleStatus[] = ['ok', 'timeout', 'refused', 'dns_error', 'error'];

export interface Target {
  id: string;
  name: string;
  host: string;
  port: number;
  intervalMs: number;
}

export interface Sample {
  targetId: string;
  /** Milliseconds since the session started. */
  t: number;
  status: SampleStatus;
  /** TCP connect time. Present only when `status` is `ok`. */
  connectMs: number | null;
}

/** Where the numbers come from. Demo data is never presented as a measurement. */
export type SessionSource = 'demo' | 'live';

/** How a target is doing at a point in time; drives both the fish and the text status. */
export type Condition =
  | 'waiting'
  | 'steady'
  | 'elevated'
  | 'high'
  | 'offline'
  | 'recovering'
  | 'nodata';

export const CONDITION_LABEL: Record<Condition, string> = {
  waiting: 'Waiting for first result',
  steady: 'Steady',
  elevated: 'Slower than usual',
  high: 'Very slow',
  offline: 'Connection failing',
  recovering: 'Recovering',
  nodata: 'No data',
};

export const STATUS_LABEL: Record<SampleStatus, string> = {
  ok: 'Connected',
  timeout: 'Timed out',
  refused: 'Connection refused',
  dns_error: 'DNS lookup failed',
  error: 'Network error',
};
