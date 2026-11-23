import { supabase } from './client';
import { ensureCloudIdentity, ensureSession, sessionState, type CloudError } from './sync';

import { symptomById } from '@/data/symptoms';
import type { Lang } from '@/store/prefs';

/**
 * Уведомления близким через телеграм.
 *
 * Почему телеграм, а не push: обычные уведомления требуют Firebase или
 * учётной записи Expo, а для iPhone ещё и платного аккаунта Apple.
 * Родственнику же не нужно ставить приложение вовсе — он открывает ссылку
 * и нажимает «Start».
 *
 * Токена бота здесь нет и быть не может: всё, что связано с телеграмом,
 * происходит на сервере. Приложение только говорит «случилась тревога»
 * своим же токеном входа, а кому писать — решает сервер.
 */

export type TelegramLink = {
  code: string;
  expiresAt: string;
  /** Готовая ссылка для близкого. null, если бот ещё не настроен. */
  url: string | null;
};

/**
 * Имя бота спрашиваем у сервера и запоминаем на время запуска.
 *
 * Прописать его в настройках приложения было бы проще, но тогда смена бота
 * требовала бы пересборки APK у всех, у кого он уже установлен.
 */
let botUsername: string | null | undefined;

async function fetchBotUsername(): Promise<string | null> {
  if (botUsername !== undefined) return botUsername;
  if (!supabase) return null;

  try {
    const { data } = await supabase.functions.invoke<{ username: string | null }>(
      'telegram-bot/info',
      { method: 'GET' },
    );
    botUsername = data?.username ?? null;
  } catch (error) {
    // Неудачу не запоминаем: отрицательный ответ жил бы до перезапуска
    // приложения, то есть дольше своей причины — пропавшей на минуту сети, —
    // и на экране писали бы «бот не настроен» про настроенного бота.
    console.warn('[esla] имя бота не получено', error);
    return null;
  }
  return botUsername;
}

export type TelegramLinkResult =
  | { ok: true; link: TelegramLink }
  | { ok: false; error: CloudError };

/**
 * Новый код подписки и ссылка, которую можно переслать близкому.
 *
 * Роль здесь та же, что у кода приглашения: ссылку на бота просит тот, за
 * кем следят. Без строки профиля база отвечала profile_not_found, ошибка
 * уходила в console.warn, и человек видел, как кнопка домигивает и ничего
 * не происходит — а без кода подписки у бота не появляется ни одного
 * подписчика, то есть надёжный канал проекта не работал вовсе.
 */
export async function refreshTelegramLink(
  displayName: string | null,
): Promise<TelegramLinkResult> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  if (!(await ensureCloudIdentity('patient', displayName))) {
    return { ok: false, error: 'no-session' };
  }

  const { data, error } = await supabase.rpc('esla_refresh_telegram_code');
  if (error || !data?.[0]) {
    console.warn('[esla] код подписки не выдан', error?.message);
    return { ok: false, error: 'failed' };
  }

  const code = data[0].code as string;
  const username = await fetchBotUsername();
  return {
    ok: true,
    link: {
      code,
      expiresAt: data[0].expires_at as string,
      url: username ? `https://t.me/${username}?start=${code}` : null,
    },
  };
}

/** Погасить код досрочно. Уже подписанные остаются подписанными. */
export async function revokeTelegramLink(): Promise<boolean> {
  if (!supabase) return false;
  const userId = await ensureSession();
  if (!userId) return false;

  const { error } = await supabase.rpc('esla_revoke_telegram_code');
  if (error) {
    console.warn('[esla] код подписки не погашен', error.message);
    return false;
  }

  // Функция возвращает void, а внутри это update ... where id = auth.uid():
  // без строки профиля она не делает ничего и не жалуется. Перечитываем,
  // потому что «код погашен» должно означать, что кода больше нет.
  const { data } = await supabase
    .from('esla_profiles')
    .select('telegram_code')
    .eq('id', userId)
    .maybeSingle();
  return data ? data.telegram_code === null : false;
}

// Кто подписан, отвечает «Meni kim koʻradi» (observers.ts): подписчик
// телеграма — такой же наблюдатель, и пациент разрешает и отключает его там
// же, где близкого из приложения. Прежний список здесь молча превращал сбой
// сети в «никто не подписан».

/** Писать ли в сообщении сам симптом. */
export async function getTelegramDetails(): Promise<boolean> {
  if (!supabase) return true;
  const userId = await ensureSession();
  if (!userId) return true;

  const { data } = await supabase
    .from('esla_profiles')
    .select('telegram_details')
    .eq('id', userId)
    .maybeSingle();

  // Молчание базы трактуем как «подробности нужны»: предупреждение без
  // причины бесполезно, а человек своего выбора ещё не делал.
  return data?.telegram_details !== false;
}

export async function setTelegramDetails(on: boolean): Promise<boolean> {
  if (!supabase) return false;
  const userId = await ensureSession();
  if (!userId) return false;

  // Строку просим вернуть: PostgREST на update без единой подходящей
  // строки (профиля ещё нет — личность создаётся только по просьбе
  // человека) отвечает успехом. Выключатель выглядел сохранённым, сервер
  // читал значение по умолчанию и симптом всё равно уходил в телеграм —
  // ровно то, что человек только что запретил.
  const { data, error } = await supabase
    .from('esla_profiles')
    .update({ telegram_details: on, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select('id');

  if (error) {
    console.warn('[esla] выключатель подробностей не сохранён', error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

/**
 * Разослать тревогу близким. Возвращает число доставленных сообщений,
 * либо null, если отправить не удалось вовсе.
 *
 * Симптомы передаём уже словами, а не кодами: словарь живёт в приложении,
 * и дублировать его на сервере значило бы расходиться с ним при каждой
 * правке. Свободный рассказ человека не уходит никуда: ни в уведомления,
 * ни в облако (см. pushAlarms).
 */
export async function notifyRelatives(options: {
  symptoms: string[];
  lang: Lang;
  /** Проверка связи: доходит ли сообщение. */
  test?: boolean;
}): Promise<number | null> {
  if (!supabase) return null;
  // Без облачной личности получателей не существует: ноль — это правда, а
  // null сказал бы «связь сломалась». Человеку в тревожном состоянии нельзя
  // объяснять нашей поломкой то, чего он просто не настраивал. Но вход,
  // который не смогли проверить без сети, — не ноль: у человека есть кому
  // писать, и экран тревоги должен сказать, что сообщение не ушло.
  const session = await sessionState();
  if (session.kind === 'none') return 0;
  // Не проверили вход или потеряли его — сообщение не ушло, хотя получатели
  // у человека, возможно, есть. Это «не отправилось», а не «некому».
  if (session.kind !== 'user') return null;

  const labels = options.symptoms
    .map((id) => symptomById(id))
    .filter((symptom): symptom is NonNullable<typeof symptom> => Boolean(symptom))
    .map((symptom) => (options.lang === 'ru' ? symptom.ru : symptom.uz));

  try {
    const { data, error } = await supabase.functions.invoke<{ sent: number }>('notify-relatives', {
      body: { symptoms: labels, lang: options.lang, test: options.test === true },
    });
    if (error) {
      console.warn('[esla] тревога не отправлена', error.message);
      return null;
    }
    return data?.sent ?? 0;
  } catch (error) {
    console.warn('[esla] тревога не отправлена', error);
    return null;
  }
}
