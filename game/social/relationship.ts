import type { EventBus } from './eventBus';
import { LEVELS, type CompanionDef, type Effects, type Level, type Mood, type Personality, type PersonalityId, type SocialEvents, type Tone } from './types';

export interface RelationState {
  trust: number;
  affection: number;
  mood: Mood;
  moodUntil: number;
  level: Level;
  flags: string[];
  /** Сколько раз и когда игрок делал одно и то же: защита от накрутки. */
  seen: Record<string, { n: number; at: number }>;
}

export const LEVEL_RULES: Record<Level, { trust: number; affection: number; flag?: string }> = {
  stranger: { trust: 0, affection: 0 },
  acquaintance: { trust: 12, affection: 6 },
  friend: { trust: 32, affection: 25 },
  close: { trust: 58, affection: 50 },
  // Одних очков мало: нужен явный взаимный выбор в диалоге.
  romantic: { trust: 75, affection: 75, flag: 'romance:yes' },
};
/** Уровень теряется, только если показатели упали заметно ниже порога. */
const SLACK = 6;
const REPEAT_MS = 45_000;
const clamp = (n: number) => Math.round(Math.max(0, Math.min(100, n)) * 10) / 10;
export const rank = (l: Level) => LEVELS.indexOf(l);

export const freshRelation = (): RelationState =>
  ({ trust: 0, affection: 0, mood: 'neutral', moodUntil: 0, level: 'stranger', flags: [], seen: {} });

export class RelationshipManager {
  private states = new Map<string, RelationState>();

  constructor(
    private cast: Map<string, CompanionDef>,
    private personalities: Record<PersonalityId, Personality>,
    private bus: EventBus<SocialEvents>,
  ) {
    for (const id of cast.keys()) this.states.set(id, freshRelation());
  }

  get(id: string): RelationState {
    const s = this.states.get(id);
    if (!s) throw new Error(`Неизвестный компаньон: ${id}`);
    return s;
  }

  has(id: string, flag: string) { return this.get(id).flags.includes(flag); }

  /** Применяет последствия с поправкой на характер. tag включает защиту от повторов. */
  apply(id: string, e: Effects, now: number, tone?: Tone, tag?: string) {
    const s = this.get(id), p = this.personalities[this.cast.get(id)!.personality];
    const r = tone && p.reactions[tone];
    let repeat = 1;
    if (tag) {
      const last = s.seen[tag];
      if (last && now - last.at < REPEAT_MS) repeat = 0.25;
      s.seen[tag] = { n: (last?.n ?? 0) + 1, at: now };
    }
    const scale = (v = 0) => (v >= 0 ? v * (r?.gain ?? 1) * (p.levelGain?.[s.level] ?? 1) * repeat : v * (r?.loss ?? 1));
    const trust = clamp(s.trust + scale(e.trust)), affection = clamp(s.affection + scale(e.affection));
    const dTrust = Math.round((trust - s.trust) * 10) / 10, dAffection = Math.round((affection - s.affection) * 10) / 10;
    s.trust = trust;
    s.affection = affection;
    for (const f of e.flags ?? []) if (!s.flags.includes(f)) s.flags.push(f);
    if (dTrust || dAffection) this.bus.emit('stats', { id, trust, affection, dTrust, dAffection });
    const mood = e.mood ?? r?.mood;
    if (mood) this.setMood(id, mood, now);
    this.refreshLevel(id);
  }

  setMood(id: string, mood: Mood, now: number) {
    const s = this.get(id);
    s.moodUntil = now + this.personalities[this.cast.get(id)!.personality].moodMs;
    if (s.mood === mood) return;
    s.mood = mood;
    this.bus.emit('mood', { id, mood });
  }

  /** Настроение со временем остывает до нейтрального. */
  update(now: number) {
    for (const [id, s] of this.states) if (s.mood !== 'neutral' && now >= s.moodUntil) {
      s.mood = 'neutral';
      this.bus.emit('mood', { id, mood: 'neutral' });
    }
  }

  private refreshLevel(id: string) {
    const s = this.get(id);
    const meets = (l: Level, slack: number) => {
      const q = LEVEL_RULES[l];
      return s.trust >= q.trust - slack && s.affection >= q.affection - slack && (!q.flag || s.flags.includes(q.flag));
    };
    let to: Level = 'stranger';
    for (const l of LEVELS) if (meets(l, rank(l) <= rank(s.level) ? SLACK : 0)) to = l;
    if (to === s.level) return;
    const from = s.level;
    s.level = to;
    this.bus.emit('level', { id, from, to });
  }

  export() { return Object.fromEntries(this.states); }

  import(data: Record<string, Partial<RelationState>>) {
    for (const id of this.states.keys()) {
      const d = data[id];
      if (!d || typeof d !== 'object') continue;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v) : 0);
      this.states.set(id, {
        ...freshRelation(), trust: num(d.trust), affection: num(d.affection),
        level: LEVELS.includes(d.level as Level) ? (d.level as Level) : 'stranger',
        flags: Array.isArray(d.flags) ? d.flags.filter((f) => typeof f === 'string') : [],
        seen: d.seen && typeof d.seen === 'object' ? d.seen : {},
      });
    }
  }
}
