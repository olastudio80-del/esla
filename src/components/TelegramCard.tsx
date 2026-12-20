import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Share, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { Button, Gap, Pill } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Txt } from '@/components/ui/Txt';
import {
  getTelegramDetails,
  notifyRelatives,
  refreshTelegramLink,
  setTelegramDetails,
  type TelegramLink,
} from '@/features/cloud/telegram';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { color, radius, space } from '@/theme/tokens';

/**
 * Настройка уведомлений близким.
 *
 * Весь раздел — про одно действие: получить ссылку и отправить её близкому.
 * Поэтому ссылка здесь крупная и с одной кнопкой «отправить», а код под ней
 * нужен только на тот случай, когда ссылка почему-то не открывается.
 */
export function TelegramCard() {
  const { t } = useT();
  const { prefs } = usePrefs();
  const [link, setLink] = useState<TelegramLink | null>(null);
  // Неудачу держим отдельно от ссылки: null значил и «ещё не нажимали», и
  // «не получилось», поэтому кнопка домигивала, а на экране не появлялось
  // ничего — и близкие оставались без подписки, не зная об этом.
  const [linkFailed, setLinkFailed] = useState(false);
  const [details, setDetails] = useState(true);
  // «Только проверьте» — обещание не пересылать симптом в чужую службу.
  // Пилюля переключалась сразу, база могла не изменить ни одной строки, и
  // сервер продолжал отправлять симптом.
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [detailsFailed, setDetailsFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const reload = useCallback(() => {
    void getTelegramDetails().then(setDetails);
  }, []);

  // Перечитываем при возврате на экран: на нём должно быть то, что в базе.
  // Кто нажал «Start», показывает «Meni kim koʻradi» — там же его и
  // разрешают.
  useFocusEffect(reload);

  async function createLink() {
    setBusy(true);
    setLinkFailed(false);
    const result = await refreshTelegramLink(prefs.patientName || null);
    if (result.ok) setLink(result.link);
    else setLinkFailed(true);
    setBusy(false);
  }

  async function sendTest() {
    setTesting(true);
    const sent = await notifyRelatives({ symptoms: [], lang: prefs.lang, test: true });
    setTesting(false);
    Alert.alert(
      sent === null
        ? t('telegramTestFailed')
        : sent === 0
          ? t('telegramTestNobody')
          : t('telegramTestSent', { count: String(sent) }),
    );
    reload();
  }

  /**
   * Выбор подробностей сохраняется раньше, чем переключается пилюля: на
   * экране должно быть то, что в базе, а не то, что человек нажал. Цена —
   * заметная пауза на плохой связи; она дешевле ложного обещания.
   */
  async function chooseDetails(on: boolean) {
    if (detailsBusy || on === details) return;
    setDetailsBusy(true);
    setDetailsFailed(false);
    const ok = await setTelegramDetails(on);
    if (ok) setDetails(on);
    else setDetailsFailed(true);
    setDetailsBusy(false);
  }

  return (
    <View style={{ gap: space(2) }}>
      <Caption>{t('telegramSection')}</Caption>

      <Card tint={color.skySoft}>
        <Txt variant="body">{t('telegramHint')}</Txt>

        {link ? (
          <>
            <Gap size={4} />
            {link.url ? (
              <>
                {/* Ссылку показываем целиком: человек часто диктует её по
                    телефону, и обрезанный хвост делает диктовку бесполезной. */}
                <Pressable
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL(link.url as string)}
                  style={{
                    padding: space(3),
                    borderRadius: radius.md,
                    backgroundColor: color.card,
                  }}
                >
                  <Txt variant="caption" weight="semibold" color={color.plum}>
                    {link.url}
                  </Txt>
                </Pressable>
                <Gap size={3} />
                <Button
                  label={t('telegramShareLink')}
                  icon="share"
                  onPress={() => void Share.share({ message: link.url as string })}
                />
                <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
                  {t('telegramLinkHint')}
                </Txt>
              </>
            ) : (
              <Txt variant="caption" color={color.roseText}>
                {t('telegramNotReady')}
              </Txt>
            )}

            {/* Код — запас на случай, когда ссылка не открывается:
                его можно продиктовать по телефону. */}
            <Txt
              variant="subtitle"
              weight="displayExtra"
              align="center"
              style={{ marginTop: space(4), letterSpacing: 6 }}
            >
              {link.code}
            </Txt>
            <Txt variant="caption" color={color.inkSoft} align="center">
              {t('telegramCodeHint')}
            </Txt>
          </>
        ) : null}

        <Gap size={4} />
        <Button
          label={link ? t('telegramNewLink') : t('telegramGetLink')}
          icon="plus"
          variant={link ? 'soft' : 'primary'}
          busy={busy}
          onPress={() => void createLink()}
        />
        {/* Сообщение под кнопкой, а не Alert: нажимать снова человек будет
            здесь же. */}
        {linkFailed ? (
          <>
            <Txt
              variant="caption"
              weight="semibold"
              color={color.roseText}
              style={{ marginTop: space(3) }}
            >
              {t('telegramLinkFailed')}
            </Txt>
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
              {t('telegramLinkFailedHint')}
            </Txt>
          </>
        ) : null}
      </Card>

      {/* Кто подписан, теперь видно в «Meni kim koʻradi» вместе с остальными
          наблюдателями: два списка на один вопрос «кто меня видит» читались
          как два разных ответа. Здесь остаётся проверка связи — сообщение
          уходит только тем, кому человек уже разрешил. */}
      <Button
        label={t('telegramTest')}
        icon="bell"
        variant="soft"
        busy={testing}
        onPress={() => void sendTest()}
      />

      <View style={{ gap: space(2) }}>
        <Caption>{t('telegramDetails')}</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <Pill
            label={t('telegramDetailsOn')}
            selected={details}
            onPress={() => void chooseDetails(true)}
            tint={color.skySoft}
          />
          <Pill
            label={t('telegramDetailsOff')}
            selected={!details}
            onPress={() => void chooseDetails(false)}
            tint={color.skySoft}
          />
        </View>
        {detailsFailed ? (
          <Txt variant="caption" weight="semibold" color={color.roseText}>
            {t('telegramDetailsFailed')}
          </Txt>
        ) : null}
        <Txt variant="caption" color={color.inkSoft}>
          {t('telegramDetailsHint')}
        </Txt>
      </View>
    </View>
  );
}
