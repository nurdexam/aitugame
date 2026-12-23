import * as THREE from 'three';
import type { RidePhase } from '../shared/balloonRide';
import { headroom, ROPE_LENGTH } from '../shared/tether';
import type { World } from '../shared/world';
import { makeBalloon, type Balloon } from './models';

const SEGMENTS = 12;
const BITS = 16;
const ENVELOPE_BASE = 1.9;
const ENVELOPE_HEIGHT = 2.3;
const damp = THREE.MathUtils.damp;
const UP = new THREE.Vector3(0, 1, 0);

const segmentGeo = new THREE.BoxGeometry(0.05, 1, 0.05);
const segmentMat = new THREE.MeshLambertMaterial({ color: '#f4e6c4' });
const bitGeo = new THREE.BoxGeometry(0.16, 0.16, 0.05);

/**
 * Представление полёта: купол, качели, трос и лоскутки лопнувшего шара.
 * Решений не принимает — только показывает фазу, которую прислал автомат.
 */
export class BalloonRideView {
  private balloon: Balloon;
  private rope = new THREE.InstancedMesh(segmentGeo, segmentMat, SEGMENTS);
  private bits: THREE.InstancedMesh;
  private bitPos = Array.from({ length: BITS }, () => new THREE.Vector3());
  private bitVel = Array.from({ length: BITS }, () => new THREE.Vector3());
  private bitLife = 0;
  private phase: RidePhase = 'idle';
  private size = 0;
  private time = 0;
  // рабочие объекты, чтобы не создавать мусор каждый кадр
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private o = new THREE.Object3D();

  constructor(index: number, private scene: THREE.Scene, private girl: THREE.Object3D, private world: World, private onPop: () => void) {
    this.balloon = makeBalloon(index);
    this.balloon.root.visible = false;
    girl.add(this.balloon.root);
    this.bits = new THREE.InstancedMesh(bitGeo, new THREE.MeshLambertMaterial({ color: this.balloon.color }), BITS);
    for (const m of [this.rope, this.bits]) { m.visible = false; m.frustumCulled = false; }
    this.rope.castShadow = true;
    scene.add(this.rope, this.bits);
  }

  /** Вызывать после анимации обоих персонажей: концы троса берутся из их итоговых матриц. */
  update(dt: number, phase: RidePhase, playerAnchor: THREE.Object3D | undefined) {
    this.time += dt;
    if (this.phase === 'returning' && phase === 'idle' && this.size > 0.05) this.pop();
    this.phase = phase;

    const want = phase === 'floating' ? 1 : phase === 'inflating' ? 0.92 : phase === 'returning' ? 0.5 : 0;
    this.size = phase === 'idle' ? 0 : damp(this.size, want, phase === 'inflating' ? 3.2 : phase === 'returning' ? 1.4 : 6, dt);
    const { root, envelope } = this.balloon;
    root.visible = this.size > 0.02;
    if (root.visible) {
      const g = this.girl.position;
      const room = headroom(this.world, g.x, g.y, g.z, ENVELOPE_BASE + ENVELOPE_HEIGHT);
      const squash = THREE.MathUtils.clamp((room - ENVELOPE_BASE) / ENVELOPE_HEIGHT, 0.12, 1);
      const wobble = 1 + Math.sin(this.time * 9) * (phase === 'returning' ? 0.05 : phase === 'inflating' ? 0.03 : 0.008);
      // Под низким потолком купол сплющивается, а не проходит сквозь блоки.
      const y = Math.min(this.size, squash);
      envelope.scale.set(this.size * wobble, damp(envelope.scale.y, y, 14, dt), this.size * wobble);
      if (envelope.scale.y > squash) envelope.scale.y = squash;
    } else envelope.scale.setScalar(0.02);

    this.rope.visible = !!playerAnchor && (phase === 'inflating' || phase === 'floating');
    if (this.rope.visible) this.drawRope(playerAnchor!);
    if (this.bitLife > 0) this.drawBits(dt);
  }

  private drawRope(playerAnchor: THREE.Object3D) {
    const { a, b, p, q, dir, o } = this;
    playerAnchor.getWorldPosition(a);
    this.balloon.anchor.getWorldPosition(b);
    // Трос короче полной длины провисает, натянутый — прямой.
    const slack = Math.max(0, ROPE_LENGTH - a.distanceTo(b));
    const at = (t: number, out: THREE.Vector3) => {
      out.lerpVectors(a, b, t);
      const arc = Math.sin(t * Math.PI);
      out.y -= arc * slack * 0.22;
      out.x += arc * Math.sin(this.time * 2.4 + t * 5) * 0.03;
      return out;
    };
    for (let i = 0; i < SEGMENTS; i++) {
      at(i / SEGMENTS, p); at((i + 1) / SEGMENTS, q);
      dir.subVectors(q, p);
      const len = dir.length();
      o.position.addVectors(p, q).multiplyScalar(0.5);
      if (len > 1e-5) o.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
      o.scale.set(1, len + 0.02, 1);
      o.updateMatrix();
      this.rope.setMatrixAt(i, o.matrix);
    }
    this.rope.instanceMatrix.needsUpdate = true;
  }

  private pop() {
    this.balloon.envelope.getWorldPosition(this.p);
    for (let i = 0; i < BITS; i++) {
      const a = (i / BITS) * Math.PI * 2, up = 1 + Math.random() * 2.4, out = 1.5 + Math.random() * 1.5;
      this.bitPos[i].set(this.p.x + Math.sin(a) * 0.4, this.p.y + 0.5, this.p.z + Math.cos(a) * 0.4);
      this.bitVel[i].set(Math.sin(a) * out, up, Math.cos(a) * out);
    }
    this.bitLife = 1;
    this.onPop();
  }

  private drawBits(dt: number) {
    this.bitLife = Math.max(0, this.bitLife - dt / 0.9);
    this.bits.visible = this.bitLife > 0;
    for (let i = 0; i < BITS; i++) {
      this.bitVel[i].y -= 7 * dt;
      this.bitPos[i].addScaledVector(this.bitVel[i], dt);
      this.o.position.copy(this.bitPos[i]);
      this.o.rotation.set(this.time * 7 + i, this.time * 5 + i * 2, 0);
      this.o.scale.setScalar(this.bitLife);
      this.o.updateMatrix();
      this.bits.setMatrixAt(i, this.o.matrix);
    }
    this.bits.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.rope, this.bits);
    this.girl.remove(this.balloon.root);
    this.rope.dispose();
    this.bits.dispose();
    (this.bits.material as THREE.Material).dispose();
    this.balloon.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
}
