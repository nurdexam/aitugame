/** Экономика: предприятия, кузница, контракты и перерождение. Чистые функции, время приходит снаружи. */
export interface Business { name: string; text: string; cost: number; income: number }
export const BUSINESSES: Business[] = [
  { name: 'Лавка шариков', text: 'Маленький прилавок на площади', cost: 10, income: 0.5 },
  { name: 'Почта Мики', text: 'Письма долетают. Почти все', cost: 120, income: 5 },
  { name: 'Сад Ханы', text: 'Цветы на продажу и для души', cost: 1_500, income: 45 },
  { name: 'Ателье «Амир»', text: 'Плащи, броши, одна лишняя рюша', cost: 18_000, income: 380 },
  { name: 'Радио Соры', text: 'Музыка и реклама шариков', cost: 220_000, income: 3_200 },
  { name: 'Обсерватория Юны', text: 'Экскурсии к звёздам', cost: 2_800_000, income: 28_000 },
  { name: 'Верфь Рэй', text: 'Летающие корабли под ключ', cost: 35_000_000, income: 250_000 },
];
const GROWTH = 1.15;
/** На этих количествах доход предприятия удваивается. */
export const MILESTONES = [10, 25, 50, 100, 200];
export const REBIRTH_AT = 1_000_000;
export const FEATHER_BONUS = 0.1;
export const GEAR_MAX = 10;
const OFFLINE_MAX_MS = 8 * 3_600_000;
const OFFLINE_RATE = 0.5;
const CAP = 1e200;

export type Gear = 'blade' | 'cloak';
export const GEAR: Record<Gear, { name: string; text: string }> = {
  blade: { name: 'Клинок ветра', text: 'Урон +3% за уровень, меняется сияние' },
  cloak: { name: 'Плащ курьера', text: 'Здоровье +4 за уровень' },
};

export type Deed = 'ko' | 'ride' | 'dummy' | 'parcel' | 'arena' | 'hit';
export interface Contract { text: string; deed: Deed; count: number }
export const CONTRACTS: Contract[] = [
  { text: 'Попади клинком по сопернику или манекену', deed: 'hit', count: 15 },
  { text: 'Повали тренировочные манекены', deed: 'dummy', count: 4 },
  { text: 'Попади посылкой', deed: 'parcel', count: 3 },
  { text: 'Долети на шаре до конца', deed: 'ride', count: 2 },
  { text: 'Отправь соперников в нокаут', deed: 'ko', count: 3 },
  { text: 'Выиграй раунд на арене', deed: 'arena', count: 1 },
];

export interface Economy {
  coins: number;
  /** заработано с последнего перерождения */
  earned: number;
  owned: number[];
  feathers: number;
  rebirths: number;
  gear: Record<Gear, number>;
  contracts: { id: number; done: number }[];
  /** сколько накапало, пока игрока не было */
  away: number;
}

export const freshEconomy = (): Economy => ({
  coins: 15, earned: 0, owned: BUSINESSES.map(() => 0), feathers: 0, rebirths: 0,
  gear: { blade: 0, cloak: 0 }, contracts: [0, 1, 3].map((id) => ({ id, done: 0 })), away: 0,
});

export const multiplier = (e: Economy) => 1 + e.feathers * FEATHER_BONUS;
export const businessIncome = (e: Economy, i: number) =>
  BUSINESSES[i].income * e.owned[i] * 2 ** MILESTONES.filter((m) => e.owned[i] >= m).length * multiplier(e);
export const income = (e: Economy) => BUSINESSES.reduce((s, _, i) => s + businessIncome(e, i), 0);

export const price = (e: Economy, i: number, n = 1) => Math.ceil(BUSINESSES[i].cost * GROWTH ** e.owned[i] * (GROWTH ** n - 1) / (GROWTH - 1));

export function gain(e: Economy, n: number) {
  if (!(n > 0)) return;
  e.coins = Math.min(CAP, e.coins + n);
  e.earned = Math.min(CAP, e.earned + n);
}

export function buy(e: Economy, i: number, n: number): boolean {
  if (!BUSINESSES[i] || ![1, 10].includes(n) || e.owned[i] + n > 1000 || e.coins < price(e, i, n)) return false;
  e.coins -= price(e, i, n);
  e.owned[i] += n;
  return true;
}

export const gearPrice = (e: Economy, g: Gear) => Math.round(500 * 4 ** e.gear[g]);
export function forge(e: Economy, g: Gear): boolean {
  if (!GEAR[g] || e.gear[g] >= GEAR_MAX || e.coins < gearPrice(e, g)) return false;
  e.coins -= gearPrice(e, g);
  e.gear[g]++;
  return true;
}

export const feathersFor = (e: Economy) => (e.earned < REBIRTH_AT ? 0 : Math.floor(5 * Math.sqrt(e.earned / REBIRTH_AT)));
/** Сбрасывает деньги и предприятия. Перья, снаряжение, уровень и отношения остаются. */
export function rebirth(e: Economy): boolean {
  const n = feathersFor(e);
  if (!n) return false;
  Object.assign(e, { coins: 15, earned: 0, owned: BUSINESSES.map(() => 0), feathers: e.feathers + n, rebirths: e.rebirths + 1 });
  return true;
}

export const contractPay = (e: Economy) => Math.round(60 + income(e) * 90);
/** Возвращает число выполненных контрактов; вместо них сразу приходят новые. */
export function deed(e: Economy, d: Deed, random: () => number = Math.random): number {
  let paid = 0;
  e.contracts.forEach((c, slot) => {
    if (CONTRACTS[c.id].deed !== d || ++c.done < CONTRACTS[c.id].count) return;
    paid++;
    gain(e, contractPay(e));
    const pool = CONTRACTS.map((_, id) => id).filter((id) => !e.contracts.some((x) => x.id === id));
    e.contracts[slot] = { id: pool[Math.floor(random() * pool.length)], done: 0 };
  });
  return paid;
}

/** Доход за время отсутствия: половина обычного и не больше чем за 8 часов. */
export function collectAway(e: Economy, ms: number) {
  const n = income(e) * (Math.min(OFFLINE_MAX_MS, Math.max(0, ms)) / 1000) * OFFLINE_RATE;
  e.away = ms > 60_000 ? n : 0;
  gain(e, n);
}

export function restoreEconomy(raw: unknown): Economy {
  const e = freshEconomy(), d = raw as Partial<Economy> | null;
  if (!d || typeof d !== 'object') return e;
  const num = (v: unknown, max = CAP, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : or);
  e.coins = num(d.coins, CAP, 15);
  e.earned = num(d.earned);
  e.owned = e.owned.map((_, i) => Math.floor(num(d.owned?.[i], 1000)));
  e.feathers = Math.floor(num(d.feathers, 1e9));
  e.rebirths = Math.floor(num(d.rebirths, 1e6));
  for (const g of ['blade', 'cloak'] as Gear[]) e.gear[g] = Math.floor(num(d.gear?.[g], GEAR_MAX));
  const ids = Array.isArray(d.contracts) ? d.contracts.map((c) => c?.id) : [];
  if (ids.length === 3 && new Set(ids).size === 3 && ids.every((id) => CONTRACTS[id])) {
    e.contracts = d.contracts!.map((c) => ({ id: c.id, done: Math.floor(num(c.done, CONTRACTS[c.id].count - 1)) }));
  }
  return e;
}

const UNITS = ['', ' тыс.', ' млн', ' млрд', ' трлн', ' квдрлн'];
export function money(n: number): string {
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
  const u = Math.floor(Math.log10(n) / 3);
  if (u >= UNITS.length) return n.toExponential(2).replace('.', ',').replace('e+', 'e');
  return (Math.floor((n / 1000 ** u) * 100) / 100).toString().replace('.', ',') + UNITS[u];
}
