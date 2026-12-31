/* ============================================================ backgrounds: what shows behind the clips */
// A background is named by a short text: 'black', 'blur' (the clip on screen, blurred), 'image' (the picture kept in
// the browser) or 'file:<name>' (a video or picture from the background files). Settings holds the default, a song can have
// its own (M.bg), and Background cues change it along the song. Everything on screen and in the exported video is worked
// out from the song time (bgStateAt), so seeking, looping and exporting all show the same.
// (Only function declarations here: some are called before this part of the script has run. The state is BG, in settings.)
function cleanBgSpec(v, cue) {   // cue: a cue may also say 'song' (back to the song's background)
  if (v === 'black' || v === 'blur' || v === 'image' || (cue && v === 'song')) return v;
  return typeof v === 'string' && v.startsWith('file:') && v.length > 5 ? v.slice(0, 517) : null;
}
function bgFileOf(spec) {   // by name; else by its place, for a file that went by its folder while another of the same name was loaded before it
  if (typeof spec !== 'string' || !spec.startsWith('file:')) return null;
  const n = spec.slice(5);
  return BG.files.find((f) => f.name === n) || BG.files.find((f) => f.path === n) || null;
}
function bgUrl(f) { return f.url || (f.url = URL.createObjectURL(f.file)); }
function bgReady(spec) { if (spec === 'black' || spec === 'blur') return true; if (spec === 'image') return !!BG.url; const f = bgFileOf(spec); return !!f && !f.bad; }
function bgDefault() { return S.bg !== 'file' ? S.bg : S.bgFile === BG_KEPT ? 'image' : 'file:' + S.bgFile; }
function bgOfSong() { return (M && M.bg) || bgDefault(); }
function bgUsable(spec) {   // a file that is not loaded gives way to the song's background, then to the Settings one
  for (const s of [spec, bgOfSong(), bgDefault()]) if (bgReady(s)) return s;
  return 'black';
}
function bgLabel(spec) {
  if (spec === 'song') return 'the song\u2019s own';
  if (spec === 'black') return 'Black';
  if (spec === 'blur') return 'Blurred clip';
  if (spec === 'image') return BG.url ? BG.name : 'Stored picture (not there)';
  const n = String(spec || '').slice(5), f = bgFileOf(spec); return !f ? n + ' (not loaded)' : f.bad ? n + ' (cannot be played)' : n;
}
function bgMissing() {   // the backgrounds this song asks for that are not there
  const want = [bgOfSong()];
  for (const c of (M && M.cues) || []) if (c.type === 'bg' && c.bg !== 'song') want.push(c.bg);
  return [...new Set(want.filter((s) => s !== 'file:' && !bgReady(s)).map((s) => (s === 'image' ? 'the stored picture' : s.slice(5) + (bgFileOf(s) ? ' (cannot be played)' : ''))))];
}
async function bgProbe(load) {   // before an export: open every background file the song may use, so that a broken one is known from the start
  const want = [bgOfSong(), bgDefault()];
  for (const c of (M && M.cues) || []) if (c.type === 'bg') want.push(c.bg);
  let bad = false;
  for (const f of new Set(want.map(bgFileOf))) {
    if (!f || f.bad) continue;
    const got = f.video ? await load(f) : await createImageBitmap(f.file).then((b) => { b.close(); return true; }, () => null);
    if (got === null) { f.bad = true; bad = true; }
  }
  if (bad) bgListChanged();
}
function bgFailed(f) { if (f && !f.bad) { f.bad = true; bgListChanged(); } }
function bgKindOf(c) {   // the transition of a Background cue; 'random' is picked from the cue's id, so it is the same every time
  if (c.kind !== 'random') return c.kind || 'fade';
  const kinds = ['fade', 'zoom', 'slide', 'blur', 'flash', 'glitch'];
  let h = 0; for (const ch of String(c.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return kinds[h % kinds.length];
}
function bgTransLen(c) {   // seconds: the length is set in beats
  if (!(c.tb > 0)) return 0;
  return B.length > 1 ? Math.max(0.05, BT(cdBeatFns().idxAt(c.t) + c.tb) - c.t) : c.tb * 0.5;
}
// {spec, hide, from, prev, u, kind}: the background at song time t, when its video started, and, while a change is under way,
// what was there before and how far the change has got (u, 0..1)
function bgStateAt(t) {
  const base = bgUsable(bgOfSong());
  let cur = { spec: base, hide: false, from: 0 }, prev = null, cue = null, next = Infinity;
  if (M && M.cues) for (const c of M.cues) {
    if (c.type !== 'bg') continue;
    if (c.t > t) { next = c.t; break; }
    const spec = c.bg === 'song' ? base : bgUsable(c.bg);
    prev = cur; cue = c;
    cur = { spec, hide: !!c.hide, from: spec === prev.spec ? prev.from : c.t };   // the same background again keeps playing
  }
  let u = 1, kind = 'none';
  if (cue) { kind = bgKindOf(cue); const len = Math.min(bgTransLen(cue), next - cue.t); if (kind !== 'none' && len > 0) u = clamp((t - cue.t) / len, 0, 1); }
  return { spec: cur.spec, hide: cur.hide, from: cur.from, prev: u < 1 ? prev : null, u, kind };
}
function bgClipsShown(st) {   // 0..1: how visible the clips are (a cue can hide them)
  const a = st.hide ? 0 : 1; if (!st.prev) return a;
  const p = st.prev.hide ? 0 : 1; return p + (a - p) * expEase(st.u);
}
// An animated picture (GIF, WebP...) for the export: {width, height, at(seconds) -> its frame then, close()}; null for a still one.
async function bgAnim(blob) {
  const type = blob.type || 'image/' + (String(blob.name || '').split('.').pop() || '').toLowerCase();
  if (typeof ImageDecoder !== 'function' || !/^image\/(gif|webp|avif|png|apng)$/.test(type)) return null;
  const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type });
  await dec.tracks.ready; await dec.completed;
  const n = dec.tracks.selectedTrack ? dec.tracks.selectedTrack.frameCount : 1;
  if (!(n > 1)) { dec.close(); return null; }
  const ends = []; let total = 0, idx = -1, frame = null, width = 0, height = 0;
  for (let i = 0; i < n; i++) {
    const { image } = await dec.decode({ frameIndex: i }), d = (image.duration || 0) / 1e6;
    total += d > 0.011 ? d : 0.1; ends.push(total);   // (browsers show a frame with no real length for a tenth of a second)
    width = image.displayWidth; height = image.displayHeight; image.close();
  }
  return {
    width, height,
    async at(t) {
      const u = mod(t, total), i = Math.min(n - 1, ends.findIndex((e) => e > u));
      if (i !== idx) { if (frame) frame.close(); frame = (await dec.decode({ frameIndex: Math.max(0, i) })).image; idx = i; }
      return frame;
    },
    close() { if (frame) frame.close(); dec.close(); },
  };
}
function bgVidTime(from, t, dur) { const q = Math.max(0, t - from); return dur > 0 && isFinite(dur) ? q % dur : q; }   // background videos loop

/* ---- on screen: two layers, so one background can change over into the next */
function bgLayers() {
  if (BG.L) return BG.L;
  BG.L = [0, 1].map(() => {
    const el = document.createElement('div'); el.className = 'bgL';
    const vid = document.createElement('video'); vid.muted = true; vid.loop = true; vid.playsInline = true; vid.preload = 'auto';
    const pic = document.createElement('div'); pic.className = 'pic';
    const cv = document.createElement('canvas');
    el.append(vid, pic, cv); $('bgStage').appendChild(el);
    const l = { el, vid, pic, cv, spec: null, url: '', drawn: '' };
    const broken = () => bgFailed(BG.files.find((f) => f.url === l.url));
    vid.onerror = () => { if (l.url) broken(); };
    vid.onloadedmetadata = () => { if (l.url && !vid.videoWidth) broken(); else if (vid.duration === Infinity) expTrueDur(vid).then(() => { vid.__prev = null; }); };   // (sound it can read, a picture it cannot; a recorded video does not say how long it is)
    vid.onseeked = () => { if (vid.__sought) { vid.__lead = Math.min(3, (performance.now() - vid.__sought) / 1000); vid.__sought = 0; } };
    return l;
  });
  return BG.L;
}
function bgLayerSet(l, spec) {
  if (l.spec === spec) return;
  l.spec = spec; l.drawn = '';
  const f = bgFileOf(spec), video = !!(f && f.video), picture = spec === 'image' || !!(f && !f.video);
  l.vid.style.display = video ? 'block' : 'none'; l.pic.style.display = picture ? 'block' : 'none'; l.cv.style.display = spec === 'blur' ? 'block' : 'none';
  if (video) { const u = bgUrl(f); if (l.url !== u) { l.url = u; l.vid.__lead = 0; l.vid.__hold = 0; l.vid.__prev = null; l.vid.src = u; } }
  else if (l.url) { l.url = ''; l.vid.removeAttribute('src'); l.vid.load(); }
  l.pic.style.backgroundImage = picture ? 'url("' + (f ? bgUrl(f) : BG.url) + '")' : '';
  if (picture && f) { const test = new Image(); test.onerror = () => bgFailed(f); test.src = bgUrl(f); }
}
function bgRefresh() { for (const l of BG.L || []) l.spec = null; }   // the files or the picture changed: load again
function bgSync(v, from, now) {   // keep a background video where the song says it should be
  const d = v.duration;
  if (!(d > 0) || v.seeking) return;
  const want = bgVidTime(from, now, d), t = performance.now(), p = v.__prev;
  const jumped = !p || p.from !== from || Math.abs(now - p.now - (A.playing ? (t - p.t) / 1000 : 0)) > 0.4;   // the song position itself moved
  v.__prev = { now, t, from };
  let off = v.currentTime - want; if (isFinite(d)) off -= d * Math.round(off / d); else off = 0;   // (the shorter way round the loop)
  if (!A.playing) { v.playbackRate = 1; if (!v.paused) v.pause(); if (Math.abs(off) > 0.04) v.currentTime = want; return; }
  // A seek takes time, a long one in a big file: aim ahead by what the last one took. Smaller differences are made up without
  // seeking again: a little faster or slower, or, when the video has run ahead, by letting it wait for the song.
  const seek = () => { v.__sought = t; v.__hold = t + 1500; v.playbackRate = 1; v.currentTime = bgVidTime(0, want + (v.__lead || 0), d); };
  if (jumped && Math.abs(off) > 0.3) seek();
  else if (!v.seeking) {
    if (Math.abs(off) > 3 && t > v.__hold) seek();
    else if (off > 0.3) { if (!v.paused) v.pause(); return; }
    else v.playbackRate = Math.abs(off) < 0.08 ? 1 : clamp(1 - off * 0.6, 0.6, 1.6);
  }
  if (v.paused) v.play().catch(() => {});
}
function bgBlurDraw(l) {   // a tiny copy of the clip on screen, enlarged and blurred by CSS: cheap compared with a second video
  const el = shownEl();
  if (!V.started || el.readyState < 2 || !el.videoWidth) return;
  const W = innerWidth, H = innerHeight, key = V.cur + '|' + el.currentTime + '|' + W + '|' + H;
  if (l.drawn === key) return;
  l.drawn = key;
  const c = l.cv, cw = 96, ch = Math.max(8, Math.round((96 * H) / Math.max(1, W)));
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d'), sc = Math.max(cw / el.videoWidth, ch / el.videoHeight), dw = el.videoWidth * sc, dh = el.videoHeight * sc;
  try { g.drawImage(el, (cw - dw) / 2, (ch - dh) / 2, dw, dh); } catch (e) {}
}
function bgShow(l, from, now, q) {   // q: the look of an outgoing layer part-way through a change (expTrans), else null
  const s = l.el.style, dim = 'brightness(' + (1 - S.bgDim / 100) + ')';
  s.display = 'block'; s.zIndex = q ? 2 : 1;
  l.el.classList.toggle('white', !!(q && q.white));
  s.opacity = q && q.a != null ? q.a : '';
  s.transform = q && (q.tx || q.sc || q.skew) ? 'translateX(' + (q.tx || 0) * 100 + '%)' + (q.skew ? ' skewX(' + q.skew + 'deg)' : '') + (q.sc ? ' scale(' + q.sc + ')' : '') : '';
  s.filter = q && q.blur ? 'blur(' + ((q.blur * innerHeight) / 1080).toFixed(1) + 'px)' : q && q.f && q.f !== 'none' ? q.f : '';
  const f = bgFileOf(l.spec), mo = bgMotion(l.spec, from, now, A.playing);
  const move = mo.sc === 1 && !mo.x && !mo.y ? '' : 'translate(' + (mo.x * 100).toFixed(3) + '%, ' + (mo.y * 100).toFixed(3) + '%) scale(' + mo.sc.toFixed(4) + ')';
  const inner = f && f.video ? l.vid : l.spec === 'blur' ? l.cv : l.pic;
  inner.style.transform = move && l.spec === 'blur' ? move + ' scale(1.25)' : move;   // (the layer's own transform belongs to the change of background)
  if (f && f.video) { l.vid.style.filter = dim; bgSync(l.vid, from, now); }
  else if (l.spec === 'blur') { l.cv.style.filter = 'blur(' + S.bgBlur + 'px) ' + dim; bgBlurDraw(l); }
  else l.pic.style.filter = dim;
}
function bgPark(l) { l.el.style.display = 'none'; if (!l.vid.paused) l.vid.pause(); }
function bgNext(now) {   // the background a cue brings in within the next few seconds
  for (const c of (M && M.cues) || []) if (c.type === 'bg' && c.t > now) return c.t - now < 8 ? bgUsable(c.bg === 'song' ? bgOfSong() : c.bg) : null;
  return null;
}
function bgFrame(now) {   // every frame
  if (!M && loadingTok === loadTok && BG.L) return;   // the next song is still being read: no flash of the Settings size and background in between
  const L = bgLayers(), st = bgStateAt(A.buf ? now : 0), old = st.prev && st.prev.spec !== st.spec ? st.prev : null;
  const has = bgFileOf(st.spec), cur = L.find((l) => l.spec === st.spec) || (has && has.url && L.find((l) => l.url === has.url)) || L.find((l) => !old || l.spec !== old.spec) || L[0];
  bgLayerSet(cur, st.spec);
  const other = L[0] === cur ? L[1] : L[0];
  if (old) bgLayerSet(other, old.spec);
  else { const nx = bgNext(now); if (nx && nx !== st.spec && bgFileOf(nx)) bgLayerSet(other, nx); }   // read ahead, so the change does not stall
  bgShow(cur, st.from, now, null);
  if (old) bgShow(other, old.from, now, expTrans(st.kind, st.u)); else bgPark(other);
  clipPlace(A.buf ? now : 0, bgClipsShown(st));
}
function bgPreview(g, w, h, now) {   // the background in the editor's small preview (the stage itself is covered by the editor)
  const st = bgStateAt(now), dim = 'brightness(' + (1 - S.bgDim / 100) + ')';
  const draw = (spec, extra, from) => {
    const mo = bgMotion(spec, from, now, A.playing), l = (BG.L || []).find((x) => x.spec === spec), f = bgFileOf(spec), post = extra ? ' ' + extra : '';
    let src = null;
    if (spec === 'blur') src = l && l.cv;
    else if (f && f.video) src = l && l.vid;
    else if (f || spec === 'image') { const u = f ? bgUrl(f) : BG.url; src = BG.thumbs.get(u); if (!src) { src = new Image(); src.src = u; BG.thumbs.set(u, src); } }
    g.save(); g.translate(w / 2 + mo.x * w, h / 2 + mo.y * h); g.scale(mo.sc, mo.sc); g.translate(-w / 2, -h / 2);
    const iw = src ? src.videoWidth || src.naturalWidth || src.width : 0, ih = src ? src.videoHeight || src.naturalHeight || src.height : 0;
    if (!iw || !ih) { g.filter = extra || 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
    else {
      const k = Math.max(w / iw, h / ih) * (spec === 'blur' ? 1.25 : 1);
      g.filter = (spec === 'blur' ? 'blur(3px) ' : '') + dim + post;
      try { g.drawImage(src, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k); } catch (e) {}
    }
    g.restore();
  };
  draw(st.spec, '', st.from);
  if (st.prev && st.prev.spec !== st.spec) {
    const q = expTrans(st.kind, st.u);
    g.save(); g.globalAlpha = q.a == null ? 1 : q.a;
    g.translate(w / 2 + (q.tx || 0) * w, h / 2); if (q.skew) g.transform(1, 0, Math.tan((q.skew * Math.PI) / 180), 1, 0, 0); if (q.sc) g.scale(q.sc, q.sc); g.translate(-w / 2, -h / 2);
    if (q.white) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } else draw(st.prev.spec, q.blur ? 'blur(3px)' : q.f && q.f !== 'none' ? q.f : '', st.prev.from);
    g.restore();
  }
  return bgClipsShown(st);
}
/* ---- the picture kept in the browser (chosen under the old "Image" option) */
function bgSet(blob, name) {
  if (BG.url) URL.revokeObjectURL(BG.url);
  BG.url = blob ? URL.createObjectURL(blob) : null; BG.name = name || 'Picture';
  bgListChanged();
}
async function bgLoad() { const r = await DB.get('bg|image'); if (r && r.blob) bgSet(r.blob, r.name); }
async function bgForget() {   // the browser's copy is deleted; if it was the default background, that goes back to black
  await DB.del('bg|image');
  if (S.bgFile === BG_KEPT) {
    S.bgFile = '';
    if (S.bg === 'file') { S.bg = 'black'; document.querySelector('[data-k="bg"]').value = 'black'; }
    saveS(); applySettings();
  }
  bgSet(null);
}

/* ---- the background files: folders and files of their own, apart from the library (Chrome and Edge remember them) */
function bgAdd(list, src) {
  let n = 0;
  const at = (f) => f.webkitRelativePath || f.name, taken = (name) => BG.files.some((x) => x.name === name);
  for (const f of [...list].sort((a, b) => at(a).localeCompare(at(b), undefined, { numeric: true }))) {
    const video = VIDEO_EXT.test(f.name);
    if (!video && !IMAGE_EXT.test(f.name)) continue;
    const path = at(f), alike = (x) => x.file.size === f.size && x.file.lastModified === f.lastModified;
    // the same file again: the same place in the same folder, or a copy of it (same name, size and date)
    const old = BG.files.find((x) => x.file.name === f.name && ((x.path === path && (x.src === src || x.bad)) || alike(x)));
    if (old) {   // one that could not be played, or has changed in its folder, is read again
      if (old.bad || (old.src === src && !alike(old))) { if (old.url) URL.revokeObjectURL(old.url); Object.assign(old, { file: f, url: null, bad: false }); }
      continue;
    }
    // a background is known by its file name; another file of the same name goes by its folder too
    let name = f.name;
    if (taken(name)) name = path;
    for (let i = 2; taken(name); i++) name = path + ' (' + i + ')';
    BG.files.push({ name, path, file: f, video, src }); n++;
  }
  BG.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return n;
}
async function bgLoadSrc(s) {
  try {
    const out = [];
    if (s.handle.kind === 'directory') await scanDir(s.handle, s.handle.name + '/', out, 0); else out.push(await s.handle.getFile());
    bgAdd(out, s); s.status = 'loaded';
    if (out.unread) unreadNote(out.unread);
  } catch (e) { s.status = 'missing'; }
}
function bgSaveSrcs() { return DB.put('bg|src', BG.srcs.filter((s) => s.handle).map((s) => s.handle)); }
async function bgSrcFor(handle) {   // the entry for this folder or file, added if new
  for (const s of BG.srcs) { try { if (s.handle && s.handle.kind === handle.kind && await s.handle.isSameEntry(handle)) return s; } catch (e) {} }
  const s = { handle, name: handle.name, status: 'pending' }; BG.srcs.push(s); return s;
}
async function bgOpen(handles) {   // from a picker
  for (const h of handles) await bgLoadSrc(await bgSrcFor(h));   // (picking a folder again also picks up new files)
  await bgSaveSrcs(); bgListChanged();
}
async function bgPermit(gesture) {   // which remembered ones may be read; a click lets the browser ask for permission
  const saved = await DB.get('bg|src');
  for (const h of Array.isArray(saved) ? saved : []) await bgSrcFor(h);
  let ask = !!gesture;
  for (const s of BG.srcs) {
    if (!s.handle) continue;
    let p = 'denied';
    try { p = await s.handle.queryPermission({ mode: 'read' }); if (p !== 'granted' && ask) { p = await s.handle.requestPermission({ mode: 'read' }); if (p !== 'granted') ask = false; } } catch (e) {}
    s.may = p === 'granted'; if (!s.may) s.status = 'pending';
  }
  return ask;   // false once the user has refused
}
async function bgLoadPermitted() { for (const s of BG.srcs) if (s.handle && s.may) await bgLoadSrc(s); bgListChanged(); }
async function bgRestore(gesture) { await bgPermit(gesture); await bgLoadPermitted(); }
async function bgDrop(src) {
  BG.files = BG.files.filter((f) => { if (f.src !== src) return true; if (f.url) URL.revokeObjectURL(f.url); return false; });
  BG.srcs = BG.srcs.filter((s) => s !== src);
  for (const s of BG.srcs) if (s.handle && s.status === 'loaded') await bgLoadSrc(s);   // a file of the same name elsewhere takes its place
  await bgSaveSrcs(); bgListChanged();
}
function bgFill(sel, value, opts, missing) {   // options [[value, label]]; a chosen value that is not among them stays listed
  const list = value && !opts.some((o) => o[0] === value) ? opts.concat([[value, missing(value)]]) : opts, sig = JSON.stringify(list);
  if (sel.dataset.sig !== sig) { sel.dataset.sig = sig; sel.textContent = ''; for (const [v, t] of list) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); } }
  sel.value = value;
}
function bgOptions(first) {   // for the song's and a cue's choice
  return first.concat([['black', 'Black'], ['blur', 'Blurred clip']], BG.url ? [['image', BG.name + ' (picture)']] : [], BG.files.map((f) => ['file:' + f.name, f.name + (f.bad ? ' (cannot be played)' : f.video ? ' (video)' : ' (picture)')]));
}
function bgListChanged() {   // the files or the picture changed: every place that lists them
  bgRefresh();
  if (S.bg === 'file' && !S.bgFile && (BG.files.length || BG.url)) { S.bgFile = BG.files.length ? BG.files[0].name : BG_KEPT; saveS(); }
  const kept = BG.url ? [[BG_KEPT, BG.name + ' (stored)']] : [];
  bgFill($('bgFile'), S.bgFile, kept.concat(BG.files.map((f) => [f.name, f.name + (f.bad ? ' (cannot be played)' : '')])), (v) => (v === BG_KEPT ? 'Stored picture (not there)' : bgFileOf('file:' + v) ? v : v + ' (not loaded)'));
  const box = $('bgSrcs'); box.textContent = '';
  const row = (text, title, fn) => { const b = document.createElement('button'); b.textContent = text; b.title = title; b.onclick = fn; return b; };
  if (BG.url) {
    const d = document.createElement('div'); d.className = 'row';
    const t = document.createElement('span'); t.className = 'hint'; t.style.margin = '0'; t.textContent = BG.name + ' \u00b7 picture kept in the browser';
    d.append(t, row('\u2715', 'Delete the copy kept in the browser (your original file is not touched)', bgForget));
    box.appendChild(d);
  }
  for (const s of BG.srcs) {
    const d = document.createElement('div'); d.className = 'row';
    const n = BG.files.filter((f) => f.src === s).length, t = document.createElement('span'); t.className = 'hint'; t.style.margin = '0';
    t.textContent = s.name + ' \u00b7 ' + (s.status === 'pending' ? 'needs permission' : s.status === 'missing' ? 'not found' : n + (n === 1 ? ' file' : ' files'));
    d.appendChild(t);
    if (s.status === 'pending') d.appendChild(row('Reconnect', 'Ask the browser for permission to read it again', () => bgRestore(true)));
    d.appendChild(row('\u2715', 'Stop using these as backgrounds (the files are not touched)', () => bgDrop(s)));
    box.appendChild(d);
  }
  if (ED.open) { styleSync(); cueSync(); }
}
for (const [id, dir] of [['inBgDir', true], ['inBgFiles', false]]) {
  if (HAS_FSA && (dir || typeof window.showOpenFilePicker === 'function')) $(id).addEventListener('click', async (e) => {   // the picker that can be remembered; the plain input stays as the fallback
    e.preventDefault();
    let hs;
    try {
      hs = dir ? [await window.showDirectoryPicker({ id: 'beatviewer-bg', mode: 'read' })]
        : await window.showOpenFilePicker({ id: 'beatviewer-fbg', multiple: true, types: [{ description: 'Videos and pictures', accept: { 'video/*': ['.mp4', '.m4v', '.webm', '.mov', '.ogv'], 'image/*': ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'] } }] });
    } catch (err) { return; }   // cancelled
    await bgOpen(hs);
  });
  $(id).onchange = (e) => {
    const list = [...e.target.files]; e.target.value = ''; if (!list.length) return;
    const folder = (list[0].webkitRelativePath || '').split('/')[0];
    const s = { handle: null, name: folder || (list.length === 1 ? list[0].name : 'Added files'), status: 'loaded' };
    BG.srcs.push(s); if (!bgAdd(list, s)) BG.srcs.pop();
    bgListChanged();
  };
}
