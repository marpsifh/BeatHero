/* ============================================================ the editor's Clips lane and Clips tab (songs with a fixed clip order) */
// The lane only draws the plan (ordSegs). What changes it is in the clip order part: ordChoose, ordSwap, ordOther.
// The selected cut is ED.ocr, its number r; ED.oct, its time, finds it again when an Undo has given it another number.
// (Only function declarations here, and handlers.)
function ordView() {   // the plan, for drawing. The last one will do while a beat is dragged, and for a moment while clips are being read: making a new one every time would stutter
  if (!ORDER.segs && ORDER.last && ORDER.lastM === M && (ED.drag || performance.now() < ORDER.lastT)) return ORDER.last;
  const z = performance.now(), had = !!ORDER.segs; ORDER.lastM = M; ORDER.last = ordSegs(); if (!had) ORDER.lastT = performance.now() + 8 * (performance.now() - z); return ORDER.last;
}
function ordUnder(t) {   // the cut that is on screen at song time t, in what is drawn
  const G = ordView(); if (!G.length || t < 0 || t > edDur()) return null;
  let lo = 0, hi = G.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (G[m].t0 <= t) lo = m; else hi = m - 1; }
  return G[lo];
}
function ordSel() {   // the selected cut
  if (ED.ocm !== M) { ED.ocm = M; ED.ocr = null; ordTell(''); }   // (it belongs to one song)
  if (ED.ocr == null || !ordOn()) return null;
  const G = ordView(), s = G.find((x) => x.e.r === ED.ocr) || G.find((x) => Math.abs(x.t0 - ED.oct) < 0.02) || null;
  if (s) { ED.ocr = s.e.r; ED.oct = s.t0; } return s;
}
function ordLane(g2, W, X, ta, tb) {
  const [y0, y1] = LN.clip, mid = y0 + 18; g2.font = '11px system-ui,sans-serif';
  if (!ordOn()) { g2.fillStyle = LANE_HINT; g2.fillText('Clips: picked anew each time. Click here and tick Fixed clip order to choose them yourself', 8, mid); return; }
  const G = ordView(), dur = edDur(), sel = ordSel(), d = ED.drag && ED.drag.type === 'oclip' && ED.drag.past ? ED.drag : null;
  if (!G.length) { g2.fillStyle = LANE_HINT; g2.fillText('Clips: none loaded', 8, mid); return; }
  const first = ta > 0 ? ordUnder(Math.min(ta, dur)) : G[0];
  for (let i = first ? first.i : 0; i < G.length && G[i].t0 <= Math.min(tb, dur); i++) {
    const s = G[i], x0 = X(s.t0), w = X(Math.min(s.t1, dur)) - x0, gap = w > 4 ? 1 : 0, lost = s.e.state === 'missing';
    g2.globalAlpha = s.pin ? 0.45 : 1; g2.fillStyle = tagCol(s.clip.name); g2.fillRect(x0 + gap, y0 + 3, Math.max(1, w - 2 * gap), y1 - y0 - 6); g2.globalAlpha = 1;
    if (lost) { g2.strokeStyle = '#ff7b7b'; g2.lineWidth = 1.5; g2.setLineDash([4, 3]); g2.strokeRect(x0 + 1.5, y0 + 3.5, Math.max(1, w - 3), y1 - y0 - 7); g2.setLineDash([]); }
    if (w > 8 && s.e.i >= 0 && M.order.list[s.e.i] && M.order.list[s.e.i].h && !s.pin) { g2.fillStyle = '#fff'; g2.fillRect(x0 + 2, y0 + 3, 3, y1 - y0 - 6); }
    if (w > 26) { g2.save(); g2.beginPath(); g2.rect(x0, y0, w - 3, y1 - y0); g2.clip(); g2.fillStyle = '#fff'; g2.fillText((s.pin ? '\u{1F4CC} ' : lost ? '? ' : '') + s.clip.name, Math.max(x0, 0) + 8, mid); g2.restore(); }
    if (s === sel || (d && d.to === s.e.r && d.to !== d.r)) { g2.strokeStyle = s === sel ? '#fff' : '#ffcf33'; g2.lineWidth = 2; g2.strokeRect(x0 + 1, y0 + 2, Math.max(2, w - 2), y1 - y0 - 4); }
  }
  if (d && ED.mx >= 0) { const w = Math.min(180, g2.measureText(d.name).width + 14); g2.fillStyle = 'rgba(0,0,0,.8)'; g2.fillRect(ED.mx + 10, y0 + 4, w, 18); g2.fillStyle = '#ffcf33'; g2.save(); g2.beginPath(); g2.rect(ED.mx + 10, y0, w - 4, y1 - y0); g2.clip(); g2.fillText(d.name, ED.mx + 17, mid - 1); g2.restore(); }
}
function ordDown(e, x, t) {   // a press in the lane: select; left drag: swap; right: another clip
  const s = ordOn() ? ordUnder(t) : null; if (!s || (e.button !== 0 && e.button !== 2)) return;
  if (ED.ocr !== s.e.r) ordTell('');
  ED.ocm = M; ED.ocr = s.e.r; ED.oct = s.t0; ordNote();
  if (e.button === 2) ordDo(ordOther(s.e.r)); else ED.drag = { type: 'oclip', r: s.e.r, to: null, x0: x, name: s.clip.name, past: false, pin: !!s.pin };
}
function ordTell(t) { $('ordMsg').textContent = t || ''; }
async function ordDo(p) {   // carry out an action and say when it could not be done
  const r0 = ED.ocr; ordTell(p && p.then ? 'Opening the clip…' : ''); const x = await p;
  ordTell(x && typeof x === 'object' ? x.why : x); if (x && x.r != null && ED.ocr === r0) ED.ocr = x.r;
  ordNote(); return x;
}
function ordPanel() {   // the Clips tab
  const on = ordOn(), s = on ? ordSel() : null, can = !!s && !s.pin, G = on ? ordView() : [];
  $('ordSelBox').style.display = on ? '' : 'none'; $('ordTip').style.display = on ? '' : 'none';
  let t = 'Click a cut in the Clips lane';
  if (s) {
    const p = Math.max(0, Math.floor(s.k + 1e-6)), en = s.e.i >= 0 && M.order.list[s.e.i];
    t = fmtT(s.t0) + (s.i ? ' \u00b7 bar ' + (Math.floor((p - M.down) / M.bar) + 1) + ', beat ' + (mod(p - M.down, M.bar) + 1) : ' \u00b7 the opening') + ' \u00b7 ' + s.clip.name;
    if (s.pin) t += ' \u00b7 ' + ORD_PIN; else if (s.e.state === 'missing' && en) t += ' \u00b7 stands in for ' + ordName(M.order.clips[en.c][0]); else if (en && en.h) t += ' \u00b7 chosen by you';
  }
  $('ordWhere').textContent = t;
  $('ordPrev').disabled = !can || !s.i; $('ordNext').disabled = !can || s.i >= G.length - 1; $('ordOther').disabled = !can;
  $('ordPick').style.display = can ? '' : 'none'; if (can) ordTiles(s);
}
function ordTiles(s) {   // clips to choose from: as many as fit a short list, the rest is found by typing
  const box = $('ordList'), q = $('ordQ').value.trim().toLowerCase(), grp = groupAtTime(s.t0 + 0.001) || ''; if (!box.offsetParent) return;
  const sig = [s.e.r, ORDER.v, q, videos.length, grp, s.clip.name].join('|'); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
  const uses = new Map(); for (const x of ordView()) uses.set(x.clip, (uses.get(x.clip) || 0) + 1);
  const ok = V.pool('').ok, words = q.split(/\s+/).filter(Boolean), hit = ok.filter((v) => { const n = (v.name + ' ' + vTags(v).join(' ')).toLowerCase(); return words.every((w) => n.includes(w)); });
  if (grp) { const inG = (v) => (vTags(v).includes(grp) ? 0 : 1); hit.sort((a, b) => inG(a) - inG(b)); }   // (the painted group's clips first)
  if (!ORDER.io) ORDER.io = new IntersectionObserver((es) => { for (const e of es) { e.target.__vis = e.isIntersecting; if (e.isIntersecting && !e.target.classList.contains('has') && !e.target.classList.contains('none')) thumbQueue(e.target.__v); } }, { root: box, rootMargin: '0px 200px' });
  const at = box.dataset.at === s.e.r + '|' + q ? box.scrollLeft : 0; box.dataset.at = s.e.r + '|' + q;
  ORDER.io.disconnect(); box.innerHTML = '';
  for (const v of hit.slice(0, 50)) {
    const b = document.createElement('button'), th = document.createElement('div'), nm = document.createElement('span'), n = uses.get(v) || 0; b.className = 'ordT' + (v === s.clip ? ' sel' : ''); b.__clip = v;
    b.title = v.name + '\n' + (n ? 'Used ' + n + (n === 1 ? ' time' : ' times') + ' in this song' : 'Not used in this song');
    th.className = 'vthumb'; th.dataset.vk = thKey(v); th.__v = v; nm.textContent = v.name; b.append(th, nm);
    const c = TH.mem.get(thKey(v)); if (c) thumbPaint(th, c); else ORDER.io.observe(th);
    b.onclick = () => ordDo(ordChoose(ED.ocr, v)); box.appendChild(b);
  }
  box.scrollLeft = at;   // (after a choice it stays where it was scrolled to)
  $('ordMore').textContent = !hit.length ? 'No clip found' : hit.length > 50 ? 'The first 50 of ' + hit.length + '. Type a part of the name or a tag to find others' : '';
}
$('ordQ').oninput = () => ordPanel();
$('ordQ').onkeydown = (e) => { if (e.key === 'Enter' && $('ordQ').value.trim()) { const b = $('ordList').firstElementChild; if (b) b.click(); } else if (e.key === 'Escape') { $('ordQ').value = ''; $('ordQ').blur(); ordPanel(); } };
$('ordPrev').onclick = () => ordStepSwap(-1); $('ordNext').onclick = () => ordStepSwap(1);
$('ordOther').onclick = () => { if (ED.ocr != null) ordDo(ordOther(ED.ocr)); };
function ordStepSwap(d) { const s = ordSel(), n = s && ordView()[s.i + d]; if (n) ordDo(ordSwap(s.e.r, n.e.r)); }
