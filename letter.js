// 링크로 여는 편지: 가입하지 않은 사람이 링크 하나로 그림 편지를 세 번에 나눠 열어요.
// 주소의 # 뒤가 열쇠예요. # 뒤는 서버로 보내지지 않아서 GitHub 기록에도 남지 않아요.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=2612091900';
import { makeViewer, damageLevel } from './viewer.js?v=2612091900';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const key = decodeURIComponent(location.hash.slice(1)).replace(/^k=/, '');
const FN = `${SUPABASE_URL}/functions/v1/letter`;
const HEADERS = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };
const call = (body, keepalive = false) => fetch(FN, { method: 'POST', headers: HEADERS, body: JSON.stringify({ key, ...body }), keepalive })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || r.status); e.status = r.status; throw e; } return j; });

const inKakao = /KAKAOTALK/i.test(navigator.userAgent);

let L = null, stage = 0, img = null;
const viewer = makeViewer($('rView'));

function gone(msg) { $('vWait').hidden = true; $('reader').hidden = true; $('vGone').hidden = false; if (msg) $('goneMsg').textContent = msg; }

(async () => {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(key)) return gone('주소가 끝까지 복사되지 않은 것 같아요. 받은 링크를 다시 눌러 주세요.');
  try { L = await call({ action: 'open' }); }
  catch (e) { return gone(e.status === 404 ? null : '지금은 편지를 열 수 없어요. 잠시 뒤 다시 열어 주세요.'); }
  stage = L.stage || 0;
  showName();
  $('rCtx').textContent = L.context || '';
  $('rFrom').textContent = L.from ? `${L.from}님의 편지` : '';
  (L.words || '').split('\n').forEach((line, i) => { const s = el('span', null, line || ' '); s.style.animationDelay = (i * .9) + 's'; $('rWords').append(s); });
  document.title = `Sappho · ${L.from ? L.from + '님의 ' : ''}그림 편지`;
  $('vWait').hidden = true; $('reader').hidden = false;
  go(0);
})();

function markStage(n) { if (n <= stage) return; stage = n; call({ action: 'stage', stage: n }).catch(() => {}); }

async function go(n) {
  [...$('rTabs').children].forEach((s, i) => s.classList.toggle('on', i === n));
  $('r0').hidden = n !== 0; $('r1').hidden = n !== 1; $('stage3').hidden = n !== 2; $('r3').hidden = n !== 3;
  if (n === 1) $('rWords').querySelectorAll('span').forEach(s => { s.style.animation = 'none'; void s.offsetWidth; s.style.animation = ''; });
  markStage(Math.min(n + 1, 3));
  clearTimeout(nameBtnT); $('toName').hidden = true;
  if (n === 3) showName();
  if (n !== 2) { await flushWear(); viewer.stop(); return; }
  const base = '이 그림은 똑바로 보면 보이지 않아요. 곁눈으로만 볼 수 있어요.';
  $('gateLead').textContent = L.fragile ? base + ' 그리고 똑바로 보려 할수록 그 자리부터 그림이 지워지고, 다시 돌아오지 않아요. 보낸 사람에게도 지워진 모습만 남아요.' : base;
  $('kakao').hidden = !inKakao;
  $('gate').hidden = false; $('gateMsg').textContent = '그림을 불러오는 중…';
  try {
    img = img || await loadImage();
    viewer.start(img, L.fragile ? { damage: L.damage, wear: true, onWear: wearChanged } : {});
    showMeter(L.fragile ? Math.round(damageLevel(L.damage) * 100) : null);
    $('gateMsg').textContent = '';
  } catch (_) { $('gateMsg').textContent = '그림을 불러오지 못했어요. 페이지를 새로 고쳐 주세요.'; }
}
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(+b.dataset.go)));

async function loadImage() {
  if (!L.image) throw new Error('no image');
  const r = await fetch(L.image); if (!r.ok) throw new Error('image');
  const url = URL.createObjectURL(await r.blob());
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url; });
}

/* 닳은 자리를 저장해요: 2초마다 한 번, 그리고 화면을 떠날 때 */
let wearPending = false, wearTimer = 0;
function wearChanged(_cells, level) { wearPending = true; showMeter(Math.round(level * 100)); if (!wearTimer) wearTimer = setTimeout(flushWear, 2000); }
function showMeter(pct) { const w = $('wearMeter'); if (pct == null) { w.hidden = true; return; } w.hidden = false; w.textContent = pct ? `${pct}% 지워짐 · 돌아오지 않아요` : '닳는 편지 · 아직 온전해요'; }
async function flushWear(leaving = false) {
  clearTimeout(wearTimer); wearTimer = 0;
  if (!wearPending) return; wearPending = false;
  const d = viewer.damage(); if (!d) return;
  try { await call({ action: 'wear', w: d.w, h: d.h, cells: d.cells }, leaving); } catch (_) { wearPending = true; }
}
addEventListener('pagehide', () => { flushWear(true); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushWear(true); });

/* 이름: 그림이 무엇인지는 받는 사람이 정해요. 그림을 열고 잠시 바라본 뒤에야 이름 짓기로 넘어가요. */
let nameBtnT = 0;
new MutationObserver(() => { if ($('gate').hidden && !$('stage3').hidden) { clearTimeout(nameBtnT); nameBtnT = setTimeout(() => { if (!$('stage3').hidden) $('toName').hidden = false; }, 6000); } }).observe($('gate'), { attributes: true, attributeFilter: ['hidden'] });
function showName() {
  const nm = L.named || L.title || '';
  $('rTitle').textContent = nm || '이름 없는 그림'; $('rTitle').classList.toggle('wait', !nm);
  $('rBy').textContent = L.named ? '내가 지은 이름' : nm ? '' : '이 그림의 이름은 마지막에 당신이 지어요';
  $('nameForm').hidden = !!L.named; $('nameDone').hidden = !L.named;
  if (L.named) { $('nameShown').textContent = L.named; $('nameNote').textContent = '당신이 지은 이름이에요. 이제 이 그림은 이 이름으로 불려요.'; }
  showReplyState();
}
$('nameBtn').addEventListener('click', async () => {
  const v = $('nameIn').value.trim(); if (!v) { $('nameIn').focus(); return; }
  const btn = $('nameBtn'), label = btn.textContent; btn.disabled = true; $('nameErr').textContent = ''; btn.textContent = '전하는 중…';
  try { const r = await call({ action: 'name', name: v }); L.named = r.named || v; showName(); }
  catch (e) { $('nameErr').textContent = (e.message === 'not_seen' ? '그림을 먼저 봐 주세요.' : e.message === 'already_named' ? '이미 이름이 지어진 그림이에요.' : '이름을 전하지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
  finally { btn.disabled = false; btn.textContent = label; }
});

function hint(msg) { const s = $('s3msg'); s.textContent = msg; s.style.opacity = 1; setTimeout(() => { if (s.textContent === msg) s.style.opacity = 0; }, 5000); }
$('camBtn').addEventListener('click', async () => {
  if (!img) return;
  try { await viewer.useCamera(m => { $('gateMsg').textContent = m; }); $('gate').hidden = true; hint('화면 가운데를 잠깐 바라봐 주세요. 그다음엔 곁눈으로만.'); }
  catch (_) { $('gateMsg').textContent = inKakao ? '카카오톡 안에서는 카메라를 열 수 없었어요. 위의 "다른 브라우저로 열기"를 눌러 주세요. 손가락으로도 볼 수 있어요.' : '카메라를 열 수 없었어요. 손가락으로 볼 수 있어요.'; }
});
$('ptrBtn').addEventListener('click', () => { if (!img) return; viewer.usePointer(); $('gate').hidden = true; hint('누른 곳은 보이지 않아요. 누른 채로 움직이면 그 바깥이 잠깐 보여요.'); });

/* 그림으로 답하기: 받은 사람도 그림을 건네요. 답한 그림은 처음 편지를 보낸 사람만 봐요. */
const MAX_REPLIES = 5;
let rPic = null; // 줄인 JPEG 의 base64
function showReplyState() {
  const n = L.replies || 0;
  $('replyBtn').textContent = n ? '그림 한 장 더 건네기' : '나도 그림으로 답하기';
  $('replyLead').innerHTML = n ? `그림 ${n}장으로 답했어요. ${L.from ? L.from + '님이' : '보낸 사람이'} 보게 돼요.` : '이름 대신, 또는 이름과 함께<br>당신도 그림으로 답할 수 있어요.';
  $('replyBtn').hidden = n >= MAX_REPLIES;
}
function shrink(file, max) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); ok(c);
    };
    im.onerror = no; im.src = u;
  });
}
function resetReply() { rPic = null; $('rFile').value = ''; $('rCtxIn').value = ''; $('rErr').textContent = ''; $('rDropTxt').textContent = '그림이나 사진을 고르세요'; }
$('replyBtn').addEventListener('click', () => { if (stage < 3) return; resetReply(); $('replyOr').hidden = true; $('replyForm').hidden = false; $('replyForm').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
$('rCancel').addEventListener('click', () => { $('replyForm').hidden = true; $('replyOr').hidden = false; });
$('rFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  $('rErr').textContent = '';
  try {
    const c = await shrink(f, 1600), url = c.toDataURL('image/jpeg', .86);
    rPic = url.split(',')[1];
    const t = $('rDropTxt'); t.textContent = ''; const im = new Image(); im.src = url; im.alt = '고른 그림'; t.append(im);
  } catch (_) { $('rErr').textContent = '이 그림은 열 수 없어요. 다른 그림을 골라 주세요.'; }
});
$('rSend').addEventListener('click', async () => {
  if (!rPic) { $('rErr').textContent = '그림을 먼저 골라 주세요.'; return; }
  const btn = $('rSend'), label = btn.textContent; btn.disabled = true; btn.textContent = '건네는 중…'; $('rErr').textContent = '';
  try {
    const r = await call({ action: 'reply', image: rPic, context: $('rCtxIn').value.trim() });
    L.replies = r.replies; resetReply(); $('replyForm').hidden = true; $('replyOr').hidden = false; showReplyState();
  } catch (e) {
    $('rErr').textContent = e.message === 'not_seen' ? '그림을 먼저 봐 주세요.' : e.message === 'too_many' ? '이 편지에는 더 답할 수 없어요.' : e.message === 'bad_image' ? '이 그림은 보낼 수 없어요. 다른 그림을 골라 주세요.' : '그림을 건네지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  } finally { btn.disabled = false; btn.textContent = label; }
});

// 카카오톡 인앱 브라우저에서 기본 브라우저로 열기
$('extBtn').addEventListener('click', e => {
  e.preventDefault();
  // 안드로이드 intent:// 주소는 # 뒤의 열쇠와 겹쳐서, 카카오톡이 직접 여는 주소를 써요
  location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
});
