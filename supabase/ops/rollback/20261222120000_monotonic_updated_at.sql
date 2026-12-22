-- 取り消し: 20261222120000_monotonic_updated_at.sql
-- 更新時刻を、前の版(取引の開始の時刻 now() だけ)に戻す。データの変更は無い(すでに入った更新時刻はそのまま)。
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;
