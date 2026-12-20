import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/features/cloud/client';
import { sessionState } from '@/features/cloud/sync';

/**
 * Push-уведомления близкому: своё уведомление на телефоне, а не в телеграме.
 *
 * Токен берём нативный (FCM на Android, APNs на iOS) и отправляем по нему
 * прямо из нашей функции на сервере. Служба push-уведомлений Expo не
 * участвует: ей потребовалась бы учётная запись Expo и загрузка туда наших
 * ключей Firebase, то есть ещё один посредник на пути к телефону.
 *
 * Это дополнение к телеграму, а не замена. Push живёт только пока
 * приложение установлено, и прошивки Xiaomi, Samsung, Huawei душат его
 * ради экономии батареи — те самые телефоны, что стоят у половины
 * Узбекистана. Телеграм этого не боится.
 */

/** Канал уведомлений о близком. Имя обязано совпасть с тем, что в функции. */
export const FAMILY_CHANNEL = 'family-alerts';

export type PushState =
  | 'ready'
  /** Человек не дал разрешения на уведомления. */
  | 'denied'
  /** Телефон не умеет: нет Firebase в сборке, эмулятор без сервисов Google. */
  | 'unavailable'
  /**
   * Этот телефон ещё ни к кому не привязан: облачной личности нет, потому
   * что молча её не создают. Тревогам просто некуда идти — это не поломка
   * push, и человеку надо сказать другое: введите код родителя.
   */
  | 'not-linked'
  /** Облако не настроено или не ответило — временно, лечится повтором. */
  | 'cloud-off';

/**
 * Канал заводим отдельно от канала напоминаний о лекарствах: у них разный
 * смысл, и человек должен иметь возможность отключить одно, оставив
 * другое. Тревога о родителе — не то же самое, что «пора выпить таблетку».
 */
export async function configureFamilyChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(FAMILY_CHANNEL, {
    name: 'Yaqinlar haqida ogohlantirish',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    enableVibrate: true,
    sound: 'default',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

/**
 * Зарегистрировать это устройство как получателя тревог.
 *
 * Вызывается у родственника: тревоги приходят ему, а не пациенту. Делать
 * это повторно безопасно — строка в базе привязана к токену, а не к
 * вызову.
 */
/**
 * @param options.ask спрашивать ли разрешение на уведомления. Наблюдателя
 *   спрашиваем: ради тревог он и ставит приложение. Телефон пациента
 *   регистрируется молча — только если уведомления уже разрешены: ему push
 *   нужен не для показа, а чтобы сервер мог разбудить приложение и оно
 *   передало свежее состояние (см. backgroundTick).
 */
export async function registerPushDevice(options: { ask?: boolean } = {}): Promise<PushState> {
  const ask = options.ask ?? true;
  // На iPhone push есть только в сборке с правом на него (см. app.config.js,
  // ESLA_IOS_PUSH). Без права токен не выдаётся, а спрашивать разрешение на
  // уведомления, которые всё равно не придут, — обман.
  if (Platform.OS === 'ios' && !iosPushEnabled()) return 'unavailable';
  if (!supabase) return 'cloud-off';

  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    if (!ask || !permission.canAskAgain) return 'denied';
    const asked = await Notifications.requestPermissionsAsync();
    if (!asked.granted) return 'denied';
  }

  await configureFamilyChannel();

  let token: Notifications.DevicePushToken;
  try {
    token = await Notifications.getDevicePushTokenAsync();
  } catch (error) {
    // Без google-services.json в сборке и без сервисов Google на телефоне
    // токена не существует. Это не поломка приложения: телеграм работает.
    console.warn('[esla] токен устройства не получен', error);
    return 'unavailable';
  }

  const value = typeof token.data === 'string' ? token.data : null;
  if (!value) return 'unavailable';

  const session = await sessionState();
  // Личность здесь не создаём намеренно: пока ребёнок не ввёл код родителя,
  // слать тревоги всё равно некому, а аккаунт по собственной инициативе мы
  // не заводим. Но вход, который не смогли проверить без сети, — не «не
  // привязан»: привязанному ребёнку сказали бы ввести код родителя заново.
  // Потерянная личность — тоже «не привязан»: помогает только новый код.
  if (session.kind === 'none' || session.kind === 'lost') return 'not-linked';
  if (session.kind === 'unknown') return 'cloud-off';
  // Функцией, а не записью в представление: строку с этим токеном могла
  // оставить прежняя облачная личность этого же телефона, и запись в обход
  // функции упиралась в чужую строку навсегда (0014, register_push_device).
  // Ключ — токен: одно устройство это одна строка, и переустановка
  // приложения даёт новый токен, а не второй для того же.
  const { error } = await supabase.rpc('esla_register_push_device', {
    p_token: value,
    p_platform: token.type === 'ios' ? 'ios' : 'android',
  });

  if (error) {
    // Профиля нет — значит, этот телефон ещё ни к кому не привязан:
    // «попробуйте снова» тут не поможет, поможет код родителя.
    if (error.message.includes('profile_not_found')) return 'not-linked';
    console.warn('[esla] устройство не зарегистрировано', error.message);
    return 'cloud-off';
  }
  return 'ready';
}

/** Собран ли iPhone с правом на push. На Android вопрос не стоит. */
export function iosPushEnabled(): boolean {
  return Constants.expoConfig?.extra?.iosPush === true;
}

/** Перестать получать тревоги на это устройство. */
export async function forgetPushDevice(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    const value = typeof token.data === 'string' ? token.data : null;
    if (!value) return false;
    const { error } = await supabase.from('esla_push_devices').delete().eq('token', value);
    return !error;
  } catch {
    return false;
  }
}
