import { getDb, transact } from './index';
import type { Meal, Medication, MedicationRow, ScheduleTimeRow } from './types';

import { dateKey, localISO } from '@/lib/date';

export type MedicationInput = {
  name: string;
  dosage?: string | null;
  form?: string | null;
  meal?: Meal;
  /** null — принимать постоянно. */
  courseDays?: number | null;
  note?: string | null;
  catalogId?: string | null;
  startedOn?: string;
  /** Времена приёма в сутках; пустой список допустим — лекарство «по требованию». */
  times: { hour: number; minute: number }[];
};

export async function listMedications(includeArchived = false): Promise<Medication[]> {
  const db = await getDb();
  const meds = await db.getAllAsync<MedicationRow>(
    `SELECT * FROM medications ${includeArchived ? '' : 'WHERE archived = 0'}
     ORDER BY archived, name COLLATE NOCASE`,
  );
  if (meds.length === 0) return [];

  // Все времена одним запросом вместо запроса на каждое лекарство.
  const times = await db.getAllAsync<ScheduleTimeRow>(
    `SELECT * FROM schedule_times ORDER BY hour, minute`,
  );
  const byMed = new Map<number, ScheduleTimeRow[]>();
  for (const row of times) {
    const list = byMed.get(row.medication_id);
    if (list) list.push(row);
    else byMed.set(row.medication_id, [row]);
  }
  return meds.map((m) => ({ ...m, times: byMed.get(m.id) ?? [] }));
}

export async function getMedication(id: number): Promise<Medication | null> {
  const db = await getDb();
  const med = await db.getFirstAsync<MedicationRow>('SELECT * FROM medications WHERE id = ?', [id]);
  if (!med) return null;
  const times = await db.getAllAsync<ScheduleTimeRow>(
    'SELECT * FROM schedule_times WHERE medication_id = ? ORDER BY hour, minute',
    [id],
  );
  return { ...med, times };
}

export async function createMedication(input: MedicationInput): Promise<number> {
  const db = await getDb();
  return transact(async () => {
    const res = await db.runAsync(
      `INSERT INTO medications (name, dosage, form, meal, course_days, started_on, note, catalog_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.name.trim(),
        input.dosage?.trim() || null,
        input.form ?? null,
        input.meal ?? 'any',
        input.courseDays ?? null,
        input.startedOn ?? dateKey(),
        input.note?.trim() || null,
        input.catalogId ?? null,
        localISO(),
      ],
    );
    const id = res.lastInsertRowId;
    await insertTimes(db, id, input.times);
    return id;
  });
}

export async function updateMedication(id: number, input: MedicationInput): Promise<void> {
  const db = await getDb();
  await transact(async () => {
    await db.runAsync(
      `UPDATE medications
       SET name = ?, dosage = ?, form = ?, meal = ?, course_days = ?, note = ?, catalog_id = ?
       WHERE id = ?`,
      [
        input.name.trim(),
        input.dosage?.trim() || null,
        input.form ?? null,
        input.meal ?? 'any',
        input.courseDays ?? null,
        input.note?.trim() || null,
        input.catalogId ?? null,
        id,
      ],
    );
    /*
     * Времена правим по разнице, а не пересоздаём. Оставшееся время хранит
     * свой номер: по нему кнопка «Ichdim» в уже стоящем напоминании находит
     * сегодняшний приём, а сам приём не теряет связь с расписанием. Новое
     * время получает отметку «заведено сейчас» — прошедшее сегодня оно
     * пропущенным не станет (см. ensureDosesForDate).
     */
    const existing = await db.getAllAsync<ScheduleTimeRow>(
      'SELECT * FROM schedule_times WHERE medication_id = ?',
      [id],
    );
    const wanted = new Set(input.times.map((t) => `${t.hour}:${t.minute}`));
    const gone = existing.filter((row) => !wanted.has(`${row.hour}:${row.minute}`));
    for (const row of gone) {
      // Ещё не наступившие и неотмеченные приёмы убранного времени ждать
      // больше нечего; принятые и пропущенные остаются историей.
      await db.runAsync(
        `DELETE FROM doses WHERE schedule_time_id = ? AND status = 'planned'`,
        [row.id],
      );
      await db.runAsync('DELETE FROM schedule_times WHERE id = ?', [row.id]);
    }
    const kept = new Set(existing.map((row) => `${row.hour}:${row.minute}`));
    await insertTimes(
      db,
      id,
      input.times.filter((t) => !kept.has(`${t.hour}:${t.minute}`)),
    );
  });
}

async function insertTimes(
  db: Awaited<ReturnType<typeof getDb>>,
  medicationId: number,
  times: { hour: number; minute: number }[],
) {
  // Дубликаты времён бессмысленны: два уведомления в одну минуту.
  const unique = new Map(times.map((t) => [`${t.hour}:${t.minute}`, t]));
  const now = localISO();
  for (const t of unique.values()) {
    await db.runAsync(
      'INSERT INTO schedule_times (medication_id, hour, minute, created_at) VALUES (?, ?, ?, ?)',
      [medicationId, t.hour, t.minute, now],
    );
  }
}

/** Убирает из списка, но сохраняет историю приёма. */
export async function archiveMedication(id: number): Promise<void> {
  const db = await getDb();
  await transact(async () => {
    await db.runAsync('UPDATE medications SET archived = 1 WHERE id = ?', [id]);
    await db.runAsync(`DELETE FROM doses WHERE medication_id = ? AND status = 'planned'`, [id]);
  });
}

/** Полное удаление вместе с историей — каскадом по внешним ключам. */
export async function deleteMedication(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM medications WHERE id = ?', [id]);
}

export async function setNotificationId(
  scheduleTimeId: number,
  notificationId: string | null,
): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE schedule_times SET notification_id = ? WHERE id = ?', [
    notificationId,
    scheduleTimeId,
  ]);
}
