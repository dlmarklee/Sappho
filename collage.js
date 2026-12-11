// 사진 콜라주: 사진을 한 장씩 불러와 원하는 모양으로 오리고, 판 위에 붙여요.
//   · 오리기: 네모, 동그라미, 손가락으로 따라 그린 모양. 오리지 않고 통째로 붙일 수도 있어요.
//   · 판 위에서: 누른 사진이 맨 앞으로 와요. 한 손가락으로 옮기고, 두 손가락으로 크기와 각도를 바꿔요.
//     (컴퓨터에서는 마우스로 끌고, 휠로 크기를, Shift+휠로 각도를 바꿔요.)
//   · 붙인 사진은 언제든 다시 오릴 수 있어요. 처음 사진에서 다시 오려요.
//   · 다 만들면 한 장의 장면이 되어 편지에 들어가고, 폰에 사진으로 저장할 수도 있어요.
// openCollage({ initial, onDone }) : onDone({ blob, url, canvas, collage })

const RATIOS = { '4:5': 5 / 4, '1:1': 1, '9:16': 16 / 9 };
const BGS = ['#f8f1ec', '#ffffff', '#1a1416', '#9e2a2b'];
const W = 1200;

const css = `
#collage{position:fixed;inset:0;z-index:40;background:var(--bg,#1a1416);color:var(--ink,#efe3dd);display:flex;flex-direction:column}
#collage .chead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(10px + env(safe-area-inset-top)) 12px 10px;border-bottom:1px solid var(--line,#3d2f33)}
#collage .chead h2{font:700 20px "Gowun Batang",serif;margin:0}
#collage .cstage{flex:1;min-height:0;display:grid;place-items:center;padding:12px;position:relative;overflow:hidden;z-index:1}
/* 사진이 커도 위아래 단추(오리기, 붙이기…)는 늘 사진 앞에 보여요 */
#collage .chead,#collage .ctools{position:relative;z-index:3;background:inherit;flex:none}
#collage canvas{touch-action:none;box-shadow:0 2px 14px rgba(0,0,0,.25);border-radius:4px;max-width:100%;max-height:100%}
#collage .cempty[hidden]{display:none}
#collage .cempty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:var(--mute,#a8949a);pointer-events:none;padding:24px;line-height:1.8}
#collage .ctools{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;padding:10px 12px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line,#3d2f33)}
#collage .ctools .pill{min-height:40px;padding:0 14px;font-size:14px}
#collage .pill:disabled{opacity:.4}
#collage .sw{width:28px;height:28px;border-radius:50%;border:2px solid var(--line,#3d2f33);padding:0}
#collage .sw.on{outline:2px solid var(--seal,#9e2a2b);outline-offset:2px}
#collage .rat.on,#collage .mode.on{background:var(--ink,#efe3dd);color:var(--bg,#1a1416)}
#collage .chint{width:100%;text-align:center;font-size:13px;color:var(--mute,#a8949a);margin:0}
#collage .cut{position:absolute;inset:0;z-index:5;background:#120d0f;color:#efe3dd;display:flex;flex-direction:column}
#collage .cut[hidden]{display:none}
#collage .cut canvas{box-shadow:none;border-radius:0}
`;

function shrinkToCanvas(file, max = 1600) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c);
    };
    im.onerror = () => { URL.revokeObjectURL(u); no(new Error('image')); };
    im.src = u;
  });
}

// 오린 모양의 길. cut: { mode: 'rect'|'oval'|'free'|'none', x, y, w, h, pts }
function shapePath(cut, src) {
  const p = new Path2D();
  if (!cut || cut.mode === 'none') { p.rect(0, 0, src.width, src.height); return p; }
  if (cut.mode === 'free') { cut.pts.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); p.closePath(); return p; }
  const x = Math.min(cut.x, cut.x + cut.w), y = Math.min(cut.y, cut.y + cut.h), w = Math.abs(cut.w), h = Math.abs(cut.h);
  if (cut.mode === 'oval') p.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else p.rect(x, y, w, h);
  return p;
}
function shapeBox(cut, src) {
  let x0, y0, x1, y1;
  if (!cut || cut.mode === 'none') return { x: 0, y: 0, w: src.width, h: src.height };
  if (cut.mode === 'free') { const xs = cut.pts.map(p => p.x), ys = cut.pts.map(p => p.y); x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys); }
  else { x0 = Math.min(cut.x, cut.x + cut.w); x1 = Math.max(cut.x, cut.x + cut.w); y0 = Math.min(cut.y, cut.y + cut.h); y1 = Math.max(cut.y, cut.y + cut.h); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(src.width, Math.ceil(x1)); y1 = Math.min(src.height, Math.ceil(y1));
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}
function applyCut(src, cut) {
  const b = shapeBox(cut, src), c = document.createElement('canvas'); c.width = b.w; c.height = b.h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.translate(-b.x, -b.y); g.clip(shapePath(cut, src)); g.drawImage(src, 0, 0);
  return c;
}
const cutOk = cut => !!cut && (cut.mode === 'none' || (cut.mode === 'free' ? cut.pts.length >= 3 : Math.abs(cut.w) >= 8 && Math.abs(cut.h) >= 8));

export function openCollage({ initial = null, onDone } = {}) {
  if (!document.getElementById('collageCss')) { const s = document.createElement('style'); s.id = 'collageCss'; s.textContent = css; document.head.append(s); }
  const root = document.createElement('section'); root.id = 'collage'; root.setAttribute('aria-label', '사진 콜라주 만들기');
  root.innerHTML = `
    <div class="chead"><button class="ghost" data-a="close">닫기</button><h2>콜라주</h2><button class="pill go" data-a="done">다 만들었어요</button></div>
    <div class="cstage" id="board"><canvas aria-label="콜라주 판"></canvas><div class="cempty">아래의 <b>+ 사진</b>으로 사진을 한 장 불러와<br>원하는 모양으로 오려 붙여 보세요.<br>한 장씩, 여러 번 붙일 수 있어요.</div></div>
    <div class="ctools">
      <label class="pill go" style="cursor:pointer">+ 사진<input type="file" accept="image/*" hidden></label>
      <button class="pill" data-a="recut" disabled>다시 오리기</button>
      <button class="pill" data-a="back" disabled>맨 뒤로</button>
      <button class="pill" data-a="del" disabled>빼기</button>
      <button class="pill" data-a="save">폰에 저장</button>
      <span style="display:flex;gap:6px">${Object.keys(RATIOS).map(r => `<button class="pill rat" data-r="${r}">${r}</button>`).join('')}</span>
      <span style="display:flex;gap:8px">${BGS.map(b => `<button class="sw" data-bg="${b}" style="background:${b}" aria-label="바탕색"></button>`).join('')}</span>
      <p class="chint" id="cHint"></p>
    </div>
    <div class="cut" hidden>
      <div class="chead"><button class="ghost" data-k="cancel">그만두기</button><h2>모양대로 오리기</h2><button class="pill go" data-k="ok">붙이기</button></div>
      <div class="cstage" id="cutStage"><canvas aria-label="오릴 사진"></canvas></div>
      <div class="ctools">
        <button class="pill mode" data-m="rect">네모</button><button class="pill mode" data-m="oval">동그라미</button>
        <button class="pill mode" data-m="free">손으로 오리기</button><button class="pill mode" data-m="none">오리지 않기</button>
        <p class="chint" id="kHint"></p>
      </div>
    </div>`;
  document.body.append(root);
  const $ = sel => root.querySelector(sel);
  const cv = $('#board canvas'), g = cv.getContext('2d');

  // 콜라주의 상태: 조각들(아래에서 위 순서)과 비율, 바탕색. 다시 열면 이어서 고칠 수 있어요.
  // 조각: { src: 처음 사진, cut: 오린 모양, img: 오린 결과, x, y, s, r }
  const st = initial ? { ratio: initial.ratio, bg: initial.bg, pieces: initial.pieces.map(p => ({ ...p })) } : { ratio: '4:5', bg: BGS[0], pieces: [] };
  let sel = st.pieces.length ? st.pieces.length - 1 : -1;
  const H = () => Math.round(W * RATIOS[st.ratio]);

  /* ---------- 판 ---------- */
  function fit() {
    const box = $('#board').getBoundingClientRect(), h = H();
    const sc = Math.min((box.width - 24) / W, (box.height - 24) / h);
    if (!(sc > 0)) return;
    cv.width = Math.round(W * sc * devicePixelRatio); cv.height = Math.round(h * sc * devicePixelRatio);
    cv.style.width = Math.round(W * sc) + 'px'; cv.style.height = Math.round(h * sc) + 'px';
    draw();
  }
  function paint(ctx, scale, outline) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = st.bg; ctx.fillRect(0, 0, W, H());
    st.pieces.forEach((p, i) => {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(p.s, p.s);
      ctx.drawImage(p.img, -p.img.width / 2, -p.img.height / 2);
      if (outline && i === sel) { const k = 1 / p.s / scale; ctx.lineWidth = 2.5 * k; ctx.setLineDash([9 * k, 7 * k]); ctx.strokeStyle = '#e0625a'; ctx.strokeRect(-p.img.width / 2, -p.img.height / 2, p.img.width, p.img.height); }
      ctx.restore();
    });
  }
  function draw() {
    paint(g, cv.width / W, true);
    $('.cempty').hidden = st.pieces.length > 0;
    for (const a of ['recut', 'del']) $(`[data-a="${a}"]`).disabled = sel < 0;
    $('[data-a="back"]').disabled = sel <= 0;
    $('[data-a="done"]').disabled = !st.pieces.length; $('[data-a="save"]').disabled = !st.pieces.length;
    root.querySelectorAll('.rat').forEach(b => b.classList.toggle('on', b.dataset.r === st.ratio));
    root.querySelectorAll('.sw').forEach(b => b.classList.toggle('on', b.dataset.bg === st.bg));
    $('#cHint').textContent = !st.pieces.length ? '' : sel >= 0 ? '끌어서 옮기고, 두 손가락으로 크기와 각도를 바꿔요. 다른 사진을 누르면 그 사진이 앞으로 와요.' : '사진을 누르면 맨 앞으로 오고 고를 수 있어요.';
  }
  // 화면 좌표 → 판 좌표
  const toBoard = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * W / b.width }; };
  // 오린 모양의 투명한 곳은 누르지 않은 것으로 쳐요
  function hit(pt) {
    for (let i = st.pieces.length - 1; i >= 0; i--) {
      const p = st.pieces[i], dx = pt.x - p.x, dy = pt.y - p.y, c = Math.cos(-p.r), s = Math.sin(-p.r);
      const lx = (dx * c - dy * s) / p.s + p.img.width / 2, ly = (dx * s + dy * c) / p.s + p.img.height / 2;
      if (lx < 0 || ly < 0 || lx >= p.img.width || ly >= p.img.height) continue;
      try { if (p.img.getContext('2d', { willReadFrequently: true }).getImageData(lx | 0, ly | 0, 1, 1).data[3] < 20) continue; } catch (_) { /* 못 읽으면 네모로 */ }
      return i;
    }
    return -1;
  }
  const pts = new Map(); let start = null, prevSel = -1;
  function begin() {
    const p = st.pieces[sel]; if (!p) { start = null; return; }
    start = { x: p.x, y: p.y, s: p.s, r: p.r, a: [...pts.values()].map(q => ({ ...q })) };
  }
  cv.addEventListener('pointerdown', e => {
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 합성 이벤트 */ }
    const pt = toBoard(e); pts.set(e.pointerId, pt);
    if (pts.size === 1) {
      prevSel = sel; const i = hit(pt);
      // 누른 사진은 맨 앞으로
      if (i >= 0 && i !== st.pieces.length - 1) st.pieces.push(st.pieces.splice(i, 1)[0]);
      sel = i >= 0 ? st.pieces.length - 1 : -1;
    } else if (sel < 0) sel = prevSel; // 빈 곳을 짚고 곧바로 두 번째 손가락이 오면 고른 사진을 바꿔요
    begin(); draw();
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, toBoard(e));
    const p = st.pieces[sel]; if (!p || !start) return;
    const a = [...pts.values()];
    if (a.length === 1 && start.a.length === 1) { p.x = start.x + a[0].x - start.a[0].x; p.y = start.y + a[0].y - start.a[0].y; }
    else if (a.length >= 2 && start.a.length >= 2) {
      const [a0, a1] = start.a, [b0, b1] = a;
      const d0 = Math.hypot(a1.x - a0.x, a1.y - a0.y) || 1, d1 = Math.hypot(b1.x - b0.x, b1.y - b0.y);
      p.s = Math.max(0.03, Math.min(8, start.s * d1 / d0));
      p.r = start.r + Math.atan2(b1.y - b0.y, b1.x - b0.x) - Math.atan2(a1.y - a0.y, a1.x - a0.x);
      p.x = start.x + (b0.x + b1.x) / 2 - (a0.x + a1.x) / 2; p.y = start.y + (b0.y + b1.y) / 2 - (a0.y + a1.y) / 2;
    }
    draw();
  });
  const end = e => { pts.delete(e.pointerId); begin(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => {
    const p = st.pieces[sel]; if (!p) return; e.preventDefault();
    if (e.shiftKey) p.r += e.deltaY * 0.002; else p.s = Math.max(0.03, Math.min(8, p.s * Math.exp(-e.deltaY * 0.0015)));
    draw();
  }, { passive: false });

  /* ---------- 오리기 ---------- */
  const kv = $('#cutStage canvas'), kg = kv.getContext('2d');
  let K = null; // { src, cut, done, drag }
  const defaultBox = src => ({ x: src.width * .1, y: src.height * .1, w: src.width * .8, h: src.height * .8 });
  function openCut(src, cut, done) {
    K = { src, cut: cut ? JSON.parse(JSON.stringify(cut)) : { mode: 'rect', ...defaultBox(src) }, done, drag: null };
    $('.cut').hidden = false; requestAnimationFrame(fitCut);
  }
  function fitCut() {
    if (!K) return;
    const box = $('#cutStage').getBoundingClientRect(), sc = Math.min((box.width - 24) / K.src.width, (box.height - 24) / K.src.height);
    if (!(sc > 0)) return;
    kv.width = Math.round(K.src.width * sc * devicePixelRatio); kv.height = Math.round(K.src.height * sc * devicePixelRatio);
    kv.style.width = Math.round(K.src.width * sc) + 'px'; kv.style.height = Math.round(K.src.height * sc) + 'px';
    drawCut();
  }
  const kScale = () => kv.width / K.src.width; // 사진 1px 이 캔버스에서 몇 px 인지
  const handleR = () => 26 * devicePixelRatio / kScale(); // 모서리 손잡이를 잡을 수 있는 거리 (사진 좌표)
  const corners = c => [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]];
  function drawCut() {
    const { src, cut } = K, s = kScale();
    kg.setTransform(s, 0, 0, s, 0, 0); kg.clearRect(0, 0, src.width, src.height); kg.drawImage(src, 0, 0);
    if (cut.mode !== 'none' && (cut.mode !== 'free' || cut.pts.length >= 2)) {
      // 오려 낼 바깥은 어둡게
      const path = shapePath(cut, src), all = new Path2D(); all.rect(0, 0, src.width, src.height); all.addPath(path);
      kg.save(); kg.fillStyle = 'rgba(10,6,8,.62)'; kg.fill(all, 'evenodd');
      kg.lineWidth = 2.5 / s * devicePixelRatio; kg.setLineDash([9 / s, 7 / s]); kg.strokeStyle = '#efe3dd'; kg.stroke(path); kg.restore();
      if (cut.mode !== 'free') { kg.fillStyle = '#e0625a'; corners(cut).forEach(([x, y]) => { kg.beginPath(); kg.arc(x, y, 9 / s * devicePixelRatio, 0, Math.PI * 2); kg.fill(); }); }
    }
    root.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.m === cut.mode));
    $('#kHint').textContent = {
      rect: '안쪽을 끌면 옮겨지고, 빨간 모서리를 끌면 크기가 바뀌어요. 바깥을 끌면 새로 그려요.',
      oval: '안쪽을 끌면 옮겨지고, 빨간 모서리를 끌면 크기가 바뀌어요. 바깥을 끌면 새로 그려요.',
      free: '손가락으로 오리고 싶은 모양을 따라 그리세요. 손을 떼면 처음 자리와 이어져요.',
      none: '사진을 오리지 않고 통째로 붙여요.',
    }[cut.mode];
    $('[data-k="ok"]').disabled = !cutOk(cut);
  }
  const toImg = e => { const b = kv.getBoundingClientRect(); return { x: (e.clientX - b.left) * K.src.width / b.width, y: (e.clientY - b.top) * K.src.width / b.width }; };
  kv.addEventListener('pointerdown', e => {
    if (!K) return; try { kv.setPointerCapture(e.pointerId); } catch (_) { /* 합성 이벤트 */ }
    const p = toImg(e), c = K.cut;
    if (c.mode === 'none') return;
    if (c.mode === 'free') { c.pts = [p]; K.drag = { kind: 'free' }; drawCut(); return; }
    const r = handleR(), cs = corners(c), ci = cs.findIndex(([x, y]) => Math.hypot(p.x - x, p.y - y) < r);
    const inside = p.x >= Math.min(c.x, c.x + c.w) && p.x <= Math.max(c.x, c.x + c.w) && p.y >= Math.min(c.y, c.y + c.h) && p.y <= Math.max(c.y, c.y + c.h);
    if (ci >= 0) { const [ox, oy] = cs[3 - ci]; K.drag = { kind: 'size', ox, oy }; } // 잡은 모서리의 맞은편을 고정하고 늘려요
    else if (inside) K.drag = { kind: 'move', p, x: c.x, y: c.y };
    else { c.x = p.x; c.y = p.y; c.w = 0; c.h = 0; K.drag = { kind: 'size', ox: p.x, oy: p.y }; }
    drawCut();
  });
  kv.addEventListener('pointermove', e => {
    if (!K?.drag) return;
    const p = toImg(e), c = K.cut, d = K.drag, cl = (v, m) => Math.max(0, Math.min(m, v));
    if (d.kind === 'free') { const q = c.pts[c.pts.length - 1]; if (Math.hypot(p.x - q.x, p.y - q.y) > 3) c.pts.push({ x: cl(p.x, K.src.width), y: cl(p.y, K.src.height) }); }
    if (d.kind === 'move') { c.x = d.x + p.x - d.p.x; c.y = d.y + p.y - d.p.y; }
    if (d.kind === 'size') { c.x = d.ox; c.y = d.oy; c.w = cl(p.x, K.src.width) - d.ox; c.h = cl(p.y, K.src.height) - d.oy; }
    drawCut();
  });
  const kEnd = () => {
    if (!K?.drag) return; K.drag = null;
    const c = K.cut; if (c.mode === 'rect' || c.mode === 'oval') { if (c.w < 0) { c.x += c.w; c.w = -c.w; } if (c.h < 0) { c.y += c.h; c.h = -c.h; } }
    drawCut();
  };
  kv.addEventListener('pointerup', kEnd); kv.addEventListener('pointercancel', kEnd);
  $('.cut').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t || !K) return;
    if (t.dataset.m) {
      const m = t.dataset.m, c = K.cut;
      if (m === 'free') K.cut = { mode: 'free', pts: [] };
      else if (m === 'none') K.cut = { mode: 'none' };
      else {
        // 네모와 동그라미 사이를 오갈 때는 자리를 그대로, 그 밖에서 올 때는 새 자리에서 시작해요
        const box = (c.mode === 'rect' || c.mode === 'oval') ? { x: c.x, y: c.y, w: c.w, h: c.h } : defaultBox(K.src);
        if (m === 'oval' && c.mode !== 'rect' && c.mode !== 'oval') { const sq = Math.min(box.w, box.h); box.x += (box.w - sq) / 2; box.y += (box.h - sq) / 2; box.w = box.h = sq; }
        K.cut = { mode: m, ...box };
      }
      drawCut(); return;
    }
    if (t.dataset.k === 'cancel') { const k = K; K = null; $('.cut').hidden = true; k.done(null); }
    if (t.dataset.k === 'ok' && cutOk(K.cut)) { const k = K; K = null; $('.cut').hidden = true; k.done({ cut: k.cut, img: applyCut(k.src, k.cut) }); }
  });

  /* ---------- 버튼 ---------- */
  $('input[type=file]').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let src; try { src = await shrinkToCanvas(f); } catch (_) { $('#cHint').textContent = '이 사진은 열 수 없어요.'; return; }
    openCut(src, null, res => {
      if (!res) return;
      const h = H(), n = st.pieces.length, s = Math.min(W * 0.55 / res.img.width, h * 0.55 / res.img.height, 2);
      st.pieces.push({ src, cut: res.cut, img: res.img, x: W / 2 + ((n % 5) - 2) * 36, y: h / 2 + ((n % 5) - 2) * 36, s, r: 0 });
      sel = st.pieces.length - 1; draw();
    });
  });
  root.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t || t.closest('.cut')) return;
    if (t.dataset.r) { const old = H(); st.ratio = t.dataset.r; const k = H() / old; st.pieces.forEach(p => { p.y *= k; }); fit(); return; }
    if (t.dataset.bg) { st.bg = t.dataset.bg; draw(); return; }
    const a = t.dataset.a, p = st.pieces[sel];
    if (a === 'recut' && p) openCut(p.src, p.cut, res => { if (!res) return; p.cut = res.cut; p.img = res.img; draw(); });
    if (a === 'back' && p) { st.pieces.unshift(st.pieces.splice(sel, 1)[0]); sel = 0; draw(); }
    if (a === 'del' && p) { st.pieces.splice(sel, 1); sel = -1; draw(); }
    if (a === 'close') {
      if (st.pieces.length && !initial && t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = '정말 닫을까요?'; setTimeout(() => { t.dataset.armed = ''; t.textContent = '닫기'; }, 3000); return; }
      close();
    }
    if (a === 'save') { const { blob } = await render(); saveToPhone(blob); }
    if (a === 'done') {
      t.disabled = true; t.textContent = '붙이는 중…';
      const out = await render();
      onDone?.({ ...out, collage: { ratio: st.ratio, bg: st.bg, pieces: st.pieces.map(q => ({ ...q })) } });
      close();
    }
  });
  async function render() {
    const c = document.createElement('canvas'); c.width = W; c.height = H();
    paint(c.getContext('2d'), 1, false);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .88));
    return { blob, url: URL.createObjectURL(blob), canvas: c };
  }
  async function saveToPhone(blob) {
    const file = new File([blob], `sappho-collage-${Date.now()}.jpg`, { type: 'image/jpeg' });
    // 폰에서는 공유 창에서 "이미지 저장"을 누르면 사진첩에 들어가요
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Sappho 콜라주' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $('#cHint').textContent = '사진으로 내려받았어요.';
  }
  const onResize = () => { fit(); fitCut(); };
  addEventListener('resize', onResize);
  function close() { removeEventListener('resize', onResize); root.remove(); }
  requestAnimationFrame(fit);
}
