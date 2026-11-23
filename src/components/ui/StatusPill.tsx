import { View } from 'react-native';

import { Txt } from './Txt';

import { useT } from '@/i18n';
import type { DoseStatus } from '@/db/types';
import { color, radius, semantic, space } from '@/theme/tokens';

const LOOK: Record<DoseStatus, { bg: string; fg: string }> = {
  taken: { bg: semantic.doseTaken, fg: semantic.doseTakenText },
  planned: { bg: semantic.doseWaiting, fg: color.ink },
  missed: { bg: semantic.doseMissed, fg: color.card },
  skipped: { bg: color.line, fg: color.inkSoft },
};

const LABEL = {
  taken: 'statusTaken',
  planned: 'statusWaiting',
  missed: 'statusMissed',
  skipped: 'doseSkip',
} as const;

const TEXT_COLOR: Record<DoseStatus, string> = {
  taken: semantic.doseTakenText,
  planned: color.inkSoft,
  missed: color.roseText,
  skipped: color.inkSoft,
};

/**
 * Статус строкой под названием лекарства — для списков.
 *
 * Плашка справа от названия отнимала у него половину строки: «Метформин»
 * рвался посреди слова, а при крупном шрифте от названия оставалось шесть
 * букв. Строка под названием места у него не забирает.
 *
 * @param detail подпись вместо слова статуса: «принято в 09:12»
 */
export function StatusText({ status, detail }: { status: DoseStatus; detail?: string }) {
  const { t } = useT();
  return (
    <Txt variant="caption" weight="semibold" color={TEXT_COLOR[status]}>
      {detail ?? t(LABEL[status])}
    </Txt>
  );
}

/** Статус дозы: цвет и слово, не только цвет — на случай плохого зрения. */
export function StatusPill({ status }: { status: DoseStatus }) {
  const { t } = useT();
  const look = LOOK[status];
  return (
    <View
      style={{
        paddingHorizontal: space(3),
        paddingVertical: space(2),
        borderRadius: radius.pill,
        backgroundColor: look.bg,
      }}
    >
      <Txt variant="caption" weight="semibold" color={look.fg}>
        {t(LABEL[status])}
      </Txt>
    </View>
  );
}
