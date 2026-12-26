-- 20261226140000_chores.sql の取り消し。存在しないものを消そうとしても失敗しない形(if exists)。
-- 失うもの: やること・実施記録・覚書の全部。戻せない。
-- 本番に出して家族が使い始めたあとは、この SQL ではなく直しの migration を足す。

-- テーブルを消すと、そのテーブルの trigger とポリシーも消える。
drop table if exists public.chore_log;
drop table if exists public.chore;
drop table if exists public.note;
