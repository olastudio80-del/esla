import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { cloudConfigured } from '@/features/cloud/client';
import { listObservers, type Observer } from '@/features/cloud/observers';
import type { Loaded } from '@/features/cloud/sync';

/**
 * Кто видит этого человека и кто просит.
 *
 * Читается при каждом возврате на экран: запрос приходит с чужого
 * телефона, а push пациенту не регистрируется, так что узнать о нём иначе
 * нельзя. Без облачной личности ответ приходит без сети (см.
 * listObservers), и телефону, который облаком не пользуется, это ничего не
 * стоит.
 *
 * pollMs — пока экран открыт, спрашивать снова. Нужен там, где человек
 * только что продиктовал код или отправил ссылку и запрос вот-вот придёт.
 *
 * null — ещё не спрашивали. Это не «никто».
 */
export function useObservers(pollMs?: number) {
  const [state, setState] = useState<Loaded<Observer[]> | null>(
    cloudConfigured ? null : { ok: true, value: [] },
  );

  const reload = useCallback(async () => {
    if (!cloudConfigured) return;
    setState(await listObservers());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
      if (!pollMs) return undefined;
      const timer = setInterval(() => void reload(), pollMs);
      return () => clearInterval(timer);
    }, [reload, pollMs]),
  );

  return { state, reload };
}
