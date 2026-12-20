import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';

import { VoiceBar } from '@/components/VoiceBar';
import { Button, Gap, Pill } from '@/components/ui/Button';
import { Caption, Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Txt } from '@/components/ui/Txt';
import { addCheckin, lastCheckin, type Checkin, type Feeling } from '@/db/checkins';
import { FEELING_PHRASES, SYMPTOM_PHRASES } from '@/data/answers';
import { AMBULANCE_NUMBER, SYMPTOMS, hasAlarm, symptomById } from '@/data/symptoms';
import { listMedications } from '@/db/medications';
import { askAssistant, type AiFailure, type AiLine, type AiTurn } from '@/features/cloud/assistantAi';
import { cloudConfigured } from '@/features/cloud/client';
import { notifyRelatives } from '@/features/cloud/telegram';
import { pushPatientState } from '@/features/cloud/sync';
import { downloadOfflineModel } from '@/features/voice';
import { useVoiceAsk } from '@/hooks/useVoiceAsk';
import { useT } from '@/i18n';
import { medicinesForAi, worthSaving } from '@/lib/aiContext';
import { dateKey, localISO, timeOf } from '@/lib/date';
import { followUpSteps, type FollowUpStep } from '@/data/followups';
import { checkinNoteLines, type CheckinDetail } from '@/lib/checkinNote';
import { dayLabel } from '@/lib/dayLabel';
import { AI_CONSENT_VERSION, usePrefs } from '@/store/prefs';
import { color, radius, semantic, space } from '@/theme/tokens';

type Step =
  | 'intro'
  | 'feeling'
  | 'symptoms'
  | 'details'
  | 'severity'
  | 'note'
  | 'done'
  | 'alarm'
  /** Согласие на разговор с ИИ: спрашивается один раз. */
  | 'ai-consent'
  /** Живой разговор с ИИ. */
  | 'ai';

/**
 * Помощник, который спрашивает о самочувствии и пишет ответ в мед книжку.
 *
 * Вопросы озвучиваются, ответ распознаётся на самом телефоне — без интернета,
 * без отправки голоса наружу и без языковой модели: на закрытый вопрос
 * достаточно узнать знакомое слово, а свободный рассказ записывается
 * дословно, потому что интерпретировать его мы и не собираемся.
 *
 * Кнопки на экране есть всегда. Распознавание может не понять, язык может
 * быть не установлен, микрофон может быть занят — ни один из этих случаев
 * не должен лишить человека возможности сказать, что ему плохо.
 */
export default function AssistantScreen() {
  const { t, lang } = useT();
  const { prefs, set } = usePrefs();
  const voice = useVoiceAsk();

  const [step, setStep] = useState<Step>('intro');
  const [feeling, setFeeling] = useState<Feeling>('ok');
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [severity, setSeverity] = useState<number | null>(null);
  /** Очередь уточняющих вопросов по выбранным симптомам и ответы на них. */
  const [queue, setQueue] = useState<FollowUpStep[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [details, setDetails] = useState<CheckinDetail[]>([]);
  /** Разговор с ИИ: реплики, набранный ответ, ожидание и причина отказа. */
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiDraft, setAiDraft] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFailure, setAiFailure] = useState<AiFailure | null>(null);
  /** Заметка, которую ИИ написал в конце разговора, — для карточки «записал». */
  const [aiNote, setAiNote] = useState('');
  const [note, setNote] = useState('');
  const [heard, setHeard] = useState<string | null>(null);
  const [previous, setPrevious] = useState<Checkin | null>(null);
  const [saving, setSaving] = useState(false);
  /** Скольким близким дошло предупреждение. null — отправка не удалась. */
  const [notified, setNotified] = useState<number | null | undefined>(undefined);

  // Чтобы вопрос не задавался заново при каждой перерисовке шага.
  // Уточняющих вопросов несколько на один шаг — у каждого своя метка.
  const askedFor = useRef<string | null>(null);
  // Разговор с ИИ читается из колбэков голоса, которые живут дольше одной
  // отрисовки: состояние в них было бы уже устаревшим.
  const aiLinesRef = useRef<AiLine[]>([]);
  // Последний ответ модели: в нём запись по всему разговору на эту минуту.
  // Её и сохраняем, когда человек сам заканчивает разговор.
  const aiLastTurnRef = useRef<AiTurn | null>(null);

  // Только сама функция отмены, а не весь объект голоса. Объект новый при
  // каждой перерисовке, а перерисовку вызывает сам голос (говорю → слушаю):
  // с зависимостью от объекта эффект срабатывал заново и отменял голос в ту
  // же секунду, когда тот начинал говорить.
  const cancelVoice = voice.cancel;
  useFocusEffect(
    useCallback(() => {
      lastCheckin()
        .then(setPrevious)
        .catch((error) => console.warn('[esla] не удалось прочитать опросы', error));
      return () => cancelVoice();
    }, [cancelVoice]),
  );

  const symptomLabel = useCallback(
    (id: string) => {
      const symptom = symptomById(id);
      if (!symptom) return id;
      return lang === 'ru' ? symptom.ru : symptom.uz;
    },
    [lang],
  );

  // Голосовой вопрос на тех шагах, где есть что спросить.
  useEffect(() => {
    if (!voice.enabled) return;
    if (step !== 'feeling' && step !== 'symptoms' && step !== 'details') return;
    const mark = step === 'details' ? `details:${queueIndex}` : step;
    if (askedFor.current === mark) return;
    askedFor.current = mark;

    let alive = true;
    (async () => {
      if (step === 'details') {
        const current = queue[queueIndex];
        if (!current) return;
        const answer = await voice.ask(questionText(current), optionPhrases(current));
        if (!alive) return;
        setHeard(answer.heard);
        if (answer.value) answerDetail(current, answer.value);
        return;
      }

      if (step === 'feeling') {
        const answer = await voice.ask(t('checkinQuestion'), FEELING_PHRASES);
        if (!alive) return;
        setHeard(answer.heard);
        if (answer.value === 'good') {
          void finish('good', [], null);
        } else if (answer.value) {
          setFeeling(answer.value);
          setStep('symptoms');
        }
        return;
      }

      const answer = await voice.ask(t('symptomsQuestion'), SYMPTOM_PHRASES);
      if (!alive) return;
      setHeard(answer.heard);
      if (answer.value) toggleSymptom(answer.value);
    })();

    return () => {
      alive = false;
    };
    // finish и toggleSymptom описаны ниже и стабильны в пределах шага.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, queueIndex, voice.enabled]);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 26,
            backgroundColor: semantic.assistantSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="spark" size={26} color={color.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="subtitle" weight="display">
            {t('assistantTitle')}
          </Txt>
          <Txt variant="caption" color={color.inkSoft}>
            {t('assistantSubtitle')}
          </Txt>
        </View>
      </View>

      {voice.enabled && step !== 'intro' && step !== 'done' && step !== 'alarm' && step !== 'ai-consent' ? (
        <VoiceBar
          state={voice.state}
          partial={voice.partial}
          offline={voice.capabilities.offlineReady}
          onPress={() => void repeatQuestion()}
        />
      ) : null}

      {/* Отказ в доступе к микрофону объясняем: иначе молчание голоса
          читается как сломанное приложение. */}
      {voice.permission === 'denied' ? (
        <Card tint={color.peachSoft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Icon name="mic" size={22} color={color.roseText} />
            <Txt weight="semibold" style={{ flex: 1 }}>
              {t('micDenied')}
            </Txt>
          </View>
          <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
            {t('micDeniedHint')}
          </Txt>
          <Gap size={3} />
          <Button
            label={t('openPhoneSettings')}
            variant="soft"
            onPress={() => void Linking.openSettings()}
          />
        </Card>
      ) : null}

      {heard && step !== 'done' ? (
        <Txt variant="caption" color={color.inkSoft}>
          {t('voiceHeard', { text: heard })}
        </Txt>
      ) : null}

      {step === 'intro' ? (
        <>
          <Card tint={semantic.assistantSoft}>
            <Txt variant="body">{t('assistantWelcome')}</Txt>
            <Gap size={4} />
            <Button label={t('checkinStart')} icon="chat" onPress={start} large />
            {/* Живой разговор — вторым, не главным: вопросы с кнопками
                работают всегда, а ИИ нужен интернет и отдельное согласие. */}
            {cloudConfigured ? (
              <>
                <Gap size={2} />
                <Button label={t('aiStart')} icon="spark" variant="soft" onPress={startAi} />
              </>
            ) : null}
          </Card>

          <View style={{ gap: space(2) }}>
            <Caption>{t('lastCheckin')}</Caption>
            {previous ? (
              <Card>
                <Txt weight="semibold">
                  {dayLabel(lang, previous.created_at, dateKey())} · {timeOf(previous.created_at)}
                </Txt>
                <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
                  {previous.symptoms.length > 0
                    ? previous.symptoms.map(symptomLabel).join(', ')
                    : t('symptomsNone')}
                </Txt>
              </Card>
            ) : (
              <Txt variant="body" color={color.inkSoft}>
                {t('noCheckins')}
              </Txt>
            )}
          </View>

          <VoiceStatusCard />
        </>
      ) : null}

      {step === 'ai-consent' ? (
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('aiConsentTitle')}
          </Txt>
          <Txt variant="body" style={{ marginTop: space(3) }}>
            {t('aiConsentText')}
          </Txt>
          <Gap size={4} />
          <View style={{ gap: space(2) }}>
            <Button
              label={t('aiAgree')}
              onPress={() => {
                set('aiConsent', AI_CONSENT_VERSION);
                beginAi();
              }}
              large
            />
            <Button label={t('aiDecline')} variant="soft" onPress={start} />
          </View>
        </Card>
      ) : null}

      {step === 'ai' ? (
        <Card>
          {aiFailure ? (
            // ИИ не ответил — не тупик: те же вопросы есть кнопками, и они
            // работают без интернета.
            <>
              <Txt variant="subtitle" weight="display">
                {t(aiFailure === 'limit' ? 'aiLimit' : 'aiUnavailable')}
              </Txt>
              <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
                {t('aiUnavailableHint')}
              </Txt>
              <Gap size={4} />
              <Button label={t('aiUseButtons')} onPress={start} large />
            </>
          ) : (
            <>
              {/* Короткая реплика — крупно, как вопрос; длинный рассказ о
                  лекарстве крупным шрифтом занял бы весь экран. */}
              {/* Высота ограничена: после длинного ответа поле для своих слов
                  и кнопки уезжали за край экрана, и чтобы ответить, надо было
                  листать. Длинный ответ листается внутри своей рамки. */}
              <ScrollView
                style={{ maxHeight: 240 }}
                nestedScrollEnabled
                persistentScrollbar
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                contentContainerStyle={{ paddingRight: space(2) }}
              >
                <Txt
                  variant={aiBusy || aiQuestion.length <= 90 ? 'subtitle' : 'body'}
                  weight={aiBusy || aiQuestion.length <= 90 ? 'display' : 'semibold'}
                >
                  {aiBusy ? t('aiThinking') : aiQuestion}
                </Txt>
              </ScrollView>
              <Gap size={3} />
              <Input
                placeholder={t('aiAnswerPlaceholder')}
                value={aiDraft}
                onChangeText={setAiDraft}
                multiline
                style={{ minHeight: 88, textAlignVertical: 'top' }}
              />
              <Gap size={3} />
              <View style={{ gap: space(2) }}>
                <Button
                  label={t('aiSend')}
                  onPress={() => void submitAi(aiDraft)}
                  disabled={aiBusy || aiDraft.trim().length === 0}
                  busy={aiBusy}
                  large
                />
                {/* Микрофон — плашка наверху экрана: вторая такая же кнопка
                    здесь выталкивала «Закончить разговор» за край. */}
                {/* Разговор свободный, и конец у него один — когда человек
                    сам так решил. */}
                <Button
                  label={t('aiFinish')}
                  icon="check"
                  variant="soft"
                  disabled={aiBusy || saving}
                  onPress={() => void endAi()}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={start}
                style={{ alignSelf: 'center', padding: space(3), marginTop: space(2) }}
              >
                <Txt variant="caption" weight="semibold" color={color.inkSoft}>
                  {t('aiUseButtons')}
                </Txt>
              </Pressable>
            </>
          )}
        </Card>
      ) : null}

      {step === 'feeling' ? (
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('checkinQuestion')}
          </Txt>
          <Gap size={4} />
          <View style={{ gap: space(3) }}>
            <Button label={t('feelingGood')} icon="check" onPress={() => void finish('good', [], null)} large />
            <Button
              label={t('feelingOk')}
              variant="soft"
              onPress={() => {
                setFeeling('ok');
                setStep('symptoms');
              }}
              large
            />
            <Button
              label={t('feelingBad')}
              variant="soft"
              onPress={() => {
                setFeeling('bad');
                setStep('symptoms');
              }}
              large
            />
          </View>
        </Card>
      ) : null}

      {step === 'symptoms' ? (
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('symptomsQuestion')}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(4) }}>
            {SYMPTOMS.map((symptom) => (
              <Pill
                key={symptom.id}
                label={lang === 'ru' ? symptom.ru : symptom.uz}
                selected={symptoms.includes(symptom.id)}
                onPress={() => toggleSymptom(symptom.id)}
                // Тревожные состояния подкрашены иначе — их видно до нажатия.
                tint={symptom.alarm ? color.blushSoft : color.lilacSoft}
              />
            ))}
          </View>
          <Gap size={4} />
          <Button label={symptoms.length === 0 ? t('symptomsNone') : t('add')} onPress={afterSymptoms} large />
        </Card>
      ) : null}

      {step === 'details' && queue[queueIndex] ? (
        <Card>
          {/* К какому симптому вопрос — мелко сверху: вопросов несколько, и
              человек должен понимать, о чём его сейчас спрашивают. */}
          {queue[queueIndex].symptom ? (
            <Caption>{symptomLabel(queue[queueIndex].symptom ?? '')}</Caption>
          ) : null}
          <Txt variant="subtitle" weight="display" style={{ marginTop: space(1) }}>
            {questionText(queue[queueIndex])}
          </Txt>
          <View style={{ gap: space(3), marginTop: space(4) }}>
            {queue[queueIndex].question.options.map((item) => (
              <Button
                key={item.id}
                label={lang === 'ru' ? item.ru : item.uz}
                variant="soft"
                onPress={() => answerDetail(queue[queueIndex], item.id)}
                large
              />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => nextDetail()}
            style={{ alignSelf: 'center', padding: space(3), marginTop: space(2) }}
          >
            <Txt variant="caption" weight="semibold" color={color.inkSoft}>
              {t('skip')}
            </Txt>
          </Pressable>
        </Card>
      ) : null}

      {step === 'severity' ? (
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('severityQuestion')}
          </Txt>
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
            {[1, 2, 3, 4, 5].map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={String(value)}
                onPress={() => {
                  setSeverity(value);
                  setStep('note');
                }}
                style={{
                  flex: 1,
                  minHeight: 64,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.sm,
                  backgroundColor: color.peachSoft,
                }}
              >
                <Txt variant="subtitle" weight="displayExtra">
                  {value}
                </Txt>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space(2) }}>
            <Txt variant="caption" color={color.inkSoft}>
              {t('severityLow')}
            </Txt>
            <Txt variant="caption" color={color.inkSoft}>
              {t('severityHigh')}
            </Txt>
          </View>
        </Card>
      ) : null}

      {step === 'note' ? (
        <Card>
          <Txt variant="subtitle" weight="display">
            {t('noteQuestion')}
          </Txt>
          <Gap size={3} />
          <Input
            placeholder={t('notePlaceholder')}
            value={note}
            onChangeText={setNote}
            multiline
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
          {voice.enabled ? (
            <>
              <Gap size={2} />
              {/* Свободный рассказ записывается дословно: понимать его не нужно. */}
              <Button
                label={t('voiceTap')}
                icon="mic"
                variant="soft"
                onPress={() => void dictateNote()}
                busy={voice.state === 'listening'}
              />
            </>
          ) : null}
          <Gap size={4} />
          <Button label={t('save')} onPress={() => void finish(feeling, symptoms, severity)} busy={saving} large />
          <Pressable
            accessibilityRole="button"
            onPress={() => void finish(feeling, symptoms, severity)}
            style={{ alignSelf: 'center', padding: space(3) }}
          >
            <Txt variant="caption" weight="semibold" color={color.inkSoft}>
              {t('skip')}
            </Txt>
          </Pressable>
        </Card>
      ) : null}

      {step === 'done' ? (
        <Card tint={color.sageSoft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Icon name="check" size={28} color={color.sageDeep} strokeWidth={2.6} />
            <Txt variant="subtitle" weight="display" color={color.sageDeep}>
              {t('checkinSaved')}
            </Txt>
          </View>
          {/* Что именно записано — словами, которые прочтёт врач: человек
              видит, что его ответы поняты правильно. */}
          {aiNote ? (
            <Txt variant="bodyLarge" weight="semibold" style={{ marginTop: space(2) }}>
              {aiNote}
            </Txt>
          ) : (
            checkinNoteLines({ symptoms, details, severity }, lang).map((line) => (
              <Txt key={line} variant="bodyLarge" weight="semibold" style={{ marginTop: space(2) }}>
                {line}
              </Txt>
            ))
          )}
          <Txt variant="body" color={color.ink} style={{ marginTop: space(3) }}>
            {t('checkinSavedHint')}
          </Txt>
          <Gap size={4} />
          <Button label={t('historyTitle')} icon="file" variant="soft" onPress={() => router.push('/history')} />
          {/* Вернуться к началу: раньше с этой карточки нельзя было начать
              новый опрос, пока приложение не перезапустят. */}
          <Gap size={2} />
          <Button label={t('checkinAgain')} variant="ghost" onPress={() => setStep('intro')} />
        </Card>
      ) : null}

      {step === 'alarm' ? <AlarmCard notified={notified} /> : null}

      {step !== 'intro' && step !== 'alarm' ? (
        <Txt variant="caption" color={color.inkSoft} align="center">
          {t('assistantDisclaimer')}
        </Txt>
      ) : null}
    </Screen>
  );

  /** Живой разговор: сначала согласие, если его ещё не давали. */
  function startAi() {
    voice.cancel();
    if (prefs.aiConsent === AI_CONSENT_VERSION) beginAi();
    else setStep('ai-consent');
  }

  function beginAi() {
    const opening = t('aiOpening');
    aiLinesRef.current = [];
    aiLastTurnRef.current = null;
    setAiQuestion(opening);
    setAiDraft('');
    setAiFailure(null);
    setAiNote('');
    setHeard(null);
    setSymptoms([]);
    setDetails([]);
    setSeverity(null);
    setStep('ai');
    // Первую фразу говорит сам телефон: ждать сервер ради приветствия незачем.
    if (voice.enabled) void listenAi(opening);
  }

  /** Произнести реплику (если она дана), выслушать ответ и отправить его. */
  async function listenAi(question?: string) {
    const answer = await voice.dictate(question);
    if (answer && answer.trim()) await submitAi(answer, aiLinesRef.current);
  }

  async function submitAi(text: string, base: AiLine[] = aiLinesRef.current) {
    const answer = text.trim();
    if (!answer || aiBusy) return;
    voice.cancel();
    const lines: AiLine[] = [...base, { role: 'user', text: answer }];
    aiLinesRef.current = lines;
    setAiDraft('');
    setHeard(answer);
    setAiBusy(true);
    // Список лекарств читаем каждый раз: запрос местный и быстрый, а человек
    // мог добавить лекарство посреди разговора.
    const medicines = medicinesForAi(await listMedications().catch(() => []));
    const result = await askAssistant(lines, lang, prefs.patientName || null, {
      note: aiLastTurnRef.current?.note ?? '',
      medicines,
      now: timeOf(localISO()),
    });
    setAiBusy(false);
    if (!result.ok) {
      setAiFailure(result.reason);
      return;
    }
    const { turn } = result;
    aiLastTurnRef.current = turn;
    // Тревожный признак обрывает разговор, даже если модель флаг не поставила.
    if (turn.done || turn.alarm || hasAlarm(turn.symptoms)) {
      await finishAi(turn);
      return;
    }
    const next: AiLine[] = [...lines, { role: 'assistant', text: turn.reply }];
    aiLinesRef.current = next;
    setAiQuestion(turn.reply);
    if (voice.enabled) void listenAi(turn.reply);
  }

  /** Человек сам закончил разговор: сохранить то, что модель записала к этой минуте. */
  async function endAi() {
    voice.cancel();
    const last = aiLastTurnRef.current;
    if (!last) {
      setStep('intro');
      return;
    }
    // Прощальной фразы тут нет: последняя реплика модели уже прозвучала.
    await finishAi({ ...last, reply: '' });
  }

  /** Записать итог разговора с ИИ — так же, как итог опроса с кнопками. */
  async function finishAi(turn: AiTurn) {
    if (saving) return;
    // Поговорили о внуках и погоде — в историю болезни писать нечего.
    if (!worthSaving(turn) && !hasAlarm(turn.symptoms)) {
      setStep('intro');
      if (voice.enabled && turn.reply) void voice.say(turn.reply);
      return;
    }
    setSaving(true);
    try {
      // Тревожный признак решает и сам список симптомов: модель могла его
      // назвать, а флаг не поставить.
      const alarm = turn.alarm || hasAlarm(turn.symptoms);
      await addCheckin({
        feeling: alarm ? 'bad' : turn.feeling,
        symptoms: turn.symptoms,
        severity: alarm ? null : turn.severity,
        note: turn.note || null,
        source: 'ai',
        alarm,
      });
      setSymptoms(turn.symptoms);
      setSeverity(alarm ? null : turn.severity);
      setDetails([]);
      setAiNote(turn.note);
      setPrevious(await lastCheckin());
      setStep(alarm ? 'alarm' : 'done');
      if (alarm) {
        void pushPatientState(null);
        void notifyRelatives({ symptoms: turn.symptoms, lang }).then(setNotified);
      } else if (voice.enabled && turn.reply) {
        // Прощальная фраза — голосом, слушать после неё уже нечего.
        void voice.say(turn.reply);
      }
    } catch (error) {
      console.warn('[esla] итог разговора не записан', error);
      setAiFailure('failed');
    } finally {
      setSaving(false);
    }
  }

  function start() {
    setAiNote('');
    setAiFailure(null);
    setFeeling('ok');
    setSymptoms([]);
    setSeverity(null);
    setQueue([]);
    setQueueIndex(0);
    setDetails([]);
    setNote('');
    setHeard(null);
    askedFor.current = null;
    setStep('feeling');
  }

  function questionText(current: FollowUpStep): string {
    return lang === 'ru' ? current.question.ru : current.question.uz;
  }

  /** Что телефон должен узнать в ответе: подписи кнопок и разговорные варианты. */
  function optionPhrases(current: FollowUpStep) {
    return current.question.options.map((item) => ({
      value: item.id,
      phrases: [item.uz, item.ru, ...(item.phrases ?? [])],
    }));
  }

  function answerDetail(current: FollowUpStep, answer: string) {
    voice.cancel();
    setDetails((prev) => [
      // Повторный ответ на тот же вопрос заменяет прежний.
      ...prev.filter(
        (item) => !(item.symptom === current.symptom && item.question === current.question.id),
      ),
      { symptom: current.symptom, question: current.question.id, answer },
    ]);
    nextDetail();
  }

  /** К следующему уточнению, а после последнего — к выраженности. */
  function nextDetail() {
    voice.cancel();
    setHeard(null);
    if (queueIndex + 1 < queue.length) setQueueIndex(queueIndex + 1);
    else setStep('severity');
  }

  function toggleSymptom(id: string) {
    setSymptoms((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function afterSymptoms() {
    // Тревожный симптом прекращает опрос: расспрашивать дальше о
    // «выраженности» нельзя, человека нужно направить к врачу.
    if (hasAlarm(symptoms)) {
      void finish(feeling, symptoms, null, true);
      return;
    }
    if (symptoms.length === 0) {
      void finish('good', [], null);
      return;
    }
    // Сначала уточнения — «где именно», «с какого времени», — потом
    // выраженность: из ответов складывается заметка для врача.
    const steps = followUpSteps(symptoms);
    setQueue(steps);
    setQueueIndex(0);
    setDetails([]);
    askedFor.current = null;
    setStep(steps.length > 0 ? 'details' : 'severity');
  }

  /** Повторить вопрос голосом — человек мог не расслышать. */
  async function repeatQuestion() {
    if (voice.state !== 'idle') {
      voice.cancel();
      return;
    }
    askedFor.current = null;
    if (step === 'feeling') {
      const answer = await voice.ask(t('checkinQuestion'), FEELING_PHRASES);
      setHeard(answer.heard);
      if (answer.value === 'good') void finish('good', [], null);
      else if (answer.value) {
        setFeeling(answer.value);
        setStep('symptoms');
      }
    } else if (step === 'symptoms') {
      const answer = await voice.ask(t('symptomsQuestion'), SYMPTOM_PHRASES);
      setHeard(answer.heard);
      if (answer.value) toggleSymptom(answer.value);
    } else if (step === 'details') {
      const current = queue[queueIndex];
      if (!current) return;
      const answer = await voice.ask(questionText(current), optionPhrases(current));
      setHeard(answer.heard);
      if (answer.value) answerDetail(current, answer.value);
    } else if (step === 'ai') {
      // Только слушаем: ответ уже прозвучал, и перечитывать длинный рассказ
      // о лекарстве ради одного слова в ответ незачем.
      if (!aiBusy && !aiFailure) await listenAi();
    } else {
      await dictateNote();
    }
  }

  async function dictateNote() {
    const text = await voice.dictate();
    if (text) setNote((prev) => (prev ? `${prev} ${text}` : text));
  }

  async function finish(
    value: Feeling,
    selected: string[],
    severityValue: number | null,
    alarm = false,
  ) {
    if (saving) return;
    setSaving(true);
    voice.cancel();
    try {
      await addCheckin({
        feeling: alarm ? 'bad' : value,
        symptoms: selected,
        severity: severityValue,
        note: note || null,
        source: voice.enabled ? 'assistant' : 'manual',
        // Уточнения есть только у обычного опроса: тревожный обрывается раньше.
        details: alarm ? [] : details,
        alarm,
      });
      setPrevious(await lastCheckin());
      setStep(alarm ? 'alarm' : 'done');
      // Тревожная запись уходит родственнику, обычная остаётся на телефоне.
      if (alarm) {
        void pushPatientState(null);
        // Сообщение в телеграм — отдельно от выгрузки: экран в приложении
        // ребёнок может и не открыть, а уведомление придёт само.
        void notifyRelatives({ symptoms: selected, lang }).then(setNotified);
      }
    } catch (error) {
      console.warn('[esla] не удалось записать самочувствие', error);
    } finally {
      setSaving(false);
    }
  }
}

/** Тревожное состояние: единственное действие — позвонить за помощью. */
function AlarmCard({ notified }: { notified: number | null | undefined }) {
  const { t } = useT();
  return (
    <Card tint={semantic.danger}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(3) }}>
        <Icon name="alert" size={28} color={color.card} strokeWidth={2.4} />
        <Txt variant="subtitle" weight="display" color={color.card} style={{ flex: 1 }}>
          {t('alarmTitle')}
        </Txt>
      </View>
      <Txt variant="body" color={color.card} style={{ marginTop: space(3), opacity: 0.95 }}>
        {t('alarmHint')}
      </Txt>
      <Gap size={4} />
      <Button
        label={t('callAmbulance', { number: AMBULANCE_NUMBER })}
        icon="call"
        variant="soft"
        onPress={() => void Linking.openURL(`tel:${AMBULANCE_NUMBER}`)}
        large
      />

      {/*
        Пока отправка идёт, строки нет: человеку в этот момент важна кнопка
        вызова, а не отчёт о рассылке.

        Ноль получателей тоже молчит. Раньше здесь писали «никто не подписан»
        — сразу после того, как человек сказал, что у него болит в груди.
        Технически верно, а по-человечески это удар в худшую секунду, и для
        того, у кого близких нет вовсе, он повторяется каждый раз. Что делать,
        на экране и так написано: врач и 103.

        Неудача отправки — другое дело: там есть кому прийти, и повторить
        стоит, поэтому про неё говорим.
      */}
      {notified === undefined || notified === 0 ? null : (
        <Txt variant="caption" color={color.card} style={{ marginTop: space(3), opacity: 0.95 }}>
          {notified === null
            ? t('telegramTestFailed')
            : t('telegramAlarmSent', { count: String(notified) })}
        </Txt>
      )}
    </Card>
  );
}

/** Что телефон умеет с голосом — и как сделать, чтобы работал без интернета. */
function VoiceStatusCard() {
  const { t } = useT();
  const { prefs } = usePrefs();
  const voice = useVoiceAsk();
  const [requested, setRequested] = useState(false);

  if (!voice.capabilities.recognition || !voice.capabilities.localeSupported) {
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <Icon name="mic" size={22} color={color.inkSoft} />
          <Txt weight="semibold" style={{ flex: 1 }}>
            {t('voiceNotSupported')}
          </Txt>
        </View>
        <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
          {t('voiceNotSupportedHint')}
        </Txt>
      </Card>
    );
  }

  if (voice.capabilities.offlineReady) {
    return (
      <Card tint={color.sageSoft}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <Icon name="mic" size={22} color={color.sageDeep} />
          <Txt weight="semibold" color={color.sageDeep} style={{ flex: 1 }}>
            {t('voiceOfflineReady')}
          </Txt>
        </View>
      </Card>
    );
  }

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <Icon name="mic" size={22} color={color.inkSoft} />
        <Txt weight="semibold" style={{ flex: 1 }}>
          {t('voiceOnlineOnly')}
        </Txt>
      </View>
      <Txt variant="caption" color={color.inkSoft} style={{ marginTop: space(2) }}>
        {t('voiceDownloadHint')}
      </Txt>
      <Gap size={3} />
      <Button
        label={t('voiceDownloadModel')}
        variant="soft"
        disabled={requested}
        onPress={() => {
          setRequested(true);
          void downloadOfflineModel(prefs.lang);
        }}
      />
    </Card>
  );
}
