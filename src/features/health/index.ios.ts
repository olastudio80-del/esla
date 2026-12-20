import {
  getRequestStatusForAuthorization,
  isHealthDataAvailableAsync,
  isProtectedDataAvailableAsync,
  queryCategorySamples,
  queryQuantitySamples,
  queryStatisticsForQuantity,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';
import { AuthorizationRequestStatus } from '@react-native-healthkit/core';
import { Linking } from 'react-native';

import {
  EMPTY_SNAPSHOT,
  NONE_MISSING,
  type HealthProvider,
  type HealthField,
  type HealthSnapshot,
  type VitalSample,
} from './types';

import { addDays, localISO } from '@/lib/date';
import {
  emptyWeek,
  lastDays,
  rangeByDay,
  sleepByDay,
  type HealthWeek,
  type HeartDay,
  type OxygenDay,
} from '@/lib/healthHistory';

/**
 * HealthKit: пульс, шаги и сон из приложения «Здоровье». На iOS данные туда
 * пишут Apple Watch и приложения фитнес-браслетов.
 *
 * ОСОБЕННОСТЬ APPLE: узнать, дал ли пользователь доступ НА ЧТЕНИЕ, нельзя —
 * Apple скрывает это, чтобы приложение не делало выводов из самого отказа.
 * Поэтому «пусто» на iOS означает либо отсутствие доступа, либо отсутствие
 * данных, и различить их невозможно. Интерфейс в этом случае предлагает
 * открыть «Здоровье» и проверить разрешения — без обвинений в чей-либо адрес.
 */
const READ_TYPES = [
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierStepCount',
  'HKCategoryTypeIdentifierSleepAnalysis',
] as const;

/**
 * Кислород и вариабельность пульса — необязательные, и «готово» от них не
 * зависит: иначе у тех, кто подключил часы раньше, экран снова попросил бы
 * разрешение, которого не хватает только для двух новых показателей.
 *
 * Вариабельность в HealthKit — SDNN, а не RMSSD, как в Health Connect.
 * Числа разные, но оценка напряжения сравнивает человека только с его же
 * прошлыми днями на этом же телефоне, так что важна лишь неизменность
 * способа измерения, а не сам способ.
 */
const OPTIONAL_TYPES = [
  'HKQuantityTypeIdentifierOxygenSaturation',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
] as const;

function dayAgo(): Date {
  return new Date(Date.now() - 24 * 60 * 60 * 1000);
}

/** Значения HKCategoryValueSleepAnalysis, означающие именно сон, а не «в постели». */
const ASLEEP_VALUES = new Set([1, 3, 4, 5]);

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function lastNightRange(): { startDate: Date; endDate: Date } {
  const now = new Date();
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - 1);
  startDate.setHours(18, 0, 0, 0);
  const noon = new Date(now);
  noon.setHours(12, 0, 0, 0);
  return { startDate, endDate: noon > now ? now : noon };
}

export const health: HealthProvider = {
  kind: 'healthkit',

  async check() {
    if (!(await isHealthDataAvailableAsync())) return 'unsupported';
    const status = await getRequestStatusForAuthorization({ toRead: READ_TYPES });
    // shouldRequest — разрешение ещё ни разу не спрашивали.
    return status === AuthorizationRequestStatus.shouldRequest ? 'needs-permission' : 'ready';
  },

  async request() {
    if (!(await isHealthDataAvailableAsync())) return false;
    // true означает «диалог показан и закрыт», а не «доступ дан»:
    // что именно разрешили, Apple не сообщает.
    return requestAuthorization({ toRead: [...READ_TYPES, ...OPTIONAL_TYPES] });
  },

  // В фоне — если человек уже отвечал на вопрос о доступе и телефон
  // разблокирован: на заблокированном iPhone данные «Здоровья» зашифрованы и
  // не читаются. Будит приложение подписка (features/healthBackground.ios.ts).
  async backgroundAllowed() {
    if (!(await isHealthDataAvailableAsync())) return false;
    if (!(await isProtectedDataAvailableAsync())) return false;
    const status = await getRequestStatusForAuthorization({ toRead: READ_TYPES });
    return status === AuthorizationRequestStatus.unnecessary;
  },

  async missingOptional() {
    if (!(await isHealthDataAvailableAsync())) return NONE_MISSING;
    // Apple спрашивает оба показателя одним окном и не говорит, что именно
    // разрешили. Известно только, спрашивали ли вообще, — это и отвечаем.
    const status = await getRequestStatusForAuthorization({ toRead: OPTIONAL_TYPES });
    const unasked = status === AuthorizationRequestStatus.shouldRequest;
    return { oxygen: unasked, stress: unasked };
  },

  async openSettings() {
    // Разрешения HealthKit живут в приложении «Здоровье», не в настройках приложения.
    await Linking.openURL('x-apple-health://').catch(() => Linking.openSettings());
  },

  async read(): Promise<HealthSnapshot> {
    if (!(await isHealthDataAvailableAsync())) return EMPTY_SNAPSHOT;
    const unread: HealthField[] = [];
    const [heartRate, steps, sleepMinutes, oxygen, hrvMs] = await Promise.all([
      guarded('heartRate', unread, readHeartRate),
      guarded('steps', unread, readSteps),
      guarded('sleepMinutes', unread, readSleep),
      guarded('oxygen', unread, readOxygen),
      guarded('hrvMs', unread, readHrv),
    ]);
    return { heartRate, steps, sleepMinutes, oxygen, hrvMs, unread };
  },

  async week(): Promise<HealthWeek> {
    const days = lastDays(7);
    const week = emptyWeek(days);
    if (!(await isHealthDataAvailableAsync())) return week;
    // Каждый показатель сам по себе: сбой одного не оставляет экран без
    // остальных (см. то же место в index.android.ts).
    const quiet = <T,>(what: string, read: Promise<T>, fallback: T): Promise<T> =>
      read.catch((error) => {
        console.warn(`[esla] неделя: ${what} прочитать не удалось`, error);
        return fallback;
      });
    const [steps, heartRate, sleepMinutes, oxygen] = await Promise.all([
      quiet('шаги', weekSteps(days), week.steps),
      quiet('пульс', weekHeart(days), week.heartRate),
      quiet('сон', weekSleep(days), week.sleepMinutes),
      quiet('кислород', weekOxygen(days), week.oxygen),
    ]);
    return { days, steps, heartRate, sleepMinutes, oxygen };
  },
};

/** Местные сутки; сегодняшние — до текущего момента. */
function dayRange(day: string): { startDate: Date; endDate: Date } {
  const startDate = new Date(`${day}T00:00:00`);
  const end = new Date(`${addDays(day, 1)}T00:00:00`);
  const now = new Date();
  return { startDate, endDate: end > now ? now : end };
}

async function weekSteps(days: string[]): Promise<(number | null)[]> {
  return Promise.all(
    days.map(async (day) => {
      const stats = await queryStatisticsForQuantity(
        'HKQuantityTypeIdentifierStepCount',
        ['cumulativeSum'],
        { filter: { date: dayRange(day) }, unit: 'count' },
      );
      const total = stats.sumQuantity?.quantity;
      return total != null && total > 0 ? Math.round(total) : null;
    }),
  );
}

async function weekHeart(days: string[]): Promise<(HeartDay | null)[]> {
  return Promise.all(
    days.map(async (day) => {
      const stats = await queryStatisticsForQuantity(
        'HKQuantityTypeIdentifierHeartRate',
        ['discreteMin', 'discreteMax', 'discreteAverage'],
        { filter: { date: dayRange(day) }, unit: 'count/min' },
      );
      const min = stats.minimumQuantity?.quantity;
      const max = stats.maximumQuantity?.quantity;
      if (min == null || max == null || !(max > 0)) return null;
      return { min, max, avg: stats.averageQuantity?.quantity ?? (min + max) / 2 };
    }),
  );
}

async function weekSleep(days: string[]): Promise<(number | null)[]> {
  const samples = await queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
    limit: 0,
    ascending: true,
    // С вечера накануне первого дня: ночь первого дня началась вчера.
    filter: {
      date: { startDate: new Date(`${addDays(days[0], -1)}T18:00:00`), endDate: new Date() },
    },
  });
  return sleepByDay(
    days,
    samples
      .filter((sample) => ASLEEP_VALUES.has(sample.value))
      .map((sample) => ({
        start: localISO(new Date(sample.startDate)),
        end: localISO(new Date(sample.endDate)),
      })),
  );
}

async function weekOxygen(days: string[]): Promise<(OxygenDay | null)[]> {
  const samples = await queryQuantitySamples('HKQuantityTypeIdentifierOxygenSaturation', {
    limit: 0,
    ascending: true,
    unit: '%',
    filter: { date: { startDate: new Date(`${days[0]}T00:00:00`), endDate: new Date() } },
  });
  return rangeByDay(
    days,
    samples.map((sample) => ({
      at: localISO(new Date(sample.endDate)),
      // HealthKit хранит проценты долей единицы: 0.97, а не 97.
      value: sample.quantity <= 1 ? sample.quantity * 100 : sample.quantity,
    })),
  ).map((day) => (day ? { min: day.min, avg: day.avg } : null));
}

/**
 * Одно чтение: сбой не роняет остальные, но и не выдаётся за «данных нет» —
 * показатель попадает в список непрочитанных (см. HealthSnapshot.unread).
 */
async function guarded(
  field: HealthField,
  unread: HealthField[],
  reader: () => Promise<VitalSample | null>,
): Promise<VitalSample | null> {
  try {
    return await reader();
  } catch (error) {
    console.warn(`[esla] показатель ${field} прочитать не удалось`, error);
    unread.push(field);
    return null;
  }
}

async function readOxygen(): Promise<VitalSample | null> {
  const samples = await queryQuantitySamples('HKQuantityTypeIdentifierOxygenSaturation', {
    limit: 1,
    ascending: false,
    unit: '%',
    filter: { date: { startDate: dayAgo(), endDate: new Date() } },
  });
  const sample = samples[0];
  if (!sample) return null;
  // HealthKit хранит проценты долей единицы: 0.97, а не 97.
  const percent = sample.quantity <= 1 ? sample.quantity * 100 : sample.quantity;
  return {
    value: Math.round(percent * 10) / 10,
    measuredAt: localISO(new Date(sample.endDate)),
    source: sample.sourceRevision?.source?.name ?? null,
  };
}

async function readHrv(): Promise<VitalSample | null> {
  const samples = await queryQuantitySamples('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', {
    limit: 1,
    ascending: false,
    unit: 'ms',
    filter: { date: { startDate: dayAgo(), endDate: new Date() } },
  });
  const sample = samples[0];
  if (!sample) return null;
  return {
    value: sample.quantity,
    measuredAt: localISO(new Date(sample.endDate)),
    source: sample.sourceRevision?.source?.name ?? null,
  };
}

async function readHeartRate(): Promise<VitalSample | null> {
  // Только за сутки, как на Android: пульс недельной давности близкие
  // увидели бы как нынешний, если не вчитываться в подпись со временем.
  const samples = await queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', {
    limit: 1,
    ascending: false, // самое свежее измерение
    unit: 'count/min',
    filter: { date: { startDate: dayAgo(), endDate: new Date() } },
  });
  const sample = samples[0];
  if (!sample) return null;
  return {
    value: Math.round(sample.quantity),
    measuredAt: localISO(new Date(sample.endDate)),
    source: sample.sourceRevision?.source?.name ?? null,
  };
}

async function readSteps(): Promise<VitalSample | null> {
  const stats = await queryStatisticsForQuantity(
    'HKQuantityTypeIdentifierStepCount',
    ['cumulativeSum'],
    { filter: { date: { startDate: startOfToday(), endDate: new Date() } }, unit: 'count' },
  );
  const total = stats.sumQuantity?.quantity;
  if (total == null) return null;
  return {
    value: Math.round(total),
    measuredAt: localISO(stats.endDate ?? new Date()),
    source: stats.sources[0]?.name ?? null,
  };
}

async function readSleep(): Promise<VitalSample | null> {
  const range = lastNightRange();
  const samples = await queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
    limit: 0, // все записи за ночь
    ascending: false,
    filter: { date: range },
  });
  let minutes = 0;
  let latest: Date | null = null;
  let source: string | null = null;
  for (const sample of samples) {
    if (!ASLEEP_VALUES.has(sample.value)) continue;
    const from = new Date(sample.startDate).getTime();
    const to = new Date(sample.endDate).getTime();
    minutes += Math.max(0, (to - from) / 60_000);
    if (!latest || new Date(sample.endDate) > latest) {
      latest = new Date(sample.endDate);
      source = sample.sourceRevision?.source?.name ?? null;
    }
  }
  if (minutes === 0) return null;
  return { value: Math.round(minutes), measuredAt: localISO(latest ?? new Date()), source };
}

export * from './types';
