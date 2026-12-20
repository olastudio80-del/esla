import {
  SdkAvailabilityStatus,
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
} from 'react-native-health-connect';
import type { BackgroundAccessPermission, Permission } from 'react-native-health-connect';

import {
  EMPTY_SNAPSHOT,
  NONE_MISSING,
  type HealthProvider,
  type HealthField,
  type HealthSnapshot,
  type VitalSample,
} from './types';

import { addDays, dateKey, localISO } from '@/lib/date';
import type { SourceField, SourceReport } from '@/lib/healthDiagnosis';
import {
  emptyWeek,
  lastDays,
  rangeByDay,
  sleepByDay,
  type HealthWeek,
  type HeartDay,
  type OxygenDay,
} from '@/lib/healthHistory';

/** Читаем только то, что показываем: пульс, шаги, сон. Ничего лишнего. */
const PERMISSIONS: Permission[] = [
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'SleepSession' },
];

/**
 * Кислород и вариабельность пульса — НЕОБЯЗАТЕЛЬНЫЕ. Дешёвые браслеты их
 * не меряют, а человек вправе отказать именно в них. «Браслет подключён»
 * от них не зависит: иначе у всех, кто подключил браслет до их появления,
 * экран внезапно сказал бы «не подключён».
 */
const OPTIONAL: Permission[] = [
  { accessType: 'read', recordType: 'OxygenSaturation' },
  { accessType: 'read', recordType: 'HeartRateVariabilityRmssd' },
];

/**
 * Читать и при закрытом приложении. Тоже необязательное: без него всё
 * работает как раньше, просто показатели уходят близким только когда
 * человек открывает приложение. На старых версиях Health Connect такого
 * разрешения нет — тогда запрос с ним падает, и просим без него.
 */
const BACKGROUND: BackgroundAccessPermission = {
  accessType: 'read',
  recordType: 'BackgroundAccessPermission',
};

/** Выдано ли чтение при закрытом приложении. Ничего не спрашивает. */
async function backgroundGranted(): Promise<boolean> {
  const granted = await getGrantedPermissions();
  return granted.some((g) => g.recordType === BACKGROUND.recordType);
}

let initialized = false;

async function ensureInitialized(): Promise<boolean> {
  if (initialized) return true;
  initialized = await initialize();
  return initialized;
}

/**
 * Какие из разрешений уже выданы. Человека ни о чём не спрашивает:
 * системный запрос делает только request(), за кнопкой «Bilaguzukni ulash».
 */
async function grantedOf(wanted: Permission[]): Promise<Permission[]> {
  const granted = await getGrantedPermissions();
  return wanted.filter((want) =>
    granted.some(
      (g) => 'recordType' in g && g.recordType === want.recordType && g.accessType === 'read',
    ),
  );
}

const grantedReads = () => grantedOf(PERMISSIONS);

/** Окно поиска данных: сутки назад — дальше показывать уже бессмысленно. */
function dayWindow() {
  const end = new Date();
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  return { operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() };
}

function todayWindow() {
  const start = new Date(`${dateKey()}T00:00:00`);
  return {
    operator: 'between' as const,
    startTime: start.toISOString(),
    endTime: new Date().toISOString(),
  };
}

/** Прошлая ночь: с 18:00 вчера до 12:00 сегодня — сон может начаться до полуночи. */
function lastNightWindow() {
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 1);
  start.setHours(18, 0, 0, 0);
  const end = new Date(now);
  end.setHours(12, 0, 0, 0);
  return {
    operator: 'between' as const,
    startTime: start.toISOString(),
    endTime: (end > now ? now : end).toISOString(),
  };
}

export const health: HealthProvider = {
  kind: 'health-connect',

  async check() {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE) return 'provider-missing';
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
      return 'provider-update';
    }
    if (!(await ensureInitialized())) return 'provider-missing';

    // «Готово» — только когда выдано всё основное: иначе экран сказал бы
    // «Bilaguzuk ulangan», а половины показателей там не было бы. Кислород
    // и вариабельность пульса сюда не входят (см. OPTIONAL).
    const granted = await grantedReads();
    return granted.length === PERMISSIONS.length ? 'ready' : 'needs-permission';
  },

  async request() {
    if (!(await ensureInitialized())) return false;
    // Одним окном: второй системный запрос подряд пожилой человек примет
    // за ошибку. Если Health Connect на этом телефоне новых типов не
    // знает и запрос целиком падает — просим как раньше, только основное.
    let granted;
    try {
      granted = await requestPermission([...PERMISSIONS, ...OPTIONAL, BACKGROUND]);
    } catch (first) {
      console.warn('[esla] запрос к Health Connect с чтением в фоне не прошёл', first);
      try {
        granted = await requestPermission([...PERMISSIONS, ...OPTIONAL]);
      } catch (error) {
        console.warn('[esla] расширенный запрос к Health Connect не прошёл', error);
        granted = await requestPermission(PERMISSIONS);
      }
    }
    // Пользователь мог разрешить только часть — для нас это уже рабочее состояние.
    return granted.length > 0;
  },

  async missingOptional() {
    if (!(await ensureInitialized())) return NONE_MISSING;
    // По одному: человек мог снять в окне Health Connect только одну галочку.
    const granted = await grantedOf(OPTIONAL);
    const has = (recordType: Permission['recordType']) =>
      granted.some((permission) => permission.recordType === recordType);
    return {
      oxygen: !has('OxygenSaturation'),
      stress: !has('HeartRateVariabilityRmssd'),
      background: !(await backgroundGranted()),
    };
  },

  async backgroundAllowed() {
    if (!(await ensureInitialized())) return false;
    return backgroundGranted();
  },

  async openSettings() {
    openHealthConnectSettings();
  },

  async read(): Promise<HealthSnapshot> {
    if (!(await ensureInitialized())) return EMPTY_SNAPSHOT;
    // Без выданного доступа в Health Connect не ходим вовсе. Главный экран
    // вызывает чтение при каждом открытии — то есть и тогда, когда человек
    // ещё не просил подключать браслет. Пустоту такое чтение вернуло бы и
    // так, но путь к провайдеру и его экрану согласия мы начинать не должны:
    // о браслете спрашивает кнопка «Bilaguzukni ulash» в настройках, и
    // только она. Цена — один опрос выданных разрешений, он дешевле чтения.
    const granted = await grantedOf([...PERMISSIONS, ...OPTIONAL]);
    if (granted.length === 0) return EMPTY_SNAPSHOT;
    // Невыданное не читаем вовсе: отказ Health Connect — это исключение и
    // строка в его журнале на каждое открытие экрана.
    const can = (recordType: Permission['recordType']) =>
      granted.some((permission) => permission.recordType === recordType);

    const unread: HealthField[] = [];
    const [heartRate, steps, sleepMinutes, oxygen, hrvMs] = await Promise.all([
      can('HeartRate') ? guarded('heartRate', unread, readHeartRate) : null,
      can('Steps') ? guarded('steps', unread, readSteps) : null,
      can('SleepSession') ? guarded('sleepMinutes', unread, readSleep) : null,
      can('OxygenSaturation') ? guarded('oxygen', unread, readOxygen) : null,
      can('HeartRateVariabilityRmssd') ? guarded('hrvMs', unread, readHrv) : null,
    ]);
    return { heartRate, steps, sleepMinutes, oxygen, hrvMs, unread };
  },

  async sources(): Promise<SourceReport[]> {
    const fields: { field: SourceField; type: 'HeartRate' | 'Steps' | 'SleepSession' | 'OxygenSaturation' }[] = [
      { field: 'heartRate', type: 'HeartRate' },
      { field: 'steps', type: 'Steps' },
      { field: 'sleepMinutes', type: 'SleepSession' },
      { field: 'oxygen', type: 'OxygenSaturation' },
    ];
    const blank = (field: SourceField, allowed: boolean): SourceReport => ({
      field,
      allowed,
      count: 0,
      latestAt: null,
      sources: [],
    });
    if (!(await ensureInitialized())) return fields.map(({ field }) => blank(field, false));
    const granted = await grantedOf([...PERMISSIONS, ...OPTIONAL]);
    // Три дня: сон появляется раз в сутки, а приложение браслета могло
    // синхронизироваться вчера.
    const end = new Date();
    const range = {
      operator: 'between' as const,
      startTime: new Date(end.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      endTime: end.toISOString(),
    };
    return Promise.all(
      fields.map(async ({ field, type }) => {
        if (!granted.some((permission) => permission.recordType === type)) return blank(field, false);
        try {
          // Свежие первыми; одной страницы хватает, чтобы назвать источники.
          const { records } = await readRecords(type, { timeRangeFilter: range, ascendingOrder: false });
          const report = blank(field, true);
          report.count = records.length;
          for (const record of records as { metadata?: { dataOrigin?: string }; endTime?: string; time?: string }[]) {
            const origin = record.metadata?.dataOrigin;
            if (origin && !report.sources.includes(origin)) report.sources.push(origin);
            const when = record.endTime ?? record.time;
            if (when) {
              const local = localISO(new Date(when));
              if (!report.latestAt || local > report.latestAt) report.latestAt = local;
            }
          }
          return report;
        } catch (error) {
          console.warn('[esla] разбор источников: прочитать не удалось', type, error);
          return blank(field, true);
        }
      }),
    );
  },

  async week(): Promise<HealthWeek> {
    const days = lastDays(7);
    const week = emptyWeek(days);
    if (!(await ensureInitialized())) return week;
    const granted = await grantedOf([...PERMISSIONS, ...OPTIONAL]);
    const can = (recordType: Permission['recordType']) =>
      granted.some((permission) => permission.recordType === recordType);

    // Каждый показатель сам по себе: сбой одного не оставляет экран без
    // остальных. Несостоявшееся чтение — пустые столбики, как и день без
    // записей: последнее значение человек видит выше, из обычного чтения.
    const quiet = <T,>(what: string, read: Promise<T>, fallback: T): Promise<T> =>
      read.catch((error) => {
        console.warn(`[esla] неделя: ${what} прочитать не удалось`, error);
        return fallback;
      });
    const [steps, heartRate, sleepMinutes, oxygen] = await Promise.all([
      can('Steps') ? quiet('шаги', weekSteps(days), week.steps) : week.steps,
      can('HeartRate') ? quiet('пульс', weekHeart(days), week.heartRate) : week.heartRate,
      can('SleepSession') ? quiet('сон', weekSleep(days), week.sleepMinutes) : week.sleepMinutes,
      can('OxygenSaturation') ? quiet('кислород', weekOxygen(days), week.oxygen) : week.oxygen,
    ]);
    return { days, steps, heartRate, sleepMinutes, oxygen };
  },
};

/** Границы местных суток в том виде, в каком их ждёт Health Connect. */
function dayRange(day: string) {
  const start = new Date(`${day}T00:00:00`);
  const end = new Date(`${addDays(day, 1)}T00:00:00`);
  const now = new Date();
  return {
    operator: 'between' as const,
    startTime: start.toISOString(),
    endTime: (end > now ? now : end).toISOString(),
  };
}

/**
 * Шаги за каждый день — подсчётом самого Health Connect, без двойного счёта.
 * Где подсчёт дал ноль, а записи есть, берём их сумму (см. readSteps).
 */
async function weekSteps(days: string[]): Promise<(number | null)[]> {
  const { records } = await readRecords('Steps', {
    timeRangeFilter: {
      operator: 'between',
      startTime: new Date(`${days[0]}T00:00:00`).toISOString(),
      endTime: new Date().toISOString(),
    },
  });
  const sums = new Map<string, number>();
  for (const record of records) {
    const day = localISO(new Date(record.endTime)).slice(0, 10);
    sums.set(day, (sums.get(day) ?? 0) + record.count);
  }
  return Promise.all(
    days.map(async (day) => {
      const total = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: dayRange(day) });
      if (Number.isFinite(total.COUNT_TOTAL) && total.COUNT_TOTAL > 0) return total.COUNT_TOTAL;
      // Ни подсчёта, ни записей — «за день данных нет», а не «ни шага».
      return sums.get(day) ?? null;
    }),
  );
}

async function weekHeart(days: string[]): Promise<(HeartDay | null)[]> {
  return Promise.all(
    days.map(async (day) => {
      const total = await aggregateRecord({
        recordType: 'HeartRate',
        timeRangeFilter: dayRange(day),
      });
      const { BPM_MIN: min, BPM_MAX: max, BPM_AVG: avg } = total;
      if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > 0)) return null;
      return { min, max, avg: Number.isFinite(avg) && avg > 0 ? avg : (min + max) / 2 };
    }),
  );
}

async function weekSleep(days: string[]): Promise<(number | null)[]> {
  // С вечера накануне первого дня: ночь первого дня началась вчера.
  const start = new Date(`${addDays(days[0], -1)}T18:00:00`);
  const { records } = await readRecords('SleepSession', {
    timeRangeFilter: {
      operator: 'between',
      startTime: start.toISOString(),
      endTime: new Date().toISOString(),
    },
  });
  return sleepByDay(
    days,
    records.map((record) => ({
      start: localISO(new Date(record.startTime)),
      end: localISO(new Date(record.endTime)),
    })),
  );
}

async function weekOxygen(days: string[]): Promise<(OxygenDay | null)[]> {
  const filter = {
    operator: 'between' as const,
    startTime: new Date(`${days[0]}T00:00:00`).toISOString(),
    endTime: new Date().toISOString(),
  };
  const samples: { at: string; value: number }[] = [];
  // Браслет меряет кислород всю ночь, и за неделю записей больше одной
  // страницы. Пяти страниц хватает с запасом; бесконечно не листаем.
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const result = await readRecords('OxygenSaturation', { timeRangeFilter: filter, pageToken });
    for (const record of result.records) {
      samples.push({ at: localISO(new Date(record.time)), value: record.percentage });
    }
    pageToken = result.pageToken;
    if (!pageToken) break;
  }
  return rangeByDay(days, samples).map((day) => (day ? { min: day.min, avg: day.avg } : null));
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
  const { records } = await readRecords('OxygenSaturation', { timeRangeFilter: dayWindow() });
  let latest: VitalSample | null = null;
  for (const record of records) {
    const measuredAt = localISO(new Date(record.time));
    if (!latest || measuredAt > latest.measuredAt) {
      latest = {
        value: record.percentage,
        measuredAt,
        source: record.metadata?.dataOrigin ?? null,
      };
    }
  }
  return latest;
}

async function readHrv(): Promise<VitalSample | null> {
  const { records } = await readRecords('HeartRateVariabilityRmssd', {
    timeRangeFilter: dayWindow(),
  });
  let latest: VitalSample | null = null;
  for (const record of records) {
    const measuredAt = localISO(new Date(record.time));
    if (!latest || measuredAt > latest.measuredAt) {
      latest = {
        value: record.heartRateVariabilityMillis,
        measuredAt,
        source: record.metadata?.dataOrigin ?? null,
      };
    }
  }
  return latest;
}

async function readHeartRate(): Promise<VitalSample | null> {
  const { records } = await readRecords('HeartRate', { timeRangeFilter: dayWindow() });
  let latest: VitalSample | null = null;
  for (const record of records) {
    for (const sample of record.samples) {
      const measuredAt = localISO(new Date(sample.time));
      if (!latest || measuredAt > latest.measuredAt) {
        latest = {
          value: sample.beatsPerMinute,
          measuredAt,
          source: record.metadata?.dataOrigin ?? null,
        };
      }
    }
  }
  return latest;
}

async function readSteps(): Promise<VitalSample | null> {
  const range = todayWindow();
  const { records } = await readRecords('Steps', { timeRangeFilter: range });
  if (records.length === 0) return null;
  // Health Connect отдаёт шаги кусками по интервалам.
  let sum = 0;
  let lastEnd = '';
  let source: string | null = null;
  for (const record of records) {
    sum += record.count;
    if (record.endTime > lastEnd) {
      lastEnd = record.endTime;
      source = record.metadata?.dataOrigin ?? null;
    }
  }
  /*
   * Итог берём у самого Health Connect. Шаги часто пишут двое: телефон
   * (через Samsung Health или Google Fit) и браслет, — и простая сумма
   * считала одну прогулку дважды. Подсчёт Health Connect двойной счёт
   * убирает. Не вышло — остаётся сумма: завышенное число лучше прочерка.
   */
  let total = sum;
  try {
    const aggregate = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: range });
    // Ноль при имеющихся записях — не «ноль шагов»: подсчёт Health Connect
    // считает только приложения из своего списка источников, и записи
    // приложения, которого там нет, для него не существуют. Тогда берём сумму.
    if (Number.isFinite(aggregate.COUNT_TOTAL) && aggregate.COUNT_TOTAL > 0) {
      total = aggregate.COUNT_TOTAL;
    }
  } catch (error) {
    console.warn('[esla] подсчёт шагов Health Connect не удался', error);
  }
  return { value: total, measuredAt: localISO(new Date(lastEnd)), source };
}

async function readSleep(): Promise<VitalSample | null> {
  const { records } = await readRecords('SleepSession', { timeRangeFilter: lastNightWindow() });
  if (records.length === 0) return null;
  let minutes = 0;
  let lastEnd = '';
  let source: string | null = null;
  for (const record of records) {
    const from = new Date(record.startTime).getTime();
    const to = new Date(record.endTime).getTime();
    minutes += Math.max(0, (to - from) / 60_000);
    if (record.endTime > lastEnd) {
      lastEnd = record.endTime;
      source = record.metadata?.dataOrigin ?? null;
    }
  }
  return { value: Math.round(minutes), measuredAt: localISO(new Date(lastEnd)), source };
}

export * from './types';
