import { addDays } from './date';

/**
 * Одним словом: как дела у родителя.
 *
 * Экран «Holat» раньше отвечал на этот вопрос только когда всё плохо —
 * красной карточкой. Когда всё хорошо, наверху не было ничего: человек видел
 * россыпь плиток и сам складывал из них ответ. Здесь ответ собирается один
 * раз и по одним правилам — для экрана близкого и для сайта клиники.
 */
export type Overall =
  /** Родитель сообщил о тревожном самочувствии, и это ещё никто не отметил. */
  | 'alarm'
  /** Сегодня есть неотмеченный приём, время которого прошло. */
  | 'missed'
  /**
   * Тревога была недавно, и кто-то из близких уже нажал «видел». Это не
   * «всё спокойно»: жалоба на боль в груди не проходит от нажатия кнопки.
   */
  | 'recent'
  /** Часть данных прочитать не удалось — утверждать нечего. */
  | 'unknown'
  /** Больше суток телефон родителя ничего не передавал. */
  | 'silent'
  /** Данных ещё не было вовсе. */
  | 'empty'
  /** Пропусков нет, часть сегодняшних приёмов ещё впереди. */
  | 'waiting'
  /** Всё, что было назначено на сегодня, принято. */
  | 'ok';

export function overallStatus(input: {
  unknown: boolean;
  hasAlarm: boolean;
  /** Была ли за последние часы тревога, уже отмеченная увиденной. */
  recentAlarm?: boolean;
  missedToday: number;
  silent: boolean;
  totalToday: number;
  takenToday: number;
  /** Пришёл ли от родителя хоть один показатель браслета. */
  hasReadings: boolean;
}): Overall {
  // Тревога и пропуск важнее «не смогли узнать»: они уже известны и от
  // того, что соседний запрос не прошёл, меньше не стали.
  if (input.hasAlarm) return 'alarm';
  if (input.missedToday > 0) return 'missed';
  if (input.recentAlarm) return 'recent';
  if (input.unknown) return 'unknown';
  if (input.silent) return 'silent';
  if (input.totalToday === 0) return input.hasReadings ? 'ok' : 'empty';
  return input.takenToday >= input.totalToday ? 'ok' : 'waiting';
}

/** Приём в истории — общий вид для своей истории и истории родителя. */
export type HistoryDose = {
  id: string;
  /** Местное время приёма. */
  plannedAt: string;
  name: string;
  dosage: string | null;
  status: 'planned' | 'taken' | 'missed' | 'skipped';
  /** Когда отмечен, местное время; у родителя этого времени нет. */
  actedAt?: string | null;
};

export type HistoryDay = { date: string; doses: HistoryDose[] };

/** Раскладывает приёмы по последним дням, от старого дня к сегодняшнему. */
export function groupDoseDays(
  doses: readonly HistoryDose[],
  days: number,
  today: string,
): HistoryDay[] {
  const byDay = new Map<string, HistoryDose[]>();
  for (const dose of doses) {
    const day = dose.plannedAt.slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(dose);
    else byDay.set(day, [dose]);
  }
  const result: HistoryDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const list = byDay.get(date) ?? [];
    list.sort((a, b) =>
      a.plannedAt === b.plannedAt ? a.name.localeCompare(b.name) : a.plannedAt < b.plannedAt ? -1 : 1,
    );
    result.push({ date, doses: list });
  }
  return result;
}
