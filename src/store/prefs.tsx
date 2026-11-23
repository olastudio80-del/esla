import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import type { MotionLevel, TextSize } from '@/theme/tokens';

export type Lang = 'uz' | 'ru';
export type Role = 'patient' | 'relative';

export type Prefs = {
  lang: Lang;
  textSize: TextSize;
  /** Имя в приветствии: «Assalomu alaykum, Karim bobo». */
  patientName: string;
  birthYear: number | null;
  /** Кто держит этот телефон: пациент или его родственник. */
  role: Role;
  /** На сколько откладывает кнопка «напомнить позже». */
  snoozeMinutes: number;
  /** Через сколько неподтверждённая доза считается пропущенной. */
  missedAfterMinutes: number;
  /**
   * Повторять напоминание, пока приём не отмечен. Каждое повторное
   * уведомление — это ещё одна вибрация браслета.
   */
  repeatReminders: boolean;
  /**
   * Напоминание о приёме как будильник: окно поверх экрана блокировки и
   * звонок, пока человек не ответит. Выключено — обычное уведомление.
   */
  alarmScreen: boolean;
  /**
   * Человек уже видел экран «Настройка телефона». Экран показывается один
   * раз сам — дальше он в настройках.
   */
  phoneSetupSeen: boolean;
  /**
   * Шаги настройки телефона, которые приложение проверить не может и про
   * которые человек сам сказал «сделано» (список усыпляемых приложений
   * Samsung, экран блокировки, приложение браслета).
   */
  phoneSetupDone: string[];
  /**
   * Версия согласия на разговор с ИИ, которую человек принял; 0 — не
   * принимал. Его слова и список лекарств уходят языковой модели за границу.
   * Без согласия помощник спрашивает только кнопками и готовыми вопросами,
   * которые никуда не уходят.
   *
   * Число, а не «да/нет»: когда меняется то, что уходит наружу, прежнее
   * согласие перестаёт действовать и спрашивается заново. Первая версия
   * хранилась как true и обещала, что лекарства не отправляются.
   */
  aiConsent: number;
  /** Озвучивать ответы помощника голосом. */
  voiceEnabled: boolean;
  /**
   * Более жирное начертание текста. Для слабого зрения это работает не хуже
   * увеличения размера: толще штрих — выше различимость букв, а разметка
   * при этом не разъезжается.
   */
  boldText: boolean;
  /**
   * Сколько движения в интерфейсе.
   *
   * «Полное» — живые формы и переходы из презентации. «Меньше» оставляет
   * только появление элементов, без постоянного фонового движения.
   * «Выключено» убирает всё: для тех, кого движение отвлекает или
   * укачивает, и для старых телефонов, где оно подтормаживает.
   */
  motion: MotionLevel;
  /**
   * Какого из родителей смотрит родственник. Общий для всех его экранов:
   * иначе «Holat» показывал бы отца, а «Dorilar» — мать.
   */
  selectedPatientId: string | null;
  /**
   * Человек убрал раздел связи с близким.
   *
   * Близкие есть не у всех: кто-то бездетен, у кого-то дети не звонят,
   * кого-то пережил. Постоянное предложение добавить их — маленькая
   * ежедневная обида, а напоминания о лекарствах нужны такому человеку
   * ровно так же. Убранный раздел сворачивается в одну строку и
   * возвращается по нажатию — найти его можно всегда.
   */
  inviteHidden: boolean;
  onboarded: boolean;
};

const KEY = 'esla.prefs.v1';

/** Язык телефона определяет язык интерфейса; всё незнакомое — узбекский. */
function detectLang(): Lang {
  const tags = getLocales().map((l) => l.languageCode?.toLowerCase());
  if (tags.includes('ru')) return 'ru';
  return 'uz';
}

/**
 * Текущая версия согласия на разговор с ИИ. Вторая: кроме слов человека
 * модели уходит список его лекарств.
 */
export const AI_CONSENT_VERSION = 2;

const fallback: Prefs = {
  lang: 'uz',
  textSize: 'normal',
  patientName: '',
  birthYear: null,
  role: 'patient',
  snoozeMinutes: 10,
  missedAfterMinutes: 30,
  repeatReminders: true,
  alarmScreen: true,
  phoneSetupSeen: false,
  phoneSetupDone: [],
  aiConsent: 0,
  voiceEnabled: true,
  boldText: false,
  motion: 'full',
  selectedPatientId: null,
  inviteHidden: false,
  onboarded: false,
};

/**
 * Язык интерфейса прямо с диска — для кода, который работает без экрана.
 *
 * Фоновая задача места запускается, когда приложение закрыто: React там
 * нет, а подпись постоянного уведомления должна быть на языке человека.
 * Настройки не прочитались или языка в них нет — узбекский, как и везде.
 */
export async function storedLang(): Promise<Lang> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const lang = raw ? (JSON.parse(raw) as Partial<Prefs>).lang : null;
    if (lang === 'ru' || lang === 'uz') return lang;
    return raw ? 'uz' : detectLang();
  } catch {
    return 'uz';
  }
}

/**
 * Настройки напоминаний прямо с диска — для сверки повторов, которая идёт и
 * без экрана: из нажатия «Ichdim» в самом напоминании и из фоновой задачи.
 */
export async function storedReminderPrefs(): Promise<{
  lang: Lang;
  repeat: boolean;
  /** Напоминать будильником во весь экран, а не уведомлением. */
  alarm: boolean;
  missedAfterMinutes: number;
}> {
  const lang = await storedLang();
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    return {
      lang,
      repeat: stored.repeatReminders ?? fallback.repeatReminders,
      alarm: stored.alarmScreen ?? fallback.alarmScreen,
      missedAfterMinutes: stored.missedAfterMinutes ?? fallback.missedAfterMinutes,
    };
  } catch {
    return {
      lang,
      repeat: fallback.repeatReminders,
      alarm: fallback.alarmScreen,
      missedAfterMinutes: fallback.missedAfterMinutes,
    };
  }
}

type Ctx = {
  prefs: Prefs;
  /** Настройки ещё читаются с диска — не показывать интерфейс. */
  loading: boolean;
  set: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
};

const PrefsContext = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: PropsWithChildren) {
  const [prefs, setPrefs] = useState<Prefs>(fallback);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      let stored: Partial<Prefs> | null = null;
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) stored = JSON.parse(raw) as Partial<Prefs>;
      } catch {
        // Повреждённые настройки не должны мешать запуску: берём значения по умолчанию.
      }
      if (!alive) return;
      setPrefs({ ...fallback, lang: stored?.lang ?? detectLang(), ...stored });
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const set = useCallback<Ctx['set']>((key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      // Запись в фоне: интерфейс не ждёт диск.
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo(() => ({ prefs, loading, set }), [prefs, loading, set]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs() {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error('usePrefs вызван вне PrefsProvider');
  return ctx;
}
