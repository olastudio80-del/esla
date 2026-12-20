-- Дневной лимит разговоров с ИИ-помощником.
--
-- Ключ Anthropic один на всех и платный. Функция esla-assistant пускает
-- только вошедших пользователей приложения, но и вошедший может слать
-- запросы без конца — по ошибке или нарочно. Здесь считается, сколько
-- реплик человек отправил за сутки; сверх лимита функция отвечает отказом,
-- и приложение переходит на вопросы с кнопками.
--
-- Хранится только счётчик: ни слов разговора, ни ответов модели в базе нет.

create table if not exists esla.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  primary key (user_id, day)
);

-- Политик нет намеренно: таблицу читает и пишет только функция ниже.
alter table esla.ai_usage enable row level security;

-- Засчитать одну реплику. false — дневной лимит исчерпан.
create or replace function esla.ai_claim(p_user uuid, p_daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = esla, pg_temp
as $$
declare
  today date := (now() at time zone 'Asia/Tashkent')::date;
  used integer;
begin
  insert into esla.ai_usage (user_id, day, calls)
       values (p_user, today, 1)
  on conflict (user_id, day) do update
          set calls = esla.ai_usage.calls + 1
        where esla.ai_usage.calls < p_daily_limit
    returning calls into used;
  return used is not null;
end;
$$;

revoke execute on function esla.ai_claim(uuid, integer) from public, anon, authenticated;
grant execute on function esla.ai_claim(uuid, integer) to service_role;

create or replace function public.esla_ai_claim(p_user uuid, p_daily_limit integer)
returns boolean
language sql
security invoker
set search_path = public, pg_temp
as $$ select esla.ai_claim(p_user, p_daily_limit); $$;

revoke execute on function public.esla_ai_claim(uuid, integer) from public, anon, authenticated;
grant execute on function public.esla_ai_claim(uuid, integer) to service_role;
