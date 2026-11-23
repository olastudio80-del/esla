import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { identityVersion } from '@/features/cloud/sync';
import { registerPushDevice, type PushState } from '@/features/push';
import { usePrefs } from '@/store/prefs';

/**
 * Регистрация этого телефона как получателя тревог о близком.
 *
 * Регистрируем один раз за запуск: токен меняется редко, а каждый лишний
 * вызов — это запрос в сеть на экране, который человек открывает часто.
 * При смене токена уведомление перестанет доходить до следующего запуска,
 * и это приемлемо: сервер в тот же момент узнаёт, что токен мёртв, и
 * удаляет его, а телеграм остаётся.
 */
let registered: PushState | null = null;

/**
 * Для какой облачной личности записан «ready». Личность может смениться,
 * не дожидаясь перезапуска (потерянный вход, новый код), и тогда строка
 * устройства на сервере осталась бы за прежней: push по новой связи не
 * приходил бы до следующего запуска.
 */
let registeredFor = -1;

/**
 * Попытка, которая уже идёт.
 *
 * usePush вызывают и «Holat», и настройки, а экраны живут одновременно.
 * Пока общего обещания не было, `registered` оставался пустым на всё время
 * запроса: телефон дважды спрашивал разрешение и дважды писал токен.
 */
let pending: Promise<PushState> | null = null;

/**
 * Что можно помнить до перезапуска.
 *
 * Только то, что относится к самому телефону: разрешение и отсутствие push.
 * «Облако недоступно» — состояние минуты, а не запуска. «Ни к кому не
 * привязан» перестаёт быть правдой в ту минуту, когда ребёнок ввёл код
 * родителя.
 */
function remembered(state: PushState): PushState | null {
  return state === 'cloud-off' || state === 'not-linked' ? null : state;
}

export function usePush(): { state: PushState | null; busy: boolean; retry: () => void } {
  const { prefs } = usePrefs();
  const [state, setState] = useState<PushState | null>(registered);
  const [busy, setBusy] = useState(false);

  const register = useCallback(() => {
    setBusy(true);
    const version = identityVersion();
    const attempt = (pending ??= registerPushDevice().finally(() => {
      pending = null;
    }));
    attempt
      .then((next) => {
        registered = remembered(next);
        registeredFor = version;
        setState(next);
      })
      .catch((failure) => {
        // Разрешения спрашивает нативный модуль, и обещание может упасть.
        // Молчать нельзя: без ответа экран печатал бы «телефон не умеет
        // push» — неправду, да ещё и без кнопки «попробовать снова».
        console.warn('[esla] регистрация push не удалась', failure);
        setState('cloud-off');
      })
      .finally(() => setBusy(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Тревоги приходят тому, кто следит, а не тому, за кем следят.
      if (prefs.role !== 'relative') return;
      const stale = registered === 'ready' && registeredFor !== identityVersion();
      if (registered !== null && !stale) {
        setState(registered);
        return;
      }
      register();
    }, [prefs.role, register]),
  );

  return { state, busy, retry: register };
}
