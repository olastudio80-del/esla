import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { averageOf, daysWithData, emptyWeek, lastDays, rangeByDay, sleepByDay } from './healthHistory';

const days = lastDays(7, '2026-12-02');

describe('неделя показателей', () => {
  it('семь дней, сегодняшний последним', () => {
    assert.equal(days.length, 7);
    assert.equal(days[0], '2026-11-26');
    assert.equal(days[6], '2026-12-02');
  });

  it('неделя переходит через границу месяца', () => {
    assert.deepEqual(lastDays(3, '2026-03-01'), ['2026-02-27', '2026-02-28', '2026-03-01']);
  });

  it('пустая неделя — прочерки во всех днях', () => {
    const week = emptyWeek(days);
    assert.equal(daysWithData(week.steps), 0);
    assert.equal(week.heartRate.length, 7);
  });

  it('ночной сон относится к дню пробуждения', () => {
    const sleep = sleepByDay(days, [{ start: '2026-12-01T23:00:00', end: '2026-12-02T06:30:00' }]);
    assert.equal(sleep[6], 450);
    assert.equal(sleep[5], null);
  });

  it('дневной сон прибавляется к ночному', () => {
    const sleep = sleepByDay(days, [
      { start: '2026-12-01T23:00:00', end: '2026-12-02T06:00:00' },
      { start: '2026-12-02T14:00:00', end: '2026-12-02T15:00:00' },
    ]);
    assert.equal(sleep[6], 480);
  });

  it('сон с перевёрнутым временем не считается', () => {
    const sleep = sleepByDay(days, [{ start: '2026-12-02T06:00:00', end: '2026-12-02T05:00:00' }]);
    assert.equal(sleep[6], null);
  });

  it('пульс по дням: низкий, высокий, средний', () => {
    const heart = rangeByDay(days, [
      { at: '2026-12-02T08:00:00', value: 60 },
      { at: '2026-12-02T12:00:00', value: 90 },
      { at: '2026-12-01T12:00:00', value: 72 },
      { at: '2026-11-01T12:00:00', value: 200 },
    ]);
    assert.deepEqual(heart[6], { min: 60, max: 90, avg: 75 });
    assert.deepEqual(heart[5], { min: 72, max: 72, avg: 72 });
    assert.equal(heart[4], null);
  });

  it('мусорное значение браслета в расчёт не идёт', () => {
    const heart = rangeByDay(days, [{ at: '2026-12-02T08:00:00', value: Number.NaN }]);
    assert.equal(heart[6], null);
  });

  it('среднее считается только по дням с данными', () => {
    assert.equal(averageOf([null, 4000, null, 6000]), 5000);
    assert.equal(averageOf([null, null]), null);
  });
});
