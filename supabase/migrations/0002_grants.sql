-- 새 Supabase 프로젝트는 SQL로 만든 표를 앱에 자동으로 열어 주지 않아요.
-- 로그인한 사람(authenticated)과 서버 함수(service_role)가 표를 쓸 수 있게 허락해요.
-- 누가 어떤 줄을 볼 수 있는지는 0001의 보안 규칙(RLS)이 그대로 지켜요.
grant usage on schema public to authenticated, service_role;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, delete on public.messages to authenticated;
grant select, insert, update on public.message_reads to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

grant all on public.profiles, public.friendships, public.messages, public.message_reads, public.push_subscriptions to service_role;
