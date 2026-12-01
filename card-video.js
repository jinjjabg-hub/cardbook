// 동영상으로 여러 장: 탁자에 늘어놓은 명함을 폰으로 천천히 훑어 찍은 영상 → 선명한 장면만 골라냄
// 왜: 명함 30장을 한 장씩 찍으면 오래 걸림. 영상 한 번이면 끝나지만 장면이 수백 개라 다 보내면 느리고 비쌈
//     → 짧은 구간마다 가장 선명한(흔들림 적은) 장면 하나씩, 앞 장면과 거의 같으면(폰을 멈춰 둔 구간) 건너뜀
// 고른 장면은 Worker(/ocr-frame)가 장면 속 명함을 여러 장 읽고, 같은 사람은 앱·서버 모두 한 번만 셈
// 사용: const frames = await CardVideo.pickFrames(file, { onProgress: (done, total, label) => {} });
//       frames[i] = { t, jpeg(인식용 base64), blob(원본 크기 JPEG — 나중에 명함 부분 잘라 저장) }
//       const b64 = await CardVideo.cropCard(frames[i].blob, box);   // box: 0~1000 좌표 [왼, 위, 오른, 아래]
(function (root) {
  const SAMPLE_W = 320;      // 선명도 재는 작은 장면 폭
  const OCR_SIDE = 1568;     // 인식용 긴 변(card-crop.js와 같음)
  const STORE_SIDE = 2400;   // 저장용 장면 긴 변
  const WINDOW = 0.8;        // 이 구간(초)마다 장면 하나
  const MAX_FRAMES = 40;     // 서버는 영상 하나에 60장면까지 받음 — 여유 있게

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 라플라시안 분산(초점·흔들림 지표, 클수록 선명) + 아주 작은 흑백 썸네일(장면이 바뀌었는지 비교용)
  function measure(video) {
    const w = SAMPLE_W, h = Math.max(1, Math.round(SAMPLE_W * video.videoHeight / video.videoWidth));
    const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(video, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114;
    let s = 0, s2 = 0, n = 0;
    for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
      const i = y * w + xx, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += l; s2 += l * l; n++;
    }
    const sharp = n ? s2 / n - (s / n) ** 2 : 0;
    const TW = 32, TH = 18, thumb = new Float32Array(TW * TH);
    for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
      const x0 = Math.floor(tx * w / TW), x1 = Math.floor((tx + 1) * w / TW), y0 = Math.floor(ty * h / TH), y1 = Math.floor((ty + 1) * h / TH);
      let a = 0, k = 0;
      for (let y = y0; y < y1; y++) for (let xx = x0; xx < x1; xx++) { a += g[y * w + xx]; k++; }
      thumb[ty * TW + tx] = k ? a / k : 0;
    }
    return { sharp, thumb };
  }
  const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

  function seek(video, t) {
    return new Promise(res => {
      let done = false;
      const fin = () => { if (done) return; done = true; video.removeEventListener('seeked', onSeek); clearTimeout(to); res(); };
      // seeked 뒤에도 화면이 아직 안 바뀐 브라우저가 있어 다음 장면이 그려질 때까지 기다림(지원할 때만)
      const onSeek = () => video.requestVideoFrameCallback ? (video.requestVideoFrameCallback(fin), setTimeout(fin, 400)) : sleep(30).then(fin);
      const to = setTimeout(fin, 4000);
      video.addEventListener('seeked', onSeek);
      video.currentTime = t;
    });
  }

  async function load(file) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    v.src = URL.createObjectURL(file);
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('이 영상을 열 수 없어요(형식 미지원)')); setTimeout(() => no(new Error('영상을 여는 데 너무 오래 걸려요')), 20000); });
    // 아이폰 사파리는 한 번 재생해야 장면 이동이 되는 경우가 있음
    try { await v.play(); v.pause(); } catch (e) {}
    let dur = v.duration;
    if (!isFinite(dur)) { await seek(v, 1e7); dur = v.duration; }   // 길이 정보 없는 webm
    if (!isFinite(dur) || dur <= 0) throw new Error('영상 길이를 알 수 없어요');
    return { v, dur };
  }

  function scaleTo(c, side) {
    const s = Math.min(1, side / Math.max(c.width, c.height));
    let out = c;
    if (s < 1) { out = canvas(Math.round(c.width * s), Math.round(c.height * s)); const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, out.width, out.height); }
    return out;
  }
  const toBlob = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));

  function sampleByPlayback(v, dur, step, prog) {
    return new Promise((res, rej) => {
      const out = []; let next = 0, ended = false;
      const finish = () => { if (ended) return; ended = true; clearInterval(watch); v.pause(); v.onended = null; res(out); };
      let lastT = -1, still = 0;
      const watch = setInterval(() => { if (v.currentTime === lastT) { if (++still > 8) finish(); } else { still = 0; lastT = v.currentTime; } }, 500);   // 멈춰 버리면 그때까지 잰 것만
      const onFrame = (now, meta) => {
        if (ended) return;
        const t = meta && meta.mediaTime != null ? meta.mediaTime : v.currentTime;
        if (t >= next) { out.push({ t, ...measure(v) }); next = t + step; prog(Math.round(t / step), Math.round(dur / step), '선명한 장면 고르는 중'); }
        v.requestVideoFrameCallback(onFrame);
      };
      v.onended = finish;
      v.currentTime = 0;
      v.playbackRate = 4;   // 재생 속도는 폰이 감당하는 만큼(장면을 건너뛰어도 구간마다 여러 개면 충분)
      v.requestVideoFrameCallback(onFrame);
      v.play().catch(e => { ended = true; clearInterval(watch); rej(e); });
    });
  }

  async function pickFrames(file, opts = {}) {
    const prog = opts.onProgress || (() => {});
    const { v, dur } = await load(file);
    try {
      if (!v.videoWidth) throw new Error('영상 화면을 읽을 수 없어요');
      const step = Math.max(0.1, dur / 400);   // 최대 400번 재기
      let samples = [];
      // 빨리 재생하면서 재기(장면 이동보다 몇 배 빠름). 재생 중 장면 알림이 없는 브라우저는 장면 이동으로
      if (v.requestVideoFrameCallback) {
        try { samples = await sampleByPlayback(v, dur, step, prog); } catch (e) { samples = []; }
      }
      if (samples.length < Math.min(5, dur / WINDOW)) {
        samples = [];
        const total = Math.max(1, Math.floor((dur - 0.1) / step));
        const sstep = Math.max(step, 0.2);
        for (let t = 0.05, i = 0; t < dur - 0.05; t += sstep, i++) {
          await seek(v, t);
          samples.push({ t, ...measure(v) });
          if (i % 5 === 0) prog(i * sstep / step, total, '선명한 장면 고르는 중');
        }
      }
      if (!samples.length) throw new Error('영상이 너무 짧아요');
      // 구간마다 가장 선명한 장면
      const med = samples.map(s => s.sharp).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
      let picked = [];
      for (let w0 = 0; w0 < dur; w0 += WINDOW) {
        const inWin = samples.filter(s => s.t >= w0 && s.t < w0 + WINDOW);
        if (!inWin.length) continue;
        const best = inWin.reduce((a, b) => (b.sharp > a.sharp ? b : a));
        if (best.sharp < med * 0.35) continue;   // 크게 흔들린 구간
        const prev = picked[picked.length - 1];
        if (prev && diff(prev.thumb, best.thumb) < 6) { if (best.sharp > prev.sharp) picked[picked.length - 1] = best; continue; }   // 폰을 멈춰 둔 구간 — 더 선명한 쪽만
        picked.push(best);
      }
      if (!picked.length) picked = [samples.reduce((a, b) => (b.sharp > a.sharp ? b : a))];
      if (picked.length > MAX_FRAMES) picked = Array.from({ length: MAX_FRAMES }, (_, i) => picked[Math.round(i * (picked.length - 1) / (MAX_FRAMES - 1))]);
      // 고른 장면을 원본 크기로 다시 꺼냄
      const frames = [];
      for (let i = 0; i < picked.length; i++) {
        prog(i, picked.length, '장면 꺼내는 중');
        await seek(v, picked[i].t);
        const c = canvas(v.videoWidth, v.videoHeight);
        c.getContext('2d').drawImage(v, 0, 0);
        const ocr = scaleTo(c, OCR_SIDE), store = scaleTo(c, STORE_SIDE);
        frames.push({ t: picked[i].t, jpeg: ocr.toDataURL('image/jpeg', 0.9).split(',')[1], blob: await toBlob(store, 0.92), w: store.width, h: store.height });
      }
      return frames;
    } finally { URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }
  }

  // 장면에서 명함 부분만 잘라 저장용 JPEG(base64)
  // others: 같은 장면의 다른 명함 위치들. 왜: AI가 주는 위치는 대략적이라 둘레를 넉넉히 잡으면 옆 명함이 같이 찍혀 저장됐음
  //   → 둘레 여유는 조금만, 옆 명함 쪽으로는 두 명함 사이 가운데까지만(겹쳐 있으면 내 위치 끝까지만)
  function cropRect(box, others) {
    let [x1, y1, x2, y2] = box || [0, 0, 1000, 1000];
    if (x2 <= x1 || y2 <= y1) [x1, y1, x2, y2] = [0, 0, 1000, 1000];
    const mx = (x2 - x1) * 0.04, my = (y2 - y1) * 0.04;
    let L = Math.max(0, x1 - mx), T = Math.max(0, y1 - my), R = Math.min(1000, x2 + mx), B = Math.min(1000, y2 + my);
    const ov = (a1, a2, b1, b2) => Math.min(a2, b2) - Math.max(a1, b1) > 0;
    for (const o of others || []) {
      if (!Array.isArray(o) || o.length !== 4) continue;
      const [ox1, oy1, ox2, oy2] = o;
      if (ov(y1, y2, oy1, oy2)) {   // 옆(왼쪽·오른쪽)에 있는 명함
        if (ox1 >= (x1 + x2) / 2) R = Math.min(R, Math.max(x2 - (x2 - x1) * 0.02, Math.min(x2 + mx, (x2 + ox1) / 2)));
        else if (ox2 <= (x1 + x2) / 2) L = Math.max(L, Math.min(x1 + (x2 - x1) * 0.02, Math.max(x1 - mx, (x1 + ox2) / 2)));
      }
      if (ov(x1, x2, ox1, ox2)) {   // 위·아래에 있는 명함
        if (oy1 >= (y1 + y2) / 2) B = Math.min(B, Math.max(y2 - (y2 - y1) * 0.02, Math.min(y2 + my, (y2 + oy1) / 2)));
        else if (oy2 <= (y1 + y2) / 2) T = Math.max(T, Math.min(y1 + (y2 - y1) * 0.02, Math.max(y1 - my, (y1 + oy2) / 2)));
      }
    }
    return [L, T, R, B];
  }
  async function cropCard(blob, box, others) {
    const img = await createImageBitmap(blob);
    try {
      const W = img.width, H = img.height;
      const [l, t, r, b] = cropRect(box, others);
      const L = l / 1000 * W, T = t / 1000 * H, R = r / 1000 * W, B = b / 1000 * H;
      const c = canvas(Math.max(1, Math.round(R - L)), Math.max(1, Math.round(B - T)));
      c.getContext('2d').drawImage(img, L, T, R - L, B - T, 0, 0, c.width, c.height);
      const plain = c.toDataURL('image/jpeg', 0.92).split(',')[1];
      // 반듯하게 펴기: 결과가 명함 한 장 모양(가로:세로 1.35~2.2)이고 자른 영역 대부분을 차지할 때만 씀 — 아니면 그냥 자른 것
      if (root.CardCrop) {
        try {
          const f = new File([await toBlob(c, 0.95)], 'card.jpg', { type: 'image/jpeg' });
          const p = await root.CardCrop.prepare(f, { force: true });
          const ratio = p.width / p.height, cr = c.width / c.height;
          if (p.cropped && !p.rotated && p.full && ratio > 1.35 && ratio < 2.2 && Math.abs(ratio - cr) / cr < 0.35) return p.full;
        } catch (e) {}
      }
      return plain;
    } finally { img.close && img.close(); }
  }

  // 같은 사람 판단(worker.js cardKey와 같아야 함)
  function cardKey(c) {
    const d = String(c.phone || '').replace(/[^0-9]/g, '');
    if (d.length >= 9) return 'p:' + d.slice(-10);
    const e = String(c.email || '').trim().toLowerCase();
    if (e.includes('@')) return 'e:' + e;
    const n = String(c.name || '').replace(/\s+/g, '');
    return n ? 'n:' + n + '|' + String(c.company || '').replace(/\s+/g, '').toLowerCase() : '';
  }

  const api = { pickFrames, cropCard, cropRect, cardKey, measure };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardVideo = api;
})(typeof window !== 'undefined' ? window : globalThis);
