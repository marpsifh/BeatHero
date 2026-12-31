/* ============================================================ still photos as clips */
// A photo is an ordinary item of `videos` with `photo: true`. On screen (and in an export) it is drawn, slowly panning and zooming,
// into a canvas that answers like a video element, so cuts, transitions, looks and the blurred background treat it as a clip.
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const PH_COVER = /^(cover|folder|front|back|thumb|thumbnail|albumart.*)$/i;   // picture names that are album art, not photos
const PH_MAX = 2560;   // longest side of a decoded photo
const PH_MOTION = { off: { zoom: 0, secs: 6 }, gentle: { zoom: 0.1, secs: 6 }, strong: { zoom: 0.22, secs: 4 } };   // how far the zoom goes, and how long one sweep takes
const phHold = () => clamp(Math.round(+S.photoBeats) || 8, 1, 64) * (B.length > 1 ? medianInterval() : 0.5);   // the length of a photo where a video would "play through" (cuts on the grid ignore it)

async function phDecode(file) {   // -> ImageBitmap, turned the way the camera held it, at most PH_MAX on the longest side
  const full = await createImageBitmap(file), k = PH_MAX / Math.max(full.width, full.height);
  if (k >= 1) return full;
  const small = await createImageBitmap(full, { resizeWidth: Math.max(1, Math.round(full.width * k)), resizeHeight: Math.max(1, Math.round(full.height * k)), resizeQuality: 'high' });
  full.close(); return small;
}
function phVariant(clip, t) {   // which way this showing moves: the same photo at the same song time always moves the same way
  const s = vidKey(clip.file) + '|' + Math.round((t || 0) * 10); let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  const r = expRng(h >>> 0);
  return { out: r() < 0.5, x0: r(), y0: r(), x1: r(), y1: r() };
}
function phShape(c) {   // canvas size: the photo's own shape, or 16:9 for a tall photo that fills the screen and scrolls
  const bmp = c.__bmp, tall = bmp.height > bmp.width * 1.05, scroll = tall && S.photoTall === 'fill';
  const w = bmp.width, h = scroll ? Math.max(1, Math.round((bmp.width * 9) / 16)) : bmp.height;
  const k = Math.min(1, tall && !scroll ? 1440 / h : Math.max(1920 / w, 1080 / h), PH_MAX / Math.max(w, h));
  c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
  c.videoWidth = c.width; c.videoHeight = c.height;
  c.__scroll = scroll; c.__tall = S.photoTall; c.__fit = tall && !scroll ? 'contain' : '';   // a tall photo is shown whole, whatever the Fit setting says
  c.style.objectFit = c.__fit; c.__drawn = '';
}
function phDraw(c, t) {   // the picture t seconds into this showing
  const bmp = c.__bmp; if (!bmp) return;
  if (c.__tall !== S.photoTall) phShape(c);
  const key = t + '|' + S.photoMotion; if (c.__drawn === key) return;
  c.__drawn = key;
  const m = PH_MOTION[S.photoMotion] || PH_MOTION.gentle, v = c.__var, x = Math.max(0, t) / m.secs, p = x % 2, u = m.zoom ? (p > 1 ? 2 - p : p) : 0;
  const z = 1 + m.zoom * (v.out ? 1 - u : u);   // zooming in or out, at a steady speed; on a long showing it turns round
  const bw = bmp.width; let bh = bmp.height, top = 0;
  if (c.__scroll) { const vh = (bw * 9) / 16; top = (bh - vh) * (0.1 + 0.5 * (m.zoom ? u : 0.4)); bh = vh; }
  const sw = bw / z, sh = bh / z, px = v.x0 + (v.x1 - v.x0) * u, py = v.y0 + (v.y1 - v.y0) * u;
  const g = c.__g || (c.__g = c.getContext('2d'));
  g.clearRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'medium';
  g.drawImage(bmp, (bw - sw) * px, top + (bh - sh) * py, sw, sh, 0, 0, c.width, c.height);
}
function phGive(c, bmp, variant) {   // put a decoded photo on a canvas
  if (c.__bmp && c.__bmp !== bmp) c.__bmp.close();
  c.__bmp = bmp; c.__var = variant; phShape(c); c.readyState = 4;
}
function phFree(c) { if (c.__bmp) c.__bmp.close(); c.__bmp = null; c.readyState = 0; }
function phElement(c) {   // give a canvas the parts of a video element that the engine uses
  c.paused = true; c.readyState = 0; c.videoWidth = 0; c.videoHeight = 0; c.loop = false; c.muted = true; c.playbackRate = 1; c.webkitAudioDecodedByteCount = 0;
  c.currentTime = 0; c.__last = 0;
  c.play = () => { if (c.paused) { c.paused = false; c.__last = performance.now(); } return Promise.resolve(); };
  c.pause = () => { c.paused = true; };
  c.step = () => {   // one frame on screen: the photo's clock only runs while it plays
    if (!c.paused) { const n = performance.now(); c.currentTime += clamp((n - c.__last) / 1000, 0, 0.25); c.__last = n; }
    phDraw(c, c.currentTime);
  };
  return c;
}
function photosIn(list, fromStore, useOf) {   // -> which picture files of a batch are photos. Pictures that come with music are album covers.
  const ok = new Set(), tops = new Map();
  for (const f of list) {
    const p = relName(f), cut = p.indexOf('/');
    if (cut < 0 || fromStore) { if (IMAGE_EXT.test(f.name)) ok.add(f); continue; }   // picked or dropped one by one, or a copy kept earlier
    const top = p.slice(0, cut); if (!tops.has(top)) tops.set(top, []); tops.get(top).push(f);
  }
  const base = (f) => f.name.replace(/\.[^.]+$/, '');
  for (const files of tops.values()) {
    const music = new Set(), clips = new Set();
    for (const f of files) { if (AUDIO_EXT.test(f.name)) music.add(folderOf(f)); else if (VIDEO_EXT.test(f.name)) clips.add(folderOf(f) + '/' + base(f)); }
    const inMusic = (d) => { for (;;) { if (music.has(d)) return true; const c = d.lastIndexOf('/'); if (c < 0) return false; d = d.slice(0, c); } };   // the folder, or one above it, holds songs itself
    for (const f of files) {
      if (!IMAGE_EXT.test(f.name)) continue;
      const use = useOf(f), dir = folderOf(f);
      if (use === 'music' || (use !== 'clips' && use !== 'mixed' && music.size)) continue;   // a music folder; or one whose purpose is unknown and that holds music
      if ((use === 'mixed' ? inMusic(dir) : music.has(dir)) || PH_COVER.test(base(f)) || clips.has(dir + '/' + base(f))) continue;   // cover art, or a video's thumbnail
      ok.add(f);
    }
  }
  return ok;
}
