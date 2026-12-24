import type { PoiKind } from './map';
import shapes from './carsMeta.json';

// ---------- машины ----------
/** Размеры сняты с моделей: метры, ось z смотрит вперёд, x влево. */
interface Shape { len: number; wid: number; high: number; /** радиус колеса */ r: number; /** половина колеи */ track: number; /** задняя и передняя ось */ axles: number[]; /** глаза водителя */ eye: number[] }
const SHAPES = shapes as Record<string, Shape>;
export type Livery = 'taxi' | 'police' | 'ambulance' | 'fire';
export interface CarSpec extends Shape {
  name: string; /** файл в public/cars */ model: string; /** м/с */ top: number; /** м/с² */ acc: number; grip: number; hp: number; price: number; /** кг */ mass: number; drive: 'front' | 'rear' | 'all';
  body: 'sedan' | 'suv' | 'sport' | 'van' | 'truck' | 'bus'; seats: number; color?: number; job?: boolean; livery?: Livery;
}
type Row = [name: string, body: CarSpec['body'], drive: CarSpec['drive'], mass: number, top: number, acc: number, grip: number, hp: number, price: number, seats: number, more?: Partial<CarSpec>];
const ROWS: Record<string, Row> = {
  // Старые ключи (classic, hatch, sedan…) лежат в сохранениях игроков, поэтому не меняются.
  classic: ['Honda Prelude 1983', 'sedan', 'front', 1010, 45, 5.6, 7, 90, 650_000, 4],
  wagon80: ['Универсал 1980', 'sedan', 'rear', 1560, 42, 4.8, 6.4, 100, 420_000, 4],
  sedan94: ['Седан 1994', 'sedan', 'front', 1240, 47, 5.6, 7.2, 95, 700_000, 4],
  sedan90: ['Седан 1990', 'sedan', 'front', 1480, 48, 5.6, 7, 100, 800_000, 4],
  jeep65: ['Джип 1965', 'suv', 'all', 1250, 32, 4.6, 6.6, 130, 900_000, 4],
  hatch11: ['Хэтчбек 2011', 'sedan', 'front', 1090, 46, 6, 8, 95, 1_400_000, 4],
  sedan98: ['Седан 1998', 'sedan', 'front', 1700, 54, 6.8, 7.6, 110, 1_600_000, 4],
  sedan03: ['Седан 2003', 'sedan', 'rear', 1620, 57, 7.2, 8.2, 110, 2_200_000, 4],
  delica: ['Mitsubishi Delica 1986', 'van', 'rear', 1450, 36, 4.6, 6.4, 130, 1_100_000, 6],
  duster: ['Dacia Duster', 'suv', 'all', 1310, 46, 6, 7.6, 135, 3_200_000, 4],
  sedan: ['Toyota Corolla', 'sedan', 'front', 1290, 52, 6.6, 8.6, 110, 4_200_000, 4],
  van: ['Fiat Ducato', 'van', 'front', 2050, 42, 5, 6.8, 150, 4_500_000, 2],
  titan: ['Mazda Titan', 'truck', 'rear', 2300, 32, 4, 6.2, 170, 3_800_000, 2],
  hatch: ['MINI Countryman', 'sedan', 'front', 1440, 54, 7.2, 9, 105, 6_500_000, 4],
  suv: ['Hyundai Tucson', 'suv', 'all', 1590, 51, 7, 8.2, 145, 7_800_000, 4],
  sprinter: ['Mercedes Sprinter', 'van', 'rear', 2350, 43, 5, 6.8, 165, 7_200_000, 2],
  v60: ['Volvo V60 Polestar', 'sedan', 'all', 1790, 66, 9.6, 9.8, 125, 13_500_000, 4],
  z350: ['Nissan 350Z', 'sport', 'rear', 1450, 67, 9.8, 9.8, 105, 9_800_000, 2],
  tt: ['Audi TT Roadster', 'sport', 'all', 1420, 68, 10, 10, 100, 14_000_000, 2],
  sport: ['Nissan Skyline GT-R', 'sport', 'all', 1430, 70, 10.8, 10.4, 105, 16_000_000, 4],
  ex30: ['Volvo EX30', 'suv', 'all', 1880, 50, 10.4, 9, 125, 15_500_000, 4],
  ioniq: ['Hyundai Ioniq 5', 'suv', 'all', 2020, 51, 9.8, 9, 130, 17_000_000, 4],
  tesla: ['Tesla Model 3', 'sedan', 'all', 1750, 66, 11.4, 9.8, 115, 18_500_000, 4],
  x4: ['BMW X4', 'suv', 'all', 1800, 64, 8.6, 9.2, 135, 19_500_000, 4],
  q7: ['Audi Q7', 'suv', 'all', 2060, 65, 8.4, 8.8, 160, 26_000_000, 4],
  gclass: ['Mercedes G-Class', 'suv', 'all', 2480, 58, 8.6, 7.8, 210, 42_000_000, 4],
  hummer: ['GMC Hummer EV', 'suv', 'all', 4100, 48, 11.6, 8, 260, 55_000_000, 4],
  sl65: ['Mercedes SL65 AMG Black', 'sport', 'rear', 1870, 86, 13.4, 10.8, 115, 95_000_000, 2],
  truck: ['Shacman X6000', 'truck', 'rear', 7800, 28, 3.4, 6, 340, 32_000_000, 2],
  taxi: ['Такси Corolla', 'sedan', 'front', 1310, 52, 7, 8.6, 115, 0, 4, { model: 'sedan', livery: 'taxi', color: 8, job: true }],
  police: ['Патруль Volvo V60', 'sedan', 'all', 1830, 66, 10, 10, 160, 0, 4, { model: 'v60', livery: 'police', color: 0, job: true }],
  ambulance: ['Скорая Sprinter', 'van', 'rear', 2600, 46, 6.4, 7.4, 180, 0, 2, { model: 'sprinter', livery: 'ambulance', color: 0, job: true }],
  fire: ['МЧС Sprinter', 'van', 'rear', 2900, 46, 6.2, 7.4, 220, 0, 2, { model: 'sprinter', livery: 'fire', color: 3, job: true }],
  gov: ['Audi Q7 акимата', 'suv', 'all', 2100, 65, 8.4, 8.8, 170, 0, 4, { model: 'q7', color: 1, job: true }],
  army: ['Военный тягач', 'truck', 'rear', 7800, 28, 3.6, 6.2, 380, 0, 2, { model: 'truck', color: 6, job: true }],
  bus: ['Автобус', 'bus', 'rear', 9800, 25, 3.6, 6, 320, 0, 8, { color: 9, job: true }],
};
export const CARS: Record<string, CarSpec> = Object.fromEntries(Object.entries(ROWS).map(([id, [name, body, drive, mass, top, acc, grip, hp, price, seats, more]]) => [id, { ...SHAPES[more?.model ?? id], model: id, name, body, drive, mass, top, acc, grip, hp, price, seats, ...more }]));
export const PAINTS = ['#e9ebed', '#14161a', '#7d838a', '#8e1d1f', '#1c3f73', '#d8d5cc', '#274a37', '#a9adb0', '#e0a712', '#1f6fae', '#5b2a4f', '#c2571a'];
/** Чем обычнее машина, тем чаще она встречается. */
const often = (list: Record<number, string[]>) => Object.entries(list).flatMap(([n, l]) => l.flatMap((k) => Array<string>(Number(n)).fill(k)));
export const PARKED = often({ 4: ['sedan', 'hatch11', 'sedan94', 'duster', 'suv'], 3: ['sedan98', 'sedan90', 'classic', 'hatch', 'sedan03', 'wagon80'], 2: ['x4', 'ioniq', 'tesla', 'q7', 'delica', 'ex30', 'v60'], 1: ['jeep65', 'gclass', 'z350', 'titan', 'van'] });
export const TRAFFIC = [...PARKED, ...often({ 6: ['taxi'], 4: ['bus'], 2: ['van', 'sprinter', 'truck', 'titan'], 1: ['sport', 'tt', 'sl65', 'hummer'] })];
/** Витрина автосалона. */
export const SHOWROOM = ['sl65', 'gclass', 'sport', 'q7', 'tt', 'hummer', 'tesla', 'x4', 'z350', 'v60'];
export const DEALER = Object.keys(CARS).filter((k) => CARS[k].price).sort((a, b) => CARS[a].price - CARS[b].price);
export const GARAGE_MAX = 6;

// ---------- люди ----------
export interface Skin { file: string; name: string; price: number; female?: boolean; role?: 'worker' | 'medic' | 'cop' | 'courier' | 'state' | 'admin' }
export const SKINS: Skin[] = [
  { file: 'male_adult_12', name: 'Джинсовка', price: 0 }, { file: 'male_adult_06', name: 'Красная куртка', price: 0 }, { file: 'female_adult_08', name: 'Серая кофта', price: 0, female: true }, { file: 'female_adult_14', name: 'Жакет', price: 0, female: true },
  { file: 'male_adult_09', name: 'Чёрная футболка', price: 40_000 }, { file: 'male_adult_17', name: 'Спортивная куртка', price: 60_000 }, { file: 'male_adult_11', name: 'Оливковая футболка', price: 40_000 }, { file: 'male_adult_07', name: 'Тёмная куртка', price: 70_000 },
  { file: 'male_adult_05', name: 'Жилет', price: 80_000 }, { file: 'male_adult_02', name: 'Бежевый свитер', price: 60_000 }, { file: 'female_adult_01', name: 'Розовая куртка', price: 60_000, female: true }, { file: 'female_adult_13', name: 'Тёмный жилет', price: 70_000, female: true },
  { file: 'business_male_07', name: 'Рубашка и галстук', price: 150_000 }, { file: 'business_male_02', name: 'Деловой костюм', price: 400_000 },
  { file: 'construction_male_07', name: 'Строитель', price: -1, role: 'worker' }, { file: 'delivery_male_01', name: 'Курьер', price: -1, role: 'courier' }, { file: 'medical_male_03', name: 'Врач', price: -1, role: 'medic' }, { file: 'police_male_03', name: 'Полицейский', price: -1, role: 'cop' },
  { file: 'male_adult_18', name: 'Бомж', price: 0 }, { file: 'female_adult_04', name: 'Бомжиха', price: 0, female: true },
  { file: 'police_female_01', name: 'Полицейская форма', price: -1, role: 'cop', female: true }, { file: 'medical_female_02', name: 'Врач', price: -1, role: 'medic', female: true }, { file: 'fire_male_01', name: 'Форма МЧС', price: -1, role: 'state' }, { file: 'fire_female_03', name: 'Форма МЧС', price: -1, role: 'state', female: true },
  { file: 'business_female_01', name: 'Деловой костюм', price: 400_000, female: true }, { file: 'military_male_02', name: 'Военная форма', price: -1, role: 'state' }, { file: 'military_female_02', name: 'Военная форма', price: -1, role: 'state', female: true },
  { file: 'male_adult_19', name: 'Золотой бишт', price: -1, role: 'admin' }, { file: 'female_adult_10', name: 'Золотая абая', price: -1, role: 'admin', female: true },
  { file: 'male_adult_01', name: 'Белая рубашка и шорты', price: 15_000 }, { file: 'male_adult_16', name: 'Синяя футболка', price: 12_000 }, { file: 'male_adult_20', name: 'Бордовый лонгслив', price: 18_000 }, { file: 'male_adult_13', name: 'Свитер с ромбами', price: 28_000 }, { file: 'male_adult_08', name: 'Голубая рубашка', price: 45_000 }, { file: 'sports_male_02', name: 'Спортивная форма', price: 35_000 }, { file: 'male_adult_10', name: 'Красная кожанка', price: 140_000 }, { file: 'male_adult_04', name: 'Тёплый бомбер', price: 180_000 },
  { file: 'female_adult_05', name: 'Розовая рубашка', price: 15_000, female: true }, { file: 'female_adult_03', name: 'Фиолетовый топ', price: 14_000, female: true }, { file: 'female_adult_17', name: 'Зелёная футболка', price: 12_000, female: true }, { file: 'female_adult_12', name: 'Толстовка и шорты', price: 28_000, female: true }, { file: 'female_adult_07', name: 'Коричневая кофта', price: 45_000, female: true }, { file: 'sports_female_02', name: 'Спортивная форма', price: 35_000, female: true }, { file: 'female_adult_02', name: 'Блузка и юбка', price: 120_000, female: true }, { file: 'female_adult_09', name: 'Кашемировый жакет', price: 220_000, female: true },
];
/** Образ, который есть только у администратора. */
export const ADMIN_SKIN = { m: 27, f: 28 };
/** Дороже — в бутике, дешевле — в обычном магазине. */
export const BASIC_PRICE = 50_000;
export const COP_SKIN = 17, COURIER_SKIN = 15;
/** С чего начинает новичок. */
export const STARTERS: Record<'m' | 'f', { skin: number; name: string }[]> = { m: [{ skin: 18, name: 'Бомж' }, { skin: 0, name: 'Обычный парень' }, { skin: 1, name: 'Парень в куртке' }], f: [{ skin: 19, name: 'Бомжиха' }, { skin: 2, name: 'Обычная девушка' }, { skin: 3, name: 'Девушка в жакете' }] };
export const fits = (skin: number, sex: 'm' | 'f' | null) => !!SKINS[skin] && (!sex || !!SKINS[skin].female === (sex === 'f'));
export const CIVILIANS = SKINS.map((s, i) => (s.role === 'cop' || s.role === 'state' || s.role === 'admin' ? -1 : i)).filter((i) => i >= 0);

// ---------- оружие ----------
export type WeaponId = 'fist' | 'bat' | 'pistol' | 'smg' | 'sword';
export interface Weapon { name: string; damage: number; range: number; /** мс между ударами */ rate: number; price: number; ammo?: number; ammoPrice?: number; spread?: number }
export const WEAPONS: Record<WeaponId, Weapon> = {
  fist: { name: 'Кулаки', damage: 9, range: 1.7, rate: 430, price: 0 },
  bat: { name: 'Бита', damage: 22, range: 2.1, rate: 620, price: 25_000 },
  pistol: { name: 'Пистолет', damage: 17, range: 70, rate: 260, price: 120_000, ammo: 36, ammoPrice: 9_000, spread: 0.012 },
  sword: { name: 'Рунный меч', damage: 24, range: 2, rate: 640, price: 0 },
  smg: { name: 'Автомат', damage: 11, range: 80, rate: 100, price: 480_000, ammo: 90, ammoPrice: 22_000, spread: 0.03 },
};
/** Меч выдают только за порталом. */
export const WEAPON_IDS = (Object.keys(WEAPONS) as WeaponId[]).filter((w) => w !== 'sword');
export const AMMO_MAX = 600, ARMOR_PRICE = 45_000;

// ---------- бизнес и жильё ----------
export interface Biz { id: string; name: string; price: number; /** тенге в минуту */ income: number }
export const BIZ: Biz[] = [
  { id: 'biz-market', name: 'Место на рынке', price: 250_000, income: 5_000 }, { id: 'biz-cafe', name: 'Сеть кофеен', price: 900_000, income: 16_000 },
  { id: 'biz-garage', name: 'Доля в автосервисе', price: 1_600_000, income: 26_000 }, { id: 'biz-shop', name: 'Супермаркет', price: 3_500_000, income: 52_000 },
  { id: 'biz-gas', name: 'Заправка', price: 7_000_000, income: 96_000 }, { id: 'biz-tower', name: 'IT-компания', price: 18_000_000, income: 220_000 }, { id: 'biz-factory', name: 'Цех электроники', price: 40_000_000, income: 440_000 }, { id: 'biz-hotel', name: 'Отель', price: 90_000_000, income: 900_000 },
];
/** Касса копится не дольше этого времени, потом её надо забрать. */
export const BIZ_HOURS = 8;
export const HOMES: { id: string; name: string; price: number }[] = [
  { id: 'home-dorm', name: 'Комната в общежитии', price: 0 }, { id: 'home-loft', name: 'Лофт в центре', price: 6_000_000 }, { id: 'home-lake', name: 'Дом у озера', price: 18_000_000 }, { id: 'home-sky', name: 'Пентхаус с видом', price: 65_000_000 },
];

// ---------- работа ----------
export type JobId = 'taxi' | 'courier' | 'bus' | 'race';
export const JOBS: Record<JobId, { name: string; text: string; car: string | null; needs?: string[] }> = {
  courier: { name: 'Курьер', text: 'Развези 5 посылок. Чем быстрее, тем больше чаевые.', car: 'van' },
  taxi: { name: 'Таксист', text: 'Забирай пассажиров и вези по адресу. Плата за расстояние и целую машину.', car: 'taxi', needs: ['taxi'] },
  bus: { name: 'Водитель автобуса', text: 'Пройди маршрут из 8 остановок. Не спеши, но и не опаздывай.', car: 'bus', needs: ['bus'] },
  race: { name: 'Уличная гонка', text: '10 точек на время, на аэродроме — заезд по прямой. Нужна своя или чужая машина. Взнос 10 000 ₸.', car: null },
};
export const RACE_FEE = 10_000;
export const isJob = (k: PoiKind): k is JobId => k in JOBS;

// ---------- сюжет ----------
export type Step =
  | { do: 'go'; at: string; text: string; time?: number }
  | { do: 'drive'; at: string; text: string; time?: number; car?: string }
  | { do: 'get'; car: string; text: string }
  | { do: 'fight'; at: string; n: number; text: string }
  | { do: 'chase'; stars: number; text: string };
export interface Mission { id: string; name: string; who: string; talk: string[]; steps: Step[]; cash: number; xp: number }
export const MISSIONS: Mission[] = [
  { id: 'first', name: 'Первый день', who: 'Куратор', talk: ['Новенький? Астана большая, пешком не набегаешься.', 'Возьми любую машину на стоянке кампуса и съезди за кофе для всей группы. Потом возвращайся.'], cash: 60_000, xp: 120, steps: [{ do: 'drive', at: 'cafe', text: 'Доедь на машине до кофейни' }, { do: 'go', at: 'story', text: 'Верни кофе на кампус, пока не остыл', time: 150 }] },
  { id: 'server', name: 'Горячий сервер', who: 'Лаборант', talk: ['В серверной потоп, а завтра защита дипломов.', 'Новый сервер ждёт на складе. Возьми фургон и довези его целым.'], cash: 120_000, xp: 180, steps: [{ do: 'get', car: 'van', text: 'Найди фургон Fiat Ducato (стоят на рынке)' }, { do: 'drive', at: 'depot', car: 'van', text: 'Забери сервер на складе' }, { do: 'drive', at: 'story', car: 'van', text: 'Довези сервер до кампуса', time: 160 }] },
  { id: 'debt', name: 'Чужой ноутбук', who: 'Однокурсница', talk: ['У меня на стадионе отобрали ноутбук. Там вся курсовая.', 'Их трое. Поговори с ними. Как получится.'], cash: 180_000, xp: 240, steps: [{ do: 'fight', at: 'bus', n: 3, text: 'Разберись с хулиганами у стадиона' }, { do: 'go', at: 'story', text: 'Верни ноутбук' }] },
  { id: 'night', name: 'Ночной заезд', who: 'Механик', talk: ['Пацаны с площади говорят, что айтишники не умеют водить.', 'Обгони таймер через весь город. Возьми что-нибудь быстрое.'], cash: 260_000, xp: 300, steps: [{ do: 'drive', at: 'race', text: 'Приезжай на площадь' }, { do: 'drive', at: 'hospital', text: 'Первая точка: больница', time: 40 }, { do: 'drive', at: 'dealer', text: 'Вторая точка: автосалон', time: 45 }, { do: 'drive', at: 'repair', text: 'Финиш: автосервис', time: 50 }] },
  { id: 'setup', name: 'Подстава', who: 'Неизвестный номер', talk: ['Кто-то слил базу данных и повесил это на тебя.', 'Флешка с доказательствами на заводе. Полиция уже едет, так что придётся побегать.'], cash: 450_000, xp: 420, steps: [{ do: 'go', at: 'biz-factory', text: 'Забери флешку у цеха электроники' }, { do: 'chase', stars: 3, text: 'Оторвись от полиции' }, { do: 'go', at: 'police', text: 'Отнеси доказательства в отдел' }] },
  { id: 'final', name: 'Хозяин города', who: 'Куратор', talk: ['Помнишь, как ты поехал за кофе?', 'Те, кто тебя подставил, собираются у рынка. Закончи это, и диплом твой.'], cash: 1_200_000, xp: 700, steps: [{ do: 'fight', at: 'biz-market', n: 6, text: 'Одолей банду у рынка' }, { do: 'chase', stars: 4, text: 'Уйди от погони' }, { do: 'drive', at: 'story', text: 'Вернись на кампус' }] },
];

export const money = (n: number) => `${Math.floor(n).toLocaleString('ru-RU')} ₸`;
