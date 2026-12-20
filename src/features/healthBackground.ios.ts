import {
  enableBackgroundDelivery,
  getRequestStatusForAuthorization,
  isHealthDataAvailableAsync,
  subscribeToChanges,
} from '@kingstinct/react-native-healthkit';
import { AuthorizationRequestStatus, UpdateFrequency } from '@react-native-healthkit/core';

import { backgroundTick } from '@/features/backgroundTick';

/**
 * iPhone: отправлять близким пульс и сон с браслета, когда esla закрыта.
 *
 * Mi Fitness или Apple Watch пишут в «Здоровье», и HealthKit будит esla
 * (фоновая доставка, сразу по записи; как часто — решает iOS). Проснувшись,
 * приложение делает тот же фоновый проход, что по тихому push: читает
 * «Здоровье» и передаёт состояние наблюдателям.
 *
 * Подписку нужно ставить при каждом запуске, в том числе фоновом, — поэтому
 * она подключена из точки входа (src/entry.ts), а не с экрана.
 */
const TYPES = [
  'HKQuantityTypeIdentifierHeartRate',
  'HKCategoryTypeIdentifierSleepAnalysis',
] as const;

/** Чаще раза в минуту не отправляем: пульс приходит пачками. */
const MIN_GAP_MS = 60_000;

let started = false;
let lastRun = 0;

export function watchHealthInBackground(): void {
  if (started) return;
  started = true;
  void start().catch((error) => console.warn('[esla] фон «Здоровья» не включён', error));
}

async function start(): Promise<void> {
  if (!(await isHealthDataAvailableAsync())) return;
  // Пока человек не отвечал на вопрос о доступе, подписываться не на что.
  const status = await getRequestStatusForAuthorization({ toRead: [...TYPES] });
  if (status !== AuthorizationRequestStatus.unnecessary) {
    started = false;
    return;
  }
  for (const type of TYPES) {
    // immediate — будить сразу, как данные записаны. Как часто на деле,
    // решает iOS: обычно раз в несколько минут, когда часы или Mi Fitness
    // сбросили новое в «Здоровье».
    await enableBackgroundDelivery(type, UpdateFrequency.immediate).catch((error) =>
      console.warn('[esla] фоновая доставка не включена', type, error),
    );
    subscribeToChanges(type, () => {
      const now = Date.now();
      if (now - lastRun < MIN_GAP_MS) return;
      lastRun = now;
      void backgroundTick().catch((error) =>
        console.warn('[esla] фон «Здоровья»: отправка не удалась', error),
      );
    });
  }
}
