-- esla: сотрудник клиники, привязанный по Google, узнаётся по сессии.
--
-- В 0017 привязка с сайта доставалась только учётной записи без входа
-- паролем. На деле это не пустило самого владельца: у его почт в этом
-- проекте давно есть записи с паролем. Правило меняется на то же, что у
-- владельца (0018): важна не «чистота» записи, а то, как начата сессия.
--
-- У привязки появляется отметка via_google. Такая привязка действует только
-- в сессии, начатой входом через Google (amr в токене). Тот, кто знает пароль
-- от этой же записи, входит паролем — и клиники не видит. Привязки, сделанные
-- через SQL для записей с паролем (via_google = false), работают как раньше.
--
-- Чтобы не переписывать функции клиники, таблица переименована, а под прежним
-- именем стоит представление, которое показывает только действующие в этой
-- сессии привязки: clinic_info и clinic_patients читают его как раньше.

alter table esla.org_members rename to org_staff;
alter table esla.org_staff add column via_google boolean not null default false;

-- Эта сессия начата входом через Google.
create or replace function esla.oauth_session()
returns boolean
language sql
stable
set search_path = esla, pg_temp
as $$
  select exists (
    select 1
      from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
     where a ->> 'method' = 'oauth'
  );
$$;

create view esla.org_members as
  select s.user_id, s.organization_id, s.created_at
    from esla.org_staff s
   where not s.via_google or esla.oauth_session();

revoke all on esla.org_members from public, anon, authenticated;
revoke all on esla.org_staff from public, anon, authenticated;

-- Привязать почту к клинике с сайта. Есть учётная запись с входом Google —
-- привязывается сразу; нет — почта ждёт первого входа через Google.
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
    select 1 from esla.org_staff m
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
     and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google');

  if staff is not null then
    insert into esla.org_staff (user_id, organization_id, via_google) values (staff, p_clinic, true);
  else
    insert into esla.clinic_invites (email, organization_id) values (mail, p_clinic);
  end if;
end;
$$;

-- Приглашение достаётся сессии, начатой через Google, у записи с входом
-- Google и подтверждённой почтой.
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
  if not esla.oauth_session() then
    return false;
  end if;
  if exists (select 1 from esla.org_staff m where m.user_id = me) then
    return true;
  end if;

  select lower(u.email) into mail
    from auth.users u
   where u.id = me
     and u.email_confirmed_at is not null
     and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google');
  if mail is null then
    return false;
  end if;

  delete from esla.clinic_invites i where i.email = mail
  returning i.organization_id into clinic;
  if clinic is null then
    return false;
  end if;

  insert into esla.org_staff (user_id, organization_id, via_google) values (me, clinic, true);
  return true;
end;
$$;

-- Список клиник и снятие входа работают с настоящей таблицей: владелец
-- должен видеть и убирать любую привязку.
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
                     from esla.org_staff m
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
  delete from esla.org_staff m
   using auth.users u
   where u.id = m.user_id
     and m.organization_id = p_clinic
     and lower(u.email) = mail;
end;
$$;

revoke execute on function esla.oauth_session() from public, anon;
grant execute on function esla.oauth_session() to authenticated;
