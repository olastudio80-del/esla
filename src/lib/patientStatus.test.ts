import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { groupDoseDays, overallStatus, type HistoryDose } from './patientStatus';

const calm = {
  unknown: false,
  hasAlarm: false,
  missedToday: 0,
  silent: false,
  totalToday: 3,
  takenToday: 3,
  hasReadings: true,
};

describe('как дела у родителя', () => {
  it('всё принято — всё спокойно', () => {
    assert.equal(overallStatus(calm), 'ok');
  });

  it('приёмы ещё впереди — ждём, а не тревога', () => {
    assert.equal(overallStatus({ ...calm, takenToday: 1 }), 'waiting');
  });

  it('тревога важнее всего остального', () => {
    assert.equal(
      overallStatus({ ...calm, hasAlarm: true, missedToday: 2, silent: true, unknown: true }),
      'alarm',
    );
  });

  it('пропуск важнее «не смогли узнать» и «нет связи»', () => {
    assert.equal(overallStatus({ ...calm, missedToday: 1, unknown: true, silent: true }), 'missed');
  });

  it('увиденная недавняя тревога — не «всё спокойно»', () => {
    assert.equal(overallStatus({ ...calm, recentAlarm: true }), 'recent');
    assert.equal(overallStatus({ ...calm, recentAlarm: true, missedToday: 1 }), 'missed');
  });

  it('данные не прочитались — спокойствия не утверждаем', () => {
    assert.equal(overallStatus({ ...calm, unknown: true }), 'unknown');
  });

  it('сутки без связи — не «всё спокойно», даже если вчера всё было принято', () => {
    assert.equal(overallStatus({ ...calm, silent: true }), 'silent');
  });

  it('данных ещё не было вовсе', () => {
    assert.equal(overallStatus({ ...calm, totalToday: 0, takenToday: 0, hasReadings: false }), 'empty');
  });

  it('лекарств на сегодня нет, но браслет на связи — спокойно', () => {
    assert.equal(overallStatus({ ...calm, totalToday: 0, takenToday: 0 }), 'ok');
  });
});

describe('приёмы по дням', () => {
  const dose = (plannedAt: string, name: string): HistoryDose => ({
    id: `${plannedAt}-${name}`,
    plannedAt,
    name,
    dosage: null,
    status: 'taken',
  });

  it('семь дней, сегодняшний последним, пустые дни на месте', () => {
    const days = groupDoseDays([dose('2026-12-02T08:00:00', 'А')], 7, '2026-12-02');
    assert.equal(days.length, 7);
    assert.equal(days[6].date, '2026-12-02');
    assert.equal(days[6].doses.length, 1);
    assert.equal(days[5].doses.length, 0);
  });

  it('внутри дня — по времени, при равном времени по названию', () => {
    const days = groupDoseDays(
      [
        dose('2026-12-02T20:00:00', 'Б'),
        dose('2026-12-02T08:00:00', 'В'),
        dose('2026-12-02T08:00:00', 'А'),
      ],
      1,
      '2026-12-02',
    );
    assert.deepEqual(
      days[0].doses.map((item) => item.name),
      ['А', 'В', 'Б'],
    );
  });

  it('приёмы старше недели в неё не попадают', () => {
    const days = groupDoseDays([dose('2026-11-20T08:00:00', 'А')], 7, '2026-12-02');
    assert.ok(days.every((day) => day.doses.length === 0));
  });
});
