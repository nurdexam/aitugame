import type { Dialogue } from '../types';

/** Приоритеты: сдать квест 90, знакомство 80, признание 70, взять квест 60, разовая беседа 50, болтовня 10. */

/** Каждому квесту нужны два разговора: взять и сдать. Помощник собирает их из реплик. */
function questTalk(quest: string, companion: string, t: { ask: string; yes: string; no: string; done: string; thanks: string; reply: string }): Dialogue[] {
  return [
    {
      id: `${quest}:offer`, companions: [companion], priority: 60, retryMs: 60_000, when: { questAvailable: quest },
      nodes: {
        start: {
          say: t.ask,
          choices: [
            { text: 'Помогу', tone: 'support', effects: { trust: 2, startQuest: quest, emote: 'cheer' }, next: 'yes' },
            { text: 'Давай позже', next: 'no' },
          ],
        },
        yes: { say: t.yes },
        no: { say: t.no },
      },
    },
    {
      id: `${quest}:done`, companions: [companion], priority: 90, when: { questReady: quest },
      nodes: {
        start: { say: t.done, choices: [{ text: t.reply, tone: 'kind', effects: { completeQuest: quest, emote: 'highfive' }, next: 'thanks' }] },
        thanks: { say: t.thanks },
      },
    },
  ];
}

const witty: Dialogue[] = [
  {
    id: 'witty:meet', personality: 'witty_flirt', priority: 80, once: true,
    nodes: {
      start: {
        say: 'Маска, плащ, моток верёвки. Ты герой или у тебя просто странный гардероб?', emote: 'tease',
        choices: [
          { text: 'Герой. Гардероб в комплекте', tone: 'tease', effects: { trust: 6, affection: 7, flags: ['met:bold'] }, next: 'bold' },
          { text: 'Просто гуляю. А ты?', tone: 'kind', effects: { trust: 7, affection: 4, flags: ['met:polite'] }, next: 'polite' },
          { text: 'Не твоё дело', tone: 'rude', effects: { trust: -3, affection: -4, flags: ['met:rude'] }, next: 'rude' },
        ],
      },
      bold: { say: 'Самоуверенно. Мне нравится, когда противник подготовлен.', emote: 'laugh' },
      polite: { say: 'Вежливый. На этом острове ты теперь редкий вид. Не вымирай.' },
      rude: { say: 'Ух, колючий. Ладно, кактус, зайду, когда зацветёшь.', emote: 'huff' },
    },
  },
  {
    id: 'witty:sorry', personality: 'witty_flirt', priority: 55, once: true, when: { flags: ['met:rude'] },
    nodes: {
      start: {
        say: 'О, кактус вернулся. Помню-помню: «не твоё дело».',
        choices: [
          { text: 'Прости, начал я плохо', tone: 'honest', effects: { trust: 10, affection: 9, flags: ['made_up'] }, next: 'ok' },
          { text: 'Кактусы тоже цветут', tone: 'tease', effects: { trust: 5, affection: 8, flags: ['made_up'] }, next: 'ok' },
        ],
      },
      ok: { say: 'Извинение принято. Подкалывать всё равно буду, это условие договора.', emote: 'laugh' },
    },
  },
  {
    id: 'witty:chat1', personality: 'witty_flirt', priority: 10,
    nodes: {
      start: {
        say: [
          { text: 'Угадай, о чём я думаю. Подсказка: не о твоей походке. Уже минуту как.' },
          { text: 'Ты опять рядом. Это остров маленький или я такая интересная?' },
          { text: 'Не подходи. Я сегодня злая. Ладно, подходи, но с извинениями.', when: { mood: ['annoyed'] } },
        ],
        choices: [
          { text: 'О том, как меня переиграть', tone: 'tease', effects: { trust: 3, affection: 4 }, next: 'spark' },
          { text: 'Рядом с тобой не скучно', tone: 'flirt', effects: { trust: 2, affection: 5 }, next: 'warm' },
          { text: 'Просто рад тебя видеть', tone: 'kind', effects: { trust: 4, affection: 3 }, next: 'soft' },
        ],
      },
      spark: { say: 'Уже переиграла. Ты просто ещё не дочитал правила.', emote: 'tease' },
      warm: { say: 'Осторожнее с комплиментами, я их коллекционирую и потом цитирую.', emote: 'laugh' },
      soft: { say: 'Вот так, без шутки? Подло. Я не успела подготовить ответ.', emote: 'blush' },
    },
  },
  {
    id: 'witty:chat2', personality: 'witty_flirt', priority: 10, when: { minLevel: 'acquaintance' },
    nodes: {
      start: {
        say: [{ text: 'Спорим, ты не сможешь минуту не улыбаться? Маска не считается.' }, { text: 'Скажи что-нибудь умное. Я засекаю.' }],
        choices: [
          { text: 'Спорим. На что?', tone: 'flirt', effects: { trust: 3, affection: 5 }, next: 'bet' },
          { text: 'Я уже проиграл', tone: 'joke', effects: { trust: 4, affection: 4 }, next: 'lose' },
        ],
      },
      bet: { say: 'На право выбирать, куда идём. Я уже выбрала, так что проигрывай смелее.', emote: 'tease' },
      lose: { say: 'Честный проигрыш. Такое надо отмечать полётом.', emote: 'laugh' },
    },
  },
  {
    id: 'witty:trust', personality: 'witty_flirt', priority: 50, once: true, when: { minLevel: 'friend' },
    nodes: {
      start: {
        say: 'Секрет хочешь? Шучу я больше всего, когда нервничаю. Вот сейчас, например, шутка закончилась.',
        choices: [
          { text: 'Можешь и не шутить со мной', tone: 'honest', effects: { trust: 9, affection: 8, flags: ['knows_secret'] }, next: 'quiet' },
          { text: 'Тогда пошучу за тебя', tone: 'joke', effects: { trust: 7, affection: 8, flags: ['knows_secret'] }, next: 'joke' },
        ],
      },
      quiet: { say: 'Хм. Опасный ты человек. С тобой хочется говорить нормально.', emote: 'blush' },
      joke: { say: 'Ужасная шутка. Спасибо. Правда помогло.', emote: 'laugh' },
    },
  },
  {
    id: 'witty:confess', personality: 'witty_flirt', priority: 70, retryMs: 120_000, when: { minLevel: 'close', minTrust: 75, minAffection: 75, notFlags: ['romance:yes', 'romance:no'] },
    nodes: {
      start: {
        say: [
          { text: 'Я репетировала остроумную речь. Забыла всю. Ты мне нравишься. Вот, без шуток.' },
          { text: 'Помнишь, я призналась, что шучу от нервов? Так вот, сейчас я очень хочу пошутить. Ты мне нравишься.', when: { flags: ['knows_secret'] } },
        ],
        emote: 'blush',
        choices: [
          { text: 'Ты мне тоже. Пойдём на свидание?', tone: 'flirt', effects: { trust: 5, affection: 8, flags: ['romance:yes'] }, next: 'yes' },
          { text: 'Ты мне дорога как друг', tone: 'honest', effects: { trust: 5, flags: ['romance:no'] }, next: 'no' },
          { text: 'Дай мне подумать', next: 'later' },
        ],
      },
      yes: { say: 'Согласен? Так быстро? Я подготовила три аргумента! Ладно. Расскажу на свидании.', emote: 'laugh' },
      no: { say: 'Принято. Честно и без кактусов. Друг из тебя отличный, это я тоже репетировала.' },
      later: { say: 'Думай. Я пока посмотрю на облака. Очень спокойно посмотрю.' },
    },
  },
  {
    id: 'witty:date', personality: 'witty_flirt', priority: 20, when: { minLevel: 'romantic' },
    nodes: {
      start: {
        say: [{ text: 'Свидание номер… я сбилась. Это хороший знак или у меня плохо со счётом?' }, { text: 'Я выбрала нам облако. Вон то, похожее на твой плащ после падения.' }],
        choices: [
          { text: 'Возьму тебя за руку', tone: 'flirt', effects: { trust: 2, affection: 4 }, next: 'hand' },
          { text: 'Расскажи, как прошёл день', tone: 'kind', effects: { trust: 4, affection: 3 }, next: 'day' },
        ],
      },
      hand: { say: 'Смело. Держи крепче, а то улечу. Ты же видел мои шары.', emote: 'blush' },
      day: { say: 'Скучал бы, если бы слушал. Но концовка хорошая: ты пришёл.', emote: 'laugh' },
    },
  },
];

const joker: Dialogue[] = [
  {
    id: 'joker:meet', personality: 'joker', priority: 80, once: true,
    nodes: {
      start: {
        say: 'Стой! У меня для тебя посылка. Внутри: одно знакомство. Распишись вот тут, в воздухе.', emote: 'wave',
        choices: [
          { text: 'Расписался. А чек?', tone: 'joke', effects: { trust: 6, affection: 6, flags: ['met:joked'] }, next: 'joke' },
          { text: 'Приятно познакомиться', tone: 'kind', effects: { trust: 8, affection: 6, flags: ['met:polite'] }, next: 'kind' },
          { text: 'Мне не до шуток', tone: 'rude', effects: { trust: -2, affection: -3, flags: ['met:rude'] }, next: 'rude' },
        ],
      },
      joke: { say: 'Чек съел чайка. Возврату не подлежишь, добро пожаловать!', emote: 'laugh' },
      kind: { say: 'Ого, вежливый клиент! Повешу твой портрет на стену. Когда построю стену.', emote: 'laugh' },
      rude: { say: 'Понял-поняла. Переношу доставку юмора на вечер.', emote: 'huff' },
    },
  },
  {
    id: 'joker:sorry', personality: 'joker', priority: 55, once: true, when: { flags: ['met:rude'] },
    nodes: {
      start: {
        say: 'Повторная доставка! В прошлый раз получатель был не в духе.',
        choices: [
          { text: 'Извини. День был тяжёлый', tone: 'honest', effects: { trust: 11, affection: 9, flags: ['made_up'] }, next: 'ok' },
          { text: 'Получатель прошёл обновление', tone: 'joke', effects: { trust: 7, affection: 7, flags: ['made_up'] }, next: 'ok' },
        ],
      },
      ok: { say: 'Бывает! Держи анекдот в подарок. Какой? Ты в нём сейчас стоишь.', emote: 'highfive' },
    },
  },
  {
    id: 'joker:chat1', personality: 'joker', priority: 10,
    nodes: {
      start: {
        say: [
          { text: 'Почему остров летает? Потому что аренда на земле дорогая!' },
          { text: 'Я тут посчитала: ты прыгаешь чаще, чем думаешь. И это комплимент.' },
          { text: 'Я обиделась. На три минуты. Осталось две.', when: { mood: ['annoyed'] } },
        ],
        choices: [
          { text: 'Подыграть и пошутить хуже', tone: 'joke', effects: { trust: 3, affection: 4 }, next: 'worse' },
          { text: 'Поаплодировать', tone: 'support', effects: { trust: 4, affection: 4 }, next: 'clap' },
          { text: 'Притвориться, что не понял', tone: 'tease', effects: { trust: 3, affection: 3 }, next: 'explain' },
        ],
      },
      worse: { say: 'Это было кошмарно. Я записала. Продам тебе же.', emote: 'laugh' },
      clap: { say: 'Спасибо, спасибо! Автографы после падения с дерева.', emote: 'cheer' },
      explain: { say: 'Объясняю: шутка — это когда я говорю, а ты… всё, поздно, уже грустно.', emote: 'tease' },
    },
  },
  {
    id: 'joker:chat2', personality: 'joker', priority: 10, when: { minLevel: 'acquaintance' },
    nodes: {
      start: {
        say: [{ text: 'Опрос! Кто на острове самый смешной? Варианты: я.' }, { text: 'Если я упаду с шара, скажи всем, что это был перформанс.' }],
        choices: [
          { text: 'Голосую за тебя', tone: 'kind', effects: { trust: 4, affection: 4 }, next: 'win' },
          { text: 'Требую пересчёта', tone: 'joke', effects: { trust: 3, affection: 5 }, next: 'recount' },
        ],
      },
      win: { say: 'Сто процентов голосов при явке один человек. Честнейшие выборы!', emote: 'cheer' },
      recount: { say: 'Пересчитали. Теперь я победила дважды.', emote: 'laugh' },
    },
  },
  {
    id: 'joker:trust', personality: 'joker', priority: 50, once: true, when: { minLevel: 'friend' },
    nodes: {
      start: {
        say: 'Серьёзный вопрос. Редкий, как мой обед вовремя. Тебе со мной не шумно?',
        choices: [
          { text: 'Без тебя было бы скучно', tone: 'kind', effects: { trust: 9, affection: 9, flags: ['knows_secret'] }, next: 'warm' },
          { text: 'Шумно. Не убавляй', tone: 'joke', effects: { trust: 7, affection: 7, flags: ['knows_secret'] }, next: 'loud' },
        ],
      },
      warm: { say: 'Так, у меня в глазах… конфетти. Да. Точно конфетти.', emote: 'blush' },
      loud: { say: 'Есть не убавлять! Громкость зафиксирована, ручка выброшена.', emote: 'laugh' },
    },
  },
  {
    id: 'joker:confess', personality: 'joker', priority: 70, retryMs: 120_000, when: { minLevel: 'close', minTrust: 75, minAffection: 75, notFlags: ['romance:yes', 'romance:no'] },
    nodes: {
      start: {
        say: 'Тук-тук. Кто там? Я. И ты мне нравишься. Концовки у шутки нет, я проверяла.', emote: 'blush',
        choices: [
          { text: 'Лучшая шутка, потому что правда. Ты мне тоже', tone: 'flirt', effects: { trust: 5, affection: 8, flags: ['romance:yes'] }, next: 'yes' },
          { text: 'Давай останемся друзьями', tone: 'honest', effects: { trust: 5, flags: ['romance:no'] }, next: 'no' },
          { text: 'Дай мне подумать', next: 'later' },
        ],
      },
      yes: { say: 'Так. Стоп. Я не готовила этот вариант! Ура! Что люди делают? Обнимаются? Дают пять?', emote: 'highfive' },
      no: { say: 'Принято! Друзья — это как пара, только анекдоты смешнее. Всё хорошо, честно.' },
      later: { say: 'Конечно! Я пока пошучу про погоду. Погода: есть.' },
    },
  },
  {
    id: 'joker:date', personality: 'joker', priority: 20, when: { minLevel: 'romantic' },
    nodes: {
      start: {
        say: [{ text: 'Свидание! Меню: вид на облака, вид на другие облака и десерт — облака.' }, { text: 'Я приготовила романтическую шутку, но она стесняется.' }],
        choices: [
          { text: 'Возьму десерт на двоих', tone: 'joke', effects: { trust: 3, affection: 4 }, next: 'cloud' },
          { text: 'Мне хорошо с тобой', tone: 'kind', effects: { trust: 4, affection: 4 }, next: 'warm' },
        ],
      },
      cloud: { say: 'Официант, нам одно пушистое и два стула без ножек!', emote: 'laugh' },
      warm: { say: 'Всё, сломал шутницу. Перезагрузка через объятие.', emote: 'blush' },
    },
  },
];

const tsundere: Dialogue[] = [
  {
    id: 'tsun:meet', personality: 'tsundere', priority: 80, once: true,
    nodes: {
      start: {
        say: 'Чего уставился? Шар не видел? Руками не трогать. И глазами тоже поосторожнее.', emote: 'huff',
        choices: [
          { text: 'Красивая работа. Сама собрала?', tone: 'honest', effects: { trust: 9, affection: 6, flags: ['met:polite'] }, next: 'praise' },
          { text: 'Какая приветливая', tone: 'tease', effects: { trust: 5, affection: 3, flags: ['met:joked'] }, next: 'tease' },
          { text: 'Да кому он нужен', tone: 'rude', effects: { trust: -4, affection: -3, flags: ['met:rude'] }, next: 'rude' },
        ],
      },
      praise: { say: 'С-сама, конечно! Кто же ещё. Ладно… можешь посмотреть. Одну минуту.', emote: 'blush' },
      tease: { say: 'Ха. Ха. Очень смешно. Следующему шутнику выдам гаечный ключ. На ногу.' },
      rude: { say: 'Вот и иди. Туда. Подальше.', emote: 'huff' },
    },
  },
  {
    id: 'tsun:sorry', personality: 'tsundere', priority: 55, once: true, when: { flags: ['met:rude'] },
    nodes: {
      start: {
        say: 'А, критик пришёл. Шар, между прочим, до сих пор летает.',
        choices: [
          { text: 'Я был неправ. Шар отличный', tone: 'honest', effects: { trust: 14, affection: 10, flags: ['made_up'] }, next: 'ok' },
          { text: 'Мир?', tone: 'kind', effects: { trust: 12, affection: 9, flags: ['made_up'] }, next: 'ok' },
        ],
      },
      ok: { say: 'Хмф. Ладно. Но я запомнила. И извинение тоже запомнила.', emote: 'blush' },
    },
  },
  {
    id: 'tsun:chat1', personality: 'tsundere', priority: 10,
    nodes: {
      start: {
        say: [
          { text: 'Опять ты. Я как раз собиралась… неважно. Чего надо?' },
          { text: 'Я не тебя ждала. Просто стояла. В этом месте. В это время.' },
          { text: 'Я занята. Злюсь.', when: { mood: ['annoyed'] } },
          { text: 'Ты поел хоть? Я случайно взяла два бутерброда. Случайно!', when: { minLevel: 'friend' } },
        ],
        choices: [
          { text: 'Хотел узнать, как ты', tone: 'kind', effects: { trust: 5, affection: 4 }, next: 'care' },
          { text: 'Мне нужен твой совет', tone: 'honest', effects: { trust: 5, affection: 3 }, next: 'advice' },
          { text: 'Соскучилась, да?', tone: 'tease', effects: { trust: 2, affection: 4 }, next: 'denied' },
        ],
      },
      care: { say: 'Нормально я! …Спасибо, что спросил.', emote: 'blush' },
      advice: { say: 'Наконец-то разумный человек. Слушай внимательно и не перебивай.' },
      denied: { say: 'Н-нет! С чего ты взял?! Иди прыгай куда-нибудь!', emote: 'huff' },
    },
  },
  {
    id: 'tsun:chat2', personality: 'tsundere', priority: 10, when: { minLevel: 'acquaintance' },
    nodes: {
      start: {
        say: [{ text: 'У тебя верёвка перетёрлась. Дай сюда. И не благодари.' }, { text: 'Ты держишь ключ неправильно. У тебя нет ключа? Тем более.' }],
        choices: [
          { text: 'Всё равно спасибо', tone: 'kind', effects: { trust: 5, affection: 5 }, next: 'thanks' },
          { text: 'Научишь меня?', tone: 'honest', effects: { trust: 5, affection: 4 }, next: 'teach' },
        ],
      },
      thanks: { say: 'Я же сказала не благодарить! Теперь уши горят. Из-за ветра.', emote: 'blush' },
      teach: { say: 'Научу. Если будешь слушаться. И если не будешь… тоже научу.', emote: 'cheer' },
    },
  },
  {
    id: 'tsun:trust', personality: 'tsundere', priority: 50, once: true, when: { minLevel: 'friend' },
    nodes: {
      start: {
        say: 'Слушай. Я ворчу не потому, что ты мешаешь. Просто… когда ты уходишь, в мастерской слишком тихо.',
        choices: [
          { text: 'Я буду заходить чаще', tone: 'honest', effects: { trust: 8, affection: 8, flags: ['knows_secret'] }, next: 'promise' },
          { text: 'Ворчи сколько хочешь', tone: 'support', effects: { trust: 7, affection: 8, flags: ['knows_secret'] }, next: 'grumble' },
        ],
      },
      promise: { say: 'Обещал. Я записала. Гвоздём. На верстаке.', emote: 'blush' },
      grumble: { say: 'И буду! Балбес. …Хороший балбес.', emote: 'laugh' },
    },
  },
  {
    id: 'tsun:confess', personality: 'tsundere', priority: 70, retryMs: 120_000, when: { minLevel: 'close', minTrust: 75, minAffection: 75, notFlags: ['romance:yes', 'romance:no'] },
    nodes: {
      start: {
        say: [
          { text: 'Я скажу это один раз. Быстро. Тынамнравишься. Всё. Мне, не нам. Забудь про «нам»!' },
          { text: 'Ты правда стал заходить чаще. И я… в общем… ты мне нравишься! Не заставляй повторять!', when: { flags: ['knows_secret'] } },
        ],
        emote: 'blush',
        choices: [
          { text: 'Ты мне тоже нравишься', tone: 'honest', effects: { trust: 5, affection: 6, flags: ['romance:yes'] }, next: 'yes' },
          { text: 'Ты мой друг, и это важно', tone: 'kind', effects: { trust: 4, flags: ['romance:no'] }, next: 'no' },
          { text: 'Дай мне подумать', next: 'later' },
        ],
      },
      yes: { say: 'Т-тогда… свидание. Завтра. Сегодня. Сейчас! И не улыбайся так, я вижу под маской.', emote: 'blush' },
      no: { say: 'Поняла. Спасибо, что честно. Ключ от мастерской всё равно оставь себе.' },
      later: { say: 'Думай! Мне вообще всё равно! …Недолго думай, ладно?', emote: 'huff' },
    },
  },
  {
    id: 'tsun:date', personality: 'tsundere', priority: 20, when: { minLevel: 'romantic' },
    nodes: {
      start: {
        say: [{ text: 'Ты опоздал на две минуты. Я не считала. Две минуты и сорок секунд.' }, { text: 'Я сделала тебе брелок. Криво. Но попробуй только потерять.' }],
        choices: [
          { text: 'Взять за руку', tone: 'kind', effects: { trust: 3, affection: 4 }, next: 'hand' },
          { text: 'Я берегу всё, что ты делаешь', tone: 'honest', effects: { trust: 4, affection: 3 }, next: 'keep' },
        ],
      },
      hand: { say: 'Руки в масле же! …Ладно. Не отпускай тогда.', emote: 'blush' },
      keep: { say: 'П-правда? Всё? Даже ту гнутую шестерёнку? Балбес.', emote: 'laugh' },
    },
  },
];

const supportive: Dialogue[] = [
  {
    id: 'care:meet', personality: 'supportive', priority: 80, once: true,
    nodes: {
      start: {
        say: 'Привет! Ты тут новенький? Не волнуйся, на острове все сначала падают.', emote: 'wave',
        choices: [
          { text: 'Спасибо, так спокойнее', tone: 'kind', effects: { trust: 7, affection: 6, flags: ['met:polite'] }, next: 'kind' },
          { text: 'Я уже упал. Дважды', tone: 'joke', effects: { trust: 7, affection: 7, flags: ['met:joked'] }, next: 'joke' },
          { text: 'Обойдусь без советов', tone: 'rude', effects: { trust: -2, affection: -2, flags: ['met:rude'] }, next: 'rude' },
        ],
      },
      kind: { say: 'Вот и хорошо. Если что-то понадобится, я рядом.' },
      joke: { say: 'Значит, самое трудное позади! Коленки целы?', emote: 'laugh' },
      rude: { say: 'Хорошо, не буду мешать. Но если передумаешь, приходи.' },
    },
  },
  {
    id: 'care:sorry', personality: 'supportive', priority: 55, once: true, when: { flags: ['met:rude'] },
    nodes: {
      start: {
        say: 'Рада, что ты зашёл. В прошлый раз ты выглядел уставшим.',
        choices: [
          { text: 'Я был резок. Извини', tone: 'honest', effects: { trust: 10, affection: 8, flags: ['made_up'] }, next: 'ok' },
          { text: 'Спасибо, что не обиделась', tone: 'kind', effects: { trust: 10, affection: 8, flags: ['made_up'] }, next: 'ok' },
        ],
      },
      ok: { say: 'Всё в порядке. Начнём сначала? Привет!', emote: 'wave' },
    },
  },
  {
    id: 'care:chat1', personality: 'supportive', priority: 10,
    nodes: {
      start: {
        say: [
          { text: 'Как ты сегодня? Только честно.' },
          { text: 'Я заметила, ты теперь прыгаешь увереннее. Здорово же!' },
          { text: 'Мне было немного обидно. Но давай поговорим.', when: { mood: ['annoyed'] } },
        ],
        choices: [
          { text: 'Устал, но держусь', tone: 'honest', effects: { trust: 5, affection: 3 }, next: 'tired' },
          { text: 'Хорошо. А ты?', tone: 'kind', effects: { trust: 4, affection: 4 }, next: 'good' },
          { text: 'Ещё немного — и полечу сам', tone: 'joke', effects: { trust: 3, affection: 4 }, next: 'fly' },
        ],
      },
      tired: { say: 'Тогда посидим минутку. Остров никуда не улетит. Ну, почти.' },
      good: { say: 'И я хорошо! Спасибо, что спросил. Об этом часто забывают.', emote: 'blush' },
      fly: { say: 'Верю! Но верёвку на всякий случай возьмём.', emote: 'laugh' },
    },
  },
  {
    id: 'care:chat2', personality: 'supportive', priority: 10, when: { minLevel: 'acquaintance' },
    nodes: {
      start: {
        say: [{ text: 'Если бы ты мог посадить на острове что угодно, что бы это было?' }, { text: 'Я иногда считаю облака, когда тревожно. Помогает.' }],
        choices: [
          { text: 'Расскажи ещё, мне интересно', tone: 'support', effects: { trust: 4, affection: 4 }, next: 'more' },
          { text: 'Давай вместе', tone: 'kind', effects: { trust: 4, affection: 5 }, next: 'together' },
        ],
      },
      more: { say: 'Ты умеешь слушать. Это редкость, береги её.', emote: 'cheer' },
      together: { say: 'С удовольствием. Вдвоём всё получается теплее.', emote: 'blush' },
    },
  },
  {
    id: 'care:trust', personality: 'supportive', priority: 50, once: true, when: { minLevel: 'friend' },
    nodes: {
      start: {
        say: 'Знаешь, я всем говорю «всё получится», а себе забываю. Странно, да?',
        choices: [
          { text: 'У тебя всё получится', tone: 'support', effects: { trust: 8, affection: 8, flags: ['knows_secret'] }, next: 'warm' },
          { text: 'Буду напоминать', tone: 'kind', effects: { trust: 8, affection: 8, flags: ['knows_secret'] }, next: 'remind' },
        ],
      },
      warm: { say: 'Ого. Так вот как это звучит с другой стороны. Приятно.', emote: 'blush' },
      remind: { say: 'Договорились. А я буду напоминать тебе. Честный обмен!', emote: 'highfive' },
    },
  },
  {
    id: 'care:confess', personality: 'supportive', priority: 70, retryMs: 120_000, when: { minLevel: 'close', minTrust: 75, minAffection: 75, notFlags: ['romance:yes', 'romance:no'] },
    nodes: {
      start: {
        say: 'Хочу сказать кое-что важное, и ответ может быть любым. Ты мне нравишься. Больше, чем друг.', emote: 'blush',
        choices: [
          { text: 'И ты мне. Сходим на свидание?', tone: 'honest', effects: { trust: 5, affection: 8, flags: ['romance:yes'] }, next: 'yes' },
          { text: 'Мне дорога наша дружба', tone: 'kind', effects: { trust: 5, flags: ['romance:no'] }, next: 'no' },
          { text: 'Дай мне подумать', next: 'later' },
        ],
      },
      yes: { say: 'Правда? Подожди, посчитаю облака… Нет, не помогает. Я просто счастлива.', emote: 'cheer' },
      no: { say: 'Спасибо за честность. Мне она тоже очень дорога.' },
      later: { say: 'Конечно. Спешить некуда.' },
    },
  },
  {
    id: 'care:date', personality: 'supportive', priority: 20, when: { minLevel: 'romantic' },
    nodes: {
      start: {
        say: [{ text: 'Я взяла термос и два стакана. И плед. И запасной плед.' }, { text: 'Мне нравится, как мы молчим. Уютно.' }],
        choices: [
          { text: 'Взять за руку', tone: 'kind', effects: { trust: 3, affection: 4 }, next: 'hand' },
          { text: 'Ты обо всём подумала', tone: 'support', effects: { trust: 4, affection: 3 }, next: 'plan' },
        ],
      },
      hand: { say: 'Тёплая. Теперь плед точно запасной.', emote: 'blush' },
      plan: { say: 'Почти. Забыла только, что рядом с тобой ничего и не нужно.', emote: 'laugh' },
    },
  },
];

const amir: Dialogue[] = [
  {
    id: 'amir:meet', companions: ['amir'], priority: 80, once: true,
    nodes: {
      start: {
        say: 'ДОГНАЛА! Привет! Я Амир! Мы знакомы целых три секунды, и я уже вышила твой портрет!', emote: 'cheer',
        choices: [
          { text: 'Ого. Покажешь портрет?', tone: 'kind', effects: { trust: 7, affection: 7, flags: ['met:polite'] }, next: 'kind' },
          { text: 'Ты бегаешь быстрее ветра', tone: 'joke', effects: { trust: 7, affection: 7, flags: ['met:joked'] }, next: 'joke' },
          { text: 'Не бегай за мной!', tone: 'rude', effects: { trust: -2, affection: -3, flags: ['met:rude'] }, next: 'rude' },
        ],
      },
      kind: { say: 'Вот! Тут ты в профиль, тут анфас, а тут мы вдвоём стареем на веранде.', emote: 'blush' },
      joke: { say: 'Это любовь! И удобная обувь. Но в основном любовь.', emote: 'laugh' },
      rude: { say: 'Хорошо! Не буду бегать за тобой. Буду бегать рядом!', emote: 'huff' },
    },
  },
  {
    id: 'amir:sorry', companions: ['amir'], priority: 55, once: true, when: { flags: ['met:rude'] },
    nodes: {
      start: {
        say: 'Ты просил не бегать. Я не бегала. Целых две минуты. Это был худший день в моей жизни.',
        choices: [
          { text: 'Прости, я погорячился', tone: 'honest', effects: { trust: 10, affection: 9, flags: ['made_up'] }, next: 'ok' },
          { text: 'Давай без фанатизма, но дружить', tone: 'support', effects: { trust: 11, affection: 8, flags: ['made_up'] }, next: 'ok' },
        ],
      },
      ok: { say: 'Договорились! Ура! Можно я это вышью?', emote: 'highfive' },
    },
  },
  {
    id: 'amir:chat1', companions: ['amir'], priority: 10,
    nodes: {
      start: {
        say: [
          { text: 'Я посчитала: сегодня ты прыгнул сорок раз. Тридцать девять — специально для меня!' },
          { text: 'Я сшила тебе плащ. И запасной. И запасной к запасному.' },
          { text: 'Я обиделась. На пять секунд. Четыре. Три. Всё, соскучилась.', when: { mood: ['annoyed'] } },
        ],
        choices: [
          { text: 'Приятно, что ты заботишься', tone: 'kind', effects: { trust: 4, affection: 4 }, next: 'care' },
          { text: 'А отдыхаешь ты когда?', tone: 'support', effects: { trust: 5, affection: 3 }, next: 'rest' },
          { text: 'Считай и сороковой', tone: 'flirt', effects: { trust: 3, affection: 5 }, next: 'forty' },
        ],
      },
      care: { say: 'Он сказал «приятно»! Дневник, дневник, где мой дневник?!', emote: 'cheer' },
      rest: { say: 'Отдыхаю? …Никто раньше не спрашивал. Посидим минутку?', emote: 'blush' },
      forty: { say: 'Всё. Я лежу. Стоя, но лежу.', emote: 'blush' },
    },
  },
  {
    id: 'amir:chat2', companions: ['amir'], priority: 10, when: { minLevel: 'acquaintance' },
    nodes: {
      start: {
        say: [{ text: 'Я придумала имена нашим воздушным шарам. Их двенадцать. Все в честь тебя.' }, { text: 'Видела, ты говорил с другими. Я не ревную. Я просто очень внимательно пила чай.' }],
        choices: [
          { text: 'Для друзей места хватит всем', tone: 'honest', effects: { trust: 6, affection: 3 }, next: 'friends' },
          { text: 'Чай хоть вкусный был?', tone: 'joke', effects: { trust: 4, affection: 5 }, next: 'tea' },
        ],
      },
      friends: { say: 'Мудро. Ладно, они тоже милые. Сошью всем шарфы. Тебе — самый длинный.', emote: 'cheer' },
      tea: { say: 'Не помню! Чашка была пустая! Я волновалась!', emote: 'laugh' },
    },
  },
  {
    id: 'amir:trust', companions: ['amir'], priority: 50, once: true, when: { minLevel: 'friend' },
    nodes: {
      start: {
        say: 'Знаешь, почему я бегаю? Боюсь, что если остановлюсь, про меня забудут.',
        choices: [
          { text: 'Я не забуду, даже если ты пойдёшь шагом', tone: 'honest', effects: { trust: 9, affection: 9, flags: ['knows_secret'] }, next: 'calm' },
          { text: 'Тебя невозможно забыть', tone: 'kind', effects: { trust: 8, affection: 9, flags: ['knows_secret'] }, next: 'never' },
        ],
      },
      calm: { say: 'Шагом… Попробую. Сегодня. Минут на пять. Спасибо.', emote: 'blush' },
      never: { say: 'Это официально лучшая фраза на острове. Вышью на флаге!', emote: 'cheer' },
    },
  },
  {
    id: 'amir:confess', companions: ['amir'], priority: 70, retryMs: 120_000, when: { minLevel: 'close', minTrust: 75, minAffection: 75, notFlags: ['romance:yes', 'romance:no'] },
    nodes: {
      start: {
        say: 'Сюрприз: ты мне нравишься! Да, это был секрет! Но сейчас я серьёзно. Скажи честно, я приму любой ответ.', emote: 'blush',
        choices: [
          { text: 'Ты мне тоже нравишься', tone: 'flirt', effects: { trust: 5, affection: 8, flags: ['romance:yes'] }, next: 'yes' },
          { text: 'Давай останемся друзьями', tone: 'honest', effects: { trust: 5, flags: ['romance:no'] }, next: 'no' },
          { text: 'Дай мне подумать', next: 'later' },
        ],
      },
      yes: { say: 'Он сказал ДА! Остров, ты слышал?! Так. Дыши, Амир. Дыши.', emote: 'cheer' },
      no: { say: 'Друзья. Хорошо. Честно, хорошо! Лучшие друзья тоже бегают вместе.' },
      later: { say: 'Думай сколько нужно! Я подожду вон там. Чуть-чуть дальше, чем обычно.' },
    },
  },
  {
    id: 'amir:date', companions: ['amir'], priority: 20, when: { minLevel: 'romantic' },
    nodes: {
      start: {
        say: [{ text: 'Свидание! Я пришла заранее. Вчера.' }, { text: 'Сегодня я шла к тебе шагом. Почти всю дорогу. Гордишься?' }],
        choices: [
          { text: 'Взять за руку', tone: 'kind', effects: { trust: 3, affection: 4 }, next: 'hand' },
          { text: 'Горжусь тобой', tone: 'support', effects: { trust: 4, affection: 4 }, next: 'proud' },
        ],
      },
      hand: { say: 'Теперь и бежать никуда не надо. Странное чувство. Хорошее.', emote: 'blush' },
      proud: { say: 'Он гордится! Всё, побежала рассказывать облакам! И сразу обратно!', emote: 'laugh' },
    },
  },
];

export const DIALOGUES: Dialogue[] = [
  ...amir,
  ...witty, ...joker, ...tsundere, ...supportive,
  ...questTalk('sora_vinyl', 'sora', {
    ask: 'Ветер стащил три мои пластинки. Поможешь? Обещаю поставить ту, под которую ты смешно киваешь.',
    yes: 'Знала, что согласишься. Они где-то светятся, как и моё самолюбие.', no: 'Хорошо, но тишина на твоей совести.',
    done: 'Стой. Это они? Все три? И даже не поцарапал?', reply: 'Включай, диджей',
    thanks: 'Первая песня твоя. Кивать разрешаю. Смешно — тоже.',
  }),
  ...questTalk('sora_edge', 'sora', {
    ask: 'Хочу сыграть на самом краю острова. Там лучшая акустика и худшая страховка. Проводишь?',
    yes: 'Веди. А потом полёт до конца, без «ой, я нажал не туда».', no: 'Край подождёт. Он вообще терпеливый.',
    done: 'Это был лучший сет в моей жизни. Публика из одного человека, а шумно, как на стадионе.', reply: 'Я кричал громче всех',
    thanks: 'Я слышала. Поэтому и сбилась. Один раз. Никому не говори.',
  }),
  ...questTalk('mika_letters', 'mika', {
    ask: 'Я запустила воздушную рассылку! Ладно, я споткнулась. Четыре письма летают где-то тут. Поможешь?',
    yes: 'Ты официально почтальон! Зарплата: моё уважение, раз в месяц.', no: 'Ничего, письма подождут. Они бумажные, у них терпение листовое.',
    done: 'Все четыре! А одно, кстати, было тебе. Там написано: «Спасибо, что нашёл».', reply: 'Доставка выполнена',
    thanks: 'Пять звёзд! Сервис лучше моего, а я тут вообще-то курьер.',
  }),
  ...questTalk('mika_record', 'mika', {
    ask: 'Мировой рекорд! Прыгающая доставка по воздуху! Ты прыгаешь, я визжу. Готов?',
    yes: 'Шесть прыжков, пока я на шаре! И два победных жеста, иначе комиссия не засчитает.', no: 'Рекорд подождёт. Конкурентов всё равно нет, я проверяла.',
    done: 'Мы в книге рекордов! Книгу я нарисовала сама, но печать настоящая. Картофельная.', reply: 'Мы лучшая команда',
    thanks: 'Лучшая! Вписала нас на первую страницу. И на вторую. Там всего две.',
  }),
  ...questTalk('rin_gears', 'rin', {
    ask: 'Я ничего не теряла. Просто четыре шестерёнки сейчас… не здесь. Если увидишь, принеси. Это не просьба!',
    yes: 'Ну… хорошо. В смысле, как хочешь. Они светятся, не пропустишь.', no: 'И не надо! Сама справлюсь. Как всегда.',
    done: 'Ты правда их нашёл? Все? Я… кхм. Приемлемо.', reply: 'Рад помочь',
    thanks: 'Спасибо. Да, я это сказала. Нет, повторять не буду.',
  }),
  ...questTalk('rin_test', 'rin', {
    ask: 'Новому шару нужен испытатель. Ты первый попался. Совершенно случайно. Я ждала тут всего час.',
    yes: 'Сначала в мастерскую, потом два полных полёта. И не отпускай верёвку раньше времени!', no: 'Ладно. Испытаю на мешке с песком. Он хотя бы не спорит.',
    done: 'Два полёта, и шов держит. И ты держал. Крепко.', reply: 'С тобой не страшно',
    thanks: 'Глупости говоришь. …Назову модель твоим именем. Только попробуй разболтать.',
  }),
  ...questTalk('hana_seeds', 'hana', {
    ask: 'Ветер разнёс мешочки с семенами. Поможешь собрать? Можно не спешить.',
    yes: 'Спасибо! Они светятся зелёным. И смотри под ноги, ладно?', no: 'Конечно, отдыхай. Семена никуда не денутся.',
    done: 'Все три! Знаешь, половину цветов я посажу в твою честь.', reply: 'Посадим вместе',
    thanks: 'Вместе они точно вырастут. Проверено.',
  }),
  ...questTalk('hana_walk', 'hana', {
    ask: 'Хочу выбрать место для сада. Сходим в рощу, а потом на площадь? Просто погуляем.',
    yes: 'Чудесно. Я возьму воду и хорошее настроение.', no: 'Тогда в другой раз. Роща подождёт.',
    done: 'Кажется, я нашла место. Там, где мы остановились и молчали.', reply: 'Хорошее место',
    thanks: 'Самое лучшее. Приходи поливать. Или просто приходи.',
  }),
];
