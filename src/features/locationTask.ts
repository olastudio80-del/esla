import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { pushLocationChange } from '@/features/cloud/sync';
import {
  LOCATION_TASK,
  acceptAlwaysFix,
  alwaysWanted,
  backgroundAccess,
  disableAlways,
  locationUnsent,
} from '@/features/location';

/**
 * Системная задача «Обновлять всегда»: принимает точки, пока приложение
 * закрыто.
 *
 * Объявляется на верхнем уровне модуля, и модуль подключён из точки входа
 * (src/entry.ts), а не из экрана. Когда телефон будит приложение ради
 * точки, экранов нет: React ничего не отрисовывает, и файлы маршрутов не
 * выполняются вовсе. Задача, объявленная в _layout, в такой момент просто
 * не существовала бы — точка пришла бы в никуда.
 *
 * Задача делает ровно три вещи: кладёт самую свежую точку туда же, откуда
 * её читает карточка «Men qayerdaman»; отправляет её близким тем же путём,
 * что и обычную (pushLocationChange — он сам проверяет согласия и никогда
 * не заводит облачную личность); и выключает обновление, когда продолжать
 * нельзя. Запускать обновление она не умеет: это делает только
 * переключатель при открытом приложении.
 */

type Body = { locations?: LocationObject[] };

/**
 * Повтор отправки внутри одного запуска. Человек дошёл и сел: следующего
 * запуска без перемещения не будет, и точка, не ушедшая из-за короткого
 * провала сети (лифт, подвал), так и лежала бы на телефоне до открытия
 * приложения. Дольше минуты не ждём: система даёт задаче мало времени.
 */
const RETRIES = 2;
const RETRY_PAUSE_MS = 25_000;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function onLocations(locations: readonly LocationObject[]): Promise<void> {
  // Человек выключил переключатель или убрал место, а система ещё не
  // успела остановиться — точку не берём и останавливаем.
  if (!(await alwaysWanted())) {
    await disableAlways();
    return;
  }
  // Разрешение забрали в настройках телефона: переключатель возвращается в
  // «выключено», чтобы экран не обещал того, чего уже нет.
  if ((await backgroundAccess()) !== 'granted') {
    await disableAlways();
    return;
  }

  // Система отдаёт точки пачкой; нужна одна — самая свежая. Истории
  // перемещений приложение не хранит нигде.
  let newest: LocationObject | null = null;
  for (const location of locations) {
    if (!newest || location.timestamp > newest.timestamp) newest = location;
  }
  if (!newest) return;
  // Точка не новее сохранённой — отправлять нечего. Кроме одного случая:
  // прошлая отправка сорвалась (не было сети), и близкие всё ещё видят
  // прежнее место. Тогда этот запуск — повод её повторить.
  if (!(await acceptAlwaysFix(newest)) && !(await locationUnsent())) return;

  // Кто-то видит место по прежнему тексту согласия, где фона не было.
  // Наверх точка не ушла (см. pushLocation), и собирать следующие незачем:
  // включить снова можно будет, когда человек обновит это согласие.
  let sharing = await pushLocationChange();
  for (let attempt = 0; attempt < RETRIES && (await locationUnsent()); attempt += 1) {
    await pause(RETRY_PAUSE_MS);
    sharing = await pushLocationChange();
  }
  if (sharing === 'outdated') await disableAlways();
}

TaskManager.defineTask<Body>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[esla] фоновое обновление места сообщило об ошибке', error.message);
    return;
  }
  try {
    await onLocations(data?.locations ?? []);
  } catch (failure) {
    // Задача не должна падать: необработанный отказ в фоне система
    // засчитывает приложению как сбой.
    console.warn('[esla] фоновая точка не обработана', failure);
  }
});
