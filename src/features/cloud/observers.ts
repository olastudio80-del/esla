import Constants from 'expo-constants';

import { supabase } from './client';
import { ensureCloudIdentity, sessionState, type Loaded } from './sync';
import { uploadPatientState } from './upload';

import { CONSENT_SHA256, CONSENT_VERSION } from '@/lib/consent';
import type { Lang } from '@/store/prefs';

/**
 * Кто видит этого человека — со стороны того, кого видят.
 *
 * Наблюдатель здесь один тип, кто бы он ни был: близкий с приложением,
 * подписчик телеграма, позже клиника. Пациенту нужен один ответ на вопрос
 * «кто меня видит» и одна кнопка, чтобы это прекратить: два списка в разных
 * концах настроек читались как два разных ответа.
 */

export type ObserverKind = 'app' | 'telegram' | 'organization';

export type Observer = {
  kind: ObserverKind;
  /** uuid связи или номер подписки телеграма — строкой, чтобы не различать их здесь. */
  id: string;
  /** Как наблюдатель назвался сам или имя из телеграма. Пусто у старых запросов. */
  label: string | null;
  /** pending — просит, но не видит ничего; active — пациент разрешил. */
  status: 'pending' | 'active';
  requestedAt: string;
  allowedAt: string | null;
  /** Что открывает данное согласие. У запроса пусто. */
  scopes: string[];
  /**
   * По какой версии текста дано действующее согласие. У запроса — null.
   * Отличается от текущей (см. consentOutdated) — наблюдатель видит только
   * названное в прежнем тексте, и человеку предлагают прочитать новый.
   */
  consentVersion: string | null;
};

type Row = {
  kind: string;
  ref_id: string;
  label: string | null;
  status: string;
  requested_at: string;
  allowed_at: string | null;
  scopes: string[] | null;
  consent_version?: string | null;
};

export async function listObservers(): Promise<Loaded<Observer[]>> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  const session = await sessionState();
  // Нет сессии — у телефона нет облачной личности: наружу не уходило
  // ничего, и подключиться к нему никто не мог. Это настоящий ноль.
  if (session.kind === 'none') return { ok: true, value: [] };
  // Вход есть, но проверить его не вышло — обычно нет сети. «Никто не
  // видит» здесь было бы неправдой о том, кого видят.
  if (session.kind === 'unknown') return { ok: false, error: 'failed' };
  // Прежняя личность пропала насовсем: кто видел её, этот телефон уже не
  // узнает и отключить не сможет. Говорим это словами (observersLost).
  if (session.kind === 'lost') return { ok: false, error: 'lost' };

  const { data, error } = await supabase.rpc('esla_my_observers');
  // «Никто не видит» вместо «не смогли узнать» — худшая неправда на экране
  // согласия: человек успокоится ровно тогда, когда проверить нечем.
  if (error) {
    console.warn('[esla] список наблюдателей не получен', error.message);
    return { ok: false, error: 'failed' };
  }
  return {
    ok: true,
    value: ((data ?? []) as Row[]).map((row) => ({
      // Незнакомый вид показываем как наблюдателя в приложении, а не
      // прячем: скрытый из списка наблюдатель — тот, кого нельзя отключить.
      kind: row.kind === 'telegram' || row.kind === 'organization' ? row.kind : 'app',
      id: row.ref_id,
      label: row.label,
      status: row.status === 'active' ? 'active' : 'pending',
      requestedAt: row.requested_at,
      allowedAt: row.allowed_at,
      scopes: row.scopes ?? [],
      consentVersion: row.consent_version ?? null,
    })),
  };
}

/**
 * Чем кончилось «Ruxsat beraman».
 *
 * changed — пока человек читал, запрос изменился (близкий ввёл код заново
 * под другим именем, подписчик сменил имя в телеграме); gone — запроса уже
 * нет (его отменили). Это не сбой сети: повторное нажатие с тем же экраном
 * провалится так же, и человека надо вернуть к списку, а не просить
 * «проверить интернет».
 */
export type AllowResult = 'ok' | 'changed' | 'gone' | 'failed';

/**
 * Разрешить конкретному наблюдателю.
 *
 * В базу уходит не просто «да», а имя, которое было на экране, версия, язык
 * и хэш показанного текста: запись о согласии обязана отвечать, кому и на
 * что именно человек согласился. Сменилось имя, пока он читал, — база
 * откажет, и человек увидит запрос заново.
 *
 * У каждого вида наблюдателя свой текст и своя версия (см. consent.ts).
 */
export async function allowObserver(observer: Observer, lang: Lang): Promise<AllowResult> {
  if (!supabase) return 'failed';
  const { error } = await supabase.rpc('esla_allow_observer', {
    p_kind: observer.kind,
    p_id: observer.id,
    p_label: observer.label,
    p_version: CONSENT_VERSION[observer.kind],
    p_lang: lang,
    p_sha256: CONSENT_SHA256[observer.kind][lang],
    p_app_version: Constants.expoConfig?.version ?? null,
  });
  if (error) {
    console.warn('[esla] согласие не записано', error.message);
    if (error.message.includes('observer_changed')) return 'changed';
    if (error.message.includes('observer_not_found')) return 'gone';
    return 'failed';
  }
  // План приёма уходит наверх сразу, не дожидаясь получасовой паузы главного
  // экрана: по нему сервер замечает неотмеченный приём, и без него первое же
  // «не отметил» не дошло бы до того, кому только что разрешили. Не дошёл —
  // главный экран повторит при следующем открытии: пауза взводится только
  // по доставленному плану. Вместе с планом уходят браслет и место — то,
  // что человек только что разрешил: иначе близкий полчаса смотрел бы на
  // пустые карточки и решил бы, что разрешение не сработало. Отказы
  // uploadPatientState ловит и пишет в журнал сама.
  void uploadPatientState();
  return 'ok';
}

/**
 * Подтвердить текущий текст согласия уже действующему наблюдателю.
 *
 * Раньше новое (место, кислород) открывалось только через «остановить и
 * разрешить заново по новому коду»: связь рвалась, близкий на это время
 * терял всё, а пожилому человеку приходилось снова диктовать код. Здесь
 * связь остаётся, а база закрывает прежнюю запись о согласии и открывает
 * новую — с теми же проверками текста и имени, что у allowObserver.
 *
 * gone — наблюдателя уже нет или он перестал быть действующим: обновлять
 * нечего, и повтор не поможет.
 */
export async function renewObserver(observer: Observer, lang: Lang): Promise<AllowResult> {
  if (!supabase) return 'failed';
  const { error } = await supabase.rpc('esla_renew_observer', {
    p_kind: observer.kind,
    p_id: observer.id,
    p_label: observer.label,
    p_version: CONSENT_VERSION[observer.kind],
    p_lang: lang,
    p_sha256: CONSENT_SHA256[observer.kind][lang],
    p_app_version: Constants.expoConfig?.version ?? null,
  });
  if (error) {
    console.warn('[esla] согласие не обновлено', error.message);
    if (error.message.includes('observer_changed')) return 'changed';
    if (
      error.message.includes('observer_not_found') ||
      error.message.includes('observer_not_active')
    ) {
      return 'gone';
    }
    return 'failed';
  }
  // Только что разрешённое — место, кислород — уходит наверх сразу: иначе
  // близкий до получаса смотрел бы на те же пустые карточки и решил бы, что
  // обновление не сработало.
  void uploadPatientState();
  return 'ok';
}

/**
 * Чем кончился ввод кода клиники.
 *
 * clinic-not-found — такого кода нет: обычная опечатка, а не сбой, и сказать
 * надо именно это, иначе человек будет «проверять интернет» вместо кода.
 */
export type JoinClinicResult =
  | { ok: true; clinicName: string | null; pending: boolean }
  | { ok: false; error: 'not-configured' | 'no-session' | 'clinic-not-found' | 'failed' };

/**
 * Пациент вводит код клиники.
 *
 * Код ничего не открывает — он создаёт ЗАПРОС от имени самого пациента.
 * Дальше тот же путь, что у близкого: запрос появляется в «Meni kim
 * koʻradi», человек читает согласие для клиники и разрешает или нет.
 *
 * Облачная личность заводится здесь, потому что ввод кода — та самая явная
 * просьба человека (см. ensureCloudIdentity). Имя нужно клинике, чтобы
 * отличить пациента в списке; увидит она его только после согласия.
 */
export async function joinClinic(
  code: string,
  displayName: string | null,
): Promise<JoinClinicResult> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  if (!(await ensureCloudIdentity('patient', displayName))) {
    return { ok: false, error: 'no-session' };
  }
  const { data, error } = await supabase.rpc('esla_join_clinic', { p_code: code });
  if (error) {
    const notFound = error.message.includes('clinic_not_found');
    if (!notFound) console.warn('[esla] запрос клинике не создан', error.message);
    return { ok: false, error: notFound ? 'clinic-not-found' : 'failed' };
  }
  const row = (data as { link_status: string; clinic_name: string | null }[] | null)?.[0];
  // Ответ без строки — запрос не создан: «отправлено» сказать нельзя.
  if (!row) return { ok: false, error: 'failed' };
  // Повторный ввод кода уже разрешённой клиники возвращает active.
  return { ok: true, clinicName: row.clinic_name, pending: row.link_status !== 'active' };
}

/**
 * Закрыть доступ или отклонить запрос — одно и то же действие.
 *
 * Запись о согласии закрывает база (триггер на удаление), а данные наверху
 * она стирает по областям, на которые согласия больше нет.
 *
 * Успех — когда наблюдателя больше нет в списке. Ноль удалённых строк сам по
 * себе ничего не говорит: PostgREST считает его успехом, и для человека это
 * было бы «остановлено» про того, кто продолжает видеть. Но если строку уже
 * убрали с другой стороны (близкий отменил запрос, подписчик нажал /stop),
 * то и здесь цель достигнута — перечитываем список и смотрим.
 */
export async function removeObserver(observer: Observer): Promise<boolean> {
  if (!supabase) return false;
  const session = await sessionState();
  if (session.kind !== 'user') return false;
  const userId = session.id;

  const { data, error } =
    observer.kind === 'telegram'
      ? await supabase
          .from('esla_telegram_subscribers')
          .delete()
          .eq('id', Number(observer.id))
          .eq('patient_id', userId)
          .select('id')
      : await supabase
          .from('esla_links')
          .delete()
          .eq('id', observer.id)
          .eq('patient_id', userId)
          .select('id');

  if (error) {
    console.warn('[esla] наблюдатель не отключён', error.message);
    return false;
  }
  if ((data?.length ?? 0) > 0) return true;

  const list = await listObservers();
  return (
    list.ok &&
    !list.value.some((other) => other.kind === observer.kind && other.id === observer.id)
  );
}
