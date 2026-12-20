/**
 * Уточняющие вопросы помощника: «где именно болит», «с какого времени».
 *
 * Раньше опрос заканчивался на слове «голова болит», и в записи оставалось
 * только оно. Врачу и близким этого мало: «болит затылок третий день» и
 * «заболел висок сегодня» — разные разговоры. Вопросы закрытые, с готовыми
 * ответами: так они работают без интернета и без языковой модели — голосом
 * (телефон узнаёт знакомое слово) или кнопками.
 *
 * Каждый ответ несёт кусочек будущей заметки на обоих языках (note): из них
 * складывается фраза «Головная боль: в области затылка, с сегодняшнего дня».
 *
 * О тревожных симптомах уточняющих вопросов нет намеренно: при боли в груди
 * расспрашивать некогда, человека сразу направляют за помощью.
 */

export type FollowUpOption = {
  id: string;
  /** Подпись кнопки и то, что человек скажет вслух. */
  uz: string;
  ru: string;
  /** Как это прозвучит в заметке. */
  noteUz: string;
  noteRu: string;
  /** Разговорные варианты ответа для распознавания голоса. */
  phrases?: string[];
};

export type FollowUp = {
  id: string;
  /** Вопрос; {symptom} не подставляется — вопрос пишется под свой симптом. */
  uz: string;
  ru: string;
  options: FollowUpOption[];
};

const option = (
  id: string,
  uz: string,
  ru: string,
  noteUz: string,
  noteRu: string,
  phrases: string[] = [],
): FollowUpOption => ({ id, uz, ru, noteUz, noteRu, phrases });

/** «С какого времени» — один вопрос на весь опрос, а не на каждый симптом. */
export const SINCE: FollowUp = {
  id: 'since',
  uz: 'Qachondan beri bezovta qilyapti?',
  ru: 'С какого времени беспокоит?',
  options: [
    option('today', 'Bugundan', 'С сегодняшнего дня', 'bugundan beri', 'с сегодняшнего дня', [
      'bugun', 'сегодня', 'с утра', 'ertalabdan',
    ]),
    option('yesterday', 'Kechadan', 'Со вчерашнего дня', 'kechadan beri', 'со вчерашнего дня', [
      'kecha', 'вчера',
    ]),
    option('days', 'Bir necha kundan', 'Несколько дней', 'bir necha kundan beri', 'несколько дней', [
      'bir necha kun', 'uch kun', 'ikki kun', 'несколько дней', 'три дня', 'два дня',
    ]),
    option('week', 'Bir haftadan koʻp', 'Больше недели', 'bir haftadan koʻp', 'больше недели', [
      'hafta', 'anchadan', 'неделю', 'давно', 'больше недели',
    ]),
  ],
};

export const FOLLOWUPS: Record<string, FollowUp[]> = {
  headache: [
    {
      id: 'where',
      uz: 'Boshingizning qayeri ogʻriyapti?',
      ru: 'Где именно болит голова?',
      options: [
        option('forehead', 'Peshona', 'Лоб', 'peshona sohasida', 'в области лба', ['peshonam', 'лоб', 'во лбу']),
        option('temples', 'Chakka', 'Виски', 'chakka sohasida', 'в висках', ['chakkam', 'виски', 'в висках', 'висок']),
        option('nape', 'Ensa', 'Затылок', 'ensa sohasida', 'в области затылка', ['ensam', 'затылок', 'в затылке', 'сзади']),
        option('whole', 'Butun bosh', 'Вся голова', 'butun bosh', 'вся голова', ['hammasi', 'butun boshim', 'вся голова', 'везде']),
      ],
    },
  ],
  dizziness: [
    {
      id: 'when',
      uz: 'Boshingiz qachon aylanadi?',
      ru: 'Когда кружится голова?',
      options: [
        option('standing', 'Oʻrnimdan turganda', 'Когда встаю', 'oʻrnidan turganda', 'при вставании', ['turganda', 'когда встаю', 'встаю']),
        option('turning', 'Boshimni burganda', 'Когда поворачиваю голову', 'boshni burganda', 'при повороте головы', ['burganda', 'поворачиваю']),
        option('always', 'Doim', 'Постоянно', 'doimiy', 'постоянно', ['doim', 'har doim', 'постоянно', 'всё время']),
      ],
    },
  ],
  nausea: [
    {
      id: 'vomit',
      uz: 'Qusdingizmi?',
      ru: 'Была ли рвота?',
      options: [
        option('yes', 'Ha, qusdim', 'Да, была', 'qusish boʻldi', 'была рвота', ['ha', 'qusdim', 'да', 'была', 'рвало']),
        option('no', 'Yoʻq', 'Нет', 'qusish boʻlmadi', 'рвоты не было', ['yoq', 'yoʻq', 'нет', 'не было']),
      ],
    },
  ],
  stomach: [
    {
      id: 'where',
      uz: 'Qorningizning qayeri ogʻriyapti?',
      ru: 'Где именно болит живот?',
      options: [
        option('upper', 'Yuqori qismi', 'Вверху', 'qorinning yuqori qismida', 'в верхней части живота', ['yuqorida', 'tepada', 'вверху', 'сверху', 'желудок']),
        option('lower', 'Pastki qismi', 'Внизу', 'qorinning pastki qismida', 'внизу живота', ['pastda', 'внизу', 'снизу']),
        option('right', 'Oʻng tomoni', 'Справа', 'oʻng tomonda', 'справа', ['oʻngda', 'ong tomon', 'справа', 'правый бок']),
        option('left', 'Chap tomoni', 'Слева', 'chap tomonda', 'слева', ['chapda', 'chap tomon', 'слева', 'левый бок']),
        option('whole', 'Butun qorin', 'Весь живот', 'butun qorin', 'весь живот', ['hammasi', 'butun qornim', 'весь живот', 'везде']),
      ],
    },
  ],
  insomnia: [
    {
      id: 'how',
      uz: 'Uyqungiz qanday buzilgan?',
      ru: 'Что именно со сном?',
      options: [
        option('falling', 'Uxlab qola olmayman', 'Не могу уснуть', 'uxlab qolish qiyin', 'трудно уснуть', ['uxlay olmayman', 'uxlab qololmayman', 'не могу уснуть', 'не засыпаю']),
        option('waking', 'Tez-tez uygʻonaman', 'Часто просыпаюсь', 'tez-tez uygʻonadi', 'частые пробуждения', ['uygʻonaman', 'просыпаюсь', 'часто просыпаюсь']),
        option('early', 'Juda erta uygʻonaman', 'Просыпаюсь слишком рано', 'juda erta uygʻonadi', 'ранние пробуждения', ['erta', 'рано', 'рано просыпаюсь']),
      ],
    },
  ],
  swelling: [
    {
      id: 'where',
      uz: 'Qayeringiz shishgan?',
      ru: 'Где отёки?',
      options: [
        option('legs', 'Oyoqlar', 'Ноги', 'oyoqlarda', 'на ногах', ['oyogʻim', 'oyoqlarim', 'ноги', 'на ногах']),
        option('hands', 'Qoʻllar', 'Руки', 'qoʻllarda', 'на руках', ['qoʻlim', 'qoʻllarim', 'руки', 'на руках']),
        option('face', 'Yuz', 'Лицо', 'yuzda', 'на лице', ['yuzim', 'лицо', 'на лице']),
      ],
    },
  ],
  rash: [
    {
      id: 'where',
      uz: 'Toshma qayerda?',
      ru: 'Где сыпь?',
      options: [
        option('face', 'Yuzda', 'На лице', 'yuzda', 'на лице', ['yuzim', 'лицо', 'на лице']),
        option('arms', 'Qoʻllarda', 'На руках', 'qoʻllarda', 'на руках', ['qoʻlim', 'руки', 'на руках']),
        option('body', 'Tanada', 'На теле', 'tanada', 'на теле', ['tanam', 'badanim', 'тело', 'на теле', 'спина', 'живот']),
        option('legs', 'Oyoqlarda', 'На ногах', 'oyoqlarda', 'на ногах', ['oyogʻim', 'ноги', 'на ногах']),
      ],
    },
    {
      id: 'itch',
      uz: 'Qichishadimi?',
      ru: 'Чешется?',
      options: [
        option('yes', 'Ha', 'Да', 'qichishadi', 'зудит', ['ha', 'qichiydi', 'да', 'чешется']),
        option('no', 'Yoʻq', 'Нет', 'qichishmaydi', 'не зудит', ['yoq', 'yoʻq', 'нет', 'не чешется']),
      ],
    },
  ],
  palpitations: [
    {
      id: 'when',
      uz: 'Yuragingiz qachon tez uradi?',
      ru: 'Когда учащается сердцебиение?',
      options: [
        option('rest', 'Tinch turganda', 'В покое', 'tinch holatda', 'в покое', ['tinch', 'oʻtirganda', 'yotganda', 'в покое', 'когда сижу', 'когда лежу']),
        option('moving', 'Harakat qilganda', 'При нагрузке', 'harakat paytida', 'при нагрузке', ['yurganda', 'harakatda', 'при ходьбе', 'когда иду', 'при нагрузке']),
      ],
    },
  ],
  pressure: [
    {
      id: 'measured',
      uz: 'Bosimni oʻlchadingizmi?',
      ru: 'Вы измеряли давление?',
      options: [
        option('yes', 'Ha, oʻlchadim', 'Да, измерял', 'bosim oʻlchangan, yuqori', 'измерено, повышено', ['ha', 'oʻlchadim', 'да', 'измерял', 'мерил']),
        option('no', 'Yoʻq, oʻlchamadim', 'Нет, не измерял', 'bosim oʻlchanmagan', 'не измерялось', ['yoq', 'yoʻq', 'oʻlchamadim', 'нет', 'не мерил', 'не измерял']),
      ],
    },
  ],
};

/** Один шаг уточнения: к какому симптому вопрос и сам вопрос. */
export type FollowUpStep = { symptom: string | null; question: FollowUp };

/**
 * Очередь уточняющих вопросов для выбранных симптомов: сначала свои вопросы
 * каждого симптома, в конце — общий «с какого времени». Пустая очередь —
 * уточнять нечего.
 */
export function followUpSteps(symptoms: readonly string[]): FollowUpStep[] {
  const steps: FollowUpStep[] = [];
  for (const symptom of symptoms) {
    for (const question of FOLLOWUPS[symptom] ?? []) steps.push({ symptom, question });
  }
  if (symptoms.length > 0) steps.push({ symptom: null, question: SINCE });
  return steps;
}
