import type { ClientMsg, ServerMsg } from '../city/protocol';

export type Join = Omit<Extract<ClientMsg, { t: 'join' }>, 't'>;

/** WebSocket с автоматическим переподключением. */
export class Net {
  private ws?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private closed = false;

  constructor(private join: () => Promise<Join>, private onMsg: (m: ServerMsg) => void, private onStatus: (on: boolean) => void) { this.connect(); }

  private connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = async () => { const j = await this.join(); if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return; this.send({ t: 'join', ...j }); this.onStatus(true); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.t === 'full' || m.t === 'moved' || m.t === 'out') this.closed = true;
      this.onMsg(m);
    };
    ws.onclose = () => { this.onStatus(false); if (!this.closed) this.retry = setTimeout(() => this.connect(), 1500); };
  }

  send(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  dispose() { this.closed = true; clearTimeout(this.retry); this.ws?.close(); }
}
