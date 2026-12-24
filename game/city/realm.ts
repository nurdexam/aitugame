/** Фэнтезийный мир за порталом: летающий остров с ареной. Стоит далеко от города, в тех же координатах. */
export const REALM = { x: 3000, z: 0, r: 44, dais: 9, high: 0.9 };
export const inRealm = (x: number) => x > 2500;
export const WIN = 10, WIN_CASH = 10_000;
/** В середине острова помост с пологими краями. */
export function realmGround(x: number, z: number): number { const d = Math.hypot(x - REALM.x, z - REALM.z), t = Math.max(0, Math.min(1, (13 - d) / (13 - REALM.dais))); return REALM.high * t; }
/** Кристаллы и колонны: за ними прячутся от магии. */
export const COVER = Array.from({ length: 14 }, (_, i) => { const outer = i >= 6, n = outer ? 8 : 6, a = ((outer ? i - 6 : i) / n) * Math.PI * 2 + (outer ? 0.39 : 0), r = outer ? 32 : 19; return { x: REALM.x + Math.cos(a) * r, z: REALM.z + Math.sin(a) * r, crystal: !outer, h: outer ? 7 : 4.6, r: outer ? 0.95 : 0.85, hue: i % 3 }; });
export const EXIT = { x: REALM.x, z: REALM.z - 40 };
export const spawnAt = (k: number) => { const a = k * Math.PI * 2; return { x: REALM.x + Math.cos(a) * 26, z: REALM.z + Math.sin(a) * 26 }; };

export type SpellId = 'fire' | 'ice' | 'bolt' | 'heal' | 'meteor' | 'blink';
export interface Spell { name: string; key: string; mana: number; /** перезарядка, мс */ wait: number; damage: number; /** м/с, есть только у летящих */ speed?: number; /** радиус взрыва */ area?: number; color: string }
export const SPELLS: Record<SpellId, Spell> = {
  fire: { name: 'Огненный шар', key: '1', mana: 22, wait: 1500, damage: 32, speed: 27, area: 4, color: '#ff8a2b' },
  ice: { name: 'Ледяное копьё', key: '2', mana: 18, wait: 2600, damage: 16, speed: 42, color: '#7fdcff' },
  bolt: { name: 'Молния', key: '3', mana: 30, wait: 4200, damage: 27, color: '#c9a6ff' },
  heal: { name: 'Лечение', key: '4', mana: 40, wait: 12_000, damage: -38, color: '#7dff9a' },
  meteor: { name: 'Метеор', key: '5', mana: 75, wait: 24_000, damage: 58, area: 7, color: '#ff4d2e' },
  blink: { name: 'Рывок', key: 'Q', mana: 15, wait: 3500, damage: 0, color: '#9fb6ff' },
};
export const SPELL_IDS = Object.keys(SPELLS) as SpellId[];
export const METEOR_FALL = 1100, SLOW = 2600;

// ---------- меч ----------
/** Удар состоит из замаха, реза и возврата, мс. Ранит только клинок во время реза. */
export const CUT = { wind: 170, cut: 360, end: 640, reach: 1.85 };
export const CUTS = [{ damage: 24, push: 2.6 }, { damage: 24, push: 2.6 }, { damage: 34, push: 3.6 }];
const mix = (a: number, b: number, t: number) => a + (b - a) * t, soft = (t: number) => t * t * (3 - 2 * t);
/** Куда смотрит клинок относительно бойца: a — вбок (минус справа), e — вверх. 0 — справа налево, 1 — слева направо, 2 — сверху. Один расчёт у картинки и у сервера. */
export function blade(kind: number, ms: number): { a: number; e: number } {
  const [a0, e0, a1, e1] = [[-1.8, 0.4, 1.25, -0.12], [1.7, 0.4, -1.25, -0.12], [-0.25, 2.05, 0.08, -0.5]][kind] ?? [0, 0, 0, 0], ga = -0.25, ge = 0.95;
  if (ms < CUT.wind) { const t = soft(ms / CUT.wind); return { a: mix(ga, a0, t), e: mix(ge, e0, t) }; }
  if (ms < CUT.cut) { const t = ((ms - CUT.wind) / (CUT.cut - CUT.wind)) ** 1.35; return { a: mix(a0, a1, t), e: mix(e0, e1, t) }; }
  const t = soft(Math.min(1, (ms - CUT.cut) / (CUT.end - CUT.cut))); return { a: mix(a1, ga, t), e: mix(e1, ge, t) };
}
