-- 買い物リストのタブ(shopping_tab)、行の個数(quantity)と並び(sort_order)。自動で載せるのをやめる(端末のボタンが insert する)。
-- shopping_list(1行 = 1項目)の名前は変えない: 更新前の版を開いたままの端末も、送信待ちを送れるようにするため。
-- 古い版の端末のために残すもの: shopping_memo(最初のタブのメモと行き来する)、is_dismissed(削除の印に読み替える)、タブ・並びの値の無い insert(最初のタブの一番下)。
-- これまでの migration は書き換えない。begin・commit は書かない。

-- 1. タブ。最初のタブの id は世帯の id と同じにする(更新前の版が端末に残した写しと送信待ちを、サーバーに聞かずに結びつけるため)。
create table public.shopping_tab (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 20),
  memo text not null default '' check (char_length(memo) <= 10000),
  deleted_at timestamptz,
  unique (household_id, id)
);
create index shopping_tab_updated_idx on public.shopping_tab (household_id, updated_at);

comment on table public.shopping_tab is '買い物リストのタブ。deleted_at は削除の印(サーバーの時刻)。タブを消しても行には触れない(印を外せば行ごと戻る)。';
comment on column public.shopping_tab.memo is 'このタブの買い物メモ。全文を1つの値として上書きする(後勝ち)。';

alter table public.shopping_tab enable row level security;
revoke all on table public.shopping_tab from public, anon, authenticated;
grant select, insert, update on table public.shopping_tab to authenticated;
create policy shopping_tab_select on public.shopping_tab
  for select to authenticated using (household_id in (select private.current_household_ids()));
create policy shopping_tab_insert on public.shopping_tab
  for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy shopping_tab_update on public.shopping_tab
  for update to authenticated
  using (household_id in (select private.current_household_ids()))
  with check (household_id in (select private.current_household_ids()));

insert into public.shopping_tab (id, household_id, name, memo)
  select h.id, h.id, '買い物リスト', coalesce(m.body, '')
  from public.household as h left join public.shopping_memo as m on m.household_id = h.id;

-- 2. 自動で載せる仕組みを外す。
drop trigger item_stock_shopping_sync on public.item_stock;
drop trigger shopping_list_resync on public.shopping_list;
drop trigger item_shopping_sync on public.item;
drop function private.item_stock_shopping_sync();
drop function private.shopping_list_resync();

-- 3. 今の行を最初のタブへ。並びは今の画面と同じ(作った順)。外した行は、消した行にする。
alter table public.shopping_list
  add column tab_id uuid,
  add column quantity smallint not null default 1 check (quantity between 1 and 99),
  add column sort_order double precision;
update public.shopping_list as s
  set tab_id = s.household_id, sort_order = o.n,
      deleted_at = case when s.is_dismissed then coalesce(s.deleted_at, now()) else s.deleted_at end
  from (select id, row_number() over (partition by household_id order by created_at, id) as n from public.shopping_list) as o
  where o.id = s.id;
alter table public.shopping_list
  alter column tab_id set not null,
  alter column sort_order set not null,
  add foreign key (household_id, tab_id) references public.shopping_tab (household_id, id) on delete cascade;

-- 1つのタブに同じ品物は1つ。別のタブには入れられる。
drop index public.shopping_list_one_auto_per_item;
create unique index shopping_list_one_item_per_tab on public.shopping_list (household_id, tab_id, item_id)
  where deleted_at is null and item_id is not null;

comment on column public.shopping_list.quantity is '買う個数。在庫登録の個数には使わない。';
comment on column public.shopping_list.sort_order is 'タブの中の並び。小さい順。間に入れるときは、前後の値の真ん中を入れる。';
comment on column public.shopping_list.is_dismissed is '更新前の版の端末だけが書く。true は削除の印、false に戻すと印を外す(shopping_list_before_write)。';

-- 4. 関数。すべて private・search_path = ''・誰にも EXECUTE を与えない(trigger だけが呼ぶ)。
-- 品物の名前の変更 → 載っている行の名前。
create or replace function private.item_shopping_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.shopping_list set name = new.name
    where household_id = new.household_id and item_id = new.id and deleted_at is null and name <> new.name;
  return null;
end;
$$;
create trigger item_shopping_sync
  after update of name on public.item
  for each row execute function private.item_shopping_sync();
drop function private.shopping_list_sync_item(uuid, uuid);

-- 行の書き込みの前。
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

-- タブの書き込みの前: 削除の印の時刻はサーバー。insert では印を受け付けない。
create function private.shopping_tab_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.deleted_at := null;
  elsif new.deleted_at is not null then
    new.deleted_at := coalesce(old.deleted_at, now());
  end if;
  return new;
end;
$$;

-- タブの書き込みの後: タブが1つも無くならないようにし、最初のタブのメモを shopping_memo(更新前の版の端末が読む)に写す。
create function private.shopping_tab_after_write() returns trigger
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

-- 更新前の版の端末が書いたメモ → 最初のタブ。
create function private.shopping_memo_to_tab() returns trigger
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

-- household の insert → 最初のタブ。household の insert は人間の SQL なので security definer(seed_shopping_memo と同じ)。
create function private.seed_shopping_tab() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shopping_tab (id, household_id, name) values (new.id, new.id, '買い物リスト') on conflict do nothing;
  return null;
end;
$$;

revoke all on function private.item_shopping_sync() from public, anon, authenticated;
revoke all on function private.shopping_list_before_write() from public, anon, authenticated;
revoke all on function private.shopping_tab_before_write() from public, anon, authenticated;
revoke all on function private.shopping_tab_after_write() from public, anon, authenticated;
revoke all on function private.shopping_memo_to_tab() from public, anon, authenticated;
revoke all on function private.seed_shopping_tab() from public, anon, authenticated;

-- 5. trigger。
create trigger shopping_tab_before_write before insert or update on public.shopping_tab for each row execute function private.shopping_tab_before_write();
create trigger shopping_tab_set_updated_at before update on public.shopping_tab for each row execute function private.set_updated_at();
create trigger shopping_tab_after_write after insert or update of memo, deleted_at on public.shopping_tab for each row execute function private.shopping_tab_after_write();
create trigger shopping_tab_broadcast after insert or update or delete on public.shopping_tab for each row execute function private.broadcast_household_change();
create trigger shopping_memo_to_tab after update of body on public.shopping_memo for each row execute function private.shopping_memo_to_tab();
create trigger household_seed_shopping_tab after insert on public.household for each row execute function private.seed_shopping_tab();

comment on function private.shopping_list_before_write() is '削除の印はサーバーの時刻。印が外れて戻る行は、同じタブの同じ品物のほかの行に印を付けて勝つ。品物の無くなった行が戻るときは手入力の行にする。タブ・並びの無い insert は最初のタブの一番下。is_dismissed(更新前の版)は削除の印に読み替える。';
comment on function private.shopping_tab_after_write() is '生きているタブが1つも無くなったら空の「買い物リスト」を作る。最初のタブのメモを shopping_memo に写す(shopping_tab の書き込みが shopping_memo を変える)。';
comment on function private.shopping_memo_to_tab() is '更新前の版の端末が書いた shopping_memo を、最初のタブのメモに写す。';
