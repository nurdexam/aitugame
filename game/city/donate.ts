/**
 * Вкладка «Донат» в телефоне. Игрок переводит деньги на Kaspi по номеру kaspi, администратор проверяет перевод
 * и одобряет заявку в этой же вкладке, покупка выдаётся сама. Чтобы выключить приём, оставь kaspi пустым: игрок увидит «Оплата скоро».
 */
export const DONATE: { kaspi: string; whatsapp: string; contact: string; items: { id: string; name: string; text: string; /** тенге, настоящие */ price: number; /** что выдать */ cash?: number; vip?: boolean }[] } = {
  kaspi: '+7 707 337 0571',
  /** сюда игрок отправляет чек и свои данные; пустая строка — без WhatsApp */
  whatsapp: '+7 707 249 3978',
  /** куда писать, если покупка не пришла; пустая строка — не показывать */
  contact: '',
  items: [
    { id: 'vip', name: 'VIP', text: 'Зарплата на 25% больше и отметка VIP у ника', price: 1990, vip: true },
    { id: 'cash-s', name: '1 000 000 игровых ₸', text: 'Хватит на первую машину', price: 490, cash: 1_000_000 },
    { id: 'cash-m', name: '5 000 000 игровых ₸', text: 'Хватит на Toyota Corolla', price: 1490, cash: 5_000_000 },
    { id: 'cash-l', name: '20 000 000 игровых ₸', text: 'Хватит на Tesla Model 3 или дом у озера', price: 3990, cash: 20_000_000 },
  ],
};
