import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useT } from '@/i18n';
import { localISO, minutesBetween, splitDuration } from '@/lib/date';

/**
 * «Сейчас» как состояние, а не чтение часов во время отрисовки.
 *
 * React Compiler запоминает отрисованное по входным значениям, а часы для
 * него не вход: подпись «5 daq oldin» у места, которое не менялось,
 * оставалась такой и через девять часов. Здесь время — обычное состояние:
 * оно обновляется раз в минуту и при возврате в приложение (в фоне таймеры
 * стоят), и всё, что от него зависит, пересчитывается.
 */
export function useNow(): string {
  const [now, setNow] = useState(() => localISO());
  useEffect(() => {
    const tick = () => setNow(localISO());
    const timer = setInterval(tick, 60_000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return now;
}

/**
 * «12 мин назад» для показателей браслета. Это не украшение: данные приходят
 * из приложения браслета с задержкой, и без метки времени пользователь решил
 * бы, что видит пульс прямо сейчас.
 *
 * Время берётся из useNow: функция меняется вместе с ним, и подписи,
 * построенные ею, стареют на экране сами.
 */
export function useAgo() {
  const { t } = useT();
  const now = useNow();
  return useCallback(
    (measuredAt: string) => {
      // Измерение новее запомненного «сейчас» (данные пришли между минутами)
      // даёт отрицательную разницу — это тоже «только что».
      const minutes = minutesBetween(measuredAt, now);
      if (minutes < 2) return t('justNow');
      if (minutes < 60) return t('lastSynced', { ago: `${minutes} ${t('minutesShort')}` });
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return t('lastSynced', { ago: `${hours} ${t('hoursShort')}` });
      return t('lastSynced', { ago: `${Math.floor(hours / 24)} ${t('daysShort')}` });
    },
    [t, now],
  );
}

/** Длительность сна: «7 с 20 daq». */
export function useDuration() {
  const { t } = useT();
  return useCallback(
    (totalMinutes: number) => {
      const { hours, minutes } = splitDuration(totalMinutes);
      if (hours === 0) return `${minutes} ${t('minutesShort')}`;
      return `${hours} ${t('hoursShort')} ${minutes} ${t('minutesShort')}`;
    },
    [t],
  );
}

/** Число с разделителем разрядов: 3 240 шагов читается легче, чем 3240. */
export function formatCount(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
