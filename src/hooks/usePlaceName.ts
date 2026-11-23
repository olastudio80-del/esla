import { useEffect, useState } from 'react';

import { placeName } from '@/features/location';
import { isPrecise } from '@/lib/place';

type Point = { lat: number; lon: number; accuracyM: number | null; place: string | null };

/**
 * Название места для точки, которая пришла без него, — на экране близкого.
 *
 * Фоновая точка почти всегда уходит наверх без названия: телефон пациента
 * спросить о нём из фона не может (см. placeName) и допишет его, только
 * когда пациент откроет приложение. До тех пор близкий видел бы голые
 * координаты, поэтому название по ним спрашивает его собственный телефон.
 *
 * Работает там, где система отвечает без разрешения на место: на iOS —
 * всегда, на Android — только если близкий сам разрешил приложению место
 * (expo-location иначе отказывает). Не ответила — null, и на карточке
 * остаются координаты, как раньше.
 *
 * Спрашиваем один раз на точку: новый вопрос уходит, когда она сменилась.
 */
export function usePlaceName(point: Point | null | undefined): string | null {
  const [found, setFound] = useState<{ key: string; place: string } | null>(null);

  const missing = point != null && point.place === null;
  const lat = point?.lat ?? 0;
  const lon = point?.lon ?? 0;
  const precise = isPrecise(point?.accuracyM ?? null);
  const key = `${lat},${lon},${precise}`;

  useEffect(() => {
    if (!missing) return undefined;
    let alive = true;
    void placeName(lat, lon, precise).then((place) => {
      if (alive && place) setFound({ key, place });
    });
    return () => {
      alive = false;
    };
  }, [missing, lat, lon, precise, key]);

  if (!point) return null;
  if (point.place !== null) return point.place;
  // Ответ на прежнюю точку новой не подписываем.
  return found?.key === key ? found.place : null;
}
