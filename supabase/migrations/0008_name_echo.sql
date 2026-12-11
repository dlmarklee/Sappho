-- 이름의 메아리: 받는 사람이 장면에 이름을 지어 주면, Claude가 그 이름을 소리가 닮은 다른 말들로
-- 조금씩 미끄러뜨려요. 대화방 가운데에 시스템 문구처럼 한 번 떠오르고, 그 자리에 흐린 기록으로 남아요.
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
--
--   · 이름이 지어진 편지에만, 한 번만 저장할 수 있어요. 바꿀 수 없어요.
--   · 이름이 여러 방향으로 읽히지 않으면 빈 목록([])으로 남겨서 말놀이를 하지 않아요.
--   · 이 파일은 다시 Run 해도 괜찮아요 (기준을 바꾼 뒤 빈 목록을 다시 채울 수 있게 고쳤어요).
--   · 보낸 사람이나 받는 사람만 저장할 수 있어요.

alter table public.messages add column if not exists name_echo jsonb;

create or replace function public.set_name_echo(p_message uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m public.messages;
  n int;
begin
  if jsonb_typeof(p_lines) <> 'array' then raise exception 'bad_lines'; end if;
  n := jsonb_array_length(p_lines);
  if n = 1 or n > 10 then raise exception 'bad_lines'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') not between 1 and 60) then
    raise exception 'bad_lines';
  end if;
  select * into m from public.messages where id = p_message;
  if m.id is null or (auth.uid() is distinct from m.sender and auth.uid() is distinct from m.recipient) then raise exception 'forbidden'; end if;
  if m.named is null then raise exception 'not_named'; end if;
  -- 이미 말놀이가 있으면 그대로. "안 함"(빈 목록)으로 남은 건 새 기준으로 다시 만든 말놀이로 바꿀 수 있어요.
  if m.name_echo is not null and jsonb_array_length(m.name_echo) > 0 then return m.name_echo; end if;
  update public.messages set name_echo = p_lines where id = p_message;
  return p_lines;
end $$;

revoke all on function public.set_name_echo(uuid, jsonb) from public;
grant execute on function public.set_name_echo(uuid, jsonb) to authenticated;
