/** Государственные организации: форма, служебная машина, звания, вызовы. */
export type OrgId = 'police' | 'med' | 'fire' | 'akimat' | 'army';
export type Sex = 'm' | 'f';
export interface OrgStep { do: 'fight' | 'hold' | 'base'; text: string; x: number; z: number; /** секунд рядом с точкой */ sec?: number; n?: number; /** только на служебной машине */ car?: boolean; /** только пешком */ foot?: boolean; fx?: 'fire' | 'patient' }
export interface Org { name: string; short: string; about: string; poi: string; car: string; /** номера образов в SKINS: мужской и женский */ skin: Record<Sex, number>; ranks: string[]; /** зарплата за 5 минут смены на первом звании */ pay: number; /** награда за вызов */ call: number; level: number; help?: string }
export const ORGS: Record<OrgId, Org> = {
  med: { name: 'Скорая помощь', short: 'Скорая', about: 'Езди на вызовы, лечи людей на месте и вози их в больницу.', poi: 'org-med', car: 'ambulance', skin: { m: 16, f: 21 }, ranks: ['Санитар', 'Фельдшер', 'Врач', 'Старший врач', 'Главврач'], pay: 14_000, call: 15_000, level: 1, help: 'вылечить игрока рядом' },
  fire: { name: 'МЧС', short: 'МЧС', about: 'Туши пожары по всему городу.', poi: 'org-fire', car: 'fire', skin: { m: 22, f: 23 }, ranks: ['Стажёр', 'Пожарный', 'Старший пожарный', 'Командир отделения', 'Начальник части'], pay: 14_000, call: 16_000, level: 1 },
  army: { name: 'Военная часть', short: 'Армия', about: 'Перевози грузы на военном тягаче и охраняй объекты.', poi: 'org-army', car: 'army', skin: { m: 25, f: 26 }, ranks: ['Рядовой', 'Сержант', 'Лейтенант', 'Капитан', 'Майор'], pay: 15_000, call: 17_000, level: 2 },
  police: { name: 'Полиция', short: 'Полиция', about: 'Разбирайся с хулиганами и задерживай игроков в розыске.', poi: 'org-police', car: 'police', skin: { m: 17, f: 20 }, ranks: ['Рядовой', 'Сержант', 'Лейтенант', 'Капитан', 'Полковник'], pay: 16_000, call: 18_000, level: 3, help: 'задержать игрока в розыске рядом' },
  akimat: { name: 'Акимат', short: 'Акимат', about: 'Объезжай предприятия и проверяй документы.', poi: 'org-akimat', car: 'gov', skin: { m: 13, f: 24 }, ranks: ['Стажёр', 'Специалист', 'Главный специалист', 'Начальник отдела', 'Аким'], pay: 20_000, call: 20_000, level: 5 },
};
export const ORG_IDS = Object.keys(ORGS) as OrgId[];
export const isOrg = (v: unknown): v is OrgId => typeof v === 'string' && Object.hasOwn(ORGS, v);
/** Сколько очков службы нужно для звания. За вызов дают 12. */
export const RANK_AT = [0, 60, 180, 420, 840];
export const rankOf = (xp: number) => RANK_AT.filter((r) => xp >= r).length - 1;
export const PAY_EVERY = 300_000;
