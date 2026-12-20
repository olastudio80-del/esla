import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './client';

import { markCheckinsSynced, unsyncedAlarms } from '@/db/checkins';
import { doseDays, lastDoseId, listDosesForDate, markSynced, unsyncedDoses } from '@/db/doses';
import type { HealthSnapshot, VitalSample } from '@/features/health';
import {
  markLocationShared,
  markLocationUnsent,
  settledLocation,
  wasLocationShared,
} from '@/features/location';
import type { StressReading } from '@/features/stress';
import { addDays, dateKey, parseLocalISO } from '@/lib/date';
import { backgroundSharing, type BackgroundSharing } from '@/lib/place';
import type { StressLevel } from '@/lib/stress';

/**
 * Обмен с облаком для раздела «Ota-onam».
 *
 * Наверх уходит только то, что названо в действующем согласии пациента
 * (см. pushPatientState): названия лекарств со временем приёма, последние
 * показатели браслета, тревожные записи, отметка «был на связи» и место,
 * где человек был, когда телефон последний раз его определил, — без
 * свободного рассказа
 * человека и без сырой вариабельности пульса. Анализы, заключения, диагнозы,
 * аллергии и обычные записи самочувствия остаются на телефоне.
 *
 * Любая ошибка здесь — не повод ломать экран: связь телефонов это
 * дополнение, а напоминания о лекарствах работают без неё.
 */

/**
 * lost — у телефона была облачная личность, и она пропала насовсем (см.
 * sessionState). Это не сбой сети: «попробуйте снова» не поможет никогда,
 * помогает только новый код.
 */
export type CloudError = 'not-configured' | 'no-session' | 'invite-not-found' | 'failed' | 'lost';

/**
 * Ответ чтения из облака.
 *
 * «Ноль» и «не смогли узнать» — принципиально разные ответы на вопрос, с
 * которым ребёнок открывает «Holat». Пустой массив вместо ошибки печатается
 * на экране как спокойствие, поэтому неудача обязана доехать до разметки
 * размеченной, а не превратиться в тишину.
 */
export type Loaded<T> = { ok: true; value: T } | { ok: false; error: CloudError };

export type Patient = {
  id: string;
  /** Пока запрос не подтверждён, имени нет: профиль открывается только по согласию. */
  name: string | null;
  relation: string | null;
  /**
   * Код введён, но пациент ещё не нажал «Ruxsat beraman». Данных нет и быть
   * не должно — экран говорит «ждём», а не «данных нет».
   */
  pending: boolean;
  /**
   * Когда телефон родителя последний раз выходил на связь.
   * Долгое молчание — первый сигнал в лестнице реагирования: ребёнок
   * видит его раньше, чем что-либо успеет случиться.
   */
  lastSeenAt: string | null;
};

export type PatientDose = {
  localId: number;
  name: string;
  dosage: string | null;
  plannedAt: string;
  status: 'planned' | 'taken' | 'missed' | 'skipped';
};

export type PatientVitals = {
  heartRate: number | null;
  heartRateAt: string | null;
  steps: number | null;
  stepsAt: string | null;
  sleepMinutes: number | null;
  sleepAt: string | null;
};

/**
 * Показания, у каждого из которых своя область согласия (0015): кислород,
 * оценка напряжения и место. Поле пустое — строки нет: браслет этого не
 * меряет, оценка ещё не набралась или пациент этого не разрешал. Отличить
 * одно от другого наблюдатель не может и не должен.
 */
export type PatientReadings = {
  oxygen: { value: number; at: string } | null;
  /** Оценка телефона пациента относительно его же обычного, а не диагноз. */
  stress: { level: StressLevel; at: string } | null;
  /**
   * Где человек был, когда телефон последний раз определил место. Не
   * слежение в реальном времени: одна точка со своим временем.
   */
  location: {
    lat: number;
    lon: number;
    accuracyM: number | null;
    place: string | null;
    at: string;
  } | null;
};

export const NO_READINGS: PatientReadings = { oxygen: null, stress: null, location: null };

export type PatientAlarm = {
  id: number;
  symptoms: string[];
  createdAt: string;
  seenAt: string | null;
};

/**
 * Облачная личность этого телефона — это ДВЕ вещи: сессия и строка в
 * esla.profiles с актуальной ролью. Обеспечивалась только первая, и облако
 * молча не работало целиком: на profiles висят внешним ключом все остальные
 * таблицы, а refresh_invite_code, refresh_telegram_code и touch_last_seen —
 * это update ... where id = auth.uid(), то есть без строки они либо кидают
 * profile_not_found, либо не делают ничего и даже не жалуются.
 *
 * Личность создаётся ТОЛЬКО здесь и только по явной просьбе человека: взять
 * код приглашения, получить ссылку на бота, ввести чужой код. Остальное
 * довольствуется тем, что уже есть, — поэтому телефон, который облаком не
 * пользуется, не получает ни профиля, ни анонимного входа, а названия его
 * лекарств наружу не уходят.
 */
let identity: Promise<string | null> | null = null;

/**
 * Есть ли у телефона облачная личность — тремя ответами, а не двумя.
 *
 * none — входа не было никогда: это настоящий ноль, и экран вправе сказать
 * «никто не видит». unknown — вход есть, но проверить его не удалось:
 * просроченный за час токен без сети auth-js обновить не может и отдаёт
 * пустую сессию с ошибкой, хотя в хранилище она лежит. Принять unknown за
 * none значило сказать «вас никто не видит» человеку, которого видят, и
 * молча выбросить его неотправленные тревоги.
 */
export type SessionState =
  | { kind: 'user'; id: string }
  | { kind: 'none' }
  | { kind: 'unknown' }
  | { kind: 'lost' };

/**
 * Была ли у телефона облачная личность.
 *
 * Сессию, которую нельзя продлить (ключ продления отозван, вход удалён),
 * auth-js стирает из хранилища, и следующий getSession отвечает «входа нет»
 * без ошибки — так же, как телефону, который облаком не пользовался
 * никогда. Но у этого телефона на сервере остались наблюдатели, и сказать
 * ему «вас никто не видит» было бы неправдой. Отметка отличает «не было» от
 * «был и пропал»; новый вход по явной просьбе человека её перезаписывает.
 */
const IDENTITY_KEY = 'esla.cloud.identity.v1';
let rememberedId: string | null | undefined;

async function rememberIdentity(id: string): Promise<void> {
  if (rememberedId === id) return;
  rememberedId = id;
  try {
    await AsyncStorage.setItem(IDENTITY_KEY, id);
  } catch (error) {
    console.warn('[esla] отметка облачной личности не сохранена', error);
  }
}

async function storedIdentity(): Promise<string | null> {
  if (rememberedId === undefined) {
    try {
      rememberedId = await AsyncStorage.getItem(IDENTITY_KEY);
    } catch {
      return null;
    }
  }
  return rememberedId;
}

async function hadIdentity(): Promise<boolean> {
  return (await storedIdentity()) !== null;
}

/**
 * Отметить личность, увиденную в хранилище, — но только настоящую.
 *
 * Прежние версии заводили анонимный вход сами, при открытии вкладок, и
 * даже строку профиля — без чьей-либо просьбы. Такой вход — не связь: если
 * он потом пропадёт, человеку, который ни с кем не связывался, нельзя
 * говорить «связь потеряна» и «не отправилось». Поэтому отметку ставит
 * только вход, за которым была настоящая связь: строка links (с любой
 * стороны) или подписчик телеграма. Новую личность отмечает createIdentity.
 * Проверяем один раз за запуск; без сети — при следующем вызове.
 */
const checkedIdentities = new Set<string>();

async function noteIdentity(id: string): Promise<void> {
  const db = supabase;
  if (!db || checkedIdentities.has(id)) return;
  checkedIdentities.add(id);
  if ((await storedIdentity()) === id) return;
  // Строки видны только свои (links_select_own, telegram_subscribers_select_own).
  const [links, subscribers] = await Promise.all([
    db.from('esla_links').select('id').limit(1),
    db.from('esla_telegram_subscribers').select('id').limit(1),
  ]);
  if (links.error || subscribers.error) {
    checkedIdentities.delete(id);
    return;
  }
  if ((links.data?.length ?? 0) > 0 || (subscribers.data?.length ?? 0) > 0) {
    await rememberIdentity(id);
  }
}

/**
 * Сколько раз за этот запуск заводилась новая облачная личность. Тот, кто
 * запомнил что-то про прежнюю (регистрацию push), по этому числу понимает,
 * что запомненное больше не относится к телефону.
 */
let identityGeneration = 0;

export function identityVersion(): number {
  return identityGeneration;
}

/**
 * Текущая личность, если она уже есть. Сама ничего не создаёт.
 *
 * Если личность как раз создаётся на другом экране — ждём её. Иначе два
 * одновременных вызова заводят двух анонимных пользователей:
 * signInAnonymously в auth-js замка не берёт, и выживает тот, кто записался
 * последним, а записи остаются у первого. В базе таких осиротевших входов
 * уже семь на три профиля.
 */
export async function sessionState(): Promise<SessionState> {
  if (!supabase) return { kind: 'none' };
  if (identity) {
    const id = await identity;
    // Создание сорвалось — вход мог и появиться, и нет. Это не «нет».
    return id ? { kind: 'user', id } : { kind: 'unknown' };
  }
  const { data, error } = await supabase.auth.getSession();
  if (data.session) {
    void noteIdentity(data.session.user.id);
    return { kind: 'user', id: data.session.user.id };
  }
  if (error) return { kind: 'unknown' };
  // Входа нет без всякой ошибки, а отметка есть: auth-js стёр сессию,
  // которую нельзя продлить. Повтор не поможет — нужен новый код, и экран
  // должен сказать именно это, а не «проверьте интернет».
  return (await hadIdentity()) ? { kind: 'lost' } : { kind: 'none' };
}

/** Личность или null — там, где «не знаем» и «нет» ведут к одному: не делать. */
export async function ensureSession(): Promise<string | null> {
  const state = await sessionState();
  return state.kind === 'user' ? state.id : null;
}

/** Вход без регистрации плюс строка профиля: пожилой человек не регистрируется. */
export async function ensureCloudIdentity(
  role: 'patient' | 'relative',
  displayName: string | null,
): Promise<string | null> {
  if (!supabase) return null;
  if (identity) return identity;
  identity = createIdentity(role, displayName).finally(() => {
    identity = null;
  });
  return identity;
}

async function createIdentity(
  role: 'patient' | 'relative',
  displayName: string | null,
): Promise<string | null> {
  const db = supabase;
  if (!db) return null;

  const { data, error: sessionError } = await db.auth.getSession();
  // Вход есть, но проверить его не вышло (просроченный токен без сети или
  // минута после неудачного продления). Новый анонимный вход здесь заменил
  // бы прежний: все связи, согласия и подписчики остались бы на старом, и
  // близкие перестали бы получать что-либо. Лучше честное «не вышло».
  if (sessionError) {
    console.warn('[esla] вход не проверен', sessionError.message);
    return null;
  }
  let userId = data.session?.user.id ?? null;
  if (!userId) {
    const { data: created, error } = await db.auth.signInAnonymously();
    if (error) {
      console.warn('[esla] вход не удался', error.message);
      return null;
    }
    userId = created.user?.id ?? null;
    if (!userId) return null;
    identityGeneration += 1;
    // У новой личности согласий нет и быть не может. Всё, что копилось на
    // телефоне до неё (например, пока прежний вход был потерян), наверх
    // уйти не должно: иначе первый же разрешённый наблюдатель получил бы
    // историю, на которую согласия не было.
    await step('накопленное не отброшено', () => dropUnshared(NO_SCOPES));
  }

  // Роль пишем вместе со строкой: её фильтруют claim_invite, link_telegram и
  // обход молчащих. Телефон, который был родственником и стал пациентом,
  // иначе получил бы код, по которому дети не смогут привязаться, и им
  // сказали бы «код неверный».
  const { error } = await db
    .from('esla_profiles')
    .upsert({ id: userId, role, display_name: displayName, updated_at: new Date().toISOString() });

  if (error) {
    console.warn('[esla] профиль не сохранён', error.message);
    return null;
  }
  await rememberIdentity(userId);
  return userId;
}

export type InviteResult =
  | { ok: true; code: string; expiresAt: string }
  | { ok: false; error: CloudError };

/**
 * Новый код приглашения для родителя. Старый сразу перестаёт работать.
 *
 * Роль задаёт сама операция, а не экран: код приглашения просит только тот,
 * за кем следят, и база отдаёт его лишь профилю с role = 'patient'. Имя
 * приходит снаружи, из настроек: подставить здесь null значило бы затереть
 * имя, которым подписаны тревоги близким.
 */
export async function refreshInviteCode(displayName: string | null): Promise<InviteResult> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  if (!(await ensureCloudIdentity('patient', displayName))) {
    return { ok: false, error: 'no-session' };
  }

  const { data, error } = await supabase.rpc('esla_refresh_invite_code');
  if (error || !data?.[0]) {
    console.warn('[esla] код приглашения не выдан', error?.message);
    return { ok: false, error: 'failed' };
  }
  return { ok: true, code: data[0].code, expiresAt: data[0].expires_at };
}

/**
 * Наблюдатель вводит код пациента. Код одноразовый.
 *
 * Код больше не открывает доступ — он отправляет запрос. Пациент увидит у
 * себя имя, которое здесь вписано, и сам решит, разрешить ли. Пока не
 * разрешил, наблюдатель не видит ничего: «код ушёл не тому» ловится раньше,
 * чем данные куда-то уйдут.
 */
export async function claimInvite(
  code: string,
  observerLabel: string,
  displayName: string | null,
): Promise<{ ok: true; pending: boolean } | { ok: false; error: CloudError }> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  // Своя строка профиля нужна раньше чужого кода: links.relative_id смотрит
  // на profiles. Без неё база отказывает, а экран объясняет это человеку
  // как «код неверный или просрочен» — и он требует у родителя новый код
  // до бесконечности.
  if (!(await ensureCloudIdentity('relative', displayName))) {
    return { ok: false, error: 'no-session' };
  }

  const request = () =>
    supabase!.rpc('esla_request_observe', {
      p_code: code,
      p_label: observerLabel,
      p_relation: null,
    });
  let { data, error } = await request();
  // Взаимная блокировка (40P01) — редкая гонка с одновременным отзывом или
  // /stop: база откатывает одну из сторон целиком. Повтор безопасен и почти
  // всегда проходит; без него человек увидел бы «не удалось» на ровном месте.
  if (error?.code === '40P01') ({ data, error } = await request());
  if (error) {
    // Неверный или просроченный код — обычная ситуация, а не сбой.
    const notFound = error.message.includes('invite_not_found');
    return { ok: false, error: notFound ? 'invite-not-found' : 'failed' };
  }
  // Повторный ввод кода уже разрешённым близким возвращает active — тогда
  // ждать нечего.
  const row = (data as { link_status: string }[] | null)?.[0];
  return { ok: true, pending: row?.link_status !== 'active' };
}

/**
 * Отправляет наверх состояние пациента. Вызывается после отметки приёма.
 *
 * Личность здесь не создаётся намеренно: пока человек сам не попросил код,
 * названия его лекарств, время приёма и показатели браслета остаются на
 * телефоне. Облако — это связь с родственником, а не хранилище по умолчанию.
 *
 * true — план приёма и накопленные тревоги дошли до сервера. Только по этому ответу вызывающий
 * взводит получасовую паузу: по плану сервер замечает неотмеченный приём, и
 * пауза, взведённая без плана, оставляла близкого без предупреждения о
 * пропуске на полчаса. Поэтому «отправлять некому» и «не вышло» — false:
 * следующее открытие экрана попробует снова, а разрешение, данное минуту
 * назад, не будет ждать полчаса.
 *
 * Кислород, оценка напряжения и место на этот ответ не влияют: они идут
 * последними, каждое своим шагом, и их неудача не должна ни задерживать
 * тревогу, ни заставлять телефон слать план приёма заново.
 *
 * stress — уже готовая оценка из трёх ступеней. Сама вариабельность пульса
 * (vitals.hrvMs) наверх не уходит ни в каком виде.
 */
export async function pushPatientState(
  vitals: HealthSnapshot | null,
  stress: StressReading | null = null,
  /**
   * background — отправка без человека, из фоновой задачи. Тогда не
   * ставится отметка «был в приложении» (согласие обещает показывать,
   * когда приложение ОТКРЫВАЛИ, и по ней же сервер замечает, что человек
   * давно не заходил) и не ищется место: в фоне оно идёт только своим
   * путём, через «Doim yangilash».
   */
  mode: { background?: boolean } = {},
): Promise<boolean> {
  const db = supabase;
  if (!db) return false;
  const session = await sessionState();
  // Вход есть, но проверить его не смогли (обычно — нет сети). Накопленное
  // не трогаем: отбросить его значило бы потерять тревогу, на которую
  // согласие как раз есть.
  if (session.kind === 'unknown') return false;
  // Личности нет — значит, нет и разрешения. Накопленное отбрасываем сразу:
  // наверх потом уходит только случившееся после «Ruxsat beraman», а не вся
  // история с установки. Потерянная личность — то же самое: прежние
  // согласия этот телефон исполнить уже не может.
  if (session.kind === 'none' || session.kind === 'lost') {
    await step('накопленное не отброшено', () => dropUnshared(NO_SCOPES));
    return false;
  }
  const userId = session.id;

  // Сессия — ещё не согласие. Личность появляется, когда человек берёт код,
  // а смотреть разрешено только после «Ruxsat beraman», и только то, что
  // названо в согласии: в согласии подписчика телеграма браслета нет. База
  // чужого и не примет (restrictive-политики в 0014), но слать заведомо
  // отвергнутое незачем.
  const consents = await activeConsents();
  // Не смогли узнать — не отправляли и ничего не отбрасываем.
  if (consents === null) return false;
  const scopes = consents.scopes;
  await step('накопленное не отброшено', () => dropUnshared(scopes));
  if (scopes.size === 0) return false;

  // Порядок — по цене потери, и каждый шаг отдельно. Тревогу нельзя отложить
  // до следующего открытия экрана, а план приёма можно. Отметка «был на
  // связи» не должна зависеть от плана: раньше одна битая доза делала живой
  // телефон молчащим, и первая ступень лестницы реагирования срабатывала на
  // нашу же поломку.
  const alarmsSent = scopes.has('alarms')
    ? await step('тревога не отправлена', () => pushAlarms(userId))
    : true;
  if (scopes.has('presence') && !mode.background) {
    await step('отметка связи не поставлена', async () => {
      const { error } = await db.rpc('esla_touch_last_seen');
      if (error) throw error;
    });
  }
  const planSent = scopes.has('doses')
    ? await step('план приёма не отправлен', () => pushDoses(userId))
    : false;
  if (vitals && scopes.has('vitals')) {
    await step('показатели браслета не отправлены', () => pushVitals(userId, vitals));
  }
  // Дальше — показания со своими областями согласия. Области проверяем по
  // одной: клинике, например, место не разрешают никогда, а телеграму — ни
  // одно из трёх. База чужого и не примет (0015, reading_consent_guard).
  const oxygen = vitals?.oxygen ?? null;
  if (oxygen && scopes.has('oxygen')) {
    await step('кислород не отправлен', () => pushOxygen(userId, oxygen));
  }
  if (stress && scopes.has('stress')) {
    await step('оценка напряжения не отправлена', () => pushStress(userId, stress));
  }
  // Место — последним: свежую точку телефон ищет несколько секунд, и ждать
  // её не должны ни тревога, ни отметка приёма.
  if (scopes.has('location') && !mode.background) {
    const sent = await step('место не отправлено', () =>
      pushLocation(userId, consents.background),
    );
    // Не ушло — повторит следующее открытие приложения, а не только
    // следующая отправка плана через полчаса (см. locationUnsent).
    await markLocationUnsent(!sent);
  }
  // Застрявшая тревога тоже держит паузу открытой: она не должна ждать
  // полчаса только потому, что план приёма успел уйти.
  return planSent && alarmsSent;
}

/**
 * Отправить наверх одно только место — когда оно изменилось.
 *
 * Вместе с планом приёма место уходило бы не чаще раза в полчаса и только
 * по поводам плана. А телефон чаще не открывают заново, а возвращают из
 * фона: карточка пациента показывала новое место «только что», а близкий
 * продолжал видеть прежнее, хотя подпись у него обещает «место, где
 * приложение открывали в последний раз».
 *
 * Правила те же, что у pushPatientState: личность здесь не создаётся, и без
 * действующего согласия с областью location наверх не уходит ничего. Пустая
 * точка (человек убрал место или закрыл доступ) убирает и строку на сервере.
 * Неудача остаётся в журнале и в отметке locationUnsent: по ней отправку
 * повторяет сама фоновая задача (ещё дважды, с паузой) и следующее
 * открытие приложения, даже если новой точки с тех пор не было.
 *
 * Этим же путём уходит точка, полученная при закрытом приложении (см.
 * locationTask.ts), — и только если каждый, кому место открыто, согласился
 * с текстом, где это сказано (backgroundSharing). Ответ — что удалось
 * узнать об этом правиле: по нему фоновая задача понимает, что обновление
 * пора остановить. null — узнать не вышло (нет сети, нет входа), и это не
 * «можно».
 */
export async function pushLocationChange(): Promise<BackgroundSharing | null> {
  // Сорвалось то, что повтор может исправить: нет сети, сервер не ответил.
  // «Отправлять некому» и «нечего» — не срыв, повторять там нечего.
  let unsent = false;
  try {
    if (!supabase) return null;
    // Убирать нечего — в сеть не ходим: так живёт каждый телефон, где место
    // не включали.
    if (!(await settledLocation()) && !(await wasLocationShared())) return null;
    const session = await sessionState();
    // Личности нет и не было — место не открыто никому. Заводить её здесь
    // нельзя: фоновая задача не вправе делать это за человека.
    if (session.kind === 'none') return 'nobody';
    // Личность пропала насовсем — повтор не поможет, нужен новый код.
    if (session.kind === 'lost') return null;
    unsent = true;
    if (session.kind !== 'user') return null;
    const consents = await activeConsents();
    if (!consents) return null;
    if (consents.scopes.has('location')) await pushLocation(session.id, consents.background);
    unsent = false;
    return consents.background;
  } catch (error) {
    console.warn('[esla] место не отправлено', error);
    unsent = true;
    return null;
  } finally {
    await markLocationUnsent(unsent);
  }
}

/** Шаг отправки: падение одного не забирает с собой остальные. */
async function step(what: string, run: () => Promise<void>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (error) {
    console.warn(`[esla] ${what}`, error);
    return false;
  }
}

const NO_SCOPES: ReadonlySet<string> = new Set();

type Consents = {
  /**
   * Что пациент разрешил видеть хоть кому-то: объединение областей всех
   * действующих согласий. Пустое — разрешений нет.
   */
  scopes: ReadonlySet<string>;
  /** Можно ли отдавать место, полученное при закрытом приложении. */
  background: BackgroundSharing;
};

/**
 * Действующие согласия одним запросом: области и правило фонового места.
 * null — не смогли узнать; это не «нет».
 */
async function activeConsents(): Promise<Consents | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('esla_my_observers');
  if (error) {
    console.warn('[esla] наблюдатели не получены', error.message);
    return null;
  }
  const rows = (data ?? []) as {
    kind: string;
    status: string;
    scopes: string[] | null;
    consent_version?: string | null;
  }[];
  const scopes = new Set<string>();
  for (const row of rows) {
    if (row.status === 'active') for (const scope of row.scopes ?? []) scopes.add(scope);
  }
  return {
    scopes,
    background: backgroundSharing(
      rows.map((row) => ({
        kind: row.kind,
        status: row.status,
        scopes: row.scopes ?? [],
        consentVersion: row.consent_version ?? null,
      })),
    ),
  };
}

/**
 * Отбросить то, что накопилось без разрешения.
 *
 * Помечаем отправленным, а не удаляем: запись остаётся в истории на
 * телефоне, просто наверх она уже не пойдёт. Разрешение действует с минуты
 * «Ruxsat beraman», а не на всю историю с установки. План приёма на
 * ближайшие дни это не задевает — он собирается заново при каждой отправке.
 * Отбрасываем только то, на что согласия нет: тревоги, на которые оно есть,
 * ждут своей отправки.
 */
async function dropUnshared(scopes: ReadonlySet<string>): Promise<void> {
  if (!scopes.has('alarms')) {
    const alarms = await unsyncedAlarms();
    await markCheckinsSynced(alarms.map((alarm) => alarm.id));
  }
  if (!scopes.has('doses')) {
    const doses = await unsyncedDoses();
    await markSynced(doses.map((dose) => dose.id));
  }
}

/**
 * На сколько дней вперёд уходит план приёма.
 *
 * Не только сегодня — иначе сервер узнавал бы о дозе ровно в тот момент,
 * когда человек её отмечает, и не смог бы заметить, что доза осталась
 * неотмеченной. А заметить это должен именно сервер: телефон человека,
 * который перестал открывать приложение, ничего никому не скажет.
 */
const PLAN_DAYS_AHEAD = 7;

/**
 * На сколько дней назад история приёма досылается при каждой отправке.
 *
 * Отмеченные приёмы уходят наверх один раз и помечаются отправленными. Но
 * наверху их может уже не быть: когда человек отзывает доступ у последнего
 * наблюдателя, его строки на сервере стираются, а пометки на телефоне
 * остаются. Новый наблюдатель после этого видел историю только с минуты
 * подключения. Неделя, которую он и так показывает, досылается всегда.
 */
const HISTORY_DAYS_BACK = 7;

async function pushDoses(userId: string): Promise<void> {
  const db = supabase;
  if (!db) return;
  // Номер последней дозы — ДО чтения плана: по нему уборка внизу не тронет
  // дозы, созданные, пока эта отправка шла.
  const lastId = await lastDoseId();
  // Отправляем отмеченные дозы и план на несколько дней вперёд: ребёнок
  // должен видеть не только пропуски, но и то, что приём ещё впереди.
  const today = dateKey();
  const days = Array.from({ length: PLAN_DAYS_AHEAD }, (_, i) => addDays(today, i));
  const [changed, history, ...plan] = await Promise.all([
    unsyncedDoses(),
    doseDays(HISTORY_DAYS_BACK),
    ...days.map((day) => listDosesForDate(day)),
  ]);

  const byLocalId = new Map<number, (typeof changed)[number]>();
  for (const dose of [...history.flatMap((day) => day.doses), ...plan.flat(), ...changed]) {
    byLocalId.set(dose.id, dose);
  }

  // Пустой план — не повод выйти: человек мог убрать единственное
  // лекарство, и его дозы на сервере всё равно надо убрать (ниже).
  if (byLocalId.size > 0) {
    const rows = [...byLocalId.values()].map((dose) => ({
      patient_id: userId,
      local_id: dose.id,
      medication_name: dose.name,
      dosage: dose.dosage,
      planned_at: parseLocalISO(dose.planned_at).toISOString(),
      status: dose.status,
      acted_at: dose.acted_at ? parseLocalISO(dose.acted_at).toISOString() : null,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await db.from('esla_shared_doses').upsert(rows, {
      onConflict: 'patient_id,local_id',
    });
    if (error) throw error;

    await markSynced(changed.map((dose) => dose.id));
  }

  // Убираем с сервера план, которого на телефоне больше нет. Лекарство
  // убрали или изменили — его неотмеченные дозы на телефоне удаляются (а
  // после правки создаются заново, уже с новыми номерами), но наверху
  // прежние строки оставались «planned» навсегда: клиника и близкие видели
  // «не отметил приём» у человека, который принимает всё назначенное.
  // Только неотмеченное и только с начала сегодняшнего дня: всё, что есть
  // на телефоне за эти дни, лежит в плане выше, а прошлое — история приёма.
  // Отдельным шагом: его неудача не должна ни ронять отправку плана, ни
  // мешать отметкам считаться отправленными — уберём в следующий раз.
  //
  // И только номера не новее lastId. Отправки идут и одновременно: человек
  // заводит лекарство, пока уходит план, собранный секундой раньше, — и
  // без этой границы та отправка стёрла бы только что присланные дозы
  // нового лекарства как «лишние». Номера доз на телефоне только растут,
  // поэтому всё созданное позже остаётся выше границы.
  // Доз на телефоне не было никогда — наверху убирать нечего.
  if (lastId === 0) return;
  const dayStart = `${today}T00:00:00`;
  const kept = [...byLocalId.values()]
    .filter((dose) => dose.planned_at >= dayStart)
    .map((dose) => dose.id);
  await step('устаревший план не убран с сервера', async () => {
    let stale = db
      .from('esla_shared_doses')
      .delete()
      .eq('patient_id', userId)
      .eq('status', 'planned')
      .gte('planned_at', parseLocalISO(dayStart).toISOString())
      .lte('local_id', lastId);
    if (kept.length > 0) stale = stale.not('local_id', 'in', `(${kept.join(',')})`);
    const { error } = await stale;
    if (error) throw error;
  });
}

async function pushAlarms(userId: string): Promise<void> {
  if (!supabase) return;
  const alarms = await unsyncedAlarms();
  if (alarms.length === 0) return;

  const { error } = await supabase.from('esla_shared_alarms').upsert(
    alarms.map((alarm) => ({
      patient_id: userId,
      local_id: alarm.id,
      symptoms: alarm.symptoms,
      // Свободный рассказ человека (note) наверх не уходит: перечислить его в
      // согласии честно нельзя — там может оказаться что угодно, от диагноза
      // до чужих имён. Он остаётся в истории на телефоне. Старые версии ещё
      // присылают его, и база обнуляет поле сама (0014, shared_alarms_guard).
      created_at: parseLocalISO(alarm.created_at).toISOString(),
    })),
    { onConflict: 'patient_id,local_id' },
  );
  if (error) throw error;

  await markCheckinsSynced(alarms.map((alarm) => alarm.id));
}

async function pushVitals(userId: string, vitals: HealthSnapshot): Promise<void> {
  if (!supabase) return;
  // Показатель, который сейчас прочитать не вышло (vitals.unread), в строку
  // не кладём: upsert меняет только названные столбцы, и у близких
  // остаётся прежнее значение со своим временем. null уходит, только когда
  // браслет действительно ничего не передал.
  const unread = new Set(vitals.unread ?? []);
  const { error } = await supabase.from('esla_shared_vitals').upsert({
    patient_id: userId,
    ...(unread.has('heartRate')
      ? null
      : {
          heart_rate: vitals.heartRate?.value ?? null,
          heart_rate_at: vitals.heartRate
            ? parseLocalISO(vitals.heartRate.measuredAt).toISOString()
            : null,
        }),
    ...(unread.has('steps')
      ? null
      : {
          steps: vitals.steps?.value ?? null,
          steps_at: vitals.steps ? parseLocalISO(vitals.steps.measuredAt).toISOString() : null,
        }),
    ...(unread.has('sleepMinutes')
      ? null
      : {
          sleep_minutes: vitals.sleepMinutes?.value ?? null,
          sleep_at: vitals.sleepMinutes
            ? parseLocalISO(vitals.sleepMinutes.measuredAt).toISOString()
            : null,
        }),
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/**
 * Строка показания: одна на пациента и вид — последнее значение, не история.
 * Незаполненные поля уходят явным null: прежнее название места не должно
 * остаться при новой точке, для которой его определить не удалось.
 */
async function upsertReading(row: {
  patient_id: string;
  kind: 'oxygen' | 'stress' | 'location';
  measured_at: string;
  value?: number;
  level?: StressLevel;
  lat?: number;
  lon?: number;
  accuracy_m?: number | null;
  place?: string | null;
}): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('esla_shared_readings').upsert(
    {
      value: null,
      level: null,
      lat: null,
      lon: null,
      accuracy_m: null,
      place: null,
      ...row,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'patient_id,kind' },
  );
  if (error) throw error;
}

async function pushOxygen(userId: string, oxygen: VitalSample): Promise<void> {
  // За этими границами — не измерение, а сбой датчика, и база такое не
  // примет (shared_readings_shape). Не шлём вовсе: прежнее значение со
  // своим временем честнее мусора.
  if (!(oxygen.value >= 50 && oxygen.value <= 100)) return;
  await upsertReading({
    patient_id: userId,
    kind: 'oxygen',
    value: Math.round(oxygen.value * 10) / 10,
    measured_at: parseLocalISO(oxygen.measuredAt).toISOString(),
  });
}

async function pushStress(userId: string, stress: StressReading): Promise<void> {
  await upsertReading({
    patient_id: userId,
    kind: 'stress',
    level: stress.level,
    measured_at: parseLocalISO(stress.measuredAt).toISOString(),
  });
}

/**
 * Место: где человек был, когда телефон последний раз его определил.
 *
 * Точку берём уже найденную — главным экраном или, если человек сам включил
 * «Doim yangilash», фоновой задачей. Сама отправка геолокацию не включает и
 * разрешение не спрашивает. Нет точки (человек не включал место,
 * убрал его сам или закрыл доступ насовсем) — убираем и прежнюю с сервера:
 * близкие не должны видеть место, которого на телефоне уже нет. Разовое
 * разрешение, которое система отозвала сама, точку не стирает (см. refresh
 * в location.ts).
 */
async function pushLocation(userId: string, background: BackgroundSharing): Promise<void> {
  if (!supabase) return;
  const sample = await settledLocation();
  if (!sample) {
    // Удаляем, только если что-то отправляли: иначе каждый телефон без
    // включённого места делал бы пустой запрос при каждой отправке.
    if (!(await wasLocationShared())) return;
    const { error } = await supabase
      .from('esla_shared_readings')
      .delete()
      .eq('patient_id', userId)
      .eq('kind', 'location');
    if (error) throw error;
    await markLocationShared(false);
    return;
  }
  // Точка получена при закрытом приложении, а кто-то видит место по
  // прежнему тексту, где обещано только «когда вы открывали приложение».
  // Строка на сервере одна на всех — не отправляем: наверху остаётся
  // прежняя точка со своим временем, а эта живёт на телефоне, пока её не
  // сменит полученная при открытом приложении.
  if (sample.whileClosed && background !== 'allowed') return;
  // Отметку ставим до отправки: если ответ потеряется, а строка дошла,
  // выключенное потом место всё равно будет убрано.
  await markLocationShared(true);
  await upsertReading({
    patient_id: userId,
    kind: 'location',
    lat: sample.lat,
    lon: sample.lon,
    accuracy_m: sample.accuracyM,
    place: sample.place,
    measured_at: parseLocalISO(sample.measuredAt).toISOString(),
  });
}

/** Кого наблюдает это устройство. */
export async function listPatients(): Promise<Loaded<Patient[]>> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  const session = await sessionState();
  // Сессии нет — значит этот телефон ещё ни к кому не привязывался. Это
  // настоящий ноль, а не неизвестность: просить код здесь уместно. А вот
  // вход, который не смогли проверить без сети, — неизвестность: иначе
  // привязанный ребёнок видел бы «родителей нет» и просил новый код.
  if (session.kind === 'none') return { ok: true, value: [] };
  if (session.kind === 'unknown') return { ok: false, error: 'failed' };
  if (session.kind === 'lost') return { ok: false, error: 'lost' };
  const userId = session.id;

  // Два запроса вместо связанной выборки: у представлений нет внешних
  // ключей, и выводить связь автоматически по ним нельзя.
  const { data: links, error: linksError } = await supabase
    .from('esla_links')
    .select('patient_id, relation, status')
    .eq('relative_id', userId);

  if (linksError) {
    console.warn('[esla] список родителей не получен', linksError.message);
    return { ok: false, error: 'failed' };
  }
  if (!links || links.length === 0) return { ok: true, value: [] };

  // Профиль пациента открывается только по его согласию. Запрос, который он
  // ещё не подтвердил, показываем отдельно и без имени: код мог попасть не
  // к тому человеку, и тот не должен узнать даже, к кому.
  const active = links.filter((row) => row.status === 'active');
  const pending = links.filter((row) => row.status !== 'active');

  const byId = new Map<string, { name: string | null; lastSeenAt: string | null }>();
  if (active.length > 0) {
    const { data: profiles, error: profilesError } = await supabase
      .from('esla_profiles')
      .select('id, display_name, last_seen_at')
      .in(
        'id',
        active.map((row) => row.patient_id as string),
      );

    if (profilesError) {
      console.warn('[esla] профили родителей не получены', profilesError.message);
      return { ok: false, error: 'failed' };
    }
    for (const row of profiles ?? []) {
      byId.set(row.id as string, {
        name: row.display_name as string | null,
        lastSeenAt: row.last_seen_at as string | null,
      });
    }
  }

  return {
    ok: true,
    value: [
      ...active
        .filter((row) => byId.has(row.patient_id as string))
        .map((row) => {
          const profile = byId.get(row.patient_id as string)!;
          return {
            id: row.patient_id as string,
            name: profile.name,
            relation: row.relation as string | null,
            lastSeenAt: profile.lastSeenAt,
            pending: false,
          };
        }),
      ...pending.map((row) => ({
        id: row.patient_id as string,
        name: null,
        relation: row.relation as string | null,
        lastSeenAt: null,
        pending: true,
      })),
    ],
  };
}

export async function fetchPatientDoses(
  patientId: string,
  sinceISO: string,
): Promise<Loaded<PatientDose[]>> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  const { data, error } = await supabase
    .from('esla_shared_doses')
    .select('local_id, medication_name, dosage, planned_at, status')
    .eq('patient_id', patientId)
    .gte('planned_at', sinceISO)
    .order('planned_at');

  if (error) {
    console.warn('[esla] приём лекарств не получен', error.message);
    return { ok: false, error: 'failed' };
  }
  return {
    ok: true,
    value: data.map((row) => ({
      localId: row.local_id as number,
      name: row.medication_name as string,
      dosage: row.dosage as string | null,
      plannedAt: row.planned_at as string,
      status: row.status as PatientDose['status'],
    })),
  };
}

export async function fetchPatientVitals(
  patientId: string,
): Promise<Loaded<PatientVitals | null>> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  const { data, error } = await supabase
    .from('esla_shared_vitals')
    .select('*')
    .eq('patient_id', patientId)
    .maybeSingle();

  if (error) {
    console.warn('[esla] показатели браслета не получены', error.message);
    return { ok: false, error: 'failed' };
  }
  // Строки нет — браслет просто ничего не присылал. Это известный ответ.
  if (!data) return { ok: true, value: null };
  return {
    ok: true,
    value: {
      heartRate: data.heart_rate as number | null,
      heartRateAt: data.heart_rate_at as string | null,
      steps: data.steps as number | null,
      stepsAt: data.steps_at as string | null,
      sleepMinutes: data.sleep_minutes as number | null,
      sleepAt: data.sleep_at as string | null,
    },
  };
}

/**
 * Кислород, оценка напряжения и место пациента.
 *
 * Отсутствие строки — известный ответ («не присылал» или «не разрешал»), а
 * отказ базы — нет: вместо него нельзя отдавать пустоту, иначе пропавшее
 * место читалось бы как «человек его выключил».
 */
export async function fetchPatientReadings(patientId: string): Promise<Loaded<PatientReadings>> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  const { data, error } = await supabase
    .from('esla_shared_readings')
    .select('kind, value, level, lat, lon, accuracy_m, place, measured_at')
    .eq('patient_id', patientId);

  if (error) {
    console.warn('[esla] показания пациента не получены', error.message);
    return { ok: false, error: 'failed' };
  }
  const readings: PatientReadings = { oxygen: null, stress: null, location: null };
  for (const row of data ?? []) {
    const at = row.measured_at as string;
    if (row.kind === 'oxygen' && row.value !== null) {
      readings.oxygen = { value: Number(row.value), at };
    } else if (
      row.kind === 'stress' &&
      (row.level === 'low' || row.level === 'medium' || row.level === 'high')
    ) {
      readings.stress = { level: row.level, at };
    } else if (row.kind === 'location' && row.lat !== null && row.lon !== null) {
      readings.location = {
        lat: Number(row.lat),
        lon: Number(row.lon),
        accuracyM: row.accuracy_m === null ? null : Number(row.accuracy_m),
        place: (row.place as string | null) ?? null,
        at,
      };
    }
  }
  return { ok: true, value: readings };
}

export async function fetchPatientAlarms(patientId: string): Promise<Loaded<PatientAlarm[]>> {
  if (!supabase) return { ok: false, error: 'not-configured' };
  const { data, error } = await supabase
    .from('esla_shared_alarms')
    .select('id, symptoms, created_at, seen_at')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
    .limit(10);

  // Пустой список тревог печатается на экране ребёнка как «всё спокойно» —
  // ровно тот ответ, за которым он пришёл. Отдавать его вместо отказа базы,
  // да ещё и молча, нельзя.
  if (error) {
    console.warn('[esla] тревожные записи не получены', error.message);
    return { ok: false, error: 'failed' };
  }
  return {
    ok: true,
    value: data.map((row) => ({
      id: row.id as number,
      symptoms: (row.symptoms as string[]) ?? [],
      createdAt: row.created_at as string,
      seenAt: row.seen_at as string | null,
    })),
  };
}

/**
 * Отметить тревогу увиденной.
 *
 * Отметка живёт в облаке, а не на телефоне ребёнка: детей в семье обычно
 * несколько, и второй не должен звонить следом за первым.
 *
 * Успех — только возвращённая строка. PostgREST на update, не нашедший ни
 * одной строки (чужая тревога, порванная связь, пропавшая сессия),
 * отвечает успехом без ошибки, и кнопка написала бы «увидел» там, где в
 * базе не изменилось ничего.
 */
export async function markAlarmSeen(alarmId: number): Promise<boolean> {
  if (!supabase) return false;
  const userId = await ensureSession();
  if (!userId) return false;

  const { data, error } = await supabase
    .from('esla_shared_alarms')
    .update({ seen_at: new Date().toISOString() })
    .eq('id', alarmId)
    .select('id');

  if (error) {
    console.warn('[esla] тревога не отмечена увиденной', error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

/**
 * Разорвать связь со стороны наблюдателя или отозвать свой запрос.
 * Пациент закрывает доступ из «Meni kim koʻradi» — removeObserver в
 * observers.ts. Запись о согласии в обоих случаях закрывает база
 * (0014, on_link_removed).
 */
export async function unlinkPatient(patientId: string): Promise<boolean> {
  if (!supabase) return false;
  const userId = await ensureSession();
  if (!userId) return false;
  // Удалённую строку просим вернуть: иначе «связь разорвана» значит лишь
  // «запрос дошёл». Родитель исчезал бы из списка и возвращался при
  // обновлении, а тревоги о нём продолжали бы приходить.
  const { data, error } = await supabase
    .from('esla_links')
    .delete()
    .eq('patient_id', patientId)
    .eq('relative_id', userId)
    .select('id');

  if (error) {
    console.warn('[esla] связь не разорвана', error.message);
    return false;
  }
  if ((data?.length ?? 0) > 0) return true;
  // Ноль строк — либо связь уже убрали (пациент отказал, прошлое нажатие
  // успело), либо удалить не дали. Различаем перечитыванием: «не удалось»
  // про связь, которой нет, отправляло человека повторять сделанное.
  const list = await listPatients();
  return list.ok && !list.value.some((patient) => patient.id === patientId);
}
