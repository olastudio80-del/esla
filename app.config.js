const fs = require('fs');
const path = require('path');

/**
 * Динамическая часть настроек приложения.
 *
 * 1. Файлы Firebase подключаются, только если они лежат в репозитории.
 *    Прописать их прямо в app.json нельзя — prebuild падает, если
 *    указанного файла нет, и сборка APK ломалась бы у всех, кто клонировал
 *    проект без своего Firebase.
 *
 *    Эти файлы не секрет: в них идентификаторы проекта и ключ, ограниченный
 *    приложением. Секрет — сервисный ключ для отправки, и он живёт в
 *    секретах Edge Functions, а в приложение не попадает.
 *
 * 2. Push на iPhone выключен, пока его не включат явно: ESLA_IOS_PUSH=1.
 *
 *    Право на push (aps-environment) Apple выдаёт только участникам Apple
 *    Developer Program за 99 долларов в год. С бесплатным Apple ID Xcode
 *    отказывается подписывать сборку, в которой это право есть, и
 *    приложение не встаёт на телефон вовсе. Без него локальные напоминания
 *    о лекарствах работают как обычно — им APNs не нужен.
 *
 *    Включать имеет смысл, только когда сервер научится слать на iPhone:
 *    сейчас supabase/functions/notify-relatives шлёт через FCM, а iPhone
 *    без Firebase в сборке отдаёт токен APNs, который FCM не примет. До
 *    тех пор тревоги близкому с iPhone приходят в телеграм.
 */
const ANDROID_FILE = './google-services.json';
const IOS_FILE = './GoogleService-Info.plist';
const IOS_PUSH = process.env.ESLA_IOS_PUSH === '1';

/**
 * 3. Сборка для TestFlight (.github/workflows/ios-testflight.yml): команда
 *    разработчика Apple и номер сборки приходят из CI. Номер сборки должен
 *    расти с каждой выгрузкой — берётся номер прогона.
 */
const APPLE_TEAM_ID = process.env.APPLE_TEAM_ID;
const BUILD_NUMBER = process.env.ESLA_BUILD_NUMBER;

const present = (file) => fs.existsSync(path.join(__dirname, file));

/** Настройки плагина expo-notifications с учётом push на iPhone. */
function withIosPushSetting(plugins) {
  return (plugins ?? []).map((plugin) => {
    const [name, options] = Array.isArray(plugin) ? plugin : [plugin, {}];
    if (name !== 'expo-notifications') return plugin;
    // Тихая побудка с сервера (esla-wake) на iPhone приходит фоновым push.
    return [
      name,
      { ...options, enableRemoteNotifications: IOS_PUSH, enableBackgroundRemoteNotifications: IOS_PUSH },
    ];
  });
}

module.exports = ({ config }) => ({
  ...config,
  plugins: withIosPushSetting(config.plugins),
  android: {
    ...config.android,
    ...(present(ANDROID_FILE) ? { googleServicesFile: ANDROID_FILE } : {}),
  },
  ios: {
    ...config.ios,
    ...(present(IOS_FILE) ? { googleServicesFile: IOS_FILE } : {}),
    ...(APPLE_TEAM_ID ? { appleTeamId: APPLE_TEAM_ID } : {}),
    ...(BUILD_NUMBER ? { buildNumber: BUILD_NUMBER } : {}),
  },
  extra: {
    ...config.extra,
    // Приложению тоже надо знать: без права на push оно не просит токен
    // и честно пишет, что тревоги придут в телеграм.
    iosPush: IOS_PUSH,
  },
});
