-- 20261226130000_recipes.sql の取り消し。画面も、この migration より前の版に戻すこと。
-- 失うもの: レシピ・材料・タグ・ジャンル(レシピ)・カテゴリ・振り返り・作った記録・献立のすべて。倉庫と買い物リスト(材料から入れた行を含む)には触れない。
drop function if exists public.save_recipe(uuid, uuid, jsonb, jsonb, uuid[]);
drop function if exists public.set_meal_plan(uuid, uuid[], boolean);
drop trigger if exists household_seed_recipe_tag on public.household;
drop table if exists public.recipe_cook, public.meal_plan_item, public.recipe_note, public.recipe_tag_link, public.recipe_ingredient,
  public.recipe, public.recipe_tag, public.recipe_category, public.recipe_genre;
drop function if exists private.seed_recipe_tag();
drop function if exists private.recipe_tag_guard();
drop function if exists private.recipe_master_release();
