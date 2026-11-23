// Чистые функции: числа и время в то, что показывается на карточке.
// Без DOM и без сети — их можно проверить в node (см. README).

/**
 * Число с сервера или null.
 *
 * Пустое поле означает «согласие это не покрывает» или «браслета нет».
 * Number(null) дал бы 0, и на карточке появился бы пульс 0 — поэтому
 * null, пустая строка и не-числа отсекаются до преобразования.
 */
export function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Момент времени из строки сервера или null, если строки нет или она битая. */
export function toTime(value) {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Давность в самой крупной подходящей единице.
 *
 * Возвращает { unit: 'now' | 'min' | 'hour' | 'day', n }. Момент из будущего
 * (часы компьютера клиники отстают от сервера) считается «только что»:
 * «−3 мин назад» на карточке пациента — хуже, чем небольшая неточность.
 */
export function agoParts(thenMs, nowMs) {
  const minutes = Math.floor((nowMs - thenMs) / 60_000);
  if (minutes < 1) return { unit: 'now', n: 0 };
  if (minutes < 60) return { unit: 'min', n: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: 'hour', n: hours };
  return { unit: 'day', n: Math.floor(hours / 24) };
}

/** Минуты сна в часы и минуты. */
export function sleepParts(totalMinutes) {
  const whole = Math.max(0, Math.round(totalMinutes));
  return { hours: Math.floor(whole / 60), minutes: whole % 60 };
}

/** Старше ли показание заданного числа часов. */
export function isOlderThan(thenMs, nowMs, hours) {
  return nowMs - thenMs > hours * 3_600_000;
}

/**
 * Есть ли в тексте кириллица — то же правило, что в приложении
 * (src/lib/script.ts): в шрифте заголовков кириллицы нет, и русское имя
 * набирается тяжёлым Onest, а не тем, что подставит браузер.
 */
export function hasCyrillic(text) {
  return /[Ѐ-ӿ]/.test(String(text ?? ''));
}

/** 4520 → «4 520». Неразрывный пробел, чтобы число не рвалось по строкам. */
export function groupDigits(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
