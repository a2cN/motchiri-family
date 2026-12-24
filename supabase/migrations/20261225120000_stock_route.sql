-- 買い物リストをジャンルの順に並べる(genre の並び順を画面で変える・「日用品」のまとまり)。タブが1つも無い状態を許す。
-- これまでの migration は書き換えない。begin・commit は書かない。

-- 1. ジャンルの並び。間に入れるときは前後の値の真ん中を入れる(shopping_list.sort_order と同じ決まり)ので、小数にする。
alter table public.genre alter column sort_order type double precision;
-- 日用品のジャンルは自由入力(item.supply_genre)で、マスタに無い。並び順の中の「日用品」の場所だけを、目印つきの1行で持つ。
alter table public.genre add column is_supply boolean not null default false;
create unique index genre_one_supply on public.genre (household_id) where is_supply;
comment on column public.genre.sort_order is '並び。小さい順。食材のジャンルの選択肢と、買い物リストのまとまりの順。';
comment on column public.genre.is_supply is 'true は「日用品」のまとまりの場所を表す行(世帯に1つ)。食材のジャンルとしては出さない。';

insert into public.genre (household_id, name, sort_order, is_supply)
  select h.id, '日用品', 0, true from public.household as h
  on conflict (household_id, name) do nothing;

-- 今ある世帯の並びを、最初の順にそろえる。最初の一覧に無いジャンルは「その他」の手前に、今の順のまま。
update public.genre as g set sort_order = o.n
  from (
    select x.id, row_number() over (partition by x.household_id order by coalesce(p.n, 10.5), x.sort_order, x.created_at, x.id) as n
    from public.genre as x
    left join (values
      ('野菜・果物', 1), ('魚', 2), ('肉', 3), ('調味料', 4), ('卵・乳製品', 5), ('お菓子', 6), ('冷凍食品', 7),
      ('主食(米・パン・麺)', 8), ('飲み物', 9), ('日用品', 10), ('その他', 11)
    ) as p (name, n) on p.name = x.name
  ) as o
  where o.id = g.id and g.sort_order <> o.n;

-- 新しい世帯の初期マスタ(20261109150000 の関数の、ジャンルの順と「日用品」だけを変えたもの)。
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

  insert into public.genre (household_id, name, default_location_id, sort_order, is_supply)
  select p_household_id, g.name, l.id, g.sort_order, g.location_name is null
  from (values
    ('野菜・果物', '冷蔵庫', 1),
    ('魚', '冷蔵庫', 2),
    ('肉', '冷蔵庫', 3),
    ('調味料', '棚', 4),
    ('卵・乳製品', '冷蔵庫', 5),
    ('お菓子', '棚', 6),
    ('冷凍食品', '冷凍庫', 7),
    ('主食(米・パン・麺)', '棚', 8),
    ('飲み物', '棚', 9),
    ('日用品', null, 10),
    ('その他', '棚', 11)
  ) as g (name, location_name, sort_order)
  left join public.location as l on l.household_id = p_household_id and l.name = g.location_name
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

-- 2. 買い物リストが1つも無い状態を許す(空の「買い物リスト」を自動で作らない)。
-- 更新前の版の端末(タブを知らない)が、そのとき品物やメモを書いたら、受け取るタブを作る(書いたものを失わないため)。
create or replace function private.shopping_tab_after_write() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_memo text;
begin
  select memo into v_memo from public.shopping_tab
    where household_id = new.household_id and deleted_at is null
    order by (id = household_id) desc, created_at, id limit 1;
  v_memo := coalesce(v_memo, '');
  update public.shopping_memo set body = v_memo where household_id = new.household_id and body <> v_memo;
  return null;
end;
$$;

create or replace function private.shopping_memo_to_tab() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_tab uuid;
begin
  select id into v_tab from public.shopping_tab
    where household_id = new.household_id and deleted_at is null
    order by (id = household_id) desc, created_at, id limit 1;
  if found then
    update public.shopping_tab set memo = new.body where id = v_tab and memo <> new.body;
  elsif new.body <> '' then
    insert into public.shopping_tab (household_id, name, memo) values (new.household_id, '買い物リスト', new.body);
  end if;
  return null;
end;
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
      if new.tab_id is null then
        insert into public.shopping_tab (household_id, name) values (new.household_id, '買い物リスト') returning id into new.tab_id;
      end if;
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

comment on function private.shopping_tab_after_write() is '最初のタブのメモを shopping_memo に写す(shopping_tab の書き込みが shopping_memo を変える)。生きているタブが無ければ空にする。';
comment on function private.shopping_memo_to_tab() is '更新前の版の端末が書いた shopping_memo を、最初のタブのメモに写す。生きているタブが無ければ作る。';
