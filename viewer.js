// 곁눈 화면: 시선이 닿는 곳은 어둡게 가려지고, 그 바깥만 흐릿하게 보여요.
// 시선은 카메라(얼굴과 눈의 방향)로 읽거나, 카메라가 없으면 손가락·마우스로 대신해요.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

const T = {
  ring: .26, ringW: .13,       // 빛이 모이는 고리의 거리와 폭 (화면 짧은 변 대비)
  holeCam: .72, holePtr: .62,  // 시선 주변 어두운 원의 크기
  // 카메라로 볼 때만: 눈은 손가락만큼 빨리 움직이지 못하고, 시선 읽기도 조금씩 흔들려서 따로 맞춰요
  ringCam: .31, ringWCam: .15, // 드러나는 고리를 어두운 원의 가장자리에 걸리게
  camMove: 2.6,                // 눈의 작은 움직임도 손가락의 휙 넘김만큼 쳐 줘요
  decayStillCam: .2,           // 드러난 자리가 손가락보다 천천히 다시 어두워져요
  wearCam: .28, dwellCam: .6,  // 닳는 편지: 더 천천히, 그리고 시선이 0.6초쯤 한 곳에 머물 때만 닳아요
  // 흐림: [줄이는 배율, 시선에서 닿는 거리]. 배율이 클수록 더 뭉개져요
  blur: [[8, 1.9], [17, 1.5], [34, 1.15]],
  base: 3,        // 그 밖의 곳에 깔리는 장면의 흐림 (클수록 뭉개져요)
  blurRef: 360,   // 흐림 배율은 장면이 이 크기(짧은 변, 화면 px)로 보일 때 기준. 컴퓨터처럼 크게 보이면 그만큼 더 흐려져요
  // 장면은 흐리게 보이지만, 세로로 폭이 있는 한 줄만 그린 그대로 선명해요.
  // 그 줄이 어디인지는 편지마다 무작위라 받는 사람은 몰라요. 경계는 부드럽게 녹여서 티가 나지 않게.
  band: .18,      // 선명한 줄의 폭 (장면 가로 대비)
  bandSoft: .06,  // 줄 양옆이 흐림으로 녹아드는 폭 (장면 가로 대비)
  dim: .12,       // 화면 전체를 늘 이만큼 어둡게
  hide: .9,       // 비껴 보지 않은 곳을 덮는 어둠의 진하기
  core: .35, reveal: 2.0, decay: .07, decayStill: .48, fovEat: 2.5,
  wear: .55,      // 똑바로 볼 때 장면이 닳는 빠르기 (1초에 중심이 55%씩)
  wearR: .14,     // 닳는 자리의 크기 (화면 짧은 변 대비)
};
export const DMG_W = 48; // 훼손 지도의 가로 칸 수 (세로는 장면 비율대로)

export function makeViewer(view) {
  const vx = view.getContext('2d');
  const src = document.createElement('canvas'), sx = src.getContext('2d');
  const orig = document.createElement('canvas'), ox = orig.getContext('2d');
  const ruin = document.createElement('canvas'), rx = ruin.getContext('2d');
  const dmc = document.createElement('canvas'), dmx = dmc.getContext('2d');
  const tmp = document.createElement('canvas'), tx = tmp.getContext('2d');
  const mc = document.createElement('canvas'), mx = mc.getContext('2d');
  let W = 1, H = 1, SW = 1, SH = 1, dpr = 1, fit = { x: 0, y: 0, w: 0, h: 0 }, blurs = [], baseBlur = null;
  const pc = document.createElement('canvas'), px2 = pc.getContext('2d'); // 흐림이 들어갈 조각들
  const sharp = document.createElement('canvas'), shx = sharp.getContext('2d');
  let spots = [];
  const MW = 40; let MH = 40, mask = new Float32Array(MW * MH);
  let mode = 'ptr', gx = .5, gy = .5, pgx = .5, pgy = .5, motion = 0, present = false, eyeJolt = 0, veil = 1;
  let run = false, last = 0, raf = 0, still = 0;
  // 훼손: 장면 위의 칸마다 0(온전)~1(지워짐). 줄어들지 않아요.
  let plain = false, DW = DMG_W, DH = 32, dmg = null, wear = false, onWear = null, dmgDirty = false, lastCompose = 0;

  // 지워진 모습: 형체가 녹아 없어지고 빛이 빠진 종이
  function buildRuin() {
    ruin.width = W; ruin.height = H;
    const sm = document.createElement('canvas'), sc = sm.getContext('2d');
    sm.width = Math.max(2, Math.round(W / 60)); sm.height = Math.max(2, Math.round(H / 60));
    sc.drawImage(orig, 0, 0, sm.width, sm.height);
    rx.imageSmoothingQuality = 'high'; rx.drawImage(sm, 0, 0, W, H);
    // 바랜 종이처럼 하얗게 빠져요 (어두운 화면 위에서도 지워진 자리가 보이게)
    rx.fillStyle = 'rgba(232,220,212,.86)'; rx.fillRect(0, 0, W, H);
    let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < (W * H) / 260; i++) { rx.fillStyle = `rgba(${r() < .7 ? '120,100,96' : '255,255,255'},${.08 + r() * .18})`; rx.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
  }
  // 원본 위에 훼손 지도만큼 지워진 모습을 덮어 지금의 장면을 만들어요
  function compose() {
    sx.globalCompositeOperation = 'source-over'; sx.drawImage(orig, 0, 0);
    if (!dmg) return;
    const id = dmx.createImageData(DW, DH);
    let any = false;
    for (let k = 0; k < dmg.length; k++) { const a = Math.round(Math.min(1, dmg[k] * 1.15) * 255); id.data[k * 4 + 3] = a; if (a) any = true; }
    if (!any) return;
    dmx.putImageData(id, 0, 0);
    const t = document.createElement('canvas'), tc = t.getContext('2d'); t.width = W; t.height = H;
    tc.drawImage(ruin, 0, 0); tc.globalCompositeOperation = 'destination-in'; tc.imageSmoothingEnabled = true; tc.drawImage(dmc, 0, 0, W, H);
    sx.drawImage(t, 0, 0);
  }

  function layout() {
    const r = view.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1); SW = Math.max(1, r.width); SH = Math.max(1, r.height);
    view.width = Math.round(SW * dpr); view.height = Math.round(SH * dpr);
    const s = Math.min(SW / W, SH / H); fit = { w: W * s, h: H * s, x: (SW - W * s) / 2, y: (SH - H * s) / 2 };
    tmp.width = SW; tmp.height = SH;
    buildPatches(); buildBlurs();
    MH = Math.max(8, Math.round(MW * SH / SW)); mask = new Float32Array(MW * MH); mc.width = MW; mc.height = MH;
  }
  // 편지마다 선명한 줄의 자리를 정해요 (같은 편지는 늘 같은 자리)
  function makeSpots(seed) {
    let h = 2166136261; for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    spots = [((h >>> 0) % 10000) / 10000];
  }
  // 흐림이 들어갈 자리: 선명한 줄 하나를 뺀 나머지 전부
  function buildPatches() {
    pc.width = SW; pc.height = SH; px2.clearRect(0, 0, SW, SH);
    px2.fillStyle = '#000'; px2.fillRect(0, 0, SW, SH);
    const bw = T.band * fit.w, soft = T.bandSoft * fit.w;
    const x0 = fit.x + soft + (spots[0] || 0) * Math.max(0, fit.w - bw - 2 * soft), x1 = x0 + bw;
    const g = px2.createLinearGradient(x0 - soft, 0, x1 + soft, 0), a = soft / (bw + 2 * soft);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(a, '#000'); g.addColorStop(1 - a, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    px2.globalCompositeOperation = 'destination-out'; px2.fillStyle = g; px2.fillRect(x0 - soft, 0, bw + 2 * soft, SH);
    px2.globalCompositeOperation = 'source-over';
    sharp.width = SW; sharp.height = SH;
  }
  function buildBlurs() {
    shx.fillStyle = '#000'; shx.fillRect(0, 0, SW, SH); shx.imageSmoothingQuality = 'high';
    shx.drawImage(src, fit.x, fit.y, fit.w, fit.h);
    baseBlur = blurAt(T.base);
    blurs = T.blur.map(([f, reach]) => ({ c: blurAt(f), reach }));
  }
  function blurAt(f) {
    f *= Math.max(1, Math.min(fit.w, fit.h) / T.blurRef); // 화면이 커도 같은 정도로 흐려 보이게
    {
      const sm = document.createElement('canvas'), sc = sm.getContext('2d');
      sm.width = Math.max(2, Math.round(SW / f)); sm.height = Math.max(2, Math.round(SH / f));
      sc.fillStyle = '#000'; sc.fillRect(0, 0, sm.width, sm.height);
      sc.drawImage(src, fit.x / f, fit.y / f, fit.w / f, fit.h / f);
      const big = document.createElement('canvas'), bc = big.getContext('2d'); big.width = SW; big.height = SH;
      bc.imageSmoothingQuality = 'high'; bc.drawImage(sm, 0, 0, SW, SH);
      // 흐림은 선명한 줄 밖에만 남기고, 그 줄에서는 그린 그대로의 장면이 보여요
      bc.globalCompositeOperation = 'destination-in'; bc.drawImage(pc, 0, 0);
      bc.globalCompositeOperation = 'destination-over'; bc.drawImage(sharp, 0, 0);
      bc.globalCompositeOperation = 'source-over';
      return big;
    }
  }

  function step(dt) {
    const cam = mode === 'cam';
    const sp = Math.hypot(gx - pgx, (gy - pgy) * SH / SW) / Math.max(dt, 1e-3) * (cam ? T.camMove : 1); pgx = gx; pgy = gy;
    motion += (clamp(sp / 1.1 + eyeJolt) - motion) * clamp(dt * 8); eyeJolt *= Math.pow(.02, dt);
    still = present && motion < .15 ? still + dt : 0;
    const short = Math.min(SW, SH), cw = SW / MW, ch = SH / MH;
    const ring = cam ? T.ringCam : T.ring, ringW = cam ? T.ringWCam : T.ringW;
    const dec = dt * (T.decay + (cam ? T.decayStillCam : T.decayStill) * (present ? 1 - motion : 1));
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const k = j * MW + i, d = Math.hypot((i + .5) * cw - gx * SW, (j + .5) * ch - gy * SH) / short;
      let v = mask[k] - dec;
      if (present) {
        v += Math.exp(-(((d - ring) / ringW) ** 2)) * motion * T.reveal * dt;
        v -= Math.exp(-((d / (ring * .55)) ** 2)) * T.fovEat * dt;
      }
      mask[k] = clamp(v);
    }
    // 똑바로 보려는 자리(시선의 한가운데)부터 장면이 닳아요. 되돌아오지 않아요.
    if (wear && dmg && present && (!cam || still > T.dwellCam)) {
      const wr = cam ? T.wearCam : T.wear;
      const rr = T.wearR * short, cx = gx * SW, cy = gy * SH;
      for (let j = 0; j < DH; j++) for (let i = 0; i < DW; i++) {
        const px = fit.x + (i + .5) / DW * fit.w, py = fit.y + (j + .5) / DH * fit.h;
        const g = Math.exp(-((Math.hypot(px - cx, py - cy) / rr) ** 2));
        if (g < .02) continue;
        const k = j * DW + i, nv = Math.min(1, dmg[k] + g * wr * dt);
        if (nv > dmg[k]) { dmg[k] = nv; dmgDirty = true; }
      }
    }
  }

  function render(dt) {
    if (plain) { // 보낸 사람: 가림 없이, 지금 남아 있는 모습 그대로
      vx.setTransform(dpr, 0, 0, dpr, 0, 0); vx.fillStyle = '#000'; vx.fillRect(0, 0, SW, SH);
      vx.drawImage(src, fit.x, fit.y, fit.w, fit.h); return;
    }
    veil += ((present ? 0 : 1) - veil) * clamp(dt * (present ? 2.5 : 1.5));
    vx.setTransform(dpr, 0, 0, dpr, 0, 0); vx.globalCompositeOperation = 'source-over';
    vx.drawImage(baseBlur, 0, 0, SW, SH);
    const r = Math.min(SW, SH) * (mode === 'cam' ? T.holeCam : T.holePtr), px = gx * SW, py = gy * SH;
    for (const b of blurs) {
      const rr = r * b.reach;
      tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, SW, SH); tx.drawImage(b.c, 0, 0);
      const m = tx.createRadialGradient(px, py, 0, px, py, rr);
      m.addColorStop(0, '#000'); m.addColorStop(.55, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)');
      tx.globalCompositeOperation = 'destination-in'; tx.fillStyle = m; tx.fillRect(0, 0, SW, SH);
      vx.drawImage(tmp, 0, 0, SW, SH);
    }
    const g = vx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, '#000'); g.addColorStop(T.core, '#000');
    g.addColorStop(T.core + (1 - T.core) * .5, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    vx.fillStyle = g; vx.fillRect(px - r, py - r, 2 * r, 2 * r);
    // 재빨리 비껴 볼 때 드러난 곳만 남고, 나머지는 다시 어두워져요
    const id = mx.createImageData(MW, MH);
    for (let k = 0; k < mask.length; k++) id.data[k * 4 + 3] = Math.round((1 - mask[k]) * 255);
    mx.putImageData(id, 0, 0); vx.imageSmoothingEnabled = true; vx.globalAlpha = T.hide; vx.drawImage(mc, 0, 0, SW, SH); vx.globalAlpha = 1;
    vx.fillStyle = `rgba(0,0,0,${T.dim})`; vx.fillRect(0, 0, SW, SH);
    if (veil > .003) { vx.fillStyle = `rgba(0,0,0,${veil})`; vx.fillRect(0, 0, SW, SH); }
  }

  /* ---- camera ---- */
  let video = null, stream = null, landmarker = null, lastVT = -1, base = null, calib = [], prevEyes = null;
  const bs = (c, n) => { const x = c.find(o => o.categoryName === n); return x ? x.score : 0; };
  function readFace(res) {
    const lm = res.faceLandmarks && res.faceLandmarks[0];
    if (!lm) { present = false; return; }
    const L = lm[234], R = lm[454], N = lm[1], eL = lm[33], eR = lm[263], M = lm[13];
    const yaw = (N.x - (L.x + R.x) / 2) / Math.max(.01, Math.abs(R.x - L.x));
    const eyeY = (eL.y + eR.y) / 2, pitch = (N.y - eyeY) / Math.max(.01, M.y - eyeY);
    const c = (res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories) || [];
    const ex = ((bs(c, 'eyeLookOutRight') + bs(c, 'eyeLookInLeft')) - (bs(c, 'eyeLookOutLeft') + bs(c, 'eyeLookInRight'))) / 2;
    const ey = ((bs(c, 'eyeLookDownLeft') + bs(c, 'eyeLookDownRight')) - (bs(c, 'eyeLookUpLeft') + bs(c, 'eyeLookUpRight'))) / 2;
    const blink = (bs(c, 'eyeBlinkLeft') + bs(c, 'eyeBlinkRight')) / 2;
    const now = [yaw, pitch, ex, ey, blink];
    if (!base) {
      calib.push(now); present = false;
      if (calib.length < 25) return;
      base = now.map((_, i) => calib.reduce((a, v) => a + v[i], 0) / calib.length);
    }
    if (blink - base[4] > .35) { present = false; return; }
    present = true;
    const tx2 = clamp(.5 - (yaw - base[0]) * 1.8 + (ex - base[2]) * 1.4, .02, .98);
    const ty2 = clamp(.5 + (pitch - base[1]) * 1.6 + (ey - base[3]) * 1.6, .02, .98);
    gx += (tx2 - gx) * .35; gy += (ty2 - gy) * .35;
    if (prevEyes) eyeJolt = Math.max(eyeJolt, clamp((Math.abs(ex - prevEyes[0]) + Math.abs(ey - prevEyes[1])) * 6));
    prevEyes = [ex, ey];
  }

  async function useCamera(onStatus = () => {}) {
    onStatus('카메라를 여는 중…');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video = document.createElement('video'); video.playsInline = true; video.muted = true;
    video.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:48px;opacity:.01;pointer-events:none';
    document.body.appendChild(video); video.srcObject = stream; await video.play();
    if (!landmarker) {
      const PKG = '@mediapipe/tasks-vision@0.10.14';
      const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
      onStatus('눈을 알아보는 도구를 불러오는 중…');
      const { FaceLandmarker, FilesetResolver } = await import(`https://cdn.jsdelivr.net/npm/${PKG}/vision_bundle.mjs`);
      const fs = await FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/${PKG}/wasm`);
      const opt = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true });
      try { landmarker = await FaceLandmarker.createFromOptions(fs, opt('GPU')); }
      catch (_) { landmarker = await FaceLandmarker.createFromOptions(fs, opt('CPU')); }
    }
    base = null; calib = []; prevEyes = null; mode = 'cam';
    onStatus('화면 가운데를 잠깐 바라봐 주세요');
  }
  function stopCamera() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (video) video.remove();
    stream = null; video = null;
  }

  /* ---- finger / mouse ---- */
  function pt(e) { if (mode !== 'ptr') return; const r = view.getBoundingClientRect(); gx = clamp((e.clientX - r.left) / r.width); gy = clamp((e.clientY - r.top) / r.height); present = true; }
  view.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) pt(e); });
  view.addEventListener('pointerdown', e => { try { view.setPointerCapture(e.pointerId); } catch (_) {} pt(e); });
  view.addEventListener('pointerup', e => { if (mode === 'ptr' && e.pointerType !== 'mouse') present = false; });
  view.addEventListener('pointerleave', () => { if (mode === 'ptr') present = false; });
  view.addEventListener('contextmenu', e => e.preventDefault());
  new ResizeObserver(() => { if (run) layout(); }).observe(view);

  function tick(now) {
    if (!run) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (mode === 'cam' && landmarker && video && video.readyState >= 2 && video.currentTime !== lastVT) {
      lastVT = video.currentTime;
      try { readFace(landmarker.detectForVideo(video, now)); } catch (_) { present = false; }
    }
    if (document.visibilityState !== 'visible') present = false;
    step(dt);
    // 닳은 자리를 장면에 새겨요 (0.3초마다)
    if (dmgDirty && now - lastCompose > 300) {
      lastCompose = now; dmgDirty = false; compose(); buildBlurs();
      if (onWear) onWear(encode(), level());
    }
    render(dt); raf = requestAnimationFrame(tick);
  }
  const level = () => { if (!dmg) return 0; let s = 0; for (const v of dmg) s += v; return s / dmg.length; };
  const encode = () => { const b = new Uint8Array(dmg.length); for (let k = 0; k < dmg.length; k++) b[k] = Math.round(dmg[k] * 255); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

  return {
    // opts.damage: 저장된 훼손({w, h, cells}), opts.wear: 이 사람이 볼 때 장면이 닳는지, opts.onWear(cells, level): 닳을 때마다
    // opts.seed: 선명한 줄의 자리를 정하는 값 (편지 아이디). 같은 편지는 늘 같은 자리예요.
    start(img, opts = {}) {
      W = img.naturalWidth || img.width; H = img.naturalHeight || img.height;
      const s = Math.min(1, 1400 / Math.max(W, H)); W = Math.round(W * s); H = Math.round(H * s);
      orig.width = W; orig.height = H; ox.drawImage(img, 0, 0, W, H);
      src.width = W; src.height = H;
      DW = DMG_W; DH = Math.max(8, Math.round(DMG_W * H / W)); dmc.width = DW; dmc.height = DH;
      makeSpots(opts.seed ?? Math.random());
      wear = !!opts.wear; onWear = opts.onWear || null; dmgDirty = false; plain = !!opts.plain;
      dmg = (opts.wear || opts.damage) ? new Float32Array(DW * DH) : null;
      if (dmg && opts.damage) this.setDamage(opts.damage, true);
      if (dmg) buildRuin();
      compose();
      run = true; veil = 1; present = false; mode = 'ptr'; layout();
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    },
    // 다른 기기에서 저장된 훼손을 받아 합쳐요 (더 많이 닳은 쪽을 따라요)
    setDamage(d, quiet) {
      if (!dmg || !d || !d.cells) return;
      let bin; try { bin = atob(d.cells); } catch (_) { return; }
      if (d.w !== DW || d.h !== DH || bin.length !== dmg.length) return;
      let changed = false;
      for (let k = 0; k < dmg.length; k++) { const v = bin.charCodeAt(k) / 255; if (v > dmg[k]) { dmg[k] = v; changed = true; } }
      if (changed && !quiet && run) { compose(); buildBlurs(); }
    },
    damage() { return dmg ? { w: DW, h: DH, cells: encode(), level: level() } : null; },
    useCamera, usePointer() { stopCamera(); mode = 'ptr'; present = false; },
    stop() { run = false; cancelAnimationFrame(raf); present = false; stopCamera(); mode = 'ptr'; },
  };
}

// 저장된 훼손 정도(0~1)를 계산해요
export function damageLevel(d) {
  if (!d || !d.cells) return 0;
  try { const b = atob(d.cells); let s = 0; for (let k = 0; k < b.length; k++) s += b.charCodeAt(k); return s / (b.length * 255); } catch (_) { return 0; }
}
