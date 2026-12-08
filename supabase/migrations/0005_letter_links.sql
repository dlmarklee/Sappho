-- 링크로 보내는 편지: 받는 사람이 Sappho에 가입하지 않아도 링크만으로 그림 편지를 열 수 있어요.
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
--
-- 편지마다 링크는 하나. 링크의 열쇠(key)를 아는 사람만 그 편지 하나를 열 수 있어요.
-- 열쇠로 여는 일은 서버 함수 letter 가 대신해요. 이 표는 보낸 사람만 직접 볼 수 있어요.
create table if not exists public.letter_links (
  message_id uuid primary key references public.messages(id) on delete cascade,
  key text not null unique check (char_length(key) between 24 and 64),
  stage int not null default 0 check (stage between 0 and 3),  -- 링크로 몇 단계까지 열었는지
  opened_at timestamptz,                                        -- 링크로 처음 연 때
  created_at timestamptz not null default now()
);

alter table public.letter_links enable row level security;

create policy "see links of letters I sent" on public.letter_links
  for select to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and m.sender = auth.uid())
  );
create policy "make a link for a letter I sent" on public.letter_links
  for insert to authenticated with check (
    stage = 0 and opened_at is null
    and exists (select 1 from public.messages m where m.id = message_id and m.sender = auth.uid() and m.kind = 'art')
  );
create policy "cut a link I made" on public.letter_links
  for delete to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and m.sender = auth.uid())
  );

grant select, insert, delete on public.letter_links to authenticated;
grant all on public.letter_links to service_role;

-- 서버 함수가 편지, 이름, 닳은 자리를 읽고 쓸 수 있게
grant select on public.messages to service_role;
grant all on public.letter_damage to service_role;

alter publication supabase_realtime add table public.letter_links;
