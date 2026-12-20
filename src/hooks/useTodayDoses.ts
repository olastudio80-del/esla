import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import {
  dayProgress,
  ensureDosesForDate,
  listDosesForDate,
  markDose,
  markOverdueAsMissed,
  nextActionableDose,
} from '@/db/doses';
import type { DayProgress } from '@/db/doses';
import type { DoseStatus, DoseWithMedication } from '@/db/types';
import { drainAlarmTaps } from '@/features/alarm';
import { uploadPatientState } from '@/features/cloud/upload';
import { getPermissionGranted, snoozeDose, syncRepeats } from '@/features/notifications';
import { registerPushDevice } from '@/features/push';
import { usePrefs } from '@/store/prefs';

type State = {
  /** Доза для большой карточки: ближайшая неотмеченная. */
  current: DoseWithMedication | null;
  /** Все дозы на сегодня по времени. */
  today: DoseWithMedication[];
  progress: DayProgress;
  loading: boolean;
  /** Чтение не удалось. Это не то же самое, что «лекарств нет». */
  failed: boolean;
};

const INITIAL: State = {
  current: null,
  today: [],
  progress: { taken: 0, total: 0 },
  loading: true,
  failed: false,
};

/**
 * Как часто открытие экрана отправляет план наверх.
 *
 * Отправка при каждом возврате на вкладку была бы запросом в сеть на
 * каждое переключение. Получаса достаточно: план меняется редко, а отметка
 * приёма уходит отдельно и сразу.
 */
const PLAN_PUSH_INTERVAL_MS = 30 * 60 * 1000;

let lastPlanPush = 0;

/** Адрес этого телефона для тихих push уже назван серверу в этом запуске. */
let deviceRegistered = false;

/**
 * Отправка состояния наверх в фоне. Сама отправка переехала в
 * uploadPatientState: её же вызывает «Ruxsat beraman», чтобы близкий увидел
 * браслет и место сразу, а не через полчаса.
 */
const syncUp = uploadPatientState;

/**
 * Дозы на сегодня для главного экрана. Перезагружается при каждом возврате
 * на экран: человек мог отметить приём из уведомления или добавить лекарство,
 * и показывать устаревший список в приложении про лекарства недопустимо.
 */
export function useTodayDoses() {
  const { prefs } = usePrefs();
  const [state, setState] = useState<State>(INITIAL);

  const { missedAfterMinutes } = prefs;
  const reload = useCallback(async () => {
    /*
     * Просроченное — в «пропущено» перед каждым чтением, а не только при
     * запуске. Раньше это делал один bootstrap: экран успевал нарисоваться
     * раньше него и так и оставался с «kutilmoqda», а приложение, весь день
     * висевшее в памяти, вечером показывало утренний приём как ожидаемый.
     */
    try {
      await ensureDosesForDate();
      // «Принял», нажатое в окне будильника, пока приложение спало: сначала
      // оно, потом пересчёт — иначе принятое показалось бы пропущенным.
      const fromAlarm = await drainAlarmTaps();
      if (fromAlarm > 0) {
        void syncRepeats().catch(() => {});
        void uploadPatientState({ background: true }).catch(() => {});
      }
      await markOverdueAsMissed(missedAfterMinutes);
    } catch (error) {
      console.warn('[esla] пропущенные приёмы не пересчитаны', error);
    }
    const [current, today, progress] = await Promise.all([
      nextActionableDose(),
      listDosesForDate(),
      dayProgress(),
    ]);
    setState({ current, today, progress, loading: false, failed: false });
  }, [missedAfterMinutes]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      reload().catch((error) => {
        console.warn('[esla] не удалось загрузить дозы', error);
        // Без этого признака экран говорил бы «лекарство ещё не добавлено»
        // о лекарстве, которое лежит в базе.
        if (alive) setState((s) => ({ ...s, loading: false, failed: true }));
      });

      // Открытие приложения — это и отметка «был на связи», и повод
      // обновить план на сервере: человек мог завести лекарство на другом
      // экране или просто начать новый день.
      // Паузу взводим по ответу, а не по намерению. Отправка, которой не
      // от кого было идти, не должна занимать полчаса: ровно так телефон
      // пациента, отметившего приём до того, как он завёл код, оставался
      // для сервера без плана приёма — а сервер по этому плану и решает,
      // сказать ли детям о пропуске.
      // Телефон пациента называет серверу свой адрес для тихих push: по
      // ним приложение просыпается в фоне и передаёт состояние. Молча и
      // один раз за запуск; без облачной личности вызов ничего не делает.
      if (!deviceRegistered) {
        deviceRegistered = true;
        void registerPushDevice({ ask: false }).catch(() => {
          deviceRegistered = false;
        });
      }

      if (Date.now() - lastPlanPush > PLAN_PUSH_INTERVAL_MS) {
        void syncUp().then((sent) => {
          if (sent) lastPlanPush = Date.now();
        });
      }

      // Возврат из фона экран «в фокусе» не меняет — перечитываем сами.
      const subscription = AppState.addEventListener('change', (next) => {
        if (next !== 'active') return;
        reload().catch((error) => console.warn('[esla] не удалось обновить дозы', error));
      });

      return () => {
        alive = false;
        subscription.remove();
      };
    }, [reload]),
  );

  /**
   * Отметить приём. Возвращает, сохранилась ли отметка на телефоне.
   *
   * Раньше отказ уходил в пустоту: экран оставался прежним, человек считал,
   * что нажал, доза оставалась planned — и сервер честно говорил близким
   * «не отметил приём».
   */
  const act = useCallback(
    async (dose: DoseWithMedication, status: DoseStatus): Promise<boolean> => {
      try {
        await markDose(dose.id, status);
        await reload();
      } catch (error) {
        console.warn('[esla] отметка приёма не сохранена', error);
        return false;
      }
      // Приём отмечен — повторы напоминания о нём больше не нужны, и браслет
      // должен замолчать. Отмену отметки («вернуть») та же сверка обращает:
      // повторы встают обратно.
      void syncRepeats({ lang: prefs.lang, enabled: prefs.repeatReminders }).catch((error) =>
        console.warn('[esla] повторы напоминаний не сверены', error),
      );
      // Родственник должен увидеть отметку сразу. Отправка в фоне:
      // подтверждение приёма не ждёт сети, иначе кнопка «Ichdim»
      // подвисала бы при плохой связи.
      syncUp();
      return true;
    },
    [reload, prefs.lang, prefs.repeatReminders],
  );

  /**
   * Отложить напоминание. Возвращает, встало ли оно в планировщик: подпись
   * «Напоминание отправлено» ставится только после этого «да».
   *
   * Разрешение проверяем отдельно: без него планировщик принимает задание
   * и молчит, а человек ждёт напоминания, которого не будет, и доза
   * остаётся неотмеченной.
   */
  const snooze = useCallback(
    async (dose: DoseWithMedication): Promise<boolean> => {
      try {
        if (!(await getPermissionGranted())) return false;
        await snoozeDose(prefs.lang, dose.name, dose.dosage, prefs.snoozeMinutes);
        return true;
      } catch (error) {
        console.warn('[esla] напоминание не отложено', error);
        return false;
      }
    },
    [prefs.lang, prefs.snoozeMinutes],
  );

  return { ...state, reload, act, snooze };
}
