import type { Quest } from '../types';

export const QUESTS: Quest[] = [
  {
    id: 'sora_vinyl', companion: 'sora', title: 'Потерянный бит',
    summary: 'Ветер унёс три пластинки Соры. Без них вечер пройдёт в тишине.',
    unlock: { minLevel: 'friend' },
    item: { id: 'vinyl', label: 'пластинка', color: '#38b6d8', at: [[-9, 14], [18, 10], [-20, -6]] },
    objectives: [{ id: 'find', text: 'Найди пластинки', action: 'item', target: 'vinyl', count: 3 }],
    reward: { trust: 12, affection: 14, flags: ['sora:has_vinyl'] },
  },
  {
    id: 'sora_edge', companion: 'sora', title: 'Сет на краю света',
    summary: 'Сора хочет сыграть там, где кончается остров.',
    unlock: { minLevel: 'close', questDone: ['sora_vinyl'] },
    objectives: [
      { id: 'edge', text: 'Приведи Сору на край острова', action: 'place', target: 'edge', count: 1 },
      { id: 'fly', text: 'Полетай с ней все 10 секунд', action: 'ride.completed', count: 1 },
    ],
    reward: { trust: 14, affection: 16, flags: ['sora:edge_set'] },
  },
  {
    id: 'mika_letters', companion: 'mika', title: 'Письма без адреса',
    summary: 'Мика споткнулась и теперь утверждает, что это была «воздушная рассылка».',
    unlock: { minLevel: 'friend' },
    item: { id: 'letter', label: 'письмо', color: '#ffcc4d', at: [[10, 16], [-16, 4], [6, -20], [22, -6]] },
    objectives: [{ id: 'find', text: 'Собери письма', action: 'item', target: 'letter', count: 4 }],
    reward: { trust: 12, affection: 12, flags: ['mika:letters'] },
  },
  {
    id: 'mika_record', companion: 'mika', title: 'Рекорд острова',
    summary: 'Мика решила, что доставка по воздуху должна подпрыгивать.',
    unlock: { minLevel: 'close', questDone: ['mika_letters'] },
    objectives: [
      { id: 'jump', text: 'Прыгни, пока Мика на шаре', action: 'ride.jump', count: 6 },
      { id: 'five', text: 'Обменяйся с ней жестом', action: 'gesture', count: 2 },
    ],
    reward: { trust: 14, affection: 14, flags: ['mika:record'] },
  },
  {
    id: 'rin_gears', companion: 'rin', title: 'Это не просьба',
    summary: 'Рин потеряла шестерёнки. Признавать это вслух она отказывается.',
    unlock: { minLevel: 'friend' },
    item: { id: 'gear', label: 'шестерёнка', color: '#d2693c', at: [[17, -4], [4, -14], [22, -16], [-8, -10]] },
    objectives: [{ id: 'find', text: 'Найди шестерёнки', action: 'item', target: 'gear', count: 4 }],
    reward: { trust: 12, affection: 10, flags: ['rin:gears'] },
  },
  {
    id: 'rin_test', companion: 'rin', title: 'Испытательный полёт',
    summary: 'Новому шару нужен испытатель. Рин делает вид, что выбрала тебя наугад.',
    unlock: { minLevel: 'close', questDone: ['rin_gears'] },
    objectives: [
      { id: 'shop', text: 'Приведи Рин в мастерскую', action: 'place', target: 'workshop', count: 1 },
      { id: 'fly', text: 'Полетай с ней все 10 секунд', action: 'ride.completed', count: 2 },
    ],
    reward: { trust: 14, affection: 14, flags: ['rin:test_pilot'] },
  },
  {
    id: 'hana_seeds', companion: 'hana', title: 'Сад на ветру',
    summary: 'Семена разлетелись по острову. Хана не расстроена, но сад сам себя не посадит.',
    unlock: { minLevel: 'friend' },
    item: { id: 'seed', label: 'мешочек семян', color: '#7fae5b', at: [[-14, 12], [-24, 14], [8, 22]] },
    objectives: [{ id: 'find', text: 'Собери мешочки семян', action: 'item', target: 'seed', count: 3 }],
    reward: { trust: 12, affection: 12, flags: ['hana:garden'] },
  },
  {
    id: 'hana_walk', companion: 'hana', title: 'Прогулка без спешки',
    summary: 'Хана хочет посмотреть, где приживётся сад.',
    unlock: { minLevel: 'close', questDone: ['hana_seeds'] },
    objectives: [
      { id: 'grove', text: 'Сходите вместе в рощу', action: 'place', target: 'grove', count: 1 },
      { id: 'plaza', text: 'Вернитесь вместе на площадь', action: 'place', target: 'plaza', count: 1 },
    ],
    reward: { trust: 14, affection: 14, flags: ['hana:walk'] },
  },
];
