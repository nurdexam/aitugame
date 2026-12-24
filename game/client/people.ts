import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { blade, CUT } from '../city/realm';
import { SKINS, type WeaponId } from '../city/data';
import { turnBy, type Doll, type Physics } from './physics';
import type { Preset } from './quality';

/**
 * Люди — модели Microsoft Rocketbox (лицензия MIT, см. public/people/LICENSE.txt).
 * У всех один скелет, поэтому набор движений общий: public/people/moves.json.
 */
interface Move { d: number; n: number; q: Record<string, string>; travel?: number; y?: number[] }
const bone = (n: string) => THREE.PropertyBinding.sanitizeNodeName(n ? `Bip01 ${n}` : 'Bip01');
const damp = THREE.MathUtils.damp;

function clip(name: string, m: Move): THREE.AnimationClip {
  const times = Array.from({ length: m.n }, (_, i) => (i / (m.n - 1)) * m.d), tracks: THREE.KeyframeTrack[] = [];
  for (const [b, raw] of Object.entries(m.q)) {
    const s = atob(raw), u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    const q = Array.from(new Int16Array(u.buffer), (v) => v / 32767), whole = q.length > 4;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone(b)}.quaternion`, whole ? times : [0], q));
  }
  if (m.y) tracks.push(new THREE.VectorKeyframeTrack(`${bone('')}.position`, times, m.y.flatMap((y) => [0, y, 0])));
  return new THREE.AnimationClip(name, m.d, tracks);
}

interface Asset { scene: THREE.Object3D }
export interface Pose { speed: number; air: boolean; mood: string; w: WeaponId; yaw: number; pitch: number; emote: string; dt: number; far: number }

export class Person {
  readonly root = new THREE.Group();
  private tilt = new THREE.Group();
  private model?: THREE.Object3D; private full: THREE.Object3D[] = []; private lod?: THREE.Object3D;
  private mixer?: THREE.AnimationMixer; private acts = new Map<string, THREE.AnimationAction>();
  private b: Record<string, THREE.Object3D> = {};
  private weapon?: THREE.Object3D; private has = '';
  private kind = 0; private cutAt = 9999; private ready = 0; private stop = 0; private hitX = 0; private hitZ = 0; private lean = 0; private leanV = 0; private readyW = 0; private edge = new THREE.Vector3(0, 1, 0); private path: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = []; private trail?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private punch = 9; private spell = 9; private arm = 0; private fall = 0; private flash = 0; private raise = 0; private skip = 0; private debt = 0; private aimW = 0;
  private hand = new THREE.Vector3(); private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private q3 = new THREE.Quaternion();
  private gone = false; private doll?: Doll; private phys?: Physics; private wake = 1; private rest = new Map<string, THREE.Quaternion>(); private slid = new THREE.Vector3(); /** где таз у стоящего человека */ private home = new THREE.Vector3();
  height = 1.8;

  constructor(private crowd: Crowd, readonly skin: number) {
    this.root.add(this.tilt); this.tilt.rotation.order = 'YXZ';
    crowd.load(skin).then((a) => { if (!this.gone) this.wear(a); }).catch(() => { /* сеть подвела: человек останется невидимым, игра идёт дальше */ });
  }
  private wear(a: Asset) {
    const m = clone(a.scene);
    this.model = m; this.tilt.add(m);
    m.traverse((o) => { const key = Object.keys(BONES).find((k) => o.name === bone(BONES[k])); if (key && !this.b[key]) this.b[key] = o; if (o.name === 'lod') this.lod = o; });
    m.traverse((o) => { if (o instanceof THREE.SkinnedMesh) { o.frustumCulled = false; if (!this.under(o, 'lod')) { o.castShadow = true; this.full.push(o); } } });
    if (this.b.pelvis) this.home.copy(this.b.pelvis.position);
    if (this.lod) this.lod.visible = false;
    this.mixer = new THREE.AnimationMixer(m);
    const f = SKINS[this.skin].female;
    for (const [k, name] of Object.entries({ idle: f ? 'f_idle_neutral_01' : this.root.id % 2 ? 'm_idle_neutral_01' : 'm_idle_neutral_03', walk: f ? 'f_walk_neutral_01' : 'm_walk_neutral_01', run: f ? 'f_run_neutral_01' : 'm_run_neutral_01', sprint: f ? 'f_run_neutral_01' : 'm_run_fast_01' })) this.act(k, name);
    this.acts.get('idle')!.setEffectiveWeight(1);
    this.mixer.setTime(Math.random() * 3);
  }
  private under(o: THREE.Object3D, name: string) { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name === name) return true; return false; }
  private act(k: string, name: string) {
    let a = this.acts.get(k);
    if (!a && this.mixer) { a = this.mixer.clipAction(this.crowd.clips.get(name)!); a.play(); a.setEffectiveWeight(0); this.acts.set(k, a); }
    return a;
  }

  cast() { this.spell = 0; }
  /** Удар мечом: 0 — справа налево, 1 — слева направо, 2 — сверху. */
  slash(kind: number) { this.kind = kind; this.cutAt = 0; this.ready = 2.4; this.path.length = 0; }
  /** Меч отскочил от чужого блока. */
  recoil() { if (this.cutAt < CUT.cut) this.cutAt = CUT.cut; this.stop = 0.07; }
  /** Клинок на миг вязнет в цели. */
  bite() { this.stop = 0.055; }
  /** Тело отшатывается от удара, dx и dz — куда толкнуло. */
  flinch(dx: number, dz: number, f: number) { this.hitX = dx; this.hitZ = dz; this.leanV = Math.min(6.5, this.leanV + 1.6 + f * 0.9); }
  swing() { this.punch = 0; this.arm ^= 1; }
  shot() { this.flash = 0.05; this.raise = 1.2; }

  /** Тело падает по-настоящему: каждая часть — твёрдое тело на суставах. */
  tumble(phys: Physics, push: { x: number; y: number; z: number }) {
    if (this.doll || !this.model || !this.b.chest) return;
    this.root.updateMatrixWorld(true);
    const joints: Record<string, THREE.Vector3> = {}, turns: Record<string, THREE.Quaternion> = {};
    for (const [k, o] of Object.entries(this.b)) { joints[k] = o.getWorldPosition(new THREE.Vector3()); turns[k] = o.getWorldQuaternion(new THREE.Quaternion()); }
    if (!joints.neck || !joints.head) return;
    joints.top = joints.head.clone().add(joints.head.clone().sub(joints.neck).setLength(0.17));
    this.phys = phys; this.doll = phys.doll(joints, turns, push);
  }
  private ragdoll(): boolean {
    const d = this.doll; if (!d) return false;
    this.root.updateMatrixWorld(true);
    d.limbs.forEach((l, i) => {
      const o = this.b[DRIVES[i][1]], r = l.body.rotation(), b0 = this.q3.set(l.b0.x, l.b0.y, l.b0.z, l.b0.w).invert(); if (!o?.parent) return;
      const world = this.q1.set(r.x, r.y, r.z, r.w).multiply(b0).multiply(this.q2.set(l.q0.x, l.q0.y, l.q0.z, l.q0.w));
      if (!i) { const c = l.body.translation(), e = turnBy(r, { x: 0, y: -l.half, z: 0 }); o.parent.worldToLocal(this.v1.set(c.x + e.x, c.y + e.y, c.z + e.z)); o.position.copy(this.v1); this.slid.copy(this.v1); }
      o.quaternion.copy(o.parent.getWorldQuaternion(this.q2).invert().multiply(world)); o.updateWorldMatrix(false, true);
      this.rest.set(DRIVES[i][1], o.quaternion.clone());
    });
    return true;
  }
  /** Точка, где на самом деле лежит тело. */
  get lying(): THREE.Vector3 | null { const t = this.doll?.bodies[0].translation(); return t ? this.v2.set(t.x, t.y, t.z) : null; }

  update(p: Pose) {
    if (!this.mixer || !this.model) return;
    const near = p.far < this.crowd.q.near * 0.6;
    for (const m of this.full) m.visible = near;
    if (this.lod) this.lod.visible = !near;
    // Дальних обновляем реже: глаз этого не замечает, а процессор отдыхает.
    this.debt += p.dt;
    const every = p.far < 25 ? 1 : p.far < 60 ? 2 : 4;
    if (!this.doll && this.skip++ % every) return;
    const dt = this.debt; this.debt = 0;
    const down = p.mood === 'ko', s = down ? 0 : p.speed, blend = Math.min(1, dt * 9);
    const want: Record<string, number> = { idle: s < 0.3 ? 1 : 0, walk: 0, run: 0, sprint: 0 };
    if (s >= 0.3) { const a = THREE.MathUtils.clamp((s - 1.9) / 1.1, 0, 1), b = THREE.MathUtils.clamp((s - 4.4) / 1.4, 0, 1); want.walk = 1 - a; want.run = a * (1 - b); want.sprint = a * b; }
    if (p.mood === 'sit') { this.act('sit', SKINS[this.skin].female ? 'f_sit_chair_idle_neutral_01' : 'm_sit_chair_idle_neutral_01'); for (const k of Object.keys(want)) want[k] = 0; want.sit = 1; }
    const emote = !down && s < 0.3 && p.mood !== 'aim' ? EMOTE[p.emote] : undefined;
    if (emote) { this.act(p.emote, emote); want[p.emote] = 1; want.idle = 0; }
    for (const [k, a] of this.acts) a.setEffectiveWeight(a.getEffectiveWeight() + ((want[k] ?? 0) - a.getEffectiveWeight()) * blend);
    const f = SKINS[this.skin].female, rate = (k: string, v: number) => this.acts.get(k)?.setEffectiveTimeScale(THREE.MathUtils.clamp(s / v, 0.6, 1.7));
    rate('walk', f ? 1.21 : 1.02); rate('run', f ? 2.76 : 2.87); rate('sprint', f ? 3.6 : 5.86);
    this.acts.get('idle')!.setEffectiveTimeScale(down ? 0 : 1);
    this.mixer.update(dt);
    if (this.doll) {
      if (down) { this.tilt.rotation.x = 0; this.tilt.position.y = 0; this.fall = 1; this.ragdoll(); this.gear('fist'); return; }
      this.phys!.drop(this.doll); this.doll = undefined; this.wake = 0;
    }

    // Нокаут: человек оседает и ложится на спину.
    this.fall = THREE.MathUtils.clamp(this.fall + (down ? dt * 1.9 : -dt * 1.6), 0, 1);
    const k = this.fall < 1 ? this.fall * this.fall * (3 - 2 * this.fall) : 1;
    this.tilt.rotation.x = -k * 1.5; this.tilt.position.y = k * 0.13 + (p.air ? 0.03 : 0);
    const b = this.b;
    // Встаёт: поза упавшего тела плавно переходит в обычную.
    if (this.wake < 1) { this.wake = Math.min(1, this.wake + dt * 1.3); const w = this.wake * this.wake * (3 - 2 * this.wake); b.pelvis.position.lerpVectors(this.slid, this.home, w); for (const [name, q] of this.rest) { const o = b[name]; if (o && name !== 'pelvis') o.quaternion.slerpQuaternions(q, o.quaternion.clone(), w); } }
    if (k > 0.02) { this.bend('lThigh', 0.35 * Math.sin(k * Math.PI)); this.bend('rThigh', 0.5 * Math.sin(k * Math.PI)); }
    if (p.air && !down) { this.bend('lThigh', -0.7); this.bend('rThigh', -0.25); this.bend('lCalf', 0.9); this.bend('rCalf', 0.6); }

    if (this.stop > 0) this.stop -= dt; else this.cutAt += dt * 1000;
    // Отдача от удара: корпус гнётся, как на пружине, и возвращается.
    this.leanV += (-150 * this.lean - 13 * this.leanV) * Math.min(dt, 0.033); this.lean += this.leanV * Math.min(dt, 0.033);
    if (Math.abs(this.lean) > 0.004 && !down) { const ax = this.v2.set(this.hitZ, 0, -this.hitX).normalize().clone(); this.spin('pelvis', ax, this.lean * 0.3); this.spin('chest', ax, this.lean * 0.85); this.spin('neck', ax, -this.lean * 0.5); }
    this.punch += dt; this.spell += dt; this.raise = Math.max(0, this.raise - dt); this.flash = Math.max(0, this.flash - dt);
    this.gear(p.w);
    const gun = p.w === 'pistol' || p.w === 'smg', aiming = !down && gun && (p.mood === 'aim' || this.raise > 0);
    this.aimW = damp(this.aimW, aiming ? 1 : 0, 14, dt);
    this.root.updateMatrixWorld(true);
    if (this.aimW > 0.02 && b.rArm) {
      const d = this.v2.set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch)), right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      this.point('rArm', 'rFore', d.clone().addScaledVector(right, 0.12).add(new THREE.Vector3(0, -0.12, 0)).normalize(), this.aimW); this.point('rFore', 'rHand', d.clone().addScaledVector(right, 0.05), this.aimW);
      this.point('lArm', 'lFore', d.clone().addScaledVector(right, -0.75).add(new THREE.Vector3(0, -0.3, 0)).normalize(), this.aimW * 0.9); this.point('lFore', 'lHand', d.clone().addScaledVector(right, -0.62 + 0.0).multiplyScalar(1).add(new THREE.Vector3(0, 0.05, 0)).normalize(), this.aimW * 0.9);
    } else if (p.w === 'sword' && b.rArm && !down) {
      this.fence(p, dt);
    } else if (this.spell < 0.5 && b.rArm) {
      // Заклинание: свободная рука выбрасывается вперёд.
      const t = this.spell / 0.5, w = Math.min(1, t * 7, (1 - t) * 4), d = new THREE.Vector3(Math.sin(p.yaw), 0.18, Math.cos(p.yaw)).normalize(); this.point('lArm', 'lFore', d, w); this.point('lFore', 'lHand', d, w);
    } else if (this.punch < 0.42 && b.rArm) {
      // Удар: рука уходит назад и резко выбрасывается вперёд.
      const t = this.punch / 0.42, hit = t < 0.3 ? -t / 0.3 : Math.sin(((t - 0.3) / 0.7) * Math.PI), bat = p.w === 'bat', L = !bat && this.arm, w = Math.min(1, Math.min(t * 6, (1 - t) * 5)), sx = Math.sin(p.yaw), sz = Math.cos(p.yaw), side = L ? 1 : -1;
      const d = bat ? new THREE.Vector3(sx * Math.max(0.1, hit) - sz * (-hit) * 0.7, 0.55 - Math.max(0, hit) * 0.55, sz * Math.max(0.1, hit) + sx * -hit * 0.7) : new THREE.Vector3(sx * hit + sz * side * -0.12, -0.05 - (1 - Math.abs(hit)) * 0.4, sz * hit + sx * side * 0.12);
      d.normalize();
      this.point(L ? 'lArm' : 'rArm', L ? 'lFore' : 'rFore', d, w); this.point(L ? 'lFore' : 'rFore', L ? 'lHand' : 'rHand', new THREE.Vector3(sx, bat ? 0.4 - hit * 0.5 : 0.05, sz).normalize(), w);
    }
    if (this.weapon && b.rHand) {
      b.rHand.updateWorldMatrix(true, false);
      const w = this.weapon; b.rHand.getWorldPosition(this.hand); w.position.copy(this.tilt.worldToLocal(this.hand));
      const bat = p.w === 'bat', act = this.punch < 0.42 ? Math.sin((this.punch / 0.42) * Math.PI) : 0;
      w.rotation.set(bat ? -1.1 + act * 1.7 : gun ? THREE.MathUtils.lerp(1.15, -p.pitch, this.aimW) : 0, 0, 0);
      if (p.w === 'sword') { w.quaternion.setFromUnitVectors(EDGE, this.edge); this.sweep(w, dt, near); }
      const fl = w.getObjectByName('flash'); if (fl) fl.visible = this.flash > 0;
    }
  }

  /** Фехтование: рука, корпус и клинок идут по той же дуге, по которой сервер считает попадание. */
  private fence(p: Pose, dt: number) {
    const cut = this.cutAt < CUT.end, block = p.mood === 'block' && !cut; this.ready = block ? 1.2 : Math.max(0, this.ready - dt); this.readyW = damp(this.readyW, cut || block || this.ready > 0 ? 1 : 0, cut ? 30 : 9, dt);
    const { a, e } = cut ? blade(this.kind, this.cutAt) : block ? { a: 1.35, e: 0.42 } : this.ready > 0 ? { a: -0.25, e: 0.95 } : { a: -0.5, e: -0.75 };
    this.edge.lerp(this.v2.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), 1 - Math.exp(-dt * (cut ? 60 : 14))).normalize();
    if (this.readyW < 0.02) return;
    const w = this.readyW, dir = (aa: number, ee: number) => new THREE.Vector3(Math.sin(p.yaw + aa) * Math.cos(ee), Math.sin(ee), Math.cos(p.yaw + aa) * Math.cos(ee)), up = new THREE.Vector3(0, 1, 0);
    // Сначала поворачиваются плечи, рука догоняет: так удар получает силу.
    if (cut) { const lead = blade(this.kind, Math.min(CUT.end, this.cutAt + 45)); this.spin('chest', up, lead.a * 0.34); if (this.kind === 2) this.spin('chest', dir(Math.PI / 2, 0), -(lead.e - 0.6) * 0.2); this.spin('neck', up, -lead.a * 0.22); }
    if (block) { this.spin('chest', up, -0.25); this.point('rArm', 'rFore', dir(-0.55, -0.35), w); this.point('rFore', 'rHand', dir(0.15, 0.55), w); this.point('lArm', 'lFore', dir(0.5, -0.3), w); this.point('lFore', 'lHand', dir(0.1, 0.75), w); return; }
    if (cut) { const s = blade(this.kind, this.cutAt); this.point('rArm', 'rFore', dir(s.a * 0.72 - 0.12, Math.min(1.35, s.e * 0.8) - 0.18), w); this.point('rFore', 'rHand', dir(s.a * 0.9, Math.min(1.9, s.e) - 0.05), w); this.point('lArm', 'lFore', dir(0.9 - s.a * 0.3, -0.75), w * 0.8); this.point('lFore', 'lHand', dir(0.35 - s.a * 0.2, -0.05), w * 0.8); }
    else { this.point('rArm', 'rFore', dir(-0.35, -0.95), w); this.point('rFore', 'rHand', dir(0.05, 0.05), w); this.point('lArm', 'lFore', dir(0.6, -0.95), w * 0.7); this.point('lFore', 'lHand', dir(-0.1, 0.1), w * 0.7); }
    if (this.spell < 0.5) { const t = this.spell / 0.5, k = Math.min(1, t * 7, (1 - t) * 4); this.point('lArm', 'lFore', dir(0.1, 0.15), k); this.point('lFore', 'lHand', dir(0, 0.15), k); }
  }
  /** След за клинком: лента через места, где он прошёл. */
  private sweep(w: THREE.Object3D, dt: number, near: boolean) {
    const P = this.path, on = near && this.cutAt > CUT.wind * 0.8 && this.cutAt < CUT.cut + 20; for (const q of P) q.t += dt; while (P.length && P[0].t > 0.17) P.shift();
    if (on) { w.updateWorldMatrix(true, false); const h = w.getWorldPosition(new THREE.Vector3()), d = this.edge.clone().transformDirection(this.tilt.matrixWorld); P.push({ a: h.clone().addScaledVector(d, 0.35), b: h.addScaledVector(d, 1.18), t: 0 }); }
    if (P.length < 2) { if (this.trail) this.trail.visible = false; return; }
    if (!this.trail) {
      const N = 24, g = new THREE.BufferGeometry(), idx: number[] = []; for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('k', new THREE.BufferAttribute(new Float32Array(N * 4), 2)); g.setIndex(idx);
      this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec2 k; varying vec2 v; void main(){ v = k; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; void main(){ gl_FragColor = vec4(mix(vec3(.25, .5, 1.), vec3(.9, .97, 1.), pow(v.x, 5.)) * v.y * v.y * (.12 + .75 * pow(v.x, 3.)), 1.); }' }));
      this.trail.frustumCulled = false; this.root.parent?.add(this.trail);
    }
    const pos = this.trail.geometry.attributes.position as THREE.BufferAttribute, k = this.trail.geometry.attributes.k as THREE.BufferAttribute, L = P.slice(-24);
    L.forEach((q, i) => { pos.setXYZ(i * 2, q.a.x, q.a.y, q.a.z); pos.setXYZ(i * 2 + 1, q.b.x, q.b.y, q.b.z); const f = Math.max(0, 1 - q.t / 0.17); k.setXY(i * 2, 0, f); k.setXY(i * 2 + 1, 1, f); });
    pos.needsUpdate = k.needsUpdate = true; this.trail.geometry.setDrawRange(0, (L.length - 1) * 6); this.trail.visible = true;
  }
  /** Поворачивает кость вокруг оси мира. */
  private spin(a: string, axis: THREE.Vector3, angle: number) {
    const x = this.b[a]; if (!x?.parent) return;
    x.parent.updateWorldMatrix(true, false); x.parent.getWorldQuaternion(this.q3); x.quaternion.premultiply(this.q1.setFromAxisAngle(axis.clone().applyQuaternion(this.q3.invert()), angle)); x.updateWorldMatrix(false, true);
  }

  /** Доворачивает кость так, чтобы направление на следующий сустав совпало с нужным. */
  private point(a: string, c: string, dir: THREE.Vector3, w: number) {
    const x = this.b[a], y = this.b[c];
    if (!x || !y || !x.parent) return;
    x.updateWorldMatrix(true, true);
    const from = y.getWorldPosition(this.v1).sub(x.getWorldPosition(new THREE.Vector3())).normalize();
    this.q1.setFromUnitVectors(from, dir); x.getWorldQuaternion(this.q2); this.q1.multiply(this.q2);
    x.parent.getWorldQuaternion(this.q3).invert(); this.q1.premultiply(this.q3);
    x.quaternion.slerp(this.q1, w); x.updateWorldMatrix(false, true);
  }
  private bend(a: string, angle: number) {
    const x = this.b[a]; if (!x?.parent) return;
    x.parent.getWorldQuaternion(this.q2); this.root.getWorldQuaternion(this.q3);
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(this.q3).applyQuaternion(this.q2.invert());
    x.quaternion.premultiply(this.q1.setFromAxisAngle(axis, angle));
  }
  private gear(w: WeaponId) {
    if (this.has === w) return;
    this.has = w; if (this.weapon) this.weapon.removeFromParent();
    this.weapon = w === 'fist' ? undefined : this.crowd.weapon(w);
    if (this.weapon) this.tilt.add(this.weapon);
  }
  head(out: THREE.Vector3) { return out.copy(this.root.position).setY(this.root.position.y + this.height + 0.18); }
  dispose() {
    this.gone = true; this.trail?.geometry.dispose(); this.trail?.material.dispose(); this.trail?.removeFromParent(); if (this.doll) this.phys!.drop(this.doll); this.mixer?.stopAllAction(); if (this.model) this.mixer?.uncacheRoot(this.model); this.root.removeFromParent();
    this.model?.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); });
  }
}
const BONES: Record<string, string> = { rArm: 'R UpperArm', rFore: 'R Forearm', rHand: 'R Hand', lArm: 'L UpperArm', lFore: 'L Forearm', lHand: 'L Hand', lThigh: 'L Thigh', rThigh: 'R Thigh', lCalf: 'L Calf', rCalf: 'R Calf', head: 'Head', pelvis: 'Pelvis', chest: 'Spine2', neck: 'Neck', lFoot: 'L Foot', rFoot: 'R Foot' };
/** Какую кость ведёт какая часть упавшего тела. */
const DRIVES: [string, string][] = [['pelvis', 'pelvis'], ['chest', 'chest'], ['neck', 'neck'], ['lArm', 'lArm'], ['lFore', 'lFore'], ['rArm', 'rArm'], ['rFore', 'rFore'], ['lThigh', 'lThigh'], ['lCalf', 'lCalf'], ['rThigh', 'rThigh'], ['rCalf', 'rCalf']];
/** Куда смотрит клинок в самой модели меча. */
const EDGE = new THREE.Vector3(0, Math.cos(1.1), Math.sin(1.1));
const EMOTE: Record<string, string> = { wave: 'm_wave_01', clap: 'm_claphands_01', dance: 'm_dancing_cool', cheer: 'm_cheer_01', phone: 'm_cell_phone_talk_01' };

export class Crowd {
  readonly clips = new Map<string, THREE.AnimationClip>();
  private assets = new Map<number, Promise<Asset>>();
  private moves?: Promise<void>;
  private loader = new GLTFLoader();
  private parts: Record<string, THREE.Object3D> = {};
  constructor(readonly q: Preset) {}

  load(skin: number): Promise<Asset> {
    let a = this.assets.get(skin);
    if (!a) {
      this.moves ??= fetch('/people/moves.json').then((r) => r.json()).then((j: Record<string, Move>) => { for (const [k, m] of Object.entries(j)) this.clips.set(k, clip(k, m)); });
      a = Promise.all([this.loader.loadAsync(`/people/${SKINS[skin].file}.glb`), this.moves]).then(([g]) => {
        g.scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const m = o.material as THREE.MeshStandardMaterial;
          m.envMapIntensity = 0.7;
          if (m.map) m.map.anisotropy = this.q.anisotropy;
          if (!this.q.pbr) { m.normalMap = null; m.roughness = 1; }
        });
        return { scene: g.scene };
      });
      a.catch(() => this.assets.delete(skin));
      this.assets.set(skin, a);
    }
    return a;
  }

  weapon(w: WeaponId): THREE.Object3D {
    const make = () => {
      const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.35, metalness: 0.85 }), grip = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: '#b98a55', roughness: 0.55 });
      const box = (x: number, y: number, z: number, px: number, py: number, pz: number, m: THREE.Material, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m); o.position.set(px, py, pz); o.rotation.x = rx; o.castShadow = true; g.add(o); };
      if (w === 'sword') {
        // Рунный меч: гранёный клинок со светящейся бороздой и след от взмаха.
        const h = new THREE.Group(); h.rotation.x = 1.1; g.add(h); const put = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; h.add(o); return o; }, blade = new THREE.CylinderGeometry(0.036, 0.046, 0.86, 4).scale(1, 1, 0.3).translate(0, 0.6, 0), tip = new THREE.ConeGeometry(0.036, 0.16, 4).scale(1, 1, 0.3).translate(0, 1.11, 0), bright = new THREE.MeshStandardMaterial({ color: '#cfd8e6', roughness: 0.16, metalness: 1 }), gold = new THREE.MeshStandardMaterial({ color: '#c79a3c', roughness: 0.3, metalness: 1 }), rune = new THREE.MeshBasicMaterial({ color: '#7fd6ff' });
        put(blade, bright); put(tip, bright); put(new THREE.BoxGeometry(0.012, 0.74, 0.03).translate(0, 0.56, 0), rune); put(new THREE.BoxGeometry(0.3, 0.035, 0.05).translate(0, 0.155, 0), gold); put(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 8).translate(0, 0.02, 0), grip); put(new THREE.IcosahedronGeometry(0.036, 1).translate(0, -0.12, 0), gold);
      }
      else if (w === 'bat') { const o = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.022, 0], [0.024, 0.02], [0.014, 0.04], [0.016, 0.3], [0.032, 0.6], [0.034, 0.8], [0.02, 0.84], [0, 0.845]].map(([x, y]) => new THREE.Vector2(x, y)), 14), wood); o.position.y = -0.1; o.rotation.x = 1.1; o.castShadow = true; g.add(o); }
      else {
        const L = w === 'smg';
        box(0.03, 0.036, L ? 0.36 : 0.19, 0, 0.055, L ? 0.12 : 0.075, steel); box(0.028, 0.11, 0.045, 0, 0, 0, grip, 0.2);
        if (L) { box(0.024, 0.17, 0.04, 0, -0.03, 0.13, steel, -0.1); box(0.02, 0.02, 0.16, 0, 0.055, 0.36, steel); box(0.022, 0.07, 0.2, 0, 0.04, -0.15, grip); box(0.012, 0.03, 0.05, 0, 0.088, 0.1, grip); }
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 7).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd38a', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
        f.name = 'flash'; f.position.set(0, 0.055, L ? 0.54 : 0.28); f.visible = false; g.add(f);
      }
      return g;
    };
    return (this.parts[w] ??= make()).clone();
  }
  async dispose() {
    const free = (o: THREE.Object3D) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); const m = o.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); } };
    Object.values(this.parts).forEach((p) => p.traverse(free));
    for (const a of this.assets.values()) a.then((x) => x.scene.traverse(free)).catch(() => {});
    this.assets.clear();
  }
}
