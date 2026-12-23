/** Короткие звуки синтезируются на лету — без аудиофайлов. */
export class Sfx {
  private ctx?: AudioContext;
  muted = false;

  unlock() { this.ctx ??= new AudioContext(); void this.ctx.resume(); }

  private tone(from: number, to: number, dur: number, vol: number, type: OscillatorType = 'triangle', delay = 0) {
    const c = this.ctx;
    if (!c || this.muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur);
  }

  step() { this.tone(120 + Math.random() * 40, 60, 0.07, 0.05); }
  jump() { this.tone(260, 520, 0.14, 0.06); }
  inflate() { this.tone(140, 680, 0.55, 0.09, 'sine'); this.tone(784, 1046, 0.2, 0.05, 'triangle', 0.45); }
  release() { this.tone(620, 180, 0.8, 0.06, 'sine'); }
  pop() { this.tone(900, 90, 0.09, 0.13, 'square'); this.tone(320, 60, 0.16, 0.1, 'triangle', 0.02); }
  talk() { this.tone(520, 610, 0.06, 0.035); }
  good() { this.tone(523, 523, 0.14, 0.05); this.tone(784, 784, 0.24, 0.05, 'triangle', 0.12); }
  item() { this.tone(660, 990, 0.16, 0.06); }
  swing() { this.tone(900, 220, 0.13, 0.05, 'sine'); this.tone(2100, 700, 0.09, 0.015, 'sawtooth'); }
  hit() { this.tone(170, 45, 0.18, 0.18); this.tone(2400, 1500, 0.22, 0.035); this.tone(3300, 2900, 0.16, 0.02, 'sine'); }
  ult() { this.tone(90, 420, 0.5, 0.14, 'sawtooth'); this.tone(420, 1500, 0.55, 0.07, 'sine', 0.1); this.tone(110, 35, 0.6, 0.2, 'sine', 0.25); }
  down() { this.tone(400, 70, 0.6, 0.1); }
  tick() { this.tone(880, 860, 0.06, 0.04, 'square'); }
}
