/* ============================================================ automatic backup: dated copies in a folder the user picked once */
// The folder's handle and the names of the files made in it are kept under 'bk|dir'. A copy is written once things have been
// quiet for a moment, or when the page is left for another one: never by counting on the page being closed. One file a day, the
// last AB_KEEP days; only files on that list are ever deleted. Whenever it cannot write, the reminder in the Library says so.
const AB_KEEP = 10, AB_QUIET = 20e3, AB_GAP = 3 * 60e3, AB_RETRY = 5 * 60e3;   // ms: without a change before a copy, between two copies, before trying again after a failure
const AB = { rec: null, st: 'off', why: '', touch: 0, seen: null, tried: 0, saved: 0 };   // st: off, ok, ask (the browser wants a click first), bad (why says what went wrong)
const abSig = () => bkSettings(false);   // the settings, looks, templates and song order as one text; the maps have their own list of changes
const abHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return s.length + '.' + (h >>> 0); };
// The folder has its own mark for "something is not in it yet": the list behind the reminder is emptied by a backup made by hand and by an import, too.
function abDirty() { AB.touch = Date.now(); bkWrite('abdirty', AB.touch + '.' + Math.random()); }
const abNeeded = () => { const h = abHash(abSig()); return !!bkRead('abdirty') || (h !== bkRead('absig') && h !== AB.mine); };   // (mine: what this tab has saved. Another tab may have saved its own settings since)
const abPut = () => DB.put('bk|dir', AB.rec);
async function abPermit(ask) {   // read the remembered folder; ask: a click lets the browser put its question
  if (!AB.rec) { const r = await DB.get('bk|dir'); if (!r || !r.handle) return; AB.rec = { handle: r.handle, made: Array.isArray(r.made) ? r.made : [] }; }
  let p = 'denied';
  try { p = await AB.rec.handle.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && ask) p = await AB.rec.handle.requestPermission({ mode: 'readwrite' }); } catch (e) {}
  if (p !== 'granted') AB.st = 'ask'; else if (AB.st !== 'bad') AB.st = 'ok';
  bkSync();
  return p === 'granted';
}
async function abName(dir) {   // today's file; one of that name that was not made here (another browser, say) is left alone
  const d = new Date(), base = 'beatviewer-backup-' + [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
  for (let i = 1; ; i++) {
    const n = base + (i > 1 ? ' (' + i + ')' : '') + '.json';
    if (AB.rec.made.includes(n)) return n;
    try { await dir.getFileHandle(n); } catch (e) { if (e.name === 'NotFoundError') return n; throw e; }
  }
}
async function abWrite() {
  if (AB.kept !== false) {   // another tab may have added a file, chosen another folder or switched it off
    const r = await DB.get('bk|dir'); if (!r || !r.handle) { AB.rec = null; AB.st = 'off'; return 'moved'; }
    AB.rec = { handle: r.handle, made: Array.isArray(r.made) ? r.made : [] };
  }
  const rec = AB.rec, dir = rec.handle, sig = abSig(), mark = bkRead('abdirty'), doc = await bkDoc(true);
  if (!doc.n) return 'empty';   // nothing made yet, or everything is gone: a good copy is not replaced by an empty one
  const name = await abName(dir), fresh = !rec.made.includes(name);
  if (AB.rec !== rec) return 'moved';   // another folder was chosen, or it was switched off, meanwhile
  if (fresh) { rec.made.push(name); await abPut(); }   // noted first: if the page is closed half-way, the file is still known as one of ours
  try {
    const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();   // (the file itself only changes when all of it has been written)
    try { await w.write(doc.blob); await w.close(); } catch (e) { try { await w.abort(); } catch (x) {} throw e; }
    if ((await fh.getFile()).size !== doc.blob.size) throw new Error('the file is not complete');
  } catch (e) {
    if (fresh) { await dir.removeEntry(name).catch(() => {}); rec.made.pop(); if (AB.rec === rec) await abPut(); }
    throw e;
  }
  if (AB.rec !== rec) return 'moved';
  while (rec.made.length > AB_KEEP) { const old = rec.made[0]; try { await dir.removeEntry(old); } catch (e) { if (e.name !== 'NotFoundError') break; } rec.made.shift(); }
  await abPut(); AB.mine = abHash(sig); bkWrite('absig', AB.mine); if (bkRead('abdirty') === mark) bkWrite('abdirty', 0);
  return 'saved';
}
function abRun() {   // write a copy now -> true when it is in the folder
  return bkJob(async (done) => {
    if (!AB.rec || expLocked() || !(await abPermit(false))) return false;
    AB.tried = Date.now();
    try {
      const r = await abWrite();
      if (r === 'saved') { done(); AB.saved = Date.now(); }
      if (r !== 'moved') { AB.st = 'ok'; AB.why = ''; }
      return r === 'saved';
    } catch (e) {
      if (!AB.rec) return false;
      if (e.name === 'NotAllowedError') AB.st = 'ask';
      else { AB.st = 'bad'; AB.why = e.name === 'NotFoundError' ? 'the folder was not found' : e.name === 'QuotaExceededError' ? 'the disk is full' : e.message || e.name; }
      return false;
    } finally { bkSync(); }
  });
}
function abTick(leaving) {   // now and then, and when the page goes out of sight
  if (!AB.rec || BK.during || expLocked()) return;
  const now = Date.now(), sig = abSig();
  if (sig !== AB.seen) { if (AB.seen != null) AB.touch = now; AB.seen = sig; }
  if (AB.st === 'ask') { abPermit(false); return; }   // (it may have been allowed from another tab)
  if (!abNeeded()) return;
  if (AB.st === 'bad' ? now - AB.tried > AB_RETRY : leaving || (now - AB.touch > AB_QUIET && now - AB.tried > AB_GAP)) abRun();
}
setInterval(abTick, 15e3, false);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') abTick(true); });
async function abChoose() {
  let h; try { h = await window.showDirectoryPicker({ id: 'beatviewer-bk', mode: 'readwrite' }); } catch (e) { return; }   // cancelled
  let same = false; try { same = !!AB.rec && await AB.rec.handle.isSameEntry(h); } catch (e) {}
  AB.rec = { handle: h, made: same ? AB.rec.made : [] }; AB.st = 'ok'; AB.why = ''; abDirty();
  AB.kept = await abPut(); bkSync();
  await abRun();
}
async function abFix() { if (await abPermit(true)) await abRun(); }   // the button next to a paused backup
async function abStop() { AB.rec = null; AB.st = 'off'; AB.why = ''; AB.saved = 0; await DB.del('bk|dir'); try { localStorage.removeItem('beatviewer.absig'); } catch (e) {} bkSync(); }
const abPaused = () => (AB.st === 'ask' ? 'the browser needs your permission for the folder \u201c' + AB.rec.handle.name + '\u201d' : AB.why);
function abSync() {   // the controls under Backup
  const on = !!AB.rec, last = +bkRead('bklast') || 0;
  $('abPick').textContent = on ? 'Change folder\u2026' : 'Choose folder\u2026'; $('abOff').style.display = on ? '' : 'none';
  $('abFix').style.display = AB.st === 'ask' || AB.st === 'bad' ? '' : 'none'; $('abFix').textContent = AB.st === 'ask' ? 'Allow' : 'Try again';
  $('abInfo').textContent = !on ? 'Pick a folder once, and a copy of your work and settings is saved there by itself shortly after you change something.'
    : AB.st === 'ok' ? 'On: saves to \u201c' + AB.rec.handle.name + '\u201d shortly after you change something, one file per day (the last ' + AB_KEEP + ' are kept).' + (AB.saved ? ' Last saved at ' + new Date(AB.saved).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.' : '') + (AB.kept === false ? ' The browser would not remember the folder: choose it again next time.' : '')
    : 'Paused: ' + abPaused() + '.' + (last ? '' : ' Nothing has been saved yet.');
}
if (typeof window.showDirectoryPicker !== 'function') $('abRow').style.display = $('abInfo').style.display = 'none';
$('abPick').onclick = abChoose; $('abOff').onclick = abStop; $('abFix').onclick = abFix;
