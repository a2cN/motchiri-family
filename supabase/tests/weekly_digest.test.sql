-- 週次通知: 宛先はクライアントから読めない。送信ログは自分の世帯だけ読めて、書けない。
begin;
select plan(8);

insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000d1'), ('00000000-0000-4000-8000-0000000000d2');
insert into public.household (id) values ('00000000-0000-4000-8000-0000000000e1'), ('00000000-0000-4000-8000-0000000000e2');
insert into public.member (user_id, household_id) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000e2');
insert into public.notification_log (household_id, user_id, sent_for, ok, message) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', '2026-12-26', false, 'a'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d2', '2026-12-26', false, 'b');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;

select results_eq($$ select message from public.notification_log $$, $$ values ('a') $$, '送信ログは自分の世帯の行だけ読める');
select throws_ok($$ select * from public.notification_targets $$, '42501', null, '宛先は読めない');
select throws_ok(
  $$ insert into public.notification_log (household_id, user_id, sent_for, ok, message)
     values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', '2026-12-26', true, 'x') $$,
  '42501', null, '送信ログは書けない');
select throws_ok($$ delete from public.notification_log $$, '42501', null, '送信ログは消せない');

reset role;
set local role service_role;
select lives_ok($$ select user_id, household_id, line_user_id from public.notification_targets $$, 'Edge Function は宛先を読める');
select lives_ok($$ select name, due_on from public.chore $$, 'Edge Function はやることを読める');
select lives_ok(
  $$ insert into public.notification_log (household_id, user_id, sent_for, ok, message)
     values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', '2026-12-26', true, 'a') $$,
  'Edge Function は送信ログを書ける');
reset role;
select ok(not has_table_privilege('anon', 'public.notification_log', 'select'), 'anon は送信ログを読めない');

select * from finish();
rollback;
