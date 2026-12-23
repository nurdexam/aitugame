import type { ArenaState } from '../rpg/arena';
import type { Fx, Vitals } from '../rpg/combat';
import type { Profile } from '../rpg/profile';
import type { Gear } from '../rpg/tycoon';
import type { Emote } from '../social/types';
import type { Delta } from './delta';
import type { RidePhase } from './balloonRide';

export const TICK_MS = 50;
/** Радиус, на котором доступна E. Сервер даёт небольшой запас на задержку сети. */
export const INTERACT_RANGE = 3;
export const MAX_PLAYERS = 24;

export type NpcMode = 'idle' | 'walk' | 'notice' | 'follow' | 'ride' | 'talk';

/** n растёт с каждым жестом: так клиент отличает новый жест от уже показанного. */
export interface EmoteState { kind: Emote | ''; n: number; /** с каким игроком */ who?: number }

export interface PlayerState {
  id: number; name: string; color: number;
  x: number; y: number; z: number; yaw: number;
  air: boolean;
  /** миллисекунд до готовности E */
  cd: number;
  emote: EmoteState;
  v: Vitals;
}

export interface NpcState {
  id: number;
  x: number; y: number; z: number; yaw: number;
  mode: NpcMode;
  ride: RidePhase;
  /** id игрока, за которым идёт или к которому привязан шар */
  owner: number;
  /** миллисекунд полёта осталось */
  left: number;
  say: string;
  emote: EmoteState;
}

export type ClientMsg =
  | { t: 'join'; name: string; color: number; profile?: unknown }
  | { t: 'move'; x: number; y: number; z: number; yaw: number; air: boolean }
  | { t: 'interact'; npc: number }
  | { t: 'attack'; yaw: number }
  | { t: 'throw'; yaw: number; pitch: number }
  | { t: 'ult' }
  | { t: 'buy'; i: number; n: number }
  | { t: 'forge'; what: Gear }
  | { t: 'rebirth' }
  | { t: 'skill'; id: string }
  | { t: 'respec' }
  | { t: 'peace'; on: boolean }
  | { t: 'arena' }
  | { t: 'quest'; id: string }
  | { t: 'respawn' }
  | { t: 'talk'; npc: number; on: boolean }
  | { t: 'emote'; npc: number; emote: Emote };

export type ServerMsg =
  | { t: 'welcome'; id: number }
  | { t: 'full' }
  | { t: 'profile'; profile: Profile }
  | { t: 'snap'; players: Delta<PlayerState>; npcs: Delta<NpcState>; fx: Fx[]; dummies?: number[]; arena?: ArenaState };

export const COATS = ['#f2a33a', '#3fa7a0', '#d95d5d', '#7a6bd1', '#5b8f4a', '#e7e0d2'];

export interface CastMember { name: string; job: string; age: number }

/** Все спутники — взрослые оригинальные персонажи. Порядок совпадает с моделями в models.ts. */
export const CAST: CastMember[] = [
  { name: 'Рин', job: 'механик шаров', age: 26 },
  { name: 'Юна', job: 'астроном', age: 29 },
  { name: 'Сора', job: 'диджей', age: 24 },
  { name: 'Хана', job: 'ботаник', age: 31 },
  { name: 'Мика', job: 'курьер', age: 25 },
  { name: 'Рэй', job: 'капитан', age: 33 },
  { name: 'Амир', job: 'модельер', age: 27 },
];
