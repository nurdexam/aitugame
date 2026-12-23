/** Общие типы системы компаньонов. Здесь нет ни логики, ни контента. */
export type PersonalityId = 'witty_flirt' | 'joker' | 'tsundere' | 'supportive' | 'yandere';
export type Mood = 'neutral' | 'happy' | 'annoyed' | 'embarrassed' | 'playful';
export const LEVELS = ['stranger', 'acquaintance', 'friend', 'close', 'romantic'] as const;
export type Level = (typeof LEVELS)[number];
export const EMOTES = ['wave', 'highfive', 'laugh', 'blush', 'tease', 'cheer', 'huff', 'hug', 'kiss', 'help'] as const;
export type Emote = (typeof EMOTES)[number];
/** Тон ответа или поступка: характер решает, как к нему отнестись. */
export type Tone = 'kind' | 'joke' | 'tease' | 'flirt' | 'honest' | 'support' | 'rude' | 'fail';
export type BarkContext = 'explore' | 'idle' | 'combat' | 'fall' | 'item' | 'reunion';

export interface Personality {
  title: string;
  /** gain — множитель прироста, loss — множитель потерь, mood — настроение после */
  reactions: Record<Tone, { gain: number; loss: number; mood?: Mood }>;
  /** добавочный множитель прироста на уровне отношений */
  levelGain?: Partial<Record<Level, number>>;
  /** сколько держится настроение, мс */
  moodMs: number;
}

/** Все заданные поля должны выполняться одновременно. */
export interface Condition {
  minLevel?: Level;
  maxLevel?: Level;
  mood?: Mood[];
  personality?: PersonalityId[];
  minTrust?: number;
  minAffection?: number;
  flags?: string[];
  notFlags?: string[];
  questAvailable?: string;
  questReady?: string;
  questDone?: string[];
}

export interface Effects {
  trust?: number;
  affection?: number;
  mood?: Mood;
  /** Флаги — это память персонажа о выборах игрока. */
  flags?: string[];
  emote?: Emote;
  startQuest?: string;
  completeQuest?: string;
}

export interface Line { text: string; when?: Condition }
export interface Choice { text: string; tone?: Tone; when?: Condition; effects?: Effects; next?: string }
export interface DialogueNode { say: string | Line[]; emote?: Emote; choices?: Choice[]; next?: string }

export interface Dialogue {
  id: string;
  /** Кто может вести диалог: конкретные героини или все с этим характером. */
  companions?: string[];
  personality?: PersonalityId;
  priority: number;
  once?: boolean;
  /** не предлагать снова столько миллисекунд после ответа (например, «давай позже») */
  retryMs?: number;
  when?: Condition;
  /** первый узел всегда называется start */
  nodes: { start: DialogueNode } & Record<string, DialogueNode>;
}

export type ActionName = 'item' | 'place' | 'gesture' | 'ride.completed' | 'ride.cancelled' | 'ride.jump' | 'fall';
export interface GameAction { name: ActionName; companion?: string; target?: string }

export interface Objective { id: string; text: string; action: ActionName; target?: string; count: number }
export interface QuestItem { id: string; label: string; color: string; at: [number, number][] }
export interface Quest {
  id: string;
  companion: string;
  title: string;
  summary: string;
  unlock: Condition;
  objectives: Objective[];
  item?: QuestItem;
  reward: { trust: number; affection: number; flags?: string[] };
}
export type QuestStatus = 'locked' | 'available' | 'active' | 'ready' | 'done';

export interface CompanionDef { id: string; name: string; personality: PersonalityId }

export interface SocialEvents {
  stats: { id: string; trust: number; affection: number; dTrust: number; dAffection: number };
  level: { id: string; from: Level; to: Level };
  mood: { id: string; mood: Mood };
  emote: { id: string; emote: Emote };
  bark: { id: string; text: string; context: BarkContext };
  dialogue: { id: string | null };
  quest: { quest: string; status: QuestStatus };
  progress: { quest: string; objective: string; count: number };
}
