-- Три доделки к 0015.
--
-- 1. МЕСТО МОЖЕТ ОБНОВЛЯТЬСЯ И ПРИ ЗАКРЫТОМ ПРИЛОЖЕНИИ — если человек сам
--    это включил. Это шире, чем обещал текст observe.v2 («где вы были, когда
--    открывали приложение»), поэтому близкому нужен новый текст: observe.v3.
--    Клинике место по-прежнему не отдаётся, её текст остаётся v2.
--
-- 2. ОБНОВИТЬ СОГЛАСИЕ, НЕ РАЗРЫВАЯ СВЯЗЬ. Раньше близкий, получивший доступ
--    по старому тексту, не видел нового (места, кислорода), пока пациент не
--    останавливал его и не разрешал заново по новому коду. Теперь пациент
--    читает новый текст у действующего наблюдателя и подтверждает: прежняя
--    запись о согласии закрывается с пометкой renewed, новая открывается, а
--    связь и её история остаются.
--
-- 3. ВХОД КЛИНИКИ ЧЕРЕЗ GOOGLE. Учётная запись Google появляется в базе
--    только при первом входе, поэтому клинику теперь можно завести по почте
--    заранее: вход привяжется сам, когда сотрудник впервые войдёт с этой
--    почтой через Google. Google подтверждает, что почта принадлежит
--    человеку; для входа по паролю привязку по-прежнему делает владелец.

-- ─────────────────────────────────────────────────────────────────────────
-- Текст согласия observe.v3 (приложение)
-- ─────────────────────────────────────────────────────────────────────────

insert into esla.consent_texts (version, channel, lang, scopes, body, sha256)
select v.version, v.channel, v.lang, v.scopes, v.body,
       encode(sha256(convert_to(v.body, 'UTF8')), 'hex')
  from (values
    ('observe.v3', 'app', 'uz', array['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence', 'location'], array_to_string(array[
      '{observer} dori ichishingizni koʻrib turmoqchi. Ruxsat berasizmi?',
      'Bu soʻrov siz bergan kod yoki havola orqali keldi. Bu odamni tanimasangiz, «Ruxsat bermayman»ni bosing.',
      'U nimani koʻradi:',
      '• ismingiz;',
      '• dorilaringiz nomi, miqdori va vaqti, «Ichdim» bosilgan-bosilmagani;',
      '• xavfli belgini bossangiz — qaysi belgi va qachon;',
      '• bilaguzuk boʻlsa — oxirgi yurak urishi, qondagi kislorod, zoʻriqish bahosi, qadamlar va uyqu;',
      '• qayerda ekanligingiz: ilovani ochganingizda, «Doim yangilash»ni oʻzingiz yoqsangiz — ilova yopiq paytda ham;',
      '• ilovani oxirgi marta qachon ochganingiz.',
      'Dori belgilanmasa, xavfli belgi boʻlsa yoki telefoningiz uzoq jim tursa, uning telefoniga xabar boradi: ismingiz va belgi yoki dori nomi bilan.',
      'Tahlillar, tashxislar, shifokor xulosalari va oʻzingiz yozgan gaplar telefoningizda qoladi.',
      'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin u hech narsa koʻrmaydi va xabar olmaydi. Unga yetib borgan xabarlarni qaytarib boʻlmaydi.',
      'Ruxsat bermasangiz ham dori eslatmalari odatdagidek ishlaydi.',
      'Maʼlumot esla serverida (Germaniya) saqlanadi, xabarlar Google va Telegram orqali yetkaziladi.'
    ], E'\n')),
    ('observe.v3', 'app', 'ru', array['doses', 'vitals', 'oxygen', 'stress', 'alarms', 'presence', 'location'], array_to_string(array[
      '{observer} хочет видеть, как вы принимаете лекарства. Разрешить?',
      'Этот запрос пришёл по коду или ссылке, которую вы дали. Если вы не знаете этого человека, нажмите «Не разрешаю».',
      'Что он увидит:',
      '• ваше имя;',
      '• названия лекарств, дозу и время приёма, отметили ли вы «Принял»;',
      '• если вы отметите опасный признак — какой и когда;',
      '• если есть браслет — последний пульс, кислород в крови, оценку напряжения, шаги и сон;',
      '• где вы находитесь: когда открываете приложение, а если сами включите «Обновлять всегда» — и когда оно закрыто;',
      '• когда вы последний раз открывали приложение.',
      'Если приём не отмечен, есть опасный признак или телефон долго молчит, ему на телефон придёт уведомление — с вашим именем и признаком или названием лекарства.',
      'Анализы, диагнозы, заключения врача и то, что вы пишете сами, остаются на вашем телефоне.',
      'Это можно остановить в любой момент: Настройки → «Кто меня видит». После этого он ничего не увидит и не получит сообщений. Уже доставленные сообщения вернуть нельзя.',
      'Если не разрешите, напоминания о лекарствах работают как обычно.',
      'Данные хранятся на сервере esla (Германия), сообщения доставляют Google и Telegram.'
    ], E'\n'))
  ) as v (version, channel, lang, scopes, body)
on conflict (version, channel, lang) do nothing;

do $$
declare
  expected constant jsonb := jsonb_build_object(
    'app/uz', 'b492d54cb9d63ddd1bca5923e58ed8fe4a9c3a49bcd51202b9bb22874d310198',
    'app/ru', 'f0a1715739a49aa6cbfd2177709035e274038f3fa02f00468350949122cb367e'
  );
  seen int := 0;
  r record;
begin
  for r in
    select channel, lang, sha256 from esla.consent_texts where version = 'observe.v3'
  loop
    seen := seen + 1;
    if r.sha256 is distinct from expected ->> (r.channel || '/' || r.lang) then
      raise exception 'Текст согласия v3 %/% разошёлся с приложением: sha256 %',
        r.channel, r.lang, r.sha256;
    end if;
  end loop;
  if seen <> 2 then
    raise exception 'Ожидалось 2 текста согласия observe.v3, в базе %', seen;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Обновление согласия
-- ─────────────────────────────────────────────────────────────────────────

-- renewed — запись закрыта не отзывом, а новой версией согласия тому же
-- наблюдателю: в журнале это разные события.
alter table esla.consents
  drop constraint consents_revoked_by_check,
  add constraint consents_revoked_by_check
    check (revoked_by in ('patient', 'observer', 'system', 'renewed'));

-- Список пациента теперь говорит, по какой версии текста дано согласие:
-- по ней приложение понимает, кому предложить новый текст. Столбец
-- добавляется в ответ функции, а это меняет её тип — поэтому пересоздаём.
drop function public.esla_my_observers();
drop function esla.my_observers();

create function esla.my_observers()
returns table (
  kind text,
  ref_id text,
  label text,
  status text,
  requested_at timestamptz,
  allowed_at timestamptz,
  scopes text[],
  consent_version text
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
         l.scopes,
         (select c.text_version from esla.consents c
           where c.link_id = l.id and c.revoked_at is null)
    from esla.links l
    left join esla.organizations o on o.id = l.organization_id
   where l.patient_id = auth.uid()
  union all
  select 'telegram', t.id::text, t.title, t.status, t.created_at, t.confirmed_at, t.scopes,
         (select c.text_version from esla.consents c
           where c.subscriber_id = t.id and c.revoked_at is null)
    from esla.telegram_subscribers t
   where t.patient_id = auth.uid()
   order by 5;
$$;

create function public.esla_my_observers()
returns table (
  kind text,
  ref_id text,
  label text,
  status text,
  requested_at timestamptz,
  allowed_at timestamptz,
  scopes text[],
  consent_version text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select * from esla.my_observers(); $$;

-- Пациент подтверждает новый текст действующему наблюдателю. Те же
-- проверки, что у allow_observer: текст, язык и хэш — ровно показанные,
-- имя — то, что было на экране. Повторный вызов с той же версией — не
-- второе согласие (сеть могла оборваться после ответа базы).
create or replace function esla.renew_observer(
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
  current_version text;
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
    if lnk.status <> 'active' then
      raise exception 'observer_not_active' using errcode = 'P0001';
    end if;
    shown := coalesce(
      (select o.name from esla.organizations o where o.id = lnk.organization_id),
      lnk.observer_label
    );
    if p_label is distinct from shown then
      raise exception 'observer_changed' using errcode = 'P0001';
    end if;

    select c.text_version into current_version
      from esla.consents c
     where c.link_id = lnk.id and c.revoked_at is null;
    if current_version = txt.version then
      return lnk.confirmed_at;
    end if;

    update esla.consents c
       set revoked_at = greatest(now(), c.granted_at), revoked_by = 'renewed'
     where c.link_id = lnk.id and c.revoked_at is null;

    update esla.links l set scopes = txt.scopes where l.id = lnk.id;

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
    if sub.status <> 'active' then
      raise exception 'observer_not_active' using errcode = 'P0001';
    end if;
    if p_label is distinct from sub.title then
      raise exception 'observer_changed' using errcode = 'P0001';
    end if;

    select c.text_version into current_version
      from esla.consents c
     where c.subscriber_id = sub.id and c.revoked_at is null;
    if current_version = txt.version then
      return sub.confirmed_at;
    end if;

    update esla.consents c
       set revoked_at = greatest(now(), c.granted_at), revoked_by = 'renewed'
     where c.subscriber_id = sub.id and c.revoked_at is null;

    update esla.telegram_subscribers t set scopes = txt.scopes where t.id = sub.id;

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

  -- Новый текст мог оказаться уже прежнего: что перестало быть названным,
  -- наверху не остаётся.
  perform esla.wipe_if_unobserved(me);
  return now();
end;
$$;

create or replace function public.esla_renew_observer(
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
  select esla.renew_observer(p_kind, p_id, p_label, p_version, p_lang, p_sha256, p_app_version);
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Клиника по почте заранее и вход через Google
-- ─────────────────────────────────────────────────────────────────────────

-- Почта сотрудника, которому ещё предстоит войти. Строка исчезает, когда
-- вход привязан.
create table esla.clinic_invites (
  email           text primary key check (email = lower(email)),
  organization_id uuid not null references esla.organizations (id) on delete cascade,
  created_at      timestamptz not null default now()
);

alter table esla.clinic_invites enable row level security;
-- Политик нет намеренно: таблицу читают только функции ниже.
revoke all on esla.clinic_invites from public, anon, authenticated;

-- Завести клинику по почте. Учётная запись уже есть (её создали в панели с
-- паролем или человек уже входил через Google) — вход привязывается сразу.
-- Нет — почта ждёт первого входа через Google.
create or replace function esla.create_clinic(p_name text, p_kind text, p_email text)
returns table (clinic_id uuid, clinic_code text)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  mail constant text := lower(trim(p_email));
  staff uuid;
  new_code text;
  attempts int := 0;
begin
  if mail = '' or position('@' in mail) = 0 then
    raise exception 'email_required' using errcode = 'P0001';
  end if;
  select u.id into staff from auth.users u where lower(u.email) = mail;
  if staff is not null and exists (select 1 from esla.org_members m where m.user_id = staff) then
    raise exception 'already_staff' using errcode = 'P0001';
  end if;
  if exists (select 1 from esla.clinic_invites i where i.email = mail) then
    raise exception 'already_invited' using errcode = 'P0001';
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

  if staff is not null then
    insert into esla.org_members (user_id, organization_id) values (staff, clinic_id);
  else
    insert into esla.clinic_invites (email, organization_id) values (mail, clinic_id);
  end if;

  clinic_code := new_code;
  return next;
end;
$$;

-- Ещё один вход для той же клиники — так же: сразу или по первому входу.
create or replace function esla.add_clinic_login(p_clinic uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  mail constant text := lower(trim(p_email));
  staff uuid;
begin
  if mail = '' or position('@' in mail) = 0 then
    raise exception 'email_required' using errcode = 'P0001';
  end if;
  select u.id into staff from auth.users u where lower(u.email) = mail;
  if staff is not null then
    insert into esla.org_members (user_id, organization_id) values (staff, p_clinic);
  else
    insert into esla.clinic_invites (email, organization_id) values (mail, p_clinic);
  end if;
end;
$$;

-- Сайт зовёт это после входа. Привязка — только если этот вход сделан через
-- Google и почта подтверждена: Google ручается, что почта принадлежит
-- вошедшему. Учётной записи с паролем, заведённой кем угодно на чужую
-- почту, приглашение не достаётся.
create or replace function esla.claim_clinic_invite()
returns boolean
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  me uuid := auth.uid();
  mail text;
  clinic uuid;
begin
  if me is null then
    return false;
  end if;
  if exists (select 1 from esla.org_members m where m.user_id = me) then
    return true;
  end if;

  select lower(u.email) into mail
    from auth.users u
   where u.id = me
     and u.email_confirmed_at is not null
     and exists (
       select 1 from auth.identities i
        where i.user_id = me and i.provider = 'google'
     );
  if mail is null then
    return false;
  end if;

  delete from esla.clinic_invites i where i.email = mail
  returning i.organization_id into clinic;
  if clinic is null then
    return false;
  end if;

  insert into esla.org_members (user_id, organization_id) values (me, clinic);
  return true;
end;
$$;

create or replace function public.esla_claim_clinic_invite()
returns boolean
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.claim_clinic_invite(); $$;

-- ─────────────────────────────────────────────────────────────────────────
-- Права
-- ─────────────────────────────────────────────────────────────────────────

revoke execute on function
  esla.my_observers(),
  esla.renew_observer(text, text, text, text, text, text, text),
  esla.create_clinic(text, text, text),
  esla.add_clinic_login(uuid, text),
  esla.claim_clinic_invite()
  from public, anon, authenticated;

grant execute on function
  esla.my_observers(),
  esla.renew_observer(text, text, text, text, text, text, text),
  esla.claim_clinic_invite()
  to authenticated;

revoke execute on function
  public.esla_my_observers(),
  public.esla_renew_observer(text, text, text, text, text, text, text),
  public.esla_claim_clinic_invite()
  from public, anon;
grant execute on function
  public.esla_my_observers(),
  public.esla_renew_observer(text, text, text, text, text, text, text),
  public.esla_claim_clinic_invite()
  to authenticated;

notify pgrst, 'reload schema';
