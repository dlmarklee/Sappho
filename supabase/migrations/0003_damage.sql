-- 그림의 훼손: 받는 사람이 똑바로 보려 할수록 그림이 닳고, 되돌아오지 않아요.
-- 보내는 사람이 편지마다 켜고 끌 수 있어요 (fragile = 닳는 편지)
alter table public.messages add column if not exists fragile boolean not null default false;

-- 편지마다 훼손 지도 하나 (칸마다 0~255, base64)
create table if not exists public.letter_damage (
  message_id uuid primary key references public.messages(id) on delete cascade,
  w int not null check (w between 1 and 200),
  h int not null check (h between 1 and 400),
  cells text not null check (char_length(cells) <= 120000),
  level real not null default 0 check (level between 0 and 1),
  updated_at timestamptz not null default now()
);

alter table public.letter_damage enable row level security;

-- 두 사람 모두 지금 얼마나 닳았는지 볼 수 있어요
create policy "see damage of our letters" on public.letter_damage
  for select to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and auth.uid() in (m.sender, m.recipient))
  );
-- 닳게 할 수 있는 건 받은 사람뿐이고, 보낸 사람이 '닳는 편지'로 보낸 경우만이에요
create policy "wear a letter I received" on public.letter_damage
  for insert to authenticated with check (
    exists (select 1 from public.messages m where m.id = message_id and m.recipient = auth.uid() and m.fragile)
  );
create policy "keep wearing a letter I received" on public.letter_damage
  for update to authenticated using (
    exists (select 1 from public.messages m where m.id = message_id and m.recipient = auth.uid() and m.fragile)
  ) with check (
    exists (select 1 from public.messages m where m.id = message_id and m.recipient = auth.uid() and m.fragile)
  );

-- 되돌릴 수 없게: 훼손 정도는 줄어들지 않아요
create or replace function public.letter_damage_only_grows()
returns trigger language plpgsql as $$
begin
  if new.level < old.level then
    raise exception 'damage cannot be undone';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists letter_damage_only_grows on public.letter_damage;
create trigger letter_damage_only_grows before update on public.letter_damage
  for each row execute function public.letter_damage_only_grows();

grant select, insert, update on public.letter_damage to authenticated;
grant all on public.letter_damage to service_role;

alter publication supabase_realtime add table public.letter_damage;
