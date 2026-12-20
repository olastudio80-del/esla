-- Клиники, новые показатели браслета и место пациента.
--
-- ЧТО ДОБАВЛЯЕТСЯ.
-- 1. Клиника — наблюдатель, как близкий. Пациент вводит код клиники, читает
--    согласие и разрешает; клиника видит своих пациентов на сайте. У клиники
--    название, код для пациентов и вход по почте и паролю — больше ничего:
--    владелец продукта просил не усложнять (без реквизитов, ролей и порогов).
-- 2. Кислород в крови и оценка напряжения с браслета.
-- 3. Место пациента — близким в приложении. Клинике место не отдаётся.
--
-- ЧТО НЕ МЕНЯЕТСЯ. Правило этапа А: каждая область данных принимается на
-- сервер и показывается только при согласии, в котором она названа. Новые
-- показатели — новые области (oxygen, stress, location) и новая версия
-- текста согласия observe.v2. Прежние согласия (observe.v1) их не открывают.
--
-- КЛИНИКА А НЕ ВИДИТ ПАЦИЕНТОВ КЛИНИКИ Б. Сотрудник не читает таблицы
-- напрямую: can_observe и политики остаются только для людей. Всё, что
-- видит сайт, отдают две функции (clinic_info, clinic_patients), и обе
-- начинают с «чей это вход» и идут только по связям своей клиники, которые
-- пациент сам разрешил. Нет строки в org_members — нет ни одной строки в
-- ответе.

-- ─────────────────────────────────────────────────────────────────────────
-- Новые области согласия
-- ─────────────────────────────────────────────────────────────────────────

alter table esla.consent_texts
  drop constraint consent_texts_scopes_check,
  add constraint consent_texts_scopes_check check (
    scopes <@ array['doses', 'vitals', 'alarms', 'presence', 'oxygen', 'stress', 'location']::text[]
  );

alter table esla.links
  drop constraint links_scopes_check,
  add constraint links_scopes_check check (
    scopes <@ array['doses', 'vitals', 'alarms', 'presence', 'oxygen', 'stress', 'location']::text[]
  );

-- Подписчику телеграма ничего не добавилось: его области и текст прежние.

-- Тексты observe.v2. Собраны из тех же ключей словаря, что показывает экран
-- (src/lib/consent.ts); хэши закреплены там же и проверяются тестом.
insert into esla.consent_texts (version, channel, lang, scopes, body, sha256)
select v.version, v.channel, v.lang, v.scopes, v.body,
       encode(sha256(convert_to(v.body, 'UTF8')), 'hex')
  from (values
    ('observe.v2', 'app', 'uz', array['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence', 'location'], array_to_string(array[
      '{observer} dori ichishingizni koʻrib turmoqchi. Ruxsat berasizmi?',
      'Bu soʻrov siz bergan kod yoki havola orqali keldi. Bu odamni tanimasangiz, «Ruxsat bermayman»ni bosing.',
      'U nimani koʻradi:',
      '• ismingiz;',
      '• dorilaringiz nomi, miqdori va vaqti, «Ichdim» bosilgan-bosilmagani;',
      '• xavfli belgini bossangiz — qaysi belgi va qachon;',
      '• bilaguzuk boʻlsa — oxirgi yurak urishi, qondagi kislorod, zoʻriqish bahosi, qadamlar va uyqu;',
      '• ilovani oxirgi marta ochganingizda qayerda boʻlganingiz;',
      '• ilovani oxirgi marta qachon ochganingiz.',
      'Dori belgilanmasa, xavfli belgi boʻlsa yoki telefoningiz uzoq jim tursa, uning telefoniga xabar boradi: ismingiz va belgi yoki dori nomi bilan.',
      'Tahlillar, tashxislar, shifokor xulosalari va oʻzingiz yozgan gaplar telefoningizda qoladi.',
      'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin u hech narsa koʻrmaydi va xabar olmaydi. Unga yetib borgan xabarlarni qaytarib boʻlmaydi.',
      'Ruxsat bermasangiz ham dori eslatmalari odatdagidek ishlaydi.',
      'Maʼlumot esla serverida (Germaniya) saqlanadi, xabarlar Google va Telegram orqali yetkaziladi.'
    ], E'\n')),
    ('observe.v2', 'app', 'ru', array['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence', 'location'], array_to_string(array[
      '{observer} хочет видеть, как вы принимаете лекарства. Разрешить?',
      'Этот запрос пришёл по коду или ссылке, которую вы дали. Если вы не знаете этого человека, нажмите «Не разрешаю».',
      'Что он увидит:',
      '• ваше имя;',
      '• названия лекарств, дозу и время приёма, отметили ли вы «Принял»;',
      '• если вы отметите опасный признак — какой и когда;',
      '• если есть браслет — последний пульс, кислород в крови, оценку напряжения, шаги и сон;',
      '• где вы находились, когда последний раз открывали приложение;',
      '• когда вы последний раз открывали приложение.',
      'Если приём не отмечен, есть опасный признак или телефон долго молчит, ему на телефон придёт уведомление — с вашим именем и признаком или названием лекарства.',
      'Анализы, диагнозы, заключения врача и то, что вы пишете сами, остаются на вашем телефоне.',
      'Это можно остановить в любой момент: Настройки → «Кто меня видит». После этого он ничего не увидит и не получит сообщений. Уже доставленные сообщения вернуть нельзя.',
      'Если не разрешите, напоминания о лекарствах работают как обычно.',
      'Данные хранятся на сервере esla (Германия), сообщения доставляют Google и Telegram.'
    ], E'\n')),
    ('observe.v2', 'organization', 'uz', array['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence'], array_to_string(array[
      '{observer} dori ichishingizni va bilaguzuk koʻrsatkichlarini koʻrib turmoqchi. Ruxsat berasizmi?',
      'Bu soʻrov siz kiritgan klinika kodi orqali yaratildi. Bu klinikani tanimasangiz, «Ruxsat bermayman»ni bosing.',
      'Klinika xodimlari nimani koʻradi:',
      '• ismingiz;',
      '• dorilaringiz nomi, miqdori va vaqti, «Ichdim» bosilgan-bosilmagani;',
      '• xavfli belgini bossangiz — qaysi belgi va qachon;',
      '• bilaguzuk boʻlsa — oxirgi yurak urishi, qondagi kislorod, zoʻriqish bahosi, qadamlar va uyqu;',
      '• ilovani oxirgi marta qachon ochganingiz.',
      'Qayerda ekanligingizni klinika koʻrmaydi.',
      'Klinika sizni kechayu kunduz kuzatib turmaydi va xabar olmaydi. Ahvolingiz yomonlashsa, 103 ga qoʻngʻiroq qiling.',
      'Tahlillar, tashxislar, shifokor xulosalari va oʻzingiz yozgan gaplar telefoningizda qoladi.',
      'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin klinika hech narsa koʻrmaydi.',
      'Ruxsat bermasangiz ham dori eslatmalari odatdagidek ishlaydi.',
      'Maʼlumot esla serverida (Germaniya) saqlanadi.'
    ], E'\n')),
    ('observe.v2', 'organization', 'ru', array['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence'], array_to_string(array[
      '{observer} хочет видеть, как вы принимаете лекарства, и показатели вашего браслета. Разрешить?',
      'Этот запрос создан по коду клиники, который вы ввели. Если вы не знаете эту клинику, нажмите «Не разрешаю».',
      'Что увидят сотрудники клиники:',
      '• ваше имя;',
      '• названия лекарств, дозу и время приёма, отметили ли вы «Принял»;',
      '• если вы отметите опасный признак — какой и когда;',
      '• если есть браслет — последний пульс, кислород в крови, оценку напряжения, шаги и сон;',
      '• когда вы последний раз открывали приложение.',
      'Где вы находитесь, клиника не видит.',
      'Клиника не следит за вами круглосуточно и не получает уведомлений. Если вам стало плохо, звоните 103.',
      'Анализы, диагнозы, заключения врача и то, что вы пишете сами, остаются на вашем телефоне.',
      'Это можно остановить в любой момент: Настройки → «Кто меня видит». После этого клиника ничего не увидит.',
      'Если не разрешите, напоминания о лекарствах работают как обычно.',
      'Данные хранятся на сервере esla (Германия).'
    ], E'\n'))
  ) as v (version, channel, lang, scopes, body)
on conflict (version, channel, lang) do nothing;

do $$
declare
  expected constant jsonb := jsonb_build_object(
    'app/uz',          '856f42997661c6e9f7d2a9bffea722cb2ed7270d079e7d18f1045efe45eeaede',
    'app/ru',          '0fdd0d87d3930c79702b72ef07c29488a382e7e0090428f99d15077c0422784b',
    'organization/uz', '91e6d6eccc065b67acd2d7578d8f98ff128a1a13dc71e5918c9973408d0e6962',
    'organization/ru', '22b071d3b28fdfbb4a24d8f594cf145d403f19736298b8712ae3f0003e1cbe27'
  );
  seen int := 0;
  r record;
begin
  for r in
    select channel, lang, sha256 from esla.consent_texts where version = 'observe.v2'
  loop
    seen := seen + 1;
    if r.sha256 is distinct from expected ->> (r.channel || '/' || r.lang) then
      raise exception 'Текст согласия v2 %/% разошёлся с приложением: sha256 %',
        r.channel, r.lang, r.sha256;
    end if;
  end loop;
  if seen <> 4 then
    raise exception 'Ожидалось 4 текста согласия observe.v2, в базе %', seen;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Показания, у каждого из которых своя область согласия
-- ─────────────────────────────────────────────────────────────────────────
--
-- Одна таблица на кислород, напряжение и место, а не столбцы в
-- shared_vitals: область согласия здесь — сама строка (kind), и правило «нет
-- согласия на область — нет строки» держат те же политики и та же проверка,
-- что у доз и тревог. В shared_vitals пришлось бы прятать отдельные столбцы
-- от тех, кому их не разрешали.
--
-- По одной строке на пациента и вид: это последнее значение, а не история.
-- Место — где человек был, когда последний раз открывал приложение; следа
-- перемещений база не хранит.
--
-- Напряжение — оценка приложения по вариабельности пульса относительно
-- обычного для этого человека, три уровня. Сырые числа наверх не уходят.

create table esla.shared_readings (
  patient_id  uuid not null references esla.profiles (id) on delete cascade,
  kind        text not null check (kind in ('oxygen', 'stress', 'location')),
  value       numeric,
  level       text,
  lat         double precision,
  lon         double precision,
  accuracy_m  numeric,
  place       text check (place is null or char_length(place) <= 200),
  measured_at timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (patient_id, kind),
  constraint shared_readings_shape check (
    (kind = 'oxygen' and value between 50 and 100
       and level is null and lat is null and lon is null and place is null)
    or (kind = 'stress' and level in ('low', 'medium', 'high')
       and value is null and lat is null and lon is null and place is null)
    or (kind = 'location' and lat between -90 and 90 and lon between -180 and 180
       and value is null and level is null)
  )
);

alter table esla.shared_readings enable row level security;

create policy readings_write_own on esla.shared_readings
  for all using (patient_id = auth.uid()) with check (patient_id = auth.uid());
create policy readings_select_observer on esla.shared_readings
  for select using (esla.can_observe(patient_id, kind));
create policy readings_upload_consented on esla.shared_readings as restrictive
  for insert with check (esla.has_consent(patient_id, kind));
create policy readings_change_consented on esla.shared_readings as restrictive
  for update using (esla.has_consent(patient_id, kind))
  with check (esla.has_consent(patient_id, kind));

grant select, insert, update, delete on esla.shared_readings to authenticated;

-- Та же защита от гонки с отзывом, что у доз и тревог (0014,
-- upload_consent_guard), только область берётся из самой строки.
create or replace function esla.reading_consent_guard()
returns trigger
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  perform 1 from esla.profiles where id = new.patient_id for share;
  if not esla.has_consent(new.patient_id, new.kind) then
    raise exception 'no_consent' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger shared_readings_consent
  before insert or update on esla.shared_readings
  for each row execute function esla.reading_consent_guard();

-- Отзыв стирает и показания, на вид которых согласия больше нет.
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
  delete from esla.shared_readings r
   where r.patient_id = p_patient
     and not esla.has_consent(p_patient, r.kind);
  if not esla.has_consent(p_patient, 'presence') then
    update esla.profiles set last_seen_at = null
     where id = p_patient and last_seen_at is not null;
  end if;
end;
$$;

create or replace view public.esla_shared_readings with (security_invoker = true) as
  select patient_id, kind, value, level, lat, lon, accuracy_m, place, measured_at, updated_at
    from esla.shared_readings;

revoke all on public.esla_shared_readings from anon;
grant select, insert, update, delete on public.esla_shared_readings to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- Клиника: название, код для пациентов, входы
-- ─────────────────────────────────────────────────────────────────────────
--
-- join_code клиника сообщает пациентам (на стойке, в выписке). Он
-- многоразовый: по нему создаётся только ЗАПРОС от самого пациента, который
-- тот тут же читает и разрешает или нет. Узнавший код чужой человек может
-- лишь показать клинике себя.
--
-- Вход сотрудника — обычная учётная запись с почтой и паролем. Одна запись
-- — одна клиника; у клиники может быть несколько входов.

alter table esla.organizations
  add column join_code text not null unique;

create table esla.org_members (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid not null references esla.organizations (id) on delete cascade,
  created_at      timestamptz not null default now()
);

create index org_members_org_idx on esla.org_members (organization_id);

alter table esla.org_members enable row level security;
-- Политик нет намеренно: таблицу читают только функции ниже.
revoke all on esla.org_members from public, anon, authenticated;

-- Завести клинику. Только владельцем базы (SQL): прав у ролей API нет.
-- Учётную запись с почтой и паролем перед этим создают в панели Supabase —
-- пароль через базу и переписку не проходит.
create or replace function esla.create_clinic(p_name text, p_kind text, p_email text)
returns table (clinic_id uuid, clinic_code text)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  staff uuid;
  new_code text;
  attempts int := 0;
begin
  select u.id into staff from auth.users u where lower(u.email) = lower(trim(p_email));
  if staff is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from esla.org_members m where m.user_id = staff) then
    raise exception 'already_staff' using errcode = 'P0001';
  end if;

  loop
    new_code := esla.generate_invite_code();
    attempts := attempts + 1;
    exit when not exists (select 1 from esla.organizations o where o.join_code = new_code);
    if attempts > 20 then
      raise exception 'clinic_code_generation_failed';
    end if;
  end loop;

  insert into esla.organizations (name, kind, join_code)
  values (trim(p_name), p_kind, new_code)
  returning id into clinic_id;

  insert into esla.org_members (user_id, organization_id) values (staff, clinic_id);

  clinic_code := new_code;
  return next;
end;
$$;

-- Ещё один вход для той же клиники.
create or replace function esla.add_clinic_login(p_clinic uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  staff uuid;
begin
  select u.id into staff from auth.users u where lower(u.email) = lower(trim(p_email));
  if staff is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  insert into esla.org_members (user_id, organization_id) values (staff, p_clinic);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Пациент подключается к клинике
-- ─────────────────────────────────────────────────────────────────────────
--
-- Код вводит сам пациент, поэтому запрос создаётся от его имени к клинике
-- и сразу показывается ему как согласие. Разрешение — прежняя
-- allow_observer (ветка organization есть с 0014), отзыв — прежнее
-- удаление связи из «Meni kim koʻradi».

create or replace function esla.join_clinic(p_code text)
returns table (link_id uuid, link_status text, clinic_name text)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  me uuid := auth.uid();
  clinic uuid;
begin
  if me is null or not exists (select 1 from esla.profiles p where p.id = me) then
    raise exception 'profile_not_found' using errcode = 'P0001';
  end if;

  select o.id, o.name into clinic, clinic_name
    from esla.organizations o
   where o.join_code = upper(trim(p_code));
  if clinic is null then
    raise exception 'clinic_not_found' using errcode = 'P0001';
  end if;

  insert into esla.links as l (patient_id, relative_id, observer_kind, organization_id, status)
  values (me, null, 'organization', clinic, 'pending')
  on conflict on constraint links_patient_organization_key do update
     set created_at = case when l.status = 'pending' then now() else l.created_at end
  returning l.id, l.status into link_id, link_status;

  return next;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Что видит сайт клиники
-- ─────────────────────────────────────────────────────────────────────────
--
-- Обе функции начинают с org_members по auth.uid(): чужой вход, вход
-- пациента или близкого получают пустой ответ. Пациент попадает в ответ
-- только по своей разрешённой связи с ЭТОЙ клиникой, и каждое поле — только
-- если его область названа в согласии. patient_id наружу не отдаётся:
-- карточку различает номер связи.

create or replace function esla.clinic_info()
returns table (clinic_name text, clinic_code text, patients integer, waiting integer)
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select o.name,
         o.join_code,
         (select count(*)::int from esla.links l
           where l.organization_id = o.id and l.observer_kind = 'organization'
             and l.status = 'active'),
         (select count(*)::int from esla.links l
           where l.organization_id = o.id and l.observer_kind = 'organization'
             and l.status = 'pending')
    from esla.org_members m
    join esla.organizations o on o.id = m.organization_id
   where m.user_id = auth.uid();
$$;

-- «Сегодня» — по времени Узбекистана: клиники пилота там, а сутки сервера
-- (UTC) разрезали бы утренний приём.
-- Не отмечено — приём, который пропущен или ждёт отметки больше двух часов
-- (тот же льготный срок, что у оповещения близким). Считается за последние
-- сутки, а не за календарный день: иначе вечерний пропуск исчезал бы в
-- полночь, и утром клиника видела бы спокойную карточку. «Принято N из M» —
-- по сегодняшнему дню.
-- Тревога — последняя за сутки: отмечать её увиденной клиника не может
-- (эта отметка общая с семьёй), поэтому показываем по давности.
create or replace function esla.clinic_patients()
returns table (
  link_id uuid,
  patient_name text,
  since timestamptz,
  seen_at timestamptz,
  pulse numeric,
  pulse_at timestamptz,
  sleep_min integer,
  sleep_at timestamptz,
  steps_count integer,
  steps_at timestamptz,
  oxygen numeric,
  oxygen_at timestamptz,
  stress text,
  stress_at timestamptz,
  doses_today integer,
  doses_taken integer,
  doses_missed integer,
  alarm_symptoms text[],
  alarm_at timestamptz
)
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select l.id,
         p.display_name,
         l.confirmed_at,
         case when 'presence' = any (l.scopes) then p.last_seen_at end,
         v.heart_rate, v.heart_rate_at,
         v.sleep_minutes, v.sleep_at,
         v.steps, v.steps_at,
         ox.value, ox.measured_at,
         st.level, st.measured_at,
         coalesce(d.total, 0), coalesce(d.taken, 0), coalesce(d.missed, 0),
         a.symptoms, a.created_at
    from esla.org_members m
    join esla.links l
      on l.organization_id = m.organization_id
     and l.observer_kind = 'organization'
     and l.status = 'active'
    join esla.profiles p on p.id = l.patient_id
    left join esla.shared_vitals v
      on v.patient_id = l.patient_id and 'vitals' = any (l.scopes)
    left join esla.shared_readings ox
      on ox.patient_id = l.patient_id and ox.kind = 'oxygen' and 'oxygen' = any (l.scopes)
    left join esla.shared_readings st
      on st.patient_id = l.patient_id and st.kind = 'stress' and 'stress' = any (l.scopes)
    left join lateral (
      select count(*) filter (where s.planned_at >= t.day_start)::int as total,
             count(*) filter (
               where s.planned_at >= t.day_start and s.status = 'taken'
             )::int as taken,
             count(*) filter (
               where s.planned_at >= now() - interval '24 hours'
                 and (s.status = 'missed'
                      or (s.status = 'planned' and s.planned_at < now() - interval '2 hours'))
             )::int as missed
        from esla.shared_doses s
       cross join (
         select date_trunc('day', now() at time zone 'Asia/Tashkent')
                  at time zone 'Asia/Tashkent' as day_start
       ) t
       where s.patient_id = l.patient_id
         and 'doses' = any (l.scopes)
         and s.planned_at >= least(t.day_start, now() - interval '24 hours')
         and s.planned_at <  t.day_start + interval '1 day'
    ) d on true
    left join lateral (
      select s.symptoms, s.created_at
        from esla.shared_alarms s
       where s.patient_id = l.patient_id
         and 'alarms' = any (l.scopes)
         and s.created_at > now() - interval '24 hours'
       order by s.created_at desc
       limit 1
    ) a on true
   where m.user_id = auth.uid()
   order by (a.created_at is not null) desc,
            coalesce(d.missed, 0) desc,
            p.display_name nulls last;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Обёртки в public и права
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.esla_join_clinic(p_code text)
returns table (link_id uuid, link_status text, clinic_name text)
language sql
security invoker
set search_path = public, pg_temp
as $$ select * from esla.join_clinic(p_code); $$;

create or replace function public.esla_clinic_info()
returns table (clinic_name text, clinic_code text, patients integer, waiting integer)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select * from esla.clinic_info(); $$;

create or replace function public.esla_clinic_patients()
returns table (
  link_id uuid,
  patient_name text,
  since timestamptz,
  seen_at timestamptz,
  pulse numeric,
  pulse_at timestamptz,
  sleep_min integer,
  sleep_at timestamptz,
  steps_count integer,
  steps_at timestamptz,
  oxygen numeric,
  oxygen_at timestamptz,
  stress text,
  stress_at timestamptz,
  doses_today integer,
  doses_taken integer,
  doses_missed integer,
  alarm_symptoms text[],
  alarm_at timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select * from esla.clinic_patients(); $$;

-- Правило из 0006 и 0010: отзываем у anon и public поимённо.
revoke execute on function
  esla.reading_consent_guard(),
  esla.create_clinic(text, text, text),
  esla.add_clinic_login(uuid, text),
  esla.join_clinic(text),
  esla.clinic_info(),
  esla.clinic_patients()
  from public, anon, authenticated;

grant execute on function
  esla.join_clinic(text),
  esla.clinic_info(),
  esla.clinic_patients()
  to authenticated;

revoke execute on function
  public.esla_join_clinic(text),
  public.esla_clinic_info(),
  public.esla_clinic_patients()
  from public, anon;
grant execute on function
  public.esla_join_clinic(text),
  public.esla_clinic_info(),
  public.esla_clinic_patients()
  to authenticated;

notify pgrst, 'reload schema';
