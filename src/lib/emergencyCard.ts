/** Как группу крови пишут врачи: и буквенное обозначение, и римская цифра. */
export const BLOOD_LABEL: Record<string, string> = {
  I: 'O (I)',
  II: 'A (II)',
  III: 'B (III)',
  IV: 'AB (IV)',
};

/** '1951-03-07' → '07.03.1951'. */
export function formatBirthDate(value: string): string {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}.${month}.${year}` : value;
}

/** Группа крови с резусом одной строкой: 'A (II) Rh+'; пусто — не указана. */
export function bloodLine(group: string, rh: string): string {
  const label = BLOOD_LABEL[group];
  if (!label) return '';
  return rh === '+' || rh === '-' ? `${label} Rh${rh === '+' ? '+' : '−'}` : label;
}

/** Полных лет на сегодня по дате рождения 'YYYY-MM-DD'. */
export function ageFrom(birthDate: string, today: string): number | null {
  const [year, month, day] = birthDate.split('-').map(Number);
  const [nowYear, nowMonth, nowDay] = today.split('-').map(Number);
  if (!year || !month || !day || !nowYear) return null;
  const before = nowMonth < month || (nowMonth === month && nowDay < day);
  return nowYear - year - (before ? 1 : 0);
}
