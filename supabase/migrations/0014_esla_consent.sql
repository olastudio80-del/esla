-- Этап А: адресное согласие пациента и управление тем, кто его видит.
--
-- ПОЧЕМУ. Сведения о здоровье — специальные персональные данные (ЗРУ-547,
-- ст. 25), обрабатывать их можно с письменного согласия субъекта (ст. 21).
-- До этой миграции связь появлялась в ту секунду, когда наблюдатель вводил
-- код: пациент не знал, КТО его ввёл, не видел этого в приложении и не мог
-- закрыть доступ со своей стороны. «Код ушёл не тому» значило, что данные
-- сразу текли не тому.
--
-- РУКОПОЖАТИЕ. Код теперь только приглашение. Ввод кода в приложении или
-- «Start» в боте создаёт ЗАПРОС (status = 'pending'), по которому не видно
-- ничего. Пациент у себя видит, кто просит, читает, что именно тот увидит,
-- и нажимает «Ruxsat beraman». Только тогда связь становится active, а в
-- esla.consents ложится запись: кто, кому, на какой текст, на каком языке,
-- когда. Отказ и отзыв — удаление связи; запись о согласии при этом
-- закрывается, но не исчезает.
--
-- ОДИН ПРОДУКТ. Наблюдатель — строка esla.links, кто бы ни смотрел: близкий
-- с приложением сегодня, клиника на этапе Б. Подписчик телеграма — тоже
-- наблюдатель и проходит то же подтверждение. У пациента один список
-- «Meni kim koʻradi», одна кнопка отзыва и одна проверка доступа
-- (esla.can_observe) вместо отдельных режимов «семья» и «клиника».
--
-- КЛИНИКА А НЕ ВИДИТ ПАЦИЕНТОВ КЛИНИКИ Б. Право читать данные пациента
-- вычисляется только из ОДНОЙ строки links, где наблюдатель назван ровно
-- один раз: человек ИЛИ организация (links_observer_shape). Нет ни одной
-- политики вида «все пациенты организации», в shared_* нет organization_id,
-- и ни один наблюдатель не читает чужие строки links того же пациента
-- (links_select_own остаётся как был). Этап Б добавит в can_observe ветку
-- членства в организации — и только её.
--
-- СОВМЕСТИМОСТЬ. Ничего не удаляется. Старые APK продолжают работать:
-- claim_invite и link_telegram сохранили подписи, но тоже создают запрос, а
-- не доступ — обходного пути к данным без согласия не остаётся. Действующая
-- связь и подписчик телеграма созданы без согласия и становятся запросами:
-- журнал согласий не должен врать с первого дня.

-- ─────────────────────────────────────────────────────────────────────────
-- Тексты согласия
-- ─────────────────────────────────────────────────────────────────────────
--
-- Отвечают на вопрос «на что ИМЕННО согласился человек». Приложение
-- собирает текст из ключей словаря (src/lib/consent.ts) и присылает версию,
-- язык и sha256 показанного шаблона; allow_observer сверяет их с этой
-- таблицей. Шаблон хранится с подстановкой {observer}: имя наблюдателя
-- записывается в consents отдельно, а текст остаётся одним на всех.
--
-- Хэш считается здесь же, из тела, и сверяется с тем, что закреплён тестом
-- приложения (src/lib/consent.test.ts). Разошлись — миграция падает: правка
-- текста без новой версии не должна доехать до базы молча.
--
-- Правило версий: любое изменение текста — новая версия. Расширение того,
-- что видно (новое поле, новый получатель), требует нового согласия, и новое
-- не уходит, пока его нет. Сужение — не требует.

create table esla.consent_texts (
  version      text not null,
  channel      text not null check (channel in ('app', 'telegram', 'organization')),
  lang         text not null check (lang in ('uz', 'ru')),
  -- Что открывает это согласие. Копируется в links.scopes при подтверждении,
  -- и проверка доступа смотрит туда, а не на текст.
  scopes       text[] not null
               check (scopes <@ array['doses', 'vitals', 'alarms', 'presence']::text[]),
  body         text not null,
  sha256       text not null,
  published_at timestamptz not null default now(),
  primary key (version, channel, lang)
);

comment on table esla.consent_texts is
  'Точные тексты согласия на наблюдение. Пишет только миграция; любая правка текста — новая версия.';

insert into esla.consent_texts (version, channel, lang, scopes, body, sha256)
select v.version, v.channel, v.lang, v.scopes, v.body,
       encode(sha256(convert_to(v.body, 'UTF8')), 'hex')
  from (values
    ('observe.v1', 'app', 'uz', array['doses', 'vitals', 'alarms', 'presence'], array_to_string(array[
      '{observer} dori ichishingizni koʻrib turmoqchi. Ruxsat berasizmi?',
      'Bu soʻrov siz bergan kod yoki havola orqali keldi. Bu odamni tanimasangiz, «Ruxsat bermayman»ni bosing.',
      'U nimani koʻradi:',
      '• ismingiz;',
      '• dorilaringiz nomi, miqdori va vaqti, «Ichdim» bosilgan-bosilmagani;',
      '• xavfli belgini bossangiz — qaysi belgi va qachon;',
      '• bilaguzuk boʻlsa — oxirgi yurak urishi, qadamlar va uyqu;',
      '• ilovani oxirgi marta qachon ochganingiz.',
      'Dori belgilanmasa, xavfli belgi boʻlsa yoki telefoningiz uzoq jim tursa, uning telefoniga xabar boradi: ismingiz va belgi yoki dori nomi bilan.',
      'Tahlillar, tashxislar, shifokor xulosalari va oʻzingiz yozgan gaplar telefoningizda qoladi.',
      'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin u hech narsa koʻrmaydi va xabar olmaydi. Unga yetib borgan xabarlarni qaytarib boʻlmaydi.',
      'Ruxsat bermasangiz ham dori eslatmalari odatdagidek ishlaydi.',
      'Maʼlumot esla serverida (Germaniya) saqlanadi, xabarlar Google va Telegram orqali yetkaziladi.'
    ], E'\n')),
    ('observe.v1', 'app', 'ru', array['doses', 'vitals', 'alarms', 'presence'], array_to_string(array[
      '{observer} хочет видеть, как вы принимаете лекарства. Разрешить?',
      'Этот запрос пришёл по коду или ссылке, которую вы дали. Если вы не знаете этого человека, нажмите «Не разрешаю».',
      'Что он увидит:',
      '• ваше имя;',
      '• названия лекарств, дозу и время приёма, отметили ли вы «Принял»;',
      '• если вы отметите опасный признак — какой и когда;',
      '• если есть браслет — последний пульс, шаги и сон;',
      '• когда вы последний раз открывали приложение.',
      'Если приём не отмечен, есть опасный признак или телефон долго молчит, ему на телефон придёт уведомление — с вашим именем и признаком или названием лекарства.',
      'Анализы, диагнозы, заключения врача и то, что вы пишете сами, остаются на вашем телефоне.',
      'Это можно остановить в любой момент: Настройки → «Кто меня видит». После этого он ничего не увидит и не получит сообщений. Уже доставленные сообщения вернуть нельзя.',
      'Если не разрешите, напоминания о лекарствах работают как обычно.',
      'Данные хранятся на сервере esla (Германия), сообщения доставляют Google и Telegram.'
    ], E'\n')),
    ('observe.v1', 'telegram', 'uz', array['doses', 'alarms', 'presence'], array_to_string(array[
      '{observer} Telegramda siz haqingizda ogohlantirish olmoqchi. Ruxsat berasizmi?',
      'Bu soʻrov siz bergan kod yoki havola orqali keldi. Bu odamni tanimasangiz, «Ruxsat bermayman»ni bosing.',
      'Dori belgilanmasa, xavfli belgi boʻlsa yoki telefoningiz uzoq jim tursa, unga Telegramda xabar boradi: ismingiz va belgi yoki dori nomi bilan. Boshqa maʼlumotingizni u koʻrmaydi.',
      'Tahlillar, tashxislar, shifokor xulosalari va oʻzingiz yozgan gaplar telefoningizda qoladi.',
      'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin u hech narsa koʻrmaydi va xabar olmaydi. Unga yetib borgan xabarlarni qaytarib boʻlmaydi.',
      'Ruxsat bermasangiz ham dori eslatmalari odatdagidek ishlaydi.',
      'Maʼlumot esla serverida (Germaniya) saqlanadi, xabarlar Google va Telegram orqali yetkaziladi.'
    ], E'\n')),
    ('observe.v1', 'telegram', 'ru', array['doses', 'alarms', 'presence'], array_to_string(array[
      '{observer} хочет получать в Telegram предупреждения о вас. Разрешить?',
      'Этот запрос пришёл по коду или ссылке, которую вы дали. Если вы не знаете этого человека, нажмите «Не разрешаю».',
      'Если приём не отмечен, есть опасный признак или телефон долго молчит, ему придёт сообщение в Telegram — с вашим именем и признаком или названием лекарства. Других ваших данных он не увидит.',
      'Анализы, диагнозы, заключения врача и то, что вы пишете сами, остаются на вашем телефоне.',
      'Это можно остановить в любой момент: Настройки → «Кто меня видит». После этого он ничего не увидит и не получит сообщений. Уже доставленные сообщения вернуть нельзя.',
      'Если не разрешите, напоминания о лекарствах работают как обычно.',
      'Данные хранятся на сервере esla (Германия), сообщения доставляют Google и Telegram.'
    ], E'\n'))
  ) as v (version, channel, lang, scopes, body)
on conflict (version, channel, lang) do nothing;

-- Хэши закреплены в src/lib/consent.ts (CONSENT_SHA256) и проверяются тестом.
do $$
declare
  expected constant jsonb := jsonb_build_object(
    'app/uz',      'c0ddd6ebfb25c8a29c735282b8d8654d674001e550b09d27c31b2a6bb56c2c8f',
    'app/ru',      '7da57575dfe712335ccc4c3e52b9faca76286018513cb932ca0842fa00bef713',
    'telegram/uz', '583dd3351abf43a01ffeafca980cff3e1a5d82d55bf7ae823ca8daba3ebc1495',
    'telegram/ru', '58756ef31ebe99815064f3e9c761a7a9f83b8bfab0dd20e69583b15b5f4e0c52'
  );
  seen int := 0;
  r record;
begin
  for r in
    select channel, lang, sha256 from esla.consent_texts where version = 'observe.v1'
  loop
    seen := seen + 1;
    if r.sha256 is distinct from expected ->> (r.channel || '/' || r.lang) then
      raise exception 'Текст согласия %/% разошёлся с приложением: sha256 %',
        r.channel, r.lang, r.sha256;
    end if;
  end loop;
  if seen <> 4 then
    raise exception 'Ожидалось 4 текста согласия observe.v1, в базе %', seen;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Организации — пока пустая заготовка
-- ─────────────────────────────────────────────────────────────────────────
--
-- Нужна сейчас только затем, чтобы links.organization_id было на что
-- ссылаться и клиника позже легла в ту же модель без переноса истории.
-- Сотрудники (org_members), их вход и панель — этап Б. Политик нет
-- намеренно: пока нет членства, читать организацию некому, а пустой набор
-- политик при включённом RLS — это «нельзя никому».

create table esla.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(trim(name)) > 0),
  kind       text not null check (kind in ('private', 'state')),
  created_at timestamptz not null default now()
);

alter table esla.organizations enable row level security;

-- ─────────────────────────────────────────────────────────────────────────
-- Связь «пациент — наблюдатель»
-- ─────────────────────────────────────────────────────────────────────────
--
-- status: pending — запрос, не видно ничего; active — пациент разрешил.
-- По умолчанию pending: строка, вставленная мимо функций, не должна
-- открывать доступ. Единственная существующая связь получает pending тем же
-- умолчанием — она создана без согласия.
--
-- scopes пусты, пока нет согласия, и копируются из consent_texts при
-- подтверждении: проверка доступа смотрит на то, на что человек согласился,
-- а не на то, что приложению хотелось бы показать.
--
-- observer_label — как наблюдатель назвался, когда вводил код. Это имя
-- пациент видит в запросе и в списке; оно же записывается в согласие.

alter table esla.links
  add column status text not null default 'pending'
    check (status in ('pending', 'active')),
  add column observer_kind text not null default 'person'
    check (observer_kind in ('person', 'organization')),
  add column organization_id uuid references esla.organizations (id) on delete cascade,
  add column observer_label text
    check (observer_label is null or char_length(observer_label) between 1 and 60),
  add column scopes text[] not null default '{}'
    check (scopes <@ array['doses', 'vitals', 'alarms', 'presence']::text[]),
  add column confirmed_at timestamptz;

-- Наблюдатель-организация — не пользователь. relative_id остаётся у людей.
alter table esla.links alter column relative_id drop not null;

alter table esla.links
  add constraint links_observer_shape check (
    (observer_kind = 'person' and relative_id is not null and organization_id is null)
    or (observer_kind = 'organization' and organization_id is not null and relative_id is null)
  ),
  -- Активной связи без момента разрешения не бывает.
  add constraint links_active_confirmed check ((status = 'active') = (confirmed_at is not null)),
  -- Полный, а не частичный: NULL различны, строки-люди он не трогает, а на
  -- этапе Б на него сможет опереться составной внешний ключ данных клиники.
  add constraint links_patient_organization_key unique (patient_id, organization_id);

-- У старых связей имени нет; подставляем имя профиля наблюдателя, если оно
-- есть, — иначе пациент увидит «Ismini yozmagan yaqin».
update esla.links l
   set observer_label = left(nullif(trim(p.display_name), ''), 60)
  from esla.profiles p
 where p.id = l.relative_id
   and l.observer_label is null
   and nullif(trim(p.display_name), '') is not null;

-- Писать связи можно только функциями ниже: прямая вставка позволила бы
-- привязаться к чужому пациенту, прямое обновление — разрешить себе самому.
revoke insert, update on esla.links from authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- Подписчики телеграма — такие же наблюдатели
-- ─────────────────────────────────────────────────────────────────────────
--
-- Код подписки многоразовый и живёт неделю: так удобно позвать нескольких
-- близких, но и переслать его дальше легко. Поэтому каждая подписка теперь
-- тоже запрос, который пациент подтверждает по имени из телеграма.
-- Существующий подписчик получает pending тем же умолчанием.

alter table esla.telegram_subscribers
  add column status text not null default 'pending'
    check (status in ('pending', 'active')),
  add column scopes text[] not null default '{}'
    check (scopes <@ array['doses', 'alarms', 'presence']::text[]),
  add column confirmed_at timestamptz,
  add constraint telegram_subscribers_active_confirmed
    check ((status = 'active') = (confirmed_at is not null));

-- Подписка — одному человеку в личном чате. Прежний бот принимал «/start
-- КОД» и в группе, и такая строка подписывала бы на симптомы всю группу,
-- хотя пациент видел бы в запросе одно имя — того, кто набрал команду.
-- Строки групп и каналов (у них в телеграме отрицательный номер чата)
-- убираем, новые запрещаем здесь, а не только в боте: прежний бот ещё
-- работает, пока новый не выложен.
delete from esla.telegram_subscribers where chat_id < 0;

alter table esla.telegram_subscribers
  add constraint telegram_subscribers_private_chat check (chat_id > 0);

-- ─────────────────────────────────────────────────────────────────────────
-- Журнал согласий
-- ─────────────────────────────────────────────────────────────────────────
--
-- Отдельно от links: links — текущее состояние, consents — история. Отзыв
-- удаляет связь, а запись остаётся с датой и тем, кто отозвал.
--
-- Внешних ключей на links, подписчиков и профиль нет намеренно: при
-- удалении связи или учётной записи доказательство согласия не должно
-- исчезать вместе с ней. Сколько его хранить — решение юриста; удалить
-- позже можно, восстановить стёртое — нет.
--
-- Писать сюда могут только функции и триггеры этой миграции: прав у ролей
-- приложения нет совсем.

create table esla.consents (
  id               uuid primary key default gen_random_uuid(),
  patient_id       uuid not null,
  channel          text not null check (channel in ('app', 'telegram', 'organization')),
  link_id          uuid,
  subscriber_id    bigint,
  observer_user_id uuid,
  organization_id  uuid,
  telegram_chat_id bigint,
  -- Имя, которое пациент видел в момент согласия. null — запрос без имени,
  -- на экране было «Ismini yozmagan yaqin».
  observer_label   text,
  scopes           text[] not null,
  text_version     text not null,
  text_lang        text not null,
  text_sha256      text not null,
  app_version      text,
  granted_at       timestamptz not null default now(),
  revoked_at       timestamptz,
  revoked_by       text check (revoked_by in ('patient', 'observer', 'system')),
  constraint consents_text_fk foreign key (text_version, channel, text_lang)
    references esla.consent_texts (version, channel, lang),
  constraint consents_revoked_pair check ((revoked_at is null) = (revoked_by is null)),
  constraint consents_revoked_after check (revoked_at is null or revoked_at >= granted_at),
  constraint consents_target check (
    (channel = 'app' and link_id is not null and observer_user_id is not null
       and organization_id is null)
    or (channel = 'organization' and link_id is not null and organization_id is not null
       and observer_user_id is null)
    or (channel = 'telegram' and subscriber_id is not null and telegram_chat_id is not null)
  )
);

create index consents_patient_idx on esla.consents (patient_id, granted_at desc);
-- Одно действующее согласие на наблюдателя.
create unique index consents_open_link_idx on esla.consents (link_id)
  where revoked_at is null and link_id is not null;
create unique index consents_open_subscriber_idx on esla.consents (subscriber_id)
  where revoked_at is null and subscriber_id is not null;

alter table esla.consents enable row level security;

revoke all on esla.consent_texts, esla.consents, esla.organizations
  from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- Проверка доступа
-- ─────────────────────────────────────────────────────────────────────────

-- Открывает ли хоть одно действующее согласие пациента эту область данных.
-- Принимать наверх и хранить можно только то, на что согласие есть, а не
-- всё, как только есть хоть кто-то: в согласии подписчика телеграма браслета
-- нет, и одного такого подписчика мало, чтобы пульс и сон уходили на сервер.
create or replace function esla.has_consent(p_patient uuid, p_scope text)
returns boolean
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select exists (
           select 1 from esla.links l
            where l.patient_id = p_patient and l.status = 'active'
              and p_scope = any (l.scopes)
         )
      or exists (
           select 1 from esla.telegram_subscribers t
            where t.patient_id = p_patient and t.status = 'active'
              and p_scope = any (t.scopes)
         );
$$;

-- Единственная проверка «может ли текущий пользователь видеть это у этого
-- пациента». Одна строка links, разрешённая пациентом, с нужной областью.
-- Этап Б добавит сюда ветку «l.organization_id из моих организаций» — и
-- больше ничего: доступ клиники тоже идёт через строку конкретного пациента.
create or replace function esla.can_observe(p_patient uuid, p_scope text)
returns boolean
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select exists (
    select 1 from esla.links l
     where l.patient_id = p_patient
       and l.status = 'active'
       and p_scope = any (l.scopes)
       and l.observer_kind = 'person'
       and l.relative_id = auth.uid()
  );
$$;

-- Остаётся ради политики профилей и совместимости, но теперь видит только
-- разрешённые связи: запрос не открывает даже имени пациента.
create or replace function esla.is_relative_of(target uuid)
returns boolean
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select exists (
    select 1 from esla.links
     where patient_id = target
       and relative_id = auth.uid()
       and status = 'active'
  );
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Запрос от наблюдателя
-- ─────────────────────────────────────────────────────────────────────────
--
-- Роль цели не проверяется: код берёт тот, кто хочет, чтобы его видели, и
-- этого достаточно. Одна роль на профиль мешала гибкости — супруги, которые
-- смотрят друг за другом, — и телефон, побывавший наблюдателем, переставал
-- быть пациентом.
--
-- Имя пациента и его id наружу (в обёртку public) не отдаём: до согласия
-- наблюдатель не должен знать даже, к кому попал код.

create or replace function esla.request_observe(
  p_code text,
  p_label text default null,
  p_relation text default null
)
returns table (link_id uuid, link_status text, target_patient uuid)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  me uuid := auth.uid();
  target uuid;
  shown text;
begin
  -- Без своей строки профиля внешний ключ links.relative_id отказал бы, и
  -- человек увидел бы это как «код неверный».
  if me is null or not exists (select 1 from esla.profiles p where p.id = me) then
    raise exception 'profile_not_found' using errcode = 'P0001';
  end if;

  select p.id into target
    from esla.profiles p
   where p.invite_code = upper(trim(p_code))
     and p.invite_expires_at > now();

  if target is null then
    raise exception 'invite_not_found' using errcode = 'P0001';
  end if;
  if target = me then
    raise exception 'cannot_link_self' using errcode = 'P0001';
  end if;

  shown := left(nullif(trim(p_label), ''), 60);
  if shown is null then
    select left(nullif(trim(p.display_name), ''), 60) into shown
      from esla.profiles p
     where p.id = me;
  end if;

  -- Повторный запрос может уточнить имя, пока пациент не ответил. После
  -- разрешения имя не меняется: пациент разрешал конкретному человеку.
  -- Время запроса у висящего запроса обновляется: по нему приложение
  -- пациента понимает, что выданный код уже израсходован, — иначе код,
  -- повторно введённый тем же близким, продолжал бы показываться живым.
  insert into esla.links as l (patient_id, relative_id, relation, observer_kind, observer_label, status)
  values (target, me, nullif(trim(p_relation), ''), 'person', shown, 'pending')
  on conflict (patient_id, relative_id) do update
     set observer_label = case when l.status = 'pending'
                               then coalesce(excluded.observer_label, l.observer_label)
                               else l.observer_label end,
         relation       = coalesce(excluded.relation, l.relation),
         created_at     = case when l.status = 'pending' then now() else l.created_at end
  returning l.id, l.status into link_id, link_status;

  -- Уже разрешённый близкий, введя код ещё раз, ничего не получает — и код
  -- не тратит: его, скорее всего, выдали для кого-то другого, и тот иначе
  -- получил бы «код неверный», а пациент продолжал бы видеть код живым.
  if link_status = 'active' then
    target_patient := target;
    return next;
    return;
  end if;

  -- Код одноразовый: подслушавший второй раз им не воспользуется.
  update esla.profiles
     set invite_code = null, invite_expires_at = null, updated_at = now()
   where id = target;

  target_patient := target;
  return next;
end;
$$;

-- Прежняя функция для установленных APK. Подпись та же, но обходного пути
-- нет: она создаёт такой же запрос. Язык меняется на sql — тело стало
-- одной строкой.
create or replace function esla.claim_invite(code text, relation text default null)
returns uuid
language sql
security definer
set search_path = esla, pg_temp
as $$
  select r.target_patient
    from esla.request_observe(claim_invite.code, null, claim_invite.relation) r;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Список пациента: кто меня видит и кто просит
-- ─────────────────────────────────────────────────────────────────────────
--
-- Функцией, а не двумя чтениями представлений: имя клиники на этапе Б
-- лежит в organizations, которую пациент сам читать не может, а список
-- должен оставаться одним запросом с одним порядком.
--
-- scopes — на что согласие уже дано. По ним приложение решает, что вообще
-- отправлять наверх: браслет без согласия, в котором он назван, не уходит.

create or replace function esla.my_observers()
returns table (
  kind text,
  ref_id text,
  label text,
  status text,
  requested_at timestamptz,
  allowed_at timestamptz,
  scopes text[]
)
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select case l.observer_kind when 'organization' then 'organization' else 'app' end,
         l.id::text,
         coalesce(o.name, l.observer_label),
         l.status,
         l.created_at,
         l.confirmed_at,
         l.scopes
    from esla.links l
    left join esla.organizations o on o.id = l.organization_id
   where l.patient_id = auth.uid()
  union all
  select 'telegram', t.id::text, t.title, t.status, t.created_at, t.confirmed_at, t.scopes
    from esla.telegram_subscribers t
   where t.patient_id = auth.uid()
   order by 5;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Разрешение
-- ─────────────────────────────────────────────────────────────────────────
--
-- Пациент разрешает КОНКРЕТНОМУ наблюдателю КОНКРЕТНЫЙ текст. Поэтому сюда
-- приходят не только «да», но и имя, которое было на экране, версия, язык и
-- хэш текста. Имя сменилось, пока человек читал, или текст не тот —
-- согласие не записывается: пациент согласился бы не с тем, что видел.
--
-- Повторный вызов для уже разрешённого — не ошибка и не второе согласие:
-- сеть могла оборваться после ответа базы, и человек нажал ещё раз.

create or replace function esla.allow_observer(
  p_kind text,
  p_id text,
  p_label text,
  p_version text,
  p_lang text,
  p_sha256 text,
  p_app_version text default null
)
returns timestamptz
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  me uuid := auth.uid();
  txt esla.consent_texts%rowtype;
  lnk esla.links%rowtype;
  sub esla.telegram_subscribers%rowtype;
  shown text;
begin
  if me is null then
    raise exception 'no_session' using errcode = 'P0001';
  end if;

  select * into txt
    from esla.consent_texts c
   where c.version = p_version and c.channel = p_kind and c.lang = p_lang;
  if not found or txt.sha256 is distinct from lower(p_sha256) then
    raise exception 'consent_text_mismatch' using errcode = 'P0001';
  end if;

  if p_kind in ('app', 'organization') then
    select * into lnk
      from esla.links l
     where l.id = p_id::uuid
       and l.patient_id = me
       and l.observer_kind = case p_kind when 'app' then 'person' else 'organization' end
     for update;
    if not found then
      raise exception 'observer_not_found' using errcode = 'P0001';
    end if;
    if lnk.status = 'active' then
      return lnk.confirmed_at;
    end if;
    -- Ровно то имя, что отдаёт my_observers: у клиники это её название.
    shown := coalesce(
      (select o.name from esla.organizations o where o.id = lnk.organization_id),
      lnk.observer_label
    );
    if p_label is distinct from shown then
      raise exception 'observer_changed' using errcode = 'P0001';
    end if;

    update esla.links l
       set status = 'active', scopes = txt.scopes, confirmed_at = now()
     where l.id = lnk.id;

    insert into esla.consents (
      patient_id, channel, link_id, observer_user_id, organization_id,
      observer_label, scopes, text_version, text_lang, text_sha256, app_version
    ) values (
      me, p_kind, lnk.id, lnk.relative_id, lnk.organization_id,
      shown, txt.scopes, txt.version, txt.lang, txt.sha256,
      left(p_app_version, 40)
    );

  elsif p_kind = 'telegram' then
    select * into sub
      from esla.telegram_subscribers t
     where t.id = p_id::bigint
       and t.patient_id = me
     for update;
    if not found then
      raise exception 'observer_not_found' using errcode = 'P0001';
    end if;
    if sub.status = 'active' then
      return sub.confirmed_at;
    end if;
    if p_label is distinct from sub.title then
      raise exception 'observer_changed' using errcode = 'P0001';
    end if;

    update esla.telegram_subscribers t
       set status = 'active', scopes = txt.scopes, confirmed_at = now()
     where t.id = sub.id;

    insert into esla.consents (
      patient_id, channel, subscriber_id, telegram_chat_id,
      observer_label, scopes, text_version, text_lang, text_sha256, app_version
    ) values (
      me, 'telegram', sub.id, sub.chat_id,
      sub.title, txt.scopes, txt.version, txt.lang, txt.sha256,
      left(p_app_version, 40)
    );

  else
    raise exception 'unknown_observer_kind' using errcode = 'P0001';
  end if;

  return now();
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Телеграм: подписка — тоже запрос
-- ─────────────────────────────────────────────────────────────────────────
--
-- Имя пациента боту больше не отдаём: до согласия тот, к кому попала
-- пересланная ссылка, не должен узнать даже, о ком она. Имя из телеграма
-- меняется только у запроса — пациент разрешал конкретному имени.

create or replace function esla.request_telegram(p_code text, p_chat bigint, p_title text)
returns table (linked_id uuid, linked_status text)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  target uuid;
  sub_status text;
begin
  -- Группа или канал: см. telegram_subscribers_private_chat. Отдельной
  -- ошибкой, чтобы бот объяснил, где подписываться, а не «код неверный».
  if p_chat <= 0 then
    raise exception 'private_only' using errcode = 'P0001';
  end if;

  select p.id into target
    from esla.profiles p
   where p.telegram_code = upper(trim(p_code))
     and p.telegram_code_expires_at > now();

  if target is null then
    raise exception 'code_not_found' using errcode = 'P0001';
  end if;

  insert into esla.telegram_subscribers as t (patient_id, chat_id, title, status)
  values (target, p_chat, left(nullif(trim(p_title), ''), 80), 'pending')
  on conflict (patient_id, chat_id) do update
     set title = case when t.status = 'pending' then excluded.title else t.title end
  returning t.status into sub_status;

  return query select target, sub_status;
end;
$$;

-- Прежняя функция бота: та же подпись, тот же запрос вместо подписки.
-- Новый бот зовёт request_telegram; эта нужна до его выкладки.
create or replace function esla.link_telegram(p_code text, p_chat bigint, p_title text)
returns table (linked_id uuid, linked_name text)
language sql
security definer
set search_path = esla, pg_temp
as $$
  select r.linked_id, null::text from esla.request_telegram(p_code, p_chat, p_title) r;
$$;

-- /stop нажимает сам подписчик: в журнале согласий это отзыв со стороны
-- наблюдателя, а не пациента и не системы.
create or replace function esla.unlink_telegram(p_chat bigint)
returns integer
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  removed integer := 0;
  sub record;
begin
  perform set_config('esla.actor', 'observer', true);
  -- Один чат может быть подписан на нескольких пациентов. Одним DELETE
  -- профили брались бы (wipe_if_unobserved) в порядке строк на диске, и два
  -- одновременных /stop с перекрёстными подписками взяли бы их навстречу
  -- друг другу. Удаляем по одной строке в порядке пациентов: каждая, как и
  -- удаление подписчика самим пациентом, берёт сначала строку, потом
  -- профиль, — у всех дорог один порядок.
  for sub in
    select t.id from esla.telegram_subscribers t
     where t.chat_id = p_chat
     order by t.patient_id
  loop
    delete from esla.telegram_subscribers where id = sub.id;
    if found then
      removed := removed + 1;
    end if;
  end loop;
  perform set_config('esla.actor', '', true);
  return removed;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Отправка наверх — только при разрешении
-- ─────────────────────────────────────────────────────────────────────────
--
-- Сессия ещё не согласие: личность появляется, когда человек берёт код, а
-- разрешение — когда он нажимает «Ruxsat beraman». База принимает каждую
-- область данных только при согласии, в котором она названа: дозы, браслет,
-- тревоги, отметку «был на связи». Держится здесь, а не только в
-- приложении: старые APK отправляют наверх по одной лишь сессии.

-- Отзыв и отправка не должны разминуться. Отзыв держит строку профиля
-- пациента, пока стирает данные (wipe_if_unobserved), а отправка берёт ту
-- же строку раньше, чем проверяет согласие. Кто пришёл вторым, ждёт и после
-- ожидания видит итог первого: проверка идёт отдельной командой и со свежим
-- снимком. Иначе отметка или доза, отправленная в ту же секунду, что и
-- «Toʻxtatish», оставалась наверху без согласия навсегда.

create or replace function esla.touch_last_seen()
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  perform 1 from esla.profiles where id = auth.uid() for update;
  if esla.has_consent(auth.uid(), 'presence') then
    update esla.profiles
       set last_seen_at = now(), updated_at = now()
     where id = auth.uid();
  end if;
end;
$$;

create or replace function esla.upload_consent_guard()
returns trigger
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  -- Наблюдатель отмечает «увидел» — это не отправка пациента, и гонки с
  -- отзывом здесь нет: удаление дождётся его и сотрёт строку всё равно.
  -- Блокировать профиль ему нельзя: строку тревоги его UPDATE уже держит, а
  -- отзыв берёт профиль раньше строк — это был бы взаимный тупик. Что ему
  -- можно менять, решают alarms_seen_observer и shared_alarms_guard.
  if tg_op = 'UPDATE' and auth.uid() is distinct from old.patient_id then
    return new;
  end if;
  perform 1 from esla.profiles where id = new.patient_id for share;
  if not esla.has_consent(new.patient_id, tg_argv[0]) then
    raise exception 'no_consent' using errcode = '42501';
  end if;
  return new;
end;
$$;

create policy doses_upload_consented on esla.shared_doses as restrictive
  for insert with check (esla.has_consent(patient_id, 'doses'));
create policy doses_change_consented on esla.shared_doses as restrictive
  for update using (esla.has_consent(patient_id, 'doses'))
  with check (esla.has_consent(patient_id, 'doses'));

create policy vitals_upload_consented on esla.shared_vitals as restrictive
  for insert with check (esla.has_consent(patient_id, 'vitals'));
create policy vitals_change_consented on esla.shared_vitals as restrictive
  for update using (esla.has_consent(patient_id, 'vitals'))
  with check (esla.has_consent(patient_id, 'vitals'));

create policy alarms_upload_consented on esla.shared_alarms as restrictive
  for insert with check (esla.has_consent(patient_id, 'alarms'));
create policy alarms_change_consented on esla.shared_alarms as restrictive
  for update using (esla.has_consent(patient_id, 'alarms'))
  with check (esla.has_consent(patient_id, 'alarms'));

-- ─────────────────────────────────────────────────────────────────────────
-- Чтение наблюдателем — по области согласия
-- ─────────────────────────────────────────────────────────────────────────

drop policy if exists doses_select_relative on esla.shared_doses;
create policy doses_select_observer on esla.shared_doses
  for select using (esla.can_observe(patient_id, 'doses'));

drop policy if exists vitals_select_relative on esla.shared_vitals;
create policy vitals_select_observer on esla.shared_vitals
  for select using (esla.can_observe(patient_id, 'vitals'));

drop policy if exists alarms_select_relative on esla.shared_alarms;
create policy alarms_select_observer on esla.shared_alarms
  for select using (esla.can_observe(patient_id, 'alarms'));

-- Наблюдатель отмечает, что увидел тревогу. Строки ограничивает политика,
-- колонки — триггер shared_alarms_guard ниже: политика колонок не видит.
drop policy if exists alarms_update_relative on esla.shared_alarms;
create policy alarms_seen_observer on esla.shared_alarms
  for update using (esla.can_observe(patient_id, 'alarms'))
  with check (esla.can_observe(patient_id, 'alarms'));

-- profiles_select_own остаётся прежней: она зовёт is_relative_of, которая
-- теперь видит только разрешённые связи.

-- ─────────────────────────────────────────────────────────────────────────
-- Тревога: ни свободного рассказа, ни чужих правок
-- ─────────────────────────────────────────────────────────────────────────
--
-- note — слова человека о себе. Перечислить их в согласии честно нельзя:
-- там может оказаться что угодно, от диагноза до чужих имён, а клиника как
-- оператор получала бы специальные данные без медицинской цели. Новое
-- приложение поле не отправляет, старые APK ещё отправляют — база обнуляет
-- его сама. Колонку удалим, когда старых версий не останется: удаление
-- сейчас сломало бы им отправку тревог целиком (PostgREST отверг бы поле).
--
-- Наблюдатель может менять в тревоге только seen_at. Записи, которые
-- позже прочтёт клиника, не должен переписывать никто, кроме автора.

update esla.shared_alarms set note = null where note is not null;

create or replace function esla.shared_alarms_guard()
returns trigger
language plpgsql
set search_path = esla, pg_temp
as $$
begin
  new.note := null;

  if tg_op = 'UPDATE' and auth.uid() is distinct from old.patient_id then
    if (new.id, new.patient_id, new.local_id, new.symptoms, new.created_at)
       is distinct from (old.id, old.patient_id, old.local_id, old.symptoms, old.created_at) then
      raise exception 'observer_may_only_mark_seen' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger shared_alarms_guard
  before insert or update on esla.shared_alarms
  for each row execute function esla.shared_alarms_guard();

-- ─────────────────────────────────────────────────────────────────────────
-- Отзыв: закрыть согласие и не держать данные, которые некому показывать
-- ─────────────────────────────────────────────────────────────────────────
--
-- Отзыв — это DELETE строки, кто бы её ни удалил: пациент из «Meni kim
-- koʻradi», наблюдатель из «Holat», подписчик через /stop. Поэтому согласие
-- закрывает триггер, а не каждая из этих дорог отдельно, — и установленный
-- unlinkPatient на стороне наблюдателя продолжает работать без правок.
--
-- Когда не осталось согласия, открывающего область данных, эта область
-- наверху стирается: показывать её некому, а хранить специальные данные без
-- цели нельзя. По областям, а не целиком: ушёл близкий из приложения, а
-- подписчик телеграма остался — браслет стирается, дозы и тревоги нужны
-- подписчику дальше. Следующее разрешение начнёт с чистого листа.

create or replace function esla.wipe_if_unobserved(p_patient uuid)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  -- Строку профиля держим до конца транзакции: отправка, начатая до отзыва,
  -- либо успеет раньше и будет стёрта ниже, либо дождётся и получит отказ.
  perform 1 from esla.profiles where id = p_patient for update;
  if not esla.has_consent(p_patient, 'doses') then
    delete from esla.shared_doses where patient_id = p_patient;
  end if;
  if not esla.has_consent(p_patient, 'vitals') then
    delete from esla.shared_vitals where patient_id = p_patient;
  end if;
  if not esla.has_consent(p_patient, 'alarms') then
    delete from esla.shared_alarms where patient_id = p_patient;
  end if;
  if not esla.has_consent(p_patient, 'presence') then
    update esla.profiles set last_seen_at = null
     where id = p_patient and last_seen_at is not null;
  end if;
end;
$$;

create or replace function esla.on_link_removed()
returns trigger
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  -- greatest — на случай гонки с разрешением: удаление, начатое чуть раньше
  -- «Ruxsat beraman», иначе получило бы отзыв раньше выдачи и упало бы на
  -- consents_revoked_after.
  update esla.consents c
     set revoked_at = greatest(now(), c.granted_at),
         revoked_by = case
           when auth.uid() = old.patient_id  then 'patient'
           when auth.uid() = old.relative_id then 'observer'
           else 'system'
         end
   where c.link_id = old.id
     and c.revoked_at is null;

  perform esla.wipe_if_unobserved(old.patient_id);
  return old;
end;
$$;

create trigger links_removed
  after delete on esla.links
  for each row execute function esla.on_link_removed();

create or replace function esla.on_subscriber_removed()
returns trigger
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  update esla.consents c
     set revoked_at = greatest(now(), c.granted_at),
         revoked_by = coalesce(
           nullif(current_setting('esla.actor', true), ''),
           case when auth.uid() = old.patient_id then 'patient' else 'system' end
         )
   where c.subscriber_id = old.id
     and c.revoked_at is null;

  perform esla.wipe_if_unobserved(old.patient_id);
  return old;
end;
$$;

create trigger telegram_subscribers_removed
  after delete on esla.telegram_subscribers
  for each row execute function esla.on_subscriber_removed();

-- Всё, что лежит наверху сейчас, отправлено без согласия, а действующая
-- связь и подписчик выше стали запросами: показывать эти данные некому.
-- Стираем сразу, а не при первом отзыве, — вместе с отметкой «был на
-- связи», — и разрешение начнёт с чистого листа, как и после отзыва.
select esla.wipe_if_unobserved(p.id) from esla.profiles p;

-- Проверка согласия при каждой записи наверх — после стирания выше: строк
-- без согласия больше нет, и проверять уже нечего. Политики *_consented
-- остаются вторым рубежом; этот нужен из-за гонки с отзывом (см.
-- upload_consent_guard).
create trigger shared_doses_consent
  before insert or update on esla.shared_doses
  for each row execute function esla.upload_consent_guard('doses');
create trigger shared_vitals_consent
  before insert or update on esla.shared_vitals
  for each row execute function esla.upload_consent_guard('vitals');
create trigger shared_alarms_consent
  before insert or update on esla.shared_alarms
  for each row execute function esla.upload_consent_guard('alarms');

-- ─────────────────────────────────────────────────────────────────────────
-- Кому уходят сообщения — только разрешённым
-- ─────────────────────────────────────────────────────────────────────────
--
-- Подписи прежние, функция notify-relatives не меняется. Организация в
-- рассылку push и телеграма не попадает: у неё нет relative_id, а условие
-- observer_kind = 'person' говорит это явно. Обход молчащих больше не
-- смотрит на role: получатели есть только у того, кто дал разрешение.

create or replace function esla.has_notify_recipients(p_patient uuid)
returns boolean
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select
    exists (
      select 1 from esla.telegram_subscribers t
       where t.patient_id = p_patient and t.status = 'active'
    )
    or exists (
      select 1 from esla.links l
        join esla.push_devices d on d.user_id = l.relative_id
       where l.patient_id = p_patient
         and l.status = 'active'
         and l.observer_kind = 'person'
    );
$$;

create or replace function esla.notify_claim(
  p_patient uuid,
  p_kind text,
  p_cooldown interval
)
returns boolean
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  count_recipients integer;
begin
  if exists (
    select 1 from esla.notify_sends s
     where s.patient_id = p_patient
       and s.kind = p_kind
       and s.created_at > now() - p_cooldown
  ) then
    return false;
  end if;

  select
    (select count(*) from esla.telegram_subscribers t
      where t.patient_id = p_patient and t.status = 'active') +
    (select count(*) from esla.links l
       join esla.push_devices d on d.user_id = l.relative_id
      where l.patient_id = p_patient
        and l.status = 'active'
        and l.observer_kind = 'person')
  into count_recipients;

  if count_recipients = 0 then
    return false;
  end if;

  insert into esla.notify_sends (patient_id, kind, recipients)
  values (p_patient, p_kind, count_recipients);

  return true;
end;
$$;

create or replace function esla.telegram_chats(p_patient uuid)
returns table (chat bigint)
language sql
security definer
set search_path = esla, pg_temp
as $$
  select t.chat_id
    from esla.telegram_subscribers t
   where t.patient_id = p_patient
     and t.status = 'active';
$$;

create or replace function esla.relative_push_tokens(p_patient uuid)
returns table (device_token text, device_platform text)
language sql
security definer
set search_path = esla, pg_temp
as $$
  select d.token, d.platform
    from esla.links l
    join esla.push_devices d on d.user_id = l.relative_id
   where l.patient_id = p_patient
     and l.status = 'active'
     and l.observer_kind = 'person';
$$;

create or replace function esla.notify_silent_patients(p_after interval)
returns table (silent_patient_id uuid, silent_patient_name text, silent_since timestamptz)
language sql
security definer
set search_path = esla, pg_temp
as $$
  select p.id, p.display_name, p.last_seen_at
    from esla.profiles p
   where p.last_seen_at is not null
     and p.last_seen_at < now() - p_after
     and esla.has_notify_recipients(p.id);
$$;

-- Телефон наблюдателя записывает себя получателем push. Прямой записью в
-- представление это не работало после смены облачной личности: строка с
-- тем же токеном принадлежала прежней личности, политика push_devices_own
-- её не отдавала, и телефон больше никогда не получал push по новой связи —
-- а по старой, которую приложение уже не показывает, получал. Токен FCM
-- знает только само устройство, поэтому он и есть доказательство: строку
-- с этим токеном забирает тот, кто сейчас на устройстве.
create or replace function esla.register_push_device(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from esla.profiles p where p.id = me) then
    raise exception 'profile_not_found' using errcode = 'P0001';
  end if;
  insert into esla.push_devices (user_id, token, platform, updated_at)
  values (me, p_token, p_platform, now())
  on conflict (token) do update
     set user_id = excluded.user_id,
         platform = excluded.platform,
         updated_at = excluded.updated_at;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Представления
-- ─────────────────────────────────────────────────────────────────────────
--
-- Новые столбцы дописываются в конец: иначе replace откажет.

create or replace view public.esla_links with (security_invoker = true) as
  select id, patient_id, relative_id, relation, created_at,
         status, observer_kind, organization_id, observer_label, scopes, confirmed_at
    from esla.links;

create or replace view public.esla_telegram_subscribers with (security_invoker = true) as
  select id, patient_id, chat_id, title, created_at, status, confirmed_at
    from esla.telegram_subscribers;

-- Наблюдатель видел строку профиля пациента целиком, вместе с живыми кодами
-- приглашения и телеграма, — то есть мог сам выпустить доступ третьему лицу
-- в обход согласия. Коды теперь видны только владельцу. Столбцы остаются на
-- месте и того же типа: старые APK читают представление по именам, а
-- ensureCloudIdentity пишет в него только простые столбцы.
create or replace view public.esla_profiles with (security_invoker = true) as
  select id, display_name, role,
         case when id = auth.uid() then invite_code end              as invite_code,
         case when id = auth.uid() then invite_expires_at end        as invite_expires_at,
         last_seen_at, created_at, updated_at,
         case when id = auth.uid() then telegram_code end            as telegram_code,
         case when id = auth.uid() then telegram_code_expires_at end as telegram_code_expires_at,
         telegram_details
    from esla.profiles;

revoke insert, update on public.esla_links from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- Обёртки в public
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.esla_request_observe(
  p_code text,
  p_label text default null,
  p_relation text default null
)
returns table (link_id uuid, link_status text)
language sql
security invoker
set search_path = public, pg_temp
as $$
  select r.link_id, r.link_status from esla.request_observe(p_code, p_label, p_relation) r;
$$;

create or replace function public.esla_my_observers()
returns table (
  kind text,
  ref_id text,
  label text,
  status text,
  requested_at timestamptz,
  allowed_at timestamptz,
  scopes text[]
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select * from esla.my_observers(); $$;

create or replace function public.esla_allow_observer(
  p_kind text,
  p_id text,
  p_label text,
  p_version text,
  p_lang text,
  p_sha256 text,
  p_app_version text default null
)
returns timestamptz
language sql
security invoker
set search_path = public, pg_temp
as $$
  select esla.allow_observer(p_kind, p_id, p_label, p_version, p_lang, p_sha256, p_app_version);
$$;

create or replace function public.esla_register_push_device(p_token text, p_platform text)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.register_push_device(p_token, p_platform); $$;

-- Для бота: видна только служебному ключу.
create or replace function public.esla_request_telegram(p_code text, p_chat bigint, p_title text)
returns table (patient_id uuid, subscriber_status text)
language sql
security invoker
set search_path = public, pg_temp
as $$ select * from esla.request_telegram(p_code, p_chat, p_title); $$;

-- ─────────────────────────────────────────────────────────────────────────
-- Права
-- ─────────────────────────────────────────────────────────────────────────
--
-- Правило из 0006 и 0010: «revoke from public» не снимает явных прав, а
-- Supabase выдаёт anon, authenticated и service_role права на каждую новую
-- функцию в public. Поэтому отзываем у anon и authenticated поимённо и
-- проверяем запросом has_function_privilege, а не на глаз.

revoke execute on function
  esla.has_consent(uuid, text),
  esla.can_observe(uuid, text),
  esla.request_observe(text, text, text),
  esla.my_observers(),
  esla.allow_observer(text, text, text, text, text, text, text),
  esla.request_telegram(text, bigint, text),
  esla.wipe_if_unobserved(uuid),
  esla.on_link_removed(),
  esla.on_subscriber_removed(),
  esla.shared_alarms_guard(),
  esla.upload_consent_guard(),
  esla.register_push_device(text, text)
  from public, anon;

-- Политики выполняются правами того, кто читает: обе проверки нужны ему.
grant execute on function
  esla.has_consent(uuid, text),
  esla.can_observe(uuid, text),
  esla.request_observe(text, text, text),
  esla.my_observers(),
  esla.allow_observer(text, text, text, text, text, text, text),
  esla.register_push_device(text, text)
  to authenticated;

revoke execute on function esla.request_telegram(text, bigint, text) from authenticated;
grant execute on function esla.request_telegram(text, bigint, text) to service_role;

revoke execute on function
  public.esla_request_observe(text, text, text),
  public.esla_my_observers(),
  public.esla_allow_observer(text, text, text, text, text, text, text),
  public.esla_register_push_device(text, text)
  from public, anon;
grant execute on function
  public.esla_request_observe(text, text, text),
  public.esla_my_observers(),
  public.esla_allow_observer(text, text, text, text, text, text, text),
  public.esla_register_push_device(text, text)
  to authenticated;

revoke execute on function public.esla_request_telegram(text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.esla_request_telegram(text, bigint, text) to service_role;

-- ─────────────────────────────────────────────────────────────────────────
-- Сверка репозитория с базой
-- ─────────────────────────────────────────────────────────────────────────
--
-- В живой базе есть миграция esla_fix_generate_invite_code_search_path, а
-- файла для неё нет: база, собранная из репозитория, осталась бы без этой
-- настройки. Повторяем её здесь — на живой базе это ничего не меняет.

alter function esla.generate_invite_code() set search_path = pg_catalog, pg_temp;

notify pgrst, 'reload schema';
