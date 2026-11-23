import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, Switch, View } from 'react-native';

import { Button, Gap } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import type { Observer } from '@/features/cloud/observers';
import type { Loaded } from '@/features/cloud/sync';
import { openOnMap } from '@/features/location';
import { useLocation } from '@/hooks/useLocation';
import { useT } from '@/i18n';
import { useAgo } from '@/lib/format';
import {
  approxRadius,
  backgroundSharing,
  formatCoords,
  locationAudience,
  type BackgroundSharing,
} from '@/lib/place';
import { MIN_TOUCH, color, space } from '@/theme/tokens';

/**
 * Карточка места: где, как давно, насколько точно и кнопка карты.
 *
 * Одна и та же у пациента («Men qayerdaman») и у близкого. Время стоит
 * всегда: это не слежение в реальном времени, а место, которое телефон
 * определил в последний раз, — и без «2 soat oldin» точка читалась бы как
 * «он сейчас здесь». Неточная точка
 * подписана «примерно, ± N м»: без этого район читался бы как адрес.
 */
export function PlaceCard({
  title,
  lat,
  lon,
  place,
  accuracyM,
  measuredAt,
  hint,
  children,
}: {
  title: string;
  lat: number;
  lon: number;
  /** Название места; без него показываем координаты. */
  place: string | null;
  /** Радиус неопределённости в метрах; null — система его не сообщила. */
  accuracyM: number | null;
  /** Когда точка получена, в местном времени. */
  measuredAt: string;
  /** Честная подпись внизу: откуда точка и кто её видит. */
  hint: string;
  /** Действие под подписью — «убрать место» у пациента. */
  children?: ReactNode;
}) {
  const { t } = useT();
  const ago = useAgo();
  const [mapFailed, setMapFailed] = useState(false);

  const approx = approxRadius(accuracyM);
  const when = approx
    ? `${ago(measuredAt)} · ${
        approx.radiusM === null
          ? t('locationApprox')
          : t('locationApproxRadius', { n: approx.radiusM })
      }`
    : ago(measuredAt);

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <Icon name="pin" size={20} color={color.inkSoft} />
        <Txt weight="semibold" color={color.inkSoft} style={{ flex: 1 }}>
          {title}
        </Txt>
      </View>
      <Txt variant="bodyLarge" weight="bold" style={{ marginTop: space(2) }}>
        {place ?? formatCoords(lat, lon, approx === null)}
      </Txt>
      {/* Время — своей строкой, а не в строке заголовка: при крупном тексте
          «23 daq oldin» забирало ширину, и заголовок рвался посреди слова. */}
      <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
        {when}
      </Txt>
      <Gap size={3} />
      <Button
        label={t('locationOpenMap')}
        icon="pin"
        variant="soft"
        onPress={() => {
          setMapFailed(false);
          void openOnMap(lat, lon).then((opened) => setMapFailed(!opened));
        }}
      />
      {/* Неудача строкой здесь же: нажимать снова человек будет тут. */}
      {mapFailed ? (
        <Txt
          variant="caption"
          weight="semibold"
          color={color.roseText}
          style={{ marginTop: space(2) }}
        >
          {t('locationMapFailed')}
        </Txt>
      ) : null}
      <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(3) }}>
        {hint}
      </Txt>
      {children}
    </Card>
  );
}

/** Тихая строка «Показывать, где я». Разрешение спрашивает только она. */
function EnableRow({ onEnable }: { onEnable: () => Promise<void> }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('locationEnable')}
      disabled={asking}
      onPress={() => {
        setAsking(true);
        void onEnable().finally(() => setAsking(false));
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space(2),
        minHeight: MIN_TOUCH,
        opacity: asking ? 0.5 : 1,
      }}
    >
      <Icon name="pin" size={18} color={color.inkSoft} />
      <Txt variant="caption" weight="semibold" color={color.inkSoft} style={{ flex: 1 }}>
        {t('locationEnable')}
      </Txt>
      <Icon name="right" size={18} color={color.inkSoft} />
    </Pressable>
  );
}

/**
 * Переключатель «Doim yangilash»: обновлять место и при закрытом приложении.
 *
 * Выключен, пока человек сам его не включит, и системное «разрешить в любом
 * режиме» спрашивается только этим нажатием. Перед системным экраном —
 * одна строка о том, что там выбрать: Android уводит человека в настройки
 * телефона, и без подсказки он оттуда просто возвращается ни с чем. Отказ
 * оставляет переключатель выключенным и ни о чём не напоминает.
 *
 * sharing 'outdated' — кто-то из близких видит место по прежнему тексту
 * согласия, где сказано только «когда вы открывали приложение». Отдавать
 * ему фоновые точки было бы неправдой, поэтому включить нельзя, а рядом
 * написано, где это согласие обновить.
 */
function AlwaysRow({
  on,
  sharing,
  prompt,
  onChange,
}: {
  on: boolean;
  sharing: BackgroundSharing | null;
  prompt: () => Promise<'none' | 'dialog' | 'settings'>;
  onChange: (next: boolean) => Promise<'ok' | 'declined' | 'failed'>;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const blocked = sharing === 'outdated';
  const disabled = busy || blocked;

  function apply(next: boolean) {
    setBusy(true);
    setFailed(false);
    onChange(next)
      .then((result) => setFailed(result === 'failed'))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  }

  function toggle(next: boolean) {
    if (disabled) return;
    if (!next) {
      apply(false);
      return;
    }
    setBusy(true);
    prompt()
      .then((kind) => {
        setBusy(false);
        if (kind === 'none') {
          apply(true);
          return;
        }
        Alert.alert(
          t(kind === 'settings' ? 'locationAlwaysAsk' : 'locationAlwaysAskDialog'),
          undefined,
          [
            { text: t('cancel'), style: 'cancel' },
            { text: t('locationAlwaysContinue'), onPress: () => apply(true) },
          ],
        );
      })
      .catch(() => setBusy(false));
  }

  return (
    <View
      style={{
        marginTop: space(3),
        paddingTop: space(2),
        borderTopWidth: 1,
        borderTopColor: color.line,
      }}
    >
      {/* Нажимается вся строка, а не только сам переключатель: он мелкий, и
          неточному пальцу попасть в него трудно. */}
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={t('locationAlways')}
        accessibilityState={{ checked: on, disabled }}
        disabled={disabled}
        onPress={() => toggle(!on)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space(3),
          minHeight: MIN_TOUCH,
          opacity: blocked ? 0.5 : 1,
        }}
      >
        <Txt weight="semibold" style={{ flex: 1 }}>
          {t('locationAlways')}
        </Txt>
        <Switch
          value={on}
          disabled={disabled}
          onValueChange={toggle}
          trackColor={{ false: color.lineStrong, true: color.sage }}
          thumbColor={on ? color.sageDeep : color.card}
          // Озвучивает строка целиком; сам переключатель был бы вторым
          // элементом с тем же смыслом.
          importantForAccessibility="no"
          accessibilityElementsHidden
        />
      </Pressable>
      <Txt variant="caption" color={color.inkSoft}>
        {blocked
          ? t('locationAlwaysBlocked')
          : t(Platform.OS === 'ios' ? 'locationAlwaysHintIos' : 'locationAlwaysHint')}
      </Txt>
      {blocked ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('settings')}
          onPress={() => router.push('/settings')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space(2),
            minHeight: MIN_TOUCH,
          }}
        >
          <Txt variant="caption" weight="semibold" style={{ flex: 1 }}>
            {t('settings')}
          </Txt>
          <Icon name="right" size={18} color={color.ink} />
        </Pressable>
      ) : null}
      {/* Неудача строкой здесь же: пробовать снова человек будет тут. */}
      {failed ? (
        <Txt
          variant="caption"
          weight="semibold"
          color={color.roseText}
          style={{ marginTop: space(1) }}
        >
          {t('locationAlwaysFailed')}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * «Men qayerdaman» на главном экране пациента.
 *
 * Пока человек сам не включил место — одна тихая строка, а не карточка:
 * главное на этом экране лекарство, и тем, кому место не нужно, оно не
 * должно ничего заслонять. Разрешение спрашивает только нажатие на строку.
 *
 * observers — уже прочитанный главным экраном список «кто меня видит»: по
 * нему подпись говорит, кто видит место на самом деле.
 */
export function MyLocation({ observers }: { observers: Loaded<Observer[]> | null }) {
  const { t } = useT();
  // Можно ли отдавать близким точку, полученную при закрытом приложении, —
  // по тем же действующим согласиям. Список не прочитан — не знаем.
  const sharing = observers?.ok ? backgroundSharing(observers.value) : null;
  const location = useLocation(sharing);
  // В браузере фонового места нет вовсе — и переключателя тоже.
  const always =
    Platform.OS === 'web' ? null : (
      <AlwaysRow
        on={location.always}
        sharing={sharing}
        prompt={location.alwaysPrompt}
        onChange={location.setAlways}
      />
    );

  // Ещё не знаем, выдано ли разрешение: ни строки, ни карточки — иначе
  // экран мигал бы кнопкой «включить» у тех, у кого место включено.
  if (location.access === null) return null;

  const off = location.access === 'off';
  if (off && !location.sample) return <EnableRow onEnable={location.enable} />;

  if (!location.sample) {
    // Разрешение есть, а точки нет: либо ещё ищем, либо геолокация в
    // телефоне выключена. Спокойный цвет — это не поломка и не тревога.
    return (
      <Card tint={color.app}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <Icon name="pin" size={20} color={color.inkSoft} />
          <Txt weight="semibold" color={color.inkSoft} style={{ flex: 1 }}>
            {t('locationMine')}
          </Txt>
        </View>
        <Txt variant="body" style={{ marginTop: space(2) }}>
          {location.locating ? t('locationLocating') : t('locationUnavailable')}
        </Txt>
        {location.locating ? null : (
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
            {t('locationUnavailableHint')}
          </Txt>
        )}
        {/* Точки нет, а «Doim yangilash» включено: выключить его человек
            должен мочь и отсюда. Предлагать включить, пока место не
            определяется, незачем. */}
        {location.always ? always : null}
      </Card>
    );
  }

  // Кто видит место — по действующим согласиям. Список не прочитан —
  // не утверждаем ничего: «только вы» было бы неправдой о том, кого видят.
  const audience = locationAudience(observers?.ok ? observers.value : null);
  const hint = [
    t(
      off
        ? 'locationPausedHint'
        : location.always
          ? 'locationAlwaysOnHint'
          : 'locationMineHint',
    ),
    audience.shared === null
      ? null
      : audience.shared && location.sample.whileClosed && sharing === 'outdated'
        ? // Точка получена до открытия приложения, а кто-то видит место по
          // прежнему согласию: наверх она не ушла (см. pushLocation), и
          // «видят близкие» про неё было бы неправдой.
          t('locationSeenLater')
        : t(audience.shared ? 'locationSeenByAllowed' : 'locationSeenByMe'),
    audience.canShareMore ? t('locationHowToShare') : null,
  ]
    .filter(Boolean)
    .join(' ');

  const card = (
    <PlaceCard
      title={t('locationMine')}
      lat={location.sample.lat}
      lon={location.sample.lon}
      place={location.sample.place}
      accuracyM={location.sample.accuracyM}
      measuredAt={location.sample.measuredAt}
      hint={hint}
    >
      {/* Убрать точку можно, только когда она уже не обновляется: при
          действующем разрешении её тут же вернуло бы следующее открытие. */}
      {off ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void location.forget()}
          style={{ alignSelf: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Txt variant="caption" weight="semibold" color={color.roseText}>
            {t('locationRemove')}
          </Txt>
        </Pressable>
      ) : (
        always
      )}
    </PlaceCard>
  );
  if (!off) return card;

  // Разрешения сейчас нет (оно было разовым или его забрали), а прежняя
  // точка осталась: показываем её с её временем и той же строкой
  // предлагаем включить место снова.
  return (
    <View style={{ gap: space(2) }}>
      {card}
      <EnableRow onEnable={location.enable} />
    </View>
  );
}
