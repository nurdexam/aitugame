import type { JobId, WeaponId } from './data';
import type { Profile } from './profile';
import type { OrgId, Sex } from './orgs';
import type { SpellId } from './realm';

export const TICK_MS = 50;
/** Снимки уходят через тик: 10 раз в секунду. */
export const SEND_EVERY = 2;
export const MAX_PLAYERS = 32;
/** Клиент знает только о том, что ближе этого расстояния. */
export const VIEW = 190;

export type Role = 'player' | 'vip' | 'moderator' | 'admin';
/** По старшинству. */
export const ROLES: Role[] = ['player', 'vip', 'moderator', 'admin'];
export const ROLE_NAME: Record<Role, string> = { player: 'Игрок', vip: 'VIP', moderator: 'Модератор', admin: 'Админ' };
export const VIP_BONUS = 1.25;
/** Настройки из таблицы game_settings. */
export interface Rules { startCash: number; salary: number; business: number; xp: number; police: boolean; guns: boolean; pvp: boolean; news: string }
export const DEFAULT_RULES: Rules = { startCash: 50_000, salary: 1, business: 1, xp: 1, police: true, guns: true, pvp: true, news: '' };

export type Mood = 'walk' | 'ko' | 'aim' | 'talk' | 'fight' | 'block';
export interface PersonInfo { id: number; k: 'p'; name?: string; skin: number; hp: number; w: WeaponId; car: number; seat: number; mood: Mood; player?: boolean; cop?: boolean; stars?: number; role?: Role; emote: [string, number]; /** служба и звание на смене */ tag?: string; /** заморожен */ cold?: boolean }
export interface CarInfo { id: number; k: 'c'; kind: string; color: number; /** 0–4, 0 — разбита */ hp: number; driver: number; siren: boolean; owner?: number }
export type Info = PersonInfo | CarInfo;
/** id, x, y, z в сантиметрах, поворот в сотых радиана; у наклонённых машин ещё тангаж и крен */
export type Pos = [number, number, number, number, number, number?, number?];
export type Fx =
  | { k: 'shot'; id: number; x: number; y: number; z: number; w: WeaponId; hit: 0 | 1 | 2 }
  | { k: 'swing'; id: number; w: WeaponId; hit: boolean; /** вид удара мечом */ n?: number }
  /** n — номер снаряда; end — где он закончил полёт */
  | { k: 'cast'; id: number; s: SpellId; n: number; x: number; y: number; z: number; dx: number; dy: number; dz: number } | { k: 'end'; s: SpellId; n: number; x: number; y: number; z: number } | { k: 'block'; id: number; by: number; parry: boolean }
  | { k: 'hurt'; id: number; /** куда толкнуло и как сильно */ dx?: number; dz?: number; f?: number; by?: number } | { k: 'boom'; x: number; z: number } | { k: 'horn'; id: number };

export interface TaskView { title: string; text: string; x?: number; z?: number; r?: number; step: number; of: number; /** время сервера, когда выйдет срок */ until?: number; car?: string; /** что видно на месте */ fx?: 'fire' }
export interface Me { profile: Profile; hp: number; armor: number; stars: number; /** серверное время возрождения */ down: number; busted: boolean; role: Role; realm?: Fight; /** на смене в организации */ duty: boolean; /** образ, который видят другие */ look: number }
/** Состояние бойца на арене. */
export interface Fight { mana: number; score: number; /** до этого времени сервера действует холод */ cold: number; top: { name: string; score: number }[] }

export type Buy =
  | { what: 'gun'; id: WeaponId } | { what: 'ammo'; id: WeaponId } | { what: 'armor' } | { what: 'skin'; id: number } | { what: 'car'; id: string; color: number }
  | { what: 'food' } | { what: 'snack'; id: string } | { what: 'heal' } | { what: 'repair' } | { what: 'paint'; color: number } | { what: 'biz'; id: string } | { what: 'till'; id: string } | { what: 'home'; id: string };

export type ClientMsg =
  | { t: 'join'; name: string; skin: number; sex?: Sex; profile?: unknown; token?: string }
  | { t: 'm'; x: number; y: number; z: number; yaw: number; aim?: boolean }
  | { t: 'd'; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; v: number; steer: number }
  /** машину без игрока сбили: её полёт считает тот, кто ударил */
  | { t: 'shove'; id: number; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; v: number; force: number }
  | { t: 'enter'; id: number } | { t: 'exit'; x: number; z: number }
  | { t: 'atk'; yaw: number; pitch: number; n?: number } | { t: 'gun'; id: WeaponId }
  | { t: 'crash'; dmg: number } | { t: 'bump'; id: number; vx: number; vz: number } | { t: 'run'; id: number }
  | { t: 'buy'; buy: Buy; poi: string }
  | { t: 'job'; id: JobId } | { t: 'mission' } | { t: 'quit' }
  | { t: 'garage'; i: number } | { t: 'siren' } | { t: 'horn' }
  | { t: 'org'; do: 'join' | 'leave' | 'duty' | 'call' | 'help'; id?: OrgId }
  /** войти в здание или выйти: id точки у двери */
  | { t: 'door'; id: string } | { t: 'regal' }
  | { t: 'portal' } | { t: 'cast'; id: SpellId; yaw: number; pitch: number }
  | { t: 'emote'; id: string } | { t: 'chat'; text: string };

export type ServerMsg =
  | { t: 'welcome'; id: number; now: number } | { t: 'full' } | { t: 'moved' } | { t: 'out'; why: string } | { t: 'rules'; rules: Rules }
  | { t: 's'; now: number; p: Pos[]; i?: Info[]; g?: number[]; f?: Fx[] }
  | { t: 'me'; me: Me } | { t: 'task'; task: TaskView | null }
  | { t: 'tp'; x: number; z: number; yaw: number }
  | { t: 'push'; vx: number; vz: number; vy?: number }
  | { t: 'toast'; text: string; good?: boolean } | { t: 'big'; title: string; text: string; good: boolean }
  /** результат записи в облако */
  | { t: 'cloud'; ok: boolean }
  | { t: 'chat'; from: string; text: string; role?: Role }
  | { t: 'online'; list: { id: number; name: string; level: number; stars: number; role: Role }[] };

export const EMOTES: Record<string, string> = { wave: 'Помахать', clap: 'Хлопать', dance: 'Танцевать', cheer: 'Радоваться', phone: 'Говорить по телефону' };
export const STARS = [20, 60, 130, 240, 400];
export const starsOf = (heat: number) => STARS.filter((s) => heat >= s).length;
