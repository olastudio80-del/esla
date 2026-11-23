import { useEffect, useState, type ReactNode } from 'react';
import { Modal, View } from 'react-native';

import { BraceletHelp } from '@/components/BraceletHelp';
import { HealthSources } from '@/components/HealthSources';
import { WeekBars, type Bar } from '@/components/WeekBars';
import { BigValue } from '@/components/ui/BigValue';
import { Button, IconButton } from '@/components/ui/Button';
import { Card, SectionTitle } from '@/components/ui/Card';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import { health, type HealthSnapshot, type HealthWeek, type MissingReadings } from '@/features/health';
import { ownStress, type OwnStress } from '@/features/stress';
import { useT } from '@/i18n';
import { formatCount, useAgo, useDuration } from '@/lib/format';
import { averageOf, daysWithData } from '@/lib/healthHistory';
import { MIN_BASELINE_DAYS } from '@/lib/stress';
import { color, space } from '@/theme/tokens';

/** Три ступени оценки напряжения — словами, без чисел. */
const STRESS_LABEL = {
  low: 'stressLow',
  medium: 'stressMedium',
  high: 'stressHigh',
} as const;

/**
 * «Mening koʻrsatkichlarim» — показатели браслета для самого человека.
 *
 * Раньше их видели только близкие и клиника: человек носил браслет, давал
 * разрешение, а своих чисел в приложении не находил нигде. Открывается с
 * плашки «Bilaguzuk ulangan» на главном экране.
 *
 * Здесь всё спокойно и без красного, при любых значениях: приложение не
 * знает, что для этого человека норма, и пугать его цветом не вправе. У
 * каждого числа стоит его время — это не живой пульс, а последнее, что
 * передало приложение браслета. Показателя нет — прочерк и «данных пока
 * нет», а не пустое место: дешёвый браслет кислород не меряет, и человек
 * должен видеть, что строка есть, просто заполнить её нечем.
 *
 * «Данных пока нет» пишем, только когда это правда. Если кислород или
 * напряжение приложению читать не разрешено (missing), так и сказано, и
 * кнопка разрешить стоит тут же — раньше она жила только в настройках, а
 * здесь человек бесконечно ждал данных, которые прийти не могли. Если
 * проверить браслет сейчас не вышло (failed), на экране остаются прежние
 * числа и строка о том, что проверка не удалась.
 *
 * snapshot приходит от плашки и может быть давним: главный экран живёт
 * часами. Поэтому окно само перечитывает браслет при открытии, а прежние
 * значения со своим временем стоят на экране, пока идёт чтение.
 *
 * Под каждым числом — его неделя столбиками, как в «Здоровье» на iPhone:
 * одно число не говорит, много это или мало для этого человека, а рядом с
 * шестью прошлыми днями видно сразу. Неделя читается прямо из браслета и
 * наверх не уходит.
 *
 * Числа стоят первыми. Подсказка «что сделать, если данных нет» раньше
 * занимала весь первый экран, и до показателей нужно было листать; теперь
 * это одна строка под ними, которая раскрывается по нажатию.
 */
export function MyReadings({
  snapshot,
  missing,
  failed,
  onRefresh,
  onRequestMore,
  fromBracelet,
  sources,
  onOpenSettings,
  onClose,
}: {
  snapshot: HealthSnapshot;
  missing: MissingReadings;
  failed: boolean;
  onRefresh: () => Promise<void>;
  /** «Читать ещё кислород и напряжение» — то же действие, что в настройках. */
  onRequestMore: () => Promise<void>;
  /** Пришло ли что-то от браслета, а не только шаги телефона. */
  fromBracelet: boolean;
  /** Из каких приложений пришли показатели. */
  sources: string[];
  /** Настройки Health Connect: там видно, кому разрешено туда писать. */
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const ago = useAgo();
  const duration = useDuration();
  // Сразу «обновляем»: чтение при открытии начинается ниже, в эффекте.
  const [refreshing, setRefreshing] = useState(true);
  /** Растёт после каждого чтения: разбор источников перечитывается вместе с показателями. */
  const [readCount, setReadCount] = useState(0);
  useEffect(() => {
    let alive = true;
    void onRefresh().finally(() => {
      if (alive) setRefreshing(false);
    });
    return () => {
      alive = false;
    };
  }, [onRefresh]);
  /** null — оценку ещё считаем: ни уровня, ни «данных нет» пока не пишем. */
  const [stress, setStress] = useState<OwnStress | null>(null);
  /** null — неделя ещё читается или не прочиталась: графиков пока нет. */
  const [week, setWeek] = useState<HealthWeek | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  // Неделя перечитывается вместе с показателями: и по кнопке «Обновить», и
  // когда свежие числа пришли сами (возврат в приложение из Health Connect).
  useEffect(() => {
    if (refreshing) return;
    let alive = true;
    health
      .week()
      .then((next) => {
        if (alive) setWeek(next);
      })
      .catch((error) => console.warn('[esla] неделя показателей не прочитана', error));
    return () => {
      alive = false;
    };
  }, [refreshing, snapshot]);

  const hrv = snapshot.hrvMs;
  useEffect(() => {
    let alive = true;
    ownStress(hrv)
      .then((next) => {
        if (alive) setStress(next);
      })
      .catch(() => {
        if (alive) setStress({ kind: 'none' });
      });
    return () => {
      alive = false;
    };
  }, [hrv]);

  const { heartRate, oxygen, sleepMinutes, steps } = snapshot;
  const noData = t('healthConnectNoData');
  const notAllowed = t('readingNotAllowed');

  // График — только когда в неделе есть хотя бы два дня с данными: один
  // столбик ничего не сравнивает.
  const chart = (bars: readonly Bar[] | undefined, tint: string, strong: string, floor = 0) =>
    week && bars && daysWithData(bars) >= 2 ? (
      <WeekBars days={week.days} bars={bars} tint={tint} strong={strong} floor={floor} />
    ) : null;
  const stepsAverage = week ? averageOf(week.steps) : null;
  const sleepAverage = week ? averageOf(week.sleepMinutes) : null;
  const heartToday = week?.heartRate[week.heartRate.length - 1] ?? null;
  const heartBars = week?.heartRate.map((day) => (day ? { from: day.min, to: day.max } : null));
  // Кислород — обычными столбиками по среднему за день: разброс у него в
  // один-два процента, и «от и до» выглядело бы чертой.
  const oxygenBars = week?.oxygen.map((day) => (day ? day.avg : null));
  const oxygenFloor = Math.max(
    0,
    Math.min(...(week?.oxygen ?? []).flatMap((day) => (day ? [day.min] : [])), 95) - 5,
  );
  const lowest = (bars: readonly Bar[] | undefined, fallback: number) => {
    const values = (bars ?? []).flatMap((bar) =>
      bar !== null && typeof bar !== 'number' ? [bar.from] : [],
    );
    return values.length > 0 ? Math.min(...values) : fallback;
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Screen footer={<Button label={t('close')} onPress={onClose} large />}>
        <IconButton name="left" label={t('back')} onPress={onClose} />
        <SectionTitle title={t('myData')} hint={t('myDataHint')} />

        {sources.length > 0 ? (
          <Txt variant="caption" color={color.inkSoft}>
            {t('braceletSources', { names: sources.join(', ') })}
          </Txt>
        ) : null}

        <Reading
          icon="heart"
          label={t('heartRate')}
          value={heartRate ? String(Math.round(heartRate.value)) : null}
          unit={t('bpm')}
          note={heartRate ? ago(heartRate.measuredAt) : noData}
          summary={
            heartToday
              ? t('todayRange', {
                  min: Math.round(heartToday.min),
                  max: Math.round(heartToday.max),
                })
              : undefined
          }
        >
          {chart(heartBars, color.blush, color.rose, Math.max(0, lowest(heartBars, 40) - 10))}
        </Reading>
        <Reading
          icon="drop"
          label={t('oxygen')}
          value={oxygen ? `${Math.round(oxygen.value)} %` : null}
          note={oxygen ? ago(oxygen.measuredAt) : missing.oxygen ? notAllowed : noData}
        >
          {chart(oxygenBars, color.sky, color.ink, oxygenFloor)}
        </Reading>
        <Reading
          icon="moon"
          label={t('sleep')}
          value={sleepMinutes ? duration(sleepMinutes.value) : null}
          note={sleepMinutes ? ago(sleepMinutes.measuredAt) : noData}
          summary={
            sleepAverage !== null && week && daysWithData(week.sleepMinutes) >= 2
              ? t('weekAverage', { value: duration(sleepAverage) })
              : undefined
          }
        >
          {chart(week?.sleepMinutes, color.lilac, color.ink)}
        </Reading>
        <Reading
          icon="activity"
          label={t('steps')}
          value={steps ? formatCount(steps.value) : null}
          note={steps ? ago(steps.measuredAt) : noData}
          summary={
            stepsAverage !== null && week && daysWithData(week.steps) >= 2
              ? t('weekAverage', { value: formatCount(stepsAverage) })
              : undefined
          }
        >
          {chart(week?.steps, color.sage, color.sageDeep)}
        </Reading>

        {/* Оценка напряжения — всегда с подписью, что это оценка браслета, а
            не диагноз. Пока своего ориентира у человека нет, уровня не
            показываем вовсе: «низкое» по двум ночам было бы угадыванием. */}
        {missing.stress ? (
          <Reading icon="watch" label={t('stressEstimate')} value={null} note={notAllowed}>
            <StressNote />
          </Reading>
        ) : stress?.kind === 'collecting' ? (
          <Reading icon="watch" label={t('stressEstimate')}>
            <Txt variant="bodyLarge" style={{ marginTop: space(2) }}>
              {t('stressCollecting', { n: MIN_BASELINE_DAYS })}
            </Txt>
            <StressNote />
          </Reading>
        ) : (
          <Reading
            icon="watch"
            label={t('stressEstimate')}
            value={stress?.kind === 'level' ? t(STRESS_LABEL[stress.level]) : null}
            word
            note={
              stress?.kind === 'level'
                ? ago(stress.measuredAt)
                : stress?.kind === 'none'
                  ? noData
                  : undefined
            }
          >
            <StressNote />
          </Reading>
        )}

        {/* Разрешить можно прямо здесь, под строками, которых это касается:
            в настройки за этой кнопкой человек не пойдёт. */}
        {missing.oxygen || missing.stress || missing.background ? (
          <View style={{ gap: space(2) }}>
            <Button
              label={t(
                missing.oxygen || missing.stress ? 'braceletAddMore' : 'braceletAddBackground',
              )}
              variant="soft"
              onPress={() => void onRequestMore()}
            />
            <Txt variant="caption" color={color.inkSoft}>
              {t(
                missing.oxygen || missing.stress
                  ? 'braceletAddMoreHint'
                  : 'braceletAddBackgroundHint',
              )}
            </Txt>
          </View>
        ) : null}

        <Button
          label={t('syncNow')}
          variant="soft"
          busy={refreshing}
          onPress={() => {
            setRefreshing(true);
            void onRefresh().finally(() => {
              setRefreshing(false);
              setReadCount((count) => count + 1);
            });
          }}
        />
        {/* Спокойным цветом: сбой чтения — не тревога о здоровье. */}
        {failed && !refreshing ? (
          <Txt variant="caption" weight="semibold" color={color.inkSoft}>
            {t('readingsCheckFailed')}
          </Txt>
        ) : null}

        {/* Подсказка — только когда от браслета ничего не пришло, и не во
            время чтения: через секунду пульс может прийти. Свёрнута в одну
            строку: числа важнее инструкции. */}
        {/* Что лежит в Health Connect и кто это написал: по этому видно, на
            каком участке обрыв — браслет, его приложение или доступ esla. */}
        {!fromBracelet && !refreshing ? <HealthSources refreshKey={readCount} /> : null}

        {!fromBracelet && !refreshing ? (
          helpOpen ? (
            <BraceletHelp onOpenSettings={onOpenSettings} />
          ) : (
            <Button
              label={t('braceletHelpOpen')}
              variant="ghost"
              onPress={() => setHelpOpen(true)}
            />
          )
        ) : null}
      </Screen>
    </Modal>
  );
}

function StressNote() {
  const { t } = useT();
  return (
    <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
      {t('stressNote')}
    </Txt>
  );
}

/**
 * Один показатель: что это, крупное значение и когда оно измерено.
 *
 * value не передан вовсе — карточка без числа: её текст приходит в children
 * (так сказано про оценку, для которой ещё рано). value === null — данных
 * нет: прочерк приглушённым цветом.
 *
 * word — значение не число, а слово («Oʻrtacha», «Повышенное»). Набираем
 * его мельче: размером чисел при крупном тексте оно не помещалось в
 * карточку и рвалось посреди слова.
 */
function Reading({
  icon,
  label,
  value,
  word = false,
  unit,
  note,
  summary,
  children,
}: {
  icon: IconName;
  label: string;
  value?: string | null;
  word?: boolean;
  /** Единица рядом с числом: «zarba/daq». Без числа не показывается. */
  unit?: string;
  /** «12 daq oldin» или «данных пока нет». */
  note?: string;
  /** Строка о неделе: «Среднее за 7 дней: 5 420». */
  summary?: string;
  children?: ReactNode;
}) {
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <Icon name={icon} size={20} color={color.inkSoft} />
        {/* flex: длинная подпись переносится внутри карточки, а не
            выталкивает её за край экрана. */}
        <Txt weight="semibold" color={color.inkSoft} style={{ flex: 1 }}>
          {label}
        </Txt>
      </View>
      {value === undefined ? null : word && value ? (
        <Txt variant="subtitle" weight="displayExtra" style={{ marginTop: space(2) }}>
          {value}
        </Txt>
      ) : (
        <View style={{ marginTop: space(2) }}>
          <BigValue value={value ?? '—'} unit={value ? unit : undefined} muted={!value} />
        </View>
      )}
      {note ? (
        <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
          {note}
        </Txt>
      ) : null}
      {children}
      {summary ? (
        <Txt variant="caption" weight="semibold" color={color.inkSoft} style={{ marginTop: space(2) }}>
          {summary}
        </Txt>
      ) : null}
    </Card>
  );
}
