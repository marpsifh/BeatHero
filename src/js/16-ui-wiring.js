/* ============================================================ UI wiring */
let dragSeek = false, lastTxt = '';
function clipInfo() {
  const s = V.slot[V.cur];
  if (V.started && videos.length && videos.every((v) => v.bad)) return 'No playable clips: none of the loaded files can be decoded by this browser (videos: try mp4 H.264 or webm; photos: jpg or png)';
  if (!s || !s.clip || !V.started) return '';
  if (s.plan) {
    const q = s.plan.q, per = Math.abs(q - 1) < 1e-6 ? 'a mark on every beat' : q > 1 ? 'a mark every ' + +q.toFixed(2) + ' beats' : +(1 / q).toFixed(2) + ' marks per beat';
    return 'warp ×' + V.els[V.cur].playbackRate.toFixed(2) + ' · ' + per + (s.plan.f !== 1 ? ' (video speed lane ×' + s.plan.f + ')' : s.plan.pw ? ' (follows the video speed lane)' : '') + (s.plan.cyc ? ' · looping marks' : '');
  }
  if (s.clip.map && s.clip.map.beats.length) return 'mapped clip not warped (' + (s.why || 'waiting') + ')';
  return '';
}
const stageEl = $('stage'), flashEl = $('flash'), edgeEl = $('edgeFx');
let fxState = '';
function fxVals(now, playing) {   // zoom pulse and flash on the hits
  let sc = 1, fl = 0;
  if (S.fx !== 'none' && playing && HT.length) {
    const j = lowerBound(HT, now + 1e-9) - 1;
    if (j >= 0) {
      const w = HK[j] === 2 ? 1 : HK[j] === 1 ? 0.6 : 0.3, env = Math.exp(-(now - HT[j]) * 9) * w;
      if (S.fx === 'pulse' || S.fx === 'both') sc = 1 + 0.07 * S.fxAmt * env;
      if (S.fx === 'flash' || S.fx === 'both') fl = 0.45 * S.fxAmt * env;
    }
  }
  const cs = cueState(now);   // zoom punch and shake cues join the beat pulse in the one stage transform
  return { sc: sc * cs.punch * cs.ss, fl, sx: cs.sx, sy: cs.sy, ed: playing ? bbEdgeVals(now) : null };
}
function fxUpdate(now) {
  const { sc, fl, sx, sy, ed } = fxVals(now, A.playing);
  const key = sc.toFixed(4) + '|' + fl.toFixed(3) + '|' + sx.toFixed(4) + '|' + sy.toFixed(4) + '|' + (ed ? ed.a.toFixed(3) + ed.c : '');
  if (key === fxState) return;
  fxState = key; stageEl.style.transform = sc === 1 && !sx && !sy ? '' : 'translate(' + (sx * innerWidth).toFixed(1) + 'px,' + (sy * innerHeight).toFixed(1) + 'px) scale(' + sc + ')'; flashEl.style.opacity = fl;
  if (ed) { edgeEl.style.setProperty('--edgec', ed.c); edgeEl.style.opacity = ed.a; } else edgeEl.style.opacity = 0;
}
let lookKey = null;
const lookAt = (t) => (M && A.buf ? cueState(t).look || laneValAt('looks', 'look', t) : null);
function lookUpdate(now) {   // the look painted at the playhead: a CSS filter / transform on the clips (it can change in the middle of a clip)
  const k = lookAt(now);
  if (k === lookKey) return; lookKey = k;
  const L = k && LOOKS[k], r = document.documentElement.style;
  r.setProperty('--lookf', L ? L.f : 'none'); r.setProperty('--lookt', L && L.t ? L.t : 'none');
}
let lastInfo = 0;
function frame() {
  requestAnimationFrame(frame);
  const now = A.now();
  drawBar(now); fxUpdate(now); cdUpdate(now); cueUpdate(now); photoFrame(); freezeFrame(now); bgFrame(now); lookUpdate(now); vizDraw();
  if (performance.now() - lastInfo > 250) { lastInfo = performance.now(); $('clipTxt').textContent = clipInfo(); }
  if (ED.open) edDraw(now);
  if (A.buf) {
    const d = A.buf.duration, p = clamp(A.raw(), 0, d);
    if (!dragSeek) $('seek').value = Math.round((p / d) * 1000);
    const txt = fmtT(p) + '|' + fmtT(d);
    if (txt !== lastTxt) { lastTxt = txt; $('tCur').textContent = fmtT(p); $('tDur').textContent = fmtT(d); }
    if (A.playing) {
      const r = A.raw(); if (A.lp && r < frameRaw - 0.05) { V.onSeek(); V.reset(); }   // the loop wrapped round: the clips start over with it
      frameRaw = r; xfadeTick();
    } else frameRaw = A.raw();
  }
}
let frameRaw = 0;
setInterval(() => { if (A.buf && A.playing) xfadeTick(); }, 250);   // a tab in the background gets no animation frames, but the crossfade still has to happen
function show(id) { $(id).classList.remove('hidden'); }
function toggle(id) { $(id).classList.toggle('hidden'); }
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => $(b.dataset.close).classList.add('hidden')));
$('bLib').onclick = () => toggle('libPanel');
$('bSet').onclick = () => toggle('setPanel');
$('cdStyle').onclick = () => toggle('cdPanel');
$('bPlay').onclick = togglePlay;
$('bNext').onclick = () => onSongEnd();
$('bPrev').onclick = prevSong;
$('bSkip').onclick = () => V.skip();
$('bHide').onclick = () => document.body.classList.add('nohud');
$('bFull').onclick = toggleFull;
function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
$('seek').addEventListener('input', () => { dragSeek = true; if (A.buf) $('tCur').textContent = fmtT(($('seek').value / 1000) * A.buf.duration); });
$('seek').addEventListener('change', () => { dragSeek = false; if (A.buf) { A.seek(($('seek').value / 1000) * A.buf.duration); V.reset(); } });
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => setTimeout(() => { dragSeek = false; }));   // (dragged back to where it began: the browser reports no change)
for (const [id, use] of [['inSongDir', 'music'], ['inSongFiles', 'music'], ['inVidDir', 'clips'], ['inVidFiles', 'clips']]) $(id).onchange = (e) => { addFiles(e.target.files, null, false, false, use); e.target.value = ''; };
$('bClrS').onclick = () => { const q = libQ(), it = songs.filter((s) => libMatch(s, q, false)); if (it.length > 1 && !confirm('Remove ' + it.length + ' songs from the library? Their saved beat maps are kept.')) return; removeLib('song', it); };
$('bClrV').onclick = () => { const it = shownVideos(); if (it.length > 1 && !confirm('Remove ' + it.length + ' clips from the library? Their saved beat maps and tags are kept.')) return; removeLib('video', it); };
$('barSel').onchange = (e) => act.bar(+e.target.value);
document.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
  const a = b.dataset.act;
  if (a.startsWith('bpm')) act.bpm(parseFloat(a.slice(3)));
  else if (a.startsWith('shift')) act.shift(parseFloat(a.slice(5)));
  else act[a]();
}));
// bind settings inputs
function applySettings() {
  { const k = [S.cutN, S.randomStart, S.useMaps, S.warpMode, S.markedOnly, S.usePics, S.photoBeats, S.trans, S.transMs].join('|'); if (k !== ORDER.set) { ORDER.set = k; ordStale(); } }
  const r = document.documentElement.style;
  r.setProperty('--bb', bbH() + 'px'); r.setProperty('--fit', S.fit);
  document.body.classList.toggle('bbover', S.barLayout !== 'strip');
  if (typeof bbRows === 'function' && $('bbSymRow')) bbRows();
  document.querySelectorAll('[data-k]').forEach((el) => {
    const o = el.parentNode.querySelector('output');
    if (o && el.type === 'range') o.textContent = S[el.dataset.k] + ({ lookahead: ' s', latency: ' ms', barH: ' px', marker: ' %', barMeet: ' %', barRingW: ' px', barRingGap: ' px', barCdRingW: ' px', barCdRingGap: ' px', logoSize: ' %', logoOp: ' %', bgBlur: ' px', bgDim: ' %', clipSize: ' %', clipRound: ' px', clipBorder: ' px', clipShadow: ' %', bgPulse: ' %', barSize: ' %', barSz2: ' %', barSz1: ' %', barSz0: ' %', barReactAmt: ' %', xfade: ' s', barGlow: ' px', barLineOp: ' %', barShade: ' %', transMs: ' ms', npSize: ' %', npSecs: ' s', npX: ' %', npY: ' %', npDelay: ' s', npFade: ' s', vizOp: ' %', vizH: ' %', cdSize: ' %', cdY: ' %', cdMsgSize: ' %', warpMin: '×', warpMax: '×', clipAudio: ' %', clipDuck: ' %', barHitMs: ' ms', barCountSize: ' %' }[el.dataset.k] || ''); if (o && el.dataset.k === 'barHitMs' && !S.barHitMs) o.textContent = 'auto';
  });
  if (A.gain) A.gain.gain.value = S.volume;
  if (A.cgain) A.cgain.gain.value = S.volume;
  applyCdStyle();
  applyNp();
  applyDeps();
  r.setProperty('--npSz', S.npSize);
  resizeBar();
  rstUpdate(); if (typeof dockApply === 'function' && typeof DOCK !== 'undefined') dockApply();
}
function applyDeps() {   // hide settings that do nothing while the thing they belong to is off
  document.querySelectorAll('[data-show]').forEach((el) => {
    const on = el.dataset.show.split(/\s+/).every((q) => { const i = q.indexOf('!'), e = q.indexOf('='); return i > 0 ? String(S[q.slice(0, i)]) !== q.slice(i + 1) : e > 0 ? String(S[q.slice(0, e)]) === q.slice(e + 1) : !!S[q]; });   // "key" (on), "key!value" (not that value), "key=value"; several separated by spaces must all hold
    el.style.display = on ? '' : 'none';
  });
  if ($('setPanel').classList.contains('searching')) document.querySelectorAll('#setPanel .row').forEach((x) => x.classList.toggle('sdep', !x.classList.contains('sx') && x.style.display === 'none'));   // (found by the search: dimmed while it does nothing)
}
function npParse(name, preview) {   // file name -> title and artist
  let nm = String(name || (preview ? 'Song title' : '')).replace(AUDIO_EXT, ''); if (!nm) return null;
  nm = nm.replace(/_/g, ' ').trim() || nm;   // (a number at the start stays: it can belong to the name, as in 50 Cent)
  const no = /^\d{1,2} - /.exec(nm), i = nm.indexOf(' - ', no ? no[0].length : 0);   // "01 - Song": a track number is not the artist
  let t1 = i > 0 ? nm.slice(i + 3).trim() : nm, t2 = i > 0 ? nm.slice(0, i).trim() : '';
  const ov = M && M.npText; if (ov) { if (ov.t1) t1 = ov.t1; if (ov.t2) t2 = ov.t2; }   // text of its own for this song
  if (!S.npArtist) t2 = '';
  if (S.npCaps) { t1 = t1.toUpperCase(); t2 = t2.toUpperCase(); }
  return { t1, t2 };
}
function applyNp() {   // font, colors and text effect of the song title card
  const r = document.documentElement.style, f = NP_FONTS[S.npFont] || NP_FONTS.sans, col = S.npFxColor;
  r.setProperty('--npFont', f[0]); r.setProperty('--npW1', f[1]); r.setProperty('--npW2', f[2]); r.setProperty('--npC1', S.npColor); r.setProperty('--npC2', S.npColor2); r.setProperty('--npX', S.npX); r.setProperty('--npY', S.npY);
  const fx = S.npFx === 'glow' ? { s: cdGlow(col), st: '0' } : S.npFx === 'outline' ? { s: 'none', st: '.07em ' + col } : S.npFx === 'none' ? { s: 'none', st: '0' } : { s: '0 2px 14px rgba(0,0,0,.85)', st: '0' };
  for (const el of $('npOv').querySelectorAll('.t1,.t2')) { el.style.textShadow = fx.s; el.style.webkitTextStroke = fx.st; el.style.paintOrder = 'stroke fill'; }
}
let npAnim = null;
let npTok = 0;
function npHide() { npTok++; if (npAnim) { npAnim.cancel(); npAnim = null; } $('npOv').style.display = 'none'; }
function npAlphaAt(t, len) {   // opacity and lift (px) of the title card at song time t: one function for the screen and the exported video
  const fade = Math.max(0.1, S.npFade), D = Math.max(1, S.npSecs), wins = [[S.npDelay, S.npAlways ? Infinity : D]];
  if (S.npAgain === 'end' && !S.npAlways && len > 0 && len - D >= S.npDelay + D) wins.push([len - D, D]);   // once more, ending with the song
  for (const [st, d] of wins) {
    const q = t - st; if (q < 0 || q >= d) continue;
    const fi = Math.min(fade, d / 2), fo = Math.min(fade, d / 2);
    if (q < fi) { const p = q / fi; return { a: p, ty: 12 * (1 - p) }; }
    if (q < d - fo) return { a: 1, ty: 0 };
    const p = (q - (d - fo)) / fo; return { a: 1 - p, ty: -6 * p };
  }
  return null;
}
function npShow(name, preview) {   // "now playing" title: file name (or the song's own text), split into title and artist at ' - '
  const ov = $('npOv'), ni = $('npIn'); if (npAnim) { npAnim.cancel(); npAnim = null; } npTok++;
  if (!S.npOn) { ov.style.display = 'none'; return; }
  const pr = npParse(name, preview); if (!pr) { ov.style.display = 'none'; return; }
  const { t1, t2 } = pr;
  ov.querySelector('.t1').textContent = t1; ov.querySelector('.t2').textContent = t2; ov.querySelector('.t2').style.display = t2 ? '' : 'none';
  ov.className = S.npPos; ov.style.display = 'block';
  if (preview) {   // a short sample while a setting is being changed: runs on the wall clock
    ni.style.opacity = ''; ni.style.transform = '';
    const fade = Math.max(0.1, S.npFade) * 1000, T = Math.max(1, Math.min(3, S.npSecs)) * 1000, fi = Math.min(fade, T / 2), fo = Math.min(fade, T / 2);
    npAnim = ni.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none', offset: fi / T }, { opacity: 1, transform: 'none', offset: 1 - fo / T }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: T, fill: 'both' });
    const my = npAnim; my.onfinish = () => { if (npAnim !== my) return; my.cancel(); npAnim = null; if (A.buf && curFile && songs[curSong]) npShow(songs[curSong].name); else ov.style.display = 'none'; };
  } else {   // on the song's clock, like the exported video: it waits while the song is paused and follows a seek
    const tok = npTok;
    const tick = () => { if (tok !== npTok) return; const st = npAlphaAt(A.raw(), A.buf ? A.buf.duration : 0); ni.style.opacity = st ? st.a : 0; ni.style.transform = st ? 'translateY(' + st.ty + 'px)' : 'none'; requestAnimationFrame(tick); };
    tick();
  }
}
const VIZ = { c: $('viz'), g: null, fr: null, td: null };
function vizPaint(g, W, H, fr, td) {   // spectrum bytes `fr` or waveform bytes `td`
  g.fillStyle = g.strokeStyle = S.vizCol;
  if (S.viz === 'wave') {
    g.lineWidth = 3; g.beginPath();
    for (let i = 0; i < 512; i++) { const x = (i / 511) * W, y = H / 2 + ((td[i * 2] - 128) / 128) * H * 0.48; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke(); return;
  }
  const nb = 64, gap = Math.max(2, W / nb * 0.2), bw = W / nb - gap, top = Math.floor(fr.length * 0.75), mid = S.viz === 'mirror';
  for (let i = 0; i < nb; i++) {
    const a = Math.floor(Math.pow(i / nb, 2.1) * top), z = Math.max(a + 1, Math.floor(Math.pow((i + 1) / nb, 2.1) * top));
    let m = 0; for (let j = a; j < z; j++) if (fr[j] > m) m = fr[j];
    const h = Math.max(2, (m / 255) * H * (mid ? 0.5 : 0.95)), x = i * (W / nb) + gap / 2;
    if (mid) g.fillRect(x, H / 2 - h, bw, h * 2); else g.fillRect(x, H - h, bw, h);
  }
}
function vizDraw() {   // spectrum / waveform of what is playing, drawn on its own canvas behind the beatbar
  const c = VIZ.c;
  if (S.viz === 'off' || !A.an || !A.buf) { if (c.style.display !== 'none') c.style.display = 'none'; return; }
  if (c.style.display !== 'block') c.style.display = 'block';
  const W = innerWidth, H = Math.max(40, Math.round((innerHeight * S.vizH) / 100));
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.height = H + 'px'; VIZ.g = null; }
  c.style.opacity = S.vizOp / 100;
  const g = VIZ.g || (VIZ.g = c.getContext('2d')); g.clearRect(0, 0, W, H);
  const an = A.an;
  if (S.viz === 'wave') { const td = VIZ.td || (VIZ.td = new Uint8Array(an.fftSize)); an.getByteTimeDomainData(td); vizPaint(g, W, H, null, td); return; }
  const fr = VIZ.fr || (VIZ.fr = new Uint8Array(an.frequencyBinCount)); an.getByteFrequencyData(fr); vizPaint(g, W, H, fr, null);
}
const TRANS = { anim: null, ctx: null };
const TRANS_KF = {
  fade: [{ opacity: 1 }, { opacity: 0 }],
  zoom: [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.4)', opacity: 0 }],
  slide: [{ transform: 'translateX(0)' }, { transform: 'translateX(-102%)' }],
  blur: [{ filter: 'blur(0px)', opacity: 1 }, { filter: 'blur(28px)', opacity: 0 }],
  flash: [{ opacity: 0.9 }, { opacity: 0 }],
  // (every step names the same filters: between steps with different ones Chrome already shows the color of the next)
  glitch: [{ transform: 'translateX(-3%)', filter: 'hue-rotate(90deg) saturate(2) invert(0)', opacity: 1 }, { transform: 'translateX(4%) skewX(5deg)', filter: 'hue-rotate(-70deg) saturate(1) invert(0)', opacity: 0.9 }, { transform: 'translateX(-2%)', filter: 'hue-rotate(0deg) saturate(1) invert(.3)', opacity: 0.7 }, { transform: 'translateX(2%)', filter: 'hue-rotate(0deg) saturate(1) invert(0)', opacity: 0.4 }, { filter: 'hue-rotate(0deg) saturate(1) invert(0)', opacity: 0 }],
};
function transFor(T) {   // the transition for a cut at song time T: { kind, ms, own } (own: the length came from a cue)
  let kind = (M && M.trans) || S.trans, ms = S.transMs, own = false;
  if (T == null) T = A.now();
  let st = null, one = null;
  if (M && M.cues) for (const c of M.cues) { if (c.type !== 'trans') continue; if (c.t > T + 0.06) break; if (c.once) { if (Math.abs(T - c.t) <= 0.06) one = c; } else st = c; }
  let pr = null; if (M && M.trp) { const tm = laneT(T + 1e-4); for (const x of M.trp) if (tm >= x.from && tm < x.to) { pr = x; break; } }
  // order: a cue meant for this very cut; a Transition cue placed inside the painted bars (from the cue on, to the end of those bars); the painted bars; a Transition cue that goes on from earlier; the song's own; Settings
  const w = one || (pr && !(st && st.t >= pr.from - 0.06) ? { kind: pr.kind } : st);
  if (w) { kind = w.kind || 'fade'; if (w.ms) { ms = w.ms; own = true; } }
  return { kind, ms, own };
}
const transMsOf = (tr) => (tr.own ? clamp(tr.ms, 40, 600) : clamp(Math.min(tr.ms, (M ? medianInterval() : 0.5) * 400), 40, 600));   // without a length of its own a transition is never longer than 0.4 of a beat
function transStart(el, T, seg) {   // (seg: the planned segment of a song with a fixed clip order) snapshot the outgoing frame on a canvas and animate it away over the incoming clip (the video element itself is reused at once)
  if (cutHidden(T == null ? A.now() : T)) return;
  if (HOLD.on) el = $('hold');   // a freeze that ends here: its still is what goes away
  const tr = transFor(T);
  let kind = seg ? seg.tr : tr.kind;
  if (kind === 'random') { const ks = Object.keys(TRANS_KF); kind = ks[Math.floor(Math.random() * ks.length)]; }
  if (!TRANS_KF[kind] && TRANS.anim) { TRANS.anim.cancel(); TRANS.anim = null; $('ghost').style.display = 'none'; }   // a hard cut: the transition before it is over
  if (!TRANS_KF[kind] || !el.videoWidth || el.readyState < 2) return;
  const c = $('ghost'), cs = Math.min(1, 1920 / el.videoWidth), cw = Math.round(el.videoWidth * cs), ch = Math.round(el.videoHeight * cs);
  const ms = transMsOf(tr);
  if (TRANS.anim) { TRANS.anim.cancel(); TRANS.anim = null; }
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; TRANS.ctx = null; }
  const g = TRANS.ctx || (TRANS.ctx = c.getContext('2d')), lk = T != null && Math.abs(A.now() - T) < 0.1 ? lookAt(T - 0.01) : lookKey, L = lk && LOOKS[lk];   // (its look up to the cut: a frame late, the one after it is already on)
  g.clearRect(0, 0, cw, ch);
  if (kind === 'flash') { g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch); c.style.objectFit = 'fill'; c.style.filter = ''; }
  else {
    c.style.objectFit = el.__fit || ''; g.save();
    if (L && L.t === 'scaleX(-1)') { g.translate(cw, 0); g.scale(-1, 1); } else if (L && L.t === 'scale(1.2)') { g.translate(cw / 2, ch / 2); g.scale(1.2, 1.2); g.translate(-cw / 2, -ch / 2); }
    try { g.drawImage(el, 0, 0, cw, ch); } catch (e) {}
    g.restore(); c.style.filter = L && L.f !== 'none' ? L.f : '';
  }
  const box = $('ghostBox'); box.style.transform = $('clips').style.transform; box.style.clipPath = $('clips').style.clipPath;   // (the clips may move to fit the new one)
  c.style.display = 'block';
  const a = c.animate(TRANS_KF[kind], { duration: ms, easing: kind === 'glitch' ? 'steps(4,end)' : 'ease-out', fill: 'forwards' });
  TRANS.now = { kind, ms, at: A.now(), el: { videoWidth: el.videoWidth, videoHeight: el.videoHeight, __fit: el.__fit }, filter: c.style.filter };   // (for the editor's preview)
  TRANS.anim = a; a.onfinish = () => { if (TRANS.anim === a) { c.style.display = 'none'; TRANS.anim = null; a.cancel(); } };   // (cancelled, or where it ended, slid away or see-through, would go on under the next one)
}
function photoFrame() {   // move the photo on screen (a video moves by itself)
  const el = V.els[V.cur];
  if (V.started && el.step && el.readyState >= 2) el.step();
}
const BB_PRESETS = {
  Classic: {},
  Neon: { barSh2: 'ring', barSh1: 'ring', barSh0: 'ring', barC2: '#ff2bd6', barC1: '#00f0ff', barC0: '#9dff00', barGlow: 24, barOutline: false, barLineCol: '#00f0ff', barLineOp: 45 },
  Retro: { barSh2: 'square', barSh1: 'square', barSh0: 'square', barC2: '#ffd23f', barC1: '#3bceac', barC0: '#ee4266', barGlow: 0, barOutCol: '#000000', barMSh: 'square', barLine: 'dashed' },
  Minimal: { barSh2: 'ring', barSh1: 'ring', barSh0: 'ring', barC2: '#ffffff', barC1: '#d8d8d8', barC0: '#8a8a8a', barGlow: 0, barOutline: false, barMMode: 'custom', barMCol: '#ffffff', barLineOp: 20, barShade: 30 },
  Hearts: { barSh2: 'heart', barSh1: 'heart', barSh0: 'heart', barC2: '#ff4d8d', barC1: '#ff9ec4', barC0: '#c77dff', barGlow: 14, barMSh: 'heart' },
  Equalizer: { barSh2: 'bar', barSh1: 'bar', barSh0: 'bar', barGlow: 10, barMSh: 'bar', barReact: 'all' },
  Notes: { barSh2: 'symbol', barSh1: 'symbol', barSh0: 'symbol', barSym: '\u266a', barC2: '#ffd23f', barC1: '#ffffff', barC0: '#9dd9ff', barGlow: 8, barSz0: 80, barAnim: 'wobble' },
  Spinners: { barSh2: 'star', barSh1: 'hexagon', barSh0: 'diamond', barAnim: 'spin', barGlow: 16, barReact: 'all' },
  Arcade: { barC2: '#ff9f1c', barC1: '#2ec4b6', barC0: '#e71d36', barGlow: 14, barCurve: 'accel', barDepth: 'both', barHit: 'pop', barGhost: true },
  Wave: { barGlow: 18, barPath: 'wave', barCol: 'cycle', barHit: 'rise', barDepth: 'fade' },
  Glass: { barSh2: 'ring', barSh1: 'ring', barSh0: 'ring', barGlow: 6, barLine: 'dotted', barShade: 20, barPanel: 'glass', barDepth: 'size' },
};
const BBL = { list: null };   // "My looks": beat bar looks you saved under a name (kept in this browser, and in the backup with your settings)
function bbLClean(a) {
  const out = [];
  for (const x of Array.isArray(a) ? a : []) { if (!x || typeof x.name !== 'string' || !x.name.trim() || !x.look || typeof x.look !== 'object') continue; out.push({ name: x.name.trim().slice(0, 40), look: cleanOwnBB(x.look) }); if (out.length >= 40) break; }
  return out;
}
function bbLGet() { if (!BBL.list) { try { BBL.list = bbLClean(JSON.parse(localStorage.getItem('beatviewer.bblooks'))); } catch (e) { BBL.list = []; } } return BBL.list; }
function bbLPut() { try { localStorage.setItem('beatviewer.bblooks', JSON.stringify(bbLGet())); } catch (e) {} }
function bbLRender(keep) {
  const sl = $('bbMineSel'), l = bbLGet(); sl.innerHTML = '';
  if (!l.length) { const o = document.createElement('option'); o.textContent = '(none saved yet)'; o.value = ''; sl.appendChild(o); }
  l.forEach((t, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = t.name; sl.appendChild(o); });
  if (keep != null && l[keep]) sl.value = String(keep);
  $('bbMineUse').disabled = $('bbMineDel').disabled = $('bbMineExp').disabled = !l.length;
}
function bbLNote(t) { $('bbMineInfo').textContent = t; clearTimeout(bbLNote.t); bbLNote.t = setTimeout(() => { $('bbMineInfo').textContent = ''; }, 5000); }
$('bbMineUse').onclick = () => {
  const t = bbLGet()[+$('bbMineSel').value]; if (!t) return;
  Object.assign(S, bbFill(t.look, S)); bbSync(); applySettings(); bbEdited();
};
$('bbMineSave').onclick = () => {
  const name = (prompt('Name this beat bar look:', '') || '').trim().slice(0, 40); if (!name) return;
  const look = {}; for (const k of BB_ALL) look[k] = S[k];
  const l = bbLGet(), i = l.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
  if (i >= 0 && !confirm('A look called ' + l[i].name + ' already exists. Replace it?')) return;
  if (i < 0 && l.length >= 40) { bbLNote('You can keep up to 40 looks.'); return; }
  const t = { name, look: cleanBB(look) }; let at = i;
  if (i >= 0) l[i] = t; else { l.push(t); at = l.length - 1; }
  bbLPut(); bbLRender(at); bbLNote('Saved ' + name);
};
$('bbMineDel').onclick = () => {
  const l = bbLGet(), i = +$('bbMineSel').value; if (!l[i] || !confirm('Delete the look ' + l[i].name + '?')) return;
  l.splice(i, 1); bbLPut(); bbLRender();
};
$('bbMineExp').onclick = () => {
  const l = bbLGet(); if (!l.length) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'beatviewer', kind: 'barlooks', looks: l }, null, 1)], { type: 'application/json' })); a.download = 'beatbar-looks.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
function bbLAdd(arr) {   // looks are only ever added; one with a name you already use is kept as it is
  const l = bbLGet(); let n = 0;
  for (const t of bbLClean(arr)) { if (l.length >= 40) break; if (l.findIndex((x) => x.name.toLowerCase() === t.name.toLowerCase()) < 0) { l.push(t); n++; } }
  if (n) { bbLPut(); bbLRender(); }
  return n;
}
$('inBbL').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const d = JSON.parse(await f.text()); const n = bbLAdd(d && d.looks); bbLNote(n ? 'Added ' + n + ' look' + (n > 1 ? 's' : '') : 'Nothing new in that file'); } catch (err) { bbLNote('Could not read that file'); }
};
bbLRender();
function bbEdited() {   // a look control (or a preset) changed: it belongs to this song if the song has its own look, else to the default
  const look = {}; for (const k of BB_ALL) look[k] = S[k];
  if (M) undoBurst('bar');   // one undo step per burst of changes, for the song's own look and for the default alike
  if (M && M.bbLook) { M.bbLook = look; persistMap(); }
  else { BBD = look; saveBBD(); }
  bbPrevDraw(); bbStatus();
}
function bbStatus() {
  const own = !!(M && M.bbLook);
  $('bbScope').value = own ? 'song' : 'all'; $('bbScope').disabled = !M; $('bbMkDef').disabled = !own;
  $('bbEditing').textContent = !M ? 'Editing the default look' : own ? '\u270E Editing this song\u2019s own look' : 'Editing the default look (every song without its own)'; $('bbEditing').classList.toggle('own', own);
  $('bbScopeInfo').textContent = !M ? 'No song loaded: you are editing the default look.' : own ? 'This song has its own look; other songs are not affected.' : 'Every song without its own look uses this one. Choose "This song only" to give this song a different look.';
}
function bbLoadLook() {   // the look in force for the song on screen: its own, else the default
  const look = M && M.bbLook ? bbFill(M.bbLook, BBD) : BBD;
  Object.assign(S, look); bbSync(); applySettings(); bbPrevDraw(); bbStatus();
}
$('bbScope').onchange = (e) => {
  if (!M) return; pushUndo();
  if (e.target.value === 'song') { const look = {}; for (const k of BB_ALL) look[k] = S[k]; M.bbLook = look; } else delete M.bbLook;
  persistMap(); bbLoadLook();
};
$('bbMkDef').onclick = () => {   // the song's own look becomes the default; the song goes back to following it
  if (!M || !M.bbLook) return; pushUndo();
  BBD = bbFill(M.bbLook, BBD); saveBBD(); delete M.bbLook; persistMap(); bbLoadLook();
  setMsg('Saved as the default beat bar look'); setTimeout(() => setMsg(''), 2200);
};
function bbRows() { const used = (v) => [2, 1, 0].some((k) => S['barSh' + k] === v); $('bbSymRow').style.display = used('symbol') ? '' : 'none'; $('bbImgRow').style.display = used('image') ? '' : 'none'; }
async function bbImgLoad(blob, name) {
  try { const bmp = await createImageBitmap(blob); if (BBI.bmp) BBI.bmp.close(); BBI.bmp = bmp; $('barImgName').textContent = name || 'picture loaded'; bbPrevDraw(); } catch (e) { $('barImgName').textContent = 'Could not read that image'; }
}
DB.get('bar|image').then((r) => { if (r && r.blob) bbImgLoad(r.blob, r.name); });
$('inBarImg').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { (await createImageBitmap(f)).close(); } catch (err) { $('barImgName').textContent = 'Could not read that image'; return; }
  const ok = await DB.put('bar|image', { name: f.name.slice(0, 200), blob: f });
  await bbImgLoad(f, f.name.slice(0, 200) + (ok ? '' : ' (not remembered: no browser storage)'));
};
$('barImgClear').onclick = async () => { await DB.del('bar|image'); if (BBI.bmp) BBI.bmp.close(); BBI.bmp = null; $('barImgName').textContent = ''; bbPrevDraw(); };
function bbSync() {   // show S in the inputs
  document.querySelectorAll('[data-k]').forEach((el) => { const k = el.dataset.k; if (BB_ALL.includes(k)) { if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k]; } });
}
for (const name in BB_PRESETS) {
  const b = document.createElement('button'); b.textContent = name; b.title = 'Apply the ' + name + ' look';
  b.onclick = () => { for (const k of BB_KEYS) S[k] = DEF[k]; Object.assign(S, BB_PRESETS[name]); bbSync(); applySettings(); bbEdited(); };
  $('bbPresets').appendChild(b);
}
document.querySelectorAll('select.bbsh, select.bbshm').forEach((sel) => { sel.innerHTML = BBS.filter((x) => !BBS_IND.includes(x) || sel.classList.contains('bbsh')).map((x) => '<option value="' + x + '">' + BBS_LAB[x] + '</option>').join(''); });
document.querySelectorAll('[data-k]').forEach((el) => {
  const k = el.dataset.k;
  if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k];
  el.addEventListener('input', () => {
    S[k] = el.type === 'checkbox' ? el.checked : (el.type === 'range' || el.dataset.num) ? +el.value : el.value;
    saveS(); applySettings();
    if (BB_ALL.includes(k)) bbEdited();
    if (NP_KEYS.includes(k)) npEdited();
    if (k.startsWith('cd')) cdDemo();
    if (k.startsWith('np')) npShow(curFile ? songs[curSong] && songs[curSong].name : 'Song title', true);   // preview
    if (CD_STYLE_KEYS.includes(k)) cdStyleEdited();
    if (k === 'useMaps' || k === 'warpMode') { V.onSeek(); V.reset(); }
    if (k === 'bg' && S.bg === 'file') bgListChanged();
    if (k === 'folderTags') relabelTags();
    if (k === 'songOrder') orderChanged();
    if (k === 'keepCopies') keepToggle(el);
    if (k === 'markedOnly' || k === 'usePics') { V.warnedMarks = false; V.fresh(); V.slot[1 - V.cur].clip = null; V.reset(); renderVidList(); }
    if (k === 'cutN' && ordSave()) persistMap();
    if (k === 'cutN' || k === 'randomStart' || k === 'photoBeats') { V.slot[1 - V.cur].clip = null; V.reset(); }   // re-prepare the hidden clip for the new mode
  });
});
function setTab(name) {
  document.querySelectorAll('#setPanel .spane').forEach((p) => { p.style.display = p.dataset.spane === name ? '' : 'none'; });
  document.querySelectorAll('#setTabs button').forEach((b) => b.classList.toggle('on', b.dataset.stab === name));
  const bd = document.querySelector('#setPanel .sbody'); if (bd) bd.scrollTop = 0;
  if (name === 'bar') bbPrevDraw();
  try { localStorage.setItem('beatviewer.settab', name); } catch (e) {}
  if ($('setQ') && $('setQ').value) { $('setQ').value = ''; $('setPanel').classList.remove('searching'); document.querySelectorAll('#setPanel .sx').forEach((x) => x.classList.remove('sx')); $('setFound').textContent = ''; }
  $('setFold') && foldLab(); if ($('setReset')) $('setReset').style.display = name === 'keys' ? 'none' : '';
}
document.querySelectorAll('#setTabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.stab)));
bbStatus();
{ let t0 = null; try { t0 = localStorage.getItem('beatviewer.settab'); } catch (e) {} setTab(document.querySelector('#setTabs [data-stab="' + t0 + '"]') ? t0 : 'video'); }
function libTab(name) {
  document.querySelectorAll('#libPanel .lpane').forEach((p) => { p.style.display = p.dataset.lpane === name ? '' : 'none'; });
  document.querySelectorAll('#libTabs button').forEach((b) => b.classList.toggle('on', b.dataset.ltab === name));
  $('libPanel').dataset.lt = name; try { localStorage.setItem('beatviewer.libtab', name); } catch (e) {}
  if (name === 'src' && typeof thumbInfo === 'function') thumbInfo();
}
document.querySelectorAll('#libTabs button').forEach((b) => (b.onclick = () => libTab(b.dataset.ltab)));
{ let t0 = null; try { t0 = localStorage.getItem('beatviewer.libtab'); } catch (e) {} libTab(document.querySelector('#libTabs [data-ltab="' + t0 + '"]') ? t0 : 'songs'); }
$('libQ').addEventListener('input', () => { const t = document.querySelector('#libTabs button.on'); if (t && t.dataset.ltab === 'src') libTab('songs'); });   // searching only makes sense on a list
window.addEventListener('resize', resizeBar);
document.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') e.target.blur(); });   // keep Space/Enter for the shortcuts
document.addEventListener('pointerup', (e) => { const t = e.target; if (t && t.type === 'range') setTimeout(() => t.blur(), 0); });   // after a mouse drag the slider lets go of the arrow keys
document.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' || e.target.type === 'color') e.target.blur(); });   // a dropdown or color box that keeps focus would switch the keyboard shortcuts off
// keyboard
window.addEventListener('keydown', (e) => {
  if (expLocked()) return;
  if (NPP.on && e.key === 'Escape') { e.preventDefault(); npPlaceEnd(true); return; }
  const tg = e.target;
  // On many keyboards [ and ] are typed with AltGr, which arrives as Ctrl+Alt: these two are still plain shortcuts then.
  const bracket = (e.key === '[' || e.key === ']') && !e.metaKey && (!e.ctrlKey || e.altKey), chord = (e.ctrlKey || e.metaKey) && !bracket;
  const hp = $('helpPanel');
  if (!hp.classList.contains('hidden')) {
    if (e.key === 'Escape') { e.preventDefault(); hp.classList.add('hidden'); return; }
    if (!(tg.tagName === 'INPUT' && tg.type === 'text')) {
      if (e.key === '?' || e.key === 'F1') { e.preventDefault(); hp.classList.add('hidden'); return; }
      return;   // no other key does anything to what is behind the help (the browser still scrolls it, copies text and so on)
    }
  }
  if (tg.tagName === 'SELECT' || (tg.tagName === 'INPUT' && tg.type !== 'range' && tg.type !== 'checkbox' && tg.type !== 'color')) return;
  if (VE.open) { veKey(e); return; }
  if (performance.now() < quietKeys && !chord && e.key !== 'Escape') { quietKeys = performance.now() + 1500; e.preventDefault(); return; }
  if (chord) {
    const onCues = ED.open && document.querySelector('#edTabs button.on') && document.querySelector('#edTabs button.on').dataset.tab === 'cue', kk = e.key.toLowerCase();
    if (onCues && e.repeat && !e.shiftKey && ['c', 'v', 'd', 'a'].includes(kk)) { e.preventDefault(); return; }
    if (onCues && !e.shiftKey && !String(window.getSelection()) && $('helpPanel').classList.contains('hidden') && (kk === 'c' || kk === 'v' || kk === 'd' || kk === 'a')) { e.preventDefault(); if (kk === 'c') cueCopy(); else if (kk === 'v') cuePaste(); else if (kk === 'd') cueDup(); else cueSelectAll(); return; }
    if (ED.open && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) edRedo(); else edUndo(); }
    else if (ED.open && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); edRedo(); }
    return;
  }
  if (e.altKey && !bracket) return;
  const k = e.key;
  if (e.repeat && k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== '[' && k !== ']') return;   // holding a key must not toggle play, skip songs or add taps over and over
  if (tg.type === 'range' && (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') && !(ED.open && tg.id === 'seek')) return;   // a focused slider keeps its own arrow keys (in the editor the seek bar steps like everywhere else)
  if (ED.open && /^[0-9]$/.test(k)) { const i = (+k + 9) % 10; if (PAT_KEYS[i]) { ED.pat = PAT_KEYS[i]; buildPalette(); } return; }
  if (k === 'Enter') { if (ED.open && ED.rec) e.preventDefault(); edTap(); return; }
  if (ED.open && ED.cue && (k === 'Delete' || k === 'Backspace') && document.querySelector('#edTabs button.on') && document.querySelector('#edTabs button.on').dataset.tab === 'cue') { e.preventDefault(); cueDelete(); return; }
  if (k === '/') { const sp = !$('setPanel').classList.contains('hidden'), lp = !$('libPanel').classList.contains('hidden'); if (sp || lp) { e.preventDefault(); (sp ? $('setQ') : $('libQ')).focus(); return; } }   // jump to the Find box of the window that is open
  if (k === '?' || k === 'F1') { e.preventDefault(); $('bHelp').click(); return; }
  if (k === 'e' || k === 'E') { edToggle(); return; }
  if (k === 'b' || k === 'B') { $('bVE').click(); return; }
  if (k === ' ') { e.preventDefault(); togglePlay(); }
  else if ((k === 'ArrowRight' || k === 'ArrowLeft') && ED.open && A.buf && B.length > 1) { e.preventDefault(); edStep(k === 'ArrowRight' ? 1 : -1, e.shiftKey); }
  else if (k === 'ArrowRight') { if (A.buf) { A.seek(A.raw() + 5); V.reset(); } }
  else if (k === 'ArrowLeft') { if (A.buf) { A.seek(A.raw() - 5); V.reset(); } }
  else if (k === 'n' || k === 'N') onSongEnd();
  else if (k === 'p' || k === 'P') prevSong();
  else if (k === 'v' || k === 'V') V.skip();
  else if (k === 'f' || k === 'F') toggleFull();
  else if (k === 'h' || k === 'H') document.body.classList.toggle('nohud');
  else if (k === 'l' || k === 'L') toggle('libPanel');
  else if (k === 's' || k === 'S') toggle('setPanel');
  else if (k === 't' || k === 'T') act.tap();
  else if (k === '[') act.shift(-0.01);
  else if (k === ']') act.shift(0.01);
  else if (k === 'd' || k === 'D') act.rotate();
  else if (k === 'Escape') { if (!$('helpPanel').classList.contains('hidden')) { $('helpPanel').classList.add('hidden'); return; } if (!$('cdPanel').classList.contains('hidden')) { $('cdPanel').classList.add('hidden'); return; } if (!$('expPanel').classList.contains('hidden') && !EXP.busy && !EXP.batch) { $('expPanel').classList.add('hidden'); return; } if (ED.open) edToggle(false); $('libPanel').classList.add('hidden'); $('setPanel').classList.add('hidden'); $('cdPanel').classList.add('hidden'); document.body.classList.remove('nohud'); }
});
// auto-hide the interface while playing
let hideT = 0, busyT = 0;   // busyT: when it was last touched, or last had a reason to stay
function wake() {
  document.body.classList.remove('nohud'); clearTimeout(hideT); busyT = performance.now();
  hideT = setTimeout(hideCheck, 3500);
}
function hideCheck() {   // hides after 3.5 s of playing with no window open; until then it keeps looking
  const now = performance.now(), free = A.playing && !ED.open && !VE.open && !TOUR.steps && ['libPanel', 'setPanel', 'cdPanel', 'helpPanel', 'expPanel'].every((p) => $(p).classList.contains('hidden'));
  if (!free) busyT = now;
  if (free && now - busyT >= 3400) document.body.classList.add('nohud'); else hideT = setTimeout(hideCheck, free ? Math.max(50, 3500 - (now - busyT)) : 500);
}
window.addEventListener('mousemove', wake); window.addEventListener('mousedown', wake); wake();
// drag & drop files
let dragN = 0;
const hasFiles = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');   // (dragging a song or a cue around is not a file drop)
window.addEventListener('dragenter', (e) => { e.preventDefault(); if (!hasFiles(e) || expLocked()) return; dragN++; $('dropOv').style.display = 'flex'; });
window.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('dropOv').style.display = 'none'; } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault(); dragN = 0; $('dropOv').style.display = 'none';
  if (expLocked()) return;
  const files = Array.from(e.dataTransfer.files || []), items = Array.from(e.dataTransfer.items || []).filter((i) => i.kind === 'file');
  if (HAS_FSA && items.length && items.every((i) => typeof i.getAsFileSystemHandle === 'function')) {   // handles must be asked for inside the event; they let the drop be remembered (and a dropped folder be read)
    const ps = items.map((i) => i.getAsFileSystemHandle().catch(() => null));
    Promise.all(ps).then((hs) => { hs = hs.filter(Boolean); if (hs.length) openHandles(hs, 'mixed'); else addFiles(files, null, false, false, 'mixed'); });
  } else {
    const ents = items.map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));
    if (ents.length && ents.every(Boolean) && ents.some((en) => en.isDirectory)) {   // read the dropped folders (their file lists are not in dataTransfer.files)
      (async () => { const out = []; setMsg('Reading dropped folder…'); for (const en of ents) { try { await entryFiles(en, out); } catch (err) {} } setMsg(''); addFiles(out, null, false, false, 'mixed'); })();
    } else addFiles(files, null, false, false, 'mixed');
  }
});

function makePeaks(b) {
  const block = 256, nb = Math.ceil(b.length / block), mn = new Float32Array(nb), mx = new Float32Array(nb);
  const chs = []; for (let c = 0; c < b.numberOfChannels; c++) chs.push(b.getChannelData(c));
  for (let i = 0; i < nb; i++) {
    let lo = 0, hi = 0; const a = i * block, e = Math.min(b.length, a + block);
    for (const d of chs) for (let j = a; j < e; j++) { const v = d[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
    mn[i] = lo; mx[i] = hi;
  }
  return { mn, mx, block, sr: b.sampleRate };
}
function drawWave(g2, pk, ta, pps, W, y0, y1, dur) {
  if (!pk) return;
  const { mn, mx, block, sr } = pk, mid = (y0 + y1) / 2, hh = (y1 - y0) / 2 - 3;
  g2.fillStyle = '#5f7fb8';
  for (let px = 0; px < W; px++) {
    const t0 = ta + px / pps; if (t0 < 0 || t0 > dur) continue;
    const a = Math.floor((t0 * sr) / block), b = Math.max(a + 1, Math.ceil(((t0 + 1 / pps) * sr) / block));
    let lo = 0, hi = 0; const step = Math.max(1, Math.floor((b - a) / 48));
    for (let i = a; i < b && i < mn.length; i += step) { if (mn[i] < lo) lo = mn[i]; if (mx[i] > hi) hi = mx[i]; }
    g2.fillRect(px, mid - hi * hh, 1, Math.max(1, (hi - lo) * hh));
  }
}

