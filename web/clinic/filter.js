// Чистые функции: как дела у пациента одним словом и кто из списка подходит
// под поиск и фильтр. Без DOM и без сети — их можно проверить в node
// (см. README).

import { toNumber, toTime } from './format.js';

// doses_missed сервер считает за последние 24 часа: приём пропущен либо
// запланирован и просрочен больше чем на два часа. Это не «за сегодня» —
// иначе вчерашний вечерний пропуск исчезал бы с карточки в полночь. Поэтому
// полоса на карточке говорит «за сутки», а плитка «Лекарства сегодня»
// (doses_today и doses_taken) по-прежнему только про сегодня.
export function needsAttention(patient) {
  return toTime(patient.alarm_at) !== null || (toNumber(patient.doses_missed) ?? 0) > 0;
}

// Сутки без единого захода в приложение. Вчерашние отметки ничего не говорят
// о сегодня, поэтому «всё спокойно» о таком пациенте писать нельзя.
export const SILENT_HOURS = 24;

/**
 * Одним словом, как дела у пациента: то, что врач ищет глазами первым.
 * Раньше карточка говорила только о плохом (полосой), а спокойствие и
 * «давно нет связи» приходилось вычитывать из плиток и мелкой строки.
 */
export function overallOf(patient, now) {
  if (toTime(patient.alarm_at) !== null) return 'alarm';
  if ((toNumber(patient.doses_missed) ?? 0) > 0) return 'missed';
  const seenAt = toTime(patient.seen_at);
  if (seenAt === null || now - seenAt > SILENT_HOURS * 3_600_000) return 'silent';
  return 'ok';
}

/** Группы фильтра. Тревога и неотмеченные приёмы — одна: «нужно внимание». */
export const GROUPS = ['all', 'attention', 'silent', 'ok'];

export function groupOf(patient, now) {
  const overall = overallOf(patient, now);
  return overall === 'alarm' || overall === 'missed' ? 'attention' : overall;
}

/**
 * Имя в виде, удобном для сравнения.
 *
 * Регистр и «ё» не важны. Апострофы узбекской латиницы убираются совсем:
 * в имени стоит «Joʻrayev», а с клавиатуры набирают «Jo'rayev» или
 * «Jorayev» — искать должны все три.
 */
export function normalizeName(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[ʻʼ'’‘`´]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Подходит ли пациент под набранное.
 *
 * Каждое слово запроса должно встретиться в имени, порядок не важен:
 * «каримова дил» находит «Dilnoza Karimova» так же, как «дил каримова» —
 * в журнале клиники фамилия часто стоит первой.
 */
export function matchesSearch(patient, query) {
  const words = normalizeName(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const name = normalizeName(patient.patient_name);
  return words.every((word) => name.includes(word));
}

/** Сколько пациентов в каждой группе — подписи на кнопках фильтра. */
export function countGroups(patients, now) {
  const counts = { all: patients.length, attention: 0, silent: 0, ok: 0 };
  for (const patient of patients) counts[groupOf(patient, now)] += 1;
  return counts;
}

/** Список после поиска и фильтра; порядок сервера сохраняется. */
export function filterPatients(patients, { search = '', group = 'all' }, now) {
  return patients.filter(
    (patient) =>
      (group === 'all' || groupOf(patient, now) === group) && matchesSearch(patient, search),
  );
}
