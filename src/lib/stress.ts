import { daysBetween } from './date';

/**
 * Оценка напряжения по вариабельности пульса (RMSSD).
 *
 * В Health Connect и HealthKit записи «стресс» нет: свой «уровень стресса»
 * каждый производитель браслета считает сам и наружу не отдаёт. Отдаётся
 * только вариабельность пульса — из неё оценку и собираем.
 *
 * ГЛАВНОЕ ПРАВИЛО: сравниваем человека только с ним самим. У пожилых
 * вариабельность низкая сама по себе — 15–25 мс при «норме» молодого в
 * 40–60. Любой общий порог записал бы в «напряжённые» всех наших
 * пользователей разом и навсегда. Поэтому ориентир — медиана его же
 * последних двух недель, а оценка говорит лишь «сегодня ниже обычного для
 * него».
 *
 * Это не диагноз и не измерение стресса, а грубая трёхступенчатая оценка:
 * вариабельность падает и от недосыпа, и от простуды, и от лекарств. На
 * экране она всегда подписана как оценка браслета.
 */

export type StressLevel = 'low' | 'medium' | 'high';

/** Одно значение на местные сутки: последнее измерение этого дня. */
export type HrvDay = {
  /** 'YYYY-MM-DD' по местному времени. */
  day: string;
  /** RMSSD в миллисекундах. */
  rmssd: number;
};

/** Сколько прошлых дней служат ориентиром. */
export const BASELINE_DAYS = 14;

/**
 * Меньше пяти дней — ориентира ещё нет. Медиана по двум-трём ночам скачет
 * от одной плохой ночи, и оценка была бы угадыванием. В этом случае ответ
 * — null: «данных пока мало», а не «всё спокойно».
 */
export const MIN_BASELINE_DAYS = 5;

/** Доля от обычного, с которой вариабельность считается обычной. */
const LOW_FROM = 0.85;
/** Ниже этой доли — заметно ниже обычного. */
const MEDIUM_FROM = 0.65;

/** Браслет иногда пишет ноль или мусор: такое значение — не измерение. */
function valid(rmssd: number): boolean {
  return Number.isFinite(rmssd) && rmssd > 0 && rmssd < 500;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Записать значение дня и выбросить всё старше двух недель.
 *
 * Значение того же дня заменяется: браслет досылает данные порциями, и
 * последнее чтение — самое полное. Дни «из будущего» (часы телефона
 * переводили назад) тоже уходят: иначе они навсегда застряли бы в
 * ориентире.
 */
export function recordHrv(history: readonly HrvDay[], day: string, rmssd: number): HrvDay[] {
  const kept = history.filter((entry) => {
    if (entry.day === day || !valid(entry.rmssd)) return false;
    const age = daysBetween(entry.day, day);
    return age > 0 && age <= BASELINE_DAYS;
  });
  if (valid(rmssd)) kept.push({ day, rmssd });
  return kept.sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Оценка на день `day` или null, если сказать нечего.
 *
 * null — нет измерения за этот день или ориентир ещё не набрался. Вызывающий
 * не должен превращать null в «низкое»: это «не знаем».
 */
export function estimateStress(history: readonly HrvDay[], day: string): StressLevel | null {
  const today = history.find((entry) => entry.day === day);
  if (!today || !valid(today.rmssd)) return null;

  // Сам день в ориентир не входит: иначе плохая ночь тянула бы планку
  // вниз и сама себя оправдывала.
  const baseline = history
    .filter((entry) => {
      if (!valid(entry.rmssd)) return false;
      const age = daysBetween(entry.day, day);
      return age > 0 && age <= BASELINE_DAYS;
    })
    .map((entry) => entry.rmssd);
  if (baseline.length < MIN_BASELINE_DAYS) return null;

  const usual = median(baseline);
  if (usual === null || usual <= 0) return null;

  const ratio = today.rmssd / usual;
  if (ratio >= LOW_FROM) return 'low';
  if (ratio >= MEDIUM_FROM) return 'medium';
  return 'high';
}

/**
 * Что сказать человеку про оценку напряжения на день `day`.
 *
 * level — оценка есть. collecting — браслет вариабельность меряет, но своего
 * ориентира у человека ещё не набралось: показывать уровень рано, и сказать
 * надо именно это, а не «нет данных». none — сказать нечего: за этот день
 * измерения нет или браслет вариабельность не меряет вовсе. Обещать такому
 * браслету «ещё несколько дней» было бы неправдой навсегда.
 */
export type StressState =
  | { kind: 'level'; level: StressLevel }
  | { kind: 'collecting'; days: number }
  | { kind: 'none' };

export function stressState(history: readonly HrvDay[], day: string): StressState {
  const level = estimateStress(history, day);
  if (level) return { kind: 'level', level };

  const measuredToday = history.some((entry) => entry.day === day && valid(entry.rmssd));
  const days = history.filter((entry) => {
    if (!valid(entry.rmssd)) return false;
    const age = daysBetween(entry.day, day);
    return age > 0 && age <= BASELINE_DAYS;
  }).length;
  if (days < MIN_BASELINE_DAYS && (measuredToday || days > 0)) {
    return { kind: 'collecting', days };
  }
  return { kind: 'none' };
}
