// Smoke test of the built app:  node test/run.js [file.html] [--show]
//
// Starts its own Chrome (or Edge) with a new, temporary profile, so your browser, library and settings
// are not touched. It needs only Node 22 or newer: nothing to install. The song, clips and photo it
// uses are made on the spot. Each check starts from a freshly loaded app and also fails on any error
// the app reports. Exit code 0 = everything passed. --show opens a visible window.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const args = process.argv.slice(2);
const show = args.includes('--show');
const root = path.join(__dirname, '..');
const app = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(root, 'viewer.html'));
const helpers = fs.readFileSync(path.join(__dirname, 'page-helpers.js'), 'utf8');

const BROWSERS = [process.env.CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'];

/* ---------------------------------------------------------------- the checks */
// page(fn, ...args) runs fn inside the app; key() and type() are real key presses and typing.
const CHECKS = [
  ['the app starts', async ({ page }) => {
    await page(() => { T.assert(typeof playSong === 'function' && $('inSongFiles'), 'the app did not finish loading'); });
  }],

  ['a song and clips load, and the tempo is found', async ({ page }) => {
    await page(async () => {
      await T.start({ photo: true });
      T.assert(Math.abs(M.bpm - 120) < 1.5, 'tempo of a 120 BPM song read as ' + M.bpm);
      await T.until(() => videos.length === 3 && videos.every((v) => !v.bad), 'two clips and a photo in the library');
    });
  }],

  ['playback cuts from clip to clip', async ({ page }) => {
    await page(async () => {
      await T.start();
      S.cutN = 2; V.reset();
      let cur = V.cur, cuts = 0; const t0 = A.now();
      for (let i = 0; i < 50; i++) { await T.sleep(100); if (V.cur !== cur) { cuts++; cur = V.cur; } }
      T.assert(A.now() - t0 > 4, 'the song did not advance');
      T.assert(cuts >= 3, 'only ' + cuts + ' cuts in 5 seconds (one every second expected)');
    });
  }],

  ['clip editor: the arrows step one frame and stay on the clip', async ({ page, key }) => {
    await page(async () => {
      await T.start(); T.stop();
      veOpen(videos.findIndex((v) => !v.photo));
      await T.until(() => $('veV').readyState >= 2, 'the clip to open in the editor');
      window.was = VE.clip.name;
    });
    const at = () => page(async () => { await T.sleep(400); return { t: $('veV').currentTime, same: VE.clip.name === was }; });
    await key('ArrowRight'); const a = await at();
    await page(() => $('veStepF').click()); const b = await at();
    await key('ArrowLeft'); const c = await at();
    await page((a, b, c) => {
      T.assert(a.same && b.same && c.same, 'a frame step switched to another clip');
      T.assert(a.t > 0 && b.t > a.t && c.t < b.t && b.t < 0.2, 'frame steps went to ' + [a.t, b.t, c.t].map((x) => x.toFixed(3)).join(', '));
    }, a, b, c);
  }],

  ['editor: the arrows step by Snap and by bar, also with a sound delay', async ({ page, key }) => {
    await page(async () => {
      await T.start(); T.stop();
      S.latency = 200;   // the playhead shows what is heard, which is then well apart from what is played
      edToggle(true); await T.sleep(300);
      $('edSnap').focus(); $('edSnap').value = '2'; $('edSnap').dispatchEvent(new Event('change'));
      T.assert(document.activeElement !== $('edSnap'), 'the Snap box keeps the keyboard after choosing');
      A.seek(BT(8) + A.lat());
    });
    const where = () => page(() => +beatPos(A.now(), 0).toFixed(2));
    const seen = [];
    for (const [k, mod] of [['ArrowRight'], ['ArrowRight'], ['ArrowLeft'], ['ArrowRight', { shift: true }], ['ArrowLeft', { shift: true }]]) { await key(k, mod); seen.push(await where()); }
    await page((seen) => {
      const bar = BARS.map((b) => beatPos(b.t0, 0.02));
      const next = bar.find((x) => x > 8.5 + 0.05), before = bar.filter((x) => x < next - 0.05).pop();
      const want = [8.5, 9, 8.5, next, before];
      T.assert(seen.every((x, i) => Math.abs(x - want[i]) < 0.06), 'stepped to beats ' + seen.join(', ') + ' instead of ' + want.join(', '));
    }, seen);
    // before the first beat and after the last one, and never past the end of the song
    await page(() => { S.latency = 0; edit(() => { M.beats = M.beats.slice(3); M.edits = { add: [], del: [] }; }); A.seek(0); });   // the first beat is now 1.5 s in
    const early = [];
    for (let i = 0; i < 3; i++) { await key('ArrowRight'); early.push(await page(() => A.now())); }
    await page((early) => { T.assert(early[1] > early[0] + 0.2 && early[2] > early[1] + 0.2 && early[2] < 1.4, 'stepping before the first beat went to ' + early.map((x) => x.toFixed(2)).join(', ')); A.seek(A.buf.duration - 0.3); window.near = A.now(); }, early);
    for (let i = 0; i < 4; i++) await key('ArrowRight');
    await page(() => { T.assert(A.now() >= near - 0.001 && A.now() < A.buf.duration && songs[curSong].file === curFile, 'stepping at the end went wrong: ' + A.now() + ' of ' + A.buf.duration); window.from = A.now(); });
    await key('ArrowLeft');
    await page(() => T.assert(A.now() < from - 0.05, 'cannot step back after the last beat'));
    // while playing, stepping back twice really goes back
    await page(async () => { A.seek(8); T.stop(); togglePlay(); await T.sleep(400); window.from = A.now(); });
    await key('ArrowLeft'); await key('ArrowLeft');
    await page(() => T.assert(A.now() < from - 0.2, 'while playing, two steps back went from ' + from.toFixed(2) + ' to ' + A.now().toFixed(2)));
  }],

  ['clip editor: jumping between marks, nudging and moving them all', async ({ page, key }) => {
    await page(async () => {
      await T.start(); T.stop();
      veOpen(videos.findIndex((v) => !v.photo));
      await T.until(() => $('veV').readyState >= 2, 'the clip to open in the editor');
      await T.sleep(200);
      veEdit(() => { VE.map.beats = [0, 1, 2, 3]; VE.map.rep = [{ a: 1, b: 2, n: 2 }]; VE.sel = -1; });
      $('veV').currentTime = 1.5;
    });
    const state = () => page(async () => { await T.sleep(150); return { marks: VE.map.beats.slice(), rep: VE.map.rep && [VE.map.rep[0].a, VE.map.rep[0].b], sel: VE.sel, t: $('veV').currentTime, undo: VE.undo.length, msg: $('veInfo').textContent }; });
    const near = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 0.002);
    const check = async (ok, what, s) => { if (!ok) await page((m) => { throw new Error(m); }, what + ': ' + JSON.stringify(s)); };
    const f = 1 / 30;
    await key('ArrowDown'); let s = await state(); await check(s.sel === 2 && Math.abs(s.t - 2) < 0.01, 'jumping to the next mark', s);
    await key('ArrowUp'); s = await state(); await check(s.sel === 1 && Math.abs(s.t - 1) < 0.01, 'jumping to the mark before', s);
    const depth = s.undo;
    await key('.'); s = await state(); await check(s.t >= 31 / 30 - 1e-6 && s.t < 32 / 30, 'the frame shown after a nudge is the mark\'s own', s);
    await key('.'); s = await state();
    await check(near(s.marks, [0, 1 + 2 * f, 2, 3]) && near(s.rep, [1 + 2 * f, 2]) && Math.abs(s.t - 1 - 2 * f) < 0.01 && s.undo === depth + 1, 'nudging twice (one Undo step, repeat following)', s);
    await key('z', { ctrl: true }); s = await state(); await check(near(s.marks, [0, 1, 2, 3]) && near(s.rep, [1, 2]), 'undoing the nudge', s);
    await key('.', { shift: true }); s = await state(); await check(near(s.marks, [f, 1 + f, 2 + f, 3 + f]) && near(s.rep, [1 + f, 2 + f]), 'moving all marks later', s);
    await key('z', { ctrl: true });
    await key(',', { shift: true }); s = await state(); await check(near(s.marks, [1 - f, 2 - f, 3 - f]) && near(s.rep, [1 - f, 2 - f]) && /removed/.test(s.msg), 'moving a grid that starts at 0 earlier', s);
    await key('z', { ctrl: true }); s = await state(); await check(near(s.marks, [0, 1, 2, 3]) && near(s.rep, [1, 2]), 'undoing that', s);
    await page(() => { $('veMkNext').click(); $('veNudgeF').click(); $('veNudgeB').click(); $('veAllF').click(); $('veAllB').click(); $('veMkPrev').click(); });
    s = await state(); await check(near(s.marks, [0, 1, 2, 3]), 'the buttons, there and back', s);
    // after picking from a dropdown the arrows still work on the marks
    await page(() => { veEdit(() => { VE.map.beats = [0, 0.5, +(31 / 30).toFixed(4)]; delete VE.map.rep; VE.sel = -1; }); $('veV').currentTime = 0.2; window.clipName = VE.clip.name; });
    for (const id of ['veSel', 'veSpeed', 'veFps', 'veLand']) {
      await page((id) => { $(id).focus(); $(id).dispatchEvent(new Event('change')); }, id);
      await page((id) => T.assert(document.activeElement !== $(id), id + ' keeps the keyboard'), id);
    }
    await page(async () => { await T.until(() => $('veV').readyState >= 2, 'the clip again'); await T.sleep(200); $('veV').currentTime = 0.2; });
    await key('ArrowDown'); await key('ArrowDown'); s = await state();
    await check(s.sel === 2 && await page(() => VE.clip.name === clipName), 'jumping after using a dropdown', s);
    // an out point set on a mark's frame keeps the mark
    await key('o'); await page(async () => { await T.sleep(150); T.assert(VE.clip.vm && VE.clip.vm.length === 3, 'the mark at the out point is left out: out ' + VE.map.out + ', marks ' + VE.map.beats.join()); });
  }],

  ['clip editor: Next unmapped finds the clips without marks', async ({ page }) => {
    await page(async () => {
      await T.start({ photo: true }); T.stop();
      const [a, b] = videos.filter((v) => !v.photo);
      setClipTags(a, 'party'); setClipTags(b, 'party');   // saved settings but no marks: still unmapped
      veOpen(videos.indexOf(a));
      await T.sleep(400);
      $('veNextU').click(); await T.sleep(300);
      T.assert(VE.clip === b, 'it did not go to the other unmapped clip');
      T.assert(/2 videos/.test($('veInfo').textContent), 'message: ' + $('veInfo').textContent);
      veEdit(() => { VE.map.beats = [1, 2, 3]; });
      $('veNextU').click(); await T.sleep(300);
      T.assert(VE.clip === a, 'it did not wrap round to the first clip (past the photo)');
      veEdit(() => { VE.map.beats = [1, 2, 3]; });
      $('veNextU').click(); await T.sleep(300);
      T.assert(VE.clip === a && /Every video/.test($('veInfo').textContent), 'with every clip mapped: ' + VE.clip.name + ', ' + $('veInfo').textContent);
    });
  }],

  ['[ and ] move the grid, also when they are typed with AltGr', async ({ page, key }) => {
    await page(async () => { await T.start(); T.stop(); });
    const altGr = { ctrl: true, alt: true };   // what Windows sends for AltGr
    const moved = async (k, mod) => { await page(() => { window.was = M.beats[1]; }); await key(k, mod); return page(() => +(M.beats[1] - was).toFixed(3)); };
    const got = [await moved(']'), await moved('['), await moved(']', altGr), await moved('[', altGr), await moved(']', { ctrl: true })];
    await page(() => { edToggle(true); });
    got.push(await moved(']', altGr));
    await page(() => $('bHelp').click());
    got.push(await moved(']', altGr));   // nothing happens behind the Help window
    await page((got) => T.assert(got.join() === '0.01,-0.01,0.01,-0.01,0,0.01,0', 'the first beat moved by ' + got.join(', ')), got);
  }],

  ['Re-detect keeps painted patterns, and Undo brings the old beats back', async ({ page, key }) => {
    await page(async () => {
      await T.start(); T.stop();
      edit(() => { M.patterns = [{ from: 4, to: 8, pat: PAT_KEYS[1] }]; });
      act.shift(0.05);
      window.moved = M.beats[1];
      await act.redetect();
      T.assert((M.patterns || []).length === 1, 'Re-detect erased the painted pattern');
      T.assert(Math.abs(M.beats[1] - moved) > 0.02, 'Re-detect did not replace the moved beats');
      edToggle(true); await T.sleep(300);
    });
    await key('z', { ctrl: true });
    await page(async () => {
      await T.sleep(400);
      T.assert(Math.abs(M.beats[1] - moved) < 0.001, 'Undo did not bring back the beats from before Re-detect');
    });
  }],

  ['text typed into a cue stays with its song when the next song starts', async ({ page, key, type }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop();
      edToggle(true); await T.sleep(300);
      [...document.querySelectorAll('#ed button')].find((b) => /Cues/.test(b.textContent)).click();
      $('cueType').value = 'text'; $('cueType').dispatchEvent(new Event('change'));
      window.fmv.cueAddAt(2);
      ED.cue = M.cues[0].id; ED.sel = new Set([ED.cue]); cueSync();
      await T.sleep(300);
      $('cueText').focus(); $('cueText').select();
      T.assert(document.activeElement === $('cueText'), 'the cue text box could not be selected');
    });
    await type('typed here');   // and no Enter or Tab: the song changes while the box is still being edited
    await page(async () => {
      await playSong(1); await T.sleep(1200);
      const a = await DB.get(mapKey(songs[0].file)), b = await DB.get(mapKey(songs[1].file));
      T.assert((a.cues || []).map((c) => c.text).join() === 'typed here', 'the first song saved: ' + JSON.stringify((a.cues || []).map((c) => c.text)));
      T.assert(!(b && b.cues && b.cues.length), 'the cue was copied to the next song');
      window.beats = JSON.stringify(M.beats);
    });
    await key('z', { ctrl: true });   // Undo on the new song must not bring over anything from the one before
    await page(async () => {
      await T.sleep(500);
      T.assert(!(M.cues && M.cues.length) && JSON.stringify(M.beats) === beats, 'Undo copied the previous song\'s cues or beats into this one');
    });
  }],

  ['a backup restores the beats and your own song order', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 2 }); T.stop();
      S.songOrder = 'mine'; ORD = []; saveOrder(); moveSong(songs[0], songs[1], true);
      act.shift(0.04);
      await T.sleep(800);
      const order = songs.map((s) => s.name).join(), beat = M.beats[1];
      let saved = null; const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (this.download) saved = fetch(this.href).then((r) => r.text()); else click.call(this); };
      $('expWithSet').checked = true; await exportMaps();
      HTMLAnchorElement.prototype.click = click;
      T.assert(saved, 'no backup file was made');
      const doc = JSON.parse(await saved);
      delete doc.settings; delete doc.countdownDefault; delete doc.barDefault; delete doc.titleDefault;   // (those reload the page)
      moveSong(songs[0], songs[1], true); act.shift(0.04); await T.sleep(800);
      await importMaps(new File([JSON.stringify(doc)], 'backup.json'));
      await T.sleep(800);
      T.assert(songs.map((s) => s.name).join() === order, 'the song order was not restored');
      T.assert(Math.abs(M.beats[1] - beat) < 0.001, 'the beats were not restored');
    });
  }],

  ['a title with a dot in it is shown whole', async ({ page }) => {
    await page(async () => {
      await T.start({ songName: '01. Artist - Song' });
      await T.sleep(500);
      const shown = [$('npOv').querySelector('.t1').textContent, $('npOv').querySelector('.t2').textContent].join(' / ');
      T.assert(shown === 'Song / 01. Artist', 'the title card shows "' + shown + '"');
    });
  }],

  ['export makes a playable MP4, with the app locked meanwhile', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop();
      show('expPanel');
      $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input'));
      $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input'));
      $('expFrom').value = 0; $('expTo').value = 3;
      await T.sleep(200);
      const locked = () => [...document.body.children].filter((e) => e.inert).length;
      let blob = null;
      const job = expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
      await T.sleep(100);
      const during = locked();
      await job;
      T.assert(blob && blob.size > 20000, 'no video was written: ' + $('expPhase').textContent);
      T.assert(during > 5, 'the app was not locked while rendering');
      T.assert(locked() === 0, 'the app stayed locked after rendering');
      const v = document.createElement('video'); v.src = URL.createObjectURL(blob);
      await T.until(() => v.readyState >= 1, 'the exported file to open');
      T.assert(v.videoWidth === 1280 && Math.abs(v.duration - 3) < 0.2, 'exported ' + v.videoWidth + ' wide, ' + v.duration + ' s');
      const sound = await A.ctx.decodeAudioData(await blob.arrayBuffer());
      T.assert(sound.getChannelData(0).some((x) => Math.abs(x) > 0.05), 'the exported video is silent');
    });
  }],

  ['backgrounds: a picture chosen under the old "Image" choice carries over (setting, songs, cues, export, old backups, removing it)', async ({ page, reload }) => {
    try {
      // as the version before left it: the picture in the browser's storage, "Image" chosen in Settings
      await page(async () => { await DB.put('bg|image', { name: 'oldpic.jpg', blob: await T.photo('oldpic') }); S.bg = 'image'; saveS(); await T.sleep(1000); });   // (Chrome hands settings over to the next page a moment later)
      for (const when of ['first load', 'second load']) {
        await reload();
        await page(async (when) => {
          await T.until(() => BG.url, 'the stored picture');
          const sel = document.querySelector('[data-k="bg"]'), file = $('bgFile'), listed = file.selectedOptions[0] ? file.selectedOptions[0].textContent : '(nothing)';
          T.assert(sel.value === 'file' && S.bg === 'file' && bgDefault() === 'image', when + ': the setting is ' + sel.value + ' / ' + S.bgFile);
          T.assert(listed === 'oldpic.jpg (stored)', when + ': the File list shows ' + listed);
          T.assert(![...sel.options].some((o) => o.value === 'image'), '"Image" is still offered');
          T.assert($('bgSrcs').textContent.includes('oldpic.jpg'), 'there is no row to remove it with');
          saveS(); await T.sleep(1000);   // (the second load reads the new form)
        }, when);
      }
      await page(async () => {
        await T.start(); T.stop();
        Object.assign(S, { clipSize: 50, bgDim: 0, bgMove: 'off', bgPulse: 0, showBar: false, npOn: false, fx: 'none', viz: 'off' }); applySettings();
        const shown = () => BG.L.filter((l) => l.el.style.display !== 'none' && l.spec === 'image' && l.pic.style.backgroundImage.includes(BG.url)).length;
        const at = async (t) => { A.seek(t + A.lat()); await T.sleep(300); };
        await at(2); T.assert(shown(), 'the Settings background does not show the picture');
        S.bg = 'black'; applySettings(); await at(2.5); T.assert(!shown(), 'black still shows the picture');
        secEdit(() => { M.bg = 'image'; }); await at(3); T.assert(shown(), "a song's own picture does not show");
        secEdit(() => { delete M.bg; M.cues = [{ id: 'k', t: 4, type: 'bg', bg: 'image', kind: 'none', tb: 0 }]; });
        await at(2); T.assert(!shown(), 'the cue shows its picture too early');
        await at(5); T.assert(shown(), "a cue's picture does not show");
        edToggle(true); await T.sleep(200);
        T.assert([...$('edBg').options].some((o) => o.value === 'image' && o.textContent === 'oldpic.jpg (picture)'), "the song's list does not offer it");
        edToggle(false);
        show('expPanel'); $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input')); $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input')); $('expFrom').value = 5; $('expTo').value = 6; await T.sleep(200);
        let blob = null; await expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
        T.assert(blob, 'no video was written: ' + $('expPhase').textContent);
        const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob);
        await T.until(() => v.readyState >= 2, 'the exported file to open');
        await new Promise((r) => { v.onseeked = r; v.currentTime = 0.5; });
        const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
        await T.until(() => { g.drawImage(v, 0, 0); return g.getImageData(1260, 700, 1, 1).data[3] === 255; }, 'a picture of the exported file');   // (on a busy computer the browser can need a moment more after the seek)
        const [r, gg, b] = g.getImageData(1260, 700, 1, 1).data;
        T.assert(Math.abs(r - 34) < 20 && Math.abs(gg - 170) < 20 && Math.abs(b - 119) < 20, 'the exported corner is ' + [r, gg, b] + ', not the picture');
        // a backup made by the version before
        S.bg = 'blur'; S.bgFile = ''; saveS();
        await importMaps(new File([JSON.stringify({ app: 'beatviewer', v: 1, maps: {}, settings: { bg: 'image', bgFile: 'other.mp4' } })], 'old.json'));
        T.assert(S.bg === 'file' && S.bgFile === BG_KEPT, 'the old backup came in as ' + S.bg + ' / ' + S.bgFile);
      });
      await new Promise((r) => setTimeout(r, 1500));   // (the app reloads itself after an import that changed settings)
      await reload();
      await page(async () => {
        await T.until(() => BG.url, 'the stored picture');
        T.assert(S.bg === 'file' && $('bgFile').value === BG_KEPT, 'after the import: ' + S.bg + ' / ' + S.bgFile);
        [...$('bgSrcs').querySelectorAll('.row')].find((r) => r.textContent.includes('oldpic.jpg')).querySelector('button').click();
        await T.until(() => !BG.url, 'the picture to be removed');
        T.assert(!(await DB.get('bg|image')), 'it is still in storage');
        T.assert(S.bg === 'black' && S.bgFile === '' && document.querySelector('[data-k="bg"]').value === 'black', 'after removing it: ' + S.bg + ' / ' + S.bgFile);
        T.assert(!$('bgSrcs').textContent.includes('oldpic') && ![...$('bgFile').options].some((o) => o.textContent.includes('oldpic')), 'it is still listed');
        await T.start(); T.stop(); secEdit(() => { M.bg = 'image'; }); A.seek(2); await T.sleep(300);
        T.assert(bgUsable(bgOfSong()) === 'black' && bgMissing().join() === 'the stored picture', 'a song that used it: ' + bgUsable(bgOfSong()) + ', missing ' + bgMissing());
      });
      await reload();
      await page(async () => { await T.sleep(400); T.assert(!BG.url && S.bg === 'black', 'it came back after a reload'); });
    } finally {
      try { await page(() => DB.del('bg|image')); } catch (e) {}
    }
  }],

  ['backgrounds: the Settings one, a song\'s own and Background cues, with Clip size', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop();
      const tag = 'bg' + Date.now().toString(36), vid = 'file:' + tag + '.mp4', pic = 'file:' + tag + 'p.jpg';
      T.put('inBgFiles', [await T.clip(tag, 280, 4), await T.photo(tag + 'p')]);
      await T.until(() => BG.files.length === 2, 'the two background files');
      const shown = () => BG.L.filter((l) => l.el.style.display !== 'none').sort((a, b) => a.el.style.zIndex - b.el.style.zIndex);
      const specs = () => shown().map((l) => l.spec).join(' under ');
      const at = async (t) => { A.seek(t + A.lat()); await T.sleep(400); };
      const inStep = (v, from) => { const d = v.duration; let off = v.currentTime - mod(A.now() - from, d); off -= d * Math.round(off / d); return Math.abs(off); };
      S.clipSize = 50; S.bg = 'file'; S.bgFile = tag + '.mp4'; applySettings();
      await T.sleep(250);
      T.assert(getComputedStyle($('clips')).transform.startsWith('matrix(0.5,'), 'the clips were not made smaller');
      await at(5.5);
      T.assert(specs() === vid, 'the Settings background video: ' + specs());
      const v = shown()[0].vid;
      T.assert(v.videoWidth === 320 && v.paused && inStep(v, 0) < 0.1, 'the background video is not where the song is: ' + v.currentTime);
      const onTop = () => {   // what is drawn at the middle of the screen (nothing else on the stage takes the mouse, so let it for a moment)
        const st = document.createElement('style'); st.textContent = '#stage *{pointer-events:auto!important}'; document.head.appendChild(st);
        const hit = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find((e) => $('clips').contains(e) || $('bgStage').contains(e)); st.remove(); return hit;
      };
      T.assert($('clips').contains(onTop()), 'the background is drawn over the clip: ' + onTop().outerHTML.slice(0, 80));
      togglePlay(); await T.sleep(1200);
      T.assert(!v.paused && inStep(v, 0) < 0.4, 'the background video does not play along: off by ' + inStep(v, 0).toFixed(2));
      T.stop(); await T.sleep(300);
      edToggle(true);
      $('edBg').value = pic; $('edBg').dispatchEvent(new Event('change'));
      await T.sleep(300);
      T.assert(M.bg === pic && specs() === pic, "the song's own background: " + specs());
      const pv = $('edPrev'), corner = () => [...pv.getContext('2d').getImageData(3, 3, 1, 1).data.slice(0, 3)];
      await T.until(() => corner()[1] > 90, 'the background in the small preview (' + corner() + ')', 4000);
      // a cue placed and set through the editor, then a second one
      $('cueType').value = 'bg'; cueAddAt(BT(8));
      $('cueBg').value = vid; $('cueBg').dispatchEvent(new Event('change'));
      $('cueBgB').value = '4'; $('cueBgB').dispatchEvent(new Event('change'));
      T.assert(M.cues.length === 1 && M.cues[0].bg === vid && M.cues[0].tb === 4, 'the cue fields: ' + JSON.stringify(M.cues));
      cueAddAt(BT(16));
      $('cueBg').value = 'song'; $('cueBg').dispatchEvent(new Event('change'));
      $('cueBgHide').checked = true; $('cueBgHide').dispatchEvent(new Event('change'));
      await at(BT(6)); T.assert(specs() === pic && $('clips').style.opacity === '', 'before the first cue: ' + specs());
      await at(BT(9));
      T.assert(specs() === vid + ' under ' + pic, 'part-way through the change: ' + specs());
      T.assert(+getComputedStyle($('bgStage')).zIndex === 0, 'a change of background would be drawn over the clips');
      const op = +shown()[1].el.style.opacity; T.assert(op > 0.05 && op < 0.95, 'the outgoing background is not fading: ' + op);
      await at(BT(13)); T.assert(specs() === vid && inStep(shown()[0].vid, BT(8)) < 0.1, 'after the first cue: ' + specs());
      await at(BT(20)); T.assert(specs() === pic && $('clips').style.opacity === '0', 'the second cue: ' + specs() + ', clips at ' + $('clips').style.opacity);
      const kept = cleanSongMap(JSON.parse(JSON.stringify(M)));
      T.assert(kept.bg === pic && kept.cues[0].bg === vid && kept.cues[1].bg === 'song' && kept.cues[1].hide === true, 'importing loses the backgrounds: ' + JSON.stringify(kept.cues));
      // undo takes the changes back one by one
      edUndo(); edUndo(); edUndo(); edUndo(); edUndo(); edUndo();
      T.assert(!M.cues && M.bg === pic, 'undo: ' + JSON.stringify(M.cues));
      // a file that is not there gives way to the Settings background, and is named
      M.bg = 'file:gone.mp4';
      T.assert(bgStateAt(0).spec === vid && bgMissing().join() === 'gone.mp4', 'a missing file: ' + bgStateAt(0).spec + ' / ' + bgMissing());
      // the backup names the chosen file but holds no background data
      let saved = null; const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (this.download) saved = fetch(this.href).then((r) => r.text()); else click.call(this); };
      $('expWithSet').checked = true; await exportMaps(); HTMLAnchorElement.prototype.click = click;
      const doc = JSON.parse(await saved);
      T.assert(doc.settings.bgFile === tag + '.mp4' && doc.settings.clipSize === 50 && !Object.keys(doc.maps).some((x) => x.startsWith('bg|')), 'the backup: ' + Object.keys(doc.maps).join());
      // removing the files leaves nothing behind
      await bgDrop(BG.srcs[0]); await T.sleep(300);
      T.assert(!BG.files.length && bgStateAt(0).spec === 'black', 'after removing the files: ' + bgStateAt(0).spec);
    });
  }],

  ['export draws the backgrounds, the Clip size and hidden clips', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop();
      const tag = 'bx' + Date.now().toString(36);
      T.put('inBgFiles', [await T.clip(tag, 280, 4), await T.photo(tag + 'p')]);
      await T.until(() => BG.files.length === 2, 'the two background files');
      Object.assign(S, { clipSize: 50, bgDim: 0, bg: 'file', bgFile: tag + '.mp4', showBar: false, npOn: false, fx: 'none', viz: 'off' }); applySettings();
      secEdit(() => { M.cues = [{ id: 'a', t: 1, type: 'bg', bg: 'file:' + tag + 'p.jpg', kind: 'fade', tb: 2 }, { id: 'b', t: 3, type: 'bg', bg: 'black', kind: 'none', tb: 0, hide: true }]; });
      show('expPanel');
      $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input'));
      $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input'));
      $('expFrom').value = 0; $('expTo').value = 4;
      await T.sleep(200);
      let blob = null;
      await expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
      T.assert(blob, 'no video was written: ' + $('expPhase').textContent);
      const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob);
      await T.until(() => v.readyState >= 2, 'the exported file to open');
      const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const frame = async (t) => {   // the colors at a corner (background) and inside the smaller clip
        await new Promise((r) => { v.onseeked = r; v.currentTime = t; });
        await T.sleep(250);   // the picture can lag a moment behind the seek
        g.drawImage(v, 0, 0);
        return [[20, 20], [400, 195]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]);
      };
      const like = (c, want) => c.every((x, i) => Math.abs(x - want[i]) < 45);
      const PURPLE = [141, 34, 195], GREEN = [34, 170, 119], BLACK = [0, 0, 0], CLIPS = [[195, 61, 34], [34, 98, 195]];
      let [bg, clip] = await frame(0.5);
      T.assert(like(bg, PURPLE) && CLIPS.some((c) => like(clip, c)), 'at 0.5 s: background ' + bg + ', clip ' + clip);
      [bg] = await frame(1.4);
      T.assert(bg[1] > PURPLE[1] + 30 && bg[1] < GREEN[1] - 30, 'no cross-fade at 1.4 s: ' + bg);
      [bg, clip] = await frame(2.5);
      T.assert(like(bg, GREEN) && CLIPS.some((c) => like(clip, c)), 'at 2.5 s: background ' + bg + ', clip ' + clip);
      [bg, clip] = await frame(3.5);
      T.assert(like(bg, BLACK) && like(clip, BLACK), 'clips not hidden at 3.5 s: background ' + bg + ', middle ' + clip);
      // a background file that cannot be played, needed late in the video, does not stop the export
      T.put('inBgFiles', [new File(['not a video'], tag + 'junk.mp4', { type: 'video/mp4' })]);
      secEdit(() => { M.cues = [{ id: 'j', t: 3, type: 'bg', bg: 'file:' + tag + 'junk.mp4', kind: 'none', tb: 0 }]; });
      blob = null; let said = '';
      await expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
      said = $('expPhase').textContent;
      T.assert(blob && /junk\.mp4 \(cannot be played\)/.test(said), 'an unplayable background: ' + said);
      T.assert([...$('bgFile').options].some((o) => o.textContent === tag + 'junk.mp4 (cannot be played)'), 'the list does not say which file is broken');
    });
  }],

  ['clips can be placed, framed and sized along the song, and backgrounds can move', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop();
      const tag = 'fr' + Date.now().toString(36), pic = 'file:' + tag + 'p.jpg', near = (a, b) => Math.abs(a - b) < 1.5;
      T.put('inBgFiles', [await T.photo(tag + 'p')]);
      await T.until(() => BG.files.length === 1, 'the background picture');
      Object.assign(S, { clipSize: 50, clipPos: 'tl', clipRound: 80, clipBorder: 20, clipBorderCol: '#ff0000', clipShadow: 60, bg: 'file', bgFile: tag + 'p.jpg', bgMove: 'off', bgPulse: 0, fit: 'cover', showBar: false }); applySettings();
      await T.sleep(400);
      const fr = $('clipFrame'), gap = 0.03 * innerHeight, box = () => $('clips').getBoundingClientRect();
      T.assert(near(box().left, gap) && near(box().top, gap) && near(box().width, innerWidth / 2), 'the clips are not top left: ' + JSON.stringify(box()));
      T.assert(fr.style.display === 'block' && near(fr.getBoundingClientRect().left, gap) && near(fr.getBoundingClientRect().width, innerWidth / 2) && fr.style.boxShadow.includes('rgb(255, 0, 0)'), 'the frame: ' + fr.style.cssText);
      T.assert($('clips').style.clipPath.includes('round'), 'the corners are not rounded');
      // the frame goes round the picture, not the empty room beside a tall one, and a bar at the bottom is kept clear
      const tall = clipBoxAt(0, { videoWidth: 100, videoHeight: 200, __fit: 'contain' }, 1600, 900, 0);
      T.assert(near(tall.w, 225) && near(tall.h, 450) && near(tall.x, 27) && near(tall.y, 27), 'a tall picture: ' + JSON.stringify(tall));
      S.clipPos = 'bc';
      const low = clipBoxAt(0, { videoWidth: 160, videoHeight: 90 }, 1600, 900, 120);
      T.assert(low.y + low.h < 780 && low.y > 225, 'bottom position and the beat bar: ' + JSON.stringify(low));
      S.clipPos = 'tl'; S.clipSize = 100;
      const full = clipBoxAt(0, { videoWidth: 160, videoHeight: 90 }, 1600, 900, 0);
      T.assert(!full.r && !full.b && !full.a && !full.dx && !full.dy, 'a full-screen clip has a frame: ' + JSON.stringify(full));
      S.clipSize = 50; S.clipPos = 'c';
      // a song of its own, and two Clip size cues, set through the editor
      edToggle(true);
      const pick = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change')); };
      pick('edCsz', '80'); pick('edCpos', 'br');
      const is = (t, s, x, y) => { const q = clipStateAt(t); return Math.abs(q.s - s) < 0.01 && Math.abs(q.x - x) < 0.02 && Math.abs(q.y - y) < 0.02; };
      T.assert(M.clipSize === 80 && M.clipPos === 'br' && is(0, 0.8, 1, 1), "the song's own size: " + JSON.stringify(clipStateAt(0)));
      $('cueType').value = 'size'; cueAddAt(BT(8));
      pick('cueSz', '40'); pick('cueSzP', 'tr'); pick('cueSzB', '4');
      cueAddAt(BT(16)); pick('cueSz', 'song');
      T.assert(M.cues.length === 2 && M.cues[0].cs === 40 && M.cues[0].cp === 'tr' && M.cues[0].tb === 4 && M.cues[1].cs === undefined, 'the cue fields: ' + JSON.stringify(M.cues));
      const mid = clipStateAt(BT(10));
      T.assert(is(BT(8), 0.8, 1, 1) && mid.s < 0.75 && mid.s > 0.4 && is(BT(13), 0.4, 1, -1) && is(BT(24), 0.8, 1, 1), 'the change along the song: ' + JSON.stringify([clipStateAt(BT(8)), mid, clipStateAt(BT(13)), clipStateAt(BT(24))]));
      // a change that starts before the one before it has finished does not jump
      M.cues.splice(1, 0, { id: 'k', t: BT(9), type: 'size', cs: 100, tb: 4 });
      T.assert(Math.abs(clipStateAt(BT(9) - 0.001).s - clipStateAt(BT(9) + 0.001).s) < 0.02, 'the size jumps where changes overlap');
      M.cues.splice(1, 1);
      const kept = cleanSongMap(JSON.parse(JSON.stringify(M)));
      T.assert(kept.clipSize === 80 && kept.clipPos === 'br' && kept.cues[0].cs === 40 && kept.cues[0].cp === 'tr' && kept.cues[0].tb === 4 && kept.cues[1].type === 'size', 'importing loses the sizes: ' + JSON.stringify(kept.cues));
      edToggle(false);
      await act.redetect();
      T.assert(M.clipSize === 80 && M.clipPos === 'br' && M.cues.length === 2, 'Re-detect loses the sizes');
      edToggle(true);
      for (let i = 0; i < 12 && (M.cues || M.clipSize); i++) edUndo();
      T.assert(!M.cues && !M.clipSize && !M.clipPos, 'undo: ' + JSON.stringify([M.cues, M.clipSize, M.clipPos]));
      edToggle(false);
      // moving backgrounds: always covering the screen
      S.bgMove = 'strong';
      let lo = 9, hi = 0;
      for (let t = 0; t < 70; t += 0.31) { const m = bgMotion(pic, 0, t, false); T.assert(m.sc + 1e-9 >= 1 + 2 * Math.max(Math.abs(m.x), Math.abs(m.y)), 'the picture shows an edge at ' + t); lo = Math.min(lo, m.sc); hi = Math.max(hi, m.sc); }
      T.assert(hi - lo > 0.15, 'the picture does not move: ' + lo + ' to ' + hi);
      await T.sleep(300);
      T.assert(BG.L.some((l) => l.spec === pic && l.pic.style.transform.includes('scale(')), 'the picture on screen does not move');
      S.bgMove = 'off'; S.bgPulse = 100;
      const j = 4;
      T.assert(bgMotion(pic, 0, HT[j] + 0.001, true).sc > 1.015 && bgMotion(pic, 0, HT[j] + 0.001, false).sc === 1, 'the beat pulse');
      // a background file that could not be played is read again when it is loaded again
      T.put('inBgFiles', [new File(['x'], tag + 'r.mp4', { type: 'video/mp4' })]);
      const f = BG.files.find((x) => x.name === tag + 'r.mp4'); bgFailed(f);
      T.put('inBgFiles', [await T.clip(tag + 'r', 100, 2)]);
      T.assert(!f.bad && f.file.size > 100, 'the repaired file is still marked broken');
      for (const s of BG.srcs.slice()) await bgDrop(s);
      Object.assign(S, { clipSize: 100, clipPos: 'c', clipRound: 0, clipBorder: 0, clipShadow: 0, bg: 'black', bgFile: '', bgMove: 'off', bgPulse: 0, showBar: true }); applySettings();
    });
  }],

  ['export draws the framed, placed clips and their change of size', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop();
      const tag = 'fx' + Date.now().toString(36);
      T.put('inBgFiles', [await T.photo(tag + 'p')]);
      await T.until(() => BG.files.length === 1, 'the background picture');
      Object.assign(S, { clipSize: 50, clipPos: 'tl', clipRound: 80, clipBorder: 20, clipBorderCol: '#ff0000', clipShadow: 0, bg: 'file', bgFile: tag + 'p.jpg', bgDim: 0, bgMove: 'off', bgPulse: 0, fit: 'cover', showBar: false, npOn: false, fx: 'none', viz: 'off' }); applySettings();
      secEdit(() => { M.cues = [{ id: 's', t: 1, type: 'size', cs: 100, cp: 'c', tb: 2 }]; });
      show('expPanel');
      $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input'));
      $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input'));
      $('expFrom').value = 0; $('expTo').value = 3;
      await T.sleep(200);
      let blob = null;
      await expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
      T.assert(blob, 'no video was written: ' + $('expPhase').textContent);
      const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob);
      await T.until(() => v.readyState >= 2, 'the exported file to open');
      const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const frame = async (t, points) => {
        await new Promise((r) => { v.onseeked = r; v.currentTime = t; });
        await T.sleep(250);
        g.drawImage(v, 0, 0);
        return points.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]);
      };
      const like = (c, want) => c.every((x, i) => Math.abs(x - want[i]) < 55);
      const GREEN = [34, 170, 119], RED = [255, 0, 0], CLIPS = [[195, 61, 34], [34, 98, 195]], isClip = (c) => CLIPS.some((x) => like(c, x));
      let [corner, edge, inside, outside] = await frame(0.5, [[24, 24], [341, 27], [341, 201], [1000, 500]]);
      T.assert(like(corner, GREEN) && like(edge, RED) && isClip(inside) && like(outside, GREEN), 'framed, top left: ' + JSON.stringify([corner, edge, inside, outside]));
      [corner, inside] = await frame(1.5, [[30, 30], [900, 450]]);
      T.assert(like(corner, GREEN) && isClip(inside), 'half way to full screen: ' + JSON.stringify([corner, inside]));
      [corner, edge, outside] = await frame(2.6, [[24, 24], [341, 27], [1000, 500]]);
      T.assert(isClip(corner) && isClip(edge) && isClip(outside), 'full screen, no frame: ' + JSON.stringify([corner, edge, outside]));
      for (const s of BG.srcs.slice()) await bgDrop(s);
      Object.assign(S, { clipSize: 100, clipPos: 'c', clipRound: 0, clipBorder: 0, bg: 'black', bgFile: '', bgDim: 40, showBar: true, npOn: true }); applySettings();
    });
  }],

  ['remembered folders: every permission is asked for before any folder is read', async ({ page }) => {
    await page(async () => {
      const log = [], fake = (name) => ({ kind: 'directory', name, isSameEntry: async () => false, queryPermission: async () => 'prompt', requestPermission: async () => { log.push('ask ' + name); return 'granted'; }, entries: async function* () { log.push('read ' + name); } });
      const dirs = DB.dirs, get = DB.get, put = DB.put, srcs = BG.srcs.slice();
      DB.dirs = async () => [{ key: 'zz-lib', kind: 'directory', handle: fake('library') }];
      DB.get = async function (k) { return k === 'bg|src' ? [fake('backgrounds')] : get.call(DB, k); };
      BG.srcs = [];
      try { await restoreDirs(true); } finally { DB.dirs = dirs; DB.get = get; DB.put = put; BG.srcs = srcs; bgListChanged(); await renderDirs(); }
      T.assert(log.join() === 'ask library,ask backgrounds,read library,read backgrounds', 'the order: ' + log.join(', '));
    });
  }],

  ['backgrounds and framing: overlapping changes, broken or equally named files, animation and transitions', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop();
      const tag = 'fy' + Date.now().toString(36);
      // a second change that comes before the first has finished: the first is done by then
      secEdit(() => { M.cues = [{ id: 'a', t: 2, type: 'bg', bg: 'blur', kind: 'fade', tb: 8 }, { id: 'b', t: 3, type: 'bg', bg: 'black', kind: 'fade', tb: 2, hide: true }]; });
      const before = bgStateAt(2.999);
      T.assert(before.u > 0.99 && before.spec === 'blur', 'the change before is cut off part-way: ' + before.u);
      // two files with one name, and a picture that cannot be read
      const junk = (size, dir) => { const f = new File(['x'.repeat(size)], tag + '.jpg', { type: 'image/jpeg', lastModified: size }); Object.defineProperty(f, 'webkitRelativePath', { value: dir + '/' + f.name }); return f; };
      bgAdd([junk(10, 'night'), junk(20, 'day')], (BG.srcs[BG.srcs.push({ handle: null, name: 'two', status: 'loaded' }) - 1]));
      bgListChanged();
      T.assert(BG.files.map((f) => f.name).join() === [tag + '.jpg', 'night/' + tag + '.jpg'].join(), 'equally named files: ' + BG.files.map((f) => f.name));
      S.bg = 'file'; S.bgFile = tag + '.jpg'; applySettings();
      await T.until(() => BG.files[0].bad, 'the unreadable picture to be noticed', 4000);
      // the reset button leaves the chosen file alone
      T.assert(![...document.querySelectorAll('#setPanel .row')].some((r) => r.querySelector('#bgFile') && r.querySelector('.rst')), 'the File row has a reset button');
      // the one that went by its folder is still found when it is the only one loaded
      const night = BG.srcs.find((s) => s.name === 'two');
      BG.files = []; bgAdd([junk(10, 'night')], night);
      T.assert(BG.files[0].name === tag + '.jpg' && bgFileOf('file:night/' + tag + '.jpg') === BG.files[0], 'the choice is lost when the other file is gone');
      for (const s of BG.srcs.slice()) await bgDrop(s);
      // a dropdown in the editor lets go of the keyboard when the song is about to change
      edToggle(true); $('edCsz').focus(); edLeave();
      T.assert(document.activeElement !== $('edCsz'), 'the dropdown keeps the last song\'s value');
      edToggle(false);
      // an animated picture moves in the export
      const bytes = [71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 255, 0, 0, 0, 255, 0];
      for (const px of [68, 76]) bytes.push(33, 249, 4, 0, 50, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, px, 1, 0);
      bytes.push(59);
      const anim = await bgAnim(new File([new Uint8Array(bytes)], 'a.gif', { type: 'image/gif' }));
      T.assert(anim, 'the animation is not read');
      const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
      const red = async (t) => { g.drawImage(await anim.at(t), 0, 0); return g.getImageData(0, 0, 1, 1).data[0] > 200; };
      const seen = [await red(0.2), await red(0.7), await red(1.2)]; anim.close();
      T.assert(seen.join() === 'true,false,true', 'the frames of the animation: ' + seen);
      // the clip a transition leaves stays where it was, and a framed picture is cut to its box without rounded corners too
      Object.assign(S, { clipSize: 60, clipPos: 'cl', clipRound: 0, clipBorder: 10, bg: 'black', trans: 'fade' }); applySettings();
      secEdit(() => { delete M.cues; });
      await T.sleep(400);
      T.assert($('clips').style.clipPath.startsWith('inset('), 'a framed picture is not cut to its box');
      transStart(V.els[V.cur], A.now());
      const was = $('ghostBox').style.transform;
      S.clipPos = 'cr'; await T.sleep(100);
      T.assert(was && $('ghostBox').style.transform === was && $('clips').style.transform !== was, 'the outgoing clip moved with the new one: ' + was + ' / ' + $('ghostBox').style.transform);
      Object.assign(S, { clipSize: 100, clipPos: 'c', clipBorder: 0, bg: 'black', bgFile: '', trans: 'none' }); applySettings();
    });
  }],

  ['removing all clips or the playing song, and a folder with a part that cannot be read', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 4 });
      S.shuffle = false;   // in list order here
      const names = () => songs.map((s) => s.name), all = names();
      await playSong(1);
      await removeLib('song', [songs[1]]);
      T.assert(songs[pickNext()].name === all[2], 'the song after the removed one is not next: ' + songs[pickNext()].name);
      await removeLib('song', [songs[1]]);   // the one that was to follow goes too
      T.assert(songs[pickNext()].name === all[3], 'the next one did not move on: ' + songs[pickNext()].name);
      const clips = videos.map((v) => v.file);
      await removeLib('video', videos.slice());
      await T.sleep(500);
      T.assert(!V.els.some((el) => el.classList.contains('on')) && !V.vids.some((v) => v.getAttribute('src')) && !V.started, 'a removed clip is still on screen');
      T.put('inVidFiles', clips);
      await T.until(() => V.started && V.slot[V.cur].clip && V.els[V.cur].classList.contains('on'), 'new clips to start playing', 8000);
      const file = (name) => ({ kind: 'file', name, getFile: async () => new File(['x'], name) });
      const dir = (name, list, broken) => ({ kind: 'directory', name, async *entries() { if (broken) throw new Error('no access'); for (const h of list) yield [h.name, h]; } });
      const out = [];
      await scanDir(dir('top', [dir('locked', [], true), file('a.mp4'), dir('fine', [file('b.mp4')])]), 'top/', out, 0);
      T.assert(out.map((f) => f.webkitRelativePath).join() === 'top/a.mp4,top/fine/b.mp4' && out.unread.join() === 'top/locked', 'one unreadable folder: ' + out.length + ' ' + out.unread);
      let failed = false; try { await scanDir(dir('top', [], true), 'top/', [], 0); } catch (e) { failed = true; }
      T.assert(failed, 'an unreadable top folder is not reported any more');
    });
  }],

  ['settings: the search finds group headings, typed values are kept, color boxes let go of the keyboard', async ({ page, key, type }) => {
    await page(async () => {
      await T.start(); T.stop(); show('setPanel');
      const heads = [...document.querySelectorAll('#setPanel h3[data-g]')];
      for (const h of heads) {
        $('setQ').value = h.textContent.trim(); setFind();
        T.assert(![...h.nextElementSibling.querySelectorAll('.row')].some((r) => r.classList.contains('sx')), 'the search does not find the group "' + h.textContent + '"');
      }
      $('setQ').value = ''; setFind();
    });
    const typed = async (k, v) => {
      await page((k) => { const el = document.querySelector('#setPanel [data-k="' + k + '"]'); setTab(el.closest('.spane').dataset.spane); el.closest('.spane').querySelectorAll('h3[data-g].shut').forEach((h) => h.click()); el.parentNode.querySelector('output').click(); }, k);
      await type(v); await key('Enter');
      return page((k) => { const el = document.querySelector('#setPanel [data-k="' + k + '"]'); return [S[k], el.getAttribute('step'), el.min, el.max]; }, k);
    };
    const check = (got, want, what) => page((g, w, m) => T.assert(JSON.stringify(g) === JSON.stringify(w), m + ': ' + JSON.stringify(g)), got, want, what);
    await check(await typed('clipSize', '47'), [47, '5', '30', '100'], 'typed clip size');
    await check(await typed('warpMax', '3.33'), [3.33, '0.05', '1', '12'], 'typed fastest speed');
    await check((await typed('clipRound', '12.6'))[0], 13, 'a whole number setting');
    await page(async () => { Object.assign(S, { clipSize: 100, clipRound: 0, warpMax: DEF.warpMax }); applySettings(); setTab('video'); const c = document.querySelector('#setPanel [data-k="clipBorderCol"]'); c.focus(); c.dispatchEvent(new Event('change', { bubbles: true })); T.assert(document.activeElement !== c, 'the color box keeps the keyboard'); c.focus(); });
    await key(' ');
    await page(async () => { await T.sleep(300); T.assert(A.playing, 'Space does nothing while a color box has focus'); T.stop(); $('setPanel').classList.add('hidden'); });
  }],

  ['editor: Undo steps, deleted hits, shaky clicks, groups of cues and message text', async ({ page, key, type, drag }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true); await T.sleep(400);
      // every change after an Undo, or after another change, is a step of its own
      ED.undo = []; ED.rec = true; A.resume(); A.seek(2); await T.sleep(100); edTap(); edUndo(); A.seek(4); await T.sleep(100); edTap(); A.pause(); ED.rec = false;
      T.assert(ED.undo.length === 1, 'tapping after Undo has no Undo step: ' + ED.undo.length);
      ED.undo = []; act.shift(0.01); act.rotate(); act.shift(0.01);
      T.assert(ED.undo.length === 3, 'a nudge after another change has no step of its own: ' + ED.undo.length);
      edit(() => { M.edits.add = []; });
      // a deleted hit stays deleted
      const gone = () => { const d = M.edits.del; M.edits.del = []; genHits(); const all = HT.length; M.edits.del = d; genHits(); return all - HT.length; };
      edit(() => removeHitIdx(8));
      for (const [what, fn] of [['nudging', () => act.shift(0.013)], ['a BPM step', () => act.bpm(0.5)], ['a typed BPM', () => act.setBpm(123)], ['a new first beat', () => act.setOffset(B[0] + 0.07)], ['a steady grid', () => act.steady()], ['half and double', () => { act.half(); act.double(); }]]) {
        fn(); T.assert(gone() === 1, 'the deleted hit comes back after ' + what + ': ' + gone());
      }
      act.setBpm(120); edit(() => { M.edits.del = []; removeHitIdx(HT.length - 2); });   // one near the end: a slower grid pushes it past the song
      act.bpm(-10); act.bpm(10);
      T.assert(gone() === 1, 'a deleted hit near the end comes back after slowing and speeding the grid: ' + gone());
      edit(() => { M.edits.del = []; M.beats = M.beats.map((v, i) => (i === 3 ? v + 0.11 : v)); M.grid = false; });   // an uneven grid
      edit(() => removeHitIdx(8)); act.half(); act.double();
      T.assert(gone() === 1, 'a deleted hit comes back after half and double on an uneven grid: ' + gone());
      edit(() => { M.edits.del = []; });
      act.setBpm(120); ED.snap = 1; ED.follow = false; ED.pps = 60; ED.t0 = 0;
      secEdit(() => { M.cues = [{ id: 'a', t: 0, type: 'cut' }, { id: 'b', t: BT(3) + 0.07, type: 'cut' }, { id: 'c', t: BT(6), type: 'cut' }]; });
      document.querySelector('#edTabs [data-tab="cue"]').click(); await T.sleep(300);
    });
    // where to click: a cue, and a beat
    const spot = (what) => page((what) => {
      const r = edc.getBoundingClientRect(), x = what === 'cue' ? xOf(cueById('b').t) : xOf(B[6]);
      for (let y = 0; y < r.height; y++) if (what === 'cue' ? laneAt(y) === 'cue' && (cueNear(x, y) || {}).id === 'b' : laneAt(y) === 'beat') return [r.left + x, r.top + y + 2];
      throw new Error('no place to click for ' + what);
    }, what);
    let p = await spot('cue');
    const cue0 = await page(() => [cueById('b').t, ED.undo.length]);
    await drag(p[0], p[1], [1, 2]);
    await page((was) => T.assert(cueById('b').t === was[0] && ED.undo.length === was[1], 'a shaky click moved the cue'), cue0);
    p = await spot('cue'); await drag(p[0], p[1], [40]);
    await page((was) => T.assert(cueById('b').t > was[0] + 0.3 && ED.undo.length === was[1] + 1, 'a drag does not move the cue'), cue0);
    p = await spot('beat');
    const beat0 = await page(() => [B[6], ED.undo.length]);
    await drag(p[0], p[1], [2]);
    await page((was) => T.assert(B[6] === was[0] && ED.undo.length === was[1], 'a shaky click moved a beat'), beat0);
    await page(async () => {
      // a group stops at the start of the song; from between two grid lines the next one is reached
      const at = () => M.cues.map((c) => +beatPosOf(c.t).toFixed(2)).join();
      function beatPosOf(t) { return cdBeatFns().idxAt(t); }
      secEdit(() => { M.cues = [{ id: 'a', t: 0, type: 'cut' }, { id: 'b', t: BT(3), type: 'cut' }, { id: 'c', t: BT(5), type: 'cut' }]; });
      ED.cue = 'b'; ED.sel = new Set(['a', 'b', 'c']); cueSync();
      const before = at(), n = ED.undo.length;
      $('cueNL').click(); $('cueNL').click();
      T.assert(at() === before && ED.undo.length === n, 'the group squashed at the start: ' + before + ' / ' + at());
      secEdit(() => { M.cues = [{ id: 'b', t: BT(2.4), type: 'cut' }]; }); ED.cue = 'b'; ED.sel = new Set(['b']); cueSync();
      $('cueNL').click(); const left = at(); secEdit(() => { cueById('b').t = BT(2.4); }); $('cueNR').click();
      T.assert(+left === 2 && +at() === 3, 'from between two lines: ' + left + ' and ' + at());
      // a message shows in the list as it is typed
      secEdit(() => { M.cues = [{ id: 'm', t: BT(4), type: 'text', text: '', dur: 2 }]; }); ED.cue = 'm'; ED.sel = new Set(['m']); document.querySelector('#edTabs [data-tab="cue"]').click(); cueSync(); await T.sleep(100); $('cueText').focus();
      T.assert(document.activeElement === $('cueText'), 'the text box cannot be focused: shown ' + !!$('cueText').offsetParent + ', tab ' + document.querySelector('#edTabs button.on').dataset.tab + ', editor ' + ED.open + ', value "' + $('cueText').value + '"');
    });
    await type('hello there');
    await page(() => { T.assert($('cueList').textContent.includes('hello there'), 'the cue list keeps the old text: "' + $('cueList').textContent + '" / cue "' + M.cues[0].text + '" / typing in ' + (document.activeElement.id || document.activeElement.tagName)); $('cueText').blur(); });
    // the clip editor: a shaky click leaves the mark, and holding M adds one mark only
    await page(async () => {
      edToggle(false); veOpen(videos.findIndex((v) => !v.photo));
      await T.until(() => $('veV').readyState >= 2, 'the clip to open in the editor'); await T.sleep(300);
      veEdit(() => { VE.map.beats = [1]; VE.sel = -1; });
    });
    p = await page(() => { const r = vec.getBoundingClientRect(); for (let y = 0; y < r.height; y++) if (vlaneAt(y) === 'marks') return [r.left + vxOf(1), r.top + y + 6]; });
    await drag(p[0], p[1], [1, 3]);
    await page(async () => { T.assert(VE.map.beats.join() === '1', 'a shaky click moved the mark: ' + VE.map.beats); $('veV').currentTime = 0.4; await T.sleep(200); });
    await key('m');
    await page(async () => { $('veV').currentTime = 1.6; await T.sleep(200); });
    await key('m', { repeat: true });
    await page(() => { T.assert(VE.map.beats.length === 2, 'holding M keeps adding marks: ' + VE.map.beats); veClose(); });
  }],

  ['editor preview: the layers in the screen\'s order, zoom punch and transitions', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); edToggle(true); await T.sleep(400);
      Object.assign(S, { bg: 'black', clipSize: 50, fx: 'none', trans: 'fade', transMs: 600 }); applySettings();
      const pixel = (x, y) => { ED.prevT = 0; edPreview(A.now()); const c = $('edPrev'); return [...c.getContext('2d').getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data.slice(0, 3)]; };
      A.seek(4); await T.sleep(500);
      const t = A.now(), cue = async (list) => { secEdit(() => { M.cues = list; }); await T.sleep(300); };
      await cue([]);
      T.assert(Math.max(...pixel(0.15, 0.5)) < 30 && Math.max(...pixel(0.5, 0.5)) > 60, 'the half-size clip in the preview: ' + pixel(0.15, 0.5) + ' / ' + pixel(0.5, 0.5));
      await cue([{ id: 'p', t: t - 0.01, type: 'punch', dur: 8, amt: 0.8 }]);
      T.assert(Math.max(...pixel(0.15, 0.5)) > 60, 'no zoom punch in the preview');
      await cue([{ id: 'k', t: t - 0.5, type: 'black', dur: 8 }, { id: 'f', t: t - 0.01, type: 'flash', dur: 8, color: '#ffffff' }]);
      T.assert(Math.min(...pixel(0.5, 0.5)) > 90, 'the flash is under the black in the preview: ' + pixel(0.5, 0.5));
      await cue([]);
      transStart(V.els[V.cur], A.now());
      TRANS.anim.pause(); TRANS.anim.currentTime = 1;
      const g = $('ghost').getContext('2d'); g.fillStyle = '#00ff00'; g.fillRect(0, 0, $('ghost').width, $('ghost').height); $('ghost').style.filter = ''; TRANS.now.filter = '';
      const mid = pixel(0.5, 0.5);
      T.assert(mid[1] > 200 && mid[0] < 60, 'no transition in the preview: ' + mid);
      TRANS.anim.cancel(); TRANS.anim = null; $('ghost').style.display = 'none';
      Object.assign(S, { clipSize: 100, trans: 'none' }); applySettings(); edToggle(false);
    });
  }],

  ['files the browser cannot use are named', async ({ page }) => {
    await page(async () => {
      T.put('inVidFiles', [new File(['x'], 'IMG_1.HEIC')]);
      await T.sleep(300);
      T.assert(/\.heic/.test($('msg').textContent), 'no message about the HEIC file');
    });
  }],
];
CHECKS.push(...require(path.join(__dirname, 'fixes.js')));
CHECKS.push(...require(path.join(__dirname, 'checkup.js')));
CHECKS.push(...require(path.join(__dirname, 'match.js')));
CHECKS.push(...require(path.join(__dirname, 'order.js')));
CHECKS.push(...require(path.join(__dirname, 'timing.js')));
if (process.env.ONLY) CHECKS.splice(0, CHECKS.length, ...CHECKS.filter(([name]) => new RegExp(process.env.ONLY, 'i').test(name)));   // ONLY=warp runs the checks whose name matches

/* ---------------------------------------------------------------- driving the browser */
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url), waiting = new Map(), listeners = [];
    let id = 0;
    ws.onerror = () => reject(new Error('could not connect to the browser'));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result); } else if (m.method) listeners.forEach((f) => f(m));
    };
    const closed = new Promise((res) => { ws.onclose = () => { waiting.forEach((w) => w.reject(new Error('the browser closed'))); waiting.clear(); res(); }; });
    ws.onopen = () => resolve({
      closed,
      on: (f) => listeners.push(f),
      send: (method, params, sessionId) => new Promise((res, rej) => { waiting.set(++id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method, params: params || {}, sessionId })); }),
    });
  });
}

function startBrowser() {
  const exe = BROWSERS.find((p) => p && fs.existsSync(p));
  if (!exe) throw new Error('Chrome or Edge was not found. Set the CHROME environment variable to the browser\'s program file.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'beatviewer-test-'));
  const flags = ['--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=1280,800'];
  if (!show) flags.push('--headless=new');
  const child = spawn(exe, [...flags, 'about:blank'], { stdio: 'ignore' });
  // The browser writes where it listens into its profile. (Edge's first process exits at once and hands over
  // to another one, so the end of the process started here says nothing unless it reports an error.)
  const url = new Promise((resolve, reject) => {
    const portFile = path.join(profile, 'DevToolsActivePort'), began = Date.now();
    const look = () => {
      let lines = [];
      try { lines = fs.readFileSync(portFile, 'utf8').split('\n'); } catch (e) {}
      if (lines.length >= 2 && lines[1]) resolve('ws://127.0.0.1:' + lines[0] + lines[1]);
      else if (child.exitCode) reject(new Error('the browser stopped with code ' + child.exitCode));
      else if (Date.now() - began > 20000) reject(new Error('the browser did not start'));
      else setTimeout(look, 100);
    };
    child.on('error', reject);
    look();
  });
  return { child, profile, url, name: path.basename(exe) };
}

const within = (promise, ms, what) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(what + ' took more than ' + ms / 1000 + ' s')), ms);
  promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

async function main() {
  if (typeof WebSocket === 'undefined') throw new Error('Node 22 or newer is needed (this is ' + process.version + ').');
  if (!fs.existsSync(app)) throw new Error('No such file: ' + app + ' (run node build.js first)');
  const src = path.join(root, 'src');
  if (app === path.join(root, 'viewer.html') && fs.readdirSync(src, { recursive: true }).some((f) => /\.(js|css|html)$/.test(f) && fs.statSync(path.join(src, f)).mtimeMs > fs.statSync(app).mtimeMs)) {
    console.log('Note: src/ has changes newer than viewer.html. Run node build.js to test them.\n');
  }
  const browser = startBrowser();
  let cdp = null, failed = 0;
  try {
    cdp = await connect(await browser.url);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => cdp.send(method, params, sessionId);
    let errors = [], loaded = null;
    cdp.on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text); }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
      if (m.method === 'Page.loadEventFired' && loaded) loaded();
    });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });   // (a small window would hide the editor's tools)
    // no first-run tours, and "are you sure?" questions are answered yes
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('beatviewer.tour.main', '1'); localStorage.setItem('beatviewer.tour.editor', '1'); } catch (e) {} window.confirm = () => true;" });

    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) { const x = r.exceptionDetails.exception; throw new Error(((x && x.description) || r.exceptionDetails.text).split('\n')[0].replace(/^Error: /, '')); }
      return r.result.value;
    };
    const tools = {
      page: (fn, ...a) => evaluate('(' + fn + ')(...' + JSON.stringify(a) + ')'),
      key: async (k, mod) => {
        const named = { ArrowLeft: [k, 37], ArrowUp: [k, 38], ArrowRight: [k, 39], ArrowDown: [k, 40], ',': ['Comma', 188], '.': ['Period', 190], '[': ['BracketLeft', 219], ']': ['BracketRight', 221], ' ': ['Space', 32], Enter: ['Enter', 13] };
        const [code, vk] = named[k] || ['Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0)];
        const shown = mod && mod.shift ? { ',': '<', '.': '>' }[k] || k : k;   // what the key types with Shift held
        const ev = { key: shown, code, windowsVirtualKeyCode: vk, modifiers: (mod && mod.alt ? 1 : 0) + (mod && mod.ctrl ? 2 : 0) + (mod && mod.shift ? 8 : 0) };
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev, autoRepeat: !!(mod && mod.repeat) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
      },
      drag: async (x, y, moves, mod) => {   // press at x, y, move to each x offset in turn, let go (mod: { shift, right })
        const button = mod && mod.right ? 'right' : 'left', held = button === 'right' ? 2 : 1;
        const at = (type, dx, buttons) => send('Input.dispatchMouseEvent', { type, x: x + dx, y, button, buttons, clickCount: 1, modifiers: mod && mod.shift ? 8 : 0 });
        await at('mousePressed', 0, held); for (const dx of moves) await at('mouseMoved', dx, held); await at('mouseReleased', moves.length ? moves[moves.length - 1] : 0, 0);
      },
      type: (text) => send('Input.insertText', { text }),
      send,   // any other command of the browser (Chrome DevTools Protocol)
      reload: () => open(),   // the app loaded again, with what it has stored
    };
    const open = async () => {
      const ready = new Promise((res) => { loaded = res; });
      await send('Page.navigate', { url: pathToFileURL(app).href });
      await within(ready, 20000, 'loading the app');
      loaded = null;
      await evaluate(helpers);
    };

    console.log('Testing ' + path.relative(process.cwd(), app) + ' in ' + browser.name + '\n');
    const began = Date.now();
    for (const [name, check] of CHECKS) {
      let problem = null;
      try {
        try { await evaluate('localStorage.clear()'); } catch (e) {}   // (fails on the empty first page: nothing to clear there)
        errors = [];
        await within(open().then(() => check(tools)), 60000, 'the check');
      } catch (e) { problem = e.message; }
      if (!problem && errors.length) problem = 'the app reported an error: ' + errors[0].split('\n').slice(0, 2).join(' ');
      if (problem) failed++;
      console.log((problem ? '  FAIL  ' : '  ok    ') + name + (problem ? '\n          ' + problem : ''));
    }
    console.log('\n' + (CHECKS.length - failed) + ' of ' + CHECKS.length + ' passed in ' + Math.round((Date.now() - began) / 1000) + ' s');
  } finally {
    if (cdp) { cdp.send('Browser.close').catch(() => {}); await within(cdp.closed, 10000, 'closing the browser').catch(() => {}); } else browser.child.kill();
    for (let i = 0; ; i++) {   // the browser holds its files a moment longer than its connection
      try { fs.rmSync(browser.profile, { recursive: true, force: true }); break; } catch (e) { if (i === 60) { console.log('(the temporary profile could not be removed: ' + browser.profile + ')'); break; } }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => { console.error('The test could not run: ' + e.message); process.exit(1); });
