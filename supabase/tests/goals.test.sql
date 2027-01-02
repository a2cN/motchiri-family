-- がんばる(ADR 0019)の確かめ。
--  1 作成の関数 / 2 記録の点と日付(AC-07・08・10)/ 3 月の目標(AC-10・12)/ 4 月の合計の view / 5 もう一人は読むだけ(AC-04)/ 6 別の世帯(AC-05)/ 7 削除
-- 世帯 A に A1・A2、世帯 B に B1。メールは example.com の架空のもの。最後に rollback。
begin;
select plan(29);

insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'a1@example.com'),
  ('a2000000-0000-4000-8000-000000000002', 'a2@example.com'),
  ('b1000000-0000-4000-8000-000000000003', 'b1@example.com');
insert into public.household (id) values ('aaaaaaaa-0000-4000-8000-00000000000a'), ('bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.member (user_id, household_id) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('a2000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('b1000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-00000000000b');

create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Tokyo')::date $$;
create function pg_temp.this_month() returns date language sql as $$ select date_trunc('month', pg_temp.today())::date $$;

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ---- 1 作成 ----
select lives_ok($$ select public.create_goal_calendar('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000c1', '健康', 150,
  '[{"emoji":"🚶","name":"ウォーキング","points":5},{"emoji":"🍺","name":"飲酒","points":-15}]') $$, 'カレンダーを作る');
select public.create_goal_calendar('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000c1', '健康', 150,
  '[{"emoji":"🚶","name":"ウォーキング","points":5}]');
select results_eq($$ select name, points from public.stamp order by created_at $$, $$ values ('ウォーキング', 5), ('飲酒', -15) $$, '押し直しても2つにならず、ひな形は渡した順');
select results_eq($$ select month, points from public.monthly_target $$, $$ values (pg_temp.this_month(), 150) $$, '今月の目標ができる');
select is((select owner_id from public.goal_calendar), 'a1000000-0000-4000-8000-000000000001'::uuid, '作った人が持ち主');

-- ---- 2 記録 ----
create function pg_temp.press(p_stamp text, p_day date) returns void language sql as $$
  insert into public.stamp_log (household_id, calendar_id, stamp_id, logged_on, points)
  select household_id, calendar_id, id, p_day, 99 from public.stamp where name = p_stamp
$$;
select pg_temp.press('ウォーキング', pg_temp.today());
select is((select points from public.stamp_log), 5, '点は押した時のスタンプの点(端末の値は使わない)');
select throws_ok($$ select pg_temp.press('ウォーキング', pg_temp.today() + 1) $$, '23514', null, '未来の日は記録できない');
update public.stamp set points = 100, name = '散歩' where name = 'ウォーキング';
select is((select points from public.stamp_log), 5, 'スタンプの点を変えても、過去の記録は変わらない');
select throws_ok($$ update public.stamp_log set points = 100 $$, '23514', null, '記録の点は後から変えられない');
select lives_ok($$ update public.stamp_log set memo = '川沿い', deleted_at = now() $$, 'メモと消した印は変えられる');
update public.stamp_log set deleted_at = null;
select throws_ok($$ update public.stamp set points = 101 $$, '23514', null, '点は 100 まで');
select throws_ok($$ update public.stamp set points = -101 $$, '23514', null, '点は −100 まで');
select throws_ok($$ update public.stamp set points = 0 $$, '23514', null, '0 点は不可');

-- ---- 3 月の目標 ----
select lives_ok($$ select public.set_goal_target('a1000000-0000-4000-8000-0000000000c1', 9999) $$, '今月の目標は変えられる');
select is((select points from public.monthly_target), 9999, '今月の行が直る');
select throws_ok($$ select public.set_goal_target('a1000000-0000-4000-8000-0000000000c1', 10000) $$, '23514', null, '目標は 9999 まで');
select throws_ok($$ select public.set_goal_target('a1000000-0000-4000-8000-0000000000c1', 0) $$, '23514', null, '目標は 1 から');
select throws_ok($$ insert into public.monthly_target (household_id, calendar_id, month, points) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000c1', (pg_temp.this_month() - interval '1 month')::date, 1) $$,
  '23514', null, '過去の月の目標は書けない');

reset role;
update public.monthly_target set month = (pg_temp.this_month() - interval '1 month')::date;
set local role authenticated;
select throws_ok($$ update public.monthly_target set month = pg_temp.this_month() $$, '23514', null, '過去の月の行を今月へ動かせない');
reset role;
update public.monthly_target set month = pg_temp.this_month();
set local role authenticated;

-- ---- 4 月の合計 ----
select pg_temp.press('飲酒', pg_temp.today());
select results_eq($$ select month, total, records from public.goal_month_total $$, $$ values (pg_temp.this_month(), -10, 2) $$, '月の合計は加点と減点を合わせた1つ');

-- ---- 5 もう一人は読むだけ ----
reset role;
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.goal_calendar) + (select count(*) from public.stamp) + (select count(*) from public.stamp_log) + (select count(*) from public.monthly_target), 6::bigint, 'もう一人は全部読める');
select throws_ok($$ select pg_temp.press('飲酒', pg_temp.today()) $$, '23503', null, 'もう一人は記録を足せない');
select throws_ok($$ insert into public.stamp (household_id, calendar_id, emoji, name, points) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000c1', '📖', 'x', 1) $$,
  '23503', null, '自分を持ち主にしても、他人のカレンダーには足せない');
select throws_ok($$ insert into public.stamp (household_id, owner_id, calendar_id, emoji, name, points) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-0000000000c1', '📖', 'x', 1) $$,
  '42501', null, '持ち主を偽って足せない');
select throws_ok($$ insert into public.stamp_log (household_id, owner_id, calendar_id, stamp_id, logged_on) select household_id, owner_id, calendar_id, id, pg_temp.today() from public.stamp limit 1 $$,
  '42501', null, '持ち主を偽って記録を足せない');
-- 他人の行の update・delete は、0 行になる
update public.goal_calendar set name = 'x', archived_at = now();
update public.stamp set name = 'x', deleted_at = now();
update public.stamp_log set memo = 'x', deleted_at = now();
update public.monthly_target set points = 1;
delete from public.goal_calendar;
reset role;
select results_eq($$ select c.name, c.archived_at is null, (select count(*) from public.stamp where deleted_at is null and name <> 'x'), (select count(*) from public.stamp_log where deleted_at is null and memo <> 'x'), (select points from public.monthly_target) from public.goal_calendar c $$,
  $$ values ('健康', true, 2::bigint, 2::bigint, 9999) $$, 'もう一人は何も変えられず、消せない');

-- ---- 6 別の世帯 ----
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.goal_calendar) + (select count(*) from public.stamp) + (select count(*) from public.stamp_log) + (select count(*) from public.monthly_target) + (select count(*) from public.goal_month_total), 0::bigint, '別の世帯は読めない');
select throws_ok($$ select public.create_goal_calendar('aaaaaaaa-0000-4000-8000-00000000000a', gen_random_uuid(), 'x', 1, '[]') $$, '42501', null, '別の世帯へは作れない');

-- ---- 7 削除 ----
reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ delete from public.stamp $$, '42501', null, 'スタンプは消した印だけ(本当には消せない)');
delete from public.goal_calendar;
select is((select count(*) from public.stamp) + (select count(*) from public.stamp_log) + (select count(*) from public.monthly_target), 0::bigint, 'カレンダーを消すと中身も消える');

select * from finish();
rollback;
