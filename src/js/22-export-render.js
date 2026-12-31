/* <export-render> */
/* ============================================================ video export, part 4: drawing every frame */
const STEREO = new WeakMap();
async function expStereo(buf) {   // 5.1 and the like are mixed down the way the player does it, so nothing (the centre, often the voice) is lost
  if (!buf || buf.numberOfChannels <= 2) return buf;
  if (!STEREO.has(buf)) { const oc = new OfflineAudioContext(2, buf.length, buf.sampleRate), s = oc.createBufferSource(); s.buffer = buf; s.connect(oc.destination); s.start(); STEREO.set(buf, await oc.startRendering()); }
  return STEREO.get(buf);
}
async function expMixAudio(segs, R0, R1, song, ui, stop, lost) {   // the song with the video clips' own sound mixed in, as the live engine plays it. null: no clip sound is on (the song is exported as it is)
  if (!(S.clipAudio > 0 || AUDCUES) || !A.ctx) return null;
  const sr = song.sampleRate, N = Math.max(1, Math.round((R1 - R0) * sr)), kdt = 0.01, K = Math.ceil((R1 - R0) / kdt) + 3, al = 1 - Math.exp(-kdt / AUD_TAU);
  const byClip = new Map();
  for (const seg of segs) {   // where the clip is in its video, and how loud it is, every 10 ms
    if (seg.photo) continue;
    const a = Math.max(seg.t0, R0), b = Math.min(seg.t1, R1); if (!(b > a + 0.004)) continue;
    const st = expStepper(seg), n = Math.ceil((b - a) / kdt) + 1, ts = new Float64Array(n), pos = new Float64Array(n), rate = new Float32Array(n), jump = new Uint8Array(n), g = new Float32Array(n);
    for (let i = 0; i < n; i++) { ts[i] = Math.min(b, a + i * kdt); pos[i] = st(ts[i]); }
    const vol = clipVolOf(seg.clip); let rp = 1, cur = 0, mx = 0, pr = 1;
    for (let i = 0; i < n; i++) {
      let r = rp;
      if (i + 1 < n) { const dt = ts[i + 1] - ts[i]; if (dt > 1e-6) { r = (pos[i + 1] - pos[i]) / dt; if (r < -0.2 || r > 6) { jump[i] = 1; r = rp; } } }   // (a loop or a repeat jumps back: not a speed)
      rate[i] = r; rp = r;
      pr = planSpeed(seg.plan, ts[i], pr);
      const over = seg.plan ? vtAt(seg.plan, ts[i]) >= seg.dur - 0.04 || (pos[i] <= 0 && vtAt(seg.plan, ts[i]) < 0) : !seg.loop && pos[i] >= seg.dur - 0.045;   // the clip has ended, or has not begun, and stands still: no sound, and the song is no longer lowered
      cur += ((over ? 0 : audioCueLevel(ts[i]) * vol * audGate(pr)) - cur) * al; g[i] = cur * Math.min(1, (b - ts[i]) / 0.012); if (g[i] > mx) mx = g[i];   // (and a 12 ms fade-out at the cut, like the live engine)
    }
    if (mx > 0.002) { if (!byClip.has(seg.clip)) byClip.set(seg.clip, []); byClip.get(seg.clip).push({ n, ts, pos, rate, jump, g }); }
  }
  if (!byClip.size) return null;
  const L = new Float32Array(N), Rr = new Float32Array(N), dEnv = new Float32Array(K);
  let mixed = 0, done = 0;
  for (const [clip, list] of byClip) {
    stop(); ui.phase('Mixing the sound of the clips\u2026 ' + (++done) + ' of ' + byClip.size);
    let cb = null, raw = null; try { raw = await clip.file.arrayBuffer(); } catch (e) { lost.push('sound of ' + clip.name + ' missing (the file is too large or could not be read)'); continue; }
    try { cb = await A.ctx.decodeAudioData(raw); } catch (e) { cb = null; }   // (a clip without a sound track fails here: it stays silent)
    if (!cb) continue;
    cb = await expStereo(cb);
    const c0 = cb.getChannelData(0), c1 = cb.numberOfChannels > 1 ? cb.getChannelData(1) : c0, csr = cb.sampleRate, cl = cb.length;
    for (const P of list) {
      mixed++;
      for (let i = 0; i + 1 < P.n; i++) {
        const ta = P.ts[i], dti = P.ts[i + 1] - ta, s0 = Math.ceil((ta - R0) * sr - 1e-9), s1 = Math.ceil((P.ts[i + 1] - R0) * sr - 1e-9); if (s1 <= s0 || !(dti > 1e-9)) continue;
        const p0 = P.pos[i], p1 = P.jump[i] ? p0 + P.rate[i] * dti : P.pos[i + 1], g0 = P.g[i], g1 = P.g[i + 1];
        const jEnd = P.jump[i] ? P.ts[i + 1] : null, jBeg = i > 0 && P.jump[i - 1] ? ta : null;   // a loop or repeat jumps at the end of this step: 4 ms down before it and 4 ms up after it, like the live engine, so the jump does not click
        for (let s = Math.max(0, s0), e = Math.min(N, s1); s < e; s++) {
          const f = (R0 + s / sr - ta) / dti, x = (p0 + (p1 - p0) * f) * csr; if (x < 0 || x >= cl - 1) continue;   // (the exact time of every sample: no jitter at the 10 ms joins)
          const xi = x | 0, fr = x - xi; let gg = g0 + (g1 - g0) * f;
          if (jEnd !== null || jBeg !== null) { const tt = R0 + s / sr; let m = 1; if (jEnd !== null) m = Math.min(m, (jEnd - tt) / 0.004); if (jBeg !== null) m = Math.min(m, (tt - jBeg) / 0.004); gg *= Math.max(0, m); }
          L[s] += (c0[xi] + (c0[xi + 1] - c0[xi]) * fr) * gg; Rr[s] += (c1[xi] + (c1[xi + 1] - c1[xi]) * fr) * gg;
        }
        // the level the song ducks to, on a fixed 10 ms grid
        for (let k = Math.max(0, Math.ceil((P.ts[i] - R0) / kdt - 1e-9)), kb = Math.min(K - 1, Math.floor((P.ts[i + 1] - R0) / kdt + 1e-9)); k <= kb; k++) { const v = g0 + (g1 - g0) * ((R0 + k * kdt - P.ts[i]) / dti); if (v > dEnv[k]) dEnv[k] = v; }
      }
    }
    cb = null; await new Promise((r) => setTimeout(r, 0));
  }
  if (!mixed) return null;
  const D = clamp(S.clipDuck, 0, 100) / 100, so = Math.round(R0 * sr), s0c = song.getChannelData(0), s1c = song.numberOfChannels > 1 ? song.getChannelData(1) : s0c;
  for (let s = 0; s < N; s++) {
    const x = s / sr / kdt, k = x | 0, e = dEnv[k] + (dEnv[k + 1] - dEnv[k]) * (x - k), dg = 1 - D * Math.min(1, e), si = so + s;
    if (si < song.length) { L[s] += s0c[si] * dg; Rr[s] += s1c[si] * dg; }
  }
  {   // the sum must not clip: lower the level only where it would (1 ms steps, back up over about 150 ms), the rest of the song stays as it is
    const BL = Math.max(16, Math.round(sr * 0.001)), nb = Math.ceil(N / BL) + 2, req = new Float32Array(nb).fill(1);
    let any = false;
    for (let s = 0; s < N; s++) { const m = Math.max(Math.abs(L[s]), Math.abs(Rr[s])); if (m > 0.98) { const b = (s / BL) | 0, r = 0.98 / m; if (r < req[b]) { req[b] = r; any = true; } } }
    if (any) {
      const env = new Float32Array(nb), rel = 1 - Math.exp(-(BL / sr) / 0.15); let prev = 1;
      for (let b = 0; b < nb; b++) { let e = Math.min(req[b], b > 0 ? req[b - 1] : 1, b + 1 < nb ? req[b + 1] : 1); e = Math.min(e, prev + (1 - prev) * rel); env[b] = e; prev = e; }
      for (let s = 0; s < N; s++) { const b = (s / BL) | 0, gk = env[b] + (env[b + 1] - env[b]) * ((s - b * BL) / BL); L[s] *= gk; Rr[s] *= gk; }
    }
  }
  const out = new AudioBuffer({ length: N, numberOfChannels: 2, sampleRate: sr }); out.copyToChannel(L, 0); out.copyToChannel(Rr, 1);
  return out;
}
const EXP_EPS = 0.003;   // seek a hair past the frame time so rounding never lands on the previous frame
function expEase(x) { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const s = (lo + hi) / 2; if (3 * (1 - s) * s * s * 0.58 + s * s * s < x) lo = s; else hi = s; } const s = (lo + hi) / 2; return 3 * (1 - s) * s * s + s * s * s; }   // CSS ease-out
function expTrans(kind, u) {   // the outgoing frame's look at progress u (0..1) of a transition: same keyframes as TRANS_KF
  const e = expEase(u);
  switch (kind) {
    case 'fade': return { a: 1 - e };
    case 'zoom': return { a: 1 - e, sc: 1 + 0.4 * e };
    case 'slide': return { tx: -1.02 * e };
    case 'blur': return { a: 1 - e, blur: 28 * e };
    case 'flash': return { a: 0.9 * (1 - e), white: true };
    default: return [{ tx: -0.03, f: 'hue-rotate(90deg) saturate(2)' }, { tx: 0.04, skew: 5, f: 'hue-rotate(-70deg)', a: 0.9 }, { tx: -0.02, f: 'invert(.3)', a: 0.7 }, { tx: 0.02, f: 'none', a: 0.4 }][Math.min(3, Math.floor(u * 4))];   // glitch: four steps
  }
}
function expGhost(g, q, W, H, img, fit, filter, alpha, k) {   // the outgoing picture of a transition: q = expTrans at this moment, k = canvas pixels per screen pixel
  g.save(); g.globalAlpha = (q.a == null ? 1 : q.a) * alpha;
  g.translate(W / 2 + (q.tx || 0) * W, H / 2); if (q.skew) g.transform(1, 0, Math.tan((q.skew * Math.PI) / 180), 1, 0, 0); if (q.sc) g.scale(q.sc, q.sc); g.translate(-W / 2, -H / 2);
  if (q.white) { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
  else { g.filter = q.blur ? 'blur(' + (q.blur * k).toFixed(2) + 'px)' : q.f ? q.f : filter || 'none'; expFit(g, img, img.width, img.height, W, H, fit); }
  g.restore();
}
function expFit(g, img, iw, ih, W, H, fit) { const s = (fit || S.fit) === 'contain' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih), dw = iw * s, dh = ih * s; g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh); }
function expWrap(g, text, maxW) {   // like white-space: pre-wrap with overflow-wrap: anywhere
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const t = line ? line + ' ' + w : w;
      if (g.measureText(t).width <= maxW) { line = t; continue; }
      if (line) { out.push(line); line = ''; }
      let part = '';
      for (const ch of w) { if (part && g.measureText(part + ch).width > maxW) { out.push(part); part = ch; } else part += ch; }
      line = part;
    }
    out.push(line);
  }
  return out;
}
// lines of text centred (or left-aligned) on (x, cy); size in px; st: {family, weight, color, alpha, sc, align, lh, shadows:[{dx,dy,b,c}] (px), stroke:{w,c}, page: outline corners as the page draws them}
let expScratch = null;
function expLines(g, lines, x, cy, size, st) {
  const al = g.globalAlpha * (st.alpha == null ? 1 : st.alpha);
  if (al < 0.999 && (st.shadows || st.stroke)) {   // see-through text: put together first and faded as a whole, or its shadows and outline would add up
    if (al <= 0) return;
    const cv = expScratch || (expScratch = document.createElement('canvas')), q = cv.getContext('2d');
    if (cv.width !== g.canvas.width || cv.height !== g.canvas.height) { cv.width = g.canvas.width; cv.height = g.canvas.height; }
    q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, cv.width, cv.height); q.setTransform(g.getTransform());
    expLines(q, lines, x, cy, size, { ...st, alpha: 1 });
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = al; g.drawImage(cv, 0, 0); g.restore();
    return;
  }
  g.save();
  g.font = st.weight + ' ' + size + 'px ' + st.family; g.textAlign = st.align || 'center'; g.textBaseline = 'alphabetic';
  const m = g.measureText('Hg'), Ac = m.fontBoundingBoxAscent != null ? m.fontBoundingBoxAscent : size * 0.9, Dc = m.fontBoundingBoxDescent != null ? m.fontBoundingBoxDescent : size * 0.25;
  const L = (st.lh || 1.05) * size, n = lines.length;
  g.globalAlpha *= st.alpha == null ? 1 : st.alpha;
  if (st.sc && st.sc !== 1) { g.translate(x, cy); g.scale(st.sc, st.sc); g.translate(-x, -cy); }
  const ys = lines.map((_, j) => cy - ((n - 1) / 2) * L + j * L + (Ac - Dc) / 2);
  for (const sh of st.shadows || []) { g.shadowColor = sh.c; g.shadowBlur = sh.b; g.shadowOffsetX = sh.dx || 0; g.shadowOffsetY = sh.dy || 0; g.fillStyle = st.color; lines.forEach((s, j) => g.fillText(s, x, ys[j])); }
  g.shadowColor = 'rgba(0,0,0,0)'; g.shadowBlur = 0; g.shadowOffsetX = g.shadowOffsetY = 0;
  if (st.stroke) { g.lineWidth = st.stroke.w / (st.sc || 1); g.strokeStyle = st.stroke.c; g.lineJoin = st.page ? 'miter' : 'round'; g.miterLimit = 4; lines.forEach((s, j) => g.strokeText(s, x, ys[j])); }
  g.fillStyle = st.color; lines.forEach((s, j) => g.fillText(s, x, ys[j]));
  g.restore();
}
function expMeasure(g, text, size, family, weight, maxW) { g.save(); g.font = weight + ' ' + size + 'px ' + family; const lines = expWrap(g, text, maxW); let w = 0; for (const s of lines) w = Math.max(w, g.measureText(s).width); g.restore(); return { lines, w }; }
function expCdFx(size, k, c, kind) {   // the countdown text effect: shadows / outline in px at output scale
  const f = kind || S.cdFxKind, col = c || S.cdFxColor;
  if (f === 'glow') return { shadows: [0.12, 0.35, 0.7].map((e) => ({ b: e * size * k, c: col })) };
  if (f === 'shadow') return { shadows: [{ dy: 0.06 * size * k, b: 0.12 * size * k, c: 'rgba(0,0,0,.85)' }, { b: 0.5 * size * k, c: 'rgba(0,0,0,.5)' }] };
  if (f === 'outline') return { stroke: { w: 0.07 * size, c: col } };
  return {};
}
function expCdLayer(g, cdst, t, lw, lh, k, cueTxs) {   // the message cue, then the countdown number + message; drawn in live-window pixels (g is scaled by k)
  const P = cdPos(lw, lh, bbH()), f = CD_FONTS[S.cdFont] || CD_FONTS.sans, base = { family: f[0], weight: f[1], page: true };
  if (cueTxs && cueTxs.length) cueTxtDraw(g, cueTxs, t, lw, lh, k, !!(cdst && cdst.o.msg));   // under the countdown, as on screen
  if (cdst) {
    const { o, c } = cdst;
    if (o.num) {
      const p = o.np; let sc = 1, no = 1;
      if (o.nk === 'z') { sc = 1.6 - 0.6 * easeOut(p / 0.25); no = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4; }
      else if (S.cdAnim === 'pop') sc = 1.5 - 0.5 * easeOut(p / 0.3);
      else if (S.cdAnim === 'shrink') { sc = 1.4 - 0.6 * p; no = p > 0.8 ? 1 - ((p - 0.8) / 0.2) * 0.7 : 1; }
      else if (S.cdAnim === 'fade') no = 1 - 0.85 * p;
      const col = cdNumColor(o), fx = expCdFx(P.numPx * sc, k, S.cdFxKind === 'glow' && S.cdGrad !== 'off' ? col : null);
      expLines(g, [o.num], P.cx, P.ny, P.numPx, { ...base, color: col, alpha: no, sc, ...fx });
    }
    if (o.msg) {
      const a = msgAnim(o.mq, o.md || c.msgDur), mm = expMeasure(g, o.msg, P.msgPx, base.family, base.weight, 0.92 * lw), mw = mm.lines.length > o.msg.split('\n').length ? 0.92 * lw : mm.w, left = clamp(P.cx, mw / 2 + 12, Math.max(mw / 2 + 12, lw - mw / 2 - 12));   // (a text that wraps takes the whole width, as on screen)
      expLines(g, mm.lines, left, P.my + a.dy * P.msgPx, P.msgPx, { ...base, color: S.cdMsgColor, alpha: a.mo, sc: a.sc, ...expCdFx(P.msgPx * a.sc, k) });
    }
  }
}
function expNpLayer(g, tr, lw, lh, name) {   // the song title card; tr = song time in seconds
  const pr = npParse(name); if (!S.npOn || !pr) return;
  const st = npAlphaAt(tr, A.buf ? A.buf.duration : 0); if (!st) return;   // tr is the song time
  const a = st.a, ty = st.ty;
  const f = NP_FONTS[S.npFont] || NP_FONTS.sans, fam = f[0], s1 = (S.npSize * lh) / 100, s2 = s1 * 0.55, maxW = 0.8 * lw, kk = g.__k || 1;
  const m1 = expMeasure(g, pr.t1, s1, fam, f[1], maxW), m2 = pr.t2 ? expMeasure(g, pr.t2, s2, fam, f[2], maxW) : null;
  const h1 = m1.lines.length * 1.15 * s1, h2 = m2 ? m2.lines.length * 1.15 * s2 : 0, gap = m2 ? 0.25 * s2 : 0, bw = m1.lines.length > 1 || (m2 && m2.lines.length > 1) ? maxW : Math.max(m1.w, m2 ? m2.w : 0), bh = h1 + gap + h2;
  const pos = S.npPos, v = pos === 'free' ? 'f' : pos === 'c' ? 'm' : pos[0] === 'c' ? 'm' : pos[0], h = pos === 'free' || pos === 'c' ? 'c' : pos[1];   // same spots as the on-screen card
  const fl = (S.npX / 100) * (lw - bw), x0 = pos === 'free' ? fl + bw / 2 : h === 'l' ? 0.04 * lw : h === 'r' ? 0.96 * lw : lw / 2, al = h === 'l' ? 'left' : h === 'r' ? 'right' : 'center';
  const top = v === 't' ? 0.06 * lh : v === 'm' ? 0.42 * lh - bh / 2 : v === 'f' ? (S.npY / 100) * (lh - bh) : lh - bbH() - 0.04 * lh - bh;
  const fx = S.npFx === 'shadow' ? { shadows: [{ dy: 2 * kk, b: 14 * kk, c: 'rgba(0,0,0,.85)' }] } : expCdFx(s1, kk, S.npFxColor, S.npFx), fx2 = S.npFx === 'shadow' ? fx : expCdFx(s2, kk, S.npFxColor, S.npFx);
  g.save(); g.globalAlpha *= a; g.translate(0, ty);
  expLines(g, m1.lines, x0, top + h1 / 2, s1, { family: fam, weight: f[1], color: S.npColor, page: true, align: al, lh: 1.15, ...fx });
  if (m2) expLines(g, m2.lines, x0, top + h1 + gap + h2 / 2, s2, { family: fam, weight: f[2], color: S.npColor2, page: true, alpha: 0.85, align: al, lh: 1.15, ...fx2 });
  g.restore();
}
// spectrum / waveform bytes for every output frame, from an offline copy of the live analyser (same size, smoothing and volume)
async function expViz(R0, frames, fps, progress) {
  if (S.viz === 'off') return null;
  if (typeof OfflineAudioContext === 'undefined' || typeof OfflineAudioContext.prototype.suspend !== 'function') throw new Error('no offline analyser');
  const buf = await expStereo(A.buf), sr = buf.sampleRate, s0 = Math.max(0, R0 - 0.25), off = R0 - s0, i0 = Math.floor(s0 * sr), i1 = Math.min(buf.length, Math.ceil((R0 + frames / fps + 0.1) * sr));
  if (i1 - i0 < 4096) return null;
  const ch = Math.min(2, buf.numberOfChannels), oc = new OfflineAudioContext(ch, i1 - i0, sr), ab = oc.createBuffer(ch, i1 - i0, sr);
  for (let c = 0; c < ch; c++) ab.copyToChannel(buf.getChannelData(c).subarray(i0, i1), c);
  const src = oc.createBufferSource(); src.buffer = ab;
  const gain = oc.createGain(); gain.gain.value = S.volume;
  const an = oc.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.78;
  src.connect(gain); gain.connect(an); an.connect(oc.destination); src.start();
  const sub = fps > 30 ? 1 : 2, total = frames * sub, out = new Array(frames), wave = S.viz === 'wave';   // read at 60 Hz like the live view, so the smoothing matches
  const tmp = new Uint8Array(wave ? an.fftSize : an.frequencyBinCount);
  await new Promise((resolve, reject) => {
    const step = (j) => {
      if (j >= total) return;
      oc.suspend(Math.max(0.003, off + j / (fps * sub))).then(() => {
        if (wave) an.getByteTimeDomainData(tmp); else an.getByteFrequencyData(tmp);
        if (j % sub === 0) out[j / sub] = tmp.slice(0, wave ? 1024 : tmp.length);
        if (progress && j % 600 === 0) progress(j / total);
        step(j + 1); oc.resume();
      }).catch(reject);
    };
    step(0); oc.startRendering().then(resolve, reject);
  });
  return out;
}
async function expRender(cfg, ui) {   // -> {blob, audio, segs}
  const { w: W, h: H, fps, R0, frames, seed } = cfg, R1 = R0 + frames / fps, dtF = 1 / fps;
  const k = H / 1080, lw = W / k, lh = H / k;   // sizes in the settings are px of a 1080p full-screen window; the video is scaled from that
  const stop = () => { if (EXP.cancel) throw new Error('cancelled'); };
  ui.phase('Checking the video clips…');
  if (!ordOn()) await expPreflight((n) => ui.phase('Checking the video clips… ' + n)); stop();
  await bgProbe(expLoadMeta); await picReady(); stop();
  ui.phase('Planning the cuts…');
  const { segs, none, nextCut } = await expPlanChecked(R1, seed, ui, stop);   // always planned from the start of the song, so an excerpt shows what the full video shows
  if (none || !segs.length) throw new Error('No playable video clips are loaded');
  ui.phase('Analysing the audio for the visualizer…');
  let viz = null; const lost = [];   // lost: what is missing from the video, told at the end
  try { viz = await expViz(R0, frames, fps, (p) => ui.phase('Analysing the audio… ' + Math.round(p * 100) + '%')); }
  catch (e) { viz = null; lost.push('visualizer missing (the sound could not be analysed)'); }
  stop();
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d'), mini = document.createElement('canvas'), mg = mini.getContext('2d'), ghost = document.createElement('canvas'), gg = ghost.getContext('2d');
  const els = [0, 1].map(() => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; return v; });
  const pics = [0, 1].map(() => document.createElement('canvas'));
  const waitLoaded = (el) => new Promise((res, rej) => { if (el.readyState >= 2) return res(); const tm = setTimeout(() => rej(new Error('A video clip did not load')), 15000); el.onloadeddata = () => { clearTimeout(tm); res(); }; el.onerror = () => { clearTimeout(tm); rej(new Error('A video clip could not be played')); }; });
  const seek = (el, t) => {
    t = Math.min(Math.max(0, t), Math.max(0, el.duration - 0.001));
    if (el.readyState >= 2 && Math.abs(el.currentTime - t) < 0.0004) return Promise.resolve();
    return new Promise((res) => { const tm = setTimeout(res, 6000); el.onseeked = () => { clearTimeout(tm); el.onseeked = null; res(); }; el.currentTime = t; });
  };
  const prep = (seg) => {   // load the clip into this segment's video element and park it on its first frame
    if (seg.ready) return seg.ready;
    if (seg.photo) {
      const c = seg.el = pics[seg.i & 1];
      seg.ready = phDecode(seg.clip.file).then((bmp) => { phGive(c, bmp, phVariant(seg.clip, seg.t0)); }, () => {
        seg.clip.bad = true; renderVidList(); throw new Error('A photo could not be read: ' + seg.clip.name + '. It is left out from now on, so start the export again');
      });
      seg.ready.catch(() => {});
      return seg.ready;
    }
    const el = seg.el = els[seg.i & 1];
    seg.ready = (async () => { const url = expUrl(seg.clip); if (el.__url !== url) { el.__url = url; el.src = url; await waitLoaded(el); await expTrueDur(el); } await seek(el, seg.vt0 + EXP_EPS); })();
    seg.ready.catch(() => {});
    return seg.ready;
  };
  const steppers = new Map(), stepOf = (seg) => { let f = steppers.get(seg); if (!f) { f = expStepper(seg); steppers.set(seg, f); } return f; };
  let si = 0, tstate = null, lookKeyPrev = null, ghostSeg = -1, ghostFit = '', ghostBox = null;
  const still = document.createElement('canvas'); let held = '';   // the picture a Freeze cue holds, and which cue that is
  const fonts = document.fonts && document.fonts.ready ? await document.fonts.ready : null;
  // backgrounds: pictures are read once; background videos share two video elements, enough for one changing over into another
  const bgVids = [0, 1].map(() => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; return v; }), bgPics = new Map();
  const bgVideoUrl = (spec) => { const f = bgFileOf(spec); return f && f.video ? bgUrl(f) : null; };
  const bgSource = async (spec, from, t, keep) => {   // what to draw for one background at song time t; keep: the video the other one of this frame uses
    const f = bgFileOf(spec);
    if (f && f.video) {
      const url = bgUrl(f), v = bgVids.find((x) => x.__url === url) || bgVids.find((x) => !keep || x.__url !== keep);
      if (v.__url !== url) {
        v.__url = url; v.src = url;
        try { await waitLoaded(v); await expTrueDur(v); } catch (e) { v.__url = ''; bgFailed(f); return { black: true }; }
      }
      await seek(v, bgVidTime(from, t, v.duration) + EXP_EPS);
      return { el: v, w: v.videoWidth, h: v.videoHeight };
    }
    if (f || spec === 'image') {
      if (!bgPics.has(spec)) bgPics.set(spec, (f ? Promise.resolve(f.file) : fetch(BG.url).then((r) => r.blob())).then(async (b) => (await bgAnim(b).catch(() => null)) || createImageBitmap(b)).catch(() => null));
      const b = await bgPics.get(spec);
      return b ? { el: b.at ? await b.at(Math.max(0, t - from)) : b, w: b.width, h: b.height } : { black: true };
    }
    return spec === 'blur' ? { blur: true } : { black: true };
  };
  const drawBg = (el, src, extra, mo) => {   // one background, filling the frame; el: the clip on screen (for the blurred one), extra: a transition's filter
    const dim = 'brightness(' + (1 - S.bgDim / 100) + ')', post = extra ? ' ' + extra : '';   // (the change's own filter comes last, on the dimmed picture, as on screen)
    g.save();
    if (mo && !src.black) { g.translate(W / 2 + mo.x * W, H / 2 + mo.y * H); g.scale(mo.sc, mo.sc); g.translate(-W / 2, -H / 2); }
    if (src.black) { g.filter = extra || 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
    else if (src.blur) {
      if (el.videoWidth) {
        const cw = 96, ch = Math.max(8, Math.round((96 * H) / W));
        if (mini.width !== cw || mini.height !== ch) { mini.width = cw; mini.height = ch; }
        const sc = Math.max(cw / el.videoWidth, ch / el.videoHeight), dw = el.videoWidth * sc, dh = el.videoHeight * sc;
        mg.drawImage(el, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        g.translate(W / 2, H / 2); g.scale(1.25, 1.25); g.translate(-W / 2, -H / 2);
        g.filter = 'blur(' + (S.bgBlur * k * 1.25).toFixed(2) + 'px) ' + dim + post; g.drawImage(mini, 0, 0, W, H);
      }
    } else {
      const sc = Math.max(W / src.w, H / src.h), dw = src.w * sc, dh = src.h * sc;
      g.filter = dim + post; g.drawImage(src.el, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
    g.restore();
  };
  const name = curFile ? curFile.name : '';
  const leaving = (el, L, to, box) => {   // keep this picture: a transition into the segment `to` starts from it
    const cs = Math.min(1, 1920 / el.videoWidth), cw = Math.round(el.videoWidth * cs), ch = Math.round(el.videoHeight * cs);
    if (ghost.width !== cw || ghost.height !== ch) { ghost.width = cw; ghost.height = ch; }
    gg.clearRect(0, 0, cw, ch);
    if (to.tr === 'flash') { gg.fillStyle = '#fff'; gg.fillRect(0, 0, cw, ch); }
    else { gg.save(); if (L && L.t === 'scaleX(-1)') { gg.translate(cw, 0); gg.scale(-1, 1); } else if (L && L.t === 'scale(1.2)') { gg.translate(cw / 2, ch / 2); gg.scale(1.2, 1.2); gg.translate(-cw / 2, -ch / 2); } gg.drawImage(el, 0, 0, cw, ch); gg.restore(); }
    ghostSeg = to.i; ghostFit = el.__fit; ghostBox = box;
  };
  const getFrame = async (i) => {
    stop();
    const t = R0 + i * dtF;
    let switched = false;
    const fz = freezeAt(t), fk = freezeKey(fz);
    if (i === 0 && fz && fz.t < t - dtF / 2) {   // an excerpt that starts inside a freeze: the picture is the one of the freeze's start
      let j = 0; while (j + 1 < segs.length && fz.t >= segs[j + 1].t0 - 0.008) j++;
      const q = segs[j], at = expStepper(q)(fz.t); await prep(q);
      if (q.photo) phDraw(q.el, at); else await seek(q.el, at + EXP_EPS);
      holdCopy(still, q.el); held = fk;
    }
    while (si + 1 < segs.length && t >= segs[si + 1].t0 - 0.008) { si++; switched = true; }
    const seg = segs[si], nxt = segs[si + 1];
    if (i === 0 && si > 0 && seg.tr && !cutHidden(seg.t0) && t - seg.t0 + 0.008 < (seg.trMs || 0) / 1000) {   // an excerpt that starts inside a transition: the frame before the cut is what goes away
      const q = segs[si - 1], tp = Math.max(q.t0, t - (Math.floor((t - seg.t0 + 0.008) / dtF) + 1) * dtF), at = expStepper(q)(tp);
      if (!freezeAt(tp)) {
        await prep(q); if (q.photo) phDraw(q.el, at); else await seek(q.el, at + EXP_EPS);
        lookKeyPrev = M ? cueState(tp).look || laneValAt('looks', 'look', tp) : null;
        if (q.el.videoWidth) leaving(q.el, lookKeyPrev && LOOKS[lookKeyPrev], seg, clipBoxAt(tp, q.el, W, H, S.showBar ? bbH() * k : 0));
      }
    }
    prep(seg); if (nxt) prep(nxt);
    await seg.ready; let el = seg.el;
    if (switched && cutHidden(seg.t0)) ghostSeg = tstate && ghostSeg === seg.i - 1 ? seg.i : -1;   // (not seen; a transition from before the freeze goes on)
    else if (switched && seg.tr) tstate = { kind: seg.tr, t0: seg.t0 - 0.008, ms: (seg.trMs || transMsOf(transFor(seg.t0))) / 1000, L: lookKeyPrev && LOOKS[lookKeyPrev], fit: ghostFit, box: ghostBox };
    else if (switched) tstate = null;
    const bs = bgStateAt(t), bo = bs.prev && bs.prev.spec !== bs.spec ? bs.prev : null;   // the background now, and the one it is changing from
    const holding = !!fz && held === fk, vt = stepOf(seg)(t);   // (asked for in a freeze as well: a warped clip is followed frame by frame)
    let parked = null; if (holding) parked = null; else if (seg.photo) phDraw(el, vt); else parked = seek(el, vt + EXP_EPS);
    const [, bNow, bOld] = await Promise.all([parked, bgSource(bs.spec, bs.from, t, bo && bgVideoUrl(bo.spec)), bo ? bgSource(bo.spec, bo.from, t, bgVideoUrl(bs.spec)) : null]);
    if (fz && !holding) holdCopy(still, el);
    held = fk; if (fz) el = still;
    const cu = cueState(t), lk = M ? cu.look || laneValAt('looks', 'look', t) : null, L = lk && LOOKS[lk];
    const fx = fxVals(t, true), cdst = cdStateAt(t), cutOv = nxt ? nxt.t0 : nextCut;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    // stage: background, clip with its look, the outgoing frame of a transition; all of it pulses with the beat
    g.save(); g.translate(fx.sx * W, fx.sy * H); g.translate(W / 2, H / 2); g.scale(fx.sc, fx.sc); g.translate(-W / 2, -H / 2);
    drawBg(el, bNow, '', bgMotion(bs.spec, bs.from, t, true));
    if (bOld) {   // the outgoing background, part-way through its transition
      const q = expTrans(bs.kind, bs.u);
      g.save(); g.globalAlpha = q.a == null ? 1 : q.a;
      g.translate(W / 2 + (q.tx || 0) * W, H / 2); if (q.skew) g.transform(1, 0, Math.tan((q.skew * Math.PI) / 180), 1, 0, 0); if (q.sc) g.scale(q.sc, q.sc); g.translate(-W / 2, -H / 2);
      if (q.white) { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
      else drawBg(el, bOld, q.blur ? 'blur(' + (q.blur * k).toFixed(2) + 'px)' : q.f && q.f !== 'none' ? q.f : '', bgMotion(bo.spec, bo.from, t, true));
      g.restore();
    }
    // the clips: placed and framed as Clip size says, and faded out where a Background cue hides them
    const shown = bgClipsShown(bs);
    const box = clipBoxAt(t, el, W, H, S.showBar ? bbH() * k : 0);
    let outgoing = null;   // the clip a transition is leaving, drawn where and how it was
    if (tstate && ghostSeg === seg.i) {
      const u = (t - tstate.t0) / tstate.ms;
      if (u >= 0 && u < 1) outgoing = { box: tstate.box || box, draw: () => expGhost(g, expTrans(tstate.kind, u), W, H, ghost, tstate.fit, tstate.L && tstate.L.f, shown, k) };
    }
    clipPaint(g, box, W, H, el.videoWidth ? shown : 0, () => {
    if (el.videoWidth && shown > 0) {
      g.save(); g.globalAlpha = shown; g.filter = L && L.f !== 'none' ? L.f : 'none';
      if (L && L.t === 'scaleX(-1)') { g.translate(W / 2, H / 2); g.scale(-1, 1); g.translate(-W / 2, -H / 2); } else if (L && L.t === 'scale(1.2)') { g.translate(W / 2, H / 2); g.scale(1.2, 1.2); g.translate(-W / 2, -H / 2); }
      expFit(g, el, el.videoWidth, el.videoHeight, W, H, el.__fit); g.restore();
    }
    }, outgoing);
    if (tstate && ghostSeg === seg.i && t - tstate.t0 >= tstate.ms) tstate = null;
    g.restore();
    // what the live window draws above the stage, in its stacking order
    if (cu.bk > 0) { g.globalAlpha = cu.bk; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    g.save(); g.__k = k;
    if (viz && viz[i] && S.viz !== 'off') {
      const Hv = Math.max(40, Math.round((lh * S.vizH) / 100));
      g.save(); g.globalAlpha = S.vizOp / 100; g.translate(0, H - Hv * k); g.scale(k, k); vizPaint(g, lw, Hv, S.viz === 'wave' ? null : viz[i], S.viz === 'wave' ? viz[i] : null); g.restore();
    }
    if (S.showBar) { g.save(); if (S.barLayout === 'strip') { g.translate(0, H - S.barH * k); g.scale(k, k); g.beginPath(); g.rect(0, 0, lw, S.barH); g.clip(); drawBar(t, g, lw, S.barH, cutOv); } else { g.scale(k, k); drawBar(t, g, lw, lh, cutOv); } g.restore(); }
    if (fx.fl > 0) { g.globalAlpha = fx.fl; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (fx.ed) { const gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2); gr.addColorStop(0.55, 'rgba(' + fx.ed.c + ',0)'); gr.addColorStop(1, 'rgba(' + fx.ed.c + ',1)'); g.globalAlpha = fx.ed.a; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (cu.tint.a > 0) { g.globalAlpha = cu.tint.a; g.fillStyle = cu.tint.c; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (cu.fl > 0) { g.globalAlpha = cu.fl; g.fillStyle = cu.flc; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    g.save(); g.scale(k, k); g.__k = k;
    expCdLayer(g, cdst, t, lw, lh, k, cu.txs);
    expNpLayer(g, t, lw, lh, name);   // the song title card (same timing as on screen)
    picDraw(g, picList(cu.pics, lw, lh));   // Picture cues and the logo, over everything
    g.restore(); g.restore();
    // the next frame switches clip with a transition: keep this frame as the outgoing picture
    if (nxt && nxt.tr && !cutHidden(nxt.t0) && R0 + (i + 1) * dtF >= nxt.t0 - 0.008 && el.videoWidth) {
      leaving(el, L, nxt, box);
    }
    lookKeyPrev = lk;
    return out;
  };
  let mixBuf = null;
  const song = await expStereo(A.buf);
  try { ui.phase("Mixing the sound of the clips\u2026"); mixBuf = await expMixAudio(segs, R0, R1, song, ui, stop, lost); }
  catch (e) { if (EXP.cancel) throw e; mixBuf = null; lost.push('sound of the clips missing (it could not be mixed in)'); }
  const t0 = performance.now();
  try {
    const res = await expEncode({
      w: W, h: H, fps, vbitrate: cfg.bitrate, frames, getFrame, abuf: mixBuf || song, t0: mixBuf ? 0 : R0, t1: mixBuf ? R1 - R0 : R1,
      progress: (n) => ui.progress(n, frames, n / Math.max(0.001, (performance.now() - t0) / 1000)), cancelled: () => EXP.cancel,
    });
    return { ...res, segs, lost };
  } finally { for (const p of bgPics.values()) p.then((b) => b && b.close()); for (const v of bgVids) { v.onseeked = v.onloadeddata = v.onerror = null; v.removeAttribute('src'); v.load(); } for (const v of els) { v.onseeked = v.onloadeddata = v.onerror = null; v.removeAttribute('src'); v.load(); } pics.forEach(phFree); }
}
/* </export-render> */

