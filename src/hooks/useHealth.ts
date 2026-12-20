import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";

import { shareFirstBraceletData } from "@/features/cloud/upload";
import {
  EMPTY_SNAPSHOT,
  NONE_MISSING,
  health,
  type HealthSnapshot,
  type HealthState,
  type MissingReadings,
} from "@/features/health";
import { watchHealthInBackground } from "@/features/healthBackground";
import { hasBraceletData, sourceNames } from "@/lib/healthSources";

/** То, что удалось узнать за одно чтение. */
type Reading = {
  state: HealthState;
  snapshot: HealthSnapshot;
  /**
   * Браслет подключён, но кислород или вариабельность пульса приложению
   * читать не разрешено: их добавили позже, и подключившие браслет раньше о
   * них не слышали. Экран по этому признаку предлагает одну кнопку и не
   * пишет про такие показатели «данных пока нет».
   */
  missing: MissingReadings;
};

type State = Reading & {
  /** Первая проверка ещё идёт — не показывать «браслет не подключён». */
  checking: boolean;
  /**
   * Последнее чтение не удалось. Значения на экране — прежние: сбой чтения
   * не должен превращать пульс 72 в прочерк и «данных пока нет».
   */
  failed: boolean;
};

const INITIAL: State = {
  state: "unsupported",
  snapshot: EMPTY_SNAPSHOT,
  missing: NONE_MISSING,
  checking: true,
  failed: false,
};

/**
 * Читает состояние и показатели, ничего не меняя в React.
 *
 * null — прочитать не удалось. Это не «браслета нет» и не «данных нет»:
 * что показывать вместо ответа, решает settle.
 */
async function load(): Promise<Reading | null> {
  try {
    const state = await health.check();
    if (state !== "ready")
      return { state, snapshot: EMPTY_SNAPSHOT, missing: NONE_MISSING };
    const snapshot = await health.read();
    // Спрашиваем только у подключённого браслета: остальным кнопку
    // «подключить» и так показывает состояние.
    const missing = await health.missingOptional().catch(() => NONE_MISSING);
    return { state, snapshot, missing };
  } catch (error) {
    // Приложение полностью работает без браслета, поэтому ошибки на экране
    // здесь нет — только отметка, что проверить не вышло.
    console.warn("[esla] данные о здоровье недоступны", error);
    return null;
  }
}

/**
 * load, после которого первые данные браслета сразу уходят близким и в
 * клинику (см. shareFirstBraceletData).
 */
async function loadAndShare(): Promise<Reading | null> {
  const next = await load();
  if (next?.state === "ready") shareFirstBraceletData(next.snapshot);
  return next;
}

/** Новое состояние: свежий ответ, а при сбое — прежние значения с отметкой. */
function settle(current: State, next: Reading | null): State {
  if (!next) return { ...current, checking: false, failed: true };
  const unread = next.snapshot.unread ?? [];
  if (unread.length === 0) return { ...next, checking: false, failed: false };
  // Часть показателей прочитать не вышло: у них остаётся прежнее значение
  // со своим временем, остальные — свежие.
  const snapshot: HealthSnapshot = { ...next.snapshot };
  for (const field of unread) snapshot[field] = current.snapshot[field];
  return { ...next, snapshot, checking: false, failed: true };
}

/**
 * Браслет: подключён ли он и что передал.
 *
 * Перечитывается при каждом приходе на экран и возврате в приложение, а не
 * один раз при появлении экрана. Главный экран живёт часами: человек
 * подключал браслет в настройках, возвращался — и плашка всё ещё говорила
 * «не подключён»; открывал приложение днём — и видел утренний пульс.
 * Прежние значения остаются на экране, пока читаются новые.
 */
export function useHealth() {
  const [value, setValue] = useState<State>(INITIAL);
  /** Окно разрешений для кислорода и напряжения уже показывали. */
  const askedMore = useRef(false);
  /** Просьба ещё идёт: второе нажатие подряд не должно открыть второе окно. */
  const askingMore = useRef(false);

  const refresh = useCallback(async () => {
    const next = await loadAndShare();
    setValue((current) => settle(current, next));
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Флаг не даёт записать состояние в экран, с которого уже ушли:
      // чтение из Health Connect занимает заметное время.
      let alive = true;
      const run = () => {
        void loadAndShare().then((next) => {
          if (alive) setValue((current) => settle(current, next));
        });
      };

      run();
      // Приложение чаще возвращают из фона, чем открывают заново, и экран
      // при этом уже «в фокусе». Сюда же человек возвращается из окна
      // разрешений Health Connect.
      const subscription = AppState.addEventListener("change", (next) => {
        if (next === "active") run();
      });
      return () => {
        alive = false;
        subscription.remove();
      };
    }, []),
  );

  const request = useCallback(async () => {
    try {
      await health.request();
      // iPhone: доступ только что дали — подписаться на новые данные сразу,
      // не дожидаясь следующего запуска.
      watchHealthInBackground();
    } catch (error) {
      console.warn("[esla] запрос доступа к данным не удался", error);
    }
    await refresh();
  }, [refresh]);

  /**
   * «Читать ещё кислород и напряжение» — одна кнопка в настройках и на
   * экране показателей.
   *
   * Android показывает окно разрешений не больше двух раз. Если после нашей
   * просьбы кнопка осталась, второе нажатие ведёт в настройки Health
   * Connect: иначе она была бы кнопкой, которая не делает ничего.
   */
  const requestMore = useCallback(async () => {
    // Пожилой человек часто нажимает дважды. Пока первое нажатие открывает
    // окно разрешений, второе не делает ничего — иначе поверх окна
    // открывались ещё и настройки Health Connect.
    if (askingMore.current) return;
    askingMore.current = true;
    try {
      if (!askedMore.current) {
        await request();
        askedMore.current = true;
        return;
      }
      await health.openSettings();
    } catch (error) {
      console.warn("[esla] настройки данных о здоровье не открылись", error);
    } finally {
      askingMore.current = false;
    }
  }, [request]);

  const hasData =
    value.snapshot.heartRate !== null ||
    value.snapshot.steps !== null ||
    value.snapshot.sleepMinutes !== null ||
    value.snapshot.oxygen !== null;

  return {
    ...value,
    hasData,
    /** Пульс, сон или кислород — то, чего без браслета не бывает. */
    fromBracelet: hasBraceletData(value.snapshot),
    /** Приложения, из которых пришли показатели, по-человечески. */
    sources: sourceNames(value.snapshot),
    canRequestMore:
      value.missing.oxygen ||
      value.missing.stress ||
      value.missing.background === true,
    kind: health.kind,
    refresh,
    request,
    requestMore,
    openSettings: health.openSettings,
  };
}
