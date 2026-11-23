import assert from 'node:assert/strict';
import { test } from 'node:test';

import { afterPostponed, planAlarms } from './alarmPlan';
import { parseLocalISO } from './date';

const NOW = '2026-12-03T12:00:00';

test('будущие приёмы становятся будильниками, наступившие — ждущими ответа', () => {
  const { alarms, due } = planAlarms(
    [
      { plannedAt: '2026-12-03T09:00:00', name: 'Metformin', dosage: '500 mg' },
      { plannedAt: '2026-12-03T20:00:00', name: 'Aspirin', dosage: '100 mg' },
      { plannedAt: '2026-12-04T09:00:00', name: 'Metformin', dosage: '500 mg' },
    ],
    NOW,
  );
  assert.deepEqual(due, ['2026-12-03T09:00:00']);
  assert.deepEqual(
    alarms.map((alarm) => alarm.plannedAt),
    ['2026-12-03T20:00:00', '2026-12-04T09:00:00'],
  );
  assert.equal(alarms[0].at, parseLocalISO('2026-12-03T20:00:00').getTime());
});

test('лекарства одного времени — один будильник, по алфавиту', () => {
  const { alarms } = planAlarms(
    [
      { plannedAt: '2026-12-03T20:00:00', name: 'Metformin', dosage: '500 mg' },
      { plannedAt: '2026-12-03T20:00:00', name: 'Aspirin', dosage: null },
    ],
    NOW,
  );
  assert.equal(alarms.length, 1);
  assert.deepEqual(
    alarms[0].doses.map((dose) => dose.name),
    ['Aspirin', 'Metformin'],
  );
});

test('время приёма ровно сейчас будильником уже не ставится', () => {
  const { alarms, due } = planAlarms([{ plannedAt: NOW, name: 'Aspirin', dosage: null }], NOW);
  assert.equal(alarms.length, 0);
  assert.deepEqual(due, [NOW]);
});

test('при нехватке мест остаются ближайшие', () => {
  const pending = [5, 1, 3, 2, 4].map((day) => ({
    plannedAt: `2026-12-0${3 + day}T09:00:00`,
    name: 'Aspirin',
    dosage: null,
  }));
  const { alarms } = planAlarms(pending, NOW, 2);
  assert.deepEqual(
    alarms.map((alarm) => alarm.plannedAt),
    ['2026-12-04T09:00:00', '2026-12-05T09:00:00'],
  );
  assert.equal(planAlarms(pending, NOW, 0).alarms.length, 0);
});

test('пустой список — ни будильников, ни ожидающих', () => {
  assert.deepEqual(planAlarms([], NOW), { alarms: [], due: [] });
});

test('повторы раньше отложенного звонка снимаются, остальные остаются', () => {
  const plans = [
    { plannedAt: '2026-12-03T12:00:00', fireAt: '2026-12-03T12:05:00' },
    { plannedAt: '2026-12-03T12:00:00', fireAt: '2026-12-03T12:10:00' },
    { plannedAt: '2026-12-03T12:00:00', fireAt: '2026-12-03T12:15:00' },
    { plannedAt: '2026-12-03T11:00:00', fireAt: '2026-12-03T12:05:00' },
  ];
  const until = { '2026-12-03T12:00:00': parseLocalISO('2026-12-03T12:10:30').getTime() };
  assert.deepEqual(
    afterPostponed(plans, until).map((plan) => `${plan.plannedAt.slice(11, 16)}>${plan.fireAt.slice(11, 16)}`),
    ['12:00>12:15', '11:00>12:05'],
  );
  assert.equal(afterPostponed(plans, {}).length, 4);
});
