-- 그림으로 답하기: 받은 그림 편지에 받는 사람도 그림으로 답해요
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
--
--   · 답장은 보통의 그림 편지 한 통이고, 어느 편지에 대한 답인지(reply_to)를 기억해요.
--   · 답장으로 온 그림에는 아무도 이름을 짓지 않아요. 이름 없는 그림 편지로 끝나요.
--   · 받은 편지에는 이름과 그림 중 하나로만 답해요.
--   · 링크로 받은 사람은 가입하지 않았으니 그림으로 답할 수 없어요. 링크 화면에서 가입을 안내해요.

-- 1. 어느 편지에 대한 답인지 (원래 편지를 지워도 답장은 남아요)
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;

-- 2. 이름 짓기: 답장으로 온 그림은 이름을 지을 수 없어요 (0006 의 name_letter 를 고쳐요)
create or replace function public.name_letter(p_message uuid, p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare
  m public.messages;
  n text := btrim(coalesce(p_name, ''));
begin
  if char_length(n) < 1 or char_length(n) > 60 then raise exception 'bad_name'; end if;
  select * into m from public.messages where id = p_message;
  if m.id is null or m.kind <> 'art' or m.recipient is distinct from auth.uid() or m.sender = auth.uid() then
    raise exception 'forbidden';
  end if;
  if m.reply_to is not null then raise exception 'is_reply'; end if;
  if m.named is not null then raise exception 'already_named'; end if;
  if exists (select 1 from public.messages r where r.reply_to = p_message) then raise exception 'replied'; end if;
  if coalesce((select stage from public.message_reads where message_id = p_message and user_id = auth.uid()), 0) < 3 then
    raise exception 'not_seen';
  end if;
  update public.messages set named = n, named_at = now() where id = p_message;
  return n;
end $$;

revoke all on function public.name_letter(uuid, text) from public;
grant execute on function public.name_letter(uuid, text) to authenticated;

-- 3. 이름과 그림 답장은 둘 중 하나만
--   · 그림으로 답하려면: 내가 받은 편지이고, 아직 이름이 없고, 답장 그림이 아니어야 해요. 답장은 한 통만.
--   · 이름을 지으려면: 아직 그림으로 답하지 않았어야 해요 (위 name_letter 에서 확인해요).
create or replace function public.can_reply(p_orig uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.messages o
    where o.id = p_orig and o.kind = 'art' and o.recipient = auth.uid() and o.sender = p_to
      and o.named is null and o.reply_to is null
  );
$$;
create unique index if not exists messages_one_reply on public.messages (reply_to) where reply_to is not null;
drop policy if exists "write to friends" on public.messages;
create policy "write to friends" on public.messages
  for insert to authenticated with check (
    sender = auth.uid()
    and (recipient is null or recipient = auth.uid() or public.are_friends(sender, recipient))
    and (reply_to is null or public.can_reply(reply_to, recipient))
  );
