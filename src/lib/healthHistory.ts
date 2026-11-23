import { addDays, dateKey, parseLocalISO } from './date';

/**
 * Неделя показателей браслета по дням — для экрана «Mening koʻrsatkichlarim».
 *
 * Одно последнее число мало что говорит: 4 200 шагов — это много или мало
 * для этого человека? Рядом с неделей видно сразу. Здесь только раскладка по
 * дням, без чтения браслета: её можно проверить тестами.
 */

/** Пульс за день: от самого низкого до самого высокого. */
export type HeartDay = { min: number; max: number; avg: number };

/** Кислород за день: самое низкое и среднее. */
export type OxygenDay = { min: number; avg: number };

export type HealthWeek = {
  /** Дни от старого к сегодняшнему, 'YYYY-MM-DD'. */
  days: string[];
  /** null — за этот день записей нет. */
  steps: (number | null)[];
  /** Сон той ночи, что закончилась в этот день, в минутах. */
  sleepMinutes: (number | null)[];
  heartRate: (HeartDay | null)[];
  oxygen: (OxygenDay | null)[];
};

/** Последние n дней, сегодняшний — последним. */
export function lastDays(n: number, today: string = dateKey()): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) days.push(addDays(today, -i));
  return days;
}

export function emptyWeek(days: string[]): HealthWeek {
  const none = () => days.map(() => null);
  return { days, steps: none(), sleepMinutes: none(), heartRate: none(), oxygen: none() };
}

/**
 * Сон по дням. Ночь относим к дню, в который человек проснулся: сон с 23:00
 * до 06:30 — это сон «на сегодня», как его называет и сам человек. Дневной
 * сон прибавляется к тому же дню.
 *
 * @param sessions начало и конец сна в местном времени
 */
export function sleepByDay(
  days: readonly string[],
  sessions: readonly { start: string; end: string }[],
): (number | null)[] {
  const total = new Map<string, number>();
  for (const session of sessions) {
    const minutes =
      (parseLocalISO(session.end).getTime() - parseLocalISO(session.start).getTime()) / 60_000;
    if (!(minutes > 0)) continue;
    const day = session.end.slice(0, 10);
    total.set(day, (total.get(day) ?? 0) + minutes);
  }
  return days.map((day) => {
    const minutes = total.get(day);
    return minutes ? Math.round(minutes) : null;
  });
}

/** Измерения по дням: самое низкое, самое высокое и среднее за каждый день. */
export function rangeByDay(
  days: readonly string[],
  samples: readonly { at: string; value: number }[],
): (HeartDay | null)[] {
  const byDay = new Map<string, number[]>();
  for (const sample of samples) {
    if (!Number.isFinite(sample.value)) continue;
    const day = sample.at.slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(sample.value);
    else byDay.set(day, [sample.value]);
  }
  return days.map((day) => {
    const values = byDay.get(day);
    if (!values || values.length === 0) return null;
    const sum = values.reduce((a, b) => a + b, 0);
    return { min: Math.min(...values), max: Math.max(...values), avg: sum / values.length };
  });
}

/** Среднее по дням, где значение есть; null — таких дней нет. */
export function averageOf(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return null;
  return present.reduce((a, b) => a + b, 0) / present.length;
}

/** Сколько дней недели с данными. */
export function daysWithData(values: readonly unknown[]): number {
  return values.filter((value) => value !== null).length;
}
