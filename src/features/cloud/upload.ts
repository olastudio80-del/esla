import { markSynced } from "@/features/cloud/checkNow";
import { pushPatientState } from "./sync";

import { health, type HealthSnapshot } from "@/features/health";
import { noteHrv } from "@/features/stress";
import { hasBraceletData } from "@/lib/healthSources";

/**
 * Были ли пульс, сон или кислород в последнем прочитанном для отправки
 * снимке. null — в этом запуске браслет для отправки ещё не читали.
 */
let lastSentBracelet: boolean | null = null;

/**
 * Собрать то, что телефон знает о человеке сейчас, и отправить наверх.
 *
 * Отдельной функцией, а не цепочкой на месте: у цепочки
 * `.then((vitals) => pushPatientState(vitals))` не было обработчика
 * отказа. Цена была не в предупреждении — наверх не уходили ни отметка
 * приёма, ни признак жизни телефона, и никто об этом не узнавал.
 *
 * Экран отправку не ждёт: промах по кнопке «Ichdim» дороже задержки сети.
 * Но ответ нужен вызывающему — по нему главный экран решает, взводить ли
 * паузу (см. pushPatientState).
 *
 * Чтение браслета здесь же пополняет дневник вариабельности пульса — и у
 * телефона без облака тоже: оценке напряжения нужен свой ориентир за
 * несколько дней, и копить его надо до того, как кто-то получит разрешение
 * её видеть. Наверх из дневника уходит только готовая оценка, и только по
 * согласию.
 *
 * Что именно уйдёт, решает pushPatientState по областям согласия; личность
 * в облаке эта функция не создаёт.
 */
export function uploadPatientState(
  mode: { background?: boolean } = {},
): Promise<boolean> {
  // В фоне браслет читаем, только если человек это разрешил отдельно:
  // иначе Health Connect отвечает отказом на каждый показатель.
  const vitalsNow = mode.background
    ? health
        .backgroundAllowed()
        .then((allowed) => (allowed ? health.read() : null))
    : health.read();
  return vitalsNow
    .catch(() => null)
    .then(async (vitals) => {
      // Без чтения (фон без разрешения, сбой) прежняя отметка остаётся:
      // сервер в таком случае хранит прежние показатели.
      if (vitals) lastSentBracelet = hasBraceletData(vitals);
      const stress = await noteHrv(vitals?.hrvMs ?? null).catch(() => null);
      const sent = await pushPatientState(vitals, stress, mode);
      // Отметка «телефон ответил»: по ней наблюдатель отличает свежие данные
      // от прежних и узнаёт итог своей кнопки «проверить сейчас».
      if (sent) await markSynced();
      return sent;
    })
    .catch((error) => {
      console.warn("[esla] состояние не отправлено наверх", error);
      return false;
    });
}

/**
 * Браслет только что начал передавать данные — отправить их сразу.
 *
 * Обычная отправка идёт не чаще раза в полчаса. Человек включал передачу в
 * приложении браслета, возвращался в esla и видел свой пульс, а у близкого и
 * в клинике карточка ещё полчаса оставалась пустой — и они решали, что не
 * работает. Поэтому, если последняя отправка ушла без браслета, а теперь он
 * есть, отправляем вне очереди. Один раз: дальше снова обычная пауза.
 */
export function shareFirstBraceletData(snapshot: HealthSnapshot): void {
  if (lastSentBracelet !== false || !hasBraceletData(snapshot)) return;
  // Сразу, а не по ответу: второе чтение, пока идёт эта отправка, не должно
  // запустить ещё одну.
  lastSentBracelet = true;
  void uploadPatientState();
}
