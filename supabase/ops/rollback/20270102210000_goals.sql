-- 20270102210000_goals.sql の取り消し。画面も、この migration より前の版に戻すこと。
-- 失うもの: がんばるのカレンダー・スタンプ・記録・目標のすべて。ほかのモジュールには触れない。
drop function if exists public.create_goal_calendar(uuid, uuid, text, integer, jsonb);
drop function if exists public.set_goal_target(uuid, integer);
drop view if exists public.goal_month_total;
drop table if exists public.stamp_log, public.monthly_target, public.stamp, public.goal_calendar;
drop function if exists private.stamp_log_guard();
drop function if exists private.monthly_target_guard();
