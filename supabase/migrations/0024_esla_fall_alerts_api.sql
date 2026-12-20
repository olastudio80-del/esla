-- Обёртки в public. Права отзываем именно у anon и authenticated там, где
-- функция серверная: «revoke from public» их не снимает, см. 0006.

create or replace function public.esla_hold_fall_alert(
  p_detected_at timestamptz, p_hold_minutes integer
)
returns timestamptz
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.hold_fall_alert(p_detected_at, p_hold_minutes); $$;

create or replace function public.esla_cancel_fall_alerts()
returns integer
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.cancel_fall_alerts(); $$;

create or replace function public.esla_claim_due_fall_alerts()
returns table (patient_id uuid, patient_name text, detected_at timestamptz)
language sql
security invoker
set search_path = public, pg_temp
as $$ select * from esla.claim_due_fall_alerts(); $$;

grant execute on function public.esla_hold_fall_alert(timestamptz, integer) to authenticated;
grant execute on function public.esla_cancel_fall_alerts() to authenticated;

revoke execute on function public.esla_claim_due_fall_alerts()
  from public, anon, authenticated;
grant execute on function public.esla_claim_due_fall_alerts() to service_role;

-- Тревога о падении — отдельный повод, со своей задержкой между повторами.
alter table esla.notify_sends
  drop constraint if exists telegram_sends_kind_check;
alter table esla.notify_sends
  add constraint telegram_sends_kind_check
  check (kind in ('alarm', 'silence', 'missed', 'fall', 'test'));
