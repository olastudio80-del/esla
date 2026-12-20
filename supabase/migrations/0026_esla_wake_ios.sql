-- Побудка и «проверить сейчас» — и для iPhone.
--
-- До сих пор адреса для тихого push отдавались только с platform = 'android':
-- iPhone отдаёт токен APNs, а сервер умел слать только через FCM. Теперь
-- esla-wake шлёт на iPhone через APNs (supabase/functions/_shared/apns.ts),
-- и функции отдают оба вида адресов, с пометкой платформы.
--
-- ПОРЯДОК. Сначала развернуть новые функции esla-wake и notify-relatives,
-- потом применять эту миграцию. Старая esla-wake отправила бы токены iPhone
-- в FCM, получила бы «нет такого» и удалила бы их из базы.

drop function if exists public.esla_patient_wake_tokens(integer);
drop function if exists esla.patient_wake_tokens(integer);

create function esla.patient_wake_tokens(p_min_seconds integer)
returns table (device_token text, device_platform text)
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
begin
  update esla.wake_state
     set last_at = now()
   where id
     and last_at < now() - make_interval(secs => greatest(p_min_seconds, 60));
  if not found then
    return;
  end if;

  return query
    select distinct d.token, d.platform
      from esla.push_devices d
     where exists (
             select 1
               from esla.links l
              where l.patient_id = d.user_id
                and l.status = 'active'
           );
end;
$$;

revoke execute on function esla.patient_wake_tokens(integer) from public, anon, authenticated;
grant execute on function esla.patient_wake_tokens(integer) to service_role;

create function public.esla_patient_wake_tokens(p_min_seconds integer)
returns table (device_token text, device_platform text)
language sql
security invoker
set search_path = public, pg_temp
as $$ select * from esla.patient_wake_tokens(p_min_seconds); $$;

revoke execute on function public.esla_patient_wake_tokens(integer) from public, anon, authenticated;
grant execute on function public.esla_patient_wake_tokens(integer) to service_role;

-- «Проверить сейчас»: tokens — Android, как раньше; ios_tokens — iPhone.
create or replace function esla.check_request(p_observer uuid, p_patient uuid, p_min_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  v_android text[];
  v_ios text[];
begin
  -- Просить может только тот, кому пациент разрешил смотреть.
  if not exists (
    select 1 from esla.links l
     where l.patient_id = p_patient
       and l.relative_id = p_observer
       and l.status = 'active'
       and l.observer_kind = 'person'
  ) then
    return jsonb_build_object('status', 'not-allowed');
  end if;

  insert into esla.check_state (patient_id, requested_at)
       values (p_patient, now())
  on conflict (patient_id) do update
     set requested_at = excluded.requested_at
   where esla.check_state.requested_at is null
      or esla.check_state.requested_at < now() - make_interval(secs => greatest(p_min_seconds, 10));
  if not found then
    -- Недавно уже просили: телефон и так в пути, второй раз не будим.
    return jsonb_build_object('status', 'throttled');
  end if;

  select array_agg(distinct d.token) filter (where d.platform = 'android'),
         array_agg(distinct d.token) filter (where d.platform = 'ios')
    into v_android, v_ios
    from esla.push_devices d
   where d.user_id = p_patient;

  if v_android is null and v_ios is null then
    return jsonb_build_object('status', 'no-device');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'tokens', to_jsonb(coalesce(v_android, '{}'::text[])),
    'ios_tokens', to_jsonb(coalesce(v_ios, '{}'::text[]))
  );
end;
$$;
