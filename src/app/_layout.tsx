import { tookFromReminder } from '@/features/doseAction';
import * as Notifications from 'expo-notifications';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { bootstrap } from '@/features/bootstrap';
import { PrefsProvider, usePrefs } from '@/store/prefs';
import { useAppFonts } from '@/theme/fonts';
import { color } from '@/theme/tokens';

// Держим заставку, пока не загрузятся шрифты и настройки: показывать
// интерфейс системным шрифтом, а потом переверстать его — хуже, чем подождать.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PrefsProvider>
        <AppShell />
      </PrefsProvider>
    </SafeAreaProvider>
  );
}

function AppShell() {
  const fontsReady = useAppFonts();
  const { prefs, loading } = usePrefs();
  const ready = fontsReady && !loading;

  useEffect(() => {
    if (loading) return;
    bootstrap(prefs.lang, prefs.missedAfterMinutes).catch((error) =>
      console.warn('[esla] сбой запуска', error),
    );
    // Запуск выполняется один раз за сессию: язык и порог берём те,
    // что уже прочитаны с диска. Их смена перепланирует напоминания сама.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  const { onboarded, phoneSetupSeen, role } = prefs;
  useEffect(() => {
    // Первый запуск у принимающего лекарства: один раз провести по настройкам
    // телефона, без которых напоминание может не прийти. Отметку «видел»
    // ставит сам экран. Тем, кто обновил приложение, он тоже покажется раз.
    if (!ready || !onboarded || phoneSetupSeen) return;
    if (Platform.OS !== 'android' || role !== 'patient') return;
    // Пауза: навигатор только что сменил приветствие на вкладки.
    const timer = setTimeout(() => router.push('/phone-setup'), 400);
    return () => clearTimeout(timer);
  }, [ready, onboarded, phoneSetupSeen, role]);

  useEffect(() => {
    // Нажатие на уведомление должно открывать то, из-за чего оно пришло.
    // Тревога о близком — экран состояния; напоминание о лекарстве само
    // открывает главный экран, и трогать его не нужно.
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      // «Ichdim» в напоминании при открытом приложении приходит сюда.
      void tookFromReminder(response).catch((error) =>
        console.warn('[esla] отметка из напоминания не поставлена', error),
      );
      const kind = response.notification.request.content.data?.kind;
      if (kind === 'alarm' || kind === 'silence' || kind === 'missed') {
        router.navigate('/family');
      }
    });
    return () => subscription.remove();
  }, []);

  if (!ready) return <View style={{ flex: 1, backgroundColor: color.paper }} />;

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.paper },
        }}
      >
        {/*
          Пока человек не ответил, кто держит телефон, остальных экранов не
          существует. Раньше вкладки показывались и тут же уводились эффектом
          на /welcome — но смонтироваться они успевали, а вместе с ними
          запускались их обращения к браслету и облаку. Системный запрос
          доступа выскакивал раньше, чем человек узнавал, что это за
          приложение; пожилой человек в такой ситуации жмёт «Запретить», и
          браслет потом молчит без объяснений.

          Роль определяет, какие вкладки человек увидит, поэтому спрашиваем
          до первого экрана, а не после.
        */}
        <Stack.Protected guard={prefs.onboarded} redirectTo="/welcome">
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="medicine/add" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
          <Stack.Screen name="voice-check" options={{ presentation: 'modal' }} />
          <Stack.Screen name="phone-setup" options={{ presentation: 'modal' }} />
          <Stack.Screen name="medical-card" />
          <Stack.Screen name="emergency-form" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!prefs.onboarded} redirectTo="/">
          <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
