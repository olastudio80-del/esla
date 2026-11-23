import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { lastSyncedAt, requestCheckNow } from '@/features/cloud/checkNow';
import { useT } from '@/i18n';
import { color, space } from '@/theme/tokens';

type Phase = 'idle' | 'waiting' | 'fresh' | 'silent' | 'no-device' | 'failed';

/** Как часто спрашиваем, ответил ли телефон, и сколько ждём всего. */
const POLL_MS = 3_000;
const WAIT_MS = 45_000;

/**
 * Кнопка наблюдателя «Проверить сейчас».
 *
 * Будит телефон пациента и ждёт его ответа. Итог говорится словами: данные
 * обновились или телефон не ответил — выключен, без интернета или усыплён
 * экономией батареи. Пока человек не нажал, под кнопкой ничего нет.
 */
export function CheckNow({ patientId, onFresh }: { patientId: string; onFresh: () => void }) {
  const { t } = useT();
  const [phase, setPhase] = useState<Phase>('idle');
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const check = useCallback(async () => {
    setPhase('waiting');
    const before = await lastSyncedAt(patientId);
    const started = Date.now();
    const sent = await requestCheckNow(patientId);
    if (!alive.current) return;
    if (sent !== 'sent') {
      setPhase(sent);
      return;
    }

    const poll = async () => {
      const now = await lastSyncedAt(patientId);
      if (!alive.current) return;
      // Ответом считается отметка новее той, что была до запроса.
      if (now !== null && now !== before) {
        setPhase('fresh');
        onFresh();
        return;
      }
      if (Date.now() - started > WAIT_MS) {
        setPhase('silent');
        return;
      }
      timer.current = setTimeout(() => void poll(), POLL_MS);
    };
    timer.current = setTimeout(() => void poll(), POLL_MS);
  }, [patientId, onFresh]);

  const message =
    phase === 'waiting'
      ? t('checkNowWaiting')
      : phase === 'fresh'
        ? t('checkNowFresh')
        : phase === 'silent'
          ? t('checkNowSilent')
          : phase === 'no-device'
            ? t('checkNowNoDevice')
            : phase === 'failed'
              ? t('checkNowFailed')
              : null;

  return (
    <View style={{ gap: space(2) }}>
      <Button
        label={t('checkNow')}
        icon="activity"
        variant="soft"
        busy={phase === 'waiting'}
        disabled={phase === 'waiting'}
        onPress={() => void check()}
      />
      {message ? (
        <Txt
          variant="caption"
          weight={phase === 'fresh' ? 'semibold' : undefined}
          color={phase === 'fresh' ? color.sageDeep : color.inkSoft}
          align="center"
        >
          {message}
        </Txt>
      ) : null}
    </View>
  );
}
