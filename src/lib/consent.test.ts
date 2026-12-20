import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import {
  CONSENT_SHA256,
  CONSENT_VERSION,
  consentOutdated,
  consentParagraphs,
  consentTemplate,
  type ConsentKind,
} from './consent';

import { ru } from '@/i18n/ru';
import { uz } from '@/i18n/uz';

const KINDS: ConsentKind[] = ['app', 'telegram', 'organization'];
const DICTS = { uz, ru } as const;

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

for (const kind of KINDS) {
  for (const lang of ['uz', 'ru'] as const) {
    test(`текст согласия ${kind}/${lang} совпадает с записанным в базе`, () => {
      assert.equal(
        sha256(consentTemplate(DICTS[lang], kind)),
        CONSENT_SHA256[kind][lang],
        'Текст согласия изменился. Новый текст — новая версия: поднимите CONSENT_VERSION, ' +
          'добавьте строку в esla.consent_texts миграцией и обновите хэш здесь.',
      );
    });
  }
}

test('в заголовке согласия стоит имя наблюдателя, а не заглушка', () => {
  for (const kind of KINDS) {
    for (const dict of [uz, ru]) {
      const [title] = consentParagraphs(dict, kind, 'Dilnoza');
      assert.ok(title.includes('Dilnoza'), title);
      assert.ok(!title.includes('{observer}'), title);
    }
  }
});

test('имя со знаком доллара подставляется как есть', () => {
  const [title] = consentParagraphs(uz, 'app', 'A$&B');
  assert.ok(title.startsWith('A$&B '), title);
});

test('узбекский текст согласия пишет oʻ и gʻ знаком U+02BB', () => {
  for (const kind of KINDS) {
    assert.ok(!/[oOgG]['‘’`]/.test(consentTemplate(uz, kind)), 'вместо ʻ стоит другой апостроф');
  }
});

test('устаревшее согласие: действующее по прежнему тексту', () => {
  assert.equal(
    consentOutdated({ kind: 'app', status: 'active', consentVersion: 'observe.v2' }),
    true,
  );
  assert.equal(
    consentOutdated({ kind: 'app', status: 'active', consentVersion: CONSENT_VERSION.app }),
    false,
  );
  // Неизвестная версия — не текущая: поручиться за неё нечем.
  assert.equal(consentOutdated({ kind: 'app', status: 'active', consentVersion: null }), true);
});

test('устаревшее согласие: версия у каждого вида своя', () => {
  // У телеграма и клиники текущие версии старше, чем у приложения, — и это
  // не повод предлагать им обновление.
  for (const kind of ['telegram', 'organization'] as const) {
    assert.equal(
      consentOutdated({ kind, status: 'active', consentVersion: CONSENT_VERSION[kind] }),
      false,
    );
  }
  assert.equal(
    consentOutdated({ kind: 'organization', status: 'active', consentVersion: 'observe.v1' }),
    true,
  );
});

test('устаревшее согласие: запрос устаревшим не бывает', () => {
  assert.equal(consentOutdated({ kind: 'app', status: 'pending', consentVersion: null }), false);
});
