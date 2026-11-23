import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hasCyrillic } from './script';

test('русский заголовок — кириллица', () => {
  assert.equal(hasCyrillic('Кто меня видит'), true);
});

test('узбекский заголовок с oʻ и gʻ — не кириллица', () => {
  assert.equal(hasCyrillic('Yaqin bilan bogʻlanish'), false);
  assert.equal(hasCyrillic('Hali dori qoʻshilmagan'), false);
});

test('латинское имя в русской фразе — вся строка идёт кириллическим шрифтом', () => {
  assert.equal(hasCyrillic('Dilnoza хочет видеть, как вы принимаете лекарства'), true);
});

test('узбекская кириллица (ў, қ, ғ, ҳ) тоже считается', () => {
  assert.equal(hasCyrillic('ўқиш'), true);
  assert.equal(hasCyrillic('ҳа'), true);
});

test('время, код и число — не кириллица', () => {
  assert.equal(hasCyrillic('09:00'), false);
  assert.equal(hasCyrillic('RQFDDN'), false);
  assert.equal(hasCyrillic(42), false);
});

test('составной текст проверяется по частям', () => {
  assert.equal(hasCyrillic(['Sizni koʻradi: ', 1]), false);
  assert.equal(hasCyrillic(['Метформин', ' ', '500 mg']), true);
});

test('пустое и вложенные элементы не считаются', () => {
  assert.equal(hasCyrillic(null), false);
  assert.equal(hasCyrillic(undefined), false);
  assert.equal(hasCyrillic({ props: { children: 'Привет' } }), false);
});
