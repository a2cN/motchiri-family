-- がんばる(goals。ADR 0019): カレンダー・スタンプ・記録・月の目標。
-- 読むのは世帯、書くのは作った人(owner_id)だけ。子の owner_id は複合の外部キーで親と同じ値しか入らない。
-- これまでの migration は書き換えない。begin・commit は書かない。

-- 1. 表。
create table public.goal_calendar (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 30),
  archived_at timestamptz,
  celebrated_month date check (extract(day from celebrated_month) = 1),
  unique (household_id, id, owner_id)
);
create table public.stamp (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  -- 1文でひな形を入れても、渡した順に並ぶ
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  calendar_id uuid not null,
  emoji text not null check (char_length(emoji) between 1 and 16),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 30),
  points integer not null check (points between -100 and 100 and points <> 0),
  deleted_at timestamptz,
  unique (household_id, id, calendar_id),
  foreign key (household_id, calendar_id, owner_id) references public.goal_calendar (household_id, id, owner_id) on delete cascade
);
create index stamp_calendar_idx on public.stamp (household_id, calendar_id);
create table public.stamp_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  calendar_id uuid not null,
  stamp_id uuid not null,
  logged_on date not null,
  -- trigger がスタンプの点を写す
  points integer not null,
  memo text not null default '' check (char_length(memo) <= 500),
  deleted_at timestamptz,
  foreign key (household_id, calendar_id, owner_id) references public.goal_calendar (household_id, id, owner_id) on delete cascade,
  foreign key (household_id, stamp_id, calendar_id) references public.stamp (household_id, id, calendar_id) on delete cascade
);
create index stamp_log_month_idx on public.stamp_log (household_id, calendar_id, logged_on);
create table public.monthly_target (
  household_id uuid not null references public.household (id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  calendar_id uuid not null,
  month date not null check (extract(day from month) = 1),
  points integer not null check (points between 1 and 9999),
  primary key (calendar_id, month),
  foreign key (household_id, calendar_id, owner_id) references public.goal_calendar (household_id, id, owner_id) on delete cascade
);

-- 2. RLS・権限・ポリシー(静的な検査が表ごとの文を読むので、書き下す)。
alter table public.goal_calendar enable row level security;
revoke all on table public.goal_calendar from public, anon, authenticated;
grant select, insert, update, delete on table public.goal_calendar to authenticated;
create policy goal_calendar_select on public.goal_calendar for select to authenticated using (household_id in (select private.current_household_ids()));
create policy goal_calendar_insert on public.goal_calendar for insert to authenticated with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create policy goal_calendar_update on public.goal_calendar for update to authenticated using (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids())) with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create policy goal_calendar_delete on public.goal_calendar for delete to authenticated using (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create trigger goal_calendar_set_updated_at before update on public.goal_calendar for each row execute function private.set_updated_at();
create trigger goal_calendar_broadcast after insert or update or delete on public.goal_calendar for each row execute function private.broadcast_household_change();

alter table public.stamp enable row level security;
revoke all on table public.stamp from public, anon, authenticated;
grant select, insert, update on table public.stamp to authenticated;
create policy stamp_select on public.stamp for select to authenticated using (household_id in (select private.current_household_ids()));
create policy stamp_insert on public.stamp for insert to authenticated with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create policy stamp_update on public.stamp for update to authenticated using (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids())) with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create trigger stamp_set_updated_at before update on public.stamp for each row execute function private.set_updated_at();
create trigger stamp_broadcast after insert or update or delete on public.stamp for each row execute function private.broadcast_household_change();

alter table public.stamp_log enable row level security;
revoke all on table public.stamp_log from public, anon, authenticated;
grant select, insert, update on table public.stamp_log to authenticated;
create policy stamp_log_select on public.stamp_log for select to authenticated using (household_id in (select private.current_household_ids()));
create policy stamp_log_insert on public.stamp_log for insert to authenticated with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create policy stamp_log_update on public.stamp_log for update to authenticated using (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids())) with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create trigger stamp_log_set_updated_at before update on public.stamp_log for each row execute function private.set_updated_at();
create trigger stamp_log_broadcast after insert or update or delete on public.stamp_log for each row execute function private.broadcast_household_change();

alter table public.monthly_target enable row level security;
revoke all on table public.monthly_target from public, anon, authenticated;
grant select, insert, update on table public.monthly_target to authenticated;
create policy monthly_target_select on public.monthly_target for select to authenticated using (household_id in (select private.current_household_ids()));
create policy monthly_target_insert on public.monthly_target for insert to authenticated with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create policy monthly_target_update on public.monthly_target for update to authenticated using (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids())) with check (owner_id = (select auth.uid()) and household_id in (select private.current_household_ids()));
create trigger monthly_target_set_updated_at before update on public.monthly_target for each row execute function private.set_updated_at();
create trigger monthly_target_broadcast after insert or update or delete on public.monthly_target for each row execute function private.broadcast_household_change();

-- 3. DB が断ること。日付と月は日本時間。
-- 記録: 未来の日は不可。点はスタンプから写す。後から変えられるのはメモと消した印だけ。
create function private.stamp_log_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.household_id, new.owner_id, new.calendar_id, new.stamp_id, new.logged_on, new.points, new.created_at)
      is distinct from (old.household_id, old.owner_id, old.calendar_id, old.stamp_id, old.logged_on, old.points, old.created_at) then
      raise exception 'stamp_log_fixed' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.logged_on > (now() at time zone 'Asia/Tokyo')::date then
    raise exception 'stamp_log_future' using errcode = '23514';
  end if;
  -- 見えないスタンプ(別の世帯)は null になり、not null で断る
  new.points := (select s.points from public.stamp as s where s.id = new.stamp_id);
  return new;
end;
$$;
create trigger stamp_log_guard before insert or update on public.stamp_log for each row execute function private.stamp_log_guard();

-- 目標: 端末から書けるのは今月の行だけ(過去の月の判定を動かさない)。過去の行を今月へ付け替えるのも断る。
create function private.monthly_target_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.month <> date_trunc('month', now() at time zone 'Asia/Tokyo')::date
    or (tg_op = 'UPDATE' and (old.month, old.calendar_id) is distinct from (new.month, new.calendar_id)) then
    raise exception 'monthly_target_not_current' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger monthly_target_guard before insert or update on public.monthly_target for each row execute function private.monthly_target_guard();
revoke all on function private.stamp_log_guard() from public, anon, authenticated;
revoke all on function private.monthly_target_guard() from public, anon, authenticated;

-- 4. 月の合計(見る人の RLS が効く)。
create view public.goal_month_total with (security_invoker = true) as
  select household_id, calendar_id, date_trunc('month', logged_on)::date as month, sum(points)::integer as total, count(*)::integer as records
  from public.stamp_log where deleted_at is null
  group by household_id, calendar_id, date_trunc('month', logged_on)::date;
revoke all on table public.goal_month_total from public, anon, authenticated;
grant select on table public.goal_month_total to authenticated;

-- 5. まとめて書く関数(security invoker: 呼んだ人の RLS が効く)。
-- 今月の目標を入れる・直す。月は端末の時計ではなく、ここで決める。
create function public.set_goal_target(p_calendar_id uuid, p_points integer)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.monthly_target (household_id, owner_id, calendar_id, month, points)
  select c.household_id, c.owner_id, c.id, date_trunc('month', now() at time zone 'Asia/Tokyo')::date, p_points
  from public.goal_calendar as c where c.id = p_calendar_id
  on conflict (calendar_id, month) do update set points = excluded.points;
end;
$$;

-- カレンダー・最初の目標・ひな形をまとめて作る。同じ id の押し直しは何もしない。
create function public.create_goal_calendar(p_household_id uuid, p_id uuid, p_name text, p_target integer, p_stamps jsonb)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.goal_calendar (id, household_id, name) values (p_id, p_household_id, p_name) on conflict (id) do nothing;
  if not found then
    return;
  end if;
  perform public.set_goal_target(p_id, p_target);
  insert into public.stamp (household_id, calendar_id, emoji, name, points)
  select p_household_id, p_id, x.value->>'emoji', x.value->>'name', (x.value->>'points')::integer
  from jsonb_array_elements(p_stamps) with ordinality as x order by x.ordinality;
end;
$$;

revoke all on function public.set_goal_target(uuid, integer) from public, anon;
revoke all on function public.create_goal_calendar(uuid, uuid, text, integer, jsonb) from public, anon;
grant execute on function public.set_goal_target(uuid, integer) to authenticated;
grant execute on function public.create_goal_calendar(uuid, uuid, text, integer, jsonb) to authenticated;
