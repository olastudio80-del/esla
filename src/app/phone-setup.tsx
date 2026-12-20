import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import {
  phoneSettings,
  phoneStatus,
  requestAlarmPermission,
  type PhoneStatus,
} from '@/features/alarm';
import {
  alarmSupported,
  requestPermission,
  rescheduleAll,
  scheduleTestAlarm,
} from '@/features/notifications';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { setupMissing, setupSteps, type SetupStep, type SetupStepId } from '@/lib/phoneSetup';
import { usePrefs } from '@/store/prefs';
import { color, space } from '@/theme/tokens';

/**
 * «Настройка телефона»: что разрешить, чтобы напоминание пришло вовремя.
 *
 * Напоминания глушит не приложение, а сам телефон: усыпляет ради батареи,
 * прячет на экране блокировки, не отдаёт браслету. Сделать это за человека
 * приложение не может — может только провести по шагам: что уже в порядке,
 * что осталось, и кнопка сразу в нужный экран настроек.
 *
 * Открывается сама один раз, при первом запуске; дальше — из настроек.
 * Сделанный шаг сворачивается в строку с галочкой: читать про то, что уже
 * работает, пожилому человеку незачем.
 */

/** Через сколько секунд звонит пробный будильник: успеть заблокировать телефон. */
const TEST_SECONDS = 20;

type StepText = {
  title: TKey;
  why: TKey;
  /** Подпись кнопки, ведущей в настройки телефона. Нет — вести некуда, только отметка. */
  action?: TKey;
};

const TEXT: Record<SetupStepId, StepText> = {
  notifications: { title: 'setupNotifTitle', why: 'setupNotifWhy', action: 'setupAllow' },
  exact: { title: 'setupExactTitle', why: 'setupExactWhy', action: 'setupOpen' },
  battery: { title: 'setupBatteryTitle', why: 'setupBatteryWhy', action: 'setupAllow' },
  restricted: { title: 'setupRestrictedTitle', why: 'setupRestrictedWhy', action: 'openAppSettings' },
  unused: { title: 'setupUnusedTitle', why: 'setupUnusedWhy', action: 'setupOpen' },
  xiaomiBattery: { title: 'setupXiaomiBatteryTitle', why: 'setupXiaomiBatteryWhy', action: 'setupOpen' },
  fullScreen: { title: 'setupFullTitle', why: 'setupFullWhy', action: 'setupOpen' },
  samsungSleep: {
    title: 'setupSamsungSleepTitle',
    why: 'setupSamsungSleepWhy',
    action: 'setupBatteryOpen',
  },
  samsungLock: { title: 'setupSamsungLockTitle', why: 'lockScreenSamsung', action: 'lockScreenOpen' },
  xiaomiAutostart: { title: 'setupXiaomiTitle', why: 'setupXiaomiWhy', action: 'setupOpen' },
  xiaomiLock: { title: 'setupXiaomiLockTitle', why: 'lockScreenXiaomi', action: 'lockScreenOpen' },
  band: { title: 'setupBandTitle', why: 'setupBandWhy', action: 'setupBandOpen' },
  iosAlarms: { title: 'setupIosAlarmsTitle', why: 'setupIosAlarmsWhy', action: 'setupAllow' },
  iosUpdate: { title: 'setupIosUpdateTitle', why: 'setupIosUpdateWhy' },
  iosRefresh: { title: 'setupIosRefreshTitle', why: 'setupIosRefreshWhy', action: 'setupOpen' },
  iosLowPower: { title: 'setupIosLowPowerTitle', why: 'setupIosLowPowerWhy' },
  iosLockScreen: {
    title: 'setupIosLockScreenTitle',
    why: 'setupIosLockScreenWhy',
    action: 'setupOpen',
  },
  iosHealth: { title: 'setupIosHealthTitle', why: 'setupIosHealthWhy', action: 'setupIosHealthOpen' },
  iosBand: { title: 'setupIosBandTitle', why: 'setupIosBandWhy' },
};

/** Приложение «Здоровье» на iPhone. */
const HEALTH_APP = 'x-apple-health://';

export default function PhoneSetupScreen() {
  const { t } = useT();
  const { prefs, set } = usePrefs();
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [test, setTest] = useState<'idle' | 'waiting' | 'failed'>('idle');

  const refresh = useCallback(() => {
    phoneStatus()
      .then(setStatus)
      .catch((error) => console.warn('[esla] состояние телефона не прочитано', error));
  }, []);

  useEffect(() => {
    // Сам экран показывается один раз: дальше человек открывает его из настроек.
    if (!prefs.phoneSetupSeen) set('phoneSetupSeen', true);
    refresh();
    // Человек уходит в настройки телефона и возвращается — перечитываем.
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => app.remove();
    // Отметка «видел» ставится один раз, при открытии.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  const steps = status ? setupSteps(status, prefs.phoneSetupDone) : [];
  const missing = setupMissing(steps);

  /** Открыть то место в телефоне, где шаг делается. */
  async function run(step: SetupStep) {
    switch (step.id) {
      case 'notifications': {
        // Сначала системный вопрос; отказали навсегда — тогда в настройки.
        const granted = await requestPermission();
        if (!granted) await phoneSettings.notifications();
        // Разрешение только что появилось: напоминания можно ставить.
        else void rescheduleAll(prefs.lang).catch(() => {});
        break;
      }
      case 'exact':
        await phoneSettings.exactAlarms();
        break;
      case 'battery':
        await phoneSettings.askBattery();
        break;
      case 'fullScreen':
        await phoneSettings.fullScreen();
        break;
      case 'samsungSleep':
        await phoneSettings.battery();
        break;
      case 'samsungLock':
      case 'xiaomiLock':
        await phoneSettings.lockScreen();
        break;
      case 'xiaomiAutostart':
        await phoneSettings.autostart();
        break;
      case 'xiaomiBattery':
        await phoneSettings.appBatterySaver();
        break;
      case 'restricted':
        await phoneSettings.appDetails();
        break;
      case 'unused':
        await phoneSettings.unused();
        break;
      case 'band':
        if (status?.bandApp) await phoneSettings.app(status.bandApp);
        break;
      case 'iosAlarms': {
        // Системный вопрос AlarmKit; отказали раньше — тогда в настройки esla.
        const granted = await requestAlarmPermission();
        if (!granted) await phoneSettings.appDetails();
        // Разрешили — будильники можно ставить сразу.
        else void rescheduleAll(prefs.lang).catch(() => {});
        break;
      }
      case 'iosRefresh':
        await phoneSettings.appDetails();
        break;
      case 'iosLockScreen':
        await phoneSettings.notifications();
        break;
      case 'iosHealth':
        await phoneSettings.app(HEALTH_APP);
        break;
      case 'iosUpdate':
      case 'iosLowPower':
      case 'iosBand':
        break;
    }
    refresh();
  }

  function markDone(id: SetupStepId) {
    if (prefs.phoneSetupDone.includes(id)) return;
    set('phoneSetupDone', [...prefs.phoneSetupDone, id]);
  }

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen
      footer={
        <Button
          label={t(missing === 0 ? 'phoneSetupFinish' : 'phoneSetupLater')}
          variant={missing === 0 ? 'primary' : 'soft'}
          onPress={close}
          large
        />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <IconButton name="left" label={t('back')} onPress={close} />
        <View style={{ flex: 1 }}>
          <Txt variant="title" weight="display">
            {t('phoneSetupTitle')}
          </Txt>
        </View>
      </View>

      <Txt variant="body" color={color.inkSoft}>
        {t('phoneSetupIntro')}
      </Txt>

      {steps.length > 0 ? (
        <Txt variant="bodyLarge" weight="bold" color={missing === 0 ? color.sageDeep : color.ink}>
          {missing === 0
            ? t('phoneSetupAllDone')
            : t('phoneSetupProgress', { done: steps.length - missing, total: steps.length })}
        </Txt>
      ) : null}

      {steps.map((step) =>
        step.done ? (
          <Card key={step.id} tint={color.sageSoft}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
              <Icon name="check" size={24} color={color.sageDeep} strokeWidth={2.6} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyLarge" weight="semibold" color={color.sageDeep}>
                  {t(TEXT[step.id].title)}
                </Txt>
              </View>
            </View>
          </Card>
        ) : (
          <Card key={step.id}>
            <View style={{ gap: space(3) }}>
              <Txt variant="bodyLarge" weight="bold">
                {t(TEXT[step.id].title)}
              </Txt>
              <Txt variant="body">{t(TEXT[step.id].why)}</Txt>
              {TEXT[step.id].action ? (
                <Button label={t(TEXT[step.id].action!)} onPress={() => void run(step)} />
              ) : null}
              {step.manual ? (
                <Button
                  label={t('phoneSetupMarkDone')}
                  variant="soft"
                  icon="check"
                  onPress={() => markDone(step.id)}
                />
              ) : null}
            </View>
          </Card>
        ),
      )}

      {/* Проба — последним шагом: она и показывает, что всё выше сработало. */}
      {alarmSupported() ? (
        <Card tint={color.peachSoft}>
          <View style={{ gap: space(3) }}>
            <Txt variant="bodyLarge" weight="bold">
              {t('setupTestTitle')}
            </Txt>
            <Txt variant="body">
              {t(
                test === 'waiting'
                  ? 'setupTestWaiting'
                  : test === 'failed'
                    ? 'setupTestFailed'
                    : 'setupTestWhy',
              )}
            </Txt>
            <Button
              label={t('setupTestDo')}
              variant="soft"
              icon="bell"
              disabled={test === 'waiting'}
              onPress={async () => {
                try {
                  await scheduleTestAlarm(prefs.lang, TEST_SECONDS);
                  setTest('waiting');
                  // После звонка кнопка снова доступна: пробу можно повторить.
                  setTimeout(() => setTest('idle'), (TEST_SECONDS + 15) * 1000);
                } catch (error) {
                  console.warn('[esla] пробный будильник не поставлен', error);
                  setTest('failed');
                }
              }}
            />
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
