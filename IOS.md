# esla на iPhone

Код у Android и iOS общий. Отдельно под iPhone написаны будильник
(`modules/esla-alarm/ios`, AlarmKit), чтение «Здоровья»
(`src/features/health/index.ios.ts`, `src/features/healthBackground.ios.ts`),
шаги экрана «Telefonni sozlash» и отправка push через APNs
(`supabase/functions/_shared/apns.ts`).

## Что на iPhone работает

| | iPhone |
|---|---|
| Напоминание о лекарстве | **iOS 26+**: будильник AlarmKit. Звонит поверх блокировки, сквозь беззвучный режим и «Фокус», пока человек не ответит. «Ichdim» отмечает приём, системная «Стоп» перезванивает через 10 минут. **iOS до 26**: обычные уведомления с кнопкой «Ichdim» |
| Повторы напоминания | уведомления, как на Android. Именно они вибрируют на Mi Band: iPhone передаёт браслету только уведомления |
| Экран «Telefonni sozlash» | свои шаги: уведомления, будильники, «Обновление контента», экран блокировки, энергосбережение, Mi Fitness → «Здоровье», браслет |
| Пульс, сон, шаги, кислород | из «Здоровья». При закрытом приложении: «Здоровье» будит esla, когда браслет записал новое (не чаще раза в час, так решает iOS), и данные уходят близким. На заблокированном iPhone «Здоровье» зашифровано: тогда данные уйдут при следующем разблокировании |
| Push-тревоги близкому с iPhone | через APNs, когда заданы секреты (ниже) |
| Побудка и «Проверить сейчас» | тихий push через APNs. iOS может его придержать, а если приложение смахнули из списка открытых, не доставит вовсе. Это ограничение Apple |
| Место, голос, телеграм, клиника | как на Android |

## Сборка в Xcode

esla — нативное приложение: Xcode собирает обычный `.app` с кодом Swift
(будильник, «Здоровье», push) и встроенным JS. Мак рядом с телефоном после
установки не нужен.

### Один раз на Маке

1. Xcode последней версии (нужен SDK iOS 26 — в нём AlarmKit). Один раз
   открыть, дать доустановить компоненты. Xcode → Settings → Accounts → «+» —
   войти Apple ID, на котором куплен Developer Program.
2. Homebrew, затем `brew install node@22 cocoapods git`.
3. Код:
   ```bash
   git clone https://github.com/olastudio80-del/esla.git
   cd esla
   git checkout main-hijg7u
   npm ci
   ```

### Собрать и поставить на iPhone

```bash
npx expo prebuild -p ios --clean
open ios/esla.xcworkspace
```

Открывайте именно `esla.xcworkspace`, не `.xcodeproj`.

1. Слева проект **esla** → цель **esla** → **Signing & Capabilities** →
   **Team**: ваша команда (не «Personal Team»). Галочка «Automatically
   manage signing» включена — Xcode сам заведёт сертификат и профиль, с
   HealthKit и Push.
2. Сверху: схема **esla** → **Edit Scheme…** → Run → Build Configuration →
   **Release**. В Release код JS встроен в приложение, и оно работает без
   Мака и без `npx expo start`.
3. iPhone по кабелю, на телефоне **Настройки → Конфиденциальность и
   безопасность → Режим разработчика** (один раз, телефон перезагрузится).
4. Вверху выберите свой iPhone и нажмите ▶ (⌘R).

Поставленная так сборка с платным аккаунтом работает год.

### TestFlight — чтобы поставить родным

1. App Store Connect → Приложения → «+» → новое приложение, Bundle ID
   `com.fourstar.esla` (Xcode уже зарегистрировал его на шаге выше). На
   Android пакет прежний, `uz.esla.app`: на iPhone это имя в Apple занято.
2. В Xcode вверху вместо iPhone выберите **Any iOS Device (arm64)** →
   **Product → Archive**.
3. Откроется Organizer → **Distribute App → App Store Connect → Upload**.
4. Через 10–30 минут сборка в App Store Connect → TestFlight. Добавьте
   людей во «Внутреннее тестирование», они ставят через приложение
   TestFlight.

Каждая следующая выгрузка — с бо́льшим номером сборки: в Xcode цель esla →
General → **Build**, или `ESLA_BUILD_NUMBER=2 npx expo prebuild -p ios`.

### После обновления кода

```bash
git pull
npm ci
npx expo prebuild -p ios --clean
```

Папку `ios/` руками не правьте: `prebuild --clean` создаёт её заново из
`app.json` и плагинов, и правки пропадут. Team после `--clean` выбрать
снова — или один раз собрать так:
`APPLE_TEAM_ID=XXXXXXXXXX npx expo prebuild -p ios --clean`.

## Push на iPhone: секреты Supabase

1. developer.apple.com → Keys → «+» → отметьте **Apple Push Notifications
   service (APNs)** → скачайте `AuthKey_YYYY.p8` и запишите Key ID. Это
   другой ключ, не тот, что для App Store Connect.
2. Supabase → Project Settings → Edge Functions → Secrets:
   - `APNS_KEY_P8` — содержимое файла `.p8`
   - `APNS_KEY_ID` — его Key ID
   - `APPLE_TEAM_ID` — Team ID
3. Порядок выкладки на сервер важен: **сначала** функции `esla-wake` и
   `notify-relatives`, **потом** миграция `0026_esla_wake_ios.sql`. Старая
   `esla-wake` отправила бы токены iPhone в FCM и удалила бы их.

## Симулятор на Маке

```bash
npm ci
npx expo run:ios
```

В Xcode — то же, что выше, только вверху выбрать симулятор. Или GitHub →
Actions → **iOS (симулятор)**: проверка, что iOS-часть собирается.

## Что проверить на iPhone

- Экран «Telefonni sozlash» открывается сам при первом запуске. Нажмите
  «Ruxsat berish» у будильников: iPhone спросит разрешение.
- «Budilnikni tekshirish», затем заблокируйте телефон: через 20 секунд
  должен зазвонить будильник поверх блокировки.
- Лекарство на ближайшие минуты, телефон заблокирован и в беззвучном
  режиме: звонит. «Ichdim» — в приложении приём отмечен. «Стоп» — звонок
  повторяется через 10 минут.
- Mi Fitness → Профиль → «Сторонние данные» → «Apple Здоровье» включено, в
  «Здоровье» → Профиль → Приложения → esla всё разрешено. Через час-другой
  наблюдатель видит пульс, даже если esla не открывали.
- Наблюдатель нажимает «Проверить сейчас»: телефон пациента отвечает
  (если esla не смахнута из списка открытых).

## Правила проекта, которые действуют и здесь

- Папки `ios/` и `android/` генерируются из `app.json` и в git не идут.
  Нативные настройки меняются только через `app.json` и плагины
  (`modules/esla-alarm/app.plugin.js` кладёт в приложение кнопки
  будильника и текст разрешения).
- Перед тем как считать работу готовой: `npx tsc --noEmit`, `npx eslint .`,
  `npm test`.
- Ключ `service_role` в приложение не попадает никогда. Настоящие ключи не
  проходят через чат: их вводит человек сам.
