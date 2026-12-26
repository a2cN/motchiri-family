-- やること管理(chores): やること(chore)、実施記録(chore_log)、覚書(note)。要件定義 §9。
-- 決まり: ポリシーと権限は 20261109150000_stock_food.sql と同じ形。更新時刻と変更の知らせも、同じ関数の trigger を使う。
-- begin / commit は書かない。メール・ユーザー ID・名前をここに書かない(app/ は public)。

-- やること。due_on は手で決める期限(空でよい)。間隔は期限の候補を計算するためだけに使う。
create table public.chore (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  due_on date,
  interval_count integer check (interval_count between 1 and 999),
  interval_unit text check (interval_unit in ('day', 'week', 'month', 'year')),
  unique (household_id, id),
  check ((interval_count is null) = (interval_unit is null))
);

-- 実施記録。「やった」日。誰がやったかは持たない(CH-F03)。
create table public.chore_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  chore_id uuid not null,
  done_on date not null,
  foreign key (household_id, chore_id) references public.chore (household_id, id) on delete cascade
);
create index chore_log_chore_idx on public.chore_log (household_id, chore_id);

-- 覚書。archived_at があるものは、通常の一覧に出さない(NT-F03)。
create table public.note (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 100),
  body text not null default '' check (char_length(body) <= 10000),
  archived_at timestamptz
);
create index note_household_idx on public.note (household_id);

-- RLS・権限・ポリシー。
alter table public.chore enable row level security;
revoke all on table public.chore from public, anon, authenticated;
grant select, insert, update, delete on table public.chore to authenticated;
create policy chore_select on public.chore
  for select to authenticated using (household_id in (select private.current_household_ids()));
create policy chore_insert on public.chore
  for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy chore_update on public.chore
  for update to authenticated
  using (household_id in (select private.current_household_ids()))
  with check (household_id in (select private.current_household_ids()));
create policy chore_delete on public.chore
  for delete to authenticated using (household_id in (select private.current_household_ids()));

alter table public.chore_log enable row level security;
revoke all on table public.chore_log from public, anon, authenticated;
grant select, insert, update, delete on table public.chore_log to authenticated;
create policy chore_log_select on public.chore_log
  for select to authenticated using (household_id in (select private.current_household_ids()));
create policy chore_log_insert on public.chore_log
  for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy chore_log_update on public.chore_log
  for update to authenticated
  using (household_id in (select private.current_household_ids()))
  with check (household_id in (select private.current_household_ids()));
create policy chore_log_delete on public.chore_log
  for delete to authenticated using (household_id in (select private.current_household_ids()));

alter table public.note enable row level security;
revoke all on table public.note from public, anon, authenticated;
grant select, insert, update, delete on table public.note to authenticated;
create policy note_select on public.note
  for select to authenticated using (household_id in (select private.current_household_ids()));
create policy note_insert on public.note
  for insert to authenticated with check (household_id in (select private.current_household_ids()));
create policy note_update on public.note
  for update to authenticated
  using (household_id in (select private.current_household_ids()))
  with check (household_id in (select private.current_household_ids()));
create policy note_delete on public.note
  for delete to authenticated using (household_id in (select private.current_household_ids()));

-- trigger。
create trigger chore_set_updated_at before update on public.chore for each row execute function private.set_updated_at();
create trigger chore_log_set_updated_at before update on public.chore_log for each row execute function private.set_updated_at();
create trigger note_set_updated_at before update on public.note for each row execute function private.set_updated_at();

create trigger chore_broadcast after insert or update or delete on public.chore for each row execute function private.broadcast_household_change();
create trigger chore_log_broadcast after insert or update or delete on public.chore_log for each row execute function private.broadcast_household_change();
create trigger note_broadcast after insert or update or delete on public.note for each row execute function private.broadcast_household_change();
