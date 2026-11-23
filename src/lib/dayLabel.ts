import { addDays } from './date';

/**
 * День словами: «Сегодня», «Вчера», «24 ноября».
 *
 * В истории дата стояла как «2026-11-24» — так её хранит база, но не так
 * её читает человек, тем более пожилой.
 */

const MONTHS = {
  ru: [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
  ],
  uz: [
    'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
    'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
  ],
} as const;

const NEAR = {
  ru: { today: 'Сегодня', yesterday: 'Вчера' },
  uz: { today: 'Bugun', yesterday: 'Kecha' },
} as const;

/**
 * @param date 'YYYY-MM-DD' или полная местная метка времени
 * @param today сегодняшний день, 'YYYY-MM-DD'
 */
export function dayLabel(lang: 'ru' | 'uz', date: string, today: string): string {
  const day = date.slice(0, 10);
  if (day === today) return NEAR[lang].today;
  if (day === addDays(today, -1)) return NEAR[lang].yesterday;
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const name = MONTHS[lang][month - 1] ?? '';
  const base = lang === 'ru' ? `${dayOfMonth} ${name}` : `${dayOfMonth}-${name}`;
  // Год — только когда он не нынешний: иначе запись годичной давности
  // читалась бы как недавняя.
  return year === Number(today.slice(0, 4)) ? base : `${base} ${year}`;
}
