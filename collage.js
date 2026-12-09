// 사진 콜라주: 폰에서 사진 여러 장을 골라 한 장 위에 붙여요.
//   · 한 손가락으로 끌면 옮겨지고, 두 손가락으로 벌리고 돌리면 크기와 각도가 바뀌어요.
//   · 컴퓨터에서는 마우스로 끌고, 휠로 크기를, Shift+휠로 각도를 바꿔요.
//   · 다 만들면 한 장의 그림이 되어 편지에 들어가고, 폰에 사진으로 저장할 수도 있어요.
// openCollage({ initial, onDone }) : onDone({ blob, url, canvas, collage })

const RATIOS = { '4:5': 5 / 4, '1:1': 1, '9:16': 16 / 9 };
const BGS = ['#f8f1ec', '#ffffff', '#1a1416', '#9e2a2b'];
const W = 1200;

const css = `
#collage{position:fixed;inset:0;z-index:40;background:var(--bg,#1a1416);color:var(--ink,#efe3dd);display:flex;flex-direction:column}
#collage .chead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(10px + env(safe-area-inset-top)) 12px 10px;border-bottom:1px solid var(--line,#3d2f33)}
#collage .chead h2{font:700 20px "Gowun Batang",serif;margin:0}
#collage .cstage{flex:1;min-height:0;display:grid;place-items:center;padding:12px;position:relative}
#collage canvas{touch-action:none;box-shadow:0 2px 14px rgba(0,0,0,.25);border-radius:4px;max-width:100%;max-height:100%}
#collage .cempty[hidden]{display:none}
#collage .cempty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:var(--mute,#a8949a);pointer-events:none;padding:24px;line-height:1.8}
#collage .ctools{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;padding:10px 12px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line,#3d2f33)}
#collage .ctools .pill{min-height:40px;padding:0 14px;font-size:14px}
#collage .ctools .pill:disabled{opacity:.4}
#collage .sw{width:28px;height:28px;border-radius:50%;border:2px solid var(--line,#3d2f33);padding:0}
#collage .sw.on{outline:2px solid var(--seal,#9e2a2b);outline-offset:2px}
#collage .rat.on{background:var(--ink,#efe3dd);color:var(--bg,#1a1416)}
#collage .chint{width:100%;text-align:center;font-size:13px;color:var(--mute,#a8949a);margin:0}
`;

function shrinkToImage(file, max = 1600) {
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

export function openCollage({ initial = null, onDone } = {}) {
  if (!document.getElementById('collageCss')) { const s = document.createElement('style'); s.id = 'collageCss'; s.textContent = css; document.head.append(s); }
  const root = document.createElement('section'); root.id = 'collage'; root.setAttribute('aria-label', '사진 콜라주 만들기');
  root.innerHTML = `
    <div class="chead"><button class="ghost" data-a="close">닫기</button><h2>콜라주</h2><button class="pill go" data-a="done">다 만들었어요</button></div>
    <div class="cstage"><canvas aria-label="콜라주 판"></canvas><div class="cempty">사진을 여러 장 골라 한 장 위에 붙여 보세요.<br>한 손가락으로 옮기고, 두 손가락으로 크기와 각도를 바꿔요.</div></div>
    <div class="ctools">
      <label class="pill go" style="cursor:pointer">+ 사진<input type="file" accept="image/*" multiple hidden></label>
      <button class="pill" data-a="front" disabled>맨 앞으로</button>
      <button class="pill" data-a="del" disabled>빼기</button>
      <button class="pill" data-a="save">폰에 저장</button>
      <span style="display:flex;gap:6px">${Object.keys(RATIOS).map(r => `<button class="pill rat" data-r="${r}">${r}</button>`).join('')}</span>
      <span style="display:flex;gap:8px">${BGS.map(b => `<button class="sw" data-bg="${b}" style="background:${b}" aria-label="바탕색"></button>`).join('')}</span>
      <p class="chint" id="cHint"></p>
    </div>`;
  document.body.append(root);
  const $ = sel => root.querySelector(sel);
  const cv = $('canvas'), g = cv.getContext('2d');

  // 콜라주의 상태: 조각들(아래에서 위 순서)과 비율, 바탕색. 다시 열면 이어서 고칠 수 있어요.
  const st = initial ? { ratio: initial.ratio, bg: initial.bg, pieces: initial.pieces.map(p => ({ ...p })) } : { ratio: '4:5', bg: BGS[0], pieces: [] };
  let sel = st.pieces.length ? st.pieces.length - 1 : -1;
  const H = () => Math.round(W * RATIOS[st.ratio]);

  function fit() {
    const box = $('.cstage').getBoundingClientRect(), h = H();
    const sc = Math.min((box.width - 24) / W, (box.height - 24) / h);
    cv.width = Math.round(W * sc * devicePixelRatio); cv.height = Math.round(h * sc * devicePixelRatio);
    cv.style.width = Math.round(W * sc) + 'px'; cv.style.height = Math.round(h * sc) + 'px';
    draw();
  }
  function paint(ctx, scale, outline) {
    const h = H();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = st.bg; ctx.fillRect(0, 0, W, h);
    st.pieces.forEach((p, i) => {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(p.s, p.s);
      ctx.drawImage(p.img, -p.img.width / 2, -p.img.height / 2);
      if (outline && i === sel) { ctx.lineWidth = 3 / p.s / scale; ctx.setLineDash([10 / p.s / scale, 8 / p.s / scale]); ctx.strokeStyle = '#e0625a'; ctx.strokeRect(-p.img.width / 2, -p.img.height / 2, p.img.width, p.img.height); }
      ctx.restore();
    });
  }
  function draw() {
    paint(g, cv.width / W, true);
    $('.cempty').hidden = st.pieces.length > 0;
    $('[data-a="front"]').disabled = sel < 0 || sel === st.pieces.length - 1;
    $('[data-a="del"]').disabled = sel < 0;
    $('[data-a="done"]').disabled = !st.pieces.length; $('[data-a="save"]').disabled = !st.pieces.length;
    root.querySelectorAll('.rat').forEach(b => b.classList.toggle('on', b.dataset.r === st.ratio));
    root.querySelectorAll('.sw').forEach(b => b.classList.toggle('on', b.dataset.bg === st.bg));
    $('#cHint').textContent = st.pieces.length ? (sel >= 0 ? '고른 사진을 끌어 옮기고, 두 손가락으로 크기와 각도를 바꿔요.' : '사진을 눌러 고르세요.') : '';
  }
  // 화면 좌표 → 콜라주 좌표
  const toCanvas = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * W / b.width }; };
  function hit(pt) {
    for (let i = st.pieces.length - 1; i >= 0; i--) {
      const p = st.pieces[i], dx = pt.x - p.x, dy = pt.y - p.y, c = Math.cos(-p.r), s = Math.sin(-p.r);
      const lx = (dx * c - dy * s) / p.s, ly = (dx * s + dy * c) / p.s;
      if (Math.abs(lx) <= p.img.width / 2 && Math.abs(ly) <= p.img.height / 2) return i;
    }
    return -1;
  }

  // 손가락: 하나면 옮기기, 둘이면 크기와 각도
  const pts = new Map(); let start = null, prevSel = -1;
  function begin() {
    const p = st.pieces[sel]; if (!p) { start = null; return; }
    const a = [...pts.values()];
    start = { x: p.x, y: p.y, s: p.s, r: p.r, a: a.map(q => ({ ...q })) };
  }
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    const pt = toCanvas(e); pts.set(e.pointerId, pt);
    // 빈 곳을 누르면 고른 걸 풀지만, 곧바로 두 번째 손가락이 오면 고른 사진의 크기와 각도를 바꿔요
    if (pts.size === 1) { prevSel = sel; sel = hit(pt); }
    else if (sel < 0) sel = prevSel;
    begin(); draw();
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, toCanvas(e));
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

  $('input[type=file]').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = '';
    for (const f of files) {
      try {
        const img = await shrinkToImage(f), n = st.pieces.length, h = H();
        const s = Math.min(W * 0.6 / img.width, h * 0.6 / img.height);
        st.pieces.push({ img, x: W / 2 + ((n % 5) - 2) * 40, y: h / 2 + ((n % 5) - 2) * 40, s, r: ((n % 3) - 1) * 0.06 });
        sel = st.pieces.length - 1; draw();
      } catch (_) { $('#cHint').textContent = '열 수 없는 사진이 있어서 뺐어요.'; }
    }
  });
  root.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.r) { const old = H(); st.ratio = t.dataset.r; const k = H() / old; st.pieces.forEach(p => { p.y *= k; }); fit(); return; }
    if (t.dataset.bg) { st.bg = t.dataset.bg; draw(); return; }
    const a = t.dataset.a;
    if (a === 'front' && sel >= 0) { st.pieces.push(st.pieces.splice(sel, 1)[0]); sel = st.pieces.length - 1; draw(); }
    if (a === 'del' && sel >= 0) { st.pieces.splice(sel, 1); sel = -1; draw(); }
    if (a === 'close') {
      if (st.pieces.length && !initial && t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = '정말 닫을까요?'; setTimeout(() => { t.dataset.armed = ''; t.textContent = '닫기'; }, 3000); return; }
      close();
    }
    if (a === 'save') { const { blob } = await render(); saveToPhone(blob); }
    if (a === 'done') {
      t.disabled = true; t.textContent = '붙이는 중…';
      const out = await render();
      onDone?.({ ...out, collage: { ratio: st.ratio, bg: st.bg, pieces: st.pieces.map(p => ({ ...p })) } });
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
  const onResize = () => fit();
  addEventListener('resize', onResize);
  function close() { removeEventListener('resize', onResize); root.remove(); }
  requestAnimationFrame(fit);
}
