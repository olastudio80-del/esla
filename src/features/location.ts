import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { AppState, Linking, Platform } from 'react-native';

import { translate } from '@/i18n';
import { localISO, parseLocalISO } from '@/lib/date';
import { fallbackFix, isPrecise, placeLabel, type BackgroundSharing } from '@/lib/place';
import { storedLang, type Lang } from '@/store/prefs';

/**
 * Где находится человек — для него самого и для близких, которым он это
 * разрешил.
 *
 * ЭТО НЕ СЛЕЖЕНИЕ В РЕАЛЬНОМ ВРЕМЕНИ. По умолчанию место берётся, только
 * когда человек сам открывает приложение. Если он сам включит «Doim
 * yangilash», телефон обновляет точку и при закрытом приложении — раз в
 * несколько минут и только после перемещения (см. «Обновлять всегда» ниже).
 * В обоих случаях честное название того, что здесь хранится, — «где человек
 * был, когда телефон последний раз определил место». Так это и подписано на
 * обоих экранах, и рядом всегда стоит время.
 *
 * Разрешения спрашивают только кнопка (requestLocation) и переключатель
 * (requestBackgroundLocation). Остальные функции довольствуются тем, что
 * уже выдано, и без разрешения к системе за местом не обращаются.
 *
 * Хранится одна последняя точка, без истории перемещений — и здесь, и на
 * сервере.
 */

export type LocationSample = {
  lat: number;
  lon: number;
  /** Радиус неопределённости в метрах, если система его сообщила. */
  accuracyM: number | null;
  /** Короткое название места: «Chilonzor, Toshkent». null — определить не удалось. */
  place: string | null;
  /** Когда точка получена, в местном времени. */
  measuredAt: string;
  /**
   * Точку принесло фоновое обновление, пока приложение было закрыто.
   * Отправка наверх смотрит на эту отметку: такую точку близкие получают,
   * только если согласие каждого из них это называет (см. pushLocation).
   */
  whileClosed?: boolean;
};

/**
 * granted — можно брать место. denied — можно спросить. blocked — система
 * больше не спрашивает (отказали дважды или запретили в настройках): тут
 * помогают только настройки телефона.
 */
export type LocationAccess = 'granted' | 'denied' | 'blocked';

const KEY = 'esla.location.v1';
/** Точка ушла на сервер — значит, при выключении её надо оттуда убрать. */
const SHARED_KEY = 'esla.location.shared.v1';
/** Последняя отправка точки сорвалась — её надо повторить (см. locationUnsent). */
const UNSENT_KEY = 'esla.location.unsent.v1';

/**
 * Сколько ждём свежую точку. В доме GPS может молчать минутами, а человек
 * открыл приложение ради лекарства — дольше ждать незачем, берём последнюю
 * известную системе.
 */
const FIX_TIMEOUT_MS = 8_000;
const GEOCODE_TIMEOUT_MS = 5_000;

/**
 * Не чаще раза в две минуты: место обновляется на каждое возвращение на
 * главный экран, а переключение вкладок не должно каждый раз будить GPS.
 */
const REFRESH_INTERVAL_MS = 2 * 60 * 1000;

/** Ближе этого точка считается тем же местом — название берём прежнее. */
const SAME_PLACE_M = 150;

/** Ограничение столбца place в базе (0015). */
const PLACE_MAX = 200;

/**
 * С какого момента приложение на экране; null — сейчас не на экране.
 *
 * По нему запасная точка системы отличается от свежей: полученная раньше
 * этого момента взята, пока приложение было закрыто (см. fallbackFix).
 * Любой уход с экрана обнуляет отметку — лишняя осторожность лишь придержит
 * точку на телефоне.
 */
let activeSince: number | null = AppState.currentState === 'active' ? Date.now() : null;
AppState.addEventListener('change', (next) => {
  if (next !== 'active') activeSince = null;
  else activeSince ??= Date.now();
});

function timeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), ms);
    }),
  ]);
}

function isSample(value: unknown): value is LocationSample {
  if (typeof value !== 'object' || value === null) return false;
  const sample = value as LocationSample;
  return (
    typeof sample.lat === 'number' &&
    typeof sample.lon === 'number' &&
    typeof sample.measuredAt === 'string'
  );
}

/** Последняя сохранённая точка. Систему не трогает. */
export async function storedLocation(): Promise<LocationSample | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSample(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function store(sample: LocationSample | null): Promise<void> {
  try {
    if (sample) await AsyncStorage.setItem(KEY, JSON.stringify(sample));
    else await AsyncStorage.removeItem(KEY);
  } catch (error) {
    console.warn('[esla] место не сохранено', error);
  }
}

/** Выдано ли разрешение. Человека ни о чём не спрашивает. */
export async function locationAccess(): Promise<LocationAccess> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.granted) return 'granted';
    return permission.canAskAgain ? 'denied' : 'blocked';
  } catch {
    return 'denied';
  }
}

/** Системный запрос разрешения. Вызывается только нажатием кнопки. */
export async function requestLocation(): Promise<LocationAccess> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.granted) return 'granted';
    return permission.canAskAgain ? 'denied' : 'blocked';
  } catch (error) {
    console.warn('[esla] запрос доступа к месту не удался', error);
    return 'denied';
  }
}

/** Расстояние между точками в метрах. */
function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Название места человеческими словами: улица или район и город.
 *
 * Определяет его сама система (на Android — службы Google) и только при
 * сети. Любая неудача — null: на экране тогда останутся координаты и
 * кнопка карты, а не ошибка.
 *
 * Рассчитывать на ответ можно, только пока приложение на экране. На Android
 * модуль места отключает службу адресов, как только экран ушёл в фон, и
 * фоновая точка почти всегда остаётся без названия. Поэтому название
 * дописывается позже: у пациента — при следующем открытии (см. withPlace),
 * у близкого — на его экране (usePlaceName). Там Android требует разрешения
 * на место уже у самого близкого; без него ответ — null и координаты.
 *
 * precise — можно ли верить точке как адресу. Служба адресов называет
 * ближайший дом для любой точки, даже с разбросом в два километра, поэтому
 * у неточной улицу и дом отбрасываем сами (см. placeLabel).
 */
export async function placeName(
  lat: number,
  lon: number,
  precise: boolean,
): Promise<string | null> {
  try {
    const found = await timeout(
      Location.reverseGeocodeAsync({ latitude: lat, longitude: lon }),
      GEOCODE_TIMEOUT_MS,
    );
    const address = found?.[0];
    if (!address) return null;
    return placeLabel(address, precise)?.slice(0, PLACE_MAX) ?? null;
  } catch {
    return null;
  }
}

/**
 * Свежая точка, а если её не дождались — последняя известная системе.
 * fallback отмечает вторую: она может быть любой давности, и что с ней
 * делать, решает fallbackFix.
 */
async function currentFix(): Promise<{
  fix: Location.LocationObject;
  fallback: boolean;
} | null> {
  try {
    const fresh = await timeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        // Без системного окна «улучшить точность»: место обновляется само,
        // при каждом открытии экрана, и окно выскакивало бы без спроса.
        mayShowUserSettingsDialog: false,
      }),
      FIX_TIMEOUT_MS,
    );
    if (fresh) return { fix: fresh, fallback: false };
  } catch {
    // Геолокация выключена в шторке или GPS молчит — пробуем запасной путь.
  }
  try {
    const known = await Location.getLastKnownPositionAsync();
    return known ? { fix: known, fallback: true } : null;
  } catch {
    return null;
  }
}

/**
 * Дописать название точке, у которой его нет.
 *
 * Так выглядит почти каждая фоновая точка (см. placeName). Зовётся только
 * при открытом приложении; все отметки точки, включая whileClosed, остаются
 * как были. Не вышло — точка возвращается прежней, с координатами.
 */
async function withPlace(sample: LocationSample): Promise<LocationSample> {
  if (sample.place !== null) return sample;
  const place = await placeName(sample.lat, sample.lon, isPrecise(sample.accuracyM));
  if (place === null) return sample;
  const named = { ...sample, place };
  await store(named);
  return named;
}

let lastRefresh = 0;
let refreshing: Promise<LocationSample | null> | null = null;

async function refresh(): Promise<LocationSample | null> {
  const previous = await storedLocation();
  const access = await locationAccess();
  if (access === 'blocked') {
    // Доступ закрыт насовсем — прежняя точка больше не «где я»: убираем её
    // с экрана, а отправка уберёт и с сервера (см. pushLocation).
    if (previous) await store(null);
    return null;
  }
  // Доступа нет, но система ещё может спросить. Так выглядит и разовое
  // разрешение «Только в этот раз»: Android сам отзывает его через минуту
  // после сворачивания, и отличить это от отказа нельзя. Стирать тут точку
  // значило молча убрать её у близких при следующем же открытии, хотя
  // человек ничего не выключал. Оставляем прежнюю: у неё стоит её время.
  // Убрать её человек может сам (clearLocation).
  if (access !== 'granted') return previous;
  if (previous && Date.now() - lastRefresh < REFRESH_INTERVAL_MS) return withPlace(previous);

  const found = await currentFix();
  // Точку не дали — оставляем прежнюю: рядом с ней стоит её время, и она
  // остаётся правдой о том, когда место было известно.
  if (!found) return previous ? withPlace(previous) : null;

  let whileClosed = false;
  if (found.fallback) {
    const verdict = fallbackFix(
      Math.min(found.fix.timestamp, Date.now()),
      previous ? parseLocalISO(previous.measuredAt).getTime() : null,
      activeSince,
    );
    // Не новее сохранённой — это не новость, а чаще всего та же самая
    // точка. Сохранённая остаётся со своим временем и своей отметкой.
    if (verdict === 'keep') return previous ? withPlace(previous) : null;
    whileClosed = verdict === 'closed';
  }
  lastRefresh = Date.now();

  const sample = await sampleFrom(found.fix, previous);
  // Запасная точка получена до того, как приложение открыли: для близких
  // она — то же, что фоновая, и уходит им по тому же правилу (pushLocation).
  if (whileClosed) sample.whileClosed = true;
  await store(sample);
  return sample;
}

/** Точка системы в том виде, в каком она хранится и показывается. */
async function sampleFrom(
  fix: Location.LocationObject,
  previous: LocationSample | null,
): Promise<LocationSample> {
  const lat = fix.coords.latitude;
  const lon = fix.coords.longitude;
  // Время — самой точки, а не «сейчас»: запасная точка системы могла быть
  // получена час назад, и подписать её текущей минутой было бы неправдой.
  const measuredAt = localISO(new Date(Math.min(fix.timestamp, Date.now())));
  const accuracyM = fix.coords.accuracy === null ? null : Math.round(fix.coords.accuracy);
  const precise = isPrecise(accuracyM);
  const near = previous !== null && distanceM(previous, { lat, lon }) < SAME_PLACE_M;
  // То же место — название прежнее: служба адресов ограничивает частоту
  // запросов, а без сети она молчит, и название пропадало бы на ровном месте.
  // Но только при той же точности: иначе неточная точка унаследовала бы
  // улицу и дом от точной, а точная осталась бы без них.
  const place =
    near && previous.place && isPrecise(previous.accuracyM) === precise
      ? previous.place
      : await placeName(lat, lon, precise);
  return { lat, lon, accuracyM, place, measuredAt };
}

/**
 * Обновить место, если разрешение уже выдано. Без разрешения ни о чём не
 * спрашивает и ничего не ищет: отдаёт прежнюю точку, а если доступ закрыт
 * насовсем — стирает её и возвращает null.
 *
 * Одновременные вызовы делят один запрос: главный экран и отправка наверх
 * приходят сюда в одну и ту же секунду.
 */
export function refreshLocation(): Promise<LocationSample | null> {
  refreshing ??= refresh()
    .catch((error) => {
      console.warn('[esla] место не обновлено', error);
      return storedLocation();
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * Точка для отправки наверх: дожидается обновления, если оно идёт, и отдаёт
 * сохранённое. Сама обновление не начинает — это делает главный экран.
 */
export async function settledLocation(): Promise<LocationSample | null> {
  if (refreshing) await refreshing;
  return storedLocation();
}

/**
 * Убрать сохранённую точку по просьбе человека. С сервера её уберёт
 * следующая отправка (см. pushLocation).
 */
export async function clearLocation(): Promise<void> {
  // Фоновое обновление останавливаем первым: иначе оно тут же вернуло бы
  // точку, которую человек попросил убрать.
  await disableAlways();
  // Идущее обновление дожидаемся: иначе оно дописало бы точку после нас.
  if (refreshing) await refreshing;
  await store(null);
}

// ─────────────────────────────────────────────────────────────────────────
// «Обновлять всегда» — место при закрытом приложении
// ─────────────────────────────────────────────────────────────────────────
//
// Выключено, пока человек сам не включит переключатель на карточке места.
// Системное «разрешить в любом режиме» спрашивается только тогда же.
//
// Точки приносит системная задача (locationTask.ts): она складывает их в то
// же хранилище, что читает карточка, и отправляет близким тем же путём, что
// и обычную точку, — если согласие каждого из них это называет
// (backgroundSharing). На Android, пока обновление включено, в шторке висит
// постоянное уведомление, и скрыть его нельзя — об этом сказано рядом с
// переключателем. Одно исключение, и оно названо там же: после перезагрузки
// телефона или обновления приложения система возвращает само обновление, а
// уведомление — нет: показать его Android разрешает только приложению на
// экране, поэтому оно появляется, когда человек откроет esla.

/**
 * Имя системной задачи. Менять нельзя: под ним телефон помнит запущенное
 * обновление, и после смены имени остановить его было бы нечем.
 */
export const LOCATION_TASK = 'esla.location.always.v1';

/**
 * Желание человека: в значении — язык, на котором подписано уведомление.
 * Отдельно от того, идёт ли обновление на самом деле: систему могли
 * перезагрузить, а разрешение — забрать.
 */
const ALWAYS_KEY = 'esla.location.always.lang.v1';

/**
 * Почти в реальном времени: раз в минуту, если человек сдвинулся хотя бы на
 * 25 метров. Близкий, который ищет потерявшегося родителя, видит, где тот
 * сейчас, а не где был десять минут назад. Сидит дома — новых точек нет:
 * место то же, и GPS лишний раз не будится.
 *
 * Цена — батарея: на iPhone в фоне держится синяя метка геопозиции в углу
 * экрана, на Android — уведомление «esla обновляет место».
 */
const ALWAYS_INTERVAL_MS = 60 * 1000;
const ALWAYS_DISTANCE_M = 25;

/**
 * Версия настроек фонового обновления. Поменялись интервалы — обновление,
 * уже идущее на телефоне, перезапускается с новыми.
 */
const ALWAYS_OPTIONS = '2';
const ALWAYS_OPTIONS_KEY = 'esla.location.always.options.v1';

async function alwaysLang(): Promise<Lang | null> {
  try {
    const value = await AsyncStorage.getItem(ALWAYS_KEY);
    if (value === null) return null;
    return value === 'ru' ? 'ru' : 'uz';
  } catch {
    return null;
  }
}

async function setAlwaysLang(lang: Lang | null): Promise<void> {
  try {
    if (lang) await AsyncStorage.setItem(ALWAYS_KEY, lang);
    else await AsyncStorage.removeItem(ALWAYS_KEY);
  } catch (error) {
    console.warn('[esla] выбор «обновлять всегда» не сохранён', error);
  }
}

/** Включил ли человек «Обновлять всегда». Систему не трогает. */
export async function alwaysWanted(): Promise<boolean> {
  return (await alwaysLang()) !== null;
}

/** Выдано ли «разрешить в любом режиме». Человека ни о чём не спрашивает. */
export async function backgroundAccess(): Promise<LocationAccess> {
  try {
    const permission = await Location.getBackgroundPermissionsAsync();
    if (permission.granted) return 'granted';
    return permission.canAskAgain ? 'denied' : 'blocked';
  } catch {
    return 'denied';
  }
}

/**
 * Системный запрос «разрешить в любом режиме». Вызывается только
 * переключателем. На Android 11 и новее это не окно, а экран настроек
 * телефона — поэтому перед вызовом человеку говорят, что там выбрать.
 */
export async function requestBackgroundLocation(): Promise<LocationAccess> {
  try {
    const permission = await Location.requestBackgroundPermissionsAsync();
    if (permission.granted) return 'granted';
    return permission.canAskAgain ? 'denied' : 'blocked';
  } catch (error) {
    console.warn('[esla] запрос фонового доступа к месту не удался', error);
    return 'denied';
  }
}

async function alwaysRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}

async function startAlways(lang: Lang): Promise<boolean> {
  try {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      // Та же точность, что при открытом приложении: GPS без нужды не
      // включается, хватает сети и вышек.
      accuracy: Location.Accuracy.Balanced,
      timeInterval: ALWAYS_INTERVAL_MS,
      distanceInterval: ALWAYS_DISTANCE_M,
      mayShowUserSettingsDialog: false,
      // iOS: не усыплять обновление, когда человек остановился, — иначе оно
      // просыпается с опозданием на минуты. Синяя метка честно показывает,
      // что место передаётся.
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      activityType: Location.ActivityType.Fitness,
      foregroundService: {
        notificationTitle: translate(lang, 'locationAlwaysNotifTitle'),
        notificationBody: translate(lang, 'locationAlwaysNotifBody'),
        notificationColor: '#D46E7B',
        // Приложение смахнули из списка — обновление продолжается: именно
        // это и значит «при закрытом приложении».
        killServiceOnDestroy: false,
      },
    });
    await AsyncStorage.setItem(ALWAYS_OPTIONS_KEY, ALWAYS_OPTIONS).catch(() => {});
    return true;
  } catch (error) {
    console.warn('[esla] фоновое обновление места не запущено', error);
    return false;
  }
}

async function stopAlways(): Promise<void> {
  try {
    if (await alwaysRunning()) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch (error) {
    console.warn('[esla] фоновое обновление места не остановлено', error);
  }
}

/**
 * Включение, выключение и сверка идут строго по очереди.
 *
 * Их зовут с разных сторон в одну и ту же секунду: главный экран при
 * открытии, он же — когда дочитался список наблюдателей, фоновая задача —
 * когда пришла точка. Без очереди сверка, начатая раньше, могла бы
 * запустить обновление уже после того, как другая его запретила, и
 * переключатель показывал бы «включено» при остановленном обновлении или
 * наоборот.
 */
let alwaysQueue: Promise<unknown> = Promise.resolve();

function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = alwaysQueue.then(run, run);
  alwaysQueue = next.catch(() => {});
  return next;
}

async function turnAlwaysOff(): Promise<void> {
  await setAlwaysLang(null);
  await stopAlways();
}

/**
 * Включить по просьбе человека. Фоновое разрешение к этому моменту выдано.
 * false — система не дала запустить: переключатель остаётся выключенным.
 */
export function enableAlways(): Promise<boolean> {
  return inTurn(async () => {
    const lang = await storedLang();
    if (!(await startAlways(lang))) return false;
    await setAlwaysLang(lang);
    return true;
  });
}

/** Выключить: и желание, и само обновление. */
export function disableAlways(): Promise<void> {
  return inTurn(turnAlwaysOff);
}

/**
 * Привести фоновое обновление к тому, что сейчас правда, и ответить,
 * включено ли оно.
 *
 * Выключает сам, без вопросов, когда продолжать нельзя: разрешение забрали
 * или кто-то видит место по прежнему тексту согласия (sharing 'outdated').
 * Переключатель при этом возвращается в «выключено» — молча продолжать
 * собирать точки, которые некому показать честно, было бы хуже.
 *
 * Включает заново, когда человек этого хотел, а обновление не идёт: после
 * перезагрузки телефона или обновления приложения система могла его
 * потерять. Сменился язык — перезапускает, чтобы уведомление в шторке было
 * на нынешнем языке. Вызывается только при открытом приложении: из фона
 * Android запускать такую службу не разрешает.
 *
 * sharing null — список наблюдателей прочитать не удалось: ничего не
 * меняем из-за него, а отправку наверх это правило проверит само.
 */
export function settleAlways(sharing: BackgroundSharing | null): Promise<boolean> {
  return inTurn(async () => {
    const startedIn = await alwaysLang();
    if (startedIn === null) {
      await stopAlways();
      return false;
    }
    if (sharing === 'outdated' || (await backgroundAccess()) !== 'granted') {
      await turnAlwaysOff();
      return false;
    }
    const lang = await storedLang();
    const options = await AsyncStorage.getItem(ALWAYS_OPTIONS_KEY).catch(() => null);
    if (lang !== startedIn || options !== ALWAYS_OPTIONS || !(await alwaysRunning())) {
      // Новые интервалы применяются только перезапуском.
      if (options !== ALWAYS_OPTIONS) await stopAlways();
      if (await startAlways(lang)) await setAlwaysLang(lang);
    }
    return true;
  });
}

/**
 * Принять точку от фонового обновления. false — не взяли: она не новее
 * сохранённой (система досылает точки пачкой и не всегда по порядку).
 */
export async function acceptAlwaysFix(fix: Location.LocationObject): Promise<boolean> {
  // Главный экран как раз ищет место сам — ждём: иначе он записал бы свою
  // точку поверх нашей или мы поверх его, как повезёт.
  if (refreshing) await refreshing;
  const previous = await storedLocation();
  const sample = await sampleFrom(fix, previous);
  if (previous && sample.measuredAt <= previous.measuredAt) return false;
  // Приложение открыто и на экране — это та же точка «при открытом
  // приложении», что берёт главный экран. Во всех остальных случаях
  // помечаем: лишняя отметка лишь придержит точку на телефоне, а
  // пропущенная показала бы её тому, кто на такое не соглашался.
  if (AppState.currentState !== 'active') sample.whileClosed = true;
  await store(sample);
  return true;
}

export async function wasLocationShared(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SHARED_KEY)) !== null;
  } catch {
    return false;
  }
}

export async function markLocationShared(shared: boolean): Promise<void> {
  try {
    if (shared) await AsyncStorage.setItem(SHARED_KEY, '1');
    else await AsyncStorage.removeItem(SHARED_KEY);
  } catch (error) {
    console.warn('[esla] отметка об отправке места не сохранена', error);
  }
}

/**
 * Последняя отправка места сорвалась (нет сети, сервер не ответил), и на
 * телефоне лежит точка новее той, что видят близкие.
 *
 * Без этой отметки повторить было бы некому: новая точка приходит только
 * после перемещения, и человек, который дошёл и сел, оставался бы у
 * близких в прежнем месте. По отметке отправку повторяет сама фоновая
 * задача — ещё дважды в том же запуске, с паузой (другого запуска без
 * перемещения не будет) — и следующее открытие приложения.
 */
export async function locationUnsent(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(UNSENT_KEY)) !== null;
  } catch {
    return false;
  }
}

export async function markLocationUnsent(unsent: boolean): Promise<void> {
  try {
    if (unsent) await AsyncStorage.setItem(UNSENT_KEY, '1');
    else await AsyncStorage.removeItem(UNSENT_KEY);
  } catch (error) {
    console.warn('[esla] отметка о неотправленном месте не сохранена', error);
  }
}

/**
 * Открыть точку в картах телефона. false — открыть нечем.
 *
 * Имя человека в ссылку не кладём: geo-ссылку получает чужое приложение
 * карт, а запасная ссылка уходит в браузер.
 */
export async function openOnMap(lat: number, lon: number): Promise<boolean> {
  const point = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const web = `https://www.google.com/maps/search/?api=1&query=${point}`;
  const native =
    Platform.OS === 'android'
      ? `geo:${point}?q=${point}`
      : Platform.OS === 'ios'
        ? `http://maps.apple.com/?ll=${point}&q=${point}`
        : web;
  try {
    await Linking.openURL(native);
    return true;
  } catch {
    // На телефоне нет приложения карт — открываем карту в браузере.
  }
  try {
    await Linking.openURL(web);
    return true;
  } catch {
    return false;
  }
}

/** Настройки приложения в системе — когда запрос разрешения больше не показывают. */
export function openLocationSettings(): Promise<void> {
  return Linking.openSettings();
}
