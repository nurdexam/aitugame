import type { Condition, Effects, Emote, Tone } from '../types';

export interface Gesture {
  /** Строки одной группы равноправны: берётся случайная. */
  group: string;
  emote: Emote;
  when?: Condition;
  /** только если давно не здоровались */
  greeting?: boolean;
  tone?: Tone;
  effects?: Effects;
}

/** Таблица триггеров для кнопки жеста. Читается сверху вниз, побеждает первая подходящая группа. */
export const GESTURES: Gesture[] = [
  { group: 'annoyed', emote: 'huff', when: { mood: ['annoyed'] } },
  { group: 'greet', emote: 'wave', greeting: true, tone: 'kind', effects: { trust: 1, affection: 1 } },
  { group: 'shy', emote: 'blush', when: { mood: ['embarrassed'] }, effects: { affection: 0.5 } },
  { group: 'romantic', emote: 'blush', when: { minLevel: 'romantic' }, tone: 'flirt', effects: { affection: 1 } },
  { group: 'romantic', emote: 'laugh', when: { minLevel: 'romantic' }, tone: 'joke', effects: { affection: 1 } },
  { group: 'romantic', emote: 'cheer', when: { minLevel: 'romantic' }, tone: 'support', effects: { trust: 1 } },
  { group: 'playful', emote: 'tease', when: { mood: ['playful'], minLevel: 'acquaintance' }, tone: 'tease', effects: { affection: 1 } },
  { group: 'playful', emote: 'laugh', when: { mood: ['playful'], minLevel: 'acquaintance' }, tone: 'joke', effects: { affection: 1 } },
  { group: 'friend', emote: 'highfive', when: { minLevel: 'friend' }, tone: 'joke', effects: { trust: 1, affection: 1 } },
  { group: 'friend', emote: 'cheer', when: { minLevel: 'friend' }, tone: 'support', effects: { trust: 1, affection: 0.5 } },
  { group: 'polite', emote: 'highfive', when: { minLevel: 'acquaintance' }, tone: 'kind', effects: { trust: 0.5, affection: 0.5 } },
  { group: 'fallback', emote: 'wave' },
];
