import type { PoiKind } from './map';

/** Помещения, в которые можно войти. Стоят далеко от города, у каждой двери своя комната. */
export type RoomKind = 'boutique' | 'clothes' | 'market' | 'pharmacy' | 'cafe' | 'guns' | 'clinic' | 'police' | 'flat' | 'loft' | 'office' | 'uni';
export type Prop = 'counter' | 'rack' | 'shelf' | 'mannequin' | 'mirror' | 'table' | 'chair' | 'sofa' | 'bed' | 'fridge' | 'desk' | 'plant' | 'medbed' | 'bars' | 'gunwall' | 'board' | 'tv' | 'wardrobe' | 'server' | 'flag' | 'rug' | 'lamp';
export interface Item { k: Prop; x: number; z: number; yaw: number; hue: number }
export interface Room { id: string; kind: RoomKind; name: string; x: number; z: number; w: number; d: number; h: number; items: Item[]; /** продавец за стойкой: место и образ */ clerk?: { x: number; z: number; yaw: number; skin: number }; desk: { x: number; z: number } | null }
export const inRoom = (x: number) => x < -2500;
export const ROOM_X = -3000, ROOM_STEP = 90;
/** Какая дверь куда ведёт. */
export const DOORS: Record<string, { kind: RoomKind; skin?: number }> = {
  clothes: { kind: 'boutique', skin: 24 }, clothes2: { kind: 'clothes', skin: 3 }, shop1: { kind: 'market', skin: 2 }, pharmacy: { kind: 'pharmacy', skin: 21 }, cafe: { kind: 'cafe', skin: 8 }, cafe2: { kind: 'cafe', skin: 9 }, cafe3: { kind: 'cafe', skin: 11 }, guns: { kind: 'guns', skin: 5 },
  hospital: { kind: 'clinic', skin: 16 }, police: { kind: 'police', skin: 17 }, 'home-dorm': { kind: 'flat' }, 'home-loft': { kind: 'loft' }, 'home-lake': { kind: 'loft' }, 'home-sky': { kind: 'loft' }, uni: { kind: 'uni', skin: 12 }, 'biz-tower': { kind: 'office', skin: 13 },
};
/** Габариты предметов: ширина, глубина, высота. Ноль высоты — сквозь него ходят. */
export const SIZE: Record<Prop, [number, number, number]> = { counter: [3.2, 0.8, 1.05], rack: [1.9, 0.6, 1.5], shelf: [2.4, 0.6, 2], mannequin: [0.5, 0.5, 1.8], mirror: [1.2, 0.12, 2.1], table: [1.1, 1.1, 0.76], chair: [0.5, 0.5, 0], sofa: [2.3, 0.95, 0.8], bed: [1.8, 2.2, 0.6], fridge: [1.9, 0.8, 2.1], desk: [1.6, 0.75, 0.76], plant: [0.5, 0.5, 1.4], medbed: [1, 2.1, 0.9], bars: [3.4, 0.12, 2.8], gunwall: [3, 0.3, 2.2], board: [3.6, 0.1, 2.4], tv: [1.8, 0.4, 1.2], wardrobe: [1.6, 0.65, 2.2], server: [0.8, 0.9, 2.1], flag: [0.4, 0.4, 2.4], rug: [3.2, 2.2, 0], lamp: [0.3, 0.3, 1.6] };
const Q = Math.PI / 2, P = Math.PI;
type Row = [Prop, number, number, number?];
/** Дверь всегда в середине стены со стороны плюс z, стойка напротив неё. */
const PLAN: Record<RoomKind, { size: [number, number, number]; desk: [number, number] | null; items: Row[] }> = {
  boutique: { size: [15, 12, 4], desk: [0, -4], items: [['counter', 0, -4], ['rack', -5, -1], ['rack', -5, 1.6], ['rack', 5, -1], ['rack', 5, 1.6], ['mannequin', -2.6, 0.6], ['mannequin', 2.6, 0.6], ['mannequin', -6.6, 4.6], ['mannequin', 6.6, 4.6], ['mirror', -7.3, -3.4, Q], ['mirror', 7.3, -3.4, -Q], ['sofa', -4.6, 4.9, P], ['rug', 0, 1], ['plant', 4.8, 5.2], ['lamp', -6.8, -5]] },
  clothes: { size: [18, 14, 3.8], desk: [5.4, -5], items: [['counter', 5.4, -5], ...[-6, -2.4, 1.2].flatMap((x): Row[] => [['rack', x, -3], ['rack', x, -0.4], ['rack', x, 2.2]]), ['shelf', -7.4, -6.4], ['shelf', -4.8, -6.4], ['shelf', -2.2, -6.4], ['mannequin', 4.4, 1.6], ['mannequin', 6, 2.6], ['mirror', 8.8, 0.5, -Q], ['mirror', -8.8, 4, Q]] },
  market: { size: [18, 14, 3.8], desk: [6, 2.4], items: [['counter', 6, 2.4], ...[-6.4, -3.4, -0.4, 2.6].flatMap((x): Row[] => [['shelf', x, -2.4, Q], ['shelf', x, 0.4, Q]]), ['fridge', -7, -6.4], ['fridge', -4.8, -6.4], ['fridge', -2.6, -6.4], ['fridge', -0.4, -6.4], ['fridge', 1.8, -6.4], ['plant', 8.2, 6]] },
  pharmacy: { size: [12, 9, 3.6], desk: [0, -2.4], items: [['counter', -1.65, -2.4], ['counter', 1.65, -2.4], ['shelf', -4, -4], ['shelf', -1.4, -4], ['shelf', 1.2, -4], ['shelf', 3.8, -4], ['shelf', -5.5, 0.4, Q], ['shelf', 5.5, 0.4, -Q], ['chair', -4.8, 3.6, P], ['chair', -4.1, 3.6, P], ['plant', 5.2, 3.8]] },
  cafe: { size: [15, 12, 3.8], desk: [0, -3.8], items: [['counter', -1.65, -3.8], ['counter', 1.65, -3.8], ['fridge', 5, -5.4], ['shelf', -1.6, -5.6], ['shelf', 1.6, -5.6], ...[[-5, -0.4], [-5, 3], [5, -0.4], [5, 3]].flatMap(([x, z]): Row[] => [['table', x, z], ['chair', x - 1, z, Q], ['chair', x + 1, z, -Q]]), ['sofa', -6.6, -3.6, Q], ['plant', -6.9, 5.3], ['plant', 6.9, 5.3], ['board', -5, -5.9]] },
  guns: { size: [13, 10, 3.6], desk: [0, -2.4], items: [['counter', -1.65, -2.4], ['counter', 1.65, -2.4], ['gunwall', -3.4, -4.8], ['gunwall', 0, -4.8], ['gunwall', 3.4, -4.8], ['gunwall', -6.3, 0.4, Q], ['gunwall', 6.3, 0.4, -Q], ['shelf', -5, 3.9, P], ['shelf', 5, 3.9, P]] },
  clinic: { size: [18, 12, 3.6], desk: [0, -3.6], items: [['counter', 0, -3.6], ['medbed', -7.4, -4], ['medbed', -7.4, -0.8], ['medbed', -7.4, 2.4], ['medbed', 7.4, -4], ['medbed', 7.4, -0.8], ['medbed', 7.4, 2.4], ['shelf', -3, -5.6], ['shelf', 3, -5.6], ['chair', -3, 5, P], ['chair', -2.3, 5, P], ['chair', 2.3, 5, P], ['chair', 3, 5, P], ['plant', 8.3, 5.2], ['plant', -8.3, 5.2]] },
  police: { size: [18, 12, 3.6], desk: [0, -2.4], items: [['counter', 0, -2.4], ['bars', -6.9, -2.4], ['bars', -5.2, -4.15, Q], ['bed', -7.6, -4.6], ['desk', 4.6, -4], ['chair', 4.6, -4.8], ['desk', 7, -4], ['chair', 7, -4.8], ['desk', 7, 0], ['chair', 7, -0.8], ['board', 5.6, -5.9], ['chair', -4, 5, P], ['chair', -3.3, 5, P], ['flag', 2.2, -5.4], ['plant', 8.3, 5.2]] },
  flat: { size: [8, 7, 3], desk: [-2.6, -1.4], items: [['bed', -2.9, -2.2], ['desk', 1.6, -3], ['chair', 1.6, -2.3, P], ['wardrobe', 3.6, 0.6, -Q], ['shelf', -2.6, 3.1, P], ['rug', 0.4, 0.3], ['lamp', -1.6, -3.1], ['plant', 3.6, -3]] },
  loft: { size: [15, 11, 4.4], desk: [-5.2, -2.4], items: [['bed', -5.6, -4.1], ['wardrobe', -7, 0.2, Q], ['sofa', 3, 1.6, P], ['tv', 3, -2.4], ['rug', 3, -0.2], ['table', 6, 3.6], ['chair', 5, 3.6, Q], ['chair', 7, 3.6, -Q], ['fridge', 5.4, -5], ['counter', 0.8, -4.9], ['desk', -3.4, 4.9, P], ['chair', -3.4, 4.1], ['lamp', 6.8, 1.6], ['plant', -7, 4.9], ['plant', 7, -2.6], ['mirror', -7.4, -2, Q]] },
  office: { size: [18, 13, 3.8], desk: [0, -4.4], items: [['counter', 0, -4.4], ...[-6.6, -3.6, 3.6, 6.6].flatMap((x): Row[] => [['desk', x, -0.6], ['chair', x, -1.4], ['desk', x, 2.8], ['chair', x, 2]]), ['server', -8.2, -5.8], ['server', -7.3, -5.8], ['server', -6.4, -5.8], ['board', 5, -6.4], ['sofa', 7.6, 5.4, P], ['plant', -8.3, 5.7], ['plant', 8.3, -5.9]] },
  uni: { size: [24, 18, 5], desk: [0, -6], items: [['counter', 0, -6], ['board', -3, -8.9], ['board', 3, -8.9], ...[-8, -4.6, 4.6, 8].flatMap((x): Row[] => [-2.4, 0.4, 3.2].flatMap((z): Row[] => [['desk', x, z], ['chair', x, z + 0.8, P]])), ['server', 11.2, -7.4], ['server', 11.2, -6.4], ['flag', -6, -8.3], ['flag', 6, -8.3], ['sofa', -9.6, 7.9, P], ['sofa', 9.6, 7.9, P], ['plant', -11.3, 8.2], ['plant', 11.3, 8.2]] },
};
export function buildRooms(pois: { id: string; name: string }[]): Room[] {
  return Object.entries(DOORS).flatMap(([id, d], i) => {
    const poi = pois.find((p) => p.id === id); if (!poi) return [];
    const { size: [w, dp, h], desk, items } = PLAN[d.kind], x = ROOM_X, z = (i - 8) * ROOM_STEP;
    return [{ id, kind: d.kind, name: poi.name, x, z, w, d: dp, h, items: items.map(([k, a, b, yaw = 0], n) => ({ k, x: x + a, z: z + b, yaw, hue: (n * 7 + i * 3) % 11 })), clerk: d.skin !== undefined && desk ? { x: x + desk[0], z: z + desk[1] - 0.85, yaw: 0, skin: d.skin } : undefined, desk: desk ? { x: x + desk[0], z: z + desk[1] + 1 } : null }];
  });
}
/** Кубы, в которые упирается игрок: стены и мебель. */
export function roomBoxes(r: Room): { x0: number; z0: number; x1: number; z1: number; h: number }[] {
  const { x, z, w, d, h } = r, t = 0.4, X = w / 2, Z = d / 2;
  return [{ x0: x - X - t, z0: z - Z - t, x1: x + X + t, z1: z - Z, h }, { x0: x - X - t, z0: z + Z, x1: x + X + t, z1: z + Z + t, h }, { x0: x - X - t, z0: z - Z, x1: x - X, z1: z + Z, h }, { x0: x + X, z0: z - Z, x1: x + X + t, z1: z + Z, h },
    ...r.items.flatMap((i) => { const [a, b, y] = SIZE[i.k]; if (!y) return []; const turn = Math.abs(Math.sin(i.yaw)) > 0.7, sx = (turn ? b : a) / 2, sz = (turn ? a : b) / 2; return [{ x0: i.x - sx, z0: i.z - sz, x1: i.x + sx, z1: i.z + sz, h: y }]; })];
}
export const INSIDE = 'in:';
export const EXIT_DOOR = 'out:';
/** Что можно делать внутри: у стойки действует та же точка, что была на улице. */
export const kindInside = (k: PoiKind): PoiKind => k;
/** Еда и лекарства. */
export interface Snack { id: string; name: string; heal: number; price: number; shop: 'market' | 'pharmacy' }
export const SNACKS: Snack[] = [{ id: 'water', name: 'Вода', heal: 5, price: 400, shop: 'market' }, { id: 'baursak', name: 'Баурсаки с чаем', heal: 15, price: 1200, shop: 'market' }, { id: 'samsa', name: 'Самса', heal: 22, price: 1700, shop: 'market' }, { id: 'lunch', name: 'Готовый обед', heal: 35, price: 2600, shop: 'market' }, { id: 'bandage', name: 'Бинт', heal: 30, price: 2400, shop: 'pharmacy' }, { id: 'kit', name: 'Аптечка', heal: 100, price: 7500, shop: 'pharmacy' }];
