import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityMesh } from './cityMesh';
import type { Physics, Thing } from './physics';

const tint = (g: THREE.BufferGeometry, c: string) => { const o = g.index ? g.toNonIndexed() : g, k = new THREE.Color(c), a = new Float32Array(o.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); o.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.deleteAttribute('uv'); return o; };
/** Предметы, которые можно сбить: урны, конусы, коробки, фонари. */
export class Clutter {
  readonly root = new THREE.Group(); private sets = new Map<Thing['kind'], THREE.InstancedMesh>(); private m = new THREE.Matrix4(); private one = new THREE.Vector3(1, 1, 1); private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private done = 0;
  constructor(private phys: Physics, private city: CityMesh) {
    const cyl = (a: number, b: number, h: number, y: number, c: string, open = false) => tint(new THREE.CylinderGeometry(a, b, h, 20, 1, open).translate(0, y, 0), c), box = (w: number, h: number, d: number, y: number, c: string) => tint(new THREE.BoxGeometry(w, h, d).translate(0, y, 0), c);
    const bars = Array.from({ length: 16 }, (_, i) => tint(new THREE.BoxGeometry(0.05, 0.72, 0.02).translate(0, 0.42, 0.24).rotateY((i / 16) * Math.PI * 2), i % 2 ? '#3f5a48' : '#38513f'));
    const add = (k: Thing['kind'], g: THREE.BufferGeometry, n: number) => { const m = new THREE.InstancedMesh(g, city.iron, n); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.sets.set(k, m); this.root.add(m); };
    add('bin', mergeGeometries([cyl(0.21, 0.21, 0.76, 0.42, '#23282b'), cyl(0.255, 0.255, 0.05, 0.8, '#2f4236'), cyl(0.25, 0.25, 0.05, 0.06, '#2f4236'), ...bars]), 60);
    add('cone', mergeGeometries([box(0.38, 0.03, 0.38, 0.015, '#c4481a'), cyl(0.035, 0.14, 0.62, 0.34, '#d9541e'), cyl(0.083, 0.103, 0.11, 0.38, '#ece9e2'), cyl(0.055, 0.07, 0.08, 0.54, '#ece9e2')]), 60);
    add('box', mergeGeometries([box(0.54, 0.4, 0.54, 0.2, '#a87f52'), box(0.545, 0.402, 0.07, 0.2, '#c3a273')]), 90);
    add('pole', city.pole, 24); add('signal', city.signal, 16);
  }
  update() {
    while (this.done < this.phys.broken.length) { const b = this.phys.broken[this.done++]; this.city.snap(b.kind, b.i); }
    const n = new Map<Thing['kind'], number>();
    for (const t of this.phys.things.values()) { const s = this.sets.get(t.kind)!, i = n.get(t.kind) ?? 0; if (i >= s.instanceMatrix.count) continue; n.set(t.kind, i + 1); const p = t.body.translation(), q = t.body.rotation(); s.setMatrixAt(i, this.m.compose(this.p.set(p.x, p.y, p.z), this.q.set(q.x, q.y, q.z, q.w), this.one)); }
    for (const [k, s] of this.sets) { s.count = n.get(k) ?? 0; s.instanceMatrix.needsUpdate = true; }
  }
  dispose() { for (const [k, s] of this.sets) { if (k !== 'pole' && k !== 'signal') s.geometry.dispose(); s.dispose(); } }
}
