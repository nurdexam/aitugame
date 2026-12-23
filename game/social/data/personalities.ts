import type { Personality, PersonalityId } from '../types';

/** gain > 1 — любит такой тон, gain < 1 — равнодушна, loss > 1 — обижается сильнее обычного. */
export const PERSONALITIES: Record<PersonalityId, Personality> = {
  witty_flirt: {
    title: 'дерзкая и игривая',
    moodMs: 60_000,
    reactions: {
      kind: { gain: 0.9, loss: 1, mood: 'happy' },
      joke: { gain: 1.2, loss: 0.8, mood: 'playful' },
      tease: { gain: 1.5, loss: 0.5, mood: 'playful' },
      flirt: { gain: 1.4, loss: 0.7, mood: 'playful' },
      honest: { gain: 1.1, loss: 1, mood: 'embarrassed' },
      support: { gain: 1, loss: 1, mood: 'happy' },
      rude: { gain: 1, loss: 1.1, mood: 'annoyed' },
      fail: { gain: 1, loss: 0.6, mood: 'playful' },
    },
  },
  joker: {
    title: 'юморная',
    moodMs: 50_000,
    reactions: {
      kind: { gain: 1, loss: 1, mood: 'happy' },
      joke: { gain: 1.6, loss: 0.4, mood: 'playful' },
      tease: { gain: 1.3, loss: 0.5, mood: 'playful' },
      flirt: { gain: 0.9, loss: 0.8, mood: 'embarrassed' },
      honest: { gain: 0.9, loss: 1, mood: 'neutral' },
      support: { gain: 1.1, loss: 1, mood: 'happy' },
      rude: { gain: 1, loss: 0.9, mood: 'annoyed' },
      fail: { gain: 1, loss: 0.3, mood: 'playful' },
    },
  },
  tsundere: {
    title: 'ворчливая и застенчивая',
    moodMs: 80_000,
    // Сначала оттаивает медленно, зато потом привязывается быстрее остальных.
    levelGain: { stranger: 0.8, acquaintance: 0.95, friend: 1.3, close: 1.5, romantic: 1.5 },
    reactions: {
      kind: { gain: 1, loss: 1, mood: 'embarrassed' },
      joke: { gain: 0.9, loss: 1.1, mood: 'neutral' },
      tease: { gain: 0.7, loss: 1.4, mood: 'annoyed' },
      flirt: { gain: 0.8, loss: 1.2, mood: 'embarrassed' },
      honest: { gain: 1.6, loss: 0.8, mood: 'happy' },
      support: { gain: 1.3, loss: 1, mood: 'embarrassed' },
      rude: { gain: 1, loss: 1.5, mood: 'annoyed' },
      fail: { gain: 1, loss: 1.2, mood: 'annoyed' },
    },
  },
  yandere: {
    title: 'влюблена по уши',
    moodMs: 60_000,
    reactions: {
      kind: { gain: 1.3, loss: 1, mood: 'happy' },
      joke: { gain: 1.2, loss: 0.7, mood: 'playful' },
      tease: { gain: 1.1, loss: 0.8, mood: 'playful' },
      flirt: { gain: 1.3, loss: 0.8, mood: 'embarrassed' },
      honest: { gain: 1.4, loss: 0.8, mood: 'happy' },
      support: { gain: 1.3, loss: 0.9, mood: 'happy' },
      rude: { gain: 1, loss: 1.3, mood: 'annoyed' },
      fail: { gain: 1, loss: 0.4, mood: 'playful' },
    },
  },
  supportive: {
    title: 'заботливая',
    moodMs: 70_000,
    reactions: {
      kind: { gain: 1.4, loss: 0.8, mood: 'happy' },
      joke: { gain: 1, loss: 0.8, mood: 'happy' },
      tease: { gain: 0.8, loss: 1, mood: 'embarrassed' },
      flirt: { gain: 0.9, loss: 0.9, mood: 'embarrassed' },
      honest: { gain: 1.4, loss: 0.6, mood: 'happy' },
      support: { gain: 1.5, loss: 0.7, mood: 'happy' },
      rude: { gain: 1, loss: 1.2, mood: 'neutral' },
      // Ошибки игрока прощает почти полностью.
      fail: { gain: 1, loss: 0.1, mood: 'neutral' },
    },
  },
};
