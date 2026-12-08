-- 그림 편지 보관함과 링크로 보내기
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
--
-- 편지는 먼저 보관함에 만들어 두고, 보낼 때마다 그 순간의 모습을 복사해서 보내요.
--   · 대화방으로 보내면: 친구(또는 나)에게 가는 메시지 한 통
--   · 링크로 보내면: 받는 사람이 정해지지 않은 메시지 한 통 + 그 메시지를 여는 열쇠
-- 보관함 편지를 나중에 고쳐도 이미 보낸 편지는 바뀌지 않아요.
-- 속마음은 여기에도 저장하지 않아요.

-- 1. 보관함: 내 편지는 나만 봐요
create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text check (char_length(title) <= 60),
  context text check (char_length(context) <= 1200),
  words text check (char_length(words) <= 3000),
  image_path text,
  fragile boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists letters_owner_idx on public.letters (owner, updated_at desc);
alter table public.letters enable row level security;
create policy "my letter box" on public.letters
  for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update, delete on public.letters to authenticated;
grant all on public.letters to service_role;

-- 2. 보낸 편지가 어느 보관함 편지에서 왔는지 (보관함 편지를 지워도 보낸 편지는 남아요)
alter table public.messages add column if not exists letter_id uuid references public.letters(id) on delete set null;

-- 3. 링크로 보낸 편지는 받는 사람이 없어요 (그림 편지만)
alter table public.messages alter column recipient drop not null;
alter table public.messages drop constraint if exists messages_link_only_art;
alter table public.messages add constraint messages_link_only_art check (recipient is not null or kind = 'art');
drop policy if exists "write to friends" on public.messages;
create policy "write to friends" on public.messages
  for insert to authenticated with check (
    sender = auth.uid() and (recipient is null or recipient = auth.uid() or public.are_friends(sender, recipient))
  );

-- 4. 링크의 열쇠: 열쇠를 아는 사람만 그 편지 하나를 열어요. 여는 일은 서버 함수 letter 가 해요.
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
grant all on public.messages, public.letter_damage to service_role;

alter publication supabase_realtime add table public.letter_links;
