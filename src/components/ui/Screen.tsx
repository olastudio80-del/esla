import type { PropsWithChildren, ReactNode } from 'react';
import { Keyboard, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, space } from '@/theme/tokens';

/**
 * Основа экрана: фон-«бумага», безопасные отступы и прокрутка.
 * Боковые отступы одинаковые во всём приложении, чтобы экраны не «прыгали».
 */
export function Screen({
  children,
  scroll = true,
  footer,
  background,
  tint = color.paper,
}: PropsWithChildren<{
  scroll?: boolean;
  /** Закреплённый низ: главная кнопка не должна уезжать за прокрутку. */
  footer?: ReactNode;
  /**
   * Слой под содержимым: живые формы. Лежит ниже прокрутки и не принимает
   * нажатия, поэтому ничего не перехватывает у кнопок.
   */
  background?: ReactNode;
  tint?: string;
}>) {
  const insets = useSafeAreaInsets();
  const sides = { paddingHorizontal: space(5) };

  return (
    <View style={{ flex: 1, backgroundColor: tint }}>
      {background}
      {scroll ? (
        <ScrollView
          style={{
            flex: 1,
            // Верхняя безопасная зона отдана рамке прокрутки, а не содержимому.
            // Отступ внутри содержимого спасал только непрокрученный экран:
            // стоило пролистнуть «Sozlamalar» или «Kasallik tarixi», и строки
            // уезжали под часы и значки сети. ScrollView обрезает содержимое по
            // своим границам, поэтому текст теперь исчезает под кромкой
            // статус-бара, а не наползает на него.
            //
            // Подложка поверх прокрутки обошлась бы дороже: её пришлось бы
            // рисовать выше содержимого, и она закрыла бы живые формы — ровная
            // полоса сверху на каждом экране. Здесь формы остаются ниже и
            // продолжаются под статус-баром. Цена — видимая высота списка
            // меньше на insets.top.
            marginTop: insets.top,
          }}
          contentContainerStyle={{
            ...sides,
            paddingTop: space(3),
            // Запас снизу под панель вкладок: она перекрывает конец
            // прокрутки, а последним там обычно стоит действие.
            paddingBottom: space(24) + (footer ? 0 : insets.bottom),
          }}
          keyboardShouldPersistTaps="handled"
          // Повёл пальцем по экрану — клавиатура уезжает вслед (iPhone) или
          // прячется (Android). Нажатие на пустое место прячет её тоже.
          keyboardDismissMode="interactive"
        >
          <Pressable onPress={Keyboard.dismiss} accessible={false} style={{ gap: space(4) }}>
          {children}
          </Pressable>
        </ScrollView>
      ) : (
        // Непрокручиваемому экрану хватает отступа: содержимому некуда ехать,
        // наползти на статус-бар оно не может.
        <Pressable
          onPress={Keyboard.dismiss}
          accessible={false}
          style={{ flex: 1, ...sides, paddingTop: insets.top + space(3), gap: space(4) }}
        >
          {children}
        </Pressable>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: space(5),
            paddingTop: space(3),
            paddingBottom: insets.bottom + space(3),
            backgroundColor: tint,
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}
