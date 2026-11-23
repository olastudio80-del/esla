import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, IconButton, Pill } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import {
  EMPTY_EMERGENCY,
  getEmergencyProfile,
  saveEmergencyProfile,
  type EmergencyContact,
  type EmergencyProfile,
} from '@/db/emergency';
import { useT } from '@/i18n';
import { dateKey, parseLocalISO } from '@/lib/date';
import { BLOOD_LABEL, formatBirthDate } from '@/lib/emergencyCard';
import { usePrefs } from '@/store/prefs';
import { color, space } from '@/theme/tokens';

const BLOOD_GROUPS = ['I', 'II', 'III', 'IV'] as const;
/**
 * Анкета для скорой помощи — по шаблону «Favqulodda tibbiy maʼlumotlar
 * kartasi»: личные данные, медицинская история, кому звонить, врач.
 *
 * Хронических болезней, аллергий и лекарств в форме нет: человек уже ведёт
 * их в «Kasallik tarixi» и «Dorilar», и в карту они попадают оттуда. Вторая
 * копия разошлась бы с первой.
 *
 * Все поля необязательные. Группу крови помнят не все, а пустая строка в
 * карте честнее угаданной.
 */
export default function EmergencyFormScreen() {
  const { t } = useT();
  const { prefs, set } = usePrefs();
  const [form, setForm] = useState<EmergencyProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Выбор даты на iPhone идёт в самой форме, на Android — системным окном. */
  const [iosDate, setIosDate] = useState<Date | null>(null);

  useEffect(() => {
    let alive = true;
    getEmergencyProfile()
      .then((stored) => {
        if (!alive) return;
        // Имя из приветствия — как начало: человек его уже вводил.
        setForm({ ...stored, fullName: stored.fullName || prefs.patientName });
      })
      .catch((error) => {
        console.warn('[esla] анкета не прочитана', error);
        if (alive) setForm({ ...EMPTY_EMERGENCY, fullName: prefs.patientName });
      });
    return () => {
      alive = false;
    };
    // Читаем один раз при открытии: имя из настроек — только начальное значение.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!form) {
    return (
      <Screen>
        <Txt color={color.inkSoft}>{t('loading')}</Txt>
      </Screen>
    );
  }

  const patch = (changes: Partial<EmergencyProfile>) => setForm({ ...form, ...changes });
  const patchContact = (key: 'contact1' | 'contact2', changes: Partial<EmergencyContact>) =>
    setForm({ ...form, [key]: { ...form[key], ...changes } });

  function pickBirthDate() {
    if (!form) return;
    const value = form.birthDate ? parseLocalISO(form.birthDate) : new Date(1955, 0, 1);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        maximumDate: new Date(),
        positiveButton: { label: t('save') },
        negativeButton: { label: t('cancel') },
        onValueChange: (_event, date) => patch({ birthDate: dateKey(date) }),
      });
      return;
    }
    setIosDate(value);
  }

  async function save() {
    if (!form || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await saveEmergencyProfile(form);
      // Год рождения в настройках — тот же, что в анкете: возраст в карте и
      // в истории не должен расходиться.
      if (form.birthDate) set('birthYear', Number(form.birthDate.slice(0, 4)));
      router.back();
    } catch (error) {
      console.warn('[esla] анкета не сохранена', error);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <View style={{ gap: space(2) }}>
          {failed ? (
            <Txt variant="caption" weight="semibold" color={color.roseText} align="center">
              {t('emSaveFailed')}
            </Txt>
          ) : null}
          <Button label={t('save')} onPress={() => void save()} busy={saving} large />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <IconButton name="left" label={t('back')} onPress={() => router.back()} />
        <Txt variant="title" weight="display" style={{ flex: 1 }}>
          {t('emFormTitle')}
        </Txt>
      </View>

      <View style={{ gap: space(3) }}>
        <Caption>{t('emPersonal')}</Caption>
        <Input
          label={t('emFullName')}
          value={form.fullName}
          onChangeText={(fullName) => patch({ fullName })}
          autoCapitalize="words"
        />
        <View style={{ gap: space(2) }}>
          <Caption>{t('emBirthDate')}</Caption>
          <Button
            label={form.birthDate ? formatBirthDate(form.birthDate) : t('emPickDate')}
            variant="soft"
            onPress={pickBirthDate}
          />
          {iosDate ? (
            <Card>
              <DateTimePicker
                value={iosDate}
                mode="date"
                display="spinner"
                maximumDate={new Date()}
                onValueChange={(_event, date) => setIosDate(date)}
              />
              <View style={{ flexDirection: 'row', gap: space(2) }}>
                <Button
                  label={t('cancel')}
                  variant="soft"
                  onPress={() => setIosDate(null)}
                  style={{ flex: 1 }}
                />
                <Button
                  label={t('save')}
                  onPress={() => {
                    patch({ birthDate: dateKey(iosDate) });
                    setIosDate(null);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          ) : null}
        </View>

        <View style={{ gap: space(2) }}>
          <Caption>{t('emBloodGroup')}</Caption>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {BLOOD_GROUPS.map((group) => (
              <Pill
                key={group}
                label={BLOOD_LABEL[group]}
                selected={form.bloodGroup === group}
                onPress={() => patch({ bloodGroup: group })}
                tint={color.blushSoft}
              />
            ))}
            <Pill
              label={t('emUnknown')}
              selected={form.bloodGroup === ''}
              onPress={() => patch({ bloodGroup: '', rh: '' })}
              tint={color.blushSoft}
            />
          </View>
        </View>

        {form.bloodGroup ? (
          <View style={{ gap: space(2) }}>
            <Caption>{t('emRh')}</Caption>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              <Pill
                label={t('emRhPlus')}
                selected={form.rh === '+'}
                onPress={() => patch({ rh: '+' })}
                tint={color.blushSoft}
              />
              <Pill
                label={t('emRhMinus')}
                selected={form.rh === '-'}
                onPress={() => patch({ rh: '-' })}
                tint={color.blushSoft}
              />
              <Pill
                label={t('emUnknown')}
                selected={form.rh === ''}
                onPress={() => patch({ rh: '' })}
                tint={color.blushSoft}
              />
            </View>
          </View>
        ) : null}

        <Input
          label={t('emPhone')}
          value={form.phone}
          onChangeText={(phone) => patch({ phone })}
          keyboardType="phone-pad"
          placeholder="+998 __ ___ __ __"
        />
      </View>

      <View style={{ gap: space(3) }}>
        <Caption>{t('emHistory')}</Caption>
        <Input
          label={t('emOperations')}
          value={form.operations}
          onChangeText={(operations) => patch({ operations })}
          multiline
          style={{ minHeight: 88, textAlignVertical: 'top' }}
        />
        <Input
          label={t('emOther')}
          value={form.otherConditions}
          onChangeText={(otherConditions) => patch({ otherConditions })}
          multiline
          style={{ minHeight: 88, textAlignVertical: 'top' }}
        />
      </View>

      {(['contact1', 'contact2'] as const).map((key, index) => (
        <View key={key} style={{ gap: space(3) }}>
          <Caption>{t('emContactN', { n: index + 1 })}</Caption>
          <Input
            label={t('emContactName')}
            value={form[key].name}
            onChangeText={(name) => patchContact(key, { name })}
            autoCapitalize="words"
          />
          <Input
            label={t('emPhone')}
            value={form[key].phone}
            onChangeText={(phone) => patchContact(key, { phone })}
            keyboardType="phone-pad"
            placeholder="+998 __ ___ __ __"
          />
          <Input
            label={t('emRelation')}
            value={form[key].relation}
            onChangeText={(relation) => patchContact(key, { relation })}
          />
        </View>
      ))}

      <View style={{ gap: space(3) }}>
        <Caption>{t('emExtra')}</Caption>
        <Input
          label={t('emDoctor')}
          value={form.doctor}
          onChangeText={(doctor) => patch({ doctor })}
        />
        <Input
          label={t('emNotes')}
          value={form.notes}
          onChangeText={(notes) => patch({ notes })}
          multiline
          style={{ minHeight: 88, textAlignVertical: 'top' }}
        />
      </View>
    </Screen>
  );
}
