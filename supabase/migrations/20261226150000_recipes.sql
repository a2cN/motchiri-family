-- レシピ決め補助(recipes): レシピ・材料・タグ・ジャンル・カテゴリ・振り返り・作った記録・献立。
-- これまでの migration は書き換えない。begin・commit は書かない。

-- 1. マスタ。ジャンル(レシピ)は倉庫の genre とは別。
create table public.recipe_genre (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  unique (household_id, id),
  unique (household_id, name)
);
create table public.recipe_category (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  unique (household_id, id),
  unique (household_id, name)
);
create table public.recipe_tag (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  is_protected boolean not null default false,
  unique (household_id, id),
  unique (household_id, name)
);

-- 2. レシピと材料。消すのは印だけ(「元に戻す」のため)。
create table public.recipe (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  genre_id uuid,
  category_id uuid,
  active_minutes integer check (active_minutes between 0 and 100000),
  total_minutes integer check (total_minutes between 0 and 100000),
  url text not null default '' check (url = '' or (url ~* '^https?://' and char_length(url) <= 2000)),
  steps text not null default '' check (char_length(steps) <= 20000),
  deleted_at timestamptz,
  unique (household_id, id),
  foreign key (household_id, genre_id) references public.recipe_genre (household_id, id),
  foreign key (household_id, category_id) references public.recipe_category (household_id, id)
);
create table public.recipe_ingredient (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recipe_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  amount text not null default '' check (char_length(amount) <= 20),
  unit text not null default '' check (char_length(unit) <= 20),
  sort_order integer not null,
  foreign key (household_id, recipe_id) references public.recipe (household_id, id) on delete cascade
);
create index recipe_ingredient_recipe_idx on public.recipe_ingredient (household_id, recipe_id);
create table public.recipe_tag_link (
  household_id uuid not null references public.household (id) on delete cascade,
  recipe_id uuid not null,
  tag_id uuid not null,
  primary key (household_id, recipe_id, tag_id),
  foreign key (household_id, recipe_id) references public.recipe (household_id, id) on delete cascade,
  foreign key (household_id, tag_id) references public.recipe_tag (household_id, id)
);

-- 3. 振り返り、献立、作った記録。
create table public.recipe_note (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recipe_id uuid not null,
  noted_on date not null default ((now() at time zone 'Asia/Tokyo')::date),
  body text not null check (char_length(btrim(body)) >= 1 and char_length(body) <= 2000),
  deleted_at timestamptz,
  foreign key (household_id, recipe_id) references public.recipe (household_id, id) on delete cascade
);
create index recipe_note_recipe_idx on public.recipe_note (household_id, recipe_id);
-- 今の献立 = 世帯の行の集まり(ピン止めは1つだけ。過去の献立は残さない)。
create table public.meal_plan_item (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recipe_id uuid not null,
  sort_order integer not null,
  unique (household_id, id),
  unique (household_id, recipe_id),
  foreign key (household_id, recipe_id) references public.recipe (household_id, id) on delete cascade
);
-- 「作った」1回 = 1行。回数と前回作った日は、印の無い行から数える。
create table public.recipe_cook (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recipe_id uuid not null,
  meal_plan_item_id uuid,
  cooked_on date not null default ((now() at time zone 'Asia/Tokyo')::date),
  deleted_at timestamptz,
  foreign key (household_id, recipe_id) references public.recipe (household_id, id) on delete cascade,
  foreign key (household_id, meal_plan_item_id) references public.meal_plan_item (household_id, id) on delete set null (meal_plan_item_id)
);
create index recipe_cook_recipe_idx on public.recipe_cook (household_id, recipe_id);
-- 献立の1品に、生きている「作った」は1つ(2人が同時に押しても回数は1つ)。
create unique index recipe_cook_one_per_plan_item on public.recipe_cook (household_id, meal_plan_item_id)
  where deleted_at is null and meal_plan_item_id is not null;

-- 4. RLS・権限・ポリシー(静的な検査が表ごとの文を読むので、書き下す)。updated_at と変更の知らせは今までの関数。

alter table public.recipe_genre enable row level security;
revoke all on table public.recipe_genre from public, anon, authenticated;
grant select, insert, update, delete on table public.recipe_genre to authenticated;
create policy recipe_genre_select on public.recipe_genre for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_genre_insert on public.recipe_genre for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_genre_update on public.recipe_genre for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create policy recipe_genre_delete on public.recipe_genre for delete to authenticated using (household_id in (select private.current_household_ids()));
create trigger recipe_genre_set_updated_at before update on public.recipe_genre for each row execute function private.set_updated_at();
create trigger recipe_genre_broadcast after insert or update or delete on public.recipe_genre for each row execute function private.broadcast_household_change();

alter table public.recipe_category enable row level security;
revoke all on table public.recipe_category from public, anon, authenticated;
grant select, insert, update, delete on table public.recipe_category to authenticated;
create policy recipe_category_select on public.recipe_category for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_category_insert on public.recipe_category for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_category_update on public.recipe_category for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create policy recipe_category_delete on public.recipe_category for delete to authenticated using (household_id in (select private.current_household_ids()));
create trigger recipe_category_set_updated_at before update on public.recipe_category for each row execute function private.set_updated_at();
create trigger recipe_category_broadcast after insert or update or delete on public.recipe_category for each row execute function private.broadcast_household_change();

alter table public.recipe_tag enable row level security;
revoke all on table public.recipe_tag from public, anon, authenticated;
grant select, insert, update, delete on table public.recipe_tag to authenticated;
create policy recipe_tag_select on public.recipe_tag for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_tag_insert on public.recipe_tag for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_tag_update on public.recipe_tag for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create policy recipe_tag_delete on public.recipe_tag for delete to authenticated using (household_id in (select private.current_household_ids()));
create trigger recipe_tag_set_updated_at before update on public.recipe_tag for each row execute function private.set_updated_at();
create trigger recipe_tag_broadcast after insert or update or delete on public.recipe_tag for each row execute function private.broadcast_household_change();

alter table public.recipe enable row level security;
revoke all on table public.recipe from public, anon, authenticated;
grant select, insert, update on table public.recipe to authenticated;
create policy recipe_select on public.recipe for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_insert on public.recipe for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_update on public.recipe for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create trigger recipe_set_updated_at before update on public.recipe for each row execute function private.set_updated_at();
create trigger recipe_broadcast after insert or update or delete on public.recipe for each row execute function private.broadcast_household_change();

alter table public.recipe_ingredient enable row level security;
revoke all on table public.recipe_ingredient from public, anon, authenticated;
grant select, insert, delete on table public.recipe_ingredient to authenticated;
create policy recipe_ingredient_select on public.recipe_ingredient for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_ingredient_insert on public.recipe_ingredient for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_ingredient_delete on public.recipe_ingredient for delete to authenticated using (household_id in (select private.current_household_ids()));
create trigger recipe_ingredient_set_updated_at before update on public.recipe_ingredient for each row execute function private.set_updated_at();
create trigger recipe_ingredient_broadcast after insert or update or delete on public.recipe_ingredient for each row execute function private.broadcast_household_change();

alter table public.recipe_tag_link enable row level security;
revoke all on table public.recipe_tag_link from public, anon, authenticated;
grant select, insert, delete on table public.recipe_tag_link to authenticated;
create policy recipe_tag_link_select on public.recipe_tag_link for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_tag_link_insert on public.recipe_tag_link for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_tag_link_delete on public.recipe_tag_link for delete to authenticated using (household_id in (select private.current_household_ids()));
create trigger recipe_tag_link_broadcast after insert or update or delete on public.recipe_tag_link for each row execute function private.broadcast_household_change();

alter table public.recipe_note enable row level security;
revoke all on table public.recipe_note from public, anon, authenticated;
grant select, insert, update on table public.recipe_note to authenticated;
create policy recipe_note_select on public.recipe_note for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_note_insert on public.recipe_note for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_note_update on public.recipe_note for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create trigger recipe_note_set_updated_at before update on public.recipe_note for each row execute function private.set_updated_at();
create trigger recipe_note_broadcast after insert or update or delete on public.recipe_note for each row execute function private.broadcast_household_change();

alter table public.meal_plan_item enable row level security;
revoke all on table public.meal_plan_item from public, anon, authenticated;
grant select, insert, update, delete on table public.meal_plan_item to authenticated;
create policy meal_plan_item_select on public.meal_plan_item for select to authenticated using (household_id in (select private.current_household_ids()));
create policy meal_plan_item_insert on public.meal_plan_item for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy meal_plan_item_update on public.meal_plan_item for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create policy meal_plan_item_delete on public.meal_plan_item for delete to authenticated using (household_id in (select private.current_household_ids()));
create trigger meal_plan_item_set_updated_at before update on public.meal_plan_item for each row execute function private.set_updated_at();
create trigger meal_plan_item_broadcast after insert or update or delete on public.meal_plan_item for each row execute function private.broadcast_household_change();

alter table public.recipe_cook enable row level security;
revoke all on table public.recipe_cook from public, anon, authenticated;
grant select, insert, update on table public.recipe_cook to authenticated;
create policy recipe_cook_select on public.recipe_cook for select to authenticated using (household_id in (select private.current_household_ids()));
create policy recipe_cook_insert on public.recipe_cook for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy recipe_cook_update on public.recipe_cook for update to authenticated using (household_id in (select private.current_household_ids())) with check (household_id in (select private.current_household_ids()));
create trigger recipe_cook_set_updated_at before update on public.recipe_cook for each row execute function private.set_updated_at();
create trigger recipe_cook_broadcast after insert or update or delete on public.recipe_cook for each row execute function private.broadcast_household_change();

-- 5. 消せないタグ。「野菜たっぷり」はおすすめの規則が使う(RC-F05、MP-F02)。
create function private.recipe_tag_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    new.is_protected := false;
    return new;
  end if;
  if old.is_protected then
    raise exception 'recipe_tag_protected' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    new.is_protected := false;
    return new;
  end if;
  -- 消したレシピに残った付け外しは、タグを消すのを止めない
  delete from public.recipe_tag_link as l using public.recipe as r
    where l.household_id = old.household_id and l.tag_id = old.id
      and r.household_id = l.household_id and r.id = l.recipe_id and r.deleted_at is not null;
  return old;
end;
$$;
create trigger recipe_tag_guard before insert or update or delete on public.recipe_tag
  for each row execute function private.recipe_tag_guard();

-- 消したレシピに残ったジャンル・カテゴリは、マスタを消すのを止めない。
create function private.recipe_master_release() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  if tg_table_name = 'recipe_genre' then
    update public.recipe set genre_id = null where household_id = old.household_id and genre_id = old.id and deleted_at is not null;
  else
    update public.recipe set category_id = null where household_id = old.household_id and category_id = old.id and deleted_at is not null;
  end if;
  return old;
end;
$$;
create trigger recipe_genre_release before delete on public.recipe_genre for each row execute function private.recipe_master_release();
create trigger recipe_category_release before delete on public.recipe_category for each row execute function private.recipe_master_release();

-- 世帯の insert(人間の SQL)→ 消せないタグ。seed_shopping_tab と同じく security definer。
create function private.seed_recipe_tag() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- trigger の中の insert なので、recipe_tag_guard は印を落とさない(知らせは insert の1回だけ)
  insert into public.recipe_tag (household_id, name, is_protected) values (new.id, '野菜たっぷり', true) on conflict do nothing;
  return null;
end;
$$;
revoke all on function private.recipe_tag_guard() from public, anon, authenticated;
revoke all on function private.recipe_master_release() from public, anon, authenticated;
revoke all on function private.seed_recipe_tag() from public, anon, authenticated;
create trigger household_seed_recipe_tag after insert on public.household for each row execute function private.seed_recipe_tag();
-- 今ある世帯にも入れる。印は guard を止めて付ける。
insert into public.recipe_tag (household_id, name) select id, '野菜たっぷり' from public.household on conflict do nothing;
alter table public.recipe_tag disable trigger recipe_tag_guard;
update public.recipe_tag set is_protected = true where name = '野菜たっぷり';
alter table public.recipe_tag enable trigger recipe_tag_guard;

-- 6. まとめて書く関数(security invoker: 呼んだ人の RLS が効く)。
create function public.save_recipe(p_household_id uuid, p_id uuid, p_recipe jsonb, p_ingredients jsonb, p_tag_ids uuid[])
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.recipe (id, household_id, name, genre_id, category_id, active_minutes, total_minutes, url, steps)
  values (
    p_id, p_household_id, p_recipe->>'name', (p_recipe->>'genre_id')::uuid, (p_recipe->>'category_id')::uuid,
    (p_recipe->>'active_minutes')::integer, (p_recipe->>'total_minutes')::integer,
    coalesce(p_recipe->>'url', ''), coalesce(p_recipe->>'steps', '')
  )
  on conflict (id) do update set
    name = excluded.name, genre_id = excluded.genre_id, category_id = excluded.category_id,
    active_minutes = excluded.active_minutes, total_minutes = excluded.total_minutes, url = excluded.url, steps = excluded.steps;

  delete from public.recipe_ingredient where household_id = p_household_id and recipe_id = p_id;
  insert into public.recipe_ingredient (household_id, recipe_id, name, amount, unit, sort_order)
  select p_household_id, p_id, x.value->>'name', coalesce(x.value->>'amount', ''), coalesce(x.value->>'unit', ''), x.ordinality
  from jsonb_array_elements(p_ingredients) with ordinality as x;

  delete from public.recipe_tag_link where household_id = p_household_id and recipe_id = p_id;
  insert into public.recipe_tag_link (household_id, recipe_id, tag_id)
  select distinct p_household_id, p_id, t from unnest(p_tag_ids) as t;
end;
$$;

-- 献立を p_recipe_ids にする。p_keep = true は、残る品の「作った」を残す(足す・外す)。false は組み直し(全部を入れ替える)。
create function public.set_meal_plan(p_household_id uuid, p_recipe_ids uuid[], p_keep boolean)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.meal_plan_item
    where household_id = p_household_id and (not p_keep or not (recipe_id = any (p_recipe_ids)));
  insert into public.meal_plan_item (household_id, recipe_id, sort_order)
  select p_household_id, x.id, x.n from unnest(p_recipe_ids) with ordinality as x (id, n)
  on conflict (household_id, recipe_id) do update set sort_order = excluded.sort_order;
end;
$$;

revoke all on function public.save_recipe(uuid, uuid, jsonb, jsonb, uuid[]) from public, anon;
revoke all on function public.set_meal_plan(uuid, uuid[], boolean) from public, anon;
grant execute on function public.save_recipe(uuid, uuid, jsonb, jsonb, uuid[]) to authenticated;
grant execute on function public.set_meal_plan(uuid, uuid[], boolean) to authenticated;
