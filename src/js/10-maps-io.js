/* ============================================================ map import / export */
const finite = (v, d) => (Number.isFinite(v) ? v : d);
const finites = (a, max = 200000) => (Array.isArray(a) ? a.filter(Number.isFinite).slice(0, max) : []);
function cleanSongMap(m) {   // imported files are untrusted: rebuild the object from validated fields only
  if (!m || m.type !== 'song' || typeof m.name !== 'string') return null;
  const all = finites(m.beats, 30000).sort((a, b) => a - b), early = all.filter((x) => x < -5).length;   // (nudging the grid can put the first beats just before 0:00)
  const beats = []; for (const t of all.slice(early)) if (!beats.length || t - beats[beats.length - 1] >= 0.02) beats.push(t);   // no duplicate or packed-together beats
  if (beats.length < 2) return null;
  const bar = clamp(Math.round(finite(m.bar, 4)), 2, 7);
  return {
    v: 1, type: 'song', name: m.name.slice(0, 512), size: finite(m.size, 0), duration: finite(m.duration, beats[beats.length - 1]),
    bar, down: mod(Math.round(finite(m.down, 0)) - early, bar), grid: !!m.grid, source: String(m.source || 'manual').slice(0, 20), bpm: clamp(finite(m.bpm, 120), 30, 300), beats,
    patterns: (Array.isArray(m.patterns) ? m.patterns : []).filter((p) => p && Number.isFinite(p.from) && Number.isFinite(p.to) && PAT_KEYS.includes(p.pat)).slice(0, 3000).map((p) => ({ from: p.from, to: p.to, pat: p.pat, ...(p.b ? { b: 1 } : {}) })),
    edits: { add: finites(m.edits && m.edits.add, 50000).sort((a, b) => a - b), del: finites(m.edits && m.edits.del, 50000) },
    ...(Array.isArray(m.sections) && m.sections.length ? { sections: m.sections.filter((x) => x && Number.isFinite(x.from) && Number.isFinite(x.to) && Number.isFinite(x.cut) && x.cut >= 0 && x.cut <= 64).slice(0, 3000).map((x) => ({ from: x.from, to: x.to, cut: Math.round(x.cut), ...(x.b ? { b: 1 } : {}) })) } : {}),
    ...(cleanCues(m.cues) ? { cues: cleanCues(m.cues) } : {}),
    ...(cleanGroups(m.groups) ? { groups: cleanGroups(m.groups) } : {}),
    ...(cleanLooks(m.looks) ? { looks: cleanLooks(m.looks) } : {}),
    ...(cleanSpeeds(m.speeds) ? { speeds: cleanSpeeds(m.speeds) } : {}),
    ...(cleanTrp(m.trp) ? { trp: cleanTrp(m.trp) } : {}),
    ...(TRANS_KEYS.includes(m.trans) ? { trans: m.trans } : {}),
    ...(cleanBgSpec(m.bg) ? { bg: cleanBgSpec(m.bg) } : {}),
    ...(Number.isFinite(m.clipSize) ? { clipSize: clamp(Math.round(m.clipSize), 30, 100) } : {}),
    ...(Object.prototype.hasOwnProperty.call(CLIP_POS, m.clipPos) ? { clipPos: m.clipPos } : {}),
    ...(m.countdown ? { countdown: cleanCountdown(m.countdown) } : {}),
    ...(m.bbLook && typeof m.bbLook === 'object' ? { bbLook: cleanOwnBB(m.bbLook) } : {}),
    ...(m.npLook && typeof m.npLook === 'object' ? { npLook: cleanNP(m.npLook) } : {}),
    ...(cleanOrder(m.order) ? { order: cleanOrder(m.order) } : {}),
    ...(cleanNpText(m.npText) ? { npText: cleanNpText(m.npText) } : {}),
  };
}
const CD_STYLE_KEYS = ['cdFont', 'cdSize', 'cdColor', 'cdFxKind', 'cdFxColor', 'cdY', 'cdAnim', 'cdMsgSize', 'cdMsgColor', 'cdMsgAnim', 'cdPos', 'cdGrad', 'cdColor2', 'cdMid', 'cdColorMid', 'cdMsgSame'];
const CD_ENUMS = { cdFont: ['sans', 'impact', 'mono', 'serif', 'script'], cdFxKind: ['none', 'shadow', 'outline', 'glow'], cdAnim: ['pop', 'shrink', 'fade', 'none'], cdMsgAnim: ['zoom', 'slide', 'fade'], cdPos: ['free', 'marker'], cdGrad: ['off', 'smooth', 'steps'], cdMsgSame: ['below', 'same'] };
const CD_NUMS = { cdSize: [6, 50], cdY: [10, 85], cdMsgSize: [2, 24] };
function cleanStyle(st) {   // only known keys with valid values survive
  if (!st || typeof st !== 'object') return undefined;
  const o = {};
  for (const k of CD_STYLE_KEYS) {
    const v = st[k];
    if (CD_ENUMS[k]) { if (CD_ENUMS[k].includes(v)) o[k] = v; }
    else if (CD_NUMS[k]) { if (Number.isFinite(v)) o[k] = clamp(v, CD_NUMS[k][0], CD_NUMS[k][1]); }
    else if (k === 'cdMid') { if (typeof v === 'boolean') o[k] = v; }
    else if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) o[k] = v;
  }
  return o;
}
function cleanProps(c) {
  if (!c || typeof c !== 'object') return {};
  return { len: clamp(Math.round(finite(c.len, 10)), 1, 99), step: c.step === 'bar' ? 'bar' : c.step === 2 ? 2 : 1, mode: c.mode === 'time' ? 'time' : c.mode === 'secs' ? 'secs' : 'count', msg: String(c.msg || '').slice(0, 120), msgDur: clamp(finite(c.msgDur, 4), 0.5, 120), msgB: Number.isFinite(c.msgB) && c.msgB > 0 ? clamp(c.msgB, 0.25, 512) : 0, zero: c.zero !== false };
}
function cleanCues(a) {
  if (!Array.isArray(a)) return undefined;
  const out = [], ids = new Set();
  for (const c of a.slice(0, 500)) {
    if (!c || !Object.prototype.hasOwnProperty.call(CUE_TYPES, c.type) || !Number.isFinite(c.t) || c.t < 0) continue;
    let id = String(c.id || '').replace(/[^\w-]/g, '').slice(0, 24) || 'c' + out.length; while (ids.has(id)) id += 'x'; ids.add(id);
    const o = { id, t: c.t, type: c.type };
    if (c.type === 'text' || c.type === 'countdown') o.text = String(c.text || '').slice(0, 120);
    if (c.type === 'bg') { o.bg = cleanBgSpec(c.bg, true) || 'song'; o.kind = TRANS_KEYS.includes(c.kind) ? c.kind : 'fade'; o.tb = clamp(finite(c.tb, 2), 0, 64); if (c.hide === true) o.hide = true; }
    else if (c.type === 'size') { if (Number.isFinite(c.cs)) o.cs = clamp(Math.round(c.cs), 30, 100); if (Object.prototype.hasOwnProperty.call(CLIP_POS, c.cp)) o.cp = c.cp; o.tb = clamp(finite(c.tb, 2), 0, 64); }
    else if (c.type !== 'cut' && c.type !== 'clip' && c.type !== 'audio' && c.type !== 'trans') { if (Number.isFinite(c.db) && c.db > 0) o.db = clamp(Math.round(c.db * 100) / 100, 0.25, 512); else o.dur = clamp(finite(c.dur, 3), 0.1, 120); }
    if (c.type === 'pic') { o.pic = typeof c.pic === 'string' ? c.pic.slice(0, 200) : ''; o.ps = clamp(Math.round(finite(c.ps, 40)), 5, 100); o.pp = Object.prototype.hasOwnProperty.call(CLIP_POS, c.pp) ? c.pp : 'c'; o.fade = clamp(finite(c.fade, 0.3), 0, 30); }
    if (c.type === 'trans') { o.kind = ['none', 'fade', 'zoom', 'slide', 'blur', 'flash', 'glitch', 'random'].includes(c.kind) ? c.kind : 'fade'; if (c.once === true) o.once = true; if (Number.isFinite(c.ms) && c.ms > 0) o.ms = clamp(Math.round(c.ms), 40, 600); }
    if (c.type === 'audio') { o.level = clamp(Math.round(finite(c.level, 100)), 0, 100); o.fade = clamp(finite(c.fade, 1), 0, 30); }
    if (c.type === 'clip') { const gt = cleanTags([c.group])[0]; if (gt) o.group = gt; o.vid = String(c.vid || '').slice(0, 700); o.vname = String(c.vname || '').slice(0, 512); o.beats = clamp(Math.round(finite(c.beats, 8)), 1, 512); if (Number.isFinite(c.from) && c.from >= 0) o.from = c.from; }
    const hex = (v) => /^#[0-9a-fA-F]{6}$/.test(v);
    if (c.type === 'flash' || c.type === 'strobe') o.color = hex(c.color) ? c.color : '#ffffff';
    if (c.type === 'tint') o.color = hex(c.color) ? c.color : '#ff3b5c';
    if (c.type === 'shake' || c.type === 'punch' || c.type === 'tint') o.amt = clamp(finite(c.amt, c.type === 'punch' ? 0.15 : c.type === 'tint' ? 0.35 : 0.5), 0.02, 1);
    if (c.type === 'strobe') o.rate = [0.5, 1, 2, 4].includes(+c.rate) ? +c.rate : 1;
    if (c.type === 'look') o.look = LOOK_KEYS.includes(c.look) ? c.look : 'invert';
    if (c.type === 'text') {   // optional per-cue text style; anything missing follows the countdown message style
      if (hex(c.color)) o.color = c.color;
      if (c.font && Object.prototype.hasOwnProperty.call(CD_FONTS, c.font)) o.font = c.font;
      if (Number.isFinite(c.size)) o.size = clamp(c.size, 2, 24);
      if (['none', 'shadow', 'outline', 'glow'].includes(c.fx)) o.fx = c.fx;
      if (hex(c.fxc)) o.fxc = c.fxc;
      if (c.anim && Object.prototype.hasOwnProperty.call(CUE_ANIMS, c.anim) && c.anim !== 'default') o.anim = c.anim;
      if (['top', 'middle', 'bottom'].includes(c.pos)) o.pos = c.pos;
      if (c.caps === true) o.caps = true;
    }
    if (c.type === 'countdown') { const p = cleanProps(c); o.len = p.len; o.mode = p.mode; o.step = p.step; o.zero = p.zero; }
    out.push(o);
  }
  out.sort((x, y) => x.t - y.t);
  return out.length ? out : undefined;
}
function cleanCountdown(c) {
  if (!c || typeof c !== 'object') return undefined;
  const st = c.style ? cleanStyle(c.style) : null;
  return { on: !!c.on, target: Number.isFinite(c.target) ? c.target : null, ...cleanProps(c), ...(st && Object.keys(st).length ? { style: st } : {}) };
}
function cleanVideoMap(m) {
  if (!m || m.type !== 'video' || typeof m.name !== 'string') return null;
  const reps = (Array.isArray(m.rep) ? m.rep : []).filter((r) => r && Number.isFinite(r.a) && Number.isFinite(r.b) && r.a >= 0 && r.b > r.a).slice(0, 64).map((r) => ({ a: r.a, b: r.b, n: clamp(Math.round(finite(r.n, 2)), 1, 99) }));
  const beats = finites(m.beats).filter((t) => t >= 0).sort((a, b) => a - b), len = Number.isFinite(m.len) && m.len > 0 ? clamp(Math.round(m.len), 1, 512) : 0, tags = cleanTags(m.tags), vol = Number.isFinite(m.vol) ? clamp(Math.round(m.vol), 0, 100) : 100;
  if (!beats.length && !len && !tags.length && vol >= 100 && !Number.isFinite(m.in) && !Number.isFinite(m.out)) return null;
  return {
    ...(len ? { len } : {}),
    ...(vol < 100 ? { vol } : {}),
    ...(tags.length ? { tags } : {}),
    ...(reps.length && beats.length ? { rep: reps } : {}),
    v: 1, type: 'video', name: m.name.slice(0, 512), size: finite(m.size, 0), duration: finite(m.duration, 0), beats, land: m.land === 'hits' ? 'hits' : 'grid',
    in: Number.isFinite(m.in) ? m.in : null, out: Number.isFinite(m.out) ? m.out : null, fps: clamp(finite(m.fps, 30), 10, 120), bpm: Number.isFinite(m.bpm) ? m.bpm : null, source: String(m.source || 'manual').slice(0, 20),
  };
}
const stable = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((r, x) => ((r[x] = v[x]), r), {}) : v));   // JSON with sorted keys, for comparing
const SET_SKIP = ['keepCopies', 'volume'];   // per-device: not part of a backup
const isSettingKey = (k) => k in DEF && !SET_SKIP.includes(k) && !CD_STYLE_KEYS.includes(k) && !BB_ALL.includes(k) && !NP_KEYS.includes(k);   // the countdown style and the beat bar look have their own defaults
function settingsOut() { const r = {}; for (const k in DEF) if (isSettingKey(k)) r[k] = S[k]; return r; }
function settingClean(k, v) {   // an imported setting is accepted only if the control it belongs to would accept it
  if (k === 'logo') return typeof v === 'string' && v.length <= 200 ? v : undefined;
  if (k === 'bgFile') return typeof v === 'string' && v.length <= 512 ? v : undefined;   // (its list holds only the files loaded just now)
  const el = document.querySelector('[data-k="' + k + '"]'); if (!el) return undefined;
  if (el.type === 'checkbox') return typeof v === 'boolean' ? v : undefined;
  if (el.type === 'range' || el.type === 'number') return typeof v === 'number' && isFinite(v) ? clamp(v, el.min !== '' ? +el.min : -1e9, el.max !== '' ? +el.max : 1e9) : undefined;
  if (el.type === 'color') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
  if (el.tagName === 'SELECT') { if (typeof v !== 'string' && typeof v !== 'number') return undefined; const sv = String(v); return [...el.options].some((op) => op.value === sv) ? (typeof DEF[k] === 'number' ? +sv : sv) : undefined; }   // some selects hold numbers
  return undefined;
}
/* ---- how safe the saved work is: which maps changed since the last backup, and whether the browser promises to keep its storage */
const BK = { q: new Map(), during: null, kept: null, asked: false };
const bkRead = (k) => { try { return JSON.parse(localStorage.getItem('beatviewer.' + k)); } catch (e) { return null; } };
const bkWrite = (k, v) => { try { localStorage.setItem('beatviewer.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked: there is nothing to back up either */ } };
const bkKeys = () => { bkApply(); const a = bkRead('bkchanged'); return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []); };   // (read each time: another tab may have added to it)
function bkMark(key, gone) {   // a map was changed by hand (gone: deleted, or it came from a backup file)
  if (BK.during) { if (gone) BK.during.delete(key); else BK.during.add(key); }
  if (!BK.q.size) { abDirty(); queueMicrotask(bkApply); } BK.q.set(key, !!gone);   // (a change to thousands of clips at once is written down once)
}
function bkApply() {
  if (!BK.q.size) return;
  const q = [...BK.q]; BK.q.clear();
  const s = bkKeys(); let n = 0, add = false;
  for (const [key, gone] of q) if (s.has(key) !== !gone) { n++; if (gone) s.delete(key); else { s.add(key); add = true; } }
  if (n) { bkWrite('bkchanged', [...s]); if (add) keepSafe(); bkSync(); }
}
const byHand = (k, m) => !!m && (k.startsWith('video|') || (k.startsWith('song|') && (m.source === 'manual' || (m.patterns || []).length > 0 || ['cues', 'countdown', 'sections', 'groups', 'looks', 'speeds', 'trp', 'trans', 'bg', 'clipSize', 'clipPos', 'bbLook', 'npLook', 'npText', 'order'].some((x) => m[x]))));   // a map that holds work, not just an analysis that can be made again
async function bkStart() {   // the first time: everything made by hand so far is in no backup we know of
  if (bkRead('bkchanged')) { if (bkKeys().size || bkRead('bklast')) keepSafe(); return; }
  const all = await DB.all(); if (!DB.db) return;
  bkWrite('bkchanged', [...new Set([...bkKeys(), ...Object.keys(all).filter((k) => byHand(k, all[k]))])]);
  if (bkKeys().size) keepSafe();
  bkSync();
}
async function keepSafe() {   // ask the browser not to clear this storage when the disk runs full. Chrome decides by itself, without a question
  if (BK.asked || !navigator.storage || !navigator.storage.persist) return; BK.asked = true;
  try { BK.kept = (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (e) {}
  bkSync();
}
const DAY = 864e5;
function agoText(t) {
  const d = Math.floor((Date.now() - t) / DAY);
  return d < 1 ? 'less than a day ago' : d < 2 ? 'yesterday' : d < 14 ? d + ' days ago' : d < 60 ? Math.floor(d / 7) + ' weeks ago' : d < 730 ? Math.floor(d / 30.4) + ' months ago' : Math.floor(d / 365) + ' years ago';
}
function bkCount(s) {   // "3 songs and 1 clip"
  let a = 0, v = 0; for (const k of s) if (k.startsWith('video|')) v++; else a++;
  return [a && a + ' song' + (a === 1 ? '' : 's'), v && v + ' clip' + (v === 1 ? '' : 's')].filter(Boolean).join(' and ');
}
function bkSync() {
  if ($('libPanel').classList.contains('hidden')) return;
  const s = bkKeys(), last = +bkRead('bklast') || 0, now = Date.now(), n = bkCount(s);
  const due = s.size > 0 && (last ? now - last > 14 * DAY : s.size >= 3) && !(+bkRead('bklater') > now);
  const paused = (AB.st === 'ask' || AB.st === 'bad') && abNeeded() && !(+bkRead('bklater') > now);   // the automatic backup cannot write: say so at once
  $('bkNote').style.display = due || paused ? '' : 'none'; $('bkGo').textContent = !paused ? 'Back up now' : AB.st === 'ask' ? 'Allow' : 'Try again';
  $('bkGo').title = paused ? 'Let the automatic backup save to its folder again' : 'Download all your beat maps as one file (the same as Export all under Sources & storage)'; abSync();
  if (paused) $('bkTxt').textContent = 'The automatic backup is paused: ' + abPaused() + '.';
  else if (due) $('bkTxt').textContent = last ? 'Changed since your last backup (' + agoText(last) + '): ' + n + '.' : 'Not in any backup yet: your work on ' + n + '.';
  $('bkInfo').textContent = (last ? 'Last backup: ' + agoText(last) + ' (' + new Date(last).toLocaleDateString() + '). ' + (n ? 'Changed since: ' + n + '.' : 'Nothing changed since.') : 'No backup made yet.' + (n ? ' Your work on ' + n + ' is only in this browser.' : ''))
    + (BK.kept === true ? ' The browser keeps this storage even when the disk runs full; clearing the site data still deletes it.' : BK.kept === false ? ' The browser may clear this storage when the disk runs full, and clearing the site data deletes it.' : '');
}
$('bkGo').onclick = async () => { $('bkGo').disabled = true; try { await (AB.st === 'ask' || AB.st === 'bad' ? abFix() : exportMaps()); } finally { $('bkGo').disabled = false; } };
$('bkLater').onclick = () => { bkWrite('bklater', Date.now() + 14 * DAY); bkSync(); };
new MutationObserver(bkSync).observe($('libPanel'), { attributes: true, attributeFilter: ['class'] });
function bkJob(fn) {   // one backup at a time. fn gets done(), to be called once the copy is safe: what was changed before it began is then in a backup
  const run = async () => {
    flushSave(); clipFlushAll(); await new Promise((r) => setTimeout(r, 350));   // let an edit from the last moments (song or clip map) reach the storage first
    const before = bkKeys(); BK.during = new Set();   // (what is changed from here on may not be in the file)
    try {
      return await fn(() => { const s = bkKeys(); for (const k of before) if (!BK.during.has(k)) s.delete(k); bkWrite('bkchanged', [...s]); bkWrite('bklast', Date.now()); bkWrite('bklater', 0); });
    } finally { BK.during = null; }
  };
  return (BK.job = (BK.job || Promise.resolve()).then(run, run));
}
function bkSettings(open) {   // everything in a backup besides the maps, as text
  const o = { countdownDefault: CDT, settings: settingsOut(), barDefault: BBD, titleDefault: NPD };
  if (ORD.length) o.songOrder = ORD; if (tplGet().length) o.cueTemplates = tplGet(); if (bbLGet().length) o.barLooks = bbLGet();
  const t = JSON.stringify(o); return open ? t.slice(1, -1) : t;
}
async function bkDoc(withSet) {   // -> {n: maps, blob: the backup file}. The picture for the bar, the backgrounds and the previews are not beat maps, so they are not in it
  const maps = await DB.maps(); if (!maps) throw new Error('the browser\'s storage could not be read');
  const keys = Object.keys(maps), parts = ['{"app":"beatviewer","v":1,"exported":' + JSON.stringify(new Date().toISOString()) + ',"maps":{'];
  let t = performance.now();
  for (let i = 0; i < keys.length; i++) {   // (map by map, with breaks: a big library must not hold up the picture)
    parts.push((i ? ',' : '') + JSON.stringify(keys[i]) + ':' + JSON.stringify(maps[keys[i]]));
    if (performance.now() - t > 6 && !document.hidden) { await new Promise((r) => setTimeout(r)); t = performance.now(); }
  }
  parts.push('}' + (withSet ? ',' + bkSettings(true) : '') + '}');
  return { n: keys.length, blob: new Blob(parts, { type: 'application/json' }) };
}
function exportMaps() {
  return bkJob(async (done) => {
    const withSet = $('expWithSet').checked; let doc;
    try { doc = await bkDoc(withSet); } catch (e) { $('mapsInfo').textContent = 'Nothing was exported: ' + e.message + '.'; return; }
    if (!doc.n && !withSet) { $('mapsInfo').textContent = 'Nothing to export yet.'; return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(doc.blob); a.download = 'beatviewer-maps.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $('mapsInfo').textContent = 'Exported ' + doc.n + ' maps' + (withSet ? ' and your settings.' : '.');
    done(); bkSync();
  });
}
async function importMaps(file) {
  if (EXP.busy || EXP.batch) { $('mapsInfo').textContent = 'Wait for the video export to finish before importing.'; return; }
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { $('mapsInfo').textContent = 'That is not a valid JSON file.'; return; }
  if (!data || data.app !== 'beatviewer' || !data.maps || typeof data.maps !== 'object') { $('mapsInfo').textContent = 'Not a Beat Viewer maps file.'; return; }
  const items = [];   // sanitize first, then look at what would be overwritten
  let bad = 0;
  for (const k of Object.keys(data.maps)) {
    const v = data.maps[k];
    if (k.startsWith('song|')) { const m = cleanSongMap(v); if (m) items.push({ song: true, m, key: mapKey({ name: m.name, size: m.size }) }); else bad++; }
    else if (k.startsWith('video|')) { const m = cleanVideoMap(v); if (m) items.push({ song: false, m, key: vidKey({ name: m.name, size: m.size }) }); else bad++; }
    else bad++;
  }
  let clash = 0;
  for (const it of items) { it.exists = !!(await DB.get(it.key)); if (it.exists) clash++; }
  let cd = null;
  if (data.countdownDefault && typeof data.countdownDefault === 'object') {
    cd = { style: { ...CDT.style, ...cleanStyle(data.countdownDefault.style) }, props: { ...CDT.props, ...cleanProps(data.countdownDefault.props), ...(data.countdownDefault.props && data.countdownDefault.props.msgB === -1 ? { msgB: -1 } : {}) } };   // (-1: an old default whose seconds turn into beats on the next new countdown)
    if (stable(cd) === stable(CDT)) cd = null;
  }
  let st = null, bd = null, td = null;
  if (data.settings && typeof data.settings === 'object') { st = {}; const ds = bgMerged({ ...data.settings }); for (const k of Object.keys(ds)) { if (!isSettingKey(k)) continue; const v = settingClean(k, ds[k]); if (v !== undefined && v !== S[k]) st[k] = v; } if (!Object.keys(st).length) st = null; }
  if (data.barDefault && typeof data.barDefault === 'object') { bd = bbFill(data.barDefault, BBD); if (stable(bd) === stable(BBD)) bd = null; }
  if (data.titleDefault && typeof data.titleDefault === 'object') { td = cleanNP(data.titleDefault); if (stable(td) === stable(NPD)) td = null; }
  if (!td && !data.titleDefault && data.settings && typeof data.settings === 'object') { const o = {}; for (const k of NP_KEYS) if (k in data.settings) o[k] = data.settings[k]; if (Object.keys(o).length) { td = cleanNP({ ...NPD, ...o }); if (stable(td) === stable(NPD)) td = null; } }   // a backup from before the title look had its own default
  let od = null;
  if (Array.isArray(data.songOrder)) { od = data.songOrder.filter((x) => typeof x === 'string' && x.length < 2000).slice(0, 5000); if (!od.length || stable(od) === stable(ORD)) od = null; }
  let overwrite = true;
  const repl = [od && ORD.length ? 'your song order' : '', clash ? clash + ' map' + (clash === 1 ? '' : 's') + ' you already have' : '', cd ? 'your default countdown style' : '', st ? 'your settings' : '', bd ? 'your default beat bar look' : '', td ? 'your default song title look' : ''].filter(Boolean);
  if (repl.length) {
    overwrite = confirm('This file would replace ' + repl.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.\n\nOK = replace them with the imported ones.\nCancel = keep what you have and import only the new maps.');
  }
  let ns = 0, nv = 0, kept = 0, ntp = 0;
  if (Array.isArray(data.cueTemplates)) {   // templates are only ever added: one with a name you already use is kept as it is
    const inc = tplClean(data.cueTemplates), l = tplGet();
    for (const t of inc) { const i = l.findIndex((x) => x.name.toLowerCase() === t.name.toLowerCase()); if (i < 0 && l.length < 60) { l.push(t); ntp++; } }
    if (ntp) { tplPut(); $('tplSel').dataset.sig = ''; cueSelUI(); }
  }
  let nbl = 0; if (Array.isArray(data.barLooks)) nbl = bbLAdd(data.barLooks);
  if (overwrite && cd) { CDT = cd; saveCdt(); cdLoadStyle(); }
  if (overwrite && od) { ORD = od; try { localStorage.setItem('beatviewer.songorder', JSON.stringify(ORD)); } catch (e) {} orderChanged(); }
  const applied = overwrite && (st || bd || td);
  if (applied) { if (st) Object.assign(S, st); if (bd) { BBD = bd; saveBBD(); } if (td) { NPD = td; saveNPD(); } saveS(); }
  let lost = 0;
  for (const it of items) {
    if (it.exists && !overwrite) { kept++; continue; }
    if (!it.song) CLIPQ.delete(it.key);   // (an edit still waiting to be saved is replaced too)
    const ok = await DB.put(it.key, it.m); if (ok) bkMark(it.key, true); else lost++;   // not saved: still used until the page is closed
    if (it.song) { if (ok) ns++; if (curFile && mapKey(curFile) === it.key) { setMap(it.m); loopApply(); V.onSeek(); V.reset(); } } else { if (ok) nv++; for (const v of videos) if (vidKey(v.file) === it.key) v.mapEdited = false; }
  }
  PRE = null;   // a song read ahead still holds its old map
  videos.forEach((v) => { v.mapLoaded = false; }); songs.forEach((s) => { s.stateLoaded = false; });
  loadVideoMaps().then(() => { if (nv && A.buf && V.started) { V.onSeek(); V.reset(); } }); loadSongStates();   // (the clip on screen and the one after it follow their new marks)
  const lostTxt = lost ? ' ' + lost + ' map' + (lost === 1 ? '' : 's') + ' could not be saved (browser storage full or blocked).' : '';
  if (applied) { flushSave(); $('mapsInfo').textContent = 'Imported the backup.' + lostTxt + ' Reloading to apply the settings…'; setTimeout(() => location.reload(), lost ? 6000 : 700); return; }   // settings reach many places: a reload is the sure way to apply all of them
  $('mapsInfo').textContent = 'Imported ' + ns + ' song and ' + nv + ' video maps' + (ntp ? ' and ' + ntp + ' cue template' + (ntp === 1 ? '' : 's') : '') + (nbl ? ' and ' + nbl + ' beat bar look' + (nbl === 1 ? '' : 's') : '') + (kept ? ', kept ' + kept + ' you already had' : '') + (bad ? ' (' + bad + ' skipped as invalid)' : '') + '.' + lostTxt;
}
$('bExpMaps').onclick = exportMaps;
$('inMaps').onchange = (e) => { if (e.target.files[0]) importMaps(e.target.files[0]); e.target.value = ''; };

