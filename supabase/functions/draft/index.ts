// 속마음을 읽고 장면을 해석하는 글의 초안을 Claude로 써요.
// 속마음 원문은 이 함수로만 전달되고 어디에도 저장하지 않아요.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// 서버용 비밀 키: 예전 방식(SUPABASE_SERVICE_ROLE_KEY)이 없으면 새 방식(SUPABASE_SECRET_KEYS)에서 꺼내요
function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return keys.default ?? Object.values(keys)[0] as string;
  } catch (_) { return ""; }
}

// Claude가 한 번에 쓸 수 있는 최대 길이. 프롬프트에도 같은 값을 알려 줘서 그 안에서 글을 끝맺게 해요.
const MAX_TOKENS = 2000;

const TONES: Record<string, string> = {
  plain: "미술관 작품 해설처럼 담담하고 정확하게.",
  poem: "해설의 내용은 같되, 짧은 행으로 끊어 시처럼.",
  letter: "해설의 내용은 같되, 보낸 사람이 받는 사람에게 건네는 편지의 말투로.",
  story: "해설의 내용은 같되, 장면 속 장면을 짧은 이야기처럼 풀어서.",
};

async function callClaude(content: unknown[], maxTokens: number) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5", max_tokens: maxTokens, messages: [{ role: "user", content }] }),
  });
  return { r, out: await r.json() };
}

async function echo(name: string) {
  if (!name) return { error: "no_name" };
  // 기준: 두 낱말 이상인 이름은 무조건 말놀이. 한 낱말이면 평범한 구체 명사만 빼고 해요.
  const multi = /\s/.test(name);
  const prompt = `두 사람이 말로 정의하기 어려운 관계 안에서 장면(그림, 사진, 콜라주)을 주고받아요. 받는 사람이 방금 한 장면에 이름을 지어 주었어요.
이름: ${name}

${multi ? "이름에 대해 더 생각해 볼 수 있도록 운율을 맞춘 말놀이를 해 주세요. (이 이름은 두 낱말 이상이라 반드시 말놀이를 해요. \"없음\"이라고 답하지 마세요.)" : `이 이름은 한 낱말이에요. 먼저 말놀이를 할지 정하세요.
- 하지 않는 경우: 구체적인 사물, 장소, 사람, 행동을 가리키는 평범한 낱말 하나. 예: 커피, 산책, 엄마, 학교, 바다, 고양이. 이때는 "없음" 한 단어만 출력하세요.
- 하는 경우: 그 밖의 모든 낱말. 추상어, 한자어 개념어(예: 숭고, 간계, 흔적, 경계), 지어낸 말, 비유, 감정, 시간이나 계절의 느낌. 헷갈리면 하세요.
말놀이를 한다면 이름에 대해 더 생각해 볼 수 있도록 운율을 맞춰 주세요.`}

말놀이 규칙
- 모두 5~6줄. 첫 줄은 이름 그대로.
- 목적은 운율이에요. 이름과 글자 수와 리듬을 맞추고, 소리(첫소리, 받침, 모음)를 닮게 해서 귀에 운이 맞게 들리도록.
- 각 줄은 소리는 닮았지만 뜻이 다른 말이라서, 이름이 될 수도 있었던 다른 해석과 결을 비춰 보여요. 가능하면 실제로 있는 낱말로.
  예: 공간의 흔적 / 공감의 흔적 / 곳간의 흔적 / 공간의 흉터 / 공가는 흔한 적 / 공간의 흔들림
- 문법이 조금 어긋나도 괜찮아요. 말이 흔들리며 새 뜻이 비쳐 보이는 게 목적이에요.
- 한 줄은 20자 이내. 해설, 따옴표, 번호, 기호 없이 한 줄에 하나씩만 출력.
- 욕설, 비하, 성적인 말, 사람을 탓하는 말은 쓰지 말 것.`;
  const { r, out } = await callClaude([{ type: "text", text: prompt }], 300);
  if (!r.ok) {
    const msg = String(out?.error?.message ?? "");
    if (/credit balance|billing|purchase credits/i.test(msg)) return { error: "no_credit" };
    return { error: msg || "claude_error" };
  }
  const text = (out.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("").trim();
  // 여러 방향으로 읽히지 않는 이름이면 말놀이를 하지 않아요 (빈 목록)
  if (!multi && /^없음[.。]?$/.test(text)) return { lines: [] };
  let lines = text.split("\n").map((l: string) => l.replace(/^[\s\d.\-·*>"'「」『』]+|["'「」『』\s]+$/g, "").trim()).filter((l: string) => l && l.length <= 30);
  if (lines[0] !== name) lines = [name, ...lines.filter((l: string) => l !== name)];
  lines = lines.slice(0, 6);
  return lines.length >= 3 ? { lines } : { error: "bad_lines" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey());
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: "unauthorized" }, 401);

    // 내 API 키를 아무나 쓰지 못하게: 허락한 이메일만 (쉼표로 구분)
    const allowed = (Deno.env.get("DRAFT_ALLOWED_EMAILS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes((user.email ?? "").toLowerCase())) return json({ error: "not_allowed" }, 403);

    const body = await req.json();
    // 이름의 메아리: 받는 사람이 지은 이름을 소리가 닮은 다른 말들로 미끄러뜨려요
    if (body?.mode === "echo") return json(await echo(String(body.name ?? "").trim().slice(0, 60)));
    const { context = "", heart = "", tone = "plain", image } = body;
    const prompt = `한 사람이 마음을 담아 고르거나 만든 장면(그림, 사진, 콜라주 무엇이든)을 다른 사람에게 보내요. 받는 사람은 장면을 보기 전에 이 작품 설명을 먼저 읽고, 장면은 맨 마지막에 곁눈으로만 흐릿하게 보게 됩니다. 그래서 이 설명만 읽어도 장면이 눈앞에 그려지고, 그 뜻이 은근히 전해져야 해요.

이 장면에는 제목이 없어요. 이름은 받는 사람이 장면을 다 보고 나서 지어 줘요.
이 장면을 담게 된 맥락: ${String(context).slice(0, 1200) || "(없음)"}
보낸 사람의 속마음(받는 사람은 이 원문을 절대 보지 못해요): ${String(heart).slice(0, 4000) || "(적지 않음)"}
${image ? "장면은 첨부했어요." : "장면은 볼 수 없으니 맥락만으로 쓰고, 생김새를 지어내지 마세요."}

작품 설명을 두 부분으로 쓰세요.
1. 생김새: 장면이 어떻게 생겼는지. 무엇이 화면의 어디에 있는지, 크기와 비율, 선과 형태, 색과 명암과 질감, 비어 있는 곳까지 구체적으로. 보지 않은 사람도 머릿속에 그릴 수 있게.
2. 뜻: 그 생김새가 무엇을 뜻하는지. 속마음을 해석의 열쇠로 삼아, 1에서 짚은 형태와 선과 색과 빈자리가 어떤 마음을 품고 있는지 읽어 내세요.
두 부분 사이에 빈 줄 하나를 두고, 소제목은 붙이지 마세요.

말투: ${TONES[tone] ?? TONES.plain}
분량: 답할 수 있는 길이가 ${MAX_TOKENS}토큰(한국어로 공백 포함 1200자 안팎)으로 정해져 있고, 넘으면 글이 중간에 잘려요. 이 안에서 두 부분을 끝까지 완성하세요. 인사말, 머리말, 맺음말 같은 군더더기는 빼고, 남는 분량은 장면의 생김새를 정확히 그려 보이는 일과 그 생김새가 품은 뜻을 읽어 내는 일에만 쓰세요.
조건: 한국어, 모두 합쳐 8~14줄, 한 줄에 한 문장이나 한 행. 속마음의 문장을 그대로 옮기거나 고백처럼 털어놓지 말고 완곡하게 비추기만 할 것. 실명, 구체적 사건, 다른 사람에 대한 비난은 쓰지 말 것. 받는 사람을 탓하거나 몰아세우지 말 것. 뜻을 단정하지 말고 받는 사람이 짐작할 여백을 남길 것. 장면의 이름은 받는 사람이 지으니, 장면을 한 단어나 한 문장으로 규정하거나 제목처럼 요약하지 말고 여러 이름이 가능하도록 열어 둘 것. 설명만 출력.`;

    const content: unknown[] = [];
    if (typeof image === "string" && image.length < 4_000_000) {
      content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } });
    }
    content.push({ type: "text", text: prompt });

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5",
        max_tokens: MAX_TOKENS,
        messages: [{ role: "user", content }],
      }),
    });
    const out = await r.json();
    if (!r.ok) {
      const msg = String(out?.error?.message ?? "");
      // 크레딧(토큰)이 다 떨어졌을 때: 앱이 알아볼 수 있게 따로 알려요
      if (/credit balance|billing|purchase credits/i.test(msg)) return json({ error: "no_credit" }, 402);
      return json({ error: msg || "claude_error" }, 502);
    }
    const text = (out.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("").trim();
    return json({ text });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
