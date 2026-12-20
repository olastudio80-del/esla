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
 * 2. Push на iPhone включён: у владельца платный Apple Developer Program.
 *    Собрать с бесплатным Apple ID — ESLA_IOS_PUSH=0 (см. ниже, почему).
 *
 *    Право на push (aps-environment) Apple выдаёт только участникам Apple
 *    Developer Program за 99 долларов в год. С бесплатным Apple ID Xcode
 *    отказывается подписывать сборку, в которой это право есть, и
 *    приложение не встаёт на телефон вовсе. Без него локальные напоминания
 *    о лекарствах работают как обычно — им APNs не нужен.
 *
 *    Сервер шлёт на iPhone через APNs (supabase/functions/_shared/apns.ts),
 *    когда в секретах Supabase есть ключ APNs. Без ключа push на iPhone не
 *    уходит, а тревоги близким приходят в телеграм, как раньше.
 */
const ANDROID_FILE = './google-services.json';
const IOS_FILE = './GoogleService-Info.plist';
const IOS_PUSH = process.env.ESLA_IOS_PUSH !== '0';

/**
 * 3. Сборка в Xcode: команду разработчика можно передать заранее
 *    (APPLE_TEAM_ID=XXXXXXXXXX npx expo prebuild -p ios), тогда в Signing её
 *    не выбирать. Номер сборки для TestFlight — ESLA_BUILD_NUMBER, он должен
 *    расти с каждой выгрузкой.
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
