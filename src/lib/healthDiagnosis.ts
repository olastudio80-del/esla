/**
 * «Почему от браслета ничего нет» — разбор того, что лежит в Health Connect.
 *
 * esla с браслетом не разговаривает: браслет отдаёт данные своему приложению
 * (Mi Fitness, Zepp), оно пишет в Health Connect, оттуда читаем мы. Когда
 * данных нет, обрыв может быть на любом из трёх участков, и снаружи они
 * выглядят одинаково — пустым экраном. Здесь по записям за три дня видно,
 * на каком именно.
 */

export type SourceField = 'heartRate' | 'steps' | 'sleepMinutes' | 'oxygen';

export type SourceReport = {
  field: SourceField;
  /** Разрешено ли esla читать этот показатель. */
  allowed: boolean;
  /** Сколько записей за три дня (не больше одной страницы чтения). */
  count: number;
  /** Самая свежая запись, местное время, или null. */
  latestAt: string | null;
  /** Имена пакетов приложений, которые эти записи написали. */
  sources: string[];
};

export type Verdict =
  /** esla ничего не разрешено читать. */
  | 'no-permission'
  /** В Health Connect за три дня нет ни одной записи ни от кого. */
  | 'empty'
  /** Записи есть, но не от приложения браслета (шаги самого телефона). */
  | 'no-band-app'
  /** Приложение браслета пишет, но пульса среди записей нет. */
  | 'band-no-heart'
  /** Приложение браслета пишет, и пульс есть. */
  | 'ok';

/** Приложения, которые пишут за браслеты Xiaomi и Amazfit. */
const BAND_APPS = new Set([
  'com.xiaomi.wearable',
  'com.mi.health',
  'com.xiaomi.hm.health',
  'com.huami.watch.hmwatchmanager',
]);

export function isBandApp(packageName: string): boolean {
  return BAND_APPS.has(packageName);
}

/** Все приложения, от которых есть записи, — без повторов. */
export function allSources(reports: readonly SourceReport[]): string[] {
  const seen: string[] = [];
  for (const report of reports) {
    for (const source of report.sources) if (!seen.includes(source)) seen.push(source);
  }
  return seen;
}

export function verdict(reports: readonly SourceReport[]): Verdict {
  if (reports.every((report) => !report.allowed)) return 'no-permission';
  if (reports.every((report) => report.count === 0)) return 'empty';
  const fromBand = (report: SourceReport) => report.sources.some(isBandApp);
  if (!reports.some(fromBand)) return 'no-band-app';
  const heart = reports.find((report) => report.field === 'heartRate');
  return heart && heart.count > 0 ? 'ok' : 'band-no-heart';
}
