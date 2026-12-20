// Точка входа приложения (package.json → main).
//
// Своя, а не 'expo-router/entry' напрямую, ради одной строки: системная
// задача места должна быть объявлена сразу при загрузке кода. Когда телефон
// будит закрытое приложение, чтобы передать точку, ни один экран не
// открывается и файлы маршрутов не выполняются — объявить задачу в
// _layout.tsx значило бы потерять её ровно в тот момент, ради которого она
// есть.
//
// Сначала сам маршрутизатор: его первая строка должна выполниться раньше
// всего остального (см. комментарий в expo-router/entry-classic).
import 'expo-router/entry';

import './features/locationTask';
import './features/syncTask';
import './features/doseAction';

import { watchHealthInBackground } from './features/healthBackground';

// iPhone: HealthKit будит приложение, когда браслет записал новые данные.
watchHealthInBackground();
