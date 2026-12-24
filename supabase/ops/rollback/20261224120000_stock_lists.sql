-- 20261224120000_stock_lists.sql の取り消し。画面も、この migration より前の版に戻すこと。
-- 失うもの: 最初のタブのほかのタブ(行・メモとも)、個数、並べ替え。最初のタブの行・チェック・メモは残る(メモは shopping_memo に写してある)。
-- 戻したあと、いつもの・減ったものは、また自動で載る。
-- 本番に出して家族が使い始めたあとは、この SQL ではなく直しの migration を足す。

drop trigger if exists household_seed_shopping_tab on public.household;
drop trigger if exists shopping_memo_to_tab on public.shopping_memo;
drop trigger if exists item_shopping_sync on public.item;

-- 最初に残っているタブ(世帯ごと)のほかの行は消す
delete from public.shopping_list as s
  where s.tab_id <> (
    select t.id from public.shopping_tab as t
      where t.household_id = s.household_id and t.deleted_at is null
      order by (t.id = t.household_id) desc, t.created_at, t.id limit 1);

drop index if exists public.shopping_list_one_item_per_tab;
alter table public.shopping_list drop column if exists tab_id, drop column if exists quantity, drop column if exists sort_order;
drop table if exists public.shopping_tab;
drop function if exists private.seed_shopping_tab();
drop function if exists private.shopping_memo_to_tab();
drop function if exists private.shopping_tab_after_write();
drop function if exists private.shopping_tab_before_write();

create unique index shopping_list_one_auto_per_item on public.shopping_list (household_id, item_id)
  where deleted_at is null and item_id is not null;

-- 20261114120000_stock_shopping.sql と同じ関数と trigger
create or replace function private.shopping_list_sync_item(p_household_id uuid, p_item_id uuid)
returns void
language plpgsql set search_path = '' as $$
declare
  v_item public.item;
  v_total numeric;
  v_src text;
  v_row public.shopping_list;
begin
  select * into v_item from public.item where household_id = p_household_id and id = p_item_id;
  if not found then
    return;
  end if;

  -- 品物の名前が変わったら、生きている自動の行の名前を直す。
  update public.shopping_list set name = v_item.name
    where household_id = p_household_id and item_id = p_item_id and deleted_at is null and name <> v_item.name;

  if v_item.tracking = 'count' then
    select coalesce(sum(quantity), 0) into v_total from public.item_stock
      where household_id = p_household_id and item_id = p_item_id;
    if v_item.restock_at_count is not null and v_total = 0 then
      v_src := 'out';
    elsif v_item.restock_at_count is not null and v_item.restock_at_count > 0 and v_total <= v_item.restock_at_count then
      v_src := 'low';
    end if;
  else
    if v_item.restock_at_level = 'low' and v_item.stock_level = 'low' then
      v_src := 'low';
    elsif v_item.restock_at_level in ('low', 'out') and v_item.stock_level = 'out' then
      v_src := 'out';
    end if;
  end if;
  if v_src is null and v_item.is_regular then
    v_src := 'regular';
  end if;

  select * into v_row from public.shopping_list
    where household_id = p_household_id and item_id = p_item_id and deleted_at is null;
  if v_src is null then
    -- 載らない: チェックしていず外していない行だけ消す(チェックした行・外した行は残す)。
    if found and not v_row.is_checked and not v_row.is_dismissed then
      update public.shopping_list set deleted_at = now() where id = v_row.id;
    end if;
  elsif found then
    if not v_row.is_checked and not v_row.is_dismissed and v_row.source <> v_src then
      update public.shopping_list set source = v_src where id = v_row.id;
    end if;
  elsif not exists (
    select 1 from public.shopping_list
      where household_id = p_household_id and item_id is null and deleted_at is null and name = v_item.name
  ) then
    insert into public.shopping_list (household_id, item_id, name, source)
      values (p_household_id, p_item_id, v_item.name, v_src)
      on conflict do nothing;
  end if;
end;
$$;

create or replace function private.item_shopping_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.shopping_list_sync_item(new.household_id, new.id);
  return null;
end;
$$;

create or replace function private.item_stock_shopping_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.shopping_list_sync_item(old.household_id, old.item_id);
  else
    perform private.shopping_list_sync_item(new.household_id, new.item_id);
    if tg_op = 'UPDATE' and old.item_id <> new.item_id then
      perform private.shopping_list_sync_item(old.household_id, old.item_id);
    end if;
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
    return new;
  end if;
  if new.deleted_at is not null then
    new.deleted_at := coalesce(old.deleted_at, now());
  end if;
  if old.deleted_at is not null and new.deleted_at is null and new.item_id is not null then
    update public.shopping_list set deleted_at = now()
      where household_id = new.household_id and item_id = new.item_id and deleted_at is null and id <> new.id;
  end if;
  if pg_trigger_depth() = 1 then
    new.prev_stock_level := old.prev_stock_level;
  end if;
  return new;
end;
$$;

create or replace function private.shopping_list_resync() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_item_id uuid;
begin
  if pg_trigger_depth() <> 1 then
    return null;
  end if;
  if not ((old.deleted_at is null and new.deleted_at is not null) or (old.is_dismissed and not new.is_dismissed)) then
    return null;
  end if;
  if new.item_id is not null then
    v_item_id := new.item_id;
  else
    select id into v_item_id from public.item where household_id = new.household_id and name = new.name;
  end if;
  if v_item_id is not null then
    perform private.shopping_list_sync_item(new.household_id, v_item_id);
  end if;
  return null;
end;
$$;

revoke all on function private.shopping_list_sync_item(uuid, uuid) from public, anon, authenticated;
revoke all on function private.item_stock_shopping_sync() from public, anon, authenticated;
revoke all on function private.shopping_list_resync() from public, anon, authenticated;
grant execute on function private.shopping_list_sync_item(uuid, uuid) to authenticated;

create trigger item_shopping_sync
  after insert or update of name, tracking, stock_level, restock_at_count, restock_at_level, is_regular on public.item
  for each row execute function private.item_shopping_sync();
create trigger item_stock_shopping_sync
  after insert or update of quantity, item_id or delete on public.item_stock
  for each row execute function private.item_stock_shopping_sync();
create trigger shopping_list_resync
  after update of deleted_at, is_dismissed on public.shopping_list
  for each row execute function private.shopping_list_resync();

select private.shopping_list_sync_item(household_id, id) from public.item;
