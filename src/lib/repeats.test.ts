import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planRepeats, repeatBody, repeatId, REPEAT_OFFSETS_MIN } from './repeats';

const aspirin = { plannedAt: '2026-12-02T08:00:00', name: 'Аспирин', dosage: '100 мг' };
const metformin = { plannedAt: '2026-12-02T08:00:00', name: 'Метформин', dosage: null };
const evening = { plannedAt: '2026-12-02T20:00:00', name: 'Эналаприл', dosage: '5 мг' };

describe('повторы напоминания', () => {
  it('до времени приёма ставит все повторы — от 5 минут до двух часов', () => {
    const plans = planRepeats([aspirin], '2026-12-02T07:00:00', 100);
    assert.equal(plans.length, REPEAT_OFFSETS_MIN.length);
    assert.equal(plans[0].fireAt, '2026-12-02T08:05:00');
    assert.equal(plans.at(-1)?.fireAt, '2026-12-02T10:00:00');
  });

  it('прошедшие повторы не ставит, оставшиеся — ставит', () => {
    const plans = planRepeats([aspirin], '2026-12-02T08:27:00', 100);
    assert.equal(plans[0].fireAt, '2026-12-02T08:30:00');
    assert.ok(plans.every((plan) => plan.fireAt > '2026-12-02T08:27:00'));
  });

  it('повтор «прямо сейчас» пропускает: он мелькнул бы сразу после отметки', () => {
    const plans = planRepeats([aspirin], '2026-12-02T08:04:50', 100);
    assert.equal(plans[0].fireAt, '2026-12-02T08:10:00');
  });

  it('через два часа после приёма повторов больше нет', () => {
    assert.deepEqual(planRepeats([aspirin], '2026-12-02T10:00:00', 100), []);
  });

  it('лекарства одного времени идут одним повтором', () => {
    const plans = planRepeats([metformin, aspirin], '2026-12-02T07:00:00', 100);
    assert.equal(plans.length, REPEAT_OFFSETS_MIN.length);
    assert.deepEqual(
      plans[0].doses.map((dose) => dose.name),
      ['Аспирин', 'Метформин'],
    );
    assert.equal(repeatBody(plans[0].doses), 'Аспирин 100 мг, Метформин');
  });

  it('порядок лекарств в повторе не зависит от порядка строк', () => {
    const a = planRepeats([metformin, aspirin], '2026-12-02T07:00:00', 100);
    const b = planRepeats([aspirin, metformin], '2026-12-02T07:00:00', 100);
    assert.deepEqual(a, b);
  });

  it('когда мест мало, берёт ближайшие по времени', () => {
    const plans = planRepeats([evening, aspirin], '2026-12-02T07:00:00', 4);
    assert.equal(plans.length, 4);
    assert.ok(plans.every((plan) => plan.plannedAt === aspirin.plannedAt));
  });

  it('без мест не ставит ничего', () => {
    assert.deepEqual(planRepeats([aspirin], '2026-12-02T07:00:00', 0), []);
  });

  it('приёмы дальше полутора суток не трогает', () => {
    const far = { ...aspirin, plannedAt: '2026-12-04T08:00:00' };
    assert.deepEqual(planRepeats([far], '2026-12-02T07:00:00', 100), []);
  });

  it('ночной приём: повторы переходят через полночь', () => {
    const late = { ...aspirin, plannedAt: '2026-12-02T23:30:00' };
    const plans = planRepeats([late], '2026-12-02T23:00:00', 100);
    assert.equal(plans.at(-1)?.fireAt, '2026-12-03T01:30:00');
  });

  it('номер повтора постоянный и различает время и минуту', () => {
    assert.equal(repeatId('2026-12-02T08:00:00', 5), 'esla.repeat.20261202T0800.005');
    assert.notEqual(repeatId('2026-12-02T08:00:00', 5), repeatId('2026-12-02T08:00:00', 10));
    assert.notEqual(repeatId('2026-12-02T08:00:00', 5), repeatId('2026-12-03T08:00:00', 5));
  });
});
