// 링크로 여는 편지: 로그인하지 않은 사람이 링크의 열쇠(key)로 그림 편지 하나만 열어요.
// 열쇠가 맞으면 그 편지 하나만 건네고, 다른 편지나 사람 정보는 절대 내주지 않아요.
//   { key, action: "open" }                       편지와 잠깐 쓸 수 있는 그림 주소
//   { key, action: "stage", stage }               몇 단계까지 열었는지 (줄어들지 않아요)
//   { key, action: "wear", w, h, cells }          닳는 편지가 닳은 자리 (줄어들지 않아요)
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
      .select("id,sender,kind,title,context,words,image_path,fragile,created_at")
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
        title: m.title ?? "", context: m.context ?? "", words: m.words ?? "",
        fragile: !!m.fragile, created_at: m.created_at,
        image: signed?.data?.signedUrl ?? null,
        damage: dmg ?? null, stage: link.stage,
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

    return json({ error: "action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
