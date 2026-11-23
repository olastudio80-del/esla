import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { phoneStatus } from '@/features/alarm';
import { useT } from '@/i18n';
import { setupCritical, setupSteps } from '@/lib/phoneSetup';
import { usePrefs } from '@/store/prefs';
import { color, space } from '@/theme/tokens';

/**
 * «Телефон может не напомнить вовремя» — на главном экране.
 *
 * Показывается только когда не хватает того, что приложение само видит:
 * уведомления запрещены, приложение усыпляется ради батареи, запрещено
 * точное время или окно будильника. Разрешение могли забрать и после
 * настройки — обновление телефона, «оптимизация» батареи, случайное
 * нажатие, — и узнать об этом лучше здесь, а не по пропущенной таблетке.
 *
 * Пока всё в порядке, на экране нет ничего.
 */
export function PhoneSetupWarning() {
  const { t } = useT();
  const { prefs } = usePrefs();
  const [critical, setCritical] = useState(false);
  const { phoneSetupDone } = prefs;

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const check = () => {
        phoneStatus()
          .then((status) => {
            if (alive) setCritical(status ? setupCritical(setupSteps(status, phoneSetupDone)) : false);
          })
          .catch(() => {});
      };
      check();
      // Из настроек телефона возвращаются, не меняя экран, — перечитываем.
      const app = AppState.addEventListener('change', (next) => {
        if (next === 'active') check();
      });
      return () => {
        alive = false;
        app.remove();
      };
    }, [phoneSetupDone]),
  );

  if (!critical) return null;
  return (
    <Card tint={color.blushSoft}>
      <View style={{ gap: space(3) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <Icon name="alert" size={24} color={color.ink} />
          <Txt variant="bodyLarge" weight="bold" style={{ flex: 1 }}>
            {t('phoneSetupWarning')}
          </Txt>
        </View>
        <Button label={t('phoneSetupFix')} onPress={() => router.push('/phone-setup')} />
      </View>
    </Card>
  );
}
