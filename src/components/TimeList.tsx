import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import { hhmm } from '@/lib/date';
import { color, radius, space } from '@/theme/tokens';

export type TimeValue = { hour: number; minute: number };

/**
 * Времена приёма списком: каждая строка — время и крестик.
 *
 * Время меняют системным выбором телефона — тем же, которым человек ставит
 * будильник. Своя сетка из часов и минут оказалась непривычной и
 * некрасивой; знакомые часы Samsung или Xiaomi понятны без объяснений.
 * Нажатие на строку открывает их на этом времени, «+» — на новом.
 */
export function TimeList({
  times,
  onChange,
}: {
  times: TimeValue[];
  onChange: (next: TimeValue[]) => void;
}) {
  const { t } = useT();
  /** iPhone: системного окна нет, колесо встаёт в карточку под списком. */
  const [iosEditing, setIosEditing] = useState<{ from: TimeValue | null; value: Date } | null>(
    null,
  );
  const sorted = times.slice().sort((a, b) => a.hour - b.hour || a.minute - b.minute);

  return (
    <View style={{ gap: space(2) }}>
      {sorted.map((time) => (
        <View
          key={hhmm(time.hour, time.minute)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: radius.md,
            backgroundColor: color.lilacSoft,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${hhmm(time.hour, time.minute)}. ${t('edit')}`}
            onPress={() => open(time)}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space(3),
              minHeight: 64,
              paddingHorizontal: space(4),
            }}
          >
            <Icon name="bell" size={22} color={color.ink} />
            <Txt variant="subtitle" weight="bold">
              {hhmm(time.hour, time.minute)}
            </Txt>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('delete')} ${hhmm(time.hour, time.minute)}`}
            onPress={() => onChange(times.filter((x) => !same(x, time)))}
            hitSlop={8}
            style={{ minWidth: 64, minHeight: 64, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="x" size={24} color={color.inkSoft} />
          </Pressable>
        </View>
      ))}

      <Button label={t('addTime')} icon="plus" variant="soft" onPress={() => open(null)} />

      {iosEditing ? (
        <Card>
          <DateTimePicker
            value={iosEditing.value}
            mode="time"
            display="spinner"
            onValueChange={(_event, date) => setIosEditing({ ...iosEditing, value: date })}
          />
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button
              label={t('cancel')}
              variant="soft"
              onPress={() => setIosEditing(null)}
              style={{ flex: 1 }}
            />
            <Button
              label={t('save')}
              onPress={() => {
                apply(iosEditing.from, fromDate(iosEditing.value));
                setIosEditing(null);
              }}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      ) : null}
    </View>
  );

  function open(from: TimeValue | null) {
    const value = toDate(from ?? suggest(times));
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'time',
        is24Hour: true,
        positiveButton: { label: t('save') },
        negativeButton: { label: t('cancel') },
        onValueChange: (_event, date) => apply(from, fromDate(date)),
      });
      return;
    }
    setIosEditing({ from, value });
  }

  /** Заменить время (или добавить новое); совпало с уже выбранным — остаётся одно. */
  function apply(from: TimeValue | null, to: TimeValue) {
    const rest = from ? times.filter((x) => !same(x, from)) : times;
    onChange(rest.some((x) => same(x, to)) ? rest : [...rest, to]);
  }
}

/** С чего открыть часы для нового времени: 08:00, а дальше — на час позже последнего. */
function suggest(times: TimeValue[]): TimeValue {
  if (times.length === 0) return { hour: 8, minute: 0 };
  const last = times.reduce((a, b) => (a.hour * 60 + a.minute >= b.hour * 60 + b.minute ? a : b));
  return { hour: Math.min(23, last.hour + 1), minute: last.minute };
}

function toDate({ hour, minute }: TimeValue): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
}

function fromDate(date: Date): TimeValue {
  return { hour: date.getHours(), minute: date.getMinutes() };
}

function same(a: TimeValue, b: TimeValue): boolean {
  return a.hour === b.hour && a.minute === b.minute;
}
