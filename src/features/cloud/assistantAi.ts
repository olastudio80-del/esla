import { supabase } from './client';
import { ensureCloudIdentity, sessionState } from './sync';

import { recentLines, type AiLine, type AiMedicine } from '@/lib/aiContext';
import type { Lang } from '@/store/prefs';

export type { AiLine } from '@/lib/aiContext';

/**
 * Живой разговор с языковой моделью (Claude): о самочувствии, о лекарствах,
 * о том, что на душе.
 *
 * Модель живёт на сервере: ключ к ней в приложение не попадает. Телефон
 * шлёт серверной функции разговор текстом и получает следующую реплику и
 * запись для истории болезни по всему сказанному — она готова на каждом
 * шаге, потому что человек заканчивает разговор когда захочет. Речь в текст
 * и обратно переводит сам телефон.
 *
 * Наружу уходят слова человека и список его лекарств (название, дозировка,
 * время приёма) — без списка модель не ответит на «что мне пить вечером».
 * Имя и показатели браслета не уходят. И только после отдельного согласия,
 * где всё это названо: его спрашивает экран помощника.
 *
 * Любая неудача — не ошибка для человека: помощник переходит на вопросы с
 * кнопками, которые работают без интернета.
 */

export type AiTurn = {
  /** Что помощник говорит дальше. */
  reply: string;
  /** Человек попрощался: разговор окончен. */
  done: boolean;
  /** Тревожный признак: разговор прекращается, человека направляют за помощью. */
  alarm: boolean;
  feeling: 'good' | 'ok' | 'bad';
  symptoms: string[];
  severity: number | null;
  /** Заметка для врача по всему разговору; пустая, пока о здоровье не говорили. */
  note: string;
};

export type AiFailure =
  /** Нет сети или сервер не ответил. */
  | 'offline'
  /** На сервере нет ключа — разговор с ИИ не включён. */
  | 'not-configured'
  /** Дневной лимит реплик исчерпан. */
  | 'limit'
  | 'failed';

export type AiResult = { ok: true; turn: AiTurn } | { ok: false; reason: AiFailure };

function reasonOf(status: number | undefined): AiFailure {
  if (status === 503) return 'not-configured';
  if (status === 429) return 'limit';
  if (status === undefined) return 'offline';
  return 'failed';
}

/** Что модель знает сверх самих реплик. */
export type AiContext = {
  /** Заметка с прошлого шага: держит то, что из длинного разговора отрезано. */
  note: string;
  medicines: AiMedicine[];
  /** Время на телефоне, «ЧЧ:ММ»: «вечером» у человека — это его вечер. */
  now: string;
};

/**
 * Один шаг разговора.
 *
 * @param lines весь разговор; первая и последняя реплики — человека
 * @param displayName имя для облачной личности, если её ещё нет: серверная
 *   функция пускает только вошедших, и согласие на разговор с ИИ — тот самый
 *   момент, когда личность заводится. Модели имя не передаётся.
 */
export async function askAssistant(
  lines: AiLine[],
  lang: Lang,
  displayName: string | null,
  context: AiContext,
): Promise<AiResult> {
  if (!supabase) return { ok: false, reason: 'not-configured' };

  const session = await sessionState();
  if (session.kind !== 'user') {
    const created = await ensureCloudIdentity('patient', displayName);
    if (!created) return { ok: false, reason: 'offline' };
  }

  try {
    const { data, error } = await supabase.functions.invoke<AiTurn>('esla-assistant', {
      body: {
        lang,
        messages: recentLines(lines),
        note: context.note,
        medicines: context.medicines,
        now: context.now,
      },
    });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      console.warn('[esla] помощник не ответил', status ?? error.message);
      return { ok: false, reason: reasonOf(status) };
    }
    if (!data || typeof data.reply !== 'string' || !data.reply.trim()) {
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, turn: data };
  } catch (error) {
    console.warn('[esla] помощник не ответил', error);
    return { ok: false, reason: 'offline' };
  }
}
