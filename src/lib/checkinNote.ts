import { FOLLOWUPS, SINCE, type FollowUp } from '@/data/followups';
import { symptomById } from '@/data/symptoms';

/**
 * Заметка о самочувствии из ответов опроса.
 *
 * Человек отвечает на закрытые вопросы — «голова», «затылок», «с сегодняшнего
 * дня» — а в истории и в отчёте должна стоять фраза, которую прочтёт врач:
 * «Головная боль: в области затылка. Беспокоит с сегодняшнего дня.» Фраза
 * собирается при показе, а не хранится: в базе лежат сами ответы, поэтому
 * смена языка приложения меняет и язык старых заметок.
 */

/** Ответ на уточняющий вопрос — так он хранится в записи. */
export type CheckinDetail = {
  /** Симптом, к которому вопрос; null — общий вопрос «с какого времени». */
  symptom: string | null;
  question: string;
  answer: string;
};

function questionOf(detail: CheckinDetail): FollowUp | undefined {
  if (detail.symptom === null) return detail.question === SINCE.id ? SINCE : undefined;
  return (FOLLOWUPS[detail.symptom] ?? []).find((item) => item.id === detail.question);
}

function answerNote(detail: CheckinDetail, lang: 'ru' | 'uz'): string | null {
  const option = questionOf(detail)?.options.find((item) => item.id === detail.answer);
  if (!option) return null;
  return lang === 'ru' ? option.noteRu : option.noteUz;
}

/**
 * Строки заметки: по одной на симптом, затем «с какого времени» и
 * выраженность. Симптом без уточнений идёт одним названием.
 */
export function checkinNoteLines(
  input: {
    symptoms: readonly string[];
    details?: readonly CheckinDetail[] | null;
    severity?: number | null;
  },
  lang: 'ru' | 'uz',
): string[] {
  const details = input.details ?? [];
  const lines: string[] = [];

  for (const id of input.symptoms) {
    const symptom = symptomById(id);
    const name = symptom ? (lang === 'ru' ? symptom.ru : symptom.uz) : id;
    const parts = details
      .filter((detail) => detail.symptom === id)
      .map((detail) => answerNote(detail, lang))
      .filter((part): part is string => part !== null);
    lines.push(parts.length > 0 ? `${name}: ${parts.join(', ')}` : name);
  }

  const since = details.find((detail) => detail.symptom === null && detail.question === SINCE.id);
  const sinceNote = since ? answerNote(since, lang) : null;
  if (sinceNote) lines.push(lang === 'ru' ? `Беспокоит ${sinceNote}` : `${capitalize(sinceNote)} bezovta qilmoqda`);

  if (input.severity) {
    lines.push(lang === 'ru' ? `Выраженность: ${input.severity} из 5` : `Kuchi: 5 dan ${input.severity}`);
  }
  return lines;
}

/** Та же заметка одной строкой — для отчёта и медкарты. */
export function checkinNote(
  input: Parameters<typeof checkinNoteLines>[0],
  lang: 'ru' | 'uz',
): string {
  return checkinNoteLines(input, lang).join('. ');
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
