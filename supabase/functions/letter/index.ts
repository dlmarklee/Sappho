// 링크로 여는 편지: 로그인하지 않은 사람이 링크의 열쇠(key)로 그림 편지 하나만 열어요.
// 열쇠가 맞으면 그 편지 하나만 건네고, 다른 편지나 사람 정보는 절대 내주지 않아요.
//   { key, action: "open" }                       편지와 잠깐 쓸 수 있는 그림 주소
//   { key, action: "stage", stage }               몇 단계까지 열었는지 (줄어들지 않아요)
//   { key, action: "wear", w, h, cells }          닳는 편지가 닳은 자리 (줄어들지 않아요)
//   { key, action: "name", name }                 그림까지 본 사람이 그림의 이름을 지어요 (한 번만)
//   { key, action: "reply", image, context }      그림까지 본 사람이 그림으로 답해요 (image: JPEG base64, 링크 하나에 다섯 장까지)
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

const MAX_REPLIES = 5;
const MAX_REPLY_BYTES = 4_000_000;

// 보낸 사람의 기기로 알림 (알림 설정이 없으면 조용히 넘어가요)
// deno-lint-ignore no-explicit-any
async function tellSender(admin: any, userId: string, body: string) {
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return;
  const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", userId);
  if (!subs?.length) return;
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:sappho@example.com", pub, priv);
  const payload = JSON.stringify({ title: "Sappho", body, url: "./#box", tag: "sappho-named" });
  await Promise.all(subs.map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); }
    catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    }
  }));
}

// deno-lint-ignore no-explicit-any
async function countReplies(admin: any, messageId: string): Promise<number> {
  const { count } = await admin.from("link_replies").select("id", { count: "exact", head: true }).eq("message_id", messageId);
  return count ?? 0;
}

const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const bytesToB64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey());
    const body = await req.json().catch(() => ({}));
    const key = String(body.key ?? "");
    if (!/^[A-Za-z0-9_-]{24,64}$/.test(key)) return json({ error: "gone" }, 404);

    const { data: link } = await admin.from("letter_links").select("*").eq("key", key).maybeSingle();
    if (!link) return json({ error: "gone" }, 404);
    const { data: m } = await admin.from("messages")
      .select("id,sender,kind,title,context,words,image_path,fragile,created_at,named,named_at")
      .eq("id", link.message_id).maybeSingle();
    if (!m || m.kind !== "art") return json({ error: "gone" }, 404);

    const action = String(body.action ?? "open");

    if (action === "open") {
      const [{ data: from }, { data: dmg }, signed] = await Promise.all([
        admin.from("profiles").select("display_name").eq("id", m.sender).maybeSingle(),
        admin.from("letter_damage").select("w,h,cells,level").eq("message_id", m.id).maybeSingle(),
        m.image_path ? admin.storage.from("letters").createSignedUrl(m.image_path, 60 * 30) : Promise.resolve({ data: null }),
      ]);
      if (!link.opened_at) await admin.from("letter_links").update({ opened_at: new Date().toISOString() }).eq("message_id", m.id);
      return json({
        from: from?.display_name ?? "",
        title: m.title ?? "", named: m.named ?? null, context: m.context ?? "", words: m.words ?? "",
        fragile: !!m.fragile, created_at: m.created_at,
        image: signed?.data?.signedUrl ?? null,
        damage: dmg ?? null, stage: link.stage,
        replies: await countReplies(admin, m.id),
      });
    }

    if (action === "stage") {
      const stage = Math.max(0, Math.min(3, Math.floor(Number(body.stage) || 0)));
      if (stage > link.stage) await admin.from("letter_links").update({ stage }).eq("message_id", m.id).lt("stage", stage);
      return json({ stage: Math.max(stage, link.stage) });
    }

    if (action === "wear") {
      if (!m.fragile) return json({ error: "not_fragile" }, 400);
      const w = Math.floor(Number(body.w)), h = Math.floor(Number(body.h));
      if (!(w >= 1 && w <= 200 && h >= 1 && h <= 400)) return json({ error: "bad" }, 400);
      let next: Uint8Array;
      try { next = b64ToBytes(String(body.cells ?? "")); } catch (_) { return json({ error: "bad" }, 400); }
      if (next.length !== w * h) return json({ error: "bad" }, 400);
      // 이미 닳은 자리는 되돌릴 수 없어요: 칸마다 더 많이 닳은 쪽을 남겨요
      const { data: old } = await admin.from("letter_damage").select("w,h,cells").eq("message_id", m.id).maybeSingle();
      if (old && old.w === w && old.h === h) {
        try { const o = b64ToBytes(old.cells); for (let k = 0; k < next.length; k++) if (o[k] > next[k]) next[k] = o[k]; } catch (_) { /* 옛 값이 깨졌으면 새 값으로 */ }
      }
      let sum = 0; for (const x of next) sum += x;
      const level = Math.min(1, sum / (next.length * 255));
      const { error } = await admin.from("letter_damage").upsert({ message_id: m.id, w, h, cells: bytesToB64(next), level });
      if (error) return json({ error: error.message }, 500);
      return json({ level });
    }

    if (action === "name") {
      const name = String(body.name ?? "").trim();
      if (name.length < 1 || name.length > 60) return json({ error: "bad_name" }, 400);
      if (link.stage < 3) return json({ error: "not_seen" }, 400);
      if (m.named) return json({ error: "already_named" }, 409);
      // 동시에 두 번 눌러도 처음 이름만 남게: 아직 이름이 없을 때만 저장해요
      const { data: done, error } = await admin.from("messages").update({ named: name, named_at: new Date().toISOString() })
        .eq("id", m.id).is("named", null).select("named").maybeSingle();
      if (error) return json({ error: error.message }, 500);
      if (!done) return json({ error: "already_named" }, 409);
      await tellSender(admin, m.sender, `링크로 보낸 그림에 이름이 생겼어요 · ${name}`).catch(() => {});
      return json({ named: name });
    }

    if (action === "reply") {
      if (link.stage < 3) return json({ error: "not_seen" }, 400);
      if (await countReplies(admin, m.id) >= MAX_REPLIES) return json({ error: "too_many" }, 409);
      let bytes: Uint8Array;
      try { bytes = b64ToBytes(String(body.image ?? "")); } catch (_) { return json({ error: "bad_image" }, 400); }
      // JPEG 인지 첫 바이트로 확인해요
      if (bytes.length < 100 || bytes.length > MAX_REPLY_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ error: "bad_image" }, 400);
      const context = String(body.context ?? "").trim().slice(0, 1200);
      // 처음 편지를 보낸 사람의 폴더에 두어야 그 사람이 열 수 있어요
      const path = `${m.sender}/link-replies/${crypto.randomUUID()}.jpg`;
      const up = await admin.storage.from("letters").upload(path, bytes, { contentType: "image/jpeg" });
      if (up.error) return json({ error: up.error.message }, 500);
      const { error } = await admin.from("link_replies").insert({ message_id: m.id, context: context || null, image_path: path });
      if (error) { await admin.storage.from("letters").remove([path]).catch(() => {}); return json({ error: error.message }, 500); }
      const label = m.named ?? m.title;
      await tellSender(admin, m.sender, `링크로 보낸 그림에 그림으로 답이 왔어요${label ? " · " + label : ""}`).catch(() => {});
      return json({ replies: await countReplies(admin, m.id) });
    }

    return json({ error: "action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
