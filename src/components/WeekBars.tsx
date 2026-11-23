import { View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import { dowKey } from '@/lib/date';
import { color, space } from '@/theme/tokens';

const HEIGHT = 64;
/** Ниже этого столбик не рисуем: иначе день с малым значением не виден вовсе. */
const MIN_BAR = 6;

/** Столбик дня: от нуля до значения либо от низкого до высокого. */
export type Bar = number | { from: number; to: number } | null;

/**
 * Неделя одним взглядом: семь столбиков с днями недели под ними.
 *
 * Сегодняшний день темнее остальных. День без данных — короткая черта на
 * уровне пола: видно, что день был, а записей за него нет. Числа на графике
 * не подписаны намеренно: точное значение стоит крупно над ним, график
 * отвечает только на вопрос «как обычно или нет».
 *
 * @param floor нижняя граница шкалы; для шагов и сна — ноль, для пульса и
 *   кислорода шкала начинается у самых низких значений недели, иначе все
 *   столбики были бы одинаковыми
 */
export function WeekBars({
  days,
  bars,
  tint,
  strong,
  floor = 0,
}: {
  days: readonly string[];
  bars: readonly Bar[];
  /** Цвет обычных дней. */
  tint: string;
  /** Цвет сегодняшнего дня. */
  strong: string;
  floor?: number;
}) {
  const { t } = useT();
  const tops = bars.map((bar) => (bar === null ? null : typeof bar === 'number' ? bar : bar.to));
  const top = Math.max(...tops.map((value) => value ?? floor), floor + 1);
  const scale = (value: number) => ((value - floor) / (top - floor)) * HEIGHT;

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', gap: space(2), marginTop: space(3) }}
    >
      {days.map((day, index) => {
        const bar = bars[index] ?? null;
        const today = index === days.length - 1;
        const from = bar !== null && typeof bar !== 'number' ? Math.max(0, scale(bar.from)) : 0;
        const height =
          bar === null
            ? 0
            : Math.min(HEIGHT, Math.max(MIN_BAR, scale(typeof bar === 'number' ? bar : bar.to) - from));
        // Столбик у самого верха шкалы сдвигаем вниз на свою высоту: иначе
        // день с самым высоким значением недели не помещался и пропадал.
        const bottom = Math.min(from, HEIGHT - height);
        return (
          <View key={day} style={{ flex: 1, alignItems: 'center', gap: space(1) }}>
            <View style={{ height: HEIGHT, alignSelf: 'stretch', justifyContent: 'flex-end' }}>
              {bar === null ? (
                <View
                  style={{ height: 3, borderRadius: 2, backgroundColor: color.app, opacity: 0.9 }}
                />
              ) : (
                <View
                  style={{
                    height,
                    marginBottom: bottom,
                    borderRadius: 6,
                    backgroundColor: today ? strong : tint,
                  }}
                />
              )}
            </View>
            <Txt
              variant="caption"
              weight={today ? 'bold' : 'regular'}
              color={today ? color.ink : color.inkSoft}
            >
              {t(dowKey(day))}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}
