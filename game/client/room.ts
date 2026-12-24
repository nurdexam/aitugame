import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Item, Room, RoomKind } from '../city/rooms';
import { Person, type Crowd } from './people';
import type { Preset } from './quality';

type G = THREE.BufferGeometry;
const col = (g: G, hex: string): G => { const o = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), a = new Float32Array(o.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); o.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.deleteAttribute('uv'); return o; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => col(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const rod = (r: number, h: number, x: number, y: number, z: number, hex: string, r2 = r, n = 12) => col(new THREE.CylinderGeometry(r2, r, h, n).translate(x, y + h / 2, z), hex);
const DYE = ['#2f4a6d', '#8c2f35', '#d9d4c8', '#3d4a3a', '#1c1e22', '#c08a3e', '#6b7f95', '#a5566f', '#5a4636', '#e3e6e8', '#4c6b5c'], GOODS = ['#c8372d', '#e2b13c', '#3a7d44', '#2a5fa5', '#e9e4d8', '#d9722b', '#7a3b8f', '#4aa5b8'];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Каждый предмет собран из простых деталей, ноль — на полу в середине предмета, лицом к плюс z. */
function furniture(i: Item, kind: RoomKind): G[] {
  const l: G[] = [], wood = kind === 'loft' ? '#6e4a30' : '#8a6544', dark = '#23262a', steel = '#9aa0a6', c = DYE[i.hue % DYE.length];
  switch (i.k) {
    case 'counter': l.push(box(3.2, 0.95, 0.7, 0, 0.475, 0, kind === 'guns' ? '#33302c' : wood), box(3.3, 0.06, 0.84, 0, 0.99, 0, '#d8d4cc'), box(3.2, 0.08, 0.04, 0, 0.06, 0.35, dark), box(0.42, 0.3, 0.05, 0.9, 1.2, -0.08, dark), box(0.1, 0.12, 0.1, 0.9, 1.05, -0.08, dark), box(0.3, 0.05, 0.22, -0.7, 1.05, 0.12, steel)); for (let k = 0; k < 5; k++) l.push(box(0.02, 0.8, 0.01, -1.2 + k * 0.6, 0.52, 0.355, '#15171a')); break;
    case 'rack': l.push(rod(0.02, 1.5, -0.9, 0, 0, steel), rod(0.02, 1.5, 0.9, 0, 0, steel), box(1.84, 0.03, 0.03, 0, 1.5, 0, steel), box(0.05, 0.04, 0.55, -0.9, 0.03, 0, steel), box(0.05, 0.04, 0.55, 0.9, 0.03, 0, steel)); for (let k = 0; k < 15; k++) { const x = -0.8 + k * 0.114, h = 0.72 + rnd() * 0.28, d = DYE[Math.floor(k / 3 + i.hue) % DYE.length]; l.push(col(new THREE.BoxGeometry(0.055, h, 0.44).translate(0, -h / 2, 0).rotateY((rnd() - 0.5) * 0.25).translate(x, 1.4, 0), d), box(0.05, 0.2, 0.62, x, 1.28, 0, d), box(0.01, 0.1, 0.01, x, 1.45, 0, steel)); } break;
    case 'shelf': l.push(box(2.4, 2, 0.04, 0, 1, -0.28, '#cfcac0'), box(0.05, 2, 0.6, -1.18, 1, 0, '#b9b4aa'), box(0.05, 2, 0.6, 1.18, 1, 0, '#b9b4aa')); for (const y of [0.12, 0.6, 1.08, 1.56]) { l.push(box(2.32, 0.04, 0.58, 0, y, 0, '#dcd8cf')); for (let x = -1.05; x < 1.05;) { const w = 0.1 + rnd() * 0.16, h = kind === 'clothes' || kind === 'boutique' ? 0.12 + rnd() * 0.12 : 0.16 + rnd() * 0.22; l.push(kind === 'market' && rnd() < 0.35 ? rod(0.05, h, x + 0.06, y + 0.02, 0.1, GOODS[Math.floor(rnd() * 8)]) : box(w, h, kind === 'uni' ? 0.22 : 0.34, x + w / 2, y + 0.02 + h / 2, 0.05, kind === 'pharmacy' ? ['#e9eef0', '#cfe3ea', '#d9efe0', '#f0d9d9'][Math.floor(rnd() * 4)] : kind === 'clothes' || kind === 'boutique' ? DYE[Math.floor(rnd() * 11)] : GOODS[Math.floor(rnd() * 8)])); x += w + 0.03; } } break;
    case 'mannequin': l.push(rod(0.22, 0.03, 0, 0, 0, steel, 0.22, 20), rod(0.02, 0.9, 0, 0, 0, steel), col(new THREE.CapsuleGeometry(0.17, 0.42, 4, 14).scale(1.15, 1, 0.72).translate(0, 1.22, 0), c), col(new THREE.CapsuleGeometry(0.075, 0.62, 4, 10).translate(-0.1, 0.5, 0), DYE[(i.hue + 3) % 11]), col(new THREE.CapsuleGeometry(0.075, 0.62, 4, 10).translate(0.1, 0.5, 0), DYE[(i.hue + 3) % 11]), ...[-1, 1].map((s) => col(new THREE.CapsuleGeometry(0.05, 0.5, 4, 8).rotateZ(s * 0.18).translate(s * 0.27, 1.15, 0), c)), rod(0.045, 0.12, 0, 1.52, 0, '#e8e2d6'), col(new THREE.SphereGeometry(0.105, 16, 12).scale(0.85, 1.15, 0.95).translate(0, 1.73, 0), '#e8e2d6')); break;
    case 'mirror': l.push(box(1.2, 2.1, 0.05, 0, 1.1, 0, '#c9a75a'), box(1.08, 1.98, 0.02, 0, 1.1, 0.03, '#b9c6cc')); break;
    case 'table': l.push(col(new THREE.CylinderGeometry(0.52, 0.52, 0.04, 28).translate(0, 0.74, 0), wood), rod(0.035, 0.72, 0, 0, 0, dark), rod(0.26, 0.03, 0, 0, 0, dark, 0.26, 20), rod(0.04, 0.09, 0.2, 0.76, 0.1, '#f0ede6', 0.045), rod(0.04, 0.09, -0.18, 0.76, -0.12, '#f0ede6', 0.045)); break;
    case 'chair': l.push(box(0.44, 0.05, 0.44, 0, 0.45, 0, c === '#1c1e22' ? '#444a52' : c), box(0.44, 0.5, 0.04, 0, 0.74, -0.2, c === '#1c1e22' ? '#444a52' : c), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => rod(0.016, 0.45, a * 0.19, 0, b * 0.19, dark))); break;
    case 'sofa': l.push(box(2.3, 0.3, 0.9, 0, 0.27, 0, c), box(2.3, 0.5, 0.22, 0, 0.62, -0.36, c), box(0.2, 0.5, 0.9, -1.05, 0.4, 0, c), box(0.2, 0.5, 0.9, 1.05, 0.4, 0, c), box(0.9, 0.12, 0.62, -0.47, 0.47, 0.08, c), box(0.9, 0.12, 0.62, 0.47, 0.47, 0.08, c), box(0.4, 0.3, 0.1, -0.7, 0.66, -0.16, '#d8c9a4')); break;
    case 'bed': l.push(box(1.8, 0.28, 2.1, 0, 0.18, 0, wood), box(1.72, 0.2, 2, 0, 0.42, 0, '#ece8df'), box(1.76, 0.1, 1.35, 0, 0.53, 0.33, c), box(1.8, 0.95, 0.08, 0, 0.5, -1.06, wood), box(0.66, 0.13, 0.4, -0.42, 0.57, -0.72, '#ffffff'), box(0.66, 0.13, 0.4, 0.42, 0.57, -0.72, '#ffffff')); break;
    case 'fridge': l.push(box(1.9, 2.1, 0.08, 0, 1.05, -0.36, '#dfe4e6'), box(0.06, 2.1, 0.8, -0.92, 1.05, 0, '#c4cbce'), box(0.06, 2.1, 0.8, 0.92, 1.05, 0, '#c4cbce'), box(1.9, 0.2, 0.8, 0, 2, 0, '#2a5fa5'), box(1.9, 0.18, 0.8, 0, 0.09, 0, dark)); for (const y of [0.24, 0.68, 1.12, 1.52]) { l.push(box(1.78, 0.02, 0.6, 0, y, -0.02, '#eef2f3')); for (let x = -0.8; x < 0.85; x += 0.115) l.push(rod(0.042, 0.24 + rnd() * 0.05, x, y + 0.01, 0.12, GOODS[Math.floor((x + 1) * 4 + y * 3) % 8])); } break;
    case 'desk': l.push(box(1.6, 0.04, 0.75, 0, 0.74, 0, kind === 'uni' ? '#c9b48f' : wood), box(0.04, 0.72, 0.7, -0.76, 0.36, 0, dark), box(0.04, 0.72, 0.7, 0.76, 0.36, 0, dark), box(0.62, 0.37, 0.03, 0, 1.08, -0.12, dark), box(0.58, 0.33, 0.005, 0, 1.08, i.yaw ? -0.1 : -0.1, '#2f7fd0'), box(0.06, 0.16, 0.06, 0, 0.84, -0.14, dark), box(0.44, 0.02, 0.14, 0, 0.77, 0.16, '#2c3036'), box(0.07, 0.02, 0.11, 0.34, 0.77, 0.16, '#2c3036')); break;
    case 'plant': l.push(rod(0.17, 0.36, 0, 0, 0, '#d8d2c6', 0.22, 18)); for (let k = 0; k < 16; k++) { const a = k * 2.4, t = 0.25 + (k % 5) * 0.12; l.push(col(new THREE.SphereGeometry(0.26, 6, 4).scale(0.24, 1, 0.05).translate(0, 0.26, 0).rotateX(t * 1.5).rotateY(a).translate(0, 0.4 + (k % 4) * 0.18, 0), k % 3 ? '#3f6b3b' : '#547f45')); } break;
    case 'medbed': l.push(box(0.95, 0.12, 2, 0, 0.62, 0, '#f1f4f5'), box(0.95, 0.08, 1.1, 0, 0.71, 0.4, '#9fc6d8'), box(0.6, 0.1, 0.36, 0, 0.73, -0.76, '#ffffff'), box(0.95, 0.4, 0.04, 0, 0.8, -1.02, steel), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => rod(0.025, 0.6, a * 0.42, 0, b * 0.9, steel)), rod(0.014, 1.8, 0.6, 0, -0.9, steel), box(0.13, 0.22, 0.05, 0.6, 1.68, -0.9, '#dfeef2')); break;
    case 'bars': for (let x = -1.65; x <= 1.7; x += 0.165) l.push(rod(0.018, 2.8, x, 0, 0, '#5d646b')); l.push(box(3.4, 0.07, 0.07, 0, 2.75, 0, '#5d646b'), box(3.4, 0.07, 0.07, 0, 1.2, 0, '#5d646b'), box(3.4, 0.07, 0.07, 0, 0.05, 0, '#5d646b')); break;
    case 'gunwall': l.push(box(3, 2, 0.06, 0, 1.45, -0.1, '#4a3a2b')); for (let k = 0; k < 4; k++) l.push(box(1, 0.07, 0.04, -0.75, 0.85 + k * 0.4, 0, '#1d1f22'), box(0.3, 0.13, 0.05, -1.2, 0.82 + k * 0.4, 0, '#5a4028'), box(0.05, 0.2, 0.04, -0.75, 0.75 + k * 0.4, 0, '#1d1f22'), box(0.26, 0.05, 0.04, 0.4, 0.88 + k * 0.4, 0, '#1d1f22'), box(0.06, 0.13, 0.04, 0.3, 0.8 + k * 0.4, 0, '#2a2a2a'), box(0.26, 0.05, 0.04, 1, 0.88 + k * 0.4, 0, '#33363a'), box(0.06, 0.13, 0.04, 0.9, 0.8 + k * 0.4, 0, '#2a2a2a')); break;
    case 'board': l.push(box(3.6, 1.5, 0.05, 0, 1.75, 0, '#aab0b5'), box(3.5, 1.4, 0.02, 0, 1.75, 0.03, kind === 'cafe' ? '#22302a' : '#f2f5f6')); for (let k = 0; k < 6; k++) l.push(box(0.6 + rnd() * 1.6, 0.04, 0.01, -0.7 + (rnd() - 0.5) * 0.7, 2.25 - k * 0.19, 0.045, kind === 'cafe' ? '#e8e0c8' : ['#2f5fa8', '#b83a34', '#2b2e33'][k % 3])); break;
    case 'tv': l.push(box(1.8, 0.4, 0.4, 0, 0.2, 0, wood), box(1.5, 0.85, 0.05, 0, 0.9, 0, '#0d0f12'), box(0.3, 0.06, 0.2, 0, 0.43, 0, dark)); break;
    case 'wardrobe': l.push(box(1.6, 2.2, 0.62, 0, 1.1, 0, wood), box(0.01, 2.1, 0.01, 0, 1.1, 0.316, '#3a2718'), box(0.03, 0.2, 0.03, -0.08, 1.1, 0.33, steel), box(0.03, 0.2, 0.03, 0.08, 1.1, 0.33, steel)); break;
    case 'server': l.push(box(0.8, 2.1, 0.88, 0, 1.05, 0, '#15181b')); for (let k = 0; k < 12; k++) l.push(box(0.7, 0.12, 0.02, 0, 0.25 + k * 0.15, 0.445, '#22272c'), box(0.03, 0.03, 0.01, -0.28, 0.25 + k * 0.15, 0.458, '#4dff9a'), box(0.03, 0.03, 0.01, -0.22, 0.25 + k * 0.15, 0.458, k % 3 ? '#4dff9a' : '#ffb14d')); break;
    case 'flag': l.push(rod(0.16, 0.05, 0, 0, 0, '#8a7a4a', 0.16, 18), rod(0.018, 2.4, 0, 0, 0, '#c9a75a'), box(0.05, 1.3, 0.6, 0.02, 1.65, 0.28, '#1aa7c4'), col(new THREE.CircleGeometry(0.13, 20).rotateY(Math.PI / 2).translate(0.05, 1.75, 0.28), '#f6c927')); break;
    case 'rug': l.push(box(3.2, 0.012, 2.2, 0, 0.008, 0, c), box(2.9, 0.014, 1.9, 0, 0.009, 0, '#cfc3a6'), box(2.7, 0.016, 1.7, 0, 0.01, 0, c)); break;
    case 'lamp': l.push(rod(0.14, 0.03, 0, 0, 0, dark, 0.14, 18), rod(0.014, 1.4, 0, 0, 0, dark), rod(0.19, 0.28, 0, 1.35, 0, '#ffe7b8', 0.13, 20)); break;
  }
  return l;
}

const LOOK: Record<RoomKind, { floor: 'tile' | 'wood' | 'stone'; tint: string; wall: string; accent: string }> = {
  boutique: { floor: 'stone', tint: '#e2ddd4', wall: '#d9d0c2', accent: '#2b2622' }, clothes: { floor: 'tile', tint: '#c9ccce', wall: '#d6dce0', accent: '#2f6fb0' }, market: { floor: 'tile', tint: '#d7dadb', wall: '#e4e6e2', accent: '#3a8a4a' }, pharmacy: { floor: 'tile', tint: '#e6ecec', wall: '#e6efec', accent: '#2f9a6a' }, cafe: { floor: 'wood', tint: '#a87c52', wall: '#b9a48a', accent: '#4a3226' }, guns: { floor: 'stone', tint: '#7b7a76', wall: '#7f7a70', accent: '#5b2320' },
  clinic: { floor: 'tile', tint: '#dbe6ea', wall: '#e2ecef', accent: '#3b8fb0' }, police: { floor: 'tile', tint: '#b9bfc6', wall: '#c3ccd6', accent: '#1d3f73' }, flat: { floor: 'wood', tint: '#a9855c', wall: '#cfc6b2', accent: '#6a5a44' }, loft: { floor: 'wood', tint: '#7d5a3c', wall: '#cbc7c0', accent: '#33363a' }, office: { floor: 'stone', tint: '#a9b0b6', wall: '#d3d8dc', accent: '#1d4f7c' }, uni: { floor: 'stone', tint: '#c2cad2', wall: '#dde3e8', accent: '#0f5aa8' },
};
function floorMap(kind: 'tile' | 'wood' | 'stone'): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 512;
  if (kind === 'wood') for (let y = 0; y < 8; y++) for (let x = -1; x < 3; x++) { const l = 78 + rnd() * 16; g.fillStyle = `hsl(32 12% ${l}%)`; const ox = x * 256 + (y % 2) * 128; g.fillRect(ox, y * 64, 254, 62); g.strokeStyle = 'rgba(60,35,15,.12)'; for (let k = 0; k < 7; k++) { g.beginPath(); const yy = y * 64 + 5 + rnd() * 52; g.moveTo(ox, yy); g.bezierCurveTo(ox + 80, yy + rnd() * 8 - 4, ox + 170, yy + rnd() * 8 - 4, ox + 254, yy); g.stroke(); } g.fillStyle = 'rgba(30,15,5,.55)'; g.fillRect(ox, y * 64 + 62, 256, 2); g.fillRect(ox + 254, y * 64, 2, 64); }
  else { const n = kind === 'tile' ? 4 : 2, s = 512 / n; for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) { g.fillStyle = `hsl(210 4% ${88 + rnd() * 8}%)`; g.fillRect(x * s, y * s, s, s); if (kind === 'stone') for (let k = 0; k < 10; k++) { g.strokeStyle = `rgba(90,95,105,${0.05 + rnd() * 0.12})`; g.lineWidth = 0.6 + rnd() * 2; g.beginPath(); let a = x * s + rnd() * s, b = y * s; g.moveTo(a, b); for (let q = 0; q < 5; q++) { a = Math.max(x * s, Math.min((x + 1) * s, a + (rnd() - 0.5) * 90)); b += s / 5; g.lineTo(a, b); } g.stroke(); } g.strokeStyle = 'rgba(70,75,80,.55)'; g.lineWidth = 3; g.strokeRect(x * s, y * s, s, s); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function plate(text: string, bg: string): THREE.Texture { const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 160; g.fillStyle = bg; g.fillRect(0, 0, 1024, 160); g.fillStyle = '#fff'; g.font = '700 84px "Rubik Variable", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 84, 960); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

/** Комната, в которой сейчас игрок: собирается при входе, разбирается при выходе. */
export class Interior {
  readonly root = new THREE.Group(); private trash: { dispose: () => void }[] = []; private clerk?: Person;
  constructor(readonly room: Room, crowd: Crowd, q: Preset) {
    const { x, z, w, d, h, kind } = room, L = LOOK[kind], keep = <X extends { dispose: () => void }>(o: X) => { this.trash.push(o); return o; };
    const mat = (o: THREE.MeshStandardMaterialParameters) => keep(q.pbr ? new THREE.MeshStandardMaterial(o) : new THREE.MeshLambertMaterial({ color: o.color ?? '#fff', map: o.map ?? null, vertexColors: !!o.vertexColors, emissive: o.emissive ?? '#000', emissiveIntensity: o.emissiveIntensity ?? 1 }));
    const put = (g: G, m: THREE.Material, cast = false) => { const o = new THREE.Mesh(keep(g), m); o.castShadow = cast; o.receiveShadow = true; this.root.add(o); return o; };
    seed = 11 + room.id.length * 31;
    const map = keep(floorMap(L.floor)), f = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = f.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2.4, uv.getY(i) * d / 2.4); put(f.translate(x, 0, z), mat({ map, color: L.tint, roughness: L.floor === 'wood' ? 0.45 : 0.25 }));
    const wall = mat({ color: L.wall, roughness: 0.9 }), trim = mat({ color: L.accent, roughness: 0.6 }), X = w / 2, Z = d / 2;
    for (const [len, ry, px, pz] of [[w, 0, 0, -Z], [w, Math.PI, 0, Z], [d, Math.PI / 2, -X, 0], [d, -Math.PI / 2, X, 0]]) { put(new THREE.PlaneGeometry(len, h).translate(0, h / 2, 0).rotateY(ry).translate(x + px, 0, z + pz), wall); put(new THREE.BoxGeometry(len, 0.14, 0.04).translate(0, 0.07, 0.02).rotateY(ry).translate(x + px, 0, z + pz), trim); put(new THREE.BoxGeometry(len, 0.1, 0.05).translate(0, h - 0.05, 0.025).rotateY(ry).translate(x + px, 0, z + pz), trim); }
    put(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).translate(x, h, z), mat({ color: '#eceae5', roughness: 0.95 }));
    const lamps = mat({ color: '#ffffff', emissive: '#fff3df', emissiveIntensity: 2.2 }); for (let a = -Math.floor(w / 9); a <= w / 9; a++) for (let b = -Math.floor(d / 9); b <= d / 9; b++) put(new THREE.BoxGeometry(1.6, 0.05, 0.4).translate(x + a * 4.4, h - 0.03, z + b * 4), lamps);
    // Дверь с матовым стеклом и вывеска над стойкой.
    put(mergeGeometries([box(2.3, 2.6, 0.08, 0, 1.3, 0, '#2a2d31'), box(1, 2.3, 0.1, -0.54, 1.2, 0, '#c9dbe2'), box(1, 2.3, 0.1, 0.54, 1.2, 0, '#c9dbe2'), box(0.04, 0.5, 0.16, -0.1, 1.15, 0, '#d0a94a'), box(0.04, 0.5, 0.16, 0.1, 1.15, 0, '#d0a94a')]).translate(x, 0, z + Z - 0.05), mat({ vertexColors: true, roughness: 0.35, emissive: '#20282c', emissiveIntensity: 1 }));
    const sw = Math.min(6, w * 0.42); put(new THREE.PlaneGeometry(sw, sw * 0.156).translate(x, h - 0.65, z - Z + 0.03), mat({ map: keep(plate(room.name, L.accent)), roughness: 0.5 }));
    const parts = room.items.flatMap((i) => { const m = new THREE.Matrix4().makeRotationY(i.yaw).setPosition(i.x, 0, i.z); return furniture(i, kind).map((g) => g.applyMatrix4(m)); });
    put(mergeGeometries(parts), mat({ vertexColors: true, roughness: 0.62, metalness: 0.05 }), true); parts.forEach((g) => g.dispose());
    if (q.pbr) for (const [a, b] of [[-0.28, -0.15], [0.28, 0.2]]) { const l = new THREE.PointLight('#ffe9cc', 26, 16, 1.6); l.position.set(x + a * w, h - 0.6, z + b * d); this.root.add(l); this.trash.push(l); }
    if (room.clerk) { this.clerk = new Person(crowd, room.clerk.skin); this.clerk.root.position.set(room.clerk.x, 0, room.clerk.z); this.root.add(this.clerk.root); }
  }
  update(dt: number, me: { x: number; z: number }) {
    const c = this.clerk, k = this.room.clerk; if (!c || !k) return;
    // Продавец поворачивается к покупателю.
    const a = Math.max(-0.9, Math.min(0.9, Math.atan2(me.x - k.x, me.z - k.z))); c.root.rotation.y += (a - c.root.rotation.y) * Math.min(1, dt * 3);
    c.update({ speed: 0, air: false, mood: 'walk', w: 'fist', yaw: c.root.rotation.y, pitch: 0, emote: '', dt, far: 3 });
  }
  dispose() { this.clerk?.dispose(); this.root.removeFromParent(); this.trash.forEach((t) => t.dispose()); }
}
