import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppRegistry } from 'react-native';

import { listDosesForDate, markDose, markTakenAt } from '@/db/doses';
import { drainAlarmTaps } from '@/features/alarm';
import { uploadPatientState } from '@/features/cloud/upload';
import { backgroundTick } from '@/features/backgroundTick';
import { syncRepeats, TOOK_ACTION } from '@/features/notifications';

/**
 * Нажатие «Ichdim» в самом напоминании.
 *
 * Объявляется на верхнем уровне и подключён из точки входа (src/entry.ts):
 * на Android система будит приложение ради этого нажатия, даже когда оно
 * закрыто, и экранов в этот момент нет. На iPhone закрытое приложение так
 * не будят — там нажатие дойдёт, когда приложение откроют.
 */
const REMINDER_TASK = 'esla.reminder.v1';

/**
 * Отметить приём по напоминанию.
 *
 * Первое напоминание — об одном лекарстве: какое именно, известно по времени
 * приёма (timeId) в его данных, берём сегодняшнюю дозу этого времени, ещё не
 * отмеченную. Повторное напоминание перечисляет все неотмеченные лекарства
 * одного времени (plannedAt), и кнопка отмечает их все. Нажатие второй раз
 * ничего не меняет: отмеченной дозы среди неотмеченных уже нет.
 */
export async function tookFromReminder(response: Notifications.NotificationResponse): Promise<void> {
  if (response.actionIdentifier !== TOOK_ACTION) return;
  const request = response.notification.request;
  const data = request.content.data ?? {};

  let marked = 0;
  if (typeof data.plannedAt === 'string') {
    marked = await markTakenAt(data.plannedAt);
  } else {
    // data проходит через JSON, и число может вернуться строкой.
    const timeId = Number(data.timeId);
    if (!Number.isFinite(timeId) || timeId <= 0) return;
    const today = await listDosesForDate();
    const dose = today.find(
      (item) =>
        item.schedule_time_id === timeId && (item.status === 'planned' || item.status === 'missed'),
    );
    if (dose) {
      await markDose(dose.id, 'taken');
      marked = 1;
    }
  }

  // Напоминание сделало своё дело — убираем его со шторки.
  await Notifications.dismissNotificationAsync(request.identifier).catch(() => {});
  // Оставшиеся повторы снимаем, показанные — убираем: иначе браслет гудел бы
  // и после нажатия. До отправки близким: сеть может ответить не сразу.
  await syncRepeats().catch((error) => console.warn('[esla] повторы не сняты', error));
  if (marked > 0) {
    // Близкие и клиника узнают сразу; отметку «был в приложении» это не ставит.
    await uploadPatientState({ background: true });
  }
}

/**
 * Кнопка в окне будильника или в его карточке на шторке.
 *
 * Само нажатие уже записано на телефоне (см. modules/esla-alarm): здесь оно
 * превращается в отметку приёма, снимает оставшиеся повторы и уходит
 * близким. «Позже» приходит сюда же — отмечать нечего, но повторы до
 * отложенного звонка нужно снять.
 */
export async function alarmAnswered(): Promise<void> {
  const marked = await drainAlarmTaps();
  await syncRepeats().catch((error) => console.warn('[esla] повторы не сняты', error));
  if (marked > 0) await uploadPatientState({ background: true });
}

// Имя задачи знает нативная часть (AlarmTaskService): менять только вместе.
AppRegistry.registerHeadlessTask('EslaAlarmAction', () => async () => {
  try {
    await alarmAnswered();
  } catch (failure) {
    console.warn('[esla] ответ на будильник не обработан', failure);
  }
});

/**
 * Тихий push «проснись»: сервер шлёт его телефону пациента раз в несколько
 * минут, чтобы наблюдатели видели свежее состояние, а не то, что было при
 * последнем открытии приложения. На экран он ничего не выводит.
 */
type WakePayload = Exclude<Notifications.NotificationTaskPayload, Notifications.NotificationResponse>;

/** Данные побудки: на части устройств они приходят одной JSON-строкой. */
function wakeData(payload: WakePayload): { kind?: unknown; now?: unknown } | null {
  if (payload.data?.kind === 'wake') return payload.data as { kind?: unknown; now?: unknown };
  const raw = payload.data?.dataString;
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as { kind?: unknown; now?: unknown };
    return parsed.kind === 'wake' ? parsed : null;
  } catch {
    return null;
  }
}

function isWake(payload: WakePayload): boolean {
  return wakeData(payload) !== null;
}

/** Срочная побудка: наблюдатель нажал «проверить сейчас» и ждёт ответа. */
function isUrgentWake(payload: WakePayload): boolean {
  return wakeData(payload)?.now === '1';
}

TaskManager.defineTask<Notifications.NotificationTaskPayload>(REMINDER_TASK, async ({ data }) => {
  try {
    if (data && 'actionIdentifier' in data) await tookFromReminder(data);
    else if (data && isWake(data)) await backgroundTick({ urgent: isUrgentWake(data) });
  } catch (failure) {
    console.warn('[esla] отметка из напоминания не поставлена', failure);
  }
});

Notifications.registerTaskAsync(REMINDER_TASK).catch((error) => {
  console.warn('[esla] обработчик кнопки напоминания не включён', error);
});
