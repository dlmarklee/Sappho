// 곁눈 화면: 시선이 닿는 곳은 어둡게 가려지고, 그 바깥만 흐릿하게 보여요.
// 시선은 카메라(얼굴과 눈의 방향)로 읽거나, 카메라가 없으면 손가락·마우스로 대신해요.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

const T = {
  ring: .26, ringW: .13,       // 빛이 모이는 고리의 거리와 폭 (화면 짧은 변 대비)
  holeCam: 1.24, holePtr: .62, // 시선 주변 어두운 원의 크기
  blur: [[6, 1.9], [14, 1.5], [30, 1.15]],
  core: .35, reveal: 2.4, decay: .07, decayStill: .4, fovEat: 2.5,
};

export function makeViewer(view) {
  const vx = view.getContext('2d');
  const src = document.createElement('canvas'), sx = src.getContext('2d');
  const tmp = document.createElement('canvas'), tx = tmp.getContext('2d');
  const mc = document.createElement('canvas'), mx = mc.getContext('2d');
  let W = 1, H = 1, SW = 1, SH = 1, dpr = 1, fit = { x: 0, y: 0, w: 0, h: 0 }, blurs = [];
  const MW = 40; let MH = 40, mask = new Float32Array(MW * MH);
  let mode = 'ptr', gx = .5, gy = .5, pgx = .5, pgy = .5, motion = 0, present = false, eyeJolt = 0, veil = 1;
  let run = false, last = 0, raf = 0;

  function layout() {
    const r = view.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1); SW = Math.max(1, r.width); SH = Math.max(1, r.height);
    view.width = Math.round(SW * dpr); view.height = Math.round(SH * dpr);
    const s = Math.min(SW / W, SH / H); fit = { w: W * s, h: H * s, x: (SW - W * s) / 2, y: (SH - H * s) / 2 };
    tmp.width = SW; tmp.height = SH;
    blurs = T.blur.map(([f, reach]) => {
      const sm = document.createElement('canvas'), sc = sm.getContext('2d');
      sm.width = Math.max(2, Math.round(SW / f)); sm.height = Math.max(2, Math.round(SH / f));
      sc.fillStyle = '#000'; sc.fillRect(0, 0, sm.width, sm.height);
      sc.drawImage(src, fit.x / f, fit.y / f, fit.w / f, fit.h / f);
      const big = document.createElement('canvas'), bc = big.getContext('2d'); big.width = SW; big.height = SH;
      bc.imageSmoothingQuality = 'high'; bc.drawImage(sm, 0, 0, SW, SH);
      return { c: big, reach };
    });
    MH = Math.max(8, Math.round(MW * SH / SW)); mask = new Float32Array(MW * MH); mc.width = MW; mc.height = MH;
  }

  function step(dt) {
    const sp = Math.hypot(gx - pgx, (gy - pgy) * SH / SW) / Math.max(dt, 1e-3); pgx = gx; pgy = gy;
    motion += (clamp(sp / 1.1 + eyeJolt) - motion) * clamp(dt * 8); eyeJolt *= Math.pow(.02, dt);
    const short = Math.min(SW, SH), cw = SW / MW, ch = SH / MH;
    const dec = dt * (T.decay + T.decayStill * (present ? 1 - motion : 1));
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const k = j * MW + i, d = Math.hypot((i + .5) * cw - gx * SW, (j + .5) * ch - gy * SH) / short;
      let v = mask[k] - dec;
      if (present) {
        v += Math.exp(-(((d - T.ring) / T.ringW) ** 2)) * motion * T.reveal * dt;
        v -= Math.exp(-((d / (T.ring * .55)) ** 2)) * T.fovEat * dt;
      }
      mask[k] = clamp(v);
    }
  }

  function render(dt) {
    veil += ((present ? 0 : 1) - veil) * clamp(dt * (present ? 2.5 : 1.5));
    vx.setTransform(dpr, 0, 0, dpr, 0, 0); vx.globalCompositeOperation = 'source-over';
    vx.fillStyle = '#000'; vx.fillRect(0, 0, SW, SH); vx.drawImage(src, fit.x, fit.y, fit.w, fit.h);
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
    mx.putImageData(id, 0, 0); vx.imageSmoothingEnabled = true; vx.globalAlpha = .88; vx.drawImage(mc, 0, 0, SW, SH); vx.globalAlpha = 1;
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
    step(dt); render(dt); raf = requestAnimationFrame(tick);
  }

  return {
    start(img) {
      W = img.naturalWidth || img.width; H = img.naturalHeight || img.height;
      const s = Math.min(1, 1400 / Math.max(W, H)); W = Math.round(W * s); H = Math.round(H * s);
      src.width = W; src.height = H; sx.drawImage(img, 0, 0, W, H);
      run = true; veil = 1; present = false; mode = 'ptr'; layout();
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    },
    useCamera, usePointer() { stopCamera(); mode = 'ptr'; present = false; },
    stop() { run = false; cancelAnimationFrame(raf); present = false; stopCamera(); mode = 'ptr'; },
  };
}
