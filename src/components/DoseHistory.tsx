import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Caption, Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { StatusText } from '@/components/ui/StatusPill';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import { dowKey, timeOf } from '@/lib/date';
import { dayLabel } from '@/lib/dayLabel';
import type { HistoryDay } from '@/lib/patientStatus';
import { color, semantic, space } from '@/theme/tokens';

type DayLook = { bg: string; fg: string; border?: string };

/** Цвет кружка дня: всё принято, есть пропуск, ещё ждём, отметок нет. */
function lookOf(day: HistoryDay): DayLook {
  if (day.doses.length === 0) return { bg: 'transparent', fg: color.inkSoft, border: color.line };
  if (day.doses.some((dose) => dose.status === 'missed')) {
    return { bg: semantic.doseMissed, fg: color.card };
  }
  if (day.doses.every((dose) => dose.status === 'taken' || dose.status === 'skipped')) {
    return { bg: semantic.doseTaken, fg: semantic.doseTakenText };
  }
  return { bg: semantic.doseWaiting, fg: color.ink };
}

/**
 * История приёма лекарств: неделя кружками и приёмы выбранного дня.
 *
 * Раньше на вкладке «Tarix» её не было вовсе: человек видел только сегодня,
 * на главном экране, и ответить врачу «пил ли я таблетки на прошлой неделе»
 * ему было нечем. Кружок говорит о дне цветом и числом сразу (цвет — не
 * единственный признак: внутри стоит «2/3» или галочка), нажатие
 * показывает приёмы этого дня поимённо.
 */
export function DoseHistory({ days, today }: { days: HistoryDay[]; today: string }) {
  const { t, lang } = useT();
  const [picked, setPicked] = useState<string | null>(null);
  // По умолчанию — сегодня; выбранный день, выпавший из недели, сбрасывается.
  const selected = days.find((day) => day.date === picked) ?? days[days.length - 1];
  if (!selected) return null;

  const all = days.flatMap((day) => day.doses);
  // Сегодняшние ещё не наступившие приёмы в счёт недели не идут: «принято 5
  // из 8» утром читалось бы как три пропуска.
  const counted = all.filter((dose) => dose.status !== 'planned');
  const taken = counted.filter((dose) => dose.status === 'taken').length;

  return (
    <View style={{ gap: space(2) }}>
      <Caption>{t('doseHistory')}</Caption>
      <Card>
        <View style={{ flexDirection: 'row', gap: space(1) }}>
          {days.map((day) => {
            const look = lookOf(day);
            const isSelected = day.date === selected.date;
            const done = day.doses.filter((dose) => dose.status === 'taken').length;
            const complete = day.doses.length > 0 && done === day.doses.length;
            return (
              <Pressable
                key={day.date}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${dayLabel(lang, day.date, today)}: ${done}/${day.doses.length}`}
                onPress={() => setPicked(day.date)}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  gap: space(1),
                  paddingVertical: space(2),
                  borderRadius: 16,
                  backgroundColor: isSelected ? color.app : 'transparent',
                }}
              >
                <Txt
                  variant="caption"
                  weight={isSelected ? 'bold' : 'regular'}
                  color={isSelected ? color.ink : color.inkSoft}
                >
                  {t(dowKey(day.date))}
                </Txt>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: look.bg,
                    borderWidth: look.border ? 1.5 : 0,
                    borderColor: look.border,
                  }}
                >
                  {complete ? (
                    <Icon name="check" size={18} color={look.fg} strokeWidth={2.6} />
                  ) : (
                    <Txt variant="caption" weight="bold" color={look.fg}>
                      {day.doses.length === 0 ? '—' : `${done}/${day.doses.length}`}
                    </Txt>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>

        {counted.length > 0 ? (
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(3) }}>
            {t('doseWeekSummary', { taken, total: counted.length })}
          </Txt>
        ) : null}

        <Txt variant="bodyLarge" weight="bold" style={{ marginTop: space(4) }}>
          {dayLabel(lang, selected.date, today)}
        </Txt>
        {selected.doses.length === 0 ? (
          <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('doseDayEmpty')}
          </Txt>
        ) : (
          <View style={{ gap: space(3), marginTop: space(3) }}>
            {selected.doses.map((dose) => (
              <View
                key={dose.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}
              >
                <Txt variant="bodyLarge" weight="display">
                  {timeOf(dose.plannedAt)}
                </Txt>
                <View style={{ flex: 1 }}>
                  <Txt weight="semibold" numberOfLines={2}>
                    {dose.name}
                    {dose.dosage ? ` ${dose.dosage}` : ''}
                  </Txt>
                  <StatusText
                    status={dose.status}
                    detail={
                      dose.status === 'taken' && dose.actedAt
                        ? t('takenAt', { time: timeOf(dose.actedAt) })
                        : undefined
                    }
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>
    </View>
  );
}
