import { consentOutdated } from './consent';

/**
 * Правила показа места — без системы и без React, чтобы их можно было
 * проверить тестами: насколько точке можно верить, как её назвать и кто её
 * видит.
 */

/**
 * Радиус, до которого точке можно верить как адресу.
 *
 * Дальше — это уже не «у дома 12», а «где-то в этом районе»: при разрешении
 * «Приблизительно» и по вышкам связи система отдаёт точку с разбросом до
 * двух километров, а служба адресов всё равно называет ближайший дом.
 * Ребёнок, который ищет родителя, поехал бы не по тому адресу.
 */
export const PRECISE_M = 150;

/** Неизвестная точность — не «точно»: поручиться за адрес нечем. */
export function isPrecise(accuracyM: number | null): boolean {
  return accuracyM !== null && accuracyM <= PRECISE_M;
}

/** Части адреса, как их отдаёт служба адресов телефона. */
export type AddressParts = {
  street?: string | null;
  streetNumber?: string | null;
  district?: string | null;
  city?: string | null;
  subregion?: string | null;
  region?: string | null;
};

/**
 * Название места человеческими словами: «Bunyodkor 12, Chilonzor, Toshkent».
 *
 * Улицу и дом называем только у точной точки. У неточной остаются район и
 * город — ровно столько, за сколько можно поручиться.
 */
export function placeLabel(address: AddressParts, precise: boolean): string | null {
  const street =
    precise && address.street
      ? [address.street, address.streetNumber].filter(Boolean).join(' ')
      : null;
  const parts: string[] = [];
  for (const part of [
    street,
    address.district,
    address.city ?? address.subregion ?? address.region,
  ]) {
    const text = part?.trim();
    if (text && !parts.includes(text)) parts.push(text);
  }
  return parts.length > 0 ? parts.join(', ') : null;
}

/**
 * Что сказать о точности рядом с местом.
 *
 * null — точка точная, говорить нечего. Иначе «примерно», а с известным
 * радиусом — ещё и «± N м». Радиус округляем: «± 1532 м» читалось бы как
 * точное измерение неточности.
 */
export function approxRadius(accuracyM: number | null): { radiusM: number | null } | null {
  if (isPrecise(accuracyM)) return null;
  if (accuracyM === null) return { radiusM: null };
  const step = accuracyM < 1000 ? 10 : 100;
  return { radiusM: Math.round(accuracyM / step) * step };
}

/**
 * «41.31112, 69.27970» — когда названия места нет.
 *
 * Пять знаков — это метр. У неточной точки оставляем три (около ста
 * метров): лишние знаки обещали бы точность, которой нет.
 */
export function formatCoords(lat: number, lon: number, precise = true): string {
  const digits = precise ? 5 : 3;
  return `${lat.toFixed(digits)}, ${lon.toFixed(digits)}`;
}

/** Кто видит место пациента. */
export type LocationAudience = {
  /**
   * true — есть тот, кому место разрешено. false — его видит только сам
   * человек. null — список наблюдателей прочитать не удалось: утверждать
   * нечего ни в одну сторону.
   */
  shared: boolean | null;
  /**
   * Есть близкие в приложении, которым место не открыто: их согласие дано
   * до появления места и новых областей не открывает. Открывает их
   * обновление согласия («Ruxsatni yangilash» в «Meni kim koʻradi») — связь
   * при этом не рвётся.
   */
  canShareMore: boolean;
};

/**
 * Кому на самом деле уходит место — по действующим согласиям.
 *
 * Подпись «видят близкие, которым вы разрешили» была неправдой для тех,
 * кто разрешил до появления места: в их согласии области location нет, и
 * наверх точка не уходит вовсе.
 */
export function locationAudience(
  observers:
    | readonly { kind: string; status: string; scopes: readonly string[] }[]
    | null,
): LocationAudience {
  if (!observers) return { shared: null, canShareMore: false };
  const active = observers.filter((observer) => observer.status === 'active');
  return {
    shared: active.some((observer) => observer.scopes.includes('location')),
    // Только близкие в приложении: клинике и телеграму место не
    // показывается никогда, и предлагать «разрешить заново» незачем.
    canShareMore: active.some(
      (observer) => observer.kind === 'app' && !observer.scopes.includes('location'),
    ),
  };
}

/**
 * Можно ли отдавать близким место, полученное при закрытом приложении.
 *
 * allowed — каждый, кому место открыто, согласился с текущим текстом: в нём
 * сказано, что место может обновляться и при закрытом приложении.
 * nobody — место не открыто никому: точка остаётся на телефоне, человек
 * видит её сам. outdated — кто-то видит место по прежнему тексту, где
 * обещано только «когда вы открывали приложение»: пока он не согласится с
 * новым, фоновое обновление запрещено целиком.
 */
export type BackgroundSharing = 'allowed' | 'nobody' | 'outdated';

/**
 * Правило фонового места — одно для переключателя, фоновой задачи и
 * отправки наверх.
 *
 * Строка места на сервере одна на пациента, и видят её все, кому открыта
 * область location. Отправить туда фоновую точку — значит показать её и
 * тому, кто соглашался на меньшее. Поэтому одного устаревшего согласия
 * достаточно, чтобы запретить всё: выбрать, кому из наблюдателей точка
 * достанется, телефон не может.
 */
export function backgroundSharing(
  observers: readonly {
    kind: string;
    status: string;
    scopes: readonly string[];
    consentVersion: string | null;
  }[],
): BackgroundSharing {
  const seeing = observers.filter(
    (observer) => observer.status === 'active' && observer.scopes.includes('location'),
  );
  if (seeing.length === 0) return 'nobody';
  return seeing.some(consentOutdated) ? 'outdated' : 'allowed';
}

/**
 * Что делать с запасной точкой — последней известной системе, когда свежую
 * не дождались.
 *
 * Такая точка может быть любой давности: её мог запросить другой навигатор
 * или фоновое обновление самого приложения, пока оно было закрыто. Близкому
 * с прежним согласием обещано только «где человек был, когда открывал
 * приложение», поэтому выдавать её за точку открытого приложения нельзя.
 *
 * keep — она не новее сохранённой: оставляем сохранённую как есть, со всеми
 * её отметками. Иначе та же самая фоновая точка вернулась бы сюда запасной
 * и потеряла бы отметку whileClosed.
 * closed — получена раньше, чем приложение оказалось на экране: берём, но с
 * отметкой whileClosed.
 * open — получена, пока приложение было на экране.
 *
 * Времена — в миллисекундах. Сохранённая точка помнит время с точностью до
 * секунды, поэтому «не новее» сравниваем по секундам. activeSince null —
 * приложение сейчас не на экране: поручиться не за что.
 */
export type FallbackFix = 'keep' | 'closed' | 'open';

export function fallbackFix(
  fixAt: number,
  storedAt: number | null,
  activeSince: number | null,
): FallbackFix {
  if (storedAt !== null && Math.floor(fixAt / 1000) <= Math.floor(storedAt / 1000)) return 'keep';
  return activeSince !== null && fixAt >= activeSince ? 'open' : 'closed';
}
