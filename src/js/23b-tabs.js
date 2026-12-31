/* ============================================================ the app open in two tabs */
// What is kept in localStorage (settings, default looks, saved looks, cue templates, song order, removed files) is written whole,
// so a tab that went on with its old copy would undo what the other one changed. The browser tells every other tab about a
// change: it is taken over there. Songs and clips are saved one by one; for those both tabs say that the other one is there.
const TABS = { wait: [], told: false };
function tabNote() {   // said once, when nothing else is being said
  if (TABS.told) return; TABS.told = true;
  const t = 'Beat Viewer is open in another tab too. Work on a song in one of them only: the last tab that saves it wins.';
  const say = () => { if ($('msg').textContent) { setTimeout(say, 1000); return; } setMsg(t); setTimeout(() => { if ($('msg').textContent === t) setMsg(''); }, 9000); };
  setTimeout(say, 1200);
}
function tabTake(key, was, now) {   // one change made by another tab
  const old = was || {};
  if (key === 's' && now) {
    const d = {}; for (const k in now) if (isSettingKey(k) && now[k] !== old[k] && now[k] !== S[k]) d[k] = now[k];
    if (!Object.keys(d).length) return;
    Object.assign(S, d);
    document.querySelectorAll('[data-k]').forEach((el) => { const k = el.dataset.k; if (k in d) { if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k]; } });
    if ('folderTags' in d) relabelTags(); if ('songOrder' in d) orderChanged(); if ('bg' in d || 'bgFile' in d) bgListChanged();
    applySettings(); if (ordSave()) persistMap(); V.warnedMarks = false; V.fresh(); V.onSeek(); V.reset(); renderVidList();
  } else if (key === 'bbdef' && now) { BBD = cleanBB(now); bbLoadLook(); }
  else if (key === 'npdef' && now) { NPD = cleanNP(now); npLoadLook(); }
  else if (key === 'cddef' && now && now.style && now.props) { CDT = now; cdLoadStyle(); }
  else if (key === 'bblooks') { BBL.list = null; bbLRender(); }
  else if (key === 'cuetpl') { TPL.list = null; $('tplSel').dataset.sig = ''; cueSelUI(); }
  else if (key === 'songorder') { ORD = Array.isArray(now) ? now : []; sortSongs(); if (curFile) curSong = songs.findIndex((x) => x.file === curFile); renderLib(); }
  else if (key === 'excl') EXCL = now || {};
}
function tabRun() {   // (not while a video is being made: its settings stay as they were)
  if (expLocked()) { setTimeout(tabRun, 2000); return; }
  while (TABS.wait.length) { const [k, a, b] = TABS.wait.shift(); const q = (s) => { try { return JSON.parse(s); } catch (e) { return null; } }; tabTake(k, q(a), q(b)); }
}
window.addEventListener('storage', (e) => {
  if (!e.key || !e.key.startsWith('beatviewer.')) return;
  const k = e.key.slice(11);
  if (k === 'tab') { bkWrite('tabhere', Date.now() + '.' + Math.random()); tabNote(); return; }
  if (k === 'tabhere') { tabNote(); return; }
  TABS.wait.push([k, e.oldValue, e.newValue]); if (TABS.wait.length === 1 || !expLocked()) tabRun();
});
bkWrite('tab', Date.now() + '.' + Math.random());   // is there another one?
