import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';

import { Button, Gap, IconButton } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import {
  allowObserver,
  removeObserver,
  renewObserver,
  type Observer,
} from '@/features/cloud/observers';
import type { Loaded } from '@/features/cloud/sync';
import { speak, stopSpeaking } from '@/features/voice';
import { ru, uz, useT, type TKey } from '@/i18n';
import { consentOutdated, consentParagraphs } from '@/lib/consent';
import { localTime } from '@/lib/date';
import { MIN_TOUCH, color, space } from '@/theme/tokens';

/**
 * Кто видит пациента — его сторона: запросы, разрешения, отзыв.
 *
 * Близкий в приложении, подписчик телеграма, позже клиника — один список и
 * одна кнопка «Toʻxtatish». Раньше подписчики телеграма жили в своей
 * карточке, а близкие из приложения не были видны пациенту вовсе: на вопрос
 * «кто меня видит» экран отвечал половиной правды.
 */

const KIND: Record<Observer['kind'], { icon: IconName; label: TKey }> = {
  app: { icon: 'users', label: 'observerKindApp' },
  telegram: { icon: 'chat', label: 'observerKindTelegram' },
  organization: { icon: 'stethoscope', label: 'observerKindClinic' },
};

/** Как назвать наблюдателя, если он не назвался сам. */
function useObserverName(): (observer: Observer) => string {
  const { t } = useT();
  return (observer) =>
    observer.label ??
    t(
      observer.kind === 'telegram'
        ? 'telegramSomeone'
        : // Клиника без названия — всё равно клиника, а не «близкий без имени».
          observer.kind === 'organization'
          ? 'observerKindClinic'
          : 'observerUnnamed',
    );
}

/** «24.11.2026» по местным суткам: время из базы — UTC. */
function shortDate(iso: string): string {
  const local = localTime(iso);
  return `${local.slice(8, 10)}.${local.slice(5, 7)}.${local.slice(0, 4)}`;
}

/**
 * Раздел настроек «Meni kim koʻradi».
 *
 * Пустой список печатается только при настоящем нуле. Ошибка — словами и с
 * кнопкой: «никто вас не видит» вместо «не смогли узнать» — ровно та ложь,
 * от которой этот раздел должен защищать.
 */
export function ObserversCard({
  state,
  onChanged,
  hidden = false,
}: {
  state: Loaded<Observer[]> | null;
  /** Список изменился здесь или его надо перечитать. */
  onChanged: () => void;
  /**
   * Раздел не показывается, но открытое окно согласия живёт. Иначе опрос,
   * принёсший пустой список (близкий отменил запрос), выдёргивал окно из-под
   * человека посреди чтения — а голос продолжал читать.
   */
  hidden?: boolean;
}) {
  const { t } = useT();
  const nameOf = useObserverName();
  // renew — тот же экран согласия у того, кто уже видит: человек читает
  // текущий текст и подтверждает его, не разрывая связь.
  const [open, setOpen] = useState<{ observer: Observer; renew: boolean } | null>(null);
  // Отключение подтверждается удалённой строкой, а не нажатием: неудача
  // строкой под списком, потому что повторять человек будет здесь же.
  const [stopFailed, setStopFailed] = useState(false);

  function confirmStop(observer: Observer) {
    // Клиника сообщений не получает — обещать, что они прекратятся, незачем.
    const question =
      observer.kind === 'organization' ? 'observerStopConfirmClinic' : 'observerStopConfirm';
    Alert.alert(t(question, { name: nameOf(observer) }), undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('observerStop'),
        style: 'destructive',
        onPress: () => {
          setStopFailed(false);
          removeObserver(observer)
            .then((ok) => setStopFailed(!ok))
            .catch(() => setStopFailed(true))
            .finally(onChanged);
        },
      },
    ]);
  }

  const sheet = open ? (
    <ConsentSheet
      observer={open.observer}
      renew={open.renew}
      // Список перечитываем сразу после обновления, не дожидаясь, пока
      // человек закроет окно: по нему главный экран решает, что и кому
      // можно показывать.
      onRenewed={onChanged}
      onClose={() => {
        setOpen(null);
        onChanged();
      }}
    />
  ) : null;

  // Окно на одном и том же месте дерева при любом hidden: смена корня
  // (View или окно напрямую) пересоздавала бы его, и после «Ruxsat
  // bermayman» человек снова видел бы весь текст согласия с кнопками.
  // Окно — Modal, вёрстку списка оно не трогает.
  return (
    <>
      {hidden ? null : (
        <ObserversList
          state={state}
          stopFailed={stopFailed}
          onRetry={onChanged}
          onOpen={(observer) => setOpen({ observer, renew: false })}
          onRenew={(observer) => setOpen({ observer, renew: true })}
          onStop={confirmStop}
        />
      )}
      {sheet}
    </>
  );
}

/** Сам раздел: заголовок, список или объяснение, почему его нет. */
function ObserversList({
  state,
  stopFailed,
  onRetry,
  onOpen,
  onRenew,
  onStop,
}: {
  state: Loaded<Observer[]> | null;
  stopFailed: boolean;
  onRetry: () => void;
  onOpen: (observer: Observer) => void;
  onRenew: (observer: Observer) => void;
  onStop: (observer: Observer) => void;
}) {
  const { t } = useT();
  return (
    <View style={{ gap: space(2) }}>
      <Caption>{t('observersSection')}</Caption>
      <Card>
        {state === null ? (
          <Txt variant="caption" color={color.inkSoft}>
            {t('loading')}
          </Txt>
        ) : !state.ok && state.error === 'lost' ? (
          // Повтор здесь не поможет никогда — кнопки «ещё раз» нет, есть путь.
          <>
            <Txt weight="semibold">{t('observersLost')}</Txt>
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
              {t('observersLostHint')}
            </Txt>
          </>
        ) : !state.ok ? (
          <>
            <Txt weight="semibold">{t('observersFailed')}</Txt>
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
              {t('observersFailedHint')}
            </Txt>
            <Gap size={3} />
            <Button label={t('retry')} variant="soft" onPress={onRetry} />
          </>
        ) : state.value.length === 0 ? (
          <Txt variant="body" color={color.inkSoft}>
            {t('observersEmpty')}
          </Txt>
        ) : (
          <View style={{ gap: space(4) }}>
            {state.value.map((observer) => (
              <ObserverRow
                key={`${observer.kind}:${observer.id}`}
                observer={observer}
                onOpen={() => onOpen(observer)}
                onRenew={() => onRenew(observer)}
                onStop={() => onStop(observer)}
              />
            ))}
          </View>
        )}

        {stopFailed ? (
          <Txt
            variant="caption"
            weight="semibold"
            color={color.roseText}
            style={{ marginTop: space(3) }}
          >
            {t('observerStopFailed')}
          </Txt>
        ) : null}
      </Card>
    </View>
  );
}

/**
 * Строка списка: кто, где и с какого дня. Запрос — с кнопкой, разрешённый — с
 * отзывом.
 *
 * Разрешённый по прежнему тексту согласия не видит того, что добавилось
 * позже (место, кислород). Об этом — одна спокойная строка и кнопка: это не
 * поломка и не срочное дело, а возможность. Раньше совет был «остановите и
 * разрешите заново по новому коду» — пожилому человеку приходилось рвать
 * связь, которая работала, и заново диктовать код.
 */
function ObserverRow({
  observer,
  onOpen,
  onRenew,
  onStop,
}: {
  observer: Observer;
  onOpen: () => void;
  onRenew: () => void;
  onStop: () => void;
}) {
  const { t } = useT();
  const nameOf = useObserverName();
  const kind = KIND[observer.kind];
  const pending = observer.status === 'pending';
  const outdated = consentOutdated(observer);
  const since = observer.allowedAt
    ? t('observerSince', { date: shortDate(observer.allowedAt) })
    : null;

  return (
    <View style={{ gap: space(2) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <Icon name={kind.icon} size={20} color={pending ? color.rose : color.inkSoft} />
        <View style={{ flex: 1 }}>
          <Txt weight="semibold" numberOfLines={2}>
            {nameOf(observer)}
          </Txt>
          <Txt variant="caption" color={pending ? color.roseText : color.inkSoft}>
            {pending
              ? `${t(kind.label)} · ${t('observerWaiting')}`
              : since
                ? `${t(kind.label)} · ${since}`
                : t(kind.label)}
          </Txt>
        </View>
      </View>
      {outdated ? (
        <>
          <Txt variant="caption" color={color.inkSoft}>
            {t('observerOutdated')}
          </Txt>
          <Button label={t('observerRenew')} variant="soft" onPress={onRenew} />
        </>
      ) : null}
      {pending ? (
        <Button label={t('observerRequestOpen')} onPress={onOpen} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('observerStop')}: ${nameOf(observer)}`}
          onPress={onStop}
          style={{ alignSelf: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Txt variant="caption" weight="semibold" color={color.roseText}>
            {t('observerStop')}
          </Txt>
        </Pressable>
      )}
    </View>
  );
}

/**
 * Главный экран пациента: запрос на наблюдение и тихая строка «Sizni koʻradi».
 *
 * Запрос — здесь, а не только в настройках: главный экран открывают каждый
 * день, до настроек пожилой человек добирается редко. Пока запрос висит,
 * никто не видит ничего, но близкий ждёт, и прятать запрос незачем.
 *
 * Строка со счётчиком — постоянное напоминание и короткий путь к отзыву.
 * При нуле её нет: тем, у кого близких нет, это лишнее напоминание. При
 * ошибке тоже нет: здесь не место отчётам о связи — в настройках неудача
 * сказана словами.
 */
export function ObserversSummary({
  state,
  onChanged,
}: {
  state: Loaded<Observer[]> | null;
  onChanged: () => void;
}) {
  const { t } = useT();
  const nameOf = useObserverName();
  const [open, setOpen] = useState<Observer | null>(null);

  const list = state?.ok ? state.value : [];
  const pending = list.filter((observer) => observer.status === 'pending');
  const active = list.length - pending.length;
  // Открытое окно согласия переживает перечитанный список: запрос могли
  // отменить, пока человек читал, и тогда окно само скажет об этом.
  if (pending.length === 0 && active === 0 && !open) return null;

  return (
    <View style={{ gap: space(2) }}>
      {pending.map((observer) => (
        <Card key={`${observer.kind}:${observer.id}`} tint={color.blushSoft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Icon name={KIND[observer.kind].icon} size={22} color={color.ink} />
            <Txt variant="bodyLarge" weight="bold" style={{ flex: 1 }}>
              {t(
                // Запрос клиники человек создал сам, введя её код: «хочет
                // видеть показатели» точнее, чем «хочет вас видеть».
                observer.kind === 'organization' ? 'observerRequestClinic' : 'observerRequest',
                { name: nameOf(observer) },
              )}
            </Txt>
          </View>
          <Gap size={3} />
          <Button label={t('observerRequestOpen')} onPress={() => setOpen(observer)} />
        </Card>
      ))}

      {active > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/settings')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: MIN_TOUCH }}
        >
          <Icon name="shield" size={18} color={color.inkSoft} />
          <Txt variant="caption" weight="semibold" color={color.inkSoft} style={{ flex: 1 }}>
            {t('observersCount', { n: active })}
          </Txt>
          <Icon name="right" size={18} color={color.inkSoft} />
        </Pressable>
      ) : null}

      {open ? (
        <ConsentSheet
          observer={open}
          onClose={() => {
            setOpen(null);
            onChanged();
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Экран согласия: кто просит, что он увидит, что не увидит, как остановить.
 *
 * Отдельным окном, а не строкой в списке: это единственное место, где
 * человек решает, кто будет видеть его лекарства и симптомы, и решать он
 * должен, прочитав или прослушав весь текст. Кнопки закреплены внизу, чтобы
 * длинный текст на крупном шрифте их не уносил.
 *
 * «Ovoz bilan eshitish» — потому что согласие за пожилого человека часто
 * нажимает внук, который настраивает телефон. Голос этого не исключает, но
 * даёт самому человеку услышать, на что он соглашается.
 *
 * renew — тот же экран у наблюдателя, который уже видит: текст текущей
 * версии целиком и те же проверки в базе. Отличается вторая кнопка: здесь
 * она только закрывает окно. Отказ от нового текста — не отзыв: наблюдатель
 * продолжает видеть то, на что человек согласился раньше, и на кнопке так и
 * написано («Hozircha kerak emas»), чтобы её не боялись нажать.
 */
function ConsentSheet({
  observer,
  renew = false,
  onRenewed,
  onClose,
}: {
  observer: Observer;
  renew?: boolean;
  /** Согласие обновлено: список пора перечитать, окно ещё открыто. */
  onRenewed?: () => void;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const nameOf = useObserverName();
  const name = nameOf(observer);
  const paragraphs = consentParagraphs(
    lang === 'ru' ? ru : uz,
    observer.kind,
    name,
  );
  const [busy, setBusy] = useState<'allow' | 'decline' | null>(null);
  const [failed, setFailed] = useState(false);
  /**
   * changed и gone — не сбой: запрос изменился или исчез, пока человек
   * читал. Повторное нажатие с этим же экраном провалилось бы так же, поэтому
   * говорим, что случилось, и возвращаем к списку.
   */
  const [done, setDone] = useState<'allowed' | 'declined' | 'changed' | 'gone' | null>(null);
  const [speaking, setSpeaking] = useState(false);

  // Окно может закрыться не только кнопкой: голос не должен дочитывать
  // согласие на запрос, которого уже нет на экране.
  useEffect(() => stopSpeaking, []);

  function close() {
    stopSpeaking();
    onClose();
  }

  function listen() {
    if (speaking) {
      stopSpeaking();
      return;
    }
    setSpeaking(true);
    void speak(paragraphs.join('\n'), lang).finally(() => setSpeaking(false));
  }

  async function decide(allow: boolean) {
    stopSpeaking();
    setBusy(allow ? 'allow' : 'decline');
    setFailed(false);
    if (allow) {
      const result = renew
        ? await renewObserver(observer, lang)
        : await allowObserver(observer, lang);
      setBusy(null);
      if (result === 'ok') {
        setDone('allowed');
        if (renew) onRenewed?.();
      } else if (result === 'failed') setFailed(true);
      else setDone(result);
      return;
    }
    // Отказ — то же удаление запроса, что и отзыв: данных по нему не
    // уходило, и наблюдатель увидит только, что ждать больше нечего.
    const ok = await removeObserver(observer);
    setBusy(null);
    if (ok) setDone('declined');
    else setFailed(true);
  }

  // У клиники свои слова: она не «он», и видят человека её сотрудники.
  const clinic = observer.kind === 'organization';
  const doneText = renew
    ? done === 'allowed'
      ? t('consentRenewed', { name })
      : done === 'changed'
        ? t('consentRenewChanged')
        : t('consentRenewGone')
    : done === 'allowed'
      ? t(clinic ? 'consentAllowedClinic' : 'consentAllowed', { name })
      : done === 'declined'
        ? t(clinic ? 'consentDeclinedClinic' : 'consentDeclined')
        : done === 'changed'
          ? t('consentChanged')
          : t('consentGone');

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <Screen
        footer={
          done ? (
            <Button label={t('close')} onPress={close} large />
          ) : (
            <View style={{ gap: space(2) }}>
              <Button
                label={t('consentAllow')}
                icon="check"
                onPress={() => void decide(true)}
                busy={busy === 'allow'}
                disabled={busy !== null}
                large
              />
              {renew ? (
                // Не «Ruxsat bermayman»: эта кнопка никого не останавливает,
                // она только закрывает окно.
                <Button
                  label={t('consentRenewLater')}
                  variant="soft"
                  onPress={close}
                  disabled={busy !== null}
                />
              ) : (
                <Button
                  label={t('consentDecline')}
                  variant="soft"
                  onPress={() => void decide(false)}
                  busy={busy === 'decline'}
                  disabled={busy !== null}
                />
              )}
            </View>
          )
        }
      >
        <IconButton name="left" label={t('back')} onPress={close} />

        {done ? (
          <Card tint={done === 'allowed' ? color.sageSoft : color.app}>
            <Txt variant="subtitle" weight="display">
              {doneText}
            </Txt>
          </Card>
        ) : (
          <>
            {/* Сам текст согласия написан как запрос от незнакомого. У того,
                кто уже видит, перед ним — что это и что будет при любом
                ответе: иначе «Ruxsat berasizmi?» читалось бы так, будто
                прежнее разрешение пропало. */}
            {renew ? (
              <Card tint={color.app}>
                <Txt variant="body">{t('consentRenewIntro', { name })}</Txt>
              </Card>
            ) : null}
            <Txt variant="title" weight="display">
              {paragraphs[0]}
            </Txt>
            <Button
              label={speaking ? t('assistantStop') : t('consentListen')}
              icon="mic"
              variant="soft"
              onPress={listen}
            />
            <View style={{ gap: space(3) }}>
              {paragraphs.slice(1).map((paragraph) => (
                <Txt key={paragraph} variant="body">
                  {paragraph}
                </Txt>
              ))}
            </View>
            {/* Неудача строкой здесь же: нажимать снова человек будет тут. */}
            {failed ? (
              <Txt variant="caption" weight="semibold" color={color.roseText}>
                {t('consentFailed')}
              </Txt>
            ) : null}
          </>
        )}
      </Screen>
    </Modal>
  );
}
