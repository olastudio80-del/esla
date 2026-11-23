import { EMPTY_SNAPSHOT, NONE_MISSING, type HealthProvider } from './types';

import { emptyWeek, lastDays } from '@/lib/healthHistory';

/**
 * Заглушка для платформ без данных о здоровье (веб, неизвестная платформа).
 * Metro подставит index.android.ts или index.ios.ts, а TypeScript типизирует
 * всё приложение по этому файлу — поэтому формы обязаны совпадать.
 */
export const health: HealthProvider = {
  kind: 'none',
  check: async () => 'unsupported',
  request: async () => false,
  missingOptional: async () => NONE_MISSING,
  backgroundAllowed: async () => false,
  openSettings: async () => {},
  read: async () => EMPTY_SNAPSHOT,
  week: async () => emptyWeek(lastDays(7)),
};

export * from './types';
