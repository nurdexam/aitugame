import * as THREE from 'three';
import { DUMMY_SPOTS, type Fx } from '../rpg/combat';
import { stepShot, type Shot } from '../rpg/shot';
import { CENTER, type World } from '../shared/world';
import { makeDummy, makeParcel } from './models';

interface Flash { mesh: THREE.Mesh; age: number; life: number; grow: number; spin: number }
const SPARKS = 120;
/** Дуга-серп: ярче у кромки клинка и тает к хвосту. */
function arc(from: number, len: number, back: boolean) {
  const n = 32, g = new THREE.RingGeometry(1.75, 2.6, n, 3, from, len), c: number[] = [];
  for (let r = 0; r <= 3; r++) for (let i = 0; i <= n; i++) {
    const t = back ? 1 - i / n : i / n;
    c.push(1, 1, 1, Math.pow(t, 1.6) * Math.pow(r / 3, 1.5));
  }
  return g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
}
const FLAT = arc(-Math.PI / 2 - 1.25, 2.5, false).rotateX(-Math.PI / 2);
const FLAT_BACK = arc(-Math.PI / 2 - 1.25, 2.5, true).rotateX(-Math.PI / 2);
const TALL = arc(-0.7, 2.3, true).rotateY(-Math.PI / 2);
const WAVE = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);

interface Pop { el: HTMLDivElement; at: THREE.Vector3; age: number }

/** Картинка боя: посылки в полёте, манекены и цифры урона. Попадания решает сервер. */
export class CombatView {
  private shots = new Map<number, { s: Shot; mesh: THREE.Mesh; age: number }>();
  private dummies: { root: THREE.Object3D; shake: number; down: boolean }[];
  private pops: Pop[] = [];
  private flashes: Flash[] = [];
  private sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), new THREE.MeshBasicMaterial({ color: '#ffffff' }), SPARKS);
  private bits = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }));
  private nextBit = 0;
  private o = new THREE.Object3D();

  constructor(private scene: THREE.Scene, private world: World, private label: (cls: string) => HTMLDivElement) {
    this.dummies = DUMMY_SPOTS.map(([x, z]) => {
      const root = makeDummy(), p = world.freeSpot(CENTER + x, CENTER + z);
      root.position.set(p.x, p.y, p.z);
      scene.add(root);
      this.sparks.frustumCulled = false;
      scene.add(this.sparks);
      return { root, shake: 0, down: false };
    });
  }

  private flash(geo: THREE.BufferGeometry, at: THREE.Vector3, yaw: number, color: string, life: number, grow: number, spin = 0, tilt = 0) {
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, vertexColors: geo !== WAVE, depthWrite: false }));
    mesh.position.copy(at);
    mesh.rotation.set(0, yaw, tilt, 'YXZ');
    this.scene.add(mesh);
    this.flashes.push({ mesh, age: 0, life, grow, spin });
  }

  /** Светящийся след клинка: два горизонтальных удара и один сверху. */
  slash(at: THREE.Vector3, yaw: number, combo: number) {
    const p = at.clone().setY(at.y + 1.15), dir = combo === 1 ? -1 : 1;
    if (combo === 2) { this.flash(TALL, p, yaw, '#ff8a5c', 0.3, 0.2); this.flash(TALL, p, yaw + 0.06, '#fff6d8', 0.2, 0.15); return; }
    const g = combo === 1 ? FLAT_BACK : FLAT;
    this.flash(g, p, yaw, '#8f63ee', 0.28, 0.12, dir * 2, dir * 0.28);
    this.flash(g, p.clone().setY(p.y + 0.04), yaw, '#fff3e6', 0.18, -0.06, dir * 2, dir * 0.28);
  }

  burst(at: THREE.Vector3, n: number, power: number, color: string) {
    (this.sparks.material as THREE.MeshBasicMaterial).color.set(color);
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.nextBit++ % SPARKS], a = Math.random() * 6.28;
      b.p.copy(at).y += 1.1;
      b.v.set(Math.sin(a) * power * Math.random(), (Math.random() * 0.8 + 0.1) * power, Math.cos(a) * power * Math.random());
      b.life = 1;
    }
  }

  wave(at: THREE.Vector3, size: number, color: string) { this.flash(WAVE, at.clone().setY(at.y + 0.12), 0, color, 0.5, size); }

  whirl(at: THREE.Vector3) {
    for (let i = 0; i < 4; i++) this.flash(FLAT, at.clone().setY(at.y + 0.5 + i * 0.5), i * 1.6, i % 2 ? '#ffcf5c' : '#8f63ee', 0.75, 0.75, 17, (i - 1.5) * 0.14);
    this.wave(at, 6, '#c9b0ff');
    this.wave(at, 4, '#ffcf5c');
    this.burst(at, 50, 11, '#c9b0ff');
  }

  dummyAt(id: number) { return this.dummies[-1 - id]?.root.position; }

  onFx(f: Fx, at?: THREE.Vector3) {
    if (f.k === 'shot') {
      const mesh = makeParcel();
      mesh.position.set(f.shot.x, f.shot.y, f.shot.z);
      this.scene.add(mesh);
      this.shots.set(f.shot.id, { s: { ...f.shot }, mesh, age: 0 });
    } else if (f.k === 'end') this.drop(f.shot);
    else if (f.k === 'hit') {
      if (f.id < 0) this.dummies[-1 - f.id].shake = 1;
      if (!at) return;
      const el = this.label(f.big ? 'dmg dmg-big' : 'dmg');
      el.textContent = String(f.dmg);
      this.pops.push({ el, at: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 1.9, 0)), age: 0 });
    }
  }

  setDummies(hp: number[]) { hp.forEach((h, i) => { this.dummies[i].down = h <= 0; }); }

  update(dt: number, place: (el: HTMLElement, at: THREE.Vector3) => void) {
    for (const [id, o] of this.shots) {
      o.age += dt;
      stepShot(o.s, dt);
      o.mesh.position.set(o.s.x, o.s.y, o.s.z);
      o.mesh.rotation.x += dt * 9;
      o.mesh.rotation.y += dt * 5;
      if (o.age > 3.5 || this.world.get(Math.floor(o.s.x), Math.floor(o.s.y), Math.floor(o.s.z))) this.drop(id);
    }
    for (const d of this.dummies) {
      d.shake = Math.max(0, d.shake - dt * 2.2);
      d.root.rotation.x = THREE.MathUtils.damp(d.root.rotation.x, d.down ? -1.45 : Math.sin(d.shake * 16) * d.shake * 0.35, 12, dt);
    }
    this.flashes = this.flashes.filter((f) => {
      f.age += dt;
      const t = f.age / f.life, m = f.mesh.material as THREE.MeshBasicMaterial;
      if (t >= 1) { this.scene.remove(f.mesh); m.dispose(); return false; }
      m.opacity = (1 - t) * (f.mesh.geometry === WAVE ? 0.55 : 1);
      f.mesh.scale.setScalar(f.mesh.geometry === WAVE ? 0.3 + f.grow * (1 - Math.pow(1 - t, 3)) : 1 + f.grow * t);
      f.mesh.rotation.y += f.spin * dt;
      return true;
    });
    const live = this.bits.some((b) => b.life > 0);
    if (live || this.sparks.visible) this.bits.forEach((b, i) => {
      b.life = Math.max(0, b.life - dt * 1.9);
      b.v.y -= 17 * dt;
      b.p.addScaledVector(b.v, dt);
      this.o.position.copy(b.p);
      this.o.rotation.set(b.life * 9, b.life * 7, 0);
      this.o.scale.setScalar(b.life);
      this.o.updateMatrix();
      this.sparks.setMatrixAt(i, this.o.matrix);
    });
    if (live) this.sparks.instanceMatrix.needsUpdate = true;
    this.sparks.visible = live;
    this.pops = this.pops.filter((p) => {
      p.age += dt;
      p.at.y += dt * 1.3;
      if (p.age > 0.8) { p.el.remove(); return false; }
      place(p.el, p.at);
      return true;
    });
  }

  private drop(id: number) {
    const o = this.shots.get(id);
    if (!o) return;
    this.scene.remove(o.mesh);
    o.mesh.geometry.dispose();
    this.shots.delete(id);
  }
}
