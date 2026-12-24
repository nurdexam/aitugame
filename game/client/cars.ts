import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CARS, PAINTS, type Livery } from '../city/data';
import type { Preset } from './quality';
import { glowTexture } from './cityMesh';
import { shared } from './surfaces';

/** Свечение детали: 1 фара, 2 стоп-сигнал, 3 синий маячок, 4 красный маячок, 5 табло и шашка такси. */
interface Look { c: string; rough?: number; metal?: number; light?: number }
function dress(g: THREE.BufferGeometry, l: Look): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g, n = o.attributes.position.count, c = new THREE.Color(l.c), a = new Float32Array(n * 3), m = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { c.toArray(a, i * 3); m.set([0, l.rough ?? 0.5, l.metal ?? 0, l.light ?? 0], i * 4); }
  o.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.setAttribute('look', new THREE.BufferAttribute(m, 4)); o.deleteAttribute('uv');
  return o;
}
const slab = (w: number, h: number, d: number, x: number, y: number, z: number, l: Look) => dress(new THREE.BoxGeometry(w, h, d).translate(x, y, z), l);

/** Где сидит человек: номер места → точка в машине. Точка взята с глаз водителя самой модели, поэтому руль бывает и справа. */
export function seatAt(kind: string, seat: number): { x: number; y: number; z: number } {
  const s = CARS[kind], [ex, ey, ez] = s.eye, row = Math.floor(seat / 2);
  return { x: (seat % 2 ? -1 : 1) * ex, y: ey - 1.34, z: ez - row * (s.body === 'bus' ? 0.95 : 0.84) };
}

const LIVERY: Record<Livery, number> = { taxi: 1, police: 2, ambulance: 3, fire: 4 };
/** Раскраска служебных машин. Лист проецируется на бок: 7 метров в ширину, 2,8 в высоту на каждую строку. */
function liveries(): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, S = 160, W = 7 * S, H = 2.8 * S; c.width = W; c.height = H * 4 + S;
  const y = (row: number, m: number) => row * H + H - m * S, bar = (row: number, z0: number, z1: number, a: number, b: number, col: string) => { g.fillStyle = col; g.fillRect(W / 2 + z0 * S, y(row, b), (z1 - z0) * S, (b - a) * S); }, text = (row: number, t: string, z: number, m: number, size: number, col: string) => { g.fillStyle = col; g.font = `800 ${size * S}px "Rubik Variable", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, W / 2 + z * S, y(row, m)); };
  for (let i = 0; i < 44; i++) for (const k of [0, 1]) if ((i + k) % 2) bar(0, -2.2 + i * 0.1, -2.1 + i * 0.1, 0.74 + k * 0.08, 0.82 + k * 0.08, '#101010');
  text(0, 'ТАКСИ', 0, 0.55, 0.24, '#101010');
  bar(1, -3, 3, 0.52, 0.86, '#123f8f'); bar(1, -3, 3, 0.47, 0.5, '#d9a514'); bar(1, -3, 3, 0.88, 0.91, '#d9a514'); text(1, 'ПОЛИЦИЯ', 0, 0.685, 0.27, '#ffffff'); text(1, '102', -1.75, 0.69, 0.22, '#ffffff');
  bar(2, -3.5, 3.5, 0.78, 1.0, '#c01f22'); bar(2, -3.5, 3.5, 1.04, 1.08, '#c01f22'); text(2, 'ЖЕДЕЛ ЖӘРДЕМ', -0.75, 1.32, 0.22, '#c01f22'); text(2, '103', -0.75, 1.75, 0.42, '#c01f22'); bar(2, -2.6, -2.4, 1.3, 2.0, '#c01f22'); bar(2, -2.85, -2.15, 1.55, 1.75, '#c01f22');
  bar(3, -3.5, 3.5, 0.8, 1.0, '#f4f4f2'); bar(3, -3.5, 3.5, 1.04, 1.08, '#f4f4f2'); text(3, 'МЧС', -0.75, 1.45, 0.36, '#ffffff'); text(3, '112', -2.45, 1.5, 0.42, '#ffffff');
  // Номер: внизу листа, 520 на 112 миллиметров.
  g.fillStyle = '#f2f3f1'; g.fillRect(0, H * 4, 744, S); g.fillStyle = '#1b8fb8'; g.fillRect(0, H * 4, 92, S); g.fillStyle = '#f6c927'; g.beginPath(); g.arc(46, H * 4 + 52, 22, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 44px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KZ', 46, H * 4 + 116);
  g.fillStyle = '#14161a'; g.font = '700 128px Arial, sans-serif'; g.fillText('024 ITU', 372, H * 4 + 88, 460); g.fillRect(622, H * 4 + 10, 5, S - 20); g.font = '700 104px Arial, sans-serif'; g.fillText('01', 684, H * 4 + 88);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Маячки и шашка. Ноль — середина крыши. */
function crown(l: Livery): THREE.BufferGeometry {
  if (l === 'taxi') return mergeGeometries([slab(0.62, 0.15, 0.2, 0, 0.09, 0, { c: '#ffd45c', rough: 0.4, light: 5 }), slab(0.66, 0.03, 0.24, 0, 0.01, 0, { c: '#15171a' }), ...[-0.2, -0.1, 0, 0.1, 0.2].flatMap((x, i) => [-1, 1].map((s) => slab(0.1, 0.04, 0.005, x, i % 2 ? 0.05 : 0.13, s * 0.102, { c: '#111' })))]);
  const w = l === 'police' ? 1.16 : 1.4, parts = [slab(w, 0.05, 0.26, 0, 0.03, 0, { c: '#15171a' }), slab(0.16, 0.1, 0.24, 0, 0.1, 0, { c: '#c9ced3', rough: 0.3 })];
  for (const [s, c, k] of [[-1, '#1b46b8', 3], [1, l === 'police' ? '#b01b1b' : '#1b46b8', 4]] as [number, string, number][]) { parts.push(slab(w / 2 - 0.12, 0.1, 0.24, s * (w / 4 + 0.03), 0.1, 0, { c, rough: 0.12, light: l === 'police' ? k : 3 })); for (const q of [-1, 1]) parts.push(slab(0.02, 0.06, 0.24, q * w * 0.36, -0.01, 0, { c: '#15171a' })); }
  return mergeGeometries(parts);
}

export interface CarView { id: number; kind: string; color: number; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; steer: number; spin: number; v: number; brake: boolean; siren: boolean; hp: number; on: boolean; /** 0–1 вмятины */ dent: number; lifts?: number[]; spins?: number[]; /** за рулём прохожий */ npc: boolean }

interface Layer { body: THREE.InstancedMesh; state: THREE.InstancedBufferAttribute; coat: THREE.InstancedBufferAttribute; glass?: THREE.InstancedMesh; wheel?: THREE.InstancedMesh; n: number; max: number }
/** Одна модель в трёх подробностях: 0 — рядом, 1 — на улице, 2 — вдали. */
interface Model { layers: (Layer | undefined)[]; asked: boolean }

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Сжатые целые числа из файла разворачиваются в метры. */
async function read(file: string): Promise<Record<string, THREE.BufferGeometry>> {
  const out: Record<string, THREE.BufferGeometry> = {}, { scene } = await loader.loadAsync(`/cars/${file}.glb`), v = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src = o.geometry as THREE.BufferGeometry, P = src.attributes.position, N = src.attributes.normal, C = src.attributes.color, L = src.attributes._look, n = P.count, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), q = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(p, i * 3); v.fromBufferAttribute(N, i).normalize(); q.set([v.x * 127, v.y * 127, v.z * 127], i * 4); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 4, true)); g.setIndex(src.index);
    if (C && L) { const c = new Uint8Array(n * 4), l = new Float32Array(n * 4); for (let i = 0; i < n; i++) { c.set([C.getX(i) * 255, C.getY(i) * 255, C.getZ(i) * 255, 255].map(Math.round), i * 4); l.set([L.getX(i), L.getY(i), L.getZ(i), Math.round(L.getW(i) * 8)], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('look', new THREE.BufferAttribute(l, 4)); }
    out[o.name] = g;
  });
  return out;
}

/** Все машины города: каждая модель рисуется пачкой, подробность зависит от расстояния. */
export class Garage {
  readonly root = new THREE.Group(); readonly ready: Promise<void>;
  private models = new Map<string, Model>(); private crowns = new Map<Livery, { mesh: THREE.InstancedMesh; state: THREE.InstancedBufferAttribute; n: number }>(); private dummy?: THREE.InstancedMesh;
  private beams: THREE.InstancedMesh; private smoke: THREE.InstancedMesh;
  private mat: THREE.Material; private rubber: THREE.Material; private pane: THREE.Material; private sheet = liveries();
  private o = new THREE.Object3D(); private m = new THREE.Matrix4(); private base = new THREE.Matrix4(); private c = new THREE.Color(); private f = new THREE.Frustum(); private ball = new THREE.Sphere();
  private paints = PAINTS.map((p) => new THREE.Color(p)); private glow = glowTexture(); private dead = false;

  constructor(private q: Preset) {
    this.mat = this.paint(true); this.rubber = this.paint(false);
    this.pane = q.pbr ? new THREE.MeshPhysicalMaterial({ color: '#0b1114', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.4, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color: '#10181c', transparent: true, opacity: 0.6, depthWrite: false });
    if (q.pbr) {
      const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, l: Look) => dress(g.translate(x, y, z), l), SKIN: Look = { c: '#b98d6e', rough: 0.7 }, HAIR: Look = { c: '#241b16', rough: 0.9 }, CLOTH: Look = { c: '#3b4350', rough: 0.95 };
      const d = mergeGeometries([at(new THREE.SphereGeometry(0.1, 14, 10).scale(0.92, 1.2, 1.05), 0, 1.33, 0.02, SKIN), at(new THREE.SphereGeometry(0.108, 14, 8, 0, 6.3, 0, 1.45).scale(0.95, 1.15, 1.08), 0, 1.35, 0, HAIR), at(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10), 0, 1.19, 0, SKIN), at(new THREE.CapsuleGeometry(0.15, 0.32, 4, 12).scale(1.3, 1, 0.8), 0, 0.92, -0.02, CLOTH), ...[-1, 1].flatMap((k) => [at(new THREE.CapsuleGeometry(0.045, 0.24, 3, 8).rotateX(-0.75), k * 0.2, 0.98, 0.12, CLOTH), at(new THREE.CapsuleGeometry(0.038, 0.22, 3, 8).rotateX(-1.35), k * 0.17, 0.91, 0.33, CLOTH)])]);
      this.dummy = this.inst(d, this.rubber, 60);
    }
    for (const l of ['taxi', 'police', 'ambulance', 'fire'] as Livery[]) { const g = crown(l), state = new THREE.InstancedBufferAttribute(new Float32Array(30 * 4), 4); g.setAttribute('state', state); g.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(30), 1)); this.crowns.set(l, { mesh: this.inst(g, this.mat, 30), state, n: 0 }); }
    this.beams = this.inst(new THREE.PlaneGeometry(7, 15).rotateX(-Math.PI / 2).translate(0, 0.06, 9), new THREE.MeshBasicMaterial({ map: this.glow, color: '#ffeccb', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -14 }), 90);
    this.smoke = this.inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.glow, color: '#3a3a3a', transparent: true, opacity: 0.55, depthWrite: false }), 160);
    for (const x of [this.beams, this.smoke]) x.castShadow = x.receiveShadow = false;
    const names = [...new Set(Object.values(CARS).map((c) => c.model))];
    this.ready = Promise.all(names.map(async (name) => {
      const g = await read(`${name}-far`); if (this.dead) return;
      this.models.set(name, { layers: [undefined, this.layer(g.body1, g.glass1, g.wheel1, 36), this.layer(g.body2, undefined, undefined, 60)], asked: false });
    })).then(() => {});
  }
  private inst(g: THREE.BufferGeometry, m: THREE.Material, n: number) { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.frustumCulled = false; i.castShadow = i.receiveShadow = true; this.root.add(i); return i; }
  private layer(body: THREE.BufferGeometry, glass: THREE.BufferGeometry | undefined, wheel: THREE.BufferGeometry | undefined, max: number): Layer {
    const state = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), coat = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    body.setAttribute('state', state); body.setAttribute('coat', coat);
    const l: Layer = { body: this.inst(body, this.mat, max), state, coat, n: 0, max };
    l.body.setColorAt(0, this.c.set('#fff'));
    if (glass) { l.glass = this.inst(glass, this.pane, max); l.glass.castShadow = false; l.glass.renderOrder = 2; }
    if (wheel) l.wheel = this.inst(wheel, this.rubber, max * 4);
    return l;
  }
  /** Подробная модель весит больше, поэтому приезжает, только когда машина оказалась рядом. */
  private async fetch(name: string, m: Model) { m.asked = true; const g = await read(name); if (!this.dead) m.layers[0] = this.layer(g.body0, g.glass0, g.wheel0, 14); }

  private paint(body: boolean): THREE.Material {
    const q = this.q, mat = q.pbr ? new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: body ? 1 : 0, clearcoatRoughness: 0.04, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => `car-${q.pbr}-${body}`;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { night: shared.night, wet: shared.wet, sheet: { value: this.sheet } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 look; varying vec4 vLook; varying vec4 vState; varying vec3 vAt; varying vec2 vSide; ${body ? 'attribute vec4 state; attribute float coat;' : 'const vec4 state = vec4(0.); const float coat = 0.;'}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vAt = position; vSide = vec2(normal.x, coat);
          ${body ? `// Вмятины: чем сильнее побита машина, тем глубже смят кузов, спереди и сзади заметнее.
          float dn = sin(position.x * 5.1 + 1.) * sin(position.y * 8.3 + 2.) + sin(position.z * 4.7) * sin(position.x * 9.1 + position.y * 5.) * .7 + sin(position.z * 11. + position.y * 7.) * .4;
          vec3 inw = normalize(vec3(position.x, position.y - .7, position.z * .5));
          transformed -= inw * max(0., dn + .25) * state.w * .085 * (.45 + smoothstep(.8, 2.2, abs(position.z)));` : ''}`)
        // Цвет кузова красит только детали с пометкой paint.
        .replace('#include <color_vertex>', `vColor = vec4(color.rgb, 1.);\n#if defined(USE_INSTANCING_COLOR) && ${body ? 1 : 0}\nvColor.rgb *= mix(vec3(1.), instanceColor.rgb, look.x * step(look.w, 5.5));\n#endif\nvLook = look; vState = state;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float night; varying vec4 vLook; varying vec4 vState; varying vec3 vAt; varying vec2 vSide; uniform float wet; uniform sampler2D sheet;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float row = floor(vSide.y + .5), plate = step(5.5, vLook.w), gloss = plate > .5 ? 0. : vLook.x;
          if (plate > .5) diffuseColor.rgb = texture2D(sheet, vec2(vLook.x * 744. / 1120., vLook.y * 160. / 1952.)).rgb;
          if (row > .5 && gloss > .5 && abs(vSide.x) > .55) { vec4 dec = texture2D(sheet, vec2(.5 - sign(vSide.x) * vAt.z / 7., 1. - (row - clamp(vAt.y / 2.8, .002, .998)) * 448. / 1952.)); diffuseColor.rgb = mix(diffuseColor.rgb, dec.rgb, dec.a); }
          // Пыль снизу и потёртости на побитом кузове; дождь всё смывает и блестит.
          float dirt = gloss * (smoothstep(.62, .2, vAt.y) * .3 * (1. - wet * .7) + vState.w * .16); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .185, .165), dirt);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(plate > .5 ? .4 : vLook.y, .8, dirt) * (1. - wet * .35);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.z;')
        // Лак только на крашеных и стеклянных деталях, резина и ткань матовые.
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= max(gloss, step(vLook.y, .13)) * (1. - dirt * .8);\n#endif`)
        .replace('#include <emissivemap_fragment>', `float L = floor(vLook.w + .5);
          if (L == 1.) totalEmissiveRadiance += vec3(1., .95, .84) * vState.x * (.35 + night * 2.6);
          if (L == 2.) totalEmissiveRadiance += vec3(1., .04, .03) * (vState.y * .9 + vState.x * night * .7);
          if (L == 3.) totalEmissiveRadiance += vec3(.08, .25, 1.) * step(.5, vState.z) * 4. * step(vState.z, 1.5);
          if (L == 4.) totalEmissiveRadiance += vec3(1., .06, .05) * step(1.5, vState.z) * 4.;
          if (L == 5.) totalEmissiveRadiance += diffuseColor.rgb * (.25 + night * .9);`);
    };
    return mat;
  }

  draw(list: Iterable<CarView>, cam: THREE.PerspectiveCamera, now: number) {
    const night = shared.night.value, o = this.o, base = this.base;
    let b = 0, s = 0, d = 0;
    for (const m of this.models.values()) for (const l of m.layers) if (l) l.n = 0;
    for (const c of this.crowns.values()) c.n = 0;
    this.f.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const zoom = 62 / cam.fov;
    for (const v of list) {
      const spec = CARS[v.kind], model = this.models.get(spec.model), away = Math.hypot(v.x - cam.position.x, v.y - cam.position.y, v.z - cam.position.z);
      this.ball.center.set(v.x, v.y + 1, v.z); this.ball.radius = spec.len;
      if (!model || away > this.q.far * 0.5 || (!this.f.intersectsSphere(this.ball) && away > 25)) continue;
      const near = away / zoom;
      if (this.q.pbr && near < 26 && !model.asked) void this.fetch(spec.model, model).catch(() => { /* остаёмся на средней модели */ });
      let L = near < (this.q.near > 40 ? 20 : 13) ? 0 : near < (this.q.pbr ? 30 + this.q.near : 34) ? 1 : 2;
      while (L < 2 && !(model.layers[L] && model.layers[L]!.n < model.layers[L]!.max)) L++;
      const set = model.layers[L]!, i = set.n;
      if (i >= set.max) continue;
      set.n++;
      o.position.set(v.x, v.y, v.z); o.rotation.set(v.pitch, v.yaw, v.roll, 'YXZ'); o.scale.setScalar(1); o.updateMatrix(); base.copy(o.matrix);
      set.body.setMatrixAt(i, base); set.body.setColorAt(i, v.hp ? this.paints[v.color] ?? this.paints[0] : this.c.set('#1a1a1a')); set.glass?.setMatrixAt(i, base);
      const lamp = v.siren ? 1 + (Math.floor(now / 160) % 2) : 0;
      set.state.setXYZW(i, v.on ? 1 : 0, v.brake ? 1 : 0, lamp, v.dent); set.coat.setX(i, spec.livery ? LIVERY[spec.livery] : 0);
      const crown = spec.livery && this.crowns.get(spec.livery);
      if (crown && crown.n < 30) { o.position.set(0, spec.high - 0.015, spec.body === 'van' ? 1.1 : spec.eye[2] - 0.35); o.rotation.set(0, 0, 0); o.updateMatrix(); crown.mesh.setMatrixAt(crown.n, this.m.multiplyMatrices(base, o.matrix)); crown.state.setXYZW(crown.n++, v.on ? 1 : 0, 0, lamp, 0); }
      if (this.dummy && v.npc && away < 70 && d < 60) { const p = seatAt(v.kind, 0); o.position.set(p.x, p.y, p.z); o.rotation.set(0, 0, 0); o.updateMatrix(); this.dummy.setMatrixAt(d++, this.m.multiplyMatrices(base, o.matrix)); }
      if (set.wheel) for (let k = 0; k < 4; k++) {
        const front = k > 1, right = k % 2 === 0, spin = v.spins?.[k] ?? v.spin;
        // Правое колесо — то же левое, развёрнутое диском наружу.
        o.position.set(right ? -spec.track : spec.track, spec.r + (v.lifts?.[k] ?? 0), spec.axles[front ? 1 : 0]); o.rotation.set(right ? -spin : spin, (front ? v.steer : 0) + (right ? Math.PI : 0), 0, 'YXZ'); o.updateMatrix();
        set.wheel.setMatrixAt(i * 4 + k, this.m.multiplyMatrices(base, o.matrix));
      }
      if (night > 0.2 && v.on && b < 90 && away < 160) { o.position.set(v.x, v.y + 0.03, v.z); o.rotation.set(v.pitch, v.yaw, 0, 'YXZ'); o.updateMatrix(); this.beams.setMatrixAt(b++, o.matrix); }
      // Дым из-под капота у побитой машины.
      if (v.hp <= 1) for (let k = 0; k < 6 && s < 160; k++) { const t = ((now / 1500 + k / 6) % 1), a = (spec.len / 2 - 0.7); o.position.set(v.x + Math.sin(v.yaw) * a + Math.sin(k * 5 + now / 900) * t * 0.6, v.y + 0.9 + t * 2.8, v.z + Math.cos(v.yaw) * a + Math.cos(k * 3) * t * 0.5); o.quaternion.copy(cam.quaternion); o.scale.setScalar((0.5 + t * 1.8) * (1 - t * t)); o.updateMatrix(); this.smoke.setMatrixAt(s++, o.matrix); }
    }
    for (const m of this.models.values()) for (const l of m.layers) if (l) {
      l.body.count = l.n; if (l.glass) l.glass.count = l.n; if (l.wheel) l.wheel.count = l.n * 4;
      if (!l.n) continue;
      l.body.instanceMatrix.needsUpdate = l.body.instanceColor!.needsUpdate = l.state.needsUpdate = l.coat.needsUpdate = true; if (l.glass) l.glass.instanceMatrix.needsUpdate = true; if (l.wheel) l.wheel.instanceMatrix.needsUpdate = true;
    }
    for (const c of this.crowns.values()) { c.mesh.count = c.n; c.mesh.instanceMatrix.needsUpdate = c.state.needsUpdate = true; }
    if (this.dummy) { this.dummy.count = d; this.dummy.instanceMatrix.needsUpdate = true; }
    this.beams.count = b; this.beams.instanceMatrix.needsUpdate = true; (this.beams.material as THREE.MeshBasicMaterial).opacity = night * 0.42;
    this.smoke.count = s; this.smoke.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.dead = true; this.root.traverse((x) => { if (x instanceof THREE.InstancedMesh) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); x.dispose(); } }); this.mat.dispose(); this.rubber.dispose(); this.pane.dispose(); this.glow.dispose(); this.sheet.dispose(); }
}
