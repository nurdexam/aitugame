import { useSyncExternalStore } from 'react';
import type { RidePhase } from '../shared/balloonRide';

export interface HudState {
  phase: 'menu' | 'play';
  locked: boolean;
  online: boolean;
  full: boolean;
  fps: number;
  /** расстояние до ближайшей свободной героини, блоков */
  distance: number | null;
  nearName: string;
  canInteract: boolean;
  /** фаза моего полёта с девушкой */
  ride: RidePhase;
  /** секунд до готовности E после полёта */
  cooldown: number;
  /** секунд полёта осталось */
  timeLeft: number;
  passenger: string;
  met: number[];
  players: { id: number; name: string; color: number }[];
  me: number;
  muted: boolean;
}

const initial: HudState = {
  phase: 'menu', locked: false, online: false, full: false, fps: 0, distance: null, nearName: '',
  canInteract: false, ride: 'idle', cooldown: 0, timeLeft: 0, passenger: '', met: [], players: [], me: 0, muted: false,
};

let state = initial;
const listeners = new Set<() => void>();

export const hud = {
  get: () => state,
  set(patch: Partial<HudState>) {
    let changed = false;
    for (const k of Object.keys(patch) as (keyof HudState)[]) if (!Object.is(state[k], patch[k])) changed = true;
    if (!changed) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  reset() { state = initial; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export const useHud = () => useSyncExternalStore(hud.subscribe, hud.get, () => initial);
