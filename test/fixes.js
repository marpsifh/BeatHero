// Checks for bugs that were found and fixed one by one. run.js adds them to its own list.
// A folder the page may write to, as far as the app can tell: a file changes only when its writer is closed, as in the browser.
const FOLDER = () => {
  const err = (n) => Object.assign(new Error(n), { name: n });
  window.fakeDir = (name) => {
    const d = { kind: 'directory', name, files: new Map(), may: 'granted', gone: false, full: false, asked: 0 };
    const chk = () => { if (d.may !== 'granted') throw err('NotAllowedError'); if (d.gone) throw err('NotFoundError'); };
    return Object.assign(d, {
      queryPermission: async () => d.may, requestPermission: async () => { d.asked++; return (d.may = d.answer || 'granted'); }, isSameEntry: async (o) => o === d,
      removeEntry: async (n) => { chk(); if (!d.files.delete(n)) throw err('NotFoundError'); },
      getFileHandle: async (n, o) => {
        chk(); if (!d.files.has(n)) { if (!o || !o.create) throw err('NotFoundError'); d.files.set(n, new Blob([])); }
        return { getFile: async () => d.files.get(n), createWritable: async () => { let b = null; return { write: async (x) => { if (d.onwrite) await d.onwrite(); if (d.full) throw err('QuotaExceededError'); b = x; }, close: async () => { d.files.set(n, b); }, abort: async () => {} }; } };
      },
    });
  };
  const get = DB.get, put = DB.put, del = DB.del; window.kept = null;   // (a made-up folder cannot be stored in the browser)
  DB.get = async function (k, a) { return k === 'bk|dir' ? kept : get.call(DB, k, a); };
  DB.put = async function (k, v, a) { if (k === 'bk|dir') { kept = v; return true; } return put.call(DB, k, v, a); };
  DB.del = async function (k) { if (k === 'bk|dir') { kept = null; return true; } return del.call(DB, k); };
  window.idle = async () => { await T.sleep(20); await BK.job; await T.sleep(20); };
  window.later = async (ms) => { AB.touch -= ms; AB.saved -= ms; AB.tried -= ms; abTick(false); await idle(); };   // as if so much time had passed
  window.note = () => { show('libPanel'); bkSync(); return $('bkNote').style.display === 'none' ? '' : $('bkTxt').textContent + ' [' + $('bkGo').textContent + ']'; };
  window.today = (() => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return 'beatviewer-backup-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
};

module.exports = Object.assign([
  ["What's new: its groups fold, and a search in the help unfolds the ones it finds something in", async ({ page, send }) => {
    const open = () => page(() => [...document.querySelectorAll('#helpBody .wn')].map((d) => +d.open).join(''));
    const is = (got, want, when) => { if (got !== want) throw new Error(when + ': open groups ' + got + ' instead of ' + want); };
    await page(() => helpOpen('new')); is(await open(), '000', 'at first');
    await page(() => document.querySelector('#helpBody .wn.fix summary').click()); is(await open(), '001', 'after a click on Fixed');
    await page(() => document.querySelector('#helpBody .wn.new summary').focus()); for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    is(await open(), '101', 'after Enter on New');
    const find = (q) => page((q) => { $('helpQ').value = q; $('helpQ').dispatchEvent(new Event('input')); }, q);
    await find('50 cent'); is(await open(), '010', 'searching for something under Changed');
    await find('mirror mode'); is(await open(), '100', 'searching for something under New');
    await find(''); is(await open(), '101', 'after the search');
  }],

  ['keys do nothing to the editor behind the Help window', async ({ page, key }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true); await T.sleep(200);
      document.querySelector('#edTabs [data-tab="cue"]').click(); $('cueType').value = 'flash'; cueAddAt(2); act.bpm(1);
      window.was = [M.cues.length, M.bpm, A.now()].join(); helpOpen();
    });
    for (const [k, mod] of [['Delete'], ['z', { ctrl: true }], ['ArrowRight'], ['Enter'], ['ArrowDown']]) await key(k, mod);
    await page(() => T.assert([M.cues.length, M.bpm, A.now()].join() === was, 'cues, tempo, playhead: ' + [M.cues.length, M.bpm, A.now()] + ' instead of ' + was));
    await key('Escape');
    await page(() => T.assert($('helpPanel').classList.contains('hidden') && ED.open, 'Esc does not close just the help'));
  }],

  ['the seek bar goes on after it was dragged back to where it began', async ({ page, drag }) => {
    const p = await page(async () => { await T.start(); T.stop(); A.seek(5); await T.sleep(200); const s = $('seek'), r = s.getBoundingClientRect(); return [r.left + 8 + (r.width - 16) * (s.value / 1000), r.top + r.height / 2]; });
    await drag(p[0], p[1], [40, 80, 40, 0]);
    await page(async () => { await T.sleep(100); A.seek(12); await T.sleep(200); T.assert(Math.abs($('seek').value - (12 / A.buf.duration) * 1000) < 15, 'it stays at ' + $('seek').value); });
  }],

  ['the interface hides itself, also after a pause and after a window was open', async ({ page, key }) => {
    await page(async () => { await T.start(); T.stop(); wake(); await T.sleep(3800); T.assert(!document.body.classList.contains('nohud'), 'it hides while paused'); });
    await key(' ');
    await page(async () => { await T.sleep(4300); T.assert(document.body.classList.contains('nohud'), 'it stays after playing on'); wake(); show('setPanel'); await T.sleep(3800); T.assert(!document.body.classList.contains('nohud'), 'it hides with Settings open'); $('setPanel').classList.add('hidden'); });
    await page(async () => { await T.sleep(4300); T.assert(document.body.classList.contains('nohud'), 'it stays after Settings was closed'); });
  }],

  ['the main tour closes the song editor first', async ({ page }) => {
    await page(async () => { await T.start(); T.stop(); edToggle(true); await T.sleep(200); $('helpTour').click(); await T.sleep(200); T.assert(TOUR.steps && !ED.open, 'the editor covers what the tour points at'); });
  }],

  ['a look changed right after an Undo has its own Undo step', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true);
      const set = (k, v) => { const el = document.querySelector('[data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      for (const [k, a, b] of [['barC2', '#111111', '#222222'], ['npSize', 6, 9], ['cdSize', 30, 40]]) {
        const first = S[k]; set(k, a); edUndo(); T.assert(S[k] === first, k + ': the first Undo gave ' + S[k]);
        set(k, b); edUndo(); T.assert(S[k] === first, k + ': after a change right after an Undo, Undo gave ' + S[k]);
      }
    });
  }],

  ['beat bar: long symbols are kept, the preview shows the picture, the counter stays on the screen', async ({ page }) => {
    await page(async () => {
      const fam = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
      for (const s of ['BEATS', fam]) T.assert(cleanBB({ barSym: s }).barSym === s, s + ' became ' + cleanBB({ barSym: s }).barSym);
      await T.start(); T.stop(); show('setPanel'); setTab('bar'); S.barSh2 = S.barSh1 = 'image'; applySettings(); bbPrevDraw();
      const cvs = [...document.querySelectorAll('#setPanel canvas')], look = () => cvs.map((c) => c.toDataURL()).join(), before = look();
      T.put('inBarImg', [await T.photo('pic')]);
      await T.until(() => BBI.bmp, 'the picture'); await T.sleep(100); const withPic = look();
      T.assert(withPic !== before, 'the preview does not show the picture');
      $('barImgClear').click(); await T.until(() => !BBI.bmp, 'the picture to go'); await T.sleep(100);
      T.assert(look() !== withPic, 'the preview still shows the removed picture');
      Object.assign(S, { barLayout: 'side', barCount: 'full', barCountSize: 200 }); applySettings();
      const g2 = document.createElement('canvas').getContext('2d'), at = []; g2.canvas.width = 1280; g2.canvas.height = 720;
      const text = g2.fillText; g2.fillText = function (t, x, y) { if (/^Bar/.test(t)) at.push(x - this.measureText(t).width / 2); return text.call(this, t, x, y); };
      drawBar(5, g2, 1280, 720); T.assert(at.length && at[0] >= 0, 'the counter begins at ' + at);
    });
  }],

  ['settings: a row found by the search is no longer dimmed once it does something', async ({ page }) => {
    await page(async () => {
      show('setPanel'); $('setQ').value = 'visualizer'; $('setQ').dispatchEvent(new Event('input'));
      const row = document.querySelector('[data-k="vizH"]').closest('.row'), viz = (v) => { const el = document.querySelector('[data-k="viz"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      T.assert(row.classList.contains('sdep'), 'it is not dimmed to begin with');
      viz('bars'); T.assert(getComputedStyle(row).opacity === '1', 'it stays dimmed');
      viz('off'); T.assert(row.classList.contains('sdep') && getComputedStyle(row).display !== 'none', 'it is gone after switching off again');
    });
  }],

  ['settings: usable in a small window with a tall beat bar', async ({ page, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
    try { await page(async () => { S.barH = 240; applySettings(); show('setPanel'); await T.sleep(200); const r = $('setPanel').getBoundingClientRect(); T.assert(r.height >= 400 && r.bottom <= innerHeight, 'the window is ' + r.height + ' high, down to ' + r.bottom); }); } finally { await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
  }],

  ['typing a tag while the next song starts does not set off shortcuts', async ({ page, key }) => {
    await page(async () => {
      await T.start({ songs: 2 }); show('libPanel'); libTab('videos'); await T.sleep(200);
      const row = document.querySelector('#vidList .vr'); row.querySelector('.vopen').click(); row.querySelector('.tags').focus();
      await playSong(1); await T.until(() => A.playing, 'the next song'); renderVidList(); window.down = M.down;
    });
    for (const k of ['d', 'b', 'n']) await key(k);
    await page(() => T.assert(M.down === down && M.source === 'auto' && !VE.open && curSong === 1, 'the letters moved the bar start, opened the clip editor or skipped the song'));
  }],

  ['song and clip edits made just before leaving the page are saved', async ({ page, reload }) => {
    for (let i = 0; i < 2; i++) {
      const keys = await page(async () => {
        await T.start(); T.stop(); act.bar(3); setClipLen(videos[0], 8); setClipTags(videos[1], 'party');
        return [mapKey(curFile), vidKey(videos[0].file), vidKey(videos[1].file)];
      });
      await reload();
      await page(async (keys) => {
        const [a, b, c] = await Promise.all(keys.map((k) => DB.get(k)));
        T.assert(a && a.bar === 3, 'the song edit is lost'); T.assert(b && b.len === 8, 'the clip length is lost'); T.assert(c && c.tags[0] === 'party', 'the tag is lost');
      }, keys);
    }
  }],

  ['a file that is read again: unplayable ones get another try, changed ones are replaced', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop();
      const v = videos[0], s = songs[1], at = (f, name, lm) => new File([f], name, { type: f.type, lastModified: lm });
      v.bad = true; s.unreadable = true;
      const s2 = at(s.file, s.file.name, 99), cur2 = at(curFile, curFile.name, 99);
      addFiles([v.file, s2, cur2]);
      T.assert(!v.bad && !s.unreadable && songs.length === 2 && videos.length === 2, 'still marked as unplayable');
      T.assert(s.file === s2 && curFile === cur2 && songs[curSong].file === cur2, 'the changed files are not used');
      v.src = 'k1'; s.src = 'k1'; setClipLen(v, 8);
      const longer = new File([v.file, new Uint8Array(400)], v.file.name, { type: v.file.type, lastModified: 100 });
      addFiles([longer], 'k1'); await T.sleep(200);
      T.assert(videos.length === 2 && v.file === longer && !v.map, 'the re-exported clip is listed ' + videos.filter((x) => x.name === v.name).length + ' times');
    });
  }],

  ['a lost storage connection is opened again', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop(); act.bar(3); flushSave(); await T.sleep(200);
      DB.db.close(); await playSong(1); T.assert(A.playing && M, 'the next song does not play');
      DB.db.close(); act.bar(5); flushSave(); await T.sleep(400);
      T.assert((await DB.get(mapKey(curFile))).bar === 5, 'an edit was not saved');
      await playSong(0); T.assert(M.bar === 3, 'the saved beat map was not found');
    });
  }],

  ['my order: songs that are not loaded keep their place', async ({ page }) => {
    await page(async () => {
      T.put('inSongFiles', ['A1', 'A2', 'A3'].map((n) => T.song(n, 5))); await T.until(() => songs.length === 3, 'the songs');
      const key = (n) => libKey(songs.find((s) => s.name === n).file), [a1, a2, a3] = ['A1', 'A2', 'A3'].map(key);
      S.songOrder = 'mine'; ORD = ['B1', a1, 'B2', a2, a3]; sortSongs();
      moveSong(songs[2], songs[1], false);
      T.assert(ORD.join() === ['B1', a1, 'B2', a3, a2].join(), 'the order became ' + ORD);
    });
  }],

  ['export: text fades as a whole, and its outline keeps its thickness while it grows', async ({ page }) => {
    await page(() => {
      const draw = (st, alpha) => {
        const c = document.createElement('canvas'); c.width = 600; c.height = 300; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, 600, 300);
        expLines(g, ['H'], 300, 150, 120, { family: 'Arial', weight: 700, color: '#ffffff', alpha, ...st }); return g.getImageData(0, 0, 600, 300).data;
      };
      const peak = (d) => { let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i]); return m; };
      for (const [what, st] of [['shadow', { shadows: [{ dy: 2, b: 14, c: 'rgba(0,0,0,.85)' }] }], ['glow', expCdFx(120, 1, '#ffffff', 'glow')]]) {
        const p = peak(draw(st, 0.5)); T.assert(Math.abs(p - 128) < 4, 'white text with ' + what + ', half faded, is drawn at ' + p + ' instead of 128');
      }
      const red = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60) n++; return n; };
      const line = (sc) => red(draw({ sc, ...expCdFx(120 * sc, 1, '#ff0000', 'outline') }, 1));
      const ratio = line(1.5) / line(1); T.assert(Math.abs(ratio - 2.25) < 0.25, 'at one and a half times the size the outline covers ' + ratio.toFixed(2) + ' times the area instead of 2.25');
    });
  }],

  ['export: the beat bar shows the cut that follows the exported part, and stays inside its strip', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); S.cutN = 4; S.lookahead = 3; applySettings();
      const grab = async (R1, at) => {
        const real = window.expEncode; let cv = null; EXP.cancel = false; const seen = [], bar = window.drawBar;
        window.drawBar = (...a) => { if (a[1]) seen.push([a[0], a[4]]); return bar(...a); };
        window.expEncode = async (o) => { const c = await o.getFrame(Math.round(at * 30)); cv = document.createElement('canvas'); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); return { blob: new Blob(['x']), audio: 'aac' }; };
        try { await expRender({ w: 1280, h: 720, fps: 30, R0: 0, frames: Math.round(R1 * 30), seed: 5, bitrate: 1e6 }, { phase() {}, progress() {} }); } finally { window.expEncode = real; window.drawBar = bar; }
        return { cut: seen[0][1], cv };
      };
      await expPreflight(); const full = expBuild(0, 12, 5).segs, k = full.findIndex((s) => s.t0 > 3), R1 = full[k].t0 - 0.4;
      const part = await grab(R1, R1 - 0.2), whole = await grab(R1 + 3, R1 - 0.2);
      T.assert(Math.abs(part.cut - full[k].t0) < 0.001 && Math.abs(whole.cut - full[k].t0) < 0.001, 'the next cut is at ' + full[k].t0 + ', the bar was told ' + part.cut + ' (part) and ' + whole.cut);
      Object.assign(S, { barBurst: 'ring', barSize: 200, bg: 'black', npOn: false, fx: 'none', barEdge: 'off' }); M.cues = [{ id: 'h', t: 0, type: 'bg', bg: 'black', kind: 'none', tb: 0, hide: true }]; mapChanged(); applySettings();
      const c = (await grab(4, B[4] + 0.1)).cv, h = Math.round((720 * S.barH) / 1080), d = c.getContext('2d').getImageData(0, 720 - h - 40, 1280, 38).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++;
      T.assert(n === 0, n + ' pixels of the bar are drawn above it');
    });
  }],

  ['export: the song comes back when a clip with sound has run out', async ({ page }) => {
    await page(async () => {
      await T.marked({ tone: 440, seconds: 3 }); T.stop(); T.marks([]); Object.assign(S, { cutN: 0, clipAudio: 100, clipDuck: 100, randomStart: false }); applySettings();
      EXP.meta.set(videos[0], { dur: 3, w: 320, h: 180 });
      M.beats = M.beats.filter((t) => t < 2.2); derive();   // no beat, so no cut, after the clip's end
      const song = await expStereo(A.buf), mix = await expMixAudio(expBuild(0, 8, 5).segs, 0, 8, song, { phase() {} }, () => {});
      const loud = (b, a, z) => { const d = b.getChannelData(0); let m = 0; for (let i = Math.round(a * b.sampleRate); i < z * b.sampleRate; i++) m = Math.max(m, Math.abs(d[i])); return m; };
      T.assert(loud(mix, 5, 8) > 0.9 * loud(song, 5, 8), 'after the clip the song plays at ' + loud(mix, 5, 8).toFixed(2) + ' instead of ' + loud(song, 5, 8).toFixed(2));
    });
  }],

  ['export: clips that do not say how long they are, clip choice 0, stopping late, a song still loading', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop();
      const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180; const g = cv.getContext('2d'), iv = setInterval(() => { g.fillStyle = 'hsl(' + (performance.now() / 9) % 360 + ',80%,50%)'; g.fillRect(0, 0, 320, 180); }, 30);
      const mr = new MediaRecorder(cv.captureStream(30), { mimeType: 'video/webm' }), ch = []; mr.ondataavailable = (e) => ch.push(e.data); mr.start(300); await T.sleep(3000); await new Promise((r) => { mr.onstop = r; mr.stop(); }); clearInterval(iv);
      const v = document.createElement('video'); v.src = URL.createObjectURL(new Blob(ch)); await T.until(() => v.readyState >= 1, 'the recording'); T.assert(v.duration === Infinity, 'the recording does say its length: ' + v.duration);
      const m = await expLoadMeta({ file: new File(ch, 'rec.webm', { type: 'video/webm' }) }); T.assert(m && m.dur > 2 && m.dur < 5, 'the recording is left out: ' + JSON.stringify(m));
      T.put('inVidFiles', [new File(ch, 'rec.webm', { type: 'video/webm' })]); await T.until(() => videos.length === 3, 'the recording in the library');
      await removeLib('video', videos.filter((x) => x.name !== 'rec.webm'));
      const go = async (o) => { show('expPanel'); $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input')); $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input')); $('expFrom').value = 0; $('expTo').value = 1; await T.sleep(50); return expStart({ noPicker: true, sink: async () => 'ok', ...o }); };
      $('expSeed').value = '0'; const r = await go(); T.assert(r, 'no video: ' + $('expPhase').textContent); T.assert(r.seed === 0, 'clip choice 0 became ' + r.seed);
      const audio = window.expAudio; let wrote = false; window.expAudio = async (...a) => { const x = await audio(...a); EXP.cancel = true; return x; };
      const late = await go({ sink: async () => { wrote = true; return 'ok'; } }); window.expAudio = audio;
      T.assert(!late && !wrote && $('expPhase').textContent === 'Stopped.', 'Stop during the last step was ignored');
      const loading = playSong(1); T.assert(!(await go()) && /loading/.test($('expPhase').textContent), 'an export began while the song was loading'); await loading;
    });
  }],

  ['clip editor: closed while it looks for beats, the marks stay; In and Out stay in order; Delete map takes them too', async ({ page }) => {
    await page(async () => {
      await T.marked({ tone: 440 }); T.stop(); veOpen(0); await T.until(() => $('veV').readyState >= 2, 'the clip'); await T.sleep(200);
      const n = VE.map.beats.length, real = window.runAnalysis; T.assert(n === T.MARKS.length, 'the clip has ' + n + ' marks');
      window.runAnalysis = async () => { await T.sleep(400); return { beats: [0.5, 1, 1.5], bpm: 120 }; };
      const d = veDetect(); await T.sleep(200); veClose(); await d; await T.sleep(100);
      T.assert(videos[0].map && videos[0].map.beats.length === n, 'after closing the clip has ' + (videos[0].map ? videos[0].map.beats.length : 0) + ' of its ' + n + ' marks');
      veOpen(0); await T.until(() => $('veV').readyState >= 2, 'the clip again'); await veDetect(); T.assert(VE.map.beats.length === 3, 'left open, it found ' + VE.map.beats.length); window.runAnalysis = real;
      const at = async (t, b) => { $('veV').currentTime = t; await T.until(() => !$('veV').seeking, 'the frame'); $(b).click(); };
      await at(2, 'veOut'); await at(4, 'veIn'); T.assert(VE.map.in > 3.9 && VE.map.out == null && /Out point was removed/.test($('veInfo').textContent), 'In after Out: ' + VE.map.in + ' to ' + VE.map.out);
      $('veV').currentTime = 1; await T.until(() => !$('veV').seeking, 'the frame'); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', bubbles: true })); T.assert(VE.map.out < 1.1 && VE.map.in == null, 'Out before In: ' + VE.map.in + ' to ' + VE.map.out);
      $('veClear').click(); T.assert(VE.map.out != null, 'Clear took the Out point'); $('veDelMap').click(); T.assert(VE.map.out == null, 'Delete map left the Out point');
      veClose();
    });
  }],

  ['painted bars survive a bar start moved by half a bar', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true);
      for (let i = 1; i < M.beats.length; i++) M.beats[i] = +(i * 0.5 + (i % 3 - 1) * 0.004).toFixed(4);   // beats as a detected song has them: not perfectly even
      M.down = 0; M.bar = 4; mapChanged(); T.assert(B.length >= 36, 'only ' + B.length + ' beats');
      ED.pat = 'eighths'; $('edCut').value = '1'; $('edSpd').value = '2'; const spd = +$('edSpd').value;
      for (const b of [1, 3, 5, 7]) { applyPaint(b * 4, b * 4 + 3); applyCuts(b * 4, b * 4 + 3); applySpeeds(b * 4, b * 4 + 3); }
      const n = (a, v) => a.filter((x) => x === v).length, all = () => [n(PATB, 'eighths'), n(beatVals('sections', 'cut'), 1), n(beatVals('speeds', 'f'), spd)].join();
      T.assert(all() === '16,16,16', 'painted: ' + all());
      M.down = 2; mapChanged(); T.assert(all() === '16,16,16', 'after the move: ' + all() + ' beats instead of 16 in each lane');
      T.assert(SPDL.every((x) => BARS.some((b) => b.t0 === x.from)), 'the Video speed lane is drawn off the bar lines');
    });
  }],

  ['groups, transitions and cut cues stay on their beat after a small shift of the beats', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true); M.down = 0; S.cutN = 4; mapChanged();
      setClipTags(videos[0], 'x'); setClipTags(videos[1], 'y'); refreshGroupUI(); $('edGrp').value = 'x'; $('edTrP').value = 'zoom';
      applyGroups(16, 19); applyTrans(16, 19); $('cueType').value = 'cut'; cueAddAt(B[9]); $('cueType').value = 'clip'; cueAddAt(B[26]);
      const look = () => JSON.stringify([CUTB, SUBS, PINS.map((p) => p.k), [15, 16, 19, 20].map((k) => groupAtTime(BT(k) + 0.001) + '/' + transFor(BT(k)).kind)]), was = look();
      T.assert(/x\/zoom/.test(was), 'nothing painted: ' + was);
      for (const d of [-0.012, 0.024, 0.01]) { M.beats = M.beats.map((t) => +(t + d).toFixed(4)); mapChanged(); T.assert(look() === was, 'before ' + was + ', after a shift ' + look()); }
    });
  }],

  ['countdown: its place can be typed when none is chosen; every change can be undone', async ({ page, type }) => {
    await page(async () => { await T.start(); T.stop(); edToggle(true); document.querySelector('#edTabs [data-tab="cd"]').click(); ED.undo = []; $('cdBar').focus(); });
    await type('3'); await page(() => $('cdBeat').focus());
    await page(() => T.assert($('cdBar').value === '3' && M.countdown && Math.abs(M.countdown.target - B[M.down + 8]) < 0.001, 'bar 3 gave ' + $('cdBar').value + ', ' + JSON.stringify(M.countdown)));
    await page(() => { edUndo(); T.assert(!M.countdown, 'Undo leaves a countdown behind'); $('cdPrev').click(); T.stop(); T.assert(M.countdown.on, 'Preview did not switch it on'); edUndo(); T.assert(!M.countdown, 'Undo after Preview leaves a countdown behind'); $('cdText').focus(); });
    const enter = () => page(() => { $('cdText').dispatchEvent(new Event('change', { bubbles: true })); });
    await type('GO'); await enter(); await type(' NOW'); await enter();
    await page(() => { T.assert(M.countdown.msg === 'GO NOW', 'typed: ' + M.countdown.msg); edUndo(); T.assert(M.countdown && M.countdown.msg === 'GO', 'one Undo gave ' + JSON.stringify(M.countdown && M.countdown.msg)); });
  }],

  ['the click track goes on in every pass of a loop', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true); $('edClick').value = 'beats'; $('edClick').dispatchEvent(new Event('change'));
      const at = [], real = Click.beep; Click.beep = (w) => { at.push(w); };
      loopSet(B[8], B[10], true); A.seek(B[8]); const c0 = A.ctx.currentTime; togglePlay(); await T.sleep(4000); T.stop(); Click.beep = real;
      const g = at.slice(1).map((w, i) => w - at[i]);
      T.assert(at.length >= 7 && at.length <= 9, at.length + ' clicks in 4 seconds of a loop of 2 beats'); T.assert(g.every((x) => Math.abs(x - 0.5) < 0.03), 'apart: ' + g.map((x) => x.toFixed(3)));
    });
  }],

  ['painting: a drag past the song paints up to its end; nothing changed, no Undo step; Undo gives a drag up', async ({ page, drag, key }) => {
    const spot = (ln, t) => page((ln, t) => { const r = edc.getBoundingClientRect(); return [r.left + xOf(t), r.top + (LN[ln][0] + LN[ln][1]) / 2]; }, ln, t);
    await page(async () => { await T.start(); T.stop(); edToggle(true); await T.sleep(300); ED.follow = ED.fit = false; ED.pps = 50; ED.t0 = 8; ED.pat = 'eighths'; ED.undo = []; await T.sleep(100); });
    let p = await spot('pat', 15); await drag(p[0], p[1], [100, 420]);
    await page(() => { const n = PATB.length; T.assert(PATB[n - 1] === 'eighths' && PATB[n - 5] === 'eighths', 'the last beats are ' + PATB.slice(-8)); edUndo(); T.assert(ED.redo.length === 1, 'no Redo step'); });
    for (const ln of ['look', 'pat', 'cut']) { p = await spot(ln, 10); await drag(p[0], p[1], [], { right: true }); }
    await page(() => { T.assert(!ED.undo.length && ED.redo.length === 1, 'right clicks on empty lanes: ' + ED.undo.length + ' Undo steps, ' + ED.redo.length + ' Redo steps'); });
    await page(() => {
      act.setBpm(121); const was = M.beats.join(), r = edc.getBoundingClientRect(), y = r.top + LN.beat[0] + 10, x = r.left + xOf(B[24]), n = ED.undo.length;
      edc.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y, button: 0, buttons: 1 })); window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + 9, clientY: y, buttons: 1 }));
      T.assert(M.beats.join() !== was, 'the beat did not move'); edUndo(); window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + 12, clientY: y, buttons: 1 })); window.dispatchEvent(new MouseEvent('mouseup', {}));
      T.assert(M.beats.join() === was && ED.undo.length === n, 'Undo in a drag: beats ' + (M.beats.join() === was ? 'back' : 'changed') + ', ' + ED.undo.length + ' steps instead of ' + n);
    });
  }],

  ['hits: an added one is not doubled by a pattern, and one click is enough to add or remove it', async ({ page, drag }) => {
    await page(async () => { await T.start(); T.stop(); edToggle(true); await T.sleep(300); ED.follow = ED.fit = false; ED.pps = 60; ED.t0 = 0; ED.snap = 2; await T.sleep(100); });
    const click = async () => { const p = await page(() => { const r = edc.getBoundingClientRect(); return [r.left + xOf((B[9] + B[10]) / 2), r.top + (LN.hit[0] + LN.hit[1]) / 2]; }); await drag(p[0], p[1], []); };
    const count = (n, what) => page((n, what) => { const t = (B[9] + B[10]) / 2, m = [...HT].filter((x) => Math.abs(x - t) < 0.02).length; T.assert(m === n, what + ': ' + m + ' hits instead of ' + n); }, n, what);
    await click(); await count(1, 'added');
    await page(() => { ED.pat = 'eighths'; applyPaint(8, 11); }); await count(1, 'with a pattern over it');
    await click(); await count(0, 'removed');
    await page(() => applyPaint(8, 11, true)); await click(); await count(1, 'added again without the pattern');
  }],

  ['a song that was loading waits when the clip editor was opened', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop(); const p = playSong(1); await T.sleep(10); veOpen(0); await p; await T.sleep(200);
      T.assert(VE.open && !A.playing && A.buf && curSong === 1, 'the song plays behind the clip editor'); veClose(); togglePlay(); await T.sleep(400); T.assert(A.playing && A.now() > 0, 'it does not start afterwards');
    });
  }],

  ['a click on the ruler or a cue goes exactly there; a long song fits; nothing can be placed after the end', async ({ page, drag }) => {
    const p = await page(async () => {
      await T.start(); T.stop(); edToggle(true); await T.sleep(300); ED.follow = ED.fit = false; ED.pps = 60; ED.t0 = 0; S.latency = -150; await T.sleep(100);
      $('cueType').value = 'flash'; cueAddAt(B[12]); await T.sleep(100); $('cueList').querySelector('.cl').click(); T.assert(Math.abs(A.now() - B[12]) < 0.003, 'the cue is at ' + B[12] + ', the playhead at ' + A.now());
      const r = edc.getBoundingClientRect(); return [Math.round(r.left + xOf(5)), r.top + (LN.ruler[0] + LN.ruler[1]) / 2 + 4];
    });
    await drag(p[0], p[1], []);
    await page((x) => { const t = tOf(x - edc.getBoundingClientRect().left); T.assert(Math.abs(A.now() - t) < 0.02, 'clicked at ' + t + ', the playhead is at ' + A.now()); }, p[0]);
    await page(() => {
      S.latency = 0; const dur = edDur(); cueAddAt(dur + 3); T.assert(M.cues.every((c) => c.t <= dur), 'a cue at ' + M.cues.map((c) => c.t) + ' in a song of ' + dur);
      for (let i = 0; i < 40; i++) edc.dispatchEvent(new WheelEvent('wheel', { deltaY: 500, bubbles: true, cancelable: true })); T.assert(ED.t0 < dur, 'scrolled to ' + ED.t0);
      const buf = A.buf; A.buf = { duration: 1800 }; edFitNow(edc.clientWidth); const shown = edc.clientWidth / ED.pps; A.buf = buf; T.assert(shown >= 1800, 'Fit shows ' + shown.toFixed(0) + ' of 1800 seconds');
    });
  }],

  ['the song title keeps a number at the start, and a track number is not the artist', async ({ page }) => {
    await page(() => {
      S.npArtist = true; S.npCaps = false;
      for (const [file, artist, title] of [['50 Cent - In Da Club.mp3', '50 Cent', 'In Da Club'], ['99 Problems.mp3', '', '99 Problems'], ['7_Rings.mp3', '', '7 Rings'], ['311 - Down.mp3', '311', 'Down'],
        ['09 Song.mp3', '', '09 Song'], ['01 - Song.mp3', '', '01 - Song'], ['01 - Band - Song.mp3', '01 - Band', 'Song'], ['Band - Song.mp3', 'Band', 'Song'], ['12.mp3', '', '12']]) {
        const r = npParse(file); T.assert(r.t1 === title && r.t2 === artist, file + ' gave ' + JSON.stringify(r));
      }
    });
  }],

  ['the Library says what is not in a backup, and only reminds when it is time', async ({ page, reload }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop();
      const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
      const text = () => { $('libPanel').classList.add('hidden'); show('libPanel'); bkSync(); return $('bkNote').style.display === 'none' ? '' : $('bkTxt').textContent; }, info = () => { text(); return $('bkInfo').textContent; };
      await exportMaps(); T.assert(text() === '' && /^Last backup: less than a day ago .*Nothing changed since/.test(info()), 'after a backup: ' + info());
      act.shift(0.04); flushSave(); setClipTags(videos[0], 'x'); clipFlushAll(); await T.sleep(300);
      T.assert(/Changed since: 1 song and 1 clip\./.test(info()) && text() === '', 'after two changes: ' + info() + ' / ' + text());
      const old = (d) => localStorage.setItem('beatviewer.bklast', String(Date.now() - d * 864e5));
      old(13); T.assert(text() === '', 'a reminder after 13 days'); old(22); T.assert(/\(3 weeks ago\): 1 song and 1 clip\.$/.test(text()), 'after 22 days: ' + text());
      $('bkLater').click(); T.assert(text() === '', 'Later does not hide it'); localStorage.removeItem('beatviewer.bklater'); T.assert(text() !== '', 'it does not come back');
      const all = DB.maps; DB.maps = async function () { const r = await all.call(DB); setClipVol(videos[1], 40); clipFlushAll(); return r; };   // changed while the backup is being made
      await $('bkGo').onclick(); DB.maps = all; HTMLAnchorElement.prototype.click = click;
      T.assert(text() === '' && /Changed since: 1 clip\./.test(info()), 'after Back up now, with a change meanwhile: ' + info());
      setClipTags(videos[0], 'y'); clipFlushAll(); await T.sleep(300); localStorage.removeItem('beatviewer.bkchanged'); localStorage.removeItem('beatviewer.bklast');
      window.keys = [mapKey(songs[0].file), vidKey(videos[0].file), vidKey(videos[1].file)]; sessionStorage.setItem('bkkeys', JSON.stringify(keys));
    });
    await reload();   // as for somebody who has used the app before it kept count
    await page(async () => { const want = JSON.parse(sessionStorage.getItem('bkkeys')); await T.until(() => localStorage.getItem('beatviewer.bkchanged'), 'the first count'); const s = bkKeys(); T.assert(want.every((k) => s.has(k)), 'left out of the first count: ' + want.filter((k) => !s.has(k))); show('libPanel'); await T.sleep(50); T.assert(/^Not in any backup yet/.test($('bkTxt').textContent), 'says: ' + $('bkTxt').textContent); });
  }],

  ['Freeze cues: a clip with beat marks is on the beat again afterwards', async ({ page }) => {
    await page(async () => {
      await T.marked(); T.stop(); Object.assign(S, { npOn: false, showBar: false, fx: 'none', trans: 'none', bg: 'black' }); applySettings(); const Z = [{ id: 'z', t: BT(12), type: 'freeze', db: 4 }], end = BT(16);
      M.cues = Z; mapChanged(); A.seek(BT(6) + A.lat()); togglePlay(); let seen = false;
      for (const z = performance.now(); A.now() < end + 0.5;) { T.assert(performance.now() - z < 12000, 'the song did not get there'); seen = seen || HOLD.on; await new Promise(requestAnimationFrame); }
      T.assert(seen && !HOLD.on && V.slot[V.cur].plan && Math.abs(V.warpErr) < 0.06, 'on screen: ' + [seen, HOLD.on, !!V.slot[V.cur].plan, V.warpErr]); T.stop();
      const film = async () => {   // how bright each frame is, from before the freeze to a while after it
        const enc = window.expEncode, out = [], c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 4;
        window.expEncode = async (o) => { for (let i = 0; i < o.frames; i++) { g.drawImage(await o.getFrame(i), 0, 0, 4, 4); out.push(g.getImageData(1, 1, 1, 1).data[0] > 128 ? 1 : 0); } return {}; };
        EXP.cancel = false; try { await expRender({ w: 320, h: 180, fps: 30, R0: BT(11), frames: Math.round((end + 2 - BT(11)) * 30), seed: 1 }, { phase() {}, progress() {} }); } finally { window.expEncode = enc; }
        return out;
      };
      const a = await film(); M.cues = []; mapChanged(); const b = await film(), n = Math.round((end - BT(11)) * 30) + 1, k = Math.round((BT(12) - BT(11)) * 30) + 1;
      T.assert(b.slice(n).includes(1) && b.slice(n).includes(0) && a.slice(n).join('') === b.slice(n).join(''), 'after it the video differs: ' + a.slice(n).join('') + ' / ' + b.slice(n).join(''));
      T.assert(new Set(a.slice(k, n - 2)).size === 1 && new Set(b.slice(k, n - 2)).size === 2, 'in it: ' + a.slice(k, n - 2).join(''));
    });
  }],

  ['Freeze cues: the picture stands still, the clips and cuts go on, and the clip is silent', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); const tag = Date.now().toString(36);
      const bars = (hue) => (g, i, w, h) => { g.fillStyle = 'hsl(' + hue + ',70%,45%)'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect((i * 5) % w, 0, 40, h); };
      await removeLib('video', videos.slice()); T.put('inVidFiles', [await T.clip(tag + 'a', 0, 6, bars(10), 440), await T.clip(tag + 'b', 0, 6, bars(200), 440)]); await T.until(() => videos.length === 2 && V.started && V.slot[V.cur].clip, 'the clips');
      const Q = (o) => { Object.assign(S, { cutN: 2, trans: 'fade', transMs: 200, randomStart: false, clipAudio: 100, clipDuck: 60, fx: 'none', npOn: false, showBar: false, bg: 'black', clipSize: 100, fit: 'cover' }, o); applySettings(); };
      Q(); M.beats = Array.from({ length: 40 }, (_, i) => i * 0.5); Object.assign(M, { bpm: 120, bar: 4, down: 0 }); mapChanged();
      // through the editor
      edToggle(true); edTab('cue'); $('cueType').value = 'freeze'; cueAddAt(4.5); let c = M.cues[0]; T.assert(c.type === 'freeze' && c.db === 2 && $('cueDurL').style.display === '' && $('cueAmtL').style.display === 'none', 'the new cue: ' + JSON.stringify(c)); $('cueDur').value = 3; $('cueDur').dispatchEvent(new Event('change')); T.assert(M.cues[0].db === 3, 'its length'); edToggle(false); localStorage.removeItem('beatviewer.edtab');
      T.assert(freezeAt(4.49) === null && freezeAt(4.5) && freezeAt(5.99) && !freezeAt(6.001) && cutHidden(5) && !cutHidden(6) && !cutHidden(4.5), 'where it holds');
      // the same cuts and clips for the same number
      EXP.cancel = false; await expPreflight(() => {}); S.trans = 'random'; const plan = () => JSON.stringify(expBuild(0, 19, 7).segs.map((s) => [s.t0, s.clip.name, s.start, s.tr])), a = plan(), keep = M.cues; M.cues = []; T.assert(plan() === a, 'a freeze changes the choice of clips'); M.cues = keep; S.trans = 'fade';
      // the sound in an exported video
      const song = await expStereo(A.buf), mix = await expMixAudio(expBuild(0, 8, 5).segs, 0, 8, song, { phase() {} }, () => {}), x = mix.getChannelData(0), y = song.getChannelData(0), sr = mix.sampleRate;
      const off = (a, z) => { let m = 0; for (let i = Math.round(a * sr); i < z * sr; i++) m = Math.max(m, Math.abs(x[i] - y[i])); return m; };
      T.assert(off(4.7, 5.95) < 0.02 && off(3.2, 4.4) > 0.1 && off(6.2, 7.4) > 0.1, 'the mix: in the freeze ' + off(4.7, 5.95).toFixed(3) + ', before ' + off(3.2, 4.4).toFixed(3) + ', after ' + off(6.2, 7.4).toFixed(3));
      // while playing
      const px = () => { const h = $('hold'), d = h.getContext('2d').getImageData(0, 90, h.width, 1).data; let s = ''; for (let i = 0; i < h.width; i += 4) s += d[i * 4 + 1] > 200 ? 1 : 0; return s; }, op = (e) => getComputedStyle(e).opacity, near = async (t) => { for (const z = performance.now(); A.now() < t;) { T.assert(performance.now() - z < 9000, 'the song did not get to ' + t); await new Promise(requestAnimationFrame); } };
      A.seek(3.6 + A.lat()); togglePlay(); await near(4.35); T.assert(!HOLD.on && V.eg[V.cur].cur > 0.5, 'before it: ' + HOLD.on + ', sound ' + V.eg[V.cur].cur);
      await near(4.75); const one = px(), n = HOLD.n, clip = V.slot[V.cur].clip, vt = V.els[V.cur].currentTime; T.assert(HOLD.on && one.includes('1') && op($('hold')) === '1' && V.els.every((e) => op(e) === '0'), 'the still is not what is seen');
      T.assert(V.eg[V.cur].cur < 0.02 && A.songBus.gain.value > 0.9, 'the sound in it: clip ' + V.eg[V.cur].cur.toFixed(2) + ', song ' + A.songBus.gain.value.toFixed(2)); await T.sleep(80); T.assert(V.els[V.cur].currentTime > vt, 'the clip stopped underneath');
      await near(5.1); T.assert(V.slot[V.cur].clip !== clip && !TRANS.anim, 'the hidden cut: ' + (TRANS.anim ? 'its transition shows' : 'it did not happen')); await near(5.8); T.assert(HOLD.on && HOLD.n === n && px() === one, 'the still changed');
      let ghost = null; const start = window.transStart; window.transStart = (...a) => { start(...a); if (TRANS.anim) ghost = $('ghost').getContext('2d').getImageData(0, 90, 320, 1).data; };
      await near(6.06); window.transStart = start; T.assert(!HOLD.on && op(V.els[V.cur]) === '1' && V.log.at(-1).beat === 6, 'after it: ' + HOLD.on); let g = ''; for (let i = 0; i < 320; i += 4) g += ghost && ghost[i * 4 + 1] > 200 ? 1 : 0; T.assert(g === one, 'the still is not what fades away'); await near(6.35); T.assert(V.eg[V.cur].cur > 0.5, 'the clip stays silent');
      T.stop(); A.seek(4.3 + A.lat()); togglePlay(); await near(5.2); T.stop(); await T.sleep(100); const n0 = HOLD.n, p0 = px(); T.assert(HOLD.on, 'paused in it'); secEdit(() => { M.cues.push({ id: 'm', t: 5, type: 'text', text: 'Hi', db: 2 }); }); await T.sleep(200); T.assert(HOLD.on && HOLD.n === n0 && px() === p0, 'an edit takes a new still');
      // two in a row are two stills; jumping out of one and into it; no clips left
      T.stop(); M.cues = [{ id: 'p', t: 8.5, type: 'freeze', db: 1 }, { id: 'q', t: 9, type: 'freeze', db: 1 }]; mapChanged(); A.seek(8.2 + A.lat()); togglePlay(); await near(8.7); const p1 = px(), n1 = HOLD.n; await near(9.2); T.assert(HOLD.on && HOLD.n === n1 + 1 && px() !== p1, 'two in a row');
      { const keep = M.cues, was = V.nextCutTime, k = HOLD.key, on = HOLD.on; HOLD.key = ''; HOLD.on = false; M.cues = [{ id: 'r', t: 12, type: 'freeze', db: 1 }]; V.nextCutTime = 12; freezeFrame(12.001); const early = HOLD.on; V.nextCutTime = 14; freezeFrame(12.001); const then = HOLD.on; M.cues = keep; V.nextCutTime = was; HOLD.key = k; HOLD.on = on; T.assert(!early && then, 'a cut on the first beat of a freeze: the clip before it is held'); }
      A.seek(3 + A.lat()); V.reset(); await T.sleep(200); T.assert(!HOLD.on, 'still held after jumping out'); A.seek(8.6 + A.lat()); V.reset(); await T.sleep(250); T.assert(HOLD.on, 'not held after jumping in'); T.stop(); await T.sleep(100); T.assert(HOLD.on, 'let go by a pause');
      await removeLib('video', videos.slice()); await T.sleep(200); T.assert(!HOLD.on && !$('clips').classList.contains('held'), 'a removed clip is still seen');
    });
  }],

  ['logo and Picture cues: added, shown, kept, missing and removed', async ({ page, reload }) => {
    try {
      const name = await page(async () => {
        await T.start(); T.stop(); await PIC.ready; T.assert(!PIC.list.length, 'pictures are left from another check');
        Object.assign(S, { showBar: false, npOn: false, logoPos: 'tr' }); applySettings();
        window.red = (x, y) => { const c = $('picTop'), d = c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data; return c.style.display !== 'none' && d[0] > 200 && d[1] < 60 ? d[3] : 0; };
        window.at = async (t) => { A.seek(t + A.lat()); await T.sleep(250); };
        window.set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change')); };
        // the logo, from an SVG file
        T.put('inLogo', [new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#f00"/></svg>'], 'mark.svg', { type: 'image/svg+xml' })]);
        await T.until(() => S.logo === 'mark.svg' && red(0.95, 0.06), 'the logo on screen');
        T.assert($('logoSel').value === 'mark.svg' && $('picRows').children.length === 1 && $('logoSel').closest('.spane').querySelector('[data-k="logoOp"]').parentNode.style.display === '', 'the settings do not show it');
        const el = document.querySelector('[data-k="logoOp"]'); el.value = 50; el.dispatchEvent(new Event('input')); await T.sleep(200); T.assert(Math.abs(red(0.95, 0.06) - 128) < 4, 'half see-through: ' + red(0.95, 0.06));
        // something that is no picture
        T.put('inLogo', [new File(['nothing'], 'bad.png', { type: 'image/png' })]); await T.until(() => /could not be read/.test($('picNote').textContent), 'the message about a broken file'); T.assert(S.logo === 'mark.svg' && PIC.list.length === 1, 'a broken file replaced the logo');
        // a cue made in the editor
        edToggle(true); edTab('cue'); $('cueType').value = 'pic'; cueAddAt(BT(8)); T.assert(M.cues[0].type === 'pic' && M.cues[0].db === 4 && $('cuePicL').style.display !== 'none', 'the new cue: ' + JSON.stringify(M.cues));
        const p = document.createElement('canvas'); p.width = p.height = 200; const g = p.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, 200, 200);
        T.put('inCuePic', [new File([await new Promise((r) => p.toBlob(r, 'image/png'))], 'square.png', { type: 'image/png' })]); await T.until(() => M.cues[0].pic === 'square.png', 'the added picture in the cue');
        set('cuePicS', '30'); set('cuePicP', 'bl'); set('cuePicF', '0.2'); const c = M.cues[0], X = 0.08, Y = 0.9;
        T.assert(c.ps === 30 && c.pp === 'bl' && c.fade === 0.2, 'the fields: ' + JSON.stringify(c));
        await at(c.t - 0.1); T.assert(!red(X, Y), 'it shows too early'); await at(c.t + 1); T.assert(red(X, Y) === 255, 'it does not show'); await at(c.t + 0.1); T.assert(Math.abs(red(X, Y) - 128) < 12, 'half-way through the fade: ' + red(X, Y)); await at(c.t + 2.1); T.assert(!red(X, Y), 'it stays too long');
        await at(c.t + 1); const pv = $('edPrev'); await T.until(() => { const d = pv.getContext('2d').getImageData(Math.round(pv.width * X), Math.round(pv.height * Y), 1, 1).data; return d[0] > 200 && d[1] < 80; }, 'the picture in the small preview', 4000);
        // what the panel says, where it can be seen
        const says = async (re, what) => { await T.until(() => re.test($('cuePicN').textContent), what + ' (' + $('cuePicN').textContent + ')', 4000); const r = $('cuePicN').getBoundingClientRect(), b = $('edPanes').getBoundingClientRect(); T.assert(r.width > 20 && r.top >= b.top && r.bottom <= b.bottom && r.right <= b.right, what + ': out of sight'); };
        const sq = async (name) => new File([await new Promise((r) => p.toBlob(r, 'image/png'))], name, { type: 'image/png' });
        T.put('inCuePic', [new File(['no'], 'broken.png', { type: 'image/png' })]); await says(/could not be read/, 'a broken file'); T.assert(M.cues[0].pic === 'square.png', 'a broken file took the place of the picture');
        T.put('inCuePic', [await sq('square.png')]); await says(/was replaced/, 'the same name again');
        const dbPut = DB.put; DB.put = async (k, ...a) => (k.startsWith('pic|') ? false : dbPut.call(DB, k, ...a)); T.put('inCuePic', [await sq('later.png')]); await says(/gone after a refresh/, 'a picture that is not stored'); DB.put = dbPut; await picRemove('later.png'); await says(/Not there/, 'a removed picture');
        set('cuePic', 'square.png'); T.assert($('cuePicN').textContent === '' && M.cues[0].pic === 'square.png', 'a message is left: ' + $('cuePicN').textContent);
        // cleaning, and changing the type
        const q = cleanCues([{ t: 1, type: 'pic', pic: { a: 1 }, ps: 900, pp: 'constructor', fade: -4 }, { t: 2, type: 'pic', pic: 'a.png', ps: 20, pp: 'tr', fade: 1, db: 2 }]);
        T.assert(q[0].pic === '' && q[0].ps === 100 && q[0].pp === 'c' && q[0].fade === 0 && q[1].pic === 'a.png' && q[1].ps === 20 && q[1].pp === 'tr' && q[1].db === 2, 'cleaning: ' + JSON.stringify(q));
        T.assert(settingClean('logo', 'other.png') === 'other.png' && settingClean('logo', 5) === undefined, 'a backup loses the logo of another computer');
        set('cueT2', 'flash'); T.assert(!['pic', 'ps', 'pp', 'fade'].some((k) => k in M.cues[0]), 'left behind: ' + JSON.stringify(M.cues[0])); edUndo(); T.assert(M.cues[0].pic === 'square.png', 'undo');
        const doc = JSON.parse(await (await bkDoc(true)).blob.text()); T.assert(doc.settings.logo === 'mark.svg' && !Object.keys(doc.maps).some((k) => k.startsWith('pic|')), 'the backup: ' + Object.keys(doc.maps));
        flushSave(); await T.sleep(300); return 'ok';
      });
      await reload();
      await page(async () => { await PIC.ready; await T.sleep(400); T.assert(PIC.list.map((p) => p.name).join() === 'mark.svg,square.png' && $('logoSel').value === 'mark.svg' && $('picTop').style.display === 'block', 'after a reload: ' + PIC.list.map((p) => p.name) + ' / ' + $('logoSel').value); });
      await page(async () => {
        await T.start(); T.stop(); edToggle(true); secEdit(() => { M.cues = [{ id: 'k', t: 4, type: 'pic', pic: 'square.png', ps: 30, pp: 'c', fade: 0, dur: 3 }]; }); ED.cue = 'k'; cueSync();
        // removed while a video is being made: the export goes on
        show('expPanel'); $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input')); $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input')); $('expFrom').value = 4; $('expTo').value = 6;
        const enc = window.expEncode; let n = 0; window.expEncode = async (o) => { for (let i = 0; i < 6; i++) { if (i === 3) { await picRemove('square.png'); await picRemove('mark.svg'); } await o.getFrame(i); n++; } return { blob: new Blob(['x']), audio: 'none' }; };
        const r = await expStart({ noPicker: true, seed: 1, sink: async () => 'x' }).finally(() => { window.expEncode = enc; });
        T.assert(n === 6, 'the export stopped: ' + $('expPhase').textContent); T.assert(/Picture not shown: square\.png/.test($('expPhase').textContent) && /square\.png/.test(r.lost), 'the missing picture is not told: ' + $('expPhase').textContent);
        T.assert(S.logo === '' && $('logoSel').value === '' && !(await DB.get('pic|mark.svg')), 'the logo is still there');
        T.assert(/Not there/.test($('cuePicN').textContent) && $('cuePic').value === 'square.png', 'the cue does not say so: ' + $('cuePicN').textContent);
        await at0(); async function at0() { A.seek(5 + A.lat()); await T.sleep(300); T.assert($('picTop').style.display === 'none', 'something is still drawn'); }
      });
    } finally { await page(async () => { await DB.prefix('pic|', true); for (const k of ['logo', 'logoPos', 'logoSize', 'logoOp', 'showBar', 'npOn']) S[k] = DEF[k]; saveS(); localStorage.removeItem('beatviewer.edtab'); await T.sleep(300); }).catch(() => {}); }
  }],

  ['automatic backup: saves to the chosen folder after a change, and the file brings everything back', async ({ page }) => {
    await page(FOLDER);
    await page(async () => {
      await T.start({ songs: 1 }); T.stop();
      const d = fakeDir('safe'); window.showDirectoryPicker = async () => d;
      act.shift(0.04); setClipTags(videos[0], 'x'); await $('abPick').onclick(); await idle();
      const name = today + '.json'; T.assert([...d.files.keys()].join() === name, 'files after choosing the folder: ' + [...d.files.keys()]);
      const read = async () => JSON.parse(await d.files.get(name).text());
      let doc = await read(); const key = mapKey(songs[0].file), beats = JSON.stringify(M.beats);
      T.assert(JSON.stringify(doc.maps[key].beats) === beats && doc.maps[vidKey(videos[0].file)].tags.join() === 'x' && doc.settings && doc.barDefault && doc.titleDefault && doc.countdownDefault, 'the file lacks something: ' + Object.keys(doc));
      T.assert(!Object.keys(doc.maps).some((k) => !/^(song|video)\|/.test(k)), 'the file holds ' + Object.keys(doc.maps)); T.assert(!bkKeys().size && note() === '', 'still counted as not backed up: ' + note());
      const was = d.files.get(name); await later(10 * 60e3); T.assert(d.files.get(name) === was, 'it saves again though nothing changed');
      act.shift(0.04); flushSave(); await later(5e3); T.assert(d.files.get(name) === was, 'it saves in the middle of the work');
      AB.tried -= 10 * 60e3; await later(30e3); doc = await read(); T.assert(JSON.stringify(doc.maps[key].beats) === JSON.stringify(M.beats) && !bkKeys().size, 'the change is not saved');
      S.bgDim = 65; saveS(); abTick(false); await later(10 * 60e3); T.assert((await read()).settings.bgDim === 65, 'a changed setting is not saved');
      act.shift(0.04); flushSave(); EXP.busy = true; await later(10 * 60e3); EXP.busy = false; T.assert(bkKeys().size === 1, 'it saves during an export');
      d.onwrite = async () => { act.shift(0.04); flushSave(); setClipTags(videos[1], 'z'); clipFlushAll(); }; await later(10 * 60e3); d.onwrite = null;   // changed while the file is being written: a clip, and once more the song that is being saved
      T.assert([...bkKeys()].sort().join() === [key, vidKey(videos[1].file)].sort().join(), 'after a change during the saving: ' + [...bkKeys()]);
      act.shift(0.04); AB.tried = Date.now(); abTick(true); await idle(); doc = await read(); T.assert(!bkKeys().size && doc.maps[vidKey(videos[1].file)].tags.join() === 'z', 'leaving the page does not save');
      const want = JSON.stringify(M.beats); await DB.del(key); await DB.del(vidKey(videos[1].file)); act.shift(0.04); flushSave(); await T.sleep(100);
      const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => (String(f).includes('location.reload') ? 0 : real(f, ms, ...a));
      S.bgDim = 10; await importMaps(new File([d.files.get(name)], name)); window.setTimeout = real;
      T.assert(JSON.stringify((await DB.get(key)).beats) === want && (await DB.get(vidKey(videos[1].file))).tags.join() === 'z' && S.bgDim === 65, 'Import does not bring it back');
    });
  }],

  ['automatic backup: the folder also gets what a backup by hand or an import has taken off the list', async ({ page }) => {
    await page(FOLDER);
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); act.shift(0.04); setClipTags(videos[0], 'x'); flushSave();
      const d = fakeDir('safe'), name = today + '.json'; window.showDirectoryPicker = async () => d; await $('abPick').onclick();
      const read = async (dir = d) => JSON.parse(await dir.files.get(name).text()), key = mapKey(songs[0].file), vk = vidKey(videos[0].file);
      const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
      act.shift(0.04); await exportMaps(); HTMLAnchorElement.prototype.click = click; await later(10 * 60e3);
      T.assert(!bkKeys().size && JSON.stringify((await read()).maps[key].beats) === JSON.stringify(M.beats), 'a change is missing from the folder after Export all');
      const doc = await read(); delete doc.settings; doc.maps = { 'song|new.mp3|5': { ...doc.maps[key], name: 'new.mp3', size: 5 } };
      await importMaps(new File([JSON.stringify({ app: 'beatviewer', maps: doc.maps })], 'b.json')); await later(10 * 60e3); T.assert((await read()).maps['song|new.mp3|5'], 'an imported map is missing from the folder');
      setVideoMap(videos[0], null); videos[0].map = null; videos[0].mapEdited = true; saveClipSoon(videos[0]); clipFlushAll(); await later(10 * 60e3); T.assert(!(await read()).maps[vk], 'a deleted clip map is still in the folder');
      const d2 = fakeDir('second'); d2.full = true; window.showDirectoryPicker = async () => d2; await $('abPick').onclick(); T.assert(d2.files.size === 0 && !kept.made.length && /disk is full/.test(note()), 'the first save in a new folder fails: ' + note());
      d2.full = false; await later(10 * 60e3); T.assert(d2.files.size === 1 && note() === '', 'a failed first save is not tried again: ' + note());
      // another tab: it made a file, then it switched the backup off
      kept = { handle: d2, made: ['older.json', ...kept.made] }; act.shift(0.04); flushSave(); await later(10 * 60e3); T.assert(kept.made.join() === 'older.json,' + name, 'the list of files of another tab is lost: ' + kept.made);
      kept = null; const was = d2.files.get(name); act.shift(0.04); flushSave(); await later(10 * 60e3); T.assert(kept === null && d2.files.get(name) === was && AB.st === 'off', 'it goes on although another tab switched it off');
    });
  }],

  ['automatic backup: keeps ten days, and never touches a file it did not make', async ({ page }) => {
    await page(FOLDER);
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); act.shift(0.04); flushSave();
      const d = fakeDir('safe'), made = Array.from({ length: 10 }, (_, i) => 'beatviewer-backup-2020-01-' + (10 + i) + '.json'), other = ['beatviewer-backup-2019-05-05.json', 'notes.txt', today + '.json'];
      for (const n of [...made, ...other]) d.files.set(n, new Blob([n]));
      kept = { handle: d, made: made.slice() }; await abPermit(false); await later(10 * 60e3);
      const names = [...d.files.keys()], mine = today + ' (2).json';
      T.assert(names.includes(mine) && !names.includes(made[0]) && made.slice(1).every((n) => names.includes(n)), 'files now: ' + names);
      for (const n of other) T.assert(d.files.has(n) && (await d.files.get(n).text()) === n, n + ' was changed');
      act.shift(0.04); flushSave(); await later(10 * 60e3); T.assert(d.files.size === names.length && kept.made.length === 10, 'a second file on the same day: ' + [...d.files.keys()]);
      const d2 = fakeDir('new'); window.showDirectoryPicker = async () => d2; await $('abPick').onclick(); T.assert(d2.files.size === 1 && kept.made.length === 1 && d.files.size === names.length, 'after changing the folder: ' + kept.made);
      await $('abOff').onclick(); act.shift(0.04); flushSave(); const was = d2.files.get(today + '.json'); await later(10 * 60e3); T.assert(kept === null && d2.files.get(today + '.json') === was && AB.st === 'off', 'it goes on after being switched off');
    });
  }],

  ['automatic backup: a failure leaves the last good file alone and is told, and a click puts it right', async ({ page }) => {
    await page(FOLDER);
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); act.shift(0.04); flushSave();
      const d = fakeDir('safe'), name = today + '.json'; window.showDirectoryPicker = async () => d; await $('abPick').onclick();
      const good = d.files.get(name), same = (when) => T.assert(d.files.get(name) === good && bkKeys().size === 1, when + ': the good file was replaced, or the change is forgotten');
      T.assert(good && good.size > 100, 'no first file'); act.shift(0.04); flushSave();
      d.full = true; await later(10 * 60e3); same('disk full'); T.assert(/paused: the disk is full\. \[Try again\]/.test(note()), 'disk full says: ' + note());
      d.full = false; d.gone = true; await $('bkGo').onclick(); same('folder gone'); T.assert(/folder was not found/.test(note()), 'folder gone says: ' + note()); d.gone = false;
      const maps = DB.maps; DB.maps = async () => null; await $('bkGo').onclick(); same('storage unreadable'); T.assert(/storage could not be read/.test(note()), 'storage unreadable says: ' + note());
      DB.maps = async () => ({}); await $('bkGo').onclick(); same('nothing stored'); DB.maps = maps;
      d.may = 'prompt'; AB.st = 'ok'; await later(10 * 60e3); same('no permission'); T.assert(/needs your permission .*safe.* \[Allow\]/.test(note()) && d.asked === 0, 'no permission says: ' + note() + ', asked ' + d.asked);
      d.answer = 'denied'; await $('bkGo').onclick(); same('refused'); T.assert(/\[Allow\]/.test(note()), 'refused says: ' + note());
      d.answer = 'granted'; d.may = 'prompt'; await $('bkGo').onclick(); T.assert(d.files.get(name) !== good && !bkKeys().size && note() === '' && AB.st === 'ok', 'Allow does not save: ' + note());
      const fresh = fakeDir('fresh'); fresh.full = true; window.showDirectoryPicker = async () => fresh; await $('abPick').onclick(); T.assert(fresh.files.size === 0, 'a broken file is left in the folder: ' + [...fresh.files.keys()]);
      AB.rec = null; AB.st = 'off'; kept = { handle: d, made: [name] }; d.may = 'prompt'; d.asked = 0; await restoreDirs(false); T.assert(AB.st === 'ask' && !d.asked, 'after a restart: ' + AB.st + ', asked ' + d.asked);
      await restoreDirs(true); T.assert(AB.st === 'ok' && d.asked === 1, 'the click that reopens the library does not ask for the backup folder: ' + AB.st);
    });
  }],

  ['transitions: the leaving clip keeps its look when a cut where the look ends comes a frame late', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); Object.assign(S, { trans: 'fade', transMs: 400 }); applySettings(); const t = B[8]; M.looks = [{ from: B[4], to: t, look: 'invert' }]; mapChanged();
      A.seek(t + 0.03 + A.lat()); await T.sleep(150); T.assert(lookKey == null && LOOKS.invert.f !== 'none', 'the look is still on'); const el = V.els[V.cur]; await T.until(() => el.videoWidth && el.readyState >= 2, 'a clip');
      transStart(el, t); T.assert(TRANS.now && TRANS.now.filter && TRANS.now.filter !== 'none', 'the leaving clip lost its look: ' + JSON.stringify(TRANS.now && TRANS.now.filter));
    });
  }],

  ['song editor: bar lines run through every lane, the open tab marks its lanes, and resting on a block tells what it is', async ({ page, send }) => {
    const move = (p) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] });
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); edToggle(true); edTab('cue');
      secEdit(() => { M.looks = [{ from: BT(M.down + 4), to: BT(M.down + 12), look: 'sepia' }]; M.groups = [{ from: BT(M.down + 1), to: BT(M.down + 3), tag: 'a long group name' }]; M.cues = [{ id: 'a', t: BT(M.down + 5), type: 'text', text: 'hello', dur: 2 }]; });
      ED.fit = false; ED.follow = false; ED.t0 = 0; ED.pps = 60; await T.sleep(200);
      window.spot = (ln, t) => { const r = edc.getBoundingClientRect(); return [r.left + xOf(t), r.top + (ln === 'cue' ? LN.cue[0] + 14 : (LN[ln][0] + LN[ln][1]) / 2)]; };
      window.dot = (x, y) => { const k = edc.width / edc.clientWidth; return [...edc.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data.slice(0, 3)]; };
      const lane = (k) => (LN[k][0] + LN[k][1]) / 2, x = Math.round(xOf(BT(M.down + 16)));
      for (const k of ['cut', 'clip', 'grp', 'look', 'spd', 'trp', 'cd']) { const a = dot(x, lane(k) + 8), b = dot(x + 8, lane(k) + 8); T.assert(a[0] > b[0] + 30, 'no bar line in the lane ' + k + ': ' + a + ' / ' + b); }
      const edge = () => Object.keys(LANE_TAB).filter((k) => dot(1, lane(k))[0] > 200).join(); T.assert(edge() === 'cue', 'marked lanes: ' + edge());
      edTab('cuts'); await T.sleep(100); T.assert(edge() === 'cut,grp,look,spd,trp', 'marked lanes on Cuts & look: ' + edge());
    });
    const tip = async (ln, beat, want) => { await move(await page((ln, b) => spot(ln, BT(M.down + b) + 0.05), ln, beat)); await page(async (want) => { await T.sleep(550); const s = (ED.tip && ED.tip.text) || ''; T.assert(want ? s.includes(want[0]) && s.includes(want[1]) : !s, 'it says "' + s + '" instead of ' + want); }, want); };
    await tip('look', 5, ['Look: ', 'bars 2\u20133 ']); await tip('grp', 1, ['Group: a long group name', 'bar 1, beats 2\u20133 ']); await tip('cue', 5, ['Message: hello', 'bar 2, beat 2 ']); await tip('look', 14, null);
    await page(() => { T.assert(ED.hl === 'look', 'the lane under the mouse: ' + ED.hl); helpOpen('new'); }); const p = await page(() => spot('look', BT(M.down + 5)));
    await move([p[0] + 1, p[1]]); await page(async () => { await T.sleep(500); const over = document.elementFromPoint(ED.mx + edc.getBoundingClientRect().left, ED.my + edc.getBoundingClientRect().top) !== edc; T.assert(!over || !ED.tip, 'it shows under a window that lies over the lanes'); T.assert(over, 'the help does not cover the lane'); });
  }],
], { FOLDER });
