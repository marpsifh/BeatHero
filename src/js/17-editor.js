/* ============================================================ beat-map editor */
let CH = 444; const LN = { ruler: [0, 22], wave: [22, 104], pat: [104, 136], hit: [136, 186], beat: [186, 226], cut: [226, 252], clip: [252, 278], grp: [278, 304], look: [304, 330], spd: [330, 356], trp: [356, 382], cd: [382, 410], cue: [410, 444] };
const LOOKS = {   // color looks painted over bars: a CSS filter and/or a transform for the video
  gray:   { name: 'Black & white', col: '#6b7280', f: 'grayscale(1)' },
  noir:   { name: 'Noir',          col: '#3f3f46', f: 'grayscale(1) contrast(1.7) brightness(.9)' },
  sepia:  { name: 'Sepia',         col: '#a16207', f: 'sepia(.9) saturate(1.2)' },
  vivid:  { name: 'Vivid',         col: '#db2777', f: 'saturate(1.9) contrast(1.15)' },
  dark:   { name: 'Dark mood',     col: '#1e3a8a', f: 'brightness(.55) contrast(1.25)' },
  hue:    { name: 'Hue shift',     col: '#7c3aed', f: 'hue-rotate(110deg) saturate(1.3)' },
  invert: { name: 'Invert',        col: '#0e7490', f: 'invert(1)' },
  mirror: { name: 'Mirror',        col: '#15803d', f: 'none', t: 'scaleX(-1)' },
  zoom:   { name: 'Zoom in',       col: '#b45309', f: 'none', t: 'scale(1.2)' },
};
const LOOK_KEYS = Object.keys(LOOKS), TRANS_KEYS = ['none', 'fade', 'zoom', 'slide', 'blur', 'flash', 'glitch', 'random'];
const cleanLooks = (a) => cleanLane(a, 'look', (v) => (LOOK_KEYS.includes(v) ? v : null));
const cleanTrp = (a) => cleanLane(a, 'kind', (v) => (TRANS_KEYS.includes(v) ? v : null));
const TRANS_COL = { none: '#555b66', fade: '#3b82a6', zoom: '#b45309', slide: '#0f766e', blur: '#6d5bd0', flash: '#a3a33a', glitch: '#be185d', random: '#7c3aed' };
const TRANS_NAMES = { none: 'None (hard cut)', fade: 'Fade', zoom: 'Zoom out', slide: 'Slide', blur: 'Blur dissolve', flash: 'Flash', glitch: 'Glitch', random: 'Random each cut' };
{
  const sl = $('edLook'); for (const k of LOOK_KEYS) { const o = document.createElement('option'); o.value = k; o.textContent = LOOKS[k].name; sl.appendChild(o); }
  { const sp = $('edTrP'); for (const k of TRANS_KEYS) { const o = document.createElement('option'); o.value = k; o.textContent = TRANS_NAMES[k]; sp.appendChild(o); } sp.value = 'fade'; }
  const st = $('edTrans'); const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'Settings default'; st.appendChild(o0);
  for (const k of TRANS_KEYS) { const o = document.createElement('option'); o.value = k; o.textContent = TRANS_NAMES[k]; st.appendChild(o); }
}
$('edTrans').onchange = (e) => { if (M) secEdit(() => { if (e.target.value) M.trans = e.target.value; else delete M.trans; }); };
function styleSync() {
  if (!M) return;
  const t = $('edTrans'); if (document.activeElement !== t) t.value = M.trans || '';
  if (document.activeElement !== $('edBg')) bgFill($('edBg'), M.bg || '', bgOptions([['', 'Settings default']]), bgLabel);
  if (document.activeElement !== $('edCsz')) bgFill($('edCsz'), M.clipSize ? String(M.clipSize) : '', clipSizeOpts([['', 'Settings default']]), (v) => v + ' %');
  if (document.activeElement !== $('edCpos')) bgFill($('edCpos'), M.clipPos || '', clipPosOpts([['', 'Settings default']]), (v) => v);
  refreshGroupUI();
}
$('edOrd').onchange = (e) => { const on = e.target.checked; e.target.blur(); if (on) ordMake(); else if (ordOn()) secEdit(() => { delete M.order; }); ordSync(); };
$('edCsz').onchange = (e) => { if (M) secEdit(() => { if (+e.target.value) M.clipSize = +e.target.value; else delete M.clipSize; }); e.target.blur(); };
$('edCpos').onchange = (e) => { if (M) secEdit(() => { if (e.target.value) M.clipPos = e.target.value; else delete M.clipPos; }); e.target.blur(); };
$('edBg').onchange = (e) => { if (M) secEdit(() => { if (e.target.value) M.bg = e.target.value; else delete M.bg; }); e.target.blur(); };
const CUT_COL = { 0: '#ff4fa3', 1: '#ff6b6b', 2: '#ff9f43', 3: '#ffd84a', 4: '#4cd97b', 6: '#00c2a8', 8: '#3fe0ff', 16: '#5b8cff', 32: '#b69cff' };
const ED = { cueHide: new Set(), sel: new Set(), clip: null, open: false, t0: 0, pps: 80, follow: true, pat: 'eighths', snap: 2, rec: false, undo: [], redo: [], peaks: null, peaksBuf: null, drag: null, ghost: null, recSnap: false, mx: -1, my: -1 };
ED.fit = false; ED.prevOn = true; ED.styOpen = false; ED.prevT = 0;
const edc = $('edCv');
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };
const tOf = (x) => ED.t0 + x / ED.pps, xOf = (t) => (t - ED.t0) * ED.pps;
const laneAt = (y) => { for (const k in LN) if (y >= LN[k][0] && y < LN[k][1]) return k; return null; };
const mpos = (e) => { if (e.__mp) return e.__mp; const r = edc.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };   // (e.__mp: where the click was before a tab switch moved the lanes)
const edDur = () => (A.buf ? A.buf.duration : 0);
const ED_MINPPS = 0.3;   // the most zoomed out, in pixels per second: over an hour fits
const heardAt = (t) => (t > 0 ? t + A.lat() : 0);   // where to seek so that t is what is heard (A.now() is behind what is being played)

/* ---- editor layout: the top bar and the tabs stay in view; the tools get one fixed height on every tab; a short window squashes the waveform */
const LN_BASE = JSON.parse(JSON.stringify(LN)), WAVE_H = LN_BASE.wave[1] - LN_BASE.wave[0], HIT_H = LN_BASE.hit[1] - LN_BASE.hit[0];
const LANE_NAMES = { wave: 'WAVEFORM', pat: 'PATTERN', hit: 'HITS', beat: 'BEATS', cut: 'CUT LENGTH', clip: 'CLIPS', grp: 'GROUPS', look: 'LOOKS', spd: 'VIDEO SPEED', trp: 'TRANSITIONS', cd: 'COUNTDOWN', cue: 'CUES' };
const LANE_BG = ['#0d0f16', '#232a3b'], LANE_HINT = '#8b93a8';   // the lanes' two backgrounds in turn; the hints in empty lanes
const EDL = { wave: WAVE_H, hit: HIT_H, ph: -1, prevW: 0 };
function edLanes(wave, hit) {   // the waveform and hits lanes take the given heights; the lanes below them move up by what they gave up
  let d = WAVE_H - wave; EDL.wave = wave; EDL.hit = hit;
  for (const k in LN) { if (k === 'ruler') continue; if (k === 'wave') { LN.wave[1] = LN_BASE.wave[0] + wave; continue; } LN[k][0] = LN_BASE[k][0] - d; if (k === 'hit') d += HIT_H - hit; if (k !== 'cue') LN[k][1] = LN_BASE[k][1] - d; }
}
function edLayout() {
  const ed = $('ed'), tools = !ed.classList.contains('notools'), hd = $('edHead').offsetHeight, avail = innerHeight - bbH() - 1;   // (1: the line along its top)
  const natCH = CH + (WAVE_H - EDL.wave) + (HIT_H - EDL.hit);   // the lanes' height when nothing is squashed
  // too tall: first the waveform gives up height, then the hits lane a little, then the tools shrink (they scroll inside); if even that is not enough the tools fold away by themselves
  // (the Tools button or a tab brings them back, and then the editor scrolls with its top part pinned)
  let ph0 = tools ? clamp(avail - hd - natCH, 150, 170) : 0, over = hd + ph0 + natCH - avail, sq = clamp(over, 0, WAVE_H - 36), sh = clamp(over - sq, 0, HIT_H - 34), rem = over - sq - sh;
  const cant = tools && rem > ph0 - 90; if (!cant) ED.toolsPin = false;
  const auto = cant && !ED.toolsPin; ed.classList.toggle('squeezed', auto);
  if (auto) { ph0 = 0; over = hd + natCH - avail; sq = clamp(over, 0, WAVE_H - 36); sh = clamp(over - sq, 0, HIT_H - 34); rem = 0; }
  const ph = tools && !auto && rem > 0 ? Math.max(90, ph0 - rem) : ph0;
  if (ph !== EDL.ph) { EDL.ph = ph; $('edPanes').style.height = ph + 'px'; }
  const lab = tools && !auto ? 'Tools &#9662;' : 'Tools &#9656;'; if (lab !== EDL.lab) { EDL.lab = lab; $('edTools').innerHTML = lab; }
  edLanes(WAVE_H - sq, HIT_H - sh);
  const cv = $('edPrev'), pw = Math.round(clamp((108 * innerWidth) / innerHeight, 120, 240));
  if (pw !== EDL.prevW) { EDL.prevW = pw; cv.style.width = pw + 'px'; }
}

function buildPalette() {
  const box = $('edPal'); box.innerHTML = '';
  PAT_KEYS.forEach((k, i) => {
    const b = document.createElement('button'); b.className = 'chip' + (k === ED.pat ? ' sel' : '');
    b.innerHTML = '<i style="background:' + PATS[k].col + '"></i>' + PATS[k].name + ' <kbd>' + ((i + 1) % 10) + '</kbd>';
    b.onclick = () => { ED.pat = k; buildPalette(); };
    box.appendChild(b);
  });
}
function edSync(force) {   // force: also overwrite a field the user is still in (to put back a value that was rejected)
  if (!ED.open || !M) return;
  const set = (id, v) => { const el = $(id); if (force || document.activeElement !== el) el.value = v; };
  set('edBpm', M.bpm.toFixed(2)); set('edOff', (B.length ? B[0] : 0).toFixed(3)); set('edBar', String(M.bar));
}
function ensurePeaks() {
  const b = A.buf;
  if (!b) { ED.peaks = null; ED.peaksBuf = null; return; }
  if (ED.peaksBuf === b) return;
  ED.peaksBuf = b; ED.peaks = makePeaks(b);
}
function edToggle(force) {
  const want = force === undefined ? !ED.open : force;
  if (want && (!M || !A.buf)) { setMsg('Play a song first'); setTimeout(() => setMsg(''), 1200); return; }
  ED.open = want; document.body.classList.toggle('edopen', want); $('bEd').classList.toggle('on', want);
  $(want ? 'edTransport' : 'hud').appendChild($('hudBot'));   // the play controls live in the editor's top part while it is open (one set of buttons, nothing overlapping)
  loopApply();   // the loop only runs while the editor is open
  if (!want && ED.rec) { ED.rec = false; ED.recSnap = false; $('edRec').classList.remove('on'); $('edRec').innerHTML = '&#9679; Record taps'; }   // recording ends with the editor
  if (want) { buildPalette(); ensurePeaks(); ED.t0 = Math.max(-1, A.now() - edc.clientWidth * 0.1 / ED.pps); ED.fit = false; edSync(); styleSync(); edLayout(); if (typeof tourMaybe === 'function') tourMaybe('editor'); }
}

/* ---- loop a part of the song while editing (gapless: the audio source loops by itself) */
function loopGet() { if (ED.loop && ED.loop.m !== M) ED.loop = null; return ED.loop || null; }
function loopApply() { const L = loopGet(); A.setLoop(ED.open && L && L.on ? { a: L.a, b: L.b } : null); loopSync(); }
function loopSet(a, b, on) {
  const dur = edDur(); a = clamp(a, 0, dur); b = clamp(b, 0, dur);
  if (b - a < 0.25) return false;
  ED.loop = { a, b, on: on !== false, m: M }; loopApply(); return true;
}
function loopSnapT(t) { const k = barAt(t); if (k < 0) return t; const bb = BARS[k]; return t - bb.t0 < bb.t1 - t ? bb.t0 : bb.t1; }
const loopBarLen = () => (M ? (60 / M.bpm) * M.bar : 2);
function loopLeft() { const L = loopGet(); if (L) L.on = false; loopSync(); }
function loopSync() { const L = loopGet(); $('edLoop').classList.toggle('on', !!(L && L.on)); $('edLoopX').disabled = !L; }
$('edLoop').onclick = () => {
  if (!M || !A.buf) return; const L = loopGet();
  if (L) { L.on = !L.on; loopApply(); return; }
  const t = A.now(), k = barAt(t);
  if (k >= 0) loopSet(BARS[k].t0, BARS[k].t1, true); else loopSet(t, t + loopBarLen(), true);
};
$('edLoopA').onclick = () => { if (!M || !A.buf) return; const L = loopGet(), a = snapTime(A.now()); loopSet(a, L && L.b > a + 0.25 ? L.b : a + loopBarLen(), true); };
$('edLoopB').onclick = () => { if (!M || !A.buf) return; const L = loopGet(), b = snapTime(A.now()); loopSet(L && L.a < b - 0.25 ? L.a : Math.max(0, b - loopBarLen()), b, true); };
$('edLoopX').onclick = () => { ED.loop = null; loopApply(); };

/* ---- undo / redo / edit helpers */
const snapOf = () => JSON.stringify({ beats: M.beats, bpm: M.bpm, bar: M.bar, down: M.down, grid: M.grid, source: M.source, patterns: M.patterns, edits: M.edits, countdown: M.countdown || null, sections: M.sections || null, cues: M.cues || null, groups: M.groups || null, looks: M.looks || null, speeds: M.speeds || null, trp: M.trp || null, trans: M.trans || null, bg: M.bg || null, clipSize: M.clipSize || null, clipPos: M.clipPos || null, bbLook: M.bbLook || null, npLook: M.npLook || null, npText: M.npText || null, order: M.order || null, defBB: BBD, defNP: NPD, defCd: CDT });   // the defaults ride along so that "make default" can be undone
function undoOwn() {   // the undo history belongs to the map object it was recorded on: a new song/import/re-detect starts with a clean one
  if (ED.undoFor === M) return;
  ED.undo = []; ED.redo = []; ED.undoFor = M;
}
function pushUndo(sn) { undoOwn(); undoForget(); ED.undo.push(sn || snapOf()); if (ED.undo.length > 80) ED.undo.shift(); ED.redo = []; }
function restoreSnap(sn) {
  undoForget();
  const { defBB, defNP, defCd, ...rest } = JSON.parse(sn);
  if (defBB) { BBD = cleanBB(defBB); saveBBD(); }
  if (defNP) { NPD = cleanNP(defNP); saveNPD(); }
  if (defCd && defCd.style) { const full = {}; for (const k of CD_STYLE_KEYS) full[k] = DEF[k]; CDT = { style: { ...full, ...cleanStyle(defCd.style) }, props: { ...cleanProps(defCd.props), ...(defCd.props && defCd.props.msgB === -1 ? { msgB: -1 } : {}) } }; saveCdt(); }
  Object.assign(M, rest); if (!M.countdown) delete M.countdown; if (!M.sections) delete M.sections; if (!M.cues) delete M.cues; if (!M.groups) delete M.groups; if (!M.looks) delete M.looks; if (!M.speeds) delete M.speeds; if (!M.trp) delete M.trp; if (!M.trans) delete M.trans; if (!M.bg) delete M.bg; if (!M.clipSize) delete M.clipSize; if (!M.clipPos) delete M.clipPos; if (!M.bbLook) delete M.bbLook; if (!M.npLook) delete M.npLook; if (!M.npText) delete M.npText; if (!M.order) delete M.order; V.slot[1 - V.cur].clip = null; mapChanged(); cdLoadStyle(); bbLoadLook(); npLoadLook(); }
function edDragDrop() {   // Undo or Redo in the middle of a drag: the drag is given up, and that is the whole step
  const d = ED.drag; if (d && d.type === 'oclip') { ED.drag = null; return d.past; }
  if (!d || (d.snap == null && d.i0 == null)) return false;
  ED.drag = null; if (d.snap != null && d.snap !== snapOf()) restoreSnap(d.snap);
  return true;
}
function edUndo() { if (!M || edDragDrop()) return; undoOwn(); if (!ED.undo.length) return; ED.redo.push(snapOf()); restoreSnap(ED.undo.pop()); }
function edRedo() { if (!M || edDragDrop()) return; undoOwn(); if (!ED.redo.length) return; ED.undo.push(snapOf()); restoreSnap(ED.redo.pop()); }
function edit(fn) { if (!M) return; pushUndo(); fn(); M.source = 'manual'; mapChanged(); }

function snapTime(t) {
  if (!ED.snap || B.length < 2) return t;
  const i = clamp(lowerBound(B, t + 1e-9) - 1, 0, B.length - 2), iv = B[i + 1] - B[i];
  return B[i] + (Math.round(((t - B[i]) / iv) * ED.snap) / ED.snap) * iv;
}
// the arrow keys in the editor: to the next or previous Snap line (1 beat when Snap is off), or with Shift the next or previous bar start
function edStep(dir, bar) {
  if (!A.buf || B.length < 2) return;
  const now = A.now(), playing = A.playing;
  let t;
  if (bar) {
    const starts = BARS.map((b) => b.t0), back = playing ? 0.25 : 0.02;   // (while playing, "back" must not return to the bar start just passed)
    t = dir > 0 ? starts.find((x) => x > now + 0.02) : starts.filter((x) => x < now - back).pop();
    if (t === undefined) { if (dir > 0) return; t = 0; }
  } else {
    const div = ED.snap || 1, i = clamp(lowerBound(B, now + 1e-9) - 1, 0, B.length - 2), iv = B[i + 1] - B[i];
    const g = (i + (now - B[i]) / iv) * div, tol = Math.min(0.2, 0.02 / (iv / div));   // the position counted in Snap steps, also before the first and after the last beat
    const k = playing ? Math.round(g) + dir : dir > 0 ? Math.floor(g + tol) + 1 : Math.ceil(g - tol) - 1;
    t = BT(k / div);
  }
  if (Math.max(t, t + A.lat()) >= A.buf.duration - 0.05) return;   // stepping never ends the song
  A.seek(Math.max(0, t) + A.lat()); V.reset();   // lat(): the playhead shows what is heard, which is behind what is being played
  const x = xOf(A.now()), W = edc.clientWidth;
  if (x < W * 0.03 || x > W * 0.9) ED.t0 = Math.max(-1, A.now() - (W * (dir > 0 ? 0.1 : 0.8)) / ED.pps);   // keep the playhead in view (Follow only works while playing)
}
function nearestHit(t, tol) {
  let best = -1, bd = tol;
  for (let i = lowerBound(HT, t - tol); i < HT.length && HT[i] <= t + tol; i++) { const d = Math.abs(HT[i] - t); if (d <= bd) { bd = d; best = i; } }
  return best;
}
function addHitRaw(t) {   // no undo push, no source change
  const ed = M.edits, j = ed.del.findIndex((d) => Math.abs(d - t) < 0.012);
  if (j >= 0) { ed.del.splice(j, 1); genHits(); if (nearestHit(t, 0.012) >= 0) return; }   // the pattern's own hit is back (when the pattern was changed since, there is none)
  if (nearestHit(t, 0.01) >= 0) return;
  ed.add.push(+t.toFixed(4)); ed.add.sort((a, b) => a - b);
}
function removeHitIdx(i) {
  const ed = M.edits, t = HT[i];
  if (HS[i] === 1) { const j = ed.add.findIndex((a) => Math.abs(a - t) < 0.001); if (j >= 0) ed.add.splice(j, 1); }
  else { ed.del.push(+t.toFixed(4)); ed.add = ed.add.filter((a) => Math.abs(a - t) > 0.0101); }   // (an added hit hidden under the pattern's goes with it)
}
function barAt(t) { for (let i = 0; i < BARS.length; i++) if (t >= BARS[i].t0 && t < BARS[i].t1) return i; return -1; }
function beatUnder(t) { return B.length > 1 && t >= B[0] && t < beatEnd(B.length - 1) ? lowerBound(B, t + 1e-9) - 1 : -1; }
const beatNearest = (t) => { const i = beatUnder(t); return i >= 0 ? i : t < B[0] ? 0 : B.length - 1; };   // (a drag that leaves the beats goes up to the first or last one)
// the beats a paint drag covers, first and last: whole bars, or (Shift) just the beats dragged over
function paintSpan(d) {
  const lo = clamp(Math.min(d.i0, d.i1), 0, B.length - 1), hi = clamp(Math.max(d.i0, d.i1), 0, B.length - 1);
  return d.fine ? [lo, hi] : [BARS[barAt(B[lo])].s, BARS[barAt(B[hi])].e - 1];
}
function paintBox(g2, X, y0, y1) {   // the outline of what a drag is about to paint
  const [lo, hi] = paintSpan(ED.drag);
  g2.strokeStyle = ED.drag.erase ? '#f66' : '#fff'; g2.lineWidth = 2; g2.strokeRect(X(B[lo]) + 1, y0, X(beatEnd(hi)) - X(B[lo]) - 2, y1 - y0);
}
function laneRuns(key, vk, vals) {   // one value per beat -> the stored stretches {from,to,[vk]}
  const line = new Set(BARS.map((b) => b.s)); line.add(B.length);
  const out = [];
  for (let k = 0, e; k < vals.length; k = e) {
    e = k + 1; if (vals[k] == null) continue;
    while (e < vals.length && vals[e] === vals[k]) e++;
    const x = { from: B[k], to: e < B.length ? B[e] : beatEnd(B.length - 1), [vk]: vals[k] };
    if ((BAR_LANES.includes(key) || key === 'groups') && !(line.has(k) && line.has(e))) x.b = 1;   // starts or ends inside a bar
    out.push(x);
  }
  return out;
}
function paintSame(key, vk, i0, i1, val) {   // would this paint change nothing? (an empty Undo step would also throw the Redo steps away)
  const lo = Math.max(0, Math.min(i0, i1)), hi = Math.min(B.length - 1, Math.max(i0, i1)), vals = beatVals(key, vk);
  for (let i = lo; i <= hi; i++) if (vals[i] !== val) return false;
  return val != null || !(M[key] || []).some((x) => x.to > B[lo] && x.from < beatEnd(hi));
}
function applyPaint(i0, i1, erase) {   // the hit pattern over beats i0..i1
  if (!BARS.length || paintSame('patterns', 'pat', i0, i1, erase || ED.pat === 'beat' ? null : ED.pat)) return;
  edit(() => {
    const vals = beatVals('patterns', 'pat');
    for (let i = Math.max(0, Math.min(i0, i1)); i <= Math.min(B.length - 1, Math.max(i0, i1)); i++) vals[i] = erase || ED.pat === 'beat' ? null : ED.pat;
    M.patterns = laneRuns('patterns', 'pat', vals);
  });
}
function secEdit(fn) {   // clip-length / cue edits: one undo step, saved with the song, the clip queue is rebuilt
  if (!M) return; pushUndo(); fn(); V.slot[1 - V.cur].clip = null; mapChanged();
}
function paintLane(key, vk, i0, i1, erase, val) {   // paint (or clear) one value over beats i0..i1 in a lane stored as M[key] = [{from,to,[vk]}]
  if (!BARS.length || paintSame(key, vk, i0, i1, erase ? null : val)) return;
  secEdit(() => {
    const vals = beatVals(key, vk);
    for (let i = Math.max(0, Math.min(i0, i1)); i <= Math.min(B.length - 1, Math.max(i0, i1)); i++) vals[i] = erase ? null : val;
    const out = laneRuns(key, vk, vals);
    if (out.length) M[key] = out; else delete M[key];
  });
}
function applyCuts(b0, b1, erase) { paintLane('sections', 'cut', b0, b1, erase, +$('edCut').value); }
function applyGroups(b0, b1, erase) { const t = $('edGrp').value; if (t || erase) paintLane('groups', 'tag', b0, b1, erase, t); }
function applySpeeds(b0, b1, erase) { paintLane('speeds', 'f', b0, b1, erase, +$('edSpd').value); }
function applyTrans(b0, b1, erase) { const k = $('edTrP').value; if (k || erase) paintLane('trp', 'kind', b0, b1, erase, k); }
function applyLooks(b0, b1, erase) { const l = $('edLook').value; if (l || erase) paintLane('looks', 'look', b0, b1, erase, l); }
function autoArrange() {   // fill the Cuts lane from the song's energy: slow cuts in quiet phrases, fast cuts in loud ones
  const info = $('edStyInfo');
  if (!M || !A.buf || BARS.length < 4) { info.textContent = 'Needs a song with a few bars'; return; }
  if (M.sections && M.sections.length && !confirm('Replace the cut lengths already painted in the Cuts lane?\n\nYou can undo it afterwards.')) return;
  const LV = { calm: [16, 8, 4, 2], normal: [8, 4, 2, 1], wild: [4, 2, 1, 1] }[$('edAutoLv').value] || [8, 4, 2, 1];
  const buf = A.buf, sr = buf.sampleRate, c0 = buf.getChannelData(0), c1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
  const e = BARS.map((b) => {
    const a = Math.max(0, Math.floor(b.t0 * sr)), z = Math.min(c0.length, Math.floor(b.t1 * sr)); let sum = 0, n = 0;
    for (let i = a; i < z; i += 8) { const v = c1 ? (c0[i] + c1[i]) * 0.5 : c0[i]; sum += v * v; n++; }
    return n ? Math.sqrt(sum / n) : 0;
  });
  const sm = e.map((_, i) => (e[Math.max(0, i - 1)] + 2 * e[i] + e[Math.min(e.length - 1, i + 1)]) / 4);
  const sorted = sm.slice().sort((a, b) => a - b), q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
  const q1 = q(0.25), q2 = q(0.55), q3 = q(0.85);
  const lvl = sm.map((v) => (v < q1 ? 0 : v < q2 ? 1 : v < q3 ? 2 : 3));
  // changes happen on phrase boundaries (4 bars, 2 for short songs), counted from the first full bar
  const ph = BARS.length >= 16 ? 4 : 2, p0 = mod(M.down, M.bar) > 0 ? 1 : 0, vals = new Array(BARS.length);
  for (let a = 0; a < BARS.length;) {
    const z = a === 0 ? Math.min(BARS.length, p0 + ph) : Math.min(BARS.length, a + ph);
    let sum = 0; for (let k = a; k < z; k++) sum += lvl[k];
    const L = Math.round(sum / (z - a)); for (let k = a; k < z; k++) vals[k] = LV[L];
    a = z;
  }
  secEdit(() => {
    const out = []; let k = 0;
    while (k < vals.length) { let t = k; while (t + 1 < vals.length && vals[t + 1] === vals[k]) t++; out.push({ from: BARS[k].t0, to: BARS[t].t1, cut: vals[k] }); k = t + 1; }
    M.sections = out;
  });
  info.textContent = 'Arranged ' + M.sections.length + ' sections (Undo restores the old ones)';
}
$('edAuto').onclick = autoArrange;
function refreshGroupUI() {
  const sel = $('edGrp'); if (!sel) return;
  const tags = allTags(), sig = tags.join('|');
  if (sel.dataset.sig === sig) return; sel.dataset.sig = sig;
  const cur = sel.value; sel.innerHTML = '';
  if (!tags.length) { const o = document.createElement('option'); o.value = ''; o.textContent = '(tag some clips in the Library first)'; sel.appendChild(o); }
  for (const t of tags) { const o = document.createElement('option'); o.value = t; o.textContent = t; sel.appendChild(o); }
  if (tags.includes(cur)) sel.value = cur;
}
const tagCol = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360; return 'hsl(' + h + ',55%,42%)'; };
function drawPaintLane(g2, W, ln, key, vk, text, colOf, empty, dragType, X, ta, tb) {
  const [y0, y1] = ln; g2.font = '11px system-ui,sans-serif';
  const a = key === 'speeds' ? SPDL : (M && M[key]) || [];
  if (!a.length) { g2.fillStyle = LANE_HINT; g2.fillText(empty, 8, y0 + 18); }
  for (const x of a) {
    if (x.to < ta || x.from > tb) continue;
    const x0 = X(x.from), x1 = X(x.to);
    g2.fillStyle = colOf(x[vk]); g2.fillRect(x0 + 1, y0 + 3, Math.max(1, x1 - x0 - 2), y1 - y0 - 6);
    if (x1 - x0 > 26) { g2.save(); g2.beginPath(); g2.rect(x0, y0, x1 - x0 - 2, y1 - y0); g2.clip(); g2.fillStyle = '#fff'; g2.fillText(text(x[vk], x1 - x0), Math.max(x0, 0) + 6, y0 + 18); g2.restore(); }
  }
  if (ED.drag && ED.drag.type === dragType) paintBox(g2, X, y0 + 2, y1 - 2);
}
function edTap() {
  if (!ED.open || !ED.rec || !A.playing || !M) return;
  if (!ED.recSnap) { pushUndo(); ED.recSnap = true; }
  addHitRaw(snapTime(A.now())); M.source = 'manual'; mapChanged();
}
function edZoom(f, cx) {
  const W = edc.clientWidth, d = edDur() || 60;
  const tc = tOf(cx === undefined ? W / 2 : cx), minP = Math.max(ED_MINPPS, (W / d) * 0.98);
  ED.pps = clamp(ED.pps * f, minP, 1200);
  ED.t0 = tc - (cx === undefined ? W / 2 : cx) / ED.pps;
}

/* ---- what is under the mouse, in full: short blocks have no room for their text */
function barSpan(a, b) {   // the bars and beats from song time a up to b, in words
  if (!M || B.length < 2) return '';
  const i = lowerBound(B, a + 0.02) - 1, j = Math.max(i, lowerBound(B, b - 0.02) - 1), bar = (q) => Math.floor((q - M.down) / M.bar) + 1, beat = (q) => mod(q - M.down, M.bar) + 1;
  if (j < 0) return 'before the first beat';
  if (i >= 0 && beat(i) === 1 && beat(j) === M.bar && Math.abs(B[i] - a) < 0.03 && Math.abs(beatEnd(j) - b) < 0.03) return bar(i) === bar(j) ? 'bar ' + bar(i) : 'bars ' + bar(i) + '\u2013' + bar(j);
  const at = (q) => 'bar ' + bar(q) + ', beat ' + beat(q);
  return i < 0 ? 'the start to ' + at(j) : i === j ? at(i) : bar(i) === bar(j) ? 'bar ' + bar(i) + ', beats ' + beat(i) + '\u2013' + beat(j) : at(i) + ' to ' + at(j);
}
function laneBlock(ln, x, y) {   // the block at this point of a lane -> { name, a, b } in song time (at: it is a moment, said by its start alone), or null
  const t = tOf(x), i = M ? beatUnder(t) : -1;
  const painted = (list, name) => { const o = (list || []).find((p) => t >= p.from && t < p.to); return o ? { name: name(o), a: o.from, b: o.to } : null; };
  if (!M) return null;
  if (ln === 'pat') {
    if (i < 0 || !PATB[i] || PATB[i] === 'beat') return null;
    let a = i, b = i; while (a > 0 && PATB[a - 1] === PATB[i]) a--; while (b < B.length - 1 && PATB[b + 1] === PATB[i]) b++;
    return { name: 'Hit pattern: ' + PATS[PATB[i]].name, a: B[a], b: beatEnd(b) };
  }
  if (ln === 'cut') {
    const q = SEG.findIndex((g) => t >= g.t0 && t < g.t1), g = SEG[q]; if (!g || g.n == null) return null;
    let a = q, z = q; while (a > 0 && !SEG[a].cut && SEG[a - 1].n === g.n && SEG[a - 1].cf === g.cf) a--; while (z < SEG.length - 1 && !SEG[z + 1].cut && SEG[z + 1].n === g.n && SEG[z + 1].cf === g.cf) z++;
    return { name: g.n === 0 ? 'Cut length: clips play through' : 'Cut length: ' + g.n + (g.cf !== 1 ? ' video' : '') + (g.n === 1 ? ' beat' : ' beats'), a: SEG[a].t0, b: SEG[z].t1 };
  }
  if (ln === 'clip') { const s = ordOn() ? ordUnder(t) : null; return s ? { name: s.clip.name + (s.pin ? ' (pinned by a cue)' : s.e.state === 'missing' ? ' (stands in for a missing clip)' : ''), a: s.t0, b: Math.min(s.t1, edDur()) } : null; }
  if (ln === 'grp') return painted(M.groups, (o) => 'Group: ' + o.tag);
  if (ln === 'look') return painted(M.looks, (o) => 'Look: ' + (LOOKS[o.look] ? LOOKS[o.look].name : o.look));
  if (ln === 'trp') return painted(M.trp, (o) => 'Transition: ' + (TRANS_NAMES[o.kind] || o.kind));
  if (ln === 'spd') return painted(SPDL, (o) => 'Video speed: \u00d7' + o.f);
  if (ln === 'cue') {
    const c = cueNear(x, y), L = c && CQ.rows.get(c.id); if (!L) return null;
    return { name: (c.type === 'text' || c.type === 'clip' || (c.type === 'countdown' && c.text) ? CUE_TYPES[c.type].name + ': ' : '') + L.lab, a: c.t, b: L.xe > L.x + 1 ? tOf(L.xe) : c.t, at: true };
  }
  return null;
}
function laneTip(g2, W) {   // shown once the mouse has rested on a block for a moment
  const ln = !ED.drag && ED.on && ED.mx >= 0 ? laneAt(ED.my) : null, o = ln ? laneBlock(ln, ED.mx, ED.my) : null, now = performance.now();
  if (!o) { ED.tip = null; return; }
  const key = ln + '|' + o.name + '|' + o.a.toFixed(2);
  if (!ED.tip || ED.tip.key !== key) ED.tip = { key, t: now };
  if (now - ED.tip.t < 350) return;
  const sec = (t) => fmtT1(Math.round(t * 10) / 10), l1 = o.name, l2 = barSpan(o.a, o.at ? o.a : o.b) + ' \u00b7 ' + sec(o.a) + (o.b > o.a + 0.05 ? ' \u2013 ' + sec(o.b) : '');
  ED.tip.text = l1 + '\n' + l2;
  const f1 = '600 12px system-ui,sans-serif', f2 = '11px system-ui,sans-serif'; g2.font = f1; let w = g2.measureText(l1).width; g2.font = f2; w = Math.min(W - 8, Math.max(w, g2.measureText(l2).width) + 18);
  const h = 38, [y0, y1] = LN[ln], x = clamp(ED.mx + 12, 4, Math.max(4, W - w - 4)), y = y0 - h - 4 >= LN.ruler[1] ? y0 - h - 4 : y1 + 4;
  g2.fillStyle = 'rgba(6,7,12,.95)'; g2.fillRect(x, y, w, h); g2.strokeStyle = 'rgba(255,255,255,.35)'; g2.lineWidth = 1; g2.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g2.font = f1; g2.fillStyle = '#fff'; g2.fillText(l1, x + 9, y + 16, w - 18); g2.font = f2; g2.fillStyle = '#b4bfd2'; g2.fillText(l2, x + 9, y + 31, w - 18);
}

/* ---- drawing */
function edDraw(now) {
  ensurePeaks(); edLayout(); cueLayout();
  const W = edc.clientWidth, dp = window.devicePixelRatio || 1;
  if (edc.width !== Math.round(W * dp) || edc.height !== Math.round(CH * dp)) { edc.width = Math.round(W * dp); edc.height = Math.round(CH * dp); }
  const g2 = edc.getContext('2d'); g2.setTransform(dp, 0, 0, dp, 0, 0);
  const dur = edDur();
  if (ED.fit && ED.fitW !== W) edFitNow(W);   // the whole song stays in view when the window is resized
  else if (ED.fit && (ED.pps !== ED.fitPps || ED.t0 !== 0)) ED.fit = false;   // anything else that moves the view ends it
  if (ED.follow && A.playing && !ED.drag) { const x = xOf(now); if (x > W * 0.93 || x < 0) ED.t0 = now - (W * 0.07) / ED.pps; }
  const pps = ED.pps, ta = ED.t0, tb = ta + W / pps, X = xOf;
  g2.fillStyle = '#0c0c13'; g2.fillRect(0, 0, W, CH);
  // every other lane is lighter, with a line between them, so that they are easy to tell apart (the lanes themselves draw no background)
  let odd = false; if (!ED.drag) ED.hl = ED.on ? laneAt(ED.my) : null;   // (hl: the lane under the mouse, or the one a drag began in)
  for (const k in LANE_NAMES) { const [y0, y1] = LN[k]; g2.fillStyle = LANE_BG[+odd]; g2.fillRect(0, y0, W, y1 - y0); g2.fillStyle = 'rgba(255,255,255,.09)'; g2.fillRect(0, y0, W, 1); odd = !odd; if (k === ED.hl) { g2.fillStyle = 'rgba(255,255,255,.055)'; g2.fillRect(0, y0, W, y1 - y0); } }
  drawWave(g2, ED.peaks, ta, pps, W, LN.wave[0], LN.wave[1], dur);
  // outside the song
  g2.fillStyle = 'rgba(0,0,0,.5)';
  if (ta < 0) g2.fillRect(0, 0, Math.min(W, X(0)), CH);
  if (tb > dur) { const x0 = Math.max(0, X(dur)); g2.fillRect(x0, 0, W - x0, CH); }
  // pattern lane
  const [py0, py1] = LN.pat;
  g2.font = '11px system-ui,sans-serif';
  for (const bar of BARS) {
    if (bar.t1 < ta || bar.t0 > tb) continue;
    for (let i = bar.s, j; i < bar.e; i = j) {
      for (j = i + 1; j < bar.e && PATB[j] === PATB[i];) j++;
      const x0 = X(B[i]), x1 = X(beatEnd(j - 1)), p = PATS[PATB[i]], plain = PATB[i] === 'beat';
      g2.fillStyle = hexA(p.col, plain ? 0.13 : 0.6); g2.fillRect(x0 + 1, py0 + 2, Math.max(1, x1 - x0 - 2), py1 - py0 - 4);
      if (x1 - x0 > 48) { g2.fillStyle = plain ? '#c6d3de' : '#fff'; g2.save(); g2.beginPath(); g2.rect(x0, py0, x1 - x0 - 2, py1 - py0); g2.clip(); g2.fillText(p.name, x0 + 6, py0 + 22); g2.restore(); }
    }
  }
  if (ED.drag && ED.drag.type === 'pat') paintBox(g2, X, py0 + 2, py1 - 2);
  // beat grid
  if (M && B.length > 1) {
    const iv = 60 / M.bpm, spacing = iv * pps;
    for (let i = Math.max(0, lowerBound(B, ta) - 1); i < B.length; i++) {
      const t = B[i]; if (t > tb) break;
      const dn = DF[i] === 1, x = Math.round(X(t)) + 0.5;
      if ((!dn && spacing < 5) || (dn && spacing * M.bar < 5)) continue;
      g2.strokeStyle = dn ? 'rgba(255,207,51,.75)' : 'rgba(255,255,255,.2)'; g2.lineWidth = dn ? 1.5 : 1;
      g2.beginPath(); g2.moveTo(x, LN.wave[0]); g2.lineTo(x, LN.hit[1]); g2.stroke();
      if (spacing * (dn ? M.bar : 1) < 12) continue;   // on through the lanes below, fainter, and under what they hold
      g2.strokeStyle = dn ? 'rgba(255,207,51,.3)' : 'rgba(255,255,255,.07)'; g2.lineWidth = 1;
      g2.beginPath(); g2.moveTo(x, LN.hit[1]); g2.lineTo(x, CH); g2.stroke();
    }
    if (ED.snap > 1 && spacing / ED.snap > 10) {
      g2.strokeStyle = 'rgba(255,255,255,.08)'; g2.lineWidth = 1; g2.beginPath();
      for (let i = Math.max(0, lowerBound(B, ta) - 1); i < B.length - 1; i++) {
        if (B[i] > tb) break;
        for (let j = 1; j < ED.snap; j++) { const x = Math.round(X(B[i] + ((B[i + 1] - B[i]) * j) / ED.snap)) + 0.5; g2.moveTo(x, LN.hit[0]); g2.lineTo(x, LN.hit[1]); }
      }
      g2.stroke();
    }
  }
  // hits
  const hy = (LN.hit[0] + LN.hit[1]) / 2;
  g2.strokeStyle = 'rgba(255,255,255,.12)'; g2.beginPath(); g2.moveTo(0, hy + 0.5); g2.lineTo(W, hy + 0.5); g2.stroke();
  for (let i = Math.max(0, lowerBound(HT, ta - 0.2)); i < HT.length; i++) {
    if (HT[i] > tb + 0.2) break;
    const x = X(HT[i]), k = HK[i], r = k === 2 ? 9 : k === 1 ? 7 : 5;
    g2.fillStyle = k === 2 ? '#ffcf33' : k === 1 ? '#3fe0ff' : '#b69cff';
    g2.beginPath(); g2.arc(x, hy, r, 0, 6.2832); g2.fill();
    if (HS[i]) { g2.strokeStyle = '#fff'; g2.lineWidth = 2; g2.stroke(); }
  }
  if (!ED.drag && laneAt(ED.my) === 'hit' && ED.mx >= 0) {
    const t = snapTime(tOf(ED.mx)), x = X(t), over = nearestHit(tOf(ED.mx), Math.max(0.02, 8 / pps)) >= 0;
    g2.strokeStyle = over ? 'rgba(255,90,90,.9)' : 'rgba(255,255,255,.55)'; g2.lineWidth = 2; g2.setLineDash([3, 3]);
    g2.beginPath(); g2.arc(over ? X(HT[nearestHit(tOf(ED.mx), Math.max(0.02, 8 / pps))]) : x, hy, 10, 0, 6.2832); g2.stroke(); g2.setLineDash([]);
  }
  // beat lane
  if (M && B.length) {
    const by0 = LN.beat[0], hoverI = ED.drag && ED.drag.type === 'beat' ? ED.drag.i : (laneAt(ED.my) === 'beat' ? beatNear(ED.mx) : -1);
    g2.font = '11px system-ui,sans-serif';
    for (let i = Math.max(0, lowerBound(B, ta) - 1); i < B.length; i++) {
      const t = B[i]; if (t > tb) break;
      const dn = DF[i] === 1, x = Math.round(X(t)) + 0.5, sp = (60 / M.bpm) * pps;
      if (!dn && sp < 5) continue;
      g2.strokeStyle = i === hoverI ? '#fff' : dn ? '#ffcf33' : '#3fe0ff'; g2.lineWidth = i === hoverI ? 4 : 2.5;
      g2.beginPath(); g2.moveTo(x, by0 + 6); g2.lineTo(x, by0 + (dn ? 30 : 20)); g2.stroke();
      if (dn && sp * M.bar > 36) { g2.fillStyle = '#ffcf33'; g2.fillText(String(Math.floor((i - M.down) / M.bar) + 1), x + 4, by0 + 38); }
    }
  }
  // cut-length lane
  {
    const [uy0, uy1] = LN.cut; g2.font = '11px system-ui,sans-serif';
    for (let a = 0, z; a < SEG.length; a = z) {
      const g = SEG[a];
      for (z = a + 1; z < SEG.length && !SEG[z].cut && SEG[z].n === g.n && SEG[z].cf === g.cf;) z++;
      const end = SEG[z - 1].t1;
      if (end < ta || g.t0 > tb) continue;
      const x0 = X(g.t0), x1 = X(end);
      if (g.n == null) { g2.fillStyle = LANE_HINT; if (x1 - x0 > 90) g2.fillText('default (' + (S.cutN > 0 ? S.cutN + (g.cf !== 1 ? ' video beats' : ' beats') : 'through') + ')', Math.max(4, x0) + 6, uy0 + 19); continue; }
      g2.fillStyle = hexA(CUT_COL[g.n] || '#888888', 0.55); g2.fillRect(x0 + 1, uy0 + 3, Math.max(1, x1 - x0 - 2), uy1 - uy0 - 6);
      if (x1 - x0 > 30) { g2.fillStyle = '#fff'; g2.fillText(g.n === 0 ? 'through' : g.n + (x1 - x0 > 60 ? (g.cf !== 1 && x1 - x0 > 100 ? ' video beats' : ' beats') : ''), Math.max(x0, 0) + 6, uy0 + 19); }
    }
    if (ED.drag && ED.drag.type === 'cutpaint') paintBox(g2, X, uy0 + 2, uy1 - 2);
  }
  ordLane(g2, W, X, ta, tb);
  drawPaintLane(g2, W, LN.grp, 'groups', 'tag', (v) => v, tagCol, 'Groups: drag to paint the chosen group (Shift: single beats)', 'grppaint', X, ta, tb);
  drawPaintLane(g2, W, LN.look, 'looks', 'look', (v) => (LOOKS[v] ? LOOKS[v].name : v), (v) => (LOOKS[v] ? LOOKS[v].col : '#666'), 'Looks: drag to paint a look (Shift: single beats)', 'lookpaint', X, ta, tb);
  drawPaintLane(g2, W, LN.trp, 'trp', 'kind', (v) => TRANS_NAMES[v] || v, (v) => TRANS_COL[v] || '#666', 'Transitions: drag to paint one (Shift: single beats)', 'trppaint', X, ta, tb);
  drawPaintLane(g2, W, LN.spd, 'speeds', 'f', (v, w) => '\u00d7' + v + (w > 100 ? ' video speed' : ''), (v) => (v < 1 ? 'hsl(210,55%,40%)' : 'hsl(25,75%,42%)'), 'Video speed: drag to paint a speed (Shift: single beats)', 'spdpaint', X, ta, tb);
  if (HASF) {   // the lane's own beats, which the marks of clips land on and the cuts follow
    const [sy0, sy1] = LN.spd; g2.strokeStyle = 'rgba(255,255,255,.7)'; g2.lineWidth = 1; g2.beginPath();
    for (const g of SEG) {
      if (g.f === 1 || g.t1 < ta || g.t0 > tb) continue;
      const e = Math.min(g.e, B.length);
      for (let m = 0; ; m++) { const q = g.s + m / g.f; if (q >= e - 1e-6) break; const t = BT(q); if (t < ta) continue; if (t > tb) break; const x = Math.round(X(t)) + 0.5; if (m % 1 === 0) { g2.moveTo(x, sy1 - 10); g2.lineTo(x, sy1 - 3); } }
    }
    g2.stroke();
  }
  // cue lane
  {
    const [qy0, qy1] = LN.cue, qh = qy1 - qy0, cues = (M && M.cues) || [];
    g2.font = '11px system-ui,sans-serif';
    if (!cues.length) { g2.fillStyle = LANE_HINT; g2.fillText('Cues: click here to add the chosen cue', 8, qy0 + 22); }
    cueSelIds();
    for (const c of cues) {
      const L = CQ.rows.get(c.id); if (!L || L.b < -40 || L.a > W + 40) continue;
      const T = CUE_TYPES[c.type], x = L.x, ry = qy0 + 4 + L.r * CQ_ROW, hh = CQ_ROW / 2;
      g2.fillStyle = hexA(T.col, 0.25); g2.fillRect(L.xs, ry + 2, Math.max(2, L.xe - L.xs), CQ_ROW - 4);
      g2.fillStyle = T.col; g2.beginPath(); g2.moveTo(x, ry + 1); g2.lineTo(x + 7, ry + hh); g2.lineTo(x, ry + CQ_ROW - 1); g2.lineTo(x - 7, ry + hh); g2.closePath(); g2.fill();
      if (c.id !== ED.cue && ED.sel.has(c.id)) { g2.strokeStyle = 'rgba(255,255,255,.85)'; g2.lineWidth = 1; g2.stroke(); const bx = Math.min(L.xs, x - 7); g2.strokeRect(bx + 0.5, ry + 1.5, Math.max(L.xe, x + 7) - bx, CQ_ROW - 3); }
      if (c.id === ED.cue) { g2.strokeStyle = '#fff'; g2.lineWidth = 2; g2.stroke(); const bx = Math.min(L.xs, x - 7); g2.lineWidth = 1; g2.strokeRect(bx + 0.5, ry + 1.5, Math.max(L.xe, x + 7) - bx, CQ_ROW - 3); }
      g2.fillStyle = '#fff'; g2.fillText(L.lab, x + 11, ry + hh + 4);
    }
  }
  if (ED.drag && ED.drag.type === 'cuebox') { const a = X(Math.min(ED.drag.t0, ED.drag.t1)), b = X(Math.max(ED.drag.t0, ED.drag.t1)); g2.fillStyle = 'rgba(255,255,255,.12)'; g2.fillRect(a, LN.cue[0] + 2, b - a, LN.cue[1] - LN.cue[0] - 4); g2.strokeStyle = 'rgba(255,255,255,.7)'; g2.lineWidth = 1; g2.strokeRect(a + 0.5, LN.cue[0] + 2.5, b - a, LN.cue[1] - LN.cue[0] - 5); }
  // countdown lane
  {
    const [cy0, cy1] = LN.cd, c = cdCfg(false), ti = c ? cdTargetIdx(c) : -1, h = cy1 - cy0;
    g2.font = '11px system-ui,sans-serif';
    if (!c || !c.on || ti < 0) { g2.fillStyle = LANE_HINT; g2.fillText('Countdown off: click to land its 0 on a beat', 8, cy0 + 19); }
    else {
      const f = cdBeatFns(), st = cdStepBeats(c), tT = BT(ti), tS = cdStartTime(c, ti, f), xT = X(tT), xS = X(tS);
      g2.fillStyle = 'rgba(255,154,31,.3)'; g2.fillRect(xS, cy0 + 3, xT - xS, h - 6);
      g2.fillStyle = '#fc9';
      if (c.mode === 'time') { if (xT - xS > 60) g2.fillText('timer', xS + 5, cy0 + 19); }
      else {
        const unit = c.mode === 'count' ? Math.abs(X(f.bt(ti - st)) - xT) : pps;
        if (unit >= 14) for (let n = 1; n <= c.len; n++) { const x = c.mode === 'count' ? X(f.bt(ti - n * st)) : X(tT - n); if (x > -20 && x < W) g2.fillText(String(n), x + 3, cy0 + 19); }
      }
      if (c.msg) {
        const xm = X(tT + cdMsgDelay(c)), x1 = X(tT + cdMsgDelay(c) + cdMsgSecs(c, tT, BT, f.idxAt)); g2.fillStyle = 'rgba(80,200,120,.3)'; g2.fillRect(xm, cy0 + 3, x1 - xm, h - 6);
        g2.save(); g2.beginPath(); g2.rect(xm, cy0, Math.max(0, x1 - xm), h); g2.clip(); g2.fillStyle = '#cfe'; g2.fillText(c.msg, xm + 14, cy0 + 19); g2.restore();
      }
      g2.strokeStyle = '#ff5a4f'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(Math.round(xT) + 0.5, cy0); g2.lineTo(Math.round(xT) + 0.5, cy1); g2.stroke();
      g2.fillStyle = '#ff5a4f'; g2.fillText('0', xT + 3, cy0 + 19);
    }
  }
  // ruler
  g2.fillStyle = '#181826'; g2.fillRect(0, 0, W, LN.ruler[1]);
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  const st = steps.find((v) => v * pps >= 70) || 300;
  g2.fillStyle = '#9ab'; g2.strokeStyle = '#456'; g2.lineWidth = 1; g2.font = '11px system-ui,sans-serif';
  for (let q = Math.max(0, Math.floor(ta / st)), t; (t = Math.round(q * st * 100) / 100) < tb; q++) {
    const x = Math.round(X(t)) + 0.5; g2.beginPath(); g2.moveTo(x, 12); g2.lineTo(x, 22); g2.stroke();
    g2.fillText(fmtT(t) + (st < 1 ? (t % 60).toFixed(2).slice(-3) : ''), x + 3, 11);
  }
  { // the loop
    loopSync();
    const dl = ED.drag && ED.drag.type === 'loop' ? { a: Math.min(ED.drag.t0, ED.drag.t1), b: Math.max(ED.drag.t0, ED.drag.t1), on: true } : loopGet();
    if (dl) { const x0 = X(dl.a), x1 = X(dl.b); g2.fillStyle = dl.on ? 'rgba(80,170,255,.16)' : 'rgba(150,150,170,.09)'; g2.fillRect(x0, 0, x1 - x0, CH); g2.fillStyle = dl.on ? '#58aaff' : '#889'; g2.fillRect(x0, 0, 2, CH); g2.fillRect(x1 - 2, 0, 2, CH); g2.fillRect(x0, 0, x1 - x0, 3); }
  }
  // playhead + seek ghost
  const px = X(now);
  g2.strokeStyle = '#ff3b5c'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(px, 0); g2.lineTo(px, CH); g2.stroke();
  g2.fillStyle = '#ff3b5c'; g2.beginPath(); g2.moveTo(px - 6, 0); g2.lineTo(px + 6, 0); g2.lineTo(px, 9); g2.fill();
  if (ED.ghost != null) { g2.strokeStyle = 'rgba(255,255,255,.7)'; g2.setLineDash([4, 3]); g2.beginPath(); g2.moveTo(X(ED.ghost), 0); g2.lineTo(X(ED.ghost), CH); g2.stroke(); g2.setLineDash([]); }
  // lane names stay on every lane, at its right edge (drawn last, so nothing dims them)
  g2.font = '600 9px system-ui,sans-serif'; g2.textAlign = 'right';
  for (const k in LANE_NAMES) {
    const [y0, y1] = LN[k], nm = LANE_NAMES[k], w = g2.measureText(nm).width + 10, yc = k === 'cue' ? y0 + 10 : (y0 + y1) / 2;
    const mine = LANE_TAB[k] === ED.tab;   // the open tab works on this lane: a colored edge and a brighter name
    if (mine) { g2.fillStyle = '#ffcf33'; g2.fillRect(0, y0 + 1, 3, y1 - y0 - 1); }
    g2.fillStyle = 'rgba(8,8,14,.72)'; g2.fillRect(W - w - 3, yc - 7, w, 14);
    g2.fillStyle = mine ? '#ffd968' : k === ED.hl ? '#fff' : 'rgba(220,226,255,.62)'; g2.fillText(nm, W - 8, yc + 3);
  }
  g2.textAlign = 'left';
  laneTip(g2, W);
  // where the visible part is in the whole song (only while zoomed in); drag it to scroll
  if (dur > 0 && tb - ta < dur - 0.01) {
    g2.fillStyle = 'rgba(255,255,255,.07)'; g2.fillRect(0, 0, W, 4);
    const x0 = clamp(ta / dur, 0, 1) * W, x1 = clamp(tb / dur, 0, 1) * W; g2.fillStyle = 'rgba(120,180,255,.75)'; g2.fillRect(x0, 0, Math.max(6, x1 - x0), 4);
  }
  edPreview(now);
}
function edFitNow(W) { const d = edDur() || 60; ED.pps = Math.max(ED_MINPPS, (W / d) * 0.98); ED.t0 = 0; ED.fit = true; ED.fitW = W; ED.fitPps = ED.pps; }

/* ---- a small live picture of the video (look and cue text included) in the corner of the editor */
function edPreview(now) {
  const cv = $('edPrev'); if (!ED.prevOn || !cv.offsetWidth) return;
  const t = performance.now(); if (t - ED.prevT < 33) return; ED.prevT = t;
  const dp = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dp) || cv.height !== Math.round(h * dp)) { cv.width = Math.round(w * dp); cv.height = Math.round(h * dp); }
  const g = cv.getContext('2d'); g.setTransform(dp, 0, 0, dp, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const v = shownEl(), at = A.buf ? now : 0, fx = fxVals(at, A.playing), bar = S.showBar ? (bbH() * h) / 1080 : 0;
  g.save(); g.translate(fx.sx * w, fx.sy * h); g.translate(w / 2, h / 2); g.scale(fx.sc, fx.sc); g.translate(-w / 2, -h / 2);   // the beat pulse, zoom punch and shake
  const shown = bgPreview(g, w, h, at), tr = TRANS.anim && TRANS.now, u = tr ? TRANS.anim.currentTime / tr.ms : 1;
  const out = u < 1 ? { box: clipBoxAt(tr.at, tr.el, w, h, bar), draw: () => expGhost(g, expTrans(tr.kind, u), w, h, $('ghost'), tr.el.__fit, tr.filter, shown, h / innerHeight) } : null;
  if (v && v.readyState >= 2 && v.videoWidth) clipPaint(g, clipBoxAt(at, v, w, h, bar), w, h, shown, () => {
    if (!(shown > 0)) return;
    const L = lookKey && LOOKS[lookKey], k = (v.__fit || S.fit) === 'contain' ? Math.min(w / v.videoWidth, h / v.videoHeight) : Math.max(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k;
    g.save(); g.globalAlpha = shown;
    if (L && L.f && L.f !== 'none') g.filter = L.f;
    if (L && L.t) { const m = new DOMMatrix(L.t); g.translate(w / 2, h / 2); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.translate(-w / 2, -h / 2); }
    try { g.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh); } catch (e) {}
    g.restore();
  }, out);
  g.restore();
  const ov = (id) => { const el = $(id), o = parseFloat(el.style.opacity); return o > 0 ? { o, c: el.style.background } : null; };
  const over = (o, c) => { g.globalAlpha = o; g.fillStyle = c; g.fillRect(0, 0, w, h); g.globalAlpha = 1; };
  const bk = ov('cueBlack'); if (bk) over(bk.o, '#000');   // in the screen's order: black, beat flash, tint, flash
  if (fx.fl > 0) over(fx.fl, '#fff');
  for (const id of ['cueTint', 'cueFlash']) { const q = ov(id); if (q) over(q.o, q.c || '#fff'); }
  if (CU.had) { try { g.drawImage($('cueTxt'), 0, 0, w, h); } catch (e) {} }
  if (PIC.key) { try { g.drawImage($('picTop'), 0, 0, w, h); } catch (e) {} }
}

/* ---- mouse */
function beatNear(x) {
  let best = -1, bd = 9;
  for (let i = Math.max(0, lowerBound(B, tOf(x - 12)) - 1); i < B.length && B[i] < tOf(x + 12); i++) { const d = Math.abs(xOf(B[i]) - x); if (d <= bd) { bd = d; best = i; } }
  return best;
}
function posText(t) {
  const m = Math.floor(Math.max(0, t) / 60), sec = Math.max(0, t) - m * 60;
  let s = m + ':' + sec.toFixed(3).padStart(6, '0');
  if (M && B.length > 1 && t >= B[0]) { const i = lowerBound(B, t + 1e-6) - 1; s += '   bar ' + (Math.floor((i - M.down) / M.bar) + 1) + ' · beat ' + (mod(i - M.down, M.bar) + 1); }
  return s;
}
edc.addEventListener('contextmenu', (e) => e.preventDefault());
edc.addEventListener('dblclick', (e) => {
  if (!M) return; const { x, y } = mpos(e);
  if (laneAt(y) === 'clip' && ordOn()) { const s = ordUnder(tOf(x)); if (s) { A.seek(heardAt(s.t0)); V.reset(); } return; }
  if (laneAt(y) === 'beat') { const i = beatNear(x); if (i >= 0) edit(() => { M.down = mod(i, M.bar); }); }
});
edc.addEventListener('mousedown', (e) => {
  if (!M || !A.buf) return;
  if (textField(document.activeElement) || (document.activeElement && document.activeElement.type === 'color')) document.activeElement.blur();   // a typed value goes to the cue it was typed for, before this click selects another
  const { x, y } = mpos(e), ln = laneAt(y), t = tOf(x), dur = edDur();
  if (e.button === 1 || (e.button === 0 && e.altKey)) { ED.drag = { type: 'pan', x0: e.clientX, t00: ED.t0 }; e.preventDefault(); return; }
  if (ln === 'ruler' || ln === 'wave') { if (e.button === 0) { if (e.shiftKey) ED.drag = { type: 'loop', t0: t, t1: t }; else { ED.drag = { type: 'seek' }; ED.ghost = clamp(t, 0, dur); } } return; }
  if (ln === 'cue') {
    const hit = cueNear(x, y);
    if (e.button === 2) { if (hit) { ED.cue = hit.id; ED.sel = new Set([hit.id]); cueDelete(); } return; }   // right-click removes just that cue (Delete removes the whole selection)
    if (e.button !== 0) return;
    if (hit) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) { cueToggle(hit.id); cueSync(); return; }
      const multi = cueSelIds().length > 1 && ED.sel.has(hit.id), f = cdBeatFns();
      ED.cue = hit.id; if (!multi) ED.sel = new Set([hit.id]);
      const starts = new Map(); for (const q of cueSelCues()) starts.set(q.id, f.idxAt(q.t));
      ED.drag = { type: 'cue', id: hit.id, x0: x, snap: snapOf(), moved: false, off: hit.t - t, starts, p0: f.idxAt(hit.t), minPos: Math.min(...starts.values()), collapse: multi }; cueSync();
    }
    else if (e.shiftKey) { ED.drag = { type: 'cuebox', t0: t, t1: t, x0: x }; }   // a box over a stretch of the lane selects the cues in it
    else { cueAddAt(t); }
    return;
  }
  if (ln === 'clip') { ordDown(e, x, t); return; }
  if (ln === 'grp' || ln === 'look' || ln === 'spd' || ln === 'trp' || ln === 'cut') { const i = beatUnder(t); if (i >= 0 && (e.button === 0 || e.button === 2)) ED.drag = { type: ln + 'paint', erase: e.button === 2, i0: i, i1: i, fine: e.shiftKey }; return; }
  if (ln === 'cd') {
    if (e.button === 2) { const c = cdCfg(false); if (c && c.on) cdEdit((c2) => { c2.on = false; }); return; }
    if (e.button === 0 && B.length) { ED.drag = { type: 'cd', snap: snapOf() }; cdPlace(t); }
    return;
  }
  if (ln === 'pat') { const i = beatUnder(t); if (i >= 0) ED.drag = { type: 'pat', erase: e.button === 2, i0: i, i1: i, fine: e.shiftKey }; return; }
  if (ln === 'hit') {
    const i = nearestHit(t, Math.max(0.02, 8 / ED.pps));
    if (i >= 0) edit(() => removeHitIdx(i));
    else if (e.button === 0 && t <= dur) edit(() => addHitRaw(snapTime(t)));
    return;
  }
  if (ln === 'beat' && e.button === 0) {
    const i = beatNear(x);
    if (i >= 0) ED.drag = { type: 'beat', i, x0: x, snap: snapOf(), shift: e.shiftKey, orig: M.beats.slice(), del: M.edits.del.slice(), ord: M.order ? M.order.list : null, moved: false };
    else { ED.drag = { type: 'seek' }; ED.ghost = clamp(t, 0, dur); }
  }
});
edc.addEventListener('mouseleave', () => { ED.on = false; });
window.addEventListener('mousemove', (e) => {
  if (!ED.open) return;
  if (e.buttons === 0 && ED.drag) window.dispatchEvent(new MouseEvent('mouseup'));   // the button was released outside the window
  const { x, y } = mpos(e); ED.on = e.target === edc;   // (on: not when a window lies over the lanes)
  const inside = x >= 0 && x <= edc.clientWidth && y >= 0 && y <= CH;
  if (!ED.drag && !inside) { ED.mx = -1; ED.my = -1; return; }
  ED.mx = x; ED.my = y;
  const d = ED.drag;
  if (inside || d) { const s = inside && laneAt(y) === 'clip' && ordOn() ? ordUnder(tOf(x)) : null; $('edInfo').textContent = posText(tOf(x)) + (s ? '   ' + s.clip.name : ''); }
  if (!d) return;
  if ((d.type === 'cue' || d.type === 'beat' || d.type === 'oclip') && !d.past) { if (Math.abs(x - d.x0) <= 3) return; d.past = true; }
  if (d.type === 'pan') ED.t0 = clamp(d.t00 - (e.clientX - d.x0) / ED.pps, -1, Math.max(d.t00, edDur() - 0.5));
  else if (d.type === 'seek') ED.ghost = clamp(tOf(x), 0, edDur());
  else if (d.type === 'loop') d.t1 = tOf(x);
  else if (d.type === 'pat') d.i1 = beatNearest(tOf(x));
  else if (d.type === 'cd') cdPlace(tOf(x));
  else if (d.type === 'cutpaint' || d.type === 'grppaint' || d.type === 'lookpaint' || d.type === 'spdpaint' || d.type === 'trppaint') d.i1 = beatNearest(tOf(x));
  else if (d.type === 'cuebox') d.t1 = tOf(x);
  else if (d.type === 'oclip') { const s = ordUnder(tOf(x)); d.to = s ? s.e.r : null; }
  else if (d.type === 'cue') {
    const c = cueById(d.id);
    if (c) {
      const nt = cueSnap(c.type, tOf(x) + (d.off || 0));
      if (d.starts.size <= 1) { if (nt !== c.t) { c.t = nt; d.moved = true; M.cues.sort((p, q) => p.t - q.t); } }
      else {   // several selected cues keep their spacing in beats
        const f = cdBeatFns(), ps = [...d.starts.values()], dB = clamp(f.idxAt(nt) - d.p0, Math.min(0, f.idxAt(0) - d.minPos), Math.max(0, f.idxAt(edDur()) - Math.max(...ps))); let any = false;   // (the group stops at the start and the end of the song instead of squashing)
        for (const [id, pos] of d.starts) { const q = cueById(id); if (q) { const tt = Math.max(0, BT(pos + dB)); if (tt !== q.t) { q.t = tt; any = true; } } }
        if (any) { d.moved = true; M.cues.sort((p, q) => p.t - q.t); }
      }
    }
  }
  else if (d.type === 'beat') {
    const o = d.orig, i = d.i, dt = (x - d.x0) / ED.pps;
    const lo = i > 0 ? o[i - 1] + 0.02 : -1, hi = !d.shift && i + 1 < o.length ? o[i + 1] - 0.02 : 1e9;
    const nt = clamp(o[i] + dt, lo, hi), delta = nt - o[i];
    if (d.ord && M.order) M.order = { ...M.order, list: d.ord };
    M.beats = o.map((v, j) => (j === i ? +nt.toFixed(4) : d.shift && j > i ? +(v + delta).toFixed(4) : v));
    M.edits.del = delMove(d.del, o, M.beats); ordShift((ts) => delMove(ts, o, M.beats));
    d.moved = Math.abs(delta) > 0.001; derive();
  }
});
const textField = (el) => !!el && el.matches('textarea, input[type=text], input[type=number], input:not([type])');
let quietKeys = 0;   // single-key shortcuts are ignored until this time
function edLeave() {   // the song on screen is about to change: a drag or a half-typed field belongs to the song it was made on
  if (ED.drag) { if (['seek', 'loop', 'pan', 'cuebox', 'oclip'].includes(ED.drag.type)) { ED.drag = null; ED.ghost = null; } else edDragEnd(); }
  const a = document.activeElement;
  if (textField(a) && (a.closest('#ed, #cdPanel') || a.id === 'npT1' || a.id === 'npT2')) { a.blur(); quietKeys = performance.now() + 1500; }   // whoever is still typing must not set off shortcuts
  else if (a && (a.tagName === 'SELECT' || a.type === 'color') && a.closest('#ed, #cdPanel')) a.blur();   // a dropdown left open-handed would go on showing this song's value
}
function edDragEnd() {
  const d = ED.drag; if (!d) return; ED.drag = null;
  if (d.type === 'seek') { if (ED.ghost != null && A.buf) { A.seek(heardAt(ED.ghost)); V.reset(); } ED.ghost = null; }
  else if (d.type === 'loop') {
    const a = loopSnapT(Math.min(d.t0, d.t1)), b = loopSnapT(Math.max(d.t0, d.t1));
    if (loopSet(a, b, true)) { const r = A.raw(); if (r < a || r >= b) { A.seek(a); V.reset(); } }   // start hearing the loop from its beginning
    else if (A.buf) { A.seek(heardAt(clamp(d.t0, 0, edDur()))); V.reset(); }   // too short to be a loop: it was just a click
  }
  else if (d.i0 != null) {   // a paint drag on one of the lanes
    const apply = { pat: applyPaint, cutpaint: applyCuts, grppaint: applyGroups, lookpaint: applyLooks, spdpaint: applySpeeds, trppaint: applyTrans }[d.type];
    if (BARS.length) apply(...paintSpan(d), d.erase);
  }
  else if (d.type === 'cue') { if (d.moved) { pushUndo(d.snap); V.slot[1 - V.cur].clip = null; mapChanged(); } else if (d.collapse) { ED.sel = new Set([d.id]); cueSync(); } }
  else if (d.type === 'cuebox') {
    const a = Math.min(d.t0, d.t1), b = Math.max(d.t0, d.t1);
    if ((b - a) * ED.pps >= 4 && M && M.cues) { const hit = M.cues.filter((c) => !ED.cueHide.has(c.type) && c.t >= a && c.t <= b); if (hit.length) { cueSelIds(); for (const c of hit) ED.sel.add(c.id); ED.cue = hit[hit.length - 1].id; cueSync(); } }
  }
  else if (d.type === 'oclip') { if (d.past && d.to != null && d.to !== d.r) ordDo(ordSwap(d.r, d.to)); }
  else if (d.type === 'cd') { if (snapOf() !== d.snap) pushUndo(d.snap); persistMap(); cdSync(); }
  else if (d.type === 'beat') {
    if (d.moved) { pushUndo(d.snap); M.grid = false; M.source = 'manual'; mapChanged(); }
    else { M.beats = d.orig; derive(); }
  }
}
window.addEventListener('mouseup', edDragEnd);
edc.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey) edZoom(e.deltaY < 0 ? 1.25 : 0.8, mpos(e).x);
  else ED.t0 = clamp(ED.t0 + (e.deltaX || e.deltaY) / ED.pps, -1, Math.max(ED.t0, edDur() - 0.5));   // (the song never scrolls out of sight)
}, { passive: false });

/* ---- toolbar */
$('bEd').onclick = () => edToggle();
$('edClose').onclick = () => edToggle(false);
// tabs: one group of controls at a time; clicking a lane in the timeline opens the tab that belongs to it
function edTab(name, fromLane) {
  ED.tab = name;
  document.querySelectorAll('#ed .pane').forEach((p) => { p.style.display = p.dataset.pane === name ? '' : 'none'; });
  document.querySelectorAll('#edTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  try { localStorage.setItem('beatviewer.edtab', name); } catch (e) {}
  if (!fromLane) edToolsSet(true);   // pressing a tab shows the tools again
  $('edPanes').scrollTop = 0; if (name === 'clips' && ED.open) ordNote();
}
document.querySelectorAll('#edTabs button').forEach((b) => (b.onclick = () => edTab(b.dataset.tab)));
edc.addEventListener('mousedown', (e) => {   // the thin bar along the top shows which part of the song is in view: drag it to scroll
  const r = edc.getBoundingClientRect(), W = edc.clientWidth, d = edDur();
  if (e.button !== 0 || e.clientY - r.top > 5 || !d || W / ED.pps >= d - 0.01) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const x0 = e.clientX, t00 = ED.t0, mv = (ev) => { if (!ev.buttons) { up(); return; } ED.t0 = clamp(t00 + ((ev.clientX - x0) / W) * d, -1, d - 0.5); }, up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
  window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
}, true);
function edToolsSet(show) {
  if (show && $('ed').classList.contains('squeezed')) ED.toolsPin = true;   // asked for while the window is too short: keep them open
  $('ed').classList.toggle('notools', !show); $('edTools').setAttribute('aria-expanded', String(show));
  EDL.ph = -1; try { localStorage.setItem('beatviewer.edTools', show ? '1' : '0'); } catch (e) {}
}
$('edTools').onclick = () => { const ed = $('ed'); if (ed.classList.contains('squeezed')) { ED.toolsPin = true; EDL.ph = -1; } else edToolsSet(ed.classList.contains('notools')); };
function edPrevSet(on) { ED.prevOn = on; $('ed').classList.toggle('noprev', !on); $('edPrevOn').checked = on; try { localStorage.setItem('beatviewer.edPrev', on ? '1' : '0'); } catch (e) {} }
$('edPrevOn').onchange = (e) => edPrevSet(e.target.checked);
try { ED.styOpen = localStorage.getItem('beatviewer.edSty') === '1'; } catch (e) {}
$('cueStyBtn').onclick = () => { ED.styOpen = !ED.styOpen; try { localStorage.setItem('beatviewer.edSty', ED.styOpen ? '1' : '0'); } catch (e) {} cueSync(); };
try { edToolsSet(localStorage.getItem('beatviewer.edTools') !== '0'); edPrevSet(localStorage.getItem('beatviewer.edPrev') !== '0'); } catch (e) {}
document.querySelectorAll('#ed .gl').forEach((g) => { g.title = g.textContent; });   // the full name of a group, in case its label is cut short
const LANE_TAB = { pat: 'grid', hit: 'grid', beat: 'grid', cut: 'cuts', clip: 'clips', grp: 'cuts', look: 'cuts', spd: 'cuts', trp: 'cuts', cd: 'cd', cue: 'cue' };
edc.addEventListener('mousedown', (e) => { const mp = mpos(e), ln = laneAt(mp.y); if (ln && LANE_TAB[ln]) { e.__mp = mp; edTab(LANE_TAB[ln], true); } }, true);
edTab((() => { try { return localStorage.getItem('beatviewer.edtab'); } catch (e) { return null; } })() || 'grid', true);
$('edZi').onclick = () => edZoom(1.5); $('edZo').onclick = () => edZoom(1 / 1.5);
$('edFit').onclick = () => edFitNow(edc.clientWidth);
$('edFollow').onchange = (e) => { ED.follow = e.target.checked; };
$('edSnap').onchange = (e) => { ED.snap = +e.target.value; e.target.blur(); };   // (left focused, the arrow keys would change Snap again instead of stepping)
$('edBpm').onchange = (e) => { act.setBpm(parseFloat(e.target.value)); edSync(true); };
$('edOff').onchange = (e) => { act.setOffset(parseFloat(e.target.value)); edSync(true); };
$('edBar').onchange = (e) => { act.bar(+e.target.value); edSync(true); };
$('edSteady').onclick = () => act.steady();
$('edDown').onclick = () => act.setDown();
$('edUndo').onclick = edUndo; $('edRedo').onclick = edRedo;
$('edRec').onclick = () => { ED.rec = !ED.rec; ED.recSnap = false; $('edRec').classList.toggle('on', ED.rec); $('edRec').innerHTML = ED.rec ? '&#9679; Recording… press Enter' : '&#9679; Record taps'; };
$('edClick').onchange = (e) => { Click.mode = e.target.value; };

/* ---- metronome / hit clicks, scheduled on the audio clock so they can be compared with the song by ear */
const Click = {
  mode: 'off', gen: -1, done: 0,   // done: clicks are scheduled up to this time of the audio clock
  tick() {
    if (this.mode === 'off' || !A.playing || !M || !A.ctx) return;
    const now = A.ctx.currentTime, until = now + 0.15, beats = this.mode === 'beats', arr = beats ? B : HT, L = A.lp, eps = 1e-6;
    if (this.gen !== A.gen) { this.gen = A.gen; this.done = A.startCtx; }   // the song starts (again) there
    for (let w = Math.max(this.done, now), end; w < until; w = end) {
      let p = w - A.startCtx + A.startPos; end = until;
      if (L) {   // a loop: up to its end, then on from its start
        if (p >= L.b) p = L.a + ((p - L.a) % (L.b - L.a));
        if (p > L.b - eps) p = L.a;
        end = Math.min(until, w + (L.b - p));
      }
      for (let i = lowerBound(arr, p - eps); i < arr.length && arr[i] < p + (end - w) - eps; i++) this.beep(Math.max(now, w + (arr[i] - p)), beats ? (DF[i] ? 2 : 1) : HK[i]);
    }
    this.done = Math.max(this.done, until);
  },
  beep(when, k) {
    const c = A.ctx, o = c.createOscillator(), gn = c.createGain();
    o.frequency.value = k === 2 ? 1800 : k === 1 ? 1200 : 800; o.type = 'square';
    gn.gain.setValueAtTime(0.0001, when); gn.gain.linearRampToValueAtTime(k === 0 ? 0.08 : 0.14, when + 0.002); gn.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    o.connect(gn); gn.connect(c.destination); o.start(when); o.stop(when + 0.06);
  },
};

