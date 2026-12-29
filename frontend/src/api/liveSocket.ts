import type { Sample } from '../domain/types';
import type { MonitorState } from './client';

export type LiveMessage =
  | ({ type: 'state' } & MonitorState)
  | { type: 'sample'; sessionId: string; sample: Sample };

const MAX_RETRY_MS = 10_000;

/** WebSocket that reconnects with growing delays until closed. */
export class LiveSocket {
  private socket: WebSocket | null = null;
  private timer: number | undefined;
  private retryMs = 500;
  private closed = false;

  constructor(
    private readonly onMessage: (message: LiveMessage) => void,
    private readonly onStatus: (connected: boolean) => void,
  ) {
    this.connect();
  }

  /** Try again now instead of waiting for the next scheduled attempt. */
  retry(): void {
    if (this.closed || (this.socket && this.socket.readyState <= WebSocket.OPEN)) return;
    window.clearTimeout(this.timer);
    this.connect();
  }

  close(): void {
    this.closed = true;
    window.clearTimeout(this.timer);
    this.socket?.close();
  }

  private connect(): void {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${scheme}://${location.host}/ws/live`);
    this.socket = socket;
    socket.onopen = () => {
      this.retryMs = 500;
      this.onStatus(true);
    };
    socket.onmessage = (event) => this.onMessage(JSON.parse(String(event.data)) as LiveMessage);
    socket.onclose = () => {
      if (this.closed) return;
      this.onStatus(false);
      this.timer = window.setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
    };
  }
}
