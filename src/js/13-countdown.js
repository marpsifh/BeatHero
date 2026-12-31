/* ============================================================ countdown */
const CDF = { on: false, target: null, len: 10, step: 1, mode: 'count', msg: '', msgDur: 4, msgB: 4, zero: true };   // msgB: the message lasts this many beats (0 = msgDur seconds); a saved default without it keeps seconds
const ZERO_HOLD = 0.9;
const CD = { num: $('cdNum'), msg: $('cdMsg'), demoUntil: 0, demoStart: 0, key: '', panel: false, lv: 0, msgCx: 0, my: 0, msgKey: '' };
const CD_FONTS = { sans: ['system-ui,"Segoe UI",Roboto,sans-serif', 800], impact: ['Impact,"Arial Black",sans-serif', 400], mono: ['"Cascadia Mono",Consolas,"Courier New",monospace', 800], serif: ['Georgia,"Times New Roman",serif', 800], script: ['"Segoe Script","Brush Script MT",cursive', 700] };
// Defaults every song without its own countdown settings starts from: the properties (CD_PROP_KEYS) and the style (CD_STYLE_KEYS).
// A song's own copy lives in its map: M.countdown (properties) and M.countdown.style (only once that song's style was edited).
const CD_PROP_KEYS = ['len', 'step', 'mode', 'msg', 'msgDur', 'msgB', 'zero'];
let CDT = (() => {
  // (msgB -1 below: a default saved before message lengths had beats; new countdowns turn it into beats, see cdBase)
  try { const t = JSON.parse(localStorage.getItem('beatviewer.cddef')); if (t && t.style) { const full = {}; for (const k of CD_STYLE_KEYS) full[k] = DEF[k]; return { style: { ...full, ...cleanStyle(t.style) }, props: { ...cleanProps(t.props), ...(t.props && t.props.msgB >= 0 ? {} : { msgB: -1 }) } }; } } catch (e) {}
  const style = {}; for (const k of CD_STYLE_KEYS) style[k] = S[k];   // first run of this version: the styles you had become the default
  return { style, props: { len: CDF.len, step: CDF.step, mode: CDF.mode, msg: CDF.msg, msgDur: CDF.msgDur, msgB: CDF.msgB, zero: CDF.zero } };
})();
const saveCdt = () => { try { localStorage.setItem('beatviewer.cddef', JSON.stringify(CDT)); } catch (e) {} };
saveCdt(); Object.assign(S, CDT.style);
const cdBase = () => { const c = Object.assign({}, CDF, CDT.props); if (c.msgB < 0) c.msgB = S.cueUnit === 'secs' ? 0 : Math.max(0.25, Math.round((c.msgDur / (B.length > 1 ? medianInterval() : 0.5)) * 4) / 4); return c; };   // the old default's seconds, as beats at this song's tempo
const cdCfg = (create) => { if (!M) return null; if (!M.countdown && create) M.countdown = cdBase(); return M.countdown || null; };
const pick = (o, keys) => { const r = {}; for (const k of keys) r[k] = o[k]; return r; };
function cdApplyStyle(st) {   // make `st` the live style and show it in the style panel
  Object.assign(S, st);
  document.querySelectorAll('[data-k]').forEach((el) => { const k = el.dataset.k; if (CD_STYLE_KEYS.includes(k)) { if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k]; } });
  applySettings(); CD.key = '';   // applySettings also refreshes the number readouts next to the sliders
}
function cdLoadStyle() {   // style in force for the current song: its own if it has one, else the default
  const c = M && M.countdown;
  cdApplyStyle(c && c.style ? { ...CDT.style, ...c.style } : CDT.style);
  cdStatus();
}
function cdStyleEdited() {   // a style control was changed: it belongs to the song on screen, or to the default when no song is loaded
  if (M) undoBurst('cdstyle');   // one undo step per burst of changes (a slider drag fires many)
  const st = pick(S, CD_STYLE_KEYS), c = cdCfg(true);
  if (c) { c.style = st; persistMap(); } else { CDT.style = st; saveCdt(); }
  cdStatus();
}
function cdStatus() {
  const own = !!(M && M.countdown && M.countdown.style);
  const t = !M ? 'No song loaded: you are editing the default style.' : own ? 'Style: this song has its own.' : 'Style: this song uses the default.';
  $('cdStyleSrc').textContent = t;
  cdDefBtns();
}
function cdDefBtns() {   // the default buttons only do something while this song differs from the default
  const c = M && M.countdown, same = !!M && (!c || (!c.style && stable(pick(c, CD_PROP_KEYS)) === stable(pick(cdBase(), CD_PROP_KEYS))));
  for (const id of ['cdMkDef', 'cdUseDef', 'cdMkDef2', 'cdUseDef2']) { const b = $(id); if (!b.dataset.tip0) b.dataset.tip0 = b.title; b.disabled = !M || same; b.title = M && same ? 'This song already follows the default countdown' : b.dataset.tip0; }
}
function cdMakeDefault() {   // the current song's countdown properties and style become what other songs start with
  const c = cdCfg(false); if (!c) { setMsg('Set up this song\'s countdown first'); setTimeout(() => setMsg(''), 1500); return; }
  pushUndo(); CDT = { props: pick(c, CD_PROP_KEYS), style: pick(S, CD_STYLE_KEYS) }; saveCdt();
  delete c.style; persistMap(); cdLoadStyle(); cdSync();   // this song now simply follows the default
  setMsg('Saved as the default for songs without their own countdown'); setTimeout(() => setMsg(''), 2200);
}
function cdUseDefault() {   // this song goes back to the default properties and style (its beat and on/off stay)
  const c = cdCfg(false); if (!c) return;
  pushUndo(); Object.assign(c, pick(cdBase(), CD_PROP_KEYS)); delete c.style; persistMap(); cdLoadStyle(); cdSync();
}
const cdSame = () => S.cdMsgSame === 'same';
const cdMsgDelay = (c) => (cdSame() && c.zero !== false ? ZERO_HOLD : 0);   // in the same spot, the message waits for the 0 to fade
function cdMsgSecs(c, tT, bt, idxAt) {   // how long the message stays, in seconds: a length in beats follows the tempo, counted from when the message appears
  if (!(c.msgB > 0)) return c.msgDur;
  const s0 = tT + cdMsgDelay(c);
  return Math.max(0.1, bt(idxAt(s0) + c.msgB) - s0);
}
const cdStepBeats = (c) => (c.step === 'bar' ? (M ? M.bar : 4) : +c.step || 1);
function cdTargetIdx(c) {   // beat position of the 0: a beat, or a point between beats (a time very near a beat counts as that beat)
  if (!c || c.target == null || !B.length) return -1;
  return beatPos(c.target, 0.1);
}
function cdTargetTime() { const c = cdCfg(false); if (!c || !c.on) return -1; const i = cdTargetIdx(c); return i >= 0 ? BT(i) : -1; }
function cdBeatFns() {   // beat index -> time, also outside the song's beat list (extrapolated), and time -> index
  const n = B.length, iv0 = n > 1 ? B[1] - B[0] : 0.5, ivL = n > 1 ? B[n - 1] - B[n - 2] : 0.5;
  return {
    bt: BT,
    idxAt: (t) => { const i = lowerBound(B, t + 1e-9) - 1; return i < 0 ? (t - B[0]) / iv0 : i >= n - 1 ? n - 1 + (t - B[n - 1]) / ivL : i + (t - B[i]) / (B[i + 1] - B[i]); },   // fractional
  };
}
const cdFmt = (r) => (r >= 60 ? Math.floor(r / 60) + ':' + String(Math.floor(r % 60)).padStart(2, '0') : Math.max(0, r).toFixed(1));
// pure state: what should be on screen at time `now`, for a countdown landing on beat `ti`.
// modes: count = one number per step of beats | secs = whole seconds, independent of the beats | time = running timer
function cdCore(now, ti, st, c, bt, idxAt) {
  const o = { num: '', np: 0, nk: '', msg: '', mq: 0, md: 0, prog: 0, pstep: 0 }, tT = bt(ti);   // prog: 0 at the first number -> 1 at 0
  if (now < tT) {
    if (c.mode === 'time') {
      if (now >= tT - c.len) { const rem = tT - now; o.num = cdFmt(rem); o.np = 1 - (rem % 1); o.nk = 'n'; o.prog = o.pstep = 1 - rem / c.len; }
    } else if (c.mode === 'secs') {
      const rem = tT - now;
      if (rem <= c.len) { const n = Math.ceil(rem); o.num = String(n); o.np = clamp(n - rem, 0, 0.999); o.nk = 'n'; o.prog = 1 - rem / c.len; o.pstep = (c.len - n) / Math.max(1, c.len - 1); }
    } else {
      const n = Math.ceil((ti - idxAt(now)) / st);
      if (n >= 1 && n <= c.len) {
        const a = bt(ti - n * st), b = bt(ti - (n - 1) * st), a0 = bt(ti - c.len * st);
        o.num = String(n); o.np = clamp((now - a) / (b - a), 0, 0.999); o.nk = 'n';
        o.prog = clamp((now - a0) / (tT - a0), 0, 1); o.pstep = (c.len - n) / Math.max(1, c.len - 1);
      }
    }
  } else {
    const q = now - tT;
    if (c.zero && q < ZERO_HOLD) { o.num = '0'; o.np = q / ZERO_HOLD; o.nk = 'z'; o.prog = o.pstep = 1; }
    const mq = q - cdMsgDelay(c);
    const md = cdMsgSecs(c, tT, bt, idxAt);
    if (c.msg && md > 0 && mq >= 0 && mq < md) { o.msg = c.msg; o.mq = mq; o.md = md; }
  }
  return o;
}
const cdStartTime = (c, ti, f) => (c.mode === 'count' ? f.bt(ti - c.len * cdStepBeats(c)) : f.bt(ti) - c.len);
const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const hexRGB = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
function cdNumColor(o) {   // number color, blended from the start color to the end color as the count progresses
  if (S.cdGrad === 'off' || !o.num) return S.cdColor;
  const p = clamp(S.cdGrad === 'steps' ? o.pstep : o.prog, 0, 1);
  let a = hexRGB(S.cdColor), z = hexRGB(S.cdColor2), q = p;
  if (S.cdMid) { const m = hexRGB(S.cdColorMid); if (p < 0.5) { z = m; q = p * 2; } else { a = m; q = (p - 0.5) * 2; } }
  return 'rgb(' + a.map((v, i) => Math.round(v + (z[i] - v) * q)).join(',') + ')';
}
const cdGlow = (c) => '0 0 .12em ' + c + ',0 0 .35em ' + c + ',0 0 .7em ' + c;
function msgAnim(q, d) {   // fade/zoom/slide for a message that has been up for q of its d seconds
  const fo = Math.min(0.6, d * 0.3), k = easeOut(q / 0.35);
  return {
    sc: S.cdMsgAnim === 'zoom' ? 0.6 + 0.4 * k : 1, dy: S.cdMsgAnim === 'slide' ? (1 - k) * 0.9 : 0,   // the same animation as numbers (scale, em shift) for the video export
    mo: clamp(Math.min(q / 0.2, (d - q) / fo), 0, 1),
    ms: S.cdMsgAnim === 'zoom' ? 'translate(-50%,-50%) scale(' + (0.6 + 0.4 * k).toFixed(3) + ')'
      : S.cdMsgAnim === 'slide' ? 'translate(-50%,calc(-50% + ' + ((1 - k) * 0.9).toFixed(3) + 'em))' : 'translate(-50%,-50%)',
  };
}
function cdRender(o, c) {
  let nt = '', ns = '', no = 1;
  if (o.num) {
    const p = o.np; let sc = 1;
    if (o.nk === 'z') { sc = 1.6 - 0.6 * easeOut(p / 0.25); no = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4; }
    else if (S.cdAnim === 'pop') sc = 1.5 - 0.5 * easeOut(p / 0.3);
    else if (S.cdAnim === 'shrink') { sc = 1.4 - 0.6 * p; no = p > 0.8 ? 1 - ((p - 0.8) / 0.2) * 0.7 : 1; }
    else if (S.cdAnim === 'fade') no = 1 - 0.85 * p;
    nt = o.num; ns = 'translate(-50%,-50%) scale(' + sc.toFixed(3) + ')';
  }
  const col = cdNumColor(o);
  let mt = '', ms = '', mo = 1;
  if (o.msg) {
    const a = msgAnim(o.mq, o.md || c.msgDur); mt = o.msg; ms = a.ms; mo = a.mo;
  }
  const key = nt + '|' + ns + '|' + no.toFixed(2) + '|' + col + '|' + mt + '|' + ms + '|' + mo.toFixed(2) + '|' + CD.lv;
  if (key === CD.key) return; CD.key = key;
  CD.num.style.display = nt ? 'block' : 'none'; CD.num.textContent = nt; CD.num.style.transform = ns; CD.num.style.opacity = no; CD.num.style.color = col;
  if (nt && S.cdFxKind === 'glow' && S.cdGrad !== 'off') CD.num.style.textShadow = cdGlow(col);
  CD.msg.style.display = mt ? 'block' : 'none'; CD.msg.textContent = mt; CD.msg.style.transform = ms; CD.msg.style.opacity = mo;
  if (mt) {   // keep the message on screen: it is centred on its anchor unless that would push it past an edge
    const mk = mt + '|' + CD.lv;
    if (CD.msgKey !== mk) { CD.msgKey = mk; const w = CD.msg.offsetWidth, W = innerWidth; CD.msg.style.left = clamp(CD.msgCx, w / 2 + 12, Math.max(w / 2 + 12, W - w / 2 - 12)) + 'px'; }
  }
}
function cdStateAt(now) {   // what the countdowns show at song time `now`: {o, c}, or null when none is on
  const list = [];   // every countdown that could be on screen: the song's own, plus its countdown cues
  if (M && B.length > 1) {
    const c = cdCfg(false);
    if (c && c.on) { const ti = cdTargetIdx(c); if (ti >= 0) list.push({ c, ti, st: cdStepBeats(c) }); }
    for (const q of M.cues || []) if (q.type === 'countdown') { const c2 = cueCountCfg(q); list.push({ c: c2, ti: beatPos(q.t, 0.1), st: cdStepBeats(c2) }); }
  }
  if (!list.length) return null;
  const f = cdBeatFns();
  let nu = null, ms = null;
  for (const it of list) { const o = cdCore(now, it.ti, it.st, it.c, f.bt, f.idxAt); if (!nu && o.num) nu = o; if (!ms && o.msg) ms = { o, c: it.c }; }
  const o = nu ? { ...nu } : { num: '', np: 0, nk: '', prog: 0, pstep: 0, msg: '', mq: 0, md: 0 };
  if (ms) { o.msg = ms.o.msg; o.mq = ms.o.mq; o.md = ms.o.md; }
  return { o, c: ms ? ms.c : list[0].c };
}
function cdUpdate(now) {
  const nowMs = performance.now();
  if (CD.demoUntil > nowMs || (CD.panel && S.cdDemoAuto && !A.playing)) {   // look preview: a 3-2-1-0 loop on a fake 1 beat/s grid
    const c0 = cdCfg(false) || cdBase(), c = Object.assign({}, c0, { len: 3, step: 1, msg: c0.msg || 'Your message', zero: c0.zero !== false });
    c.msgDur = Math.min(c0.msgDur || 4, 3.6 - cdMsgDelay(c)); if (c0.msgB > 0) { c.msgDur = Math.min(c0.msgB, 3.6 - cdMsgDelay(c)); c.msgB = 0; }   // the preview runs on a 1 beat per second grid, so a length in beats is that many seconds
    cdRender(cdCore(((nowMs - CD.demoStart) / 1000) % 7, 3, 1, c, (i) => i, Math.floor), c); return;
  }
  const st = cdStateAt(now);
  if (!st) { if (CD.key !== '') { CD.key = ''; CD.num.style.display = CD.msg.style.display = 'none'; } return; }
  cdRender(st.o, st.c);
}
function cdPos(W, H, barH) {   // where the number and the message sit, in px, for a W x H picture with a bar barH px high
  const numPx = (S.cdSize * H) / 100, msgPx = (S.cdMsgSize * H) / 100;
  let cx = W / 2, ny, my;
  if (S.cdPos === 'marker') {
    const mp = bbMarkerPt(W, H, barH), markerTop = mp.y - mp.r - 10;   // top of the hit marker's ring
    cx = S.barLayout === 'strip' ? mp.x : clamp(mp.x, numPx * 0.6, Math.max(numPx * 0.6, W - numPx * 0.6)); ny = markerTop - 0.55 * numPx; my = Math.max(msgPx * 0.6, ny - 0.58 * numPx - 0.5 * msgPx);
  } else { ny = (S.cdY * H) / 100; my = Math.min(H * 0.9, ny + 0.58 * numPx + 0.5 * msgPx); }
  if (cdSame()) my = ny;
  return { cx, ny, my, numPx, msgPx };
}
function cdLayout() {
  const p = cdPos(innerWidth, innerHeight, bbH());
  CD.num.style.left = p.cx + 'px'; CD.num.style.top = p.ny + 'px'; CD.msg.style.top = p.my + 'px'; CD.msgCx = p.cx; CD.my = p.my; CD.lv++;
}
function applyCdStyle() {
  const r = document.documentElement.style, f = CD_FONTS[S.cdFont] || CD_FONTS.sans;
  r.setProperty('--cdFont', f[0]); r.setProperty('--cdW', f[1]); r.setProperty('--cdSz', S.cdSize); r.setProperty('--cdMsgSz', S.cdMsgSize);
  r.setProperty('--cdColor', S.cdColor); r.setProperty('--cdMsgColor', S.cdMsgColor);
  const col = S.cdFxColor;
  const fx = S.cdFxKind === 'glow' ? { s: cdGlow(col), st: '0' }
    : S.cdFxKind === 'shadow' ? { s: '0 .06em .12em rgba(0,0,0,.85),0 0 .5em rgba(0,0,0,.5)', st: '0' }
    : S.cdFxKind === 'outline' ? { s: 'none', st: '.07em ' + col } : { s: 'none', st: '0' };
  for (const el of [CD.num, CD.msg]) { el.style.textShadow = fx.s; el.style.webkitTextStroke = fx.st; el.style.paintOrder = 'stroke fill'; }
  applyDeps();
  cdLayout(); cdSyncFull();
}
function cdSyncFull() {   // while the style panel is open, optionally hide the editor and interface so the whole video is visible
  const open = !$('cdPanel').classList.contains('hidden');
  document.body.classList.toggle('cdfull', open && !!S.cdHideEd);
  if (open && !CD.panel) CD.demoStart = performance.now();
  CD.panel = open;
}
new MutationObserver(cdSyncFull).observe($('cdPanel'), { attributes: true, attributeFilter: ['class'] });
window.addEventListener('resize', cdLayout);
function cdTab(name) {
  document.querySelectorAll('#cdPanel .cpane').forEach((p) => { p.style.display = p.dataset.cpane === name ? '' : 'none'; });
  document.querySelectorAll('#cdTabs button').forEach((b) => b.classList.toggle('on', b.dataset.ctab === name));
  try { localStorage.setItem('beatviewer.cdtab', name); } catch (e) {}
}
document.querySelectorAll('#cdTabs button').forEach((b) => (b.onclick = () => cdTab(b.dataset.ctab)));
{ let t0 = null; try { t0 = localStorage.getItem('beatviewer.cdtab'); } catch (e) {} cdTab(document.querySelector('#cdTabs [data-ctab="' + t0 + '"]') ? t0 : 'num'); }
/* the panel can be dragged by its title, so it never has to sit on top of the number being styled; a double click puts it back */
{ const P = $('cdPanel'), H = P.querySelector('h2'); let d = null;
  const keep = () => { if (!P.style.left) return; const r = P.getBoundingClientRect(); P.style.left = clamp(r.left, 0, Math.max(0, innerWidth - 120)) + 'px'; P.style.top = clamp(r.top, 0, Math.max(0, innerHeight - 40)) + 'px'; };
  H.style.cursor = 'move'; H.style.touchAction = 'none';
  H.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || e.button) return; const r = P.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top }; H.setPointerCapture(e.pointerId); e.preventDefault(); });
  H.addEventListener('pointermove', (e) => { if (!d) return; P.style.right = 'auto'; P.style.left = clamp(e.clientX - d.dx, 0, Math.max(0, innerWidth - 120)) + 'px'; P.style.top = clamp(e.clientY - d.dy, 0, Math.max(0, innerHeight - 40)) + 'px'; });
  H.addEventListener('pointerup', () => { d = null; });
  H.addEventListener('dblclick', (e) => { if (e.target.closest('button')) return; P.style.left = P.style.top = P.style.right = ''; });
  window.addEventListener('resize', keep); }
$('cdMin').onclick = () => { const m = $('cdPanel').classList.toggle('min'); $('cdMin').textContent = m ? 'Expand' : 'Collapse'; };
function cdDemo() { const t = performance.now(); if (CD.demoUntil < t) CD.demoStart = t; CD.demoUntil = t + 9000; }
// ---- panel
const fmtT1 = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
function cdSync(force) {
  const ids = ['cdOn', 'cdBar', 'cdBeat', 'cdHere', 'cdLen', 'cdStep', 'cdMode', 'cdZero', 'cdText', 'cdDur', 'cdDurU', 'cdPrev', 'cdMkDef', 'cdUseDef'];
  for (const id of ids) $(id).disabled = !M;
  cdDefBtns();
  if (!M || B.length < 2) { $('cdInfo').textContent = ''; return; }
  const c = cdCfg(false) || cdBase(), put = (id, v) => { if (force || document.activeElement !== $(id)) $(id).value = v; };
  $('cdOn').checked = !!c.on; $('cdZero').checked = c.zero !== false;
  put('cdLen', c.len); put('cdStep', c.step); put('cdMode', c.mode); put('cdText', c.msg); put('cdDur', c.msgB > 0 ? c.msgB : c.msgDur); put('cdDurU', c.msgB > 0 ? 'b' : 's');
  $('cdUnit').textContent = c.mode === 'count' ? 'numbers' : 'seconds';
  $('cdStep').style.display = c.mode === 'count' ? '' : 'none';
  const ti = cdTargetIdx(c);
  $('cdBeat').max = M.bar;
  if (ti >= 0) {
    const fl = Math.floor(ti + 1e-6), rel = fl - M.down, bar = Math.floor(rel / M.bar) + 1, beat = mod(rel, M.bar) + 1;
    put('cdBar', bar); put('cdBeat', beat);
    $('cdInfo').textContent = 'lands at ' + fmtT1(BT(ti)) + (ti - fl > 1e-6 ? ' (between beats)' : '') + ' · starts ' + fmtT1(Math.max(0, cdStartTime(c, ti, cdBeatFns()))) + (c.on ? '' : ' · off') + (c.style ? ' · own style' : '');
  } else { put('cdBar', ''); put('cdBeat', ''); $('cdInfo').textContent = 'pick a beat: type a bar and beat, or click the countdown lane'; }
}
function cdSave() { persistMap(); cdSync(); }
function cdPlace(t) {   // lane click / drag: put the 0 at the (snapped) time and switch the countdown on
  const c = cdCfg(true); if (!c || !B.length) return;
  c.target = Math.max(0, snapTime(t)); c.on = true; cdSync();   // follows the Snap setting: a beat, or a fraction of one
}
function cdDefaultTarget(c) {   // first bar start that leaves room for the whole count after the playhead
  const now = A.now(), need = c.mode === 'count' ? c.len * cdStepBeats(c) : Math.ceil(c.len / (60 / (M.bpm || 120)));
  let i0 = Math.max(0, lowerBound(B, now)) + need;
  for (let i = i0; i < B.length; i++) if (mod(i - M.down, M.bar) === 0) return B[i];
  return B[Math.min(B.length - 1, i0)];
}
function cdNearest(t) { const j = lowerBound(B, t); return j > 0 && (j >= B.length || t - B[j - 1] < B[j] - t) ? j - 1 : Math.min(j, B.length - 1); }
const cdEdit = (fn) => { if (!M || !B.length) return; pushUndo(); fn(cdCfg(true)); cdSave(); };   // every change is one undo step
$('cdOn').onchange = (e) => cdEdit((c) => { c.on = e.target.checked; if (c.on && c.target == null) c.target = cdDefaultTarget(c); });
$('cdZero').onchange = (e) => cdEdit((c) => { c.zero = e.target.checked; });
$('cdHere').onclick = () => cdEdit((c) => { c.target = B[cdNearest(A.now())]; });
$('cdBar').onchange = $('cdBeat').onchange = () => {
  const c = cdCfg(false), fresh = !c || c.target == null, noBar = $('cdBar').value.trim() === '';   // fresh: no place chosen yet, so both boxes start empty (a bar alone means its beat 1)
  if (noBar && fresh) return;
  if (noBar || (!fresh && $('cdBeat').value.trim() === '')) { cdSync(true); return; }
  cdBarBeat();
};
const cdBarBeat = () => cdEdit((c) => {
  const bar = Math.round(+$('cdBar').value), beat = clamp(Math.round(+$('cdBeat').value) || 1, 1, M.bar);
  if (Number.isFinite(bar)) c.target = B[clamp(M.down + (bar - 1) * M.bar + (beat - 1), 0, B.length - 1)];
});
$('cdLen').onchange = (e) => cdEdit((c) => { c.len = clamp(Math.round(+e.target.value) || 1, 1, 99); });
$('cdStep').onchange = (e) => cdEdit((c) => { c.step = e.target.value === 'bar' ? 'bar' : +e.target.value; });
$('cdMode').onchange = (e) => cdEdit((c) => { c.mode = e.target.value === 'secs' ? 'secs' : e.target.value === 'time' ? 'time' : 'count'; });
$('cdDur').onchange = (e) => cdEdit((c) => { if (c.msgB > 0) c.msgB = clamp(+e.target.value || 4, 0.25, 512); else c.msgDur = clamp(+e.target.value || 4, 0.5, 120); });
$('cdDurU').onchange = (e) => cdEdit((c) => {   // switching the unit keeps the length (to the nearest quarter beat / tenth of a second)
  const ti = cdTargetIdx(c), f = cdBeatFns();
  if (e.target.value === 'b') { if (!(c.msgB > 0)) { const s0 = ti >= 0 ? BT(ti) + cdMsgDelay(c) : 0, n = ti >= 0 ? f.idxAt(s0 + c.msgDur) - f.idxAt(s0) : c.msgDur / medianInterval(); c.msgB = clamp(Math.round(n * 4) / 4, 0.25, 512); } }
  else if (c.msgB > 0) { c.msgDur = clamp(Math.round(cdMsgSecs(c, ti >= 0 ? BT(ti) : 0, BT, f.idxAt) * 10) / 10, 0.5, 120); c.msgB = 0; }
});
let cdTxtSnap = null;
$('cdText').onfocus = () => { cdTxtSnap = M ? snapOf() : null; };
$('cdText').oninput = (e) => { const c = cdCfg(true); if (c) { c.msg = e.target.value.slice(0, 120); persistMap(); cdDefBtns(); } };
$('cdText').onchange = () => { if (cdTxtSnap && cdTxtSnap !== snapOf()) pushUndo(cdTxtSnap); cdTxtSnap = M && document.activeElement === $('cdText') ? snapOf() : null; };   // (Enter leaves the box focused: what is typed next is another step)
$('cdMkDef').onclick = $('cdMkDef2').onclick = cdMakeDefault;
$('cdUseDef').onclick = $('cdUseDef2').onclick = cdUseDefault;
$('cdLook').onclick = () => { if (CD.demoUntil > performance.now()) CD.demoUntil = 0; else cdDemo(); };
$('cdPrev').onclick = () => {
  if (!M || !B.length) return;
  let c = cdCfg(false);
  if (!c || c.target == null || !c.on) { pushUndo(); c = cdCfg(true); if (c.target == null) c.target = cdDefaultTarget(c); c.on = true; persistMap(); cdSync(); }
  CD.demoUntil = 0;
  const t0 = cdStartTime(c, cdTargetIdx(c), cdBeatFns()) - 1.2;
  A.seek(Math.max(0, t0)); V.reset(); if (!A.playing) togglePlay();
};

