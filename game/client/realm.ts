import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COVER, EXIT, METEOR_FALL, REALM, realmGround, SPELLS, type SpellId } from '../city/realm';
import type { Fx } from '../city/protocol';
import type { Preset } from './quality';
import { shared } from './surfaces';

const NOISE = `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); } float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 17.; a *= .5; } return s; }`;
const HUES = ['#5fd8ff', '#c07bff', '#ff7bc8'];
let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const add = THREE.AdditiveBlending;

/** Вихрь в арке портала: общий для города и арены. */
export function swirl(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: shared.time }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 u; uniform float time; ${NOISE} void main(){ float r = length(u), a = atan(u.y, u.x); vec2 q = vec2(a * 1.6 + 6. * r - time * 1.5, r * 5. - time * .7); float n = fb(vec2(cos(a + r * 5. - time), sin(a + r * 5. - time)) * 1.7 + r * 3. - time * .3); vec3 c = mix(vec3(.12, .05, .5), vec3(.35, .8, 1.), smoothstep(.3, .75, n)) + vec3(1., .55, 1.) * pow(n, 5.) * 5.; c += vec3(.8, .9, 1.) * smoothstep(.72, 1., r) * .8; gl_FragColor = vec4(c * 1.5, smoothstep(1., .93, r) * .93 + q.x * 0.); }` });
}

interface Shot { s: SpellId; root: THREE.Object3D; x: number; y: number; z: number; v: THREE.Vector3; age: number; life: number }
interface Spark { p: THREE.Vector3; v: THREE.Vector3; c: THREE.Color; age: number; life: number; size: number; drag: number; fall: number }
interface Flash { o: THREE.Object3D; age: number; life: number; step: (o: THREE.Object3D, t: number) => void }

/** Мир арены: остров, небо, частицы и всё, что летает во время боя. */
export class Realm {
  readonly root = new THREE.Group(); readonly env: THREE.Texture; private envRt: THREE.WebGLRenderTarget; readonly dome: THREE.Mesh;
  private shots = new Map<number, Shot>(); private sparks: Spark[] = []; private flashes: Flash[] = []; private pts: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; private lamps: THREE.PointLight[] = []; private isles: { o: THREE.Object3D; y: number; k: number }[] = [];
  private trash: { dispose: () => void }[] = []; private static readonly N = 900;

  constructor(r: THREE.WebGLRenderer, private q: Preset) {
    const keep = <X extends { dispose: () => void }>(x: X) => { this.trash.push(x); return x; }, C = REALM;
    // Небо: туманность, сияние, две луны и звёзды.
    this.dome = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 40, 24)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { time: shared.time }, vertexShader: 'varying vec3 p; void main(){ p = position; vec4 c = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = c.xyww; }',
      fragmentShader: `varying vec3 p; uniform float time; ${NOISE}
        float moon(vec3 d, vec3 m, float r, out float edge){ float a = acos(clamp(dot(d, m), -1., 1.)); edge = exp(-max(0., a - r) * 14.); return smoothstep(r, r - .004, a); }
        void main(){ vec3 d = normalize(p); float h = d.y;
          vec3 c = mix(vec3(.42, .2, .5), vec3(.05, .05, .2), smoothstep(-.05, .55, h)); c = mix(c, vec3(.95, .5, .5), exp(-abs(h) * 7.) * .55); c = mix(c, vec3(.1, .07, .26), smoothstep(-.02, -.5, h));
          vec2 q = d.xz / (abs(h) + .32); float n = fb(q * 1.5 + fb(q * 2.2 + time * .008)); c += mix(vec3(.3, .1, .6), vec3(.08, .45, .6), fb(q + 9.)) * pow(n, 2.2) * 1.5 * smoothstep(-.15, .25, h);
          float w = sin(d.x * 5. + fb(q * 1.2 + time * .03) * 5.), band = exp(-pow((h - .33 - w * .06) * 9., 2.)); c += mix(vec3(.1, .9, .55), vec3(.5, .3, 1.), smoothstep(.25, .5, h)) * band * (.35 + .5 * ns(vec2(d.x * 26. + time * .5, time * .2))) * .55;
          vec2 sp = d.xz / (1. + abs(h)) * 240., st = floor(sp); float sr = h2(st); c += step(.992, sr) * smoothstep(.45, 0., length(fract(sp) - .5)) * (.7 + .5 * sin(time * 2. + sr * 900.)) * 1.6;
          float e; vec3 M = normalize(vec3(-.45, .42, -.78)); float m = moon(d, M, .13, e); float cr = fb(d.xy * 21. + 3.); c = mix(c, vec3(1.25, 1.1, 1.3) * (.65 + .55 * cr) * (.5 + .7 * max(0., dot(normalize(d - M * .985), normalize(vec3(.6, .5, .4))) + .5)), m); c += vec3(.5, .4, .8) * e * .35 * (1. - m);
          M = normalize(vec3(.62, .3, -.6)); m = moon(d, M, .05, e); c = mix(c, vec3(1.3, .65, .5) * (.7 + .5 * fb(d.xy * 60.)), m); c += vec3(.8, .3, .2) * e * .2 * (1. - m);
          c = pow(max(c, 0.), vec3(1.35)) * .5; gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; this.root.add(this.dome);
    const sc = new THREE.Scene(), pm = new THREE.PMREMGenerator(r); sc.add(this.dome.clone()); this.envRt = pm.fromScene(sc, 0.02, 0.1, 100); this.env = this.envRt.texture; pm.dispose();

    const lit = (o: THREE.MeshStandardMaterialParameters) => keep(q.pbr ? new THREE.MeshStandardMaterial(o) : new THREE.MeshLambertMaterial({ color: o.color ?? '#fff', emissive: o.emissive ?? '#000', emissiveIntensity: o.emissiveIntensity ?? 1, vertexColors: !!o.vertexColors }));
    // Плиты острова со светящимися рунами.
    const floor = keep(new THREE.PlaneGeometry(1, 1, 1, 1)), rings = 40, seg = 96, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) { const rr = (i / rings) * (C.r + 1.5 + (i === rings ? Math.sin(j * 1.7) * 0.5 : 0)), a = (j / seg) * Math.PI * 2, x = Math.cos(a) * rr, z = Math.sin(a) * rr; pos.push(x, realmGround(C.x + x, C.z + z), z); }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    floor.setIndex(idx); floor.deleteAttribute('uv'); floor.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); floor.computeVertexNormals();
    const slab = lit({ color: '#ffffff', roughness: 0.75 });
    slab.onBeforeCompile = (s) => {
      s.uniforms.time = shared.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform float time; ${NOISE}
        float ring(float r, float a, float w){ return smoothstep(w, 0., abs(r - a)); }
        float glyph(vec2 u, float id){ u = u * 2. - 1.; float s = 0.; for (int i = 0; i < 4; i++) { float f = float(i), a = floor(h2(vec2(id, f)) * 8.) * .7854; vec2 d = vec2(cos(a), sin(a)), o = (vec2(h2(vec2(id, f + 5.)), h2(vec2(id, f + 9.))) - .5) * .8; vec2 q = u - o; float t = clamp(dot(q, d), -.5, .5); s = max(s, smoothstep(.14, .05, length(q - d * t))); } return s; }`)
        .replace('#include <map_fragment>', `float r = length(vP.xz), an = atan(vP.z, vP.x), row = floor(r / 1.6), cnt = max(6., floor(row * 3.9)), cell = (an / 6.28318 + .5) * cnt + mod(row, 2.) * .5; vec2 f = vec2(fract(cell), fract(r / 1.6)); float gx = min(f.x, 1. - f.x) * 6.28318 * max(r, .8) / cnt, gy = min(f.y, 1. - f.y) * 1.6, gap = smoothstep(.02, .07, min(gx, gy)), id = h2(vec2(floor(cell), row));
          float n = fb(vP.xz * 1.7), moss = smoothstep(.5, .72, fb(vP.xz * .16 + 4.)) * smoothstep(16., 26., r); vec3 stone = mix(vec3(.2, .19, .25), vec3(.34, .32, .4), id * .6 + n * .5); diffuseColor.rgb = mix(stone * mix(.35, 1., gap) * (.75 + .5 * n), mix(vec3(.06, .17, .15), vec3(.12, .3, .2), n), moss * .85);
          float rune = 0.; float rr = r - 10.4; if (rr > 0. && rr < 1.3) { float k = (an / 6.28318 + .5) * 40.; rune = glyph(vec2(fract(k), rr / 1.3), floor(k)); } rr = r - 24.; if (rr > 0. && rr < 1.7) { float k = (an / 6.28318 + .5) * 72.; rune = max(rune, glyph(vec2(fract(k), rr / 1.7), floor(k) + 100.)); }
          rune = max(rune, max(max(ring(r, 10.1, .05), ring(r, 12., .05)), max(ring(r, 23.7, .05), ring(r, 26., .05)))); float star = 1.; for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; vec2 d = vec2(cos(a), sin(a)); star = min(star, 1.); rune = max(rune, smoothstep(.06, 0., abs(dot(vP.xz, d) - 4.2)) * step(length(vP.xz), 8.4)); } rune = max(rune, ring(r, 8.4, .06)); rune *= .55 + .45 * sin(time * 1.4 - r * .35 + an * 2.); rune *= gap;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.62, .95, moss) - n * .2;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += mix(vec3(.15, .75, 1.), vec3(.7, .3, 1.), smoothstep(8., 26., r)) * max(0., rune) * 2.2 * (1. - moss * .8);');
    };
    const ground = new THREE.Mesh(floor, slab); ground.receiveShadow = true; ground.position.set(C.x, 0, C.z); this.root.add(ground);
    // Низ острова и летающие скалы вокруг.
    const rock = (size: number, tall: number, detail: number) => { const g = new THREE.CylinderGeometry(size, size * 0.12, tall, detail * 6, detail * 3).toNonIndexed(), p = g.attributes.position, c = new Float32Array(p.count * 3); g.translate(0, -tall / 2, 0); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.min(1, -y / tall), n = Math.sin(x * 9.1 / size + y * 0.31) * Math.cos(z * 7.7 / size - y * 0.23) + Math.sin((x + z) * 17 / size + y * 0.6) * 0.5, m = 1 + n * 0.16 * (y < -0.01 ? 1 : 0) - k * k * 0.3; p.setXYZ(i, x * m, y + n * tall * 0.05 * k, z * m); const top = y > -0.01, l = 0.7 + n * 0.25; c.set(top ? [0.1 * l, 0.28 * l, 0.2 * l] : [0.16 * l, 0.13 * l, 0.22 * l], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return keep(g); };
    const stoneMat = lit({ color: '#ffffff', vertexColors: true, roughness: 0.95 }), under = new THREE.Mesh(rock(C.r + 1.3, 52, 9), stoneMat); under.position.set(C.x, -0.05, C.z); this.root.add(under);
    const shapes = [rock(8, 16, 4), rock(14, 24, 5), rock(5, 13, 3)];
    for (let i = 0; i < 26; i++) { const a = i * 2.399, d = 66 + rnd() * 120, y = -22 + rnd() * 58, o = new THREE.Group(), m = new THREE.Mesh(shapes[i % 3], stoneMat); m.scale.setScalar(0.6 + rnd() * 1.3); m.rotation.y = rnd() * 6; o.add(m); o.position.set(C.x + Math.cos(a) * d, y, C.z + Math.sin(a) * d); this.root.add(o); this.isles.push({ o, y, k: rnd() * 6 }); }
    // Кристаллы-укрытия и колонны.
    const shard = (n: number) => { const l: THREE.BufferGeometry[] = []; for (let i = 0; i < n; i++) { const h = i ? 1.4 + rnd() * 1.8 : 4.6, w = i ? 0.18 + rnd() * 0.16 : 0.66, g = mergeGeometries([new THREE.CylinderGeometry(w * 0.82, w, h * 0.78, 6, 1, true).translate(0, h * 0.39, 0), new THREE.ConeGeometry(w * 0.82, h * 0.22, 6, 1, true).translate(0, h * 0.89, 0)])!.toNonIndexed(); if (i) { const a = (i / (n - 1)) * 6.28; g.rotateX(0.28 + rnd() * 0.4).rotateY(a).translate(Math.sin(a) * 0.45, -0.1, Math.cos(a) * 0.45); } g.computeVertexNormals(); l.push(g); } return keep(mergeGeometries(l)); };
    const crystals = [shard(7), shard(6)], gems = HUES.map((c) => { const m = lit({ color: new THREE.Color(c).multiplyScalar(0.55), roughness: 0.08, metalness: 0.1, emissive: c, emissiveIntensity: 0.55 }); m.onBeforeCompile = (s) => { if (q.pbr) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'float rim = pow(1. - abs(dot(normalize(vViewPosition), normalize(vNormal))), 2.); totalEmissiveRadiance *= .35 + rim * 2.4;'); }; return m; });
    const lathe = (l: [number, number][]) => new THREE.LatheGeometry(l.map(([x, y]) => new THREE.Vector2(x, y)), 20), shaft = keep(lathe([[1.15, 0], [1.15, 0.35], [0.95, 0.45], [0.85, 0.7], [0.74, 5.9], [0.9, 6.2], [1.1, 6.35], [1.1, 6.7], [0, 6.7]])), marble = lit({ color: '#8f8aa3', roughness: 0.55 }), orb = keep(new THREE.IcosahedronGeometry(0.42, 1));
    COVER.forEach((c, i) => {
      if (c.crystal) { const m = new THREE.Mesh(crystals[i % 2], gems[c.hue]); m.position.set(c.x, realmGround(c.x, c.z), c.z); m.rotation.y = i * 1.3; m.castShadow = true; this.root.add(m); return; }
      const m = new THREE.Mesh(shaft, marble); m.position.set(c.x, 0, c.z); m.castShadow = m.receiveShadow = true; const b = new THREE.Mesh(orb, gems[c.hue]); b.position.set(c.x, 7.6, c.z); this.root.add(m, b); this.isles.push({ o: b, y: 7.6, k: i });
    });
    // Два дерева с розовой листвой за краем боя и арка портала.
    const arch = keep(new THREE.TorusGeometry(2.6, 0.42, 10, 40)), hole = keep(new THREE.CircleGeometry(2.45, 48)), veil = keep(swirl()), gate = new THREE.Group(); gate.add(new THREE.Mesh(arch, marble), new THREE.Mesh(hole, veil)); gate.position.set(EXIT.x, 2.6, EXIT.z - 1.6); gate.children[0].castShadow = true; this.root.add(gate);
    const leaf = keep(new THREE.PlaneGeometry(0.34, 0.2)), leafMat = keep(new THREE.MeshBasicMaterial({ color: '#ff9ed2', side: THREE.DoubleSide })), trunk = keep(new THREE.CylinderGeometry(0.16, 0.5, 6.4, 8, 6)); { const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) * 0.7) * 0.5); trunk.computeVertexNormals(); }
    const bark = lit({ color: '#3a2a3a', roughness: 1 }), trees = [[-34, -24], [35, -22], [-37, 20], [36, 23]], leaves = new THREE.InstancedMesh(leaf, leafMat, trees.length * 900), o3 = new THREE.Object3D(), col = new THREE.Color(); keep(leaves);
    trees.forEach(([x, z], t) => { const m = new THREE.Mesh(trunk, bark); m.position.set(C.x + x, 3.1, C.z + z); m.rotation.y = t * 2; m.castShadow = true; this.root.add(m); for (let i = 0; i < 900; i++) { const a = rnd() * 6.28, b = Math.acos(2 * rnd() - 1), d = 3.3 * Math.cbrt(rnd() * 0.75 + 0.25); o3.position.set(C.x + x + Math.cos(a) * Math.sin(b) * d, 7.4 + Math.cos(b) * d * 0.62, C.z + z + Math.sin(a) * Math.sin(b) * d); o3.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); o3.scale.setScalar(0.9 + rnd() * 1.1); o3.updateMatrix(); leaves.setMatrixAt(t * 900 + i, o3.matrix); leaves.setColorAt(t * 900 + i, col.setHSL(0.86 + rnd() * 0.08, 0.6, 0.34 + rnd() * 0.3)); } });
    leaves.castShadow = true; leaves.frustumCulled = false; this.root.add(leaves);
    // Барьер виден только вблизи.
    const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(C.r + 0.6, C.r + 0.6, 14, 96, 1, true).translate(0, 7, 0)), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add, uniforms: { time: shared.time }, vertexShader: 'varying vec3 p; varying vec2 u; void main(){ u = uv; vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec3 p; varying vec2 u; uniform float time; void main(){ vec2 q = vec2(u.x * 180., u.y * 9.); q.x += mod(floor(q.y), 2.) * .5; vec2 f = abs(fract(q) - .5); float e = smoothstep(.4, .5, max(f.x, f.y)); float near = smoothstep(11., 2., distance(p, cameraPosition)); gl_FragColor = vec4(vec3(.4, .6, 1.) * (e + .12) * (near * .8 + .03) * (1. - u.y) * (.8 + .2 * sin(time * 3. + u.y * 20.)), 1.); }' }))); wall.position.set(C.x, 0, C.z); this.root.add(wall);
    // Светлячки.
    const fly = new Float32Array(260 * 3); for (let i = 0; i < 260; i++) fly.set([C.x + (rnd() - 0.5) * 90, rnd() * 9, C.z + (rnd() - 0.5) * 90], i * 3); const fg = keep(new THREE.BufferGeometry()); fg.setAttribute('position', new THREE.BufferAttribute(fly, 3));
    const flies = new THREE.Points(fg, keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add, uniforms: { time: shared.time }, vertexShader: 'uniform float time; varying float a; void main(){ vec3 p = position; float k = p.x * 3.1 + p.z; p += vec3(sin(time * .5 + k), sin(time * .7 + k * 2.) * .6, cos(time * .4 + k)) * 1.2; a = .4 + .6 * sin(time * 2. + k * 5.); vec4 v = viewMatrix * vec4(p, 1.); gl_PointSize = clamp(90. / -v.z, 1., 14.); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float a; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .85, .5) * smoothstep(.5, 0., r) * max(0., a) * 1.6, 1.); }' }))); flies.frustumCulled = false; this.root.add(flies);
    // Искры заклинаний.
    const pg = keep(new THREE.BufferGeometry()); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Realm.N * 3), 3)); pg.setAttribute('look', new THREE.BufferAttribute(new Float32Array(Realm.N * 4), 4));
    this.pts = new THREE.Points(pg, keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add, vertexShader: 'attribute vec4 look; varying vec3 c; void main(){ c = look.rgb; vec4 v = viewMatrix * vec4(position, 1.); gl_PointSize = clamp(look.a * 900. / -v.z, 0., 220.); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec3 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * pow(max(0., 1. - r), 1.8), 1.); }' }))); this.pts.frustumCulled = false; this.root.add(this.pts);
    for (let i = 0; i < (q.pbr ? 3 : 0); i++) { const l = new THREE.PointLight('#fff', 0, 22, 1.6); this.lamps.push(l); this.root.add(l); }
  }

  private spray(at: THREE.Vector3, n: number, color: string, speed: number, size: number, life: number, fall = 0, up = 0) {
    const base = new THREE.Color(color);
    for (let i = 0; i < n && this.sparks.length < Realm.N; i++) { const a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), v = speed * (0.3 + Math.random()); this.sparks.push({ p: at.clone(), v: new THREE.Vector3(Math.cos(a) * Math.sin(b) * v, Math.cos(b) * v + up, Math.sin(a) * Math.sin(b) * v), c: base.clone().multiplyScalar(0.7 + Math.random() * 1.3), age: 0, life: life * (0.5 + Math.random() * 0.8), size: size * (0.5 + Math.random()), drag: 2.2, fall }); }
  }
  private flash(o: THREE.Object3D, life: number, step: Flash['step']) { this.root.add(o); this.flashes.push({ o, age: 0, life, step }); }
  private glowMat(c: string, o = 1) { return new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: add, depthWrite: false, side: THREE.DoubleSide, fog: false }); }
  private ring(at: THREE.Vector3, c: string, size: number, life: number) { const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2), this.glowMat(c)); m.position.copy(at).setY(Math.max(at.y, realmGround(at.x, at.z)) + 0.08); this.flash(m, life, (o, t) => { o.scale.setScalar(size * (0.15 + 0.85 * (1 - (1 - t) ** 3))); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - t) * 1.5; }); }
  /** Искры от ударов меча. */
  clash(x: number, y: number, z: number, block: boolean) { const at = new THREE.Vector3(x, y, z); this.spray(at, block ? 26 : 12, block ? '#ffd98a' : '#ff5a6a', block ? 6 : 3.5, block ? 0.05 : 0.07, 0.35, 9); if (block) this.ring(at, '#9fd0ff', 1.1, 0.3); }

  fx(f: Extract<Fx, { k: 'cast' | 'end' }>) {
    const c = SPELLS[f.s].color, at = new THREE.Vector3(f.x, f.y, f.z);
    if (f.k === 'end') {
      const was = this.shots.get(f.n); if (was) { this.root.remove(was.root); this.shots.delete(f.n); }
      if (f.s === 'bolt') { const from = was ? new THREE.Vector3(was.x, was.y, was.z) : at.clone().setY(at.y + 6); this.thunder(from, at); this.spray(at, 40, c, 7, 0.08, 0.4, 6); this.ring(at, c, 1.6, 0.35); return; }
      const big = f.s === 'meteor'; if (f.s === 'ice') { this.spray(at, 46, c, 6, 0.09, 0.7, 9); this.spray(at, 14, '#ffffff', 2, 0.3, 0.5); return this.ring(at, c, 1.8, 0.4); }
      this.spray(at, big ? 190 : 80, '#ff7a22', big ? 15 : 8, big ? 0.5 : 0.32, big ? 1 : 0.6, 2, 2); this.spray(at, big ? 90 : 34, '#ffd27a', big ? 20 : 11, 0.1, big ? 1.3 : 0.8, 12, 5); this.ring(at, '#ffab5a', SPELLS[f.s].area! * 1.15, big ? 0.7 : 0.45);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.glowMat('#ff9a4a', 0.8)); ball.position.copy(at); this.flash(ball, big ? 0.45 : 0.28, (o, t) => { o.scale.setScalar((big ? 6 : 3) * (0.3 + 0.7 * Math.sqrt(t))); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - t) ** 2 * 0.8; }); return;
    }
    if (f.s === 'heal') { this.ring(at, c, 1.7, 0.9); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3, 32, 1, true).translate(0, 1.5, 0), this.glowMat(c, 0.35)); l.position.copy(at); this.flash(l, 0.9, (o, t) => { o.scale.y = 1 - t; ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.35; }); for (let i = 0; i < 40; i++) this.spray(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, Math.random() * 0.6, (Math.random() - 0.5) * 1.4)), 1, c, 0.2, 0.16, 1.1, -1.5, 1.6); return; }
    if (f.s === 'blink') { this.spray(at.clone().setY(at.y + 1), 60, c, 3, 0.2, 0.6); const e = at.clone().add(new THREE.Vector3(f.dx, 0, f.dz).multiplyScalar(8)); for (let i = 0; i < 30; i++) this.spray(at.clone().lerp(e, i / 30).setY(at.y + 0.4 + Math.random() * 1.2), 1, c, 0.5, 0.22, 0.5); return this.ring(at, c, 1.3, 0.4); }
    if (f.s === 'bolt') { this.shots.set(f.n, { s: f.s, root: new THREE.Object3D(), x: f.x, y: f.y, z: f.z, v: new THREE.Vector3(), age: 0, life: 0.5 }); return; }
    const g = new THREE.Group();
    if (f.s === 'meteor') {
      // Круг на земле предупреждает, сверху падает камень.
      const R = SPELLS.meteor.area!, ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.14, R, 64).rotateX(-Math.PI / 2), this.glowMat(c)), fill = new THREE.Mesh(new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2), this.glowMat(c, 0.2)); for (const m of [ring, fill]) { m.position.copy(at).setY(at.y + 0.1); this.flash(m, METEOR_FALL / 1000, (o, t) => { if (o === fill) o.scale.setScalar(Math.max(0.02, t)); }); }
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), new THREE.MeshBasicMaterial({ color: '#ffb066' })), halo = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 12), this.glowMat('#ff5a22', 0.4)); g.add(core, halo); const v = new THREE.Vector3(9, -26, 5), T = METEOR_FALL / 1000; g.position.copy(at).addScaledVector(v, -T); this.root.add(g); this.shots.set(f.n, { s: f.s, root: g, x: g.position.x, y: g.position.y, z: g.position.z, v, age: 0, life: T + 0.3 }); return;
    }
    const d = new THREE.Vector3(f.dx, f.dy, f.dz).normalize();
    if (f.s === 'fire') g.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshBasicMaterial({ color: '#fff0c0' })), new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), this.glowMat('#ff7a22', 0.7)));
    else { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.17).scale(1, 1, 5), new THREE.MeshBasicMaterial({ color: '#d8f6ff' })), h = new THREE.Mesh(new THREE.OctahedronGeometry(0.3).scale(1, 1, 4), this.glowMat(c, 0.55)); g.add(s, h); }
    g.position.copy(at); g.lookAt(at.clone().add(d)); this.root.add(g); this.shots.set(f.n, { s: f.s, root: g, x: f.x, y: f.y, z: f.z, v: d.multiplyScalar(SPELLS[f.s].speed!), age: 0, life: 2.4 }); this.spray(at, 14, c, 2.5, 0.14, 0.3);
  }
  private thunder(a: THREE.Vector3, b: THREE.Vector3) {
    for (let k = 0; k < 4; k++) { const n = 14, pts = Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n).add(i && i < n ? new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9).multiplyScalar(k ? 1.3 : 0.6) : new THREE.Vector3())); const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05), 42, k ? 0.018 : 0.05, 5), this.glowMat(k ? '#a58bff' : '#f1eaff')); this.flash(m, 0.22 + k * 0.05, (o, t) => { ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - t) * (0.6 + Math.random() * 0.4); }); }
  }

  update(dt: number) {
    const lights: { p: THREE.Vector3; c: string; k: number }[] = [], t0 = shared.time.value;
    for (const [n, s] of this.shots) {
      s.age += dt; if (s.age > s.life) { this.root.remove(s.root); this.shots.delete(n); continue; }
      if (s.s === 'bolt') continue;
      s.root.position.addScaledVector(s.v, dt); s.root.rotation.z += dt * 9; const p = s.root.position;
      if (s.s === 'fire') this.spray(p, 3, '#ff7a22', 0.7, 0.3, 0.4, -1); else if (s.s === 'ice') this.spray(p, 2, '#8fe2ff', 0.4, 0.13, 0.4); else this.spray(p, 7, '#ff6a1e', 2, 0.8, 0.6, -1);
      lights.push({ p, c: SPELLS[s.s].color, k: s.s === 'meteor' ? 260 : 60 });
    }
    this.flashes = this.flashes.filter((f) => { f.age += dt; if (f.age >= f.life) { f.o.removeFromParent(); f.o.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); return false; } f.step(f.o, f.age / f.life); if (f.o instanceof THREE.Mesh && lights.length < 3) lights.push({ p: f.o.position, c: '#' + (f.o.material as THREE.MeshBasicMaterial).color.getHexString(), k: 45 * (1 - f.age / f.life) }); return true; });
    this.lamps.forEach((l, i) => { const s = lights[i]; l.intensity = s?.k ?? 0; if (s) { l.position.copy(s.p).setY(s.p.y + 0.6); l.color.set(s.c); } });
    for (const s of this.isles) { s.o.position.y = s.y + Math.sin(t0 * 0.35 + s.k) * (s.y === 7.6 ? 0.16 : 1.1); if (s.y === 7.6) s.o.rotation.y = t0 * 0.6 + s.k; }
    let n = 0; const P = this.pts.geometry.attributes.position as THREE.BufferAttribute, L = this.pts.geometry.attributes.look as THREE.BufferAttribute;
    this.sparks = this.sparks.filter((s) => { s.age += dt; if (s.age > s.life) return false; const k = Math.exp(-s.drag * dt); s.v.multiplyScalar(k); s.v.y -= s.fall * dt; s.p.addScaledVector(s.v, dt); const g = realmGround(s.p.x, s.p.z) + 0.04; if (s.p.y < g && s.v.y < 0) { s.p.y = g; s.v.y *= -0.35; } const a = 1 - s.age / s.life; P.setXYZ(n, s.p.x, s.p.y, s.p.z); L.setXYZW(n++, s.c.r * a, s.c.g * a, s.c.b * a, s.size * (0.4 + a * 0.6)); return true; });
    this.pts.geometry.setDrawRange(0, n); P.needsUpdate = L.needsUpdate = true;
  }
  dispose() { for (const s of this.shots.values()) this.root.remove(s.root); this.flashes = []; this.trash.forEach((t) => t.dispose()); this.envRt.dispose(); this.lamps.forEach((l) => l.dispose()); }
}
