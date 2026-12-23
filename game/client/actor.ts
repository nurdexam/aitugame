import * as THREE from 'three';
import type { Emote } from '../social/types';
import type { Rig } from './models';

const damp = THREE.MathUtils.damp;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const EMOTE_SEC = 2;

/** Позы жестов. t — секунды от начала; x < 0 поднимает руку вперёд, z — в сторону. */
type Pose = { al?: [number, number]; ar?: [number, number]; head?: [number, number, number]; torso?: number; hop?: number };
const POSES: Record<Emote, (t: number) => Pose> = {
  wave: (t) => ({ ar: [-0.2, -2.5 + Math.sin(t * 13) * 0.35], head: [0, 0, 0.12] }),
  highfive: (t) => ({ ar: [-2.5 + Math.max(0, Math.sin((t - 0.45) * 6)) * 0.9, -0.15], head: [-0.12, 0, 0], hop: Math.max(0, Math.sin(t * 5)) * 0.08 }),
  laugh: (t) => ({ al: [-0.95, -0.35], ar: [-0.95, 0.35], head: [-0.28 + Math.sin(t * 17) * 0.06, 0, 0], torso: -0.1 + Math.sin(t * 17) * 0.07, hop: Math.abs(Math.sin(t * 8.5)) * 0.04 }),
  blush: (t) => ({ al: [-2.25, -0.32], ar: [-2.25, 0.32], head: [0.3, Math.sin(t * 2.5) * 0.35, 0.08], torso: 0.08 }),
  tease: (t) => ({ al: [-0.3, 0.75], ar: [-1.45 + Math.sin(t * 9) * 0.16, 0], head: [0, 0, Math.sin(t * 5) * 0.2], torso: 0.12 }),
  cheer: (t) => ({ al: [-0.2, 2.6 + Math.sin(t * 14) * 0.2], ar: [-0.2, -2.6 - Math.sin(t * 14) * 0.2], head: [-0.15, 0, 0], hop: Math.abs(Math.sin(t * 7)) * 0.14 }),
  hug: (t) => ({ al: [-1.4, -0.5], ar: [-1.4, 0.5], head: [0.12, 0, 0.3], torso: 0.1 + Math.sin(t * 4) * 0.02 }),
  kiss: (t) => { const lean = Math.sin(Math.min(1, Math.max(0, t - 0.35) / 1.2) * Math.PI); return { al: [-1.0, -0.2], ar: [-1.0, 0.2], head: [0.1 * lean, -0.35 * lean, 0.3 * lean], torso: 0.05 + lean * 0.16, hop: lean * 0.05 }; },
  help: (t) => ({ ar: [-1.25 - Math.min(1, t) * 0.25, 0], al: [-0.5, 0.2], head: [0.35, 0, 0], torso: 0.6 - Math.max(0, t - 0.9) * 0.5 }),
  huff: () => ({ al: [-1.15, -0.75], ar: [-1.0, 0.75], head: [-0.12, 0.75, 0], torso: -0.05 }),
};

/** Процедурная анимация: ходьба, бег, остановка, повороты, прыжок и полёт на качелях. */
export class Animator {
  private phase = Math.random() * 6;
  private amp = 0;
  private lean = 0;
  private roll = 0;
  private air = 0;
  private seat = 0;
  private tease = 0;
  private squash = 0;
  private lastYaw: number;
  private lastSpeed = 0;
  private time = Math.random() * 9;
  headYaw = 0;
  private emote: Emote | '' = '';
  private emoteAt = 9;

  constructor(private rig: Rig) { this.lastYaw = rig.root.rotation.y; }

  /** Проиграть жест поверх текущей анимации. */
  play(e: Emote) { this.emote = e; this.emoteAt = 0; }
  get embracing() { return (this.emote === 'hug' || this.emote === 'kiss') && this.emoteAt < EMOTE_SEC; }
  get blushing() { return ['blush', 'kiss', 'hug'].includes(this.emote) && this.emoteAt < EMOTE_SEC; }

  /** Удар клинком. Подряд идут три разных: справа налево, слева направо и сверху с прыжком. */
  swing(): number {
    this.combo = this.swingAt < 1 ? (this.combo + 1) % 3 : 0;
    this.swingAt = 0;
    this.armed = 6;
    return this.combo;
  }
  toss() { this.tossAt = 0; }
  spin() { this.spinAt = 0; this.armed = 6; }
  private combo = 0;
  private tossAt = 9;
  private spinAt = 9;
  /** бешеный бег */
  frenzy = false;
  down = false;
  armed = 0;
  private swingAt = 9;
  private fall = 0;

  land(strength: number) { this.squash = Math.min(0.2, strength); }

  /** Возвращает true в момент касания земли ногой. */
  update(dt: number, speed: number, airborne: boolean, seated = false, teasing = false): boolean {
    if (dt <= 0) return false;
    const r = this.rig;
    this.time += dt;
    const run = THREE.MathUtils.clamp((speed - 3) / 4, 0, 1);
    this.amp = damp(this.amp, speed > 0.25 && !airborne && !seated ? 0.5 + run * 0.5 : 0, 12, dt);
    const before = Math.sin(this.phase);
    this.phase += dt * (speed * (1.75 - run * 0.4) + (this.amp > 0.05 ? 1.2 : 0));
    const swing = Math.sin(this.phase) * this.amp;
    this.air = damp(this.air, airborne ? 1 : 0, 14, dt);
    this.seat = damp(this.seat, seated ? 1 : 0, 8, dt);

    this.tease = damp(this.tease, seated && teasing ? 1 : 0, 9, dt);

    // Наклон вперёд от ускорения и назад при торможении, крен — от скорости поворота.
    const accel = THREE.MathUtils.clamp((speed - this.lastSpeed) / dt, -30, 30);
    this.lastSpeed = speed;
    this.lean = damp(this.lean, run * 0.2 + accel * 0.007, 9, dt);
    const spin = wrap(r.root.rotation.y - this.lastYaw) / dt;
    this.lastYaw = r.root.rotation.y;
    this.roll = damp(this.roll, THREE.MathUtils.clamp(-spin * 0.03, -0.22, 0.22), 9, dt);
    this.squash = damp(this.squash, 0, 11, dt);

    const breathe = Math.sin(this.time * 2.1) * 0.012;
    const k = 1 - this.seat;
    r.body.position.y = 0.76 + Math.abs(Math.cos(this.phase)) * this.amp * 0.07 - this.amp * 0.04 - this.squash;
    r.body.scale.set(1 + this.squash * 0.6, 1 - this.squash, 1 + this.squash * 0.6);
    r.torso.rotation.set(this.lean * k + breathe, swing * 0.12, this.roll * k);
    r.legL.rotation.x = swing * 0.95 * k - this.air * 0.7 * k - this.seat * 1.4;
    r.legR.rotation.x = -swing * 0.95 * k + this.air * 0.45 * k - this.seat * 1.4 + Math.sin(this.time * 3) * 0.1 * this.seat;
    const arms = this.air * 1.1 * k;
    r.armL.rotation.set(-swing * (0.8 + run * 0.4) * k - this.lean, 0, 0.07 + breathe * 3 + arms + this.seat * 2.5);
    r.armR.rotation.set(swing * (0.8 + run * 0.4) * k - this.lean, 0, -0.07 - breathe * 3 - arms - this.seat * 2.5);
    if (this.tease > 0.01) {
      // Подколка: одной рукой держится, другой показывает вниз на игрока и покачивает ногами от смеха.
      const t = this.tease, giggle = Math.sin(this.time * 15) * 0.05 * t;
      r.armR.rotation.z = THREE.MathUtils.lerp(r.armR.rotation.z, -0.35, t);
      r.armR.rotation.x = THREE.MathUtils.lerp(r.armR.rotation.x, -0.75 + Math.sin(this.time * 9) * 0.28, t);
      r.legL.rotation.x += Math.sin(this.time * 8) * 0.22 * t;
      r.legR.rotation.x -= Math.sin(this.time * 8) * 0.22 * t;
      r.torso.rotation.x += giggle;
    }
    r.head.rotation.z = damp(r.head.rotation.z, this.tease * Math.sin(this.time * 5) * 0.16, 10, dt);
    r.head.rotation.y = damp(r.head.rotation.y, THREE.MathUtils.clamp(this.headYaw, -0.9, 0.9), 8, dt);
    r.head.rotation.x = -this.lean * 0.7 + breathe + this.seat * 0.3;
    this.emoteAt += dt;
    if (this.emote && this.emoteAt < EMOTE_SEC) {
      const t = this.emoteAt, pose = POSES[this.emote](t), mix = THREE.MathUtils.lerp;
      const w = Math.min(1, t / 0.18, (EMOTE_SEC - t) / 0.3) * k;
      if (pose.al) { r.armL.rotation.x = mix(r.armL.rotation.x, pose.al[0], w); r.armL.rotation.z = mix(r.armL.rotation.z, pose.al[1], w); }
      if (pose.ar) { r.armR.rotation.x = mix(r.armR.rotation.x, pose.ar[0], w); r.armR.rotation.z = mix(r.armR.rotation.z, pose.ar[1], w); }
      if (pose.torso) r.torso.rotation.x += pose.torso * w;
      if (pose.hop) r.body.position.y += pose.hop * w;
      if (pose.head) r.head.rotation.set(mix(r.head.rotation.x, pose.head[0], w), mix(r.head.rotation.y, pose.head[1], w * 0.5), mix(r.head.rotation.z, pose.head[2], w));
    }
    this.swingAt += dt;
    this.armed = Math.max(0, this.armed - dt);
    if (this.frenzy && speed > 4.5 && !seated && !airborne) {
      // Несётся с вытянутыми руками, покачивая ими от восторга.
      const w = Math.min(1, (speed - 4.5) / 1.5), wave = Math.sin(this.time * 17) * 0.22;
      r.armL.rotation.set(THREE.MathUtils.lerp(r.armL.rotation.x, -1.75 + wave, w), 0, 0.25 * w);
      r.armR.rotation.set(THREE.MathUtils.lerp(r.armR.rotation.x, -1.75 - wave, w), 0, -0.25 * w);
      r.torso.rotation.x += 0.18 * w;
      r.head.rotation.x -= 0.2 * w;
    }
    this.tossAt += dt;
    this.spinAt += dt;
    if (r.sword) r.sword.visible = this.armed > 0 && !seated;
    const len = this.combo === 2 ? 0.46 : 0.34;
    if (this.swingAt < len) {
      // Короткий замах, взрывной удар, плавный выход.
      const t = this.swingAt / len, cut = t < 0.18 ? -0.12 * (t / 0.18) : 1 - Math.pow(1 - (t - 0.18) / 0.82, 4);
      const w = Math.min(1, (1 - t) * 4), mix = THREE.MathUtils.lerp;
      if (this.combo === 2) {
        r.armR.rotation.set(mix(r.armR.rotation.x, -3.1 + cut * 2.7, w), 0, mix(r.armR.rotation.z, 0.12, w));
        r.armL.rotation.x = mix(r.armL.rotation.x, -2.6 + cut * 2.3, w);
        r.torso.rotation.x += (-0.35 + cut * 0.85) * w;
        r.body.position.y += Math.sin(t * Math.PI) * 0.32;
      } else {
        const dir = this.combo === 0 ? 1 : -1;
        r.armR.rotation.set(mix(r.armR.rotation.x, -1.5, w), 0, mix(r.armR.rotation.z, dir * (0.5 - cut) * 0.9, w));
        r.armL.rotation.z += 0.7 * w;
        r.torso.rotation.y += dir * (-1.05 + cut * 2.15) * w;
        r.torso.rotation.z += dir * 0.16 * w;
        r.legL.rotation.x -= 0.45 * w * dir;
        r.legR.rotation.x += 0.45 * w * dir;
      }
    }
    if (this.tossAt < 0.34) r.armL.rotation.x = THREE.MathUtils.lerp(r.armL.rotation.x, -2.9 + (this.tossAt / 0.34) * 2.7, 0.95);
    r.body.rotation.y = 0;
    if (this.spinAt < 0.75) {
      const t = this.spinAt / 0.75;
      r.body.rotation.y = (1 - Math.pow(1 - t, 3)) * Math.PI * 6;
      r.body.position.y += Math.sin(t * Math.PI) * 0.75;
      r.armR.rotation.set(-1.5, 0, -0.5);
      r.armL.rotation.set(-1.2, 0, 1.2);
    }
    if (r.sword) r.sword.rotation.x = damp(r.sword.rotation.x, this.swingAt < len || this.spinAt < 0.75 ? 2.75 : 1.35, 30, dt);
    this.fall = damp(this.fall, this.down ? 1 : 0, 10, dt);
    r.body.rotation.x = -this.fall * 1.5;
    r.body.position.y -= this.fall * 0.52;
    r.soft.forEach((s, i) => {
      s.rotation.x = 0.1 + Math.min(1.1, speed * 0.12) + this.air * 0.5 + Math.sin(this.time * (4 + speed) + i) * (0.05 + speed * 0.012);
      s.rotation.z = -this.roll + Math.sin(this.time * 2 + i * 2) * 0.05;
    });
    return this.amp > 0.3 && before * Math.sin(this.phase) < 0;
  }
}

interface Sample { t: number; x: number; y: number; z: number; yaw: number }

/** Буфер снимков сервера: показываем мир на 120 мс в прошлом, зато без рывков. */
export class Track {
  private buf: Sample[] = [];
  readonly out = { x: 0, y: 0, z: 0, yaw: 0 };

  push(t: number, s: { x: number; y: number; z: number; yaw: number }) {
    this.buf.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    if (this.buf.length > 24) this.buf.shift();
  }

  sample(now: number) {
    const t = now - 120, b = this.buf, o = this.out;
    if (!b.length) return o;
    let i = b.length - 1;
    while (i > 0 && b[i].t > t) i--;
    const a = b[i], n = b[Math.min(i + 1, b.length - 1)];
    const far = Math.hypot(n.x - a.x, n.y - a.y, n.z - a.z) > 6;
    const k = n.t > a.t ? THREE.MathUtils.clamp((t - a.t) / (n.t - a.t), 0, 1) : 1;
    const f = far ? 1 : k;
    o.x = a.x + (n.x - a.x) * f; o.y = a.y + (n.y - a.y) * f; o.z = a.z + (n.z - a.z) * f;
    o.yaw = a.yaw + wrap(n.yaw - a.yaw) * f;
    return o;
  }
}
