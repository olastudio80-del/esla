import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayLabel } from './dayLabel';

describe('день словами', () => {
  it('сегодня и вчера', () => {
    assert.equal(dayLabel('ru', '2026-12-02', '2026-12-02'), 'Сегодня');
    assert.equal(dayLabel('uz', '2026-12-01T17:54:00', '2026-12-02'), 'Kecha');
  });

  it('вчера через границу месяца', () => {
    assert.equal(dayLabel('ru', '2026-11-30', '2026-12-01'), 'Вчера');
  });

  it('остальные дни — число и месяц', () => {
    assert.equal(dayLabel('ru', '2026-11-24', '2026-12-02'), '24 ноября');
    assert.equal(dayLabel('uz', '2026-11-24', '2026-12-02'), '24-noyabr');
  });

  it('прошлый год пишется с годом', () => {
    assert.equal(dayLabel('ru', '2025-12-31', '2026-12-02'), '31 декабря 2025');
  });
});
