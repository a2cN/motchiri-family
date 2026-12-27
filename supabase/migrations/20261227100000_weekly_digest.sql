-- 週次通知(weekly_digest): 宛先と送信ログ。要件定義 PT-07・CH-N01、ADR 0003。
-- begin / commit は書かない。メール・ユーザー ID・名前をここに書かない(app/ は public)。

-- 宛先。メンバーと LINE のユーザー ID の対応。行は人間が SQL エディタで入れる。
-- クライアント(anon・authenticated)には権限もポリシーも与えない。
create table public.notification_targets (
  user_id uuid primary key references public.member (user_id) on delete cascade,
  household_id uuid not null references public.household (id) on delete cascade,
  line_user_id text not null unique check (line_user_id ~ '^U[0-9a-f]{32}$'),
  created_at timestamptz not null default now()
);

alter table public.notification_targets enable row level security;
revoke all on table public.notification_targets from public, anon, authenticated;
grant select on table public.notification_targets to service_role;

-- 送信ログ。1回の試みで1行。message は、1時間後の再送で同じ本文を使うために持つ。
-- 画面は、直近の sent_for に成功していない宛先があるときに警告を出す(OD-weekly-digest-03)。
create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  user_id uuid not null,
  sent_for date not null,
  ok boolean not null,
  status integer,
  message text not null,
  created_at timestamptz not null default now()
);
create index notification_log_household_idx on public.notification_log (household_id, sent_for desc);

alter table public.notification_log enable row level security;
revoke all on table public.notification_log from public, anon, authenticated;
grant select on table public.notification_log to authenticated;
grant select, insert on table public.notification_log to service_role;
create policy notification_log_select on public.notification_log
  for select to authenticated using (household_id in (select private.current_household_ids()));

-- Edge Function がやることを読む。
grant select on table public.chore to service_role;
