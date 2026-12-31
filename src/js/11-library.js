/* ============================================================ library + playback control */
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|opus|flac|m4a|aac|weba)$/i, VIDEO_EXT = /\.(mp4|m4v|webm|mov|ogv)$/i;
let songs = [], videos = [], curSong = -1, loadTok = 0, history = [], loadingTok = -1;   // loadingTok === loadTok: a song is being read
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const relName = (f) => f.webkitRelativePath || f.name;

const libKey = (f) => relName(f) + '|' + f.size;
const folderOf = (f) => { const p = relName(f).split('/'); p.pop(); return p.join('/'); };
const libSort = (a, b) => natural.compare(folderOf(a.file), folderOf(b.file)) || natural.compare(a.file.name, b.file.name);
let ORD = []; try { ORD = JSON.parse(localStorage.getItem('beatviewer.songorder') || '[]'); if (!Array.isArray(ORD)) ORD = []; } catch (e) { ORD = []; }   // the order the user arranged: libKeys, first to last
function sortSongs() {
  if (S.songOrder !== 'mine') { songs.sort(libSort); return; }
  const pos = new Map(); ORD.forEach((k, i) => pos.set(k, i));
  songs.sort((a, b) => { const pa = pos.get(libKey(a.file)), pb = pos.get(libKey(b.file)); return pa != null && pb != null ? pa - pb : pa != null ? -1 : pb != null ? 1 : libSort(a, b); });   // songs added since come last
}
function saveOrder() {
  const cur = songs.map((x) => libKey(x.file)), have = new Set(cur), left = cur.slice();
  ORD = [...new Set(ORD)].map((k) => (have.has(k) ? left.shift() : k)).concat(left).slice(0, 5000);   // songs that are not loaded right now keep their place in the list
  try { localStorage.setItem('beatviewer.songorder', JSON.stringify(ORD)); } catch (e) {}
}
function orderChanged() { if (S.songOrder === 'mine' && !ORD.length) saveOrder(); sortSongs(); if (curFile) curSong = songs.findIndex((x) => x.file === curFile); renderLib(); }
function moveSong(a, ref, after) {
  const k = songs.indexOf(a); if (k < 0 || a === ref) return;
  songs.splice(k, 1); const j = songs.indexOf(ref);
  if (j < 0) { songs.splice(k, 0, a); return; }
  songs.splice(after ? j + 1 : j, 0, a);
  saveOrder(); if (curFile) curSong = songs.findIndex((x) => x.file === curFile); renderLib();
}
let SDRAG = null;
function songDrag(d, s) {   // drag and drop of one song row
  d.draggable = true; d.classList.add('drg');
  d.ondragstart = (e) => { SDRAG = s; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', s.name); } catch (x) {} d.classList.add('dragging'); };
  d.ondragend = () => { SDRAG = null; document.querySelectorAll('#songList .dropA,#songList .dropB,#songList .dragging').forEach((el) => el.classList.remove('dropA', 'dropB', 'dragging')); };
  d.ondragover = (e) => { if (!SDRAG) return; e.preventDefault(); const r = d.getBoundingClientRect(), after = e.clientY >= r.top + r.height / 2; d.classList.toggle('dropA', !after); d.classList.toggle('dropB', after); };
  d.ondragleave = () => d.classList.remove('dropA', 'dropB');
  d.ondrop = (e) => { e.preventDefault(); const r = d.getBoundingClientRect(), after = e.clientY >= r.top + r.height / 2, from = SDRAG; SDRAG = null; if (from && from !== s) moveSong(from, s, after); else renderLib(); };
}
/* ---- play queue, next-song choice, and the decoded copy of the next song (for the crossfade) */
const QUEUE = [];   // songs lined up to play next (items of `songs`)
let NEXT = null;    // the shuffle's choice for the song after this one: made once, so the prefetch and the switch agree
let PRE = null;     // {song, ready, failed, buf, m, p}: the next song, decoded and analysed ahead of time
let AFTER = null;   // the song that was removed while it played: this one is next
function pickNext() {   // index of the song that follows: the queue first, then shuffle, then the next in order
  while (QUEUE.length && (!songs.includes(QUEUE[0]) || QUEUE[0].unreadable)) QUEUE.shift();
  if (QUEUE.length) return songs.indexOf(QUEUE[0]);
  const good = songs.map((s, i) => i).filter((i) => !songs[i].unreadable); if (!good.length) return -1;
  if (S.shuffle && songs.length > 1) {
    if (!NEXT || NEXT.from !== curFile || !songs.includes(NEXT.to) || NEXT.to.file === curFile || NEXT.to.unreadable) { const other = good.filter((i) => i !== curSong), from = other.length ? other : good; NEXT = { from: curFile, to: songs[from[Math.floor(Math.random() * from.length)]] }; }
    return songs.indexOf(NEXT.to);
  }
  const after = curSong < 0 && AFTER ? songs.indexOf(AFTER) : -1, first = after >= 0 ? after : curSong + 1;
  for (let k = 0; k < songs.length; k++) { const n = (first + k) % songs.length; if (!songs[n].unreadable) return n; }
  return -1;
}
const folderTagsOf = (f) => { if (!S.folderTags) return []; const p = relName(f).split('/'); return cleanTags(p.length > 2 ? p.slice(1, -1) : []); };   // subfolders below the folder that was opened
let EXCL = {};   // {sourceKey: [libKey, ...]}: items the user removed from a remembered folder, so a rescan does not bring them back
try { EXCL = JSON.parse(localStorage.getItem('beatviewer.excl') || '{}') || {}; } catch (e) { EXCL = {}; }
const saveExcl = () => { try { localStorage.setItem('beatviewer.excl', JSON.stringify(EXCL)); } catch (e) {} };
const SRC = {};   // remembered sources by key: {kind:'dir'|'file', name, handle, status:'loaded'|'pending'|'missing'}
const registerSrc = (d) => {
  if (!d || d.key == null) return null;
  const r = SRC[d.key] = Object.assign(SRC[d.key] || {}, { kind: d.handle.kind === 'directory' ? 'dir' : 'file', name: d.handle.name, handle: d.handle });
  if (d.use && (d.use === 'clips' || !r.use)) r.use = d.use;   // a folder added for videos and photos stays one
  return r;
};
const srcIsFile = (k) => !!SRC[k] && SRC[k].kind === 'file';
const collapsed = new Set();
const OTHER_MEDIA = /\.(heic|heif|tif|tiff|avi|mkv|wmv|flv|mpg|mpeg|3gp|mts|m2ts|wma|aif|aiff|ape)$/i;
function leftOut(names) {   // media files of a kind this browser cannot play or show
  const bad = names.filter((n) => OTHER_MEDIA.test(n)); if (!bad.length) return;
  const kinds = [...new Set(bad.map((n) => n.slice(n.lastIndexOf('.')).toLowerCase()))].join(', ');
  const t = 'Left out ' + bad.length + (bad.length === 1 ? ' file' : ' files') + ' of a type this browser cannot play or show (' + kinds + ')';
  setMsg(t); setTimeout(() => { if ($('msg').textContent === t) setMsg(''); }, 6000);
}

function fileAgain(x, f) {   // a file that is already in the library was read again: it may work now, or have changed
  if (x.bad) { x.bad = false; ordStale(); EXP.meta.delete(x); }
  delete x.unreadable;
  if (f.lastModified === x.file.lastModified && f.size === x.file.size) return;
  const old = x.file; x.file = f; EXP.meta.delete(x); EXP.okPhotos.delete(x);
  if (PRE && PRE.song === x) PRE = null;
  if (curFile === old) curFile = f;
  history = history.map((h) => (h === old ? f : h));
}
function addFiles(list, src, explicit, fromStore, use) {   // src: the remembered source the files came from (a key, or a Map file -> key); explicit: the user picked them just now; use: 'music' or 'clips' (the button used), 'mixed' (dropped)
  let ns = 0, nv = 0; const added = [];
  const srcOf = (f) => (src instanceof Map ? src.get(f) : src);
  if (explicit) { let ch = false; for (const f of list) { const k = srcOf(f); if (k != null && EXCL[k]) { delete EXCL[k]; ch = true; } } if (ch) saveExcl(); }
  const seen = [new Map(), new Map()]; songs.forEach((x) => seen[0].set(libKey(x.file), x)); videos.forEach((x) => seen[1].set(libKey(x.file), x));
  const exSets = {}, byPath = new Map();   // byPath: where a file came from -> its entry, to find one that has changed on the disk
  for (const x of songs.concat(videos)) if (x.src != null) byPath.set(x.src + '|' + relName(x.file), x);
  const photos = photosIn(list, fromStore, (f) => use || (SRC[srcOf(f)] || {}).use);
  for (const f of list) {
    const isA = AUDIO_EXT.test(f.name), isP = photos.has(f), isV = !isA && (VIDEO_EXT.test(f.name) || isP); if (!isA && !isV) continue;
    const k = srcOf(f), id = libKey(f), tab = seen[isA ? 0 : 1];
    if (k != null && EXCL[k]) { const ex = exSets[k] || (exSets[k] = new Set(EXCL[k])); if (ex.has(id)) continue; }
    const same = tab.get(id);
    if (same) { if (same.src == null && k != null) same.src = k; if (fromStore) same.stored = true; else fileAgain(same, f); continue; }
    const was = k != null && !fromStore ? byPath.get(k + '|' + relName(f)) : null;
    if (was && was.file !== curFile && (isA ? songs : videos).includes(was)) {   // the same file with another size: it was changed on the disk
      tab.delete(libKey(was.file)); tab.set(id, was); if (!isA) clipFlush(vidKey(was.file)); fileAgain(was, f); was.stateLoaded = false; delete was.state;
      if (!isA) { setVideoMap(was, null); was.mapLoaded = was.mapEdited = was.mapDone = false; }
      continue;
    }
    const it = isA ? { file: f, name: f.name.replace(/\.[^.]+$/, ''), src: k } : { file: f, name: f.name, src: k, autoTags: folderTagsOf(f), photo: isP };
    tab.set(id, it); (isA ? songs : videos).push(it); if (fromStore) it.stored = true; added.push(it); if (isA) ns++; else nv++;
  }
  sortSongs(); videos.sort(libSort);
  V.fresh();
  if (curFile) curSong = songs.findIndex((x) => x.file === curFile);   // the sort moved songs around
  renderLib(); loadVideoMaps(); loadSongStates();
  if (VE.open) veFillSel();
  if (!fromStore && (explicit || src == null)) leftOut([...list].map((f) => f.name));   // (not when a remembered folder is read again)
  if (nv && ordOn() && V.started) V.reset();   // (a clip that was missing takes its place again)
  if (nv && A.buf && !V.started) V.start().then(() => { if (A.playing) V.resume(); V.reset(); });   // videos added after the song started
  if (!fromStore) keepFiles(added);
  return { ns, nv };
}
/* ---- browsers that cannot remember folders (Firefox): keep a copy of every loaded file in IndexedDB ---- */
let keepQ = Promise.resolve();
const fmtMB = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
function keepFiles(items, asked) {
  items = items.filter((it) => !it.stored && it.src == null); if (!items.length) return keepQ;
  const total = items.reduce((a, it) => a + it.file.size, 0), note = $('keepInfo');
  if (!S.keepCopies) { note.textContent = HAS_FSA ? 'These files were not added with the Folder… or Files… buttons, so they will be gone after a refresh. Add them with those buttons and they come back by themselves.' : 'These files will be gone after a refresh. Turn on "Keep copies of files" under Library › Sources & storage to keep them (uses disk space).'; return keepQ; }
  if (!asked && total > 1e9 && !confirm('Keep copies of ' + items.length + ' files (' + fmtMB(total) + ') in this browser\'s storage? This uses that much disk space.')) { note.textContent = 'Not kept (' + fmtMB(total) + '): these files will be gone after a refresh.'; return keepQ; }
  note.textContent = '';
  keepQ = keepQ.then(async () => {
    keepSafe();
    const info = $('keepInfo'); let ok = 0, fail = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], f = it.file;
      if (!songs.includes(it) && !videos.includes(it)) continue;   // removed again while waiting
      info.textContent = 'Keeping a copy of your files in this browser… ' + (i + 1) + ' / ' + items.length;
      if (fail) { fail++; continue; }
      const done = await DB.putFile(libKey(f), { name: f.name, rel: relName(f), size: f.size, type: f.type, lm: f.lastModified, blob: f });
      if (done) { it.stored = true; ok++; } else fail++;
    }
    info.textContent = fail ? 'Could not keep ' + fail + ' file' + (fail === 1 ? '' : 's') + ' in this browser (storage full or blocked): ' + (fail === 1 ? 'it' : 'they') + ' will be gone after a refresh.' : ok ? 'Kept ' + ok + ' file' + (ok === 1 ? '' : 's') + ' in this browser.' : '';
    if (!fail) setTimeout(() => { if (info.textContent.startsWith('Kept')) info.textContent = ''; }, 4000);
    await renderDirs();
  }).catch(() => {});
  return keepQ;
}
async function keepToggle(el) {   // the checkbox was clicked
  if (S.keepCopies) {
    const items = songs.concat(videos).filter((it) => !it.stored && it.src == null), total = items.reduce((a, it) => a + it.file.size, 0);
    if (items.length && !confirm('Copy the ' + items.length + ' files you have loaded (' + fmtMB(total) + ') into this browser\'s storage? This uses that much disk space; you can switch it off again and delete the copies.')) { S.keepCopies = false; saveS(); el.checked = false; return; }
    $('keepInfo').textContent = ''; keepFiles(items, true);
  } else {
    const kept = songs.concat(videos).filter((it) => it.stored);
    $('keepInfo').textContent = '';
    if (kept.length && confirm('Also delete the ' + kept.length + ' copies already kept in this browser (' + fmtMB(kept.reduce((a, x) => a + x.file.size, 0)) + ')?\nOK deletes them; Cancel keeps them for next time.')) {
      for (const it of kept) { it.stored = false; await DB.delFile(libKey(it.file)); }
      $('keepInfo').textContent = 'Deleted the stored copies. The files stay loaded until you refresh.';
    }
    await renderDirs();
  }
}
async function restoreFiles() {   // the copies kept earlier
  const recs = await DB.allFiles(); if (!recs.length) return;
  const files = recs.map((r) => { const f = new File([r.blob], r.name, { type: r.type, lastModified: r.lm }); Object.defineProperty(f, 'webkitRelativePath', { value: r.rel || r.name }); return f; });
  addFiles(files, null, false, true);
  await renderDirs();
}
async function entryFiles(entry, out) {   // a dropped folder in browsers without file handles
  if (entry.isFile) { const f = await new Promise((res, rej) => entry.file(res, rej)); Object.defineProperty(f, 'webkitRelativePath', { value: entry.fullPath.replace(/^\//, '') }); out.push(f); }
  else if (entry.isDirectory) { const rd = entry.createReader(); let b; do { b = await new Promise((res, rej) => rd.readEntries(res, rej)); for (const e of b) await entryFiles(e, out); } while (b.length); }
}
function relabelTags() {   // the "tag clips by folder" setting changed
  for (const v of videos) v.autoTags = folderTagsOf(v.file);
  V.fresh(); V.slot[1 - V.cur].clip = null; V.reset(); renderVidList();
}
new MutationObserver(() => { const n = $('keepInfo'), w = /^(These files|Not kept)/.test(n.textContent); if ((n.dataset.kind === 'warn') !== w) n.dataset.kind = w ? 'warn' : ''; }).observe($('keepInfo'), { childList: true, characterData: true, subtree: true });   // the warning about files that will be gone hides on the Sources tab, the progress messages of Keep copies do not
const libQ = () => ($('libQ') ? $('libQ').value.trim().toLowerCase() : '');
const libMatch = (it, q, isVid, pics) => !(isVid && (it.photo ? !pics : S.markedOnly && !it.vm)) && (!q || (relName(it.file) + ' ' + (isVid ? vTags(it).join(' ') : '')).toLowerCase().includes(q));
function xBtn(title, fn) { const b = document.createElement('button'); b.className = 'x'; b.textContent = '✕'; b.title = title; b.onclick = (ev) => { ev.stopPropagation(); fn(); }; return b; }
const LIM = { s: 200, v: 120 };   // rows drawn so far in each list: more are added as you scroll down, so a big library stays quick to redraw
function moreEl(L, lim, total) { const m = document.createElement('div'); m.className = 'more'; m.style.cursor = 'default'; m.textContent = 'Showing ' + lim + ' of ' + total + ' rows. Scroll down for more.'; L.appendChild(m); }
function lazyList(L, key, render) { L.addEventListener('scroll', () => { if ((L.__total || 0) > LIM[key] && L.scrollTop + L.clientHeight > L.scrollHeight - 400) { LIM[key] += 200; render(); } }); }
function groupRows(kind, arr, rows, q) {   // [{head, n} | {i}] for the visible items, with a folder header whenever there is more than one folder
  const cnt = {}, ids = {}; for (const i of rows) { const fo = folderOf(arr[i].file); cnt[fo] = (cnt[fo] || 0) + 1; (ids[fo] || (ids[fo] = [])).push(arr[i]); }
  const grouped = new Set(arr.map((x) => folderOf(x.file))).size > 1, out = []; let last = null;
  for (const i of rows) {
    const fo = folderOf(arr[i].file);
    if (grouped && fo !== last) { last = fo; out.push({ head: fo, n: cnt[fo], items: ids[fo], open: !!q || !collapsed.has(kind + '|' + fo), key: kind + '|' + fo }); }
    if (!grouped || q || !collapsed.has(kind + '|' + fo)) out.push({ i });
  }
  out.grouped = grouped; return out;
}
function headEl(r, q, kind) {
  const h = document.createElement('div'); h.className = 'gh';
  if (kind === 'v') { const cb = document.createElement('input'); cb.type = 'checkbox'; cb.__vs = r.items; cb.title = 'Tick every clip of this folder'; cb.onclick = (e) => e.stopPropagation(); cb.onchange = () => { for (const v of r.items) { if (cb.checked) VSEL.add(v); else VSEL.delete(v); } renderVidList(); }; h.appendChild(cb); }
  h.appendChild(document.createTextNode((r.open ? '▾ ' : '▸ ') + (r.head || 'Loose files') + '   · ' + r.n));
  h.onclick = () => { if (q) return; if (collapsed.has(r.key)) collapsed.delete(r.key); else collapsed.add(r.key); renderLib(); };
  return h;
}
function foldBtn(kind, show) {   // "Fold all" / "Unfold all" for the folder headers of a list
  const b = $(kind === 's' ? 'bFoldS' : 'bFoldV'); b.style.display = show ? '' : 'none'; if (!show) return;
  const arr = kind === 's' ? songs : videos; b.textContent = [...new Set(arr.map((x) => folderOf(x.file)))].every((f) => collapsed.has(kind + '|' + f)) ? 'Unfold all' : 'Fold all';
}
function foldAll(kind) {
  const arr = kind === 's' ? songs : videos, fs = [...new Set(arr.map((x) => folderOf(x.file)))], all = fs.every((f) => collapsed.has(kind + '|' + f));
  for (const f of fs) { if (all) collapsed.delete(kind + '|' + f); else collapsed.add(kind + '|' + f); }
  renderLib();
}
function renderLib() { renderSongs(); renderVidList(); }
function renderSongs() {
  const q = libQ(), L = $('songList'), st = L.scrollTop; L.innerHTML = '';
  renderQueue();
  const rows = []; songs.forEach((s, i) => { if (libMatch(s, q, false)) rows.push(i); });
  $('songCount').textContent = songs.length + (songs.length === 1 ? ' song' : ' songs') + (q ? ' (' + rows.length + ' shown)' : '');
  $('bClrS').textContent = q ? 'Remove shown' : 'Remove all'; $('tcS').textContent = songs.length ? (q ? rows.length + ' / ' : '') + songs.length : '';
  if (!songs.length) L.innerHTML = '<div style="cursor:default;color:#888">No songs loaded yet. Use "Add music" above.</div>';
  else if (!rows.length) L.innerHTML = '<div style="cursor:default;color:#888">No song matches</div>';
  const flat = S.songOrder === 'mine', ents = flat ? rows.map((i) => ({ i })) : groupRows('s', songs, rows, q), lim = LIM.s;
  foldBtn('s', !!ents.grouped && !flat);
  for (const r of ents.slice(0, lim)) {
    if (r.head !== undefined) { L.appendChild(headEl(r, q, 's')); continue; }
    const i = r.i, s = songs[i];
    const d = document.createElement('div'); d.title = relName(s.file) + '\n(Ctrl+click plays it and keeps this window open)';
    d.style.display = 'flex'; d.style.gap = '8px';
    if (flat && !q) { const gp = document.createElement('span'); gp.className = 'grip'; gp.textContent = '⋮⋮'; gp.title = 'Drag to move this song'; d.appendChild(gp); songDrag(d, s); }
    if (i === curSong) { const pl = document.createElement('span'); pl.className = 'nowp'; pl.textContent = '▶'; pl.title = 'The song that is loaded'; d.appendChild(pl); }
    const nm = document.createElement('span'); nm.textContent = s.name; nm.style.flex = '1'; nm.style.overflow = 'hidden'; nm.style.textOverflow = 'ellipsis'; d.appendChild(nm);
    const sd = document.createElement('span'); sd.className = 'sdur'; sd.__s = s; sd.title = 'Length of the song'; if (DUR.get(libKey(s.file))) sd.textContent = fmtT(DUR.get(libKey(s.file))); d.appendChild(sd);
    if (s.state) { const b = document.createElement('span'); b.className = 'badge' + (s.state === 'edited' ? ' ed' : ''); b.textContent = s.state === 'edited' ? 'edited map' : 'auto map'; d.appendChild(b); }
    const qi = QUEUE.indexOf(s), qb = document.createElement('button'); qb.className = 'qb' + (qi >= 0 ? ' on' : ''); qb.textContent = qi >= 0 ? String(qi + 1) : '+';
    qb.title = qi >= 0 ? 'Number ' + (qi + 1) + ' in the play queue. Click to take it out.' : 'Add to the play queue: it plays after the current song';
    qb.onclick = (ev) => { ev.stopPropagation(); const k = QUEUE.indexOf(s); if (k >= 0) QUEUE.splice(k, 1); else QUEUE.push(s); renderLib(); };
    d.appendChild(qb);
    d.appendChild(xBtn('Remove from the library', () => removeLib('song', [s])));
    if (i === curSong) d.className = 'cur' + (d.className ? ' ' + d.className : '');
    d.onclick = (ev) => { playSong(i); if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey)) $('libPanel').classList.add('hidden'); };   // Ctrl+click: play it and keep the window open
    L.appendChild(d);
  }
  L.__total = ents.length; if (ents.length > lim) moreEl(L, lim, ents.length);
  L.scrollTop = st; durPump();
}
const DUR = new Map(); let durBusy = false;   // song lengths by libKey, read from the file's header one song at a time, only for the rows that are drawn
async function durPump() {
  if (durBusy) return; durBusy = true;
  const au = new Audio(); au.muted = true; au.preload = 'metadata';
  try {
    for (;;) {
      if ($('libPanel').classList.contains('hidden')) break;
      const el = [...document.querySelectorAll('#songList .sdur')].find((e) => !e.textContent && !DUR.has(libKey(e.__s.file)));
      if (!el) break;
      const s = el.__s, k = libKey(s.file), url = URL.createObjectURL(s.file);
      const d = await new Promise((res) => { const t = setTimeout(() => res(0), 4000); au.onloadedmetadata = () => { clearTimeout(t); res(isFinite(au.duration) ? au.duration : 0); }; au.onerror = () => { clearTimeout(t); res(0); }; au.src = url; });
      au.removeAttribute('src'); au.load(); URL.revokeObjectURL(url); DUR.set(k, d);
      if (d) document.querySelectorAll('#songList .sdur').forEach((e) => { if (e.__s && libKey(e.__s.file) === k) e.textContent = fmtT(d); });
    }
  } finally { durBusy = false; }
}
function renderQueue() {
  const qb = $('queueBar'); qb.innerHTML = ''; qb.style.display = QUEUE.length ? 'flex' : 'none'; if (!QUEUE.length) return;
  const h = document.createElement('b'); h.textContent = 'Up next:'; qb.appendChild(h);
  QUEUE.forEach((s, n) => {
    const c = document.createElement('span'); c.className = 'qchip'; c.textContent = (n + 1) + '. ' + s.name; c.title = s.name;
    c.appendChild(xBtn('Take it out of the queue', () => { const k = QUEUE.indexOf(s); if (k >= 0) QUEUE.splice(k, 1); renderLib(); })); qb.appendChild(c);
  });
  const cl = document.createElement('button'); cl.textContent = 'Clear queue'; cl.onclick = () => { QUEUE.length = 0; renderLib(); }; qb.appendChild(cl);
}
const VSEL = new Set(), VOPEN = new Set();   // clips ticked for the bulk bar; clips whose settings line is open
const PLAY_N = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64], VOL_N = [100, 75, 50, 25, 0];
const playLab = (n) => (n ? 'plays ' + n + (n === 1 ? ' beat' : ' beats') : 'plays: cut length'), volLab = (n) => (n ? 'sound ' + n + '%' : 'sound off');
function vSum(v) {   // the clip's own settings in a few words, for the compact row
  const n = v.map && v.map.len ? v.map.len : 0, c = v.map && v.map.vol != null ? v.map.vol : 100, t = mTags(v), a = [];
  if (n) a.push(n + (n === 1 ? ' beat' : ' beats')); if (c !== 100) a.push(c ? c + '% sound' : 'muted'); if (t.length) a.push('#' + t.join(' #'));
  return a.join(' · ');
}
function optSel(vals, cur, lab, title) {
  const sl = document.createElement('select'); sl.title = title;
  for (const n of vals) { const o = document.createElement('option'); o.value = n; o.textContent = lab(n); sl.appendChild(o); }
  sl.value = String(cur); if (sl.value !== String(cur)) { const o = document.createElement('option'); o.value = cur; o.textContent = lab(cur); sl.appendChild(o); sl.value = String(cur); }
  return sl;
}
const shownVideos = () => { const q = libQ(), pics = picsOn(); return videos.filter((v) => libMatch(v, q, true, pics)); };
function bulkSync() {
  const n = VSEL.size, all = shownVideos().length;
  $('vBulk').style.display = n ? 'flex' : 'none'; $('vbN').textContent = n + (n === 1 ? ' clip selected' : ' clips selected');
  $('vbAll').textContent = n && n === all ? 'Select none' : 'Select all shown';
}
function syncHeads() {   // a folder's tick box: all, some or none of its clips are ticked
  document.querySelectorAll('#vidList .gh input').forEach((cb) => { const a = cb.__vs || [], k = a.filter((v) => VSEL.has(v)).length; cb.checked = k > 0 && k === a.length; cb.indeterminate = k > 0 && k < a.length; });
}
function renderVidList() {
  const L = $('vidList'); if (!L) return; const st = L.scrollTop;
  if (textField(document.activeElement) && L.contains(document.activeElement)) quietKeys = performance.now() + 1500;   // the box that is being typed in goes away: the rest of the word must not set off shortcuts
  if (typeof TH !== 'undefined') TH.io.disconnect(); if (typeof VP !== 'undefined' && VP.el && !VP.pin) vpClose(); L.innerHTML = '';   // an unpinned preview belongs to a row that is gone
  if (typeof refreshGroupUI === 'function') refreshGroupUI();
  const q = libQ(), pics = picsOn(), rows = []; videos.forEach((v, i) => { if (libMatch(v, q, true, pics)) rows.push(i); });
  const shown = new Set(rows.map((i) => videos[i])); for (const v of [...VSEL]) if (!shown.has(v)) VSEL.delete(v);   // only clips you can see stay ticked
  const np = videos.filter((v) => v.photo).length, nv = videos.length - np, many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  $('vidCount').textContent = (np ? (nv ? many(nv, 'video') + ' · ' : '') + many(np, 'photo') : many(nv, 'video')) + (rows.length !== videos.length ? ' (' + rows.length + ' shown)' : '');
  $('bClrV').textContent = rows.length !== videos.length ? 'Remove shown' : 'Remove all'; $('tcV').textContent = videos.length ? (rows.length !== videos.length ? rows.length + ' / ' : '') + videos.length : '';
  bulkSync();
  if (!videos.length) { foldBtn('v', false); L.innerHTML = '<div><span class="n" style="color:#888">No videos or photos loaded yet. Use "Add videos / photos" above.</span></div>'; return; }
  if (!rows.length) { foldBtn('v', false); L.innerHTML = '<div><span class="n" style="color:#888">' + (S.markedOnly && !q ? 'No video has a valid beat map yet' : 'No video or picture matches') + '</span></div>'; return; }
  const ents = groupRows('v', videos, rows, q); foldBtn('v', ents.grouped);
  L.__ents = ents; vidRows(L, ents, 0, q);
  L.scrollTop = st; syncHeads();
}
function vidGrow() {   // scrolled near the end: add the next rows only (rebuilding them all got slower with every step)
  const L = $('vidList'), m = L.querySelector('.more'); if (!m || !L.__ents) { renderVidList(); return; }
  m.remove(); vidRows(L, L.__ents, LIM.v - 200, libQ()); syncHeads();
}
function vidRows(L, ents, from, q) {
  const lim = LIM.v;
  for (const r of ents.slice(from, lim)) {
    if (r.head !== undefined) { L.appendChild(headEl(r, q, 'v')); continue; }
    const i = r.i, v = videos[i];
    const d = document.createElement('div'); d.className = 'vr' + (VOPEN.has(v) ? ' open' : '');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.className = 'vsel'; cb.checked = VSEL.has(v); cb.title = 'Tick clips to change several at once';
    cb.onchange = () => { if (cb.checked) VSEL.add(v); else VSEL.delete(v); bulkSync(); syncHeads(); }; d.appendChild(cb);
    d.appendChild(thumbEl(v));
    const n = document.createElement('span'); n.className = 'n'; n.textContent = v.name; n.title = relName(v.file); d.appendChild(n);
    if (v.bad) { const b = document.createElement('span'); b.className = 'badge bad'; b.textContent = 'cannot play'; d.appendChild(b); }
    if (v.map && v.map.beats.length) { const b = document.createElement('span'); b.className = 'ok'; b.textContent = '● ' + v.map.beats.length + ' marks'; d.appendChild(b); }
    if (!ents.grouped) for (const t of v.autoTags || []) { const c = document.createElement('span'); c.className = 'atag'; c.textContent = t; c.title = 'Tag "' + t + '", from the folder name'; d.appendChild(c); }   // (under a folder header the name is already shown)
    const sum = document.createElement('span'); sum.className = 'vsum'; sum.textContent = vSum(v); sum.title = 'This clip\'s own settings (open Settings to change them)'; d.appendChild(sum);
    const ctl = document.createElement('div'); ctl.className = 'vctl';
    const sl = optSel(PLAY_N, v.map && v.map.len ? v.map.len : 0, playLab, 'How long this clip plays each time it comes up at random (overrides the cut length)');
    const sv = optSel(VOL_N, v.map && v.map.vol != null ? v.map.vol : 100, volLab, "The volume of this clip's own sound, when Clip audio is on (Settings, or Clip audio cues in the editor)");
    const ti = document.createElement('input'); ti.type = 'text'; ti.className = 'tags'; ti.placeholder = 'tags'; ti.maxLength = 120; ti.title = 'Extra groups this clip belongs to, separated by commas (for example: fast, city). Folder names are added automatically. Sections and pinned clips can use a group.';
    ti.value = mTags(v).join(', ');
    const upd = () => { sum.textContent = vSum(v); };   // (the row is not rebuilt, so Tab goes on to the next box)
    sl.onchange = () => { setClipLen(v, +sl.value, 2); upd(); }; sv.onchange = () => { setClipVol(v, +sv.value, 2); upd(); };
    ti.onchange = () => { setClipTags(v, ti.value, 2); ti.value = mTags(v).join(', '); upd(); };
    ctl.appendChild(sl); if (!v.photo) ctl.appendChild(sv); ctl.appendChild(ti); d.appendChild(ctl);
    const op = document.createElement('button'); op.className = 'vopen'; op.textContent = 'Settings'; op.title = v.photo ? 'Show how long this photo stays and its tags' : 'Show how long this clip plays, its sound and its tags';
    op.onclick = () => { if (VOPEN.has(v)) VOPEN.delete(v); else VOPEN.add(v); d.classList.toggle('open', VOPEN.has(v)); }; n.onclick = op.onclick; d.appendChild(op);
    if (!v.photo) { const e = document.createElement('button'); e.textContent = 'Edit map'; e.onclick = () => veOpen(i); d.appendChild(e); }
    d.appendChild(xBtn('Remove from the library', () => removeLib('video', [v])));
    L.appendChild(d);
  }
  L.__total = ents.length; if (ents.length > lim) moreEl(L, lim, ents.length);
}

/* ---- clip previews: one small picture per clip (made lazily for the rows you can see) and a hover / click player ---- */
var TH = { mem: new Map(), q: [], pend: new Set(), busy: false, vid: null };
const thKey = (v) => vidKey(v.file);
TH.io = new IntersectionObserver((es) => {
  for (const e of es) {
    const el = e.target; el.__vis = e.isIntersecting;
    if (e.isIntersecting && !el.classList.contains('has') && !el.classList.contains('none')) thumbQueue(el.__v);
  }
}, { root: $('vidList'), rootMargin: '120px' });
function thumbQueue(v) {
  if (!v || v.bad) return;
  const k = thKey(v); if (TH.mem.has(k) || TH.pend.has(k)) return;
  TH.pend.add(k); TH.q.push(v); thumbPump();
}
function thumbPaint(el, c) {   // c: {url, dur} | 'fail'
  if (c === 'fail') { el.classList.add('none'); el.classList.remove('has'); return; }
  el.style.backgroundImage = 'url(' + c.url + ')'; el.classList.add('has'); el.classList.remove('none');
  let d = el.querySelector('.td'); if (!d) { d = document.createElement('span'); d.className = 'td'; el.appendChild(d); } d.textContent = c.dur ? fmtT(c.dur) : 'photo';
}
function thumbDone(v, c) {
  const k = thKey(v); TH.mem.set(k, c); TH.pend.delete(k);
  clearTimeout(TH.infoT); TH.infoT = setTimeout(() => { if (typeof thumbInfo === 'function') thumbInfo(); }, 600);   // keep the count in Sources & storage current
  document.querySelectorAll('.vthumb').forEach((el) => { if (el.dataset.vk === k) thumbPaint(el, c); });
}
function thumbEl(v) {   // a placeholder (or the finished picture) for a list row
  const el = document.createElement('div'); el.className = 'vthumb'; el.dataset.vk = thKey(v); el.__v = v; el.title = v.bad ? 'This clip cannot be played by the browser' : v.photo ? 'Hover or click to see the photo' : 'Hover to scrub through the clip, click to play it';
  const c = TH.mem.get(thKey(v));
  if (v.bad) thumbPaint(el, 'fail'); else if (c) thumbPaint(el, c); else TH.io.observe(el);
  if (!v.bad) {
    el.onmouseenter = () => vpOpen(v, el, false);
    el.onmousemove = (e) => vpScrub(v, (e.clientX - el.getBoundingClientRect().left) / el.offsetWidth);
    el.onmouseleave = () => vpClose(false);
    el.onclick = (e) => { e.stopPropagation(); vpOpen(v, el, true); };
  }
  return el;
}
async function thumbPump() {
  if (TH.busy) return; TH.busy = true;
  try {
    while (TH.q.length) {
      const v = TH.q.pop(), k = thKey(v);   // the newest row first: it is the one being scrolled to
      if (!videos.includes(v)) { TH.pend.delete(k); continue; }
      const el = [...document.querySelectorAll('.vthumb')].find((x) => x.dataset.vk === k && x.__vis);   // (in the Library, or in the editor's list of clips)
      if (!el) { TH.pend.delete(k); continue; }   // scrolled away, filtered out, or the panel was closed: it is queued again when it shows up
      let r = await DB.get('thumb|' + k);
      if (r && r.blob && r.v === 1) { thumbDone(v, { url: URL.createObjectURL(r.blob), dur: r.dur || 0 }); continue; }
      const gen = TH.gen || 0;
      r = await thumbMake(v);
      if (gen !== (TH.gen || 0)) { TH.pend.delete(k); continue; }   // the saved pictures were cleared meanwhile
      if (!r) { thumbDone(v, 'fail'); continue; }
      DB.put('thumb|' + k, { v: 1, blob: r.blob, dur: r.dur });
      thumbDone(v, { url: URL.createObjectURL(r.blob), dur: r.dur });
    }
  } finally { TH.busy = false; }
}
function thumbMake(v) {   // one frame at about a fifth of the clip, as a small JPEG
  if (v.photo) return phDecode(v.file).then((bmp) => new Promise((res) => {
    const W = 160, H = 90, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), sc = (bmp.height > bmp.width ? Math.min : Math.max)(W / bmp.width, H / bmp.height), dw = bmp.width * sc, dh = bmp.height * sc;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh); bmp.close();
    c.toBlob((b) => res(b ? { blob: b, dur: 0 } : null), 'image/jpeg', 0.72);
  })).catch(() => null);
  return new Promise((resolve) => {
    if (!TH.vid) { TH.vid = document.createElement('video'); TH.vid.muted = true; TH.vid.playsInline = true; TH.vid.preload = 'auto'; }
    const vid = TH.vid, url = URL.createObjectURL(v.file);
    let done = false, tm = null;
    const fin = (val) => { if (done) return; done = true; clearTimeout(tm); vid.onloadedmetadata = vid.onseeked = vid.onerror = null; vid.removeAttribute('src'); vid.load(); URL.revokeObjectURL(url); resolve(val); };
    tm = setTimeout(() => fin(null), 8000);
    vid.onerror = () => fin(null);
    vid.onloadedmetadata = () => {
      const dur = vid.duration; if (!isFinite(dur) || dur <= 0 || !vid.videoWidth) return fin(null);
      vid.onseeked = () => {
        try {
          const W = 160, H = 90, c = document.createElement('canvas'); c.width = W; c.height = H;
          const g = c.getContext('2d'), sc = Math.max(W / vid.videoWidth, H / vid.videoHeight), dw = vid.videoWidth * sc, dh = vid.videoHeight * sc;
          g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(vid, (W - dw) / 2, (H - dh) / 2, dw, dh);
          c.toBlob((b) => fin(b ? { blob: b, dur } : null), 'image/jpeg', 0.72);
        } catch (e) { fin(null); }
      };
      vid.currentTime = Math.min(dur * 0.2, Math.max(0, dur - 0.1));
    };
    vid.src = url;
  });
}
var VP = { el: $('vPrev'), vid: $('vPrev').querySelector('video'), img: $('vPrev').querySelector('img'), cap: $('vPrev').querySelector('.cap'), url: null, v: null, pin: false, seeking: false, want: null };
function vpPlace(anchor) {
  const r = anchor.getBoundingClientRect(), w = 340, h = VP.el.offsetHeight || 220;
  let x = r.right + 12; if (x + w > innerWidth - 8) x = Math.max(8, r.left - w - 12);
  VP.el.style.left = x + 'px'; VP.el.style.top = clamp(r.top + r.height / 2 - h / 2, 8, Math.max(8, innerHeight - h - 8)) + 'px';
}
function vpOpen(v, anchor, pin) {
  if (VP.pin && !pin) return;   // a pinned player stays until it is closed
  const same = VP.v === v && VP.url;
  if (!same) {
    vpFree(); VP.v = v; VP.url = URL.createObjectURL(v.file);
    if (v.photo) { VP.img.onload = () => vpPlace(anchor); VP.img.src = VP.url; }
    else { VP.vid.src = VP.url; VP.vid.onloadedmetadata = () => { vpPlace(anchor); if (VP.want != null) vpSeek(); }; }
  }
  VP.el.classList.toggle('photo', !!v.photo);
  VP.cap.textContent = v.name; VP.pin = pin; VP.el.classList.add('on'); VP.el.classList.toggle('pin', pin);
  VP.vid.controls = pin; VP.vid.loop = pin;
  if (pin) { VP.vid.currentTime = 0; VP.vid.play().catch(() => {}); } else VP.vid.pause();
  vpPlace(anchor);
}
function vpSeek() {
  const d = VP.vid.duration; if (!isFinite(d) || VP.want == null || VP.seeking) return;
  VP.seeking = true; const t = VP.want * d; VP.want = null; VP.vid.currentTime = Math.min(d - 0.05, Math.max(0, t));
}
VP.vid.addEventListener('seeked', () => { VP.seeking = false; if (VP.want != null) vpSeek(); });
function vpScrub(v, f) { if (VP.pin || VP.v !== v) return; VP.want = clamp(f, 0, 1); vpSeek(); }
function vpFree() { VP.img.onload = null; VP.img.removeAttribute('src'); VP.vid.pause(); VP.vid.onloadedmetadata = null; VP.vid.removeAttribute('src'); VP.vid.load(); if (VP.url) URL.revokeObjectURL(VP.url); VP.url = null; VP.v = null; VP.want = null; VP.seeking = false; }
function vpClose(force) {
  if (VP.pin && !force) return;
  VP.pin = false; VP.el.classList.remove('on', 'pin'); vpFree();
}
$('vPrevX').onclick = () => vpClose(true);
new MutationObserver(() => { if ($('libPanel').classList.contains('hidden')) vpClose(true); else durPump(); }).observe($('libPanel'), { attributes: true, attributeFilter: ['class'] });
async function thumbInfo() {
  const r = await DB.prefix('thumb|', false);
  $('thInfo').textContent = r.n ? r.n + (r.n === 1 ? ' picture · ' : ' pictures · ') + (r.bytes >= 1e6 ? (r.bytes / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(r.bytes / 1e3)) + ' KB') : 'none yet';
}
$('thClear').onclick = async () => {
  await DB.prefix('thumb|', true);
  for (const c of TH.mem.values()) if (c !== 'fail') URL.revokeObjectURL(c.url);
  TH.mem.clear(); TH.pend.clear(); TH.q.length = 0; TH.gen = (TH.gen || 0) + 1;
  document.querySelectorAll('.vthumb').forEach((el) => { el.classList.remove('has', 'none'); el.style.backgroundImage = ''; const d = el.querySelector('.td'); if (d) d.remove(); if (el.__vis) thumbQueue(el.__v); });
  thumbInfo();
};
async function forgetSource(key) {
  await DB.delDir(key); delete SRC[key];
  if (EXCL[key]) { delete EXCL[key]; saveExcl(); }
  pendingDirs = pendingDirs.filter((d) => d.key !== key);
}
async function removeLib(kind, items) {   // take songs / videos out of the library list (maps stay saved); remembered folders keep a list of what was removed
  items = items.filter(Boolean); if (!items.length) return;
  if (EXP && (EXP.busy || EXP.batch)) { setMsg('A video is being exported: stop it first.'); setTimeout(() => setMsg(''), 2500); return; }
  const rm = new Set(items);
  if (kind === 'song') {
    const gone = curSong >= 0 && rm.has(songs[curSong]) ? songs[curSong] : AFTER && rm.has(AFTER) ? AFTER : null;   // the playing song (or the one that was to follow it) goes
    if (gone) { const at = songs.indexOf(gone); AFTER = songs.slice(at + 1).concat(songs.slice(0, at)).find((s) => !rm.has(s)) || null; }
    songs = songs.filter((s) => !rm.has(s));
    for (let k = QUEUE.length - 1; k >= 0; k--) if (rm.has(QUEUE[k])) QUEUE.splice(k, 1);   // a removed song leaves the queue
    if (PRE && rm.has(PRE.song)) PRE = null;
    curSong = curFile ? songs.findIndex((x) => x.file === curFile) : -1;   // a playing song that was removed plays on; the next song follows it
    if (!songs.length && curFile) unloadSong();   // ...unless nothing is left: then the player is empty again
    history = history.filter((f) => songs.some((s) => s.file === f));
  } else {
    videos = videos.filter((v) => !rm.has(v)); V.fresh(); for (const v of rm) { VSEL.delete(v); VOPEN.delete(v); }
    for (let i = 0; i < 2; i++) { const c = V.slot[i].clip; if (c && rm.has(c) && i !== V.cur) V.slot[i].clip = null; }
    if (V.lastClip && rm.has(V.lastClip)) V.lastClip = null;
    if (VE.open && VE.clip && rm.has(VE.clip)) veClose();
    else if (VE.open) veFillSel();
    if (videos.length) V.reset(); else V.stop();
  }
  const touched = new Set(items.map((it) => it.src).filter((k) => k != null)), gone = [];
  for (const k of touched) {
    const left = songs.some((s) => s.src === k) || videos.some((v) => v.src === k);
    if (!left) gone.push(k);   // nothing of it is left: stop remembering the source
    else if (!srcIsFile(k)) EXCL[k] = (EXCL[k] || []).concat(items.filter((it) => it.src === k).map((it) => libKey(it.file)));
  }
  saveExcl(); renderLib();
  for (const it of items) if (it.stored) { it.stored = false; await DB.delFile(libKey(it.file)); }
  for (const k of gone) await forgetSource(k);
  await renderDirs();
}
async function removeSources(keys) {   // forget remembered folders / files together with everything that came from them
  const ks = new Set(keys), ss = songs.filter((s) => ks.has(s.src)), vs = videos.filter((v) => ks.has(v.src));
  if (ss.length) await removeLib('song', ss);
  if (vs.length) await removeLib('video', vs);
  for (const k of keys) if (SRC[k] || EXCL[k]) await forgetSource(k);
  await renderDirs();
}
async function loadSongStates() {
  for (const s of songs) { if (s.stateLoaded) continue; s.stateLoaded = true; const m = await DB.get(mapKey(s.file)); s.state = m ? (m.source === 'manual' ? 'edited' : 'auto') : ''; }
  renderLib();
}
async function loadVideoMaps() {
  const todo = [];
  for (const v of videos) { if (v.mapLoaded) continue; v.mapLoaded = true; v.mapDone = false; v.mapP = DB.get(vidKey(v.file)).then((m) => { if (!v.mapEdited) setVideoMap(v, m); v.mapDone = true; }); todo.push(v.mapP); }
  await Promise.all(todo);
  renderVidList();
}
const clipReading = (v) => !!v.mapP && !v.mapDone && !v.mapEdited;
function clipWait(v, fn) {   // a change made before the clip's stored map has been read waits for it: it would replace the marks otherwise
  if (!clipReading(v)) return false;
  v.mapP.then(fn); return true;
}
const CLIPQ = new Map();   // clip maps waiting to be saved: key -> {v, done}
function saveClipSoon(v, done) {   // done(ok): told when it is in the storage
  const key = vidKey(v.file); CLIPQ.set(key, { v, done });
  clearTimeout(clipFlush.t); clipFlush.t = setTimeout(clipFlushAll, 300);
}
function clipFlush(key) {
  const q = CLIPQ.get(key); if (!q) return;
  CLIPQ.delete(key); bkMark(key, !q.v.map);
  (q.v.map ? DB.put(key, q.v.map) : DB.del(key)).then((ok) => { if (!ok) bkMark(key); if (q.done) q.done(ok); else if (!ok) V.toast('Not saved: the browser refused to store the change to ' + q.v.name); });
}
const clipFlushAll = () => { for (const k of [...CLIPQ.keys()]) clipFlush(k); };   // leaving the page: nothing waits any longer
window.addEventListener('pagehide', clipFlushAll);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') clipFlushAll(); });
function setClipLen(v, n, q) {   // q: 1 = part of a bulk change (the caller redraws), 2 = changed from its own row (no redraw, so the row keeps focus)   // per-video default length in beats (0 = follow the section / Settings cut length)
  if (clipWait(v, () => setClipLen(v, n, q))) return;
  if (!v.map) { if (!n) return; v.map = newVMap(v); }
  if (n > 0) v.map.len = n; else delete v.map.len;
  if (!mapUseful(v.map)) v.map = null;
  setVideoMap(v, v.map); v.mapEdited = true;
  shareMap(v); saveClipSoon(v);
  if (q !== 1) { V.slot[1 - V.cur].clip = null; V.reset(); } if (!q) renderVidList();
}
function setClipVol(v, n, q) {   // volume of the clip's own sound in percent (100 = as recorded); only heard when Clip audio is on
  if (clipWait(v, () => setClipVol(v, n, q))) return;
  if (!v.map) { if (n >= 100) return; v.map = newVMap(v); }
  if (n < 100) v.map.vol = n; else delete v.map.vol;
  if (!mapUseful(v.map)) v.map = null;
  setVideoMap(v, v.map); v.mapEdited = true;
  shareMap(v); saveClipSoon(v);
  if (!q) renderVidList();
}
function setClipTags(v, str, q) {   // tags = the groups a clip belongs to
  if (clipWait(v, () => setClipTags(v, str, q))) return;
  const t = cleanTags(String(str).split(','));
  if (!v.map) { if (!t.length) { if (!q) renderVidList(); return; } v.map = newVMap(v); }
  if (t.length) v.map.tags = t; else delete v.map.tags;
  if (!mapUseful(v.map)) v.map = null;
  setVideoMap(v, v.map); v.mapEdited = true;
  shareMap(v); saveClipSoon(v);
  V.fresh(); if (q !== 1) { V.slot[1 - V.cur].clip = null; V.reset(); } if (!q) renderVidList(); else if (q === 2 && typeof refreshGroupUI === 'function') refreshGroupUI();
}
function resolveRep(vm, rep) {   // repeat sections as indices into the usable marks: [{a, b, n}] sorted, never overlapping, only real repeats
  const near = (t) => { let b = 0, d = 1e9; for (let i = 0; i < vm.length; i++) { const e = Math.abs(vm[i] - t); if (e < d) { d = e; b = i; } } return b; };
  const out = rep.map((r) => ({ a: near(r.a), b: near(r.b), n: r.n })).filter((r) => r.b > r.a && r.n > 1).sort((x, y) => x.a - y.a), ok = [];
  for (const r of out) if (!ok.length || r.a >= ok[ok.length - 1].b) ok.push(r);
  return ok.length ? ok : null;
}
function shareMap(v) {   // the same file (name and size) in two folders has one saved map: an edit shows on both
  for (const t of videos) if (t !== v && t.name === v.name && t.file.size === v.file.size) { setVideoMap(t, v.map); t.mapEdited = true; }   // (cheap test: a bulk change calls this for every clip)
}
function setVideoMap(v, m) {
  v.map = m || null; v.vm = null; v.rep = null; ordStale();
  if (m && m.beats && m.beats.length >= 3) {
    const a = m.beats.filter((t) => (m.in == null || t >= m.in - 0.001) && (m.out == null || t <= m.out + 0.001));   // (both are rounded: a point set on a mark's frame includes the mark)
    if (a.length >= 3) { v.vm = Float64Array.from(a); if (Array.isArray(m.rep) && m.rep.length) v.rep = resolveRep(v.vm, m.rep); }
  }
}
function setMsg(t) { const m = $('msg'); m.textContent = t || ''; m.style.display = t ? 'block' : 'none'; }

/* ---- remembered folders (File System Access API: Chrome / Edge) ---- */
const HAS_FSA = typeof window.showDirectoryPicker === 'function';
async function scanDir(dir, prefix, out, depth) {
  if (depth > 12) return;
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'directory') {
      try { await scanDir(h, prefix + name + '/', out, depth + 1); } catch (e) { (out.unread || (out.unread = [])).push(prefix + name); }
    }
    else if (OTHER_MEDIA.test(name)) (out.other || (out.other = [])).push(name);   // (reported when the user picked the folder)
    else if (AUDIO_EXT.test(name) || VIDEO_EXT.test(name) || IMAGE_EXT.test(name)) {
      try {
        const f = await h.getFile();
        Object.defineProperty(f, 'webkitRelativePath', { value: prefix + name });   // so duplicates and sort order work like a folder input
        out.push(f);
      } catch (e) { /* file vanished or unreadable */ }
    }
  }
}
let unreadList = [], unreadT = 0;
function unreadNote(names) {   // told a moment later, so that the messages about reading folders do not wipe it
  unreadList.push(...names); clearTimeout(unreadT);
  unreadT = setTimeout(() => {
    const t = 'Could not read ' + (unreadList.length === 1 ? 'the folder “' + unreadList[0] + '”' : unreadList.length + ' subfolders (' + unreadList.slice(0, 3).join(', ') + (unreadList.length > 3 ? '…' : '') + ')') + ': everything else was loaded';
    unreadList = []; setMsg(t); setTimeout(() => { if ($('msg').textContent === t) setMsg(''); }, 6000);
  }, 400);
}
async function loadDirHandle(h, key, explicit, use) {
  const files = []; setMsg('Reading folder ' + h.name + '…');
  try { await scanDir(h, h.name + '/', files, 0); } catch (e) { const t = 'Could not read folder ' + h.name + ': ' + e.message; setMsg(t); setTimeout(() => { if ($('msg').textContent === t) setMsg(''); }, 6000); return null; }
  if (key != null && !SRC[key]) { setMsg(''); return null; }   // forgotten meanwhile
  const r = addFiles(files, key, explicit, false, use); setMsg('');
  r.other = files.other || [];
  if (files.unread) unreadNote(files.unread);
  return r;
}
async function openHandles(hs, use) {   // folders / files from a picker or a drop: remember them and load them
  const odd = hs.filter((h) => h && h.kind === 'file').map((h) => h.name);   // told at the end, after the reading messages
  hs = hs.filter((h) => h && (h.kind === 'directory' || AUDIO_EXT.test(h.name) || VIDEO_EXT.test(h.name) || IMAGE_EXT.test(h.name)));
  if (!hs.length) { leftOut(odd); return; }
  const keys = await DB.addHandles(hs.map((h) => ({ kind: h.kind === 'directory' ? 'dir' : 'file', handle: h, use }))), batch = [], map = new Map();
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i], key = keys[i], r = key != null ? registerSrc({ key, handle: h, use }) : null;
    if (h.kind === 'directory') { const res = await loadDirHandle(h, key, true, r ? r.use : use); if (res) odd.push(...res.other); if (r) r.status = res ? 'loaded' : 'missing'; }
    else { try { const f = await h.getFile(); batch.push(f); if (key != null) map.set(f, key); if (r) r.status = 'loaded'; } catch (e) { if (r) r.status = 'missing'; } }
  }
  if (batch.length) addFiles(batch, map, true);
  await renderDirs();
  leftOut(odd);
}
async function pickFolder(kind) {
  let h;
  try { h = await window.showDirectoryPicker({ id: 'beatviewer-' + kind, mode: 'read' }); } catch (e) { return; }   // cancelled
  await openHandles([h], kind === 'music' ? 'music' : 'clips');
}
async function pickFiles(kind) {
  const types = kind === 'music' ? [{ description: 'Audio', accept: { 'audio/*': ['.mp3', '.wav', '.ogg', '.oga', '.opus', '.flac', '.m4a', '.aac', '.weba'] } }] : [{ description: 'Videos and photos', accept: { 'video/*': ['.mp4', '.m4v', '.webm', '.mov', '.ogv'], 'image/*': ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'] } }];
  let hs;
  try { hs = await window.showOpenFilePicker({ id: 'beatviewer-f' + kind, multiple: true, types }); } catch (e) { return; }
  await openHandles(hs, kind === 'music' ? 'music' : 'clips');
}
let pendingDirs = [];
async function loadSource(d) {   // one remembered source whose permission is granted
  const r = registerSrc(d);
  if (d.handle.kind === 'directory') { const res = await loadDirHandle(d.handle, d.key); r.status = res ? 'loaded' : 'missing'; }
  else { try { const f = await d.handle.getFile(); r.status = 'loaded'; return f; } catch (e) { r.status = 'missing'; } }
  return null;
}
async function restoreDirs(gesture) {
  const ready = [];   // every permission is asked for first (the library's before the backgrounds'), and only then are the folders read: the click that allows asking does not outlast a long scan
  const list = await DB.dirs(); pendingDirs = []; let ask = !!gesture;
  const batch = [], map = new Map();
  for (const d of list) {
    const r = registerSrc(d);
    let p = 'denied';
    try { p = await d.handle.queryPermission({ mode: 'read' }); if (p !== 'granted' && ask) { p = await d.handle.requestPermission({ mode: 'read' }); if (p !== 'granted') ask = false; } } catch (e) {}   // after one refusal stop asking
    if (p === 'granted') ready.push(d);
    else { r.status = 'pending'; pendingDirs.push(d); }
  }
  ask = await bgPermit(ask).catch(() => false);   // the background folders are remembered apart from the library
  await abPermit(ask).catch(() => {});   // and so is the folder of the automatic backup
  for (const d of ready) { const f = await loadSource(d); if (f) { batch.push(f); map.set(f, d.key); } }
  if (batch.length) addFiles(batch, map);
  await renderDirs();
  await bgLoadPermitted().catch(() => {});
}
async function renderDirs() {
  const list = await DB.dirs(); list.forEach(registerSrc);
  const kept = songs.filter((x) => x.stored).concat(videos.filter((x) => x.stored));
  $('srcBox').style.display = list.length || kept.length ? '' : 'none'; $('srcEmpty').style.display = list.length || kept.length ? 'none' : '';
  $('srcHint').textContent = HAS_FSA ? 'Everything you load is remembered and comes back next time.' : 'This browser cannot remember folders, so loaded files are copied into its storage and come back after a refresh.';
  const L = $('srcList'); L.innerHTML = '';
  const row = (icon, name, info, warn, btns) => {
    const d = document.createElement('div'); d.className = 'src';
    const n = document.createElement('span'); n.className = 'sn'; n.textContent = icon + ' ' + name; n.title = name; d.appendChild(n);
    const st = document.createElement('span'); st.className = 'st' + (warn ? ' warn' : ''); st.textContent = info; d.appendChild(st);
    for (const b of btns) d.appendChild(b);
    L.appendChild(d);
  };
  const cnt = (k) => [songs.filter((s) => s.src === k).length, videos.filter((v) => v.src === k).length];
  for (const d of list.filter((x) => x.handle.kind === 'directory')) {
    const [a, b] = cnt(d.key), r = SRC[d.key] || {}, ex = (EXCL[d.key] || []).length, btns = [];
    if (ex) { const rb = document.createElement('button'); rb.textContent = 'Restore ' + ex + ' removed'; rb.onclick = async () => { delete EXCL[d.key]; saveExcl(); await restoreDirs(true); }; btns.push(rb); }
    btns.push(xBtn('Forget this folder and remove its songs and videos from the library', async () => { if ((a + b) > 1 && !confirm('Forget the folder "' + d.handle.name + '" and remove its ' + a + ' songs and ' + b + ' clips from the library? Saved beat maps are kept.')) return; await removeSources([d.key]); }));
    row('📁', d.handle.name, r.status === 'pending' ? 'needs permission – press Reload all' : r.status === 'missing' ? 'folder not found' : a + ' songs · ' + b + ' clips', r.status === 'pending' || r.status === 'missing', btns);
  }
  const files = list.filter((x) => x.handle.kind !== 'directory');
  if (files.length) {
    const keys = files.map((x) => x.key), pend = files.filter((x) => (SRC[x.key] || {}).status === 'pending').length, miss = files.filter((x) => (SRC[x.key] || {}).status === 'missing').length;
    const info = (files.length - pend - miss) + ' loaded' + (pend ? ' · ' + pend + ' need permission' : '') + (miss ? ' · ' + miss + ' not found' : '');
    row('🎵', files.length + (files.length === 1 ? ' single file' : ' single files'), info, !!(pend || miss), [xBtn('Forget these files and remove them from the library', async () => { if (files.length > 1 && !confirm('Forget these ' + files.length + ' files and remove them from the library? Saved beat maps are kept.')) return; await removeSources(keys); })]);
  }
  if (kept.length) row('\ud83d\udcbe', kept.length + (kept.length === 1 ? ' file' : ' files') + ' kept in this browser', fmtMB(kept.reduce((a, x) => a + x.file.size, 0)), false, [xBtn('Remove these files from the library and from browser storage', async () => { if (!confirm('Remove these ' + kept.length + ' files from the library and free their storage? Saved beat maps are kept.')) return; await removeLib('song', songs.filter((x) => x.stored)); await removeLib('video', videos.filter((x) => x.stored)); })]);
  const n = pendingDirs.length;
  $('restoreBox').style.display = n && !songs.length && !videos.length ? 'block' : 'none';
  $('bRestore').textContent = 'Reopen ' + (n > 3 ? n + ' remembered folders and files' : pendingDirs.map((d) => d.handle.name).join(' + '));
}
$('bRestore').onclick = $('bRestore2').onclick = () => restoreDirs(true);
if (HAS_FSA) {
  for (const [id, kind] of [['inSongDir', 'music'], ['inVidDir', 'video']]) $(id).addEventListener('click', (e) => { e.preventDefault(); pickFolder(kind); });   // use the picker that can be remembered; the plain input stays as the fallback
  if (typeof window.showOpenFilePicker === 'function') for (const [id, kind] of [['inSongFiles', 'music'], ['inVidFiles', 'video']]) $(id).addEventListener('click', (e) => { e.preventDefault(); pickFiles(kind); });
}
{ let libQT = null; $('libQ').addEventListener('input', () => { LIM.s = 200; LIM.v = 120; clearTimeout(libQT); libQT = setTimeout(renderLib, 150); }); }   // (not on every key: a big library takes a moment to redraw)
$('libQ').addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('libQ').value) { $('libQ').value = ''; LIM.s = 200; LIM.v = 120; renderLib(); } else $('libQ').blur(); e.stopPropagation(); } });
lazyList($('songList'), 's', renderSongs); lazyList($('vidList'), 'v', vidGrow);
$('bFoldS').onclick = () => foldAll('s'); $('bFoldV').onclick = () => foldAll('v');
/* ---- the bulk bar: change the ticked clips together */
for (const [id, vals, lab, first] of [['vbLen', PLAY_N, playLab, 'Plays…'], ['vbVol', VOL_N, volLab, 'Sound…']]) {
  const sl = $(id); const o0 = document.createElement('option'); o0.value = ''; o0.textContent = first; sl.appendChild(o0);
  for (const n of vals) { const o = document.createElement('option'); o.value = n; o.textContent = lab(n); sl.appendChild(o); }
}
function bulkDo(fn) { const sel = [...VSEL]; if (!sel.length) return; for (const v of sel) if (!clipWait(v, () => fn(v))) fn(v); V.fresh(); V.slot[1 - V.cur].clip = null; V.reset(); renderVidList(); }
const bulkTags = () => cleanTags($('vbTags').value.split(','));
$('vbAdd').onclick = () => { const t = bulkTags(); if (!t.length) return; bulkDo((v) => setClipTags(v, Array.from(new Set(mTags(v).concat(t))).join(','), 1)); $('vbTags').value = ''; };
$('vbDel').onclick = () => { const t = bulkTags(); if (!t.length) return; bulkDo((v) => setClipTags(v, mTags(v).filter((x) => !t.includes(x)).join(','), 1)); $('vbTags').value = ''; };
$('vbTags').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('vbAdd').click(); } });
$('vbLen').onchange = (e) => { const n = e.target.value; e.target.value = ''; if (n !== '') bulkDo((v) => setClipLen(v, +n, 1)); };
$('vbVol').onchange = (e) => { const n = e.target.value; e.target.value = ''; if (n !== '') bulkDo((v) => { if (!v.photo) setClipVol(v, +n, 1); }); };
$('vbAll').onclick = () => { const sh = shownVideos(); if (VSEL.size && VSEL.size === sh.length) VSEL.clear(); else sh.forEach((v) => VSEL.add(v)); renderVidList(); };
$('vbClr').onclick = () => { VSEL.clear(); renderVidList(); };
$('vbRm').onclick = () => { const it = [...VSEL]; if (!it.length) return; if (it.length > 1 && !confirm('Remove ' + it.length + ' clips from the library? Their saved beat maps are kept.')) return; VSEL.clear(); removeLib('video', it); };

async function songMap(song, buf, announce) {   // the saved beat map of a song, or a fresh analysis of it
  let m = await DB.get(mapKey(song.file));
  const hasOwnWork = (x) => !!(x.cues || x.countdown || x.sections || x.groups || x.looks || x.speeds || x.trp || x.trans || x.bg || x.clipSize || x.clipPos || x.bbLook || x.npLook || x.npText || x.order);
  const usable = (x) => (x && x.v === 1 && (x.source !== 'default' || hasOwnWork(x)) ? x : null);   // a stored 'default' map is what a failed analysis leaves behind: try again (unless it holds cues, a countdown, looks...)
  m = usable(m);
  if (!m) {
    if (announce) announce();
    m = await detect(buf, song.file);
    const late = usable(await DB.get(mapKey(song.file))); if (late) return late;   // imported, or made in another tab, while the song was being analysed
    if (m.source !== 'default') { DB.put(mapKey(song.file), m); song.state = 'auto'; renderLib(); }   // do not keep a made-up grid as if it were an analysis
  }
  return m;
}
function prefetchSong(song) {   // decode and analyse a song ahead of time, so the crossfade can start the moment it is due
  if (PRE && PRE.song === song) return;
  const pre = PRE = { song, ready: false, failed: false, buf: null, m: null };
  pre.p = (async () => {
    try { A.init(); const buf = await A.ctx.decodeAudioData(await song.file.arrayBuffer()), m = await songMap(song, buf); if (PRE === pre) { pre.buf = buf; pre.m = m; pre.ready = true; } }
    catch (e) { pre.failed = true; }
  })();
}
async function playSong(i, fromHistory, opts) {   // opts: {cross: seconds} an automatic crossfade into this song; {noStart: true} load it without playing (batch export)
  opts = opts || {};
  if (EXP && (EXP.busy || (EXP.batch && !opts.batch))) return;
  if (i < 0 || i >= songs.length) return;
  edLeave();
  const tok = ++loadTok, song = songs[i]; loadingTok = tok;
  const qi = QUEUE.indexOf(song); if (qi >= 0) QUEUE.splice(qi, 1);   // it was next in line (or the user picked a queued song by hand)
  if (!fromHistory && curSong >= 0 && curSong !== i && songs[curSong]) history.push(songs[curSong].file);
  curSong = i; curFile = song.file; AFTER = null; renderLib();
  A.init(); A.ctx.resume().catch(() => {});
  const pre = PRE && PRE.song === song ? PRE : null, cross = opts.cross && pre && pre.ready && A.playing && A.buf ? opts.cross : 0, t0 = A.ctx.currentTime;
  if (cross) A.beginTail(cross);
  flushSave(); A.stopAll(!!cross); setMap(null); V.pause(); V.nextCutTime = null; V.nextCutBeat = -1; V.nextCutPos = -1; V.onSeek();   // onSeek: plans and the prepared next clip belong to the old song
  $('title').textContent = song.name; document.title = song.name + ' · Beat Viewer'; $('empty').style.display = 'none';
  if (!cross) setMsg('Loading “' + song.name + '”…'); updatePlayBtn();
  let buf = null, m = null;
  if (pre && !pre.failed) { if (!pre.ready && pre.p) { await pre.p; if (tok !== loadTok) return; } if (pre.ready) { buf = pre.buf; m = pre.m; } }
  if (!buf) {
    try { buf = await A.ctx.decodeAudioData(await song.file.arrayBuffer()); }
    catch (e) { if (tok !== loadTok) return; loadingTok = -1; song.unreadable = true; setMsg('Cannot decode this file: ' + song.name); setTimeout(() => { if (tok === loadTok) { setMsg(''); if (!opts.noStart) onSongEnd(); } }, 1800); return; }
    if (tok !== loadTok) return;
    m = await songMap(song, buf, () => setMsg('Analyzing beats…'));
    if (tok !== loadTok) return;
  }
  if (PRE && PRE.song === song) PRE = null;   // used up: lets go of the decoded copy
  A.buf = buf; delete song.unreadable; setMap(m); expSongChanged();
  if (videos.length) { if (!cross) setMsg('Loading video…'); if (S.markedOnly || m.order) await Promise.all(videos.map((v) => v.mapP).filter(Boolean)); if (tok !== loadTok) return; if (ordSave()) persistMap(); if (V.started && m.order && !cross && !opts.noStart) await ordShow(tok); else await V.start(); if (tok !== loadTok) return; }
  setMsg(''); loadingTok = -1;
  if (VE.open) V.pause();   // (the clip editor was opened meanwhile: the song waits until Play is pressed)
  if (opts.noStart || VE.open) { npShow(song.name); updatePlayBtn(); return; }
  A.startAt(0, cross ? Math.max(0.4, cross - (A.ctx.currentTime - t0)) : 0); V.resume(); V.reset(); updatePlayBtn();
  npShow(song.name);
}
function unloadSong() {   // back to the empty start screen
  edLeave(); npHide();
  ++loadTok; flushSave(); A.stopAll(); setMap(null); V.pause(); V.nextCutTime = null; V.nextCutBeat = -1; V.nextCutPos = -1; V.onSeek();
  V.els.forEach((el) => el.classList.remove('on')); V.started = false;
  curFile = null; curSong = -1; history = []; QUEUE.length = 0; PRE = null; NEXT = null; AFTER = null;
  $('title').textContent = ''; document.title = 'Beat Viewer'; $('empty').style.display = ''; setMsg(''); updatePlayBtn();
  $('clipTxt').textContent = ''; $('seek').value = 0; $('tCur').textContent = '0:00'; $('tDur').textContent = '0:00';
  expSongChanged();
}
function onSongEnd() {
  updatePlayBtn();
  if (!songs.length) return;
  const n = pickNext(); if (n >= 0) { playSong(n); return; }
  npHide(); setMsg('None of the loaded songs can be decoded'); setTimeout(() => setMsg(''), 3500);
}
function xfLen() { return A.buf ? Math.max(0, Math.min(S.xfade, A.buf.duration / 3)) : 0; }
function xfadeTick() {   // every frame while a song plays: get the next one ready, then overlap it with the end of this one
  const xf = xfLen(); if (!xf || A.lp || !A.playing || songs.length < 2 || (EXP && (EXP.busy || EXP.batch))) return;
  const rem = A.buf.duration - A.raw(); if (rem > xf + 10) return;
  const nx = pickNext(); if (nx < 0 || nx === curSong) return;
  const song = songs[nx];
  if (!PRE || PRE.song !== song) { prefetchSong(song); return; }
  if (PRE.ready && rem <= xf + 0.05) playSong(nx, false, { cross: Math.min(xf, PRE.buf.duration / 3, Math.max(0.3, rem)) });
}
function prevSong() {
  if (A.buf && A.raw() > 3) { A.seek(0); V.reset(); return; }
  let hi = -1; while (history.length && hi < 0) { const f = history.pop(); hi = songs.findIndex((x) => x.file === f); }
  if (hi >= 0) playSong(hi, true); else if (A.buf) { A.seek(0); V.reset(); }
}
function togglePlay() {
  if (EXP && (EXP.busy || EXP.batch)) return;
  if (loadingTok === loadTok) return;
  if (!A.buf) {
    if (!songs.length) { show('libPanel'); return; }
    let ok = songs.map((s, i) => i).filter((i) => !songs[i].unreadable); if (!ok.length) ok = songs.map((s, i) => i);
    playSong(ok[S.shuffle ? Math.floor(Math.random() * ok.length) : 0]); return;
  }
  if (A.playing) { A.pause(); V.pause(); } else { A.resume(); V.resume(); V.reset(true); }
  updatePlayBtn();
}
function updatePlayBtn() { $('bPlay').innerHTML = A.playing ? '&#9208;' : '&#9654;'; }

