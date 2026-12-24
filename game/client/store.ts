import { useSyncExternalStore } from 'react';
import { fresh } from '../city/profile';
import { DEFAULT_RULES, type Me, type Role, type Rules, type TaskView } from '../city/protocol';

export interface State {
  phase: 'menu' | 'play'; locked: boolean; online: boolean; full: boolean; moved: boolean; fps: number; muted: boolean;
  me: Me; myId: number; task: TaskView | null;
  /** открытое окно: магазин (id точки), телефон, карта, чат */
  panel: string; poi: string;
  prompt: { key: string; text: string } | null;
  car: { name: string; speed: number; hp: number; seat: number } | null;
  weapon: string; aim: boolean; clock: string; street: string;
  toasts: { id: number; text: string; good: boolean }[];
  big: { title: string; text: string; good: boolean; id: number } | null;
  chat: { id: number; from: string; text: string; role?: Role }[]; rules: Rules; out: string;
  online_: { id: number; name: string; level: number; stars: number; role: Role }[];
  /** время последней записи в облако, bad — ошибка, пусто — гость */
  cloud: string; hurt: number; /** когда снова можно колдовать, performance.now() */ waits: Record<string, number>; way: { x: number; z: number } | null;
}
const initial: State = {
  phase: 'menu', locked: false, online: false, full: false, moved: false, fps: 0, muted: false,
  me: { profile: fresh(), hp: 100, armor: 0, stars: 0, down: 0, busted: false, role: 'player', duty: false, look: 0 }, myId: 0, task: null, panel: '', poi: '', prompt: null, car: null, weapon: 'fist', aim: false, clock: '12:00', street: '',
  toasts: [], big: null, chat: [], rules: DEFAULT_RULES, out: '', online_: [], cloud: '', hurt: 0, waits: {}, way: null,
};
let state = initial, n = 0;
const listeners = new Set<() => void>();
const same = (a: unknown, b: unknown) => Object.is(a, b) || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

export const game = {
  get: () => state,
  set(patch: Partial<State>) {
    if ((Object.keys(patch) as (keyof State)[]).every((k) => same(state[k], patch[k]))) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  toast(text: string, good = false) {
    const id = ++n;
    game.set({ toasts: [...state.toasts, { id, text, good }].slice(-4) });
    setTimeout(() => game.set({ toasts: state.toasts.filter((t) => t.id !== id) }), 4200);
  },
  say(from: string, text: string, role?: Role) { game.set({ chat: [...state.chat, { id: ++n, from, text, role }].slice(-40) }); },
  reset() { state = initial; listeners.forEach((l) => l()); },
};
export const useGame = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, game.get, () => initial);
