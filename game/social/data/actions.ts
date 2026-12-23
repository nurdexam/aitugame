import type { ActionName, Effects, Tone } from '../types';

/** Как поступки в мире влияют на отношения. Чего здесь нет, то важно только для квестов. */
export const ACTIONS: Partial<Record<ActionName, { tone: Tone; effects: Effects }>> = {
  'ride.completed': { tone: 'joke', effects: { trust: 3, affection: 3 } },
  'ride.cancelled': { tone: 'fail', effects: { trust: -1, affection: -1 } },
  fall: { tone: 'fail', effects: { trust: -0.5 } },
};
