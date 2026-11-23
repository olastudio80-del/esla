import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSENT_VERSION } from './consent';
import {
  approxRadius,
  backgroundSharing,
  fallbackFix,
  formatCoords,
  isPrecise,
  locationAudience,
  placeLabel,
  PRECISE_M,
} from './place';

const ADDRESS = {
  street: 'Bunyodkor',
  streetNumber: '12',
  district: 'Chilonzor',
  city: 'Toshkent',
};

test('точность: неизвестная — не точная, граница входит', () => {
  assert.equal(isPrecise(null), false);
  assert.equal(isPrecise(20), true);
  assert.equal(isPrecise(PRECISE_M), true);
  assert.equal(isPrecise(PRECISE_M + 1), false);
  assert.equal(isPrecise(2000), false);
});

test('точная точка называется улицей и домом', () => {
  assert.equal(placeLabel(ADDRESS, true), 'Bunyodkor 12, Chilonzor, Toshkent');
});

test('неточная точка — только район и город, без улицы и дома', () => {
  assert.equal(placeLabel(ADDRESS, false), 'Chilonzor, Toshkent');
});

test('неточная точка без района и города остаётся без названия', () => {
  assert.equal(placeLabel({ street: 'Bunyodkor', streetNumber: '12' }, false), null);
});

test('город берётся из области, когда его нет, и повторы не дублируются', () => {
  assert.equal(placeLabel({ district: 'Toshkent', region: 'Toshkent' }, true), 'Toshkent');
  assert.equal(
    placeLabel({ district: ' Yunusobod ', subregion: 'Toshkent' }, false),
    'Yunusobod, Toshkent',
  );
  assert.equal(placeLabel({}, true), null);
});

test('о точности: точной точке сказать нечего', () => {
  assert.equal(approxRadius(30), null);
  assert.equal(approxRadius(PRECISE_M), null);
});

test('о точности: неточная — с округлённым радиусом, неизвестная — без него', () => {
  assert.deepEqual(approxRadius(null), { radiusM: null });
  assert.deepEqual(approxRadius(187), { radiusM: 190 });
  assert.deepEqual(approxRadius(1532), { radiusM: 1500 });
  assert.deepEqual(approxRadius(2000), { radiusM: 2000 });
});

test('координаты: у неточной точки меньше знаков', () => {
  assert.equal(formatCoords(41.311123, 69.279704), '41.31112, 69.27970');
  assert.equal(formatCoords(41.311123, 69.279704, false), '41.311, 69.280');
});

const observer = (kind: string, status: string, scopes: string[]) => ({ kind, status, scopes });

test('место видит только сам человек, пока никому не разрешено', () => {
  assert.deepEqual(locationAudience([]), { shared: false, canShareMore: false });
});

test('список наблюдателей не прочитан — утверждать нечего', () => {
  assert.deepEqual(locationAudience(null), { shared: null, canShareMore: false });
});

test('согласие без области location места не открывает, но открыть можно', () => {
  assert.deepEqual(locationAudience([observer('app', 'active', ['doses', 'alarms'])]), {
    shared: false,
    canShareMore: true,
  });
});

test('запрос без разрешения — ещё не наблюдатель', () => {
  assert.deepEqual(locationAudience([observer('app', 'pending', [])]), {
    shared: false,
    canShareMore: false,
  });
});

test('клинике и телеграму «разрешить заново» не предлагаем', () => {
  assert.deepEqual(
    locationAudience([
      observer('organization', 'active', ['doses', 'oxygen']),
      observer('telegram', 'active', ['alarms']),
    ]),
    { shared: false, canShareMore: false },
  );
});

test('одному открыто, другому нет — видят, и есть кому открыть ещё', () => {
  assert.deepEqual(
    locationAudience([
      observer('app', 'active', ['doses', 'location']),
      observer('app', 'active', ['doses']),
    ]),
    { shared: true, canShareMore: true },
  );
});

const V3_SCOPES = ['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence', 'location'];

/** Близкий в приложении с действующим согласием данной версии. */
function relative(consentVersion: string | null, scopes: string[] = V3_SCOPES) {
  return { kind: 'app', status: 'active', scopes, consentVersion };
}

test('фоновое место: никому не открыто — остаётся на телефоне', () => {
  assert.equal(backgroundSharing([]), 'nobody');
  // Согласие до появления места, клиника и телеграм места не видят вовсе.
  assert.equal(
    backgroundSharing([
      relative('observe.v1', ['doses', 'vitals', 'alarms', 'presence']),
      {
        kind: 'organization',
        status: 'active',
        scopes: ['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence'],
        consentVersion: CONSENT_VERSION.organization,
      },
      { kind: 'telegram', status: 'active', scopes: ['alarms'], consentVersion: 'observe.v1' },
    ]),
    'nobody',
  );
});

test('фоновое место: все, кто видит место, согласились с текущим текстом', () => {
  assert.equal(backgroundSharing([relative(CONSENT_VERSION.app)]), 'allowed');
  assert.equal(
    backgroundSharing([relative(CONSENT_VERSION.app), relative(CONSENT_VERSION.app)]),
    'allowed',
  );
});

test('фоновое место: одного прежнего согласия хватает, чтобы запретить всё', () => {
  // observe.v2 обещал только «где вы были, когда открывали приложение».
  assert.equal(backgroundSharing([relative('observe.v2')]), 'outdated');
  assert.equal(
    backgroundSharing([relative(CONSENT_VERSION.app), relative('observe.v2')]),
    'outdated',
  );
});

test('фоновое место: неизвестная версия — не текущая', () => {
  assert.equal(backgroundSharing([relative(null)]), 'outdated');
});

test('фоновое место: запрос без согласия ничего не решает', () => {
  // У запроса областей нет, но и с ними он никого не пускает и не запрещает.
  assert.equal(
    backgroundSharing([
      { kind: 'app', status: 'pending', scopes: ['location'], consentVersion: null },
    ]),
    'nobody',
  );
  assert.equal(
    backgroundSharing([
      relative(CONSENT_VERSION.app),
      { kind: 'app', status: 'pending', scopes: [], consentVersion: null },
    ]),
    'allowed',
  );
});

// Приложение открыли в 12:00:00; времена ниже — миллисекунды от этой минуты.
const OPENED = Date.UTC(2026, 10, 26, 12, 0, 0);

test('запасная точка: получена до открытия приложения — как при закрытом', () => {
  // Два часа назад, на рынке: её запросил кто-то другой, пока esla был закрыт.
  assert.equal(fallbackFix(OPENED - 2 * 60 * 60 * 1000, null, OPENED), 'closed');
  assert.equal(fallbackFix(OPENED - 1, null, OPENED), 'closed');
  // Прежняя точка старше — запасную берём, но отметку ставим всё равно.
  assert.equal(fallbackFix(OPENED - 60_000, OPENED - 3_600_000, OPENED), 'closed');
});

test('запасная точка: получена при открытом приложении — обычная', () => {
  assert.equal(fallbackFix(OPENED, null, OPENED), 'open');
  assert.equal(fallbackFix(OPENED + 5_000, OPENED - 3_600_000, OPENED), 'open');
});

test('запасная точка: приложение не на экране — поручиться не за что', () => {
  assert.equal(fallbackFix(OPENED + 5_000, null, null), 'closed');
});

test('запасная точка: не новее сохранённой — сохранённая остаётся со своей отметкой', () => {
  // Та же самая точка: сохранённое время обрезано до секунды, у системы — с миллисекундами.
  assert.equal(fallbackFix(OPENED - 60_000 + 730, OPENED - 60_000, OPENED), 'keep');
  // Даже если по времени она «при открытом приложении»: сохранённую, возможно
  // помеченную фоновой, она заменить не должна.
  assert.equal(fallbackFix(OPENED + 2_400, OPENED + 2_000, OPENED), 'keep');
  // Старее сохранённой — тем более.
  assert.equal(fallbackFix(OPENED - 3_600_000, OPENED - 60_000, OPENED), 'keep');
});
