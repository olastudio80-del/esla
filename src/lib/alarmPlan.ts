import { parseLocalISO } from './date';
import type { PendingDose } from './repeats';

/**
 * Будильники о приёме: что и на когда ставить в телефон.
 *
 * Будильник — это отдельный звонок на каждое время приёма, а не уведомление:
 * он зажигает экран, показывает окно поверх блокировки и звенит, пока
 * человек не ответит. Ставится на конкретную минуту конкретного дня, поэтому
 * расписывается заранее, на несколько дней вперёд.
 */

/**
 * На сколько дней вперёд ставим будильники, считая сегодняшний нулевым.
 *
 * Запас нужен на случай, когда приложение несколько дней не запускалось
 * вовсе — ни человеком, ни фоновой задачей: поставленные заранее будильники
 * прозвенят и без него. Каждый запуск и каждая отметка приёма продлевают
 * расписание снова.
 */
export const ALARM_DAYS_AHEAD = 7;

/**
 * Больше стольких будильников разом не держим. Android даёт приложению не
 * больше 500 на всё, и из того же числа берутся повторы напоминаний.
 */
export const ALARM_LIMIT = 80;

export type AlarmPlan = {
  /** Время приёма — оно же номер будильника: по нему его находят и снимают. */
  plannedAt: string;
  /** Когда звонить, миллисекунды. */
  at: number;
  /** Неотмеченные лекарства этого времени: звонок один на всех. */
  doses: PendingDose[];
};

/**
 * Разложить неотмеченные приёмы на будущие (им ставится будильник) и уже
 * наступившие (по ним будильник мог прозвенеть и ещё ждёт ответа).
 *
 * Берутся ближайшие по времени: дальние встанут при следующей сверке.
 */
export function planAlarms(
  pending: readonly PendingDose[],
  nowISO: string,
  limit: number = ALARM_LIMIT,
): { alarms: AlarmPlan[]; due: string[] } {
  const now = parseLocalISO(nowISO).getTime();

  const byTime = new Map<string, PendingDose[]>();
  for (const dose of pending) {
    const group = byTime.get(dose.plannedAt);
    if (group) group.push(dose);
    else byTime.set(dose.plannedAt, [dose]);
  }

  const alarms: AlarmPlan[] = [];
  const due: string[] = [];
  for (const [plannedAt, doses] of byTime) {
    const at = parseLocalISO(plannedAt).getTime();
    if (at <= now) {
      due.push(plannedAt);
      continue;
    }
    // Порядок в тексте не зависит от порядка строк в базе.
    alarms.push({ plannedAt, at, doses: [...doses].sort((a, b) => a.name.localeCompare(b.name)) });
  }

  alarms.sort((a, b) => a.at - b.at);
  due.sort();
  return { alarms: alarms.slice(0, Math.max(0, limit)), due };
}

/**
 * Убрать повторы, которые пришлись бы раньше отложенного звонка.
 *
 * Человек нажал «через 10 минут» — значит, просил не беспокоить десять
 * минут; повтор через пять был бы ответом «нет» на его просьбу.
 *
 * @param until время приёма → до какого момента (мс) он отложен
 */
export function afterPostponed<T extends { plannedAt: string; fireAt: string }>(
  plans: readonly T[],
  until: Readonly<Record<string, number>>,
): T[] {
  return plans.filter((plan) => {
    const hold = until[plan.plannedAt];
    return hold === undefined || parseLocalISO(plan.fireAt).getTime() > hold;
  });
}
