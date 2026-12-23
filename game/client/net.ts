import type { ClientMsg, ServerMsg } from '../shared/protocol';

/** WebSocket с автоматическим переподключением. */
export class Net {
  private ws?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private closed = false;

  constructor(private join: () => { name: string; color: number; profile?: unknown }, private onMsg: (m: ServerMsg) => void, private onStatus: (on: boolean) => void) {
    this.connect();
  }

  private connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => { this.send({ t: 'join', ...this.join() }); this.onStatus(true); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.t === 'full') this.closed = true;
      this.onMsg(m);
    };
    ws.onclose = () => {
      this.onStatus(false);
      if (!this.closed) this.retry = setTimeout(() => this.connect(), 1500);
    };
  }

  send(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  dispose() { this.closed = true; clearTimeout(this.retry); this.ws?.close(); }
}
