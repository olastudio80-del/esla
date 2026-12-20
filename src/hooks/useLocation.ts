import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { pushLocationChange } from '@/features/cloud/sync';
import {
  backgroundAccess,
  clearLocation,
  disableAlways,
  enableAlways,
  locationAccess,
  locationUnsent,
  openLocationSettings,
  refreshLocation,
  requestBackgroundLocation,
  requestLocation,
  settleAlways,
  storedLocation,
  type LocationSample,
} from '@/features/location';
import type { BackgroundSharing } from '@/lib/place';

type State = {
  /** null — ещё не проверяли: не показывать ни карточку, ни кнопку. */
  access: 'granted' | 'off' | null;
  /**
   * При 'off' здесь может остаться прежняя точка: разрешение было разовым,
   * и система отозвала его сама (см. refresh в location.ts).
   */
  sample: LocationSample | null;
  /** Точку сейчас ищем. */
  locating: boolean;
  /** «Обновлять всегда» включено: место берётся и при закрытом приложении. */
  always: boolean;
};

const INITIAL: State = { access: null, sample: null, locating: false, always: false };

/**
 * Что система покажет, когда человек включит «Обновлять всегда».
 *
 * none — разрешение уже есть, спрашивать нечего. dialog — обычное окно с
 * вариантами. settings — экран настроек телефона: так делает Android 11 и
 * новее, и туда же приходится идти, когда система перестала спрашивать.
 * Человеку заранее говорят, что именно его ждёт и что там выбрать.
 */
export type AlwaysPrompt = 'none' | 'dialog' | 'settings';

/**
 * Точка другая (или появилась, или пропала) — её пора отправить близким.
 * Сюда же — название, дописанное фоновой точке при открытии приложения:
 * без него близкий так и видел бы координаты.
 */
function moved(before: LocationSample | null, after: LocationSample | null): boolean {
  return (
    before?.measuredAt !== after?.measuredAt ||
    before?.lat !== after?.lat ||
    before?.lon !== after?.lon ||
    before?.place !== after?.place
  );
}

/**
 * Место человека на главном экране.
 *
 * Обновляется, когда человек приходит на экран или возвращается в
 * приложение, — и только если разрешение уже выдано. По умолчанию это «где
 * я был, когда открыл приложение»: пока приложение закрыто, место не
 * берётся вовсе. Берётся оно и тогда, только если человек сам включил
 * «Обновлять всегда» (setAlways) — и это всё равно не слежение в реальном
 * времени: точка приходит раз в несколько минут и подписана своим временем.
 *
 * Изменившаяся точка сразу уходит близким (pushLocationChange): иначе
 * карточка здесь показывала бы новое место, а близкий до получаса видел
 * прежнее. Отправку экран не ждёт, и согласие она проверяет сама. Сюда же
 * приходит повтор сорвавшейся отправки (locationUnsent) — и тогда, когда
 * точка с тех пор не менялась.
 *
 * sharing — можно ли отдавать близким фоновую точку по действующим
 * согласиям (backgroundSharing); null — список наблюдателей не прочитан.
 */
export function useLocation(sharing: BackgroundSharing | null) {
  const [state, setState] = useState<State>(INITIAL);
  /**
   * Человек ушёл в настройки телефона за фоновым разрешением: вернётся с
   * ним — включаем то, что он просил. Без этой отметки ему пришлось бы
   * нажимать переключатель второй раз, уже после настроек.
   */
  const awaitingSettings = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;

      const load = async () => {
        const before = await storedLocation();
        const granted = (await locationAccess()) === 'granted';
        // Сначала прежняя точка со своим временем — свежая придёт через
        // несколько секунд, и пустая карточка всё это время ни к чему.
        if (granted && alive) {
          setState((current) => ({ ...current, access: 'granted', sample: before, locating: true }));
        }
        if (awaitingSettings.current) {
          awaitingSettings.current = false;
          if ((await backgroundAccess()) === 'granted') await enableAlways();
        }
        // Разрешение могли забрать в настройках, а телефон — перезагрузить:
        // переключатель показывает то, что есть на самом деле. Ответ
        // записываем сразу и отдельно от точки: сверки идут по очереди (см.
        // settleAlways), и более поздняя — по списку наблюдателей — не
        // должна быть затёрта этой, пока та ждёт GPS.
        const always = await settleAlways(null);
        if (alive) setState((current) => ({ ...current, always }));
        // Без разрешения обновление ничего не ищет: отдаёт прежнюю точку, а
        // если доступ закрыт насовсем — стирает её.
        const sample = await refreshLocation();
        if (alive) {
          setState((current) => ({
            ...current,
            access: granted ? 'granted' : 'off',
            sample,
            locating: false,
          }));
        }
        if (moved(before, sample) || (await locationUnsent())) void pushLocationChange();
      };
      const run = () => {
        load().catch((error) => {
          console.warn('[esla] место не прочитано', error);
          if (alive) setState((current) => ({ ...current, locating: false }));
        });
      };

      run();
      // Приложение чаще не открывают заново, а возвращают из фона — по
      // уведомлению о лекарстве. Экран при этом уже «в фокусе», и без этой
      // подписки место оставалось бы вчерашним. Сюда же человек
      // возвращается из настроек телефона, где он разрешал доступ.
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') run();
      });
      return () => {
        alive = false;
        subscription.remove();
      };
    }, []),
  );

  // Список «кто меня видит» читается позже места и меняется без него
  // (человек обновил согласие в настройках и вернулся). Если кто-то видит
  // место по прежнему тексту, фоновое обновление останавливается здесь.
  useEffect(() => {
    if (sharing === null) return undefined;
    let alive = true;
    settleAlways(sharing)
      .then((always) => {
        if (alive) setState((current) => ({ ...current, always }));
      })
      .catch((error) => console.warn('[esla] «обновлять всегда» не сверено', error));
    return () => {
      alive = false;
    };
  }, [sharing]);

  /**
   * Включить по нажатию кнопки.
   *
   * Настройки телефона открываем, только если система перестала спрашивать
   * ещё ДО нажатия: тогда окна не будет, и другой дороги к разрешению нет.
   * Если же человек отказал в окне прямо сейчас — он только что ответил, и
   * выбрасывать его после «нет» на экран системных настроек нельзя. По
   * ответу самого запроса эти случаи не различить: оба приходят как
   * 'blocked'.
   */
  const enable = useCallback(async () => {
    if ((await locationAccess()) === 'blocked') {
      await openLocationSettings().catch(() => {});
      return;
    }
    if ((await requestLocation()) !== 'granted') return;
    const before = await storedLocation();
    setState((current) => ({ ...current, access: 'granted', sample: before, locating: true }));
    const sample = await refreshLocation();
    setState((current) => ({ ...current, access: 'granted', sample, locating: false }));
    if (moved(before, sample)) void pushLocationChange();
  }, []);

  /** Убрать оставшуюся точку — у себя и у близких. Фоновое обновление тоже. */
  const forget = useCallback(async () => {
    await clearLocation();
    setState((current) => ({ ...current, sample: null, locating: false, always: false }));
    void pushLocationChange();
  }, []);

  /** Что ждёт человека, если он сейчас включит «Обновлять всегда». */
  const alwaysPrompt = useCallback(async (): Promise<AlwaysPrompt> => {
    const access = await backgroundAccess();
    if (access === 'granted') return 'none';
    if (access === 'blocked') return 'settings';
    return Platform.OS === 'android' && Number(Platform.Version) >= 30 ? 'settings' : 'dialog';
  }, []);

  /**
   * Переключатель «Обновлять всегда».
   *
   * Системное разрешение спрашивается только здесь и только при включении.
   * Отказ оставляет переключатель выключенным, без повторных вопросов:
   * 'declined' — не ошибка, и экран о ней ничего не пишет. 'failed' —
   * разрешение есть, а система обновление не запустила.
   */
  const setAlways = useCallback(async (on: boolean): Promise<'ok' | 'declined' | 'failed'> => {
    if (!on) {
      await disableAlways();
      setState((current) => ({ ...current, always: false }));
      return 'ok';
    }
    const access = await backgroundAccess();
    if (access === 'blocked') {
      // Система больше не спрашивает — остались только настройки телефона.
      // Вернётся с разрешением — включим сами (см. awaitingSettings).
      awaitingSettings.current = true;
      await openLocationSettings().catch(() => {
        awaitingSettings.current = false;
      });
      return 'declined';
    }
    if (access !== 'granted' && (await requestBackgroundLocation()) !== 'granted') {
      return 'declined';
    }
    const started = await enableAlways();
    setState((current) => ({ ...current, always: started }));
    return started ? 'ok' : 'failed';
  }, []);

  return { ...state, enable, forget, alwaysPrompt, setAlways };
}
