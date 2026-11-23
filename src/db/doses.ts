import { getDb, transact } from './index';
import type { DoseStatus, DoseWithMedication, Meal } from './types';

import { addDays, atTime, dateKey, localISO, slotCounts } from '@/lib/date';

/**
 * Дозы не создаются на годы вперёд: это раздуло бы базу и ломалось бы при
 * каждой правке расписания. Вместо этого строки на нужный день появляются
 * при первом обращении к нему — а уведомления живут отдельно, в планировщике
 * системы. Поэтому любой экран, который показывает день, сначала вызывает
 * ensureDosesForDate.
 */
/**
 * Одновременные вызовы за один день делят одну работу: главный экран
 * спрашивает ближайшую дозу, список и прогресс одним Promise.all, и три
 * прохода по той же вставке ни к чему.
 */
const building = new Map<string, Promise<void>>();

export function ensureDosesForDate(dateISO: string = dateKey()): Promise<void> {
  const shared = building.get(dateISO);
  if (shared) return shared;
  // Снимаем из карты в любом случае: после сбоя следующий вызов должен
  // попробовать заново, а не получить ту же ошибку из кэша.
  const run = buildDosesForDate(dateISO).finally(() => building.delete(dateISO));
  building.set(dateISO, run);
  return run;
}

type Slot = {
  medication_id: number;
  schedule_time_id: number;
  hour: number;
  minute: number;
  created_at: string | null;
  name: string;
  dosage: string | null;
  meal: Meal;
};

/** Времена приёма, действующие в этот день: лекарство начато и курс не кончился. */
async function slotsForDate(dateISO: string): Promise<Slot[]> {
  const db = await getDb();
  return db.getAllAsync<Slot>(
    `SELECT m.id AS medication_id, s.id AS schedule_time_id, s.hour, s.minute, s.created_at,
            m.name, m.dosage, m.meal
       FROM medications m
       JOIN schedule_times s ON s.medication_id = m.id
      WHERE m.archived = 0
        AND m.started_on <= ?
        AND (m.course_days IS NULL
             OR date(m.started_on, '+' || (m.course_days - 1) || ' days') >= ?)`,
    [dateISO, dateISO],
  );
}

async function buildDosesForDate(dateISO: string): Promise<void> {
  const db = await getDb();
  const slots = await slotsForDate(dateISO);
  if (slots.length === 0) return;

  await transact(async () => {
    for (const slot of slots) {
      const plannedAt = atTime(dateISO, slot.hour, slot.minute);
      // Время приёма, которого в момент заведения уже не было в этом дне,
      // этим днём не планируем: 08:00, заведённое в 19:55, начинается
      // завтра, а не становится сегодняшним пропуском.
      if (!slotCounts(plannedAt, slot.created_at)) continue;
      // OR IGNORE опирается на UNIQUE(medication_id, planned_at): повторный
      // вызов за тот же день ничего не меняет и не трогает уже принятые дозы.
      await db.runAsync(
        `INSERT OR IGNORE INTO doses (medication_id, schedule_time_id, planned_at, status)
         VALUES (?, ?, ?, 'planned')`,
        [slot.medication_id, slot.schedule_time_id, plannedAt],
      );
    }
  });
}

/** Приём, который ещё не отмечен: о нём напоминание повторяется. */
export type UnconfirmedDose = {
  plannedAt: string;
  name: string;
  dosage: string | null;
  /** Как принимать относительно еды — для текста будильника. */
  meal: Meal;
};

/**
 * Неотмеченные приёмы для повторов напоминания и будильников: с указанного
 * момента, до конца сегодняшнего дня и ещё daysAhead дней.
 *
 * Будущие дни берём прямо из расписания, строк доз под них не создаём: день
 * появляется в базе при первом обращении к нему (см. ensureDosesForDate), и
 * заведённые заранее строки пережили бы правку расписания — завтра человек
 * увидел бы приём, который вчера вечером отменил.
 */
export async function unconfirmedDoses(
  sinceISO: string,
  daysAhead: number = 1,
): Promise<UnconfirmedDose[]> {
  const today = dateKey();
  const last = addDays(today, Math.max(1, daysAhead));
  await ensureDosesForDate(today);
  const db = await getDb();

  const rows = await db.getAllAsync<{
    medication_id: number;
    planned_at: string;
    status: DoseStatus;
    name: string;
    dosage: string | null;
    meal: Meal;
  }>(
    `SELECT d.medication_id, d.planned_at, d.status, m.name, m.dosage, m.meal
       FROM doses d
       JOIN medications m ON m.id = d.medication_id
      WHERE m.archived = 0 AND d.planned_at >= ? AND d.planned_at < ?`,
    [sinceISO, `${addDays(last, 1)}T00:00:00`],
  );

  const result: UnconfirmedDose[] = [];
  const known = new Set<string>();
  for (const row of rows) {
    known.add(`${row.medication_id}|${row.planned_at}`);
    if (row.status === 'planned' || row.status === 'missed') {
      result.push({
        plannedAt: row.planned_at,
        name: row.name,
        dosage: row.dosage,
        meal: row.meal,
      });
    }
  }

  for (let day = addDays(today, 1); day <= last; day = addDays(day, 1)) {
    for (const slot of await slotsForDate(day)) {
      const plannedAt = atTime(day, slot.hour, slot.minute);
      // Строка на этот день уже есть (его открывали заранее) — она учтена выше.
      if (known.has(`${slot.medication_id}|${plannedAt}`)) continue;
      if (!slotCounts(plannedAt, slot.created_at)) continue;
      result.push({ plannedAt, name: slot.name, dosage: slot.dosage, meal: slot.meal });
    }
  }
  return result;
}

/**
 * Отметить принятыми все неотмеченные лекарства одного времени приёма —
 * для кнопки в повторном напоминании, где они идут одним списком.
 *
 * @returns сколько приёмов отмечено
 */
export async function markTakenAt(plannedAt: string): Promise<number> {
  await ensureDosesForDate(plannedAt.slice(0, 10));
  const db = await getDb();
  const result = await db.runAsync(
    `UPDATE doses SET status = 'taken', acted_at = ?, synced = 0
      WHERE planned_at = ? AND status IN ('planned', 'missed')`,
    [localISO(), plannedAt],
  );
  return result.changes;
}

export async function listDosesForDate(
  dateISO: string = dateKey(),
): Promise<DoseWithMedication[]> {
  await ensureDosesForDate(dateISO);
  const db = await getDb();
  return db.getAllAsync<DoseWithMedication>(
    `SELECT d.*, m.name, m.dosage, m.form, m.meal
       FROM doses d
       JOIN medications m ON m.id = d.medication_id
      WHERE d.planned_at >= ? AND d.planned_at < ?
      ORDER BY d.planned_at, m.name COLLATE NOCASE`,
    [`${dateISO}T00:00:00`, `${addDays(dateISO, 1)}T00:00:00`],
  );
}

/**
 * Доза для большой карточки на главном экране: самая ранняя неотмеченная
 * за сегодня. Пропущенные тоже возвращаются — человек мог принять лекарство
 * с опозданием, и отметить это важнее, чем сохранить статистику чистой.
 */
export async function nextActionableDose(): Promise<DoseWithMedication | null> {
  const today = dateKey();
  await ensureDosesForDate(today);
  const db = await getDb();
  const dose = await db.getFirstAsync<DoseWithMedication>(
    `SELECT d.*, m.name, m.dosage, m.form, m.meal
       FROM doses d
       JOIN medications m ON m.id = d.medication_id
      WHERE d.planned_at >= ? AND d.planned_at < ?
        AND d.status IN ('planned', 'missed')
      ORDER BY d.planned_at
      LIMIT 1`,
    [`${today}T00:00:00`, `${addDays(today, 1)}T00:00:00`],
  );
  return dose ?? null;
}

export async function markDose(doseId: number, status: DoseStatus): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE doses SET status = ?, acted_at = ?, synced = 0 WHERE id = ?`,
    [status, status === 'planned' ? null : localISO(), doseId],
  );
}

/**
 * Переводит просроченные дозы в «пропущено». Вызывается при открытии
 * приложения и из фоновой задачи: именно этот переход рождает уведомление
 * родственнику в разделе «Ota-onam».
 *
 * @param graceMinutes сколько ждём подтверждения после времени приёма
 * @returns дозы, которые только что стали пропущенными
 */
export async function markOverdueAsMissed(graceMinutes: number): Promise<DoseWithMedication[]> {
  const db = await getDb();
  const cutoff = localISO(new Date(Date.now() - graceMinutes * 60_000));

  const overdue = await db.getAllAsync<DoseWithMedication>(
    `SELECT d.*, m.name, m.dosage, m.form, m.meal
       FROM doses d
       JOIN medications m ON m.id = d.medication_id
      WHERE d.status = 'planned' AND d.planned_at < ?`,
    [cutoff],
  );
  if (overdue.length === 0) return [];

  await db.runAsync(
    `UPDATE doses SET status = 'missed', synced = 0
      WHERE status = 'planned' AND planned_at < ?`,
    [cutoff],
  );
  return overdue.map((d) => ({ ...d, status: 'missed' as const }));
}

export type DayProgress = { taken: number; total: number };

export async function dayProgress(dateISO: string = dateKey()): Promise<DayProgress> {
  await ensureDosesForDate(dateISO);
  const db = await getDb();
  const row = await db.getFirstAsync<{ taken: number; total: number }>(
    `SELECT SUM(CASE WHEN status = 'taken' THEN 1 ELSE 0 END) AS taken,
            COUNT(*) AS total
       FROM doses
      WHERE planned_at >= ? AND planned_at < ?`,
    [`${dateISO}T00:00:00`, `${addDays(dateISO, 1)}T00:00:00`],
  );
  return { taken: row?.taken ?? 0, total: row?.total ?? 0 };
}

/** Один день истории приёма: то, что в базе отмечено за этот день. */
export type DoseDay = { date: string; doses: DoseWithMedication[] };

/**
 * История приёма за последние дни, от старого дня к сегодняшнему.
 *
 * Прошлые дни показываем как есть, строк под них не создаём: день, в
 * который приложение не открывали, остаётся пустым («отметок нет»).
 * Создать его задним числом значило бы объявить пропущенными приёмы
 * недельной давности — и близким ушла бы тревога о давно прошедшем.
 */
export async function doseDays(days = 7, endDate: string = dateKey()): Promise<DoseDay[]> {
  await ensureDosesForDate(endDate);
  const db = await getDb();
  const first = addDays(endDate, -(days - 1));
  const rows = await db.getAllAsync<DoseWithMedication>(
    `SELECT d.*, m.name, m.dosage, m.form, m.meal
       FROM doses d
       JOIN medications m ON m.id = d.medication_id
      WHERE d.planned_at >= ? AND d.planned_at < ?
      ORDER BY d.planned_at, m.name COLLATE NOCASE`,
    [`${first}T00:00:00`, `${addDays(endDate, 1)}T00:00:00`],
  );
  const byDay = new Map<string, DoseWithMedication[]>();
  for (const row of rows) {
    const day = row.planned_at.slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(row);
    else byDay.set(day, [row]);
  }
  const result: DoseDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(endDate, -i);
    result.push({ date, doses: byDay.get(date) ?? [] });
  }
  return result;
}

export type DayAdherence = DayProgress & { date: string };

/**
 * Неделя приёма для полоски из презентации: день за днём, принято из сколько.
 * Будущие дни остаются с нулями — это ещё не пропуск.
 */
export async function weekAdherence(endDate: string = dateKey()): Promise<DayAdherence[]> {
  const days: DayAdherence[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(endDate, -i);
    days.push({ date, ...(await dayProgress(date)) });
  }
  return days;
}

/** Доли принятого за период — для карточки «сколько дней подряд». */
export async function adherenceRate(days: number): Promise<number | null> {
  const db = await getDb();
  const from = `${addDays(dateKey(), -(days - 1))}T00:00:00`;
  const row = await db.getFirstAsync<{ taken: number; total: number }>(
    `SELECT SUM(CASE WHEN status = 'taken' THEN 1 ELSE 0 END) AS taken,
            COUNT(*) AS total
       FROM doses
      WHERE planned_at >= ? AND planned_at <= ?`,
    [from, localISO()],
  );
  if (!row?.total) return null;
  return row.taken / row.total;
}

/** Дозы, ожидающие отправки родственнику. */
export async function unsyncedDoses(): Promise<DoseWithMedication[]> {
  const db = await getDb();
  return db.getAllAsync<DoseWithMedication>(
    `SELECT d.*, m.name, m.dosage, m.form, m.meal
       FROM doses d
       JOIN medications m ON m.id = d.medication_id
      WHERE d.synced = 0 AND d.status != 'planned'
      ORDER BY d.planned_at`,
  );
}

/**
 * Наибольший номер дозы, когда-либо выданный базой; 0 — доз ещё не было.
 *
 * Именно выданный, а не наибольший из оставшихся: номера не используются
 * повторно (AUTOINCREMENT), а удалённая доза с большим номером могла уйти
 * наверх — по этой границе отправка убирает с сервера устаревший план.
 */
export async function lastDoseId(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ seq: number }>(
    `SELECT seq FROM sqlite_sequence WHERE name = 'doses'`,
  );
  return row?.seq ?? 0;
}

export async function markSynced(doseIds: number[]): Promise<void> {
  if (doseIds.length === 0) return;
  const db = await getDb();
  const placeholders = doseIds.map(() => '?').join(',');
  await db.runAsync(`UPDATE doses SET synced = 1 WHERE id IN (${placeholders})`, doseIds);
}
