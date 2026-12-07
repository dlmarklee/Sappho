// 새 편지가 오면 받는 사람의 기기로 푸시 알림을 보내요.
// 앱이 메시지를 저장한 직후 { message_id } 를 담아 이 함수를 불러요.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey());
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: "unauthorized" }, 401);

    const { message_id } = await req.json();
    const { data: m } = await admin.from("messages").select("id,sender,recipient,kind,body,title").eq("id", message_id).single();
    if (!m || m.sender !== user.id) return json({ error: "forbidden" }, 403);

    const { data: from } = await admin.from("profiles").select("display_name").eq("id", m.sender).single();
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", m.recipient);
    if (!subs?.length) return json({ sent: 0 });

    webpush.setVapidDetails(
      Deno.env.get("VAPID_SUBJECT") ?? "mailto:sappho@example.com",
      Deno.env.get("VAPID_PUBLIC_KEY")!,
      Deno.env.get("VAPID_PRIVATE_KEY")!,
    );
    const name = from?.display_name ?? "누군가";
    const body = m.kind === "art"
      ? `그림 편지 한 통이 도착했어요${m.title ? ` · ${m.title}` : ""}`
      : String(m.body ?? "").slice(0, 120);
    const payload = JSON.stringify({ title: name, body, url: `./#chat-${m.sender}`, tag: `sappho-${m.sender}` });

    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
    }));
    return json({ sent });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
