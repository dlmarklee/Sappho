import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY } from './config.js?v=2612091900';
import { makeViewer, damageLevel } from './viewer.js?v=2612120110';
import { openCollage } from './collage.js?v=2612120035';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let toastT;
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), m.length > 40 ? 7000 : 3200); };
const VIEWS = ['vSetup', 'vLogin', 'vReset', 'vHandle', 'vHome', 'vMe', 'vChat', 'vBox'];
const show = v => VIEWS.forEach(x => { $(x).hidden = x !== v; });
const hm = t => new Date(t).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const dayLabel = t => { const d = new Date(t), n = new Date(); if (d.toDateString() === n.toDateString()) return '오늘'; const y = new Date(n); y.setDate(n.getDate() - 1); if (d.toDateString() === y.toDateString()) return '어제'; return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' }); };
const shortWhen = t => { const d = new Date(t); return d.toDateString() === new Date().toDateString() ? hm(t) : `${d.getMonth() + 1}.${d.getDate()}`; };
const HUES = ['#9e2a2b', '#4a2e3a', '#7a4b5c', '#5b4a6b', '#8a5a44', '#3f5a5a'];
const hue = id => HUES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
const STAGE = ['아직 열지 않았어요', '맥락까지 읽었어요', '작품 설명까지 읽었어요', '장면까지 봤어요'];
// 장면의 이름은 받는 사람이 지어요 (named). 예전 편지는 보낸 사람이 붙인 제목(title)이 남아 있어요.
const nameOf = m => (m && (m.named || m.title)) || '';
const firstLine = s => String(s || '').split('\n').map(x => x.trim()).find(Boolean) || '';
const boxLabel = l => l.title || firstLine(l.context).slice(0, 30) || '이름 없는 장면';
const artPreview = l => '장면 편지' + (nameOf(l) ? ` · ${nameOf(l)}` : '');

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

if (!SUPABASE_URL.startsWith('https://') || SUPABASE_URL.includes('YOUR-PROJECT')) { show('vSetup'); throw new Error('config.js not filled'); }
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

/* ---------- state ---------- */
let me = null;          // my profile
let people = {};        // id -> profile
let friends = [];       // {other, status, mine(boolean: I requested)}
let msgs = [];          // all messages I'm part of
let reads = {};         // message_id -> { user_id: stage }
let damage = {};        // message_id -> 장면이 닳은 정도 (letter_damage)
let links = {};         // message_id -> 링크로 보낸 편지 (letter_links, 내가 보낸 것만)
let box = [];           // 장면 편지 보관함 (letters, 내 것만)
let openId = null;      // friend whose chat is open
let channel = null;

/* ---------- auth: email + password, no emails sent ---------- */
let signup = false;
$('modeBtn').addEventListener('click', () => {
  signup = !signup;
  $('loginBtn').textContent = signup ? '가입하기' : '로그인';
  $('modeBtn').textContent = signup ? '이미 가입했어요 · 로그인' : '처음이에요 · 가입하기';
  $('pw').autocomplete = signup ? 'new-password' : 'current-password';
  $('loginMsg').textContent = '';
});
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('loginBtn'), msg = $('loginMsg'), email = $('email').value.trim(), password = $('pw').value;
  btn.disabled = true; msg.textContent = '';
  try {
    if (signup) {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) msg.textContent = '가입은 됐지만 바로 로그인되지 않았어요. Supabase에서 "Confirm email"을 꺼 주세요 (README 2단계).';
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (err) {
    const m = String(err.message || '');
    msg.textContent = m.includes('already registered') ? '이미 가입한 이메일이에요. 로그인으로 들어와 주세요.'
      : m.includes('Invalid login') ? '이메일이나 비밀번호가 맞지 않아요.'
      : m.includes('Email not confirmed') ? '이메일 확인이 켜져 있어요. Supabase에서 "Confirm email"을 꺼 주세요.'
      : m.includes('Password') ? '비밀번호는 6자 이상이어야 해요.'
      : '잘 되지 않았어요: ' + (m || '알 수 없는 오류');
  } finally { btn.disabled = false; }
});

$('otherAcct').addEventListener('click', async () => { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); location.hash = ''; location.reload(); });
$('handleForm').addEventListener('submit', async e => {
  e.preventDefault();
  const handle = $('hHandle').value.trim().toLowerCase(), display_name = $('hName').value.trim();
  const { data: { user } } = await sb.auth.getUser();
  const { data, error } = await sb.from('profiles').insert({ id: user.id, handle, display_name }).select().single();
  if (error) { $('handleMsg').textContent = error.code === '23505' ? '이미 누가 쓰는 아이디예요.' : error.code === '23514' ? '아이디는 영문 소문자, 숫자, _ . 로 3~20자예요.' : `저장하지 못했어요: ${error.message || error.code}`; return; }
  me = data; people[me.id] = me; await startApp();
});

let booted = false, recovering = /type=recovery/.test(location.hash);
$('resetForm').addEventListener('submit', async e => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $('newPw').value });
  if (error) { $('resetMsg').textContent = '바꾸지 못했어요: ' + error.message; return; }
  recovering = false; history.replaceState(null, '', location.pathname); toast('비밀번호를 바꿨어요');
  const { data: { user } } = await sb.auth.getUser(); afterLogin(user);
});
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') { location.hash = ''; location.reload(); return; }
  if (event === 'PASSWORD_RECOVERY') { recovering = true; show('vReset'); return; }
  if (session && !booted) { booted = true; setTimeout(() => afterLogin(session.user), 0); }
});
(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) show('vLogin');
  else if (!booted) { booted = true; afterLogin(session.user); }
})();

async function afterLogin(user) {
  if (recovering) { show('vReset'); return; }
  // 이 기기에 남은 로그인이 아직 유효한지 서버에 확인 (계정이 지워졌으면 로그아웃)
  const { data: chk, error: chkErr } = await sb.auth.getUser();
  if (chkErr || !chk?.user) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); booted = false; show('vLogin'); return; }
  user = chk.user;
  const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (!data) { show('vHandle'); return; }
  me = data; people[me.id] = me; await startApp();
}

/* ---------- loading ---------- */
async function startApp() {
  await Promise.all([loadFriends(), loadMessages(), loadBox()]);
  subscribe(); route(); pushStatus();
  addEventListener('hashchange', route);
}
async function loadFriends() {
  const { data } = await sb.from('friendships').select('*');
  friends = (data || []).map(f => ({ other: f.requester === me.id ? f.addressee : f.requester, status: f.status, mine: f.requester === me.id, created_at: f.created_at }));
  const need = friends.map(f => f.other).filter(id => !people[id]);
  if (need.length) { const { data: ps } = await sb.from('profiles').select('*').in('id', need); (ps || []).forEach(p => { people[p.id] = p; }); }
}
async function loadMessages() {
  const { data } = await sb.from('messages').select('*').order('created_at', { ascending: false }).limit(1000);
  msgs = (data || []).reverse();
  const ids = msgs.map(m => m.id);
  reads = {};
  for (let i = 0; i < ids.length; i += 200) {
    const { data: r } = await sb.from('message_reads').select('*').in('message_id', ids.slice(i, i + 200));
    (r || []).forEach(x => { (reads[x.message_id] = reads[x.message_id] || {})[x.user_id] = x.stage; });
  }
  const arts = msgs.filter(m => m.kind === 'art').map(m => m.id);
  for (let i = 0; i < arts.length; i += 200) {
    const { data: d } = await sb.from('letter_damage').select('*').in('message_id', arts.slice(i, i + 200));
    (d || []).forEach(x => { damage[x.message_id] = x; });
  }
  const { data: ls } = await sb.from('letter_links').select('*');
  links = {}; (ls || []).forEach(x => { links[x.message_id] = x; });
}
async function loadBox() {
  const { data } = await sb.from('letters').select('*').order('updated_at', { ascending: false });
  box = data || [];
}
function subscribe() {
  if (channel) sb.removeChannel(channel);
  channel = sb.channel('sappho')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, p => {
      if (p.eventType === 'INSERT' && !msgs.some(m => m.id === p.new.id)) msgs.push(p.new);
      if (p.eventType === 'DELETE') msgs = msgs.filter(m => m.id !== p.old.id);
      if (p.eventType === 'UPDATE' && p.new?.id) {
        msgs = msgs.map(m => m.id === p.new.id ? { ...m, ...p.new } : m);
        if (cur && cur.id === p.new.id) { cur = { ...cur, ...p.new }; showName(); }
      }
      if (p.eventType === 'INSERT' && openId && p.new.sender === openId && document.visibilityState === 'visible') markTextsRead(openId);
      refresh();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reads' }, p => {
      const x = p.new; if (x && x.message_id) { (reads[x.message_id] = reads[x.message_id] || {})[x.user_id] = x.stage; refresh(); }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'letter_damage' }, p => {
      const x = p.new; if (!x || !x.message_id) return;
      damage[x.message_id] = x;
      // 내가 보낸 편지를 열어 두었다면, 상대가 닳게 한 만큼 바로 보여요
      if (cur && cur.id === x.message_id && cur.sender === me.id && !$('stage3').hidden) { viewer.setDamage(x); showMeter(Math.round(damageLevel(x) * 100)); }
      refresh();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'letter_links' }, p => {
      if (p.eventType === 'DELETE') { if (p.old?.message_id) delete links[p.old.message_id]; }
      else if (p.new?.message_id) links[p.new.message_id] = p.new;
      refresh();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, async () => { await loadFriends(); refresh(); })
    .subscribe();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { loadMessages().then(refresh); loadFriends().then(refresh); } });
}
function refresh() { if (!$('vHome').hidden) renderHome(); if (!$('vChat').hidden) renderChat(); if (!$('vBox').hidden) renderBox(); if (!$('boxSheet').hidden && openLetterId) renderBoxLetter(); }

/* ---------- routes ---------- */
function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('chat-')) { openChat(h.slice(5)); return; }
  if (h === 'me') { openMe(); return; }
  if (h === 'box') { openId = null; show('vBox'); renderBox(); return; }
  openId = null; show('vHome'); renderHome();
}

/* ---------- home: friends + conversations ---------- */
const unreadFrom = id => id === me.id ? 0 : msgs.filter(m => m.sender === id && m.recipient === me.id && !(reads[m.id] && reads[m.id][me.id])).length;
const lastWith = id => { for (let i = msgs.length - 1; i >= 0; i--) { const m = msgs[i]; if ((m.sender === id && m.recipient === me.id) || (m.recipient === id && m.sender === me.id)) return m; } return null; };
function avatar(p) { const a = el('div', 'av', (p?.display_name || '?').slice(0, 1)); a.style.background = hue(p?.id || '?'); return a; }

function renderHome() {
  const list = $('list'); list.textContent = '';
  const incoming = friends.filter(f => f.status === 'pending' && !f.mine);
  const outgoing = friends.filter(f => f.status === 'pending' && f.mine);
  const accepted = friends.filter(f => f.status === 'accepted')
    .map(f => ({ ...f, last: lastWith(f.other) }))
    .sort((a, b) => new Date(b.last?.created_at || b.created_at) - new Date(a.last?.created_at || a.created_at));

  if (incoming.length) {
    list.append(el('div', 'sec', '받은 친구 요청'));
    incoming.forEach(f => {
      const p = people[f.other], it = el('div', 'item'), t = el('div', 'txt');
      const nm = el('div', 'nm', p?.display_name || '알 수 없음'); nm.append(el('small', null, '@' + (p?.handle || ''))); t.append(nm);
      const acts = el('div', 'acts'), ok = el('button', 'pill go', '받기'), no = el('button', 'pill', '거절');
      ok.addEventListener('click', async () => { const { error } = await sb.from('friendships').update({ status: 'accepted' }).eq('requester', f.other).eq('addressee', me.id); if (error) toast('받지 못했어요'); await loadFriends(); renderHome(); });
      no.addEventListener('click', async () => { await sb.from('friendships').delete().eq('requester', f.other).eq('addressee', me.id); await loadFriends(); renderHome(); });
      acts.append(ok, no); it.append(avatar(p), t, acts); list.append(it);
    });
  }
  list.append(el('div', 'sec', '대화'));
  {
    const b = el('button', 'item'), t = el('div', 'txt'), l = lastWith(me.id);
    const nm = el('div', 'nm', '나와의 채팅'); nm.append(el('small', null, '@' + me.handle)); t.append(nm);
    t.append(el('div', 'pv', l ? (l.kind === 'art' ? artPreview(l) : l.body) : '나에게 남기는 말과 장면'));
    const rt = el('div', 'rt'); if (l) rt.append(el('span', null, shortWhen(l.created_at)));
    b.append(avatar(me), t, rt); b.addEventListener('click', () => { location.hash = 'chat-' + me.id; });
    list.append(b);
  }
  if (accepted.length) {
    accepted.forEach(f => {
      const p = people[f.other], b = el('button', 'item'), t = el('div', 'txt');
      const nm = el('div', 'nm', p?.display_name || '알 수 없음'); nm.append(el('small', null, '@' + (p?.handle || ''))); t.append(nm);
      const l = f.last;
      t.append(el('div', 'pv', l ? (l.kind === 'art' ? artPreview(l) : l.body) : '아직 나눈 말이 없어요'));
      const rt = el('div', 'rt'); if (l) rt.append(el('span', null, shortWhen(l.created_at)));
      const u = unreadFrom(f.other); if (u) rt.append(el('span', 'badge', String(u)));
      b.append(avatar(p), t, rt); b.addEventListener('click', () => { location.hash = 'chat-' + f.other; });
      list.append(b);
    });
  }
  if (outgoing.length) {
    list.append(el('div', 'sec', '보낸 친구 요청'));
    outgoing.forEach(f => {
      const p = people[f.other], it = el('div', 'item'), t = el('div', 'txt');
      const nm = el('div', 'nm', p?.display_name || '알 수 없음'); nm.append(el('small', null, '@' + (p?.handle || ''))); t.append(nm, el('div', 'pv', '상대가 받아 주길 기다리는 중'));
      const c = el('button', 'pill', '취소'); c.style.minHeight = '36px';
      c.addEventListener('click', async () => { await sb.from('friendships').delete().eq('requester', me.id).eq('addressee', f.other); await loadFriends(); renderHome(); });
      it.append(avatar(p), t, c); list.append(it);
    });
  }
  if (!friends.length) {
    const e = el('div', 'empty'); e.append(el('b', null, '아직 친구가 없어요'));
    e.append(document.createTextNode(`오른쪽 위 사람 모양 버튼을 눌러 친구 아이디로 요청을 보내세요. 내 아이디는 @${me.handle} 이에요.`));
    list.append(e);
  }
  $('pushNudge').hidden = !(pushReady && ('PushManager' in window) && Notification.permission === 'default' && friends.some(f => f.status === 'accepted'));
}

$('addBtn').addEventListener('click', () => { const f = $('addForm'); f.hidden = !f.hidden; if (!f.hidden) $('addHandle').focus(); });
$('addForm').addEventListener('submit', async e => {
  e.preventDefault();
  const h = $('addHandle').value.trim().replace(/^@/, '').toLowerCase(); if (!h) return;
  if (h === me.handle) return toast('내 아이디예요');
  const { data: p } = await sb.from('profiles').select('*').eq('handle', h).maybeSingle();
  if (!p) return toast('그런 아이디가 없어요');
  people[p.id] = p;
  const ex = friends.find(f => f.other === p.id);
  if (ex?.status === 'accepted') { location.hash = 'chat-' + p.id; return; }
  if (ex && !ex.mine) { await sb.from('friendships').update({ status: 'accepted' }).eq('requester', p.id).eq('addressee', me.id); toast(`${p.display_name}님과 친구가 됐어요`); }
  else if (ex) return toast('이미 요청을 보냈어요');
  else { const { error } = await sb.from('friendships').insert({ requester: me.id, addressee: p.id }); if (error) return toast('요청을 보내지 못했어요'); toast(`${p.display_name}님에게 요청을 보냈어요`); }
  $('addHandle').value = ''; $('addForm').hidden = true; await loadFriends(); renderHome();
});

/* ---------- me ---------- */
$('meBtn').addEventListener('click', () => { location.hash = 'me'; });
$('boxBtn').addEventListener('click', () => { location.hash = 'box'; });
$('meBack').addEventListener('click', () => { location.hash = ''; });
function openMe() { show('vMe'); $('myHandle').textContent = '@' + me.handle; $('myName').value = me.display_name; pushStatus(); }
$('copyHandle').addEventListener('click', async () => { try { await navigator.clipboard.writeText(me.handle); toast('아이디를 복사했어요'); } catch (_) { toast('@' + me.handle); } });
$('saveName').addEventListener('click', async () => {
  const n = $('myName').value.trim(); if (!n) return;
  const { error } = await sb.from('profiles').update({ display_name: n }).eq('id', me.id);
  if (error) return toast('저장하지 못했어요'); me.display_name = n; toast('이름을 바꿨어요');
});
$('savePw').addEventListener('click', async () => {
  const p = $('myPw').value; if (p.length < 6) return toast('비밀번호는 6자 이상이에요');
  const { error } = await sb.auth.updateUser({ password: p });
  if (error) return toast('바꾸지 못했어요'); $('myPw').value = ''; toast('비밀번호를 바꿨어요');
});
$('logout').addEventListener('click', async () => {
  try { const reg = await navigator.serviceWorker?.ready; const s = await reg?.pushManager.getSubscription(); if (s) { await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint); await s.unsubscribe(); } } catch (_) {}
  await sb.auth.signOut();
});

/* ---------- push notifications ---------- */
const pushReady = !VAPID_PUBLIC_KEY.startsWith('YOUR');
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function b64(s) { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...b].map(c => c.charCodeAt(0))); }
async function pushStatus() {
  const st = $('pushState'), btn = $('pushBtn');
  $('installHint').textContent = standalone ? '' : (isIOS ? '아이폰은 Safari 공유 버튼 → "홈 화면에 추가"로 설치한 뒤 거기서 열어야 알림을 받을 수 있어요.' : '브라우저 메뉴의 "홈 화면에 추가" 또는 "앱 설치"로 설치하면 앱처럼 쓸 수 있어요.');
  if (!pushReady) { st.textContent = '알림은 아직 준비 중이에요.'; btn.hidden = true; return; }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { st.textContent = isIOS && !standalone ? '홈 화면에 추가한 앱에서 알림을 켤 수 있어요.' : '이 브라우저는 알림을 지원하지 않아요.'; btn.hidden = true; return; }
  btn.hidden = false;
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (Notification.permission === 'denied') { st.textContent = '알림이 꺼져 있어요. 기기 설정에서 Sappho 알림을 허용해 주세요.'; btn.hidden = true; }
  else if (sub) { st.textContent = '이 기기에서 알림을 받고 있어요.'; btn.textContent = '이 기기 알림 끄기'; }
  else { st.textContent = '이 기기는 아직 알림을 받지 않아요.'; btn.textContent = '알림 켜기'; }
}
async function enablePush() {
  try {
    const perm = await Notification.requestPermission(); if (perm !== 'granted') { pushStatus(); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC_KEY) });
    const j = sub.toJSON();
    const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id: me.id, p256dh: j.keys.p256dh, auth: j.keys.auth });
    if (error) throw error;
    toast('새 편지가 오면 알려 드릴게요');
  } catch (_) { toast('알림을 켜지 못했어요'); }
  pushStatus(); renderHome();
}
$('pushBtn').addEventListener('click', async () => {
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); toast('이 기기 알림을 껐어요'); pushStatus(); }
  else enablePush();
});
$('pushNudgeBtn').addEventListener('click', enablePush);
const notify = (id, extra = {}) => sb.functions.invoke('notify', { body: { message_id: id, ...extra } }).catch(() => {});

/* ---------- chat ---------- */
function openChat(id) {
  const self = id === me.id;
  const f = friends.find(x => x.other === id && x.status === 'accepted');
  if (!f && !self) { location.hash = ''; return; }
  openId = id; show('vChat');
  const p = people[id], w = $('chatWho'); w.textContent = self ? '나와의 채팅' : (p?.display_name || ''); w.append(el('small', null, '@' + (p?.handle || '')));
  $('unfriend').style.visibility = self ? 'hidden' : 'visible';
  $('bar').classList.remove('typing'); $('txt').value = ''; $('txt').style.height = '';
  renderChat(true); if (!self) markTextsRead(id);
}
// 말 건네기를 고르면 대화창이 커져요. 비운 채로 빠져나가면 다시 세 갈래로 돌아와요.
$('talkBtn').addEventListener('click', () => { $('bar').classList.add('typing'); $('txt').focus(); });
$('txt').addEventListener('blur', () => setTimeout(() => { if (!$('txt').value.trim() && document.activeElement !== $('txt')) $('bar').classList.remove('typing'); }, 200));
// 콜라주로 마음 표현하기: 새 장면으로 마음 표현해보기를 콜라주부터 열어요
$('drawBtn').addEventListener('click', () => { openComposer({ to: openId, fork: true }); $('collageBtn').click(); });
$('chatBack').addEventListener('click', () => { location.hash = ''; });
let unf = 0;
$('unfriend').addEventListener('click', async () => {
  const b = $('unfriend');
  if (Date.now() - unf > 3000) { unf = Date.now(); b.textContent = '정말 끊을까요?'; setTimeout(() => { b.textContent = '친구 끊기'; }, 3000); return; }
  await sb.from('friendships').delete().or(`and(requester.eq.${me.id},addressee.eq.${openId}),and(requester.eq.${openId},addressee.eq.${me.id})`);
  await loadFriends(); location.hash = '';
});
async function markTextsRead(id) {
  const rows = msgs.filter(m => m.sender === id && m.recipient === me.id && m.kind === 'text' && !(reads[m.id] && reads[m.id][me.id])).map(m => ({ message_id: m.id, user_id: me.id, stage: 1 }));
  if (!rows.length) return;
  rows.forEach(r => { (reads[r.message_id] = reads[r.message_id] || {})[me.id] = 1; });
  await sb.from('message_reads').upsert(rows);
}
function renderChat(jump) {
  const th = $('thread'), atBottom = th.scrollHeight - th.scrollTop - th.clientHeight < 80;
  th.textContent = '';
  const list = msgs.filter(m => (m.sender === openId && m.recipient === me.id) || (m.recipient === openId && m.sender === me.id));
  const self = openId === me.id;
  if (!list.length) { const e = el('div', 'empty'); e.append(el('b', null, self ? '나에게 먼저 남겨 보세요' : '첫 말을 건네 보세요')); e.append(document.createTextNode('아래에서 말로 건네거나, 콜라주로 마음을 표현하거나, 장면 편지를 보낼 수 있어요.')); th.append(e); }
  let lastDay = '';
  list.forEach(m => {
    const d = dayLabel(m.created_at); if (d !== lastDay) { th.append(el('div', 'day', d)); lastDay = d; }
    const mine = m.sender === me.id, row = el('div', 'row' + (mine ? ' mine' : ''));
    const theirStage = mine ? (reads[m.id]?.[openId] || 0) : (reads[m.id]?.[me.id] || 0);
    if (m.kind === 'art') {
      const nm2 = nameOf(m), waitName = mine && !self && !m.reply_to ? '이름을 기다리는 장면' : '이름 없는 장면';
      const b = el('button', 'env'); b.setAttribute('aria-label', `장면 편지 열기: ${nm2 || waitName}`);
      b.append(el('div', 'flap'), el('div', 'sl', 'S'));
      if (m.fragile) b.append(el('span', 'tag', '닳는 편지'));
      const body = el('div', 'body');
      if (m.reply_to) { const o = msgs.find(x => x.id === m.reply_to); body.append(el('p', 're', `↩ 「${nameOf(o) || '이름 없는 장면'}」에 장면으로 답했어요`)); }
      body.append(el('p', 't' + (nm2 ? '' : ' wait'), nm2 || waitName));
      if (m.named) body.append(el('p', 'by', mine ? '받는 사람이 지은 이름' : '내가 지은 이름'));
      const st = el('div', 'steps'); (m.reply_to ? ['맥락', '설명', '장면'] : ['맥락', '설명', '장면', '답']).forEach((n, i) => st.append(el('span', (i < 3 ? i < theirStage : !!m.named || repliesTo(m).length > 0) ? 'on' : '', n)));
      body.append(st); b.append(body); b.addEventListener('click', () => openLetter(m)); row.append(b);
    } else row.append(el('div', 'bub', m.body || ''));
    const meta = el('div', 'meta'); meta.append(el('span', null, hm(m.created_at)));
    if (mine && !self) meta.append(el('span', null, m.kind === 'art' ? '· ' + ([m.named ? '이름을 받았어요' : '', repliesTo(m).length ? '장면으로 답을 받았어요' : ''].filter(Boolean).join(' · ') || STAGE[theirStage]) : (theirStage ? '· 읽음' : '')));
    if (m.kind === 'art') { const lv = Math.round(damageLevel(damage[m.id]) * 100); if (lv) meta.append(el('span', null, `· ${lv}% 지워짐`)); }
    if (mine) {
      const d2 = el('button', 'ghost', '지우기'); let armed = 0;
      d2.addEventListener('click', async () => {
        if (Date.now() - armed > 3000) { armed = Date.now(); d2.textContent = '정말 지울까요?'; setTimeout(() => { d2.textContent = '지우기'; }, 3000); return; }
        if (m.image_path) await sb.storage.from('letters').remove([m.image_path]);
        const { error } = await sb.from('messages').delete().eq('id', m.id);
        if (error) return toast('지우지 못했어요'); msgs = msgs.filter(x => x.id !== m.id); renderChat();
      });
      meta.append(d2);
    }
    row.append(meta); th.append(row);
    if (m.kind === 'art' && m.named && !self) {
      const ec = echoFor(m); if (ec) th.append(ec);
    }
  });
  if (jump || atBottom) th.scrollTop = th.scrollHeight;
}

/* 이름의 메아리: 받은 이름이 여러 방향으로 읽힐 때, Claude가 운율을 맞춘 말놀이로 이름의 다른 결을 비춰 봐요.
   대화방 한가운데에 시스템 문구처럼 처음 한 번만 한 줄씩 떠오르고, 그 뒤로는 흐린 기록으로 남아요. */
const ECHO_INTRO = '이름에 대해 더 생각해 보려고, 이런 말놀이를 해 보았어요';
const ECHO_STEP = 1.3; // 한 줄이 떠오르는 간격(초)
const echoStart = {};
function echoBlock(m) {
  const lines = m.name_echo;
  const key = 'echoSeen:' + m.id; let seen = false;
  try { seen = localStorage.getItem(key) === '1'; } catch (_) {}
  const box = el('div', 'echo' + (seen ? ' seen' : ''));
  box.setAttribute('role', 'note'); box.setAttribute('aria-label', ECHO_INTRO + ': ' + lines.join(', '));
  const all = [ECHO_INTRO, ...lines], total = all.length * ECHO_STEP + 1.6;
  let gone = 0;
  if (!seen) {
    // 다시 그려져도 떠오르던 자리부터 이어지게
    const t0 = echoStart[m.id] ??= performance.now(); gone = (performance.now() - t0) / 1000;
    const done = () => { try { localStorage.setItem(key, '1'); } catch (_) {} };
    if (gone > total) { done(); box.classList.add('seen'); } else setTimeout(done, (total - gone) * 1000);
  }
  all.forEach((l, i) => { const p = el('p', i === 0 ? 'intro' : i === 1 ? 'name' : '', l); if (!seen) p.style.animationDelay = (i * ECHO_STEP - gone) + 's'; box.append(p); });
  return box;
}
// 이름이 지어진 편지 하나에 대해: 말놀이가 있으면 보여 주고, 없으면 (보낸 사람이면) 만들어요. 실패하면 이유를 그 자리에 적어요.
const echoErr = {};
function echoFor(m) {
  if (!m || m.kind !== 'art' || !m.named) return null;
  if (Array.isArray(m.name_echo) && m.name_echo.length) return echoBlock(m);
  if (m.sender !== me.id) return null;
  // "안 함"으로 남은 이름은 새 기준(두 낱말 이상이면 무조건)으로 한 번만 다시 물어요
  if (Array.isArray(m.name_echo)) {
    const k = 'echoRetry2:' + m.id; let tried = false; try { tried = localStorage.getItem(k) === '1'; } catch (_) {}
    if (tried) return null;
    try { localStorage.setItem(k, '1'); } catch (_) {}
  }
  if (echoErr[m.id]) return el('p', 'echoerr', '이름 말놀이를 만들지 못했어요 · ' + echoErr[m.id]);
  makeEcho(m); return el('p', 'echoerr', '이름 말놀이를 만드는 중…');
}
function rerenderEcho() {
  if (!$('vChat').hidden) renderChat();
  if (!$('boxSheet').hidden && openLetterId) renderBoxLetter();
  if (cur) showName();
}
const echoAsked = new Set();
async function makeEcho(m) {
  if (echoAsked.has(m.id)) return; echoAsked.add(m.id);
  try {
    const { data, error } = await sb.functions.invoke('draft', { body: { mode: 'echo', name: m.named } });
    if (error || !Array.isArray(data?.lines)) throw error || new Error('old_draft');
    if (!data.lines.length && /\s/.test(m.named)) throw new Error('old_draft'); // 두 낱말 이상인데 "안 함"이면 옛 함수예요
    const { data: saved, error: e2 } = await sb.rpc('set_name_echo', { p_message: m.id, p_lines: data.lines });
    if (e2) throw e2;
    msgs = msgs.map(x => x.id === m.id ? { ...x, name_echo: saved || data.lines } : x);
    if (cur && cur.id === m.id) cur = { ...cur, name_echo: saved || data.lines };
  } catch (e) {
    console.warn('name echo', e);
    const ctx = await e?.context?.json?.().catch(() => null);
    const t = String(ctx?.error || e?.message || e || '');
    echoErr[m.id] = /set_name_echo|schema cache|function public/i.test(t) ? 'Supabase에서 0008_name_echo.sql을 실행해 주세요'
      : /old_draft/.test(t) ? 'Supabase의 draft 함수를 새 코드로 다시 올려 주세요'
      : /no_credit/.test(t) ? 'Anthropic 크레딧이 떨어졌어요'
      : /not_allowed/.test(t) ? '이 계정은 Claude를 쓸 수 없게 되어 있어요'
      : /not_named/.test(t) ? '이름이 아직 저장되지 않았어요'
      : (t.slice(0, 80) || '알 수 없는 오류');
    echoAsked.delete(m.id); // 다음에 다시 시도할 수 있게
  }
  rerenderEcho();
}
$('send').addEventListener('click', sendText);
$('txt').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); sendText(); } });
$('txt').addEventListener('input', e => { const t = e.target; t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; });
async function sendText() {
  const t = $('txt'), v = t.value.trim(); if (!v || !openId) return;
  t.value = ''; t.style.height = '';
  const { data, error } = await sb.from('messages').insert({ sender: me.id, recipient: openId, kind: 'text', body: v }).select().single();
  if (error) { t.value = v; return toast('보내지 못했어요'); }
  if (!msgs.some(m => m.id === data.id)) msgs.push(data);
  renderChat(true); if (openId !== me.id) notify(data.id);
}

/* ---------- reading a letter in three folds ---------- */
const viewer = makeViewer($('rView'));
let cur = null, curImg = null;
function openLetter(m) {
  cur = m; curImg = null; $('nameIn').value = '';
  $('rCtx').textContent = m.context || ''; showName();
  const orig = m.reply_to && msgs.find(x => x.id === m.reply_to);
  $('rTabs').children[3].hidden = !!m.reply_to;
  $('rRe').hidden = !m.reply_to; $('rRe').textContent = m.reply_to ? `↩ 「${nameOf(orig) || '이름 없는 장면'}」에 장면으로 답한 편지예요` : '';
  const w = $('rWords'); w.textContent = '';
  (m.words || '').split('\n').forEach((line, i) => { const s = el('span', null, line || ' '); s.style.animationDelay = (i * .9) + 's'; w.append(s); });
  $('reader').hidden = false; go(0);
}
async function markStage(m, stage) {
  if (m.sender === me.id || (reads[m.id]?.[me.id] || 0) >= stage) return;
  (reads[m.id] = reads[m.id] || {})[me.id] = stage;
  await sb.from('message_reads').upsert({ message_id: m.id, user_id: me.id, stage, updated_at: new Date().toISOString() });
}
async function go(n) {
  [...$('rTabs').children].forEach((s, i) => s.classList.toggle('on', i === n));
  $('r0').hidden = n !== 0; $('r1').hidden = n !== 1; $('stage3').hidden = n !== 2; $('r3').hidden = n !== 3;
  if (n === 1) $('rWords').querySelectorAll('span').forEach(s => { s.style.animation = 'none'; void s.offsetWidth; s.style.animation = ''; });
  markStage(cur, Math.min(n + 1, 3));
  clearTimeout(nameBtnT); $('toName').hidden = true;
  if (n === 3) showName();
  if (n === 2) {
    const receiving = cur.recipient === me.id && cur.sender !== me.id, fragile = !!cur.fragile, wears = receiving && fragile;
    const lv = Math.round(damageLevel(damage[cur.id]) * 100);
    $('gateWear').hidden = !fragile;
    $('gateWear').textContent = !fragile ? '' : receiving ? '닳는 편지예요. 똑바로 보려 할수록 그 자리부터 지워지고, 다시 돌아오지 않아요.'
      : (lv ? `받은 사람이 보려 한 만큼 ${lv}% 지워진 모습이에요. 원본은 이제 이 모습뿐이에요.` : '아직 아무도 닳게 하지 않은 장면이에요. 받은 사람이 똑바로 보려 할수록 지워져요.');
    $('gate').hidden = false; $('gate').style.opacity = 1; $('gateMsg').textContent = '장면을 불러오는 중…';
    try {
      curImg = await loadImage(cur.image_path);
      const watching = fragile && !receiving; // 보낸 사람은 가림 없이 지금 남은 모습을 봐요
      viewer.start(curImg, { seed: cur.id, ...(fragile ? { damage: damage[cur.id], wear: wears, onWear: wears ? wearChanged : null, plain: watching } : {}) });
      showMeter(fragile ? lv : null);
      if (watching) $('gate').hidden = true;
      $('gateMsg').textContent = '';
    } catch (_) { $('gateMsg').textContent = '장면을 불러오지 못했어요'; }
  } else { await flushWear(); viewer.stop(); }
}
/* 장면의 훼손을 저장해요: 2초마다 한 번, 그리고 화면을 떠날 때 */
let wearPending = null, wearTimer = 0, wearSaving = Promise.resolve();
function wearChanged(_cells, level) { wearPending = cur; showMeter(Math.round(level * 100)); if (!wearTimer) wearTimer = setTimeout(flushWear, 2000); }
function showMeter(pct) { const w = $('wearMeter'); if (pct == null) { w.hidden = true; return; } w.hidden = false; w.textContent = pct ? `${pct}% 지워짐 · 돌아오지 않아요` : '닳는 편지 · 아직 온전해요'; }
async function flushWear() {
  clearTimeout(wearTimer); wearTimer = 0;
  const m = wearPending; wearPending = null;
  const d = m && viewer.damage(); if (!d) return;
  const row = { message_id: m.id, w: d.w, h: d.h, cells: d.cells, level: Math.min(1, d.level) };
  damage[m.id] = { ...(damage[m.id] || {}), ...row };
  wearSaving = wearSaving.then(async () => {
    const { error } = await sb.from('letter_damage').upsert(row);
    if (error) toast('닳은 자리를 저장하지 못했어요: ' + (error.message || error.code));
  }).catch(() => {});
  await wearSaving;
}
addEventListener('pagehide', () => { flushWear(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushWear(); });
document.querySelectorAll('#reader [data-go]').forEach(b => b.addEventListener('click', () => go(+b.dataset.go)));
$('rClose').addEventListener('click', async () => { await flushWear(); viewer.stop(); $('reader').hidden = true; renderChat(); });
function hint(msg) { const s = $('s3msg'); s.textContent = msg; s.style.opacity = 1; setTimeout(() => { if (s.textContent === msg) s.style.opacity = 0; }, 5000); }
$('camBtn').addEventListener('click', async () => {
  if (!curImg) return;
  try { await viewer.useCamera(m => { $('gateMsg').textContent = m; }); $('gate').hidden = true; hint('화면 가운데를 잠깐 바라봐 주세요. 그다음엔 곁눈으로 둘러보세요.'); }
  catch (_) { $('gateMsg').textContent = '카메라를 열 수 없었어요. 손가락으로 볼 수 있어요.'; }
});
$('ptrBtn').addEventListener('click', () => { if (!curImg) return; viewer.usePointer(); $('gate').hidden = true; hint('누른 자리는 가려져요. 누른 채로 움직이면 그 둘레가 보여요.'); });
/* ---------- 이름: 장면이 무엇인지는 받는 사람이 정해요 ---------- */
let nameBtnT = 0;
// 장면을 열고 잠시 바라본 뒤에야 이름 짓기로 넘어갈 수 있어요
new MutationObserver(() => { if ($('gate').hidden && !$('stage3').hidden) { clearTimeout(nameBtnT); nameBtnT = setTimeout(() => { if (!$('stage3').hidden && !cur?.reply_to) $('toName').hidden = false; }, 6000); } }).observe($('gate'), { attributes: true, attributeFilter: ['hidden'] });
function showName() {
  if (!cur) return;
  const receiving = cur.recipient === me.id && cur.sender !== me.id, nm = nameOf(cur);
  const other = people[receiving ? cur.sender : cur.recipient]?.display_name || '';
  const replied = repliesTo(cur).length > 0;
  $('rTitle').textContent = nm || '이름 없는 장면'; $('rTitle').classList.toggle('wait', !nm);
  $('rBy').textContent = cur.reply_to ? '' : cur.named ? (receiving ? '내가 지은 이름' : `${other ? other + '님이' : '받는 사람이'} 지은 이름`)
    : replied ? (receiving ? '이 장면에는 장면으로 답했어요' : `${other ? other + '님이' : '받는 사람이'} 장면으로 답했어요`)
    : nm ? '' : receiving ? '이 장면에는 마지막에 이름이나 장면으로 답해요' : '받는 사람이 이름이나 장면으로 답해요';
  // 이름과 장면 답장은 둘 중 하나만: 장면으로 답했으면 이름 칸은 아예 보이지 않아요
  const canName = receiving && !cur.named && !replied;
  $('nameForm').hidden = !canName; $('nameDone').hidden = canName || (replied && !cur.named);
  if (!canName) {
    $('nameShown').textContent = cur.named || '아직 답이 없어요';
    $('nameShown').classList.toggle('wait', !cur.named);
    $('nameNote').textContent = cur.named ? `${receiving ? '내가' : (other ? other + '님이' : '받는 사람이')} ${shortWhen(cur.named_at || cur.created_at)}에 지은 이름이에요. 이제 이 장면은 이 이름으로 불려요.`
      : cur.sender === me.id && cur.recipient === me.id ? '나와의 채팅에서는 이름을 짓지 않아요. 링크나 대화방으로 보내면 받는 사람이 지어요.'
      : '받는 사람이 장면을 보고 이름이나 장면으로 답하면 여기에 남아요.';
  }
  const ne = $('nameEcho'); ne.textContent = ''; const ec = !canName && echoFor(cur); if (ec) ne.append(ec);
  showReplyState();
}
/* ---------- 장면으로 답하기: 이름 대신 장면으로. 둘 중 하나만 할 수 있어요 ---------- */
function repliesTo(m) { return m ? msgs.filter(x => x.reply_to === m.id && x.kind === 'art') : []; }
function showReplyState() {
  if (!cur) return;
  const receiving = cur.recipient === me.id && cur.sender !== me.id, self = cur.sender === me.id && cur.recipient === me.id;
  const list = repliesTo(cur), box2 = $('replyList'); box2.textContent = '';
  const other = people[receiving ? cur.sender : cur.recipient]?.display_name || '';
  // 이름을 지었으면 장면으로는 답하지 않아요. 보낸 사람에게는 받은 장면 답장만 보여요.
  $('replyOr').hidden = self || !!cur.reply_to || cur.recipient == null || !!cur.named || (!receiving && !list.length);
  $('replyBtn').hidden = !receiving || list.length > 0;
  $('replyBtn').textContent = '장면으로 답하기';
  $('replyLead').innerHTML = receiving
    ? (list.length ? '이 장면에는 장면으로 답했어요.' : '어떤 제목을 붙여야 할지 정말 모르겠다면<br>장면으로 답변해 보세요.<br><small>이름과 장면 중 하나로만 답할 수 있어요.</small>')
    : `${other ? other + '님이' : '받는 사람이'} 이름 대신 장면으로 답했어요.`;
  list.forEach(r => {
    const b = el('button', null, `답장 장면 열기 · ${shortWhen(r.created_at)}`);
    b.addEventListener('click', async () => { await flushWear(); viewer.stop(); openLetter(r); });
    box2.append(b);
  });
}
$('replyBtn').addEventListener('click', async () => {
  if (!cur || cur.reply_to) return;
  if (cur.named) return toast('이름으로 답한 장면에는 장면으로 답할 수 없어요');
  if (repliesTo(cur).length) return toast('이미 장면으로 답했어요');
  const to = cur.sender, replyTo = cur;
  if (!friends.some(f => f.other === to && f.status === 'accepted')) return toast('친구 사이일 때만 장면으로 답할 수 있어요');
  await flushWear(); viewer.stop(); $('reader').hidden = true;
  openComposer({ to, replyTo });
});
$('nameBtn').addEventListener('click', async () => {
  const v = $('nameIn').value.trim(); if (!v) return toast('이름을 적어 주세요');
  const btn = $('nameBtn'); btn.disabled = true;
  const { data, error } = await sb.rpc('name_letter', { p_message: cur.id, p_name: v });
  btn.disabled = false;
  if (error) {
    const e = String(error.message || '');
    return toast(/not_seen/.test(e) ? '장면을 먼저 봐 주세요' : /is_reply/.test(e) ? '답장으로 온 장면에는 이름을 짓지 않아요' : /replied/.test(e) ? '이미 장면으로 답한 장면이에요' : /already_named/.test(e) ? '이미 이름이 지어진 장면이에요' : /name_letter|function/i.test(e) ? '이름 짓기를 쓰려면 Supabase에서 0006_naming.sql을 먼저 실행해 주세요.' : '이름을 짓지 못했어요');
  }
  cur = { ...cur, named: data || v, named_at: new Date().toISOString() };
  msgs = msgs.map(m => m.id === cur.id ? { ...m, named: cur.named, named_at: cur.named_at } : m);
  $('nameIn').value = ''; showName(); notify(cur.id, { named: true }); toast('이름을 지어 주었어요');
});
const imgCache = {};
async function loadImage(path) {
  if (!path) throw new Error('no image');
  if (!imgCache[path]) { const { data, error } = await sb.storage.from('letters').download(path); if (error) throw error; imgCache[path] = URL.createObjectURL(data); }
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = imgCache[path]; });
}

/* ---------- 장면 편지 보관함 ---------- */
// 편지는 보관함에 만들어 두고, 보낼 때마다 그 순간의 모습을 복사해서 보내요.
// 대화방으로 보내면 메시지 한 통, 링크로 보내면 받는 사람이 없는 메시지 한 통과 그걸 여는 열쇠.
const sentFrom = id => msgs.filter(m => m.letter_id === id && m.sender === me.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
function thumb(path) {
  const box2 = el('div', 'thumb');
  if (path) loadImage(path).then(im => { const i = new Image(); i.src = im.src; i.alt = ''; box2.append(i); }).catch(() => {});
  return box2;
}
function renderBox() {
  const list = $('boxList'); list.textContent = '';
  if (!box.length) {
    const e = el('div', 'empty'); e.append(el('b', null, '보관함이 비어 있어요'));
    e.append(document.createTextNode('새 편지를 만들어 두면, 대화방으로 보내거나 링크로 카톡에 보낼 수 있어요.'));
    list.append(e); return;
  }
  box.forEach(async l => {
    const b = el('button', 'lcard'), t = el('div', 'txt');
    t.append(el('div', 'lt', boxLabel(l)));
    const sent = sentFrom(l.id).length;
    t.append(el('div', 'pv', `${shortWhen(l.updated_at)} 고침` + (sent ? ` · ${sent}번 보냄` : ' · 아직 보내지 않았어요') + (l.fragile ? ' · 닳는 편지' : '')));
    b.append(await thumb(l.image_path), t);
    b.addEventListener('click', () => openBoxLetter(l.id));
    list.append(b);
  });
}
$('boxBack').addEventListener('click', () => { location.hash = ''; });
$('boxNew').addEventListener('click', () => openComposer({}));

let openLetterId = null;
function openBoxLetter(id) { openLetterId = id; $('boxSheet').hidden = false; renderBoxLetter(); }
$('bClose').addEventListener('click', () => { $('boxSheet').hidden = true; openLetterId = null; });
const whereLabel = m => m.recipient == null ? '링크' : m.recipient === me.id ? '나와의 채팅' : (people[m.recipient]?.display_name || '알 수 없음');
function renderBoxLetter() {
  const l = box.find(x => x.id === openLetterId); if (!l) { $('boxSheet').hidden = true; return; }
  const c = $('bBody'); c.textContent = '';
  const pic2 = el('figure', 'stepPic'); pic2.append(thumb(l.image_path));
  pic2.append(el('figcaption', null, l.title || '')); c.append(pic2);
  if (l.context) c.append(el('p', 'bctx', l.context));
  if (l.words) c.append(el('p', 'bwords', l.words));
  const acts = el('div', 'bacts');
  const send = el('button', 'pill go', '보내기'); send.addEventListener('click', () => pickTarget(l));
  const edit = el('button', 'pill', '고치기'); edit.addEventListener('click', () => openComposer({ letter: l }));
  const del = el('button', 'ghost', '보관함에서 지우기'); let armed = 0;
  del.addEventListener('click', async () => {
    if (Date.now() - armed > 3000) { armed = Date.now(); del.textContent = '정말 지울까요? 보낸 편지는 남아요'; setTimeout(() => { del.textContent = '보관함에서 지우기'; }, 3000); return; }
    const { error } = await sb.from('letters').delete().eq('id', l.id);
    if (error) return toast('지우지 못했어요');
    if (l.image_path) sb.storage.from('letters').remove([l.image_path]).catch(() => {});
    box = box.filter(x => x.id !== l.id); $('boxSheet').hidden = true; openLetterId = null; renderBox(); toast('보관함에서 지웠어요');
  });
  acts.append(send, edit); c.append(acts);

  const sent = sentFrom(l.id);
  c.append(el('div', 'sec', sent.length ? '보낸 곳' : '아직 보내지 않았어요'));
  sent.forEach(m => {
    const row = el('div', 'sent'), t = el('div', 'txt');
    const lk = links[m.id], linkMsg = m.recipient == null;
    const st = linkMsg ? (lk?.opened_at ? STAGE[lk.stage] : '아직 열지 않았어요') : m.recipient === me.id ? '' : STAGE[reads[m.id]?.[m.recipient] || 0];
    const lv = Math.round(damageLevel(damage[m.id]) * 100);
    t.append(el('div', 'nm', whereLabel(m)), el('div', 'pv', [shortWhen(m.created_at), m.named ? `이름: ${m.named}` : st, lv ? `${lv}% 지워짐` : ''].filter(Boolean).join(' · ')));
    row.append(t);
    const ec = echoFor(m); if (ec) { ec.classList.add('inrow'); t.append(ec); }
    if (linkMsg && lk) {
      const again = el('button', 'ghost', '링크 다시 보내기'); again.addEventListener('click', () => shareUrl(linkUrl(lk.key)));
      const cutB = el('button', 'ghost', '거두기'); let armed2 = 0;
      cutB.addEventListener('click', async () => {
        if (Date.now() - armed2 > 3000) { armed2 = Date.now(); cutB.textContent = '정말 거둘까요?'; setTimeout(() => { cutB.textContent = '거두기'; }, 3000); return; }
        const { error } = await sb.from('messages').delete().eq('id', m.id);
        if (error) return toast('거두지 못했어요');
        if (m.image_path) sb.storage.from('letters').remove([m.image_path]).catch(() => {});
        msgs = msgs.filter(x => x.id !== m.id); delete links[m.id]; renderBoxLetter(); toast('링크를 거두었어요. 이제 그 링크로는 열 수 없어요');
      });
      row.append(again, cutB);
    } else if (!linkMsg) {
      const go2 = el('button', 'ghost', '대화방'); go2.addEventListener('click', () => { $('boxSheet').hidden = true; location.hash = 'chat-' + m.recipient; });
      row.append(go2);
    }
    c.append(row);
  });
  c.append(del);
}

/* 고르는 창: 보관함에서 어느 편지를 보낼지, 또는 편지를 어디로 보낼지 */
function showPick(title, items) {
  $('pTitle').textContent = title; const c = $('pBody'); c.textContent = '';
  items.forEach(async it => {
    const b = el('button', 'lcard'), t = el('div', 'txt');
    t.append(el('div', 'lt', it.label)); if (it.sub) t.append(el('div', 'pv', it.sub));
    if (it.path !== undefined) b.append(await thumb(it.path)); else if (it.person) b.append(avatar(it.person)); else b.append(el('div', 'av link', it.icon || '↗'));
    b.append(t); b.addEventListener('click', () => { $('pickSheet').hidden = true; it.onClick(); }); c.append(b);
  });
  $('pickSheet').hidden = false;
}
$('pClose').addEventListener('click', () => { $('pickSheet').hidden = true; });
function pickTarget(l) {
  const items = [{ label: '링크로 보내기', sub: '카톡이나 문자로 링크를 보내요. 받는 사람은 가입하지 않아도 열 수 있어요.', onClick: () => openComposer({ letter: l, to: null }) }];
  friends.filter(f => f.status === 'accepted').forEach(f => { const p = people[f.other]; items.push({ label: p?.display_name || '알 수 없음', sub: '@' + (p?.handle || '') + '의 대화방으로', person: p, onClick: () => openComposer({ letter: l, to: f.other }) }); });
  items.push({ label: '나와의 채팅', sub: '나에게 보내요', person: me, onClick: () => openComposer({ letter: l, to: me.id }) });
  showPick('어디로 보낼까요?', items);
}
// 세 갈래: 말 건네기는 바로 말하기, 콜라주로 마음 표현하기는 마음을 알아가는 길(말을 찾으면 말로, 못 찾으면 장면으로),
// 장면 편지는 보관함에 만들어 둔 장면을 골라 보내는 곳이에요.
$('artBtn').addEventListener('click', () => {
  const to = openId;
  if (!box.length) return toast('보관함에 장면이 아직 없어요. 콜라주로 마음 표현하기에서 시작해 보세요');
  showPick('어떤 장면을 보낼까요?', box.map(l => ({ label: boxLabel(l), sub: `${shortWhen(l.updated_at)} 고침` + (l.fragile ? ' · 닳는 편지' : ''), path: l.image_path || null, onClick: () => openComposer({ letter: l, to }) })));
});

/* 링크 */
function newKey() { const b = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const SHARE_TEXT = '장면 편지 한 통을 보내요. 이 장면의 이름을 지어 주세요.';
const linkUrl = k => new URL('letter.html', location.href).href.split('#')[0] + '#' + k;
async function shareUrl(url) {
  if (navigator.share) {
    try { await navigator.share({ title: 'Sappho', text: SHARE_TEXT, url }); return; }
    catch (e) { if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(`${SHARE_TEXT}\n${url}`); toast('문구와 링크를 복사했어요. 카톡에 붙여 넣어 보내세요'); }
  catch (_) { prompt('이 문구와 링크를 복사해서 보내세요', `${SHARE_TEXT}\n${url}`); }
}

/* ---------- 편지 쓰기: 보관함에 저장하거나, 고쳐서 바로 보내기 ---------- */
// cm.letter: 보관함의 편지(없으면 새 편지), cm.to: undefined 보관함에만 저장 · null 링크 · 아이디 대화방
const prev = makeViewer($('prevView'));
let cs = 0, pic = null, cm = {}; // pic: { blob?, url, canvas?, path? }
function showPicked() {
  const d = $('dropTxt'); d.textContent = '';
  $('collageBtn').textContent = pic?.collage ? '콜라주 이어서 고치기' : '사진 여러 장으로 콜라주 만들기';
  if (!pic) { d.innerHTML = cm.fork ? '마음을 담을 그림이나 사진을 고르세요<br><small>보낼지는 마지막에 정해요. 지금은 만들어 보기만 해요</small>' : '장면으로 보낼 그림이나 사진을 고르세요<br><small>받는 사람은 이걸 마지막에, 곁눈으로만 봐요</small>'; return; }
  const im = new Image(); im.src = pic.url; im.alt = '고른 장면'; d.append(im);
}
async function picCanvas() {
  if (pic.canvas) return pic.canvas;
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = pic.url; });
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0);
  return (pic.canvas = c);
}
function openComposer({ letter = null, to = undefined, replyTo = null, fork = false }) {
  cm = { letter, to, replyTo, fork: fork && !!to && !replyTo };
  $('plain').value = ''; $('plainBox').hidden = true; $('forkWords').classList.remove('on'); $('keepScene').checked = true;
  $('ctx').value = letter?.context || ''; $('words').value = letter?.words || '';
  $('heart').value = ''; $('aiNote').textContent = ''; $('file').value = ''; $('fragile').checked = !!letter?.fragile;
  pic = null; showPicked();
  if (letter?.image_path) loadImage(letter.image_path).then(im => { if (cm.letter !== letter) return; pic = { url: im.src, path: letter.image_path }; showPicked(); if (cs === 2) cstep(2); }).catch(() => toast('장면을 불러오지 못했어요'));
  const name = to === undefined ? null : to === null ? '링크' : to === me.id ? '나와의 채팅' : (people[to]?.display_name || '');
  $('cHead').textContent = cm.fork && !letter ? '새 장면으로 마음 표현해보기' : replyTo ? `「${nameOf(replyTo) || '이름 없는 장면'}」에 답하기` : to === undefined ? (letter ? '편지 고치기' : '새 편지') : to === null ? '링크로 보내기' : `${name}에게`;
  $('keepRow').hidden = to === undefined;
  $('keepTxt').innerHTML = letter ? '<b>보관함의 편지도 이렇게 고치기</b><br>끄면 이번에 보내는 편지만 바뀌어요.' : '<b>보관함에도 넣어 두기</b><br>나중에 다시 보내거나 링크로 보낼 수 있어요.';
  $('keep').checked = !letter;
  // 마음을 알아가는 흐름에서는 단계 이름도 바꿔요: 장면 → 마음 → 건네기
  const tabs = cm.fork ? ['장면', '마음', '건네기'] : ['맥락', '설명', '장면'];
  [...$('cTabs').children].forEach((t, i) => { t.textContent = tabs[i]; });
  $('pickSheet').hidden = true; $('compose').hidden = false;
  cstep(letter && to !== undefined ? (cm.fork ? 1.5 : 2) : 0);
}
$('cClose').addEventListener('click', () => { prev.stop(); $('compose').hidden = true; });
function cstep(n) {
  cs = n;
  document.querySelectorAll('#compose .step').forEach(s => { s.hidden = +s.dataset.s !== n; });
  const tab = cm.fork ? (n >= 1.5 ? 2 : n) : n;
  [...$('cTabs').children].forEach((s, i) => s.classList.toggle('on', i === tab));
  $('cBack').style.visibility = n ? 'visible' : 'hidden';
  $('cNext').hidden = n === 1.5; // 갈림길에서는 두 선택지 중 하나를 눌러요
  if (n === 1.5 && pic) $('forkPic').src = pic.url;
  $('cNext').textContent = n < 2 ? '다음' : cm.to === undefined ? '보관함에 저장' : cm.to === null ? '링크 만들기' : '보내기';
  if (n === 1 && pic) { $('stepPic').src = pic.url; }
  if (n === 2 && pic) { const im = new Image(); im.onload = () => prev.start(im); im.src = pic.url; } else prev.stop();
}
$('cBack').addEventListener('click', () => cstep(cs === 2 && cm.fork ? 1.5 : cs === 1.5 ? 1 : Math.max(0, cs - 1)));
const newPath = where => `${me.id}/${where}/${crypto.randomUUID()}.jpg`;
async function putPic(where) {
  const path = newPath(where);
  if (pic.blob) { const up = await sb.storage.from('letters').upload(path, pic.blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error; return path; }
  const cp = await sb.storage.from('letters').copy(pic.path, path);
  if (!cp.error) return path;
  const { data, error } = await sb.storage.from('letters').download(pic.path); if (error) throw error;
  const up = await sb.storage.from('letters').upload(path, data, { contentType: 'image/jpeg' }); if (up.error) throw up.error; return path;
}
$('cNext').addEventListener('click', async () => {
  if (cs === 0) { if (!pic) return toast('장면을 먼저 골라 주세요'); return cstep(1); }
  if (cs === 1) { if (!cm.fork && !$('words').value.trim()) return toast('작품 설명을 적어 주세요'); return cstep(cm.fork ? 1.5 : 2); }
  if (!pic) return toast('장면을 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요');
  const btn = $('cNext'), label = btn.textContent; btn.disabled = true; btn.textContent = '저장하는 중…';
  const fields = { context: $('ctx').value.trim(), words: $('words').value.trim(), fragile: $('fragile').checked };
  const made = []; // 실패하면 지울 새 파일
  try {
    // 1. 보관함
    let letter = cm.letter;
    if (cm.to === undefined || $('keep').checked) {
      const oldPath = letter?.image_path || null;
      const image_path = pic.blob || !oldPath ? await putPic('box') : oldPath;
      if (image_path !== oldPath) made.push(image_path);
      const row = { ...fields, image_path, updated_at: new Date().toISOString() };
      const q = letter ? sb.from('letters').update(row).eq('id', letter.id) : sb.from('letters').insert(row);
      const { data, error } = await q.select().single();
      if (error) throw error;
      if (oldPath && oldPath !== image_path) sb.storage.from('letters').remove([oldPath]).catch(() => {});
      box = [data, ...box.filter(x => x.id !== data.id)]; letter = cm.letter = data; made.length = 0;
      if (pic.blob) pic = { url: pic.url, path: image_path };
    }
    // 2. 보내기: 지금 모습을 복사해서
    if (cm.to !== undefined) {
      btn.textContent = '보내는 중…';
      const image_path = await putPic(cm.to === null ? 'link' : cm.to); made.push(image_path);
      const row = { sender: me.id, recipient: cm.to, kind: 'art', context: fields.context, words: fields.words, image_path };
      if (fields.fragile) row.fragile = true;
      if (letter) row.letter_id = letter.id;
      if (cm.replyTo && cm.to === cm.replyTo.sender) row.reply_to = cm.replyTo.id;
      const { data: m, error } = await sb.from('messages').insert(row).select().single();
      if (error) throw error;
      made.length = 0; if (!msgs.some(x => x.id === m.id)) msgs.push(m);
      if (cm.to === null) {
        const { data: lk, error: e2 } = await sb.from('letter_links').insert({ message_id: m.id, key: newKey() }).select().single();
        if (e2) throw e2;
        links[m.id] = lk; prev.stop(); $('compose').hidden = true;
        if (letter) openBoxLetter(letter.id);
        toast('링크를 만들었어요'); await shareUrl(linkUrl(lk.key));
      } else {
        if (cm.to !== me.id) notify(m.id);
        prev.stop(); $('compose').hidden = true; $('boxSheet').hidden = true;
        if (location.hash !== '#chat-' + cm.to) location.hash = 'chat-' + cm.to; else renderChat(true);
        toast('편지를 보냈어요');
      }
    } else {
      prev.stop(); $('compose').hidden = true; toast('보관함에 넣어 두었어요');
      openBoxLetter(letter.id);
    }
    refresh();
  } catch (err) {
    if (made.length) sb.storage.from('letters').remove(made).catch(() => {});
    const m = String(err?.message || err?.error || err || '');
    if (/reply_to/i.test(m)) toast('장면으로 답하기를 쓰려면 Supabase에서 0007_reply.sql을 먼저 실행해 주세요.');
    else if (cm.replyTo && /row-level security|duplicate|unique/i.test(m)) toast('이미 이름이나 장면으로 답한 편지예요.');
    else if (/public\.letters|"letters"|letter_id|letter_links|"recipient"/i.test(m)) toast('보관함과 링크를 쓰려면 Supabase에서 0005_letter_box.sql을 먼저 실행해 주세요.');
    else if (/fragile/i.test(m)) toast('닳는 편지를 쓰려면 Supabase에서 0003_damage.sql을 먼저 실행해 주세요. 체크를 끄면 바로 보낼 수 있어요.');
    else toast('잘 되지 않았어요: ' + (m || '알 수 없는 오류'));
  } finally { btn.disabled = false; btn.textContent = label; }
});
/* 갈림길: 만들어 보니 말로 해도 되는 마음이면 말로, 아니면 장면으로 */
$('forkScene').addEventListener('click', () => { if (!$('words').value.trim()) { toast('장면으로 보내려면 작품 설명이 필요해요'); return cstep(1); } cstep(2); });
$('forkWords').addEventListener('click', () => {
  const open = $('plainBox').hidden; $('plainBox').hidden = !open; $('forkWords').classList.toggle('on', open);
  if (open) setTimeout(() => $('plain').focus(), 50);
});
// 장면과 적은 마음을 보관함에 넣어요 (상대에게는 가지 않아요)
async function saveToBox() {
  if (!pic) return;
  const fields = { context: $('ctx').value.trim(), words: $('words').value.trim(), fragile: $('fragile').checked, updated_at: new Date().toISOString() };
  let image_path = cm.letter?.image_path || null;
  if (pic.blob || !image_path) image_path = await putPic('box');
  const row = { ...fields, image_path };
  const q = cm.letter ? sb.from('letters').update(row).eq('id', cm.letter.id) : sb.from('letters').insert(row);
  const { data, error } = await q.select().single(); if (error) throw error;
  box = [data, ...box.filter(x => x.id !== data.id)]; cm.letter = data;
  if (pic.blob) pic = { url: pic.url, path: image_path };
}
$('forkKeep').addEventListener('click', async () => {
  const btn = $('forkKeep'); btn.disabled = true;
  try { await saveToBox(); prev.stop(); $('compose').hidden = true; toast('보관함에 넣어 두었어요. 언제든 다시 꺼내 볼 수 있어요'); refresh(); }
  catch (err) { toast('넣어 두지 못했어요: ' + (err?.message || '알 수 없는 오류')); }
  finally { btn.disabled = false; }
});
$('sendPlain').addEventListener('click', async () => {
  const v = $('plain').value.trim(); if (!v) return toast('보낼 말을 적어 주세요');
  const btn = $('sendPlain'); btn.disabled = true; btn.textContent = '보내는 중…';
  try {
    // 장면은 상대에게 보내지 않고, 원하면 보관함에만 남겨요
    if ($('keepScene').checked) await saveToBox();
    const { data: m, error } = await sb.from('messages').insert({ sender: me.id, recipient: cm.to, kind: 'text', body: v }).select().single();
    if (error) throw error;
    if (!msgs.some(x => x.id === m.id)) msgs.push(m);
    if (cm.to !== me.id) notify(m.id);
    prev.stop(); $('compose').hidden = true;
    if (location.hash !== '#chat-' + cm.to) location.hash = 'chat-' + cm.to; else renderChat(true);
    toast($('keepScene').checked ? '말로 보냈어요. 장면은 보관함에 남겼어요' : '말로 보냈어요');
    refresh();
  } catch (err) { toast('보내지 못했어요: ' + (err?.message || '알 수 없는 오류')); }
  finally { btn.disabled = false; btn.textContent = '말로 보내기'; }
});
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
// 콜라주: 사진 여러 장을 한 장으로 붙여서 편지의 장면으로 써요. 다시 누르면 이어서 고쳐요.
$('collageBtn').addEventListener('click', () => {
  openCollage({ initial: pic?.collage || null, onDone: ({ blob, url, canvas, collage }) => { pic = { blob, url, canvas, collage }; $('file').value = ''; showPicked(); } });
});
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const c = await shrink(f, 1600);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
    pic = { blob, url: URL.createObjectURL(blob), canvas: c };
    showPicked();
  } catch (_) { toast('이 장면은 열 수 없어요'); }
});
$('aiBtn').addEventListener('click', async () => {
  const btn = $('aiBtn'), note = $('aiNote');
  btn.disabled = true; btn.textContent = '쓰는 중…'; note.textContent = '장면과 속마음을 읽고 쓰는 중이에요. 10초쯤 걸려요.';
  try {
    let image = null;
    if (pic) { const c = await picCanvas(), s = Math.min(1, 1000 / Math.max(c.width, c.height)), k = document.createElement('canvas'); k.width = Math.round(c.width * s); k.height = Math.round(c.height * s); k.getContext('2d').drawImage(c, 0, 0, k.width, k.height); image = k.toDataURL('image/jpeg', .8).split(',')[1]; }
    const { data, error } = await sb.functions.invoke('draft', { body: { context: $('ctx').value.trim(), heart: $('heart').value.trim(), tone: $('tone').value, image } });
    if (error || !data?.text) throw error || new Error('empty');
    $('words').value = data.text; note.textContent = '초안이에요. 내 말로 고쳐 써 주세요. 다시 누르면 새 초안을 받아요.';
  } catch (e) {
    const ctx = await e?.context?.json?.().catch(() => null);
    note.textContent = ctx?.error === 'not_allowed' ? '이 계정은 AI 초안을 쓸 수 없게 되어 있어요. 직접 써 주세요.'
      : ctx?.error === 'no_credit' ? '토큰이 다 떨어졌어요. Anthropic 콘솔에서 크레딧을 충전하면 다시 쓸 수 있어요. 지금은 직접 써 주세요.'
      : '초안을 받지 못했어요. 직접 쓰거나 잠시 뒤 다시 눌러 주세요.';
  } finally { btn.disabled = false; btn.textContent = 'Claude와 초안 쓰기'; }
});
