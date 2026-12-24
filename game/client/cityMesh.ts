import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canDrive, CELL, DX, DZ, HALF, KERB, LAKE, LAND, light, line, LINES, PITCH, RING, ROAD, steppe, T, toWay, WAY, type Building, type City, type LandmarkKind } from '../city/map';
import type { Preset } from './quality';
import { swirl } from './realm';
import { shared, type Surfaces } from './surfaces';

type V = [number, number, number];
/** Размер тайла в метрах: ширина, высота. */
const TILE: Record<number, [number, number]> = { [T.Asphalt]: [9, 9], [T.Paving]: [5, 5], [T.Grass]: [7, 7], [T.Concrete]: [6, 6], [T.Plaster]: [6, 6], [T.Brick]: [5, 5], [T.Roof]: [8, 8], [T.Metal]: [4, 4], [T.Wood]: [3, 3], [T.Panel]: [12, 12], [T.BrickHouse]: [12, 12], [T.Tower]: [12, 14], [T.Office]: [13, 14], [T.Shop]: [14, 4], [T.Campus]: [14, 14], [T.Steppe]: [16, 16], [T.Paint]: [4, 4], [T.Lamp]: [1, 1], [T.Sheet]: [6, 6], [T.Court]: [8, 8], [T.Granite]: [5, 5], [T.Blue]: [6, 6], [T.Soil]: [8, 8] };
const FACADE = (t: number) => t >= T.Panel && t <= T.Campus;

/** Собирает прямоугольники в одну геометрию. */
class Quads {
  pos: number[] = []; nor: number[] = []; tile: number[] = []; aux: number[] = []; idx: number[] = [];
  quad(c: [V, V, V, V], n: V, uv: [number, number][], t: number, shade = 1, seed = 0) {
    const b = this.pos.length / 3;
    c.forEach((p, i) => { this.pos.push(...p); this.nor.push(...n); this.tile.push(...uv[i]); this.aux.push(t, shade, seed); });
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** Горизонтальная плоскость. */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, t: number, shade = 1) {
    const [a, b] = TILE[t];
    this.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], [[x0 / a, -z1 / b], [x1 / a, -z1 / b], [x1 / a, -z0 / b], [x0 / a, -z0 / b]], t, shade);
  }
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, t: number, seed = 0, base = y0, shade = 1) {
    const [a, b] = TILE[t], face = (p: V, q: V, n: V, len: number) => {
      // Окна не режутся углами: на стену ложится целое число секций.
      const u = FACADE(t) ? Math.max(1, Math.round((len / a) * 4)) / 4 : len / a, v0 = (y0 - base) / b, v1 = FACADE(t) && t !== T.Shop ? v0 + Math.max(1, Math.round(((y1 - y0) / b) * (t === T.Campus ? 3 : 4))) / (t === T.Campus ? 3 : 4) : (y1 - base) / b;
      this.quad([[p[0], y0, p[2]], [q[0], y0, q[2]], [q[0], y1, q[2]], [p[0], y1, p[2]]], n, [[0, v0], [u, v0], [u, v1], [0, v1]], t, shade, seed);
    };
    face([x0, 0, z1], [x1, 0, z1], [0, 0, 1], x1 - x0); face([x1, 0, z0], [x0, 0, z0], [0, 0, -1], x1 - x0);
    face([x1, 0, z1], [x1, 0, z0], [1, 0, 0], z1 - z0); face([x0, 0, z0], [x0, 0, z1], [-1, 0, 0], z1 - z0);
  }
  box(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, t: number, top = t, shade = 1) { this.walls(x0, z0, x1, z1, y0, y1, t, 0, y0, shade); this.flat(x0, z0, x1, z1, y1, top, shade); if (y0 > 0.5) this.under(x0, z0, x1, z1, y0, t); }
  under(x0: number, z0: number, x1: number, z1: number, y: number, t: number) { this.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], FACADE(t) ? T.Concrete : t, 0.6); }
  build(): THREE.BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.nor.map((x) => Math.round(x * 127))), 3, true));
    g.setAttribute('tile', new THREE.Float32BufferAttribute(this.tile, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(this.aux, 3));
    g.setIndex(this.idx);
    return g;
  }
}

function house(q: Quads, b: Building, i: number) {
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, seed = b.dark ? -1 : (i * 0.618) % 1, top = b.y + b.h;
  let y = b.y;
  if (b.shop) { q.walls(x0, z0, x1, z1, y, y + 4, T.Shop, seed); q.box(x0 - 0.15, z0 - 0.15, x1 + 0.15, z1 + 0.15, y + 3.95, y + 4.3, T.Metal); y += 4; }
  else if (b.h > 6 && FACADE(b.wall) && !b.y) { q.box(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12, 0, 0.9, T.Concrete, T.Concrete, 0.8); }
  q.walls(x0, z0, x1, z1, y, top, b.wall, seed);
  if (b.y > 0.5) q.under(x0, z0, x1, z1, b.y, b.wall);
  if (b.gable) {
    const h = b.gable, o = 0.5, zc = b.z, [a, c] = TILE[T.Sheet], L = Math.hypot(b.d / 2 + o, h), n = (b.d / 2 + o) / L, k = h / L;
    q.quad([[x0 - o, top - 0.2, z1 + o], [x1 + o, top - 0.2, z1 + o], [x1 + o, top + h, zc], [x0 - o, top + h, zc]], [0, n, k], [[0, 0], [(b.w + 1) / a, 0], [(b.w + 1) / a, L / c], [0, L / c]], T.Sheet);
    q.quad([[x1 + o, top - 0.2, z0 - o], [x0 - o, top - 0.2, z0 - o], [x0 - o, top + h, zc], [x1 + o, top + h, zc]], [0, n, -k], [[0, 0], [(b.w + 1) / a, 0], [(b.w + 1) / a, L / c], [0, L / c]], T.Sheet);
    for (const [x, s] of [[x1, 1], [x0, -1]]) q.quad(s > 0 ? [[x, top, z1], [x, top, z0], [x, top + h, zc], [x, top + h, zc]] : [[x, top, z0], [x, top, z1], [x, top + h, zc], [x, top + h, zc]], [s, 0, 0], [[0, 0], [2, 0], [1, 1], [1, 1]], T.Wood);
    q.box(b.x + 2, zc - 1.4, b.x + 2.7, zc - 0.7, top, top + h + 0.6, T.Brick);
    return;
  }
  q.flat(x0, z0, x1, z1, top, b.roof);
  if (b.parapet) {
    const p = 0.35, t = b.wall === T.Tower ? T.Metal : b.wall === T.Sheet ? T.Sheet : T.Concrete, u = top + (b.h > 12 ? 1 : 0.5);
    q.box(x0 - 0.1, z0 - 0.1, x1 + 0.1, z0 + p, top, u, t); q.box(x0 - 0.1, z1 - p, x1 + 0.1, z1 + 0.1, top, u, t); q.box(x0 - 0.1, z0 + p, x0 + p, z1 - p, top, u, t); q.box(x1 - p, z0 + p, x1 + 0.1, z1 - p, top, u, t);
    // Вентиляция и выход на крышу.
    if (b.w > 16 && b.d > 9) for (let k = 0; k < 3; k++) { const ax = x0 + b.w * (0.2 + k * 0.28), az = b.z + (k % 2 ? 1 : -1) * b.d * 0.15, s = 1 + ((i + k) % 3) * 0.5; q.box(ax, az, ax + s * 1.5, az + s, top, top + 0.8 + s * 0.6, k ? T.Metal : T.Concrete, T.Roof); }
  }
  if (b.balcony) {
    // Балконы занимают каждую третью секцию фасада; часть застеклена.
    const n = Math.round(b.w / 12) * 4, step = b.w / n, floors = Math.round(b.h / 3), f = b.h / floors;
    for (let k = 1; k < n; k += 3) for (let l = 1; l < floors; l++) for (const s of [-1, 1]) {
      const cx = x0 + (k + 0.5) * step, a = s > 0 ? z1 : z0 - 1.1, c = s > 0 ? z1 + 1.1 : z0, h0 = l * f, glazed = (k * 7 + l * 3 + i) % 5 < 2;
      q.box(cx - 1.35, a, cx + 1.35, c, h0, h0 + (glazed ? f - 0.25 : 1.05), glazed ? T.Office : (k + l + i) % 4 ? T.Concrete : T.Sheet, T.Concrete);
    }
  }
}

function sign(text: string, bg?: string): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 1024; c.height = 160;
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 1024, 160); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 6; g.strokeRect(8, 8, 1008, 144); }
  g.fillStyle = '#fff'; g.font = '700 98px "Rubik Variable", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 86, 940);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function front(kind: string): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 128;
  g.fillStyle = kind === '#gate' ? '#7c868e' : '#e9e6df'; g.fillRect(0, 0, 128, 128);
  if (kind === '#window') { g.fillStyle = '#2a3640'; g.fillRect(10, 10, 50, 108); g.fillRect(68, 10, 50, 108); g.fillStyle = 'rgba(200,190,170,.55)'; g.fillRect(10, 10, 16, 108); g.fillRect(102, 10, 16, 108); }
  else if (kind === '#door') { g.fillStyle = '#5b3a26'; g.fillRect(10, 8, 108, 120); g.fillStyle = '#4a2f1f'; g.fillRect(24, 22, 34, 40); g.fillRect(70, 22, 34, 40); g.fillRect(24, 74, 34, 44); g.fillRect(70, 74, 34, 44); g.fillStyle = '#c9b178'; g.fillRect(104, 66, 6, 10); }
  else for (let y = 0; y < 128; y += 16) { g.fillStyle = '#616a72'; g.fillRect(0, y, 128, 3); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y + 3, 128, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Листва: слева ветка с листьями, справа хвоя, в углу кора. */
function foliage(): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 256;
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 112, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, l = 18 + r() * 20;
    g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `hsl(${78 + r() * 26} ${22 + r() * 14}% ${l}%)`;
    g.beginPath(); g.ellipse(0, 0, 9 + r() * 5, 5 + r() * 3, 0, 0, 6.3); g.fill(); g.restore();
  }
  for (let i = 0; i < 900; i++) {
    const y = r() * 250, w = 14 + (y / 250) * 104, x = 384 + (r() - 0.5) * 2 * w;
    g.strokeStyle = `hsl(${128 + r() * 22} ${26 + r() * 14}% ${12 + r() * 17}%)`; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (x > 384 ? 1 : -1) * (6 + r() * 12), y + 10 + r() * 14); g.stroke();
  }
  for (let y = 236; y < 256; y++) for (let x = 0; x < 20; x++) { const k = 48 + r() * 34; g.fillStyle = `rgb(${k * 1.18},${k},${k * 0.82})`; g.fillRect(x, y, 1, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Дерево высотой 1: ствол и карточки листвы. Нормали смотрят из центра кроны, поэтому свет ложится объёмно. */
function treeGeometry(pine: boolean, cards: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], up = pine ? 0.92 : 0.6;
  for (let i = 0; i <= 6; i++) for (const [y, w] of [[0, 0.026], [up, 0.008]]) { const a = (i / 6) * Math.PI * 2; pos.push(Math.cos(a) * w, y, Math.sin(a) * w); nor.push(Math.cos(a), 0, Math.sin(a)); uv.push(0.004 + (i % 2) * 0.03, 0.01 + y * 0.05); }
  for (let i = 0; i < 6; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, m = new THREE.Matrix4(), e = new THREE.Euler(), p = new THREE.Vector3(), c = new THREE.Vector3();
  for (let k = 0; k < cards; k++) {
    let size: number;
    if (pine) { const t = (k + 0.5) / cards, a = k * 2.4; size = 0.26 * (1 - t) + 0.05; c.set(Math.cos(a) * size * 0.42, 0.14 + t * 0.82, Math.sin(a) * size * 0.42); e.set(0.5, Math.PI / 2 - a, 0, 'YXZ'); }
    else { const a = r() * 6.28, b = Math.acos(2 * r() - 1), d = 0.25 * Math.cbrt(0.25 + r() * 0.75); size = 0.15 * Math.sqrt(60 / cards) * (0.8 + r() * 0.4); c.set(Math.cos(a) * Math.sin(b) * d, 0.68 + Math.cos(b) * d * 1.05, Math.sin(a) * Math.sin(b) * d); e.set(r() * 6, r() * 6, r() * 6); }
    m.makeRotationFromEuler(e);
    const base = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.set(x * size, y * size, 0).applyMatrix4(m).add(c); pos.push(p.x, p.y, p.z);
      const n = p.clone().sub(new THREE.Vector3(0, pine ? c.y - 0.1 : 0.6, 0)).normalize(); nor.push(n.x, n.y, n.z);
      uv.push(pine ? 0.5 + (x + 1) / 4 : (x + 1) / 4, pine ? (y + 1) / 2 : 0.1 + (y + 1) * 0.45);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

function paint(g: THREE.BufferGeometry, hex: string) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const rod = (r0: number, r1: number, h: number, x: number, y: number, z: number, hex: string) => paint(new THREE.CylinderGeometry(r1, r0, h, 8).translate(x, y + h / 2, z), hex);
const merge = (l: THREE.BufferGeometry[]) => { const m = mergeGeometries(l); l.forEach((g) => g.dispose()); return m; };

/** Мягкое пятно света: фонари и фары ночью, без настоящих источников. */
export function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 128;
  const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.42)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Много одинаковых предметов, разложенных по клеткам карты: рисуются только клетки, которые видно. */
class Field {
  readonly parts: THREE.InstancedMesh[] = []; private at: [THREE.InstancedMesh, number][] = [];
  constructor(g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], cast: boolean, readonly range: number) {
    const cells = new Map<string, number[]>(), size = 192;
    list.forEach((k, i) => { const key = `${Math.floor(k.elements[12] / size)},${Math.floor(k.elements[14] / size)}`, c = cells.get(key); if (c) c.push(i); else cells.set(key, [i]); });
    for (const ids of cells.values()) { const p = new THREE.InstancedMesh(g, m, ids.length); ids.forEach((id, k) => { p.setMatrixAt(k, list[id]); this.at[id] = [p, k]; }); p.castShadow = cast; p.receiveShadow = true; p.matrixAutoUpdate = false; p.computeBoundingSphere(); this.parts.push(p); }
  }
  setMatrixAt(i: number, k: THREE.Matrix4) { const [p, n] = this.at[i]; p.setMatrixAt(n, k); p.instanceMatrix.needsUpdate = true; }
  setColorAt(i: number, c: THREE.Color) { const [p, n] = this.at[i]; p.setColorAt(n, c); p.instanceColor!.needsUpdate = true; }
  see(cam: THREE.Vector3, k: number) { for (const p of this.parts) { const s = p.boundingSphere!; p.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) < this.range * k + s.radius; } }
}

export class CityMesh {
  readonly root = new THREE.Group();
  private trees: { m: THREE.Matrix4; x: number; z: number; pine: boolean }[] = [];
  private near: THREE.InstancedMesh[] = []; private far: THREE.InstancedMesh[] = []; private tiny: THREE.InstancedMesh[] = [];
  private bulbs!: Field; private pools!: Field; private fields: Field[] = []; private zones: { mesh: THREE.Mesh; x: number; z: number; r: number }[] = []; private rotors: THREE.Object3D[] = []; private heads!: THREE.MeshStandardMaterial;
  private wait = 0; private phase = 9; private posts: Field[] = []; private signals: Field[] = [];
  /** геометрия столбов: ею же рисуем сбитые */
  readonly pole: THREE.BufferGeometry; readonly signal: THREE.BufferGeometry; readonly iron: THREE.Material;
  private trash: { dispose: () => void }[] = [];

  constructor(private city: City, s: Surfaces, private q: Preset) {
    this.iron = q.pbr ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    this.pole = merge([rod(0.1, 0.055, 7, 0, 0, 0, '#454b52'), rod(0.16, 0.12, 0.7, 0, 0, 0, '#3a3f45'), box(0.07, 0.07, 1.9, 0, 6.95, 0.9, '#454b52'), box(0.26, 0.1, 0.75, 0, 6.98, 1.9, '#363b41')]);
    this.signal = merge([rod(0.08, 0.06, 5, 0, 0, 0, '#3f454c'), box(0.36, 1.05, 0.26, 0, 4.1, 0.16, '#23272c'), ...[4.42, 4.1, 3.78].map((y) => box(0.26, 0.03, 0.16, 0, y + 0.13, 0.36, '#23272c'))]);
    this.ground(s);
    const zones = new Map<number, Quads>();
    city.buildings.forEach((b, i) => { const k = Math.floor((b.x + LAND) / PITCH) * 100 + Math.floor((b.z + LAND) / PITCH), z = zones.get(k) ?? new Quads(); zones.set(k, z); house(z, b, i); });
    for (const z of zones.values()) this.solid(z.build(), s.material, true);
    this.land(s); this.lake(); this.landmarks(); this.signs(); this.furniture(); this.forest();
  }
  private solid(g: THREE.BufferGeometry | null, m: THREE.Material, cast: boolean) {
    if (!g) return;
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    this.root.add(mesh); this.trash.push(g);
    g.computeBoundingSphere(); const o = g.boundingSphere!; this.zones.push({ mesh, x: o.center.x, z: o.center.z, r: o.radius });
  }

  private ground(s: Surfaces) {
    const E = HALF + ROAD, base = new Map<string, Quads>(), over = new Map<string, Quads>(), big = PITCH * 3;
    const at = (m: Map<string, Quads>, x: number, z: number) => { const k = `${Math.floor((x + E) / big)},${Math.floor((z + E) / big)}`, q = m.get(k) ?? new Quads(); m.set(k, q); return q; };
    for (let x = -E; x < E; x += 61) for (let z = -E; z < E; z += 61) at(base, x + 1, z + 1).flat(x, z, x + 61, z + 61, 0, T.Asphalt);
    for (const b of this.city.blocks) {
      const g = at(base, b.x0, b.z0); g.flat(b.x0, b.z0, b.x1, b.z1, KERB, T.Paving); g.walls(b.x0, b.z0, b.x1, b.z1, 0, KERB, T.Concrete, 0, 0, 1.5);
      if (b.ground !== T.Paving) at(over, b.x0, b.z0).flat(b.x0 + 4, b.z0 + 4, b.x1 - 4, b.z1 - 4, KERB + 0.006, b.ground);
    }
    for (const f of this.city.flats) at(over, f.x, f.z).flat(f.x - f.w / 2, f.z - f.d / 2, f.x + f.w / 2, f.z + f.d / 2, f.y, f.t);
    const mark = (x: number, z: number, w: number, d: number) => at(over, x, z).flat(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0.012, T.Paint);
    for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) for (const d of [0, 1]) if (canDrive(i, j, d)) {
      const at = (along: number, across: number, len: number, wid: number) => mark(line(i) + DX[d] * along + DZ[d] * across, line(j) + DZ[d] * along + DX[d] * across, d ? wid : len, d ? len : wid);
      for (const o of [-0.14, 0.14]) at(PITCH / 2, o, PITCH - 2 * ROAD - 8, 0.12);
      for (const o of [-3.8, 3.8]) for (let a = ROAD + 7; a < PITCH - ROAD - 6; a += 6) at(a, o, 3, 0.12);
      // Зебры и стоп-линии.
      for (const a of [ROAD + 1.7, PITCH - ROAD - 1.7]) for (let o = -7; o <= 7; o += 1) at(a, o, 2.6, 0.5);
      at(PITCH - ROAD - 3.7, d ? -4 : 4, 0.35, 7.4); at(ROAD + 3.7, d ? 4 : -4, 0.35, 7.4);
    }
    for (const g of base.values()) this.solid(g.build(), s.material, false); for (const g of over.values()) this.solid(g.build(), s.decal, false);
  }

  /** Холмы вокруг города, трасса по ним и дальняя гряда до горизонта. */
  private land(s: Surfaces) {
    const c = this.city, H = (x: number, z: number) => c.land(x, z), E = HALF + ROAD;
    const patch = (x0: number, z0: number, n: number, step: number, h: (x: number, z: number) => number, skip: (x: number, z: number) => boolean) => {
      const pos: number[] = [], nor: number[] = [], tile: number[] = [], aux: number[] = [], idx: number[] = [], W = n + 1, v = new THREE.Vector3();
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const x = x0 + i * step, z = z0 + j * step, y = h(x, z), e = step * 0.75; v.set(h(x - e, z) - h(x + e, z), e * 2, h(x, z - e) - h(x, z + e)).normalize();
        // На кручах темнее и суше, в ложбинах зеленее.
        pos.push(x, y, z); nor.push(v.x, v.y, v.z); tile.push(x / 16, -z / 16); aux.push(T.Steppe, 0.86 + v.y * 0.2 - Math.min(0.3, Math.max(0, y - 40) * 0.003), 0);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (skip(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step)) continue; const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
      if (!idx.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('tile', new THREE.Float32BufferAttribute(tile, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 3)); g.setIndex(idx);
      this.solid(g, s.material, false);
    };
    // Под полотном трассы земля чуть ниже, чтобы не просвечивала.
    const bed = (x: number, z: number) => H(x, z) - (toWay(x, z) < WAY + 8 ? 0.16 : 0.02), n = 32, size = n * CELL;
    for (let x = -LAND; x < LAND; x += size) for (let z = -LAND; z < LAND; z += size) patch(x, z, n, CELL, bed, (a, b) => Math.abs(a) < E - 6 && Math.abs(b) < E - 6);
    for (const [x, z] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) patch(x * LAND * 2 - LAND, z * LAND * 2 - LAND, 32, 64, (a, b) => { const inX = Math.abs(a) <= LAND, inZ = Math.abs(b) <= LAND; return inX && inZ ? H(a, b) : steppe(a, b) - 1.5; }, () => false);
    // Полотно трассы: лента, которая повторяет рельеф.
    const ribbon = (pt: (t: number) => [number, number], len: number) => {
      const q = new Quads(), paint = new Quads(), step = 4, N = Math.round(len / step), cut: V[][] = [], line2 = (o: number, w: number, i: number) => { const a = pt(i / N), b = pt((i + 1) / N), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), px = -dz / l, pz = dx / l, y = (x: number, z: number) => H(x, z) + 0.035; const P = (p: [number, number], k: number): V => [p[0] + px * k, y(p[0] + px * k, p[1] + pz * k), p[1] + pz * k]; paint.quad([P(a, o - w), P(a, o + w), P(b, o + w), P(b, o - w)], [0, 1, 0], [[0, 0], [0, 0.1], [1, 0.1], [1, 0]], T.Paint); };
      for (let i = 0; i <= N; i++) { const a = pt(i / N), b = pt((i + 0.5) / N), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, row: V[] = []; for (const k of [-WAY - 1.4, -WAY, -WAY / 2, 0, WAY / 2, WAY, WAY + 1.4]) { const x = a[0] - (dz / l) * k, z = a[1] + (dx / l) * k; row.push([x, H(x, z) + (Math.abs(k) > WAY ? -0.14 : 0.012), z]); } cut.push(row); }
      for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) { const a = cut[i], b = cut[i + 1], t = k === 0 || k === 5 ? T.Soil : T.Asphalt, u0 = (i * step) / 9, u1 = ((i + 1) * step) / 9, w = (WAY / 2) / 9; q.quad([a[k], a[k + 1], b[k + 1], b[k]], [0, 1, 0], [[u0, k * w], [u0, (k + 1) * w], [u1, (k + 1) * w], [u1, k * w]], t); }
      for (let i = 0; i < N; i++) { line2(WAY - 0.35, 0.07, i); line2(-WAY + 0.35, 0.07, i); if (i % 3 === 0) line2(0, 0.07, i); }
      for (const [m, mat] of [[q, s.material], [paint, s.decal]] as [Quads, THREE.Material][]) this.solid(m.build(), mat, false);
    };
    for (let k = 0; k < 12; k++) ribbon((t) => { const a = ((k + t) / 12) * Math.PI * 2; return [Math.cos(a) * RING, Math.sin(a) * RING]; }, (Math.PI * 2 * RING) / 12);
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ribbon((t) => { const d = E - 1 + t * (RING - E - 4); return [x * d, z * d]; }, RING - E - 4);
    // Столбики вдоль трассы.
    const pegs: { x: number; y: number; z: number; yaw: number }[] = []; for (let i = 0; i < 270; i++) for (const o of [-1, 1]) { const a = (i / 270) * Math.PI * 2, d = RING + o * (WAY + 1.2), x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.min(Math.abs(x), Math.abs(z)) > 9) pegs.push({ x, y: H(x, z) - 0.05, z, yaw: -a }); }
    this.put(merge([box(0.1, 0.95, 0.14, 0, 0.47, 0, '#d9dad6'), box(0.105, 0.16, 0.145, 0, 0.78, 0, '#1a1c1f'), box(0.115, 0.1, 0.06, 0, 0.78, 0, '#c8321f')]), this.iron, pegs, false, 260);
  }

  private lake() {
    const m = this.q.pbr ? new THREE.MeshStandardMaterial({ color: '#16323a', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.9 }) : new THREE.MeshLambertMaterial({ color: '#2c4f5c', transparent: true, opacity: 0.88 });
    m.onBeforeCompile = (x) => {
      x.uniforms.time = shared.time;
      x.vertexShader = x.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
      x.fragmentShader = x.fragmentShader.replace('#include <common>', '#include <common>\nuniform float time; varying vec3 vP;').replace('#include <normal_fragment_maps>', `vec2 w = vP.xz; vec2 s = vec2(0.); float a = .02 * smoothstep(400., 20., length(vViewPosition)) + .004; for (int i = 0; i < 5; i++) { float f = float(i), k = .35 * pow(1.9, f); vec2 d = vec2(cos(f * 2.1 + .4), sin(f * 2.1 + .4)); s += d * cos(dot(w, d) * k + time * (.7 + f * .5)) * a; a *= .8; } normal = normalize(normal + mat3(viewMatrix) * vec3(s.x, 0., s.y));`);
    };
    const o = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 6, 64).rotateX(-Math.PI / 2), m); o.position.set(LAKE.x, LAKE.y, LAKE.z); o.receiveShadow = true; this.root.add(o); this.trash.push(o.geometry, m);
  }

  /** Приметные постройки: шар музея, монумент, краны, ветряки, поезд, самолёты. */
  private landmarks() {
    const made = new Map<LandmarkKind, THREE.BufferGeometry>(), bar = (a: V, b: V, r0: number, hex: string, r1 = r0) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); const m = A.add(B).multiplyScalar(0.5); return paint(g.translate(m.x, m.y, m.z), hex); };
    const make = (k: LandmarkKind): THREE.BufferGeometry => {
      if (k === 'monument') {
        // Дерево из белых рёбер, на вершине золотой шар.
        const l: THREE.BufferGeometry[] = [rod(2.6, 2.1, 58, 0, 0, 0, '#dfe3e4')], N = 16, R = (y: number) => 7.5 * (1 - y / 62) ** 1.6 + 2.9 + Math.max(0, y - 44) ** 1.7 * 0.052;
        for (let i = 0; i < N; i++) for (let j = 0; j < 12; j++) for (const s of [-1, 1]) { const y0 = j * 5, y1 = y0 + 5, a0 = (i / N) * 6.283 + s * j * 0.12, a1 = a0 + s * 0.12; l.push(bar([Math.cos(a0) * R(y0), y0, Math.sin(a0) * R(y0)], [Math.cos(a1) * R(y1), y1, Math.sin(a1) * R(y1)], 0.17, '#eef0ef')); }
        l.push(paint(new THREE.TorusGeometry(R(60), 0.4, 6, 40).rotateX(Math.PI / 2).translate(0, 60, 0), '#eef0ef')); return merge(l);
      }
      if (k === 'crane') {
        const l: THREE.BufferGeometry[] = [], Y = '#d99a16', h = 46; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) l.push(bar([x, 0, z], [x, h, z], 0.12, Y)); for (let y = 0; y < h; y += 2.3) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) l.push(bar([a[0], y, a[1]], [b[0], y + 2.3, b[1]], 0.05, Y));
        for (const x of [-0.8, 0.8]) l.push(bar([x, h, -14], [x, h, 38], 0.1, Y)); l.push(bar([0, h + 1.5, -2], [0, h + 1.5, 38], 0.1, Y), bar([0, h + 7, 0], [0, h + 1.5, 30], 0.05, Y), bar([0, h + 7, 0], [0, h, -13], 0.05, Y), bar([0, h, 0], [0, h + 7, 0], 0.2, Y)); for (let z = -2; z < 38; z += 2) { l.push(bar([-0.8, h, z], [0, h + 1.5, z + 1], 0.045, Y), bar([0.8, h, z], [0, h + 1.5, z + 1], 0.045, Y)); }
        l.push(box(2.2, 3, 3, 0, h - 1.6, -12.5, '#8d9196'), box(1.5, 1.9, 1.7, 1.6, h - 1.2, 1.4, '#e8e6df'), bar([0, h, 24], [0, h - 22, 24], 0.03, '#333'), box(1.6, 0.4, 1.6, 0, h - 22, 24, '#5c4636')); return merge(l);
      }
      if (k === 'spire') return merge([paint(new THREE.ConeGeometry(5.4, 13, 8).rotateY(Math.PI / 8).translate(0, 6.5, 0), '#3b2a6b'), rod(0.09, 0.05, 3, 0, 12.8, 0, '#d6b24a'), paint(new THREE.OctahedronGeometry(0.6).translate(0, 16, 0), '#9fd8ff')]);
      if (k === 'portal') return merge([paint(new THREE.TorusGeometry(2.9, 0.42, 12, 44).translate(0, 3, 0), '#6d6488'), box(8, 0.5, 3, 0, 0.1, 0, '#575070'), ...[-1, 1].flatMap((s) => [paint(new THREE.ConeGeometry(0.4, 1.9, 6).translate(s * 3.7, 1.2, 0.6), '#7fdcff'), paint(new THREE.ConeGeometry(0.26, 1.2, 6).rotateZ(-s * 0.35).translate(s * 4.2, 0.8, 0.9), '#c07bff')])]);
      if (k === 'turbine') return merge([rod(1.9, 1.1, 78, 0, 0, 0, '#e4e7e8'), box(3, 3, 9, 0, 79, 1.2, '#dde1e3')]);
      if (k === 'train') { const l: THREE.BufferGeometry[] = []; for (const x of [-4.6, 0]) for (const o of [-0.76, 0.76]) l.push(box(0.09, 0.16, 82, x + o, 0.12, 0, '#6b6259')); for (let z = -40; z <= 40; z += 0.8) l.push(box(7, 0.08, 0.26, -2.3, 0.03, z, '#4b4036')); for (let i = 0; i < 3; i++) { const z = -24.6 + i * 24.6; l.push(box(2.9, 2.7, 23.8, 0, 2.55, z, i % 2 ? '#2c7fa8' : '#2c7fa8'), box(2.94, 0.75, 22.6, 0, 3.0, z, '#11171b'), box(2.96, 0.2, 23.8, 0, 1.9, z, '#e6c33c'), box(2.5, 0.35, 23.4, 0, 4.05, z, '#8d979c'), box(2.3, 0.7, 20, 0, 0.85, z, '#23262a')); for (const w of [-8.6, -6.4, 6.4, 8.6]) for (const o of [-0.76, 0.76]) l.push(paint(new THREE.CylinderGeometry(0.46, 0.46, 0.13, 14).rotateZ(Math.PI / 2).translate(o, 0.62, z + w), '#3b3d40')); for (const d of [-7.6, 7.6]) l.push(box(3.0, 2.05, 1.3, 0, 2.45, z + d, '#d9dcdd')); } return merge(l); }
      if (k === 'plane') { const W = '#eceeee', l = [paint(new THREE.CapsuleGeometry(0.75, 5.2, 6, 16).rotateX(Math.PI / 2).scale(1, 1.1, 1).translate(0, 1.7, 0), W), box(11, 0.14, 1.5, 0, 2.55, 0.5, W), box(11.02, 0.06, 0.5, 0, 2.6, -0.1, '#1f6fae'), box(3.8, 0.1, 0.9, 0, 1.95, -3.7, W), box(0.12, 1.5, 1.1, 0, 2.9, -3.8, '#1f6fae'), box(1.3, 0.6, 1.4, 0, 2.2, 1.6, '#11171b'), box(1.53, 0.12, 6, 0, 1.6, 0, '#1f6fae'), box(0.09, 1.9, 0.12, 0, 1.7, 3.55, '#222'), paint(new THREE.SphereGeometry(0.24, 10, 8).translate(0, 1.7, 3.45), '#b7bbbd')]; for (const [x, z] of [[-1, 0], [1, 0], [0, 2.6]]) l.push(paint(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 12).rotateZ(Math.PI / 2).translate(x, 0.28, z), '#17181a'), bar([x, 0.3, z], [x * 0.5, 1.1, z], 0.05, '#8a8f93')); return merge(l); }
      // Шар: решётка поверх стекла.
      const l: THREE.BufferGeometry[] = [], e = new THREE.IcosahedronGeometry(25.2, 4).attributes.position, seen = new Set<string>(); for (let i = 0; i < e.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p: V = [e.getX(i + a), e.getY(i + a), e.getZ(i + a)], q: V = [e.getX(i + b), e.getY(i + b), e.getZ(i + b)], key = [p, q].map((v) => v.map((n) => n.toFixed(1)).join()).sort().join('|'); if (seen.has(key)) continue; seen.add(key); const g = bar(p, q, 0.09, '#cfd5d8'); l.push(g); } return merge(l).translate(0, 26, 0);
    };
    const ball = (r: number, y: number, m: THREE.Material, at: { x: number; y: number; z: number }) => { const g = new THREE.SphereGeometry(r, 48, 32), o = new THREE.Mesh(g, m); o.position.set(at.x, at.y + y, at.z); o.castShadow = o.receiveShadow = true; this.root.add(o); this.trash.push(g, m); };
    for (const L of this.city.landmarks) {
      const g = made.get(L.kind) ?? make(L.kind); if (!made.has(L.kind)) { made.set(L.kind, g); this.trash.push(g); }
      const o = new THREE.Mesh(g, this.iron); o.position.set(L.x, L.y, L.z); o.rotation.y = L.yaw; o.castShadow = o.receiveShadow = true; this.root.add(o);
      if (L.kind === 'monument') ball(9.2, 62, this.q.pbr ? new THREE.MeshStandardMaterial({ color: '#e0a72c', roughness: 0.16, metalness: 1 }) : new THREE.MeshLambertMaterial({ color: '#e0b04a' }), L);
      if (L.kind === 'globe') { const m = this.q.pbr ? new THREE.MeshPhysicalMaterial({ color: '#15303f', roughness: 0.06, metalness: 0.75, clearcoat: 1, emissive: '#2f9fd0', emissiveIntensity: 0 }) : new THREE.MeshLambertMaterial({ color: '#2a4d62', emissive: '#2f9fd0', emissiveIntensity: 0 }); this.glows.push(m); ball(25, 26, m, L); }
      if (L.kind === 'portal') { const g = new THREE.CircleGeometry(2.7, 48), m = swirl(), v = new THREE.Mesh(g, m); v.position.y = 3; o.add(v); this.trash.push(g, m); }
      if (L.kind === 'turbine') { const b = new THREE.Group(), blade = merge([paint(new THREE.CylinderGeometry(0.25, 1.1, 34, 6).scale(1, 1, 0.24).translate(0, 18, 0), '#eceeef')]); this.trash.push(blade); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(blade, this.iron); m.rotation.z = (i / 3) * Math.PI * 2; m.castShadow = true; b.add(m); } b.position.set(0, 79, 6.2); o.add(b); this.rotors.push(b); }
    }
  }
  private glows: (THREE.MeshPhysicalMaterial | THREE.MeshLambertMaterial)[] = [];

  private signs() {
    const g = new THREE.PlaneGeometry(1, 1), cache = new Map<string, THREE.Material>();
    this.trash.push(g);
    for (const s of this.city.signs) {
      if (s.logo) {
        // Логотип без подложки, белым по тёмному стеклу. Ночью светится.
        const map = new THREE.TextureLoader().load('/aitu-logo.png'), m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        map.anisotropy = 8;
        m.onBeforeCompile = (x) => { x.fragmentShader = x.fragmentShader.replace('#include <map_fragment>', 'diffuseColor = vec4(vec3(.92), texture2D(map, vMapUv).a);'); };
        const l = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.w * (315 / 600)), m);
        l.position.set(s.x, s.y, s.z); this.root.add(l); this.trash.push(map, m);
        continue;
      }
      const key = s.text + (s.bg ?? ''), small = s.text.startsWith('#');
      let m = cache.get(key);
      if (!m) {
        const map = small ? front(s.text) : sign(s.text, s.bg);
        m = this.q.pbr ? new THREE.MeshStandardMaterial({ map, transparent: !small && !s.bg, roughness: small ? 0.4 : 0.5, emissiveMap: small ? null : map, emissive: small ? '#000' : '#fff', emissiveIntensity: small ? 0 : 0.25, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) : new THREE.MeshLambertMaterial({ map, transparent: !small && !s.bg, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        cache.set(key, m); this.trash.push(map, m);
      }
      const o = new THREE.Mesh(g, m), h = s.text === '#door' ? 2.1 : s.text === '#window' ? 1.3 : s.text === '#gate' ? 4 : s.w * 0.156;
      o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw; o.scale.set(s.w, h, 1); o.updateMatrix(); o.matrixAutoUpdate = false;
      this.root.add(o);
    }
  }

  private put(g: THREE.BufferGeometry, m: THREE.Material, list: { x: number; y?: number; z: number; yaw: number; s?: V }[], cast = true, range = 330) {
    const o = new THREE.Object3D(), f = new Field(g, m, list.map((p) => { o.position.set(p.x, p.y ?? KERB, p.z); o.rotation.set(0, p.yaw, 0); o.scale.set(...(p.s ?? [1, 1, 1])); o.updateMatrix(); return o.matrix.clone(); }), cast, range);
    this.root.add(...f.parts); this.fields.push(f); this.trash.push(g, m, ...f.parts);
    return f;
  }

  private furniture() {
    const c = this.city, mat = (o: THREE.MeshStandardMaterialParameters) => (this.q.pbr ? new THREE.MeshStandardMaterial(o) : new THREE.MeshLambertMaterial({ vertexColors: !!o.vertexColors, color: o.color ?? '#fff', emissive: o.emissive ?? '#000' }));
    const iron = this.iron;
    this.posts.push(this.put(this.pole, iron, c.lamps));
    this.heads = mat({ color: '#fff3dc', emissive: '#ffd9a0', roughness: 0.4 }) as THREE.MeshStandardMaterial;
    this.posts.push(this.put(new THREE.BoxGeometry(0.2, 0.04, 0.6).translate(0, 6.92, 1.9), this.heads, c.lamps, false));
    const glow = new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ffcf94', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 });
    this.pools = this.put(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(0, 0.05, 1.9), glow, c.lamps, false, 200);
    for (const p of this.pools.parts) p.receiveShadow = false; this.posts.push(this.pools);
    // Светофор: стойка и три лампы, цвет ламп меняется по общему времени.
    this.signals.push(this.put(this.signal, iron, c.lights));
    this.bulbs = this.put(new THREE.CircleGeometry(0.105, 14).translate(0, 0, 0.3), new THREE.MeshBasicMaterial({ toneMapped: false }), c.lights.flatMap((l) => [4.42, 4.1, 3.78].map((y) => ({ x: l.x, y: y + KERB, z: l.z, yaw: l.yaw }))), false, 220);
    this.put(merge([...[-0.16, 0, 0.16].map((z) => box(1.9, 0.05, 0.13, 0, 0.46, z, '#8a5a34')), ...[0.68, 0.84].map((y) => box(1.9, 0.12, 0.04, 0, y, -0.25, '#8a5a34')), ...[-0.8, 0.8].flatMap((x) => [box(0.06, 0.46, 0.46, x, 0.23, 0, '#2d333d'), box(0.05, 0.5, 0.05, x, 0.7, -0.28, '#2d333d')])]), iron, c.benches, true, 150);
    // Контейнеры и прилавки.
    const hues = ['#8e3b2c', '#2e5f86', '#4a6b4a', '#b0802c', '#6d7278'], ribs = [box(1, 1, 1, 0, 0.5, 0, '#ffffff'), ...Array.from({ length: 14 }, (_, i) => box(0.028, 0.86, 1.02, -0.46 + i * 0.0708, 0.5, 0, '#d8d8d8'))];
    const boxes = this.put(merge(ribs), mat({ vertexColors: true, roughness: 0.6, metalness: 0.3 }), c.crates.map((k) => ({ x: k.x, y: k.y + (Math.max(Math.abs(k.x), Math.abs(k.z)) > 500 ? 0 : 0.1), z: k.z, yaw: 0, s: [k.w, k.h, k.d] as V })), true, 500);
    c.crates.forEach((k, i) => boxes.setColorAt(i, new THREE.Color(k.h < 2 ? '#a98f6b' : hues[k.hue])));
    const wire = c.fences.flatMap((f) => { const len = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), n = Math.max(1, Math.round(len / 2.6)); return Array.from({ length: n }, (_, i) => ({ x: f.x0 + ((f.x1 - f.x0) * (i + 0.5)) / n, z: f.z0 + ((f.z1 - f.z0) * (i + 0.5)) / n, yaw: Math.abs(f.x1 - f.x0) > 0.1 ? 0 : Math.PI / 2, s: [len / n / 2.6, f.h / 1.6, 1] as V })); });
    this.put(merge([...Array.from({ length: 13 }, (_, i) => box(0.12, 1.5, 0.025, -1.2 + i * 0.2, 0.8, 0, i % 2 ? '#7d6a52' : '#86735a')), box(2.6, 0.07, 0.05, 0, 0.35, -0.03, '#5e5040'), box(2.6, 0.07, 0.05, 0, 1.25, -0.03, '#5e5040'), box(0.09, 1.6, 0.09, -1.3, 0.8, 0, '#5e5040')]), iron, wire);
  }

  private forest() {
    const map = foliage(), o = new THREE.Object3D(), leaf = this.q.pbr ? new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }) : new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide });
    // Нормали кроны общие для обеих сторон карточки, иначе половина листвы чёрная.
    leaf.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); s.uniforms.time = shared.time; s.uniforms.rain = shared.rain; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time, rain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x + instanceMatrix[3].z, sw = smoothstep(.25, 1., position.y) * (.012 + rain * .02); transformed.x += (sin(time * 1.3 + ph) + sin(time * 3.1 + position.y * 9. + ph) * .45) * sw; transformed.z += cos(time * 1.1 + ph * 1.7 + position.x * 6.) * sw * .8;'); };
    this.trash.push(map, leaf);
    for (const t of this.city.trees) { o.position.set(t.x, t.y, t.z); o.rotation.set(0, t.x * 7, 0); o.scale.setScalar(t.pine ? t.h * 1.25 : t.h); o.updateMatrix(); this.trees.push({ m: o.matrix.clone(), x: t.x, z: t.z, pine: t.pine }); }
    for (const pine of [false, true]) for (const [list, cards] of [[this.near, pine ? 90 : 110], [this.far, 26], [this.tiny, 8]] as [THREE.InstancedMesh[], number][]) {
      const m = new THREE.InstancedMesh(treeGeometry(pine, cards), leaf, this.trees.length);
      m.count = 0; m.castShadow = list === this.near; m.receiveShadow = true; m.frustumCulled = false;
      list.push(m); this.root.add(m); this.trash.push(m.geometry, m);
    }
  }

  update(dt: number, cam: THREE.Vector3, now: number) {
    const p = light(now);
    if (p !== this.phase) {
      this.phase = p;
      const c = new THREE.Color();
      this.city.lights.forEach((l, i) => { const go = p === l.axis, wait = p === -1; [!go && !wait ? '#ff2e1f' : '#2b0805', wait ? '#ffb019' : '#2b1d04', go ? '#27ff7d' : '#04240f'].forEach((h, k) => this.bulbs.setColorAt(i * 3 + k, c.set(h))); });
      }
    const t = shared.time.value; this.rotors.forEach((b, i) => { b.rotation.z = t * 0.85 + i; });
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.5;
    const night = shared.night.value;
    (this.pools.parts[0].material as THREE.MeshBasicMaterial).opacity = night * (this.q.lamps ? 0.16 : 0.3); const far = this.q.far, reach = Math.min(1.5, far / 700); for (const f of this.fields) f.see(cam, reach); if (night <= 0.05) for (const p of this.pools.parts) p.visible = false;
    for (const m of this.glows) m.emissiveIntensity = night * 0.5;
    for (const z of this.zones) z.mesh.visible = Math.hypot(z.x - cam.x, z.z - cam.z) < far + z.r + 60;
    this.heads.emissiveIntensity = night * 3.2;
    const n = [0, 0], f = [0, 0], y = [0, 0];
    for (const t of this.trees) { const d = Math.hypot(t.x - cam.x, t.z - cam.z), k = t.pine ? 1 : 0; if (d > this.q.far * 0.62) continue; if (d < this.q.near * 1.8) this.near[k].setMatrixAt(n[k]++, t.m); else if (d < this.q.near * 4.5) this.far[k].setMatrixAt(f[k]++, t.m); else this.tiny[k].setMatrixAt(y[k]++, t.m); }
    for (const k of [0, 1]) { this.near[k].count = n[k]; this.far[k].count = f[k]; this.tiny[k].count = y[k]; this.tiny[k].instanceMatrix.needsUpdate = this.near[k].instanceMatrix.needsUpdate = this.far[k].instanceMatrix.needsUpdate = true; }
  }
  /** Столб сбили: убираем его с места, лежащий рисует Clutter. */
  snap(kind: 'pole' | 'signal', i: number) {
    const gone = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const m of kind === 'pole' ? this.posts : this.signals) m.setMatrixAt(i, gone);
    if (kind === 'signal') for (let k = 0; k < 3; k++) this.bulbs.setMatrixAt(i * 3 + k, gone);
    this.dark.add(kind + i);
  }
  readonly dark = new Set<string>();
  dispose() { this.trash.forEach((t) => t.dispose()); }
}
