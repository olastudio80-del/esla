import { Txt } from './Txt';

import { useType } from '@/i18n';
import { color } from '@/theme/tokens';

/**
 * Крупное число с единицей: «76 zarba/daq».
 *
 * Число и единица — один текст, а не два соседних блока. Двум блокам с
 * разным шрифтом Android выравнивает базовую линию по-своему на каждом
 * телефоне: на части устройств цифры уезжали вверх и срезались, а единица
 * наползала на число. У одного текста базовая линия одна по определению.
 * Высота строки взята с запасом: плотные 1.05 от заголовков срезали верх
 * цифр при увеличенном системном шрифте.
 */
export function BigValue({
  value,
  unit,
  muted = false,
}: {
  value: string;
  /** Единица измерения; без неё — одно число. */
  unit?: string;
  /** Приглушённый цвет: значения нет, стоит прочерк. */
  muted?: boolean;
}) {
  const type = useType();
  const size = type('headline');
  return (
    <Txt
      variant="headline"
      weight="displayExtra"
      color={muted ? color.inkSoft : color.ink}
      style={{ lineHeight: Math.round(size * 1.25), flexShrink: 1 }}
    >
      {value}
      {unit ? (
        <Txt variant="caption" color={color.inkSoft}>
          {`  ${unit}`}
        </Txt>
      ) : null}
    </Txt>
  );
}
