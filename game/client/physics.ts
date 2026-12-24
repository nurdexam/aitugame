import RAPIER from '@dimforge/rapier3d-compat';
import { ROOM_X } from '../city/rooms';
import { REALM } from '../city/realm';
import { CARS, type CarSpec } from '../city/data';
import { BOUND, HALF, KERB, LAND, ROAD, SIDE, type Box, type City } from '../city/map';

/**
 * Физика рядом с игроком: движок Rapier, шаг 1/120 секунды.
 * Кузов — твёрдое тело, каждое колесо — луч с пружиной, амортизатором и шиной, которая срывается в скольжение.
 */
type V3 = { x: number; y: number; z: number };
type Q4 = { x: number; y: number; z: number; w: number };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const G = 9.81, STEP = 1 / 120;
export const turnBy = (q: Q4, v: V3): V3 => { const { x, y, z, w } = q, tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x); return { x: v.x + w * tx + y * tz - z * ty, y: v.y + w * ty + z * tx - x * tz, z: v.z + w * tz + x * ty - y * tx }; };
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const add = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const yawQ = (a: number): Q4 => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
/** Повороты в порядке YXZ, как в Three.js. */
export function angles(q: Q4) { const f = turnBy(q, { x: 0, y: 0, z: 1 }), r = turnBy(q, { x: 1, y: 0, z: 0 }), u = turnBy(q, { x: 0, y: 1, z: 0 }); return { yaw: Math.atan2(f.x, f.z), pitch: -Math.asin(clamp(f.y, -1, 1)), roll: Math.atan2(r.y, u.y) }; }
function fromAngles(yaw: number, pitch: number, roll: number): Q4 { const [a, b, c] = [pitch / 2, yaw / 2, roll / 2], [s1, c1, s2, c2, s3, c3] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)]; return { x: s1 * c2 * c3 + c1 * s2 * s3, y: c1 * s2 * c3 - s1 * c2 * s3, z: c1 * c2 * s3 - s1 * s2 * c3, w: c1 * c2 * c3 + s1 * s2 * s3 }; }

interface Build { mass: number; radius: number; axles: number[]; drive: CarSpec['drive']; hz: number; damp: number; com: number }
/** Характер подвески по типу кузова, остальное берём у самой машины. */
const FEEL: Record<CarSpec['body'], { hz: number; damp: number; com: number }> = {
  sedan: { hz: 1.7, damp: 0.38, com: 0.36 }, suv: { hz: 1.55, damp: 0.37, com: 0.37 }, sport: { hz: 2.3, damp: 0.5, com: 0.32 }, van: { hz: 1.5, damp: 0.37, com: 0.31 }, truck: { hz: 1.4, damp: 0.42, com: 0.28 }, bus: { hz: 1.3, damp: 0.42, com: 0.32 },
};
const REST = 0.34;
const GEARS = [0.17, 0.32, 0.5, 0.74, 1.02];

export interface Controls { gas: number; steer: number; hand: boolean }
export interface Tyre { x: number; z: number; front: boolean; /** ход подвески вверх от покоя, м */ lift: number; spin: number; ground: boolean; /** насколько шина скользит, 0–1 */ slide: number; at: V3 }

export class Vehicle {
  readonly spec: CarSpec; readonly b: Build; readonly body: RAPIER.RigidBody; readonly shell: RAPIER.Collider; readonly tyres: Tyre[];
  steer = 0; gear = 0; rpm = 0.2; shift = 0; forward = 0; hit = 0; loose = 0; alive = true;
  controls: Controls = { gas: 0, steer: 0, hand: false };
  readonly target = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0 };
  private anchor: number; private k: number; private c: number;
  /** секунд с посадки: первое время машину нельзя вытолкнуть рывком, если рядом стена или другая машина */
  calm = 0;
  before: V3 = { x: 0, y: 0, z: 0 };

  constructor(private p: Physics, readonly kind: string, x: number, y: number, z: number, yaw: number, readonly mine: boolean) {
    const s = (this.spec = CARS[kind]), b = (this.b = { ...FEEL[s.body], com: FEEL[s.body].com * s.high, mass: s.mass, radius: s.r, axles: s.axles, drive: s.drive }), w = 2 * Math.PI * b.hz, h = s.high, m = b.mass;
    this.k = w * w * (m / 4); this.c = 2 * b.damp * Math.sqrt(this.k * (m / 4)); this.anchor = b.radius + REST - G / (w * w);
    const d = (mine ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(x, y, z).setRotation(yawQ(yaw)).setCanSleep(!mine).setCcdEnabled(mine)
      .setAngularDamping(0.25).setAdditionalMassProperties(m, { x: 0, y: b.com, z: s.len * 0.02 }, { x: (m / 12) * (h * h + s.len * s.len) * 0.85, y: (m / 12) * (s.wid * s.wid + s.len * s.len) * 0.85, z: (m / 12) * (h * h + s.wid * s.wid) * 1.25 }, { x: 0, y: 0, z: 0, w: 1 });
    this.body = p.world.createRigidBody(d);
    const low = 0.24, mid = s.body === 'van' || s.body === 'bus' ? h - 0.1 : s.body === 'truck' ? 1.05 : h * 0.62, r = 0.1, lower = RAPIER.ColliderDesc.roundCuboid(s.wid / 2 - r, (mid - low) / 2 - r, s.len / 2 - r, r).setTranslation(0, (mid + low) / 2, 0);
    const set = (c: RAPIER.ColliderDesc) => c.setDensity(0).setFriction(0.35).setRestitution(0.12).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 14);
    this.shell = p.world.createCollider(set(lower), this.body);
    if (s.body === 'truck') p.world.createCollider(set(RAPIER.ColliderDesc.roundCuboid(s.wid / 2 - 0.1, (h - mid) / 2, 0.85, 0.05).setTranslation(0, (h + mid) / 2 - 0.05, s.len / 2 - 0.95)), this.body);
    else if (mid < h - 0.2) p.world.createCollider(set(RAPIER.ColliderDesc.roundCuboid(s.wid * 0.36, (h - mid) / 2, s.len * 0.2, 0.05).setTranslation(0, (h + mid) / 2 - 0.05, -s.len * 0.05)), this.body);
    this.tyres = b.axles.flatMap((a) => [-1, 1].map((q): Tyre => ({ x: q * s.track, z: a, front: a > 0, lift: 0, spin: 0, ground: false, slide: 0, at: { x: 0, y: 0, z: 0 } })));
  }

  /** Машина ведёт себя как настоящая, пока не успокоится: её только что ударили. */
  release(sec: number) {
    if (this.mine) return;
    if (!this.loose) { const v = this.target.v; this.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); this.body.setLinvel({ x: Math.sin(this.target.yaw) * v, y: 0, z: Math.cos(this.target.yaw) * v }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    this.loose = Math.max(this.loose, sec);
  }
  hold() { this.loose = 0; this.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); }

  tick(dt: number) {
    const b = this.body, t = this.target;
    if (!this.mine && !this.loose) {
      const o = b.translation(); if (Math.hypot(o.x - t.x, o.z - t.z) > 2.5) { b.setTranslation({ x: t.x, y: t.y, z: t.z }, true); b.setRotation(fromAngles(t.yaw, t.pitch, t.roll), true); }
      b.setNextKinematicTranslation({ x: t.x, y: t.y, z: t.z }); b.setNextKinematicRotation(fromAngles(t.yaw, t.pitch, t.roll));
      return;
    }
    if (this.mine && this.calm > 0) { this.calm -= dt; const v = b.linvel(), k = Math.hypot(v.x, v.z), most = 1 + (0.8 - this.calm) * 11; if (k > most || v.y > 1) b.setLinvel({ x: v.x * Math.min(1, most / (k || 1)), y: Math.min(1, v.y), z: v.z * Math.min(1, most / (k || 1)) }, true); const w = b.angvel(), a = Math.hypot(w.x, w.y, w.z); if (a > 1.2) b.setAngvel({ x: w.x * 1.2 / a, y: w.y * 1.2 / a, z: w.z * 1.2 / a }, true); }
    const s = this.spec, B = this.b, q = b.rotation(), pos = b.translation(), vel = b.linvel(), om = b.angvel(), up = turnBy(q, { x: 0, y: 1, z: 0 }), fwd = turnBy(q, { x: 0, y: 0, z: 1 }), side = turnBy(q, { x: 1, y: 0, z: 0 }), m = B.mass, com = b.worldCom();
    this.before = vel;
    const f = (this.forward = dot(vel, fwd)), l = dot(vel, side), speed = Math.hypot(vel.x, vel.y, vel.z), c = this.mine ? this.controls : { gas: 0, steer: 0, hand: true };
    const wet = this.p.wet, dirt = !this.p.city.paved(pos.x, pos.z), swamp = pos.y < -1.1, mu0 = (0.72 + s.grip * 0.047) * (1 - wet * 0.28) * (dirt ? 0.68 : 1), base = B.axles[1] - B.axles[0];
    // Клавиатура — это «полный руль», поэтому угол ограничен тем, что шины способны выдержать на этой скорости.
    const most = Math.min(0.6, (base * mu0 * G) / Math.max(4, f * f) + 0.075), drift = speed > 6 && f > 0 ? clamp(Math.atan2(l, f), -0.6, 0.6) : 0;
    this.steer += clamp(clamp(c.steer * most + drift * 0.72, -0.62, 0.62) - this.steer, -dt * 3.4, dt * 3.4);
    // Мотор: тяга ограничена моментом на малой скорости и мощностью на большой.
    const push = m * s.acc * 0.92, power = push * 16, air = power / s.top ** 3, frac = Math.abs(f) / s.top;
    let g = GEARS.findIndex((x) => frac < x * 0.96); if (g < 0) g = GEARS.length - 1;
    if (g > this.gear || (g < this.gear && frac < (GEARS[this.gear - 1] ?? 0) * 0.82)) { this.shift = g > this.gear ? 0.16 : 0.08; this.gear = g; }
    this.shift = Math.max(0, this.shift - dt);
    const lo = this.gear ? GEARS[this.gear - 1] * 0.55 : 0, rev = clamp(0.22 + 0.78 * ((frac - lo) / (GEARS[this.gear] - lo)), 0.18, 1);
    this.rpm += (Math.max(rev, c.gas > 0 && speed < 3 ? 0.45 : 0) - this.rpm) * Math.min(1, dt * 9);
    let engine = 0, brake = 0;
    if (this.alive && c.gas > 0) { if (f < -0.5) brake = 1; else engine = Math.min(push, power / Math.max(1, f)) * c.gas * (this.shift ? 0.25 : 1) * (c.hand ? 1 : clamp(1.25 - Math.abs(drift) * 2.6, 0.15, 1)); }
    if (this.alive && c.gas < 0) { if (f > 0.6) brake = 1; else engine = -Math.min(push * 0.55, power * 0.3 / Math.max(1, -f)) * (f < -9 ? 0 : 1); }
    if (!c.gas && speed < 0.6) brake = 1;
    const driven = this.tyres.filter((w) => B.drive === 'all' || (B.drive === 'front') === w.front).length;
    let loads = 0;
    for (const w of this.tyres) {
      const from = add(pos, turnBy(q, { x: w.x, y: this.anchor, z: w.z })), ray = this.p.ray(from, { x: -up.x, y: -up.y, z: -up.z }, REST + B.radius, b);
      const spinTo = w.front || !c.hand ? f / B.radius : 0;
      if (!ray) { w.ground = false; w.slide = 0; w.lift += (-0.09 - w.lift) * Math.min(1, dt * 12); w.spin += spinTo * dt; continue; }
      const squeeze = REST + B.radius - ray.toi, at = add(from, up, -ray.toi), arm = { x: at.x - com.x, y: at.y - com.y, z: at.z - com.z }, v = { x: vel.x + om.y * arm.z - om.z * arm.y, y: vel.y + om.z * arm.x - om.x * arm.z, z: vel.z + om.x * arm.y - om.y * arm.x };
      const n = Math.max(0, Math.min(m * G * 1.6, this.k * squeeze + (squeeze > REST * 0.8 ? this.k * 3 * (squeeze - REST * 0.8) : 0) - this.c * dot(v, up)));
      loads += n; w.ground = true; w.at = at; w.lift = squeeze - G / (4 * Math.PI ** 2 * B.hz ** 2);
      const a = w.front ? this.steer : 0, sa = Math.sin(a), ca = Math.cos(a), nn = ray.normal, flat = (d: V3) => { const k = dot(d, nn), o = add(d, nn, -k), len = Math.hypot(o.x, o.y, o.z) || 1; return { x: o.x / len, y: o.y / len, z: o.z / len }; };
      const wf = flat({ x: fwd.x * ca + side.x * sa, y: fwd.y * ca + side.y * sa, z: fwd.z * ca + side.z * sa }), ws = flat({ x: side.x * ca - fwd.x * sa, y: side.y * ca - fwd.y * sa, z: side.z * ca - fwd.z * sa }), vf = dot(v, wf), vs = dot(v, ws), share = m / 4;
      const lock = c.hand && !w.front, mu = mu0 * (w.front ? 1 : 1.07) * (lock ? 0.88 : 1), cap = mu * n;
      let fx = 0;
      if (lock) fx = clamp((-vf * share) / dt * 0.5, -cap, cap);
      else if (brake) fx = clamp((-vf * share) / dt * 0.6, -Math.min(cap * 0.94, m * 0.36 * G * (w.front ? 1.2 : 0.8)), Math.min(cap * 0.94, m * 0.36 * G));
      else if (B.drive === 'all' || (B.drive === 'front') === w.front) fx = clamp(engine / driven, -cap * 0.92, cap * 0.92);
      fx -= clamp(vf * share * 0.02 * G * 0.2, -n * 0.014, n * 0.014);
      // Кривая шины: сцепление растёт до угла увода около 8°, дальше падает — начинается скольжение.
      const slip = Math.atan2(Math.abs(vs), Math.abs(vf) + 1.2), curve = Math.sin(1.45 * Math.atan(9.5 * slip)), room = Math.sqrt(Math.max(0, cap * cap - fx * fx)), fy = clamp((-vs * share) / dt * 0.55, -room * Math.max(0.12, curve), room * Math.max(0.12, curve));
      w.slide = clamp((slip - 0.16) * 2.4, 0, 1) * clamp((Math.abs(vs) - 1) / 3, 0, 1);
      if (lock || (brake && Math.abs(fx) > cap * 0.9)) w.slide = Math.max(w.slide, clamp(Math.abs(vf) / 9, 0, 0.9));
      if (engine && Math.abs(fx) > cap * 0.9 && speed < 9) w.slide = Math.max(w.slide, 0.6);
      w.spin += (lock ? 0 : vf / B.radius) * dt;
      b.applyImpulseAtPoint({ x: up.x * n * dt, y: up.y * n * dt, z: up.z * n * dt }, at, true);
      // Боковая сила чуть выше земли: так кренится, но не опрокидывается на ровном месте.
      const grip = { x: (wf.x * fx + ws.x * fy) * dt, y: (wf.y * fx + ws.y * fy) * dt, z: (wf.z * fx + ws.z * fy) * dt }, lift = (com.y - at.y) * 0.3;
      b.applyImpulseAtPoint(grip, { x: at.x, y: at.y + lift, z: at.z }, true);
    }
    // Сопротивление воздуха и лёгкая стабилизация, как у ESP.
    const d = air * speed * (dirt ? 2 : 1) + (swamp ? m * 1.1 : 0) + (loads ? m * 0.012 : 0);
    b.applyImpulse({ x: -vel.x * d * dt, y: 0, z: -vel.z * d * dt }, true);
    if (loads && c.hand && this.mine) b.applyTorqueImpulse({ x: 0, y: -om.y * m * 1.9 * dt, z: 0 }, true);
    if (loads && !c.hand && speed > 4) { const want = (f * Math.tan(this.steer)) / base; b.applyTorqueImpulse({ x: 0, y: clamp(want - om.y, -1.2, 1.2) * m * 0.55 * dt, z: 0 }, true); }
  }

  /** Поза с учётом времени, прошедшего после последнего шага: движение остаётся плавным. */
  pose() { const p = this.body.translation(), v = this.body.linvel(), o = this.body.angvel(), r = this.p.behind, a = angles(this.body.rotation()); return { x: p.x + v.x * r, y: p.y + v.y * r, z: p.z + v.z * r, yaw: a.yaw + o.y * r, pitch: a.pitch, roll: a.roll }; }
  /** Вернуть машину на колёса. */
  upright(city: City) { const p = this.body.translation(), a = angles(this.body.rotation()); this.body.setTranslation({ x: p.x, y: city.ground(p.x, p.z) + 0.5, z: p.z }, true); this.body.setRotation(yawQ(a.yaw), true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
  /** Колёса смотрят не вниз. */
  get flipped() { return turnBy(this.body.rotation(), { x: 0, y: 1, z: 0 }).y < 0.35; }
}

export interface Thing { kind: 'bin' | 'cone' | 'box' | 'pole' | 'signal'; body: RAPIER.RigidBody; home: V3; id: number; moved: boolean }
export interface Limb { from: string; to: string; body: RAPIER.RigidBody; /** из тела в кость: поворот кости в момент падения */ q0: Q4; b0: Q4; half: number }
export interface Doll { limbs: Limb[]; age: number; bodies: RAPIER.RigidBody[] }

let ready: Promise<void> | undefined;

export class Physics {
  readonly world: RAPIER.World; private queue = new RAPIER.EventQueue(true); private rest = 0;
  readonly autos = new Map<number, Vehicle>(); readonly things = new Map<number, Thing>(); readonly dolls = new Set<Doll>();
  private spots: { kind: Thing['kind']; x: number; z: number; id: number }[] = [];
  private posts = new Map<number, { kind: 'pole' | 'signal'; i: number; x: number; z: number; box: Box }>();
  /** сломанные столбы: номер фонаря или светофора */
  readonly broken: { kind: 'pole' | 'signal'; i: number }[] = [];
  private walker: RAPIER.RigidBody; private owner = new Map<number, Vehicle>();
  car?: Vehicle; wet = 0; private wait = 0;

  static async load(city: City): Promise<Physics> { ready ??= RAPIER.init(); await ready; return new Physics(city); }

  private constructor(readonly city: City) {
    const w = (this.world = new RAPIER.World({ x: 0, y: -G, z: 0 })); w.timestep = STEP;
    const land = w.createRigidBody(RAPIER.RigidBodyDesc.fixed()), put = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, mu = 0.6) => w.createCollider(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).setFriction(mu), land);
    put(-HALF - ROAD, -HALF - ROAD, HALF + ROAD, HALF + ROAD, -2, 0, 0.8);
    // Степь: та же сетка высот, что у сервера. Rapier читает её по столбцам.
    const W = SIDE + 1, hs = new Float32Array(W * W); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) hs[i * W + j] = city.heights[j * W + i];
    w.createCollider(RAPIER.ColliderDesc.heightfield(SIDE, SIDE, hs, { x: LAND * 2, y: 1, z: LAND * 2 }).setFriction(0.8), land);
    for (const b of city.blocks) put(b.x0, b.z0, b.x1, b.z1, -1, KERB, 0.8);
    for (const [a, b] of [[-BOUND - 10, 0], [BOUND + 10, 0], [0, -BOUND - 10], [0, BOUND + 10]]) put(a - (a ? 5 : BOUND), b - (b ? 5 : BOUND), a + (a ? 5 : BOUND), b + (b ? 5 : BOUND), -5, 160);
    put(ROOM_X - 40, -1000, ROOM_X + 40, 1000, -2, 0, 0.8);
    put(REALM.x - 50, REALM.z - 50, REALM.x + 50, REALM.z + 50, -2, 0, 0.8); w.createCollider(RAPIER.ColliderDesc.cylinder(REALM.high / 2, REALM.dais + 1.5).setTranslation(REALM.x, REALM.high / 2 - 0.05, REALM.z), land);
    const posts = new Map<Box, { kind: 'pole' | 'signal'; i: number }>(); city.posts.lamps.forEach((b, i) => posts.set(b, { kind: 'pole', i })); city.posts.lights.forEach((b, i) => posts.set(b, { kind: 'signal', i }));
    for (const b of city.boxes) { const c = put(b.x0, b.z0, b.x1, b.z1, Math.min(0, b.h - 6), b.h, 0.45), p = posts.get(b); if (p) this.posts.set(c.handle, { ...p, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, box: b }); }
    let id = 1; const spot = (kind: Thing['kind'], x: number, z: number) => { const q = { x, z }; if (!city.collide(q, city.ground(x, z) + 0.2, 0.35).hit) this.spots.push({ kind, x, z, id }); id++; };
    city.lamps.forEach((l, i) => { if (i % 4 === 1) spot('bin', l.x + Math.cos(l.yaw) * 1.1, l.z - Math.sin(l.yaw) * 1.1); });
    for (const p of city.pois) { if (p.kind === 'repair' || p.kind === 'race' || p.kind === 'bus') for (let i = 0; i < 6; i++) spot('cone', p.x - 6 + i * 2.4, p.z + 5.5 + (i % 2) * 0.6); if (p.kind === 'courier' || p.id === 'depot' || p.id === 'biz-shop' || p.id === 'biz-market') for (let i = 0; i < 9; i++) spot('box', p.x - 3.4 + (i % 3) * 0.62, p.z + 2.2 + Math.floor(i / 3) * 0.6); }
    this.walker = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); w.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.32).setTranslation(0, 0.9, 0).setFriction(0.2), this.walker);
    w.step();
  }

  ray(o: V3, d: V3, max: number, skip: RAPIER.RigidBody) { const h = this.world.castRayAndGetNormal(new RAPIER.Ray(o, d), max, true, undefined, undefined, undefined, skip); return h ? { toi: h.timeOfImpact, normal: h.normal } : null; }

  get behind() { return this.rest; }

  // ---------- машины ----------
  add(kind: string, x: number, y: number, z: number, yaw: number, mine = false): Vehicle { const v = new Vehicle(this, kind, x, y, z, yaw, mine); this.owner.set(v.body.handle, v); return v; }
  remove(v: Vehicle) { this.owner.delete(v.body.handle); this.world.removeRigidBody(v.body); if (this.car === v) this.car = undefined; }

  step(dt: number, me: { x: number; y: number; z: number; foot: boolean }, onHit: (v: Vehicle, force: number, other?: Vehicle) => void) {
    this.wait -= dt; if (this.wait <= 0) { this.wait = 0.4; this.furnish(me); }
    // Скачок тела пешехода через setNext… физика считает огромной скоростью и выстреливает машиной, поэтому дальние переносы — мгновенные.
    const was = this.walker.translation(); if (this.walker.isEnabled() !== me.foot) this.walker.setEnabled(me.foot);
    if (me.foot) { if (Math.hypot(was.x - me.x, was.y - me.y, was.z - me.z) > 0.6) this.walker.setTranslation({ x: me.x, y: me.y, z: me.z }, true); this.walker.setNextKinematicTranslation({ x: me.x, y: me.y, z: me.z }); }
    this.rest = Math.min(this.rest + dt, STEP * 8);
    const all = [...this.autos.values(), ...(this.car ? [this.car] : [])];
    while (this.rest >= STEP) {
      this.rest -= STEP;
      for (const v of all) v.tick(STEP);
      this.world.step(this.queue);
      this.queue.drainContactForceEvents((e) => {
        const c1 = this.world.getCollider(e.collider1()), c2 = this.world.getCollider(e.collider2()), a = this.owner.get(c1?.parent()?.handle ?? -1), b = this.owner.get(c2?.parent()?.handle ?? -1), n = e.maxForceDirection();
        for (const [v, o, h] of [[a, b, e.collider2()], [b, a, e.collider1()]] as [Vehicle | undefined, Vehicle | undefined, number][]) {
          if (!v || (!v.mine && !v.loose) || (Math.abs(n.y) > 0.8 && !v.flipped)) continue;
          const force = (e.totalForceMagnitude() * STEP) / v.b.mass;
          v.hit = Math.max(v.hit, force); onHit(v, force, o);
          const post = this.posts.get(h);
          // Столб не выдерживает сильного удара и падает, машина теряет часть скорости.
          if (post && force * v.b.mass > 2600) { this.snap(h, post, v); v.body.setLinvel({ x: v.before.x * 0.78, y: v.before.y, z: v.before.z * 0.78 }, true); }
        }
      });
      for (const v of all) if (v.loose) { v.loose = Math.max(0, v.loose - STEP); if (!v.loose) { const s = v.body.linvel(); if (Math.hypot(s.x, s.z) > 0.25) v.loose = 0.2; } }
      for (const d of this.dolls) { d.age += STEP; if (d.age > 5) for (const b of d.bodies) b.sleep(); }
    }
  }
  private snap(h: number, p: { kind: 'pole' | 'signal'; i: number; x: number; z: number; box: Box }, v: Vehicle) {
    const c = this.world.getCollider(h); if (!c) return;
    this.world.removeCollider(c, true); this.posts.delete(h); this.broken.push({ kind: p.kind, i: p.i }); p.box.h = -1;
    const tall = p.kind === 'pole' ? 7 : 5, b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, KERB + 0.05, p.z).setRotation(yawQ((p.kind === 'pole' ? this.city.lamps : this.city.lights)[p.i].yaw)).setAngularDamping(0.5));
    this.world.createCollider(RAPIER.ColliderDesc.capsule(tall / 2 - 0.1, 0.08).setTranslation(0, tall / 2, 0).setMass(110).setFriction(0.7), b);
    b.applyImpulseAtPoint({ x: v.before.x * 22, y: 60, z: v.before.z * 22 }, { x: p.x, y: 0.6, z: p.z }, true);
    this.things.set(1e6 + h, { kind: p.kind, body: b, home: { x: p.x, y: 0, z: p.z }, id: 1e6 + h, moved: true });
  }
  /** Мелочь на улице существует только рядом с игроком. */
  private furnish(me: V3) {
    for (const s of this.spots) {
      const d = Math.hypot(s.x - me.x, s.z - me.z), has = this.things.get(s.id);
      if (!has && d < 55) {
        const y = this.city.ground(s.x, s.z), b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(s.x, y + 0.01, s.z).setAngularDamping(0.4).setLinearDamping(0.05)), c = s.kind === 'bin' ? RAPIER.ColliderDesc.cylinder(0.42, 0.24).setTranslation(0, 0.42, 0).setMass(16) : s.kind === 'cone' ? RAPIER.ColliderDesc.cone(0.33, 0.2).setTranslation(0, 0.33, 0).setMass(2.4) : RAPIER.ColliderDesc.cuboid(0.27, 0.2, 0.27).setTranslation(0, 0.2, 0).setMass(5);
        this.world.createCollider(c.setFriction(0.7).setRestitution(0.2), b); b.sleep();
        this.things.set(s.id, { kind: s.kind, body: b, home: { x: s.x, y, z: s.z }, id: s.id, moved: false });
      } else if (has && d > 80) { const p = has.body.translation(); if (Math.hypot(p.x - me.x, p.z - me.z) > 80) { this.world.removeRigidBody(has.body); this.things.delete(s.id); } }
    }
  }

  // ---------- падение человека ----------
  /** joints — мировые точки суставов, turns — мировые повороты костей в момент падения. */
  doll(joints: Record<string, V3>, turns: Record<string, Q4>, push: V3): Doll {
    const w = this.world, bodies = new Map<string, RAPIER.RigidBody>(), limbs: Limb[] = [], parts: [string, string, string, number, number][] = [
      ['pelvis', 'pelvis', 'chest', 0.13, 14], ['chest', 'chest', 'neck', 0.15, 24], ['head', 'neck', 'top', 0.1, 5],
      ['lArm', 'lArm', 'lFore', 0.05, 2.4], ['lFore', 'lFore', 'lHand', 0.045, 1.8], ['rArm', 'rArm', 'rFore', 0.05, 2.4], ['rFore', 'rFore', 'rHand', 0.045, 1.8],
      ['lThigh', 'lThigh', 'lCalf', 0.075, 8], ['lCalf', 'lCalf', 'lFoot', 0.06, 4], ['rThigh', 'rThigh', 'rCalf', 0.075, 8], ['rCalf', 'rCalf', 'rFoot', 0.06, 4]];
    for (const [name, a, b, r, mass] of parts) {
      const p = joints[a], t = joints[b], d = { x: t.x - p.x, y: t.y - p.y, z: t.z - p.z }, len = Math.max(0.08, Math.hypot(d.x, d.y, d.z)), u = { x: d.x / len, y: d.y / len, z: d.z / len };
      // Поворот, который переводит ось Y капсулы в направление кости.
      const q = u.y < -0.9999 ? { x: 1, y: 0, z: 0, w: 0 } : (() => { const k = { x: u.z, y: 0, z: -u.x, w: 1 + u.y }, n = Math.hypot(k.x, k.z, k.w); return { x: k.x / n, y: 0, z: k.z / n, w: k.w / n }; })();
      const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation((p.x + t.x) / 2, Math.max(r + 0.02, (p.y + t.y) / 2), (p.z + t.z) / 2).setRotation(q).setAngularDamping(3.2).setLinearDamping(0.12).setCcdEnabled(true));
      w.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.01, len / 2 - r * 0.6), r).setMass(mass).setFriction(0.85).setCollisionGroups(0x00020001), body);
      body.setLinvel({ x: push.x * (0.8 + mass * 0.012), y: push.y, z: push.z * (0.8 + mass * 0.012) }, true);
      bodies.set(name, body); limbs.push({ from: a, to: b, body, q0: turns[a] ?? q, b0: q, half: len / 2 });
    }
    const join = (a: string, b: string, at: string, hinge?: [number, number]) => {
      const A = bodies.get(a)!, B = bodies.get(b)!, j = joints[at], local = (x: RAPIER.RigidBody) => { const t = x.translation(), q = x.rotation(); return turnBy({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: j.x - t.x, y: j.y - t.y, z: j.z - t.z }); };
      void hinge; w.createImpulseJoint(RAPIER.JointData.spherical(local(A), local(B)), A, B, true);
    };
    join('pelvis', 'chest', 'chest'); join('chest', 'head', 'neck'); join('chest', 'lArm', 'lArm'); join('chest', 'rArm', 'rArm'); join('lArm', 'lFore', 'lFore'); join('rArm', 'rFore', 'rFore');
    join('pelvis', 'lThigh', 'lThigh'); join('pelvis', 'rThigh', 'rThigh'); join('lThigh', 'lCalf', 'lCalf'); join('rThigh', 'rCalf', 'rCalf');
    const d: Doll = { limbs, age: 0, bodies: [...bodies.values()] }; this.dolls.add(d);
    return d;
  }
  drop(d: Doll) { if (this.dolls.delete(d)) for (const b of d.bodies) this.world.removeRigidBody(b); }
  /** Взрыв раскидывает всё вокруг. */
  blast(x: number, z: number, r: number, power: number) {
    const hit = (b: RAPIER.RigidBody, m: number) => { const p = b.translation(), dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < r && b.isDynamic()) { const k = (1 - d / r) * power * m; b.applyImpulse({ x: (dx / (d || 1)) * k, y: k * 0.7, z: (dz / (d || 1)) * k }, true); b.applyTorqueImpulse({ x: k * 0.3, y: 0, z: k * 0.2 }, true); } };
    for (const t of this.things.values()) hit(t.body, t.body.mass()); if (this.car) hit(this.car.body, this.car.b.mass * 0.6);
    for (const v of this.autos.values()) if (Math.hypot(v.target.x - x, v.target.z - z) < r) { v.release(3); hit(v.body, v.b.mass * 0.6); } for (const d of this.dolls) for (const b of d.bodies) hit(b, b.mass());
  }
  dispose() { this.world.free(); this.queue.free(); }
}
