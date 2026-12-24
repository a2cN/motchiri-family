-- 20261225120000_stock_route.sql の取り消し。画面も、この migration より前の版に戻すこと。
-- 失うもの: 「日用品」のまとまりの場所。ジャンルの並びは、今の順のまま整数に振り直す(品物・在庫・買い物リストには触れない)。
-- 生きているタブが無い世帯には、空の「買い物リスト」を作る(前の版は、タブが1つはある前提で動く)。

delete from public.genre where is_supply;
drop index if exists public.genre_one_supply;
alter table public.genre drop column if exists is_supply;
update public.genre as g set sort_order = o.n
  from (select id, row_number() over (partition by household_id order by sort_order, created_at, id) as n from public.genre) as o
  where o.id = g.id;
alter table public.genre alter column sort_order type integer;

create or replace function private.seed_household_masters(p_household_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.location (household_id, name, sort_order) values
    (p_household_id, '冷蔵庫', 1),
    (p_household_id, '冷凍庫', 2),
    (p_household_id, '野菜室', 3),
    (p_household_id, '棚', 4)
  on conflict (household_id, name) do nothing;

  insert into public.genre (household_id, name, default_location_id, sort_order)
  select p_household_id, g.name, l.id, g.sort_order
  from (values
    ('野菜・果物', '冷蔵庫', 1),
    ('肉', '冷蔵庫', 2),
    ('魚', '冷蔵庫', 3),
    ('卵・乳製品', '冷蔵庫', 4),
    ('冷凍食品', '冷凍庫', 5),
    ('主食(米・パン・麺)', '棚', 6),
    ('調味料', '棚', 7),
    ('飲み物', '棚', 8),
    ('お菓子', '棚', 9),
    ('その他', '棚', 10)
  ) as g (name, location_name, sort_order)
  join public.location as l on l.household_id = p_household_id and l.name = g.location_name
  on conflict (household_id, name) do nothing;

  insert into public.unit (household_id, name, is_countable, sort_order) values
    (p_household_id, '個', true, 1),
    (p_household_id, '本', true, 2),
    (p_household_id, 'パック', true, 3),
    (p_household_id, '袋', true, 4),
    (p_household_id, '枚', true, 5),
    (p_household_id, 'g', false, 6),
    (p_household_id, 'ml', false, 7)
  on conflict (household_id, name) do nothing;
end
$$;

create or replace function private.shopping_list_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.deleted_at := null;
    new.prev_stock_level := null;
    -- 更新前の版の端末: タブと並びの値が無い → 最初のタブの一番下
    if new.tab_id is null then
      select id into new.tab_id from public.shopping_tab
        where household_id = new.household_id and deleted_at is null
        order by (id = household_id) desc, created_at, id limit 1;
    end if;
    if new.sort_order is null then
      select coalesce(max(sort_order), 0) + 1 into new.sort_order from public.shopping_list
        where household_id = new.household_id and tab_id = new.tab_id and deleted_at is null;
    end if;
    return new;
  end if;
  -- 更新前の版の端末の「外す」と「元に戻す」
  if new.is_dismissed and not old.is_dismissed then
    new.deleted_at := now();
  elsif old.is_dismissed and not new.is_dismissed then
    new.deleted_at := null;
  end if;
  if new.deleted_at is not null then
    new.deleted_at := coalesce(old.deleted_at, now());
  end if;
  if new.deleted_at is null and new.item_id is null and new.source in ('regular', 'low', 'out') then
    new.source := 'manual';
  end if;
  if old.deleted_at is not null and new.deleted_at is null and new.item_id is not null then
    update public.shopping_list set deleted_at = now()
      where household_id = new.household_id and tab_id = new.tab_id and item_id = new.item_id and deleted_at is null and id <> new.id;
  end if;
  if pg_trigger_depth() = 1 then
    new.prev_stock_level := old.prev_stock_level;
  end if;
  return new;
end;
$$;

create or replace function private.shopping_tab_after_write() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_memo text;
begin
  select memo into v_memo from public.shopping_tab
    where household_id = new.household_id and deleted_at is null
    order by (id = household_id) desc, created_at, id limit 1;
  if not found then
    insert into public.shopping_tab (household_id, name) values (new.household_id, '買い物リスト');
    return null; -- 足した行の trigger が、この下と同じことをする
  end if;
  update public.shopping_memo set body = v_memo where household_id = new.household_id and body <> v_memo;
  return null;
end;
$$;

create or replace function private.shopping_memo_to_tab() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.shopping_tab set memo = new.body
    where memo <> new.body and id = (
      select id from public.shopping_tab
        where household_id = new.household_id and deleted_at is null
        order by (id = household_id) desc, created_at, id limit 1);
  return null;
end;
$$;

insert into public.shopping_tab (household_id, name)
  select h.id, '買い物リスト' from public.household as h
  where not exists (select 1 from public.shopping_tab as t where t.household_id = h.id and t.deleted_at is null);
