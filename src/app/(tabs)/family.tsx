import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';

import { CheckNow } from '@/components/CheckNow';
import { PlaceCard } from '@/components/LocationCard';
import { Appear } from '@/components/motion/Appear';
import { BigValue } from '@/components/ui/BigValue';
import { ECGLine } from '@/components/motion/ECGLine';
import { Button, Gap, IconButton, Pill } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import { symptomById } from '@/data/symptoms';
import { getAllPhones, setPhone } from '@/features/cloud/contacts';
import type { CloudError } from '@/features/cloud/sync';
import { useFamily, type PatientView } from '@/hooks/useFamily';
import { usePlaceName } from '@/hooks/usePlaceName';
import { usePush } from '@/hooks/usePush';
import { useT } from '@/i18n';
import { localTime, minutesBetween, timeOf } from '@/lib/date';
import { formatCount, useAgo, useDuration, useNow } from '@/lib/format';
import { overallStatus } from '@/lib/patientStatus';
import { usePrefs } from '@/store/prefs';
import { color, radius, semantic, space } from '@/theme/tokens';

/**
 * «Holat» — главный экран того, кто следит за родителями.
 *
 * Порядок блоков повторяет макет проекта и отвечает на вопросы в том
 * порядке, в каком их задаёт человек, открывший приложение: всё ли в
 * порядке (тревога), как он себя чувствует (пульс, сон, шаги), принял ли
 * лекарства (чипы за день).
 *
 * Тревога стоит первой и занимает всю ширину: ради неё приложение и
 * открывают, и искать её глазами человек не должен.
 */
export default function FamilyScreen() {
  const { t } = useT();
  const family = useFamily();
  // Этот телефон — получатель тревог о родителях, поэтому регистрируем его
  // здесь: экран «Holat» открывает именно тот, кто следит.
  const push = usePush();
  const { prefs } = usePrefs();
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  /**
   * Как назвать себя в запросе. Это имя пациент увидит у себя рядом с
   * «Ruxsat beraman» и по нему решит, тот ли это человек. Без имени
   * согласие перестаёт быть адресным: «кто-то хочет вас видеть».
   */
  const [observerName, setObserverName] = useState(prefs.patientName);
  /**
   * Причина, а не булево: claimInvite различает «такого кода нет» и «не
   * дошли до базы». Пока всё печаталось как «код неверный или просрочен»,
   * виноват оказывался код, а у родителя просили новый.
   */
  const [codeError, setCodeError] = useState<CloudError | null>(null);
  const [phones, setPhones] = useState<Record<string, string>>({});
  // Разрыв подтверждается удалённой строкой, а не нажатием: PostgREST не
  // считает «ничего не удалилось» ошибкой. Неудача — у конкретного
  // родителя: общий флаг печатал «не удалось» под всеми карточками сразу,
  // в том числе под родителем, которого никто не трогал.
  const [unlinkFailedId, setUnlinkFailedId] = useState<string | null>(null);
  // Одна отмена за раз: второе нажатие, пока идёт первое, находило пустоту и
  // рапортовало неудачу о том, что как раз получилось.
  const [unlinking, setUnlinking] = useState<string | null>(null);

  function unlink(patientId: string) {
    if (unlinking) return;
    setUnlinking(patientId);
    setUnlinkFailedId(null);
    family
      .removePatient(patientId)
      .then((ok) => setUnlinkFailedId(ok ? null : patientId))
      .catch(() => setUnlinkFailedId(patientId))
      .finally(() => setUnlinking(null));
  }

  useFocusEffect(
    useCallback(() => {
      getAllPhones().then(setPhones).catch(() => {});
    }, []),
  );

  const view: PatientView | null = family.selected;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <Txt variant="title" weight="display" style={{ flex: 1 }}>
          {t('familyTitle')}
        </Txt>
        <Pill label={`+ ${t('addRelative')}`} onPress={() => setAdding((v) => !v)} tint={color.card} />
        {/* Настройки — с главного экрана наблюдателя: раньше до них можно
            было дойти только через вкладку лекарств, и наблюдатель не мог
            найти ни язык, ни размер текста, ни смену роли. */}
        <IconButton name="settings" label={t('settings')} onPress={() => router.push('/settings')} />
      </View>

      {/* Показываем только то, что человек может исправить: запрет
          уведомлений. Работающий push молчит — на экране про здоровье
          родителей нет места отчётам об исправности. */}
      {push.state === 'denied' ? (
        <Card tint={color.blushSoft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Icon name="bell" size={22} color={color.rose} />
            <Txt weight="semibold" style={{ flex: 1 }}>
              {t('pushDenied')}
            </Txt>
          </View>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('pushDeniedHint')}
          </Txt>
          <Gap size={3} />
          <Button label={t('pushRetry')} variant="soft" onPress={push.retry} />
        </Card>
      ) : null}

      {family.views.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            {family.views.map((item) => (
              <PatientChip
                key={item.patient.id}
                name={item.patient.name ?? t('roleRelative')}
                selected={item.patient.id === view?.patient.id}
                alarm={item.unseenAlarm !== null || item.missedToday.length > 0}
                onPress={() => family.select(item.patient.id)}
              />
            ))}
          </View>
        </ScrollView>
      ) : null}

      {/* «Связь не настроена», «не смогли узнать» и «проверяем» — разные
          ответы на вопрос, с которым человек открыл этот экран. Пустота
          годится только для настоящего нуля, иначе неудача выглядит как
          спокойствие. Цвет спокойный: мы не знаем новостей, а не получили
          плохие. */}
      {!family.configured ? (
        <Card tint={color.app}>
          <Txt weight="semibold">{t('cloudOff')}</Txt>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('cloudOffHint')}
          </Txt>
        </Card>
      ) : family.error === 'lost' ? (
        // Повтор не поможет — путь один: код заново. Форма кода ниже.
        <Card tint={color.app}>
          <Txt weight="semibold">{t('familyLost')}</Txt>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('familyLostHint')}
          </Txt>
        </Card>
      ) : family.error || view?.unknown ? (
        <Card tint={color.app}>
          <Txt weight="semibold">{t('statusUnknown')}</Txt>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('statusUnknownHint')}
          </Txt>
          <Gap size={3} />
          <Button
            label={t('retry')}
            variant="soft"
            busy={family.loading}
            onPress={() => void family.reload()}
          />
        </Card>
      ) : family.loading && family.views.length === 0 ? (
        <Card tint={color.app}>
          <Txt variant="caption" color={color.inkSoft}>
            {t('statusChecking')}
          </Txt>
        </Card>
      ) : null}

      {/* Запрос отправлен, пациент ещё не ответил. Говорим «ждём», а не
          показываем пустые показатели: пустота читалась бы как «у родителя
          всё тихо», хотя мы о нём не знаем ничего — и знать не должны, пока
          он не разрешил. */}
      {family.pending.map((patient) => (
        <Card key={patient.id} tint={color.app}>
          <Txt weight="semibold">{t('claimPending')}</Txt>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('claimPendingHint')}
          </Txt>
          <Gap size={3} />
          <Button
            label={t('claimCancel')}
            variant="ghost"
            busy={unlinking === patient.id}
            disabled={unlinking !== null}
            onPress={() => unlink(patient.id)}
          />
          {unlinkFailedId === patient.id ? (
            <Txt variant="caption" weight="semibold" color={color.roseText} align="center">
              {t('unlinkFailed')}
            </Txt>
          ) : null}
        </Card>
      ))}

      {/* Код просим только при настоящем нуле: связь есть, чтение прошло,
          родителей нет и запросов нет. После осечки сети эта карточка
          отправляла уже привязанного ребёнка выпрашивать у родителя новый код. */}
      {adding ||
      (family.configured &&
        (!family.error || family.error === 'lost') &&
        !family.loading &&
        family.views.length === 0 &&
        family.pending.length === 0) ? (
        <Card tint={color.app}>
          <Input
            label={t('welcomeName')}
            value={observerName}
            onChangeText={setObserverName}
            placeholder="Dilnoza"
            autoCapitalize="words"
          />
          <Txt
            variant="caption"
            color={color.inkSoft}
            style={{ marginTop: space(1), marginBottom: space(3) }}
          >
            {t('claimNameHint')}
          </Txt>
          <Input
            label={t('enterCodeTitle')}
            value={code}
            onChangeText={(value) => {
              setCode(value.toUpperCase().replace(/\s/g, ''));
              setCodeError(null);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            placeholder="ABC123"
            style={{ letterSpacing: 4 }}
          />
          {codeError ? (
            <>
              <Txt
                variant="caption"
                weight="semibold"
                color={color.roseText}
                style={{ marginTop: space(2) }}
              >
                {t(codeError === 'invite-not-found' ? 'codeWrong' : 'codeNotChecked')}
              </Txt>
              {codeError !== 'invite-not-found' ? (
                <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
                  {t(codeError === 'not-configured' ? 'cloudOffHint' : 'codeNotCheckedHint')}
                </Txt>
              ) : null}
            </>
          ) : null}
          {family.views.length === 0 && !adding ? (
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
              {t('familyEmptyHint')}
            </Txt>
          ) : null}
          <Gap size={3} />
          <Button
            label={t('addRelative')}
            icon="plus"
            onPress={async () => {
              const result = await family.addPatient(code, observerName.trim());
              if (result.ok) {
                setCode('');
                setAdding(false);
                // Код мог завести новую облачную личность, а вкладка при этом
                // не теряла фокус — сама регистрация push сюда бы не дошла, и
                // телефон остался бы без тревог по только что созданной связи.
                push.retry();
              } else {
                setCodeError(result.error);
              }
            }}
            disabled={code.length < 6 || observerName.trim().length === 0}
            busy={family.busy}
            large
          />
        </Card>
      ) : null}

      {view ? (
        <Appear index={1}>
          <PatientStatus
            view={view}
            phone={phones[view.patient.id] ?? null}
            onSavePhone={async (value) => {
              await setPhone(view.patient.id, value);
              setPhones(await getAllPhones());
            }}
            onSeen={family.markSeen}
            onReload={family.reload}
            unlinkFailed={unlinkFailedId === view.patient.id}
            unlinkBusy={unlinking === view.patient.id}
            unlinkLocked={unlinking !== null}
            onRemove={() =>
              Alert.alert(
                t('unlinkConfirm', { name: view.patient.name ?? t('roleRelative') }),
                undefined,
                [
                  { text: t('cancel'), style: 'cancel' },
                  {
                    text: t('unlink'),
                    style: 'destructive',
                    onPress: () => unlink(view.patient.id),
                  },
                ],
              )
            }
          />
        </Appear>
      ) : null}
    </Screen>
  );
}

/** Кружок с инициалами и имя — переключение между родителями. */
function PatientChip({
  name,
  selected,
  alarm,
  onPress,
}: {
  name: string;
  selected: boolean;
  alarm: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space(2),
        paddingLeft: space(1),
        paddingRight: space(4),
        paddingVertical: space(1),
        borderRadius: radius.pill,
        backgroundColor: selected ? color.ink : color.card,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: alarm ? color.rose : color.peach,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Txt variant="caption" weight="display" color={alarm ? color.card : color.ink}>
          {initials(name)}
        </Txt>
      </View>
      <Txt weight="semibold" color={selected ? color.card : color.ink}>
        {name}
      </Txt>
    </Pressable>
  );
}

function PatientStatus({
  view,
  phone,
  onSavePhone,
  onSeen,
  onReload,
  onRemove,
  unlinkFailed,
  unlinkBusy,
  unlinkLocked,
}: {
  view: PatientView;
  phone: string | null;
  onSavePhone: (value: string) => Promise<void>;
  /** Отмечает тревогу увиденной и отвечает, подтвердила ли это база. */
  onSeen: (alarmId: number) => Promise<boolean>;
  /** Перечитать данные пациента — после ответа на «проверить сейчас». */
  onReload: () => void;
  onRemove: () => void;
  unlinkFailed: boolean;
  /** Отвязка этого родителя идёт прямо сейчас. */
  unlinkBusy: boolean;
  /**
   * Идёт другая отвязка. Кнопка недоступна, а не молчит: подтверждённое в
   * диалоге «отвязать» не должно тихо пропадать.
   */
  unlinkLocked: boolean;
}) {
  const { t, lang } = useT();
  const ago = useAgo();
  // Часы — состоянием, а не чтением при отрисовке: иначе «прошло N минут»
  // застывало бы вместе с остальными подписями времени (см. useNow).
  const now = useNow();
  const duration = useDuration();
  const [editingPhone, setEditingPhone] = useState(false);
  const [draft, setDraft] = useState('');

  const name = view.patient.name ?? t('roleRelative');
  const missed = view.missedToday[0];
  const alarm = view.unseenAlarm;
  const { oxygen, stress, location: place } = view.readings;
  // Фоновая точка приходит без названия — спрашиваем его здесь (usePlaceName).
  const placeName = usePlaceName(place);
  const overall = overallStatus({
    unknown: view.unknown,
    hasAlarm: alarm !== null,
    recentAlarm: view.recentAlarm !== null,
    missedToday: view.missedToday.length,
    silent: view.silent,
    totalToday: view.todayDoses.length,
    takenToday: view.takenToday,
    hasReadings:
      view.vitals?.heartRate != null ||
      view.vitals?.steps != null ||
      view.vitals?.sleepMinutes != null ||
      oxygen !== null,
  });
  const nextDose = view.todayDoses.find((dose) => dose.status === 'planned');
  const seenAgo = view.patient.lastSeenAt ? ago(localTime(view.patient.lastSeenAt)) : null;

  return (
    // Свой контейнер с отступами, а не фрагмент. Снаружи эти карточки обёрнуты
    // в Appear — обычный View без промежутков, — и отступ экрана до них не
    // доходил: карточки стояли вплотную, скругление упиралось в скругление, и
    // панели читались как налезающие друг на друга. Шаг тот же, что у Screen.
    <View style={{ gap: space(4) }}>
      {/* Тревожный симптом важнее пропущенной дозы — показываем его первым. */}
      {alarm ? (
        <AlertCard
          title={t('alarmFromPatient', { name })}
          detail={alarm.symptoms
            .map((id) => {
              const symptom = symptomById(id);
              return symptom ? (lang === 'ru' ? symptom.ru : symptom.uz) : id;
            })
            .join(', ')}
          phone={phone}
          onAddPhone={() => setEditingPhone(true)}
          onSeen={() => onSeen(alarm.id)}
        />
      ) : missed ? (
        <AlertCard
          title={t('missedDoseAlert', { name, time: timeOf(localTime(missed.plannedAt)) })}
          // Часами, а не «776 минут прошло»: такое число никто не делит в уме.
          detail={`${missed.name}${missed.dosage ? ` ${missed.dosage}` : ''} · ${t('timePassed', {
            time: duration(Math.max(1, minutesBetween(localTime(missed.plannedAt), now))),
          })}`}
          phone={phone}
          onAddPhone={() => setEditingPhone(true)}
        />
      ) : overall === 'recent' && view.recentAlarm ? (
        // Тревогу уже кто-то увидел, но зелёное «всё спокойно» через минуту
        // после жалобы на боль в груди было бы неправдой. Говорим, что
        // жалоба была и когда, и оставляем звонок под рукой.
        <Card tint={color.peachSoft}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
            <Icon name="bell" size={24} color={color.ink} strokeWidth={2.2} />
            <Txt variant="bodyLarge" weight="bold" style={{ flex: 1 }}>
              {t('alarmRecent', { name })}
            </Txt>
          </View>
          <Txt variant="body" style={{ marginTop: space(2) }}>
            {view.recentAlarm.symptoms
              .map((id) => {
                const symptom = symptomById(id);
                return symptom ? (lang === 'ru' ? symptom.ru : symptom.uz) : id;
              })
              .join(', ')}
          </Txt>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
            {ago(localTime(view.recentAlarm.createdAt))} · {t('alarmRecentSeen')}
          </Txt>
          <Gap size={3} />
          <Button
            label={t('callNow')}
            icon="call"
            variant="soft"
            onPress={() => (phone ? void Linking.openURL(`tel:${phone}`) : setEditingPhone(true))}
          />
        </Card>
      ) : overall === 'silent' ? (
        // Сутки тишины — не «всё спокойно»: вчерашние отметки ничего не
        // говорят о сегодня. Цвет не красный: мы не получили плохих
        // новостей, мы не получили никаких.
        <Card tint={color.peachSoft} raised>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
            <Icon name="bell" size={24} color={color.ink} strokeWidth={2.2} />
            <Txt variant="bodyLarge" weight="bold" style={{ flex: 1 }}>
              {t('statusSilent')}
            </Txt>
          </View>
          <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {seenAgo ? t('lastSeen', { ago: seenAgo }) : t('neverSeen')}. {t('statusSilentHint')}
          </Txt>
          <Gap size={3} />
          <Button
            label={t('callNow')}
            icon="call"
            onPress={() => (phone ? void Linking.openURL(`tel:${phone}`) : setEditingPhone(true))}
          />
        </Card>
      ) : overall === 'ok' || overall === 'waiting' ? (
        // Главный ответ экрана, когда отвечать «всё хорошо»: раньше в этом
        // случае наверху не было ничего, и спокойствие приходилось
        // вычитывать из плиток.
        <Card tint={color.sageSoft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: color.card,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="check" size={22} color={color.sageDeep} strokeWidth={2.6} />
            </View>
            <Txt variant="subtitle" weight="display" style={{ flex: 1 }}>
              {t('statusOk')}
            </Txt>
          </View>
          <Txt variant="body" style={{ marginTop: space(3) }}>
            {view.todayDoses.length > 0
              ? t('statusOkDetail', { taken: view.takenToday, total: view.todayDoses.length })
              : t('statusNoDosesToday')}
            {nextDose ? `. ${t('statusNextDose', { time: timeOf(localTime(nextDose.plannedAt)) })}` : ''}
          </Txt>
          {seenAgo ? (
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
              {t('lastSeen', { ago: seenAgo })}
            </Txt>
          ) : null}
        </Card>
      ) : null}

      {editingPhone && !phone ? (
        <Card tint={color.app}>
          <Input
            label={t('patientPhone')}
            value={draft}
            onChangeText={setDraft}
            keyboardType="phone-pad"
            placeholder="+998 __ ___ __ __"
            autoFocus
          />
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('patientPhoneHint')}
          </Txt>
          <Gap size={3} />
          <Button
            label={t('savePhone')}
            onPress={async () => {
              await onSavePhone(draft);
              setEditingPhone(false);
            }}
            disabled={draft.trim().length < 5}
          />
        </Card>
      ) : null}

      {/* Не дозвонился — можно спросить сам телефон: он ответит свежим
          состоянием и местом или промолчит, и это тоже ответ. */}
      <CheckNow key={view.patient.id} patientId={view.patient.id} onFresh={onReload} />

      {/* Пульс с кардиограммой — главный показатель на экране. */}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <Icon name="heart" size={20} color={color.rose} filled />
            <Txt weight="semibold" color={color.inkSoft}>
              {t('heartRate')}
            </Txt>
          </View>
          <BigValue
            value={view.vitals?.heartRate ? String(Math.round(view.vitals.heartRate)) : '—'}
            unit={t('bpm')}
          />
        </View>
        <Gap size={2} />
        {/* Бегущая кардиограмма — только когда пульс есть: над прочерком
            она выглядела как живое измерение, которого нет. */}
        {view.vitals?.heartRate ? <ECGLine /> : null}
        <Txt variant="caption" color={color.inkSoft}>
          {view.vitals?.heartRateAt
            ? ago(localTime(view.vitals.heartRateAt))
            : t('healthConnectNoData')}
        </Txt>
      </Card>

      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Tile
          icon="moon"
          label={t('sleep')}
          value={view.vitals?.sleepMinutes ? duration(view.vitals.sleepMinutes) : '—'}
          note={view.vitals?.sleepAt ? ago(localTime(view.vitals.sleepAt)) : undefined}
        />
        <Tile
          icon="activity"
          label={t('steps')}
          value={view.vitals?.steps ? formatCount(view.vitals.steps) : '—'}
          note={view.vitals?.stepsAt ? ago(localTime(view.vitals.stepsAt)) : undefined}
        />
      </View>

      {/* Кислород и напряжение — только когда они есть. Прочерки здесь
          были бы неправдой: дешёвый браслет их не меряет вовсе, а родитель
          мог их и не разрешать — «нет данных» читалось бы как сбой.
          Цвета обычные при любом уровне: это оценка, а не тревога.
          Каждая плитка — своей строкой во всю ширину: в половине строки
          слово «Повышенное» не помещалось и рвалось посреди слова, а при
          крупном тексте так же рвалось и «Oʻrtacha». */}
      {oxygen || stress ? (
        <View style={{ gap: space(2) }}>
          {oxygen ? (
            <Tile
              wide
              icon="drop"
              label={t('oxygen')}
              value={`${Math.round(oxygen.value)} %`}
              note={ago(localTime(oxygen.at))}
            />
          ) : null}
          {stress ? (
            <Tile
              wide
              icon="watch"
              label={t('stress')}
              value={t(STRESS_LABEL[stress.level])}
              note={ago(localTime(stress.at))}
            />
          ) : null}
          {stress ? (
            <Txt variant="caption" color={color.inkSoft}>
              {t('stressNote')}
            </Txt>
          ) : null}
        </View>
      ) : null}

      {/* Места нет — не показываем ничего: родитель мог его не включать, и
          пустая карточка выглядела бы упрёком или поломкой. */}
      {place ? (
        <PlaceCard
          title={t('locationOfPatient')}
          lat={place.lat}
          lon={place.lon}
          place={placeName}
          accuracyM={place.accuracyM}
          measuredAt={localTime(place.at)}
          hint={t('locationNotLive')}
        />
      ) : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt weight="semibold">{t('todayMedsProgress')}</Txt>
          <Txt variant="subtitle" weight="displayExtra">
            {view.takenToday} / {view.todayDoses.length}
          </Txt>
        </View>

        {view.todayDoses.length > 0 ? (
          // Строками с названием, а не чипами со временем: «09:00 ✕» не
          // говорило, какое именно лекарство не принято, — а с этого и
          // начинается разговор с родителем.
          <View style={{ gap: space(3), marginTop: space(3) }}>
            {view.todayDoses.map((dose) => (
              <View
                key={dose.localId}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}
              >
                <DoseChip time={timeOf(localTime(dose.plannedAt))} status={dose.status} />
                <Txt weight="semibold" numberOfLines={2} style={{ flex: 1 }}>
                  {dose.name}
                  {dose.dosage ? ` ${dose.dosage}` : ''}
                </Txt>
              </View>
            ))}
          </View>
        ) : (
          // Про родителя, которого мы не спросили, утверждать нечего.
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {view.unknown ? t('dosesUnknownHint') : t('noPatientDataHint')}
          </Txt>
        )}
      </Card>

      <Txt variant="caption" color={color.inkSoft} align="center">
        {view.patient.lastSeenAt
          ? t('lastSeen', { ago: ago(localTime(view.patient.lastSeenAt)) })
          : t('neverSeen')}
      </Txt>

      <Button
        label={t('unlink')}
        variant="ghost"
        onPress={onRemove}
        busy={unlinkBusy}
        disabled={unlinkLocked}
      />
      {unlinkFailed ? (
        <Txt variant="caption" weight="semibold" color={color.roseText} align="center">
          {t('unlinkFailed')}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * Карточка тревоги: одно крупное сообщение и действия, которые доходят.
 *
 * Кнопки «Напомнить снова» здесь нет намеренно. Телефон родителя не
 * зарегистрирован получателем push — это делает только родственник, — и
 * канала от ребёнка к родителю в проекте не существует: кнопка не
 * отправляла ничего, а подпись менялась на «Напоминание отправлено».
 * Цена была худшей из возможных на этом экране: поверив подписи, ребёнок
 * откладывает звонок, которого ждут. Остаётся «Позвонить» — третья
 * ступень лестницы реагирования, где решение принимает человек.
 */
function AlertCard({
  title,
  detail,
  phone,
  onAddPhone,
  onSeen,
}: {
  title: string;
  detail: string;
  phone: string | null;
  onAddPhone: () => void;
  /** Нечего отмечать (неотмеченный приём) — кнопки нет. */
  onSeen?: () => Promise<boolean>;
}) {
  const { t } = useT();
  // Три состояния, а не «нажали / не нажали»: подпись ставится только
  // после подтверждения базы.
  const [seen, setSeen] = useState<'idle' | 'saving' | 'failed'>('idle');
  return (
    <Card tint={semantic.danger} raised>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
        <Icon name="bell" size={24} color={color.card} strokeWidth={2.4} />
        <Txt variant="bodyLarge" weight="bold" color={color.card} style={{ flex: 1 }}>
          {title}
        </Txt>
      </View>
      <Txt variant="caption" color={color.card} style={{ marginTop: space(2), opacity: 0.92 }}>
        {detail}
      </Txt>

      {/*
        Действия друг под другом, а не в строку. В строке «Qoʻngʻiroq qilish»
        не помещалось и ломалось на две строки впритык к краям кнопки: текст
        занимал 142 точки из 149, значок трубки повисал отдельно, и кнопка
        читалась как сломанная. Размер шрифта в приложении человек поднимает
        до «Eng katta» — в строке на два действия ломалось бы ещё сильнее.
        Звонок идёт первым: на этой карточке он и есть главное действие.
      */}
      <View style={{ gap: space(2), marginTop: space(4) }}>
        <Button
          label={t('callNow')}
          icon="call"
          variant="soft"
          onPress={() => (phone ? void Linking.openURL(`tel:${phone}`) : onAddPhone())}
        />
        {onSeen ? (
          <Button
            label={t('seen')}
            // Не ghost: тот красит текст чернилами для светлого фона, и на
            // красной карточке «Koʻrdim» было почти не видно.
            variant="ghostOnDark"
            busy={seen === 'saving'}
            onPress={() => {
              setSeen('saving');
              onSeen()
                // Провал нельзя проглотить: второй ребёнок решит, что
                // первый уже разобрался, и никто не позвонит.
                .then((ok) => setSeen(ok ? 'idle' : 'failed'))
                .catch(() => setSeen('failed'));
            }}
          />
        ) : null}
      </View>
      {seen === 'failed' ? (
        <Txt variant="caption" weight="semibold" color={color.card} style={{ marginTop: space(3) }}>
          {t('seenFailed')}
        </Txt>
      ) : null}
    </Card>
  );
}

/** Чип приёма: время и знак — принято, пропущено или ещё впереди. */
function DoseChip({ time, status }: { time: string; status: string }) {
  const look =
    status === 'taken'
      ? { bg: color.sageSoft, fg: color.sageDeep, icon: 'check' as IconName }
      : status === 'missed'
        ? { bg: color.rose, fg: color.card, icon: 'x' as IconName }
        : { bg: color.lilacSoft, fg: color.ink, icon: null };

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space(1),
        paddingHorizontal: space(3),
        paddingVertical: space(2),
        borderRadius: radius.sm,
        backgroundColor: look.bg,
      }}
    >
      {look.icon ? <Icon name={look.icon} size={15} color={look.fg} strokeWidth={3} /> : null}
      <Txt weight="bold" color={look.fg}>
        {time}
      </Txt>
    </View>
  );
}

function Tile({
  icon,
  label,
  value,
  note,
  wide = false,
}: {
  icon: IconName;
  label: string;
  value: string;
  /** Когда измерено: «12 daq oldin». */
  note?: string;
  /** Плитка стоит одна во всю ширину, а не делит строку с соседней. */
  wide?: boolean;
}) {
  return (
    // В строке плитки делят ширину поровну (flex). Одиночной flex не нужен:
    // в колонке он относился бы к высоте.
    <Card style={wide ? undefined : { flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <Icon name={icon} size={18} color={color.inkSoft} />
        {/* flex: длинная подпись («Qondagi kislorod») переносится внутри
            плитки, а не выталкивает её за край экрана. */}
        <Txt variant="caption" color={color.inkSoft} style={{ flex: 1 }}>
          {label}
        </Txt>
      </View>
      <Txt variant="subtitle" weight="displayExtra" style={{ marginTop: space(2) }}>
        {value}
      </Txt>
      {note ? (
        <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
          {note}
        </Txt>
      ) : null}
    </Card>
  );
}

/** Три ступени оценки напряжения — словами, без чисел. */
const STRESS_LABEL = {
  low: 'stressLow',
  medium: 'stressMedium',
  high: 'stressHigh',
} as const;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');
}
