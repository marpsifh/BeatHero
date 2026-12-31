/* ============================================================ cues */
const CUE_TYPES = {
  text: { name: 'Message', col: '#ffcf33' }, flash: { name: 'Flash', col: '#ffffff' }, strobe: { name: 'Strobe', col: '#e8e86a' }, shake: { name: 'Shake', col: '#ff7a59' }, freeze: { name: 'Freeze', col: '#93c5fd' },
  punch: { name: 'Zoom punch', col: '#c084fc' }, tint: { name: 'Color tint', col: '#38bdf8' }, look: { name: 'Look', col: '#a3e635' }, black: { name: 'Black out', col: '#8890a8' },
  cut: { name: 'Force a cut', col: '#ff4fa3' }, countdown: { name: 'Countdown', col: '#ff9a1f' }, clip: { name: 'Pinned clip', col: '#38d39f' }, audio: { name: 'Clip audio', col: '#2dd4bf' },
  trans: { name: 'Transition', col: '#f472b6' }, bg: { name: 'Background', col: '#818cf8' }, size: { name: 'Clip size', col: '#2dd4bf' }, pic: { name: 'Picture', col: '#fb923c' },
};
const TRANS_LAB = { none: 'Hard cut', fade: 'Fade', zoom: 'Zoom out', slide: 'Slide', blur: 'Blur dissolve', flash: 'Flash', glitch: 'Glitch', random: 'Random' };
const CUE_HINT = { freeze: 'the clip stands still and goes on afterwards where it would have been; cuts inside are not seen', pic: 'shows a picture over everything else, fading in and out', size: 'from here on the clips have this size and place, until the next Clip size cue', bg: 'from here on the background is this one, until the next Background cue', flash: 'a white (or colored) flash that fades out', strobe: 'flashes in time with the beats', shake: 'shakes the picture, settling down', punch: 'zooms in and settles back', tint: 'washes the picture in a color', look: 'applies a look to the clips for this time', black: 'fades to black and back', audio: 'sets the level of the clips\' own sound from here on, until the next Clip audio cue', trans: 'sets how clips change from here on, until the next Transition cue (or only for a cut on this very beat)' };
const TXT_KEYS = ['font', 'size', 'color', 'fx', 'fxc', 'anim', 'pos', 'caps'];
const CUE_ANIMS = { default: 'Default', zoom: 'Zoom in', slide: 'Slide up', fade: 'Fade', bounce: 'Bounce', drop: 'Drop in', type: 'Typewriter', words: 'One word per beat', pulse: 'Pulse on the beats' };
for (const id of ['cueType', 'cueT2']) { const sl = $(id); sl.innerHTML = ''; for (const k in CUE_TYPES) { const o = document.createElement('option'); o.value = k; o.textContent = CUE_TYPES[k].name; sl.appendChild(o); } }
{ const sl = $('cueAnim'); for (const k in CUE_ANIMS) { const o = document.createElement('option'); o.value = k === 'default' ? '' : k; o.textContent = CUE_ANIMS[k]; sl.appendChild(o); } }
const cueById = (id) => (M && M.cues ? M.cues.find((c) => c.id === id) : null);
const cueCountCfg = (c) => ({ on: true, len: c.len || 5, mode: c.mode || 'count', step: c.step || 1, zero: c.zero !== false, msg: c.text || '', msgDur: c.dur || 3, msgB: c.db > 0 ? c.db : 0 });
function cueDur(c) {   // how long a cue lasts, in seconds: a length in beats (db) follows the tempo from the cue on; older cues have seconds (dur)
  if (c.db > 0) return B.length > 1 ? Math.max(0.02, BT(cdBeatFns().idxAt(c.t) + c.db) - c.t) : c.db * 0.5;   // (idxAt carries on past the first and last beat, so cues in an intro or an outro keep the right length)
  return c.dur || 0;
}
function cueDefaults(type) {
  const d = cueDefaults0(type), beats = { text: 4, flash: 1, black: 4, strobe: 4, shake: 1, punch: 1, tint: 4, look: 4, countdown: 4, pic: 4, freeze: 2 };   // lengths of a new cue, in beats (Settings can switch new cues back to seconds)
  if (S.cueUnit !== 'secs' && d.dur != null && beats[type]) { delete d.dur; d.db = beats[type]; }
  return d;
}
function cueDefaults0(type) {
  return type === 'text' ? { text: 'Hello', dur: 3 } : type === 'flash' ? { dur: 0.5, color: '#ffffff' } : type === 'black' ? { dur: 2 }
    : type === 'strobe' ? { dur: 2, color: '#ffffff', rate: 1 } : type === 'freeze' ? { dur: 1 } : type === 'shake' ? { dur: 0.6, amt: 0.5 } : type === 'punch' ? { dur: 0.4, amt: 0.15 }
    : type === 'tint' ? { dur: 3, color: '#ff3b5c', amt: 0.35 } : type === 'look' ? { dur: 2, look: 'invert' }
    : type === 'audio' ? { level: 100, fade: 1 }
    : type === 'trans' ? { kind: S.trans && S.trans !== 'none' ? S.trans : 'fade' }
    : type === 'size' ? { cs: 60, tb: 2 }
    : type === 'pic' ? { pic: PIC.list.length ? PIC.list[0].name : '', ps: 40, pp: 'c', fade: 0.3, dur: 3 }
    : type === 'bg' ? { bg: BG.files.length ? 'file:' + BG.files[0].name : 'blur', kind: 'fade', tb: 2 }
    : type === 'countdown' ? { text: 'GO!', dur: 3, len: 5, mode: 'count', step: 1, zero: true }
    : type === 'clip' ? (() => { const sl = V.slot[V.cur], v = (sl && sl.clip) || videos.find((x) => !x.bad) || null; return { vid: v ? vidKey(v.file) : '', vname: v ? v.name : '', beats: v && v.map && v.map.len ? v.map.len : 8 }; })() : {};
}
function cueSnap(type, t) { return clamp(B.length ? snapTime(t) : t, 0, edDur() || 1e9); }   // every cue type follows the Snap setting (a beat, or a fraction of one)
const CQ = { rows: new Map(), n: 1, w: new Map(), mc: null };   // layout of the cue lane: the row of each cue (by id) and how many rows there are
const CQ_ROW = 20, CQ_MAXROWS = 6;
function cueLabel(c) {
  const T = CUE_TYPES[c.type];
  return (c.type === 'text' || c.type === 'countdown') && c.text ? c.text : c.type === 'clip' ? (c.vname || T.name) : c.type === 'look' && LOOKS[c.look] ? 'Look: ' + LOOKS[c.look].name
    : c.type === 'audio' ? 'Clip audio ' + (c.level == null ? 100 : c.level) + '%' : c.type === 'trans' ? 'Transition: ' + (TRANS_LAB[c.kind] || 'Fade') + (c.once ? ' (this cut)' : '') : c.type === 'bg' ? 'Background: ' + bgLabel(c.bg) + (c.hide ? ' (no clips)' : '') : c.type === 'size' ? 'Clip size: ' + clipCueLabel(c) : c.type === 'pic' ? 'Picture: ' + picLabel(c.pic) : T.name;
}
function cueOwn() { if (ED.cueM !== M) { ED.cueM = M; ED.cueHide.clear(); } }   // the filters belong to one song
function cueLayout() {   // once per frame, in pixels at the current zoom: stack cues that would overlap (diamond, bar and label) into rows, and size the lane to fit
  cueOwn();
  const cues = (M && M.cues) || [], X = xOf, endX = B.length ? X(B[B.length - 1]) : 0, rows = new Map(), items = [], nxt = new Map();
  if (!CQ.mc) CQ.mc = document.createElement('canvas').getContext('2d');
  CQ.mc.font = '11px system-ui,sans-serif';
  let nA = null, nT = null, nB = null, nS = null;
  for (let i = cues.length - 1; i >= 0; i--) { const c = cues[i]; if (c.type === 'audio') { nxt.set(c.id, nA); nA = c; } else if (c.type === 'trans' && !c.once) { nxt.set(c.id, nT); nT = c; } else if (c.type === 'bg') { nxt.set(c.id, nB); nB = c; } else if (c.type === 'size') { nxt.set(c.id, nS); nS = c; } }
  for (const c of cues) {
    if (ED.cueHide.has(c.type)) continue;
    const x = X(c.t); let xs = x, xe = x; const d = cueDur(c);
    if (d) xe = X(c.t + d);
    if (c.type === 'clip') { const pn = PINS.find((q) => q.c === c); xe = pn ? X(pn.end < B.length ? BT(pn.end) : B[B.length - 1] + medianInterval()) : x; }
    if (c.type === 'countdown') { const s0 = cdStartTime(cueCountCfg(c), beatPos(c.t, 0.1), cdBeatFns()); xs = Number.isFinite(s0) ? X(s0) : x; }
    if (c.type === 'audio') { const nx = nxt.get(c.id); xe = (c.level == null ? 100 : c.level) > 0 ? (nx ? X(nx.t) : endX || x) : x; }   // loud from here to the next Clip audio cue
    if ((c.type === 'trans' && !c.once) || c.type === 'bg' || c.type === 'size') { const nx = nxt.get(c.id); xe = nx ? X(nx.t) : endX || x; }
    const lab = cueLabel(c); let w = CQ.w.get(lab); if (w == null) { w = CQ.mc.measureText(lab).width; if (CQ.w.size > 400) CQ.w.clear(); CQ.w.set(lab, w); }
    items.push({ c, x, xs, xe, lab, a: Math.min(xs, x - 8), b: Math.max(xe, x + 11 + w) + 4 });
  }
  items.sort((p, q) => p.a - q.a);
  const rowEnd = []; let used = 0;
  for (const it of items) {
    let r = 0; while (r < CQ_MAXROWS - 1 && rowEnd[r] !== undefined && rowEnd[r] > it.a) r++;
    rowEnd[r] = Math.max(rowEnd[r] === undefined ? -1e9 : rowEnd[r], it.b); used = Math.max(used, r + 1);
    it.r = r; rows.set(it.c.id, it);
  }
  CQ.rows = rows; CQ.n = Math.min(CQ_MAXROWS, used + 1);   // one free row is always left, so there is somewhere to click to add a cue
  const h = Math.max(34, CQ.n * CQ_ROW + 8);
  LN.cue[1] = LN.cue[0] + h;
  CH = LN.cue[1]; if (edc.style.height !== CH + 'px') edc.style.height = CH + 'px';
}
function cueNear(x, y) {   // the cue under the mouse: its marker or its bar, in the row that was clicked (clicking again on stacked cues steps to the next one)
  const r = Math.max(0, Math.floor((y - LN.cue[0] - 4) / CQ_ROW)), list = [], cues = (M && M.cues) || [];
  for (const c of cues) { const L = CQ.rows.get(c.id); if (L && L.r === r && x >= L.a && x <= L.b) list.push({ c, d: Math.abs(x - L.x) }); }
  if (!list.length) for (const c of cues) { const L = CQ.rows.get(c.id); if (L && Math.abs(L.x - x) <= 9 && Math.abs(LN.cue[0] + 4 + L.r * CQ_ROW + CQ_ROW / 2 - y) <= CQ_ROW / 2) list.push({ c, d: Math.abs(x - L.x) }); }
  if (!list.length) return null;
  list.sort((p, q) => p.d - q.d);
  const i = list.findIndex((o) => o.c.id === ED.cue);
  return list.length > 1 && i >= 0 ? list[(i + 1) % list.length].c : list[0].c;
}
function cueAddAt(t) {
  if (!M || !B.length) return;
  if (((M.cues) || []).length >= 500) { $('cueInfo').textContent = 'A song holds at most 500 cues.'; return; }
  const type = $('cueType').value;
  secEdit(() => {
    const c = Object.assign({ id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e3), t: cueSnap(type, t), type }, cueDefaults(type));
    (M.cues = M.cues || []).push(c); M.cues.sort((a, b) => a.t - b.t); ED.cue = c.id; ED.cueHide.delete(type);
  });
}
function cueSelIds() {   // the selected cues: ED.cue is the main one and is always part of ED.sel (a click that only sets ED.cue starts a new selection)
  if (!ED.cue || !cueById(ED.cue)) { ED.sel.clear(); return []; }
  if (!ED.sel.has(ED.cue)) ED.sel = new Set([ED.cue]);
  for (const id of [...ED.sel]) if (!cueById(id)) ED.sel.delete(id);
  return [...ED.sel];
}
const cueSelCues = () => cueSelIds().map(cueById);
function cueToggle(id) {
  cueSelIds();
  if (ED.sel.has(id)) { ED.sel.delete(id); if (ED.cue === id) ED.cue = ED.sel.size ? [...ED.sel].pop() : null; }
  else { ED.sel.add(id); ED.cue = id; }
}
function cueDelete() {
  const ids = new Set(cueSelIds()); if (!ids.size) return;
  secEdit(() => { M.cues = M.cues.filter((x) => !ids.has(x.id)); if (!M.cues.length) delete M.cues; ED.cue = null; ED.sel.clear(); });
}
function cueEdit(fn, mode) {   // an edit goes to every selected cue of the same type as the main one ('all': every selected cue, 'one': just the main one)
  const p = cueById(ED.cue); if (!p) return;
  const list = mode === 'one' ? [p] : cueSelCues().filter((c) => mode === 'all' || c.type === p.type);
  secEdit(() => { for (const c of list) fn(c); M.cues.sort((a, b) => a.t - b.t); });
}
function cueGrab() {   // the selected cues as plain copies, with their time kept as a distance in beats from the first one
  if (!M || B.length < 2) return null;
  const cs = cueSelCues().filter(Boolean).sort((a, b) => a.t - b.t); if (!cs.length) return null;
  const f = cdBeatFns(), pos = cs.map((c) => f.idxAt(c.t)), p0 = Math.min(...pos);
  const items = cs.map((c, i) => { const o = JSON.parse(JSON.stringify(c)); delete o.id; delete o.t; o.rel = Math.round((pos[i] - p0) * 1e4) / 1e4; return o; });
  return { items, p0, span: Math.max(...pos) - p0 };
}
function cueInsert(items, base) {   // put copies of items (each with .rel, a distance in beats) in the lane, the first at beat position `base`; they become the selection
  if (!M || B.length < 2 || !items || !items.length) return;
  const room = 500 - ((M && M.cues) || []).length;
  if (room <= 0) { $('cueInfo').textContent = 'A song holds at most 500 cues.'; return; }
  const fit = edDur() ? items.filter((it) => BT(base + (Number.isFinite(it.rel) ? it.rel : 0)) < edDur() - 0.01) : items, over = items.length - fit.length; items = fit;   // (after the end of the song a cue would never be reached)
  if (!items.length) { $('cueInfo').textContent = 'There is no room for ' + (over === 1 ? 'it' : 'them') + ' before the end of the song.'; return; }
  const made = [], stamp = Date.now().toString(36);
  secEdit(() => {
    for (const it of items.slice(0, room)) {
      const o = JSON.parse(JSON.stringify(it)), rel = Number.isFinite(o.rel) ? o.rel : 0; delete o.rel;
      o.id = 'c' + stamp + Math.floor(Math.random() * 1e4).toString(36) + made.length; o.t = Math.max(0, BT(base + rel)); made.push(o);
    }
    (M.cues = M.cues || []).push(...made); M.cues.sort((a, b) => a.t - b.t);
    made.sort((a, b) => a.t - b.t); ED.sel = new Set(made.map((c) => c.id)); ED.cue = made[made.length - 1].id; for (const c of made) ED.cueHide.delete(c.type);
  });
  const x = xOf(made[0].t); if (x < 0 || x > edc.clientWidth - 30) ED.t0 = Math.max(0, made[0].t - (edc.clientWidth * 0.2) / ED.pps);
  if (over) $('cueInfo').textContent = over + (over === 1 ? ' cue was' : ' cues were') + ' left out: after the end of the song.';
  if (items.length > room) $('cueInfo').textContent = 'Only ' + room + ' of ' + items.length + ' cues fitted (a song holds at most 500).';
}
const cueHere = () => cdBeatFns().idxAt(snapTime(A.now()));   // the playhead, on the Snap grid, as a beat position
function cueCopy() { const g = cueGrab(); if (g) { ED.clip = g.items; cueSync(); $('cueInfo').textContent = 'Copied ' + g.items.length + (g.items.length === 1 ? ' cue' : ' cues') + '. Move the playhead and press Paste.'; } }
function cuePaste() { if (ED.clip && ED.clip.length) cueInsert(ED.clip, cueHere()); }
function cueDup() {   // the copies start one bar after the first cue, or after the whole group (rounded up to the next bar) so they do not land on it
  const g = cueGrab(); if (!g) return;
  const bar = (M && M.bar) || 4, off = (Math.floor(g.span / bar + 1e-9) + 1) * bar;
  cueInsert(g.items, g.p0 + off);
}
function cueSelUI() {
  const n = cueSelIds().length;
  $('cueSelN').textContent = n > 1 ? '(' + n + ' selected)' : '(Ctrl/Shift + click adds)';
  $('cueSelN').parentElement.title = n > 1 ? 'Dragging, the bar and beat boxes and the arrows move them all. Other changes go to the selected cues of the same type as the main one, and the Text box only to the main one.' : 'Several cues: Ctrl or Shift + click adds one to the selection, Shift + drag on empty space boxes a part of the lane.';
  $('cueCopy').disabled = $('cueDup').disabled = !n; $('cueNone').disabled = n < 2; $('cuePaste').disabled = !(M && ED.clip && ED.clip.length); $('cueAll').disabled = !(M && M.cues && M.cues.length);
  tplRender(); $('tplIns').disabled = $('tplDel').disabled = !tplGet().length; $('tplSave').disabled = !n;
}
$('cueCopy').onclick = cueCopy; $('cuePaste').onclick = cuePaste; $('cueDup').onclick = cueDup;
function cueSelectAll() { if (!M || !M.cues) return; const ids = M.cues.filter((c) => !ED.cueHide.has(c.type)); if (!ids.length) return; ED.sel = new Set(ids.map((c) => c.id)); if (!ED.cue || !ED.sel.has(ED.cue)) ED.cue = ids[ids.length - 1].id; cueSync(); }
$('cueAll').onclick = cueSelectAll; $('cueNone').onclick = () => { ED.sel = new Set(ED.cue ? [ED.cue] : []); cueSync(); };
// templates: saved cues (or groups of cues) kept in this browser and added at the playhead
const TPL = { list: null };
function tplClean(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const t of a.slice(0, 60)) {
    if (!t || typeof t.name !== 'string' || !Array.isArray(t.cues)) continue;
    const cs = [];
    for (const c of t.cues.slice(0, 60)) { const q = c && typeof c === 'object' ? cleanCues([{ ...c, t: 0, id: 'x' }]) : null; if (q && q[0]) { const o = q[0]; delete o.id; delete o.t; o.rel = clamp(finite(c.rel, 0), 0, 4096); cs.push(o); } }
    const name = t.name.trim().slice(0, 40); if (cs.length && name) out.push({ name, cues: cs });
  }
  return out;
}
function tplGet() { if (!TPL.list) { try { TPL.list = tplClean(JSON.parse(localStorage.getItem('beatviewer.cuetpl') || '[]')); } catch (e) { TPL.list = []; } } return TPL.list; }
function tplPut() { try { localStorage.setItem('beatviewer.cuetpl', JSON.stringify(TPL.list)); } catch (e) { $('cueInfo').textContent = 'The browser would not store the template (storage is full or off).'; } }
function tplRender() {
  const sl = $('tplSel'), l = tplGet(), sig = l.map((t) => t.name + t.cues.length).join('|');
  if (sl.dataset.sig === sig) return; sl.dataset.sig = sig; const cur = sl.value; sl.innerHTML = '';
  if (!l.length) { const o = document.createElement('option'); o.textContent = '(none saved yet)'; o.value = ''; sl.appendChild(o); return; }
  l.forEach((t, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = t.name + (t.cues.length > 1 ? ' (' + t.cues.length + ' cues)' : ' (' + (CUE_TYPES[t.cues[0].type] || { name: '?' }).name + ')'); sl.appendChild(o); });
  if (cur && sl.querySelector('option[value="' + cur + '"]')) sl.value = cur;
}
$('tplSave').onclick = () => {
  const g = cueGrab(); if (!g) return;
  if (g.items.length > 60) { $('cueInfo').textContent = 'A template holds up to 60 cues; ' + g.items.length + ' are selected.'; return; }
  const first = cueById(ED.cue), dflt = g.items.length === 1 && first ? cueLabel(first) : 'My template';
  const name = (prompt('Name for this template:', dflt) || '').trim().slice(0, 40); if (!name) return;
  const t = tplClean([{ name, cues: g.items }])[0]; if (!t) return;
  const l = tplGet(), i = l.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
  if (i >= 0 && !confirm('A template called ' + l[i].name + ' already exists. Replace it?')) return;
  if (i >= 0) l[i] = t; else if (l.length >= 60) { $('cueInfo').textContent = 'You can keep up to 60 templates. Delete one first.'; return; } else l.push(t);
  tplPut(); $('tplSel').dataset.sig = ''; tplRender(); $('tplSel').value = String(i >= 0 ? i : l.length - 1); cueSelUI(); $('cueInfo').textContent = 'Saved the template ' + name + '.';
};
$('tplIns').onclick = () => { const t = tplGet()[+$('tplSel').value]; if (t) cueInsert(t.cues, cueHere()); };
$('tplDel').onclick = () => { const l = tplGet(), i = +$('tplSel').value, t = l[i]; if (!t || !confirm('Delete the template ' + t.name + '?')) return; l.splice(i, 1); tplPut(); $('tplSel').dataset.sig = ''; tplRender(); cueSelUI(); };
function cueSync() {   // (the Selected cue panel appears and disappears above the timeline: scroll by the same amount so the lanes stay under the mouse)
  const ed = $('ed'), t0 = ED.open && ed ? edc.getBoundingClientRect().top : null;
  cueSync0();
  if (t0 !== null) { const dt = edc.getBoundingClientRect().top - t0; if (Math.abs(dt) > 0.5) ed.scrollTop += dt; }
}
function cueSync0() {
  cueOwn();
  const c = cueById(ED.cue), box = $('cueSelBox');
  if (c && box.style.display === 'none') $('edPanes').scrollTop = 0;   // a cue was just selected: show its panel from the top
  for (const id of ['cueType', 'cueAdd']) $(id).disabled = !M;
  box.style.display = c ? 'inline-flex' : 'none';
  cueListRender(); cueSelUI();
  if (!c) { $('cueInfo').textContent = M && M.cues ? M.cues.length + (M.cues.length === 1 ? ' cue' : ' cues') : ''; return; }
  const put = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  const ty = c.type, hasText = ty === 'text' || ty === 'countdown';
  put('cueT2', ty); put('cueText', c.text || ''); put('cueDur', c.db > 0 ? c.db : c.dur || 3); put('cueDurU', c.db > 0 ? 'b' : 's'); put('cueCol', c.color || '#ffffff');
  put('cueLen', c.len || 5); put('cueMode', c.mode || 'count'); put('cueStep', c.step || 1); $('cueZero').checked = c.zero !== false;
  $('cueTextN').textContent = ty === 'countdown' ? 'Message at 0' : 'Text';
  $('cueTextL').style.display = hasText ? '' : 'none';
  $('cueDurL').style.display = ty === 'cut' || ty === 'clip' || ty === 'audio' || ty === 'trans' || ty === 'bg' || ty === 'size' ? 'none' : '';
  $('cueSzL').style.display = ty === 'size' ? 'inline-flex' : 'none';
  if (ty === 'size') {
    if (document.activeElement !== $('cueSz')) bgFill($('cueSz'), c.cs ? String(c.cs) : 'song', clipSizeOpts([['song', 'The song\u2019s own']]), (v) => v + ' %');
    if (document.activeElement !== $('cueSzP')) bgFill($('cueSzP'), c.cp || 'song', clipPosOpts([['song', 'The song\u2019s own']]), (v) => v);
    put('cueSzB', c.tb != null ? c.tb : 2);
  }
  $('cuePicL').style.display = ty === 'pic' ? 'inline-flex' : 'none';
  if (ty === 'pic') {
    if (document.activeElement !== $('cuePic')) bgFill($('cuePic'), c.pic, picOptions('(pick a picture)'), picLabel);
    if (document.activeElement !== $('cuePicP')) bgFill($('cuePicP'), c.pp || 'c', clipPosOpts([]), (v) => v);
    $('cuePicN').textContent = picProblem(c.pic) || (PIC.told === c.id ? PIC.note : ''); put('cuePicS', c.ps || 40); put('cuePicF', c.fade == null ? 0.3 : c.fade);
  }
  $('cueBgL').style.display = ty === 'bg' ? 'inline-flex' : 'none';
  if (ty === 'bg') {
    if (document.activeElement !== $('cueBg')) bgFill($('cueBg'), c.bg, bgOptions([['song', 'The song\u2019s own']]), bgLabel);
    put('cueBgK', c.kind || 'fade'); put('cueBgB', c.tb != null ? c.tb : 2); $('cueBgHide').checked = !!c.hide;
  }
  $('cueTrL').style.display = ty === 'trans' ? 'inline-flex' : 'none';
  if (ty === 'trans') { put('cueTrK', c.kind || 'fade'); put('cueTrMs', c.ms || ''); $('cueTrOnce').checked = !!c.once; }
  if (B.length > 1) { const p = beatPos(c.t), fl = Math.floor(p + 1e-6), rel = fl - M.down; put('cueBar', Math.floor(rel / M.bar) + 1); put('cueBt', +(mod(rel, M.bar) + 1 + (p - fl)).toFixed(2)); }
  const isClip = ty === 'clip';
  for (const id of ['cueVidL', 'cueBeatsL', 'cueFromL']) $(id).style.display = isClip ? '' : 'none';
  if (isClip) {
    const sel = $('cueVid'), val = c.group ? 'tag:' + c.group : c.vid || '', tags = allTags(), sig = videos.length + '|' + val + '|' + tags.join(',') + '|' + (videos.some((v) => vidKey(v.file) === c.vid) ? 1 : 0);
    if (sel.dataset.sig !== sig && document.activeElement !== sel) {
      sel.dataset.sig = sig; sel.innerHTML = '';
      const here = c.group ? tags.includes(c.group) : videos.some((v) => vidKey(v.file) === c.vid);
      if (!here) { const o = document.createElement('option'); o.value = val; o.textContent = c.group ? '(no clip has the tag ' + c.group + ')' : c.vid ? '(not loaded) ' + (c.vname || 'clip') : '(pick a clip)'; sel.appendChild(o); }
      for (const v of videos) { const o = document.createElement('option'); o.value = vidKey(v.file); o.textContent = v.name; sel.appendChild(o); }
      if (tags.length) { const og = document.createElement('optgroup'); og.label = 'Random clip from a group'; for (const t of tags) { const o = document.createElement('option'); o.value = 'tag:' + t; o.textContent = 'group: ' + t; og.appendChild(o); } sel.appendChild(og); }
      sel.value = val;
    }
    put('cueBeats', c.beats || 8); put('cueFrom', c.from != null ? c.from : '');
  }
  $('cueColL').style.display = ty === 'flash' || ty === 'strobe' || ty === 'tint' ? '' : 'none';
  const hasAmt = ty === 'shake' || ty === 'punch' || ty === 'tint';
  $('cueAmtL').style.display = hasAmt ? '' : 'none'; $('cueAmtN').textContent = ty === 'punch' ? 'Zoom' : ty === 'tint' ? 'Opacity' : 'Strength';
  if (hasAmt) put('cueAmt', c.amt == null ? (ty === 'punch' ? 0.15 : ty === 'tint' ? 0.35 : 0.5) : c.amt);
  $('cueRateL').style.display = ty === 'strobe' ? '' : 'none'; if (ty === 'strobe') put('cueRate', c.rate || 1);
  $('cueAudL').style.display = ty === 'audio' ? '' : 'none'; if (ty === 'audio') { put('cueLevel', c.level == null ? 100 : c.level); put('cueFade', c.fade == null ? 1 : c.fade); }
  $('cueLookL').style.display = ty === 'look' ? '' : 'none';
  if (ty === 'look') { const sl = $('cueLook'); if (!sl.options.length) for (const k of LOOK_KEYS) { const o = document.createElement('option'); o.value = k; o.textContent = LOOKS[k].name; sl.appendChild(o); } put('cueLook', c.look || 'invert'); }
  $('cueStyBtn').style.display = ty === 'text' ? '' : 'none'; $('cueStyBtn').setAttribute('aria-expanded', String(ED.styOpen)); $('cueStyBtn').innerHTML = ED.styOpen ? 'Text style &#9652;' : 'Text style &#9662;';
  $('cueStyBox').style.display = ty === 'text' && ED.styOpen ? 'inline-flex' : 'none';   // (the text style hides behind a button, so the panel stays short)
  if (ty === 'text') {
    put('cueFont', c.font || ''); put('cueSize', c.size != null ? c.size : ''); $('cueSize').placeholder = S.cdMsgSize; put('cueTxtCol', c.color || S.cdMsgColor);
    put('cueFx', c.fx || ''); put('cueFxc', c.fxc || S.cdFxColor); put('cueAnim', c.anim || ''); put('cueTPos', c.pos || 'auto'); $('cueCaps').checked = !!c.caps;
  }
  $('cueCdBox').style.display = ty === 'countdown' ? 'inline-flex' : 'none';
  $('cueStep').style.display = ty === 'countdown' && (c.mode || 'count') === 'count' ? '' : 'none';
  let where = fmtT1(c.t);
  if (B.length > 1) { const i = clamp(lowerBound(B, c.t - 0.01), 0, B.length - 1), rel = i - M.down; where += ' · bar ' + (Math.floor(rel / M.bar) + 1) + ', beat ' + (mod(rel, M.bar) + 1); }
  $('cueInfo').textContent = ty === 'bg' && c.bg !== 'song' && !bgReady(c.bg) ? where + ' \u00b7 this background is not loaded or cannot be played (Settings \u203a Video): the song\u2019s own shows instead' : where + (CUE_HINT[ty] ? ' · ' + CUE_HINT[ty] : ty === 'cut' ? ' · cuts on this beat' : isClip ? (c.group ? (pinCands(c).length ? ' · a random clip of the group plays here, looping if it is shorter' : ' · no playable clip has this tag: random clips play instead') : pinClip(c) ? ' · this clip plays here, looping if it is shorter' : pinWhy(c) + ': random clips play instead') : '');
}
$('cueSz').onchange = (e) => cueEdit((c) => { const v = +e.target.value; if (v) c.cs = v; else delete c.cs; });
$('cueSzP').onchange = (e) => cueEdit((c) => { if (e.target.value === 'song') delete c.cp; else c.cp = e.target.value; });
$('cueSzB').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); c.tb = Number.isFinite(v) ? clamp(v, 0, 64) : 2; });
$('cueBg').onchange = (e) => cueEdit((c) => { c.bg = e.target.value; });
$('cueBgHide').onchange = (e) => cueEdit((c) => { if (e.target.checked) c.hide = true; else delete c.hide; });
$('cueBgK').onchange = (e) => cueEdit((c) => { c.kind = e.target.value; });
$('cueBgB').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); c.tb = Number.isFinite(v) ? clamp(v, 0, 64) : 2; });
$('cueTrK').onchange = (e) => cueEdit((c) => { c.kind = e.target.value; });
$('cueTrMs').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); if (Number.isFinite(v) && v > 0) c.ms = clamp(Math.round(v), 40, 600); else delete c.ms; });
$('cueTrOnce').onchange = (e) => cueEdit((c) => { if (e.target.checked) c.once = true; else delete c.once; });
$('cueBar').onchange = $('cueBt').onchange = () => {   // an exact start: bar and beat (a fraction puts it between beats); with several selected the others move by the same distance
  const p = cueById(ED.cue), bar = Math.round(+$('cueBar').value), bt = parseFloat($('cueBt').value);
  if (!p || !Number.isFinite(bar) || !Number.isFinite(bt) || B.length < 2) return;
  const f = cdBeatFns(), tn = Math.max(0, BT(M.down + (bar - 1) * M.bar + (bt - 1))), want = f.idxAt(tn) - f.idxAt(p.t), dB = cueRoom(f, p, want);
  if (Math.abs(dB) < 1e-6) { cueSync(); return; }
  cueEdit((c) => { c.t = c === p && dB === want ? tn : Math.max(0, BT(f.idxAt(c.t) + dB)); }, 'all');
};
const cueRoom = (f, p, dB) => { const ps = [p, ...cueSelCues()].map((q) => f.idxAt(q.t)); return clamp(dB, Math.min(0, f.idxAt(0) - Math.min(...ps)), Math.max(0, f.idxAt(edDur()) - Math.max(...ps))); };   // how far the selection can go, back and on
const cueNudge = (dir) => {
  const p = cueById(ED.cue); if (!p || B.length < 2) return;
  const f = cdBeatFns(), st = ED.snap ? 1 / ED.snap : 0.25, pp = f.idxAt(p.t);
  const line = dir > 0 ? Math.floor(pp / st + 0.01) + 1 : Math.ceil(pp / st - 0.01) - 1;   // the next grid line, also from between two
  const dB = cueRoom(f, p, line * st - pp); if (Math.abs(dB) < 1e-6) return;
  cueEdit((c) => { c.t = Math.max(0, BT(f.idxAt(c.t) + dB)); }, 'all');
};
$('cueNL').onclick = () => cueNudge(-1); $('cueNR').onclick = () => cueNudge(1);
// the list of every cue (also the way to reach one that is hidden under others), with type filters
function cueListRender() {
  const box = $('cueList'), cues = (M && M.cues) || [];
  const sig = cues.map((c) => c.id + ':' + c.type + ':' + c.t.toFixed(3) + ':' + cueLabel(c)).join('|') + '#' + ED.cue + '#' + cueSelIds().join(',') + '#' + [...ED.cueHide].join(',') + '#' + (M ? M.down + ',' + M.bar + ',' + B.length : '');
  if (box.dataset.sig === sig) return; box.dataset.sig = sig;
  const had = box.contains(document.activeElement);
  $('cueListN').textContent = cues.length ? '(' + cues.length + ')' : '';
  const counts = {}; for (const c of cues) counts[c.type] = (counts[c.type] || 0) + 1;
  const ch = $('cueChips'); ch.innerHTML = '';
  for (const ty of ED.cueHide) if (!(ty in counts) && CUE_TYPES[ty]) counts[ty] = 0;   // a hidden type always keeps its button, so it can be shown again
  if (Object.keys(counts).length > 1 || ED.cueHide.size) for (const ty in counts) {
    const b = document.createElement('button'); b.className = ED.cueHide.has(ty) ? '' : 'on'; b.title = 'Show or hide ' + CUE_TYPES[ty].name + ' cues in the lane and this list';
    b.innerHTML = '<i style="background:' + CUE_TYPES[ty].col + '"></i>' + CUE_TYPES[ty].name + ' ' + counts[ty];
    b.onclick = () => { if (ED.cueHide.has(ty)) ED.cueHide.delete(ty); else { ED.cueHide.add(ty); cueSelIds(); for (const c of (M && M.cues) || []) if (c.type === ty) ED.sel.delete(c.id); if (ED.cue && !ED.sel.has(ED.cue)) ED.cue = ED.sel.size ? [...ED.sel].pop() : null; } cueSync(); };
    ch.appendChild(b);
  }
  const keepTop = box.scrollTop; box.innerHTML = '';
  for (const c of cues) {
    if (ED.cueHide.has(c.type)) continue;
    const b = document.createElement('button'); b.className = 'cl' + (c.id === ED.cue ? ' sel' : ED.sel.has(c.id) ? ' in' : ''); b.dataset.id = c.id;
    const tt = document.createElement('span'); tt.className = 't'; tt.textContent = fmtT1(c.t) + (B.length > 1 && M ? ' · bar ' + (Math.floor((clamp(lowerBound(B, c.t - 0.01), 0, B.length - 1) - M.down) / M.bar) + 1) : '');
    const sw = document.createElement('i'); sw.style.background = CUE_TYPES[c.type].col;
    const lb = document.createElement('span'); lb.textContent = cueLabel(c);
    const x = document.createElement('span'); x.className = 'x'; x.textContent = '\u2715'; x.title = 'Delete this cue';
    b.append(sw, tt, lb, x); box.appendChild(b);
  }
  box.scrollTop = keepTop;
  if (had) { const sel = box.querySelector('.sel'); if (sel) sel.focus({ preventScroll: true }); }
  const se = box.querySelector('.sel'); if (se) { const br = box.getBoundingClientRect(), sr = se.getBoundingClientRect(); if (sr.top < br.top) box.scrollTop -= br.top - sr.top; else if (sr.bottom > br.bottom) box.scrollTop += sr.bottom - br.bottom; }   // keep the selected row in view
}
$('cueList').addEventListener('mousedown', (e) => { const b = e.target.closest('.cl'); CQ.down = b ? { b, id: b.dataset.id } : null; });
$('cueList').addEventListener('mouseup', (e) => {   // leaving a text box saves it and draws the list again, between the press and the release: the browser then sends no click
  const d = CQ.down, b = e.target.closest('.cl'); CQ.down = null;
  if (d && b && !d.b.isConnected && b.dataset.id === d.id && e.button === 0) e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
});
$('cueList').addEventListener('click', (e) => {
  const b = e.target.closest('.cl'); if (!b) return; const c = cueById(b.dataset.id); if (!c) return;
  if (e.target.classList.contains('x')) { ED.cue = c.id; ED.sel = new Set([c.id]); cueDelete(); return; }
  if (e.ctrlKey || e.metaKey) { cueToggle(c.id); cueSync(); return; }
  if (e.shiftKey && ED.cue) {   // a range of rows, from the main cue to this one
    const ids = [...$('cueList').querySelectorAll('.cl')].map((r) => r.dataset.id), a = ids.indexOf(ED.cue), z = ids.indexOf(c.id);
    if (a >= 0 && z >= 0) { ED.sel = new Set(ids.slice(Math.min(a, z), Math.max(a, z) + 1)); ED.cue = c.id; cueSync(); return; }
  }
  ED.cue = c.id; ED.sel = new Set([c.id]);
  if (A.buf) { A.seek(heardAt(c.t)); V.reset(); }
  const x = xOf(c.t); if (x < 0 || x > edc.clientWidth - 30) ED.t0 = Math.max(0, c.t - (edc.clientWidth * 0.2) / ED.pps);
  cueSync();
});
$('cueList').addEventListener('keydown', (e) => {   // up / down step through the cues (left / right keep seeking the song)
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  const rows = [...$('cueList').querySelectorAll('.cl')], i = rows.findIndex((r) => r.classList.contains('sel') || r === document.activeElement), n = rows[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, rows.length - 1)];
  e.preventDefault(); e.stopPropagation(); if (n) n.click();
});
$('cueAdd').onclick = () => cueAddAt(A.now());
$('cueDel').onclick = cueDelete;
$('cueT2').onchange = (e) => cueEdit((c) => {
  const ty = e.target.value; for (const k of ['text', 'dur', 'db', 'kind', 'once', 'ms', 'color', 'len', 'mode', 'step', 'zero', 'vid', 'vname', 'beats', 'from', 'group', 'amt', 'rate', 'look', 'level', 'fade', 'bg', 'hide', 'tb', 'cs', 'cp', 'pic', 'ps', 'pp', ...TXT_KEYS]) delete c[k];
  c.type = ty; Object.assign(c, cueDefaults(ty));
});
$('cueVid').onchange = (e) => cueEdit((c) => {
  const val = e.target.value;
  if (val.startsWith('tag:')) { c.group = val.slice(4); c.vid = ''; c.vname = 'group: ' + c.group; }
  else { delete c.group; c.vid = val; const v = videos.find((x) => vidKey(x.file) === c.vid); if (v) c.vname = v.name; }
});
$('cueBeats').onchange = (e) => cueEdit((c) => { c.beats = clamp(Math.round(+e.target.value) || 8, 1, 512); });
$('cueFrom').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); if (Number.isFinite(v) && v >= 0) c.from = v; else delete c.from; });
$('cueDur').onchange = (e) => cueEdit((c) => { if (c.db > 0) c.db = clamp(Math.round((+e.target.value || 4) * 100) / 100, 0.25, 512); else c.dur = clamp(+e.target.value || 3, 0.1, 120); });
$('cueDurU').onchange = (e) => cueEdit((c) => {   // switching the unit keeps the length (to the nearest quarter beat / tenth of a second)
  if (e.target.value === 'b') { if (!(c.db > 0)) { const f = cdBeatFns(), n = B.length > 1 ? f.idxAt(c.t + (c.dur || 3)) - f.idxAt(c.t) : (c.dur || 3) / 0.5; c.db = clamp(Math.round(n * 4) / 4, 0.25, 512); delete c.dur; } }
  else if (c.db > 0) { c.dur = clamp(Math.round(cueDur(c) * 10) / 10, 0.1, 120); delete c.db; }
});
$('cueCol').onchange = (e) => cueEdit((c) => { c.color = e.target.value; });
$('cueAmt').onchange = (e) => cueEdit((c) => { c.amt = clamp(+e.target.value || 0.5, 0.02, 1); });
$('cueRate').onchange = (e) => cueEdit((c) => { c.rate = +e.target.value || 1; });
$('cueLook').onchange = (e) => cueEdit((c) => { c.look = e.target.value; });
$('cueLevel').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); c.level = Number.isFinite(v) ? clamp(Math.round(v), 0, 100) : 100; });
$('cueFade').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); c.fade = Number.isFinite(v) ? clamp(v, 0, 30) : 1; });
const cueStyOrDel = (key, val) => cueEdit((c) => { if (val === '' || val == null || val === false) delete c[key]; else c[key] = val; });
$('cueFont').onchange = (e) => cueStyOrDel('font', e.target.value);
$('cueSize').onchange = (e) => { const v = parseFloat(e.target.value); cueStyOrDel('size', Number.isFinite(v) ? clamp(v, 2, 24) : ''); };
$('cueTxtCol').onchange = (e) => cueStyOrDel('color', e.target.value);
$('cueFx').onchange = (e) => cueStyOrDel('fx', e.target.value);
$('cueFxc').onchange = (e) => cueStyOrDel('fxc', e.target.value);
$('cueAnim').onchange = (e) => cueStyOrDel('anim', e.target.value);
$('cueTPos').onchange = (e) => cueStyOrDel('pos', e.target.value === 'auto' ? '' : e.target.value);
$('cueCaps').onchange = (e) => cueStyOrDel('caps', e.target.checked);
$('cueStyReset').onclick = () => cueEdit((c) => { for (const k of TXT_KEYS) delete c[k]; });
$('cueLen').onchange = (e) => cueEdit((c) => { c.len = clamp(Math.round(+e.target.value) || 1, 1, 99); });
$('cueMode').onchange = (e) => cueEdit((c) => { c.mode = e.target.value === 'secs' ? 'secs' : e.target.value === 'time' ? 'time' : 'count'; });
$('cueStep').onchange = (e) => cueEdit((c) => { c.step = e.target.value === 'bar' ? 'bar' : +e.target.value; });
$('cueZero').onchange = (e) => cueEdit((c) => { c.zero = e.target.checked; });
let cueTxtSnap = null;
$('cueText').onfocus = () => { cueTxtSnap = M ? snapOf() : null; };
$('cueText').oninput = (e) => { const c = cueById(ED.cue); if (c) { c.text = e.target.value.slice(0, 120); persistMap(); cueListRender(); } };
$('cueText').onchange = () => { if (cueTxtSnap && cueTxtSnap !== snapOf()) pushUndo(cueTxtSnap); cueTxtSnap = M && document.activeElement === $('cueText') ? snapOf() : null; };   // (Enter leaves the box focused: what is typed next is another step)
// ---- playback: everything a cue changes about the picture, as a function of song time (shared by the live window and the video export)
const CU = { key: '', had: false };
function cueState(now) {   // flash / strobe / black out / tint / shake / zoom punch / look / message cues at song time `now`
  let fl = 0, flc = '#ffffff', bk = 0, sx = 0, sy = 0, ss = 1, punch = 1, ta = 0, tc = '#ff3b5c', look = null;
  const txs = [], pics = [];
  if (M && M.cues) {
    for (const c of M.cues) {
      if (c.t > now) break;
      const q = now - c.t, d = c.db > 0 ? cueDur(c) : c.dur || 0;
      if (q >= d) continue;
      const ty = c.type;
      if (ty === 'flash') { const v = Math.pow(1 - q / d, 2) * 0.9; if (v > fl) { fl = v; flc = c.color || '#ffffff'; } }
      else if (ty === 'strobe') { if (B.length > 1) { const ph = mod(cdBeatFns().idxAt(now) * (c.rate || 1), 1), v = 0.85 * Math.pow(1 - ph, 2.2); if (v > fl) { fl = v; flc = c.color || '#ffffff'; } } }
      else if (ty === 'black') bk = Math.max(bk, clamp(Math.min(q / Math.min(0.15, d / 3), (d - q) / Math.min(0.4, d / 3)), 0, 1));
      else if (ty === 'shake') {
        const e = Math.pow(1 - q / d, 1.3) * (c.amt == null ? 0.5 : c.amt) * 0.03;
        sx += e * (Math.sin(now * 61.7) + 0.6 * Math.sin(now * 37.3 + 1.1)); sy += e * (Math.sin(now * 53.1 + 2) + 0.6 * Math.sin(now * 29.9 + 0.4)); ss = Math.max(ss, 1 + 2.4 * e);
      }
      else if (ty === 'punch') punch *= 1 + (c.amt == null ? 0.15 : c.amt) * Math.pow(1 - q / d, 2);
      else if (ty === 'tint') { const a = (c.amt == null ? 0.35 : c.amt) * clamp(Math.min(q / 0.12, (d - q) / Math.min(0.4, d / 3)), 0, 1); if (a > ta) { ta = a; tc = c.color || '#ff3b5c'; } }
      else if (ty === 'look') { if (LOOKS[c.look]) look = c.look; }
      else if (ty === 'text' && c.text) txs.push(c);
      else if (ty === 'pic' && c.pic) { const f = Math.min(c.fade == null ? 0.3 : c.fade, d / 2); pics.push({ c, a: f > 0 ? clamp(Math.min(q, d - q) / f, 0, 1) : 1 }); }
    }
  }
  return { fl, flc, bk, sx, sy, ss, punch, tint: { a: ta, c: tc }, look, txs, pics };
}
function cueUpdate(now) {
  const cs = cueState(now), { fl, flc, bk } = cs;
  const key = fl.toFixed(3) + flc + '|' + bk.toFixed(3) + '|' + cs.tint.a.toFixed(3) + cs.tint.c;
  if (key !== CU.key) { CU.key = key; $('cueFlash').style.opacity = fl; $('cueFlash').style.background = flc; $('cueBlack').style.opacity = bk; $('cueTint').style.opacity = cs.tint.a; $('cueTint').style.background = cs.tint.c; }
  cueTxtUpdate(now, cs.txs); picFrame(now, cs.pics);
}
// message cues: drawn on one overlay canvas, by the same function the video export uses
function cueTxtView(c, t) {   // the text and its animation (scale, shift in em, opacity) at song time t
  const q = t - c.t, d = cueDur(c), kind = c.anim || S.cdMsgAnim, fo = Math.min(0.6, d * 0.3), k = easeOut(q / 0.35);
  let text = c.caps ? c.text.toUpperCase() : c.text, sc = 1, dy = 0, chars = -1;
  const mo = clamp(Math.min(q / 0.2, (d - q) / fo), 0, 1);
  if (kind === 'zoom') sc = 0.6 + 0.4 * k;
  else if (kind === 'slide') dy = (1 - k) * 0.9;
  else if (kind === 'bounce') { const x = clamp(q / 0.55, 0, 1); sc = x >= 1 ? 1 : 1 - Math.pow(1 - x, 3) * Math.cos(x * Math.PI * 3); }
  else if (kind === 'drop') dy = -(1 - easeOut(q / 0.45)) * 1.8;
  else if (kind === 'type') chars = Math.floor(q * 22);
  else if (kind === 'words' && B.length > 1) {
    const words = text.split(/\s+/).filter(Boolean), pos = beatPos(t, 0) - beatPos(c.t, 0.1) + 0.02, i = clamp(Math.floor(pos), 0, Math.max(0, words.length - 1));
    text = words[i] || ''; sc = 1 + 0.35 * Math.pow(1 - clamp((pos - Math.floor(pos)) / 0.35, 0, 1), 2);
  }
  else if (kind === 'pulse' && B.length > 1) { const p = cdBeatFns().idxAt(t); sc = 1 + 0.14 * Math.pow(1 - (p - Math.floor(p)), 3); }
  return { text, sc, dy, mo, chars };
}
function cueTxtDraw(g, txs, t, lw, lh, k, cdUp) {   // g is scaled so that 1 unit = 1 px of a lw x lh live window; k = output pixels per unit (for shadow blur)
  const P = cdPos(lw, lh, bbH());
  for (const c of txs) {
    const f = CD_FONTS[c.font || S.cdFont] || CD_FONTS.sans, px = ((c.size || S.cdMsgSize) * lh) / 100, v = cueTxtView(c, t);
    if (!v.text || v.mo <= 0) continue;
    const fullText = c.caps ? c.text.toUpperCase() : c.text, mm = expMeasure(g, v.chars >= 0 ? fullText : v.text, px, f[0], f[1], 0.92 * lw), full = mm.lines;
    const own = c.pos && c.pos !== 'auto';
    const cx = own ? lw / 2 : clamp(P.cx, mm.w / 2 + 12, Math.max(mm.w / 2 + 12, lw - mm.w / 2 - 12));
    const cy = own ? (c.pos === 'top' ? 0.14 * lh : c.pos === 'middle' ? 0.5 * lh : lh - (S.showBar ? bbH() : 0) - 0.1 * lh) : Math.max(px * 0.6, P.my - (cdUp ? px * 1.25 : 0));
    const st = { family: f[0], weight: f[1], color: c.color || S.cdMsgColor, alpha: v.mo, sc: v.sc, ...expCdFx(px * v.sc, k, c.fxc || null, c.fx || null) };
    if (v.chars < 0) { expLines(g, full, cx, cy + v.dy * px, px, st); continue; }
    // typewriter: lay out the whole text, show only the first `chars` letters of each line from its left edge
    const L = 1.05 * px; let left = v.chars;
    full.forEach((ln, j) => {
      const part = ln.slice(0, Math.max(0, Math.min(ln.length, left))); left -= ln.length + 1; if (!part) return;
      g.save(); g.font = f[1] + ' ' + px + 'px ' + f[0]; const w = g.measureText(ln).width; g.restore();
      expLines(g, [part], cx - w / 2, cy + v.dy * px + (j - (full.length - 1) / 2) * L, px, { ...st, align: 'left' });
    });
  }
}
function cueTxtUpdate(now, txs) {
  const cv = $('cueTxt'), dpr = window.devicePixelRatio || 1, W = innerWidth, H = innerHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); CU.had = true; }
  const g = cv.getContext('2d');
  if (!txs.length) { if (CU.had) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); CU.had = false; } return; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  cueTxtDraw(g, txs, now, W, H, dpr, CD.msg.style.display === 'block'); CU.had = true;
}

