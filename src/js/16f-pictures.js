/* ============================================================ pictures on top: the logo, and Picture cues */
// Pictures chosen for these are kept in the browser, one entry each ('pic|' + name); Settings (the logo) and cues know them by
// name. They lie over everything else and do not move with the clips. The screen, the editor's preview and the exported
// video all draw them with picDraw. (Only function declarations here, as in the backgrounds part. The state is PIC, in settings.)
function picOf(name) { return (name && PIC.list.find((p) => p.name === name)) || null; }
function picBmp(p) {   // the picture ready to draw, or null while it is still being read (it is read when first needed)
  if (!p || p.bad) return null;
  if (!p.bmp && !p.wait) p.wait = picDecode(p.blob).then((b) => { p.bmp = b; PIC.v++; }, () => { p.bad = true; picListChanged(); });
  return p.bmp || null;   // (never closed by hand: an export may still be drawing it)
}
async function picDecode(blob) {
  const b = await createImageBitmap(blob), k = 2560 / Math.max(b.width, b.height); if (k >= 1) return b;
  const s = await createImageBitmap(b, { resizeWidth: Math.max(1, Math.round(b.width * k)), resizeHeight: Math.max(1, Math.round(b.height * k)), resizeQuality: 'high' });   // a huge photo would only take up memory
  b.close(); return s;
}
async function picFromSvg(file) {   // a drawing is kept as a picture of itself: browsers do not turn SVG files into bitmaps
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const w = im.naturalWidth || 300, h = im.naturalHeight || 150, k = 2048 / Math.max(w, h), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const png = await new Promise((r) => c.toBlob(r, 'image/png')); if (!png) throw new Error('empty'); return png;
  } finally { URL.revokeObjectURL(url); }
}
async function picAdd(file) {   // -> its name, or null when it cannot be read. The same name again takes the place of the old one
  const name = file.name.slice(0, 200); let blob = file, bmp;
  try { if (/svg/i.test(file.type) || /\.svg$/i.test(name)) blob = await picFromSvg(file); bmp = await picDecode(blob); } catch (e) { PIC.note = name + ' could not be read as a picture.'; picListChanged(); return null; }
  await PIC.ready;
  const old = picOf(name), ok = await DB.put('pic|' + name, { name, blob });
  PIC.list = PIC.list.filter((p) => p.name !== name).concat([{ name, blob, bmp }]).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  PIC.note = ok ? (old ? name + ' was replaced, everywhere it is used.' : '') : name + ' will be gone after a refresh: the browser did not store it.';
  if (ok) keepSafe();
  picListChanged(); return name;
}
async function picRemove(name) {
  await DB.del('pic|' + name);
  PIC.list = PIC.list.filter((p) => p.name !== name); PIC.note = '';
  if (S.logo === name) { S.logo = ''; saveS(); applySettings(); }
  picListChanged();
}
async function picLoad() {
  const r = await DB.list('pic|');
  PIC.list = Object.keys(r).filter((k) => r[k] && r[k].blob).map((k) => ({ name: k.slice(4), blob: r[k].blob }));
  picListChanged();
}
function picLabel(name) { const p = picOf(name); return !name ? 'no picture chosen' : name + (!p ? ' (not there)' : p.bad ? ' (cannot be read)' : ''); }
function picProblem(name) { const p = picOf(name); return !name ? 'Pick a picture, or add one' : !p ? 'Not there: add it again' : p.bad ? 'Cannot be read: add it again' : ''; }   // what the cue panel says next to the choice
function picMissing() {   // the pictures this song asks for that cannot be shown
  const want = [S.logo]; for (const c of (M && M.cues) || []) if (c.type === 'pic') want.push(c.pic);
  return [...new Set(want.filter((n) => n && (!picOf(n) || picOf(n).bad)))];
}
async function picReady() {   // before an export: everything the song needs is read
  await PIC.ready;
  for (const n of [S.logo, ...((M && M.cues) || []).filter((c) => c.type === 'pic').map((c) => c.pic)]) { const p = picOf(n); if (p && !picBmp(p)) await p.wait; }
}
// What lies on top at song time t on a W×H screen: [{p, x, y, w, h, a}], the logo last. cues: the Picture cues of that moment, from cueState
function picList(cues, W, H) {
  const bar = S.showBar ? bbH() : 0, out = [];
  const add = (name, size, pos, a) => {
    const p = picOf(name), b = picBmp(p); if (!b || !(a > 0)) return;
    const k = Math.min((W * size) / 100 / b.width, (H * size) / 100 / b.height), w = b.width * k, h = b.height * k, at = CLIP_POS[pos] || CLIP_POS.c, m = 0.03 * H;   // (placed as the clips are: see clipBoxAt)
    out.push({ p, a, w, h, x: (W - w) / 2 + at[0] * Math.max(0, (W - w) / 2 - m), y: (H - h) / 2 + at[1] * Math.max(0, (H - h) / 2 - m - (at[1] > 0 ? bar : 0)) });
  };
  for (const { c, a } of cues) add(c.pic, c.ps || 40, c.pp, a);
  add(S.logo, S.logoSize, S.logoPos, S.logoOp / 100);
  return out;
}
function picDraw(g, list) {
  g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const al = g.globalAlpha; for (const q of list) { g.globalAlpha = al * q.a; g.drawImage(q.p.bmp, q.x, q.y, q.w, q.h); }
  g.restore();
}
function picFrame(now, cues) {   // every frame; the canvas is only touched when something has changed
  for (const c of (M && M.cues) || []) if (c.type === 'pic' && c.t > now && c.t < now + 8) picBmp(picOf(c.pic));   // read ahead
  const cv = $('picTop'), W = innerWidth, H = innerHeight, dpr = window.devicePixelRatio || 1, list = picList(cues, W, H);
  const key = !list.length ? '' : [W, H, dpr, PIC.v, ...list.map((q) => [q.p.name, q.x.toFixed(2), q.y.toFixed(2), q.w.toFixed(2), q.a.toFixed(3)].join())].join('|');
  if (key === PIC.key) return;
  PIC.key = key; cv.style.display = key ? 'block' : 'none'; if (!key) return;
  const w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(dpr, 0, 0, dpr, 0, 0); picDraw(g, list);
}
function picOptions(none) { return [['', none]].concat(PIC.list.map((p) => [p.name, p.name + (p.bad ? ' (cannot be read)' : '')])); }
function picListChanged() {   // every place that lists them
  PIC.v++;
  bgFill($('logoSel'), S.logo, picOptions('None'), picLabel);
  const box = $('picRows'); box.textContent = '';
  for (const p of PIC.list) {
    const d = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button'); d.className = 'row'; t.className = 'hint'; t.style.margin = '0';
    t.textContent = p.name + (p.bad ? ' \u00b7 cannot be read' : ''); b.textContent = '\u2715'; b.title = 'Delete the copy kept in the browser (your original file is not touched). Picture cues that use it show nothing until you add it again'; b.onclick = () => picRemove(p.name);
    d.append(t, b); box.appendChild(d);
  }
  $('picNote').textContent = PIC.note; $('picNote').style.display = PIC.note ? '' : 'none';
  if (ED.open) cueSync();
}
$('inLogo').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const n = await picAdd(f); if (!n) return;
  S.logo = n; saveS(); applySettings(); picListChanged();
};
$('inCuePic').onchange = async (e) => {
  const f = e.target.files[0], m = M, id = ED.cue; e.target.value = ''; if (!f) return;
  PIC.told = id; const n = await picAdd(f);   // (told: the cue whose panel shows what came of it)
  if (M !== m || ED.cue !== id) return;
  if (n) cueEdit((c) => { c.pic = n; }); else $('cuePicN').textContent = PIC.note;   // (another song or cue may have been chosen while it was read)
};
$('cuePic').onchange = (e) => { PIC.told = null; cueEdit((c) => { c.pic = e.target.value; }); };
$('cuePicS').onchange = (e) => cueEdit((c) => { c.ps = clamp(Math.round(+e.target.value) || 40, 5, 100); });
$('cuePicP').onchange = (e) => cueEdit((c) => { c.pp = e.target.value; });
$('cuePicF').onchange = (e) => cueEdit((c) => { const v = parseFloat(e.target.value); c.fade = Number.isFinite(v) ? clamp(v, 0, 30) : 0.3; });
