import { Platform, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * «Доступ есть, а пульса и сна нет» — что делать.
 *
 * Самый частый случай на Samsung: разрешение Health Connect выдано, шаги
 * телефона приходят, а приложение браслета передачу в Health Connect не
 * включало. Раньше экран в этом случае молчал или писал «Браслет подключён»,
 * и человек не знал, куда идти. Здесь путь назван по шагам и стоит кнопка в
 * Health Connect: там видно, каким приложениям разрешено туда писать.
 *
 * На iPhone путь другой: Health Connect и Samsung Health там нет, данные
 * идут через приложение «Здоровье». И Apple не сообщает, что именно
 * разрешили читать, — поэтому последним шагом названо, где в «Здоровье»
 * проверить разрешения esla.
 */
export function BraceletHelp({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { t } = useT();
  const ios = Platform.OS === 'ios';
  return (
    <Card tint={color.peachSoft}>
      <Txt variant="bodyLarge" weight="bold">
        {t('braceletHelpTitle')}
      </Txt>
      <View style={{ gap: space(2), marginTop: space(2) }}>
        <Txt variant="body">{t(ios ? 'braceletHelpIntroIos' : 'braceletHelpIntro')}</Txt>
        <Txt variant="body" weight="semibold">
          {t(ios ? 'braceletHelpAppleWatch' : 'braceletHelpSamsung')}
        </Txt>
        <Txt variant="body" weight="semibold">
          {t(ios ? 'braceletHelpXiaomiIos' : 'braceletHelpXiaomi')}
        </Txt>
        <Txt variant="body">{t(ios ? 'braceletHelpOthersIos' : 'braceletHelpOthers')}</Txt>
        <Txt variant="caption" color={color.inkSoft}>
          {t(ios ? 'braceletHelpAfterIos' : 'braceletHelpAfter')}
        </Txt>
      </View>
      <View style={{ marginTop: space(3) }}>
        <Button
          label={t(ios ? 'braceletOpenHealthApp' : 'braceletOpenHealthConnect')}
          variant="soft"
          onPress={onOpenSettings}
        />
      </View>
    </Card>
  );
}
