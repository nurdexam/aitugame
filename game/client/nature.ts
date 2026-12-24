import * as THREE from 'three';
import { HALF, KERB, T, type City } from '../city/map';
import type { Preset } from './quality';
import { shared } from './surfaces';

/** Трава, дождь, следы шин. */
const CELL = 0.5, SIDE = HALF * 2 / CELL;
const rnd = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export class Grass {
  readonly mesh?: THREE.InstancedMesh; private map = new Uint8Array(SIDE * SIDE); private last = new THREE.Vector3(1e9, 0, 0); private m = new THREE.Object3D(); private c = new THREE.Color();
  constructor(city: City, private q: Preset) {
    if (!q.grass) return;
    const fill = (x0: number, z0: number, x1: number, z1: number, v: number) => { const a = (n: number) => Math.max(0, Math.min(SIDE, Math.round((n + HALF) / CELL))); for (let z = a(z0); z < a(z1); z++) this.map.fill(v, z * SIDE + a(x0), z * SIDE + a(x1)); };
    for (const b of city.blocks) if (b.ground === T.Grass) fill(b.x0 + 4.2, b.z0 + 4.2, b.x1 - 4.2, b.z1 - 4.2, 1);
    for (const f of city.flats) fill(f.x - f.w / 2 - 0.2, f.z - f.d / 2 - 0.2, f.x + f.w / 2 + 0.2, f.z + f.d / 2 + 0.2, f.t === T.Grass && f.z + f.d / 2 < HALF ? 1 : 0);
    const stadium = city.blocks.find((b) => b.type === 'stadium'); if (stadium) fill(stadium.x0, stadium.z0, stadium.x1, stadium.z1, 0);
    for (const b of city.buildings) if (b.y < 1) fill(b.x - b.w / 2 - 0.3, b.z - b.d / 2 - 0.3, b.x + b.w / 2 + 0.3, b.z + b.d / 2 + 0.3, 0);
    // Пучок: пять изогнутых травинок.
    const pos: number[] = [], up: number[] = [];
    for (let i = 0; i < 5; i++) { const a = i * 1.26, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09, w = 0.014, dx = Math.cos(a + 1.6) * w, dz = Math.sin(a + 1.6) * w, h = 0.2 + (i % 3) * 0.06, bx = Math.cos(a) * 0.07, bz = Math.sin(a) * 0.07; const p = [[x - dx, 0, z - dz], [x + dx, 0, z + dz], [x + bx * 0.4 + dx * 0.6, h * 0.6, z + bz * 0.4 + dz * 0.6], [x + bx * 0.4 - dx * 0.6, h * 0.6, z + bz * 0.4 - dz * 0.6], [x + bx, h, z + bz]]; for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { pos.push(...p[k]); up.push(0, 1, 0); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { time: shared.time, rain: shared.rain });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time, rain; varying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y * 3.6; float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5; float b = vH * vH * (.05 + rain * .08) * (sin(time * 1.7 + ph) + .5 * sin(time * 4.3 + ph * 3.)); transformed.x += b; transformed.z += b * .6;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.42, 1.12, clamp(vH, 0., 1.));').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    this.mesh = new THREE.InstancedMesh(g, mat, q.grass); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.setColorAt(0, this.c.set('#fff'));
  }
  update(cam: THREE.Vector3) {
    if (!this.mesh || Math.hypot(cam.x - this.last.x, cam.z - this.last.z) < 2.5) return;
    this.last.copy(cam);
    const R = this.q.grass > 12000 ? 34 : this.q.grass > 6000 ? 27 : 19, step = R > 30 ? 0.36 : R > 20 ? 0.4 : 0.46, x0 = Math.floor((cam.x - R) / step), z0 = Math.floor((cam.z - R) / step), n = Math.ceil((R * 2) / step); let k = 0;
    for (let j = 0; j < n && k < this.q.grass; j++) for (let i = 0; i < n && k < this.q.grass; i++) {
      const a = x0 + i, b = z0 + j, x = (a + rnd(a, b)) * step, z = (b + rnd(b, a)) * step, d = Math.hypot(x - cam.x, z - cam.z), cx = Math.floor((x + HALF) / CELL), cz = Math.floor((z + HALF) / CELL);
      if (d > R || cx < 0 || cz < 0 || cx >= SIDE || cz >= SIDE || !this.map[cz * SIDE + cx]) continue;
      const s = (0.55 + rnd(a + 5, b) * 0.7) * Math.min(1, (R - d) / 6), dry = rnd(Math.floor(x / 5), Math.floor(z / 5));
      this.m.position.set(x, KERB + 0.01, z); this.m.rotation.set(0, rnd(a, b + 3) * 6.28, 0); this.m.scale.set(1.2, s, 1.2); this.m.updateMatrix(); this.mesh.setMatrixAt(k, this.m.matrix);
      this.mesh.setColorAt(k++, this.c.setHSL(0.235 - dry * 0.05, 0.34 + rnd(b, a) * 0.1, 0.2 + rnd(a, b) * 0.08));
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() { this.mesh?.geometry.dispose(); (this.mesh?.material as THREE.Material | undefined)?.dispose(); this.mesh?.dispose(); }
}

/** Дождь вокруг камеры: падение и брызги считает видеокарта. */
export class Rain {
  readonly root = new THREE.Group(); private drops: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>; private splash: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor(q: Preset) {
    const n = q.pbr ? 5200 : 1800, a = new Float32Array(n * 6), e = new Float32Array(n * 2), u = { time: shared.time, rain: shared.rain, night: shared.night };
    for (let i = 0; i < n; i++) { const x = Math.random() * 40, y = Math.random() * 24, z = Math.random() * 40; a.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('end', new THREE.BufferAttribute(e, 1));
    this.drops = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: 'attribute float end; uniform float time, rain; varying float a; void main(){ vec3 q = position + vec3(time * 1.6, -time * 15., time * .5); vec3 r = mod(q - cameraPosition, vec3(40., 24., 40.)) - vec3(20., 12., 20.); vec3 p = cameraPosition + r + vec3(.045, -.42, .015) * end; a = smoothstep(20., 9., length(r)) * smoothstep(.6, 2., length(r)) * rain * (1. - end * .7) * step(.05, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }', fragmentShader: 'varying float a; uniform float night; void main(){ gl_FragColor = vec4(mix(vec3(.72, .77, .82), vec3(.4, .46, .56), night), a * .2); }' }));
    const m = q.pbr ? 900 : 300, p = new Float32Array(m * 3).map(() => Math.random() * 30), g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.splash = new THREE.Points(g2, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: 'uniform float time, rain; varying float a; void main(){ float t = fract(time * 2.2 + position.y); vec2 j = floor(time * 2.2 + position.y) * vec2(7.3, 3.9); vec2 r = mod(position.xz + j - cameraPosition.xz, 30.) - 15.; vec4 v = viewMatrix * vec4(cameraPosition.x + r.x, .17 + t * .09, cameraPosition.z + r.y, 1.); a = (1. - t) * rain; gl_PointSize = min(12., (22. + 46. * t) / -v.z); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float a; void main(){ vec2 q = (gl_PointCoord - .5) * vec2(2., 4.6); float r = length(q); gl_FragColor = vec4(.75, .8, .86, a * .2 * smoothstep(1., .6, r) * smoothstep(.2, .7, r)); }' }));
    this.drops.frustumCulled = this.splash.frustumCulled = false; this.root.add(this.drops, this.splash);
  }
  dispose() { for (const o of [this.drops, this.splash]) { o.geometry.dispose(); o.material.dispose(); } }
}

/** Чёрные следы от заноса и торможения. */
export class Skids {
  static readonly N = 1400; readonly mesh: THREE.Mesh; private pos = new Float32Array(Skids.N * 12); private a = new Float32Array(Skids.N * 4); private i = 0; private last = new Map<number, { x: number; y: number; z: number; nx: number; nz: number }>(); private g = new THREE.BufferGeometry();
  constructor() {
    const idx = new Uint32Array(Skids.N * 6); for (let i = 0; i < Skids.N; i++) idx.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.g.setAttribute('a', new THREE.BufferAttribute(this.a, 1)); this.g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -10, vertexShader: 'attribute float a; varying float v; void main(){ v = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float v; void main(){ gl_FragColor = vec4(.015, .015, .017, v * .62); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  mark(k: number, p: { x: number; y: number; z: number }, power: number, wid: number) {
    const l = this.last.get(k); if (power < 0.25) { this.last.delete(k); return; }
    if (!l) { this.last.set(k, { x: p.x, y: p.y, z: p.z, nx: 0, nz: 0 }); return; }
    const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz); if (d < 0.14) return;
    if (d > 3) { this.last.delete(k); return; }
    const nx = (-dz / d) * wid, nz = (dx / d) * wid, ox = l.nx || nx, oz = l.nz || nz, i = this.i++ % Skids.N;
    this.pos.set([l.x - ox, l.y + 0.02, l.z - oz, l.x + ox, l.y + 0.02, l.z + oz, p.x - nx, p.y + 0.02, p.z - nz, p.x + nx, p.y + 0.02, p.z + nz], i * 12); this.a.fill(Math.min(1, power), i * 4, i * 4 + 4);
    for (const n of ['position', 'a']) this.g.attributes[n].needsUpdate = true;
    this.last.set(k, { x: p.x, y: p.y, z: p.z, nx, nz });
  }
  dispose() { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
