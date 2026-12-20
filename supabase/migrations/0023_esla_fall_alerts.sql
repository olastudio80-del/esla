-- Падение, замеченное Apple Watch.
--
-- ЧТО МЫ ДОБАВЛЯЕМ, А ЧТО УЖЕ ДЕЛАЮТ ЧАСЫ. Apple Watch сами определяют
-- падение и, если человек не отозвался около минуты, вызывают спасателей.
-- Мы это не повторяем. Мы берём уже записанный в «Здоровье» факт падения
-- и доводим его до семьи — чего часы не делают, — и сохраняем в мед книжке.
--
-- ПОЧЕМУ ОТЛОЖЕННАЯ ОТПРАВКА ЖИВЁТ НА СЕРВЕРЕ, А НЕ В ТЕЛЕФОНЕ. Человеку
-- даётся несколько минут сказать «я в порядке»: падение бывает ложным, а
-- зря поднятая тревога у детей обесценивает все следующие. Но отсчитывать
-- эти минуты в приложении нельзя — именно в случае настоящего падения iOS
-- скорее всего выгрузит приложение из памяти, и таймер умрёт вместе с ним.
-- Поэтому телефон сразу говорит серверу «через столько-то сообщи, если я
-- не отменю», и дальше судьба тревоги от телефона не зависит.
--
-- ТОЛЬКО iPhone. В Health Connect типа записи о падении нет, так что на
-- Android эта часть просто не включается.

create table if not exists esla.pending_alerts (
  id           bigserial primary key,
  patient_id   uuid not null references esla.profiles(id) on delete cascade,
  kind         text not null check (kind in ('fall')),
  -- Когда часы зафиксировали падение. По нему же узнаём повтор.
  detected_at  timestamptz not null,
  -- Раньше этого момента близких не беспокоим.
  notify_after timestamptz not null,
  cancelled_at timestamptz,
  sent_at      timestamptz,
  created_at   timestamptz not null default now(),
  -- Одно падение — одна тревога, сколько бы раз телефон о нём ни сообщил:
  -- фоновая доставка HealthKit может разбудить приложение не один раз.
  unique (patient_id, kind, detected_at)
);

create index if not exists pending_alerts_due_idx
  on esla.pending_alerts (notify_after)
  where cancelled_at is null and sent_at is null;

alter table esla.pending_alerts enable row level security;

drop policy if exists pending_alerts_own on esla.pending_alerts;
create policy pending_alerts_own on esla.pending_alerts
  for all using (patient_id = auth.uid()) with check (patient_id = auth.uid());

grant select, insert, update on esla.pending_alerts to authenticated;
grant usage, select on sequence esla.pending_alerts_id_seq to authenticated;

create or replace view public.esla_pending_alerts with (security_invoker = true) as
  select id, patient_id, kind, detected_at, notify_after, cancelled_at, sent_at, created_at
    from esla.pending_alerts;

grant select, insert, update on public.esla_pending_alerts to authenticated;

create or replace function esla.hold_fall_alert(
  p_detected_at timestamptz,
  p_hold_minutes integer
)
returns timestamptz
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  due timestamptz;
begin
  insert into esla.pending_alerts (patient_id, kind, detected_at, notify_after)
  values (
    auth.uid(),
    'fall',
    p_detected_at,
    now() + make_interval(mins => greatest(p_hold_minutes, 0))
  )
  -- Повторное сообщение о том же падении не продлевает отсрочку: иначе
  -- телефон, который будят снова и снова, откладывал бы тревогу вечно.
  on conflict (patient_id, kind, detected_at) do nothing
  returning notify_after into due;

  if due is null then
    select a.notify_after into due
      from esla.pending_alerts a
     where a.patient_id = auth.uid()
       and a.kind = 'fall'
       and a.detected_at = p_detected_at;
  end if;

  return due;
end;
$$;

-- «Я в порядке». Снимает все неотправленные тревоги о падении.
create or replace function esla.cancel_fall_alerts()
returns integer
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  stopped integer;
begin
  update esla.pending_alerts
     set cancelled_at = now()
   where patient_id = auth.uid()
     and kind = 'fall'
     and cancelled_at is null
     and sent_at is null;
  get diagnostics stopped = row_count;
  return stopped;
end;
$$;

-- Отмечаем отправленными сразу при выдаче: иначе два одновременных обхода
-- сообщили бы семье об одном падении дважды.
create or replace function esla.claim_due_fall_alerts()
returns table (patient_id uuid, patient_name text, detected_at timestamptz)
language sql
security definer
set search_path = esla, pg_temp
as $$
  with due as (
    update esla.pending_alerts a
       set sent_at = now()
     where a.id in (
       select b.id from esla.pending_alerts b
        where b.kind = 'fall'
          and b.cancelled_at is null
          and b.sent_at is null
          and b.notify_after <= now()
        for update skip locked
     )
    returning a.patient_id, a.detected_at
  )
  select d.patient_id, p.display_name, d.detected_at
    from due d join esla.profiles p on p.id = d.patient_id;
$$;

revoke execute on function esla.hold_fall_alert(timestamptz, integer) from public;
revoke execute on function esla.cancel_fall_alerts() from public;
revoke execute on function esla.claim_due_fall_alerts() from public;
grant execute on function esla.hold_fall_alert(timestamptz, integer) to authenticated;
grant execute on function esla.cancel_fall_alerts() to authenticated;
grant execute on function esla.claim_due_fall_alerts() to service_role;
