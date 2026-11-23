import { checkinNote, type CheckinDetail } from './checkinNote';
import { timeOf } from './date';
import type { HistoryDay } from './patientStatus';

/**
 * Ежедневный отчёт о состоянии: один день — одна карточка.
 *
 * Отдельные записи опроса читать трудно: три строки за день в разных
 * местах. Отчёт сводит день вместе — как человек себя чувствовал, на что
 * жаловался и с какими подробностями, сколько лекарств принял. Собирается
 * из того, что уже лежит на телефоне; ничего не придумывает и не оценивает.
 */

export type ReportCheckin = {
  created_at: string;
  feeling: 'good' | 'ok' | 'bad';
  symptoms: string[];
  details?: CheckinDetail[] | null;
  severity: number | null;
  note: string | null;
  alarm: boolean;
  /** 'ai' — запись из разговора с ИИ: заметка в ней уже полная. */
  source?: string;
};

export type DailyReport = {
  date: string;
  /** Худшее самочувствие за день; null — опроса в этот день не было. */
  feeling: 'good' | 'ok' | 'bad' | null;
  /** Был ли тревожный симптом. */
  alarm: boolean;
  /** Жалобы по времени: «08:10 — Головная боль: в области затылка…». */
  complaints: { time: string; text: string; alarm: boolean }[];
  /** Сколько раз за день человек ответил «хорошо» без жалоб. */
  fineChecks: number;
  dosesTaken: number;
  /** Приёмы, время которых уже прошло или которые отмечены. */
  dosesTotal: number;
};

const RANK = { good: 0, ok: 1, bad: 2 } as const;

/**
 * Отчёты по дням, от сегодняшнего к прошлым. День без опроса и без лекарств
 * в список не попадает — о нём нечего сказать.
 */
export function buildDailyReports(
  checkins: readonly ReportCheckin[],
  doseDays: readonly HistoryDay[],
  lang: 'ru' | 'uz',
): DailyReport[] {
  const byDay = new Map<string, ReportCheckin[]>();
  for (const checkin of checkins) {
    const day = checkin.created_at.slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(checkin);
    else byDay.set(day, [checkin]);
  }

  const days = new Set<string>([...byDay.keys(), ...doseDays.map((day) => day.date)]);
  const reports: DailyReport[] = [];
  for (const date of [...days].sort().reverse()) {
    const entries = [...(byDay.get(date) ?? [])].sort((a, b) =>
      a.created_at < b.created_at ? -1 : 1,
    );
    const doses = (doseDays.find((day) => day.date === date)?.doses ?? []).filter(
      (dose) => dose.status !== 'planned',
    );
    if (entries.length === 0 && doses.length === 0) continue;

    let feeling: DailyReport['feeling'] = null;
    for (const entry of entries) {
      if (feeling === null || RANK[entry.feeling] > RANK[feeling]) feeling = entry.feeling;
    }

    const complaints = entries
      .filter((entry) => entry.symptoms.length > 0 || entry.note)
      .map((entry) => {
        const note = entry.note?.trim() ?? '';
        // Заметку из разговора с ИИ написала модель, и в ней уже есть и
        // симптом, и место, и срок: рядом с перечнем симптомов она читалась
        // бы повтором. Тревожный симптом называем всегда — его нельзя
        // оставить на усмотрение пересказа.
        const parts =
          entry.source === 'ai' && note && !entry.alarm
            ? [note]
            : [checkinNote(entry, lang), note].filter((part) => part.length > 0);
        return { time: timeOf(entry.created_at), text: parts.join('. '), alarm: entry.alarm };
      });

    reports.push({
      date,
      feeling,
      alarm: entries.some((entry) => entry.alarm),
      complaints,
      fineChecks: entries.filter((entry) => entry.symptoms.length === 0 && !entry.note).length,
      dosesTaken: doses.filter((dose) => dose.status === 'taken').length,
      dosesTotal: doses.length,
    });
  }
  return reports;
}
