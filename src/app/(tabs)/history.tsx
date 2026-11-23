import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Gap, Pill } from '@/components/ui/Button';
import { Caption, Card, SectionTitle } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import { DoseHistory } from '@/components/DoseHistory';
import { listCheckins, type Checkin } from '@/db/checkins';
import { doseDays, markOverdueAsMissed } from '@/db/doses';
import {
  addCondition,
  addDocument,
  deleteCondition,
  deleteDocument,
  listConditions,
  listDocuments,
} from '@/db/documents';
import type { ConditionKind, ConditionRow, DocKind, DocumentRow } from '@/db/types';
import { symptomById } from '@/data/symptoms';
import { ParentMedicines } from '@/components/ParentMedicines';
import { useFamily } from '@/hooks/useFamily';
import { useT } from '@/i18n';
import { dateKey, localTime, timeOf } from '@/lib/date';
import { buildDailyReports } from '@/lib/dailyReport';
import { dayLabel } from '@/lib/dayLabel';
import { groupDoseDays, type HistoryDay } from '@/lib/patientStatus';
import { usePrefs } from '@/store/prefs';
import { color, radius, semantic, space } from '@/theme/tokens';

export default function HistoryScreen() {
  const { prefs } = usePrefs();
  // У родственника это карта родителя, а не его собственная история.
  return prefs.role === 'relative' ? <ParentCard /> : <OwnHistory />;
}

/**
 * Карта родителя глазами ребёнка.
 *
 * Здесь только то, что родитель действительно передаёт: лекарства и
 * тревожные записи о самочувствии. Анализы и заключения врача остаются
 * на его телефоне, и экран говорит об этом прямо — иначе отсутствие
 * документов прочиталось бы как «их нет».
 */
function ParentCard() {
  const { t, lang } = useT();
  const family = useFamily();
  const view = family.selected;

  if (!view) {
    return (
      <Screen>
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('noParentSelected')}
          </Txt>
          <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('familyEmptyHint')}
          </Txt>
        </Card>
      </Screen>
    );
  }

  const name = view.patient.name ?? t('roleRelative');

  return (
    <Screen>
      <SectionTitle title={t('parentCard', { name })} />

      {view.alarms.length > 0 ? (
        <View style={{ gap: space(2) }}>
          <Caption>{t('recentWellbeing')}</Caption>
          {view.alarms.map((alarm) => (
            <Card key={alarm.id} tint={semantic.danger}>
              <Txt weight="semibold" color={color.card}>
                {dayLabel(lang, localTime(alarm.createdAt), dateKey())} ·{' '}
                {timeOf(localTime(alarm.createdAt))}
              </Txt>
              <Txt variant="body" color={color.card} style={{ marginTop: space(2) }}>
                {alarm.symptoms
                  .map((id) => {
                    const symptom = symptomById(id);
                    return symptom ? (lang === 'ru' ? symptom.ru : symptom.uz) : id;
                  })
                  .join(', ')}
              </Txt>
            </Card>
          ))}
        </View>
      ) : null}

      {/* Неделя приёма родителя — те же кружки, что он видит у себя. */}
      <DoseHistory
        today={dateKey()}
        days={groupDoseDays(
          view.doses.map((dose) => ({
            id: String(dose.localId),
            plannedAt: localTime(dose.plannedAt),
            name: dose.name,
            dosage: dose.dosage,
            status: dose.status,
          })),
          7,
          dateKey(),
        )}
      />

      <ParentMedicines view={view} />

      <Card tint={color.app}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
          <Icon name="shield" size={22} color={color.inkSoft} />
          <Txt variant="caption" color={color.inkSoft} style={{ flex: 1 }}>
            {t('documentsStayOnPhone')}
          </Txt>
        </View>
      </Card>
    </Screen>
  );
}

function OwnHistory() {
  const { t, lang } = useT();
  const { prefs } = usePrefs();

  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [diagnoses, setDiagnoses] = useState<ConditionRow[]>([]);
  const [allergies, setAllergies] = useState<ConditionRow[]>([]);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [week, setWeek] = useState<HistoryDay[]>([]);
  const [today, setToday] = useState(() => dateKey());
  const [draft, setDraft] = useState<{ kind: ConditionKind; value: string } | null>(null);

  const { missedAfterMinutes } = prefs;
  const reload = useCallback(async () => {
    // Просроченное — в «пропущено» до чтения, как на главном экране: иначе
    // утренний приём стоял бы здесь вечером как «ожидается».
    await markOverdueAsMissed(missedAfterMinutes).catch((error) =>
      console.warn('[esla] пропущенные приёмы не пересчитаны', error),
    );
    const [docs, diag, allerg, checks, days] = await Promise.all([
      listDocuments(),
      listConditions('diagnosis'),
      listConditions('allergy'),
      // С запасом: отчёт собирается по дням, а в день бывает несколько опросов.
      listCheckins(60),
      doseDays(7),
    ]);
    setDocuments(docs);
    setDiagnoses(diag);
    setAllergies(allerg);
    setCheckins(checks);
    setWeek(
      days.map((day) => ({
        date: day.date,
        doses: day.doses.map((dose) => ({
          id: String(dose.id),
          plannedAt: dose.planned_at,
          name: dose.name,
          dosage: dose.dosage,
          status: dose.status,
          actedAt: dose.acted_at,
        })),
      })),
    );
    setToday(dateKey());
  }, [missedAfterMinutes]);

  useFocusEffect(
    useCallback(() => {
      reload().catch((error) => console.warn('[esla] не удалось загрузить историю', error));
    }, [reload]),
  );

  const age = prefs.birthYear ? new Date().getFullYear() - prefs.birthYear : null;
  // Отчёт — за ту же неделю, что и история приёма над ним.
  const firstDay = week[0]?.date ?? today;
  const reports = buildDailyReports(
    checkins.filter((checkin) => checkin.created_at.slice(0, 10) >= firstDay),
    week,
    lang,
  );

  return (
    <Screen>
      <SectionTitle title={t('historyTitle')} />

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              backgroundColor: color.peach,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Txt variant="subtitle" weight="display">
              {initials(prefs.patientName)}
            </Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyLarge" weight="bold">
              {prefs.patientName || t('notSet')}
            </Txt>
            {age != null ? (
              <Txt variant="caption" color={color.inkSoft}>
                {t('years', { n: age })}
              </Txt>
            ) : null}
          </View>
        </View>
      </Card>

      <DoseHistory days={week} today={today} />

      {reports.length > 0 ? (
        <View style={{ gap: space(2) }}>
          <Caption>{t('dailyReport')}</Caption>
          {reports.map((report) => (
            // День с тревожным симптомом — розовая подложка, а не сплошной
            // красный блок: это история, а не тревога прямо сейчас.
            <Card key={report.date} tint={report.alarm ? color.blushSoft : color.card}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: space(2),
                }}
              >
                <Txt variant="bodyLarge" weight="bold" style={{ flex: 1 }}>
                  {dayLabel(lang, report.date, today)}
                </Txt>
                {report.feeling ? (
                  <View
                    style={{
                      paddingHorizontal: space(3),
                      paddingVertical: space(1),
                      borderRadius: radius.pill,
                      backgroundColor:
                        report.feeling === 'good'
                          ? color.sageSoft
                          : report.feeling === 'ok'
                            ? color.lilacSoft
                            : color.roseDeep,
                    }}
                  >
                    <Txt
                      variant="caption"
                      weight="semibold"
                      color={
                        report.feeling === 'good'
                          ? color.sageDeep
                          : report.feeling === 'ok'
                            ? color.ink
                            : color.card
                      }
                    >
                      {report.feeling === 'good'
                        ? t('feelingGood')
                        : report.feeling === 'ok'
                          ? t('feelingOk')
                          : t('feelingBad')}
                    </Txt>
                  </View>
                ) : null}
              </View>

              {report.complaints.map((item) => (
                <View
                  key={`${item.time}-${item.text}`}
                  style={{ flexDirection: 'row', gap: space(3), marginTop: space(3) }}
                >
                  <Txt weight="display">{item.time}</Txt>
                  <Txt variant="body" style={{ flex: 1 }}>
                    {item.text}
                  </Txt>
                </View>
              ))}
              {report.complaints.length === 0 && report.feeling ? (
                <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
                  {t('reportNoComplaints')}
                </Txt>
              ) : null}
              {report.feeling === null ? (
                <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
                  {t('reportNoCheckin')}
                </Txt>
              ) : null}

              {report.dosesTotal > 0 ? (
                <Txt variant="caption" weight="semibold" color={color.inkSoft} style={{ marginTop: space(3) }}>
                  {t('reportDoses', { taken: report.dosesTaken, total: report.dosesTotal })}
                </Txt>
              ) : null}
            </Card>
          ))}
        </View>
      ) : null}

      <ConditionBlock
        title={t('diagnoses')}
        addLabel={t('addDiagnosis')}
        items={diagnoses}
        tint={color.skySoft}
        onAdd={() => setDraft({ kind: 'diagnosis', value: '' })}
        onRemove={(id) => void remove(id)}
        emptyLabel={t('notSet')}
      />

      <ConditionBlock
        title={t('allergies')}
        addLabel={t('addAllergy')}
        items={allergies}
        tint={color.blushSoft}
        onAdd={() => setDraft({ kind: 'allergy', value: '' })}
        onRemove={(id) => void remove(id)}
        emptyLabel={t('noAllergies')}
      />

      {draft ? (
        <Card tint={color.app}>
          <Input
            label={draft.kind === 'allergy' ? t('addAllergy') : t('addDiagnosis')}
            value={draft.value}
            onChangeText={(value) => setDraft({ ...draft, value })}
            autoFocus
          />
          <Gap size={3} />
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button label={t('cancel')} variant="soft" onPress={() => setDraft(null)} style={{ flex: 1 }} />
            <Button
              label={t('save')}
              onPress={() => void saveCondition()}
              disabled={draft.value.trim().length < 2}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      ) : null}

      <View style={{ gap: space(2) }}>
        <Caption>{t('analysesAndReports')}</Caption>
        {documents.length === 0 ? (
          <Txt variant="body" color={color.inkSoft}>
            {t('noDocuments')}
          </Txt>
        ) : (
          documents.map((doc) => (
            <Card key={doc.id} padded={false} style={{ padding: space(4) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: radius.sm,
                    backgroundColor: color.skySoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name={doc.mime?.startsWith('image/') ? 'camera' : 'file'} size={20} color={color.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt weight="semibold" numberOfLines={2}>
                    {doc.title}
                  </Txt>
                  <Txt variant="caption" color={color.inkSoft}>
                    {doc.taken_on ?? doc.created_at.slice(0, 10)}
                  </Txt>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('delete')}
                  hitSlop={12}
                  onPress={() => void removeDocument(doc.id)}
                  style={{ padding: space(2) }}
                >
                  <Icon name="x" size={20} color={color.inkSoft} />
                </Pressable>
              </View>
            </Card>
          ))
        )}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <Pill label={t('docFromCamera')} icon="camera" onPress={() => void pickFromCamera()} outline />
          <Pill label={t('docFromGallery')} icon="file" onPress={() => void pickFromGallery()} outline />
          <Pill label={t('docFromFiles')} icon="plus" onPress={() => void pickFromFiles()} outline />
        </View>
      </View>

      <Card tint={color.blushSoft}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <Icon name="stethoscope" size={26} color={color.rose} />
          <Txt variant="bodyLarge" weight="display" style={{ flex: 1 }}>
            {t('emergencyTitle')}
          </Txt>
        </View>
        <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
          {t('emergencyNote')}
        </Txt>
        <Gap size={4} />
        <Button
          label={t('showCard')}
          icon="stethoscope"
          onPress={() => router.push('/medical-card')}
          large
        />
      </Card>
    </Screen>
  );

  function initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '—';
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
  }

  async function saveCondition() {
    if (!draft) return;
    await addCondition(draft.kind, draft.value);
    setDraft(null);
    await reload();
  }

  async function remove(id: number) {
    await deleteCondition(id);
    await reload();
  }

  async function removeDocument(id: number) {
    // Файл остаётся на телефоне: удаляем только ссылку из истории.
    await deleteDocument(id);
    await reload();
  }

  async function pickFromCamera() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    await storeAsset(result, 'analysis');
  }

  async function pickFromGallery() {
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.7 });
    await storeAsset(result, 'report');
  }

  async function storeAsset(result: ImagePicker.ImagePickerResult, kind: DocKind) {
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    await addDocument({
      // Имя по дате: спрашивать название у пожилого человека на этом шаге
      // лишнее, переименовать можно позже.
      title: `${t('analysesAndReports')} ${dateKey()}`,
      kind,
      uri: asset.uri,
      mime: asset.mimeType ?? 'image/jpeg',
    });
    await reload();
  }

  async function pickFromFiles() {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    await addDocument({
      title: asset.name,
      kind: 'other',
      uri: asset.uri,
      mime: asset.mimeType ?? null,
    });
    await reload();
  }

}

/** Блок диагнозов или аллергий: чипы со возможностью удалить. */
function ConditionBlock({
  title,
  addLabel,
  items,
  tint,
  emptyLabel,
  onAdd,
  onRemove,
}: {
  title: string;
  addLabel: string;
  items: ConditionRow[];
  tint: string;
  emptyLabel: string;
  onAdd: () => void;
  onRemove: (id: number) => void;
}) {
  return (
    <View style={{ gap: space(2) }}>
      <Caption>{title}</Caption>
      {items.length === 0 ? (
        <Txt variant="body" color={color.inkSoft}>
          {emptyLabel}
        </Txt>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onLongPress={() => onRemove(item.id)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space(2),
              paddingHorizontal: space(4),
              minHeight: 48,
              borderRadius: radius.pill,
              backgroundColor: tint,
            }}
          >
            <Txt weight="semibold">{item.label}</Txt>
          </Pressable>
        ))}
        <Pill label={`+ ${addLabel}`} onPress={onAdd} tint={color.card} />
      </View>
    </View>
  );
}
