-- Тихий push «проснись» телефону пациента.
--
-- Наблюдатель видел состояние человека только на момент, когда тот сам
-- открывал приложение: телефон без экрана ничего не передавал чаще, чем раз
-- в 15 минут — так Android ограничивает фоновые задачи, а на телефонах с
-- жёсткой экономией батареи они не идут вовсе. Тихий push с высоким
-- приоритетом будит приложение сам: оно переводит просроченные приёмы в
-- «пропущено» и отправляет свежее состояние.
--
-- Кого будим: только тех, у кого есть действующий наблюдатель. Телефону,
-- на который никто не смотрит, передавать некому, и будить его незачем.

-- Когда будили в последний раз. Одна строка на всю базу: точка входа в
-- функцию открыта (как и у обхода молчащих), и без этой отметки посторонний
-- вызов мог бы будить телефоны хоть каждую секунду и сажать батареи.
create table if not exists esla.wake_state (
  id boolean primary key default true check (id),
  last_at timestamptz not null default 'epoch'
);

insert into esla.wake_state (id) values (true) on conflict (id) do nothing;

-- Политик нет намеренно: таблицу читает и пишет только функция ниже.
alter table esla.wake_state enable row level security;

-- Адреса телефонов, которые пора разбудить. Пусто, если с прошлого раза
-- прошло меньше p_min_seconds: отметка и выдача — одним действием, чтобы
-- два одновременных вызова не разбудили всех дважды.
create or replace function esla.patient_wake_tokens(p_min_seconds integer)
returns table (device_token text)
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
    select distinct d.token
      from esla.push_devices d
     where d.platform = 'android'
       and exists (
             select 1
               from esla.links l
              where l.patient_id = d.user_id
                and l.status = 'active'
           );
end;
$$;

revoke execute on function esla.patient_wake_tokens(integer) from public, anon, authenticated;
grant execute on function esla.patient_wake_tokens(integer) to service_role;

create or replace function public.esla_patient_wake_tokens(p_min_seconds integer)
returns table (device_token text)
language sql
security invoker
set search_path = public, pg_temp
as $$ select * from esla.patient_wake_tokens(p_min_seconds); $$;

revoke execute on function public.esla_patient_wake_tokens(integer) from public, anon, authenticated;
grant execute on function public.esla_patient_wake_tokens(integer) to service_role;

-- Расписание: каждые пять минут. Пересоздаём на случай повторного применения.
select cron.unschedule('esla-wake')
 where exists (select 1 from cron.job where jobname = 'esla-wake');

select cron.schedule(
  'esla-wake',
  '*/5 * * * *',
  $$
    select net.http_post(
      url := 'https://rjakxtcpumdqjqzufskh.supabase.co/functions/v1/esla-wake',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    );
  $$
);
