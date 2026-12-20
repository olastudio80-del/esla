import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { scheduleTestReminder } from '@/features/notifications';
import { useT } from '@/i18n';
import type { Lang } from '@/store/prefs';
import { color, radius, space } from '@/theme/tokens';

type Result = 'waiting' | 'arrived' | 'missing';

/**
 * Какие шаги показать: у Xiaomi и Samsung показ на экране блокировки
 * включается в разных местах, остальным — общий путь.
 */
function lockScreenSteps(): 'lockScreenXiaomi' | 'lockScreenSamsung' | 'lockScreenOther' {
  const constants = Platform.constants as { Manufacturer?: string; Brand?: string };
  const maker = `${constants.Manufacturer ?? ''} ${constants.Brand ?? ''}`.toLowerCase();
  if (/xiaomi|redmi|poco/.test(maker)) return 'lockScreenXiaomi';
  if (/samsung/.test(maker)) return 'lockScreenSamsung';
  return 'lockScreenOther';
}

/** Настройки уведомлений именно этого приложения; не открылись — общие настройки. */
async function openNotificationSettings(): Promise<void> {
  const appId = Constants.expoConfig?.android?.package ?? 'uz.esla.app';
  try {
    await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: appId },
    ]);
  } catch (error) {
    console.warn('[esla] настройки уведомлений не открылись', error);
    await Linking.openSettings().catch(() => {});
  }
}

/**
 * Пробное напоминание живёт дольше экрана настроек: человек нажимает,
 * закрывает приложение и ждёт. Когда он вернётся, ответ должен быть готов.
 */
let pending: { id: string; due: number } | null = null;
let lastResult: Result | null = null;

/** Через сколько после срока считать, что напоминание не пришло. */
const SLACK_MS = 20_000;

/**
 * Сработало ли пробное напоминание. Пришедшее напоминание система убирает из
 * расписания; если оно и через 20 секунд после срока всё ещё ждёт своего
 * часа — телефон его не выпустил. Смахнутое человеком при этом считается
 * пришедшим: в расписании его уже нет.
 */
async function checkPending(): Promise<Result | null> {
  if (!pending) return lastResult;
  if (Date.now() < pending.due + SLACK_MS) return 'waiting';
  const { id } = pending;
  const shown = await Notifications.getPresentedNotificationsAsync().catch(() => []);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => null);
  const fired =
    shown.some((n) => n.request.identifier === id) ||
    (scheduled !== null && !scheduled.some((n) => n.identifier === id));
  pending = null;
  lastResult = fired ? 'arrived' : 'missing';
  return lastResult;
}

/**
 * «Пробное напоминание через минуту» и ответ, пришло ли оно.
 *
 * Совет про батарею появляется только когда напоминание не пришло: пока всё
 * работает, лишний текст на экране пожилому человеку ни к чему.
 */
export function ReminderTest({ lang }: { lang: Lang }) {
  const { t } = useT();
  const [result, setResult] = useState<Result | null>(pending ? 'waiting' : lastResult);
  const [lockHelp, setLockHelp] = useState(false);

  const refresh = useCallback(() => {
    void checkPending().then(setResult);
  }, []);

  useEffect(() => {
    refresh();
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => app.remove();
  }, [refresh]);

  useEffect(() => {
    if (result !== 'waiting' || !pending) return;
    const timer = setTimeout(refresh, Math.max(0, pending.due + SLACK_MS - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [result, refresh]);

  return (
    <View style={{ gap: space(2) }}>
      <Button
        label={t('reminderTest')}
        variant="soft"
        icon="bell"
        disabled={result === 'waiting'}
        onPress={async () => {
          try {
            const id = await scheduleTestReminder(lang);
            pending = { id, due: Date.now() + 60_000 };
            lastResult = null;
            setResult('waiting');
          } catch (error) {
            console.warn('[esla] пробное напоминание не поставлено', error);
            lastResult = 'missing';
            setResult('missing');
          }
        }}
      />
      {result === 'waiting' ? (
        <Txt variant="caption" color={color.inkSoft}>
          {t('reminderTestWaiting')}
        </Txt>
      ) : null}
      {result === 'arrived' ? (
        <Txt variant="caption" weight="semibold" color={color.sageDeep}>
          {t('reminderTestArrived')}
        </Txt>
      ) : null}
      {/* Напоминание пришло, но на заблокированном экране его не видно —
          отдельный случай: его прячет сам телефон, а не батарея. Xiaomi и
          Samsung для новых приложений показ на экране блокировки держат
          выключенным, и включить его за человека приложение не может.
          Подсказка свёрнута: тем, у кого всё видно, она не нужна. */}
      {result === 'arrived' && Platform.OS === 'android' ? (
        lockHelp ? (
          <View
            style={{
              gap: space(2),
              padding: space(3),
              borderRadius: radius.md,
              backgroundColor: color.peachSoft,
            }}
          >
            <Txt weight="semibold">{t('lockScreenTitle')}</Txt>
            <Txt variant="caption">{t(lockScreenSteps())}</Txt>
            <Button
              label={t('lockScreenOpen')}
              variant="soft"
              onPress={() => void openNotificationSettings()}
            />
          </View>
        ) : (
          <Button label={t('lockScreenAsk')} variant="ghost" onPress={() => setLockHelp(true)} />
        )
      ) : null}
      {result === 'missing' ? (
        <View
          style={{
            gap: space(2),
            padding: space(3),
            borderRadius: radius.md,
            backgroundColor: color.blushSoft,
          }}
        >
          <Txt weight="semibold">{t('reminderTestMissing')}</Txt>
          <Txt variant="caption">{t('reminderBatteryHint')}</Txt>
          <Button
            label={t('openAppSettings')}
            variant="soft"
            onPress={() => void Linking.openSettings()}
          />
        </View>
      ) : null}
    </View>
  );
}
