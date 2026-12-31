/* <export-ui> */
/* ============================================================ video export, part 5: the Export panel */
const expLS = 'beatviewer.exp';
const expLocked = () => EXP.busy || !!EXP.batch;
function expLock() {   // while videos are being made only the Export panel can be used: the song, the clips and the settings stay as they were
  const on = expLocked();
  for (const el of document.body.children) if (el.id !== 'expPanel' && el.tagName !== 'SCRIPT') el.inert = on;
  document.querySelector('#expPanel [data-close]').disabled = on;
}
function expSongChanged() {   // another song (or none): the panel describes that one, and a part chosen for the old one is dropped
  $('expFrom').value = 0; $('expTo').value = '';
  if (!$('expPanel').classList.contains('hidden')) expRefresh();
}
const expOpt = (() => { try { return { res: '1080', fps: 30, q: 12, ...JSON.parse(localStorage.getItem(expLS)) }; } catch (e) { return { res: '1080', fps: 30, q: 12 }; } })();
const expSize = () => (expOpt.res === '720' ? [1280, 720] : [1920, 1080]);
const expBitrate = () => { const [w, h] = expSize(); return Math.round(expOpt.q * 1e6 * ((w * h) / 2073600) * (expOpt.fps > 30 ? 1.5 : 1)); };
function expDownload(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 120000); }
const expFileName = () => ((curFile ? curFile.name : 'beat video').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'beat video') + ' (beat video).mp4';
function expRange(dur) {   // the part to render, always valid: inside the song, at least half a second (the same numbers the render uses)
  let a = +$('expFrom').value || 0, b = +$('expTo').value || dur; if (b < a) [a, b] = [b, a];   // the two boxes the wrong way round: swapped
  const R0 = clamp(a, 0, Math.max(0, dur - 0.5)), R1 = clamp(b, Math.min(dur, R0 + 0.5), dur);
  return [R0, R1];
}
async function expRefresh() {
  const [W, H] = expSize(), fps = +expOpt.fps, dur = A.buf ? A.buf.duration : 0;
  $('expSong').textContent = A.buf && curFile ? curFile.name + ' · ' + fmtT(dur) : 'Open a song first (Library).';
  $('expRes').value = expOpt.res; $('expFps').value = String(expOpt.fps); $('expQ').value = String(expOpt.q); $('expPart').value = expOpt.part || 'all';
  $('expRange').style.display = expOpt.part === 'range' ? '' : 'none';
  if (dur && !($('expTo').value > 0) && document.activeElement !== $('expTo')) $('expTo').value = dur.toFixed(1);
  $('expSeed').disabled = $('expDice').disabled = ordOn(); $('expSeedN').textContent = ordOn() ? 'This song has a fixed clip order' : 'Same number = same video again';
  bxCount();
  const rg = expRange(dur), n = Math.floor(((expOpt.part === 'range' ? rg[1] - rg[0] : dur) || 0) * fps);
  $('expFrom').max = $('expTo').max = dur.toFixed(1); $('expFrom').min = $('expTo').min = 0;
  $('expInfo').textContent = A.buf ? 'About ' + fmtMB((expBitrate() / 8) * (n / fps) + 192000 / 8 * (n / fps)) + ' · ' + n + ' frames at ' + W + '×' + H : '';
  const sup = await expSupport(W, H, fps);
  $('expSupport').textContent = sup.ok ? (sup.audio === 'aac' ? 'This browser can export H.264 + AAC (.mp4), which YouTube accepts.' : 'This browser has no AAC encoder: the sound will be Opus inside the .mp4 (fine for most players and YouTube).') : sup.why;
  $('expSupport').style.color = sup.ok ? '#8c8' : '#f99';
  $('expGo').disabled = EXP.busy || EXP.batch || !sup.ok || !A.buf;
}
document.querySelectorAll('#expPanel [data-eo]').forEach((el) => el.addEventListener('input', () => {
  const k = el.dataset.eo; expOpt[k] = k === 'fps' || k === 'q' ? +el.value : el.value;
  try { localStorage.setItem(expLS, JSON.stringify(expOpt)); } catch (e) {}
  expRefresh();
}));
$('expFrom').oninput = $('expTo').oninput = () => expRefresh();
$('expFrom').onchange = $('expTo').onchange = () => {   // leaving a box: show the numbers that will really be used
  if (!A.buf) return; const [a, b] = expRange(A.buf.duration); $('expFrom').value = a.toFixed(1); $('expTo').value = b.toFixed(1); expRefresh();
};
$('expBatch').addEventListener('toggle', () => { if ($('expBatch').open) setTimeout(() => $('bxGo').scrollIntoView({ block: 'nearest' }), 30); });   // the list and its button come into view
$('expDice').onclick = () => { $('expSeed').value = Math.floor(Math.random() * 1e6); };
$('expTest').onclick = () => { if (!A.buf) return; const t = clamp(A.raw(), 0, Math.max(0, A.buf.duration - 1)); expOpt.part = 'range'; $('expFrom').value = t.toFixed(1); $('expTo').value = Math.min(A.buf.duration, t + 10).toFixed(1); expRefresh(); };
$('bExp').onclick = () => { toggle('expPanel'); if (!$('expPanel').classList.contains('hidden')) { if (!$('expSeed').value) $('expDice').click(); if ($('expBatch').open) bxRender(); expRefresh(); } };
$('expStop').onclick = () => { EXP.cancel = true; if (EXP.batch) BX.stop = true; $('expPhase').textContent = 'Stopping…'; };
window.addEventListener('beforeunload', (e) => { if (EXP.busy || EXP.batch) { e.preventDefault(); e.returnValue = ''; } });
$('expGo').onclick = () => expStart();
/* ---- several songs in a row */
const BX = { sel: new Set(), stop: false };
function bxCount() {
  const n = songs.filter((x) => BX.sel.has(x)).length;
  $('bxCount').textContent = n + ' of ' + songs.length + ' ticked'; $('bxGo').disabled = !n || EXP.busy || !!EXP.batch;
}
function bxRender() {
  const L = $('bxList'); L.innerHTML = '';
  if (!songs.length) L.innerHTML = '<div class="hint" style="padding:6px">No songs loaded.</div>';
  songs.forEach((sg) => {
    const lab = document.createElement('label'); lab.style.cssText = 'display:flex;gap:6px;align-items:center;padding:2px 8px;cursor:pointer';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = BX.sel.has(sg); cb.onchange = () => { if (cb.checked) BX.sel.add(sg); else BX.sel.delete(sg); bxCount(); };
    lab.appendChild(cb); lab.appendChild(document.createTextNode(sg.name)); L.appendChild(lab);
  });
  bxCount();
}
$('expBatch').addEventListener('toggle', () => { if ($('expBatch').open) bxRender(); });
$('bxAll').onclick = () => { songs.forEach((x) => BX.sel.add(x)); bxRender(); };
$('bxNone').onclick = () => { BX.sel.clear(); bxRender(); };
$('bxStop').onclick = () => { BX.stop = true; EXP.cancel = true; $('expPhase').textContent = 'Stopping…'; };
async function bxUnique(dir, name) {   // never overwrite a file that is already there
  const base = name.replace(/\.mp4$/i, ''); let n = 1, nm = name;
  for (;;) { try { await dir.getFileHandle(nm); n++; nm = base + ' (' + n + ').mp4'; } catch (e) { return nm; } }
}
async function batchStart(opts) {   // opts.onFile(name, blob): receive the videos instead of saving them (used for testing)
  opts = opts || {};
  if (EXP.busy || EXP.batch) return null;
  const list = songs.filter((x) => BX.sel.has(x)), log = $('bxLog'), res = [];
  if (!list.length) { log.textContent = 'Tick at least one song.'; return null; }
  let dir = null;
  if (!opts.onFile && window.showDirectoryPicker) { try { dir = await showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { return null; } }   // asked now, while the click counts
  const sink = async (blob, name) => {
    if (opts.onFile) { await opts.onFile(name, blob); return name; }
    if (dir) { const nm = await bxUnique(dir, name), fh = await dir.getFileHandle(nm, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); return nm; }
    expDownload(blob, name); return name;
  };
  EXP.batch = true; BX.stop = false; log.innerHTML = ''; expLock();
  $('bxGo').style.display = 'none'; $('bxStop').style.display = ''; $('expGo').disabled = true; bxCount();
  const add = (t, bad) => { const d = document.createElement('div'); d.textContent = t; if (bad) d.style.color = '#f99'; log.appendChild(d); };
  try {
    for (let n = 0; n < list.length; n++) {
      const sg = list[n]; if (BX.stop) break;
      if (!songs.includes(sg)) { add('✘ ' + sg.name + ': no longer in the library', true); continue; }
      EXP.prefix = 'Song ' + (n + 1) + ' of ' + list.length + ' · ' + sg.name + ' · ';
      $('expPhase').textContent = EXP.prefix + 'loading…';
      await playSong(songs.indexOf(sg), false, { noStart: true, batch: true });
      if (BX.stop) break;
      if (curFile !== sg.file || !A.buf || !M) { add('✘ ' + sg.name + ': could not be loaded', true); continue; }
      const r = await expStart({ noPicker: true, whole: true, seed: Math.floor(Math.random() * 1e6), sink });
      if (r) { res.push(r); add('✔ ' + r.name + ' · ' + fmtMB(r.size) + ' · ' + r.clips + ' clips' + (r.lost ? ' · ' + r.lost : '')); }
      else if (BX.stop) add('Stopped.');
      else add('✘ ' + sg.name + ': ' + $('expPhase').textContent.replace(EXP.prefix, ''), true);
    }
  } finally {
    EXP.batch = false; expLock(); EXP.prefix = ''; $('bxGo').style.display = ''; $('bxStop').style.display = 'none';
    $('expPhase').textContent = BX.stop ? 'Batch stopped after ' + res.length + ' of ' + list.length + ' songs.' : 'Batch done: ' + res.length + ' of ' + list.length + ' videos saved.';
    expRefresh();
  }
  return res;
}
$('bxGo').onclick = () => batchStart();
async function expStart(opts) {
  if (EXP.busy) return null;
  opts = opts || {};
  const ph = $('expPhase'), pg = $('expProg');
  $('expDone').style.display = 'none';
  if (loadingTok === loadTok) { ph.textContent = 'The song is still loading: try again in a moment.'; return null; }
  if (!A.buf || !curFile) { ph.textContent = 'Open a song first.'; return null; }
  const [W, H] = expSize(), fps = +expOpt.fps, dur = A.buf.duration;
  let R0 = 0, R1 = dur;
  if (expOpt.part === 'range' && !opts.whole) { [R0, R1] = expRange(dur); }
  const frames = Math.max(1, Math.floor((R1 - R0) * fps)), name = expFileName();
  if ((expBitrate() / 8 + 24000) * (frames / fps) > 3.9e9) { ph.textContent = (EXP.prefix || '') + 'This video would be larger than 4 GB: choose a lower quality or size, or export a shorter part.'; return null; }
  EXP.busy = true; EXP.cancel = false; expLock();
  const wasPlaying = A.playing;
  if (A.playing) { A.pause(); V.pause(); updatePlayBtn(); }
  $('expGo').disabled = true;
  const giveUp = (why) => { EXP.busy = false; expLock(); ph.textContent = why; expRefresh(); if (wasPlaying) { A.resume(); V.resume(); V.reset(true); updatePlayBtn(); } return null; };
  const sup = await expSupport(W, H, fps); if (!sup.ok) return giveUp(sup.why);
  let handle = null;
  if (window.showSaveFilePicker && !opts.noPicker) {   // ask now, while the click still counts: the render takes minutes
    try { handle = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }); } catch (e) { return giveUp(''); }
  }
  const typed = $('expSeed').value.trim(), seed = opts.seed != null ? opts.seed : typed !== '' && isFinite(+typed) ? +typed : Math.floor(Math.random() * 1e6);
  $('expStop').style.display = ''; pg.style.display = ''; pg.value = 0;
  const t0 = performance.now();
  const ui = {
    phase: (t) => { ph.textContent = (EXP.prefix || '') + t; },
    progress: (n, total, rate) => { pg.max = total; pg.value = n; const left = (total - n) / Math.max(0.01, rate); ph.textContent = (EXP.prefix || '') + 'Rendering frame ' + n + ' of ' + total + ' · ' + rate.toFixed(1) + ' frames/s · about ' + (left >= 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s') + ' left'; },
  };
  try {
    const res = await expRender({ w: W, h: H, fps, R0, frames, seed, bitrate: expBitrate() }, ui);
    const lb = bgMissing(), lp = picMissing(), lost = [lb.length ? 'background not used: ' + lb.join(', ') + ' (another one was)' : '', lp.length ? 'picture not shown: ' + lp.join(', ') : '', ORDER.slow.size ? 'clip replaced because it took too long to open: ' + [...ORDER.slow].map((v) => v.name).join(', ') : '', ...res.lost].filter(Boolean);
    const lostTxt = lost.map((x) => ' ' + x[0].toUpperCase() + x.slice(1) + '.').join('');
    if (opts.sink) { const saved = await opts.sink(res.blob, name); ph.textContent = (EXP.prefix || '') + 'Saved ' + saved + lostTxt; return { name: saved, size: res.blob.size, seed, clips: res.segs.length, audio: res.audio, lost: lost.join(' \u00b7 ') }; }   // batch: the file goes straight out, nothing is kept in memory
    EXP.last = { blob: res.blob, name, audio: res.audio, segs: res.segs, seed, R0, frames, fps };
    ph.textContent = 'Done in ' + Math.round((performance.now() - t0) / 1000) + ' s: ' + fmtMB(res.blob.size) + (res.audio === 'opus' ? ' (Opus sound)' : '') + ', ' + res.segs.length + ' clips.' + lostTxt;
    if (handle) { try { const w = await handle.createWritable(); await w.write(res.blob); await w.close(); ph.textContent += ' Saved.'; } catch (e) { ph.textContent += ' Could not write the file: ' + e.message + ' (use Save below).'; } }
    $('expDone').style.display = '';
    return EXP.last;
  } catch (e) {
    ph.textContent = e && e.message === 'cancelled' ? 'Stopped.' : 'Export failed: ' + (e && e.message || e);
    if (handle) try { if (!(await handle.getFile()).size) await handle.remove(); } catch (x) {}   // (choosing a name makes an empty file at once)
    return null;
  } finally {
    EXP.busy = false; expLock(); $('expStop').style.display = 'none'; pg.style.display = 'none'; expRefresh();
    for (const u of EXP.urls.values()) URL.revokeObjectURL(u); EXP.urls.clear();
    if (ORDER.slow.size) { ORDER.slow.clear(); ordStale(); }
  }
}
$('expSave').onclick = () => { if (EXP.last) expDownload(EXP.last.blob, EXP.last.name); };
/* </export-ui> */

/* </export-all> */
