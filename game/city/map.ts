import { buildRooms, EXIT_DOOR, INSIDE, inRoom, roomBoxes, type Room } from './rooms';
import { COVER, EXIT, inRealm, REALM, realmGround } from './realm';

/**
 * Карта города. Один и тот же код строит её на сервере и в браузере, поэтому по сети она не ездит.
 * Ось x смотрит на восток, z на юг, y вверх. Единица — метр.
 */
export const PITCH = 96, ROAD = 8, LINES = 11, HALF = 480;
/** Дальше этой границы игрока и машины не пускаем. */
export const BOUND = 1000;
export const KERB = 0.15;

export const T = {
  Asphalt: 0, Paving: 1, Grass: 2, Concrete: 3, Plaster: 4, Brick: 5, Roof: 6, Metal: 7, Wood: 8, Panel: 9, BrickHouse: 10, Tower: 11, Office: 12,
  Shop: 13, Campus: 14, Steppe: 15, Paint: 16, Lamp: 17, Sheet: 18, Court: 19, Granite: 20, Blue: 21, Soil: 22,
} as const;

export interface Box { x0: number; z0: number; x1: number; z1: number; h: number }
export interface Building { x: number; z: number; w: number; d: number; h: number; y: number; wall: number; roof: number; /** витрины на первом этаже */ shop?: boolean; gable?: number; parapet?: boolean; balcony?: boolean; /** ночью окна не горят: на фасаде логотип */ dark?: boolean }
export interface Spot { x: number; z: number; yaw: number; /** только эта машина; show — витрина автосалона */ kind?: string }
export interface Sign { x: number; y: number; z: number; yaw: number; w: number; text: string; bg?: string; logo?: boolean }
export type PoiKind = 'spawn' | 'hospital' | 'police' | 'guns' | 'clothes' | 'cafe' | 'dealer' | 'repair' | 'taxi' | 'courier' | 'bus' | 'race' | 'story' | 'home' | 'biz' | 'portal' | 'org' | 'shop' | 'uni' | 'exit';
export interface Poi { id: string; kind: PoiKind; name: string; x: number; z: number; yaw: number }
export interface Block { x0: number; z0: number; x1: number; z1: number; type: string; ground: number }
export interface Flat { x: number; z: number; w: number; d: number; t: number; y: number }

/** Старый город занимает середину сетки (с третьей улицы по восьмую), вокруг него новые районы. */
const PLAN = [
  ['village', 'village', 'forest', 'tower', 'tower', 'school', 'tower', 'tower', 'park', 'village'],
  ['village', 'tower', 'panel', 'tower', 'expo', 'tower', 'office', 'tower', 'tower', 'village'],
  ['park', 'panel', 'panel', 'panel', 'park', 'office', 'office', 'depot', 'tower', 'school'],
  ['tower', 'office', 'panel', 'police', 'shops', 'office', 'mall', 'office', 'office', 'tower'],
  ['tower', 'monument', 'park', 'shops', 'campus', '', 'market', 'hospital', 'hotel', 'tower'],
  ['station', 'panel', 'panel', 'garage', 'arcane', 'square', 'akimat', 'fire', 'panel', 'park'],
  ['panel', 'tower', 'village', 'panel', 'gas', 'shops', 'dealer', 'panel', 'tower', 'panel'],
  ['village', 'panel', 'village', 'village', 'panel', 'stadium', 'factory', 'factory', 'factory', 'army'],
  ['village', 'school', 'panel', 'park', 'tower', 'office', 'panel', 'tower', 'gas', 'site'],
  ['village', 'village', 'forest', 'panel', 'tower', 'tower', 'park', 'site', 'factory', 'depot'],
];
/** Квартал из старого города: в нём стоят магазины и предприятия, которые должны быть в одном экземпляре. */
let core = false;

// ---------- степь вокруг города ----------
/** Шаг сетки высот и её размер. */
export const CELL = 8, SIDE = 256, LAND = (CELL * SIDE) / 2;
/** Кольцевая дорога и лучи от города к ней. */
export const RING = 860, WAY = 6.5;
export const LAKE = { x: -690, z: 270, r: 104, y: -0.7 };
/** Аэродром: полоса, на которой гоняют по прямой. */
export const STRIP = { x0: 60, x1: 600, z: -600, w: 15 };
const FLATS = [{ x0: 30, x1: 625, z0: -665, z1: -555 }, { x0: -240, x1: -20, z0: 560, z1: 700 }, { x0: 520, x1: 600, z0: 20, z1: 110 }];
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, z: number) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
const noise = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
function wild(x: number, z: number): number {
  const out = Math.max(Math.abs(x), Math.abs(z)), n = noise(x / 270 + 3, z / 270 + 8) * 0.66 + noise(x / 84, z / 84) * 0.24 + noise(x / 34, z / 34) * 0.1;
  let h = ease(530, 800, out) * Math.max(0, n - 0.16) * 46 + ease(960, 1350, Math.hypot(x, z)) * (30 + 70 * noise(x / 260 + 20, z / 260));
  for (const f of FLATS) h *= ease(4, 110, Math.max(f.x0 - x, x - f.x1, f.z0 - z, z - f.z1));
  const l = ease(LAKE.r - 26, LAKE.r + 60, Math.hypot(x - LAKE.x, z - LAKE.z));
  return h * l - 1.9 * (1 - ease(LAKE.r - 34, LAKE.r + 8, Math.hypot(x - LAKE.x, z - LAKE.z)));
}
/** Высота степи. Возле трассы склон срезан, чтобы полотно лежало ровно. */
export function steppe(x: number, z: number): number {
  const d = Math.hypot(x, z) || 1, far = Math.max(Math.abs(x), Math.abs(z));
  if (far < 500) return 0;
  let h = wild(x, z);
  const lay = (gap: number, at: number) => { h = at + (h - at) * ease(12, 46, gap); };
  lay(Math.abs(d - RING), wild((x / d) * RING, (z / d) * RING));
  if (d < RING + 20) { if (Math.abs(z) < 60) lay(Math.abs(z), wild(x, 0)); if (Math.abs(x) < 60) lay(Math.abs(x), wild(0, z)); }
  return h;
}
/** Расстояние до оси трассы за городом. */
export function toWay(x: number, z: number): number { const d = Math.hypot(x, z); let g = Math.abs(d - RING); if (d < RING) { if (Math.abs(x) > HALF) g = Math.min(g, Math.abs(z)); if (Math.abs(z) > HALF) g = Math.min(g, Math.abs(x)); } return g; }

export type LandmarkKind = 'globe' | 'monument' | 'crane' | 'turbine' | 'train' | 'plane' | 'portal' | 'spire';
export interface Landmark { kind: LandmarkKind; x: number; y: number; z: number; yaw: number }

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <X,>(a: readonly X[]) => a[Math.floor(rnd() * a.length)];

export const line = (i: number) => i * PITCH - HALF;
/** Перекрытый участок: на месте этой улицы стоит кампус. */
export const closed = (i: number, j: number, d: number) => { const jj = d === 3 ? j - 1 : j; return d % 2 === 1 && i === 5 && jj === 4; };
export const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
export function canDrive(i: number, j: number, d: number): boolean {
  const a = i + DX[d], b = j + DZ[d];
  return a >= 0 && b >= 0 && a < LINES && b < LINES && !closed(i, j, d);
}
/** Светофор: 0 — едут по оси x, 1 — по оси z, -1 — жёлтый. Время общее для всех. */
export function light(ms: number): number { const t = (ms / 1000) % 28; return t < 12 ? 0 : t < 14 ? -1 : t < 26 ? 1 : -1; }

export class City {
  readonly blocks: Block[] = [];
  readonly buildings: Building[] = [];
  readonly boxes: Box[] = [];
  readonly flats: Flat[] = [];
  readonly signs: Sign[] = [];
  readonly spots: Spot[] = [];
  readonly pois: Poi[] = [];
  readonly trees: { x: number; y: number; z: number; h: number; pine: boolean }[] = [];
  readonly landmarks: Landmark[] = [];
  /** помещения, в которые можно войти */
  readonly rooms: Room[];
  /** высоты степи по узлам сетки, строка за строкой по z */
  readonly heights = new Float32Array((SIDE + 1) ** 2);
  readonly lamps: { x: number; z: number; yaw: number }[] = [];
  readonly lights: { x: number; z: number; yaw: number; axis: number }[] = [];
  readonly benches: { x: number; z: number; yaw: number }[] = [];
  readonly crates: { x: number; z: number; w: number; d: number; h: number; hue: number; y: number }[] = [];
  readonly fences: { x0: number; z0: number; x1: number; z1: number; h: number }[] = [];
  /** углы кварталов: по ним ходят прохожие */
  readonly walk: { x: number; z: number; next: number[]; cross: { to: number; axis: number }[] }[] = [];
  /** столбы, которые можно сбить машиной */
  readonly posts: { lamps: Box[]; lights: Box[] } = { lamps: [], lights: [] };
  private grid = new Map<number, Box[]>();

  constructor() {
    seed = 20261; homes = offices = shops = inner = 0;
    for (let j = 0; j <= SIDE; j++) for (let i = 0; i <= SIDE; i++) this.heights[j * (SIDE + 1) + i] = steppe(i * CELL - LAND, j * CELL - LAND);
    PLAN.forEach((row, j) => row.forEach((type, i) => {
      if (!type) return;
      const wide = type === 'campus' ? 2 : 1, x0 = line(i) + ROAD, z0 = line(j) + ROAD, x1 = line(i + wide) - ROAD, z1 = line(j + 1) - ROAD;
      const ground = type === 'park' || type === 'forest' || type === 'school' || type === 'tower' || type === 'village' || type === 'panel' || type === 'stadium' ? T.Grass : type === 'campus' || type === 'square' || type === 'expo' || type === 'arcane' || type === 'akimat' || type === 'monument' ? T.Granite : type === 'site' ? T.Soil : type === 'factory' || type === 'depot' || type === 'fire' || type === 'army' ? T.Concrete : T.Paving;
      this.blocks.push({ x0, z0, x1, z1, type, ground });
      core = i > 1 && i < 8 && j > 1 && j < 8;
      (BUILD[type] ?? (() => {}))(this, (x0 + x1) / 2, (z0 + z1) / 2);
      this.street(x0, z0, x1, z1, type);
    }));
    this.outside();
    this.poi('portal-back', 'portal', 'Портал в город', EXIT.x, EXIT.z);
    this.graph();
    for (const b of this.buildings) if (b.y < 2 || b.h > 10) this.boxes.push({ x0: b.x - b.w / 2, z0: b.z - b.d / 2, x1: b.x + b.w / 2, z1: b.z + b.d / 2, h: b.y + b.h });
    for (const c of this.crates) if (c.y < 1) this.boxes.push({ x0: c.x - c.w / 2, z0: c.z - c.d / 2, x1: c.x + c.w / 2, z1: c.z + c.d / 2, h: c.h });
    for (const t of this.trees) this.boxes.push(around(t.x, t.z, 0.22, t.y + 4));
    for (const c of COVER) this.boxes.push(around(c.x, c.z, c.r, c.h));
    this.rooms = buildRooms(this.pois);
    for (const o of this.rooms) { this.boxes.push(...roomBoxes(o)); const at = this.poiById(o.id); if (o.desk) this.poi(INSIDE + o.id, at.kind, at.name, o.desk.x, o.desk.z); this.poi(EXIT_DOOR + o.id, 'exit', 'Выйти на улицу', o.x, o.z + o.d / 2 - 0.9); }
    this.posts.lamps = this.lamps.map((l) => around(l.x, l.z, 0.13, 7));
    this.posts.lights = this.lights.map((l) => around(l.x, l.z, 0.14, 5));
    this.boxes.push(...this.posts.lamps, ...this.posts.lights);
    for (const f of this.fences) this.boxes.push({ x0: Math.min(f.x0, f.x1) - 0.06, z0: Math.min(f.z0, f.z1) - 0.06, x1: Math.max(f.x0, f.x1) + 0.06, z1: Math.max(f.z0, f.z1) + 0.06, h: f.h });
    for (const b of this.boxes) for (let x = b.x0 >> 4; x <= b.x1 >> 4; x++) for (let z = b.z0 >> 4; z <= b.z1 >> 4; z++) {
      const k = x * 4096 + z, l = this.grid.get(k);
      if (l) l.push(b); else this.grid.set(k, [b]);
    }
  }

  // ---------- кирпичики для кварталов ----------
  add(x: number, z: number, w: number, d: number, h: number, wall: number, o: Partial<Building> = {}): Building {
    const b: Building = { x, z, w, d, h, y: 0, wall, roof: T.Roof, parapet: true, ...o };
    this.buildings.push(b);
    return b;
  }
  flat(x: number, z: number, w: number, d: number, t: number, y = 0.17) { this.flats.push({ x, z, w, d, t, y }); }
  sign(x: number, y: number, z: number, yaw: number, w: number, text: string, bg?: string) { this.signs.push({ x, y, z, yaw, w, text, bg }); }
  poi(id: string, kind: PoiKind, name: string, x: number, z: number, yaw = 0) { this.pois.push({ id, kind, name, x, z, yaw }); }
  tree(x: number, z: number, pine = rnd() < 0.18) { this.trees.push({ x, y: Math.max(0.1, this.ground(x, z)), z, h: 6 + rnd() * 4, pine }); }
  mark(kind: LandmarkKind, x: number, z: number, yaw = 0, y = this.ground(x, z)) { this.landmarks.push({ kind, x, y, z, yaw }); }
  /** Парковка: ряд мест со стоящими машинами. */
  lot(x: number, z: number, n: number, yaw: number, fill = 0.6, kind?: string) {
    this.flat(x, z, yaw % Math.PI ? 6.4 : n * 3 + 0.6, yaw % Math.PI ? n * 3 + 0.6 : 6.4, T.Asphalt, 0.165);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 3, a = yaw % Math.PI ? [x, z + o] : [x + o, z];
      if (rnd() < fill) this.spots.push({ x: a[0], z: a[1], yaw, kind });
      const e = o - 1.5;
      if (yaw % Math.PI) this.flat(x, z + e, 5, 0.1, T.Paint, 0.18); else this.flat(x + e, z, 0.1, 5, T.Paint, 0.18);
    }
  }
  fence(x0: number, z0: number, x1: number, z1: number, h = 1.6) { this.fences.push({ x0, z0, x1, z1, h }); }
  crate(x: number, z: number, w: number, d: number, h: number, y = 0) { this.crates.push({ x, z, w, d, h, hue: Math.floor(rnd() * 5), y }); }

  private street(x0: number, z0: number, x1: number, z1: number, type: string) {
    const nx = Math.round((x1 - x0) / 26), nz = Math.round((z1 - z0) / 26);
    for (const [z, yaw] of [[z0 + 0.7, Math.PI], [z1 - 0.7, 0]]) for (let i = 0; i < nx; i++) this.lamps.push({ x: x0 + ((i + 0.5) / nx) * (x1 - x0), z, yaw });
    for (const [x, yaw] of [[x0 + 0.7, -Math.PI / 2], [x1 - 0.7, Math.PI / 2]]) for (let i = 0; i < nz; i++) this.lamps.push({ x, z: z0 + ((i + 0.5) / nz) * (z1 - z0), yaw });
    if (type !== 'factory' && type !== 'depot' && type !== 'site' && type !== 'army') for (let x = x0 + 8; x < x1 - 6; x += 13) { this.tree(x, z0 + 4.6, false); if (type !== 'campus' || Math.abs(x + 5 - (x0 + x1) / 2) > 14) this.tree(x + 5, z1 - 4.6, false); }
    this.lights.push({ x: x1 - 0.9, z: z1 - 0.9, yaw: 0, axis: 0 }, { x: x0 + 0.9, z: z0 + 0.9, yaw: Math.PI, axis: 0 }, { x: x0 + 0.9, z: z1 - 0.9, yaw: -Math.PI / 2, axis: 1 }, { x: x1 - 0.9, z: z0 + 0.9, yaw: Math.PI / 2, axis: 1 });
  }

  /** Всё, что стоит за чертой города: лес, ветряки, аэродром, посёлок. */
  private outside() {
    const S = STRIP, free = (x: number, z: number, gap = 16) => toWay(x, z) > gap && !FLATS.some((f) => x > f.x0 - 6 && x < f.x1 + 6 && z > f.z0 - 6 && z < f.z1 + 6) && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 8;
    for (let g = 0; g < 46; g++) { const a = rnd() * 6.283, r = 620 + rnd() * 340, x = Math.sin(a) * r, z = Math.cos(a) * r, pine = rnd() < 0.6, n = 8 + Math.floor(rnd() * 22), wide = 18 + rnd() * 34; for (let k = 0; k < n; k++) { const b = rnd() * 6.283, d = Math.sqrt(rnd()) * wide, tx = x + Math.sin(b) * d, tz = z + Math.cos(b) * d; if (Math.max(Math.abs(tx), Math.abs(tz)) > 525 && Math.max(Math.abs(tx), Math.abs(tz)) < 990 && free(tx, tz)) this.tree(tx, tz, pine ? rnd() < 0.92 : rnd() < 0.1); } }
    for (const [x, z] of [[640, -150], [735, -215], [690, 170], [760, 260], [640, 330], [700, -330], [745, 60]]) { this.mark('turbine', x, z, 0.6); this.boxes.push(around(x, z, 2.1, this.ground(x, z) + 30)); }
    // Аэродром.
    this.flat((S.x0 + S.x1) / 2, S.z, S.x1 - S.x0, S.w * 2, T.Asphalt, 0.03); this.flat(45, S.z, 78, 14, T.Asphalt, 0.026); this.flat(200, S.z + 27, 210, 26, T.Concrete, 0.02);
    for (let i = 0; i < 17; i++) this.flat(S.x0 + 30 + i * 30, S.z, 14, 0.4, T.Paint, 0.05);
    for (const x of [S.x0 + 8, S.x0 + 480]) for (let i = 0; i < 12; i++) this.flat(x, S.z - 13 + i * 2.36, 6, 1.1, T.Paint, 0.05);
    for (const s of [-1, 1]) this.flat((S.x0 + S.x1) / 2, S.z + s * 14, S.x1 - S.x0, 0.3, T.Paint, 0.05);
    for (const x of [130, 175, 220]) { this.add(x, S.z + 34 + 22, 38, 24, 11, T.Sheet, { roof: T.Sheet, parapet: false }); this.sign(x, 4.2, S.z + 43.9, Math.PI, 26, '#gate'); }
    this.add(275, S.z + 48, 10, 10, 17, T.Concrete, { parapet: false }); this.add(275, S.z + 48, 13, 13, 4.5, T.Tower, { y: 17 }); this.sign(275, 14.6, S.z + 42.9, Math.PI, 9, 'АЭРОДРОМ', '#26313f');
    this.mark('plane', 312, S.z + 30, 2.4); this.mark('plane', 345, S.z + 32, 2.7); this.boxes.push(around(312, S.z + 30, 2.4, 3), around(345, S.z + 32, 2.4, 3));
    this.poi('drag', 'race', 'Заезд по прямой', 74, S.z + 9);
    // Посёлок у южной трассы.
    this.flat(-125, 625, 190, 7, T.Asphalt, 0.03); this.flat(-20, 625, 26, 7, T.Asphalt, 0.028);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const x = -205 + i * 31, z = 625 + s * 20, w = 10 + rnd() * 2, d = 8 + rnd() * 2, y = s > 0 ? Math.PI : 0; this.add(x, z, w, d, 3.4, pick([T.Brick, T.Plaster, T.Wood]), { gable: 2.8, parapet: false }); this.sign(x + 1.5, 1.9, z - s * (d / 2 + 0.03), y, 1.7, '#window'); this.sign(x - 3, 1.9, z - s * (d / 2 + 0.03), y, 1.7, '#window'); this.sign(x - 0.8, 1.25, z - s * (d / 2 + 0.03), y, 1.05, '#door'); this.tree(x + 9, z + s * 7); if (rnd() < 0.5) this.spots.push({ x: x + 9, z: z - s * 5, yaw: y, kind: pick(['jeep65', 'wagon80', 'titan', 'duster', 'delica']) }); }
    this.poi('home-lake', 'home', 'Дом у озера', -541, 262); this.add(-548, 270, 13, 11, 4, T.Wood, { gable: 3.4, parapet: false }); this.sign(-541.45, 1.9, 266.5, Q, 1.7, '#window'); this.sign(-541.45, 1.25, 270, Q, 1.05, '#door'); this.sign(-541.45, 1.9, 273.5, Q, 1.7, '#window'); this.flat(-515, 262, 46, 6, T.Asphalt, 0.03); this.spots.push({ x: -533, z: 255, yaw: Q });
    // Заправка и щиты на трассе.
    this.flat(560, 65, 70, 70, T.Asphalt, 0.03); this.add(560, 66, 26, 12, 0.8, T.Blue, { y: 5.4, roof: T.Metal, parapet: false }); for (const o of [-8, 8]) { this.crate(560 + o, 66, 0.9, 4, 1.7); this.add(560 + o, 71, 0.6, 0.6, 5.4, T.Metal, { parapet: false }); this.add(560 + o, 61, 0.6, 0.6, 5.4, T.Metal, { parapet: false }); } this.add(560, 90, 24, 10, 5, T.Plaster, { shop: true }); this.sign(560, 5.8, 59.95, Math.PI, 9, 'ЗАПРАВКА'); this.flat(530, 20, 9, 30, T.Asphalt, 0.028); this.poi('repair3', 'repair', 'Ремонт на трассе', 580, 78); this.poi('cafe3', 'cafe', 'Кафе «Дала»', 552, 83);
    for (const [x, z, y, t, b] of [[545, -12, -Q, 'Ветропарк', '#1d5c4a'], [12, -545, 0, 'Аэродром →', '#1d3f73'], [-545, 12, Q, '← Озеро', '#1d3f73'], [-12, 545, Math.PI, 'Посёлок →', '#1d3f73']] as [number, number, number, string, string][]) { this.sign(x, 4.6, z, y, 9, t, b); this.sign(x, 4.6, z + (y % Math.PI ? 0 : 0), y + Math.PI, 9, 'АСТАНА', '#1d3f73'); this.add(x, z, y % Math.PI ? 0.16 : 0.3, y % Math.PI ? 0.3 : 0.16, 3.9, T.Metal, { parapet: false, roof: T.Metal }); }
  }

  private graph() {
    for (const b of this.blocks) {
      const n = this.walk.length, a = 2;
      for (const [x, z] of [[b.x0 + a, b.z0 + a], [b.x1 - a, b.z0 + a], [b.x1 - a, b.z1 - a], [b.x0 + a, b.z1 - a]]) {
        const i = this.walk.length;
        this.walk.push({ x, z, next: [n + ((i - n + 1) % 4), n + ((i - n + 3) % 4)], cross: [] });
      }
    }
    this.walk.forEach((p, i) => this.walk.forEach((q, k) => {
      const dx = Math.abs(p.x - q.x), dz = Math.abs(p.z - q.z);
      // Через дорогу идут, пока поток вдоль этой дороги стоит.
      if (i !== k && dx + dz < 21 && (dx < 0.1 || dz < 0.1)) p.cross.push({ to: k, axis: dx > dz ? 1 : 0 });
    }));
  }

  // ---------- запросы ----------
  inBlock(x: number, z: number): boolean {
    if (Math.abs(x) > HALF || Math.abs(z) > HALF) return false;
    const u = (((x + HALF) % PITCH) + PITCH) % PITCH, v = (((z + HALF) % PITCH) + PITCH) % PITCH;
    const byX = u > ROAD && u < PITCH - ROAD, byZ = v > ROAD && v < PITCH - ROAD;
    return byZ && (byX || (Math.abs(x) < ROAD + 1 && z > line(4) && z < line(5)));
  }
  ground(x: number, z: number): number { return inRoom(x) ? 0 : inRealm(x) ? realmGround(x, z) : Math.abs(x) < 500 && Math.abs(z) < 500 ? (this.inBlock(x, z) ? KERB : 0) : this.land(x, z); }
  /** Высота степи между узлами сетки. */
  land(x: number, z: number): number {
    const u = Math.max(0, Math.min(SIDE - 1e-3, (x + LAND) / CELL)), v = Math.max(0, Math.min(SIDE - 1e-3, (z + LAND) / CELL)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, W = SIDE + 1, h = this.heights, a = h[j * W + i], b = h[j * W + i + 1], c = h[(j + 1) * W + i], d = h[(j + 1) * W + i + 1];
    return (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g;
  }
  /** Асфальт под колёсами: улицы, трасса, полоса аэродрома. */
  paved(x: number, z: number): boolean { return (Math.abs(x) <= HALF + ROAD && Math.abs(z) <= HALF + ROAD) || toWay(x, z) < WAY + 0.5 || (x > STRIP.x0 - 60 && x < STRIP.x1 && Math.abs(z - STRIP.z) < STRIP.w + 1); }
  onRoad(x: number, z: number): boolean { return Math.abs(x) <= HALF + ROAD && Math.abs(z) <= HALF + ROAD && !this.inBlock(x, z); }

  /** Выталкивает круг радиуса r из стен. Возвращает нормаль последнего касания и высоту опоры. */
  collide(p: { x: number; z: number }, y: number, r: number, tall = 1.7): { nx: number; nz: number; hit: number; floor: number } {
    const out = { nx: 0, nz: 0, hit: 0, floor: this.ground(p.x, p.z) }, seen = new Set<Box>();
    for (let gx = (p.x - r) >> 4; gx <= (p.x + r) >> 4; gx++) for (let gz = (p.z - r) >> 4; gz <= (p.z + r) >> 4; gz++) for (const b of this.grid.get(gx * 4096 + gz) ?? []) {
      if (seen.has(b)) continue;
      seen.add(b);
      const cx = Math.max(b.x0, Math.min(b.x1, p.x)), cz = Math.max(b.z0, Math.min(b.z1, p.z)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (y >= b.h - 0.45) { if (d2 < r * r * 0.5) out.floor = Math.max(out.floor, b.h); continue; }
      if (y + tall < 0) continue;
      let nx: number, nz: number, push: number;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; push = r - d; }
      else {
        const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bb = b.z1 - p.z, m = Math.min(l, rr, t, bb);
        nx = m === l ? -1 : m === rr ? 1 : 0; nz = nx ? 0 : m === t ? -1 : 1; push = m + r;
      }
      p.x += nx * push; p.z += nz * push;
      out.nx = nx; out.nz = nz; out.hit = Math.max(out.hit, push);
    }
    if (inRealm(p.x)) { const dx = p.x - REALM.x, dz = p.z - REALM.z, d = Math.hypot(dx, dz), m = REALM.r - r; if (d > m) { p.x = REALM.x + (dx / d) * m; p.z = REALM.z + (dz / d) * m; out.nx = -dx / d; out.nz = -dz / d; out.hit = Math.max(out.hit, d - m); } return out; }
    if (inRoom(p.x)) return out;
    if (Math.abs(p.x) > BOUND) { out.nx = -Math.sign(p.x); out.nz = 0; out.hit = 1; p.x = Math.sign(p.x) * BOUND; }
    if (Math.abs(p.z) > BOUND) { out.nz = -Math.sign(p.z); out.nx = 0; out.hit = 1; p.z = Math.sign(p.z) * BOUND; }
    return out;
  }

  /** Доля отрезка до первой стены, 1 — путь свободен. */
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const dx = bx - ax, dy = by - ay, dz = bz - az, minX = Math.min(ax, bx), maxX = Math.max(ax, bx), minZ = Math.min(az, bz), maxZ = Math.max(az, bz);
    let best = 1;
    if (Math.max(maxX, -minX, maxZ, -minZ) < 500) { if (dy < 0) best = Math.min(1, ay / -dy); }
    else { const n = Math.min(40, 4 + Math.ceil(Math.hypot(dx, dz) / 6)); for (let k = 1; k <= n; k++) { const t = k / n; if (ay + dy * t < this.ground(ax + dx * t, az + dz * t)) { best = (k - 1) / n; break; } } }
    const test = (b: Box) => {
      if (b.x0 > maxX || b.x1 < minX || b.z0 > maxZ || b.z1 < minZ) return;
      let t0 = 0, t1 = best;
      for (const [o, d, lo, hi] of [[ax, dx, b.x0, b.x1], [ay, dy, -3, b.h], [az, dz, b.z0, b.z1]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return; continue; }
        const a = (lo - o) / d, c = (hi - o) / d;
        t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
        if (t0 > t1) return;
      }
      best = t0;
    };
    for (let x = minX >> 4; x <= maxX >> 4; x++) for (let z = minZ >> 4; z <= maxZ >> 4; z++) for (const b of this.grid.get(x * 4096 + z) ?? []) test(b);
    return best;
  }

  poiById(id: string): Poi { return this.pois.find((p) => p.id === id)!; }
}

const around = (x: number, z: number, r: number, h: number): Box => ({ x0: x - r, z0: z - r, x1: x + r, z1: z + r, h });
const Q = Math.PI / 2;
let homes = 0, offices = 0, shops = 0, inner = 0;

/** Застройка кварталов: свободное поле — 72×72 м вокруг центра. */
const BUILD: Record<string, (c: City, x: number, z: number) => void> = {
  panel(c, x, z) {
    const n = homes++, wall = n % 3 === 1 ? T.BrickHouse : T.Panel, h = n % 3 === 1 ? 15 : 27;
    for (const s of [-1, 1]) {
      c.add(x, z + s * 24, 60, 13, h, wall, { balcony: true });
      for (const o of [-18, 0, 18]) { c.add(x + o, z + s * 16.6, 3.4, 1.8, 2.9, T.Concrete, { parapet: false }); c.flat(x + o, z + s * 13, 2, 6, T.Paving); }
    }
    c.flat(x, z, 72, 7, T.Asphalt);
    c.lot(x - 14, z - 7, 7, 0, 0.55); c.lot(x + 14, z + 7, 7, 0, 0.55);
    for (let i = 0; i < 5; i++) c.tree(x - 30 + i * 6, z + 11 + rnd() * 1.5);
    for (let i = 0; i < 5; i++) c.tree(x + 6 + i * 6, z - 11 - rnd() * 1.5);
    c.benches.push({ x: x - 22, z: z + 14, yaw: Math.PI }, { x: x + 22, z: z - 14, yaw: 0 });
    c.flat(x + 24, z - 9.4, 9, 5, T.Court);
  },
  village(c, x, z) {
    for (const i of [-1, 0, 1]) for (const s of [-1, 1]) {
      const px = x + i * 24, pz = z + s * 19, w = 10 + rnd() * 2, d = 8 + rnd() * 2;
      c.add(px, pz, w, d, 3.4, pick([T.Brick, T.Plaster, T.Wood]), { gable: 2.8, parapet: false });
      c.sign(px + 1.5, 1.9, pz - s * (d / 2 + 0.03), s > 0 ? Math.PI : 0, 1.7, '#window'); c.sign(px - 3, 1.9, pz - s * (d / 2 + 0.03), s > 0 ? Math.PI : 0, 1.7, '#window'); c.sign(px - 0.8, 1.25, pz - s * (d / 2 + 0.03), s > 0 ? Math.PI : 0, 1.05, '#door');
      c.fence(px - 11, pz + s * 13, px + 11, pz + s * 13); c.fence(px - 11, pz - s * 9, px - 11, pz + s * 13); c.fence(px + 11, pz - s * 9, px + 11, pz + s * 13);
      c.tree(px + 8, pz + s * 8); c.tree(px - 8, pz + s * 9);
      if (rnd() < 0.6) c.spots.push({ x: px + 8.3, z: pz - s * 3, yaw: s > 0 ? Math.PI : 0 });
    }
    c.flat(x, z, 78, 7, T.Asphalt);
  },
  office(c, x, z) {
    const n = offices++;
    if (n % 3 === 0) { c.add(x, z, 52, 46, 8, T.Office, { shop: true }); c.add(x, z, 30, 30, 62 + (n % 4) * 9, T.Tower, { y: 8 }); }
    else if (n % 3 === 1) { c.add(x - 16, z - 6, 26, 40, 40 + n * 3, T.Tower, { shop: true }); c.add(x + 17, z + 4, 26, 34, 26 + n * 2, T.Office, { shop: true }); }
    else { c.add(x, z - 12, 58, 22, 34 + n, T.Office, { shop: true }); c.add(x + 18, z + 17, 22, 18, 52, T.Tower, { shop: true }); c.lot(x - 12, z + 20, 8, 0, 0.7); }
    for (const s of [-1, 1]) for (const o of [-24, 24]) c.benches.push({ x: x + o, z: z + s * 32, yaw: s > 0 ? 0 : Math.PI });
    if (core && inner++ === 3) c.poi('biz-tower', 'biz', 'IT-компания', x, z + 27);
  },
  shops(c, x, z) {
    const n = shops++, names = [['АРСЕНАЛ', 'СТИЛЬ', 'ОДЕЖДА'], ['КОФЕ', 'АПТЕКА', 'ЭЛЕКТРО'], ['ПРОДУКТЫ', 'ДОНЕР', 'МАГАЗИН 24']][n % 3];
    names.forEach((t, i) => {
      const px = x + (i - 1) * 23;
      c.add(px, z - 18, 21, 18, [8, 11, 8][(i + n) % 3], pick([T.Brick, T.BrickHouse, T.Office]), { shop: true });
      c.sign(px, 4.6, z - 8.9, 0, 12, t, ['#8d2f2a', '#1d4f7c', '#2d6b45', '#7a5a1e'][(i + n) % 4]);
    });
    if (n === 0) { c.poi('guns', 'guns', 'Оружейный «Арсенал»', x - 23, z - 6.5); c.poi('clothes', 'clothes', 'Бутик «Стиль»', x, z - 6.5); c.poi('clothes2', 'clothes', 'Одежда для всех', x + 23, z - 6.5); }
    if (n === 1) { c.poi('pharmacy', 'shop', 'Аптека', x, z - 6.5); c.poi('cafe', 'cafe', 'Кофейня', x - 23, z - 6.5); c.poi('biz-cafe', 'biz', 'Сеть кофеен', x + 23, z - 6.5); }
    if (n === 2) { c.poi('shop1', 'shop', 'Магазин 24', x + 23, z - 6.5); c.poi('cafe2', 'cafe', 'Донерная', x, z - 6.5); c.poi('biz-shop', 'biz', 'Супермаркет', x - 23, z - 6.5); }
    c.flat(x, z + 14, 72, 34, T.Asphalt);
    c.lot(x, z + 8, 18, 0, 0.45); c.lot(x, z + 24, 18, 0, 0.4);
  },
  market(c, x, z) {
    c.add(x, z - 16, 60, 24, 9, T.Brick, { shop: true, roof: T.Sheet });
    c.sign(x, 6.4, z - 3.9, 0, 20, 'ЦЕНТРАЛЬНЫЙ РЫНОК', '#2d6b45');
    for (let i = 0; i < 5; i++) for (const s of [0, 1]) { c.crate(x - 26 + i * 13, z + 12 + s * 12, 6, 2.4, 1.1); c.add(x - 26 + i * 13, z + 12 + s * 12, 7, 4, 0.18, T.Sheet, { y: 2.8, parapet: false, roof: T.Sheet }); }
    c.poi('courier', 'courier', 'Служба доставки', x + 26, z - 2);
    c.poi('biz-market', 'biz', 'Место на рынке', x - 26, z - 2);
    c.lot(x + 10, z + 33, 3, 0, 1, 'van');
  },
  mall(c, x, z) {
    c.add(x, z - 8, 66, 44, 15, T.Office, { shop: true });
    c.add(x, z + 15, 18, 3, 13, T.Tower, {});
    c.sign(x, 14.2, z + 16.6, 0, 15, 'ТРЦ «ЕСИЛЬ»', '#26313f');
    c.lot(x, z + 26, 20, 0, 0.6);
    c.poi('home-loft', 'home', 'Лофт в центре', x - 26, z + 17);
  },
  park(c, x, z) {
    c.flat(x, z, 4, 72, T.Paving); c.flat(x, z, 72, 4, T.Paving); c.flat(x, z, 18, 18, T.Granite, 0.18);
    c.add(x, z, 5, 5, 0.9, T.Granite, { roof: T.Granite, parapet: false }); c.add(x, z, 1.6, 1.6, 6, T.Granite, { y: 0.9, roof: T.Granite, parapet: false });
    for (let i = 0; i < 34; i++) { const a = rnd() * 64 - 32, b = rnd() * 64 - 32; if (Math.abs(a) > 4 && Math.abs(b) > 4 && Math.hypot(a, b) > 13) c.tree(x + a, z + b); }
    for (const s of [-1, 1]) for (const o of [-24, -14, 14, 24]) c.benches.push({ x: x + o, z: z + s * 3.2, yaw: s > 0 ? Math.PI : 0 });
  },
  square(c, x, z) {
    c.flat(x, z, 52, 52, T.Granite, 0.18);
    c.add(x, z, 20, 20, 1.1, T.Granite, { roof: T.Granite, parapet: false });
    for (const [a, b] of [[-28, -28], [28, -28], [-28, 28], [28, 28]]) { c.flat(x + a, z + b, 12, 12, T.Grass, 0.2); for (const [e, f] of [[-3, -3], [3, 3], [3, -3]]) c.tree(x + a + e, z + b + f, false); }
    for (const [a, b, y] of [[-18, 0, Q], [18, 0, -Q], [0, -18, 0], [0, 18, Math.PI]]) c.benches.push({ x: x + a, z: z + b, yaw: y });
    c.poi('race', 'race', 'Уличные гонки', x + 24, z + 6);
  },
  campus(c, x, z) {
    // Главный корпус буквой «П»: центральный блок со входом и два крыла.
    c.add(x, z - 20, 120, 18, 14, T.Campus); c.add(x - 51, z + 1, 18, 24, 14, T.Campus); c.add(x + 51, z + 1, 18, 24, 14, T.Campus);
    c.add(x, z - 13, 26, 14, 19, T.Tower, { dark: true }); c.add(x - 14.5, z - 12, 3, 14, 20.5, T.Blue, { roof: T.Blue }); c.add(x + 14.5, z - 12, 3, 14, 20.5, T.Blue, { roof: T.Blue }); c.add(x, z - 12, 32, 14.6, 1.8, T.Blue, { y: 19, roof: T.Blue, parapet: false });
    c.add(x, z - 4, 14, 5, 0.35, T.Blue, { y: 4, roof: T.Blue, parapet: false });
    c.signs.push({ x, y: 13.2, z: z - 5.93, yaw: 0, w: 17, text: '', logo: true });
    c.flat(x, z + 14, 90, 32, T.Granite, 0.18);
    for (const s of [-1, 1]) {
      c.flat(x + s * 24, z + 12, 20, 12, T.Grass, 0.2);
      for (let i = 0; i < 4; i++) c.tree(x + s * (17 + i * 5), z + 8 + (i % 2) * 8, false);
      for (const o of [12, 24, 36]) c.benches.push({ x: x + s * o, z: z + 20, yaw: Math.PI });
      c.flat(x + s * 67, z - 6, 24, 40, T.Court); c.lot(x + s * 66, z + 26, 7, 0, 0.6);
      for (const a of [55.5, 78.5]) c.fence(x + s * a, z - 26, x + s * a, z + 13, 3);
    }
    c.poi('spawn', 'spawn', 'Кампус AITU', x, z + 8);
    c.poi('uni', 'uni', 'Университет AITU', x, z - 3);
    c.poi('story', 'story', 'Деканат: задания', x + 9, z + 1);
    c.poi('home-dorm', 'home', 'Комната в общежитии', x - 38, z + 4);
  },
  police(c, x, z) {
    c.add(x, z - 14, 46, 20, 13, T.Campus); c.add(x, z - 3, 12, 3, 5, T.Blue, { roof: T.Blue });
    c.sign(x, 11.2, z - 3.9, 0, 14, 'ПОЛИЦИЯ', '#1d3f73');
    c.lot(x, z + 16, 9, 0, 1, 'police');
    c.poi('police', 'police', 'Отдел полиции', x + 14, z + 1); c.poi('org-police', 'org', 'Служба в полиции', x - 14, z + 1);
  },
  hospital(c, x, z) {
    c.add(x, z - 14, 58, 20, 21, T.Office); c.add(x, z - 2, 18, 6, 4.4, T.Blue, { roof: T.Blue });
    c.sign(x, 19, z - 3.9, 0, 18, 'БОЛЬНИЦА', '#a12c2c');
    c.lot(x - 14, z + 18, 8, 0, 0.5); c.lot(x + 18, z + 18, 3, 0, 1, 'ambulance');
    c.poi('org-med', 'org', 'Служба в скорой', x - 14, z + 4);
    c.poi('hospital', 'hospital', 'Больница', x + 14, z + 4);
  },
  garage(c, x, z) {
    c.add(x, z - 18, 54, 18, 7, T.Sheet, { roof: T.Sheet }); c.sign(x, 5.6, z - 8.9, 0, 22, 'АВТОСЕРВИС', '#7a5a1e');
    for (const o of [-18, -6, 6, 18]) c.sign(x + o, 2.2, z - 8.92, 0, 6, '#gate');
    c.flat(x, z + 8, 72, 44, T.Asphalt); c.lot(x - 12, z + 26, 12, 0, 0.6);
    c.poi('repair', 'repair', 'Автосервис', x, z - 3);
    c.poi('biz-garage', 'biz', 'Автосервис: доля', x + 27, z - 6);
    c.lot(x + 26, z + 14, 3, 0, 1, 'taxi'); c.poi('taxi', 'taxi', 'Таксопарк', x + 26, z + 4);
  },
  gas(c, x, z) {
    c.flat(x, z, 72, 72, T.Asphalt);
    c.add(x, z + 4, 30, 14, 0.8, T.Blue, { y: 5.4, roof: T.Metal, parapet: false });
    for (const o of [-9, 9]) { c.crate(x + o, z + 4, 0.9, 4.4, 1.7); c.add(x + o, z + 9.5, 0.6, 0.6, 5.4, T.Metal, { parapet: false }); c.add(x + o, z - 1.5, 0.6, 0.6, 5.4, T.Metal, { parapet: false }); }
    c.add(x, z - 24, 26, 12, 5, T.Plaster, { shop: true }); c.sign(x, 5.8, z + 11.05, 0, 9, 'ЗАПРАВКА');
    if (!core) { c.poi('repair4', 'repair', 'Мойка и ремонт', x + 24, z - 10); return; }
    c.poi('repair2', 'repair', 'Мойка и ремонт', x + 24, z - 10); c.poi('biz-gas', 'biz', 'Заправка', x - 9, z - 15.5);
    for (let i = 0; i < 6; i++) c.tree(x - 30 + i * 12, z + 31, false);
  },
  dealer(c, x, z) {
    c.add(x, z - 18, 50, 20, 9, T.Tower, { shop: true }); c.sign(x, 7.6, z - 7.9, 0, 20, 'АВТОСАЛОН «ТУЛПАР»', '#26313f');
    c.flat(x, z + 12, 70, 34, T.Asphalt); c.lot(x, z + 4, 8, Q * 2, 1, 'show'); c.lot(x, z + 22, 12, 0, 0.9, 'show');
    c.poi('dealer', 'dealer', 'Автосалон', x + 14, z - 5.5);
  },
  stadium(c, x, z) {
    c.flat(x, z, 66, 60, T.Court); c.flat(x, z, 46, 34, T.Grass, 0.19);
    for (const [w, d] of [[44, 0.12], [0.12, 32]]) for (const s of [-1, 1]) c.flat(x + (w < 1 ? s * 22 : 0), z + (d < 1 ? s * 16 : 0), w, d, T.Paint, 0.2);
    c.flat(x, z, 0.12, 32, T.Paint, 0.2);
    for (let i = 0; i < 4; i++) c.add(x, z - 27 - i * 1.6, 50, 1.6, 0.6 + i * 0.6, T.Concrete, { parapet: false, roof: T.Concrete });
    for (const s of [-1, 1]) { c.add(x + s * 21, z, 0.15, 7, 2.4, T.Metal, { parapet: false }); }
    c.poi('bus', 'bus', 'Автобусный парк', x - 30, z + 33); c.lot(x + 30, z + 32, 2, Q, 1, 'bus');
  },
  tower(c, x, z) {
    // Новостройки: высотки на общем стилобате с магазинами, во дворе площадка.
    const n = homes++, skin = [T.Office, T.Tower, T.BrickHouse, T.Campus][n % 4], tall = [48, 60, 45, 56][n % 4] + (n % 5) * 5, m = n % 2 ? 1 : -1;
    c.add(x - m * 22, z, 22, 66, 4.3, T.Shop, { shop: true, roof: T.Paving }); c.add(x - m * 22, z - 19, 18, 22, tall, skin, { y: 4.3 }); c.add(x - m * 22, z + 19, 18, 22, tall - 12, skin === T.Tower ? T.Office : skin, { y: 4.3 });
    c.add(x + m * 22, z - 22, 24, 16, tall - 18, n % 3 ? T.Panel : T.Office, { balcony: n % 3 > 0 }); c.add(x + m * 22, z + 23, 24, 16, tall - 6, skin, {});
    c.flat(x + m * 12, z, 44, 20, T.Paving); c.flat(x + m * 24, z, 16, 12, T.Court); c.flat(x - m * 5, z, 7, 72, T.Asphalt);
    for (const o of [-26, -13, 13, 26]) c.tree(x + m * 4, z + o, false); for (const o of [-6, 6]) c.benches.push({ x: x + m * 14, z: z + o, yaw: o > 0 ? Math.PI : 0 });
    c.crate(x + m * 22, z - 2, 2.2, 1.2, 1.6); c.crate(x + m * 26, z + 3, 1.2, 1.2, 0.9);
    for (let i = 0; i < 5; i++) if (rnd() < 0.75) c.spots.push({ x: x - m * 9.6, z: z - 26 + i * 12, yaw: 0 });
  },
  school(c, x, z) {
    c.add(x, z - 24, 62, 14, 11, T.Campus); c.add(x - 24, z - 8, 14, 18, 11, T.Campus); c.add(x, z - 16.6, 12, 3, 4, T.Blue, { roof: T.Blue }); c.sign(x, 9.4, z - 16.95, 0, 15, 'ШКОЛА-ЛИЦЕЙ', '#1d4f7c');
    c.flat(x + 8, z + 14, 52, 32, T.Court); c.flat(x + 8, z + 14, 38, 22, T.Grass, 0.19); for (const s of [-1, 1]) c.add(x + 8 + s * 18, z + 14, 0.15, 5, 2.2, T.Metal, { parapet: false });
    for (let i = 0; i < 6; i++) c.tree(x - 32, z + 4 + i * 5.4); c.fence(x - 35, z + 33, x + 35, z + 33); c.lot(x + 20, z - 8, 7, 0, 0.6);
  },
  forest(c, x, z) { for (let i = 0; i < 90; i++) c.tree(x + rnd() * 66 - 33, z + rnd() * 66 - 33, rnd() < 0.7); c.flat(x, z, 3, 72, T.Soil); },
  expo(c, x, z) {
    c.flat(x, z, 72, 72, T.Granite, 0.17); c.add(x, z, 44, 44, 6, T.Tower, { shop: true, roof: T.Granite }); c.mark('globe', x, z, 0, 6); c.sign(x, 5.1, z + 22.4, 0, 18, 'МУЗЕЙ БУДУЩЕГО', '#26313f');
    for (const s of [-1, 1]) for (const t of [-1, 1]) for (let i = 0; i < 3; i++) c.tree(x + s * (26 + i * 3), z + t * (28 + (i % 2) * 3), false);
    c.poi('home-sky', 'home', 'Пентхаус с видом', x + 28, z + 20);
  },
  monument(c, x, z) {
    c.flat(x, z, 44, 44, T.Granite, 0.18); for (const [w, h] of [[26, 0.5], [20, 1], [14, 1.5]]) c.add(x, z, w, w, h, T.Granite, { roof: T.Granite, parapet: false }); c.mark('monument', x, z, 0, 1.5);
    for (const [a, b] of [[-29, 0], [29, 0], [0, -29], [0, 29]]) { c.flat(x + a, z + b, a ? 10 : 40, b ? 10 : 40, T.Grass, 0.2); for (const o of [-14, -7, 7, 14]) c.tree(x + (a || o), z + (b || o), false); }
    for (const s of [-1, 1]) c.benches.push({ x: x + s * 18, z, yaw: s > 0 ? -Q : Q });
  },
  hotel(c, x, z) {
    c.add(x, z - 8, 56, 40, 9, T.Office, { shop: true }); c.add(x, z - 10, 24, 24, 96, T.Tower, { y: 9 }); c.add(x, z - 10, 14, 14, 12, T.Metal, { y: 105 }); c.sign(x, 7.4, z + 12.3, 0, 20, 'ОТЕЛЬ «САРЫАРКА»', '#4a2f1f');
    c.lot(x - 8, z + 26, 16, 0, 0.7); c.poi('biz-hotel', 'biz', 'Отель', x + 24, z + 15);
  },
  akimat(c, x, z) {
    c.flat(x, z, 72, 72, T.Granite, 0.17); c.add(x, z - 14, 58, 24, 20, T.Campus); c.add(x, z - 13, 22, 26, 26, T.Office); c.add(x, z + 2.5, 24, 6, 1, T.Granite, { y: 9, roof: T.Granite, parapet: false });
    for (let i = 0; i < 6; i++) c.add(x - 10 + i * 4, z + 4.6, 0.9, 0.9, 9, T.Plaster, { parapet: false }); c.sign(x, 11.4, z + 0.05, 0, 16, 'АКИМАТ ГОРОДА', '#1d4f7c');
    for (const s of [-1, 1]) { c.flat(x + s * 24, z + 13, 18, 12, T.Grass, 0.2); for (let i = 0; i < 3; i++) c.tree(x + s * (18 + i * 6), z + 13, true); c.add(x + s * 15, z + 9, 0.16, 0.16, 11, T.Metal, { parapet: false }); c.sign(x + s * 15 + 1.3, 9.8, z + 9, 0, 2.4, '', '#1aa7c4'); c.sign(x + s * 15 + 1.3, 9.8, z + 9, Math.PI, 2.4, '', '#1aa7c4'); }
    c.lot(x + 12, z + 27, 8, 0, 1, 'gov'); c.lot(x - 16, z + 27, 8, 0, 0.6); c.poi('org-akimat', 'org', 'Служба в акимате', x, z + 7.5);
  },
  fire(c, x, z) {
    c.add(x + 4, z - 16, 48, 20, 9, T.Brick); c.add(x - 27, z - 16, 9, 9, 24, T.Brick); c.sign(x + 4, 7.6, z - 5.9, 0, 15, 'МЧС  112', '#a12c2c'); for (const o of [-13, -2, 9, 20]) c.sign(x + 4 + o, 2.2, z - 5.92, 0, 6.4, '#gate');
    c.flat(x, z + 12, 72, 42, T.Asphalt); c.lot(x + 6, z + 4, 6, 0, 1, 'fire'); c.lot(x - 6, z + 27, 14, 0, 0.6); c.poi('org-fire', 'org', 'Служба в МЧС', x - 21, z - 4);
  },
  army(c, x, z) {
    for (const o of [-24, -8]) c.add(x + o, z - 14, 12, 40, 7, T.Plaster, { gable: 0, roof: T.Sheet }); c.add(x + 18, z - 24, 30, 18, 9, T.Sheet, { roof: T.Sheet }); c.sign(x + 18, 5.4, z - 14.9, 0, 9, '#gate'); c.add(x + 4, z + 27, 6, 5, 3.4, T.Concrete); c.sign(x + 4, 3, z + 29.6, 0, 5, 'КПП', '#3d5a36');
    c.fence(x - 35, z - 36, x + 35, z - 36, 2.4); for (const s of [-1, 1]) c.fence(x + s * 35, z - 36, x + s * 35, z + 31, 2.4); c.fence(x - 35, z + 31, x - 2, z + 31, 2.4); c.fence(x + 16, z + 31, x + 35, z + 31, 2.4);
    c.lot(x + 20, z - 6, 7, 0, 1, 'army'); for (let i = 0; i < 4; i++) c.crate(x + 10 + i * 6, z + 12, 4, 2.4, 2.2); c.poi('org-army', 'org', 'Военная служба', x + 9, z + 22);
  },
  arcane(c, x, z) {
    // Храм с порталом на арену: четыре башни со шпилями и светящаяся арка.
    c.flat(x, z, 72, 72, T.Granite, 0.17); c.add(x, z - 16, 44, 28, 15, T.Concrete, { roof: T.Granite }); c.add(x, z - 1, 20, 4, 12, T.Concrete, { roof: T.Granite });
    for (const [a, b] of [[-22, -30], [22, -30], [-22, -2], [22, -2]]) { c.add(x + a, z + b, 7, 7, 21, T.Concrete, { roof: T.Granite }); c.mark('spire', x + a, z + b, 0, 21.5); }
    c.mark('portal', x, z + 1.6, 0, 0.17); c.sign(x, 9.9, z + 1.06, 0, 13, 'АРЕНА МАГИИ', '#3a1f63'); c.poi('portal', 'portal', 'Войти на арену магии', x, z + 4.5);
    for (const s of [-1, 1]) { c.flat(x + s * 24, z + 20, 16, 20, T.Grass, 0.2); for (let i = 0; i < 3; i++) c.tree(x + s * 24, z + 13 + i * 7, true); c.benches.push({ x: x + s * 13, z: z + 18, yaw: s > 0 ? -Q : Q }); }
  },
  station(c, x, z) {
    c.add(x + 8, z, 30, 66, 12, T.Campus, { shop: true }); c.add(x + 8, z, 32, 16, 19, T.Tower, {}); c.add(x + 8, z, 8, 8, 30, T.Plaster, {}); c.sign(x + 24.2, 16.6, z, Q, 14, 'ВОКЗАЛ', '#8d2f2a');
    c.flat(x - 22, z, 26, 78, T.Soil); c.flat(x - 12, z, 7, 74, T.Paving, 0.2); c.add(x - 12, z, 6, 60, 0.3, T.Sheet, { y: 4.4, roof: T.Sheet, parapet: false }); for (let i = 0; i < 6; i++) c.add(x - 12, z - 25 + i * 10, 0.3, 0.3, 4.4, T.Metal, { parapet: false });
    c.mark('train', x - 18.5, z, 0, KERB); c.boxes.push({ x0: x - 20, z0: z - 37, x1: x - 17, z1: z + 37, h: 4 }); c.lot(x + 32, z + 2, 18, Q, 0.7);
  },
  site(c, x, z) {
    // Стройка: каркас будущего дома, кран, бытовки.
    const f = 5 + Math.floor(rnd() * 5); for (let k = 0; k < f; k++) c.add(x - 8, z - 8, 36, 24, 0.35, T.Concrete, { y: 3.2 + k * 3.4, roof: T.Concrete, parapet: false });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) c.add(x - 24 + i * 10.7, z - 18 + j * 10, 0.6, 0.6, 3.2 + (f - 1) * 3.4, T.Concrete, { parapet: false }); c.add(x - 8, z - 8, 6, 6, 4 + f * 3.4, T.Concrete, {});
    c.mark('crane', x + 20, z - 6, rnd() * 6); c.crate(x + 20, z - 6, 3, 3, 1.4);
    for (let i = 0; i < 4; i++) c.crate(x - 26 + i * 8, z + 24, 6, 2.5, 2.6); for (let i = 0; i < 3; i++) c.crate(x + 24, z + 8 + i * 6, 4, 2, 1.2);
    for (const s of [-1, 1]) { c.fence(x - 36, z + s * 36, x + (s > 0 ? -8 : 36), z + s * 36, 2.2); c.fence(x + s * 36, z - 36, x + s * 36, z + 36, 2.2); } c.spots.push({ x: x + 4, z: z + 16, yaw: Q, kind: 'truck' }, { x: x + 4, z: z + 22, yaw: Q, kind: 'titan' });
  },
  factory(c, x, z) {
    c.add(x - 8, z - 18, 50, 28, 12, T.Sheet, { roof: T.Sheet }); c.add(x + 24, z - 20, 6, 6, 30, T.Brick, { parapet: false }); c.add(x - 14, z + 18, 36, 18, 8, T.Brick, {});
    for (let i = 0; i < 6; i++) { c.crate(x + 14 + (i % 3) * 7, z + 8 + Math.floor(i / 3) * 14, 6, 2.5, 2.6); if (i % 2) c.crate(x + 14 + (i % 3) * 7, z + 8 + Math.floor(i / 3) * 14, 6, 2.5, 2.6, 2.6); }
    c.lot(x + 22, z + 31, 6, 0, 0.5, 'van');
    if (core && x > 200) c.poi('biz-factory', 'biz', 'Цех электроники', x - 8, z - 1);
  },
  depot(c, x, z) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const a = x - 24 + i * 14, b = z - 22 + j * 16; c.crate(a, b, 6, 2.5, 2.6); c.crate(a, b + 2.7, 6, 2.5, 2.6); if ((i + j) % 2) c.crate(a, b, 6, 2.5, 2.6, 2.6); }
    c.add(x, z + 26, 40, 14, 9, T.Sheet, { roof: T.Sheet }); c.lot(x + 32, z - 4, 6, Q, 0.7, 'van');
    if (core) c.poi('depot', 'spawn', 'Склад', x - 30, z + 14);
  },
};
