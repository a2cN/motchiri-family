-- 週次通知の取り消し。失うもの: 宛先(LINE のユーザー ID)と送信ログ。
-- 先に ops/schedule-digest.sql の末尾の手順で cron を止め、Edge Function を消す。
revoke select on table public.chore from service_role;
drop table if exists public.notification_log;
drop table if exists public.notification_targets;
