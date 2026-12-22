-- 更新時刻は、行ごとに必ず進む(20261222120000_monotonic_updated_at.sql)。
-- 同じ取引の中では now() が変わらないので、2回の更新で時刻が進めば、now() だけに頼っていないことが分かる。
-- 時計が戻った場合(前の値が now() より新しい)も、前の値より進む。最後に rollback。
begin;
select plan(3);

insert into public.household (id) values ('c1000000-0000-4000-8000-000000000001');
insert into public.genre (id, household_id, name, sort_order) values ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', '時刻のテスト', 0);

update public.genre set name = '時刻のテスト 1' where id = 'c2000000-0000-4000-8000-000000000001';
create temp table t1 as select updated_at from public.genre where id = 'c2000000-0000-4000-8000-000000000001';
update public.genre set name = '時刻のテスト 2' where id = 'c2000000-0000-4000-8000-000000000001';
select ok(
  (select updated_at from public.genre where id = 'c2000000-0000-4000-8000-000000000001') > (select updated_at from t1),
  '同じ取引の2回目の更新でも、更新時刻が進む'
);

-- 時計が戻った場合: 前の値を未来にしておく(trigger を通さずに入れる)
alter table public.genre disable trigger genre_set_updated_at;
update public.genre set updated_at = now() + interval '10 seconds' where id = 'c2000000-0000-4000-8000-000000000001';
alter table public.genre enable trigger genre_set_updated_at;
update public.genre set name = '時刻のテスト 3' where id = 'c2000000-0000-4000-8000-000000000001';
select ok(
  (select updated_at from public.genre where id = 'c2000000-0000-4000-8000-000000000001') > now() + interval '10 seconds',
  '前の値が now() より新しくても、前の値より進む(時計が戻っても後の変更が勝つ)'
);
select is(
  (select updated_at from public.genre where id = 'c2000000-0000-4000-8000-000000000001'),
  now() + interval '10 seconds' + interval '1 microsecond',
  '進めるのは 1 マイクロ秒だけ'
);

select * from finish();
rollback;
