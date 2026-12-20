-- Отдельное расписание для падений: раз в пять минут.
--
-- Общий обход ходит раз в час, и для молчащего телефона или пропущенной
-- таблетки этого довольно. Для падения — нет: человек лежит, и час
-- ожидания обессмысливает всю затею. Пять минут выбраны как цена ошибки:
-- столько же длится отсрочка, за которую человек успевает сказать
-- «я в порядке», так что лишнего ожидания это почти не добавляет.

select cron.unschedule('esla-fall-sweep')
 where exists (select 1 from cron.job where jobname = 'esla-fall-sweep');

select cron.schedule(
  'esla-fall-sweep',
  '*/5 * * * *',
  $$
    select net.http_post(
      url := 'https://rjakxtcpumdqjqzufskh.supabase.co/functions/v1/notify-relatives/falls',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    );
  $$
);
