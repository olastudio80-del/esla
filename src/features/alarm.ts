import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { markTakenAt } from '@/db/doses';

/**
 * Будильник о приёме лекарства — нативная часть (modules/esla-alarm).
 *
 * Обычное уведомление телефон показывает маленькой карточкой и один раз
 * подаёт звук; на заблокированном Samsung от него остаётся значок в углу.
 * Будильник зажигает экран, открывает окно с большой кнопкой поверх
 * блокировки и звенит, пока человек не ответит.
 *
 * На iPhone тот же модуль сделан на AlarmKit (iOS 26 и новее): звонок как у
 * будильника «Часов», поверх блокировки и сквозь беззвучный режим. Кнопка
 * «Ichdim» отмечает приём, системная «Стоп» — то же, что «позже».
 *
 * На iPhone с iOS старше 26, в браузере и в старой сборке модуля нет — всё
 * здесь тогда тихо ничего не делает, а напоминания идут прежним путём,
 * уведомлениями.
 */

export type NativeAlarm = {
  /** Номер будильника. Для приёма — его плановое время. */
  id: string;
  /** Когда звонить, миллисекунды. */
  at: number;
  title: string;
  body: string;
  /** Подписи кнопок — на языке человека. */
  took: string;
  later: string;
  /** Что отметить по кнопке «принял». Пусто — пробный звонок, отмечать нечего. */
  plannedAt: string;
};

/** Что на телефоне мешает напоминаниям — для экрана настройки. */
export type PhoneStatus = {
  notifications: boolean;
  exactAlarms: boolean;
  batteryUnrestricted: boolean;
  /** Приложению запрещено работать в фоне (ограничение батареи). */
  backgroundRestricted: boolean;
  /** Android не остановит приложение за то, что его давно не открывали. */
  unusedExempt: boolean;
  /** «Автозапуск» на Xiaomi: 'on', 'off' или '' — узнать не удалось. */
  miuiAutostart: string;
  fullScreen: boolean;
  /** Производитель строчными буквами: 'samsung', 'xiaomi'… */
  manufacturer: string;
  sdk: number;
  /** Установленное приложение браслета или пустая строка. */
  bandApp: string;
  /** iPhone: разрешение AlarmKit — 'authorized', 'denied', 'notDetermined', 'unsupported'. */
  alarmKit?: string;
  /** iPhone: включён режим энергосбережения. */
  lowPower?: boolean;
  /** iPhone: уведомлениям разрешено «Срочно» (проходят сквозь «Фокус»). */
  timeSensitive?: boolean;
  /** iPhone: уведомления видны на экране блокировки. */
  lockScreen?: boolean;
};

type Native = {
  /** iPhone: есть ли AlarmKit (iOS 26+). На Android свойства нет. */
  supported?: boolean;
  requestAlarms?(): Promise<boolean>;
  setAlarms(alarms: NativeAlarm[], due: string[]): Promise<void>;
  schedule(alarm: NativeAlarm): Promise<void>;
  ringNow(alarm: NativeAlarm): Promise<void>;
  silence(id: string): Promise<void>;
  takePending(): Promise<string[]>;
  postponed(): Promise<Record<string, number>>;
  count(): Promise<number>;
  status(): Promise<PhoneStatus>;
  askBattery(): Promise<boolean>;
  openExactAlarmSettings(): Promise<boolean>;
  openNotificationSettings(): Promise<boolean>;
  openFullScreenSettings(): Promise<boolean>;
  openBatterySettings(): Promise<boolean>;
  openLockScreenSettings(): Promise<boolean>;
  openAutostartSettings(): Promise<boolean>;
  openAppBatterySaver(): Promise<boolean>;
  openUnusedSettings(): Promise<boolean>;
  openAppDetails(): Promise<boolean>;
  openApp(packageName: string): Promise<boolean>;
};

const native = requireOptionalNativeModule<Native>('EslaAlarm');

/** Есть ли в этой сборке будильник. На iPhone — только с iOS 26 (AlarmKit). */
export function alarmAvailable(): boolean {
  if (native === null) return false;
  return Platform.OS !== 'ios' || native.supported === true;
}

/** Есть ли нативная часть вообще — для экрана настройки (на iPhone и без AlarmKit). */
export function phoneSetupAvailable(): boolean {
  return native !== null;
}

/**
 * iPhone: спросить разрешение на будильники. Ответ false — отказано или
 * AlarmKit нет; тогда разрешение меняют в настройках приложения.
 */
export async function requestAlarmPermission(): Promise<boolean> {
  return (await native?.requestAlarms?.()) ?? false;
}

/** Заменить расписание будильников. due — приёмы, которые уже наступили и ждут ответа. */
export async function setAlarms(alarms: NativeAlarm[], due: string[]): Promise<void> {
  await native?.setAlarms(alarms, due);
}

/** Один будильник поверх расписания — для пробы. */
export async function scheduleAlarm(alarm: NativeAlarm): Promise<void> {
  if (!native) throw new Error('будильника в этой сборке нет');
  await native.schedule(alarm);
}

/** Какие приёмы человек отложил кнопкой «позже» и до какого момента (мс). */
export async function postponedUntil(): Promise<Record<string, number>> {
  return (await native?.postponed()) ?? {};
}

/** Сколько будильников стоит в телефоне впереди. */
export async function alarmCount(): Promise<number> {
  return (await native?.count()) ?? 0;
}

/**
 * Забрать нажатия «принял», сделанные в окне будильника, и отметить приёмы.
 *
 * Нажатие сначала записывается на телефоне и только потом будит приложение:
 * если разбудить не вышло, отметка ждёт здесь. Поэтому забираем их отовсюду,
 * где приложение оживает, — при запуске, из фона и по возвращении на экран.
 *
 * @returns сколько приёмов отмечено
 */
export async function drainAlarmTaps(): Promise<number> {
  if (!native) return 0;
  let marked = 0;
  for (const plannedAt of await native.takePending()) {
    if (!plannedAt) continue;
    try {
      marked += await markTakenAt(plannedAt);
    } catch (error) {
      console.warn('[esla] отметка из будильника не поставлена', plannedAt, error);
    }
  }
  return marked;
}

export async function phoneStatus(): Promise<PhoneStatus | null> {
  return (await native?.status()) ?? null;
}

/** Экраны настроек телефона. Ответ false — экран не открылся. */
export const phoneSettings = {
  askBattery: async () => (await native?.askBattery()) ?? false,
  exactAlarms: async () => (await native?.openExactAlarmSettings()) ?? false,
  notifications: async () => (await native?.openNotificationSettings()) ?? false,
  fullScreen: async () => (await native?.openFullScreenSettings()) ?? false,
  battery: async () => (await native?.openBatterySettings()) ?? false,
  lockScreen: async () => (await native?.openLockScreenSettings()) ?? false,
  autostart: async () => (await native?.openAutostartSettings()) ?? false,
  appBatterySaver: async () => (await native?.openAppBatterySaver()) ?? false,
  unused: async () => (await native?.openUnusedSettings()) ?? false,
  appDetails: async () => (await native?.openAppDetails()) ?? false,
  app: async (packageName: string) => (await native?.openApp(packageName)) ?? false,
};
