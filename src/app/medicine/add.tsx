import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { InteractionWarning } from '@/components/InteractionWarning';
import { TimeList, type TimeValue } from '@/components/TimeList';
import { Button, Gap, IconButton, Pill } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import {
  createMedication,
  getMedication,
  listMedications,
  updateMedication,
} from '@/db/medications';
import type { Meal } from '@/db/types';
import { findInteractions, type InteractionFinding } from '@/data/interactions';
import { searchCatalog, type CatalogEntry } from '@/data/medicines';
import { pushPatientState } from '@/features/cloud/sync';
import { rescheduleAll, requestPermission } from '@/features/notifications';
import { useT } from '@/i18n';
import { useLabels } from '@/lib/labels';
import { usePrefs } from '@/store/prefs';
import { color, space } from '@/theme/tokens';

/**
 * Готовые расписания под «сколько раз в день».
 *
 * В рецепте пишут «3 раза в день», а не «в 8:00, 14:00 и 20:00». Человек
 * выбирает число, приложение расставляет часы — и их можно поправить.
 * Времена выбраны так, чтобы промежутки были ровными, а ночью не будило.
 */
/** Готовые сроки курса; любой другой показывается в поле «своё число». */
const COURSE_PRESETS = [7, 14, 30, 60];

const SCHEDULES: Record<number, TimeValue[]> = {
  1: [{ hour: 9, minute: 0 }],
  2: [
    { hour: 9, minute: 0 },
    { hour: 21, minute: 0 },
  ],
  3: [
    { hour: 8, minute: 0 },
    { hour: 14, minute: 0 },
    { hour: 20, minute: 0 },
  ],
  4: [
    { hour: 8, minute: 0 },
    { hour: 12, minute: 0 },
    { hour: 16, minute: 0 },
    { hour: 20, minute: 0 },
  ],
};

export default function AddMedicineScreen() {
  const { t } = useT();
  const { prefs } = usePrefs();
  const labels = useLabels();
  // ?id=5 — правка уже заведённого лекарства тем же экраном. Раньше
  // поменять время можно было только удалив лекарство и заведя заново.
  const params = useLocalSearchParams<{ id?: string }>();
  const editId = params.id ? Number(params.id) : null;
  /**
   * Что было сохранено. Форма выпуска и действующее вещество остаются
   * при правке, пока название не трогали: иначе после смены времени
   * пропала бы проверка сочетаний.
   */
  const [original, setOriginal] = useState<{
    name: string;
    form: string | null;
    catalogId: string | null;
  } | null>(null);

  const [name, setName] = useState('');
  const [picked, setPicked] = useState<CatalogEntry | null>(null);
  const [dosage, setDosage] = useState('');
  const [times, setTimes] = useState<TimeValue[]>([]);
  const [meal, setMeal] = useState<Meal>('any');
  const [courseDays, setCourseDays] = useState<number | null>(null);
  const [customDays, setCustomDays] = useState('');
  const [saving, setSaving] = useState(false);
  /**
   * Результат проверки вместе с препаратом, для которого он получен.
   * Без этой привязки при смене препарата на мгновение показались бы
   * предупреждения от предыдущего — в медицинском предупреждении
   * такая подмена недопустима.
   */
  const [checked, setChecked] = useState<{
    for: string;
    findings: InteractionFinding[];
    hasManual: boolean;
  } | null>(null);

  // Подсказки ищем только пока препарат не выбран: после выбора список
  // поверх заполненного поля только мешает.
  // При правке сохранённое название подсказками не обрастает — его не меняли.
  const untouched = original !== null && name === original.name;
  const hits = useMemo(
    () => (picked || untouched ? [] : searchCatalog(name)),
    [name, picked, untouched],
  );

  useEffect(() => {
    if (editId === null || !Number.isFinite(editId)) return;
    let alive = true;
    getMedication(editId)
      .then((med) => {
        if (!alive || !med) return;
        setOriginal({ name: med.name, form: med.form, catalogId: med.catalog_id });
        setName(med.name);
        setDosage(med.dosage ?? '');
        setTimes(med.times.map(({ hour, minute }) => ({ hour, minute })));
        setMeal(med.meal);
        setCourseDays(med.course_days);
        if (med.course_days !== null && !COURSE_PRESETS.includes(med.course_days)) {
          setCustomDays(String(med.course_days));
        }
      })
      .catch((error) => console.warn('[esla] лекарство для правки не прочитано', error));
    return () => {
      alive = false;
    };
  }, [editId]);

  // Сочетания проверяем, как только известно действующее вещество.
  useEffect(() => {
    const entry = picked;
    if (!entry?.inn) return;

    let alive = true;
    listMedications()
      .then((all) => {
        if (!alive) return;
        // Правленое лекарство с самим собой не сравниваем.
        const existing = all.filter((m) => m.id !== editId);
        setChecked({
          for: entry.name,
          hasManual: existing.some((m) => !m.catalog_id),
          findings: findInteractions([
            ...existing.map((m) => ({ name: m.name, inn: m.catalog_id })),
            { name: entry.name, inn: entry.inn },
          ]),
        });
      })
      .catch((error) => console.warn('[esla] проверка сочетаний не удалась', error));
    return () => {
      alive = false;
    };
  }, [picked, editId]);

  const canSave = name.trim().length >= 2 && times.length > 0;

  return (
    <Screen
      footer={<Button label={t('save')} onPress={save} disabled={!canSave} busy={saving} large />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <IconButton name="left" label={t('back')} onPress={() => router.back()} />
        <View style={{ flex: 1 }}>
          <Txt variant="title" weight="display">
            {t(editId !== null ? 'editMedicine' : 'addMedicine')}
          </Txt>
          <Txt variant="caption" color={color.inkSoft}>
            {t(editId !== null ? 'editMedicineSubtitle' : 'addMedicineSubtitle')}
          </Txt>
        </View>
      </View>

      <Input
        label={t('medicineName')}
        placeholder={t('medicineNamePlaceholder')}
        value={name}
        onChangeText={(value) => {
          setName(value);
          // Правка названия вручную отменяет выбор из справочника:
          // иначе сохранили бы чужую форму выпуска и чужое вещество.
          if (picked) setPicked(null);
        }}
        accent
        autoCorrect={false}
        autoCapitalize="words"
      />

      {hits.length > 0 ? (
        <Card padded={false} style={{ paddingVertical: space(2) }}>
          <View style={{ paddingHorizontal: space(4), paddingBottom: space(2) }}>
            <Caption>{t('fromCatalog')}</Caption>
          </View>
          {hits.map(({ entry }) => (
            <Pressable
              key={`${entry.name}-${entry.form}`}
              accessibilityRole="button"
              onPress={() => {
                setPicked(entry);
                setName(entry.name);
                if (entry.strengths.length === 1) setDosage(entry.strengths[0]);
              }}
              style={({ pressed }) => ({
                paddingHorizontal: space(4),
                paddingVertical: space(3),
                backgroundColor: pressed ? color.blushSoft : 'transparent',
                flexDirection: 'row',
                alignItems: 'center',
                gap: space(3),
              })}
            >
              <Icon name="pill" size={22} color={color.inkSoft} />
              <View style={{ flex: 1 }}>
                <Txt weight="semibold">{entry.name}</Txt>
                {/* Действующее вещество: по нему видно, что это за лекарство,
                    когда торговое название ни о чём не говорит. */}
                <Txt variant="caption" color={color.inkSoft}>
                  {[labels.form(entry.form), entry.inn].filter(Boolean).join(' · ')}
                </Txt>
              </View>
              {/* Галочка значит одно: препарат найден в госреестре, а не
                  набран от руки. Для человека это подтверждение, что он не
                  опечатался в названии своего лекарства. */}
              <Icon name="check" size={20} color={color.sageDeep} strokeWidth={2.6} />
            </Pressable>
          ))}
        </Card>
      ) : null}

      {name.trim().length >= 2 && hits.length === 0 && !picked && !untouched ? (
        <Txt variant="caption" color={color.inkSoft}>
          {t('catalogEmpty')}
        </Txt>
      ) : null}

      {/* Показываем только проверку, относящуюся к выбранному сейчас препарату. */}
      {picked && checked?.for === picked.name ? (
        <InteractionWarning
          findings={checked.findings}
          hasManualEntries={checked.hasManual && checked.findings.length > 0}
        />
      ) : null}

      <Input
        label={t('dosage')}
        // Пока препарат не выбран, подсказка наша — и обязана быть на языке
        // интерфейса. Как только препарат выбран, в подсказке стоит первая
        // дозировка из госреестра и переписывать её мы не вправе.
        placeholder={picked?.strengths[0] ?? t('dosagePlaceholder')}
        value={dosage}
        onChangeText={setDosage}
      />

      {/*
        Дозировки показываем ровно так, как они записаны в государственном
        реестре, — в том числе кириллицей («5 мг»), и в узбекском интерфейсе
        тоже. Это не наш текст: в src/data/registry.json 2422 из 2520 значений
        кириллические, и среди них не только единицы, но и описания
        («0,9 % раствор натрия хлорида 10 мл»). Переписать их латиницей
        значило бы придумать данные, которых в реестре нет, и разойтись с
        упаковкой и рецептом, с которых человек их и переписывает. Если такое
        решение когда-нибудь примут, менять надо выгрузку в scripts/, а не
        этот экран.
      */}
      {picked && picked.strengths.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            {picked.strengths.map((value) => (
              <Pill
                key={value}
                label={value}
                selected={dosage === value}
                onPress={() => setDosage(value)}
                tint={color.blushSoft}
              />
            ))}
          </View>
        </ScrollView>
      ) : null}

      <View style={{ gap: space(3) }}>
        <Caption>{t('timesPerDay')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {([1, 2, 3, 4] as const).map((count) => (
            <Pill
              key={count}
              label={
                count === 1
                  ? t('timesOnce')
                  : count === 2
                    ? t('timesTwice')
                    : count === 3
                      ? t('timesThrice')
                      : t('timesFour')
              }
              selected={matchesSchedule(times, count)}
              onPress={() => setTimes(SCHEDULES[count])}
              tint={color.lilacSoft}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: space(3) }}>
        <Caption>{t('intakeTime')}</Caption>
        <TimeList times={times} onChange={setTimes} />
      </View>

      <View style={{ gap: space(3) }}>
        <Caption>{t('mealRelation')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {(['before', 'with', 'after', 'any'] as Meal[]).map((value) => (
            <Pill
              key={value}
              label={value === 'any' ? t('anyTime') : (labels.meal(value) ?? '')}
              selected={meal === value}
              onPress={() => setMeal(value)}
              tint={color.sageSoft}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: space(3) }}>
        <Caption>{t('courseLength')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <Pill
            label={t('courseOngoing')}
            selected={courseDays === null}
            onPress={() => {
              setCourseDays(null);
              setCustomDays('');
            }}
            tint={color.peachSoft}
          />
          {[
            // Порядок как в COURSE_PRESETS.
            { days: 7, label: t('courseDays', { n: 7 }) },
            { days: 14, label: t('courseDays', { n: 14 }) },
            { days: 30, label: t('courseMonth') },
            { days: 60, label: t('courseTwoMonths') },
          ].map((preset) => (
            <Pill
              key={preset.days}
              label={preset.label}
              selected={courseDays === preset.days}
              onPress={() => {
                setCourseDays(preset.days);
                setCustomDays('');
              }}
              tint={color.peachSoft}
            />
          ))}
        </View>

        {/* Врач может назначить любой срок — 5 дней, 21 день, 45 дней. */}
        <Input
          label={t('courseCustom')}
          placeholder={t('courseDaysInput')}
          value={customDays}
          onChangeText={(value) => {
            const digits = value.replace(/\D/g, '').slice(0, 3);
            setCustomDays(digits);
            const days = Number(digits);
            setCourseDays(days > 0 ? days : null);
          }}
          keyboardType="number-pad"
        />
      </View>

      <Gap size={2} />
    </Screen>
  );

  /** Совпадает ли текущий набор времён с готовым расписанием. */
  function matchesSchedule(current: TimeValue[], count: number): boolean {
    const preset = SCHEDULES[count];
    if (current.length !== preset.length) return false;
    return preset.every((p) =>
      current.some((c) => c.hour === p.hour && c.minute === p.minute),
    );
  }

  async function save() {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const input = {
        name,
        dosage: dosage || null,
        form: picked ? picked.form : untouched && original ? original.form : null,
        meal,
        courseDays,
        // Храним действующее вещество: оно переживёт смену торговой марки,
        // говорит помощнику, что именно человек принимает, и по нему
        // проверяются сочетания.
        catalogId: picked ? picked.inn : untouched && original ? original.catalogId : null,
        times,
      };
      if (editId !== null) await updateMedication(editId, input);
      else await createMedication(input);

      // План уходит наверх сразу, не дожидаясь первой отметки приёма:
      // иначе сервер не знал бы, что доза вообще планировалась, и не смог
      // бы сказать близким, что её не отметили.
      void pushPatientState(null);

      // Разрешение спрашиваем именно здесь: человек только что завёл
      // лекарство и ждёт напоминаний — просьба понятна по контексту.
      const granted = await requestPermission();
      if (granted) {
        const report = await rescheduleAll(prefs.lang);
        if (report.failed.length > 0) {
          Alert.alert(
            t('remindersFailed'),
            t('remindersFailedHint', { names: report.failed.join(', ') }),
          );
        }
      } else {
        Alert.alert(t('notificationsOff'), t('notificationsDeniedHint'));
      }
      router.back();
    } catch (error) {
      console.warn('[esla] не удалось сохранить лекарство', error);
      Alert.alert(t('retry'));
      setSaving(false);
    }
  }
}
