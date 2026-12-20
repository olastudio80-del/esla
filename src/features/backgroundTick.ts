import { ensureDosesForDate, markOverdueAsMissed } from '@/db/doses';
import { drainAlarmTaps } from '@/features/alarm';
import { uploadPatientState } from '@/features/cloud/upload';
import { alwaysWanted, backgroundAccess, refreshLocation } from '@/features/location';
import { syncRepeats } from '@/features/notifications';
import { storedReminderPrefs } from '@/store/prefs';

/**
 * Один фоновый проход телефона пациента: без экрана и без человека.
 *
 * Зовётся из трёх мест — из фоновой задачи системы (не чаще раза в 15
 * минут), из тихого push с сервера (раз в 5 минут) и из кнопки в
 * напоминании. Делает то же, что открытие приложения: переводит
 * просроченные приёмы в «пропущено», досыпает повторы напоминаний и
 * передаёт состояние наблюдателям.
 *
 * Раньше «пропущено» ставилось только при открытом приложении: человек не
 * отметил таблетку и не заходил — и наблюдатели видели прежнее «ждём»,
 * пока он сам не откроет телефон.
 *
 * Проходы не накладываются: тихий push и системная задача могут прийти
 * одновременно, и вторая отправка тех же данных ни к чему.
 */
let running: Promise<void> | null = null;

/** Дольше этого место не ищем: наблюдатель ждёт ответа, а окно побудки короткое. */
const LOCATION_WAIT_MS = 8_000;

/**
 * urgent — наблюдатель нажал «проверить сейчас»: кроме обычного прохода
 * телефон заново определяет место. Только если человек сам включил передачу
 * места в любом режиме — иначе уходит прежняя точка, как и всегда.
 */
export function backgroundTick(mode: { urgent?: boolean } = {}): Promise<void> {
  // Срочный запрос не подменяется уже идущим обычным проходом: тот место не
  // обновляет, и наблюдатель получил бы «ответил» со старой точкой.
  if (running && !mode.urgent) return running;
  const previous = running;
  const next: Promise<void> = (previous ?? Promise.resolve())
    .catch(() => {})
    .then(() => tick(mode))
    .finally(() => {
      if (running === next) running = null;
    });
  running = next;
  return next;
}

async function freshLocation(): Promise<void> {
  if (!(await alwaysWanted()) || (await backgroundAccess()) !== 'granted') return;
  await Promise.race([
    refreshLocation(),
    new Promise((resolve) => setTimeout(resolve, LOCATION_WAIT_MS)),
  ]);
}

async function tick(mode: { urgent?: boolean }): Promise<void> {
  const prefs = await storedReminderPrefs();
  try {
    // «Принял» из окна будильника, которое не смогло разбудить приложение:
    // до пересчёта пропущенных, иначе принятое ушло бы близким пропуском.
    await drainAlarmTaps();
    await ensureDosesForDate();
    await markOverdueAsMissed(prefs.missedAfterMinutes);
  } catch (error) {
    console.warn('[esla] фон: пропущенные приёмы не пересчитаны', error);
  }
  await syncRepeats({ lang: prefs.lang, enabled: prefs.repeat }).catch((error) =>
    console.warn('[esla] фон: повторы напоминаний не сверены', error),
  );
  if (mode.urgent) {
    await freshLocation().catch((error) => console.warn('[esla] фон: место не обновлено', error));
  }
  await uploadPatientState({ background: true });
}
