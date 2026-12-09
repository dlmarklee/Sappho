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

    const { context = "", heart = "", tone = "plain", image } = await req.json();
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
