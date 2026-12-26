-- やること管理(chore・chore_log・note)の確かめ: 世帯の分離、世帯をまたぐ参照、制約、更新時刻、変更の知らせ、cascade。
-- 世帯 A に A1、世帯 B に B1。メールは example.com の架空のもの。
begin;
select plan(32);

create function pg_temp.affected_rows(statement text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end
$$;

insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'a1@example.com'),
  ('b1000000-0000-4000-8000-000000000003', 'b1@example.com');
insert into public.household (id) values
  ('aaaaaaaa-0000-4000-8000-00000000000a'),
  ('bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.member (user_id, household_id) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('b1000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-00000000000b');

insert into public.chore (id, household_id, name) values
  ('a1111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a', 'テストA'),
  ('b1111111-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-00000000000b', 'テストB');
insert into public.chore_log (id, household_id, chore_id, done_on) values
  ('a2222222-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-00000000000a', 'a1111111-0000-4000-8000-000000000001', '2026-12-01'),
  ('b2222222-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-00000000000b', 'b1111111-0000-4000-8000-000000000001', '2026-12-01');
insert into public.note (id, household_id, title) values
  ('a3333333-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-00000000000a', '覚書A'),
  ('b3333333-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-00000000000b', '覚書B');

-- ---- 変更の知らせ ----
select is(
  (select count(*) from realtime.messages where topic = 'household:aaaaaaaa-0000-4000-8000-00000000000a' and payload ->> 'table' in ('chore', 'chore_log', 'note')),
  3::bigint, '知らせ: A の3つの insert が、A の topic に1つずつ出る');
select is(
  (select count(*) from realtime.messages where topic = 'household:bbbbbbbb-0000-4000-8000-00000000000b' and payload ->> 'table' in ('chore', 'chore_log', 'note')),
  3::bigint, '知らせ: B の分は B の topic だけに出る');

-- ---- anon ----
set local role anon;
select throws_ok($$ select * from public.chore $$, '42501', null, 'anon: chore を読めない');
select throws_ok($$ select * from public.chore_log $$, '42501', null, 'anon: chore_log を読めない');
select throws_ok($$ select * from public.note $$, '42501', null, 'anon: note を読めない');

-- ---- A1 ----
reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select results_eq($$ select name from public.chore $$, $$ values ('テストA') $$, 'A1: chore は自分の世帯だけ見える');
select is((select count(*) from public.chore_log), 1::bigint, 'A1: chore_log は自分の世帯だけ見える');
select results_eq($$ select title from public.note $$, $$ values ('覚書A') $$, 'A1: note は自分の世帯だけ見える');
select throws_ok($$ insert into public.chore (household_id, name) values ('bbbbbbbb-0000-4000-8000-00000000000b', 'x') $$, '42501', null, 'A1: 世帯 B に chore を足せない');
select throws_ok($$ insert into public.chore_log (household_id, chore_id, done_on) values ('bbbbbbbb-0000-4000-8000-00000000000b', 'b1111111-0000-4000-8000-000000000001', '2026-12-02') $$, '42501', null, 'A1: 世帯 B に chore_log を足せない');
select throws_ok($$ insert into public.note (household_id, title) values ('bbbbbbbb-0000-4000-8000-00000000000b', 'x') $$, '42501', null, 'A1: 世帯 B に note を足せない');
select is(pg_temp.affected_rows($$ update public.chore set name = 'x' where id = 'b1111111-0000-4000-8000-000000000001' $$), 0::bigint, 'A1: 世帯 B の chore を変えられない');
select is(pg_temp.affected_rows($$ update public.chore_log set done_on = '2026-01-01' where id = 'b2222222-0000-4000-8000-000000000002' $$), 0::bigint, 'A1: 世帯 B の chore_log を変えられない');
select is(pg_temp.affected_rows($$ update public.note set title = 'x' where id = 'b3333333-0000-4000-8000-000000000003' $$), 0::bigint, 'A1: 世帯 B の note を変えられない');
select is(pg_temp.affected_rows($$ delete from public.chore where id = 'b1111111-0000-4000-8000-000000000001' $$), 0::bigint, 'A1: 世帯 B の chore を消せない');
select is(pg_temp.affected_rows($$ delete from public.chore_log where id = 'b2222222-0000-4000-8000-000000000002' $$), 0::bigint, 'A1: 世帯 B の chore_log を消せない');
select is(pg_temp.affected_rows($$ delete from public.note where id = 'b3333333-0000-4000-8000-000000000003' $$), 0::bigint, 'A1: 世帯 B の note を消せない');
select throws_ok($$ update public.chore set household_id = 'bbbbbbbb-0000-4000-8000-00000000000b' where id = 'a1111111-0000-4000-8000-000000000001' $$, '42501', null, 'A1: chore を世帯 B に移せない');
select throws_ok($$ insert into public.chore_log (household_id, chore_id, done_on) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'b1111111-0000-4000-8000-000000000001', '2026-12-02') $$, '23503', null, 'A1: 自分の世帯の記録から、世帯 B のやることを指せない');

-- ---- 制約 ----
select throws_ok($$ insert into public.chore (household_id, name) values ('aaaaaaaa-0000-4000-8000-00000000000a', '') $$, '23514', null, '名前は空にできない');
select throws_ok($$ insert into public.chore (household_id, name) values ('aaaaaaaa-0000-4000-8000-00000000000a', ' 前の空白') $$, '23514', null, '名前の前後に空白を残せない');
select throws_ok($$ insert into public.chore (household_id, name, interval_count) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'x', 3) $$, '23514', null, '間隔は、数だけでは入れられない');
select throws_ok($$ insert into public.chore (household_id, name, interval_unit) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'x', 'day') $$, '23514', null, '間隔は、単位だけでは入れられない');
select throws_ok($$ insert into public.chore (household_id, name, interval_count, interval_unit) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'x', 0, 'day') $$, '23514', null, '間隔は 1 以上');
select throws_ok($$ insert into public.chore (household_id, name, interval_count, interval_unit) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'x', 1, 'hour') $$, '23514', null, '間隔の単位は、日・週・月・年だけ');
select lives_ok($$ insert into public.chore (household_id, name, due_on, interval_count, interval_unit) values ('aaaaaaaa-0000-4000-8000-00000000000a', '3か月ごと', '2027-03-26', 3, 'month') $$, '期限と間隔を入れられる');
select throws_ok($$ insert into public.note (household_id, title) values ('aaaaaaaa-0000-4000-8000-00000000000a', '') $$, '23514', null, '覚書の題名は空にできない');
select throws_ok($$ update public.note set body = repeat('あ', 10001) $$, '23514', null, '覚書の本文は 1 万字まで');

-- ---- アーカイブ・更新時刻・cascade ----
select is(pg_temp.affected_rows($$ update public.note set archived_at = now() where id = 'a3333333-0000-4000-8000-000000000003' $$), 1::bigint, 'A1: 覚書をアーカイブできる');
select ok((select updated_at > created_at from public.note where id = 'a3333333-0000-4000-8000-000000000003'), '更新時刻が進む');
select is(pg_temp.affected_rows($$ delete from public.chore where id = 'a1111111-0000-4000-8000-000000000001' $$), 1::bigint, 'A1: やることを消せる');
select is((select count(*) from public.chore_log), 0::bigint, 'やることを消すと、実施記録も消える');

reset role;
select * from finish();
rollback;
