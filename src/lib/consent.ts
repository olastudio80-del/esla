import type { Dict, TKey } from '@/i18n/types';

/**
 * Текст согласия на наблюдение — один и тот же для экрана, голоса и базы.
 *
 * Собирается из ключей словаря, а не хранится одной строкой: экран
 * показывает его по абзацам, кнопка «Ovoz bilan eshitish» читает те же
 * абзацы, а в esla.consent_texts лежит ровно их склейка через перевод
 * строки. Человек видит и слышит то же самое, на что потом сошлётся запись
 * о его согласии.
 *
 * {observer} остаётся в шаблоне: хэш считается по шаблону, а имя
 * наблюдателя записывается в согласие отдельно. Иначе каждый новый близкий
 * давал бы новый «текст», и сверять его было бы не с чем.
 */

/**
 * Наблюдатель в приложении видит данные, подписчик телеграма получает
 * только сообщения, клиника видит показатели на своём сайте, но не место.
 * Обещать одному то же, что другому, было бы неправдой, поэтому текст у
 * каждого свой.
 */
export type ConsentKind = 'app' | 'telegram' | 'organization';

/**
 * Версия текста — у каждого вида своя. observe.v2 появилась, когда к
 * браслету добавились кислород и оценка напряжения, а близкому — место:
 * расширение того, что видно, требует нового согласия. Телеграму ничего не
 * добавилось, и его текст остался прежним. observe.v3 — близкому: место
 * может обновляться и при закрытом приложении, если человек сам включил.
 */
export const CONSENT_VERSION: Record<ConsentKind, string> = {
  app: 'observe.v3',
  telegram: 'observe.v1',
  organization: 'observe.v2',
};

export const CONSENT_KEYS = {
  app: [
    'consentAppTitle',
    'consentFromCode',
    'consentSeesTitle',
    'consentSeesName',
    'consentSeesMeds',
    'consentSeesAlarm',
    'consentSeesBracelet2',
    'consentSeesLocation3',
    'consentSeesLastSeen',
    'consentMessages',
    'consentStays',
    'consentStop',
    'consentWithout',
    'consentWhere',
  ],
  organization: [
    'consentClinicTitle',
    'consentClinicFromCode',
    'consentClinicSeesTitle',
    'consentSeesName',
    'consentSeesMeds',
    'consentSeesAlarm',
    'consentSeesBracelet2',
    'consentSeesLastSeen',
    'consentClinicNoLocation',
    'consentClinicNotWatching',
    'consentStays',
    'consentClinicStop',
    'consentWithout',
    'consentClinicWhere',
  ],
  telegram: [
    'consentTelegramTitle',
    'consentFromCode',
    'consentTelegramGets',
    'consentStays',
    'consentStop',
    'consentWithout',
    'consentWhere',
  ],
} as const satisfies Record<ConsentKind, readonly TKey[]>;

/**
 * sha256 шаблона — тот же, что записан в миграциях 0014 (телеграм) и 0015
 * (клиника, observe.v2) и 0016 (приложение, observe.v3).
 *
 * Правка любого ключа выше роняет consent.test.ts: новый текст — новая
 * версия и новая строка в esla.consent_texts, а не тихая замена слов, на
 * которые человек уже согласился. Расширение того, что видно, требует
 * нового согласия; сужение — нет.
 */
export const CONSENT_SHA256: Record<ConsentKind, Record<'uz' | 'ru', string>> = {
  app: {
    uz: 'b492d54cb9d63ddd1bca5923e58ed8fe4a9c3a49bcd51202b9bb22874d310198',
    ru: 'f0a1715739a49aa6cbfd2177709035e274038f3fa02f00468350949122cb367e',
  },
  organization: {
    uz: '91e6d6eccc065b67acd2d7578d8f98ff128a1a13dc71e5918c9973408d0e6962',
    ru: '22b071d3b28fdfbb4a24d8f594cf145d403f19736298b8712ae3f0003e1cbe27',
  },
  telegram: {
    uz: '583dd3351abf43a01ffeafca980cff3e1a5d82d55bf7ae823ca8daba3ebc1495',
    ru: '58756ef31ebe99815064f3e9c761a7a9f83b8bfab0dd20e69583b15b5f4e0c52',
  },
};

/** Шаблон ровно в том виде, в каком он лежит в базе. */
export function consentTemplate(dict: Dict, kind: ConsentKind): string {
  const keys: readonly TKey[] = CONSENT_KEYS[kind];
  return keys.map((key) => dict[key]).join('\n');
}

/**
 * Абзацы для экрана и голоса — уже с именем наблюдателя.
 *
 * Подстановка функцией, а не строкой: в строке замены «$&» и подобное
 * значат команды, и имя с долларом исказилось бы.
 */
export function consentParagraphs(dict: Dict, kind: ConsentKind, observer: string): string[] {
  const keys: readonly TKey[] = CONSENT_KEYS[kind];
  return keys.map((key) => dict[key].replace('{observer}', () => observer));
}

/** Наблюдатель в том виде, в каком его отдаёт список «кто меня видит». */
export type ConsentHolder = {
  kind: string;
  status: string;
  /** Версия текста действующего согласия; null — её нет или она неизвестна. */
  consentVersion: string | null;
};

/** Текущая версия текста для вида наблюдателя; незнакомый вид — как приложение. */
export function currentConsentVersion(kind: string): string {
  return kind === 'telegram' || kind === 'organization'
    ? CONSENT_VERSION[kind]
    : CONSENT_VERSION.app;
}

/**
 * Согласие дано по прежнему тексту: наблюдатель видит только то, что было
 * названо тогда, и нового не получает.
 *
 * Запрос (pending) устаревшим не бывает — согласия по нему ещё нет, и
 * разрешать его будут сразу по текущему тексту. Неизвестная версия у
 * действующего наблюдателя — тоже «не текущая»: поручиться, что человек
 * читал нынешний текст, нечем.
 */
export function consentOutdated(observer: ConsentHolder): boolean {
  return (
    observer.status === 'active' &&
    observer.consentVersion !== currentConsentVersion(observer.kind)
  );
}
