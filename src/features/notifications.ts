import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { listDosesForDate, unconfirmedDoses, type UnconfirmedDose } from '@/db/doses';
import { listMedications, setNotificationId } from '@/db/medications';
import type { Meal, Medication } from '@/db/types';
import {
  alarmAvailable,
  alarmCount,
  postponedUntil,
  scheduleAlarm,
  setAlarms,
} from '@/features/alarm';
import { translate } from '@/i18n';
import { afterPostponed, ALARM_DAYS_AHEAD, ALARM_LIMIT, planAlarms } from '@/lib/alarmPlan';
import { addDays, atTime, dateKey, localISO, parseLocalISO } from '@/lib/date';
import { planRepeats, repeatBody, REPEAT_OFFSETS_MIN } from '@/lib/repeats';
import { storedReminderPrefs, type Lang } from '@/store/prefs';

/**
 * Канал напоминаний. Важность MAX и вибрация здесь не ради громкости:
 * именно через системное уведомление телефона вибрирует фитнес-браслет —
 * приложение браслета (Mi Fitness, Zepp, Samsung Health) зеркалит
 * уведомления на устройство. Своего протокола к браслету нам не нужно.
 */
/**
 * Канал напоминаний о приёме. Настройки канала Android после создания менять
 * не даёт, поэтому новое поведение — это новый канал, а старый удаляется.
 */
export const DOSE_CHANNEL = 'dose-alarm';
const OLD_DOSE_CHANNELS = ['dose-reminders'];
/** Свой сигнал: около 15 секунд, чтобы его услышали из другой комнаты. */
const DOSE_SOUND = 'esla_alarm.wav';

/**
 * iOS хранит не больше 64 отложенных локальных уведомлений, лишние молча
 * отбрасываются. Поэтому курсовые лекарства планируются по дням только
 * пока укладываемся в бюджет, а остальное — повторяющимся ежедневным
 * триггером (одно уведомление на одно время приёма).
 */
const PENDING_BUDGET = Platform.OS === 'ios' ? 56 : 400;

/**
 * Сколько всего уведомлений держим в планировщике вместе с повторами.
 * Android не даёт приложению больше 500 будильников, iPhone — больше 64
 * уведомлений; до края не доходим.
 */
const PENDING_TOTAL = Platform.OS === 'ios' ? 60 : 480;

/**
 * Будильник не поставился — до конца этого запуска напоминаем по-старому,
 * уведомлениями. Напоминание попроще лучше, чем никакого.
 */
let alarmBroken = false;

/**
 * Звонит ли о приёме будильник (окно поверх блокировки), а не уведомление.
 * Настройку можно передать явно: запись на диск идёт следом за нажатием.
 */
async function alarmOn(explicit?: boolean): Promise<boolean> {
  if (!alarmAvailable() || alarmBroken) return false;
  return explicit ?? (await storedReminderPrefs()).alarm;
}

/** До какого горизонта расписываем курс по отдельным дням. */
const COURSE_HORIZON_DAYS = 14;

/**
 * Точная доставка вместо «по возможности».
 *
 * По умолчанию Android использует setExactAndAllowWhileIdle(), и прошивки
 * Xiaomi, Samsung, Huawei откладывают такие уведомления на минуты ради
 * экономии батареи. Для напоминания о лекарстве это недопустимо, поэтому
 * берём setAlarmClock() — его система не переносит. Документация
 * expo-notifications прямо называет напоминания о лекарствах случаем,
 * для которого этот режим и предназначен. Требует разрешения
 * USE_EXACT_ALARM, объявленного в app.json; без него Android молча
 * вернётся к обычному режиму, и приложение продолжит работать.
 */
const DELIVERY = 'alarmClock' as const;

/** Как приложение показывает уведомление, когда оно открыто. */
export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function configureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  for (const old of OLD_DOSE_CHANNELS) {
    await Notifications.deleteNotificationChannelAsync(old).catch(() => {});
  }
  await Notifications.setNotificationChannelAsync(DOSE_CHANNEL, {
    name: 'Dori eslatmalari',
    importance: Notifications.AndroidImportance.MAX,
    // Три длинных толчка: браслет и телефон в кармане должны их донести.
    vibrationPattern: [0, 700, 300, 700, 300, 700],
    enableVibrate: true,
    sound: DOSE_SOUND,
    // Как будильник, а не как сообщение: звук идёт на громкости будильника.
    // Громкость уведомлений у пожилых людей часто убрана в ноль — из-за неё
    // напоминание приходило беззвучно, и казалось, что его не было.
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function getPermissionGranted(): Promise<boolean> {
  const { granted } = await Notifications.getPermissionsAsync();
  return granted;
}

/** Спрашивает разрешение. На Android 13+ без него уведомлений не будет вовсе. */
export async function requestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  // canAskAgain === false означает отказ навсегда: дальше только настройки телефона.
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

function mealLabel(lang: Lang, meal: Meal): string | null {
  if (meal === 'after') return translate(lang, 'afterMeal');
  if (meal === 'before') return translate(lang, 'beforeMeal');
  if (meal === 'with') return translate(lang, 'withMeal');
  return null;
}

function doseBody(lang: Lang, med: Medication): string {
  const dosage = med.dosage ?? '';
  const meal = mealLabel(lang, med.meal);
  return meal
    ? translate(lang, 'notifBodyWithMeal', { name: med.name, dosage, meal })
    : translate(lang, 'notifBody', { name: med.name, dosage });
}

/** Последний день курса, либо null для постоянного приёма. */
function courseEnd(med: Medication): string | null {
  if (med.course_days == null) return null;
  return addDays(med.started_on, med.course_days - 1);
}

/** Метка «это наше напоминание о приёме»: по ней видно, что можно снимать. */
const DOSE_KIND = 'dose';

/**
 * Метка повтора: «лекарство ещё не принято». Повторы ставит и снимает
 * отдельная сверка (syncRepeats), пересборка расписания их не трогает.
 */
const REPEAT_KIND = 'dose-repeat';

/**
 * Кнопка «Ichdim» прямо в напоминании: отметить приём, не открывая
 * приложение. Пожилому человеку так на один шаг меньше, а близкие и
 * клиника видят отметку сразу, а не при следующем заходе.
 */
export const DOSE_CATEGORY = 'esla.dose';
/** Повтор сразу о нескольких лекарствах: кнопка отмечает их все. */
export const DOSE_ALL_CATEGORY = 'esla.dose.all';
export const TOOK_ACTION = 'esla.took';

/** Объявить системе кнопки напоминания. Подписи — на языке приложения. */
export async function configureDoseActions(lang: Lang): Promise<void> {
  await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY, [
    {
      identifier: TOOK_ACTION,
      buttonTitle: translate(lang, 'doseTaken'),
      options: { opensAppToForeground: false },
    },
  ]);
  await Notifications.setNotificationCategoryAsync(DOSE_ALL_CATEGORY, [
    {
      identifier: TOOK_ACTION,
      buttonTitle: translate(lang, 'doseTakenAll'),
      options: { opensAppToForeground: false },
    },
  ]);
}

export type ScheduleReport = {
  /** Сколько уведомлений поставлено в систему. */
  scheduled: number;
  /** Лекарства, у которых курс уже закончился — им уведомления не нужны. */
  finished: string[];
  /**
   * Лекарства, которым напоминание поставить не удалось. Остальные при этом
   * поставлены: падение одного шага больше не забирает расписание целиком.
   */
  failed: string[];
  /** true, если пришлось экономить бюджет отложенных уведомлений. */
  budgetReached: boolean;
  /** false — расписание не пустое, а невозможное: разрешения нет. */
  permission: boolean;
  /** Когда расписание пересобирали в последний раз. */
  checkedAt: string;
};

/**
 * Отчёт последнего прохода.
 *
 * Проход идёт без экрана — при запуске, после правки лекарства, после смены
 * языка, — и его отчёт раньше выбрасывался. Напоминание, которое не
 * поставилось, само о себе не напомнит, поэтому отчёту нужно место, где
 * человек его найдёт: раздел «Eslatmalar» в настройках читает его отсюда.
 */
let lastReport: ScheduleReport | null = null;

export function getLastScheduleReport(): ScheduleReport | null {
  return lastReport;
}

/**
 * Проходы идут по очереди: rescheduleAll зовут и запуск, и правка лекарств,
 * и смена языка. Два одновременных прохода поставили бы по напоминанию
 * каждый и сняли бы не свои — человек получил бы два одинаковых напоминания
 * на одно время.
 */
let tail: Promise<unknown> = Promise.resolve();

/**
 * Пересобирает все напоминания.
 *
 * Полная пересборка вместо точечных правок выбрана сознательно: расписание
 * короткое, а рассинхрон между базой и системным планировщиком означал бы
 * пропущенную таблетку — цена ошибки выше экономии на пересчёте.
 */
export function rescheduleAll(lang: Lang, alarmScreen?: boolean): Promise<ScheduleReport> {
  const pass = async () => {
    const alarm = await alarmOn(alarmScreen);
    const report = await runReschedule(lang, alarm);
    // Повторы и будильники — следом, в той же очереди: им нужно знать,
    // сколько мест в планировщике осталось после основных напоминаний.
    await runSyncRepeats({ lang, alarm }).catch((error) =>
      console.warn('[esla] повторы напоминаний не расставлены', error),
    );
    // Будильник не встал — основные напоминания возвращаются уведомлениями.
    if (alarm && alarmBroken) return runReschedule(lang, false);
    return report;
  };
  const run = tail.then(pass, pass);
  // Отказ не обрывает очередь: следующий проход всё равно должен состояться.
  tail = run.catch(() => undefined);
  return run;
}

export type RepeatOptions = {
  /** Язык текста. Не передан — читается из настроек на диске. */
  lang?: Lang;
  /**
   * Включены ли повторы. Не передано — читается из настроек на диске. Экран
   * настроек передаёт значение сам: запись на диск идёт следом за нажатием,
   * и чтение могло бы вернуть прежнее.
   */
  enabled?: boolean;
  /** Звонит ли о приёме будильник. Не передано — по настройке на диске. */
  alarm?: boolean;
};

/**
 * Сверить повторы напоминаний с тем, что на самом деле не отмечено.
 *
 * Зовётся после каждой отметки приёма (в приложении и из напоминания), при
 * запуске и из фоновой задачи. Лишние повторы снимает, недостающие ставит,
 * а напоминания об уже отмеченных приёмах убирает со шторки.
 *
 * @returns сколько повторов стоит в планировщике после сверки
 */
export function syncRepeats(options: RepeatOptions = {}): Promise<number> {
  const run = tail.then(
    () => runSyncRepeats(options),
    () => runSyncRepeats(options),
  );
  tail = run.catch(() => undefined);
  return run;
}

async function runSyncRepeats(options: RepeatOptions): Promise<number> {
  if (!(await getPermissionGranted())) return 0;

  const stored =
    options.lang === undefined || options.enabled === undefined
      ? await storedReminderPrefs()
      : null;
  const lang = options.lang ?? stored?.lang ?? 'uz';
  const enabled = options.enabled ?? stored?.repeat ?? true;
  const alarm = await alarmOn(options.alarm);

  const pending = await listPending();
  const standing = new Map<string, string>();
  for (const request of pending) {
    if (request.content.data?.kind !== REPEAT_KIND) continue;
    standing.set(request.identifier, String(request.content.body ?? ''));
  }

  const now = new Date();
  // Назад — на длину цепочки повторов: приём двухчасовой давности ещё может
  // ждать своего последнего повтора, более ранним напоминать уже нечем.
  const lastOffset = REPEAT_OFFSETS_MIN[REPEAT_OFFSETS_MIN.length - 1];
  const since = localISO(new Date(now.getTime() - lastOffset * 60_000));
  const unconfirmed = await unconfirmedDoses(since, alarm ? ALARM_DAYS_AHEAD : 1);

  // Будильники — до повторов: повторам нужно знать, что человек отложил.
  let postponed: Record<string, number> = {};
  if (alarm) {
    try {
      await placeAlarms(unconfirmed, lang, now);
      postponed = await postponedUntil();
    } catch (error) {
      console.warn('[esla] будильники не поставлены', error);
      alarmBroken = true;
    }
  } else if (alarmAvailable()) {
    // Будильник выключен в настройках — в телефоне его быть не должно.
    await setAlarms([], []).catch(() => {});
  }

  // Места под будильники на Android заняты в том же системном пределе, что и повторы.
  // На iPhone будильники AlarmKit не входят в предел 64 уведомлений.
  const alarmSlots = alarm && Platform.OS !== 'ios' ? ALARM_LIMIT + 20 : 0;
  const room = PENDING_TOTAL - (pending.length - standing.size) - alarmSlots;
  const plans = enabled
    ? afterPostponed(planRepeats(unconfirmed, localISO(now), room), postponed)
    : [];

  const wanted = new Set(plans.map((plan) => plan.id));
  await cancelEach([...standing.keys()].filter((id) => !wanted.has(id)));

  const title = translate(lang, 'notifRepeatTitle');
  let placed = 0;
  for (const plan of plans) {
    const body = repeatBody(plan.doses);
    // Тот же повтор с тем же текстом уже стоит — не трогаем.
    if (standing.get(plan.id) === body) {
      placed++;
      continue;
    }
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: plan.id,
        content: {
          title,
          body,
          data: { kind: REPEAT_KIND, plannedAt: plan.plannedAt },
          sound: 'default',
          categoryIdentifier: plan.doses.length > 1 ? DOSE_ALL_CATEGORY : DOSE_CATEGORY,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: parseLocalISO(plan.fireAt),
          channelId: DOSE_CHANNEL,
          delivery: DELIVERY,
        },
      });
      placed++;
    } catch (error) {
      // Один несостоявшийся повтор не должен отменить остальные.
      console.warn('[esla] повтор напоминания не поставлен', plan.id, error);
    }
  }

  await dismissAnswered(new Set(unconfirmed.map((dose) => dose.plannedAt)));
  return placed;
}

/** «Аспирин 100 мг — после еды»: строка лекарства в окне будильника. */
function alarmLine(lang: Lang, dose: UnconfirmedDose): string {
  const name = dose.dosage ? `${dose.name} ${dose.dosage}` : dose.name;
  const meal = mealLabel(lang, dose.meal);
  // Подпись берётся с кнопки выбора и начинается с заглавной; посреди строки она не нужна.
  return meal ? `${name} — ${meal.charAt(0).toLowerCase()}${meal.slice(1)}` : name;
}

/**
 * Поставить будильники на все неотмеченные приёмы впереди.
 *
 * Отмеченное заранее не звонит вовсе: будильник ставится на конкретный день,
 * и принятого лекарства в списке уже нет.
 */
async function placeAlarms(unconfirmed: UnconfirmedDose[], lang: Lang, now: Date): Promise<void> {
  const { alarms, due } = planAlarms(unconfirmed, localISO(now));
  const title = translate(lang, 'notifTitle');
  const later = translate(lang, 'alarmLater');
  await setAlarms(
    alarms.map((alarm) => ({
      id: alarm.plannedAt,
      at: alarm.at,
      title,
      // По лекарству на строку: в окне будильника их читают крупно.
      body: (alarm.doses as UnconfirmedDose[]).map((dose) => alarmLine(lang, dose)).join('\n'),
      took: translate(lang, alarm.doses.length > 1 ? 'doseTakenAll' : 'doseTaken'),
      later,
      plannedAt: alarm.plannedAt,
    })),
    due,
  );
}

/**
 * Убрать со шторки напоминания о приёмах, которые уже отмечены.
 *
 * Повторы приходят отдельными уведомлениями, и к моменту, когда человек
 * нажал «Ichdim», на шторке их может висеть несколько. Отметил — уходят все,
 * а не только то, на котором нажали.
 */
async function dismissAnswered(unconfirmedTimes: Set<string>): Promise<void> {
  let shown: Notifications.Notification[];
  try {
    shown = await Notifications.getPresentedNotificationsAsync();
  } catch (error) {
    console.warn('[esla] показанные напоминания прочитать не удалось', error);
    return;
  }
  if (shown.length === 0) return;

  const actedSlots = new Set<number>();
  for (const dose of await listDosesForDate()) {
    if (dose.schedule_time_id == null) continue;
    if (dose.status === 'taken' || dose.status === 'skipped') actedSlots.add(dose.schedule_time_id);
  }

  for (const { request } of shown) {
    const data = request.content.data ?? {};
    const answered =
      data.kind === REPEAT_KIND
        ? !unconfirmedTimes.has(String(data.plannedAt))
        : data.kind === DOSE_KIND && actedSlots.has(Number(data.timeId));
    if (!answered) continue;
    await Notifications.dismissNotificationAsync(request.identifier).catch(() => {});
  }
}

async function runReschedule(lang: Lang, alarm: boolean): Promise<ScheduleReport> {
  const report: ScheduleReport = {
    scheduled: 0,
    finished: [],
    failed: [],
    budgetReached: false,
    permission: true,
    checkedAt: localISO(),
  };
  // Отчёт виден снаружи с самого начала: даже прерванный проход оставит след.
  lastReport = report;

  if (!(await getPermissionGranted())) {
    report.permission = false;
    return report;
  }

  /*
   * Что уже стоит в системе. Читаем до планирования и ничего пока не снимаем.
   * Раньше проход начинался с cancelAllScheduledNotificationsAsync(), и сбой
   * в середине цикла оставлял лекарства вовсе без напоминаний — молча, до
   * следующего удачного запуска.
   */
  let pending: Notifications.NotificationRequest[] = [];
  try {
    pending = await listPending();
  } catch (error) {
    // Не прочитали — не знаем, что снимать. Ставим новое и не снимаем ничего:
    // цена — возможные двойные напоминания, зато ни одного потерянного.
    console.warn('[esla] не удалось прочитать запланированные напоминания', error);
  }

  const previous = new Map<number, string[]>();
  const untagged: string[] = [];
  for (const request of pending) {
    // «Напомнить через 10 минут» и подсказку про браслет этот проход не
    // ставил и заменить не может — их не трогаем вовсе.
    const tag = doseTag(request);
    if (!tag.ours) continue;
    if (tag.timeId === null) {
      untagged.push(request.identifier);
      continue;
    }
    const ids = previous.get(tag.timeId);
    if (ids) ids.push(request.identifier);
    else previous.set(tag.timeId, [request.identifier]);
  }

  const meds = await listMedications();
  const today = dateKey();

  /*
   * Сколько времён приёма ещё ждут места в бюджете. Без этого запаса курс,
   * расписанный по дням, съедал бы места у лекарств, которые идут дальше по
   * алфавиту: получит ли человек напоминание, зависело бы от первой буквы
   * названия.
   */
  let slotsLeft = meds.reduce((sum, med) => {
    const end = courseEnd(med);
    return end && end < today ? sum : sum + med.times.length;
  }, 0);

  for (const med of meds) {
    if (med.times.length === 0) continue;

    const end = courseEnd(med);
    if (end && end < today) {
      report.finished.push(med.name);
      continue;
    }

    const title = translate(lang, 'notifTitle');
    const body = doseBody(lang, med);

    for (const time of med.times) {
      // timeId в метке — то, по чему следующий проход поймёт, что снимать.
      const data = { kind: DOSE_KIND, medicationId: med.id, timeId: time.id };
      const stale = new Set(previous.get(time.id) ?? []);
      // Это время приёма разбираем здесь, в общий сбор лишнего оно не попадёт.
      previous.delete(time.id);
      // id из базы: у напоминаний прежней версии метки времени приёма нет,
      // и это единственное, чем их можно опознать поштучно.
      if (time.notification_id) stale.add(time.notification_id);
      slotsLeft--;

      if (alarm) {
        // Об этом времени звонит будильник (placeAlarms). Уведомление на ту
        // же минуту дало бы два звука и две карточки на одно лекарство.
        await cancelEach(stale);
        await setNotificationId(time.id, null);
        report.scheduled += 1;
        continue;
      }

      const useDates =
        end !== null &&
        // Курс укладывается в горизонт — расписываем по дням, чтобы
        // напоминания сами прекратились в последний день курса.
        Math.max(0, daysLeft(today, end)) <= COURSE_HORIZON_DAYS &&
        // Место под одно ежедневное напоминание каждому оставшемуся времени
        // приёма держим в запасе.
        report.scheduled + daysLeft(today, end) + 1 + slotsLeft <= PENDING_BUDGET;

      if (!useDates && report.scheduled + slotsLeft >= PENDING_BUDGET) {
        // Бюджет кончился: прежнее напоминание не снимаем и id не трогаем.
        // Устаревшее расписание лучше пустого, а человек прочитает в
        // настройках, что дальние напоминания не влезли.
        report.budgetReached = true;
        continue;
      }

      // Снимаем только это время приёма — и только теперь, когда уже известно,
      // чем его заменить. Вперёд, а не после планирования: iOS держит не
      // больше 64 отложенных уведомлений и лишние отбрасывает молча.
      await cancelEach(stale);

      const fresh: string[] = [];
      try {
        if (useDates) {
          for (let day = today; day <= end; day = addDays(day, 1)) {
            const when = parseLocalISO(atTime(day, time.hour, time.minute));
            if (when.getTime() <= Date.now()) continue; // прошедшее время не планируем
            fresh.push(
              await Notifications.scheduleNotificationAsync({
                content: { title, body, data, sound: 'default', categoryIdentifier: DOSE_CATEGORY },
                trigger: {
                  type: Notifications.SchedulableTriggerInputTypes.DATE,
                  date: when,
                  channelId: DOSE_CHANNEL,
                  delivery: DELIVERY,
                },
              }),
            );
          }
        } else {
          fresh.push(
            await Notifications.scheduleNotificationAsync({
              content: { title, body, data, sound: 'default', categoryIdentifier: DOSE_CATEGORY },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DAILY,
                hour: time.hour,
                minute: time.minute,
                channelId: DOSE_CHANNEL,
                delivery: DELIVERY,
              },
            }),
          );
        }
      } catch (error) {
        // Уже поставленное не откатываем: курс, расписанный до середины,
        // напомнит хотя бы о ближайших днях. Остальные лекарства этот сбой
        // не задевает, а название попадает в отчёт — его человек и увидит.
        console.warn('[esla] напоминание не поставлено', med.name, error);
        if (!report.failed.includes(med.name)) report.failed.push(med.name);
      }

      report.scheduled += fresh.length;
      // Храним первый id: по нему видно, что расписание поставлено.
      await setNotificationId(time.id, fresh[0] ?? null);
    }
  }

  // Остались те, кому замена больше не нужна: лекарство удалили, курс
  // закончился, время приёма убрали.
  for (const ids of previous.values()) await cancelEach(ids);

  /*
   * Напоминания без метки ставила прежняя версия приложения, и к какому
   * времени приёма они относятся, не узнать. Снимаем их только когда весь
   * проход удался: иначе сняли бы единственное напоминание лекарства,
   * которому замену поставить не вышло.
   */
  if (report.failed.length === 0) await cancelEach(untagged);

  return report;
}

/** Наше ли это напоминание о приёме и к какому времени приёма оно относится. */
function doseTag(request: Notifications.NotificationRequest): {
  ours: boolean;
  timeId: number | null;
} {
  const data = request.content.data ?? {};
  // medicationId без kind — метка прежней версии: напоминание наше, но
  // времени приёма в нём не записано. Повторы (REPEAT_KIND) сюда не входят:
  // их ведёт своя сверка.
  const ours = data.kind === DOSE_KIND || (data.kind == null && data.medicationId != null);
  // data уходит в систему через JSON, и число может вернуться строкой.
  const timeId = Number(data.timeId);
  return { ours, timeId: Number.isFinite(timeId) && timeId > 0 ? timeId : null };
}

/**
 * Снимает напоминания по одному. cancelAllScheduledNotificationsAsync() здесь
 * не годится: он снял бы и отложенное «напомнить через 10 минут» — его этот
 * проход не ставил и заменить не может. Ошибка на одном id не должна
 * оборвать остальные.
 */
async function cancelEach(ids: Iterable<string>): Promise<void> {
  for (const id of ids) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch (error) {
      console.warn('[esla] не удалось снять напоминание', id, error);
    }
  }
}

function daysLeft(fromISO: string, toISO: string): number {
  return Math.round(
    (parseLocalISO(toISO).getTime() - parseLocalISO(fromISO).getTime()) / 86_400_000,
  );
}

/**
 * Пробное напоминание через минуту — тем же каналом и тем же способом
 * доставки, что настоящие.
 *
 * Первое настоящее напоминание часто приходит только завтра утром, и до
 * тех пор человек не знает, работают ли они на его телефоне. Прошивки
 * Samsung и Xiaomi умеют их глушить, и узнать это лучше сразу, а не
 * пропущенной таблеткой. Метки «наше напоминание о приёме» у пробного нет:
 * пересборка расписания его не снимет.
 */
export async function scheduleTestReminder(lang: Lang): Promise<string> {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: translate(lang, 'notifTitle'),
      body: translate(lang, 'reminderTestBody'),
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + 60_000),
      channelId: DOSE_CHANNEL,
      delivery: DELIVERY,
    },
  });
}

/** Есть ли у этого телефона будильник во весь экран (сборка под Android). */
export function alarmSupported(): boolean {
  return alarmAvailable();
}

/**
 * Пробный будильник: тот же звонок и то же окно, что у настоящего, только
 * отмечать нечего. Нужен на экране настройки телефона — убедиться, что
 * экран зажигается и окно видно поверх блокировки.
 */
export async function scheduleTestAlarm(lang: Lang, seconds: number): Promise<void> {
  await scheduleAlarm({
    id: 'test:1',
    at: Date.now() + seconds * 1000,
    title: translate(lang, 'notifTitle'),
    body: translate(lang, 'reminderTestBody'),
    took: translate(lang, 'alarmTestOk'),
    later: translate(lang, 'alarmTestClose'),
    plannedAt: '',
  });
}

/** Кнопка «напомнить через 10 минут»: разовое уведомление поверх расписания. */
export async function snoozeDose(
  lang: Lang,
  medicationName: string,
  dosage: string | null,
  minutes: number,
): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: translate(lang, 'notifTitle'),
      body: translate(lang, 'notifBody', { name: medicationName, dosage: dosage ?? '' }),
      sound: 'default',
    },
    // Точное время и режим будильника, как у самих напоминаний: отложенное
    // «через 10 минут» телефон откладывал ещё на несколько.
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + Math.max(60, minutes * 60) * 1000),
      channelId: DOSE_CHANNEL,
      delivery: DELIVERY,
    },
  });
}

/**
 * Уведомление «вы забыли надеть браслет» — раз в день, не настойчиво.
 * Без браслета приложение работает полностью, поэтому это подсказка, а не тревога.
 */
export async function scheduleBraceletHint(lang: Lang, hour = 11, minute = 20): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: translate(lang, 'notifBraceletTitle'),
      body: translate(lang, 'notifBraceletBody'),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: DOSE_CHANNEL,
    },
  });
}

export async function cancelAllReminders(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Для экрана настроек: что сейчас реально стоит в системном планировщике. */
export async function listPending(): Promise<Notifications.NotificationRequest[]> {
  return Notifications.getAllScheduledNotificationsAsync();
}

/**
 * Сколько приёмов в сутки прикрыто напоминаниями — по системному планировщику,
 * а не по нашему отчёту: отчёт говорит, что мы сделали, а человеку нужно
 * знать, что в телефоне стоит сейчас. Считаем времена приёма, а не
 * уведомления: курс, расписанный по дням, даёт на одно время приёма десятки
 * уведомлений, и число перестало бы что-либо значить.
 */
export async function pendingDoseSlots(): Promise<number> {
  if (await alarmOn()) {
    // Приёмы прикрыты будильниками: если они в телефоне стоят, прикрыто
    // столько времён приёма, сколько насчитал последний проход.
    return (await alarmCount()) > 0 ? (lastReport?.scheduled ?? 0) : 0;
  }
  const slots = new Set<number>();
  for (const request of await listPending()) {
    const tag = doseTag(request);
    if (tag.ours && tag.timeId !== null) slots.add(tag.timeId);
  }
  return slots.size;
}
