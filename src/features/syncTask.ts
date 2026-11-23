import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { backgroundTick } from '@/features/backgroundTick';

/**
 * Фоновая отправка: телефон сам, без открытия приложения, передаёт близким
 * и клинике показатели браслета, план приёма и накопившиеся тревоги.
 *
 * Раньше всё это уходило только при открытии приложения: человек не заходил
 * три дня — и клиника три дня видела старый пульс.
 *
 * Объявляется на верхнем уровне и подключён из точки входа (src/entry.ts) —
 * по той же причине, что и задача места: когда система будит приложение,
 * экранов нет.
 *
 * Чего задача НЕ делает: не заводит облачную личность, не ставит отметку
 * «был в приложении» и не ищет место (см. pushPatientState, режим
 * background). Что и кому можно отправить, решают те же согласия, что и при
 * открытом приложении. Браслет читается, только если человек отдельно
 * разрешил чтение в фоне.
 *
 * Как часто — решает система: не чаще раза в 15 минут, а на телефоне с
 * жёсткой экономией батареи — заметно реже. Это не живое наблюдение.
 */
export const SYNC_TASK = 'esla.sync.v1';

TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    // Пропущенные приёмы, повторы напоминаний и отправка наблюдателям —
    // одним проходом, тем же, что по тихому push с сервера.
    await backgroundTick();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (failure) {
    // Задача не должна падать: отказ в фоне система засчитывает как сбой.
    console.warn('[esla] фоновая отправка не удалась', failure);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/**
 * Попросить систему запускать задачу. Повторный вызов безвреден. Зовётся при
 * каждом запуске приложения: после обновления или перезагрузки телефона
 * расписание так восстанавливается само.
 */
export async function enableBackgroundSync(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 15 });
  } catch (error) {
    console.warn('[esla] фоновая отправка не включена', error);
  }
}
