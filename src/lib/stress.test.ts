import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays } from './date';
import {
  BASELINE_DAYS,
  MIN_BASELINE_DAYS,
  estimateStress,
  median,
  recordHrv,
  stressState,
  type HrvDay,
} from './stress';

const TODAY = '2026-11-26';

/** Ровный ориентир: `days` прошлых дней с одним и тем же значением. */
function baseline(days: number, rmssd: number): HrvDay[] {
  return Array.from({ length: days }, (_, i) => ({ day: addDays(TODAY, -(i + 1)), rmssd }));
}

test('медиана: нечётное, чётное и пустое', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});

test('без измерения за сегодня оценки нет', () => {
  assert.equal(estimateStress(baseline(10, 20), TODAY), null);
});

test('меньше пяти дней ориентира — оценки нет, а не «низкое»', () => {
  const history = [...baseline(4, 20), { day: TODAY, rmssd: 5 }];
  assert.equal(estimateStress(history, TODAY), null);
});

test('пять дней ориентира уже дают оценку', () => {
  const history = [...baseline(5, 20), { day: TODAY, rmssd: 20 }];
  assert.equal(estimateStress(history, TODAY), 'low');
});

test('границы: 0.85 и выше — низкое, 0.65–0.85 — среднее, ниже — высокое', () => {
  const level = (rmssd: number) =>
    estimateStress([...baseline(7, 100), { day: TODAY, rmssd }], TODAY);
  assert.equal(level(130), 'low');
  assert.equal(level(85), 'low');
  assert.equal(level(84.9), 'medium');
  assert.equal(level(65), 'medium');
  assert.equal(level(64.9), 'high');
  assert.equal(level(10), 'high');
});

test('низкая вариабельность пожилого человека — не напряжение, если она для него обычна', () => {
  // 15 мс у молодого считалось бы очень низким. Здесь это обычный день.
  const history = [...baseline(14, 15), { day: TODAY, rmssd: 15 }];
  assert.equal(estimateStress(history, TODAY), 'low');
});

test('ориентир — медиана: одна плохая ночь его не сдвигает', () => {
  const history = [
    ...baseline(6, 40),
    { day: addDays(TODAY, -7), rmssd: 5 },
    { day: TODAY, rmssd: 36 },
  ];
  assert.equal(estimateStress(history, TODAY), 'low');
});

test('сегодняшнее значение в ориентир не входит', () => {
  // Четыре прошлых дня плюс сегодня — это всё ещё четыре дня ориентира.
  const history = [...baseline(4, 30), { day: TODAY, rmssd: 30 }];
  assert.equal(estimateStress(history, TODAY), null);
});

test('дни старше двух недель в ориентир не входят', () => {
  const old = Array.from({ length: 10 }, (_, i) => ({
    day: addDays(TODAY, -(BASELINE_DAYS + 1 + i)),
    rmssd: 30,
  }));
  assert.equal(estimateStress([...old, { day: TODAY, rmssd: 30 }], TODAY), null);
});

test('нули и мусор от браслета измерением не считаются', () => {
  const history = [
    ...baseline(4, 30),
    { day: addDays(TODAY, -5), rmssd: 0 },
    { day: addDays(TODAY, -6), rmssd: Number.NaN },
    { day: TODAY, rmssd: 30 },
  ];
  assert.equal(estimateStress(history, TODAY), null);
  assert.equal(estimateStress([...baseline(6, 30), { day: TODAY, rmssd: 0 }], TODAY), null);
});

test('запись дня: одно значение на сутки, последнее заменяет прежнее', () => {
  let history = recordHrv([], TODAY, 20);
  history = recordHrv(history, TODAY, 25);
  assert.deepEqual(history, [{ day: TODAY, rmssd: 25 }]);
});

test('запись дня: хранится сегодня и четырнадцать прошлых дней, по порядку', () => {
  let history: HrvDay[] = [];
  for (let i = 30; i >= 0; i -= 1) history = recordHrv(history, addDays(TODAY, -i), 20 + i);
  assert.equal(history.length, BASELINE_DAYS + 1);
  assert.equal(history[0].day, addDays(TODAY, -BASELINE_DAYS));
  assert.equal(history.at(-1)?.day, TODAY);
});

test('запись дня: дни из будущего и мусор уходят, негодное значение не пишется', () => {
  const history = recordHrv(
    [
      { day: addDays(TODAY, 3), rmssd: 20 },
      { day: addDays(TODAY, -1), rmssd: -4 },
      { day: addDays(TODAY, -2), rmssd: 22 },
    ],
    TODAY,
    0,
  );
  assert.deepEqual(history, [{ day: addDays(TODAY, -2), rmssd: 22 }]);
});

test('набранная по дням история даёт оценку на шестой день', () => {
  let history: HrvDay[] = [];
  for (let i = 5; i >= 1; i -= 1) {
    const day = addDays(TODAY, -i);
    history = recordHrv(history, day, 30);
    assert.equal(estimateStress(history, day), null);
  }
  history = recordHrv(history, TODAY, 18);
  assert.equal(estimateStress(history, TODAY), 'high');
});

test('состояние оценки: уровень, когда ориентир набрался', () => {
  const history = [...baseline(7, 20), { day: TODAY, rmssd: 20 }];
  assert.deepEqual(stressState(history, TODAY), { kind: 'level', level: 'low' });
});

test('состояние оценки: ориентир ещё копится — так и говорим, а не «спокойно»', () => {
  // Первый день с браслетом: измерение есть, прошлых дней нет.
  assert.deepEqual(stressState([{ day: TODAY, rmssd: 20 }], TODAY), {
    kind: 'collecting',
    days: 0,
  });
  const short = MIN_BASELINE_DAYS - 1;
  assert.deepEqual(stressState([...baseline(short, 20), { day: TODAY, rmssd: 8 }], TODAY), {
    kind: 'collecting',
    days: short,
  });
  // Сегодня ещё не меряли, но дневник уже начат.
  assert.deepEqual(stressState(baseline(2, 20), TODAY), { kind: 'collecting', days: 2 });
});

test('состояние оценки: браслет вариабельность не меряет — не обещаем «ещё несколько дней»', () => {
  assert.deepEqual(stressState([], TODAY), { kind: 'none' });
  // Мусорные значения измерением не считаются.
  assert.deepEqual(stressState([{ day: TODAY, rmssd: 0 }], TODAY), { kind: 'none' });
});

test('состояние оценки: ориентир есть, а за сегодня измерения нет — «нет данных»', () => {
  assert.deepEqual(stressState(baseline(7, 20), TODAY), { kind: 'none' });
});
