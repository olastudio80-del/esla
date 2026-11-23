/**
 * Что уходит модели вместе со словами человека: хвост разговора и список
 * лекарств. Чистые функции — их можно проверить без телефона и сети.
 */

export type AiLine = { role: 'user' | 'assistant'; text: string };

/** Лекарство в том виде, в каком его видит модель. */
export type AiMedicine = {
  name: string;
  dose: string | null;
  form: string | null;
  meal: string;
  /** Время приёма, «ЧЧ:ММ». */
  times: string[];
};

/** Сервер принимает не больше 60 реплик; оставляем запас. */
export const AI_MAX_LINES = 40;

/**
 * Последние реплики разговора.
 *
 * Сервер ждёт, что разговор начинается и кончается словами человека, поэтому
 * обрезаем не посередине пары: первая оставшаяся реплика — всегда его.
 * То, что отрезано, держит заметка — она уходит рядом.
 */
export function recentLines(lines: AiLine[], max = AI_MAX_LINES): AiLine[] {
  if (lines.length <= max) return lines;
  const tail = lines.slice(lines.length - max);
  const firstUser = tail.findIndex((line) => line.role === 'user');
  return firstUser <= 0 ? tail : tail.slice(firstUser);
}

type MedicineLike = {
  name: string;
  dosage: string | null;
  form: string | null;
  meal: string;
  times: { hour: number; minute: number }[];
};

const two = (value: number) => String(value).padStart(2, '0');

/** Только то, что названо в согласии: название, дозировка, форма, еда, время. */
export function medicinesForAi(medicines: MedicineLike[]): AiMedicine[] {
  return medicines.map((med) => ({
    name: med.name,
    dose: med.dosage,
    form: med.form,
    meal: med.meal,
    times: med.times.map((time) => `${two(time.hour)}:${two(time.minute)}`),
  }));
}

/** Есть ли в итоге разговора что записывать в историю болезни. */
export function worthSaving(turn: { alarm: boolean; note: string; symptoms: string[] }): boolean {
  return turn.alarm || turn.symptoms.length > 0 || turn.note.trim().length > 0;
}
