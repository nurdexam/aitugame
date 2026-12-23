import { useSyncExternalStore } from 'react';
import type { ArenaState } from '../rpg/arena';
import type { Vitals } from '../rpg/combat';
import { freshProfile, type Profile } from '../rpg/profile';

export interface RpgState {
  profile: Profile;
  me: Vitals | null;
  board: { id: number; name: string; v: Vitals }[];
  arena: ArenaState;
  feed: { id: number; text: string }[];
  /** когда пришёл profile, по performance.now() */
  profileAt: number;
  tree: boolean;
  biz: boolean;
  /** секунд до следующего броска и рывка */
  throwIn: number;
  dashIn: number;
  hurt: number;
  downBy: string;
  banner: { id: number; text: string } | null;
}
const initial: RpgState = { profile: freshProfile(), me: null, board: [], arena: { phase: 'lobby', left: 0, members: [], winner: 0 }, feed: [], profileAt: 0, tree: false, biz: false, throwIn: 0, dashIn: 0, hurt: 0, downBy: '', banner: null };
let state = initial;
const listeners = new Set<() => void>();
export const rpg = {
  get: () => state,
  set(p: Partial<RpgState>) { state = { ...state, ...p }; listeners.forEach((l) => l()); },
  reset() { state = initial; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useRpg = () => useSyncExternalStore(rpg.subscribe, rpg.get, () => initial);
