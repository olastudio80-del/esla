import AsyncStorage from '@react-native-async-storage/async-storage';

import type { VitalSample } from '@/features/health';
import { localISO } from '@/lib/date';
import {
  estimateStress,
  recordHrv,
  stressState,
  type HrvDay,
  type StressLevel,
} from '@/lib/stress';

/**
 * Дневник вариабельности пульса на телефоне и оценка напряжения по нему.
 *
 * Дневник — по одному числу на сутки за две недели — живёт только здесь, в
 * памяти телефона. Наверх уходит одна из трёх ступеней оценки и время
 * измерения, и то лишь при согласии, в котором оценка названа. Сами
 * миллисекунды не видит никто, включая близких и клинику: число без
 * привычного для человека фона читается как диагноз, которым не является.
 *
 * Копится дневник и без облака: когда человек разрешит кому-то видеть
 * оценку, две недели ждать уже не придётся.
 */

const KEY = 'esla.hrv.days.v1';

export type StressReading = {
  level: StressLevel;
  /** Когда браслет измерил вариабельность, в местном времени. */
  measuredAt: string;
};

async function loadDays(): Promise<HrvDay[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is HrvDay =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as HrvDay).day === 'string' &&
        typeof (entry as HrvDay).rmssd === 'number',
    );
  } catch {
    // Повреждённый дневник — просто начинаем копить заново.
    return [];
  }
}

/**
 * Записать свежее измерение браслета и вернуть оценку.
 *
 * null — измерения нет, оно негодное или своего ориентира у человека ещё
 * не набралось (меньше пяти дней). Это «пока не знаем», и показывать его
 * как «спокойно» нельзя.
 */
export async function noteHrv(sample: VitalSample | null): Promise<StressReading | null> {
  if (!sample) return null;
  // День берём у самого измерения, а не «сегодня»: браслет меряет ночью, и
  // утреннее чтение может принести вчерашнюю запись.
  const day = sample.measuredAt.slice(0, 10);
  const days = recordHrv(await loadDays(), day, sample.value);
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(days));
  } catch (error) {
    console.warn('[esla] дневник вариабельности пульса не сохранён', error);
  }
  const level = estimateStress(days, day);
  return level ? { level, measuredAt: sample.measuredAt } : null;
}

/**
 * Оценка для самого человека — на экране «Mening koʻrsatkichlarim».
 *
 * В отличие от noteHrv различает «ориентир ещё копится» и «сказать нечего»:
 * близким это не показывают вовсе, а человеку, который смотрит на свой
 * браслет, пустая строка без объяснения читалась бы как поломка.
 */
export type OwnStress =
  | { kind: 'level'; level: StressLevel; measuredAt: string }
  | { kind: 'collecting' }
  | { kind: 'none' };

export async function ownStress(sample: VitalSample | null): Promise<OwnStress> {
  // Измерение записываем тем же путём, что и отправка наверх: дневник один,
  // и кто из них прочитал браслет первым, не должно менять ответ.
  const reading = await noteHrv(sample);
  if (reading) return { kind: 'level', ...reading };
  const day = (sample?.measuredAt ?? localISO()).slice(0, 10);
  const state = stressState(await loadDays(), day);
  return state.kind === 'collecting' ? { kind: 'collecting' } : { kind: 'none' };
}
