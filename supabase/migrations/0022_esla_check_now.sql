-- «Проверить сейчас»: наблюдатель просит телефон пациента ответить вне очереди.
--
-- Обычная побудка идёт раз в пять минут (0020). Когда близкий не может
-- дозвониться, пять минут — это долго, и главное — он не знает, жив ли сам
-- телефон: на экране стоят прежние цифры, и непонятно, свежие они или нет.
-- Здесь две вещи: запрос на внеочередную побудку и отметка «телефон ответил»,
-- по которой наблюдатель отличает «всё по-прежнему» от «телефон молчит».
--
-- Ничего нового наружу не уходит: телефон по побудке отправляет ровно то же,
-- что и всегда, и только по действующему согласию. Место обновляется, только
-- если человек сам включил передачу места в любом режиме.

create table if not exists esla.check_state (
  patient_id   uuid primary key references esla.profiles(id) on delete cascade,
  -- Когда наблюдатель последний раз просил ответить: по этой отметке запросы
  -- прореживаются, иначе кнопкой можно было бы посадить чужую батарею.
  requested_at timestamptz,
  -- Когда телефон пациента последний раз успешно передал состояние.
  synced_at    timestamptz
);

-- Политик нет намеренно: таблицу читают и пишут только функции ниже.
alter table esla.check_state enable row level security;

-- Запрос наблюдателя. Зовёт только серверная функция (service_role): адреса
-- телефонов наблюдателю в руки не попадают.
create or replace function esla.check_request(p_observer uuid, p_patient uuid, p_min_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  v_tokens text[];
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

  select array_agg(distinct d.token) into v_tokens
    from esla.push_devices d
   where d.user_id = p_patient
     and d.platform = 'android';

  if v_tokens is null then
    return jsonb_build_object('status', 'no-device');
  end if;
  return jsonb_build_object('status', 'ok', 'tokens', to_jsonb(v_tokens));
end;
$$;

revoke execute on function esla.check_request(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function esla.check_request(uuid, uuid, integer) to service_role;

create or replace function public.esla_check_request(p_observer uuid, p_patient uuid, p_min_seconds integer)
returns jsonb
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.check_request(p_observer, p_patient, p_min_seconds); $$;

revoke execute on function public.esla_check_request(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.esla_check_request(uuid, uuid, integer) to service_role;

-- Телефон пациента: «я только что передал состояние».
create or replace function esla.check_synced()
returns void
language sql
security definer
set search_path = esla, pg_temp
as $$
  insert into esla.check_state (patient_id, synced_at)
       select auth.uid(), now()
        where auth.uid() is not null
          and exists (select 1 from esla.profiles p where p.id = auth.uid())
  on conflict (patient_id) do update set synced_at = excluded.synced_at;
$$;

revoke execute on function esla.check_synced() from public, anon;
grant execute on function esla.check_synced() to authenticated;

create or replace function public.esla_check_synced()
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.check_synced(); $$;

revoke execute on function public.esla_check_synced() from public, anon;
grant execute on function public.esla_check_synced() to authenticated;

-- Наблюдатель: когда телефон пациента отвечал в последний раз. Чужому — null,
-- так же как если бы телефон не отвечал никогда.
create or replace function esla.check_status(p_patient uuid)
returns timestamptz
language sql
stable
security definer
set search_path = esla, pg_temp
as $$
  select s.synced_at
    from esla.check_state s
   where s.patient_id = p_patient
     and exists (
           select 1 from esla.links l
            where l.patient_id = p_patient
              and l.relative_id = auth.uid()
              and l.status = 'active'
              and l.observer_kind = 'person'
         );
$$;

revoke execute on function esla.check_status(uuid) from public, anon;
grant execute on function esla.check_status(uuid) to authenticated;

create or replace function public.esla_check_status(p_patient uuid)
returns timestamptz
language sql
stable
security invoker
set search_path = public, pg_temp
as $$ select esla.check_status(p_patient); $$;

revoke execute on function public.esla_check_status(uuid) from public, anon;
grant execute on function public.esla_check_status(uuid) to authenticated;
