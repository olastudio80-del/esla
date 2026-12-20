-- esla: страница владельца на сайте — заводить клиники без SQL.
--
-- До этого клинику заводили командой в базе (esla.create_clinic). Теперь то
-- же делает страница «Клиники» на сайте клиник: название и почта — и клиника
-- есть. Видит эту страницу только владелец.
--
-- КОМУ МОЖНО ВЕРИТЬ. В проекте открыта регистрация почтой и паролем, и почта
-- при этом не подтверждается письмом: любой может завести учётную запись на
-- чужую почту. Поэтому и владелец, и сотрудник клиники, привязанный с этой
-- страницы, узнаются только по входу через Google — за почту там ручается
-- Google. Три условия, все сразу:
--   • эта сессия начата входом через Google (amr в токене), а не паролем;
--   • у учётной записи есть вход Google;
--   • у неё НЕТ входа паролем: запись, заведённую кем-то заранее на чужую
--     почту, Supabase склеил бы с настоящим Google-входом хозяина почты, и
--     заводивший вошёл бы в неё своим паролем.
-- То же правило теперь у приглашения клиники (claim_clinic_invite).
--
-- Старый путь через SQL (esla.create_clinic / add_clinic_login) остаётся для
-- учётных записей с паролем, которые владелец сам создал в панели Supabase.

-- ─────────────────────────────────────────────────────────────────────────
-- Владельцы
-- ─────────────────────────────────────────────────────────────────────────

-- Почты владельцев. Строки добавляются только через SQL: страница сама себе
-- владельцев не назначает.
create table esla.owners (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

alter table esla.owners enable row level security;
-- Политик нет намеренно: таблицу читает только esla.is_owner().
revoke all on esla.owners from public, anon, authenticated;

-- Почта вошедшего, если этому входу можно верить (см. шапку). Иначе null.
create or replace function esla.google_email()
returns text
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select lower(u.email)
    from auth.users u
   where u.id = auth.uid()
     and u.email is not null
     and u.email_confirmed_at is not null
     and exists (
       select 1 from auth.identities i
        where i.user_id = u.id and i.provider = 'google'
     )
     and not exists (
       select 1 from auth.identities i
        where i.user_id = u.id and i.provider = 'email'
     )
     and exists (
       select 1
         from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
        where a ->> 'method' = 'oauth'
     );
$$;

create or replace function esla.is_owner()
returns boolean
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select exists (select 1 from esla.owners o where o.email = esla.google_email());
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Функции страницы
-- ─────────────────────────────────────────────────────────────────────────

-- Все клиники: код, входы и сколько пациентов. Самих пациентов владелец
-- здесь не видит — только числа.
create or replace function esla.admin_clinics()
returns table (
  clinic_id  uuid,
  name       text,
  kind       text,
  code       text,
  created_at timestamptz,
  logins     text[],
  waiting    text[],
  patients   integer,
  pending    integer
)
language plpgsql
stable
security definer
set search_path = esla, pg_temp
as $$
begin
  if not esla.is_owner() then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  return query
  select o.id, o.name, o.kind, o.join_code, o.created_at,
         coalesce((select array_agg(lower(u.email) order by lower(u.email))
                     from esla.org_members m
                     join auth.users u on u.id = m.user_id
                    where m.organization_id = o.id), '{}'),
         coalesce((select array_agg(i.email order by i.email)
                     from esla.clinic_invites i
                    where i.organization_id = o.id), '{}'),
         (select count(*)::integer from esla.links l
           where l.organization_id = o.id and l.status = 'active'),
         (select count(*)::integer from esla.links l
           where l.organization_id = o.id and l.status = 'pending')
    from esla.organizations o
   order by o.created_at desc;
end;
$$;

-- Привязать почту к клинике. Учётная запись, которой можно верить (только
-- Google, без пароля), привязывается сразу; иначе почта ждёт первого входа
-- через Google. Запись с паролем отсюда не привязывается никогда.
create or replace function esla.admin_attach(p_clinic uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  mail constant text := lower(trim(coalesce(p_email, '')));
  staff uuid;
begin
  if mail = '' or position('@' in mail) = 0 or position(' ' in mail) > 0 then
    raise exception 'email_required' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from esla.org_members m
      join auth.users u on u.id = m.user_id
     where lower(u.email) = mail
  ) then
    raise exception 'already_staff' using errcode = 'P0001';
  end if;
  if exists (select 1 from esla.clinic_invites i where i.email = mail) then
    raise exception 'already_invited' using errcode = 'P0001';
  end if;

  select u.id into staff
    from auth.users u
   where lower(u.email) = mail
     and u.email_confirmed_at is not null
     and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
     and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

  if staff is not null then
    insert into esla.org_members (user_id, organization_id) values (staff, p_clinic);
  else
    insert into esla.clinic_invites (email, organization_id) values (mail, p_clinic);
  end if;
end;
$$;

create or replace function esla.admin_create_clinic(p_name text, p_kind text, p_email text)
returns table (clinic_id uuid, clinic_code text)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  title constant text := trim(coalesce(p_name, ''));
  new_code text;
  attempts int := 0;
begin
  if not esla.is_owner() then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if title = '' then
    raise exception 'name_required' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('private', 'state') then
    raise exception 'kind_required' using errcode = 'P0001';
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
  values (title, p_kind, new_code)
  returning id into clinic_id;

  -- Почта не подошла — исключение откатит и саму клинику: клиника без
  -- единого входа никому не нужна.
  perform esla.admin_attach(clinic_id, p_email);

  clinic_code := new_code;
  return next;
end;
$$;

create or replace function esla.admin_add_login(p_clinic uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  if not esla.is_owner() then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not exists (select 1 from esla.organizations o where o.id = p_clinic) then
    raise exception 'clinic_not_found' using errcode = 'P0001';
  end if;
  perform esla.admin_attach(p_clinic, p_email);
end;
$$;

-- Убрать вход у клиники: сотрудник ушёл или почту ввели с ошибкой. Сама
-- учётная запись остаётся — пропадает только доступ к пациентам клиники.
create or replace function esla.admin_remove_login(p_clinic uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  mail constant text := lower(trim(coalesce(p_email, '')));
begin
  if not esla.is_owner() then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  delete from esla.clinic_invites i
   where i.organization_id = p_clinic and i.email = mail;
  delete from esla.org_members m
   using auth.users u
   where u.id = m.user_id
     and m.organization_id = p_clinic
     and lower(u.email) = mail;
end;
$$;

-- Приглашение достаётся только входу, которому можно верить (см. шапку):
-- раньше хватало входа Google у учётной записи, и запись, заранее заведённая
-- чужим паролем на почту клиники, после склейки получала клинику тоже.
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

  mail := esla.google_email();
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

-- ─────────────────────────────────────────────────────────────────────────
-- Обёртки для сайта
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.esla_is_owner()
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select esla.is_owner(); $$;

create or replace function public.esla_admin_clinics()
returns table (
  clinic_id  uuid,
  name       text,
  kind       text,
  code       text,
  created_at timestamptz,
  logins     text[],
  waiting    text[],
  patients   integer,
  pending    integer
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select * from esla.admin_clinics(); $$;

create or replace function public.esla_admin_create_clinic(p_name text, p_kind text, p_email text)
returns table (clinic_id uuid, clinic_code text)
language sql
security invoker
set search_path = public, pg_temp
as $$ select * from esla.admin_create_clinic(p_name, p_kind, p_email); $$;

create or replace function public.esla_admin_add_login(p_clinic uuid, p_email text)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.admin_add_login(p_clinic, p_email); $$;

create or replace function public.esla_admin_remove_login(p_clinic uuid, p_email text)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.admin_remove_login(p_clinic, p_email); $$;

-- ─────────────────────────────────────────────────────────────────────────
-- Права
-- ─────────────────────────────────────────────────────────────────────────

revoke execute on function
  esla.google_email(),
  esla.is_owner(),
  esla.admin_clinics(),
  esla.admin_attach(uuid, text),
  esla.admin_create_clinic(text, text, text),
  esla.admin_add_login(uuid, text),
  esla.admin_remove_login(uuid, text),
  esla.claim_clinic_invite()
  from public, anon, authenticated;

-- admin_attach и google_email наружу не выдаются: их зовут только функции
-- выше, от имени владельца схемы.
grant execute on function
  esla.is_owner(),
  esla.admin_clinics(),
  esla.admin_create_clinic(text, text, text),
  esla.admin_add_login(uuid, text),
  esla.admin_remove_login(uuid, text),
  esla.claim_clinic_invite()
  to authenticated;

revoke execute on function
  public.esla_is_owner(),
  public.esla_admin_clinics(),
  public.esla_admin_create_clinic(text, text, text),
  public.esla_admin_add_login(uuid, text),
  public.esla_admin_remove_login(uuid, text)
  from public, anon;

grant execute on function
  public.esla_is_owner(),
  public.esla_admin_clinics(),
  public.esla_admin_create_clinic(text, text, text),
  public.esla_admin_add_login(uuid, text),
  public.esla_admin_remove_login(uuid, text)
  to authenticated;
