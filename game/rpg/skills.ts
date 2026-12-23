/** Дерево улучшений. Чтобы добавить навык, допиши его сюда и учти в derive(). */
export type Branch = 'fight' | 'wind' | 'heart';
export type SkillId =
  | 'heavy' | 'quick' | 'reach' | 'triple'
  | 'runner' | 'spring' | 'dash' | 'double'
  | 'health' | 'regen' | 'parcel' | 'team' | 'second';

export interface Skill {
  id: SkillId;
  branch: Branch;
  name: string;
  /** что даёт один ранг */
  text: string;
  ranks: number;
  needs?: { skill: SkillId; rank: number };
}

export const BRANCHES: Record<Branch, { name: string; motto: string }> = {
  fight: { name: 'Клинок', motto: 'Бить больнее, чаще и дальше' },
  wind: { name: 'Ветер', motto: 'Бегать, прыгать, исчезать' },
  heart: { name: 'Сердце', motto: 'Держаться и не сдаваться' },
};

export const SKILLS: Skill[] = [
  { id: 'heavy', branch: 'fight', name: 'Острая заточка', text: 'Урон клинком +10%', ranks: 3 },
  { id: 'quick', branch: 'fight', name: 'Лёгкая рука', text: 'Удары на 8% чаще', ranks: 3, needs: { skill: 'heavy', rank: 1 } },
  { id: 'reach', branch: 'fight', name: 'Длинный клинок', text: 'Дальность удара +0,3 блока', ranks: 2, needs: { skill: 'quick', rank: 1 } },
  { id: 'triple', branch: 'fight', name: 'Третий лишний', text: 'Каждое третье попадание подряд: +60% урона и сильный отброс', ranks: 1, needs: { skill: 'reach', rank: 1 } },

  { id: 'runner', branch: 'wind', name: 'Срочная доставка', text: 'Скорость +5%', ranks: 3 },
  { id: 'spring', branch: 'wind', name: 'Пружинные ботинки', text: 'Прыжок сильнее на 5%', ranks: 2, needs: { skill: 'runner', rank: 1 } },
  { id: 'dash', branch: 'wind', name: 'Рывок', text: 'Клавиша C: бросок вперёд раз в 3 секунды', ranks: 1, needs: { skill: 'runner', rank: 2 } },
  { id: 'double', branch: 'wind', name: 'Второе дыхание ветра', text: 'Ещё один прыжок в воздухе', ranks: 1, needs: { skill: 'spring', rank: 2 } },

  { id: 'health', branch: 'heart', name: 'Плотный завтрак', text: 'Здоровье +15', ranks: 3 },
  { id: 'regen', branch: 'heart', name: 'Чай с собой', text: 'Восстановление быстрее на 40%', ranks: 2, needs: { skill: 'health', rank: 1 } },
  { id: 'parcel', branch: 'heart', name: 'Хрупкое, не бросать', text: 'Урон посылкой +15%', ranks: 3, needs: { skill: 'health', rank: 1 } },
  { id: 'team', branch: 'heart', name: 'Группа поддержки', text: 'Пока с тобой идёт девушка, урон по тебе −12%', ranks: 1, needs: { skill: 'regen', rank: 1 } },
  { id: 'second', branch: 'heart', name: 'Рано списали', text: 'Раз в минуту переживаешь последний удар с 25 здоровья', ranks: 1, needs: { skill: 'health', rank: 3 } },
];

export type Skills = Partial<Record<SkillId, number>>;
export const skillById = (id: string) => SKILLS.find((s) => s.id === id);

export interface Stats {
  maxHp: number; melee: number; meleeMs: number; range: number; triple: boolean;
  throwDamage: number; speed: number; jump: number; dash: boolean; doubleJump: boolean;
  regen: number; team: boolean; secondWind: boolean;
}

export function derive(s: Skills, gear = { blade: 0, cloak: 0 }): Stats {
  const r = (id: SkillId) => s[id] ?? 0;
  return {
    maxHp: 100 + r('health') * 15 + gear.cloak * 4,
    melee: 18 * (1 + r('heavy') * 0.1) * (1 + gear.blade * 0.03),
    meleeMs: 560 * (1 - r('quick') * 0.08),
    range: 2.7 + r('reach') * 0.3,
    triple: r('triple') > 0,
    throwDamage: 14 * (1 + r('parcel') * 0.15),
    speed: 1 + r('runner') * 0.05,
    jump: 1 + r('spring') * 0.05,
    dash: r('dash') > 0,
    doubleJump: r('double') > 0,
    regen: 4 * (1 + r('regen') * 0.4),
    team: r('team') > 0,
    secondWind: r('second') > 0,
  };
}
