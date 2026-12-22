-- 更新時刻(updated_at)を、行ごとに必ず前の値より進める。
-- 端末は「更新時刻の新しい方が勝つ」で写しを直す(ADR 0004)。now() は取引の開始の時刻で、
-- サーバーの時計が戻ったり、先に始まった取引が後から確定したりすると、後の変更に古い時刻が付き、
-- 端末がその変更を捨てる(負荷の高い WSL2 で時計が 1.8 秒ずつ戻り、品物の削除の「元に戻す」が画面に出なかった)。
-- 前の値より 1 マイクロ秒は進めることで、同じ行の変更の順番と時刻の順番がいつもそろう。
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := greatest(now(), old.updated_at + interval '1 microsecond');
  return new;
end
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;
