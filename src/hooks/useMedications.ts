import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { archiveMedication, listMedications } from '@/db/medications';
import type { Medication } from '@/db/types';
import { pushPatientState } from '@/features/cloud/sync';
import { rescheduleAll } from '@/features/notifications';
import { usePrefs } from '@/store/prefs';

/**
 * Список лекарств. После любого изменения расписание уведомлений
 * пересобирается целиком — иначе в системе остались бы напоминания об
 * отменённом лекарстве.
 */
export function useMedications() {
  const { prefs } = usePrefs();
  const [items, setItems] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const meds = await listMedications();
    setItems(meds);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload().catch((error) => {
        console.warn('[esla] не удалось загрузить лекарства', error);
        setLoading(false);
      });
    }, [reload]),
  );

  const remove = useCallback(
    async (id: number) => {
      await archiveMedication(id);
      await reload();
      await rescheduleAll(prefs.lang);
      // План наверху обновляем сразу, не дожидаясь получасовой паузы
      // главного экрана: иначе приёмы убранного лекарства оставались там
      // «ожидаемыми», и близким с клиникой уходило «не отметил приём» о том,
      // что человек больше не принимает. Личность здесь не создаётся, а
      // согласие отправка проверяет сама.
      void pushPatientState(null).catch((error) => {
        console.warn('[esla] план после удаления лекарства не отправлен', error);
      });
    },
    [reload, prefs.lang],
  );

  return { items, loading, reload, remove };
}
