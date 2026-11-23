import { useState } from 'react';
import { View } from 'react-native';

import { Button, Gap } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Txt } from '@/components/ui/Txt';
import { joinClinic, type JoinClinicResult, type Observer } from '@/features/cloud/observers';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { color, space } from '@/theme/tokens';

/**
 * Код клиники — те же шесть знаков, что и код приглашения близкого: базе
 * их выдаёт одна функция (0015, create_clinic → generate_invite_code).
 */
const CODE_LENGTH = 6;

type Failure = Extract<JoinClinicResult, { ok: false }>['error'];

/**
 * «Klinika» в настройках пациента: код и одна кнопка.
 *
 * Код ничего не открывает. Он создаёт запрос, который тут же появляется
 * ниже, в «Meni kim koʻradi», с названием клиники и кнопкой «Koʻrib
 * chiqish» — и уже там человек читает, что именно увидит клиника, и решает.
 * Поэтому здесь нет ни согласия, ни списка клиник: один список наблюдателей
 * на весь экран, иначе на вопрос «кто меня видит» было бы два ответа.
 *
 * observers — тот же прочитанный список. Строка «запрос ниже» берётся из
 * него, а не из памяти карточки: после «Ruxsat beraman» или отказа запроса
 * уже нет, а карточка продолжала звать нажать кнопку, которой не осталось.
 */
export function ClinicCard({
  observers,
  onJoined,
}: {
  observers: Observer[];
  onJoined: () => void;
}) {
  const { t } = useT();
  const { prefs, set } = usePrefs();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Название клиники, чей код ввели повторно: она уже подключена. */
  const [already, setAlready] = useState<string | null>(null);

  // Имя на приветственном экране необязательно, а клинике без него не
  // обойтись: в её списке человек был бы карточкой «без имени», и двух
  // таких не отличить. Нет имени — спрашиваем здесь же.
  const savedName = prefs.patientName.trim();
  const patientName = savedName || name.trim();
  // Спрашивать ли имя, решаем один раз при открытии экрана, а не по каждой
  // букве: иначе, когда человек стирает имя в профиле ниже, этот блок
  // появлялся и исчезал над полем, в котором он печатает, и поле прыгало.
  const [askName] = useState(() => !prefs.patientName.trim());

  const clinics = observers.filter((observer) => observer.kind === 'organization');
  const request = clinics.find((observer) => observer.status === 'pending');
  // «Уже подключена» — только про ту клинику, чей код ввели, и только пока
  // она действительно в списке: после «Toʻxtatish» строка обязана исчезнуть,
  // даже если подключена ещё и другая клиника.
  const connected = clinics.some(
    (observer) => observer.status === 'active' && observer.label === already,
  );

  async function submit() {
    setBusy(true);
    setFailure(null);
    setAlready(null);
    try {
      // Сохраняем так же, как профиль в настройках: это то же самое имя.
      if (!savedName) set('patientName', patientName);
      const result = await joinClinic(code, patientName);
      if (result.ok) {
        setCode('');
        if (!result.pending) setAlready(result.clinicName ?? t('clinicSection'));
        onJoined();
      } else {
        setFailure(result.error);
      }
    } catch (error) {
      console.warn('[esla] код клиники не отправлен', error);
      setFailure('failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space(2) }}>
      <Caption>{t('clinicSection')}</Caption>
      <Card tint={color.app}>
        <Txt variant="caption" color={color.inkSoft} style={{ marginBottom: space(3) }}>
          {t('clinicHint')}
        </Txt>
        {askName ? (
          <View style={{ marginBottom: space(3) }}>
            <Input
              label={t('name')}
              value={name}
              onChangeText={setName}
              placeholder="Karim bobo"
              autoCapitalize="words"
            />
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
              {t('clinicNameHint')}
            </Txt>
          </View>
        ) : null}
        <Input
          label={t('clinicCode')}
          value={code}
          onChangeText={(value) => {
            setCode(value.toUpperCase().replace(/\s/g, ''));
            setFailure(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={CODE_LENGTH}
          placeholder="ABC123"
          style={{ letterSpacing: 4 }}
        />
        {/* Ошибка строкой под полем, а не Alert: исправлять её человек будет
            здесь же. «Нет такого кода» и «не дозвонились» — разные слова:
            иначе виноватым оказывается код, и у клиники просят новый. */}
        {failure === 'clinic-not-found' ? (
          <Txt
            variant="caption"
            weight="semibold"
            color={color.roseText}
            style={{ marginTop: space(2) }}
          >
            {t('clinicNotFound')}
          </Txt>
        ) : failure ? (
          <>
            <Txt
              variant="caption"
              weight="semibold"
              color={color.roseText}
              style={{ marginTop: space(2) }}
            >
              {t('clinicFailed')}
            </Txt>
            <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(1) }}>
              {t(failure === 'not-configured' ? 'cloudOffHint' : 'inviteCodeFailedHint')}
            </Txt>
          </>
        ) : null}
        {/* Обе строки живут, только пока это правда по списку наблюдателей:
            запрос ждёт решения — или клиника действительно подключена. */}
        {request ? (
          <Txt variant="body" weight="semibold" style={{ marginTop: space(3) }}>
            {t('clinicRequested', { name: request.label ?? t('clinicSection') })}
          </Txt>
        ) : already && connected ? (
          <Txt variant="body" weight="semibold" style={{ marginTop: space(3) }}>
            {t('clinicAlready', { name: already })}
          </Txt>
        ) : null}
        <Gap size={3} />
        <Button
          label={t('clinicJoin')}
          icon="stethoscope"
          variant="soft"
          onPress={() => void submit()}
          disabled={code.length < CODE_LENGTH || !patientName}
          busy={busy}
        />
      </Card>
    </View>
  );
}
