import { AMMO_MAX, BIZ, BIZ_HOURS, CARS, DEALER, fits, GARAGE_MAX, HOMES, MISSIONS, PAINTS, SKINS, WEAPONS, type WeaponId } from './data';
import { isOrg, type OrgId, type Sex } from './orgs';

export const MAX_LEVEL = 50;
export interface OwnedCar { kind: string; color: number }
export interface Profile {
  v: 2; xp: number; cash: number; skin: number; skins: number[]; cars: OwnedCar[]; homes: string[];
  /** когда последний раз забрали кассу */
  biz: Record<string, number>;
  /** патроны; у биты 1 */
  guns: Partial<Record<WeaponId, number>>;
  /** пол выбирают один раз; null — ещё не выбран */
  sex: Sex | null; org: OrgId | ''; orgXp: number;
  missions: number; stats: { ko: number; down: number; jail: number; jobs: number; km: number };
}
export const START_CASH = 50_000;
const FREE = SKINS.flatMap((s, i) => (s.price ? [] : [i]));
export const fresh = (): Profile => ({ v: 2, xp: 0, cash: START_CASH, skin: 0, skins: [...FREE], sex: null, org: '', orgXp: 0, cars: [], homes: ['home-dorm'], biz: {}, guns: {}, missions: 0, stats: { ko: 0, down: 0, jail: 0, jobs: 0, km: 0 } });

export const need = (level: number) => 100 + 60 * (level - 1);
export function level(xp: number): { level: number; into: number; need: number } {
  let l = 1, into = xp;
  while (l < MAX_LEVEL && into >= need(l)) into -= need(l++);
  return { level: l, into, need: need(l) };
}

const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : d);

/**
 * Приводит сохранение к допустимому виду. guest — профиль пришёл из браузера, его могли подправить,
 * поэтому деньги и дорогое имущество ограничены.
 */
export function restore(raw: unknown, now: number, guest = false): Profile {
  const p = fresh(), d = raw as (Partial<Profile> & { v?: number }) | null;
  if (!d || typeof d !== 'object') return p;
  p.xp = int(d.xp, 0, 1e6, 0);
  // Прошлая версия игры хранила другую экономику: переносим только опыт.
  if (d.v !== 2) return p;
  p.cash = int(d.cash, 0, guest ? 3_000_000 : 1e12, START_CASH);
  p.sex = d.sex === 'm' || d.sex === 'f' ? d.sex : null;
  if (isOrg(d.org)) { p.org = d.org; p.orgXp = int(d.orgXp, 0, 1e6, 0); }
  p.skins = [...new Set([...FREE, ...(Array.isArray(d.skins) ? d.skins : [])])].filter((i) => Number.isInteger(i) && SKINS[i] && SKINS[i].price >= 0 && fits(i, p.sex));
  p.skin = p.skins.includes(d.skin as number) ? (d.skin as number) : p.skins[0];
  if (Array.isArray(d.cars)) p.cars = d.cars.filter((c) => c && typeof c === 'object' && DEALER.includes(c.kind) && (!guest || CARS[c.kind].price < 8e6)).slice(0, GARAGE_MAX).map((c) => ({ kind: c.kind, color: int(c.color, 0, PAINTS.length - 1, 0) }));
  if (Array.isArray(d.homes)) p.homes = HOMES.filter((h) => !h.price || (!guest && d.homes!.includes(h.id))).map((h) => h.id);
  for (const b of BIZ) { const t = d.biz?.[b.id]; if (typeof t === 'number' && (!guest || b.price < 1e6)) p.biz[b.id] = int(t, now - BIZ_HOURS * 3_600_000, now, now); }
  for (const w of ['bat', 'pistol', 'smg'] as const) if (typeof d.guns?.[w] === 'number') p.guns[w] = w === 'bat' ? 1 : int(d.guns[w], 0, AMMO_MAX, 0);
  p.missions = int(d.missions, 0, MISSIONS.length, 0);
  p.stats = { ko: int(d.stats?.ko, 0, 1e6, 0), down: int(d.stats?.down, 0, 1e6, 0), jail: int(d.stats?.jail, 0, 1e6, 0), jobs: int(d.stats?.jobs, 0, 1e6, 0), km: int(d.stats?.km, 0, 1e7, 0) };
  return p;
}
export const till = (p: Profile, id: string, now: number) => { const b = BIZ.find((x) => x.id === id), t = p.biz[id]; return b && t !== undefined ? Math.floor((b.income * Math.min(BIZ_HOURS * 60, Math.max(0, now - t) / 60_000))) : 0; };
export const hasGun = (p: Profile, w: WeaponId) => w === 'fist' || (w in WEAPONS && p.guns[w] !== undefined);
