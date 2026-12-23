import { freshEconomy, restoreEconomy, type Economy } from './tycoon';
import { SKILLS, skillById, type SkillId, type Skills } from './skills';

export const MAX_LEVEL = 20;
/** За что дают опыт. */
export const XP = { quest: 150, ride: 20, knockout: 60, dummy: 5, arena: 100, contract: 40 };
/** Манекены учат только новичков. */
export const DUMMY_MAX_LEVEL = 5;

export interface Profile { xp: number; skills: Skills; claimed: string[]; eco: Economy }

/** Опыт, нужный для перехода с уровня level на следующий. */
export const xpToNext = (level: number) => 60 + 35 * (level - 1);
const MAX_XP = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => xpToNext(i + 1)).reduce((a, b) => a + b, 0);

export function progress(xp: number): { level: number; into: number; need: number } {
  let level = 1, into = xp;
  while (level < MAX_LEVEL && into >= xpToNext(level)) into -= xpToNext(level++);
  return { level, into, need: level < MAX_LEVEL ? xpToNext(level) : 0 };
}

export const spent = (s: Skills) => Object.values(s).reduce((a, b) => a + (b ?? 0), 0);
export const freePoints = (p: Profile) => progress(p.xp).level - 1 - spent(p.skills);
export const freshProfile = (): Profile => ({ xp: 0, skills: {}, claimed: [], eco: freshEconomy() });

/** Почему навык нельзя взять; null — можно. */
export function blocked(p: Profile, id: string): string | null {
  const s = skillById(id);
  if (!s) return 'Нет такого навыка';
  if ((p.skills[s.id] ?? 0) >= s.ranks) return 'Изучено полностью';
  if (s.needs && (p.skills[s.needs.skill] ?? 0) < s.needs.rank) {
    return `Нужно: ${skillById(s.needs.skill)!.name}${s.needs.rank > 1 ? `, ранг ${s.needs.rank}` : ''}`;
  }
  return freePoints(p) > 0 ? null : 'Нет очков';
}

export function learn(p: Profile, id: string): boolean {
  if (blocked(p, id)) return false;
  p.skills[id as SkillId] = (p.skills[id as SkillId] ?? 0) + 1;
  return true;
}

export function addXp(p: Profile, n: number): number {
  const before = progress(p.xp).level;
  p.xp = Math.min(MAX_XP, p.xp + Math.max(0, Math.round(n)));
  return progress(p.xp).level - before;
}

/** Сохранение приходит из браузера, поэтому невозможные навыки отбрасываем: берём их заново по правилам дерева. */
export function restore(raw: unknown, quests: Set<string>): Profile {
  const p = freshProfile(), d = raw as Partial<Profile> | null;
  if (!d || typeof d !== 'object') return p;
  if (typeof d.xp === 'number' && Number.isFinite(d.xp)) p.xp = Math.min(MAX_XP, Math.max(0, Math.floor(d.xp)));
  if (Array.isArray(d.claimed)) p.claimed = [...new Set(d.claimed.filter((q) => quests.has(q)))];
  p.eco = restoreEconomy(d.eco);
  const want = d.skills && typeof d.skills === 'object' ? d.skills : {};
  for (let pass = 0; pass < SKILLS.length; pass++) for (const s of SKILLS) {
    const n = Number(want[s.id]) || 0;
    while ((p.skills[s.id] ?? 0) < n && learn(p, s.id));
  }
  return p;
}
