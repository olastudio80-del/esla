import { localISO, parseLocalISO } from './date';

/**
 * Повторы напоминания, пока приём не отмечен.
 *
 * Браслет вибрирует не сам по себе: приложение браслета (Mi Fitness, Zepp,
 * Samsung Health) повторяет на руке каждое НОВОЕ уведомление телефона.
 * Одно напоминание — одна вибрация, и если человек её не заметил, дальше
 * тишина. Поэтому после времени приёма телефон показывает напоминание снова
 * и снова, пока человек не нажмёт «Ichdim» — в напоминании или в приложении.
 *
 * Повторы ставятся в системный планировщик заранее, отдельным уведомлением
 * на каждый момент: в минуту показа приложение может быть закрыто, и ничего
 * решить на ходу оно не сможет. Когда приём отмечен, оставшиеся повторы
 * снимаются (см. syncRepeats в features/notifications).
 */

/**
 * На каких минутах после времени приёма напоминать снова: полчаса каждые
 * пять минут, потом до двух часов каждые десять.
 *
 * Конец обязателен. Повтор «до бесконечности» система отменить без нас не
 * может: если человек в больнице, а телефон дома, браслет и телефон гудели
 * бы сутками. Через полчаса о неотмеченном приёме узнают близкие — дальше
 * это уже их забота, а не вибрации.
 */
export const REPEAT_OFFSETS_MIN: readonly number[] = [
  5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120,
];

/** На сколько вперёд расписываем повторы: сегодня и завтрашнее утро с днём. */
export const REPEAT_HORIZON_HOURS = 36;

/** Неотмеченный приём — столько, сколько нужно для текста повтора. */
export type PendingDose = {
  /** Местное время приёма, 'YYYY-MM-DDTHH:mm:ss'. */
  plannedAt: string;
  name: string;
  dosage: string | null;
};

export type RepeatPlan = {
  /** Постоянный номер повтора: по нему повтор находят и снимают. */
  id: string;
  /** Когда показать, местное время. */
  fireAt: string;
  /** Время приёма, о котором напоминаем. */
  plannedAt: string;
  /** Лекарства этого времени приёма, ещё не отмеченные. */
  doses: PendingDose[];
};

/** '2026-12-02T08:00:00' + 5 → 'esla.repeat.20261202T0800.005'. */
export function repeatId(plannedAt: string, offsetMin: number): string {
  const compact = plannedAt.slice(0, 16).replace(/[-:]/g, '');
  return `esla.repeat.${compact}.${String(offsetMin).padStart(3, '0')}`;
}

/**
 * Какие повторы должны стоять в планировщике прямо сейчас.
 *
 * Лекарства одного времени приёма идут одним повтором: три таблетки в 08:00
 * — это одна вибрация раз в пять минут, а не три подряд.
 *
 * Мест в планировщике немного (Android держит не больше 500 будильников на
 * приложение, iPhone — 64 уведомления), поэтому берём ближайшие по времени:
 * дальние встанут при следующей сверке — она идёт при каждом запуске, при
 * каждой отметке приёма и из фоновой задачи.
 *
 * @param pending неотмеченные приёмы: недавние, сегодняшние и завтрашние
 * @param nowISO местное «сейчас»
 * @param budget сколько повторов помещается в планировщик
 */
export function planRepeats(
  pending: readonly PendingDose[],
  nowISO: string,
  budget: number,
): RepeatPlan[] {
  if (budget <= 0) return [];
  const now = parseLocalISO(nowISO).getTime();
  const horizon = now + REPEAT_HORIZON_HOURS * 3_600_000;

  const byTime = new Map<string, PendingDose[]>();
  for (const dose of pending) {
    const group = byTime.get(dose.plannedAt);
    if (group) group.push(dose);
    else byTime.set(dose.plannedAt, [dose]);
  }

  const plans: RepeatPlan[] = [];
  for (const [plannedAt, doses] of byTime) {
    const planned = parseLocalISO(plannedAt).getTime();
    if (planned > horizon) continue;
    // Порядок в тексте не должен зависеть от порядка строк в базе: иначе
    // сверка каждый раз считала бы повтор изменившимся и ставила его заново.
    const sorted = [...doses].sort((a, b) => a.name.localeCompare(b.name));
    for (const offset of REPEAT_OFFSETS_MIN) {
      const fire = planned + offset * 60_000;
      // Запас в полминуты: уведомление «на сейчас» система могла бы показать
      // мгновенно — сразу после нажатия «Ichdim» на соседнем лекарстве.
      if (fire <= now + 30_000) continue;
      plans.push({
        id: repeatId(plannedAt, offset),
        fireAt: localISO(new Date(fire)),
        plannedAt,
        doses: sorted,
      });
    }
  }

  plans.sort((a, b) => (a.fireAt < b.fireAt ? -1 : a.fireAt > b.fireAt ? 1 : a.id < b.id ? -1 : 1));
  return plans.slice(0, budget);
}

/** «Аспирин 100 мг, Метформин 500 мг» — что именно ещё не принято. */
export function repeatBody(doses: readonly PendingDose[]): string {
  return doses.map((dose) => (dose.dosage ? `${dose.name} ${dose.dosage}` : dose.name)).join(', ');
}
