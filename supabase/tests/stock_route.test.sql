-- 買い物リストの売り場順(stock-route)の確かめ。
--  1 ジャンルの並びと「日用品」の場所 / 2 タブが1つも無い状態と、更新前の版の端末 / 3 品物だけの登録 / 4 分離
-- 世帯 A に A1、世帯 B に B1。メールは example.com の架空のもの。最後に rollback。
begin;
select plan(16);

create function pg_temp.affected_rows(statement text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end
$$;
grant execute on function pg_temp.affected_rows(text) to public;

insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'a1@example.com'),
  ('b1000000-0000-4000-8000-000000000003', 'b1@example.com');
insert into public.household (id) values ('aaaaaaaa-0000-4000-8000-00000000000a'), ('bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.member (user_id, household_id) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('b1000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-00000000000b');

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ---- 1 ジャンルの並び ----
select is(
  (select string_agg(name, ' ' order by sort_order) from public.genre),
  '野菜・果物 魚 肉 調味料 卵・乳製品 お菓子 冷凍食品 主食(米・パン・麺) 飲み物 日用品 その他', '新しい世帯: 最初の並び'
);
select results_eq($$ select name from public.genre where is_supply $$, $$ values ('日用品') $$, '「日用品」の場所の行が1つある');
select lives_ok($$ update public.genre set sort_order = 1.5 where is_supply $$, '並び: 間の値が入る(「日用品」も動かせる)');
select is((select name from public.genre order by sort_order offset 1 limit 1), '日用品', '並び: 動かした所に並ぶ');
select throws_ok(
  $$ insert into public.genre (household_id, name, sort_order, is_supply) values ('aaaaaaaa-0000-4000-8000-00000000000a', '日用品2', 99, true) $$,
  '23505', null, '「日用品」の場所の行は、世帯に2つ作れない'
);

-- ---- 2 タブが1つも無い状態 ----
update public.shopping_tab set memo = 'メモ' where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
update public.shopping_tab set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
select is((select count(*) from public.shopping_tab where deleted_at is null), 0::bigint, '最後の1つを消すと、1つも無い状態になる');
select is((select body from public.shopping_memo), '', '1つも無いとき: 更新前の版の端末のメモも空になる');
update public.shopping_tab set deleted_at = null where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
select results_eq($$ select t.memo, m.body from public.shopping_tab as t, public.shopping_memo as m $$, $$ values ('メモ', 'メモ') $$, '元に戻す: メモごと戻る');
update public.shopping_tab set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
-- 更新前の版の端末の insert(タブが無い)。書いたものを失わない
insert into public.shopping_list (id, household_id, name, source) values ('a1000000-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-00000000000a', '豆乳', 'manual');
select results_eq(
  $$ select t.name, l.name from public.shopping_list as l join public.shopping_tab as t on t.id = l.tab_id where t.deleted_at is null $$,
  $$ values ('買い物リスト', '豆乳') $$, '更新前の版の端末が品物を書いたら、受け取るリストができる'
);
update public.shopping_tab set deleted_at = now() where deleted_at is null;
update public.shopping_memo set body = '更新前のメモ' where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a';
select results_eq(
  $$ select name, memo from public.shopping_tab where deleted_at is null $$,
  $$ values ('買い物リスト', '更新前のメモ') $$, '更新前の版の端末がメモを書いたら、受け取るリストができる'
);

-- ---- 3 品物だけの登録(在庫の行を作らない) ----
insert into public.item (id, household_id, name, item_kind, tracking, unit_id, genre_id) values
  ('a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-00000000000a', '油揚げ', 'food', 'count',
    (select id from public.unit where name = '個'), (select id from public.genre where name = 'その他'));
select is((select count(*) from public.item where name = '油揚げ'), 1::bigint, '品物だけ: 個数・場所・期限なしで品物が入る');
select is((select count(*) from public.item_stock), 0::bigint, '品物だけ: 在庫の行はできない');
insert into public.shopping_list (id, household_id, tab_id, name, source, sort_order)
  select 'a1000000-0000-4000-8000-0000000000c2', household_id, id, '油揚げ', 'manual', 1 from public.shopping_tab where deleted_at is null;
select lives_ok($$ update public.shopping_list set is_checked = true where id = 'a1000000-0000-4000-8000-0000000000c2' $$, '品物だけ: リストでチェックできる');
select is((select count(*) from public.item_stock), 0::bigint, '品物だけ: チェックしても在庫は増えない');

-- ---- 4 分離 ----
select is((select count(*) from public.genre where is_supply and household_id = 'bbbbbbbb-0000-4000-8000-00000000000b'), 0::bigint, '分離: A1 に B の並びは見えない');
select is(pg_temp.affected_rows($$ update public.genre set sort_order = 0 where household_id = 'bbbbbbbb-0000-4000-8000-00000000000b' $$), 0::bigint, '分離: A1 は B の並びを変えられない(0 行)');
reset role;

select * from finish();
rollback;
