-- Владелец узнаётся по сессии, начатой через Google (amr в токене), даже если
-- у той же учётной записи есть и вход паролем: права владельца проверяются
-- при каждом запросе, и сессия, начатая паролем, их не получает. Сотрудникам
-- клиник строгое правило (google_email: без входа паролем) остаётся — их
-- привязка живёт в таблице и действует для любой сессии учётной записи.
create or replace function esla.is_owner()
returns boolean
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select exists (
    select 1
      from auth.users u
      join esla.owners o on o.email = lower(u.email)
     where u.id = auth.uid()
       and u.email_confirmed_at is not null
       and exists (
         select 1 from auth.identities i
          where i.user_id = u.id and i.provider = 'google'
       )
       and exists (
         select 1
           from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
          where a ->> 'method' = 'oauth'
       )
  );
$$;

revoke execute on function esla.is_owner() from public, anon;
grant execute on function esla.is_owner() to authenticated;
