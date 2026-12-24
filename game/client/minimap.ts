import { canDrive, DX, DZ, HALF, LAKE, line, LINES, PITCH, RING, ROAD, T, WAY, type City, type PoiKind } from '../city/map';
import { inRoom, SIZE, type Room } from '../city/rooms';
import { COVER, EXIT, REALM } from '../city/realm';

export const ICON: Record<PoiKind, [string, string]> = { spawn: ['К', '#2f7fd0'], hospital: ['+', '#d23b3b'], police: ['П', '#2f55b0'], guns: ['А', '#8d2f2a'], clothes: ['О', '#a25bb8'], cafe: ['Е', '#c27c2c'], dealer: ['М', '#3a9a8d'], repair: ['Р', '#8a8f96'], taxi: ['Т', '#d9a514'], courier: ['Д', '#3f9a4d'], bus: ['Б', '#2f7fd0'], race: ['Г', '#e2582c'], story: ['!', '#e9b90c'], home: ['Ж', '#4caf6a'], biz: ['₸', '#2c8f6d'], portal: ['✦', '#8a4be0'], shop: ['Ш', '#3a8a4a'], uni: ['У', '#0f5aa8'], exit: ['', '#555'], org: ['С', '#1d4f7c'] };
export const SCALE = 1.2, EDGE = 1010;
const px = (v: number) => (v + EDGE) * SCALE;

/** Карта рисуется один раз, дальше только сдвигается. */
export function paintMap(city: City): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = EDGE * 2 * SCALE;
  g.fillStyle = '#5d5b45'; g.fillRect(0, 0, c.width, c.height);
  // Рельеф: светлее склоны на свету, темнее в тени.
  for (let x = -EDGE; x < EDGE; x += 10) for (let z = -EDGE; z < EDGE; z += 10) { if (Math.max(Math.abs(x), Math.abs(z)) < HALF) continue; const k = city.land(x + 10, z + 10) - city.land(x, z); if (Math.abs(k) < 0.05) continue; g.fillStyle = k > 0 ? `rgba(255,250,215,${Math.min(0.3, k * 0.09)})` : `rgba(18,20,8,${Math.min(0.36, -k * 0.11)})`; g.fillRect(px(x), px(z), 10 * SCALE, 10 * SCALE); }
  g.fillStyle = '#3c6a80'; g.beginPath(); g.arc(px(LAKE.x), px(LAKE.z), (LAKE.r - 10) * SCALE, 0, 7); g.fill();
  g.strokeStyle = '#9da3a9'; g.lineWidth = WAY * 2 * SCALE; g.beginPath(); g.arc(px(0), px(0), RING * SCALE, 0, 7); g.moveTo(px(-RING), px(0)); g.lineTo(px(RING), px(0)); g.moveTo(px(0), px(-RING)); g.lineTo(px(0), px(RING)); g.stroke();
  g.fillStyle = '#4c5a39'; for (const t of city.trees) if (Math.max(Math.abs(t.x), Math.abs(t.z)) > HALF) { g.beginPath(); g.arc(px(t.x), px(t.z), 3.4, 0, 7); g.fill(); }
  g.fillStyle = '#9da3a9'; g.fillRect(px(-HALF - ROAD), px(-HALF - ROAD), (HALF + ROAD) * 2 * SCALE, (HALF + ROAD) * 2 * SCALE);
  for (const b of city.blocks) { g.fillStyle = b.ground === T.Grass ? '#47593c' : '#4d545b'; g.fillRect(px(b.x0), px(b.z0), (b.x1 - b.x0) * SCALE, (b.z1 - b.z0) * SCALE); }
  for (const f of city.flats) if (f.w * f.d > 90) { g.fillStyle = f.t === T.Grass ? '#516744' : f.t === T.Asphalt ? '#6c7278' : f.t === T.Court ? '#76503f' : '#5a6168'; g.fillRect(px(f.x - f.w / 2), px(f.z - f.d / 2), f.w * SCALE, f.d * SCALE); }
  for (const b of city.buildings) if (b.h > 2.5) { g.fillStyle = b.h > 30 ? '#2a3037' : '#343b43'; g.fillRect(px(b.x - b.w / 2), px(b.z - b.d / 2), b.w * SCALE, b.d * SCALE); }
  return c;
}

/** Кратчайший путь по улицам до цели. */
export function route(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
  const near = (p: { x: number; z: number }) => { let best = 0, far = Infinity; for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) { const d = Math.hypot(line(i) - p.x, line(j) - p.z); if (d < far) { far = d; best = i * LINES + j; } } return best; };
  if (Math.hypot(from.x - to.x, from.z - to.z) < PITCH * 0.7) return [from, to];
  const a = near(from), b = near(to), prev = new Map<number, number>([[a, -1]]), queue = [a];
  while (queue.length && !prev.has(b)) { const n = queue.shift()!, i = Math.floor(n / LINES), j = n % LINES; for (let d = 0; d < 4; d++) if (canDrive(i, j, d)) { const m = (i + DX[d]) * LINES + j + DZ[d]; if (!prev.has(m)) { prev.set(m, n); queue.push(m); } } }
  const path: { x: number; z: number }[] = [];
  for (let n = b; n >= 0; n = prev.get(n) ?? -1) path.unshift({ x: line(Math.floor(n / LINES)), z: line(n % LINES) });
  return [from, ...path, to];
}

/** План помещения. */
export function drawRoom(cv: HTMLCanvasElement, r: Room, me: { x: number; z: number; yaw: number }, blips: Blip[]) {
  const g = cv.getContext('2d')!, W = cv.width, H = cv.height, k = Math.min((W - 24) / r.w, (H - 24) / r.d); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#14181d'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.fillStyle = '#3d454e'; g.fillRect((-r.w / 2) * k, (-r.d / 2) * k, r.w * k, r.d * k);
  g.fillStyle = '#6a737d'; for (const i of r.items) { const [a, b, h] = SIZE[i.k]; if (!h) continue; const t = Math.abs(Math.sin(i.yaw)) > 0.7, w = (t ? b : a) * k, d = (t ? a : b) * k; g.fillRect((i.x - r.x) * k - w / 2, (i.z - r.z) * k - d / 2, w, d); }
  const dot = (x: number, z: number, s: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc((x - r.x) * k, (z - r.z) * k, s, 0, 7); g.fill(); }; dot(r.x, r.z + r.d / 2 - 0.5, 7, '#ffc928'); if (r.desk) dot(r.desk.x, r.desk.z, 6, '#58c4ff'); for (const b of blips) if (inRoom(b.x) && Math.abs(b.z - r.z) < 30) dot(b.x, b.z, b.r, b.color);
  g.translate((me.x - r.x) * k, (me.z - r.z) * k); g.rotate(Math.PI - me.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill();
}
/** Мини-карта арены: круг, укрытия, портал. */
export function drawArena(cv: HTMLCanvasElement, me: { x: number; z: number; yaw: number }, view: number, blips: Blip[]) {
  const g = cv.getContext('2d')!, W = cv.width, H = cv.height, k = (H / 2 - 6) / REALM.r; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#120c24'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.rotate(view + Math.PI);
  const dot = (x: number, z: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc((x - REALM.x) * k, (z - REALM.z) * k, r, 0, 7); g.fill(); };
  dot(REALM.x, REALM.z, REALM.r * k, '#3a3454'); dot(REALM.x, REALM.z, 11 * k, '#4d4672'); for (const c of COVER) dot(c.x, c.z, 4, c.crystal ? '#7fdcff' : '#8f8aa3'); dot(EXIT.x, EXIT.z, 7, '#8a4be0'); for (const b of blips) dot(b.x, b.z, b.r, b.color);
  g.translate((me.x - REALM.x) * k, (me.z - REALM.z) * k); g.rotate(-me.yaw + Math.PI); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill();
}

export interface Blip { x: number; z: number; color: string; r: number; ring?: boolean }
export function drawMini(cv: HTMLCanvasElement, base: HTMLCanvasElement, city: City, me: { x: number; z: number; yaw: number }, view: number, blips: Blip[], path: { x: number; z: number }[], zoom: number) {
  const g = cv.getContext('2d')!, W = cv.width, H = cv.height, k = zoom * SCALE;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#5d5b45'; g.fillRect(0, 0, W, H);
  g.translate(W / 2, H * 0.62); g.rotate(view + Math.PI); g.scale(k, k); g.translate(-px(me.x), -px(me.z));
  g.drawImage(base, 0, 0);
  if (path.length > 1) { g.strokeStyle = '#ffcf3d'; g.lineWidth = 7 / zoom / 1.4; g.lineJoin = g.lineCap = 'round'; g.beginPath(); path.forEach((p, i) => (i ? g.lineTo(px(p.x), px(p.z)) : g.moveTo(px(p.x), px(p.z)))); g.stroke(); }
  // Точки у края карты прижимаются к рамке, значки всегда стоят прямо.
  const cos = Math.cos(view + Math.PI), sin = Math.sin(view + Math.PI);
  const spot = (x: number, z: number, stick: boolean) => { const a = (x - me.x) * SCALE * k, b = (z - me.z) * SCALE * k; let u = W / 2 + a * cos - b * sin, v = H * 0.62 + a * sin + b * cos; const out = u < 12 || v < 12 || u > W - 12 || v > H - 12; if (out && !stick) return null; u = Math.max(12, Math.min(W - 12, u)); v = Math.max(12, Math.min(H - 12, v)); return [u, v]; };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.font = '700 13px "Rubik Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const p of city.pois) { if (p.id === 'depot' || p.id.includes(':')) continue; const s = spot(p.x, p.z, false); if (!s) continue; const [t, c] = ICON[p.kind]; g.fillStyle = c; g.beginPath(); g.arc(s[0], s[1], 10, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(t, s[0], s[1] + 1); }
  for (const b of blips) { const s = spot(b.x, b.z, !!b.ring); if (!s) continue; g.fillStyle = b.color; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(s[0], s[1], b.r, 0, 7); g.fill(); g.stroke(); }
  g.translate(W / 2, H * 0.62); g.rotate(view + Math.PI - me.yaw + Math.PI);
  g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill(); g.stroke();
}
