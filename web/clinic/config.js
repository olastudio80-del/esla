// Куда ходит сайт клиники.
//
// ПОЧЕМУ КЛЮЧ ЛЕЖИТ ПРЯМО ЗДЕСЬ. Это публикуемый ключ Supabase — тот же, что
// в app.json (expo.extra.supabase) и в самом приложении. Он не секрет: его
// видит любой, кто откроет страницу. Доступ к данным держит база: сотрудник
// получает только пациентов своей клиники и только то, что пациент разрешил.
//
// Секретный ключ (service_role) сюда попадать не должен никогда: он обходит
// все ограничения, а эта страница открыта всему интернету.
//
// При смене проекта Supabase значения меняются здесь и в app.json вместе.
export const SUPABASE_URL = 'https://rjakxtcpumdqjqzufskh.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_sF_LRB3BPZ0cFBCJUge4AQ_0B6rqK1C';

// Версия закреплена точно: «@2» без номера однажды привезёт обновление,
// которое никто не проверял, на страницу с данными о здоровье.
export const SUPABASE_JS_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm';

// Как часто страница сама перечитывает пациентов.
export const REFRESH_EVERY_MS = 60_000;
