import { ClientMessage, ServerMessage } from '../shared/types.js';

export type ServerMessageHandler = (msg: ServerMessage) => void;

export class NetworkClient {
  private ws: WebSocket | null = null;
  private onMessage: ServerMessageHandler;
  private onStatus: (connected: boolean) => void;
  private heartbeatTimer: number | null = null;

  constructor(onMessage: ServerMessageHandler, onStatus: (connected: boolean) => void) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.onStatus(true);
        if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = window.setInterval(() => {
          this.send({ type: 'HEARTBEAT' });
        }, 15000);
        resolve();
      });

      ws.addEventListener('message', (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ServerMessage;
          this.onMessage(parsed);
        } catch {
          // ignore malformed frames
        }
      });

      ws.addEventListener('close', () => {
        this.onStatus(false);
        if (this.heartbeatTimer !== null) {
          window.clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
      });

      ws.addEventListener('error', (err) => {
        this.onStatus(false);
        reject(err);
      });
    });
  }

  public send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
