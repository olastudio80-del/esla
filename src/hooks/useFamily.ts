import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { cloudConfigured } from '@/features/cloud/client';
import {
  claimInvite,
  fetchPatientAlarms,
  fetchPatientDoses,
  fetchPatientReadings,
  fetchPatientVitals,
  listPatients,
  markAlarmSeen,
  NO_READINGS,
  refreshInviteCode,
  unlinkPatient,
  type CloudError,
  type Loaded,
  type Patient,
  type PatientAlarm,
  type PatientDose,
  type PatientReadings,
  type PatientVitals,
} from '@/features/cloud/sync';
import { addDays, dateKey, localTime, parseLocalISO, timeOf } from '@/lib/date';
import { usePrefs } from '@/store/prefs';

export type PatientView = {
  patient: Patient;
  doses: PatientDose[];
  vitals: PatientVitals | null;
  /**
   * Кислород, оценка напряжения и место. Пустое поле — пациент этого не
   * присылал или не разрешал; если прочитать не удалось, стоит unknown.
   */
  readings: PatientReadings;
  alarms: PatientAlarm[];
  /**
   * Всё, что зависит от текущего времени, считается здесь, при загрузке,
   * а не в разметке: вычисление времени во время отрисовки непредсказуемо
   * при повторном проходе и запрещено правилами React.
   */
  todayDoses: PatientDose[];
  takenToday: number;
  missedToday: PatientDose[];
  /** Сутки без единой отправки — повод позвонить, а не ждать. */
  silent: boolean;
  unseenAlarm: PatientAlarm | null;
  /**
   * Недавняя тревога, которую кто-то из близких уже отметил увиденной.
   * Экран по ней не пишет «всё спокойно» ещё полсуток.
   */
  recentAlarm: PatientAlarm | null;
  /**
   * Лекарства родителя, собранные из присланных доз. Отдельно список
   * лекарств не передаётся: дозы и так содержат название, дозировку и
   * время, а лишнее поле в облаке — лишние данные о здоровье снаружи.
   */
  medicines: { name: string; dosage: string | null; times: string[] }[];
  /**
   * Часть данных прочитать не удалось. Экран обязан это сказать: «пусто» и
   * «не смогли узнать» — разные ответы на вопрос «всё ли в порядке», и
   * второй нельзя печатать как спокойствие.
   */
  unknown: boolean;
};

/** Собирает лекарства из доз: одно название — одна строка со всеми временами. */
function collectMedicines(doses: PatientDose[]): PatientView['medicines'] {
  const byName = new Map<string, { name: string; dosage: string | null; times: Set<string> }>();
  for (const dose of doses) {
    const key = `${dose.name}|${dose.dosage ?? ''}`;
    const entry = byName.get(key) ?? { name: dose.name, dosage: dose.dosage, times: new Set() };
    // Через местное время, а не срезом строки: в облаке лежит UTC, и
    // «09:00» у родителя показывалось ребёнку как «04:00».
    entry.times.add(timeOf(localTime(dose.plannedAt)));
    byName.set(key, entry);
  }
  return [...byName.values()]
    .map((m) => ({ name: m.name, dosage: m.dosage, times: [...m.times].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Как часто открытый экран наблюдателя перечитывает данные сам. */
const REFRESH_MS = 60_000;

/** Сколько часов увиденная тревога ещё стоит на экране вместо «всё спокойно». */
const RECENT_ALARM_HOURS = 12;

/** Через сколько минут после времени приёма неотмеченная доза — пропуск. */
const OVERDUE_MINUTES = 30;

/** Собирает производные данные одного родителя на момент загрузки. */
function buildView(
  patient: Patient,
  doses: Loaded<PatientDose[]>,
  vitals: Loaded<PatientVitals | null>,
  readings: Loaded<PatientReadings>,
  alarms: Loaded<PatientAlarm[]>,
  now: Date,
): PatientView {
  const today = dateKey(now);
  // Непрочитанное считаем пустым только внутри вычислений — наружу уходит
  // признак unknown, и экран говорит о нём словами.
  // Отметку «пропущено» ставит телефон родителя — когда он включён и
  // приложение на нём живо. Если телефон выключен или разряжен, приём так и
  // остаётся в облаке «запланированным», и ребёнок видел бы «ждём» о
  // таблетке, время которой прошло часы назад. Поэтому просроченное считаем
  // пропущенным и здесь, по тем же получасу, что и у родителя по умолчанию.
  const overdueBefore = now.getTime() - OVERDUE_MINUTES * 60_000;
  const all = (doses.ok ? doses.value : []).map((dose) =>
    dose.status === 'planned' && new Date(dose.plannedAt).getTime() < overdueBefore
      ? { ...dose, status: 'missed' as const }
      : dose,
  );
  const alarmRows = alarms.ok ? alarms.value : [];
  // День тоже считаем по местному времени: приём с полуночи до пяти утра
  // по UTC приходится на прошлые сутки, и у ребёнка он уезжал на вчера.
  const todayDoses = all.filter((dose) => localTime(dose.plannedAt).slice(0, 10) === today);
  return {
    patient,
    doses: all,
    vitals: vitals.ok ? vitals.value : null,
    readings: readings.ok ? readings.value : NO_READINGS,
    alarms: alarmRows,
    todayDoses,
    takenToday: todayDoses.filter((dose) => dose.status === 'taken').length,
    missedToday: todayDoses.filter((dose) => dose.status === 'missed'),
    silent:
      !patient.lastSeenAt || now.getTime() - new Date(patient.lastSeenAt).getTime() > DAY_MS,
    unseenAlarm: alarmRows.find((alarm) => alarm.seenAt === null) ?? null,
    recentAlarm:
      alarmRows.find(
        (alarm) =>
          alarm.seenAt !== null &&
          now.getTime() - new Date(alarm.createdAt).getTime() < RECENT_ALARM_HOURS * 3_600_000,
      ) ?? null,
    medicines: collectMedicines(all),
    // Непрочитанные показания — тоже «не знаем»: исчезнувшее с экрана
    // место иначе читалось бы как «родитель его выключил».
    unknown: !doses.ok || !vitals.ok || !readings.ok || !alarms.ok,
  };
}

export type Invite = { code: string; expiresAt: string };

/**
 * Раздел «Ota-onam».
 *
 * У экрана две стороны. На телефоне родителя он показывает код приглашения —
 * шесть знаков, которые диктуют детям. На телефоне ребёнка — что происходит
 * у родителей: приём лекарств, показатели браслета и тревожные записи.
 *
 * Облако здесь необязательно: без него приложение работает целиком, поэтому
 * каждая операция молча возвращает пустоту вместо ошибки, а экран объясняет
 * словами, что связь не настроена.
 */
export function useFamily() {
  const { prefs, set } = usePrefs();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [views, setViews] = useState<PatientView[]>([]);
  /**
   * Запросы, которые пациент ещё не подтвердил. Отдельно от views: читать
   * по ним нечего, и всё, что строится на views (карта, лекарства, выбор
   * родителя), про них знать не должно.
   */
  const [pending, setPending] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  /**
   * Почему отдельно от пустого списка: пустой список — это ответ «никого
   * нет», а здесь мы не смогли даже спросить. Экран ребёнка обязан
   * различать их, иначе он попросит код у того, кто уже привязан.
   */
  const [error, setError] = useState<CloudError | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!cloudConfigured || prefs.role !== 'relative') {
      setLoading(false);
      return;
    }
    // Облачную личность здесь не заводим: чтение — не просьба завести
    // аккаунт. Пока человек сам не ввёл код родителя, у телефона нет ни
    // входа, ни строки в profiles (см. ensureCloudIdentity).
    setLoading(true);
    const patients = await listPatients();
    if (!patients.ok) {
      // Списка нет — мы не знаем даже, за кем следим. Прежние карточки
      // оставляем: они были правдой на момент последнего чтения, а стереть
      // их значило бы сказать «никого нет». Кроме потерянной личности: та
      // связь не вернётся, и прежние карточки были бы уже неправдой.
      if (patients.error === 'lost') {
        setViews([]);
        setPending([]);
      }
      setError(patients.error);
      setLoading(false);
      return;
    }
    // Неделя назад: достаточно, чтобы увидеть пропуски, и не грузит лишнего.
    const since = parseLocalISO(`${addDays(dateKey(), -7)}T00:00:00`).toISOString();
    const now = new Date();
    // Читаем только разрешённых: по запросу база всё равно ничего не отдаст,
    // а пустой ответ на экране выглядел бы как «у родителя всё тихо».
    const active = patients.value.filter((patient) => !patient.pending);
    const loaded = await Promise.all(
      active.map(async (patient) =>
        buildView(
          patient,
          await fetchPatientDoses(patient.id, since),
          await fetchPatientVitals(patient.id),
          await fetchPatientReadings(patient.id),
          await fetchPatientAlarms(patient.id),
          now,
        ),
      ),
    );
    setViews(loaded);
    setPending(patients.value.filter((patient) => patient.pending));
    setError(null);
    setLoading(false);
  }, [prefs.role]);

  useFocusEffect(
    useCallback(() => {
      const load = () => {
        reload().catch((failure) => {
          console.warn('[esla] раздел «родители» не загрузился', failure);
          setError('failed');
          setLoading(false);
        });
      };
      load();
      // Перечитываем и при возврате приложения из фона. Подписи «N назад»
      // теперь тикают сами, и без этого экран, оставленный открытым с утра,
      // к вечеру уверенно показывал бы «9 часов назад» над данными, которые
      // никто не перечитывал, — хотя родитель мог выйти на связь час назад.
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') load();
      });
      // И сами, раз в минуту, пока экран открыт. Наблюдатель часто держит
      // его перед глазами и ждёт перемен; без этого экран менялся только
      // при выходе из приложения и возврате, и пропущенный приём на нём
      // не появлялся, пока человек не догадывался его «передёрнуть».
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') load();
      }, REFRESH_MS);
      return () => {
        subscription.remove();
        clearInterval(timer);
      };
    }, [reload]),
  );

  /** Выдать родителю новый код. Старый сразу перестаёт работать. */
  const createInvite = useCallback(async () => {
    setBusy(true);
    try {
      const result = await refreshInviteCode(prefs.patientName || null);
      setInvite(result.ok ? { code: result.code, expiresAt: result.expiresAt } : null);
    } finally {
      setBusy(false);
    }
  }, [prefs.patientName]);

  /**
   * Наблюдатель вводит код пациента и называет себя. Это запрос, а не
   * доступ: смотреть можно будет, когда пациент разрешит.
   */
  const addPatient = useCallback(
    async (code: string, observerName: string) => {
      setBusy(true);
      try {
        // Имя профиля передаём вместе с кодом: строку профиля заводит сам
        // claimInvite, и без имени он затёр бы то, что человек ввёл в
        // настройках, — а этим именем подписаны тревоги близким.
        const result = await claimInvite(
          code,
          observerName,
          prefs.patientName || observerName || null,
        );
        if (result.ok) await reload();
        return result;
      } finally {
        setBusy(false);
      }
    },
    [reload, prefs.patientName],
  );

  /**
   * Разорвать связь. Возвращает подтверждение базы: ноль удалённых строк —
   * это не успех, а родитель, тревоги о котором продолжат приходить.
   */
  const removePatient = useCallback(
    async (patientId: string) => {
      const ok = await unlinkPatient(patientId);
      // Подтверждённую отвязку убираем с экрана сразу, не дожидаясь
      // перечитывания: на плохой связи оно падает, прежний список остаётся,
      // и отвязанный родитель висел на экране как привязанный.
      if (ok) {
        setViews((current) => current.filter((view) => view.patient.id !== patientId));
        setPending((current) => current.filter((patient) => patient.id !== patientId));
      }
      // Перечитываем в любом случае: если строка цела, родитель обязан
      // остаться в списке.
      await reload().catch((failure) => {
        console.warn('[esla] список родителей не обновлён', failure);
      });
      return ok;
    },
    [reload],
  );

  /**
   * Отметить, что тревогу увидели. Отметка общая на всю семью: второй
   * ребёнок не должен звонить следом за первым.
   */
  const markSeen = useCallback(
    async (alarmId: number) => {
      const ok = await markAlarmSeen(alarmId);
      if (ok) {
        await reload().catch((failure) => {
          console.warn('[esla] раздел «родители» не обновлён', failure);
        });
      }
      return ok;
    },
    [reload],
  );

  const setRole = useCallback(
    (role: 'patient' | 'relative') => {
      set('role', role);
      setInvite(null);
      setViews([]);
      setPending([]);
      // Прошлая роль о новой ничего не говорит.
      setError(null);
      setLoading(true);
    },
    [set],
  );

  // Выбранный родитель: сохранённый, а если его больше нет — первый.
  const selected =
    views.find((v) => v.patient.id === prefs.selectedPatientId) ?? views[0] ?? null;

  const select = useCallback(
    (patientId: string) => set('selectedPatientId', patientId),
    [set],
  );

  return {
    configured: cloudConfigured,
    selected,
    select,
    role: prefs.role,
    setRole,
    invite,
    createInvite,
    views,
    pending,
    addPatient,
    removePatient,
    markSeen,
    loading,
    error,
    busy,
    reload,
  };
}
