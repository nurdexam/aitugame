import { useSyncExternalStore } from 'react';
import type { DialogueView } from '../social/dialogue';
import type { Level, Mood, QuestStatus } from '../social/types';

export interface CompanionCard { id: string; name: string; trait: string; level: Level; mood: Mood; trust: number; affection: number }
export interface QuestCard { id: string; title: string; who: string; summary: string; status: QuestStatus; objectives: { text: string; done: number; count: number }[] }
export interface Toast { id: number; text: string; tone: 'good' | 'bad' | 'info' }

export interface SocialState {
  talk: (DialogueView & { card: CompanionCard }) | null;
  /** героиня рядом, с которой можно поговорить */
  near: CompanionCard | null;
  companions: CompanionCard[];
  quests: QuestCard[];
  toasts: Toast[];
  journal: boolean;
}

const initial: SocialState = { talk: null, near: null, companions: [], quests: [], toasts: [], journal: false };
let state = initial;
const listeners = new Set<() => void>();

export const social = {
  get: () => state,
  set(patch: Partial<SocialState>) { state = { ...state, ...patch }; listeners.forEach((l) => l()); },
  reset() { state = initial; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export const useSocial = () => useSyncExternalStore(social.subscribe, social.get, () => initial);
