import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hasBraceletData, sourceName, sourceNames } from './healthSources';

const EMPTY = { heartRate: null, steps: null, sleepMinutes: null, oxygen: null, hrvMs: null };

test('пакеты называются по-человечески, незнакомые — как есть', () => {
  assert.equal(sourceName('com.sec.android.app.shealth'), 'Samsung Health');
  assert.equal(sourceName('com.xiaomi.wearable'), 'Mi Fitness');
  assert.equal(sourceName('org.example.band'), 'org.example.band');
});

test('источники без повторов', () => {
  const at = '2026-11-27T20:00:00';
  const names = sourceNames({
    ...EMPTY,
    heartRate: { value: 70, measuredAt: at, source: 'com.sec.android.app.shealth' },
    steps: { value: 900, measuredAt: at, source: 'com.sec.android.app.shealth' },
    sleepMinutes: { value: 400, measuredAt: at, source: 'com.xiaomi.wearable' },
  });
  assert.deepEqual(names, ['Samsung Health', 'Mi Fitness']);
  assert.deepEqual(sourceNames(EMPTY), []);
});

test('одни шаги — ещё не браслет', () => {
  const at = '2026-11-27T20:00:00';
  assert.equal(
    hasBraceletData({ ...EMPTY, steps: { value: 900, measuredAt: at, source: null } }),
    false,
  );
  assert.equal(hasBraceletData({ ...EMPTY, heartRate: { value: 70, measuredAt: at } }), true);
  assert.equal(hasBraceletData({ ...EMPTY, sleepMinutes: { value: 300, measuredAt: at } }), true);
});
