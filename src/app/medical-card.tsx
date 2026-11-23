import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, View } from 'react-native';

import { Button, Gap, IconButton } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import { symptomById } from '@/data/symptoms';
import {
  collectMedicalCard,
  shareMedicalCard,
  type MedicalCardData,
} from '@/features/medicalCard';
import { useT } from '@/i18n';
import { emergencyFilled } from '@/db/emergency';
import { checkinNote } from '@/lib/checkinNote';
import { dateKey, timeOf } from '@/lib/date';
import { dayLabel } from '@/lib/dayLabel';
import { bloodLine, formatBirthDate } from '@/lib/emergencyCard';
import { useLabels } from '@/lib/labels';
import { usePrefs } from '@/store/prefs';
import { color, radius, semantic, space } from '@/theme/tokens';
import type { Meal } from '@/db/types';

/**
 * Медкарта на экране.
 *
 * Её показывают врачу, который видит человека впервые — возможно, рядом
 * со скорой и без времени читать. Поэтому порядок от самого важного:
 * аллергия выше диагнозов, диагнозы выше лекарств, и всё крупно.
 *
 * Показ с экрана — основной способ. Отправка в PDF осталась кнопкой
 * внизу: она нужна, когда врача рядом нет, а карту надо переслать.
 */
export default function MedicalCardScreen() {
  const { t, lang } = useT();
  const { prefs } = usePrefs();
  const labels = useLabels();
  const [data, setData] = useState<MedicalCardData | null>(null);
  const [sharing, setSharing] = useState(false);

  // При каждом возврате на экран: человек мог только что заполнить анкету.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      collectMedicalCard(prefs.patientName, prefs.birthYear)
        .then((value) => {
          if (alive) setData(value);
        })
        .catch((error) => console.warn('[esla] медкарта не собралась', error));
      return () => {
        alive = false;
      };
    }, [prefs.patientName, prefs.birthYear]),
  );

  const empty =
    data !== null &&
    data.allergies.length === 0 &&
    data.diagnoses.length === 0 &&
    data.medications.length === 0 &&
    !emergencyFilled(data.profile);
  const profile = data?.profile;
  const blood = profile ? bloodLine(profile.bloodGroup, profile.rh) : '';
  const contacts = profile
    ? [profile.contact1, profile.contact2].filter(
        (contact) => contact.name.trim() || contact.phone.trim(),
      )
    : [];

  return (
    <Screen
      footer={
        <Button
          label={t('shareAsPdf')}
          icon="share"
          variant="soft"
          busy={sharing}
          onPress={async () => {
            setSharing(true);
            try {
              await shareMedicalCard({
                lang,
                patientName: prefs.patientName,
                birthYear: prefs.birthYear,
              });
            } catch (error) {
              console.warn('[esla] не удалось отправить медкарту', error);
              Alert.alert(t('retry'));
            } finally {
              setSharing(false);
            }
          }}
        />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <IconButton name="left" label={t('back')} onPress={() => router.back()} />
        <View style={{ flex: 1 }}>
          <Txt variant="title" weight="display">
            {t('medicalCardTitle')}
          </Txt>
          <Txt variant="caption" color={color.inkSoft}>
            {t('forDoctors')}
          </Txt>
        </View>
      </View>

      {/* Анкета заполняется отдельно: карту показывают врачу, и полей для
          ввода на ней быть не должно. */}
      <Button
        label={t('emFormEdit')}
        icon="file"
        variant="soft"
        onPress={() => router.push('/emergency-form')}
      />

      {!data ? (
        <Txt color={color.inkSoft}>{t('loading')}</Txt>
      ) : empty ? (
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('cardEmpty')}
          </Txt>
          <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('cardEmptyHint')}
          </Txt>
        </Card>
      ) : (
        <>
          {/* 1. Личные данные. Группа крови — крупно: её ищут первой. */}
          <Card>
            <Txt variant="headline" weight="displayExtra">
              {data.patientName || '—'}
            </Txt>
            {profile?.birthDate || data.age != null ? (
              <Txt variant="bodyLarge" color={color.inkSoft}>
                {[
                  profile?.birthDate ? formatBirthDate(profile.birthDate) : '',
                  data.age != null ? t('years', { n: data.age }) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            ) : null}
            {blood ? (
              <View style={{ marginTop: space(3) }}>
                <Caption>{t('emBloodGroup')}</Caption>
                <Txt variant="subtitle" weight="displayExtra" color={color.roseText}>
                  {blood}
                </Txt>
              </View>
            ) : null}
            {profile?.phone ? (
              <Txt variant="bodyLarge" weight="semibold" style={{ marginTop: space(3) }}>
                {profile.phone}
              </Txt>
            ) : null}
          </Card>

          {/* Аллергия выше всего: именно её врач должен увидеть первой. */}
          <Section title={t('allergies')} tint={data.allergies.length > 0 ? semantic.danger : undefined}>
            {data.allergies.length > 0 ? (
              data.allergies.map((item) => (
                <Txt key={item} variant="bodyLarge" weight="bold" color={color.card}>
                  {item}
                </Txt>
              ))
            ) : (
              <Txt variant="body" color={color.inkSoft}>
                {t('noAllergies')}
              </Txt>
            )}
          </Section>

          <Section title={t('emChronic')}>
            {data.diagnoses.length > 0 ? (
              data.diagnoses.map((item) => (
                <Txt key={item} variant="bodyLarge" weight="semibold">
                  {item}
                </Txt>
              ))
            ) : (
              <Txt variant="body" color={color.inkSoft}>
                {t('notSet')}
              </Txt>
            )}
          </Section>

          <Section title={t('medicinesTitle')}>
            {data.medications.length > 0 ? (
              data.medications.map((med) => (
                <View key={`${med.name}-${med.dosage ?? ''}`} style={{ gap: space(1) }}>
                  <Txt variant="bodyLarge" weight="bold">
                    {med.name}
                    {med.dosage ? ` ${med.dosage}` : ''}
                  </Txt>
                  <Txt variant="body" color={color.inkSoft}>
                    {[med.times.join(', '), labels.meal(med.meal as Meal)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Txt>
                </View>
              ))
            ) : (
              <Txt variant="body" color={color.inkSoft}>
                {t('noMedicines')}
              </Txt>
            )}
          </Section>

          {profile?.operations ? (
            <Section title={t('emOperations')}>
              <Txt variant="bodyLarge">{profile.operations}</Txt>
            </Section>
          ) : null}

          {profile?.otherConditions ? (
            <Section title={t('emOther')}>
              <Txt variant="bodyLarge">{profile.otherConditions}</Txt>
            </Section>
          ) : null}

          {/* 3. Кому звонить: кнопка звонка у каждого — врачу или соседу не
              придётся набирать номер с экрана. */}
          {contacts.length > 0 ? (
            <Section title={t('emContacts')}>
              {contacts.map((contact) => (
                <View key={`${contact.name}-${contact.phone}`} style={{ gap: space(2) }}>
                  <Txt variant="bodyLarge" weight="bold">
                    {[contact.name, contact.relation].filter((part) => part.trim()).join(' · ')}
                  </Txt>
                  {contact.phone.trim() ? (
                    <Button
                      label={contact.phone}
                      icon="call"
                      variant="soft"
                      onPress={() => void Linking.openURL(`tel:${contact.phone.replace(/[^+\d]/g, '')}`)}
                    />
                  ) : null}
                </View>
              ))}
            </Section>
          ) : null}

          {/* 4. Дополнительно. */}
          {profile?.doctor || profile?.notes ? (
            <Section title={t('emExtra')}>
              {profile.doctor ? (
                <View>
                  <Caption>{t('emDoctor')}</Caption>
                  <Txt variant="bodyLarge" weight="semibold">
                    {profile.doctor}
                  </Txt>
                </View>
              ) : null}
              {profile.notes ? (
                <View>
                  <Caption>{t('emNotes')}</Caption>
                  <Txt variant="bodyLarge">{profile.notes}</Txt>
                </View>
              ) : null}
            </Section>
          ) : null}

          {data.alarms.length > 0 ? (
            <Section title={t('alarmTitle')} tint={color.peachSoft}>
              {data.alarms.slice(0, 5).map((alarm) => (
                <Txt key={alarm.id} variant="body">
                  {dayLabel(lang, alarm.created_at, dateKey())} ·{' '}
                  {alarm.symptoms
                    .map((id) => {
                      const symptom = symptomById(id);
                      return symptom ? (lang === 'ru' ? symptom.ru : symptom.uz) : id;
                    })
                    .join(', ')}
                </Txt>
              ))}
            </Section>
          ) : null}

          {data.checkins.length > 0 ? (
            <Section title={t('checkinTitle')}>
              {data.checkins.slice(0, 5).map((checkin) => (
                <View key={checkin.id} style={{ gap: space(1) }}>
                  <Txt weight="semibold">
                    {dayLabel(lang, checkin.created_at, dateKey())} · {timeOf(checkin.created_at)}
                  </Txt>
                  <Txt variant="body" color={color.inkSoft}>
                    {checkin.symptoms.length > 0 ? checkinNote(checkin, lang) : t('symptomsNone')}
                  </Txt>
                </View>
              ))}
            </Section>
          ) : null}

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: space(3),
              padding: space(4),
              borderRadius: radius.lg,
              backgroundColor: color.app,
            }}
          >
            <Icon name="stethoscope" size={20} color={color.inkSoft} />
            <Txt variant="caption" color={color.inkSoft} style={{ flex: 1 }}>
              {t('assistantDisclaimer')}
            </Txt>
          </View>
          <Gap size={2} />
        </>
      )}
    </Screen>
  );
}

function Section({
  title,
  tint,
  children,
}: {
  title: string;
  tint?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: space(2) }}>
      <Caption>{title}</Caption>
      <Card tint={tint ?? color.card}>
        <View style={{ gap: space(3) }}>{children}</View>
      </Card>
    </View>
  );
}
