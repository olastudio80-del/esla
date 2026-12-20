import { enableBackgroundSync } from './syncTask';
import { getDb } from '@/db';
import { ensureDosesForDate, markOverdueAsMissed } from '@/db/doses';
import { drainAlarmTaps } from '@/features/alarm';
import {
  configureAndroidChannel,
  configureDoseActions,
  configureNotificationHandler,
  rescheduleAll,
} from '@/features/notifications';
import type { Lang } from '@/store/prefs';

export type BootstrapResult = {
  /** Сколько доз только что отмечено пропущенными — для подсказки на главной. */
  missedNow: number;
  /** Сколько напоминаний стоит в системе. */
  scheduled: number;
};

/**
 * Запуск приложения. Порядок важен:
 *
 * 1. База — всё остальное читает из неё.
 * 2. Канал и обработчик уведомлений — до планирования.
 * 3. Просроченные дозы в «пропущено» — именно этот переход рождает
 *    уведомление родственнику.
 * 4. Пересборка расписания — система могла потерять уведомления после
 *    перезагрузки телефона, обновления приложения или смены часового пояса.
 *
 * Ошибка на любом шаге не должна мешать открыть приложение: человек пришёл
 * посмотреть, какое лекарство принимать, а не читать про сбой.
 */
export async function bootstrap(lang: Lang, missedAfterMinutes: number): Promise<BootstrapResult> {
  const result: BootstrapResult = { missedNow: 0, scheduled: 0 };

  try {
    await getDb();
  } catch (error) {
    console.warn('[esla] не удалось открыть базу', error);
    return result;
  }

  // Фоновая отправка близким и клинике: расписание восстанавливается при
  // каждом запуске. Без согласий задача ничего не шлёт.
  void enableBackgroundSync();

  configureNotificationHandler();
  try {
    await configureAndroidChannel();
    // Кнопка «Ichdim» в напоминании: объявляется до расстановки напоминаний.
    await configureDoseActions(lang);
  } catch (error) {
    console.warn('[esla] канал уведомлений не создан', error);
  }

  try {
    // Дозы за сегодня должны существовать до перевода в «пропущено»:
    // строки рождаются при первом обращении к дню, а до него просроченной
    // дозы в базе просто нет — и повод тревоги не возник бы, пока человек
    // сам не откроет главный экран.
    await ensureDosesForDate();
    // «Принял» из окна будильника — до пересчёта: принятое не должно стать пропуском.
    await drainAlarmTaps();
    const missed = await markOverdueAsMissed(missedAfterMinutes);
    result.missedNow = missed.length;
  } catch (error) {
    console.warn('[esla] не удалось пересчитать пропущенные дозы', error);
  }

  try {
    const report = await rescheduleAll(lang);
    result.scheduled = report.scheduled;
  } catch (error) {
    console.warn('[esla] не удалось пересобрать напоминания', error);
  }

  return result;
}
