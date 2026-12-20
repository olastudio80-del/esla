import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ageFrom, bloodLine, formatBirthDate } from './emergencyCard';

describe('карта для скорой', () => {
  it('дата рождения — день, месяц, год', () => {
    assert.equal(formatBirthDate('1951-03-07'), '07.03.1951');
  });

  it('группа крови с резусом одной строкой', () => {
    assert.equal(bloodLine('II', '+'), 'A (II) Rh+');
    assert.equal(bloodLine('IV', '-'), 'AB (IV) Rh−');
    assert.equal(bloodLine('I', ''), 'O (I)');
    assert.equal(bloodLine('', '+'), '');
  });

  it('возраст считается по дню рождения, а не по году', () => {
    assert.equal(ageFrom('1951-03-07', '2026-12-02'), 75);
    assert.equal(ageFrom('1951-12-03', '2026-12-02'), 74);
    assert.equal(ageFrom('', '2026-12-02'), null);
  });
});
