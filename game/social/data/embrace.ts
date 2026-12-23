import type { Condition, PersonalityId } from '../types';

export type Embrace = 'hug' | 'kiss';
/** Объятие — для близких, поцелуй в щёку — только для пары. Сердитых не трогаем. */
export const EMBRACE: Record<Embrace, { when: Condition; trust: number; affection: number }> = {
  hug: { when: { minLevel: 'close', mood: ['neutral', 'happy', 'embarrassed', 'playful'] }, trust: 2, affection: 2 },
  kiss: { when: { minLevel: 'romantic', mood: ['neutral', 'happy', 'embarrassed', 'playful'] }, trust: 1, affection: 3 },
};
export const EMBRACE_YES: Record<PersonalityId, string[]> = {
  witty_flirt: ['Засчитано. Можно повторить.', 'Осторожно, я привыкаю.'],
  joker: ['Уровень уюта: плед!', 'Ой, батарейка заряжена на сто!'],
  tsundere: ['Т-только на секундочку!', 'Никому не рассказывай. …Ещё чуть-чуть.'],
  supportive: ['Вот теперь день точно хороший.', 'Мне тоже это было нужно.'],
  yandere: ['Время, остановись! Прямо сейчас!', 'Всё. Этот день теперь праздник.'],
};
export const EMBRACE_NO: Record<PersonalityId, string[]> = {
  witty_flirt: ['Не так быстро. Сначала очаруй меня.'],
  joker: ['Доставка нежностей пока не в твоём тарифе!'],
  tsundere: ['Э-эй! Мы ещё не настолько знакомы!'],
  supportive: ['Давай сначала узнаем друг друга получше.'],
  yandere: ['Подожди! Я не готова! Я репетировала другую сцену!'],
};
