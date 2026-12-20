import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setupCritical, setupMissing, setupSteps, type PhoneFacts } from './phoneSetup';

const READY: PhoneFacts = {
  notifications: true,
  exactAlarms: true,
  batteryUnrestricted: true,
  fullScreen: true,
  manufacturer: 'google',
  sdk: 36,
  bandApp: '',
};

test('обычный телефон, всё разрешено — четыре сделанных шага', () => {
  const steps = setupSteps(READY, []);
  assert.deepEqual(
    steps.map((step) => step.id),
    ['notifications', 'exact', 'battery', 'fullScreen'],
  );
  assert.equal(setupMissing(steps), 0);
  assert.equal(setupCritical(steps), false);
});

test('Samsung получает свои шаги, и они ждут отметки человека', () => {
  const steps = setupSteps({ ...READY, manufacturer: 'samsung' }, []);
  assert.deepEqual(
    steps.filter((step) => step.manual).map((step) => step.id),
    ['samsungSleep', 'samsungLock'],
  );
  assert.equal(setupMissing(steps), 2);
  // Непроверяемые шаги тревогой на главном экране не становятся.
  assert.equal(setupCritical(steps), false);
});

test('отмеченный человеком шаг считается сделанным', () => {
  const steps = setupSteps({ ...READY, manufacturer: 'samsung' }, ['samsungSleep']);
  assert.equal(steps.find((step) => step.id === 'samsungSleep')?.done, true);
  assert.equal(setupMissing(steps), 1);
});

test('Xiaomi, Redmi и POCO — одни и те же шаги', () => {
  for (const maker of ['Xiaomi', 'redmi', 'POCO']) {
    const ids = setupSteps({ ...READY, manufacturer: maker }, []).map((step) => step.id);
    assert.ok(ids.includes('xiaomiAutostart') && ids.includes('xiaomiLock'), maker);
  }
});

test('шаг про браслет есть только при установленном приложении браслета', () => {
  assert.equal(setupSteps(READY, []).some((step) => step.id === 'band'), false);
  const withBand = setupSteps({ ...READY, bandApp: 'com.xiaomi.wearable' }, []);
  assert.equal(withBand.some((step) => step.id === 'band'), true);
});

test('старый Android: шагов про точное время и окно будильника нет', () => {
  const ids = setupSteps({ ...READY, sdk: 30 }, []).map((step) => step.id);
  assert.deepEqual(ids, ['notifications', 'battery']);
  const mid = setupSteps({ ...READY, sdk: 33 }, []).map((step) => step.id);
  assert.deepEqual(mid, ['notifications', 'exact', 'battery']);
});

test('запрет работы в фоне — отдельный шаг, и только когда он стоит', () => {
  assert.equal(setupSteps(READY, []).some((step) => step.id === 'restricted'), false);
  const steps = setupSteps({ ...READY, backgroundRestricted: true }, []);
  assert.equal(steps.find((step) => step.id === 'restricted')?.done, false);
  assert.equal(setupCritical(steps), true);
});

test('«не останавливать неиспользуемое» проверяется само на Android 11+', () => {
  // Старая сборка этого не сообщает — шага нет.
  assert.equal(setupSteps(READY, []).some((step) => step.id === 'unused'), false);
  const off = setupSteps({ ...READY, unusedExempt: false }, []);
  assert.equal(off.find((step) => step.id === 'unused')?.done, false);
  assert.equal(setupCritical(off), true);
  assert.equal(setupSteps({ ...READY, unusedExempt: true }, []).find((s) => s.id === 'unused')?.done, true);
  assert.equal(setupSteps({ ...READY, sdk: 29, unusedExempt: false }, []).some((s) => s.id === 'unused'), false);
});

test('автозапуск Xiaomi: прочитался — проверяется сам, нет — отмечает человек', () => {
  const find = (value: string | undefined) =>
    setupSteps({ ...READY, manufacturer: 'xiaomi', miuiAutostart: value }, []).find(
      (step) => step.id === 'xiaomiAutostart',
    );
  assert.deepEqual(find('on'), { id: 'xiaomiAutostart', done: true, manual: false });
  assert.deepEqual(find('off'), { id: 'xiaomiAutostart', done: false, manual: false });
  assert.deepEqual(find(''), { id: 'xiaomiAutostart', done: false, manual: true });
  assert.deepEqual(find(undefined), { id: 'xiaomiAutostart', done: false, manual: true });
});

test('запрещённые уведомления или батарея — повод предупредить', () => {
  assert.equal(setupCritical(setupSteps({ ...READY, notifications: false }, [])), true);
  assert.equal(setupCritical(setupSteps({ ...READY, batteryUnrestricted: false }, [])), true);
  assert.equal(setupMissing(setupSteps({ ...READY, fullScreen: false, exactAlarms: false }, [])), 2);
});

const IPHONE: PhoneFacts = {
  ...READY,
  manufacturer: 'apple',
  sdk: 26,
  alarmKit: 'authorized',
  lockScreen: true,
  lowPower: false,
};

test('iPhone: свои шаги, без батареи и автозапуска Android', () => {
  const steps = setupSteps(IPHONE, []);
  assert.deepEqual(
    steps.map((step) => step.id),
    ['notifications', 'iosAlarms', 'iosRefresh', 'iosHealth', 'iosBand'],
  );
  assert.equal(setupCritical(steps), false);
  assert.equal(setupMissing(steps), 2);
});

test('iPhone: будильники не разрешены — это важный шаг', () => {
  const steps = setupSteps({ ...IPHONE, alarmKit: 'denied' }, []);
  assert.equal(steps.find((step) => step.id === 'iosAlarms')?.done, false);
  assert.equal(setupCritical(steps), true);
});

test('iPhone до iOS 26: вместо будильника — совет обновиться, его отмечают сами', () => {
  const steps = setupSteps({ ...IPHONE, alarmKit: 'unsupported', sdk: 18 }, ['iosUpdate']);
  assert.equal(steps.some((step) => step.id === 'iosAlarms'), false);
  assert.deepEqual(steps.find((step) => step.id === 'iosUpdate'), {
    id: 'iosUpdate',
    done: true,
    manual: true,
  });
});

test('iPhone: экран блокировки и энергосбережение видны, только когда мешают', () => {
  const steps = setupSteps({ ...IPHONE, lockScreen: false, lowPower: true }, []);
  const ids = steps.map((step) => step.id);
  assert.ok(ids.includes('iosLockScreen'));
  assert.ok(ids.includes('iosLowPower'));
});
