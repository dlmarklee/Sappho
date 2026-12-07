-- 나와의 채팅: 친구가 아니어도 나 자신에게는 말과 그림 편지를 보낼 수 있어요.
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
drop policy if exists "write to friends" on public.messages;
create policy "write to friends" on public.messages
  for insert to authenticated with check (
    sender = auth.uid() and (recipient = auth.uid() or public.are_friends(sender, recipient))
  );
