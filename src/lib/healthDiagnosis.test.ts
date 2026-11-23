import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allSources, verdict, type SourceReport } from './healthDiagnosis';

const row = (field: SourceReport['field'], over: Partial<SourceReport> = {}): SourceReport => ({
  field,
  allowed: true,
  count: 0,
  latestAt: null,
  sources: [],
  ...over,
});
const all = (over: Partial<Record<SourceReport['field'], Partial<SourceReport>>> = {}) =>
  (['heartRate', 'steps', 'sleepMinutes', 'oxygen'] as const).map((field) => row(field, over[field]));

test('ничего не разрешено читать', () => {
  assert.equal(verdict(all().map((r) => ({ ...r, allowed: false }))), 'no-permission');
});

test('разрешено, но Health Connect пуст', () => {
  assert.equal(verdict(all()), 'empty');
});

test('есть только шаги самого телефона — приложение браслета не пишет', () => {
  const reports = all({ steps: { count: 40, sources: ['com.sec.android.app.shealth'] } });
  assert.equal(verdict(reports), 'no-band-app');
  assert.deepEqual(allSources(reports), ['com.sec.android.app.shealth']);
});

test('Mi Fitness пишет шаги и сон, пульса нет', () => {
  const reports = all({
    steps: { count: 12, sources: ['com.xiaomi.wearable', 'com.sec.android.app.shealth'] },
    sleepMinutes: { count: 1, sources: ['com.xiaomi.wearable'] },
  });
  assert.equal(verdict(reports), 'band-no-heart');
  assert.deepEqual(allSources(reports), ['com.xiaomi.wearable', 'com.sec.android.app.shealth']);
});

test('Mi Fitness пишет и пульс', () => {
  const reports = all({
    steps: { count: 12, sources: ['com.mi.health'] },
    heartRate: { count: 3, sources: ['com.mi.health'] },
  });
  assert.equal(verdict(reports), 'ok');
});

test('часть показателей не разрешена — это ещё не «ничего не разрешено»', () => {
  const reports = all({ heartRate: { allowed: false }, steps: { count: 5, sources: ['a.b'] } });
  assert.equal(verdict(reports), 'no-band-app');
});
