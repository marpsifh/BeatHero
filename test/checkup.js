// Checks for the faults found in the full checkup of 23 December 2026. run.js adds them to its own list.
const { FOLDER } = require('./fixes.js');
module.exports = [
  ['kept work: a fixed clip order alone is kept for a song without a beat found, and a map imported during the analysis stays', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); const key = mapKey(songs[0].file), good = JSON.parse(JSON.stringify(M));
      await DB.put(key, { ...good, source: 'default', order: { seed: 1, clips: [[vidKey(videos[0].file), 6]], list: [{ t: 0, c: 0, r: 5 }] } });
      let m = await songMap(songs[0], A.buf); T.assert(m.order, 'the order is thrown away');
      await DB.del(key); const real = window.detect; window.detect = async (...x) => { const r = await real(...x); await DB.put(key, { ...good, cues: [{ id: 'q', t: 3, type: 'flash', dur: 1 }] }); return r; };
      m = await songMap(songs[0], A.buf); window.detect = real; T.assert(m.cues && (await DB.get(key)).cues, 'the analysis replaced the map that was imported meanwhile');
    });
  }],

  ['kept work: a change to a clip whose saved marks are still being read does not replace them', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); const v = videos[0], w = videos[1], beats = [0.5, 1, 1.5, 2, 2.5];
      for (const c of [v, w]) await DB.put(vidKey(c.file), { ...newVMap(c), beats, tags: ['old'] });
      const get = DB.get; let go; const gate = new Promise((r) => (go = r)); DB.get = async function (k, a) { if (k.startsWith('video|')) await gate; return get.call(DB, k, a); };
      for (const c of [v, w]) { c.mapLoaded = false; c.mapEdited = false; setVideoMap(c, null); } const p = loadVideoMaps();
      setClipLen(v, 4); setClipVol(v, 50); VSEL.clear(); VSEL.add(w); $('vbTags').value = 'new'; $('vbAdd').click(); veOpen(0); veAddMark(1.2); T.assert(!VE.undo.length, 'the clip editor takes a mark before the saved ones are there');
      go(); await p; DB.get = get; await T.sleep(100); clipFlushAll(); await T.sleep(200); const a = await DB.get(vidKey(v.file)), b = await DB.get(vidKey(w.file));
      T.assert(a.beats.join() === beats.join() && a.len === 4 && a.vol === 50, 'clip 1: ' + JSON.stringify(a)); T.assert(b.beats.join() === beats.join() && b.tags.join() === 'old,new', 'clip 2: ' + JSON.stringify(b));
      T.assert(VE.map.beats.length === 5, 'the editor shows ' + VE.map.beats.length + ' marks'); veAddMark(1.2); T.assert(VE.map.beats.length === 6, 'no mark can be added afterwards'); veClose();
    });
  }],

  ['kept work: a clip that could not be saved is told, and a forgotten folder does not come back', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); const put = DB.put; DB.put = async () => false; setClipTags(videos[0], 'x'); clipFlushAll(); await T.sleep(50); DB.put = put;
      T.assert(/not saved/i.test($('msg').textContent), 'nothing is said: ' + $('msg').textContent);
      const file = videos[0].file, n = videos.length; let go; const gate = new Promise((r) => (go = r));
      const h = { kind: 'directory', name: 'slow', entries: async function* () { await gate; yield ['new.mp4', { kind: 'file', getFile: async () => new File([file], 'new.mp4', { type: 'video/mp4' }) }]; } };
      SRC.zz = { kind: 'dir', name: 'slow', handle: h }; const p = loadDirHandle(h, 'zz', true); await forgetSource('zz'); go(); await p; await T.sleep(100); T.assert(videos.length === n, 'its clips were added');
    });
  }],

  ['kept work: undo and other keys while a mark is dragged leave the marks alone', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); veOpen(0); await T.until(() => veDur() > 0, 'the clip'); for (const t of [1, 2, 3, 4]) veAddMark(t);
      const want = () => VE.map.beats.join(), key = (k, o) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o })), r = vec.getBoundingClientRect(), y = r.top + VL.marks[0] + 30;
      const ev = (t, x, o) => (t === 'mousedown' ? vec : window).dispatchEvent(new MouseEvent(t, { clientX: r.left + x, clientY: y, buttons: t === 'mouseup' ? 0 : 1, bubbles: true, ...o }));
      const drag = () => { const x = vxOf(4); ev('mousedown', x); ev('mousemove', x + 10); ev('mousemove', x + 20); T.assert(VE.drag && VE.drag.moved, 'no drag'); }, rest = () => { ev('mousemove', vxOf(4) + 30); ev('mouseup', vxOf(4) + 30); };
      drag(); key('Delete'); key('m'); rest(); T.assert(VE.map.beats.length === 4 && VE.map.beats.every(Number.isFinite), 'Delete while dragging: ' + want());
      veUndo(); T.assert(want() === '1,2,3,4', 'undo of the drag: ' + want()); drag(); key('z', { ctrlKey: true }); rest(); T.assert(want() === '1,2,3,4', 'undo while dragging: ' + want());
      veUndo(); T.assert(want() === '1,2,3', 'the undo after it: ' + want()); veClose();
      key('b'); if (!VE.open) veOpen(0); key('F1'); T.assert(!$('helpPanel').classList.contains('hidden'), 'F1 opens no help in the clip editor');
    });
  }],

  ['kept work: finding the beats again marks the song for the backup, and finishes a drag first', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); act.shift(0.04); flushSave(); await T.sleep(100); bkWrite('bkchanged', []); edToggle(true);
      M.cues = [{ id: 'a', t: 4, type: 'flash', dur: 1 }]; mapChanged(); flushSave(); bkWrite('bkchanged', []);
      const real = window.detect; window.detect = async (...x) => { const m = await real(...x); ED.drag = { type: 'beat', i: 3, x0: 0, snap: snapOf(), orig: M.beats.slice(), del: [], ord: null, moved: true }; M.beats = M.beats.map((t, i) => (i === 3 ? t + 0.1 : t)); return m; };
      await act.redetect(); window.detect = real; T.assert(!ED.drag, 'the drag of the old beats goes on'); window.dispatchEvent(new MouseEvent('mouseup'));
      T.assert(Math.abs(M.beats[4] - M.beats[3] - 0.5) < 0.02 && M.source !== 'manual', 'old beats over the new ones'); flushSave(); T.assert(bkKeys().has(mapKey(curFile)), 'not marked as changed'); T.assert(songs[0].state === 'auto', 'still called edited');
    });
  }],

  ['kept work: two tabs take over each other\'s settings, looks, templates and song order', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop();
      const tell = (k, v) => { const key = 'beatviewer.' + k, oldValue = localStorage.getItem(key), newValue = JSON.stringify(v); localStorage.setItem(key, newValue); window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue })); };
      saveS(); const mine = S.warpMin; bbLGet(); tplGet(); tell('s', { ...S, bgDim: 70, cutN: 2, volume: 0.123, barH: 111 }); T.assert(S.bgDim === 70 && S.cutN === 2 && document.querySelector('[data-k=bgDim]').value === '70', 'settings'); T.assert(S.volume !== 0.123 && S.barH !== 111 && S.warpMin === mine, 'took over what belongs to this tab');
      tell('bblooks', [{ name: 'Theirs', look: cleanBB({}) }]); T.assert(bbLGet().length === 1 && $('bbMineSel').textContent === 'Theirs', 'looks');
      tell('cuetpl', [{ name: 'Tpl', cues: [{ type: 'flash', dur: 1, rel: 0 }] }]); T.assert(tplGet().length === 1, 'templates');
      tell('bbdef', cleanBB({ ...BBD, barH: 123 })); T.assert(BBD.barH === 123 && S.barH === 123, 'default look'); S.songOrder = 'mine'; const k = songs.map((x) => libKey(x.file)).reverse(); tell('songorder', k); T.assert(songs.map((x) => libKey(x.file)).join() === k.join(), 'song order');
      EXP.busy = true; tell('s', { ...S, bgDim: 5 }); T.assert(S.bgDim === 70, 'a setting changed in the middle of an export'); EXP.busy = false; await T.until(() => S.bgDim === 5, 'the setting after the export');
      setMsg(''); window.dispatchEvent(new StorageEvent('storage', { key: 'beatviewer.tab', newValue: '1' })); await T.until(() => /another tab/.test($('msg').textContent), 'the notice', 4000);
    });
  }],

  ['fixed clip order: a pinned group on a cut does not take that cut\'s own clip away', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); S.cutN = 4; applySettings(); setClipTags(videos[0], 'g'); T.assert(await ordMake(), 'no fixed order');
      const own = () => M.order.list.map((e) => e.t.toFixed(1) + '=' + M.order.clips[e.c][0]), was = own(), G = ordSegs();   // (every cut's own clip, as it is saved)
      for (const s of G.slice(1, 5)) { secEdit(() => { M.cues = [{ id: 'c', t: s.t0, type: 'clip', group: 'g', vname: 'g', beats: 2 }]; }); T.assert(ordSegs().some((x) => x.pin && x.clip === videos[0]), 'the cue shows no clip'); secEdit(() => { delete M.cues; }); const now = own(); T.assert(was.every((x) => now.includes(x)), 'after deleting the cue: ' + now + ' / ' + was); }
    });
  }],

  ['mapped clips: a late first beat or few hits: the clip moves, on screen as in the export', async ({ page }) => {
    await page(async () => {
      await T.marked(); T.stop(); M.beats = M.beats.filter((x) => x > 4); derive(); applySettings(); V.onSeek(); A.seek(0); await expPreflight(() => {}); for (const s of [1, 2, 3]) { const g = expBuild(0, 4, s).segs[0], f = expStepper(g), a = f(0.5); T.assert(f(1.5) > a + 0.3, 'the export stands still'); }
      let n = 0; for (const e of V.vids) e.addEventListener('seeking', () => n++); togglePlay(); await T.until(() => A.now() > 0.5, 'the song'); const a = V.els[V.cur].currentTime; await T.until(() => A.now() > 1.8, 'the song'); const b = V.els[V.cur].currentTime; T.stop();
      T.assert(b > a + 0.3, 'the clip stands still: ' + a + ' to ' + b); T.assert(n < 12, n + ' jumps');
      // a clip that cannot start further on waits on its first frame, without a jump each time, and without sound in the export
      const v = videos[0], p = { clip: v, vm: Float64Array.from([0.2, 0.7, 1.2]), Tar: B, k0: 0, T0: 0, j: 0, q: 1, cyc: false, rep: null, vlen: 2, f: 1, o: 0, pw: false, oL: 0 }, sl = V.slot[V.cur], el = V.els[V.cur];
      V.started = false; let w = 0; el.addEventListener('seeking', () => w++); sl.plan = p; sl.dur = 6; A.playing = true; el.currentTime = 1; await T.until(() => !el.seeking, 'the seek'); w = 0; for (let i = 0; i < 20; i++) { V.warp(1 + i * 0.05, sl, true); await T.sleep(20); } A.playing = false; V.started = true; T.assert(w <= 1 && el.currentTime < 0.05, 'waiting: ' + w + ' jumps, at ' + el.currentTime);
    });
  }],

  ['clips: one failed read is tried again, and what has no picture is not used', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); const real = URL.createObjectURL; let miss = 0; const v = videos[0];
      URL.createObjectURL = (b) => { if (b === v.file && !miss++) return 'blob:null/none'; return real.call(URL, b); };
      V.prepare(1 - V.cur, { clip: v, span: 2, loop: true }); await T.until(() => V.slot[1 - V.cur].ready || v.bad, 'the clip'); T.assert(!v.bad && miss === 2, 'marked as unplayable after one failed read');
      EXP.meta.clear(); miss = 0; EXP.urls.clear(); const lm = window.expLoadMeta; window.expLoadMeta = async (c, ...x) => (c === v && !miss++ ? null : lm(c, ...x)); EXP.cancel = false; await expPreflight(() => {}); window.expLoadMeta = lm; URL.createObjectURL = real; T.assert(EXP.meta.get(v) && EXP.meta.get(v).dur > 0, 'left out of the export after one failed read');
      const s = T.song('only sound', 2), a = new File([s], 'sound.mp4', { type: 'video/mp4' }); T.put('inVidFiles', [a]); await T.until(() => videos.length === 3, 'the file'); const o = videos.find((x) => x.name.startsWith('sound')); V.prepare(1 - V.cur, { clip: o, span: 2, loop: true }); await T.until(() => o.bad, 'a file with only sound to be skipped', 6000);
    });
  }],

  ['cues: nothing lands after the end of the song, the type can be changed in place, and the list shows every song\'s cues', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop(); edToggle(true); edTab('cue'); const end = edDur(), cue = (id, t, type = 'flash') => ({ id, t, type, dur: 1 });
      secEdit(() => { M.cues = [cue('a', 8.13), cue('b', 16)]; }); ED.sel = new Set(['a', 'b']); ED.cue = 'a'; cueSync(); cueCopy(); A.seek(14); const n = ED.undo.length; cuePaste();
      T.assert(M.cues.length === 3 && M.cues.every((c) => c.t < end), 'paste: ' + M.cues.map((c) => c.t)); T.assert(/left out/.test($('cueInfo').textContent), 'not told: ' + $('cueInfo').textContent); edUndo(); T.assert(ED.undo.length === n, 'undo');
      ED.sel = new Set(['a', 'b']); ED.cue = 'a'; cueSync(); $('cueBar').value = 30; $('cueBar').onchange(); T.assert(M.cues.every((c) => c.t <= end + 1e-6) && Math.abs(M.cues[1].t - M.cues[0].t - 7.87) < 0.05, 'bar box: ' + M.cues.map((c) => c.t)); edUndo();
      ED.sel = new Set(['a']); ED.cue = 'a'; cueSync(); $('cueT2').value = 'shake'; $('cueT2').onchange({ target: $('cueT2') }); T.assert(M.cues[0].type === 'shake' && M.cues[0].t === 8.13, 'changing the type moves the cue to ' + M.cues[0].t);
      ED.cueHide.add('shake'); cueSync(); const m = JSON.parse(JSON.stringify(M)); m.cues = [cue('z', 3, 'shake')]; setMap(m); T.assert($('cueList').children.length === 1, 'the list still hides a type of the song before');
    });
  }],

  ['cues: a click on a row of the list counts right after typing in a box', async ({ page, type, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1300, deviceScaleFactor: 1, mobile: false });   // (room for the whole panel)
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); edToggle(true); edTab('cue'); secEdit(() => { M.cues = [{ id: 'a', t: 4, type: 'text', text: 'x', dur: 2 }, { id: 'b', t: 8, type: 'flash', dur: 1 }]; }); ED.sel = new Set(['a']); ED.cue = 'a'; cueSync();
      $('cueListD').open = true; await T.sleep(100); $('cueList').scrollIntoView({ block: 'end' }); $('cueBt').focus({ preventScroll: true }); $('cueBt').select(); window.rowAt = () => { $('edPanes').scrollTop = 1e4; const r = $('cueList').querySelector('[data-id=b]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    });
    await type('3.5'); const [x, y] = await page(() => rowAt()), mouse = (kind) => send('Input.dispatchMouseEvent', { type: kind, x, y, button: 'left', buttons: 1, clickCount: 1 });
    await page((x, y) => T.assert((document.elementFromPoint(x, y) || document.body).closest('#cueList .cl'), 'the row is not on screen: ' + [x, y, innerHeight, $('cueListD').open, (document.elementFromPoint(x, y) || {}).id, $('edPanes').getBoundingClientRect().bottom, $('edPanes').scrollTop]), x, y); await mouse('mousePressed'); await mouse('mouseReleased');
    await page((x, y) => { T.assert(M.cues[0].t !== 4, 'the box was not saved: ' + [$('cueBt').value, M.cues.map((c) => c.t), ED.cue, document.activeElement.id || document.activeElement.className, CQ.down]); T.assert(ED.cue === 'b', 'the click did nothing'); }, x, y);
  }],

  ['cues: a strobe and the pulse animation go on before the first and after the last beat', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); M.beats = M.beats.filter((t) => t > 3 && t < 12); M.cues = [{ id: 'a', t: 0, type: 'strobe', dur: 2, rate: 1 }, { id: 'b', t: 13, type: 'strobe', dur: 2, rate: 1 }]; derive();
      for (const t0 of [0.2, 13.2]) { const v = []; for (let t = t0; t < t0 + 1; t += 0.05) v.push(cueState(t).fl); T.assert(Math.min(...v) < 0.1 && Math.max(...v) > 0.6, 'at ' + t0 + ': ' + v.map((x) => x.toFixed(2))); }
    });
  }],

  ['title and countdown: a long text wraps on screen as in the video, and the title follows Undo', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); Object.assign(S, { npOn: true, npPos: 'tc', npAlways: true, npSize: 4.5 }); applySettings(); npShow('A rather long title for a song like this one');
      const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; };
      const g = document.createElement('canvas').getContext('2d'), h = innerHeight, w = innerWidth, f = NP_FONTS[S.npFont];
      for (const p of ['tc', 'c', 'bc']) { S.npPos = p; npShow('A rather long title for a song like this one'); const el = document.querySelector('#npOv .t1'), want = expMeasure(g, el.textContent, (S.npSize * h) / 100, f[0], f[1], 0.8 * w).lines.length; T.assert(lines(el) === want, p + ': ' + lines(el) + ' lines on screen, ' + want + ' in the video'); }
      Object.assign(S, { cdMsgSize: 8 }); applySettings(); const el = $('cdMsg'); el.style.display = 'block'; el.textContent = 'Get ready for the big drop now'; const c = CD_FONTS[S.cdFont], want = expMeasure(g, el.textContent, (8 * h) / 100, c[0], c[1], 0.92 * w).lines.length; T.assert(lines(el) === want, 'countdown message: ' + lines(el) + ' lines, ' + want + ' in the video'); el.style.display = 'none';
      npLoadLook(); pushUndo(); M.npLook = cleanNP({ ...NPD, npPos: 'tl', npOn: true }); npLoadLook(); T.assert($('npOv').className === 'tl', 'the title stays where it was'); edUndo(); T.assert($('npOv').className === NPD.npPos, 'after Undo it stays at ' + $('npOv').className);
    });
  }],

  ['transitions: a hard cut ends the one before it, and a part that starts inside one shows it', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); Object.assign(S, { trans: 'fade', transMs: 600 }); applySettings(); const el = V.els[V.cur]; await T.until(() => el.videoWidth && el.readyState >= 2, 'a clip');
      transStart(el, B[4]); T.assert(TRANS.anim, 'no transition'); S.trans = 'none'; transStart(el, B[5]); T.assert(!TRANS.anim && $('ghost').style.display === 'none', 'the transition goes on over the hard cut');
    });
    await page(async () => {
      S.trans = 'slide'; S.transMs = 600; S.showBar = false; S.npOn = false; S.cutN = 4; applySettings(); const enc = window.expEncode, shots = [];
      window.expEncode = async (o) => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d', { willReadFrequently: true }); const out = []; for (let i = 0; i < o.frames; i++) { const f = await o.getFrame(i); g.drawImage(f, 0, 0, 64, 36); out.push(g.getImageData(0, 0, 64, 36).data); } shots.push(out); return { blob: new Blob(['x']), audio: 'aac' }; };
      const ui = { phase() {}, progress() {} }, run = (R0, frames) => expRender({ w: 640, h: 360, fps: 30, R0, frames, seed: 5, bitrate: 1e6 }, ui); EXP.cancel = false; EXP.busy = true;
      try { const p = await expPreflight(() => {}), seg = expBuild(0, 6, 5).segs.find((s) => s.i > 0 && s.tr), k = Math.ceil((seg.t0 - 0.008) * 30) + 2; await run((k - 6) / 30, 8); await run(k / 30, 2); } finally { EXP.busy = false; window.expEncode = enc; }
      const a = shots[0][6], b = shots[1][0]; let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); T.assert(d / a.length < 6, 'the first frame differs from the full video by ' + (d / a.length).toFixed(1));
    });
  }],

  ['export: what is missing from the video is told, an empty file is taken away, and slow clips get another chance', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); S.viz = 'bars'; expOpt.part = 'range'; $('expFrom').value = 0; $('expTo').value = 0.6; expOpt.res = '720'; const real = window.expViz; window.expViz = async () => { throw new Error('no'); };
      const r = await expStart({ noPicker: true, seed: 1 }); window.expViz = real; T.assert(r, $('expPhase').textContent); T.assert(/visualizer missing/i.test($('expPhase').textContent), 'not told: ' + $('expPhase').textContent);
      ORDER.slow.add(videos[0]); await expStart({ noPicker: true, seed: 1 }); T.assert(!ORDER.slow.size, 'a slow clip stays out for good');
      let gone = 0; const pick = window.showSaveFilePicker; window.showSaveFilePicker = async () => ({ getFile: async () => new File([], 'a.mp4'), remove: async () => { gone++; } }); const er = window.expRender; window.expRender = async () => { throw new Error('cancelled'); };
      await expStart(); window.expRender = er; window.showSaveFilePicker = pick; T.assert(gone === 1 && $('expPhase').textContent === 'Stopped.', 'the empty file stays');
    });
  }],

  ['export panel: the "to" box can be emptied, and the song list follows the library', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); expOpt.part = 'range'; $('bExp').click(); await T.sleep(50); $('expTo').focus(); $('expTo').value = ''; $('expTo').dispatchEvent(new Event('input')); T.assert($('expTo').value === '', 'it is filled in again: ' + $('expTo').value);
      $('expTo').blur(); $('expTo').dispatchEvent(new Event('change')); T.assert(+$('expTo').value > 5, 'not filled in on leaving'); $('expBatch').open = true; await T.sleep(60); const n = $('bxList').querySelectorAll('input').length; $('bExp').click();
      T.put('inSongFiles', [T.song('Another - Song', 3)]); await T.until(() => songs.length === 2, 'the song'); $('bExp').click(); T.assert(n === 1 && $('bxList').querySelectorAll('input').length === 2, 'the list shows ' + $('bxList').querySelectorAll('input').length + ' songs');
    });
  }],

  ['export: a clip pinned to a late first beat starts there, and sound of a 96 kHz song card is encoded', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); await expPreflight(() => {}); M.beats = M.beats.filter((t) => t > 3); derive(); M.cues = [{ id: 'c', t: B[0], type: 'clip', vid: vidKey(videos[1].file), beats: 4 }]; derive();
      const G = expBuild(0, 8, 3).segs, i = G.findIndex((s) => s.pin); T.assert(i > 0 && Math.abs(G[i].t0 - B[0]) < 0.01, 'it starts at ' + (i < 0 ? 'nothing' : G[i].t0));
      const o = new OfflineAudioContext(2, 96000, 96000), s = o.createOscillator(); s.connect(o.destination); s.start(); const buf = await o.startRendering(), kind = (await expSupport(1280, 720, 30)).audio, a = await expAudio(buf, 0, 1, kind, 192000);
      const n = a.samples.reduce((x, y) => x + y.dur, 0) / a.timescale; T.assert(a.timescale === 48000 && n > 0.95 && n < 1.1, 'at ' + a.timescale + ' Hz, ' + n + ' s');
    });
  }],

  ['editors: the ruler counts evenly, and the overview bar lets go when the button was released outside', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); edToggle(true); await T.sleep(100); ED.follow = false; ED.pps = 700; ED.t0 = 3; const seen = [], P = CanvasRenderingContext2D.prototype, ft = P.fillText; P.fillText = function (t, x, y) { if (y === 11 && /^\d+:\d\d\.\d\d$/.test(t)) seen.push(t); return ft.apply(this, arguments); }; await T.sleep(200); P.fillText = ft;
      const u = [...new Set(seen)].map((t) => +t.split(':')[0] * 60 + +t.split(':')[1]); T.assert(u.length > 4, 'no labels'); for (let i = 1; i < u.length; i++) T.assert(Math.abs(u[i] - u[i - 1] - 0.1) < 0.001, 'labels: ' + u);
      const r = edc.getBoundingClientRect(), ev = (el, t, x, b) => el.dispatchEvent(new MouseEvent(t, { clientX: r.left + x, clientY: r.top + 2, buttons: b, bubbles: true, cancelable: true })); ev(edc, 'mousedown', 100, 1); ev(window, 'mousemove', 200, 1); const t = ED.t0; T.assert(t !== 3, 'no scrolling'); ev(window, 'mousemove', 400, 0); ev(window, 'mousemove', 600, 0); T.assert(ED.t0 === t, 'it goes on scrolling');
    });
  }],

  ['automatic backup: two tabs with different settings do not write the file over and over', async ({ page }) => {
    await page(FOLDER);
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); const d = fakeDir('safe'); let n = 0; window.showDirectoryPicker = async () => d; act.shift(0.04); await $('abPick').onclick(); await idle(); d.onwrite = async () => { n++; };
      for (let i = 0; i < 4; i++) { bkWrite('absig', 'what the other tab saved ' + i); await later(10 * 60e3); } T.assert(n === 0, n + ' times written though nothing changed here');
      S.bgDim = 65; saveS(); abTick(false); for (let i = 0; i < 3; i++) { await later(10 * 60e3); bkWrite('absig', 'the other tab again ' + i); } T.assert(n === 1, 'after one change written ' + n + ' times');
    });
  }],

  ['kept work: imported clip marks are followed at once by the clip that is playing', async ({ page }) => {
    await page(async () => {
      await T.marked({ marks: T.MARKS }); await T.until(() => A.now() > 0.3 && V.slot[V.cur].plan, 'the clip'); const v = videos[0], old = V.slot[V.cur].plan, m = { ...newVMap(v), beats: T.MARKS.map((f) => f / 30 + 0.21) };
      await importMaps(new File([JSON.stringify({ app: 'beatviewer', v: 1, maps: { [vidKey(v.file)]: m } })], 'x.json')); await T.until(() => v.vm && Math.abs(v.vm[0] - T.MARKS[0] / 30 - 0.21) < 1e-6, 'the imported marks'); await T.sleep(100);
      const p = V.slot[V.cur].plan; T.assert(p && p !== old && p.vm === v.vm, 'the clip on screen keeps its old marks');
    });
  }],

  ['clips: a photo gets a second try, and a recorded clip without a stated length works in the clip editor', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1, photo: true }); T.stop(); const ph = videos.find((v) => v.photo), real = window.createImageBitmap; let miss = 0; window.createImageBitmap = async (b, ...a) => { if (b === ph.file && !miss++) throw new Error('no'); return real.call(window, b, ...a); };
      V.prepare(1 - V.cur, { clip: ph, span: 2, loop: true }); await T.until(() => V.slot[1 - V.cur].ready || ph.bad, 'the photo'); window.createImageBitmap = real; T.assert(!ph.bad && miss === 2, 'the photo is ruled out after one failed read');
      const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' }), parts = []; rec.ondataavailable = (e) => parts.push(e.data); const done = new Promise((r) => (rec.onstop = r)); rec.start();
      for (let i = 0; i < 40; i++) { g.fillStyle = 'hsl(' + i * 9 + ' 80% 50%)'; g.fillRect(0, 0, 320, 180); await T.sleep(33); } rec.stop(); await done; const n = videos.length;
      T.put('inVidFiles', [new File(parts, 'recorded.webm', { type: 'video/webm' })]); await T.until(() => videos.length === n + 1 && videos.every((v) => v.mapDone), 'the recording'); const i = videos.findIndex((v) => v.name.startsWith('recorded')); veOpen(i);
      await T.until(() => veDur() > 0.8 && veDur() < 4, 'a length for the recording (' + veDur() + ')'); await T.until(() => $('veV').currentTime < 0.05, 'its start'); veAddMark(0.5); T.assert(VE.map.beats.join() === '0.5', 'marks: ' + VE.map.beats); veClose();
    });
  }],

  ['cues: copies, nudges and a drag of a group stay inside the song', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 1 }); T.stop(); edToggle(true); edTab('cue'); await T.sleep(100); const end = edDur(), ok = (w) => T.assert(M.cues.length && M.cues.every((c) => c.t >= 0 && c.t <= end), w + ': ' + M.cues.map((c) => c.t));
      const two = (a, b) => { secEdit(() => { M.cues = [{ id: 'a', t: a, type: 'flash', dur: 1 }, { id: 'b', t: b, type: 'flash', dur: 1 }]; }); ED.sel = new Set(['a', 'b']); ED.cue = 'a'; cueSync(); };
      two(12, 19); cueDup(); ok('copies'); two(12, 19); for (let i = 0; i < 6; i++) cueNudge(1); ok('nudges'); T.assert(Math.abs(cueById('b').t - cueById('a').t - 7) < 0.05, 'the group is squashed by nudges');
      two(12, 19); ED.follow = false; ED.pps = 40; ED.t0 = 8; await T.sleep(100); const r = edc.getBoundingClientRect(); let y = 0; while (y < r.height && laneAt(y) !== 'cue') y++; const ev = (el, t, x, b) => el.dispatchEvent(new MouseEvent(t, { clientX: r.left + x, clientY: r.top + y + 8, buttons: b, bubbles: true, cancelable: true }));
      const x = xOf(12) + 2; ev(edc, 'mousedown', x, 1); for (let i = 1; i < 12; i++) ev(window, 'mousemove', x + i * 25, 1); ev(window, 'mouseup', x + 275, 0); T.assert(cueById('a').t > 12.2, 'no drag'); ok('drag'); T.assert(Math.abs(cueById('b').t - cueById('a').t - 7) < 0.05, 'the group is squashed by the drag: ' + M.cues.map((c) => c.t));
    });
  }],
];
