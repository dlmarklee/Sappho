-- 그림으로 답하기: 받은 그림 편지에 받는 사람도 그림으로 답해요
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
--
--   · 앱에서 답하면: 보통의 그림 편지 한 통이 되고, 어느 편지에 대한 답인지(reply_to)를 기억해요.
--   · 링크로 연 사람이 답하면: 가입하지 않았으니 메시지가 아니라 link_replies 에 남고,
--     처음 편지를 보낸 사람만 볼 수 있어요. 저장은 서버 함수 letter 가 대신 해요.

-- 1. 앱 안의 답장: 어느 편지에 대한 답인지 (원래 편지를 지워도 답장은 남아요)
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;

-- 2. 링크로 받은 사람이 그림으로 답한 것
create table if not exists public.link_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  context text check (char_length(context) <= 1200),
  image_path text not null,
  created_at timestamptz not null default now()
);
create index if not exists link_replies_message_idx on public.link_replies (message_id, created_at);
alter table public.link_replies enable row level security;
create policy "see replies to letters I sent" on public.link_replies
  for select to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and m.sender = auth.uid())
  );
create policy "delete replies to letters I sent" on public.link_replies
  for delete to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and m.sender = auth.uid())
  );
grant select, delete on public.link_replies to authenticated;
grant all on public.link_replies to service_role;

alter publication supabase_realtime add table public.link_replies;
