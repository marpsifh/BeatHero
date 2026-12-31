// Is the exported video the picture you see while playing? Each check stops the running app at one moment of the song, takes a
// picture of the screen, lets the export draw the same moment, and compares the two. run.js adds these checks to its own list.
// Sizes in the app are those of a 1080p screen, so both pictures are 1920 x 1080 and nothing has to be scaled to compare them.
const fs = require('fs'), os = require('os'), path = require('path');

// how different the two may look: the mean difference (0-255) in the worst of the small squares, and over the whole picture
const WORST = 9, MEAN = 1.5;

function inPage() {
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const own = {};
  window.X = {
    t: 0, live: null,
    async load() {   // two clips and a photo with a different picture in every corner, each in a group of its own, and a song of even beats
      const draw = (hue) => (g, i, w, h) => {
        const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, 'hsl(' + hue + ',75%,60%)'); q.addColorStop(1, 'hsl(' + (hue + 70) + ',70%,22%)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
        g.fillStyle = '#fff'; g.beginPath(); g.arc(60, 50, 26, 0, 7); g.fill(); g.fillStyle = '#ffd400'; g.fillRect(230, 24, 60, 34); g.fillStyle = '#101010'; g.fillRect(30, 120, 44, 40); g.fillStyle = '#e01030'; g.fillRect(200 + (i % 90) * 0.6, 110, 34, 44);
      };
      const tag = 'x' + Date.now().toString(36), ph = cv(1600, 1200), pg = ph.getContext('2d'); pg.scale(5, 1200 / 180); draw(150)(pg, 40, 320, 180);
      const photo = new File([await new Promise((r) => ph.toBlob(r, 'image/jpeg', 0.95))], tag + 'p.jpg', { type: 'image/jpeg', lastModified: 1 });
      T.put('inSongFiles', [T.song('The Band ' + tag + ' - A Song', 20)]);
      T.put('inVidFiles', [await T.clip(tag + 'a', 0, 5, draw(200)), await T.clip(tag + 'b', 0, 5, draw(20)), photo]);
      T.put('inBgFiles', [await T.clip(tag + 'v', 0, 4, draw(280)), new File([photo], tag + 'bp.jpg', { type: 'image/jpeg', lastModified: 1 })]);
      await T.until(() => songs.length === 1 && videos.length === 3 && BG.files.length === 2 && videos.every((v) => v.mapDone), 'the files');
      X.bgv = 'file:' + tag + 'v.mp4'; X.bgp = 'file:' + tag + 'bp.jpg';
      await PIC.ready;   // a wide logo with see-through parts, and a photo, for the pictures on top
      const lg = cv(900, 300), l = lg.getContext('2d'); l.fillStyle = '#ff2fa0'; l.beginPath(); l.arc(150, 150, 140, 0, 7); l.fill(); l.fillStyle = 'rgba(255,255,255,.5)'; l.fillRect(320, 40, 560, 90); l.fillStyle = '#19e0c0'; l.fillRect(320, 170, 420, 90);
      PIC.list = [{ name: 'logo.png', blob: await new Promise((r) => lg.toBlob(r, 'image/png')) }, { name: 'photo.jpg', blob: photo }]; for (const p of PIC.list) { picBmp(p); await p.wait; }
      await playSong(0); await T.until(() => M && A.playing && V.started && V.slot[V.cur].clip, 'the song'); T.stop();
      M.beats = Array.from({ length: 40 }, (_, i) => i * 0.5); Object.assign(M, { bpm: 120, bar: 4, down: 0 });
      const at = (n) => videos.find((v) => v.name.startsWith(tag + n)); setClipTags(at('a'), 'a'); setClipTags(at('b'), 'b'); setClipTags(at('p'), 'p');
      M.groups = [{ from: 0, to: 4, tag: 'b' }, { from: 4, to: 8, tag: 'a' }, { from: 8, to: 12, tag: 'p' }, { from: 12, to: 20, tag: 'b' }];
      X.base(); X.bytes = Uint8Array.from({ length: 2048 }, (_, i) => 128 + 100 * Math.sin(i / 9) * Math.exp(-i / 700));   // the same sound for both visualizers
      A.an.getByteFrequencyData = A.an.getByteTimeDomainData = (a) => a.set(X.bytes.subarray(0, a.length));
      document.body.classList.add('nohud'); $('hud').style.display = 'none'; $('msg').style.display = 'none';
    },
    base(o = {}, cues = [], more = {}) {   // the default settings, but for these
      for (const k of ['looks', 'trans', 'trp', 'countdown', 'bg', 'clipSize', 'clipPos']) delete M[k];
      Object.assign(S, DEF, { cutN: 4, randomStart: false, trans: 'none', transMs: 500, npOn: false, showBar: false, fx: 'none', viz: 'off', folderTags: false, bg: 'black' }, o);
      M.cues = cues.map((c, i) => ({ id: 'x' + i, ...c })).sort((a, b) => a.t - b.t); Object.assign(M, more); applySettings(); derive();
      if (S.npOn) npShow(songs[curSong].name); else $('npOv').style.display = 'none';
    },
    async play(from, t) {   // play for real up to song time t, then hold everything there
      X.cap = null; if (!own.copy) { own.copy = window.holdCopy; window.holdCopy = (c, el) => { X.cap = { t: A.now(), pos: el.currentTime, clip: V.slot[V.cur].clip }; own.copy(c, el); }; }   // (what a Freeze cue took, and when)
      A.seek(from + A.lat()); togglePlay(); for (const t0 = performance.now(); A.now() < t; ) { T.assert(performance.now() - t0 < 15000, 'the song did not get to ' + t); await new Promise((r) => requestAnimationFrame(r)); }
      const cap = X.cap; X.cap = null;
      own.now = A.now; own.raw = A.raw; own.tick = V.tick; own.sync = window.bgSync;
      const late = A.now() - t, el = V.els[V.cur], pos = el.currentTime, tr = TRANS.anim && TRANS.anim.currentTime;
      X.t = t; A.now = () => X.t; A.raw = () => X.t; V.tick = () => {}; window.bgSync = () => {};
      if (TRANS.anim) TRANS.anim.pause();
      A.ctx.suspend(); V.els.forEach((e) => e.pause());
      await expPreflight(() => {});
      const seg = X.seg();
      T.assert(V.slot[V.cur].clip === seg.clip, 'at ' + t + ' s the screen shows ' + V.slot[V.cur].clip.name + ', the export ' + seg.clip.name);
      const want = expStepper(seg)(t); T.assert(Math.abs(pos - late - want) < 0.12, 'at ' + t + ' s the clip on screen is at ' + pos.toFixed(3) + ', the exported one at ' + want.toFixed(3));
      if (S.trans !== 'none' || M.cues.some((c) => c.type === 'trans')) { X.cut = seg.t0; if (cutHidden(seg.t0)) T.assert(tr == null, 'a cut hidden by a freeze has a transition'); else T.assert(tr != null, 'no transition on screen at ' + t + ' s'); if (tr != null) T.assert(Math.abs(tr / 1000 - late - (t - seg.t0)) < 0.05, 'the transition on screen is ' + tr + ' ms old'); }
      const fz = freezeAt(t);
      if (fz) {
        V.nextCutTime = null;   // (the held song passes no more cuts)
        T.assert(HOLD.on && cap, 'the picture is not held at ' + t + ' s'); const q = X.seg(fz.t);
        T.assert(cap.t >= fz.t && cap.t - fz.t < 0.1 && cap.clip === q.clip, 'the still was taken at ' + cap.t.toFixed(3) + ' s from ' + cap.clip.name);
        const at = expStepper(q)(cap.t); T.assert(Math.abs(cap.pos - at) < 0.12, 'the still shows ' + cap.pos.toFixed(3) + ' of its clip, not ' + at.toFixed(3));
      }
      return { late, pos, want, tr };
    },
    free() {   // go on as normal
      A.now = own.now; A.raw = own.raw; V.tick = own.tick; window.bgSync = own.sync; A.ctx.resume(); if (TRANS.anim) TRANS.anim.cancel(); TRANS.anim = null; $('ghost').style.display = 'none'; A.playing = true; T.stop();
    },
    seg: (t = X.t) => { const s = expBuild(0, t + 0.01, 1).segs; return s[s.length - 1]; },
    async hold(t) {   // the held screen, exactly at song time t
      X.t = t; const el = V.els[V.cur], seg = X.seg(), want = expStepper(seg)(t);
      const go = (v, x) => (Math.abs(v.currentTime - x) < 0.0004 ? null : new Promise((r) => { v.addEventListener('seeked', r, { once: true }); v.currentTime = x; }));
      if (seg.photo) el.currentTime = want; else await go(el, want + EXP_EPS);
      if (TRANS.anim) TRANS.anim.currentTime = (t - X.cut + 0.008) * 1000;
      const fz = freezeAt(t);
      if (fz) {   // the still, taken at the exact time
        const q = X.seg(fz.t), at = expStepper(q)(fz.t); let src;
        if (q.photo) { src = cv(16, 16); phElement(src); phGive(src, await phDecode(q.clip.file), phVariant(q.clip, q.t0)); phDraw(src, at); }
        else { src = document.createElement('video'); src.muted = true; src.src = URL.createObjectURL(q.clip.file); await T.until(() => src.readyState >= 2, 'the clip for the still'); await go(src, at + EXP_EPS); }
        T.assert(HOLD.on, 'nothing is held at ' + t); own.copy($('hold'), src);
      }
      const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)); };
      await frames(2);
      const st = bgStateAt(t);
      for (const l of BG.L || []) if (l.url && l.el.style.display !== 'none') {
        await T.until(() => l.vid.readyState >= 2, 'the background video'); l.vid.pause();
        const from = l.spec === st.spec ? st.from : st.prev.from; await go(l.vid, bgVidTime(from, t, l.vid.duration) + EXP_EPS);
      }
      for (const l of BG.L || []) l.drawn = '';
      if (document.fonts) await document.fonts.ready;
      await frames(3); await T.sleep(30);
    },
    async exported(t, back) {   // the same moment as the export draws it; back: frames to draw before it (a transition needs the ones from before the cut)
      const enc = window.expEncode, viz = window.expViz; let out = null;
      if (X.bytes) window.expViz = async (R0, n) => new Array(n).fill(X.bytes.slice(0, 1024));
      window.expEncode = async (o) => { let c; for (let i = 0; i < o.frames; i++) c = await o.getFrame(i); out = cv(c.width, c.height); out.getContext('2d').drawImage(c, 0, 0); return {}; };
      EXP.cancel = false;
      try { await expRender({ w: 1920, h: 1080, fps: 30, R0: t - back / 30, frames: back + 1, seed: 1 }, { phase() {}, progress() {} }); } finally { window.expEncode = enc; window.expViz = viz; }
      return out;
    },
    async compare(png, t, back) {
      const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
      const live = cv(1920, 1080); live.getContext('2d').drawImage(im, 0, 0);
      const ex = await X.exported(t, back), W = 1920, H = 1080, N = 40, a = live.getContext('2d').getImageData(0, 0, W, H).data, b = ex.getContext('2d').getImageData(0, 0, W, H).data;
      // square by square, on the average of every 4 x 4 pixels; text on the page sits on whole pixels, so a square may also fit one pixel further
      const square = (x, y, dx, dy) => {
        let d = 0, n = 0;
        for (let j = y; j < y + N; j += 4) for (let i = x; i < x + N; i += 4) {
          if (i + dx < 0 || j + dy < 0 || i + dx + 4 > W || j + dy + 4 > H) continue;
          for (let c = 0; c < 3; c++) { let e = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) e += a[((j + v) * W + i + u) * 4 + c] - b[((j + v + dy) * W + i + u + dx) * 4 + c]; d += Math.abs(e) / 16; n++; }
        }
        return d / n;
      };
      let sum = 0, worst = 0, where = null;
      for (let y = 0; y < H; y += N) for (let x = 0; x < W; x += N) {
        let d = square(x, y, 0, 0); sum += d;
        if (d > 3) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) d = Math.min(d, square(x, y, dx, dy));
        if (d > worst) { worst = d; where = [x + N / 2, y + N / 2]; }
      }
      const both = cv(1920, 900), g = both.getContext('2d'); [live, ex].forEach((im, i) => { g.drawImage(im, i * 960, 0, 955, 537); if (where) g.drawImage(im, clamp(where[0] - 120, 0, 1680), clamp(where[1] - 45, 0, 990), 240, 90, i * 960, 542, 955, 358); });   // (below: the worst place, enlarged)
      return { mean: +((sum * N * N) / (W * H)).toFixed(2), worst: +worst.toFixed(1), where, pic: both.toDataURL('image/jpeg', 0.9).split(',')[1] };
    },
  };
}

async function look({ page, send }, name, t, back = 0) {   // compare the held moment
  await page((t) => X.hold(t), t);
  const png = (await send('Page.captureScreenshot', { format: 'png' })).data;
  const r = await page((p, t, b) => X.compare(p, t, b), png, t, back);
  return { name, ...r };
}
// one moment to compare: [name, song time, settings, cues, the song's own things, frames the export needs before it]
async function compareAll(tools, runs) {   // runs: [play from, hold at, moments]: the moments of one run are all within the clip that is on screen where it was held
  const { page, send } = tools, bad = [];
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  try {
    await page(inPage); await page(() => X.load());
    for (const [from, first, scenes] of runs) {
    await page((o, c, m) => X.base(o, c, m), ...scenes[0].slice(2, 5));
    await page((a, b) => X.play(a, b), from, first);
    for (const [name, t, o = {}, cues = [], more = {}, back = 0] of scenes) {
      await page((o, c, m) => { for (const k in m) if (m[k] === 'video' || m[k] === 'picture') m[k] = m[k] === 'video' ? X.bgv : X.bgp; for (const x of c) if (x.bg === 'video' || x.bg === 'picture') x.bg = x.bg === 'video' ? X.bgv : X.bgp; X.base(o, c, m); }, o, cues, more);
      const r = await look(tools, name, t, back), off = r.worst > WORST || r.mean > MEAN;
      if (process.env.MATCH) { console.log('    ' + (off ? '! ' : '  ') + name + ': worst ' + r.worst + ' at ' + r.where + ', mean ' + r.mean); fs.writeFileSync(path.join(process.env.MATCH, name.replace(/\W+/g, '_') + '.jpg'), Buffer.from(r.pic, 'base64')); }
      if (off) { const f = path.join(os.tmpdir(), 'beatviewer-differs-' + name.replace(/\W+/g, '_') + '.jpg'); fs.writeFileSync(f, Buffer.from(r.pic, 'base64')); bad.push(name + ' (by ' + r.worst + ' around ' + r.where + ', ' + r.mean + ' overall: ' + f + ')'); }
    }
    await page(() => X.free());
    }
  } finally { await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
  if (bad.length) throw new Error('the screen and the video differ (left: screen, right: video): ' + bad.join('; '));
}
const TXT = { t: 4, type: 'text', text: 'Hello world', db: 4 }, CD = (more) => ({ t: 6, type: 'countdown', len: 5, mode: 'count', step: 1, zero: true, text: 'GO!', dur: 3, ...more });
module.exports = [
  ['live = export: clips, fit, size, frame and looks', (tools) => compareAll(tools, [[3.55, 4.3, [
    ['clip', 4.3],
    ['small framed clip on a picture', 4.5, { clipSize: 55, clipPos: 'tr', clipRound: 30, clipBorder: 8, clipBorderCol: '#ffee00', clipShadow: 80 }, [], { bg: 'picture' }],
    ['clip gliding to another size', 4.8, { bg: 'blur' }, [{ t: 4.5, type: 'size', cs: 45, cp: 'bl', tb: 2 }]],
    ...['gray', 'noir', 'sepia', 'vivid', 'dark', 'hue', 'invert', 'mirror', 'zoom'].map((l) => ['look ' + l, 4.6, {}, [], { looks: [{ from: 4, to: 6, look: l }] }]),
  ]]])],
  ['live = export: backgrounds and their changes', (tools) => compareAll(tools, [[3.55, 4.3, [
    ['background video', 4.7, { clipSize: 50, bgDim: 20 }, [], { bg: 'video' }],
    ['moving, pulsing background picture', 4.55, { clipSize: 50, bgMove: 'strong', bgPulse: 80 }, [], { bg: 'picture' }],
    ...['fade', 'zoom', 'slide', 'blur', 'flash', 'glitch'].map((k) => ['background change ' + k, 4.8, { clipSize: 50 }, [{ t: 4.5, type: 'bg', bg: 'picture', kind: k, tb: 1.6 }], { bg: 'video' }]),
    ['clips hidden', 5.2, {}, [{ t: 4.5, type: 'bg', bg: 'picture', kind: 'none', tb: 0, hide: true }]],
  ]]])],
  ['live = export: transitions between clips', async (tools) => {
    await compareAll(tools, [
    ...['fade', 'zoom', 'slide', 'blur', 'flash'].map((k) => [1.55, 4.2, [['transition ' + k, 4.2, {}, [{ t: 0, type: 'trans', kind: k, ms: 600 }], {}, 8]]]),
    [1.55, 4.2, [['transition from a clip with a look, small and framed', 4.2, { clipSize: 60, clipRound: 30, clipBorder: 8, bg: 'blur' }, [{ t: 0, type: 'trans', kind: 'zoom', ms: 600 }], { looks: [{ from: 0, to: 4, look: 'mirror' }] }, 8]]],
    [1.55, 4.02, [4.1, 4.2, 4.4, 4.55].map((t) => ['glitch from a sepia clip at ' + t, t, {}, [{ t: 0, type: 'trans', kind: 'glitch', ms: 600 }], { looks: [{ from: 0, to: 4, look: 'sepia' }] }, 18])],
    [1.55, 4.2, [['transition glitch', 4.2, {}, [{ t: 0, type: 'trans', kind: 'glitch', ms: 600 }], {}, 8]]],   // (without a look: Chrome animates the filters in another way then)
    [1.55, 4.05, [['transition with the length from Settings', 4.05, { trans: 'fade' }, [], {}, 5]]],
  ]);
  }],
  ['live = export: photos', (tools) => compareAll(tools, [[7.55, 8.3, [
    ['photo', 8.3], ['photo shown whole on a blur', 8.4, { fit: 'contain', bg: 'blur' }], ['photo, strong motion', 9.2, { photoMotion: 'strong' }], ['photo, small and framed on a blur', 9.6, { clipSize: 60, clipRound: 20, clipBorder: 6, bg: 'blur' }],
  ]]])],
  ['live = export: beat effects and cues', (tools) => compareAll(tools, [[3.55, 4.3, [
    ['pulse and flash', 4.53, { fx: 'both', fxAmt: 1 }], ['edge glow', 4.55, { barEdge: 'all', showBar: true }],
    ['flash cue', 4.6, {}, [{ t: 4.5, type: 'flash', color: '#ff8800', db: 1 }]], ['strobe cue', 4.54, {}, [{ t: 4.5, type: 'strobe', color: '#ffffff', rate: 1, db: 4 }]],
    ['shake cue', 4.6, {}, [{ t: 4.5, type: 'shake', amt: 1, db: 2 }]], ['zoom punch cue', 4.58, {}, [{ t: 4.5, type: 'punch', amt: 0.4, db: 2 }]],
    ['tint cue', 5, {}, [{ t: 4.5, type: 'tint', color: '#00a0ff', amt: 0.6, db: 4 }]], ['black out cue', 4.58, {}, [{ t: 4.5, type: 'black', db: 4 }]],
    ['look cue', 4.75, {}, [{ t: 4.5, type: 'look', look: 'invert', db: 4 }]],
    ...['bars', 'mirror', 'wave'].map((v) => ['visualizer ' + v, 4.6, { viz: v, vizOp: 80, showBar: true }]),
  ]]])],
  ['live = export: messages, countdown and title', (tools) => compareAll(tools, [[3.55, 4.3, [
    ['message', 5, {}, [TXT]], ['message glowing at the top', 5, {}, [{ ...TXT, fx: 'glow', fxc: '#ff00aa', pos: 'top', caps: true, font: 'serif', size: 12 }]], ['message with an outline', 5, {}, [{ ...TXT, fx: 'outline', fxc: '#0000ff', pos: 'bottom', font: 'impact', size: 14 }]],
    ['message with a shadow, fading', 5.93, {}, [{ ...TXT, fx: 'shadow', size: 16 }]], ...['slide', 'fade', 'bounce', 'drop', 'type', 'words', 'pulse'].map((a) => ['message ' + a, 4.15, {}, [{ ...TXT, anim: a }]]),
    ['countdown outline, pop', 4.58, { cdAnim: 'pop' }, [CD()]], ['countdown glow, shrink', 4.75, { cdAnim: 'shrink', cdFxKind: 'glow', cdFxColor: '#00ff88', cdGrad: 'smooth' }, [CD()]], ['countdown shadow, fade', 4.75, { cdAnim: 'fade', cdFxKind: 'shadow', cdFont: 'serif' }, [CD()]],
    ['large countdown with pointed corners', 4.4, { cdSize: 60, cdY: 50, cdFxColor: '#ffff00' }, [CD()]], ['countdown over a message', 4.75, {}, [CD(), TXT]], ['countdown at zero', 5.12, {}, [CD({ t: 5 })]], ['message of the countdown', 5.9, { cdFxKind: 'glow' }, [CD({ t: 4.5 })]], ['countdown above the marker', 4.75, { cdPos: 'marker', cdSize: 12, showBar: true }, [CD()]],
    ['title', 4.9, { npOn: true, npSecs: 10, showBar: true }], ['title with an outline, top right', 4.9, { npOn: true, npSecs: 10, npPos: 'tr', npFx: 'outline', npFxColor: '#ff0000', npSize: 8, npFont: 'serif' }], ['title glowing, fading out', 4.7, { npOn: true, npSecs: 5, npPos: 'c', npFx: 'glow', npFxColor: '#00ffff', npCaps: true, npSize: 9 }],
  ]]])],
  ['live = export: Freeze cues', async (tools) => {
    const at = (t, frames) => +(t + frames / 30 + 0.002).toFixed(4);   // (so that a frame of the video falls on the freeze's first moment)
    await compareAll(tools, [
      [5.55, at(7.5, 27), [['frozen past a cut to a photo, only this part exported', at(7.5, 27), { fit: 'contain', bg: 'blur' }, [{ t: 7.5, type: 'freeze', db: 3 }]]]],
      [5.55, at(7.5, 18), [['frozen past a cut to a photo', at(7.5, 18), { trans: 'slide' }, [{ t: 7.5, type: 'freeze', db: 3 }, { t: 0, type: 'shake', dur: 0.1 }], {}, 20]]],
      [5.55, at(8, 5), [['the still fades into the next clip', at(8, 5), {}, [{ t: 7, type: 'freeze', db: 2 }, { t: 0, type: 'trans', kind: 'fade', ms: 600 }], {}, 8]]],
      [1.55, at(4, 6), [['frozen from a cut on, while the last clip fades', at(4, 6), {}, [{ t: 4, type: 'freeze', db: 3 }, { t: 0, type: 'trans', kind: 'fade', ms: 600 }], {}, 9]]],
      [3.55, at(4.5, 21), [['frozen, small and framed on a blur, with a look', at(4.5, 21), { clipSize: 60, clipRound: 20, clipBorder: 6, bg: 'blur' }, [{ t: 4.5, type: 'freeze', db: 3 }], { looks: [{ from: 4, to: 8, look: 'sepia' }] }]]],
      [7.55, at(8.5, 21), [['a frozen photo', at(8.5, 21), { photoMotion: 'strong' }, [{ t: 8.5, type: 'freeze', db: 2 }]]]],
      [3.55, at(5.5, 4), [['after a freeze', at(5.5, 4), {}, [{ t: 4.5, type: 'freeze', db: 2 }], {}, 6]]],
    ]);
  }],
  ['live = export: the logo and Picture cues', (tools) => compareAll(tools, [[3.55, 4.3, [
    ['logo above the beat bar', 4.6, { logo: 'logo.png', logoPos: 'br', logoSize: 30, logoOp: 60, showBar: true }],
    ['logo stays put in a shake and a zoom punch', 4.58, { logo: 'logo.png', logoSize: 25 }, [{ t: 4.5, type: 'shake', amt: 1, db: 2 }, { t: 4.5, type: 'punch', amt: 0.4, db: 2 }]],
    ['picture half faded in', 4.65, {}, [{ t: 4.5, type: 'pic', pic: 'photo.jpg', ps: 60, pp: 'cl', fade: 0.3, db: 4 }]],
    ['picture and logo over a black out, a flash, a countdown and the title', 4.75, { logo: 'logo.png', logoPos: 'bl', logoSize: 45, npOn: true, npSecs: 10, npSize: 10 }, [{ t: 4.2, type: 'black', db: 6 }, { t: 4.7, type: 'flash', color: '#ff8800', db: 1 }, CD(), { t: 4.5, type: 'pic', pic: 'photo.jpg', ps: 50, pp: 'c', fade: 0, db: 4 }]],
  ]]])],
  ['export: white text has no colored edges', async (tools) => {
    await tools.page(inPage);
    const r = await tools.page(async () => {
      await X.load(); X.base({ bg: 'black' }, [{ t: 4, type: 'bg', bg: 'black', kind: 'none', tb: 0, hide: true }, { t: 6, type: 'countdown', len: 5, mode: 'count', step: 1, zero: true, dur: 3 }]);
      await expPreflight(() => {});
      const c = await X.exported(4.9, 0), d = c.getContext('2d').getImageData(0, 0, 1920, 1080).data; let white = 0, off = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i] > 200) white++; off = Math.max(off, Math.abs(d[i] - d[i + 2])); }
      return { white, off };
    });
    if (r.white < 2000 || r.off > 12) throw new Error('white pixels: ' + r.white + ', red and blue differ by up to ' + r.off);
  }],
  ['live = export: beat bars', (tools) => compareAll(tools, [[3.55, 4.3, [
    ['bar', 4.6, { showBar: true }], ['bar with everything', 4.55, { showBar: true, barLines: true, barCount: 'full', barTrail: 'long', barBurst: 'sparks', barTicks: true, barGhost: true, barCues: true, barPanel: 'glass', barMirror: 'both', barH: 200, barSh2: 'star', barSh1: 'heart' }, [{ t: 5.5, type: 'flash', color: '#ff8800', db: 1 }]],
    ['bar at the side', 4.6, { showBar: true, barLayout: 'side', barSide: 'right', barCount: 'beat', barSh1: 'symbol', barSh2: 'square', barAnim: 'wobble' }], ['bar in a circle', 4.6, { showBar: true, barLayout: 'circle', barCount: 'full', barTrail: 'short', barBurst: 'ring' }],
    ['bar with a countdown ring', 5.2, { showBar: true, barPath: 'wave', barCurve: 'accel', barDepth: 'both' }, [CD()]],
  ]]])],
];
