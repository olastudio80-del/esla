import type { HealthSnapshot, VitalSample } from '@/features/health/types';

/**
 * Приложения, которые пишут в Health Connect, — по имени пакета.
 *
 * Человеку имя пакета («com.sec.android.app.shealth») ничего не скажет, а
 * строка «данные приходят из Samsung Health» сразу объясняет, откуда пульс и
 * куда идти, если его нет. Незнакомое приложение показываем как есть: это
 * лучше, чем скрыть источник.
 */
const KNOWN: Record<string, string> = {
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mi.health': 'Mi Fitness',
  'com.xiaomi.hm.health': 'Zepp Life',
  'com.huami.watch.hmwatchmanager': 'Zepp',
  'com.huawei.health': 'Huawei Health',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.ouraring.oura': 'Oura',
  'com.heytap.health': 'HeyTap Health',
  'com.oplus.health': 'OHealth',
  'com.realme.link': 'realme Link',
  'com.google.android.apps.healthdata': 'Health Connect',
};

export function sourceName(packageName: string): string {
  return KNOWN[packageName] ?? packageName;
}

/** Откуда пришли показатели — без повторов, в порядке появления. */
export function sourceNames(snapshot: HealthSnapshot): string[] {
  const samples: (VitalSample | null)[] = [
    snapshot.heartRate,
    snapshot.sleepMinutes,
    snapshot.oxygen,
    snapshot.steps,
    snapshot.hrvMs,
  ];
  const names: string[] = [];
  for (const sample of samples) {
    const source = sample?.source;
    if (!source) continue;
    const name = sourceName(source);
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

/**
 * Пришло ли что-то, что меряет именно браслет: пульс, сон, кислород.
 *
 * Шаги для этого не годятся: на Samsung их считает сам телефон, и Samsung
 * Health пишет их в Health Connect без всякого браслета. Раньше по одним
 * шагам приложение писало «Браслет подключён», а пульса и сна у человека не
 * было — и он не понимал, что не так.
 */
export function hasBraceletData(snapshot: HealthSnapshot): boolean {
  return snapshot.heartRate !== null || snapshot.sleepMinutes !== null || snapshot.oxygen !== null;
}
