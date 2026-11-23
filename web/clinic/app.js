// Сайт клиники: вход, сводка и карточки пациентов.
//
// ПРАВИЛО БЕЗОПАСНОСТИ. Всё, что пришло с сервера (название клиники, имена,
// показатели, идентификаторы симптомов), попадает на страницу только через
// textContent и createElement. innerHTML и его родственников в файле нет:
// имя пациента — это текст, который он ввёл сам, и оно не должно стать
// разметкой на экране клиники.
//
// ЧТО ВИДИТ САЙТ. Данные дают только две функции сервера: esla_clinic_info и
// esla_clinic_patients (supabase/migrations/0015_esla_clinic.sql). Обе сами
// решают, чей это вход и что пациент разрешил; сайт ничего не фильтрует и
// ничего лишнего не просит. Третья, esla_claim_clinic_invite (0016), данных
// не отдаёт: она привязывает вход через Google к клинике, которую завели на
// эту почту заранее.

import {
  REFRESH_EVERY_MS,
  SUPABASE_JS_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from './config.js';
import { demoClinicsMany, demoInfo, demoMany, demoPatients } from './demo.js';
import { GROUPS, countGroups, filterPatients, needsAttention, overallOf } from './filter.js';
import {
  agoParts,
  groupDigits,
  hasCyrillic,
  isOlderThan,
  sleepParts,
  toNumber,
  toTime,
} from './format.js';
import { DEFAULT_LANG, LANGS, STRINGS, SYMPTOMS, fill } from './i18n.js';

const query = new URLSearchParams(window.location.search);
/** Демо: панель на выдуманных пациентах, без входа и без сети. */
const DEMO = query.get('demo') === '1';
/** Демо с отказом: первое обновление проходит, следующие падают — чтобы
    посмотреть, что видит сотрудник, когда пропал интернет. */
const DEMO_FAIL = DEMO && query.get('fail') === '1';
// ?demo=1&admin=1 — страница владельца с выдуманными клиниками.
const DEMO_ADMIN = DEMO && query.get('admin') === '1';

const LANG_KEY = 'esla-clinic-lang';
// Свой ключ хранения: на одном адресе может жить и другой сайт на Supabase.
const AUTH_STORAGE_KEY = 'esla-clinic-auth';

// Всё, что сервер входа может дописать к адресу страницы, возвращая человека
// после Google: одноразовый код, ошибку, а при чужой или старой ссылке — и
// сами ключи доступа. В адресной строке этому оставаться незачем.
const AUTH_RETURN_PARAMS = [
  'code',
  'sb_flow_id',
  'state',
  'error',
  'error_code',
  'error_description',
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
  'token_type',
  'provider_token',
  'provider_refresh_token',
  'type',
];

// Пульс, кислород и напряжение старше суток, сон и шаги старше полутора —
// уже не «сейчас». Такие показания остаются на карточке, но приглушаются.
const FRESH_HOURS = 24;
const DAILY_FRESH_HOURS = 36;

const state = {
  lang: readLang(),
  /** boot | login | notClinic | dashboard | admin | broken */
  view: 'boot',
  info: null,
  /** null — ещё ни разу не загрузили; [] — пациентов действительно нет. */
  patients: null,
  /** Что набрано в поиске и какая группа выбрана на панели клиники. */
  search: '',
  group: 'all',
  updatedAt: null,
  triedAt: 0,
  refreshing: false,
  refreshFailed: false,
  loginBusy: false,
  loginError: null,
  /** Каким входом заняты кнопки и к какому относится ошибка: password | google. */
  loginVia: 'password',
  /** Страница владельца: список клиник, занятость, итог последнего действия
      и то, что набрано в полях (страница перестраивается целиком). */
  clinics: null,
  adminBusy: false,
  adminError: null,
  adminNote: null,
  adminDraft: {},
  /** Почта вошедшего. Нужна одному экрану — «вход не привязан к клинике». */
  email: null,
  /** Растёт при выходе: ответ, пришедший после выхода, выбрасывается. */
  session: 0,
  /** Человек сам нажал «Выйти». Пока он не войдёт заново сам — почтой и
      паролем здесь или через Google (тот открывает страницу заново, и отметка
      сбрасывается вместе с ней), — никакое событие библиотеки панель с
      пациентами не вернёт. */
  signedOut: false,
};

/** Клиент Supabase. В демо остаётся null — библиотека даже не загружается. */
let supabase = null;

/** Незавершённый выход. Вход ждёт его, чтобы запоздалая уборка сохранённой
    сессии не стёрла уже новый вход. */
let leaving = Promise.resolve();

/** После входа ещё не спрашивали сервер, не ждёт ли эту почту клиника. */
let claimPending = false;

/** Узлы панели с данными, которые фоновое обновление меняет на месте.
    null — панели с данными на экране нет (вход, первая загрузка, ошибка). */
let live = null;

// ── Мелочи ───────────────────────────────────────────────────────────────

function readLang() {
  // Хранилище бывает закрыто (частный режим, запрет в настройках) — тогда
  // просто русский, страница от этого ломаться не должна.
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    return LANGS.includes(saved) ? saved : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

function saveLang(lang) {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Не запомнится — не страшно: язык переключается одной кнопкой.
  }
}

function t(key, values) {
  const text = STRINGS[state.lang][key] ?? STRINGS[DEFAULT_LANG][key] ?? key;
  return values ? fill(text, values) : text;
}

/** Элемент с классом и текстом. Текст всегда уходит в textContent. */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

/** Заголовок или крупное число: шрифт выбирается по самому тексту. */
function display(tag, className, text) {
  const node = el(tag, `display ${className}`, text);
  if (hasCyrillic(text)) node.classList.add('cyr');
  return node;
}

function button(className, text, key, onClick) {
  const node = el('button', className, text);
  node.type = 'button';
  node.dataset.key = key;
  node.addEventListener('click', onClick);
  return node;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Часы и минуты по времени компьютера клиники. */
function clock(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Точное время показания — для подсказки при наведении. */
function stamp(ms) {
  const d = new Date(ms);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${clock(ms)}`;
}

function agoText(thenMs, nowMs) {
  const { unit, n } = agoParts(thenMs, nowMs);
  if (unit === 'now') return t('justNow');
  const word = { min: t('minutesShort'), hour: t('hoursShort'), day: t('daysShort') }[unit];
  return t('ago', { ago: `${n} ${word}` });
}

// ── Данные ───────────────────────────────────────────────────────────────

/**
 * Сводка клиники и пациенты одним заходом.
 *
 * Возвращает { info: null }, когда вход не принадлежит клинике: сервер в
 * этом случае отвечает пустым списком, а не ошибкой. Любая ошибка сети или
 * сервера — исключение: вызывающий обязан отличать «не загрузилось» от
 * «пациентов нет». Исключение и тогда, когда сводка пуста, а о приглашении
 * сервер так и не ответил: «не смогли проверить» — ещё не «клиники нет».
 */
async function loadData() {
  if (DEMO) {
    if (DEMO_FAIL && state.updatedAt) throw new Error('demo: update failed');
    if (DEMO_ADMIN) {
      // ?demo=1&admin=1&clinics=12 — страница владельца с десятком клиник.
      const clinics = Math.min(200, Math.max(0, Number(query.get('clinics')) || 0));
      return { admin: true, clinics: clinics > 0 ? demoClinicsMany(clinics) : demoClinics() };
    }
    // ?demo=1&many=400 — посмотреть, как страница держит сотни пациентов.
    const many = Math.min(2000, Math.max(0, Number(query.get('many')) || 0));
    if (many > 0) return { info: { ...demoInfo(), patients: many }, patients: demoMany(many) };
    return { info: demoInfo(), patients: demoPatients() };
  }

  await claimInvite();

  // Владелец видит не пациентов, а страницу «Клиники». Ошибка этого вопроса
  // панель клиники не закрывает: сотруднику ответ «нет» и так, и так.
  const owner = await supabase.rpc('esla_is_owner');
  if (!owner.error && owner.data === true) {
    const list = await supabase.rpc('esla_admin_clinics');
    if (list.error) throw list.error;
    if (!Array.isArray(list.data)) throw new Error('unexpected clinics response');
    claimPending = false;
    return { admin: true, clinics: list.data };
  }

  const infoResult = await supabase.rpc('esla_clinic_info');
  if (infoResult.error) throw infoResult.error;
  const info = Array.isArray(infoResult.data) ? infoResult.data[0] : infoResult.data;
  if (!info) {
    // Сводка пуста, а привязка по приглашению до сервера не дошла. Возможно,
    // клиника эту почту ждёт: сказать «вход не привязан» было бы неверным
    // диагнозом, с которым человек пойдёт к владельцу. Пусть панель предложит
    // повторить, а обновление раз в минуту попробует привязать ещё раз.
    if (claimPending) throw new Error('invite claim not checked');
    return { info: null, patients: [], email: await signedInEmail() };
  }
  // Сводка пришла — вход привязан, приглашение ему уже не нужно.
  claimPending = false;

  const listResult = await supabase.rpc('esla_clinic_patients');
  if (listResult.error) throw listResult.error;
  // Не список — значит, ответ не тот, что обещан. Показать это как «пациентов
  // нет» было бы ложью.
  if (!Array.isArray(listResult.data)) throw new Error('unexpected patients response');
  return { info, patients: listResult.data };
}

/**
 * Привязать вход к клинике, если её завели на эту почту заранее.
 *
 * Нужно входу через Google: такая учётная запись появляется на сервере только
 * при первом входе, и привязать её раньше владелец не может. Ответ «нет» —
 * обычное дело (приглашения нет или вход с паролем), а ошибка не должна
 * закрывать панель тому, кто привязан давно: что бы ни вышло, сводку дальше
 * спрашиваем как обычно. После ответа сервера больше не зовём; после ошибки
 * пробуем снова при следующей загрузке, пока сводки нет. Что делать, если
 * нет ни ответа, ни сводки, решает loadData.
 */
async function claimInvite() {
  if (!claimPending) return;
  try {
    const { error } = await supabase.rpc('esla_claim_clinic_invite');
    if (!error) claimPending = false;
  } catch {
    // Сети нет — об этом скажет следующий же запрос.
  }
}

/** Почта вошедшего: человек назовёт её тому, кто подключает клинику. */
async function signedInEmail() {
  try {
    const { data } = await supabase.auth.getSession();
    const email = data?.session?.user?.email;
    return typeof email === 'string' && email ? email : null;
  } catch {
    return null;
  }
}

async function refresh() {
  if (state.refreshing || state.view !== 'dashboard') return;
  const session = state.session;
  state.refreshing = true;
  state.triedAt = Date.now();
  renderRefresh();

  let result = null;
  try {
    result = await loadData();
  } catch {
    result = null;
  }
  // Пока ждали ответа, человек вышел: чужие данные на экран входа не несём.
  if (session !== state.session) return;

  state.refreshing = false;
  if (!result) {
    // Старые карточки остаются: пустой экран читался бы как «пациентов нет».
    state.refreshFailed = true;
  } else if (result.admin) {
    clearData();
    state.clinics = result.clinics;
    state.view = 'admin';
  } else if (!result.info) {
    clearData();
    state.email = result.email ?? null;
    state.view = 'notClinic';
  } else {
    state.info = result.info;
    state.patients = result.patients;
    state.updatedAt = Date.now();
    state.refreshFailed = false;
  }
  renderRefresh();
}

function clearData() {
  state.clinics = null;
  state.adminBusy = false;
  state.adminError = null;
  state.adminNote = null;
  state.info = null;
  state.patients = null;
  state.updatedAt = null;
  state.refreshFailed = false;
}

function enterDashboard() {
  clearData();
  // В демо сервера нет вовсе — и спрашивать некого.
  claimPending = !DEMO;
  state.view = 'dashboard';
  state.loginBusy = false;
  state.loginError = null;
  render();
  refresh();
}

function leaveToLogin() {
  state.session += 1;
  state.refreshing = false;
  clearData();
  state.adminDraft = {};
  state.email = null;
  state.view = 'login';
  render();
}

// ── Вход и выход ─────────────────────────────────────────────────────────

function loginErrorKey(error) {
  const status = error?.status;
  const code = error?.code;
  // Нет ответа сервера вовсе или он временно недоступен.
  if (error?.name === 'AuthRetryableFetchError' || !status) return 'errNetwork';
  if (status === 429) return 'errTooMany';
  if (code === 'email_not_confirmed') return 'errNotConfirmed';
  if (code === 'invalid_credentials' || status === 400) return 'errBadLogin';
  return 'errUnknown';
}

async function onLoginSubmit(event) {
  // Без этого браузер отправил бы форму сам, и пароль ушёл бы мимо Supabase.
  event.preventDefault();
  if (state.loginBusy) return;
  state.loginVia = 'password';

  const form = event.currentTarget;
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  if (!email || !password) {
    state.loginError = 'errFill';
    render();
    return;
  }

  state.loginBusy = true;
  state.loginError = null;
  render();

  let failure = null;
  try {
    await leaving;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) failure = loginErrorKey(error);
  } catch {
    failure = 'errNetwork';
  }

  if (failure) {
    state.loginBusy = false;
    state.loginError = failure;
    // Неверный пароль стираем, чтобы его не правили вслепую; при обрыве связи
    // оставляем — человек не виноват и просто нажмёт «Войти» ещё раз.
    render({ clearPassword: failure === 'errBadLogin' });
    return;
  }
  state.signedOut = false;
  enterDashboard();
}

// ── Вход через Google ────────────────────────────────────────────────────

/** Адрес этой страницы без параметров: сюда сервер вернёт человека после
    Google. Он же должен стоять в списке разрешённых адресов в Supabase. */
function ownAddress() {
  return window.location.origin + window.location.pathname;
}

/**
 * Включён ли на сервере вход через Google.
 *
 * Спрашиваем до перехода: выключенный вход сервер не возвращает на сайт
 * ошибкой — человек остался бы на чужой странице со строкой служебного
 * текста и без пути назад. «Выключен» — false. Всё непонятное считаем
 * «включён»: пусть лучше попробует войти, чем упрётся в нашу же проверку.
 * Нет сети — исключение.
 */
async function googleEnabled() {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    cache: 'no-store',
  });
  if (!response.ok) return true;
  try {
    const settings = await response.json();
    return settings?.external?.google !== false;
  } catch {
    return true;
  }
}

async function onGoogleClick() {
  if (state.loginBusy) return;
  state.loginVia = 'google';
  state.loginBusy = true;
  state.loginError = null;
  render();

  let failure = null;
  try {
    // Незавершённый выход стёр бы из хранилища ключ, без которого страница
    // не примет ответ Google.
    await leaving;
    if (!(await googleEnabled())) failure = 'errGoogleOff';
  } catch {
    failure = 'errNetwork';
  }

  if (!failure) {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: ownAddress(),
          // Всегда спрашивать, какой аккаунт. Иначе после «Выйти» Google молча
          // впустил бы обратно того же человека, а компьютер на посту общий.
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) failure = 'errGoogleFailed';
    } catch {
      // Например, браузер не дал записать ключ входа в хранилище.
      failure = 'errGoogleFailed';
    }
  }

  if (failure) {
    state.loginBusy = false;
    state.loginError = failure;
    render();
  }
  // Иначе браузер уже уходит на страницу Google. Кнопки остаются занятыми,
  // чтобы второе нажатие не начало вход заново; если человек вернётся
  // кнопкой «Назад», их освободит обработчик pageshow в boot.
}

/** Что сервер входа дописал к адресу, вернув человека на страницу. */
function readAuthReturn() {
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const pick = (name) => search.get(name) ?? hash.get(name);
  const error = pick('error');
  const errorCode = pick('error_code');
  const description = pick('error_description');
  return {
    hasCode: search.has('code'),
    failed: Boolean(error || errorCode || description),
    error,
    errorCode,
    description,
  };
}

/** Убрать из адресной строки всё, что относится ко входу. */
function cleanAddress() {
  try {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    let changed = false;
    for (const name of AUTH_RETURN_PARAMS) {
      if (url.searchParams.has(name)) {
        url.searchParams.delete(name);
        changed = true;
      }
      if (hash.has(name)) {
        url.hash = '';
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    // Адрес не поправился — вход от этого не зависит.
  }
}

/**
 * Какими словами сказать об ошибке, с которой вернулся вход через Google.
 *
 * Текст ошибки из адреса на экран не выводим: адрес может составить кто
 * угодно, и на странице клиники появилась бы чужая надпись. Показываем только
 * свои фразы, а что именно ответил сервер, пишем в консоль — тому, кто
 * настраивает вход.
 */
function googleReturnError(back) {
  console.warn('esla: вход через Google не удался', {
    error: back.error,
    code: back.errorCode,
    description: back.description,
  });
  const code = back.errorCode ?? '';
  const text = `${back.error ?? ''} ${back.description ?? ''}`.toLowerCase();
  if (code === 'provider_disabled' || text.includes('provider is not enabled')) {
    return 'errGoogleOff';
  }
  // На сервере закрыта запись новых людей, либо этот вход заблокирован.
  if (code === 'signup_disabled' || code === 'user_banned' || text.includes('signups not allowed')) {
    return 'errGoogleNoAccess';
  }
  // Человек сам закрыл окно Google или нажал «Отмена».
  if (back.error === 'access_denied') return 'errGoogleCancelled';
  return 'errGoogleFailed';
}

// ── Выход ────────────────────────────────────────────────────────────────

function signOut() {
  // Отметка ставится первой: с этой секунды панель возвращает только новый
  // вход самого человека, что бы ни сообщила библиотека.
  state.signedOut = true;
  // Ключ доступа берём до уборки: после неё взять его неоткуда, а без него
  // серверу не сказать, какую сессию закрыть.
  const token = storedAccessToken();
  // Хранилище чистим сразу, до любого ожидания: без сети библиотека может
  // ждать обновления токена полминуты, и если вкладку за это время закрыть,
  // вход остался бы в браузере — панель открылась бы следующему без пароля.
  forgetStoredSession();
  revokeOnServer(token);
  leaveToLogin();
  leaving = dropSession();
}

/** Ключ доступа сохранённой сессии. null — сессии нет или её не прочитать. */
function storedAccessToken() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(AUTH_STORAGE_KEY));
    const token = saved?.access_token;
    return typeof token === 'string' && token ? token : null;
  } catch {
    return null;
  }
}

/**
 * Закрыть сессию на сервере. Ответа не ждём, ошибок не показываем.
 *
 * Библиотека этого не сделает: к её вызову хранилище уже пусто, сессии она
 * не находит и в сеть не идёт. А пока сессия на сервере жива, её копия
 * (расширение браузера, резервная копия профиля на общем компьютере)
 * открывала бы пациентов и после «Выйти».
 *
 * scope=local — закрывается только сессия этого браузера. Вход у клиники
 * бывает один на несколько сотрудников: выход «везде» выбросил бы и коллег
 * за другими компьютерами.
 */
function revokeOnServer(token) {
  if (!token) return;
  try {
    fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
      method: 'POST',
      // Запрос доходит до сервера, даже если вкладку сразу закрыли.
      keepalive: true,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
    }).catch(() => {});
  } catch {
    // Сети нет или запрос не собрался. С этого компьютера вход уже стёрт.
  }
}

/**
 * Убрать вход с этого компьютера. Не бросает исключений.
 *
 * На библиотеку одну полагаться нельзя. Если интернета нет, а токен уже
 * истёк, её signOut возвращает ошибку и оставляет сессию в хранилище: после
 * обновления страницы панель с пациентами открылась бы без пароля. Поэтому
 * хранилище чистим сами при любом исходе.
 */
async function dropSession() {
  let removed = false;
  try {
    // Серверу о выходе уже сказал revokeOnServer. Библиотека здесь забывает
    // сессию сама и сообщает о выходе соседним вкладкам. В сеть она пойдёт,
    // только если успела сохранить сессию заново, — и тогда тоже закрывает
    // лишь этот браузер, не трогая коллег на других компьютерах.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    removed = !error;
  } catch {
    // Исключение — тот же случай, что и ошибка в ответе: сессия не убрана.
  } finally {
    forgetStoredSession();
  }
  if (removed) return;

  // Библиотека ответила ошибкой: сессию она могла не убрать, а соседним
  // вкладкам о выходе не сказать. Хранилище уже пусто, поэтому второй вызов
  // в сеть не идёт: он только рассылает «вышли», и карточки пропадают и в
  // других вкладках этого браузера.
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // С этого компьютера вход уже стёрт — это главное.
  }
}

function forgetStoredSession() {
  try {
    // Всё, что библиотека держит под нашим ключом: сессию, данные о вошедшем
    // и ключи начатых входов через Google. У последних в имени номер попытки,
    // заранее его не знаем — поэтому убираем по началу имени.
    const store = window.localStorage;
    const ours = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key === AUTH_STORAGE_KEY || key?.startsWith(`${AUTH_STORAGE_KEY}-`)) ours.push(key);
    }
    for (const key of ours) store.removeItem(key);
  } catch {
    // Хранилище закрыто — значит, и сессия в нём не лежала.
  }
}

// ── Отрисовка ────────────────────────────────────────────────────────────

/**
 * Перестроить страницу из состояния.
 *
 * Страница маленькая, поэтому при смене экрана, языка и шагах входа она
 * перестраивается целиком — так нельзя забыть обновить какой-нибудь угол.
 * Чтобы это не мешало человеку, набранное в форме входа и фокус переносятся
 * в новую разметку.
 *
 * Фоновое обновление сюда не ходит, пока панель с данными на экране: см.
 * renderRefresh.
 */
function render(options = {}) {
  const root = document.getElementById('app');
  const focusedKey = document.activeElement?.dataset?.key ?? null;
  live = null;
  const draft = {
    email: root.querySelector('[data-key="email"]')?.value ?? '',
    password: options.clearPassword
      ? ''
      : (root.querySelector('[data-key="password"]')?.value ?? ''),
  };

  document.documentElement.lang = state.lang;
  document.title = t('pageTitle');

  const parts = [renderTop()];
  if (DEMO) parts.push(el('p', 'notice', t('demoNote')));
  if (state.view === 'login') parts.push(renderLogin(draft));
  else if (state.view === 'notClinic') parts.push(renderNotClinic());
  else if (state.view === 'dashboard') parts.push(renderDashboard());
  else if (state.view === 'admin') parts.push(renderAdmin());
  else if (state.view === 'broken') parts.push(renderBroken());
  else parts.push(el('p', 'boot', 'esla'));
  root.replaceChildren(...parts);

  if (focusedKey) {
    const again = Array.from(root.querySelectorAll('[data-key]')).find(
      (node) => node.dataset.key === focusedKey,
    );
    // Без прокрутки: фокус возвращается туда, где он и был, а смотреть
    // человек может уже в другое место страницы.
    again?.focus({ preventScroll: true });
  }
}

/**
 * Показать начало и итог обновления данных.
 *
 * Панель с данными уже на экране — меняем её на месте. Перестройка всей
 * страницы раз в минуту снимала фокус с кнопки и возвращала его обратно, а
 * браузер при этом прокручивал страницу к кнопке: человека, читающего нижние
 * карточки, каждую минуту отбрасывало наверх.
 */
function renderRefresh() {
  if (live && state.view === 'dashboard' && state.info && state.patients) fillDashboard();
  else render();
}

function renderTop() {
  const top = el('header', 'top');

  const brand = el('div', 'brand');
  brand.append(el('span', 'brand__logo', 'esla'));
  if (DEMO) brand.append(el('span', 'badge', t('demoBadge')));
  top.append(brand);

  const actions = el('div', 'top__actions');

  const lang = el('div', 'lang');
  lang.setAttribute('role', 'group');
  lang.setAttribute('aria-label', t('langSwitch'));
  for (const code of LANGS) {
    const item = button('lang__btn', STRINGS[code].langName, `lang-${code}`, () => {
      if (state.lang === code) return;
      state.lang = code;
      saveLang(code);
      render();
    });
    item.lang = code;
    item.setAttribute('aria-pressed', String(state.lang === code));
    lang.append(item);
  }
  actions.append(lang);

  // В демо выходить неоткуда; на экране входа — некуда.
  const signedIn =
    state.view === 'dashboard' || state.view === 'notClinic' || state.view === 'admin';
  if (!DEMO && signedIn) {
    actions.append(button('btn btn--quiet', t('signOut'), 'signout', signOut));
  }

  top.append(actions);
  return top;
}

/** Сообщение об ошибке входа. Стоит рядом с тем входом, который не удался. */
function loginErrorNode() {
  const error = el('p', 'form__error', t(state.loginError));
  error.setAttribute('role', 'alert');
  return error;
}

function renderLogin(draft) {
  const panel = el('main', 'panel');
  panel.append(display('h1', 'panel__title', t('loginTitle')));
  panel.append(el('p', 'panel__hint', t('loginHint')));

  const viaGoogle = state.loginVia === 'google';

  // Вход через Google — первым: пароль для него клинике выдавать не нужно.
  const quick = el('div', 'quick');
  const google = el('button', 'btn btn--quiet btn--wide btn--google');
  google.type = 'button';
  google.dataset.key = 'google';
  // Знак Google — свой файл рядом со страницей; подпись уже есть в тексте
  // кнопки, поэтому для читалки экрана картинка пустая.
  const mark = el('img', 'btn__mark');
  mark.src = 'google.svg';
  mark.alt = '';
  mark.width = 22;
  mark.height = 22;
  const googleBusy = state.loginBusy && viaGoogle;
  google.append(mark, el('span', '', googleBusy ? t('googleOpening') : t('googleSignIn')));
  if (googleBusy) google.setAttribute('aria-busy', 'true');
  google.addEventListener('click', onGoogleClick);
  quick.append(google);
  if (state.loginError && viaGoogle) quick.append(loginErrorNode());
  panel.append(quick);

  panel.append(el('p', 'or', t('loginOr')));

  const form = el('form', 'form');
  // Запасная защита: даже если обработчик не сработает, пароль не уйдёт в
  // адресную строку (а политика страницы запрещает отправку формы вовсе).
  form.method = 'post';
  form.noValidate = true;

  const email = field('email', t('email'), 'email', 'username', draft.email);
  email.input.inputMode = 'email';
  email.input.autocapitalize = 'none';
  email.input.spellcheck = false;
  const password = field('password', t('password'), 'password', 'current-password', draft.password);
  form.append(email.wrap, password.wrap);

  if (state.loginError && !viaGoogle) form.append(loginErrorNode());

  const passwordBusy = state.loginBusy && !viaGoogle;
  const submit = el('button', 'btn btn--wide', passwordBusy ? t('signingIn') : t('signIn'));
  submit.type = 'submit';
  submit.dataset.key = 'signin';
  if (passwordBusy) submit.setAttribute('aria-busy', 'true');
  form.append(submit);

  form.addEventListener('submit', onLoginSubmit);
  panel.append(form);
  return panel;
}

function field(name, label, type, autocomplete, value) {
  const wrap = el('label', 'field');
  wrap.append(el('span', 'field__label', label));
  const input = el('input', 'field__input');
  input.type = type;
  input.name = name;
  input.autocomplete = autocomplete;
  input.required = true;
  input.value = value;
  input.dataset.key = name;
  wrap.append(input);
  return { wrap, input };
}

function renderNotClinic() {
  const panel = el('main', 'panel');
  panel.append(display('h1', 'panel__title', t('notClinicTitle')));
  panel.append(el('p', 'panel__hint', t('notClinicText')));

  // Почта на виду: человеку останется переслать её тому, кто подключает
  // клинику. Через Google люди часто входят не с той почтой, о которой думают.
  if (state.email) {
    const who = el('p', 'who');
    who.append(el('span', 'who__label', t('notClinicEmail')));
    who.append(el('strong', 'who__email', state.email));
    panel.append(who);
  }

  const actions = el('div', 'panel__actions');
  // Привязали — нажать здесь, а не искать, как обновить страницу.
  actions.append(button('btn btn--wide', t('notClinicRetry'), 'recheck', enterDashboard));
  actions.append(button('btn btn--quiet btn--wide', t('signOut'), 'signout-main', signOut));
  panel.append(actions);
  return panel;
}

// ── Страница владельца: клиники ──────────────────────────────────────────
//
// Её видит только вход, который сервер признал владельцем (esla_is_owner):
// вход через Google с почтой из списка владельцев. Здесь заводят клиники и
// их входы; самих пациентов владелец отсюда не видит — только числа.

/** Выдуманные клиники для демо: и с входами, и без пациентов, и с ожиданием. */
function demoClinics() {
  return [
    {
      clinic_id: 'demo-1',
      name: 'Shifo Nur klinikasi',
      kind: 'private',
      code: 'K7M2QX',
      logins: ['registratura@shifonur.example'],
      waiting: ['doctor@shifonur.example'],
      patients: 6,
      pending: 2,
    },
    {
      clinic_id: 'demo-2',
      name: 'Городская поликлиника № 12',
      kind: 'state',
      code: 'P4T9HD',
      logins: [],
      waiting: ['poliklinika12@example.com'],
      patients: 0,
      pending: 0,
    },
  ];
}

/** Перевести ответ сервера в понятную человеку причину. */
function adminErrorKey(error) {
  const text = String(error?.message ?? '');
  if (text.includes('email_required')) return 'adminErrEmail';
  if (text.includes('name_required')) return 'adminErrName';
  if (text.includes('already_staff') || text.includes('already_invited')) return 'adminErrTaken';
  if (text.includes('not_owner')) return 'adminErrNotOwner';
  return 'adminErrGeneric';
}

/**
 * Одно действие владельца: вызвать функцию сервера и перечитать список.
 *
 * Список перечитывается и после ошибки: «эта почта уже занята» часто значит,
 * что страница показывает вчерашнее. onDone чистит поля формы — только после
 * успеха: неверно набранную почту человек должен поправить, а не вводить
 * заново.
 */
async function adminCall(fn, args, noteKey, onDone) {
  if (state.adminBusy) return;
  if (DEMO) {
    // В демо сервера нет: честно говорим, что ничего не сохранилось.
    state.adminNote = null;
    state.adminError = 'adminErrDemo';
    render();
    return;
  }
  const session = state.session;
  state.adminBusy = true;
  state.adminError = null;
  state.adminNote = null;
  render();

  let errorKey = null;
  try {
    const { error } = await supabase.rpc(fn, args);
    if (error) errorKey = adminErrorKey(error);
  } catch {
    errorKey = 'adminErrGeneric';
  }

  let clinics = null;
  try {
    const list = await supabase.rpc('esla_admin_clinics');
    if (!list.error && Array.isArray(list.data)) clinics = list.data;
  } catch {
    // Список останется прежним; о сбое скажет строка ошибки.
  }
  // Пока ждали ответа, человек вышел.
  if (session !== state.session) return;

  state.adminBusy = false;
  if (clinics) state.clinics = clinics;
  if (!errorKey && onDone) onDone();
  state.adminError = errorKey;
  state.adminNote = errorKey ? null : noteKey;
  render();
}

/** Поле, чьё значение переживает перестройку страницы (см. state.adminDraft). */
function adminField(key, label, type) {
  const wrap = el('label', 'field');
  wrap.append(el('span', 'field__label', label));
  const input = el('input', 'field__input');
  input.type = type;
  input.autocomplete = 'off';
  input.required = true;
  input.value = state.adminDraft[key] ?? '';
  input.dataset.key = key;
  input.addEventListener('input', () => {
    state.adminDraft[key] = input.value;
  });
  wrap.append(input);
  return wrap;
}

function renderAdmin() {
  const main = el('main', 'dash admin');
  main.append(display('h1', 'admin__title', t('adminTitle')));
  main.append(el('p', 'admin__hint', t('adminHint')));

  if (state.adminError) {
    const box = el('p', 'notice notice--warn', t(state.adminError));
    box.setAttribute('role', 'alert');
    main.append(box);
  } else if (state.adminNote) {
    const box = el('p', 'notice', t(state.adminNote));
    box.setAttribute('role', 'status');
    main.append(box);
  }

  // Новая клиника.
  const form = el('form', 'card admin__new');
  form.noValidate = true;
  form.append(display('h2', 'admin__name', t('adminNewTitle')));
  form.append(adminField('new-name', t('adminName'), 'text'));

  const kindWrap = el('label', 'field');
  kindWrap.append(el('span', 'field__label', t('adminKind')));
  const kind = el('select', 'field__input');
  kind.dataset.key = 'new-kind';
  for (const value of ['private', 'state']) {
    const option = el('option', '', t(value === 'private' ? 'adminKindPrivate' : 'adminKindState'));
    option.value = value;
    kind.append(option);
  }
  kind.value = state.adminDraft['new-kind'] ?? 'private';
  kind.addEventListener('change', () => {
    state.adminDraft['new-kind'] = kind.value;
  });
  kindWrap.append(kind);
  form.append(kindWrap);

  form.append(adminField('new-email', t('adminEmail'), 'email'));
  const create = el('button', 'btn btn--wide', t(state.adminBusy ? 'adminBusy' : 'adminCreate'));
  create.type = 'submit';
  create.dataset.key = 'new-create';
  create.disabled = state.adminBusy;
  form.append(create);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    adminCall(
      'esla_admin_create_clinic',
      {
        p_name: state.adminDraft['new-name'] ?? '',
        p_kind: state.adminDraft['new-kind'] ?? 'private',
        p_email: state.adminDraft['new-email'] ?? '',
      },
      'adminCreated',
      () => {
        delete state.adminDraft['new-name'];
        delete state.adminDraft['new-email'];
      },
    );
  });
  main.append(form);

  const clinics = state.clinics ?? [];
  if (clinics.length === 0) {
    main.append(el('p', 'admin__hint', t('adminEmpty')));
    return main;
  }

  const grid = el('div', 'admin__grid');
  for (const clinic of clinics) grid.append(renderAdminClinic(clinic));
  main.append(grid);
  return main;
}

function renderAdminClinic(clinic) {
  const card = el('section', 'card');
  card.append(display('h2', 'admin__name', clinic.name));
  card.append(
    el('p', 'admin__meta', t(clinic.kind === 'state' ? 'adminKindState' : 'adminKindPrivate')),
  );

  const code = el('p', 'admin__code');
  code.append(el('span', 'admin__code-label', t('adminCode')));
  code.append(el('strong', 'admin__code-value', clinic.code));
  card.append(code);

  card.append(
    el(
      'p',
      'admin__meta',
      `${t('adminPatients', { n: clinic.patients ?? 0 })} · ${t('adminPending', { n: clinic.pending ?? 0 })}`,
    ),
  );

  card.append(el('p', 'field__label', t('adminLogins')));
  const logins = Array.isArray(clinic.logins) ? clinic.logins : [];
  const waiting = Array.isArray(clinic.waiting) ? clinic.waiting : [];
  if (logins.length + waiting.length === 0) {
    card.append(el('p', 'admin__meta', t('adminNoLogins')));
  } else {
    const list = el('ul', 'admin__logins');
    const row = (email, isWaiting) => {
      const item = el('li', 'admin__login');
      const who = el('span', 'admin__login-email', email);
      item.append(who);
      if (isWaiting) item.append(el('span', 'admin__login-note', t('adminWaiting')));
      const remove = button('btn btn--quiet admin__remove', t('adminRemove'), `rm-${clinic.clinic_id}-${email}`, () =>
        adminCall(
          'esla_admin_remove_login',
          { p_clinic: clinic.clinic_id, p_email: email },
          'adminRemoved',
        ),
      );
      remove.disabled = state.adminBusy;
      remove.setAttribute('aria-label', `${t('adminRemove')}: ${email}`);
      item.append(remove);
      list.append(item);
    };
    for (const email of logins) row(email, false);
    for (const email of waiting) row(email, true);
    card.append(list);
  }

  // Ещё один вход для той же клиники.
  const key = `login-${clinic.clinic_id}`;
  const add = el('form', 'admin__add');
  add.noValidate = true;
  add.append(adminField(key, t('adminAddEmail'), 'email'));
  const submit = el('button', 'btn btn--quiet', t('adminAddLogin'));
  submit.type = 'submit';
  submit.dataset.key = `add-${clinic.clinic_id}`;
  submit.disabled = state.adminBusy;
  add.append(submit);
  add.addEventListener('submit', (event) => {
    event.preventDefault();
    adminCall(
      'esla_admin_add_login',
      { p_clinic: clinic.clinic_id, p_email: state.adminDraft[key] ?? '' },
      'adminAdded',
      () => {
        delete state.adminDraft[key];
      },
    );
  });
  card.append(add);
  return card;
}

function renderBroken() {
  const panel = el('main', 'panel');
  panel.append(el('p', 'panel__hint', t('pageBroken')));
  const actions = el('div', 'panel__actions');
  actions.append(
    button('btn btn--wide', t('reload'), 'reload', () => window.location.reload()),
  );
  panel.append(actions);
  return panel;
}

function renderDashboard() {
  const main = el('main', 'dash');

  // Сводки ещё нет: либо первая загрузка идёт, либо она не удалась. Пустой
  // список пациентов здесь показывать нельзя — мы его просто не знаем.
  if (!state.info || !state.patients) {
    if (state.refreshFailed && !state.refreshing) {
      const box = el('section', 'empty');
      box.setAttribute('role', 'alert');
      box.append(el('p', 'empty__hint', t('loadFailed')));
      const actions = el('div', 'empty__actions');
      actions.append(button('btn', t('retry'), 'refresh', refresh));
      box.append(actions);
      main.append(box);
    } else {
      main.append(el('p', 'boot', t('loading')));
    }
    return main;
  }

  // Каркас строится один раз, данные в него кладёт fillDashboard. Кнопка
  // «Обновить» живёт всё время, пока панель на экране: фокус с неё не слетает,
  // и возвращать его (а значит, и прокручивать страницу) не приходится.
  const toolbar = el('div', 'toolbar');
  const time = el('p', 'toolbar__time');
  const again = button('btn btn--quiet', '', 'refresh', refresh);
  toolbar.append(time, again);

  // Поиск и фильтр тоже строятся один раз: поле, в которое человек печатает,
  // нельзя пересоздавать на каждую букву и на каждое фоновое обновление.
  const filters = el('div', 'filters');
  const search = el('input', 'filters__search');
  search.type = 'search';
  search.dataset.key = 'search';
  search.autocomplete = 'off';
  search.placeholder = t('searchPlaceholder');
  search.setAttribute('aria-label', t('searchLabel'));
  search.value = state.search;
  search.addEventListener('input', () => {
    state.search = search.value;
    fillDashboard();
  });

  const chips = el('div', 'chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', t('filterLabel'));
  const chipByGroup = {};
  for (const group of GROUPS) {
    const chip = button('chip', '', `group-${group}`, () => {
      state.group = group;
      fillDashboard();
    });
    chipByGroup[group] = chip;
    chips.append(chip);
  }
  filters.append(search, chips);

  // Два блока без оформления — места под сводку и под карточки.
  live = { summary: el('div'), time, again, filters, search, chips: chipByGroup, body: el('div') };
  main.append(live.summary, toolbar, filters, live.body);
  fillDashboard();
  return main;
}

// С какого числа пациентов нужны поиск и фильтр. Пока карточек несколько,
// они и так все перед глазами, и лишняя строка только мешает.
const FILTER_FROM = 8;

const GROUP_LABEL = {
  all: 'filterAll',
  attention: 'needAttention',
  silent: 'filterSilent',
  ok: 'statusOk',
};

function resetFilters() {
  state.search = '';
  state.group = 'all';
  if (live?.search) live.search.value = '';
  fillDashboard();
}

/**
 * Положить в панель данные из состояния.
 *
 * Сводка и карточки заменяются, у строки с кнопкой меняются только надписи.
 * Одна функция и для первой постройки, и для фонового обновления — чтобы
 * они не могли показать разное.
 */
function fillDashboard() {
  const now = Date.now();
  live.summary.replaceChildren(renderSummary());

  live.time.textContent = t('updatedAt', { time: clock(state.updatedAt) });
  live.again.textContent = state.refreshing ? t('refreshing') : t('refresh');
  if (state.refreshing) live.again.setAttribute('aria-busy', 'true');
  else live.again.removeAttribute('aria-busy');

  const body = [];
  if (state.refreshFailed) {
    const warn = el(
      'p',
      'notice notice--warn',
      t('refreshFailed', { time: clock(state.updatedAt) }),
    );
    warn.setAttribute('role', 'status');
    body.push(warn);
  }

  // Поиск и фильтр — только когда пациентов много. Пока строки нет на экране,
  // она и не действует: иначе после ухода пациентов список мог бы остаться
  // отфильтрованным без видимой причины.
  const filtering = state.patients.length >= FILTER_FROM;
  live.filters.hidden = !filtering;
  const counts = countGroups(state.patients, now);
  for (const group of GROUPS) {
    const chip = live.chips[group];
    chip.replaceChildren(
      el('span', '', t(GROUP_LABEL[group])),
      el('span', 'chip__count', groupDigits(counts[group])),
    );
    chip.setAttribute('aria-pressed', String(state.group === group));
  }
  const shown = filtering
    ? filterPatients(state.patients, { search: state.search, group: state.group }, now)
    : state.patients;
  const narrowed = filtering && shown.length !== state.patients.length;

  if (state.patients.length === 0) {
    const box = el('section', 'empty');
    box.append(display('h2', 'empty__title', t('emptyTitle')));
    box.append(el('p', 'empty__hint', t('emptyHint')));
    body.push(box);
  } else if (shown.length === 0) {
    const box = el('section', 'empty');
    box.setAttribute('role', 'status');
    box.append(display('h2', 'empty__title', t('nothingFound')));
    const actions = el('div', 'empty__actions');
    actions.append(button('btn btn--quiet', t('resetFilters'), 'reset-filters', resetFilters));
    box.append(actions);
    body.push(box);
  } else {
    if (narrowed) {
      const count = el(
        'p',
        'filters__count',
        t('shownOf', { shown: groupDigits(shown.length), total: groupDigits(state.patients.length) }),
      );
      count.setAttribute('role', 'status');
      body.push(count);
    }
    const cards = el('section', 'cards');
    // Порядок — как отдал сервер: сначала те, кому нужно внимание.
    for (const patient of shown) cards.append(renderCard(patient, now));
    body.push(cards);
  }

  body.push(el('p', 'foot', t('footNote')));
  live.body.replaceChildren(...body);
}

function renderSummary() {
  const { info, patients } = state;
  const header = el('section', 'summary');
  const name = typeof info.clinic_name === 'string' ? info.clinic_name.trim() : '';
  header.append(display('h1', 'summary__name', name || 'esla'));

  const tiles = el('div', 'tiles');

  const total = toNumber(info.patients);
  tiles.append(numberTile('tile tile--main', t('patients'), total));

  const attention = patients.filter(needsAttention).length;
  tiles.append(
    numberTile(attention > 0 ? 'tile tile--alert' : 'tile tile--calm', t('needAttention'), attention),
  );

  tiles.append(numberTile('tile', t('waiting'), toNumber(info.waiting)));

  const code = el('div', 'tile tile--code');
  code.append(el('p', 'tile__label', t('codeLabel')));
  code.append(el('p', 'tile__code', typeof info.clinic_code === 'string' ? info.clinic_code : '—'));
  code.append(el('p', 'tile__hint', t('codeHint')));
  tiles.append(code);

  header.append(tiles);
  return header;
}

function numberTile(className, label, value) {
  const tile = el('div', className);
  tile.append(el('p', 'tile__label', label));
  tile.append(el('p', 'tile__number', value === null ? '—' : groupDigits(value)));
  return tile;
}

function renderCard(patient, now) {
  const card = el('article', 'card');
  const alarmAt = toTime(patient.alarm_at);
  const missed = toNumber(patient.doses_missed) ?? 0;
  if (alarmAt !== null) card.classList.add('card--alarm');
  else if (missed > 0) card.classList.add('card--missed');

  const rawName = typeof patient.patient_name === 'string' ? patient.patient_name.trim() : '';
  const name = display('h2', 'card__name', rawName || t('noName'));
  if (!rawName) name.classList.add('card__name--none');

  // Имя и «когда был в приложении» — одной строкой: так карточка ниже.
  const seenAt = toTime(patient.seen_at);
  const seenText = seenAt === null ? t('noData') : agoText(seenAt, now);
  const seen = el('p', 'card__seen', `${t('seenShort')}: ${seenText}`);
  seen.title = `${t('seen')}: ${seenAt === null ? t('noData') : stamp(seenAt)}`;
  const head = el('div', 'card__head');
  head.append(name, seen);
  card.append(head);

  const overall = overallOf(patient, now);
  if (overall === 'silent') card.classList.add('card--silent');
  // О тревоге и пропуске ниже говорят свои полосы с подробностями — второй
  // раз то же самое строкой выше не пишем.
  if (overall === 'ok') card.append(el('p', 'status status--ok', t('statusOk')));
  if (overall === 'silent') card.append(el('p', 'status status--silent', t('statusSilent')));

  if (alarmAt !== null) card.append(renderAlarm(patient, alarmAt, now));
  if (missed > 0) card.append(el('p', 'flag flag--missed', t('missedDoses', { n: missed })));

  card.append(renderReadings(patient, now));

  return card;
}

function renderAlarm(patient, alarmAt, now) {
  const flag = el('div', 'flag flag--alarm');
  const title = el('p', 'flag__title', `${t('alarmTitle')} · ${agoText(alarmAt, now)}`);
  title.title = stamp(alarmAt);
  flag.append(title);

  // Сервер отдаёт идентификаторы. Незнакомый (приложение новее сайта)
  // называем общим словом, а не показываем служебное имя.
  const ids = Array.isArray(patient.alarm_symptoms) ? patient.alarm_symptoms : [];
  const labels = new Set();
  for (const id of ids) {
    const known = typeof id === 'string' && Object.hasOwn(SYMPTOMS, id);
    labels.add(known ? SYMPTOMS[id][state.lang] : t('otherSymptom'));
  }
  if (labels.size > 0) {
    const list = el('ul', 'flag__list');
    for (const label of labels) list.append(el('li', '', label));
    flag.append(list);
  }
  return flag;
}

function renderReadings(patient, now) {
  const box = el('div', 'readings');

  const pulse = toNumber(patient.pulse);
  box.append(
    reading({
      tone: 'pulse',
      label: t('pulseShort'),
      // Единица — в подсказке: «112 zarba/daq» в мелкую плитку не влезает.
      full: `${t('pulse')}, ${t('bpm')}`,
      pairs: pulse === null ? null : [[String(Math.round(pulse)), '']],
      at: toTime(patient.pulse_at),
      freshHours: FRESH_HOURS,
      now,
    }),
  );

  const oxygen = toNumber(patient.oxygen);
  box.append(
    reading({
      tone: 'oxygen',
      label: t('oxygenShort'),
      full: t('oxygen'),
      pairs: oxygen === null ? null : [[String(Math.round(oxygen)), '%']],
      at: toTime(patient.oxygen_at),
      freshHours: FRESH_HOURS,
      now,
    }),
  );

  const sleepMinutes = toNumber(patient.sleep_min);
  let sleepPairs = null;
  if (sleepMinutes !== null) {
    const { hours, minutes } = sleepParts(sleepMinutes);
    sleepPairs = [
      [String(hours), t('hoursShort')],
      [String(minutes), t('minutesShort')],
    ];
  }
  box.append(
    reading({
      tone: 'sleep',
      label: t('sleep'),
      pairs: sleepPairs,
      at: toTime(patient.sleep_at),
      freshHours: DAILY_FRESH_HOURS,
      now,
    }),
  );

  // Три уровня без «опасно»: это оценка браслета, а не диагноз, и подпись
  // под значением говорит об этом прямо.
  const stressWord = { low: t('stressLow'), medium: t('stressMedium'), high: t('stressHigh') };
  const stressDots = { low: 1, medium: 2, high: 3 };
  const stressKnown = typeof patient.stress === 'string' && Object.hasOwn(stressWord, patient.stress);
  box.append(
    reading({
      tone: 'stress',
      label: t('stress'),
      word: stressKnown ? stressWord[patient.stress] : null,
      dots: stressKnown ? stressDots[patient.stress] : 0,
      note: t('stressNote'),
      at: toTime(patient.stress_at),
      freshHours: FRESH_HOURS,
      now,
    }),
  );

  const steps = toNumber(patient.steps_count);
  box.append(
    reading({
      tone: 'steps',
      label: t('steps'),
      pairs: steps === null ? null : [[groupDigits(steps), '']],
      at: toTime(patient.steps_at),
      freshHours: DAILY_FRESH_HOURS,
      now,
    }),
  );

  // Ноль приёмов — это «на сегодня ничего не пришло», а не «0 из 0 принято».
  const total = toNumber(patient.doses_today) ?? 0;
  const taken = toNumber(patient.doses_taken) ?? 0;
  box.append(
    reading({
      tone: 'meds',
      label: t('medsShort'),
      full: t('meds'),
      word: total > 0 ? t('medsValue', { taken, total }) : null,
      note: t('medsNote'),
      at: null,
      now,
    }),
  );

  return box;
}

/**
 * Одна плитка показателя.
 *
 * pairs — число с единицей (может быть несколько: «7 ч 20 мин»); word — слово
 * вместо числа. Если нет ни того ни другого, плитка честно говорит «нет
 * данных» и рисует прочерк: ноль здесь означал бы измеренный ноль.
 */
function reading({ tone, label, full = '', pairs = null, word = null, dots = 0, note = '', at, freshHours, now }) {
  const tile = el('div', `reading reading--${tone}`);
  // Карточки мелкие, чтобы на экране помещались десятки пациентов. Всё, что
  // не влезло в плитку (полное название, пояснение, точное время), видно
  // при наведении.
  const hint = [full || label];
  if (note) hint.push(note);
  const head = el('div', 'reading__head');
  head.append(el('p', 'reading__label', label));
  tile.append(head);

  const hasValue = pairs !== null || word !== null;
  if (!hasValue) {
    tile.classList.add('reading--empty');
    tile.append(el('p', 'reading__value', '—'));
    tile.append(el('p', 'reading__when', t('noData')));
    hint.push(t('noData'));
    tile.title = hint.join(' · ');
    return tile;
  }

  const value = el('p', 'reading__value');
  if (word !== null) {
    value.classList.add('reading__value--word');
    if (hasCyrillic(word)) value.classList.add('cyr');
    value.append(el('span', '', word));
    if (dots > 0) {
      // Украшение в строке подписи: уровень уже назван словом, читалке экрана
      // точки не нужны, а рядом со словом они переносились на новую строку.
      const level = el('span', 'level');
      level.setAttribute('aria-hidden', 'true');
      for (let i = 1; i <= 3; i += 1) {
        level.append(el('span', i <= dots ? 'level__dot level__dot--on' : 'level__dot'));
      }
      head.append(level);
    }
  } else {
    for (const [number, unit] of pairs) {
      value.append(el('span', 'reading__number', number));
      if (unit) value.append(el('span', 'reading__unit', unit));
    }
  }
  tile.append(value);

  // Срок виден только у давнего показания: свежее в напоминании не
  // нуждается, а вчерашний пульс нельзя принять за сегодняшний.
  if (at !== null) {
    hint.push(`${agoText(at, now)} (${stamp(at)})`);
    if (isOlderThan(at, now, freshHours)) {
      tile.classList.add('reading--old');
      tile.append(el('p', 'reading__when', agoText(at, now)));
    }
  }
  tile.title = hint.join(' · ');
  return tile;
}

// ── Запуск ───────────────────────────────────────────────────────────────

async function boot() {
  render();

  if (DEMO) {
    enterDashboard();
  } else {
    // С чем человек вернулся со входа через Google, если вернулся.
    const back = readAuthReturn();
    // Ошибку убираем из адреса до библиотеки: та приняла бы её за неудачный
    // вход по ссылке и оставила бы в адресной строке.
    if (back.failed) cleanAddress();

    try {
      // Загружается здесь, а не строкой import наверху: в демо библиотека не
      // нужна вовсе, а если CDN недоступен, страница скажет об этом словами,
      // а не останется пустой.
      const { createClient } = await import(SUPABASE_JS_URL);
      supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          // Сессия хранится в браузере: обновление страницы не выбрасывает.
          persistSession: true,
          autoRefreshToken: true,
          storageKey: AUTH_STORAGE_KEY,
          // Оба значения названы явно, хотя первое совпадает с умолчанием
          // библиотеки, а второе нет (у неё implicit). Вход через Google
          // возвращает человека на эту страницу с одноразовым кодом в адресе;
          // библиотека при запуске сама меняет его на сессию и убирает из
          // адреса. pkce — чтобы в адрес попадал именно код, бесполезный без
          // ключа из этого браузера, а не готовые ключи доступа к данным.
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      });
    } catch {
      state.view = 'broken';
      render();
      return;
    }

    supabase.auth.onAuthStateChange((event) => {
      // Обращаться к клиенту прямо из обработчика нельзя (библиотека держит
      // блокировку), поэтому действие откладывается на следующий тик.
      window.setTimeout(() => {
        // Вышли в другой вкладке или сессию отозвали — данные с экрана убрать.
        if (event === 'SIGNED_OUT' && state.view !== 'login') leaveToLogin();
        // Вошли в другой вкладке, а здесь всё ещё форма входа. Если же здесь
        // нажали «Выйти», панель не возвращаем: библиотека шлёт SIGNED_IN и
        // тогда, когда просто нашла в браузере недостёртую сессию.
        const waitsForLogin = state.view === 'login' && !state.loginBusy && !state.signedOut;
        if (event === 'SIGNED_IN' && waitsForLogin) enterDashboard();
      }, 0);
    });

    let session = null;
    try {
      // Ждёт, пока библиотека закончит запуск, — в том числе обменяет код из
      // адреса на сессию.
      const { data } = await supabase.auth.getSession();
      session = data?.session ?? null;
    } catch {
      session = null;
    }
    // Код одноразовый и уже потрачен. Если обмен не удался, библиотека его
    // не убирает — убираем сами, чтобы обновление страницы не повторяло ошибку.
    cleanAddress();

    if (session) {
      enterDashboard();
    } else {
      state.view = 'login';
      // Молча вернуть человека к форме после Google нельзя: он решит, что
      // сайт сломан. Говорим, что случилось.
      if (back.failed || back.hasCode) {
        state.loginVia = 'google';
        state.loginError = back.failed ? googleReturnError(back) : 'errGoogleFailed';
      }
      render();
    }

    // Ушли на страницу Google и вернулись кнопкой «Назад»: браузер достаёт
    // страницу из памяти такой, какой она была, — с занятыми кнопками.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && state.view === 'login' && state.loginBusy) {
        state.loginBusy = false;
        render();
      }
    });
  }

  // Свёрнутая вкладка сервер не дёргает; вернулись к ней — обновляемся сразу,
  // если с прошлой попытки прошла минута.
  window.setInterval(() => {
    if (!document.hidden) refresh();
  }, REFRESH_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - state.triedAt >= REFRESH_EVERY_MS) refresh();
  });
}

boot();
