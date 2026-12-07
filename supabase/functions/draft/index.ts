// 속마음을 읽고 그림을 해석하는 글의 초안을 Claude로 써요.
// 속마음 원문은 이 함수로만 전달되고 어디에도 저장하지 않아요.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const TONES: Record<string, string> = {
  plain: "담담한 작품 해석. 무엇이 어디에, 어떤 선과 색과 명암으로 그려져 있는지 보여 주고, 그 모양이 무엇을 말하려는지 조용히 읽어 낸다.",
  poem: "짧은 자유시. 행마다 그림의 한 부분을 붙잡되, 모양이 또렷이 떠오르게 한다.",
  letter: "그림을 건네는 사람이 받는 사람에게 쓰는 짧은 편지. 그림의 모양을 설명하면서 그때의 마음을 담는다.",
  story: "그림 속 장면을 짧은 이야기로. 인물과 사물의 모양, 빛, 공기가 보이게 쓴다.",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: "unauthorized" }, 401);

    // 내 API 키를 아무나 쓰지 못하게: 허락한 이메일만 (쉼표로 구분)
    const allowed = (Deno.env.get("DRAFT_ALLOWED_EMAILS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes((user.email ?? "").toLowerCase())) return json({ error: "not_allowed" }, 403);

    const { title = "", context = "", heart = "", tone = "plain", image } = await req.json();
    const prompt = `한 사람이 마음을 담아 그린 그림을 다른 사람에게 보내려고 해요. 받는 사람은 그림을 보기 전에 먼저 이 글을 읽고, 그림은 맨 마지막에 곁눈으로만 흐릿하게 보게 됩니다. 그래서 이 글만 읽어도 그림의 모양과 느낌이 또렷이 떠올라야 해요.

제목: ${String(title).slice(0, 60)}
그린 맥락: ${String(context).slice(0, 1200) || "(없음)"}
그린 사람의 속마음(받는 사람은 이 원문을 절대 보지 못해요): ${String(heart).slice(0, 4000) || "(적지 않음)"}
${image ? "그림은 첨부했어요." : "그림은 볼 수 없으니 제목과 맥락만으로 쓰고, 모양을 지어내지 마세요."}

어조: ${TONES[tone] ?? TONES.plain}
할 일: 속마음을 작품 해석의 열쇠로 삼아, 그림의 모양과 느낌을 보여 주면서 그린 사람의 의도가 받는 사람에게 은근히 전해지게 쓰세요. 그림 속 선, 형태, 색, 빈자리가 그 마음을 어떻게 품고 있는지 읽어 내는 방식으로요.
조건: 한국어, 6~10줄, 한 줄에 한 문장이나 한 행. 속마음의 문장을 그대로 옮기거나 고백처럼 털어놓지 말고, 완곡하게 비추기만 할 것. 실명, 구체적 사건, 다른 사람에 대한 비난은 쓰지 말 것. 받는 사람을 탓하거나 몰아세우지 말 것. 감정을 단정하지 말고 받는 사람이 스스로 짐작할 여백을 남길 것. 제목을 반복하지 말 것. 글만 출력.`;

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
        max_tokens: 900,
        messages: [{ role: "user", content }],
      }),
    });
    const out = await r.json();
    if (!r.ok) return json({ error: out?.error?.message ?? "claude_error" }, 502);
    const text = (out.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("").trim();
    return json({ text });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
