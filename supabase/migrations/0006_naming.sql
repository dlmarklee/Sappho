-- 받는 사람이 그림의 이름을 지어요
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
--
-- 보내는 사람은 그림과 맥락과 설명만 건네고, 그림이 무엇인지 정하는 이름은 받는 사람이 지어요.
--   · 그림 단계까지 열어 본 받는 사람만 지을 수 있어요.
--   · 한 번 지은 이름은 바꿀 수 없어요.
--   · 링크로 연 사람은 서버 함수 letter 가 대신 저장해요.
-- 예전에 보내는 사람이 붙인 제목(title)은 그대로 남아요.

alter table public.messages add column if not exists named text check (char_length(named) between 1 and 60);
alter table public.messages add column if not exists named_at timestamptz;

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
  if m.named is not null then raise exception 'already_named'; end if;
  if coalesce((select stage from public.message_reads where message_id = p_message and user_id = auth.uid()), 0) < 3 then
    raise exception 'not_seen';
  end if;
  update public.messages set named = n, named_at = now() where id = p_message;
  return n;
end $$;

revoke all on function public.name_letter(uuid, text) from public;
grant execute on function public.name_letter(uuid, text) to authenticated;
