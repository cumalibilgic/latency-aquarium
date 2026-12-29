import type { Sample, Target } from '../domain/types';

export interface SessionSummary {
  id: string;
  startedAt: number;
  endedAt: number | null;
  targetNames: string[];
  sampleCount: number;
  failureCount: number;
}

export interface SessionDetail {
  id: string;
  startedAt: number;
  endedAt: number | null;
  targets: Target[];
  samples: Sample[];
}

export interface MonitorState {
  sessionId: string | null;
  startedAt: number | null;
  targets: Target[];
  serverTime: number;
}

export type NewTarget = Omit<Target, 'id'>;

/** The local service could not be reached at all, as opposed to refusing a request. */
export class BackendUnavailableError extends Error {
  constructor() {
    super('The local monitoring service is not running');
  }
}

/** Turn FastAPI's error body into one readable sentence. */
export function errorText(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const first = detail[0] as { loc?: unknown[]; msg?: string } | undefined;
    const field = String(first?.loc?.at(-1) ?? '');
    const message = (first?.msg ?? '').replace(/^Value error, /, '');
    return message.startsWith('Enter') ? message : `${field}: ${message}`;
  }
  return `The local service answered with status ${status}`;
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new BackendUnavailableError();
  }
  if (response.status === 204) return undefined as T;
  // A static host or a dev proxy without a backend answers with something other than JSON.
  const json: unknown = await response.json().catch(() => {
    throw new BackendUnavailableError();
  });
  if (!response.ok) throw new Error(errorText(json, response.status));
  return json as T;
}

export const api = {
  targets: () => request<Target[]>('/targets'),
  addTarget: (target: NewTarget) => request<Target>('/targets', 'POST', target),
  deleteTarget: (id: string) => request<void>(`/targets/${encodeURIComponent(id)}`, 'DELETE'),
  start: (targetIds: string[]) => request<MonitorState>('/monitor/start', 'POST', { targetIds }),
  stop: () => request<MonitorState>('/monitor/stop', 'POST'),
  sessions: () => request<SessionSummary[]>('/sessions'),
  session: (id: string) => request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`),
  deleteSession: (id: string) => request<void>(`/sessions/${encodeURIComponent(id)}`, 'DELETE'),
};
