-- 本番(または使い捨ての環境)の状態を確かめる SQL。SQL Editor に貼って1回実行し、出た表をそのままチャットに貼る。
-- 出すのは、check(短い名前)・ok(真偽)・detail(件数・版・権限の文字列だけ)。
-- 出さないもの: auth.users の id・email・phone・raw_user_meta_data、member の user_id。
-- 読み方: ok が false の行があれば、その行の detail を伝える。結びつけの前後で期待が変わる行は、行の名前に書いてある。
-- migration を足したら、確かめる行をここに足す(30_architecture.md Interfaces §1 の 8)。
with
-- Data API の役割
roles as (
  select
    (select oid from pg_roles where rolname = 'anon') as anon,
    (select oid from pg_roles where rolname = 'authenticated') as authed
),
-- public・private の普通のテーブル・パーティションのテーブル
tbl as (
  select c.oid, n.nspname, c.relname, c.relrowsecurity, c.relacl
  from pg_class as c
  join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private')
    and c.relkind in ('r', 'p')
),
-- 拡張機能のものではない、public・private の関数
fn as (
  select p.oid, n.nspname, p.proname, p.prosecdef, p.proacl
  from pg_proc as p
  join pg_namespace as n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
    and not exists (
      select 1 from pg_depend as d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
    )
    -- イベントトリガーの関数(Supabase の rls_auto_enable など)は SQL・RPC から直接呼べないので除く(OD-auth-household-23 A)
    and p.prorettype <> 'event_trigger'::regtype
),
-- anon(または全員 = grantee 0)に与えられている、表・ビュー・シーケンスの権限
anon_rel_grants as (
  select c.oid
  from pg_class as c
  join pg_namespace as n on n.oid = c.relnamespace,
  roles,
  lateral aclexplode(c.relacl) as a
  where n.nspname in ('public', 'private')
    and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    and a.grantee in (roles.anon, 0)
),
anon_fn_exec as (
  select fn.oid from fn where has_function_privilege('anon', fn.oid, 'EXECUTE')
),
-- authenticated(または全員)の、テーブルごとの権限の一覧
authed_privs as (
  select
    t.relname,
    string_agg(distinct a.privilege_type, ',' order by a.privilege_type) as privs
  from tbl as t, roles,
  lateral aclexplode(t.relacl) as a
  where t.nspname = 'public' and a.grantee in (roles.authed, 0)
  group by t.relname
),
fn_check as (
  select * from fn where nspname = 'private' and proname = 'current_household_ids'
),
-- 倉庫(stock_food migration)。世帯ごとのマスタの件数: ジャンル10・場所4・単位7
masters as (
  select h.id,
    (select count(*) from public.genre where household_id = h.id) as genres,
    (select count(*) from public.location where household_id = h.id) as locations,
    (select count(*) from public.unit where household_id = h.id) as units
  from public.household as h
)
select "check", ok, detail from (
  select 1 as n, 'Postgres の主版が 17(config.toml の major_version)' as "check",
    (current_setting('server_version_num')::int / 10000) = 17 as ok,
    current_setting('server_version') as detail
  union all
  select 2, 'household と member がある',
    to_regclass('public.household') is not null and to_regclass('public.member') is not null,
    (to_regclass('public.household') is not null)::text || ' / ' || (to_regclass('public.member') is not null)::text
  union all
  select 3, 'public・private で RLS の無いテーブルが 0 件',
    (select count(*) from tbl where not relrowsecurity) = 0,
    (select count(*) from tbl where not relrowsecurity)::text || ' 件(テーブル ' || (select count(*) from tbl)::text || ' 件中)'
  union all
  select 4, 'anon が権限を持つテーブル・関数が 0 件',
    (select count(*) from anon_rel_grants) = 0 and (select count(*) from anon_fn_exec) = 0,
    'テーブル等 ' || (select count(*) from anon_rel_grants)::text || ' 件 / 関数 ' || (select count(*) from anon_fn_exec)::text || ' 件'
  union all
  select 5, 'authenticated の権限が一覧のとおり(倉庫のテーブル5つ・買い物リストとメモ・やることと覚書・レシピと献立を含む)',
    coalesce((select string_agg(relname || ':' || privs, ' / ' order by relname) from authed_privs), '')
      = 'chore:DELETE,INSERT,SELECT,UPDATE / chore_log:DELETE,INSERT,SELECT,UPDATE / genre:DELETE,INSERT,SELECT,UPDATE / household:SELECT / item:DELETE,INSERT,SELECT,UPDATE / item_stock:DELETE,INSERT,SELECT,UPDATE / location:DELETE,INSERT,SELECT,UPDATE / meal_plan_item:DELETE,INSERT,SELECT,UPDATE / member:SELECT / note:DELETE,INSERT,SELECT,UPDATE / notification_log:SELECT / recipe:INSERT,SELECT,UPDATE / recipe_category:DELETE,INSERT,SELECT,UPDATE / recipe_cook:INSERT,SELECT,UPDATE / recipe_genre:DELETE,INSERT,SELECT,UPDATE / recipe_ingredient:DELETE,INSERT,SELECT / recipe_note:INSERT,SELECT,UPDATE / recipe_tag:DELETE,INSERT,SELECT,UPDATE / recipe_tag_link:DELETE,INSERT,SELECT / shopping_list:INSERT,SELECT,UPDATE / shopping_memo:SELECT,UPDATE / shopping_tab:INSERT,SELECT,UPDATE / unit:DELETE,INSERT,SELECT,UPDATE',
    coalesce((select string_agg(relname || ':' || privs, ' / ' order by relname) from authed_privs), '(なし)')
  union all
  select 6, 'ポリシーの数(household 1・member 1)',
    (select count(*) from pg_policies where schemaname = 'public' and tablename = 'household') = 1
      and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'member') = 1,
    'household ' || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'household')::text
      || ' / member ' || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'member')::text
  union all
  select 7, 'private.current_household_ids が security definer で、anon・全員が実行できない',
    coalesce((select prosecdef and proacl is not null
      and not exists (select 1 from roles, aclexplode(proacl) as a where a.grantee in (roles.anon, 0))
      from fn_check), false),
    coalesce((select 'security definer=' || prosecdef::text || ' / anon 実行=' || has_function_privilege('anon', oid, 'EXECUTE')::text from fn_check), '関数なし')
  union all
  select 8, 'auth.users の数と、うちメール確認済み(期待: 2 と 2)',
    (select count(*) from auth.users) = 2 and (select count(email_confirmed_at) from auth.users) = 2,
    (select count(*) from auth.users)::text || ' / ' || (select count(email_confirmed_at) from auth.users)::text
  union all
  select 9, '世帯の数(結びつけの前 0・後 1)',
    (select count(*) from public.household) in (0, 1),
    (select count(*) from public.household)::text
  union all
  select 10, 'メンバーの数(前 0・後 2)',
    (select count(*) from public.member) in (0, 2),
    (select count(*) from public.member)::text
  union all
  select 11, '世帯に結びついていない利用者の数(結びつけの後 0)',
    (select count(*) from public.household) = 0
      or (select count(*) from auth.users as u where not exists (select 1 from public.member as m where m.user_id = u.id)) = 0,
    (select count(*) from auth.users as u where not exists (select 1 from public.member as m where m.user_id = u.id))::text
  union all
  select 14, '倉庫のテーブル5つ(genre・location・unit・item・item_stock)があり、RLS が有効',
    (select count(*) from tbl where nspname = 'public' and relname in ('genre', 'location', 'unit', 'item', 'item_stock') and relrowsecurity) = 5,
    (select count(*) from tbl where nspname = 'public' and relname in ('genre', 'location', 'unit', 'item', 'item_stock') and relrowsecurity)::text || ' / 5'
  union all
  select 15, '倉庫のポリシーの数(genre・location・unit 各4・item 4・item_stock 4)',
    (select count(*) from pg_policies where schemaname = 'public' and tablename in ('genre', 'location', 'unit')) = 12
      and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'item') = 4
      and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'item_stock') = 4,
    'genre・location・unit ' || (select count(*) from pg_policies where schemaname = 'public' and tablename in ('genre', 'location', 'unit'))::text
      || ' / item ' || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'item')::text
      || ' / item_stock ' || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'item_stock')::text
  union all
  select 16, 'realtime.messages のポリシーが household_broadcast_select の1つ(to authenticated、SELECT)',
    (select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'household_broadcast_select' and cmd = 'SELECT' and roles = '{authenticated}') = 1,
    (select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'household_broadcast_select' and cmd = 'SELECT' and roles = '{authenticated}')::text || ' 件'
  union all
  select 17, '倉庫の変更の知らせの trigger が5つ、household の初期マスタの trigger が1つ',
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname like '%\_broadcast' and t.tgrelid::regclass::text in ('genre', 'location', 'unit', 'item', 'item_stock')) = 5
      and (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname = 'household_seed_masters') = 1,
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname like '%\_broadcast')::text || ' / ' || (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname = 'household_seed_masters')::text
  union all
  select 19, '在庫の整合の trigger が4つ(item_drop_stocks_on_level・item_stock_require_count_item・location_release_references・unit_release_references)',
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('item_drop_stocks_on_level', 'item_stock_require_count_item', 'location_release_references', 'unit_release_references')) = 4,
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('item_drop_stocks_on_level', 'item_stock_require_count_item', 'location_release_references', 'unit_release_references'))::text || ' / 4'
  union all
  select 20, 'item に日用品の列2つ(supply_genre・note)と check 6つ(形2・種別4)がある',
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'item' and column_name in ('supply_genre', 'note')) = 2
      and (select count(*) from pg_constraint where conrelid = 'public.item'::regclass and conname in ('item_supply_genre_format', 'item_note_format', 'item_supply_genre_only_supply', 'item_note_only_supply', 'item_supply_no_genre_master', 'item_supply_no_location')) = 6,
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'item' and column_name in ('supply_genre', 'note'))::text || ' 列 / '
      || (select count(*) from pg_constraint where conrelid = 'public.item'::regclass and conname in ('item_supply_genre_format', 'item_note_format', 'item_supply_genre_only_supply', 'item_note_only_supply', 'item_supply_no_genre_master', 'item_supply_no_location'))::text || ' check'
  union all
  select 21, '買い物リストと買い物メモがあり RLS が有効(2 / 2)。ポリシーの数(shopping_list 3・shopping_memo 2)',
    (select count(*) from tbl where nspname = 'public' and relname in ('shopping_list', 'shopping_memo') and relrowsecurity) = 2
      and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shopping_list') = 3
      and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shopping_memo') = 2,
    (select count(*) from tbl where nspname = 'public' and relname in ('shopping_list', 'shopping_memo') and relrowsecurity)::text || ' / 2、ポリシー shopping_list '
      || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shopping_list')::text
      || ' / shopping_memo ' || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shopping_memo')::text
  union all
  select 22, 'item.purchased_on がある。shopping_list の名前付きの制約2つと部分の一意の索引がある',
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'item' and column_name = 'purchased_on') = 1
      and (select count(*) from pg_constraint where conrelid = to_regclass('public.shopping_list') and conname in ('shopping_list_manual_unlinked', 'shopping_list_auto_linked')) = 2
      and (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'shopping_list_one_item_per_tab') = 1,
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'item' and column_name = 'purchased_on')::text || ' 列 / '
      || (select count(*) from pg_constraint where conrelid = to_regclass('public.shopping_list') and conname in ('shopping_list_manual_unlinked', 'shopping_list_auto_linked'))::text || ' 制約 / '
      || (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'shopping_list_one_item_per_tab')::text || ' 索引'
  union all
  select 23, '買い物リストとメモの trigger が9個そろう',
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in (
      'item_shopping_sync', 'item_shopping_release', 'shopping_list_before_write', 'shopping_list_check_level', 'shopping_list_broadcast', 'shopping_memo_broadcast', 'shopping_list_set_updated_at', 'shopping_memo_set_updated_at',
      'household_seed_shopping_memo')) = 9,
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in (
      'item_shopping_sync', 'item_shopping_release', 'shopping_list_before_write', 'shopping_list_check_level', 'shopping_list_broadcast', 'shopping_memo_broadcast', 'shopping_list_set_updated_at', 'shopping_memo_set_updated_at',
      'household_seed_shopping_memo'))::text || ' / 9'
  union all
  select 24, 'すべての世帯に買い物メモの行が1つ(世帯の数 = メモの数)',
    (select count(*) from public.household) = (select count(*) from public.shopping_memo),
    (select count(*) from public.household)::text || ' / ' || (select count(*) from public.shopping_memo)::text
  union all
  select 25, 'private の買い物の関数9個が anon・全員から実行できない',
    (select count(*) from fn where nspname = 'private' and proname in ('item_shopping_sync', 'item_shopping_release', 'shopping_list_before_write', 'shopping_list_check_level', 'seed_shopping_memo', 'shopping_tab_before_write', 'shopping_tab_after_write', 'shopping_memo_to_tab', 'seed_shopping_tab')) = 9
      and (select count(*) from fn where proname in ('item_shopping_sync', 'item_shopping_release', 'shopping_list_before_write', 'shopping_list_check_level', 'seed_shopping_memo', 'shopping_tab_before_write', 'shopping_tab_after_write', 'shopping_memo_to_tab', 'seed_shopping_tab') and oid in (select oid from anon_fn_exec)) = 0,
    (select count(*) from fn where nspname = 'private' and proname in ('item_shopping_sync', 'item_shopping_release', 'shopping_list_before_write', 'shopping_list_check_level', 'seed_shopping_memo', 'shopping_tab_before_write', 'shopping_tab_after_write', 'shopping_memo_to_tab', 'seed_shopping_tab'))::text || ' 関数 / anon 実行 '
      || (select count(*) from fn where proname in ('item_shopping_sync', 'item_shopping_release', 'shopping_list_before_write', 'shopping_list_check_level', 'seed_shopping_memo', 'shopping_tab_before_write', 'shopping_tab_after_write', 'shopping_memo_to_tab', 'seed_shopping_tab') and oid in (select oid from anon_fn_exec))::text || ' 件'
  union all
  select 26, '買い物リストのタブ: RLS 有効・ポリシー3・trigger 6(タブが1つも無い世帯があってもよい)',
    (select count(*) from tbl where nspname = 'public' and relname = 'shopping_tab' and relrowsecurity) = 1
      and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shopping_tab') = 3
      and (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('household_seed_shopping_tab', 'shopping_tab_before_write', 'shopping_tab_set_updated_at', 'shopping_tab_after_write', 'shopping_tab_broadcast', 'shopping_memo_to_tab')) = 6,
    (select count(*) from public.shopping_tab where deleted_at is null)::text || ' タブ / 生きている行 ' || (select count(*) from public.shopping_list where deleted_at is null)::text
  union all
  select 27, '自動で載せる trigger が残っていない(stock-lists で外した)',
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('item_stock_shopping_sync', 'shopping_list_resync')) = 0,
    (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('item_stock_shopping_sync', 'shopping_list_resync'))::text || ' 個'
  union all
  select 28, 'ジャンルの並び: 小数の sort_order、「日用品」の場所の行がどの世帯にも1つ、同じ値が無い',
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'genre' and column_name = 'sort_order' and data_type = 'double precision') = 1
      and (select count(*) from public.genre where is_supply) = (select count(*) from public.household)
      and not exists (select 1 from public.genre group by household_id, sort_order having count(*) > 1),
    (select count(*) from public.genre where is_supply)::text || ' / ' || (select count(*) from public.household)::text
  union all
  select 29, 'やることと覚書: テーブル3つ・RLS 有効・ポリシー12・trigger 6',
    (select count(*) from tbl where nspname = 'public' and relname in ('chore', 'chore_log', 'note') and relrowsecurity) = 3
      and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('chore', 'chore_log', 'note')) = 12
      and (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('chore_set_updated_at', 'chore_log_set_updated_at', 'note_set_updated_at', 'chore_broadcast', 'chore_log_broadcast', 'note_broadcast')) = 6,
    'テーブル ' || (select count(*) from tbl where nspname = 'public' and relname in ('chore', 'chore_log', 'note') and relrowsecurity)::text
      || ' / ポリシー ' || (select count(*) from pg_policies where schemaname = 'public' and tablename in ('chore', 'chore_log', 'note'))::text
      || ' / trigger ' || (select count(*) from pg_trigger as t where not t.tgisinternal and t.tgname in ('chore_set_updated_at', 'chore_log_set_updated_at', 'note_set_updated_at', 'chore_broadcast', 'chore_log_broadcast', 'note_broadcast'))::text
  union all
  select 30, 'レシピ: 9つの表の RLS、ポリシー31、保存と献立の関数(anon は実行できない)、どの世帯にも消せないタグが1つ',
    (select count(*) from tbl where nspname = 'public' and (relname like 'recipe%' or relname = 'meal_plan_item') and relrowsecurity) = 9
      and (select count(*) from pg_policies where schemaname = 'public' and (tablename like 'recipe%' or tablename = 'meal_plan_item')) = 31
      and has_function_privilege('authenticated', 'public.save_recipe(uuid, uuid, jsonb, jsonb, uuid[])', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.set_meal_plan(uuid, uuid[], boolean)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.save_recipe(uuid, uuid, jsonb, jsonb, uuid[])', 'EXECUTE')
      and not has_function_privilege('anon', 'public.set_meal_plan(uuid, uuid[], boolean)', 'EXECUTE')
      and (select count(*) from public.recipe_tag where is_protected) = (select count(*) from public.household),
    (select count(*) from public.recipe where deleted_at is null)::text || ' レシピ'
  union all
  select 31, '週次通知: 表2つ・RLS 有効・ポリシー1(宛先は画面から読めない)',
    (select count(*) from tbl where nspname = 'public' and relname in ('notification_targets', 'notification_log') and relrowsecurity) = 2
      and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('notification_targets', 'notification_log')) = 1
      and not has_table_privilege('authenticated', 'public.notification_targets', 'SELECT'),
    '宛先 ' || (select count(*) from public.notification_targets)::text || ' / 送信ログ ' || (select count(*) from public.notification_log)::text
  union all
  select 18, '世帯ごとの初期マスタの件数(ジャンル10・場所4・単位7)',
    (select count(*) from masters where genres < 10 or locations < 4 or units < 7) = 0,
    coalesce((select string_agg(genres::text || '・' || locations::text || '・' || units::text, ' / ') from masters), '(世帯なし)')
  union all
  -- 参考(合否に使わない。ok は常に true)
  select 12, '(参考)postgres が public に作るテーブルの既定の権限(anon・authenticated)',
    true,
    coalesce((
      select string_agg(x::text, ' / ')
      from pg_default_acl as d
      join pg_namespace as dn on dn.oid = d.defaclnamespace
      join pg_roles as r on r.oid = d.defaclrole,
      lateral unnest(d.defaclacl) as x
      where dn.nspname = 'public' and r.rolname = 'postgres' and d.defaclobjtype = 'r'
        and (x::text like 'anon=%' or x::text like 'authenticated=%')
    ), '(なし)')
  union all
  select 13, '(参考)有効なイベントトリガーの数',
    true,
    (select count(*) from pg_event_trigger where evtenabled <> 'D')::text
) as result
order by n;
