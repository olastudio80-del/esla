import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { BraceletHelp } from '@/components/BraceletHelp';
import { ClinicCard } from '@/components/ClinicCard';
import { ReminderTest } from '@/components/ReminderTest';
import { ObserversCard } from '@/components/Observers';
import { TelegramCard } from '@/components/TelegramCard';
import { ECGLine } from '@/components/motion/ECGLine';
import { Button, Gap, IconButton, Pill } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import { cloudConfigured } from '@/features/cloud/client';
import { refreshInviteCode } from '@/features/cloud/sync';
import { phoneSetupAvailable, phoneStatus } from '@/features/alarm';
import {
  alarmSupported,
  getLastScheduleReport,
  getPermissionGranted,
  pendingDoseSlots,
  rescheduleAll,
  requestPermission,
  syncRepeats,
  type ScheduleReport,
} from '@/features/notifications';
import { useHealth } from '@/hooks/useHealth';
import { useObservers } from '@/hooks/useObservers';
import { usePush } from '@/hooks/usePush';
import { useT } from '@/i18n';
import { localTime, timeOf } from '@/lib/date';
import { setupMissing, setupSteps } from '@/lib/phoneSetup';
import { AI_CONSENT_VERSION, usePrefs, type Lang } from '@/store/prefs';
import { useMotion } from '@/theme/motion';
import { color, space, type MotionLevel, type TextSize } from '@/theme/tokens';

// Узбекский апостроф — ʻ (U+02BB), как во всём словаре uz.ts (107 вхождений).
// Прямая кавычка здесь читается как опечатка в названии языка, причём на том
// самом экране, где человек этот язык и выбирает.
const LANGS: { value: Lang; label: string }[] = [
  { value: 'uz', label: 'Oʻzbekcha' },
  { value: 'ru', label: 'Русский' },
];

/**
 * Как часто «Meni kim koʻradi» переспрашивает базу, пока настройки открыты.
 *
 * Код диктуют по телефону, ссылку пересылают — и запрос приходит, пока
 * человек держит этот экран. Десять секунд: близкий ещё на линии, а сеть
 * старого телефона не занята непрерывно. Без облачной личности опрос идёт
 * без сети вовсе.
 */
const OBSERVERS_POLL_MS = 10_000;

/** Сколько живёт код приглашения в базе (refresh_invite_code). */
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

/** «25.11 14:05» по местному времени: код живёт сутки и переходит через полночь. */
function expiryLabel(iso: string): string {
  const local = localTime(iso);
  return `${local.slice(8, 10)}.${local.slice(5, 7)} ${timeOf(local)}`;
}

export default function SettingsScreen() {
  const { t } = useT();
  const { prefs, set } = usePrefs();
  const aiAllowed = prefs.aiConsent === AI_CONSENT_VERSION;
  const [aiAsking, setAiAsking] = useState(false);
  const bracelet = useHealth();
  const motion = useMotion();
  const push = usePush();
  const observers = useObservers(OBSERVERS_POLL_MS);
  const [notifications, setNotifications] = useState<boolean | null>(null);
  /**
   * Что стоит в системном планировщике и чем закончился последний проход.
   *
   * Раздел «Eslatmalar» — единственное место, где это можно увидеть: проход
   * идёт в фоне, и его отчёт раньше выбрасывался. Разрешение, которое
   * показывалось здесь, ничего не доказывает: оно есть и тогда, когда
   * расписание пусто.
   */
  const [slots, setSlots] = useState<number | null>(null);
  const [schedule, setSchedule] = useState<ScheduleReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  /**
   * Неудача живёт отдельно от кода.
   *
   * Пока null от refreshInviteCode значил и «ещё не нажимали», и «не вышло»,
   * нажатие кнопки выглядело так, будто ничего не произошло. А пациент без
   * кода остаётся для своих детей невидимым: связи нет, получателей нет, и
   * тревоге потом некуда идти.
   */
  const [inviteFailed, setInviteFailed] = useState(false);
  /**
   * Год рождения хранится отдельной строкой, пока его печатают.
   *
   * Если показывать значение прямо из настроек, поле очищается на первой
   * же цифре: год там появляется только когда введены все четыре, а до
   * этого в настройках null — и дописать вторую цифру уже некуда.
   */
  const [birthYearText, setBirthYearText] = useState(
    prefs.birthYear ? String(prefs.birthYear) : '',
  );
  const [inviteBusy, setInviteBusy] = useState(false);

  /**
   * Чтение расписания отдельно от показа.
   *
   * Состояние ставится только в колбэке обещания, а не в теле — иначе
   * открытие экрана запускало бы каскад перерисовок, и линтер на это
   * справедливо ругается. Ту же форму использует и строка про разрешение
   * этажом ниже.
   */
  const readSchedule = useCallback(
    () =>
      pendingDoseSlots().catch((error) => {
        console.warn('[esla] не удалось прочитать расписание напоминаний', error);
        return null;
      }),
    [],
  );

  const showSchedule = useCallback((pending: number | null) => {
    setSlots(pending);
    setSchedule(getLastScheduleReport());
  }, []);

  /** Включить или выключить повторы — и сразу привести планировщик в соответствие. */
  function setRepeat(enabled: boolean) {
    set('repeatReminders', enabled);
    // Значение передаём явно: запись настроек на диск идёт следом за нажатием.
    void syncRepeats({ lang: prefs.lang, enabled }).catch((error) =>
      console.warn('[esla] повторы напоминаний не сверены', error),
    );
  }

  const refreshSchedule = useCallback(
    () => readSchedule().then(showSchedule),
    [readSchedule, showSchedule],
  );

  useEffect(() => {
    getPermissionGranted()
      .then(setNotifications)
      .catch(() => setNotifications(false));
    readSchedule().then(showSchedule);
  }, [readSchedule, showSchedule]);

  const scheduleFailed = (schedule?.failed.length ?? 0) > 0;

  // Сколько шагов настройки телефона не сделано — число у кнопки, ведущей
  // на экран настройки. Читается при открытии: из настроек телефона человек
  // возвращается на тот экран, а не сюда.
  const [setupLeft, setSetupLeft] = useState(0);
  const { phoneSetupDone } = prefs;
  useEffect(() => {
    let alive = true;
    phoneStatus()
      .then((status) => {
        if (alive && status) setSetupLeft(setupMissing(setupSteps(status, phoneSetupDone)));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [phoneSetupDone]);

  /** Будильник во весь экран или обычное уведомление — и сразу переставить расписание. */
  function setAlarmScreen(enabled: boolean) {
    set('alarmScreen', enabled);
    void rescheduleAll(prefs.lang, enabled)
      .then(refreshSchedule)
      .catch((error) => console.warn('[esla] напоминания не переставлены', error));
  }

  const observerList = observers.state?.ok ? observers.state.value : [];
  /**
   * Код использован, если после его выдачи по нему пришёл запрос из
   * приложения. Момент выдачи — срок минус сутки: оба времени тогда из
   * базы, и расхождение часов телефона не обманет. Статус не важен: код
   * гаснет в момент ввода, и после «разрешить» или «отказать» он мёртв так
   * же. Запросы из телеграма идут по другому коду и этот не тратят.
   */
  const inviteUsedNow =
    invite !== null &&
    observerList.some(
      (observer) =>
        observer.kind === 'app' &&
        new Date(observer.requestedAt).getTime() >=
          new Date(invite.expiresAt).getTime() - INVITE_TTL_MS,
    );
  /**
   * Запомненный факт, а не только текущий список: близкий может отменить
   * запрос сам, строка исчезает — а код от этого не оживает. Без памяти
   * мёртвый код снова вставал крупно, и его диктовали второму близкому.
   * Запоминаем при отрисовке, по рецепту React для состояния, зависящего от
   * пришедших данных: в эффекте это лишний проход и предупреждение линтера.
   */
  const [spentCode, setSpentCode] = useState<string | null>(null);
  if (invite && inviteUsedNow && spentCode !== invite.code) setSpentCode(invite.code);
  const inviteUsed = invite !== null && (inviteUsedNow || spentCode === invite.code);
  /**
   * «Meni kim koʻradi» виден пациенту всегда, кроме одного случая: раздел
   * связи убран и смотреть некому — пустой список только напоминал бы о
   * том, чего нет. Есть наблюдатели — виден при любой роли и при убранном
   * разделе: отзыв не должен прятаться ни за переключателем роли, ни за
   * «Yashirish». Не смогли узнать — пациенту говорим об этом словами.
   */
  const showObservers =
    cloudConfigured &&
    observers.state !== null &&
    (observerList.length > 0 ||
      (prefs.role === 'patient' && (!observers.state.ok || !prefs.inviteHidden)));

  const sizes: { value: TextSize; label: string }[] = [
    { value: 'normal', label: t('textSizeNormal') },
    { value: 'large', label: t('textSizeLarge') },
    { value: 'huge', label: t('textSizeHuge') },
    { value: 'max', label: t('textSizeMax') },
  ];

  const levels: { value: MotionLevel; label: string }[] = [
    { value: 'full', label: t('motionFull') },
    { value: 'reduced', label: t('motionReduced') },
    { value: 'off', label: t('motionOff') },
  ];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <IconButton name="left" label={t('back')} onPress={() => router.back()} />
        <Txt variant="title" weight="display" style={{ flex: 1 }}>
          {t('settings')}
        </Txt>
      </View>

      <View style={{ gap: space(2) }}>
        <Caption>{t('language')}</Caption>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          {LANGS.map((item) => (
            <Pill
              key={item.value}
              label={item.label}
              selected={prefs.lang === item.value}
              onPress={() => {
                set('lang', item.value);
                // Текст уведомлений уже стоит в системе на старом языке —
                // пересобираем расписание, иначе напоминания останутся
                // на языке, который человек только что сменил. И сразу
                // перечитываем: иначе карточка ниже показывала бы отчёт
                // прохода, которого больше нет.
                void rescheduleAll(item.value).then(refreshSchedule);
              }}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: space(2) }}>
        <Caption>{t('familyRoleQuestion')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <Pill
            label={t('roleIAmPatient')}
            selected={prefs.role === 'patient'}
            onPress={() => set('role', 'patient')}
            tint={color.blushSoft}
          />
          <Pill
            label={t('roleIAmRelative')}
            selected={prefs.role === 'relative'}
            onPress={() => set('role', 'relative')}
            tint={color.blushSoft}
          />
        </View>
      </View>

      {/*
        Код приглашения нужен только тому, за кем следят — и только если ему
        есть кого позвать. Раздел убирается: близкие есть не у всех, а
        предложение добавить их висело у каждого пациента насовсем. Убранный
        сворачивается в одну строку, чтобы его всегда можно было вернуть:
        внук, поставивший приложение через год, должен его найти.
      */}
      {prefs.role === 'patient' && cloudConfigured && prefs.inviteHidden ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <Caption>{t('inviteSection')}</Caption>
          <Pill label={t('inviteShow')} onPress={() => set('inviteHidden', false)} />
        </View>
      ) : null}

      {prefs.role === 'patient' && cloudConfigured && !prefs.inviteHidden ? (
        <View style={{ gap: space(2) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Caption>{t('inviteSection')}</Caption>
            <Pill label={t('inviteHide')} onPress={() => set('inviteHidden', true)} />
          </View>
          <Card tint={color.blushSoft}>
            <Txt variant="body">{t('shareCodeHint')}</Txt>
            {/* Использованный код больше не показываем крупно: он погас, а
                человек, видя его, продиктовал бы его второму близкому. */}
            {invite && inviteUsed ? (
              <Txt variant="bodyLarge" weight="semibold" style={{ marginTop: space(4) }}>
                {t('inviteUsed')}
              </Txt>
            ) : invite ? (
              <>
                <Txt
                  variant="display"
                  weight="displayExtra"
                  align="center"
                  style={{ marginTop: space(4), letterSpacing: 6 }}
                >
                  {invite.code}
                </Txt>
                <Txt variant="caption" color={color.inkSoft} align="center">
                  {t('codeExpires', { time: expiryLabel(invite.expiresAt) })}
                </Txt>
              </>
            ) : null}
            <Gap size={4} />
            <Button
              label={invite ? t('newCode') : t('inviteCode')}
              icon="share"
              busy={inviteBusy}
              onPress={async () => {
                setInviteBusy(true);
                setInviteFailed(false);
                const result = await refreshInviteCode(prefs.patientName || null);
                if (result.ok) {
                  setInvite({ code: result.code, expiresAt: result.expiresAt });
                } else {
                  setInviteFailed(true);
                }
                setInviteBusy(false);
              }}
            />
            {/* Ошибка строкой под кнопкой, а не Alert: неудача случилась
                здесь, и исправлять её человек будет этой же кнопкой. */}
            {inviteFailed ? (
              <>
                <Txt
                  variant="caption"
                  weight="semibold"
                  color={color.roseText}
                  style={{ marginTop: space(3) }}
                >
                  {t('inviteCodeFailed')}
                </Txt>
                <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
                  {t('inviteCodeFailedHint')}
                </Txt>
              </>
            ) : null}
          </Card>
        </View>
      ) : null}

      {/* Клиника — отдельно от раздела близких и не прячется вместе с ним:
          у человека без семьи клиника может быть, и «Yashirish» про близких
          не должно закрывать ему этот путь. Запрос, созданный кодом,
          появляется сразу под блоком — в «Meni kim koʻradi». */}
      {prefs.role === 'patient' && cloudConfigured ? (
        <ClinicCard observers={observerList} onJoined={() => void observers.reload()} />
      ) : null}

      {cloudConfigured ? (
        <ObserversCard
          state={observers.state}
          onChanged={() => void observers.reload()}
          hidden={!showObservers}
        />
      ) : null}

      <View style={{ gap: space(2) }}>
        <Caption>{t('textSize')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {sizes.map((item) => (
            <Pill
              key={item.value}
              label={item.label}
              selected={prefs.textSize === item.value}
              onPress={() => set('textSize', item.value)}
              tint={color.peachSoft}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: space(2) }}>
        <Caption>{t('boldText')}</Caption>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <Pill
            label={t('boldTextOff')}
            selected={!prefs.boldText}
            onPress={() => set('boldText', false)}
            tint={color.peachSoft}
          />
          <Pill
            label={t('boldTextOn')}
            selected={prefs.boldText}
            onPress={() => set('boldText', true)}
            tint={color.peachSoft}
          />
        </View>
      </View>

      {prefs.role === 'patient' && cloudConfigured ? <TelegramCard /> : null}

      <View style={{ gap: space(2) }}>
        <Caption>{t('motion')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {levels.map((item) => (
            <Pill
              key={item.value}
              label={item.label}
              selected={prefs.motion === item.value}
              onPress={() => set('motion', item.value)}
              tint={color.peachSoft}
            />
          ))}
        </View>
        <Txt variant="caption" color={color.inkSoft}>
          {t('motionHint')}
        </Txt>
        {/* Если движение урезал сам телефон, человек должен понимать, почему
            выбранное «полное» не действует. */}
        {motion.level !== prefs.motion ? (
          <Txt variant="caption" color={color.inkSoft}>
            {t('motionSystemHint')}
          </Txt>
        ) : null}
      </View>

      {/*
        Образец. Размер букв, их толщину и движение нельзя выбрать по
        названию ступени — их видно только на живом примере. Поэтому он
        стоит сразу под переключателями: человек меняет настройку и тут же
        видит карточку лекарства такой, какой она будет на главном экране.
      */}
      <Card raised>
        <Caption>{t('appearancePreview')}</Caption>
        <Gap size={3} />
        <Txt variant="title" weight="display">
          Enalapril
        </Txt>
        <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(1) }}>
          08:00 · {t('afterMeal')}
        </Txt>
        <Gap size={2} />
        <ECGLine height={40} />
      </Card>

      <View style={{ gap: space(3) }}>
        <Caption>{t('profile')}</Caption>
        <Input
          label={t('name')}
          value={prefs.patientName}
          onChangeText={(value) => set('patientName', value)}
          placeholder="Karim bobo"
          autoCapitalize="words"
        />
        <Input
          label={t('birthYear')}
          value={birthYearText}
          onChangeText={(value) => {
            const digits = value.replace(/\D/g, '').slice(0, 4);
            setBirthYearText(digits);
            // В настройки год попадает только когда он правдоподобен:
            // иначе возраст в медкарте для врача был бы ерундой.
            const year = Number(digits);
            const current = new Date().getFullYear();
            set('birthYear', digits.length === 4 && year > 1900 && year <= current ? year : null);
          }}
          placeholder="1952"
          keyboardType="number-pad"
          maxLength={4}
        />
      </View>

      <View style={{ gap: space(2) }}>
        <Caption>{t('notifications')}</Caption>
        <Card tint={notifications === false || scheduleFailed ? color.blushSoft : color.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            {/* Зелёный колокольчик при неудаче противоречил бы строке под ним. */}
            <Icon
              name="bell"
              size={22}
              color={notifications && !scheduleFailed ? color.sageDeep : color.rose}
            />
            <Txt weight="semibold" style={{ flex: 1 }}>
              {notifications ? t('notificationsOn') : t('notificationsOff')}
            </Txt>
          </View>
          {notifications === false ? (
            <>
              <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
                {t('notificationsDeniedHint')}
              </Txt>
              <Gap size={3} />
              <Button
                label={t('notificationsAsk')}
                variant="soft"
                onPress={async () => {
                  const granted = await requestPermission();
                  setNotifications(granted);
                  if (granted) await rescheduleAll(prefs.lang);
                  await refreshSchedule();
                }}
              />
            </>
          ) : null}
          {notifications ? (
            <>
              {/* Разрешение «включено» ещё не значит, что напоминания стоят:
                  это число приходит из самого планировщика телефона. */}
              <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
                {slots === null
                  ? t('remindersChecking')
                  : slots > 0
                    ? t('remindersActive', { count: slots })
                    : t('remindersNone')}
              </Txt>
              {/* Неудача строкой здесь же, а не Alert: на этом экране стоит и
                  кнопка, которой её исправляют. */}
              {scheduleFailed ? (
                <>
                  <Txt
                    variant="caption"
                    weight="semibold"
                    color={color.roseText}
                    style={{ marginTop: space(3) }}
                  >
                    {t('remindersFailed')}
                  </Txt>
                  <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
                    {t('remindersFailedHint', { names: schedule?.failed.join(', ') ?? '' })}
                  </Txt>
                </>
              ) : null}
              {schedule?.budgetReached ? (
                <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(3) }}>
                  {t('remindersBudgetHint')}
                </Txt>
              ) : null}
              <Gap size={3} />
              <Button
                label={t('remindersRecheck')}
                variant="soft"
                busy={checking}
                onPress={async () => {
                  setChecking(true);
                  // Не только читаем, но и пересобираем: человек нажал, чтобы
                  // починить, а другого способа повлиять на расписание у него
                  // нет.
                  await rescheduleAll(prefs.lang);
                  await refreshSchedule();
                  setChecking(false);
                }}
              />
              <Gap size={2} />
              <ReminderTest lang={prefs.lang} />
            </>
          ) : null}
          {/* Что разрешить в самом телефоне, чтобы напоминание пришло вовремя.
              Вне условия выше: без разрешения на уведомления этот экран
              нужнее всего. */}
          {phoneSetupAvailable() ? (
            <>
              <Gap size={2} />
              <Button
                label={t('phoneSetupTitle')}
                variant="soft"
                icon="phone"
                onPress={() => router.push('/phone-setup')}
              />
              {setupLeft > 0 ? (
                <Txt
                  variant="caption"
                  weight="semibold"
                  color={color.roseText}
                  style={{ marginTop: space(2) }}
                >
                  {t('phoneSetupMissing', { count: setupLeft })}
                </Txt>
              ) : null}
            </>
          ) : null}
        </Card>
      </View>

      {/* Будильник зажигает экран и звенит, пока не ответят. Тем, кому это
          слишком громко, остаётся обычное уведомление. */}
      {prefs.role === 'patient' && alarmSupported() ? (
        <View style={{ gap: space(2) }}>
          <Caption>{t('alarmSetting')}</Caption>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <Pill
              label={t('alarmOnLabel')}
              selected={prefs.alarmScreen}
              onPress={() => setAlarmScreen(true)}
              tint={color.peachSoft}
            />
            <Pill
              label={t('alarmOffLabel')}
              selected={!prefs.alarmScreen}
              onPress={() => setAlarmScreen(false)}
              tint={color.peachSoft}
            />
          </View>
        </View>
      ) : null}

      {/* Повторы — это и есть вибрация браслета «пока не отмечу»: каждое
          новое уведомление телефона браслет повторяет на руке. Людям, чей
          приём отмечает кто-то другой, повторы мешают — их можно выключить. */}
      {prefs.role === 'patient' ? (
        <View style={{ gap: space(2) }}>
          <Caption>{t('repeatReminders')}</Caption>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <Pill
              label={t('repeatOn')}
              selected={prefs.repeatReminders}
              onPress={() => setRepeat(true)}
              tint={color.peachSoft}
            />
            <Pill
              label={t('repeatOff')}
              selected={!prefs.repeatReminders}
              onPress={() => setRepeat(false)}
              tint={color.peachSoft}
            />
          </View>
        </View>
      ) : null}

      {/* Согласие на разговор с ИИ даётся в помощнике; здесь его можно
          отозвать — и вернуть — в любой момент. */}
      {prefs.role === 'patient' && cloudConfigured ? (
        <View style={{ gap: space(2) }}>
          <Caption>{t('aiSetting')}</Caption>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <Pill
              label={t('aiOn')}
              selected={aiAllowed}
              onPress={() => {
                if (!aiAllowed) setAiAsking(true);
              }}
              tint={color.peachSoft}
            />
            <Pill
              label={t('aiOff')}
              selected={!aiAllowed}
              onPress={() => {
                setAiAsking(false);
                set('aiConsent', 0);
              }}
              tint={color.peachSoft}
            />
          </View>
          {/* Разрешить можно только прочитав, что именно уходит наружу. */}
          {aiAsking && !aiAllowed ? (
            <Card>
              <Txt variant="body">{t('aiConsentText')}</Txt>
              <Gap size={3} />
              <Button
                label={t('aiAgree')}
                onPress={() => {
                  set('aiConsent', AI_CONSENT_VERSION);
                  setAiAsking(false);
                }}
              />
            </Card>
          ) : null}
        </View>
      ) : null}

      {/* Push нужен только тому, кто получает тревоги о близком. */}
      {prefs.role === 'relative' && cloudConfigured ? (
        <View style={{ gap: space(2) }}>
          <Caption>{t('pushSection')}</Caption>
          <Card tint={push.state === 'ready' ? color.sageSoft : color.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
              <Icon
                name="bell"
                size={22}
                color={push.state === 'ready' ? color.sageDeep : color.inkSoft}
              />
              <Txt
                weight="semibold"
                color={push.state === 'ready' ? color.sageDeep : color.ink}
                style={{ flex: 1 }}
              >
                {push.state === 'ready'
                  ? t('pushReady')
                  : push.state === 'denied'
                    ? t('pushDenied')
                    : push.state === 'unavailable'
                      ? t(Platform.OS === 'ios' ? 'pushUnavailableIos' : 'pushUnavailable')
                      : push.state === 'not-linked'
                        ? t('noParentSelected')
                        : push.state === 'cloud-off'
                          ? t('pushNotRegistered')
                          : t('pushChecking')}
              </Txt>
            </View>
            {push.state && push.state !== 'ready' ? (
              <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
                {push.state === 'denied'
                  ? t('pushDeniedHint')
                  : push.state === 'unavailable'
                    ? t(Platform.OS === 'ios' ? 'pushUnavailableIosHint' : 'pushUnavailableHint')
                    : push.state === 'not-linked'
                      ? t('pushNeedsParentHint')
                      : t('pushNotRegisteredHint')}
              </Txt>
            ) : null}
            {/* Повтор предлагаем только там, где он лечит: запрет
                уведомлений и неудачу облака. На «телефон не умеет» и «ещё
                никого не добавили» кнопка была бы обманом. */}
            {push.state === 'denied' || push.state === 'cloud-off' ? (
              <>
                <Gap size={3} />
                <Button
                  label={t('pushRetry')}
                  variant="soft"
                  busy={push.busy}
                  onPress={push.retry}
                />
              </>
            ) : null}
          </Card>
        </View>
      ) : null}

      <View style={{ gap: space(2) }}>
        <Caption>{t('braceletTitle')}</Caption>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Icon name="watch" size={22} color={color.ink} />
            <Txt weight="semibold" style={{ flex: 1 }}>
              {bracelet.state === 'ready' && bracelet.fromBracelet
                ? t('braceletConnected')
                : bracelet.state === 'ready' && !bracelet.checking
                  ? t('braceletNoData')
                : bracelet.state === 'provider-missing'
                  ? t('healthConnectMissing')
                  : bracelet.state === 'needs-permission'
                    ? t('healthConnectPermission')
                    : t('braceletOff')}
            </Txt>
          </View>
          {bracelet.state !== 'ready' ? (
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
              {bracelet.state === 'provider-missing'
                ? t('healthConnectMissingHint')
                : t('braceletWorksWithoutHint')}
            </Txt>
          ) : null}
          {bracelet.state === 'needs-permission' ? (
            <>
              <Gap size={3} />
              <Button
                label={t('healthConnectConnect')}
                variant="soft"
                onPress={() => void bracelet.request()}
              />
            </>
          ) : null}
          {bracelet.state === 'ready' ? (
            <>
              <Gap size={3} />
              <Button label={t('syncNow')} variant="soft" onPress={() => void bracelet.refresh()} />
            </>
          ) : null}
          {/* Кислород и напряжение добавились позже: у подключивших браслет
              раньше их никто не спрашивал, а «подключён» от них не зависит.
              Поэтому одна кнопка — и только пока спросить есть о чём. */}
          {bracelet.state === 'ready' && bracelet.canRequestMore ? (
            <>
              <Gap size={2} />
              <Button
                label={t(
                  bracelet.missing.oxygen || bracelet.missing.stress
                    ? 'braceletAddMore'
                    : 'braceletAddBackground',
                )}
                variant="soft"
                onPress={() => void bracelet.requestMore()}
              />
              <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
                {t(
                  bracelet.missing.oxygen || bracelet.missing.stress
                    ? 'braceletAddMoreHint'
                    : 'braceletAddBackgroundHint',
                )}
              </Txt>
            </>
          ) : null}
        </Card>
        {bracelet.state === 'ready' && !bracelet.checking && !bracelet.fromBracelet ? (
          <BraceletHelp onOpenSettings={() => void bracelet.openSettings()} />
        ) : null}
      </View>

      <View style={{ gap: space(2) }}>
        <Caption>{t('voice')}</Caption>
        <Button
          label={t('voiceCheck')}
          icon="mic"
          variant="soft"
          onPress={() => router.push('/voice-check')}
        />
      </View>

      <View style={{ gap: space(2) }}>
        <Caption>{t('about')}</Caption>
        <Card tint={color.app}>
          <Txt variant="body">{t('aboutText')}</Txt>
        </Card>
      </View>
    </Screen>
  );
}
