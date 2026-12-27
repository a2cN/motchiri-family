-- 週次通知の定期実行(ADR 0003)。SQL Editor で人間が実行する。ローカルの migration には入れない。
-- '<...>' は SQL Editor の中でだけ書き換える(リポジトリ・チャットに書かない。SQL Editor に保存しない)。
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<https://プロジェクトのID.supabase.co>', 'project_url');
select vault.create_secret('<DIGEST_CRON_SECRET と同じ値>', 'digest_cron_secret');

-- cron は UTC。金 23:00 = 土 8:00 JST。1時間後にもう一度(成功した宛先には送らない)。
select cron.schedule(name, spec, $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/weekly-digest',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-digest-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'digest_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$job$)
from (values ('weekly-digest', '0 23 * * 5'), ('weekly-digest-retry', '0 0 * * 6')) as t(name, spec);

-- 止めるとき:
--   select cron.unschedule('weekly-digest'); select cron.unschedule('weekly-digest-retry');
--   delete from vault.secrets where name in ('project_url', 'digest_cron_secret');
