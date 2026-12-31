/* ============================================================ video beat-map editor */
const vidKey = (f) => 'video|' + f.name + '|' + f.size;
const VCH = 170, VL = { ruler: [0, 22], wave: [22, 88], marks: [88, 170] };
const VE = { open: false, idx: -1, clip: null, map: null, url: null, t0: 0, pps: 40, follow: true, sel: -1, drag: null, undo: [], redo: [], peaks: null, mx: -1, my: -1, lastT: 0, saveT: 0, click: false };
const vev = $('veV'), vec = $('veCv'), vedEl = $('ved');
const veDur = () => (isFinite(vev.duration) ? vev.duration : 0);
const vtOf = (x) => VE.t0 + x / VE.pps, vxOf = (t) => (t - VE.t0) * VE.pps;
function veLayout() { const w1 = VE.peaks ? 88 : 46; VL.wave[1] = w1; VL.marks[0] = w1; }   // until a waveform exists its lane is only a thin strip, which leaves more room for the marks
const vlaneAt = (y) => { veLayout(); for (const k in VL) if (y >= VL[k][0] && y < VL[k][1]) return k; return null; };
const veFps = () => +$('veFps').value || 30;
const veSnapT = (t) => ($('veSnapF').checked ? Math.round(t * veFps()) / veFps() : t);
const veMsg = (t) => { const e = $('veInfo'); e.textContent = t || ''; clearTimeout(veMsg.t); if (t && !t.endsWith('\u2026')) veMsg.t = setTimeout(() => { e.textContent = ''; }, 9000); };   // messages go away by themselves, except progress ones ("Decoding audio…"), which stay until the next message replaces them
const veHoverSet = (t) => { const e = $('veHover'); if (e.textContent !== t) e.textContent = t; };   // the time under the mouse has a place of its own, so it never wipes a message
const veSaveSet = (t) => { const e = $('veSave'); e.textContent = t; e.dataset.s = t === 'saved' ? 'ok' : t === 'saving…' ? 'busy' : t ? 'bad' : ''; };
const veTimeFmt = (t) => { const c = Math.round(Math.max(0, t || 0) * 100); return Math.floor(c / 6000) + ':' + ((c % 6000) / 100).toFixed(2).padStart(5, '0'); };
const veMinPps = () => Math.max(1, (vec.clientWidth / (veDur() || 60)) * 0.98);   // the most zoomed out: the whole clip across the timeline
function veFit() { VE.pps = veMinPps(); VE.t0 = 0; VE.fit = true; }
function veZoom(f) {   // around the playhead when it is on screen, else the middle
  const W = vec.clientWidth, xp = vxOf(vev.currentTime || 0), ax = xp >= 0 && xp <= W ? xp : W / 2, tc = vtOf(ax);
  VE.pps = clamp(VE.pps * f, veMinPps(), 1500); VE.t0 = tc - ax / VE.pps; VE.fit = VE.pps <= veMinPps() * 1.001; if (VE.fit) VE.t0 = 0;
}
function veAutoSet(on) {
  vedEl.classList.toggle('auto', on); const b = $('veAutoBtn'); b.setAttribute('aria-expanded', on ? 'true' : 'false'); b.innerHTML = on ? 'Automatic marks &#9652;' : 'Automatic marks &#9662;';
  try { localStorage.setItem('beatviewer.veAuto', on ? '1' : '0'); } catch (e) { /* storage blocked: it just starts closed next time */ }
}
const newVMap = (clip) => ({ v: 1, type: 'video', name: clip.file.name, size: clip.file.size, duration: 0, beats: [], land: 'grid', in: null, out: null, fps: 30, bpm: null, source: 'manual' });

function veOpen(idx) {
  if (videos[idx] && videos[idx].photo) { setMsg('A photo has no beat map'); setTimeout(() => setMsg(''), 1500); return; }
  if (idx < 0 || idx >= videos.length) { setMsg('Load some videos first'); setTimeout(() => setMsg(''), 1200); return; }
  A.init(); A.pause(); V.pause(); updatePlayBtn();
  if (ED.open) edToggle(false);
  VE.open = true; vedEl.classList.remove('hidden'); $('libPanel').classList.add('hidden'); $('setPanel').classList.add('hidden');
  veFillSel(); veLoad(idx); requestAnimationFrame(veLoop);
}
function veFillSel() {   // the clip list of the editor (again after files were added or removed: the positions change)
  const sel = $('veSel'); sel.innerHTML = '';
  videos.forEach((v, i) => { if (v.photo) return; const o = document.createElement('option'); o.value = i; o.textContent = v.name; sel.appendChild(o); });
  if (VE.clip && videos.includes(VE.clip)) { VE.idx = videos.indexOf(VE.clip); sel.value = VE.idx; }
}
function veLoad(idx) {
  VE.drag = null;
  VE.det = (VE.det || 0) + 1;
  VE.idx = idx; VE.clip = videos[idx]; $('veSel').value = idx;
  if (!VE.clip.mapDone && VE.clip.mapP) { const c0 = VE.clip; c0.mapP.then(() => { if (VE.open && VE.clip === c0 && !VE.undo.length) veLoad(VE.idx); }); }   // the stored map was still being read: load again once it is here
  if (VE.url) URL.revokeObjectURL(VE.url);
  VE.url = URL.createObjectURL(VE.clip.file); vev.pause(); vev.src = VE.url; vev.muted = true;
  VE.map = VE.clip.map ? JSON.parse(JSON.stringify(VE.clip.map)) : newVMap(VE.clip);
  VE.undo = []; VE.redo = []; VE.sel = -1; VE.peaks = null; veMsg('');
  $('veFps').value = String(VE.map.fps || 30); $('veLand').value = VE.map.land || 'grid';
  veSaveSet(VE.clip.map ? 'saved' : '');
  vev.onloadedmetadata = async () => {
    if (vev.duration === Infinity) { const c0 = VE.clip; await expTrueDur(vev); if (!VE.open || VE.clip !== c0) return; vev.currentTime = 0; }   // (a recorded clip that does not say how long it is)
    VE.map.duration = vev.duration; const W = vec.clientWidth;
    VE.pps = vev.duration <= 120 ? Math.max(2, (W / vev.duration) * 0.98) : W / 60; VE.t0 = 0; VE.fit = vev.duration <= 120; veSyncFields();
  };
  veSyncFields();
}
function veClose() {
  if (!VE.open) return;
  VE.open = false; VE.det = (VE.det || 0) + 1; vedEl.classList.add('hidden'); vev.pause();
  if (VE.url) { URL.revokeObjectURL(VE.url); VE.url = null; } vev.removeAttribute('src'); vev.load();   // load(): let go of the decoded video
  V.onSeek(); V.reset();
}
function veSyncFields() {
  const m = VE.map; if (!m) return;
  const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
  let bpm = m.bpm;
  if (m.beats.length > 2) { const iv = []; for (let i = 1; i < m.beats.length; i++) iv.push(m.beats[i] - m.beats[i - 1]); iv.sort((a, b) => a - b); bpm = 60 / iv[iv.length >> 1]; }
  set('veBpm', bpm ? (+bpm).toFixed(2) : ''); set('veFirst', m.beats.length ? m.beats[0].toFixed(3) : '0');
  $('veBpmL').textContent = m.beats.length > 2 ? 'BPM (measured from your marks)' : 'BPM';
  veRepRender();
}
function veCommit() {
  const m = VE.map, clip = VE.clip;
  m.duration = veDur() || m.duration; m.fps = veFps(); m.land = $('veLand').value;
  if (clip.map) { if (clip.map.len) m.len = clip.map.len; else delete m.len; if (clip.map.tags) m.tags = clip.map.tags; else delete m.tags; if (clip.map.vol != null && clip.map.vol < 100) m.vol = clip.map.vol; else delete m.vol; } else { delete m.len; delete m.tags; delete m.vol; }   // length and tags are edited in the video list; keep them
  clip.map = mapUseful(m) ? JSON.parse(JSON.stringify(m)) : null;
  setVideoMap(clip, clip.map); shareMap(clip);
  if (S.markedOnly) V.fresh();
  clip.mapEdited = true; if (VE.clip === clip) veSaveSet('saving…');   // one save timer per clip, so switching clips never cancels the first clip's save
  saveClipSoon(clip, (ok) => { if (VE.clip === clip) veSaveSet(ok ? 'saved' : 'not saved (no browser storage)'); });
  clearTimeout(VE.listT); VE.listT = setTimeout(renderVidList, 400); veSyncFields();   // once, after a run of changes: a held key must not redraw a big hidden list every time
}
const veSnapOf = () => JSON.stringify({ beats: VE.map.beats, land: VE.map.land, in: VE.map.in, out: VE.map.out, bpm: VE.map.bpm, source: VE.map.source, rep: VE.map.rep || null });
function vePush(sn) { VE.undo.push(sn || veSnapOf()); if (VE.undo.length > 80) VE.undo.shift(); VE.redo = []; }
function veRestore(sn) { Object.assign(VE.map, JSON.parse(sn)); if (!VE.map.rep) delete VE.map.rep; $('veLand').value = VE.map.land; VE.sel = -1; veCommit(); }
function veDragDrop() {   // Undo, Redo or Esc in the middle of dragging a mark: the drag is given up, and that is the whole step
  const d = VE.drag; if (!d || (d.type !== 'mark' && d.type !== 'rep')) return false;
  VE.drag = null; if (d.moved) veRestore(d.snap); return true;
}
function veUndo() { if (veDragDrop()) return; if (!VE.undo.length) return; VE.redo.push(veSnapOf()); veRestore(VE.undo.pop()); }
function veRedo() { if (veDragDrop()) return; if (!VE.redo.length) return; VE.undo.push(veSnapOf()); veRestore(VE.redo.pop()); }
function veFixRep() {   // repeats follow marks that were deleted or replaced: each end goes to the nearest mark that is left
  const m = VE.map; if (!m.rep) return;
  const bs = m.beats, near = (t) => { let b = null, d = 1e9; for (const x of bs) { const e = Math.abs(x - t); if (e < d) { d = e; b = x; } } return b; };
  const out = []; for (const r of m.rep.map((r) => ({ a: near(r.a), b: near(r.b), n: r.n })).filter((r) => r.a != null && r.b > r.a).sort((x, y) => x.a - y.a)) if (!out.length || r.a >= out[out.length - 1].b) out.push(r);
  if (out.length) m.rep = out; else delete m.rep;
}
function veRepAdd(i, j) {   // a repeat from mark i to mark j (indices into the marks)
  const b = VE.map.beats;
  if (i < 0 || j >= b.length || j <= i) { veMsg('Select a mark that has another mark after it (or Shift+drag from one mark to another)'); return; }
  const cur = VE.map.rep || [];
  if (cur.some((r) => b[i] < r.b - 1e-6 && b[j] > r.a + 1e-6)) { veMsg('Part of that already repeats: change or delete the other repeat first'); return; }
  veEdit(() => { VE.map.rep = cur.concat([{ a: b[i], b: b[j], n: 2 }]).sort((x, y) => x.a - y.a); });
}
function veRepRender() {   // the list of repeats in the toolbar: from mark, to mark, how many plays
  const L = $('veRepList'); if (!L) return; L.innerHTML = ''; const m = VE.map;
  if (!m || !m.rep) { if (m) { const n = document.createElement('span'); n.className = 'none'; n.textContent = 'none yet: select a mark and press "Repeat selected mark \u2192 next"'; L.appendChild(n); } return; }
  const b = m.beats, idx = (t) => b.findIndex((x) => Math.abs(x - t) < 1e-6) + 1;
  m.rep.forEach((r, k) => {
    const row = document.createElement('span'); row.className = 'reprow'; row.title = 'Mark ' + idx(r.a) + ' to mark ' + idx(r.b) + ' plays ' + r.n + ' times, then the clip goes on';
    const num = (v, mn, mx) => { const e = document.createElement('input'); e.type = 'number'; e.min = mn; e.max = mx; e.step = 1; e.value = v; return e; };
    const ra = num(idx(r.a), 1, b.length), rb = num(idx(r.b), 1, b.length), rn = num(r.n, 1, 99), x = document.createElement('button');
    x.textContent = '\u2715'; x.title = 'Remove this repeat';
    row.append('marks ', ra, ' to ', rb, ' plays ', rn, '\u00d7 ', x); L.appendChild(row);
    const apply = () => {
      const a = Math.round(+ra.value), c = Math.round(+rb.value), n = clamp(Math.round(+rn.value) || 1, 1, 99);
      if (!(a >= 1 && c <= b.length && c > a)) { veMsg('The first mark must come before the second'); veRepRender(); return; }
      if (m.rep.some((o, q) => q !== k && b[a - 1] < o.b - 1e-6 && b[c - 1] > o.a + 1e-6)) { veMsg('That overlaps another repeat'); veRepRender(); return; }
      veEdit(() => { m.rep[k] = { a: b[a - 1], b: b[c - 1], n }; m.rep.sort((p, q) => p.a - q.a); });
    };
    ra.onchange = rb.onchange = rn.onchange = apply;
    x.onclick = () => veEdit(() => { m.rep.splice(k, 1); if (!m.rep.length) delete m.rep; });
  });
}
function veRepPreview(now) {   // while playing in this editor: go back at the end of a repeated part, as many times as it should repeat
  const rp = VE.rp || (VE.rp = { last: now, done: {} });
  if (now < rp.last - 0.2 || now > rp.last + 0.5) rp.done = {};   // the playhead was moved: count again
  const reps = VE.map.rep || [];
  for (let k = 0; k < reps.length; k++) {
    const r = reps[k];
    if (rp.last < r.b && now >= r.b) { const c = (rp.done[k] || 0) + 1; if (c < r.n) { rp.done[k] = c; vev.currentTime = r.a; rp.last = r.a; return; } rp.done[k] = 0; }
  }
  rp.last = now;
}
const veReading = () => clipReading(VE.clip) && (veMsg('One moment: the saved marks of this clip are still being read'), true);
function veEdit(fn) {
  if (veReading()) return; vePush(); const n0 = VE.map.beats.length; fn(); VE.map.beats.sort((a, b) => a - b); veFixRep();
  const n1 = VE.map.beats.length;   // the first mark makes the map land on the song's pattern hits; removing the last one goes back to every beat (changing it by hand in between is left alone)
  if (!n0 && n1) { VE.map.land = 'hits'; $('veLand').value = 'hits'; } else if (n0 && !n1) { VE.map.land = 'grid'; $('veLand').value = 'grid'; } VE.map.source = VE.map.source === 'auto' ? 'auto-edited' : VE.map.source; veCommit(); }
function veAddMark(t) {
  t = clamp(+t.toFixed(4), 0, veDur());
  if (VE.map.beats.some((b) => Math.abs(b - t) < 0.005)) return;
  veEdit(() => { VE.map.beats.push(t); VE.sel = -1; });
  VE.sel = VE.map.beats.findIndex((b) => Math.abs(b - t) < 0.001);
}
function veDeleteIdx(i) { if (i < 0 || i >= VE.map.beats.length) return; veEdit(() => { VE.map.beats.splice(i, 1); VE.sel = -1; }); }
function veGenerate() {
  const bpm = parseFloat($('veBpm').value), first = parseFloat($('veFirst').value) || 0, d = veDur();
  if (!(bpm >= 20) || !d) return;
  const bpmC = Math.min(bpm, 400); if (bpmC !== bpm) $('veBpm').value = String(bpmC);
  const p = 60 / bpmC, start = first - Math.floor(first / p + 1e-9) * p;
  veEdit(() => { const b = []; for (let t = start; t <= d + 1e-6; t += p) b.push(+t.toFixed(4)); VE.map.beats = b; VE.map.bpm = bpmC; VE.map.source = 'manual'; });
}
async function veDetect() {
  const f = VE.clip && VE.clip.file; if (!f) return;
  const tok = (VE.det = (VE.det || 0) + 1), gone = () => tok !== VE.det;   // closing the editor, opening another clip or detecting again ends this one
  if (f.size > 400e6) { veMsg('File is over 400 MB: too large to analyse its audio'); return; }
  veMsg('Decoding audio…'); A.init();
  let buf;
  try { buf = await A.ctx.decodeAudioData(await f.arrayBuffer()); } catch (e) { if (!gone()) veMsg('This video has no audio track the browser can decode'); return; }
  if (gone()) return;
  VE.peaks = makePeaks(buf); veMsg('Analysing beats…'); await sleep(20);
  const chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const r = await runAnalysis(downmixDecimate(chans, 4), buf.sampleRate / 4);
  if (gone()) return;
  veDragDrop();
  if (!r) { veMsg('No steady beat found in the audio (waveform shown)'); return; }
  veEdit(() => { VE.map.beats = r.beats.map((t) => +t.toFixed(4)).filter((t) => t >= 0 && t <= (veDur() || buf.duration)); VE.map.bpm = r.bpm; VE.map.source = 'auto'; });
  veMsg('Detected ' + VE.map.beats.length + ' marks, about ' + r.bpm.toFixed(1) + ' BPM. Check them against the picture and fix any that are off.');
}
function veTogglePlay() { if (vev.paused) { vev.playbackRate = +$('veSpeed').value; vev.play().catch(() => {}); } else vev.pause(); }
function veStep(n) { vev.pause(); vev.currentTime = clamp(vev.currentTime + n / veFps(), 0, veDur()); }
/* ---- working with the marks: jump from one to the next, nudge one, move them all */
const veSeekMark = (t) => { vev.currentTime = clamp(t + 0.0001, 0, veDur()); };   // (a mark is rounded to 4 decimals, which can fall just before its frame and show the one before)
function veShow(t) {   // scroll the timeline so that t is in view
  const W = vec.clientWidth, x = vxOf(t);
  if (x < 10 || x > W - 10) VE.t0 = Math.max(0, t - W / 2 / VE.pps);
}
function veJump(d) {
  const b = VE.map.beats; if (!b.length) { veMsg('There are no marks yet'); return; }
  const t = vev.currentTime;
  let i = VE.sel;
  if (vev.paused && i >= 0 && i < b.length && Math.abs(b[i] - t) < 0.02) i += d;   // already on the selected mark: go by its number
  else if (d > 0) i = b.findIndex((x) => x > t + 0.005);
  else i = b.filter((x) => x < t - (vev.paused ? 0.005 : 0.3)).length - 1;   // (while playing, "back" must not return to the mark just passed)
  if (i < 0 || i >= b.length) { veMsg(d > 0 ? 'No mark after this one' : 'No mark before this one'); return; }
  VE.sel = i; vev.pause(); veSeekMark(b[i]); veShow(b[i]);
}
function veMarkEdit(what, fn) {   // a quick run of the same change (a held key) is one Undo step
  if (veReading()) return;
  const r = VE.run, same = r && r.what === what && r.undo === VE.undo && r.depth === VE.undo.length && r.state === veSnapOf() && performance.now() - r.at < 800;
  if (same) VE.redo = []; else vePush();
  fn();
  VE.map.source = VE.map.source === 'auto' ? 'auto-edited' : VE.map.source;
  veCommit();
  VE.run = { what, at: performance.now(), undo: VE.undo, depth: VE.undo.length, state: veSnapOf() };
}
function veNudge(d) {   // the selected mark, one frame
  const b = VE.map.beats, i = VE.sel;
  if (i < 0 || i >= b.length) { veMsg('Select a mark first: click it, or jump to it with \u2191 \u2193'); return; }
  const old = b[i], lo = i > 0 ? b[i - 1] + 0.005 : 0, hi = i + 1 < b.length ? b[i + 1] - 0.005 : veDur();
  const nt = +clamp(veSnapT(old + d / veFps()), Math.min(lo, old), Math.max(hi, old)).toFixed(4);
  vev.pause();
  if (Math.abs(nt - old) < 1e-6) { veMsg('This mark cannot move further that way'); return; }
  veMarkEdit('nudge' + i, () => {
    b[i] = nt;
    for (const r of VE.map.rep || []) { if (Math.abs(r.a - old) < 1e-6) r.a = nt; if (Math.abs(r.b - old) < 1e-6) r.b = nt; }   // a repeat stays on its mark
  });
  veSeekMark(nt); veShow(nt);   // show the frame the mark is on now
}
function veShiftAll(d) {   // every mark, one frame (for marks that are all a little early or late)
  const b = VE.map.beats; if (!b.length) { veMsg('There are no marks yet'); return; }
  const by = d / veFps(), dur = veDur(), move = (t) => +(t + by).toFixed(4), inClip = (t) => t >= 0 && t <= dur;
  const kept = b.map(move).filter(inClip), lost = b.length - kept.length, sel = VE.sel >= 0 && VE.sel < b.length ? move(b[VE.sel]) : null;
  if (!kept.length) { veMsg('That would move every mark out of the clip'); return; }
  vev.pause();
  veMarkEdit('all' + d, () => {
    for (const r of VE.map.rep || []) { r.a = move(r.a); r.b = move(r.b); }
    VE.map.beats = kept; veFixRep();
  });
  VE.sel = sel == null ? -1 : kept.indexOf(sel);
  if (VE.sel >= 0) { veSeekMark(kept[VE.sel]); veShow(kept[VE.sel]); }
  if (lost) veMsg(lost + (lost === 1 ? ' mark' : ' marks') + ' moved past the ' + (d < 0 ? 'start' : 'end') + ' of the clip and ' + (lost === 1 ? 'was' : 'were') + ' removed (Undo brings ' + (lost === 1 ? 'it' : 'them') + ' back)');
}
function veKey(e) {
  const k = e.key;
  if (e.ctrlKey || e.metaKey) { if (k === 'z' || k === 'Z') { e.preventDefault(); if (e.shiftKey) veRedo(); else veUndo(); } else if (k === 'y' || k === 'Y') { e.preventDefault(); veRedo(); } return; }
  if (VE.drag && VE.drag.type !== 'seek' && VE.drag.type !== 'pan') { e.preventDefault(); if (k === 'Escape') veDragDrop(); return; }   // (a mark is being dragged)
  if (k === '?' || k === 'F1') { e.preventDefault(); helpOpen('video'); return; }
  if (e.repeat && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ',', '.'].includes(k) && e.code !== 'Comma' && e.code !== 'Period') { e.preventDefault(); return; }   // only stepping and nudging go on while a key is held
  if (k === ' ') { e.preventDefault(); veTogglePlay(); }
  else if (k === 'ArrowLeft') { e.preventDefault(); veStep(e.shiftKey ? -10 : -1); }
  else if (k === 'ArrowRight') { e.preventDefault(); veStep(e.shiftKey ? 10 : 1); }
  else if (k === 'm' || k === 'M' || k === 'Enter') { e.preventDefault(); veAddMark(veSnapT(vev.currentTime)); }
  else if (k === 'Delete' || k === 'Backspace') { veDeleteIdx(VE.sel); }
  else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); veJump(k === 'ArrowUp' ? -1 : 1); }
  else if (e.code === 'Comma' || e.code === 'Period' || k === ',' || k === '.') {   // (by the key's place too: with Shift it types another sign, which differs between keyboards)
    e.preventDefault(); const d = e.code === 'Comma' || k === ',' ? -1 : 1;
    if (e.shiftKey) veShiftAll(d); else veNudge(d);
  }
  else if (k === 'i' || k === 'I') veSetIO('in');
  else if (k === 'o' || k === 'O') veSetIO('out');
  else if (k === 'Escape') veClose();
}

/* ---- drawing */
function veLoop() {
  if (!VE.open) return;
  requestAnimationFrame(veLoop); veLayout();
  const W = vec.clientWidth, dp = window.devicePixelRatio || 1;
  if (vec.width !== Math.round(W * dp) || vec.height !== Math.round(VCH * dp)) { vec.width = Math.round(W * dp); vec.height = Math.round(VCH * dp); }
  const g2 = vec.getContext('2d'); g2.setTransform(dp, 0, 0, dp, 0, 0);
  const dur = veDur(), now = vev.currentTime || 0, m = VE.map, pps = VE.pps;
  if (VE.follow && !vev.paused && !VE.drag) { const x = vxOf(now); if (x > W * 0.93 || x < 0) VE.t0 = now - (W * 0.07) / pps; }
  const ta = VE.t0, tb = ta + W / pps, X = vxOf;
  g2.fillStyle = '#0c0c13'; g2.fillRect(0, 0, W, VCH);
  g2.fillStyle = '#131320'; g2.fillRect(0, VL.wave[0], W, VL.wave[1] - VL.wave[0]);
  drawWave(g2, VE.peaks, ta, pps, W, VL.wave[0], VL.wave[1], dur);
  g2.font = '11px system-ui,sans-serif';
  if (!VE.peaks) { g2.fillStyle = '#667'; g2.fillText('No waveform yet: use "Detect from audio" (Automatic marks)', 8, VL.wave[0] + 15); }
  g2.fillStyle = 'rgba(0,0,0,.55)';
  if (ta < 0) g2.fillRect(0, 0, Math.min(W, X(0)), VCH);
  if (tb > dur && dur) { const x0 = Math.max(0, X(dur)); g2.fillRect(x0, 0, W - x0, VCH); }
  if (m.in != null) g2.fillRect(0, VL.wave[0], Math.max(0, Math.min(W, X(m.in))), VCH);
  if (m.out != null) { const x0 = Math.max(0, X(m.out)); g2.fillRect(x0, VL.wave[0], W - x0, VCH); }
  g2.font = '10px system-ui,sans-serif'; g2.textAlign = 'right'; g2.fillStyle = 'rgba(150,165,200,.5)';   // lane names, at the right edge so they never sit on top of marks near the start
  g2.fillText(VE.peaks ? 'WAVEFORM \u00b7 click to seek' : 'WAVEFORM', W - 8, VL.wave[0] + 14);
  g2.fillText('MARKS', W - 8, VL.marks[0] + 14);
  g2.textAlign = 'left';
  // repeats
  g2.font = '11px system-ui,sans-serif';
  const bands = (m.rep || []).map((r) => ({ a: r.a, b: r.b, n: r.n }));
  if (VE.drag && VE.drag.type === 'rep' && VE.drag.i !== VE.drag.j) { const p0 = m.beats[Math.min(VE.drag.i, VE.drag.j)], p1 = m.beats[Math.max(VE.drag.i, VE.drag.j)]; bands.push({ a: p0, b: p1, n: '?' }); }
  for (const r of bands) {
    const x0 = X(r.a), x1 = X(r.b); if (x1 < 0 || x0 > W) continue;
    g2.fillStyle = 'rgba(80,170,255,.2)'; g2.fillRect(x0, VL.marks[0], x1 - x0, VL.marks[1] - VL.marks[0]);
    g2.fillStyle = '#8cf'; g2.fillRect(x0, VL.marks[0], x1 - x0, 3); g2.fillText('\u21bb \u00d7' + r.n, x0 + 6, VL.marks[1] - 8);
  }
  if (!vev.paused && m.rep && m.rep.length && $('veRepPrev').checked) veRepPreview(vev.currentTime || 0); else VE.rp = null;
  // marks
  const my = (VL.marks[0] + VL.marks[1]) / 2;
  m.beats.forEach((t, i) => {
    if (t < ta - 1 || t > tb + 1) return;
    const x = Math.round(X(t)) + 0.5, sel = i === VE.sel, hov = i === VE.hover;
    g2.strokeStyle = sel ? '#fff' : '#ffcf33'; g2.lineWidth = sel || hov ? 3 : 1.5;
    g2.beginPath(); g2.moveTo(x, VL.wave[0]); g2.lineTo(x, VL.marks[1]); g2.stroke();
    g2.fillStyle = sel ? '#fff' : '#ffcf33'; g2.beginPath(); g2.arc(x, my, sel ? 8 : 6, 0, 6.2832); g2.fill();
    const next = m.beats[i + 1];
    if (next != null && (next - t) * pps > 56) { g2.fillStyle = '#89a'; g2.fillText((60 / (next - t)).toFixed(1) + ' bpm', x + 10, my + 24); }
    if ((m.beats[i + 1] - t) * pps > 20 || i === 0) { g2.fillStyle = '#fff'; g2.fillText(String(i + 1), x + 6, VL.marks[0] + 14); }
  });
  // ruler
  g2.fillStyle = '#181826'; g2.fillRect(0, 0, W, VL.ruler[1]);
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300], st = steps.find((v) => v * pps >= 70) || 300;
  g2.fillStyle = '#9ab'; g2.strokeStyle = '#456'; g2.lineWidth = 1;
  for (let q = Math.max(0, Math.floor(ta / st)), t; (t = Math.round(q * st * 100) / 100) < tb; q++) {
    const x = Math.round(X(t)) + 0.5; g2.beginPath(); g2.moveTo(x, 12); g2.lineTo(x, 22); g2.stroke();
    g2.fillText(fmtT(t) + (st < 1 ? (t % 60).toFixed(2).slice(-3) : ''), x + 3, 11);
  }
  const px = X(now);
  g2.strokeStyle = '#ff3b5c'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(px, 0); g2.lineTo(px, VCH); g2.stroke();
  if (dur && W / pps < dur - 0.01) {   // zoomed in: a thin bar shows which part of the clip is on screen
    const y = VCH - 4, a = clamp(ta / dur, 0, 1), b = clamp(tb / dur, 0, 1);
    g2.fillStyle = 'rgba(255,255,255,.1)'; g2.fillRect(0, y, W, 3); g2.fillStyle = 'rgba(255,207,51,.65)'; g2.fillRect(a * W, y, Math.max(6, (b - a) * W), 3);
  }
  const ph = vev.paused ? '&#9654; Play' : '&#10074;&#10074; Pause'; if (VE.ph !== ph) { VE.ph = ph; $('vePlay').innerHTML = ph; }
  const tt = veTimeFmt(now) + ' / ' + veTimeFmt(dur); if (VE.tt !== tt) { VE.tt = tt; $('veTime').textContent = tt; }
  if (!VE.drag && VE.mx < 0) veHoverSet('');
}

/* ---- mouse */
function veMarkNear(x) {
  let best = -1, bd = 9;
  VE.map.beats.forEach((t, i) => { const d = Math.abs(vxOf(t) - x); if (d <= bd) { bd = d; best = i; } });
  return best;
}
const vmpos = (e) => { const r = vec.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
vec.addEventListener('contextmenu', (e) => e.preventDefault());
vec.addEventListener('mousedown', (e) => {
  if (!VE.map) return;
  const { x, y } = vmpos(e), ln = vlaneAt(y), t = vtOf(x);
  if (e.button === 1 || (e.button === 0 && e.altKey)) { VE.drag = { type: 'pan', x0: e.clientX, t00: VE.t0 }; e.preventDefault(); return; }
  if (ln === 'ruler' || ln === 'wave') { if (e.button === 0) { VE.drag = { type: 'seek' }; vev.pause(); vev.currentTime = clamp(t, 0, veDur()); } return; }
  if (ln === 'marks') {
    const i = veMarkNear(x);
    if (e.button === 2) { if (i >= 0) veDeleteIdx(i); return; }
    if (i >= 0 && e.shiftKey && e.button === 0) { VE.sel = i; VE.drag = { type: 'rep', i, j: i }; return; }   // drag to another mark: that part repeats
    if (i >= 0) { VE.sel = i; VE.drag = { type: 'mark', i, x0: x, snap: veSnapOf(), moved: false, old: VE.map.beats[i] }; }
    else veAddMark(veSnapT(t));
  }
});
window.addEventListener('mousemove', (e) => {
  if (!VE.open) return;
  if (e.buttons === 0 && VE.drag) window.dispatchEvent(new MouseEvent('mouseup'));
  const { x, y } = vmpos(e), inside = x >= 0 && x <= vec.clientWidth && y >= 0 && y <= VCH, d = VE.drag;
  VE.mx = inside || d ? x : -1; VE.hover = inside && vlaneAt(y) === 'marks' ? veMarkNear(x) : -1;
  if (inside || d) { const t = vtOf(x); veHoverSet(fmtT(t) + '.' + String(Math.floor((t % 1) * 1000)).padStart(3, '0') + (VE.hover >= 0 ? '   mark ' + (VE.hover + 1) : '')); } else veHoverSet('');
  if (!d) return;
  if (d.type === 'pan') VE.t0 = d.t00 - (e.clientX - d.x0) / VE.pps;
  else if (d.type === 'seek') vev.currentTime = clamp(vtOf(x), 0, veDur());
  else if (d.type === 'rep') { let bj = d.j, bd = 1e9; VE.map.beats.forEach((t, q) => { const e = Math.abs(vxOf(t) - x); if (e < bd) { bd = e; bj = q; } }); d.j = bj; }
  else if (d.type === 'mark') {
    if (!d.past) { if (Math.abs(x - d.x0) <= 3) return; d.past = true; }   // a slightly shaky click leaves the mark where it is
    const b = VE.map.beats, lo = d.i > 0 ? b[d.i - 1] + 0.005 : 0, hi = d.i + 1 < b.length ? b[d.i + 1] - 0.005 : veDur();
    b[d.i] = clamp(+veSnapT(vtOf(x)).toFixed(4), lo, hi); d.moved = true;
  }
});
window.addEventListener('mouseup', () => {
  const d = VE.drag; if (!d) return; VE.drag = null;
  if (d.type === 'rep') { if (d.i !== d.j) veRepAdd(Math.min(d.i, d.j), Math.max(d.i, d.j)); }
  if (d.type === 'mark' && d.moved) {
    const nt = VE.map.beats[d.i]; if (VE.map.rep) for (const r of VE.map.rep) { if (Math.abs(r.a - d.old) < 1e-6) r.a = nt; if (Math.abs(r.b - d.old) < 1e-6) r.b = nt; }   // a moved mark takes its repeat with it
    vePush(d.snap); VE.map.source = VE.map.source === 'auto' ? 'auto-edited' : VE.map.source; veCommit();
  }
});
vec.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey) { const x = vmpos(e).x, tc = vtOf(x), W = vec.clientWidth; VE.pps = clamp(VE.pps * (e.deltaY < 0 ? 1.25 : 0.8), veMinPps(), 1500); VE.t0 = tc - x / VE.pps; VE.fit = VE.pps <= veMinPps() * 1.001; }
  else VE.t0 += (e.deltaX || e.deltaY) / VE.pps;
}, { passive: false });

/* ---- toolbar */
$('veClose').onclick = veClose;
$('vePlay').onclick = veTogglePlay;
$('veSpeed').onchange = (e) => { e.target.blur(); vev.playbackRate = +e.target.value; };
$('veStepB').onclick = () => veStep(-1); $('veStepF').onclick = () => veStep(1);
$('veMark').onclick = () => veAddMark(veSnapT(vev.currentTime));
$('veMkPrev').onclick = () => veJump(-1); $('veMkNext').onclick = () => veJump(1);
$('veNudgeB').onclick = () => veNudge(-1); $('veNudgeF').onclick = () => veNudge(1);
$('veAllB').onclick = () => veShiftAll(-1); $('veAllF').onclick = () => veShiftAll(1);
$('veRepAdd').onclick = () => veRepAdd(VE.sel, VE.sel + 1);
$('veDelSel').onclick = () => veDeleteIdx(VE.sel);
$('veClear').onclick = () => { if (VE.map.beats.length) veEdit(() => { VE.map.beats = []; VE.sel = -1; }); };
$('veUndo').onclick = veUndo; $('veRedo').onclick = veRedo;
$('veGen').onclick = veGenerate; $('veDetect').onclick = veDetect;
$('veLand').onchange = (e) => { e.target.blur(); if (veReading()) { e.target.value = VE.map.land; return; } vePush(); VE.map.land = $('veLand').value; veCommit(); };
$('veFps').onchange = (e) => { e.target.blur(); if (!veReading()) veCommit(); };
function veSetIO(k) {   // an In at or after the Out (or the other way round) would leave nothing to play: the older of the two is removed
  const t = +vev.currentTime.toFixed(3), o = k === 'in' ? 'out' : 'in', was = VE.map[o], bad = was != null && (k === 'in' ? t >= was : t <= was);
  veEdit(() => { VE.map[k] = t; if (bad) VE.map[o] = null; });
  if (bad) veMsg(k === 'in' ? 'The In point is after the Out point, so the Out point was removed' : 'The Out point is before the In point, so the In point was removed');
}
$('veIn').onclick = () => veSetIO('in');
$('veOut').onclick = () => veSetIO('out');
$('veIO').onclick = () => { if (VE.map.in != null || VE.map.out != null) veEdit(() => { VE.map.in = null; VE.map.out = null; }); };
$('veClickChk').onchange = (e) => { VE.click = e.target.checked; };
$('veZoomIn').onclick = () => veZoom(1.5); $('veZoomOut').onclick = () => veZoom(1 / 1.5); $('veFit').onclick = veFit;
window.addEventListener('resize', () => { if (VE.open && VE.fit && veDur()) veFit(); });   // still showing the whole clip: keep doing so when the window changes
$('veAutoBtn').onclick = () => veAutoSet(!vedEl.classList.contains('auto'));
veAutoSet((() => { try { return localStorage.getItem('beatviewer.veAuto') === '1'; } catch (e) { return false; } })());
$('veSel').onchange = (e) => { e.target.blur(); veLoad(+e.target.value); };   // (left focused, a dropdown would take the arrow keys)
function veGoClip(d) { let i = VE.idx; do i = (i + d + videos.length) % videos.length; while (videos[i].photo && i !== VE.idx); veLoad(i); }   // photos have nothing to edit
async function veNextUnmapped() {
  const n = videos.length, from = VE.clip;
  for (let k = 1; k < n; k++) {
    const v = videos[(videos.indexOf(from) + k) % n];
    if (v.photo || v.bad) continue;
    if (!v.mapDone && v.mapP) { await v.mapP; if (!VE.open || VE.clip !== from) return; }   // its stored marks are still being read
    if (v.vm) continue;
    veLoad(videos.indexOf(v));
    const left = videos.filter((x) => !x.photo && !x.bad && !x.vm).length;
    veMsg(left === 1 ? 'The last video without marks' : left + ' videos still without marks');
    return;
  }
  veMsg(from.vm || from.bad ? 'Every video has its marks' : 'This is the only video still without marks');
}
$('veNextU').onclick = veNextUnmapped;
$('vePrevV').onclick = () => veGoClip(-1);
$('veNextV').onclick = () => veGoClip(1);
$('veDelMap').onclick = () => { if (VE.map.beats.length || VE.map.in != null || VE.map.out != null) veEdit(() => { VE.map.beats = []; VE.map.in = null; VE.map.out = null; VE.sel = -1; }); };
$('bVE').onclick = () => { const c = V.slot[V.cur] && V.slot[V.cur].clip; let i = c ? videos.indexOf(c) : -1; if (i < 0) i = videos.findIndex((v) => !v.photo); veOpen(i); };
setInterval(() => {   // click on marks while previewing
  if (!VE.open || !A.ctx) return;
  const t = vev.currentTime, a = VE.lastT; VE.lastT = t;
  if (!VE.click || vev.paused || t < a || t - a > 0.3) return;
  for (const mk of VE.map.beats) if (mk > a && mk <= t) Click.beep(A.ctx.currentTime, 1);
}, 10);

// video scheduling runs on a timer so cuts are not quantised to (or stalled by) the display frame rate
setInterval(() => { if (A.playing && M) { V.tick(A.now()); Click.tick(); } else if (V.eg) V.audioTick(0); }, 8);   // (a paused or finished song: the clip's sound fades out and the song's level comes back)
applySettings();
DB.ready = DB.open();
DB.ready.then(bkStart);
bgLoad(); PIC.ready = picLoad();
renderLib();
if (HAS_FSA) restoreDirs(false);
restoreFiles();
requestAnimationFrame(frame);
