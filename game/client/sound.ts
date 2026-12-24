/** Все звуки синтезируются на лету, без аудиофайлов. */
export class Sound {
  private ctx?: AudioContext; private out?: GainNode; private noise?: AudioBuffer;
  private motor?: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode; skid: GainNode };
  private wail?: { o: OscillatorNode; g: GainNode };
  private wash?: GainNode;
  muted = false;

  unlock() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      this.out = c.createGain(); this.out.gain.value = 0.7; this.out.connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), skid = c.createGain(), n = c.createBufferSource(), nf = c.createBiquadFilter();
      a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; g.gain.value = 0; skid.gain.value = 0; n.buffer = this.noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 1300; nf.Q.value = 2.5;
      a.connect(f); b.connect(f); f.connect(g).connect(this.out); n.connect(nf).connect(skid).connect(this.out); a.start(); b.start(); n.start();
      this.motor = { a, b, f, g, skid };
      const o = c.createOscillator(), wg = c.createGain(); o.type = 'triangle'; wg.gain.value = 0; o.connect(wg).connect(this.out); o.start(); this.wail = { o, g: wg };
    }
    void this.ctx.resume();
  }
  mute(on: boolean) { this.muted = on; if (this.out) this.out.gain.value = on ? 0 : 0.7; }
  private tone(from: number, to: number, dur: number, vol: number, type: OscillatorType = 'triangle', delay = 0) {
    const c = this.ctx; if (!c || !this.out) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur);
  }
  private burst(freq: number, dur: number, vol: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx; if (!c || !this.out || vol < 0.004) return;
    const t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise!; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.15), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g).connect(this.out); n.start(t, Math.random() * 0.5); n.stop(t + dur);
  }
  /** Мотор и визг шин. rpm и slip от 0 до 1. */
  engine(on: boolean, rpm: number, load: number, slip: number) {
    const m = this.motor, c = this.ctx; if (!m || !c) return;
    const t = c.currentTime + 0.06, hz = 34 + rpm * 118;
    m.a.frequency.linearRampToValueAtTime(hz, t); m.b.frequency.linearRampToValueAtTime(hz * 0.502, t); m.f.frequency.linearRampToValueAtTime(260 + rpm * 1100 + load * 500, t);
    m.g.gain.linearRampToValueAtTime(on ? 0.035 + load * 0.035 + rpm * 0.02 : 0, t); m.skid.gain.linearRampToValueAtTime(on ? Math.min(0.12, slip * 0.12) : 0, t);
  }
  siren(near: number) { const w = this.wail, c = this.ctx; if (!w || !c) return; const t = c.currentTime + 0.08; w.o.frequency.linearRampToValueAtTime(820 + Math.sin(c.currentTime * 3.2) * 330, t); w.g.gain.linearRampToValueAtTime(near * 0.05, t); }
  /** Шум дождя. */
  rain(k: number) { const c = this.ctx; if (!c || !this.out) return; if (!this.wash) { if (k < 0.02) return; const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise!; n.loop = true; f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.4; g.gain.value = 0; n.connect(f).connect(g).connect(this.out); n.start(); this.wash = g; } this.wash.gain.linearRampToValueAtTime(k * 0.075, c.currentTime + 0.2); }
  shot(k: number, big: boolean) { this.burst(big ? 5200 : 3800, big ? 0.2 : 0.12, 0.42 * k, 'lowpass'); this.tone(180, 45, 0.12, 0.25 * k + 0.0001, 'triangle'); }
  swing() { this.burst(1800, 0.13, 0.07, 'bandpass'); }
  hit(k = 1) { this.tone(150, 50, 0.12, 0.25 * k + 0.0001); this.burst(900, 0.09, 0.22 * k); }
  clang(k: number) { this.tone(1900, 1500, 0.35, 0.12 * k + 0.0001, 'square'); this.tone(2900, 2500, 0.25, 0.08 * k + 0.0001); this.burst(6000, 0.08, 0.2 * k, 'highpass'); }
  warp() { this.tone(160, 900, 0.9, 0.12, 'sine'); this.tone(240, 1350, 0.9, 0.08, 'triangle', 0.08); this.burst(3000, 1, 0.12, 'bandpass'); }
  spell(s: string, end: boolean, k: number) {
    if (k < 0.01) return; const v = k + 0.0001;
    if (s === 'fire') return end ? (this.burst(1300, 0.5, 0.45 * k), this.tone(110, 40, 0.4, 0.3 * v)) : this.burst(900, 0.35, 0.25 * k, 'bandpass');
    if (s === 'ice') return end ? (this.burst(7000, 0.25, 0.22 * k, 'highpass'), this.tone(2400, 900, 0.2, 0.08 * v)) : this.tone(700, 1900, 0.22, 0.1 * v);
    if (s === 'bolt') return end ? (this.burst(5200, 0.6, 0.5 * k), this.tone(90, 35, 0.6, 0.3 * v, 'sawtooth')) : undefined;
    if (s === 'heal') { this.tone(523, 523, 0.4, 0.07 * v); this.tone(659, 659, 0.45, 0.07 * v, 'triangle', 0.1); this.tone(988, 988, 0.6, 0.07 * v, 'triangle', 0.2); return; }
    if (s === 'meteor') return end ? this.boom(k) : this.tone(900, 120, 1.1, 0.14 * v, 'sawtooth');
    this.tone(400, 1500, 0.16, 0.1 * v, 'sine');
  }
  crash(k: number) { this.burst(2600, 0.28 + k * 0.2, 0.2 + k * 0.3); this.tone(110, 38, 0.25, 0.25 * k + 0.0001); }
  boom(k: number) { this.burst(1400, 1.6, 0.8 * k); this.tone(75, 24, 1.1, 0.6 * k + 0.0001, 'sine'); }
  horn(k: number) { this.tone(392, 390, 0.42, 0.09 * k + 0.0001, 'sawtooth'); this.tone(494, 492, 0.42, 0.08 * k + 0.0001, 'sawtooth'); }
  step() { this.burst(520, 0.06, 0.045); }
  door() { this.burst(700, 0.11, 0.2); }
  good() { this.tone(523, 523, 0.13, 0.08); this.tone(784, 784, 0.25, 0.08, 'triangle', 0.11); }
  bad() { this.tone(240, 120, 0.3, 0.1); }
  mark() { this.tone(880, 1175, 0.14, 0.08); }
  dispose() { void this.ctx?.close(); }
}
