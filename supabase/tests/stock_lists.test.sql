-- 買い物リストのタブ(stock-lists)の確かめ。
--  1 最初のタブ / 2 自動で載せない / 3 1つのタブに同じ品物は1つ / 4 個数・並び / 5 タブを消す・戻す / 6 メモの行き来(古い版の端末) / 7 古い版の端末の「外す」 / 8 分離・権限 / 9 変更の知らせ / 10 自己テスト
-- 世帯 A に A1、世帯 B に B1。メールは example.com の架空のもの。最後に rollback。
begin;
select plan(47);

create function pg_temp.affected_rows(statement text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end
$$;
create function pg_temp.live(p_item uuid) returns bigint language sql as $$
  select count(*) from public.shopping_list where item_id = p_item and deleted_at is null
$$;
grant execute on function pg_temp.affected_rows(text), pg_temp.live(uuid) to public;

insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'a1@example.com'),
  ('b1000000-0000-4000-8000-000000000003', 'b1@example.com');
insert into public.household (id) values ('aaaaaaaa-0000-4000-8000-00000000000a'), ('bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.member (user_id, household_id) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('b1000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-00000000000b');

-- ---- 10 自己テスト(以下の「止まる」「起きない」が、別の理由で起きていないことの証明) ----
select is((select count(*) from pg_indexes where schemaname = 'public' and indexname = 'shopping_list_one_item_per_tab' and indexdef like '%UNIQUE%tab_id, item_id%deleted_at IS NULL%'), 1::bigint, '自己テスト: タブごとの部分の一意の索引がある');
select is((select count(*) from pg_trigger where not tgisinternal and tgname in ('item_stock_shopping_sync', 'shopping_list_resync')), 0::bigint, '自己テスト: 自動で載せる trigger が無い');
select is((select count(*) from pg_trigger where not tgisinternal and tgname in (
  'household_seed_shopping_tab', 'shopping_tab_before_write', 'shopping_tab_set_updated_at', 'shopping_tab_after_write', 'shopping_tab_broadcast', 'shopping_memo_to_tab')), 6::bigint, '自己テスト: タブの trigger が6つある');

-- ---- 1 最初のタブ ----
select results_eq(
  $$ select id, name, memo from public.shopping_tab where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a' $$,
  $$ values ('aaaaaaaa-0000-4000-8000-00000000000a'::uuid, '買い物リスト', '') $$,
  '最初のタブ: 世帯を作ると、世帯と同じ id の「買い物リスト」が1つできる'
);

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ---- 2 自動で載せない ----
insert into public.item (id, household_id, name, item_kind, tracking, unit_id, restock_at_count, is_regular) values
  ('a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-00000000000a', '牛乳', 'supply', 'count',
    (select id from public.unit where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a' and name = '個'), 1, true);
insert into public.item_stock (household_id, item_id, quantity) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000a1', 0);
insert into public.item (id, household_id, name, item_kind, tracking, stock_level, restock_at_level) values
  ('a1000000-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-00000000000a', '洗剤', 'supply', 'level', 'full', 'low');
update public.item set stock_level = 'out' where id = 'a1000000-0000-4000-8000-0000000000a2';
select is((select count(*) from public.shopping_list), 0::bigint, '自動で載せない: いつもの・在庫 0・残量 × でも、行は作られない');

-- 端末の「いつもの・減ったものを追加」が insert する形
insert into public.shopping_tab (id, household_id, name) values ('a1000000-0000-4000-8000-0000000000f2', 'aaaaaaaa-0000-4000-8000-00000000000a', '明日');
insert into public.shopping_list (id, household_id, tab_id, item_id, name, source, sort_order) values
  ('a1000000-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000a2', '洗剤', 'out', 1);
select is((select quantity from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c1'), 1::smallint, '個数: 入れなければ 1');
update public.item set stock_level = 'full' where id = 'a1000000-0000-4000-8000-0000000000a2';
select is(pg_temp.live('a1000000-0000-4000-8000-0000000000a2'), 1::bigint, '自動で消さない: 残量が ○ に戻っても、載せた行は残る');
update public.item set name = '台所洗剤' where id = 'a1000000-0000-4000-8000-0000000000a2';
select is((select name from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c1'), '台所洗剤', '品物の名前を変えると、行の名前も変わる');

-- ---- 3 1つのタブに同じ品物は1つ ----
select throws_ok(
  $$ insert into public.shopping_list (household_id, tab_id, item_id, name, source, sort_order) values
     ('aaaaaaaa-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000a2', '台所洗剤', 'regular', 2) $$,
  '23505', null, '同じタブに同じ品物は2つ入らない'
);
select lives_ok(
  $$ insert into public.shopping_list (id, household_id, tab_id, item_id, name, source, sort_order) values
     ('a1000000-0000-4000-8000-0000000000c2', 'aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000f2', 'a1000000-0000-4000-8000-0000000000a2', '台所洗剤', 'regular', 1) $$,
  '別のタブには、同じ品物を入れられる'
);
-- チェック → 消す → ○ のまま、作り直されない
update public.item set stock_level = 'low' where id = 'a1000000-0000-4000-8000-0000000000a2';
update public.shopping_list set is_checked = true where id = 'a1000000-0000-4000-8000-0000000000c1';
update public.shopping_list set deleted_at = now() where id = 'a1000000-0000-4000-8000-0000000000c1';
select is((select stock_level from public.item where id = 'a1000000-0000-4000-8000-0000000000a2'), 'full', '買ったものを消しても、残量は ○ のまま');
select is((select count(*) from public.shopping_list where tab_id = 'aaaaaaaa-0000-4000-8000-00000000000a' and deleted_at is null), 0::bigint, '買ったものを消すと、いつもの でも作り直されない');
-- 消した行の「元に戻す」: 間に相手が同じ品物を足していたら、戻した行が勝つ。別のタブの行には触れない
insert into public.shopping_list (id, household_id, tab_id, item_id, name, source, sort_order) values
  ('a1000000-0000-4000-8000-0000000000c3', 'aaaaaaaa-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000a2', '台所洗剤', 'regular', 5);
update public.shopping_list set deleted_at = null where id = 'a1000000-0000-4000-8000-0000000000c1';
select results_eq(
  $$ select id from public.shopping_list where item_id = 'a1000000-0000-4000-8000-0000000000a2' and deleted_at is null order by id $$,
  $$ values ('a1000000-0000-4000-8000-0000000000c1'::uuid), ('a1000000-0000-4000-8000-0000000000c2'::uuid) $$,
  '元に戻す: 同じタブでは戻した行が勝ち、別のタブの行は残る'
);
select is((select sort_order from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c1'), 1::double precision, '元に戻す: 並びの値も元のまま');
-- 品物が消えたあとに行を戻すと、手入力の行になる(品物の無い自動の行は作れない)
delete from public.item where id = 'a1000000-0000-4000-8000-0000000000a2';
select is((select count(*) from public.shopping_list where deleted_at is null), 0::bigint, '品物の削除: どのタブの行にも削除の印が付く');
update public.shopping_list set deleted_at = null where id = 'a1000000-0000-4000-8000-0000000000c1';
select is((select source from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c1' and deleted_at is null), 'manual', '品物が消えたあとに行を戻すと、手入力の行になる');

-- ---- 4 個数・並び ----
select throws_ok($$ update public.shopping_list set quantity = 0 where id = 'a1000000-0000-4000-8000-0000000000c1' $$, '23514', null, '個数: 0 は入らない');
select throws_ok($$ update public.shopping_list set quantity = 100 where id = 'a1000000-0000-4000-8000-0000000000c1' $$, '23514', null, '個数: 100 は入らない');
select lives_ok($$ update public.shopping_list set quantity = 99, sort_order = 1.5 where id = 'a1000000-0000-4000-8000-0000000000c1' $$, '個数: 99 と、間の並びの値が入る');
-- 古い版の端末の insert(タブ・並びの値が無い)
insert into public.shopping_list (id, household_id, name, source) values ('a1000000-0000-4000-8000-0000000000c4', 'aaaaaaaa-0000-4000-8000-00000000000a', '豆乳', 'manual');
select results_eq(
  $$ select tab_id, quantity, sort_order from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c4' $$,
  $$ values ('aaaaaaaa-0000-4000-8000-00000000000a'::uuid, 1::smallint, 2.5::double precision) $$,
  '古い版の端末: タブなしの行は最初のタブの一番下に入る'
);

-- ---- 5 タブの名前・消す・戻す ----
select throws_ok($$ insert into public.shopping_tab (household_id, name) values ('aaaaaaaa-0000-4000-8000-00000000000a', '') $$, '23514', null, 'タブの名前: 空は入らない');
select throws_ok($$ insert into public.shopping_tab (household_id, name) values ('aaaaaaaa-0000-4000-8000-00000000000a', ' 今日') $$, '23514', null, 'タブの名前: 前後の空白は入らない');
select throws_ok($$ insert into public.shopping_tab (household_id, name) values ('aaaaaaaa-0000-4000-8000-00000000000a', repeat('あ', 21)) $$, '23514', null, 'タブの名前: 21 文字は入らない');
select lives_ok($$ update public.shopping_tab set name = repeat('あ', 20) where id = 'a1000000-0000-4000-8000-0000000000f2' $$, 'タブの名前: 20 文字は入る');
update public.shopping_tab set deleted_at = '2000-01-01' where id = 'a1000000-0000-4000-8000-0000000000f2';
select ok((select deleted_at > now() - interval '1 minute' from public.shopping_tab where id = 'a1000000-0000-4000-8000-0000000000f2'), 'タブを消す: 印の時刻はサーバーが決める');
select is((select count(*) from public.shopping_tab where deleted_at is null), 1::bigint, 'タブを消す: ほかのタブが残っていれば、増えない');
update public.shopping_tab set deleted_at = null where id = 'a1000000-0000-4000-8000-0000000000f2';
select is((select count(*) from public.shopping_tab where deleted_at is null), 2::bigint, 'タブを消す: 印を外すと戻る');
update public.shopping_tab set deleted_at = now() where id in ('a1000000-0000-4000-8000-0000000000f2', 'aaaaaaaa-0000-4000-8000-00000000000a');
select results_eq(
  $$ select name, memo from public.shopping_tab where deleted_at is null $$,
  $$ values ('買い物リスト', '') $$,
  'タブを消す: 2人が同時に消してタブが無くなったら、空の「買い物リスト」が1つできる'
);
update public.shopping_tab set deleted_at = null where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
insert into public.shopping_tab (id, household_id, name, deleted_at) values ('a1000000-0000-4000-8000-0000000000f3', 'aaaaaaaa-0000-4000-8000-00000000000a', '印つき', now());
select is((select deleted_at from public.shopping_tab where id = 'a1000000-0000-4000-8000-0000000000f3'), null, 'タブ: insert では削除の印を受け付けない');

-- ---- 6 メモの行き来(古い版の端末は shopping_memo を読み書きする) ----
update public.shopping_memo set body = '古い版のメモ' where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a';
select is((select memo from public.shopping_tab where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), '古い版のメモ', 'メモ: 古い版の端末が書くと、最初のタブのメモに入る');
update public.shopping_tab set memo = '新しい版のメモ' where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
select is((select body from public.shopping_memo where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a'), '新しい版のメモ', 'メモ: 最初のタブのメモは、古い版の端末にも見える');
update public.shopping_tab set memo = '別のタブ' where id = 'a1000000-0000-4000-8000-0000000000f3';
select is((select body from public.shopping_memo where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a'), '新しい版のメモ', 'メモ: ほかのタブのメモは混ざらない');
select throws_ok($$ update public.shopping_tab set memo = repeat('あ', 10001) where id = 'aaaaaaaa-0000-4000-8000-00000000000a' $$, '23514', null, 'メモ: 10001 字は入らない');

-- ---- 7 古い版の端末の「外す」 ----
insert into public.shopping_list (id, household_id, tab_id, item_id, name, source, sort_order) values
  ('a1000000-0000-4000-8000-0000000000c5', 'aaaaaaaa-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000a1', '牛乳', 'regular', 9);
update public.shopping_list set is_dismissed = true where id = 'a1000000-0000-4000-8000-0000000000c5';
select ok((select deleted_at is not null from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c5'), '古い版の端末: 外すと、行に削除の印が付く');
update public.shopping_list set is_dismissed = false where id = 'a1000000-0000-4000-8000-0000000000c5';
select ok((select deleted_at is null from public.shopping_list where id = 'a1000000-0000-4000-8000-0000000000c5'), '古い版の端末: 元に戻すと、印が外れる');

-- ---- 8 分離・権限 ----
select is((select count(*) from public.shopping_tab where household_id = 'bbbbbbbb-0000-4000-8000-00000000000b'), 0::bigint, '分離: A1 に B のタブは見えない');
select is(pg_temp.affected_rows($$ update public.shopping_tab set name = 'x' where household_id = 'bbbbbbbb-0000-4000-8000-00000000000b' $$), 0::bigint, '分離: A1 は B のタブを変えられない(0 行)');
select throws_ok($$ insert into public.shopping_tab (household_id, name) values ('bbbbbbbb-0000-4000-8000-00000000000b', 'x') $$, '42501', null, '分離: A1 は B の世帯へタブを作れない');
select throws_ok(
  $$ insert into public.shopping_list (household_id, tab_id, name, source, sort_order) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'bbbbbbbb-0000-4000-8000-00000000000b', 'x', 'manual', 1) $$,
  '23503', null, '分離: B のタブを指す行は、複合の外部キーで入らない'
);
select throws_ok($$ delete from public.shopping_tab $$, '42501', null, '権限: delete は誰もできない(shopping_tab)');
reset role;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.shopping_tab), 1::bigint, '分離: B1 に見えるのは B のタブだけ');
select is(pg_temp.affected_rows($$ update public.shopping_list set quantity = 5 where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a' $$), 0::bigint, '分離: B1 は A の行の個数を変えられない(0 行)');
reset role;
set local role anon;
select throws_ok($$ select * from public.shopping_tab $$, '42501', null, '権限: anon は shopping_tab を読めない');
reset role;

-- ---- 9 変更の知らせ ----
select ok(
  (select count(*) from realtime.messages where topic = 'household:aaaaaaaa-0000-4000-8000-00000000000a' and payload ->> 'table' = 'shopping_tab' and event in ('INSERT', 'UPDATE')) >= 2,
  '知らせ: タブの変更が世帯 A の非公開のチャンネルに載る'
);
select is(
  (select count(*) from realtime.messages where topic = 'household:bbbbbbbb-0000-4000-8000-00000000000b' and payload ->> 'table' = 'shopping_tab' and event = 'UPDATE'),
  0::bigint, '知らせ: 世帯 B のチャンネルに A のタブの変更は載らない'
);
select ok(
  not exists (
    select 1 from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'private' and (p.proname like 'shopping%' or p.proname like '%shopping%')
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  ),
  '権限: 買い物の private の関数を、anon も authenticated も直接は実行できない(trigger だけが呼ぶ)'
);

-- 世帯の削除(cascade)が、タブと行の trigger で止まらない
delete from public.member where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a';
delete from public.household where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
select is((select count(*) from public.shopping_tab where household_id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 0::bigint, '世帯の削除: タブも消える');

select * from finish();
rollback;
