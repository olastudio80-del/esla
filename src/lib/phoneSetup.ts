/**
 * Шаги настройки телефона: что нужно, чтобы напоминание пришло вовремя.
 *
 * Часть шагов приложение проверяет само (разрешение выдано или нет), часть
 * проверить нельзя — телефон не говорит, внесено ли приложение в список
 * «никогда не усыплять» и что выбрано для экрана блокировки. Такие шаги
 * человек отмечает сам.
 */

/** То, что о телефоне сообщает нативная часть (features/alarm → PhoneStatus). */
export type PhoneFacts = {
  notifications: boolean;
  exactAlarms: boolean;
  batteryUnrestricted: boolean;
  /** Приложению запрещено работать в фоне. Старая сборка этого не сообщает. */
  backgroundRestricted?: boolean;
  /** Android не остановит приложение за то, что его давно не открывали. */
  unusedExempt?: boolean;
  /** «Автозапуск» на Xiaomi: 'on', 'off' или '' — узнать не удалось. */
  miuiAutostart?: string;
  fullScreen: boolean;
  manufacturer: string;
  sdk: number;
  bandApp: string;
};

export type SetupStepId =
  | 'notifications'
  | 'exact'
  | 'battery'
  | 'restricted'
  | 'unused'
  | 'xiaomiBattery'
  | 'fullScreen'
  | 'samsungSleep'
  | 'samsungLock'
  | 'xiaomiAutostart'
  | 'xiaomiLock'
  | 'band';

export type SetupStep = {
  id: SetupStepId;
  done: boolean;
  /** Проверить нельзя: «сделано» говорит сам человек. */
  manual: boolean;
};

/**
 * Какие шаги показать на этом телефоне и какие из них уже сделаны.
 *
 * Шаги, которых на этом телефоне нет (разрешение на окно будильника до
 * Android 14, пункты Samsung на другом телефоне), в список не попадают
 * вовсе: человеку незачем читать про чужой телефон.
 */
export function setupSteps(facts: PhoneFacts, manualDone: readonly string[]): SetupStep[] {
  const marked = new Set(manualDone);
  const maker = facts.manufacturer.toLowerCase();
  const steps: SetupStep[] = [];
  const auto = (id: SetupStepId, done: boolean) => steps.push({ id, done, manual: false });
  const manual = (id: SetupStepId) => steps.push({ id, done: marked.has(id), manual: true });

  auto('notifications', facts.notifications);
  // Отдельное разрешение на точное время появилось в Android 12.
  if (facts.sdk >= 31) auto('exact', facts.exactAlarms);
  auto('battery', facts.batteryUnrestricted);
  // Отдельный запрет работы в фоне виден только когда он стоит: шаг есть лишь тогда.
  if (facts.backgroundRestricted) auto('restricted', false);
  // Android 11+ останавливает давно не открывавшееся приложение — а человек
  // может месяцами отвечать только из окна будильника, не заходя внутрь.
  if (facts.sdk >= 30 && facts.unusedExempt !== undefined) auto('unused', facts.unusedExempt);
  // Окно во весь экран человек может запретить начиная с Android 14.
  if (facts.sdk >= 34) auto('fullScreen', facts.fullScreen);

  if (maker.includes('samsung')) {
    manual('samsungSleep');
    manual('samsungLock');
  } else if (/xiaomi|redmi|poco/.test(maker)) {
    // Автозапуск MIUI иногда удаётся прочитать — тогда шаг проверяется сам.
    if (facts.miuiAutostart === 'on' || facts.miuiAutostart === 'off') {
      auto('xiaomiAutostart', facts.miuiAutostart === 'on');
    } else {
      manual('xiaomiAutostart');
    }
    manual('xiaomiBattery');
    manual('xiaomiLock');
  }
  // Про браслет — только если его приложение на телефоне стоит.
  if (facts.bandApp) manual('band');
  return steps;
}

/** Сколько шагов ещё не сделано. */
export function setupMissing(steps: readonly SetupStep[]): number {
  return steps.filter((step) => !step.done).length;
}

/**
 * Не хватает ли того, без чего напоминание может не прийти вовсе, — повод
 * сказать об этом на главном экране. Шаги «на усмотрение» сюда не входят:
 * про них человек мог сознательно сказать «позже».
 */
export function setupCritical(steps: readonly SetupStep[]): boolean {
  return steps.some((step) => !step.manual && !step.done);
}
