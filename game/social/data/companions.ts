import type { CompanionDef } from '../types';

/** Порядок совпадает с CAST в game/shared/protocol.ts. */
export const COMPANIONS: CompanionDef[] = [
  { id: 'rin', name: 'Рин', personality: 'tsundere' },
  { id: 'yuna', name: 'Юна', personality: 'supportive' },
  { id: 'sora', name: 'Сора', personality: 'witty_flirt' },
  { id: 'hana', name: 'Хана', personality: 'supportive' },
  { id: 'mika', name: 'Мика', personality: 'joker' },
  { id: 'rey', name: 'Рэй', personality: 'witty_flirt' },
  { id: 'amir', name: 'Амир', personality: 'yandere' },
];
