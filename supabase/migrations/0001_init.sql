-- Sappho: 두 사람이 그림 편지와 말을 주고받는 앱의 데이터베이스
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.

-- 1. 프로필: 카카오톡 아이디처럼 각자 고유한 아이디를 하나 가져요
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_.]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);

-- 2. 친구: 아이디로 요청하고, 상대가 받아 주면 대화할 수 있어요
create table if not exists public.friendships (
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

-- 3. 메시지: 말(text) 또는 그림 편지(art)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('text', 'art')),
  body text check (char_length(body) <= 4000),
  title text check (char_length(title) <= 60),
  context text check (char_length(context) <= 1200),
  words text check (char_length(words) <= 3000),
  image_path text,
  created_at timestamptz not null default now()
);
create index if not exists messages_pair_idx on public.messages (sender, recipient, created_at);
create index if not exists messages_recipient_idx on public.messages (recipient, created_at);

-- 4. 읽음: 받은 사람이 몇 단계까지 열었는지 (1 맥락, 2 말, 3 그림)
create table if not exists public.message_reads (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  stage int not null check (stage between 1 and 3),
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- 5. 알림을 받을 기기
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 보안 규칙: 각자 자기 것과 친구와 나눈 것만
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "profiles readable by signed-in users" on public.profiles
  for select to authenticated using (true);
create policy "create own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "edit own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "see own friendships" on public.friendships
  for select to authenticated using (auth.uid() in (requester, addressee));
create policy "send a friend request" on public.friendships
  for insert to authenticated with check (requester = auth.uid() and status = 'pending');
create policy "accept a request sent to me" on public.friendships
  for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
create policy "remove a friendship" on public.friendships
  for delete to authenticated using (auth.uid() in (requester, addressee));

create policy "see my messages" on public.messages
  for select to authenticated using (auth.uid() in (sender, recipient));
create policy "write to friends" on public.messages
  for insert to authenticated with check (sender = auth.uid() and public.are_friends(sender, recipient));
create policy "delete what I sent" on public.messages
  for delete to authenticated using (sender = auth.uid());

create policy "see reads of my messages" on public.message_reads
  for select to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and auth.uid() in (m.sender, m.recipient))
  );
create policy "mark what I received" on public.message_reads
  for insert to authenticated with check (
    user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and m.recipient = auth.uid())
  );
create policy "advance what I received" on public.message_reads
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "manage my devices" on public.push_subscriptions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 그림 저장소: 경로는 보낸사람/받는사람/파일, 두 사람만 열 수 있어요
insert into storage.buckets (id, name, public) values ('letters', 'letters', false)
  on conflict (id) do nothing;

create policy "upload my letters" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'letters' and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "open letters between us" on storage.objects
  for select to authenticated using (
    bucket_id = 'letters' and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2])
  );
create policy "delete my letters" on storage.objects
  for delete to authenticated using (
    bucket_id = 'letters' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 실시간으로 새 편지와 읽음 표시가 보이게
alter publication supabase_realtime add table public.messages, public.message_reads, public.friendships;
