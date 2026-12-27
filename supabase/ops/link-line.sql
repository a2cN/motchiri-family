-- LINE のユーザー ID を、メンバーに結びつける。'<...>' は SQL Editor の中でだけ書き換える。
insert into public.notification_targets (user_id, household_id, line_user_id)
select m.user_id, m.household_id, v.line_user_id
from (values ('<1人目のメール>', '<1人目の U で始まる ID>'), ('<2人目のメール>', '<2人目の U で始まる ID>')) as v(email, line_user_id)
join auth.users as u on lower(u.email) = lower(v.email)
join public.member as m on m.user_id = u.id
on conflict (user_id) do update set line_user_id = excluded.line_user_id;

-- 2 になること
select count(*) from public.notification_targets;
