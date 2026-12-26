-- レシピ決め補助(recipes)の確かめ。
--  1 消せないタグ / 2 保存と献立の関数 / 3 「作った」/ 4 マスタを消す / 5 世帯の分離
-- 世帯 A に A1、世帯 B に B1。メールは example.com の架空のもの。最後に rollback。
begin;
select plan(16);

insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'a1@example.com'),
  ('b1000000-0000-4000-8000-000000000003', 'b1@example.com');
insert into public.household (id) values ('aaaaaaaa-0000-4000-8000-00000000000a'), ('bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.member (user_id, household_id) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('b1000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-00000000000b');

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ---- 1 消せないタグ ----
select results_eq($$ select name, is_protected from public.recipe_tag $$, $$ values ('野菜たっぷり', true) $$, '新しい世帯: 消せないタグが1つ');
select throws_ok($$ delete from public.recipe_tag where is_protected $$, '23514', null, '消せないタグは消せない');
select throws_ok($$ update public.recipe_tag set name = 'x' where is_protected $$, '23514', null, '消せないタグは名前を変えられない');
insert into public.recipe_tag (id, household_id, name, is_protected) values ('a1000000-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-00000000000a', '作り置き', true);
select is((select is_protected from public.recipe_tag where name = '作り置き'), false, '端末は消せないタグを作れない');

-- ---- 2 保存 ----
insert into public.recipe_genre (id, household_id, name) values ('a1000000-0000-4000-8000-0000000000e1', 'aaaaaaaa-0000-4000-8000-00000000000a', '和食');
select lives_ok($$ select public.save_recipe('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000d1',
  '{"name":"豚汁","genre_id":"a1000000-0000-4000-8000-0000000000e1","active_minutes":20}',
  '[{"name":"大根","amount":"1/4","unit":"本"},{"name":"味噌"}]', array['a1000000-0000-4000-8000-0000000000f1']::uuid[]) $$, 'レシピを保存する');
select public.save_recipe('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000d1',
  '{"name":"豚汁","genre_id":"a1000000-0000-4000-8000-0000000000e1"}', '[{"name":"にんじん"}]', array[]::uuid[]);
select results_eq($$ select name from public.recipe_ingredient $$, $$ values ('にんじん') $$, '保存し直すと材料は入れ替わる');
select is((select count(*) from public.recipe_tag_link), 0::bigint, '保存し直すとタグの付け外しが入れ替わる');

-- ---- 3 献立と「作った」 ----
select public.save_recipe('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000d2', '{"name":"肉じゃが"}', '[]', array[]::uuid[]);
select public.set_meal_plan('aaaaaaaa-0000-4000-8000-00000000000a', array['a1000000-0000-4000-8000-0000000000d1']::uuid[], false);
insert into public.recipe_cook (household_id, recipe_id, meal_plan_item_id)
  select household_id, recipe_id, id from public.meal_plan_item;
select throws_ok($$ insert into public.recipe_cook (household_id, recipe_id, meal_plan_item_id) select household_id, recipe_id, id from public.meal_plan_item $$,
  '23505', null, '献立の1品の「作った」は1つ');
select public.set_meal_plan('aaaaaaaa-0000-4000-8000-00000000000a', array['a1000000-0000-4000-8000-0000000000d1', 'a1000000-0000-4000-8000-0000000000d2']::uuid[], true);
select is((select count(*) from public.recipe_cook where meal_plan_item_id is not null), 1::bigint, '品を足しても「作った」は残る');
select public.set_meal_plan('aaaaaaaa-0000-4000-8000-00000000000a', array['a1000000-0000-4000-8000-0000000000d1']::uuid[], false);
select results_eq($$ select count(*), count(meal_plan_item_id) from public.recipe_cook $$, $$ values (1::bigint, 0::bigint) $$,
  '組み直すと献立の「作った」の結びつきは外れ、記録は残る');

-- ---- 4 マスタを消す ----
select throws_ok($$ delete from public.recipe_genre $$, '23503', null, '使っているジャンルは消せない');
update public.recipe set deleted_at = now() where id = 'a1000000-0000-4000-8000-0000000000d1';
select lives_ok($$ delete from public.recipe_genre $$, '消したレシピだけが使うジャンルは消せる');

-- ---- 5 分離 ----
reset role;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.recipe) + (select count(*) from public.recipe_cook) + (select count(*) from public.meal_plan_item), 0::bigint,
  '別の世帯は読めない');
select throws_ok($$ select public.save_recipe('aaaaaaaa-0000-4000-8000-00000000000a', gen_random_uuid(), '{"name":"x"}', '[]', array[]::uuid[]) $$,
  '42501', null, '別の世帯へは保存の関数でも書けない');
select throws_ok($$ insert into public.recipe_note (household_id, recipe_id, body) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-0000000000d2', 'x') $$,
  '42501', null, '別の世帯の振り返りは書けない');
select public.set_meal_plan('aaaaaaaa-0000-4000-8000-00000000000a', array[]::uuid[], false);
reset role;
select is((select count(*) from public.meal_plan_item), 1::bigint, '別の世帯の献立は、関数でも消せない');

select * from finish();
rollback;
