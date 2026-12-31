// Songs with a fixed clip order: playback, jumps and exports follow one plan, and the list survives edits and changes to the library
const setup = () => {
  const O = window.O = {
    async load({ clips = 4, songs: count = 1, photo = false, marked = 0, tone = 0, set = {} } = {}) {
      const tag = O.tag = 'o' + Date.now().toString(36);
      T.put('inSongFiles', Array.from({ length: count }, (_, i) => T.song(tag + '-song' + (i + 1), 20 + i)));
      const list = await Promise.all(Array.from({ length: clips }, (_, i) => T.clip(tag + '-' + i, i * 57, 6, undefined, tone))); if (photo) list.push(await T.photo(tag + '-p'));
      O.files = list; T.put('inVidFiles', list); await T.until(() => songs.length === count && videos.length === list.length && videos.every((v) => v.mapDone), 'the files in the library');
      for (let i = 0; i < marked; i++) { const v = O.clip(i); setVideoMap(v, { v: 1, type: 'video', name: v.name, beats: Array.from({ length: 11 }, (_, k) => 0.3 + k * 0.53), land: 'grid' }); v.mapEdited = true; }
      Object.assign(S, { cutN: 2, trans: 'random', transMs: 200, randomStart: true, fx: 'none', npOn: false }, set); applySettings();
      await playSong(0); await T.until(() => M && A.playing && V.started && V.slot[V.cur].ready, 'the song to play'); T.stop(); O.grid();
    },
    grid() { M.beats = Array.from({ length: 40 }, (_, i) => i * 0.5); Object.assign(M, { bpm: 120, bar: 4, down: 0, grid: true, cues: [] }); mapChanged(); },
    clip: (i) => videos.find((v) => v.file.name === O.files[i].name),
    async fix() { T.assert(await ordMake() && ordOn(), 'no list was made'); },
    plan: (seed = 1) => expBuild(0, Infinity, seed).segs,
    sig: (from = 0, to = 99) => JSON.stringify(O.plan().filter((s) => s.t0 >= from - 0.01 && s.t0 < to).map((s) => [+s.t0.toFixed(3), s.clip.file.name, +s.start.toFixed(4), s.tr])),
    names: () => O.plan().map((s) => s.clip.file.name),
    near: async (t) => { for (const z = performance.now(); A.now() < t;) { T.assert(performance.now() - z < 15000, 'the song did not get to ' + t); await new Promise(requestAnimationFrame); } },
    at: (t) => { const G = O.plan(); return G.filter((s) => s.t0 <= t + 0.001).pop(); },
    right(why, tol = 0.13) {   // what is on screen now, against the plan
      const t = A.now(), s = V.slot[V.cur], g = O.at(t), el = V.els[V.cur]; T.assert(s.clip === g.clip, why + ': at ' + t.toFixed(2) + ' s ' + s.clip.name + ' is on screen, not ' + g.clip.name);
      const want = ordPos(g, t); let off = Math.abs(el.currentTime - want); if (g.loop && !g.plan && g.dur) off = Math.min(off, Math.abs(g.dur - off));
      T.assert(off < tol, why + ': at ' + t.toFixed(2) + ' s its clip is at ' + el.currentTime.toFixed(2) + ', not ' + want.toFixed(2)); return off;
    },
    async go(from) { A.seek(from + A.lat()); if (!A.playing) togglePlay(); else V.reset(); },
    async watch(from, to, why) {   // play a stretch: every cut on time, with the planned clip and transition, and in the right place between the cuts
      const start = window.transStart, kinds = []; window.transStart = (el, T0, seg) => { TRANS.now = null; start(el, T0, seg); kinds.push([+T0.toFixed(3), TRANS.now ? TRANS.now.kind : null]); };
      const n = V.log.length, last = V.log.at(-1); await O.go(from); await O.near(from + 0.6); let checks = 0; const P = O.plan();
      try { while (A.now() < to) { const t = A.now(), g = P.filter((x) => x.t0 <= t + 0.001).pop(), z = P[g.i + 1]; if (t - g.t0 > 0.15 && (!z || z.t0 - t > 0.1)) { O.right(why); checks++; } await T.sleep(60); } } finally { window.transStart = start; }
      const log = V.log.slice(V.log.lastIndexOf(last) + 1).filter((x) => x.beat > from + 0.6 && x.beat < to - 0.1), want = O.plan().filter((s) => s.t0 > from + 0.6 && s.t0 < to - 0.1);
      T.assert(log.length === want.length && want.every((s, i) => log[i].clip === s.clip.name && Math.abs(log[i].beat - s.t0) < 0.001 && Math.abs(log[i].at - s.t0) < 0.08), why + ': the cuts were ' + JSON.stringify(log.map((x) => [x.at, x.clip])) + ', planned ' + JSON.stringify(want.map((s) => [s.t0, s.clip.name])));
      const kw = want.map((s) => s.tr), kg = want.map((s) => (kinds.find((k) => Math.abs(k[0] - s.t0) < 0.002) || [])[1]); T.assert(JSON.stringify(kw) === JSON.stringify(kg), why + ': transitions ' + kg + ', planned ' + kw);
      T.assert(checks > 3, 'nothing was looked at'); return want.length;
    },
  };
};
module.exports = [
  ['fixed clip order: plays what was planned, twice the same, and exports it', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ photo: true, marked: 1 }); await O.fix(); const a = O.sig();
      T.assert(a === JSON.stringify(expBuild(0, Infinity, 987).segs.map((s) => [+s.t0.toFixed(3), s.clip.file.name, +s.start.toFixed(4), s.tr])), 'the number in the Export panel still counts');
      const G = O.plan(); T.assert(new Set(O.names()).size === 5 && G.every((s, i) => !i || s.clip !== G[i - 1].clip) && new Set(G.map((s) => s.start.toFixed(2))).size > 5, 'a poor choice: ' + a);
      await O.watch(0, 7.4, 'the first time'); T.stop(); await O.watch(0, 3.4, 'the second time'); T.stop(); T.assert(O.sig() === a, 'playing changed the plan');
      // a real export
      show('expPanel'); await expRefresh(); T.assert($('expSeed').disabled && $('expSeedN').textContent.includes('fixed'), 'the Export panel does not say so');
      const enc = window.expEncode; let segs = null; const chk = window.expPlanChecked; window.expPlanChecked = async (...x) => { const p = await chk(...x); segs = p.segs; return p; };
      try { $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input')); $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input')); $('expFrom').value = 5; $('expTo').value = 5.5; const r = await expStart({ noPicker: true, sink: async () => 'ok' }); T.assert(r, 'no video: ' + $('expPhase').textContent); } finally { window.expPlanChecked = chk; }
      T.assert(JSON.parse(a).slice(0, segs.length).every((x, i) => x[1] === segs[i].clip.file.name && Math.abs(x[2] - segs[i].start) < 0.001 && x[3] === (segs[i].tr || null)) && segs.length > 4, 'the exported video has other clips');
    });
  }],

  ['fixed clip order: jumping, looping, pausing, and a song that follows another', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ photo: true, marked: 1, songs: 2, set: { cutN: 4 } }); await O.fix(); O.grid();
      for (const t of [9.3, 2.6, 14.4, 2.9, 7.1]) { await O.go(t); await O.near(t + 0.7); O.right('after jumping to ' + t); T.assert(V.nextCutTime != null && Math.abs(V.nextCutTime - O.plan()[ordIdx(A.now()) + 1].t0) < 0.001, 'the next cut after jumping to ' + t); }
      await O.go(4.3); await O.near(4.9); T.stop(); await T.sleep(300); togglePlay(); await O.near(5.5); O.right('after a pause');
      A.seek(5.0 + A.lat()); V.reset(); await O.near(5.35); O.right('a small jump in the same clip');
      T.stop(); edToggle(true); loopSet(8.5, 9.7, true); T.assert(A.loop, 'no loop'); await O.go(8.6); await O.near(9.5); O.right('in the loop'); await T.until(() => A.now() < 9, 'the loop to go round'); await O.near(9.2); O.right('the second time round'); $('edLoopX').click(); T.stop(); edToggle(false);
      V.skip(); togglePlay(); const nc = V.nextCutTime; V.skip(); T.assert(V.nextCutTime === nc && $('msg').textContent.includes('fixed clip order'), 'Next clip moves a cut'); T.stop();
      // another song, and back
      await playSong(1); await T.sleep(700); T.assert(!ordOn(), 'the other song has an order too'); await playSong(0); T.assert(V.slot[V.cur].clip === O.plan()[0].clip, 'the song does not open with its own clip'); await O.near(0.5); O.right('the opening');
      T.stop();
      // into the middle of a freeze: the still is of the planned clip. And a crossfade into the song
      M.cues = [{ id: 'z', t: 8.5, type: 'freeze', db: 3 }]; mapChanged(); await O.go(3); await O.near(3.6); const cp = window.holdCopy; let of = null; window.holdCopy = (c, el) => { of = V.slot[V.els.indexOf(el)].clip; cp(c, el); }; await O.go(9.0); await O.near(9.6); window.holdCopy = cp; T.assert(HOLD.on && of === O.at(9).clip, 'the still of a freeze is of ' + (of && of.name) + ', not of ' + O.at(9).clip.name); T.stop(); M.cues = []; mapChanged();
      flushSave(); await T.sleep(200); await playSong(1); await T.sleep(500); PRE = { song: songs[0], ready: true, buf: null, m: null }; { const z = songs[0]; PRE.buf = await A.ctx.decodeAudioData(await z.file.arrayBuffer()); PRE.m = await songMap(z, PRE.buf, () => {}); } T.assert(PRE.m.order, 'the order is not in the saved map');
      await playSong(0, false, { cross: 1 }); await T.until(() => ordOn() && A.now() > 0.7, 'the crossfade'); O.right('after a crossfade'); T.stop();
    });
  }],

  ['fixed clip order: a clip that is not ready in time does not move the others', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({}); await O.fix(); const G = O.plan(), a = O.sig(), prep = V.prepare; let hold = 0;
      const late = async (seg, ms) => { hold = 0; V.prepare = function (i, d) { prep.call(this, i, d); const s = this.slot[i]; if (s.seg && Math.abs(s.seg.t0 - seg.t0) < 0.01 && !s.lag) { hold++; s.lag = 1; let v = false; const from = performance.now(); Object.defineProperty(s, 'ready', { configurable: true, get: () => v && A.now() > seg.t0 + ms / 1000, set: (x) => { v = x; } }); } else if (s.lag && !(s.seg && Math.abs(s.seg.t0 - seg.t0) < 0.01)) { const r = s.ready; delete s.ready; Object.defineProperty(s, 'ready', { configurable: true, writable: true, enumerable: true, value: false }); s.lag = 0; prep.call(this, i, d); } }; };
      const q = G.find((s) => s.t0 > 3.4); await late(q, 350); await O.go(2.2); await O.near(q.t0 + 0.2); T.assert(V.slot[V.cur].clip === G[q.i - 1].clip, 'it was not held back'); await O.near(q.t0 + 0.47); T.assert(V.slot[V.cur].clip === q.clip, 'the late clip did not come on as soon as it was ready'); await O.near(q.t0 + 0.75); O.right('the late clip'); T.assert(hold > 0, 'nothing was held back');
      await O.near(G[q.i + 1].t0 + 0.2); O.right('the clip after it'); T.assert(Math.abs(V.log.at(-1).at - G[q.i + 1].t0) < 0.08, 'the next cut is late too'); T.stop();
      await late(q, 1300); await O.go(2.2); await O.near(G[q.i + 1].t0 + 0.8); O.right('after a clip that came too late altogether', 0.2); await O.near(G[q.i + 2].t0 + 0.2); O.right('and the one after that'); T.stop(); V.prepare = prep; T.assert(O.sig() === a, 'the plan changed');
    });
  }],

  ['fixed clip order: kept over a reload, with clips added, removed, unplayable and back', async ({ page, reload }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 5 }); edToggle(true); edTab('clips'); T.assert(!$('edOrd').checked && !$('edOrd').disabled, 'the switch'); $('edOrd').click(); await T.until(() => ordOn(), 'the order'); const a = O.sig();
      const extra = [await T.clip(O.tag + '-x', 300), await T.clip(O.tag + '-y', 320)]; T.put('inVidFiles', extra); await T.until(() => videos.length === 7 && videos.every((v) => v.mapDone), 'more clips'); T.assert(O.sig() === a, 'added clips change the order');
      const gone = O.clip(2), was = JSON.parse(a), list = JSON.stringify(M.order.list); await removeLib('video', [gone]); const b = JSON.parse(O.sig());
      T.assert(b.length === was.length && b.every((x, i) => (was[i][1] === gone.file.name ? x[1] !== gone.file.name : JSON.stringify(x) === JSON.stringify(was[i]))), 'a removed clip changes other cuts'); T.assert(b.every((x, i) => !i || x[1] !== b[i - 1][1]), 'a stand-in twice in a row');
      await T.sleep(300); T.assert($('edOrdN').textContent.includes('stand-in'), 'nothing says that a clip is missing: ' + $('edOrdN').textContent); secEdit(() => { M.cues.push({ id: 't', t: 3, type: 'text', text: 'x', db: 1 }); });
      T.assert(JSON.stringify(M.order.list) === list, 'a stand-in was saved'); O.clip(4).bad = true; ordStale(); T.assert(!O.names().includes(O.files[4].name), 'an unplayable clip is planned'); O.clip(4).bad = false; ordStale();
      { const keep = M.order; S.cutN = 1; applySettings(); ordSave(); const n1 = O.names(), q = O.plan().filter((s) => s.e.state !== 'missing').map((s) => s.i); act.shift(0.03); act.shift(0.03); T.put('inVidFiles', [await T.clip(O.tag + '-z', 340)]); await T.until(() => videos.length === 7 && videos.every((v) => v.mapDone), 'one more clip'); const n2 = O.names(); T.assert(q.length > 25 && q.every((i) => n1[i] === n2[i]), 'new cuts are not kept while a clip is missing'); act.shift(-0.03); act.shift(-0.03); await removeLib('video', [videos.find((v) => v.file.name.includes('-z'))]); S.cutN = 2; applySettings(); M.order = keep; mapChanged(); }
      T.put('inVidFiles', [O.files[2]]); await T.until(() => videos.length === 7 && videos.every((v) => v.mapDone), 'the clip to come back'); T.assert(O.sig() === a, 'the clip does not get its cuts back');
      { const v = O.clip(3), f = v.file, m = EXP.meta.get(v); v.file = new File([f, 'more'], f.name, { type: f.type }); EXP.meta.delete(v); ordStale(); T.assert(O.sig() === a, 'a file that was changed on the disk loses its place'); v.file = f; EXP.meta.set(v, m); ordStale(); }
      // off and on: other clips; undo brings the first ones back
      const l0 = JSON.stringify(M.order); $('edOrd').click(); T.assert(!ordOn() && !$('edOrd').checked, 'off'); $('edOrd').click(); await T.until(() => ordOn(), 'a new order'); T.assert(O.sig() !== a, 'the same again'); edUndo(); edUndo(); T.assert(JSON.stringify(M.order) === l0 && O.sig() === a, 'undo'); edToggle(false); localStorage.removeItem('beatviewer.edtab');
      M.cues = []; mapChanged(); flushSave(); await T.sleep(500); sessionStorage.setItem('ordsig', JSON.stringify([O.sig(), O.tag]));
    });
    await reload(); await page(setup);
    await page(async () => {
      const [a, tag] = JSON.parse(sessionStorage.getItem('ordsig')); if (!songs.length) T.put('inSongFiles', [T.song(tag + '-song1', 20)]); if (!videos.length) T.put('inVidFiles', await Promise.all([0, 1, 2, 3, 4].map((i) => T.clip(tag + '-' + i, i * 57))));
      await T.until(() => songs.length && videos.length >= 5 && videos.every((v) => v.mapDone), 'the library'); Object.assign(S, { cutN: 2, trans: 'random', randomStart: true }); applySettings(); await playSong(0); await T.until(() => M && A.playing, 'the song'); T.stop();
      T.assert(ordOn() && O.sig() === a, 'after a reload: ' + O.sig() + ' / ' + a);
    });
  }],

  ['fixed clip order: edits keep the clips at their cuts', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 6 }); await O.fix(); const names = () => O.names().join(), a = names(), s0 = O.sig(), rs = () => M.order.list.map((e) => e.r).join(), r0 = rs();
      const same = (what) => { T.assert(names() === a && rs() === r0, what + ': ' + names() + ' / ' + a); };
      for (let i = 0; i < 8; i++) act.shift(0.03); same('nudged by 0.24 s'); T.assert(Math.abs(O.plan()[3].t0 - JSON.parse(s0)[3][0] - 0.24) < 0.002, 'the cuts did not move'); edUndo(); T.assert(O.sig() === s0, 'undo of the nudge');
      act.setBpm(121); { const n = names().split(','), w = a.split(','); T.assert(n.slice(0, w.length).every((x, i) => x === w[i]), 'another BPM: ' + n + ' / ' + w); } edUndo(); T.assert(O.sig() === s0, 'undo of the BPM');
      { const L = M.order, o = M.beats.slice(); pushUndo(); M.beats = o.map((t, j) => (j >= 8 ? t + 0.2 : t)); ordShift((ts) => delMove(ts, o, M.beats)); mapChanged(); same('beats dragged along'); edUndo(); T.assert(O.sig() === s0, 'undo of the drag'); }
      // other cut lengths: the cuts that stay keep their clips, and going back brings all of them back
      act.double(); const half = O.sig(); act.half(); T.assert(names().split(',').slice(0, 19).join() === a.split(',').slice(0, 19).join(), 'half and double'); edUndo(); edUndo(); T.assert(O.sig() === s0, 'undo of half and double');
      S.cutN = 1; applySettings(); ordSave(); const one = JSON.parse(O.sig()), two = JSON.parse(s0); T.assert(two.every((x) => one.some((y) => y[0] === x[0] && y[1] === x[1])), 'shorter cuts'); T.assert(one.every((x, i) => !i || x[1] !== one[i - 1][1]), 'the same clip twice in a row'); const l1 = O.sig(); S.cutN = 2; applySettings(); T.assert(O.sig() === s0, 'the cut length back'); S.cutN = 1; applySettings(); T.assert(O.sig() === l1, 'the short cuts again'); S.cutN = 2; applySettings();
      { const keep = M.order, L = M.order.list.filter((e) => Number.isInteger(e.t)).map((e, i) => ({ ...e, c: i % 2 ? 1 : 0 })); M.order = { ...M.order, list: L }; ordStale(); const x = O.sig(); S.cutN = 4; applySettings(); const y = O.names(); T.assert(y.every((n, i) => !i || n !== y[i - 1]), 'longer cuts: a clip twice in a row: ' + y); T.assert(!ordSave(), 'the clip in between was saved'); S.cutN = 2; applySettings(); T.assert(O.sig() === x, 'back from longer cuts'); M.order = keep; ordStale(); }
      // a painted group
      for (const i of [0, 1]) { const v = O.clip(i); setVideoMap(v, { v: 1, type: 'video', name: v.name, beats: [], tags: ['g'] }); v.mapEdited = true; } V.fresh(); const before = O.sig(0, 4) + O.sig(9);
      secEdit(() => { M.groups = [{ from: 4, to: 8, tag: 'g' }]; }); const inG = () => O.plan().filter((s) => s.t0 > 3.9 && s.t0 < 7.9).map((s) => s.clip.file.name); T.assert(inG().every((n) => n === O.files[0].name || n === O.files[1].name), 'the group: ' + inG()); T.assert(O.sig(0, 4) + O.sig(9) === before, 'a group changes the cuts around it');   // (the one right after it may change, so that no clip comes twice in a row)
      T.assert(O.plan().every((s) => !['new', 'group'].includes(s.e.state)), 'the clips of the group were not saved'); edUndo(); T.assert(O.sig() === s0, 'undo of the group');
      // pinned clips win and leave the rest alone
      secEdit(() => { M.cues.push({ id: 'c', t: 6, type: 'clip', vid: vidKey(O.files[3]), beats: 2 }); }); T.assert(O.at(6.1).clip === O.clip(3) && O.sig(0, 6) === JSON.stringify(two.filter((x) => x[0] < 6)), 'a pinned clip'); edUndo(); T.assert(O.sig() === s0, 'undo of the pinned clip');
      // finding the beats again, and a backup
      const found = window.detect; window.detect = async () => ({ v: 1, type: 'song', name: M.name, size: M.size, duration: M.duration, bar: 4, down: 0, grid: true, source: 'auto', bpm: 120, beats: M.beats.map((t) => t + 0.02), patterns: [], edits: { add: [], del: [] } }); try { await act.redetect(); } finally { window.detect = found; } T.assert(names() === a, 'found again: ' + names());
      const m = cleanSongMap(JSON.parse(JSON.stringify(M))); T.assert(JSON.stringify(m.order) === JSON.stringify(M.order), 'a backup loses the order'); T.assert(cleanOrder({ clips: [['video|a|1', 'x'], 5], list: [{ t: 1, c: 1, r: 1 }, { t: 'a', c: 0, r: 1 }, { t: 2, c: 9, r: 1 }, { t: 3, c: 0, r: 5 }] }).list.length === 1 && cleanOrder({ clips: [], list: [] }) === undefined, 'cleaning');
    });
  }],

  ['fixed clip order: clips that play through, own lengths and marked clips', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 3, marked: 2, set: { cutN: 0, trans: 'none' } }); await O.fix(); T.assert(O.plan().length > 2 && O.plan().length < 9, 'play through: ' + O.plan().length + ' cuts'); const q = O.plan()[2].t0; await O.watch(q - 1.5, q + 1.2, 'playing through'); T.stop();
      Object.assign(S, { cutN: 4 }); applySettings(); setVideoMap(O.clip(2), { v: 1, type: 'video', name: 'x', beats: [], len: 3 }); O.clip(2).mapEdited = true; mapChanged(); const g = O.plan().find((s) => s.clip === O.clip(2) && s.t0 > 1 && s.t0 < 14); T.assert(g && Math.abs(g.t1 - g.t0 - 1.5) < 0.01, 'its own length'); await O.watch(Math.max(0, g.t0 - 1), g.t0 + 2.6, 'an own length'); T.stop();
    });
  }],

  ['fixed clip order: a large library is not opened as a whole, and a long song is planned quickly', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 3 }); const buf = await O.files[0].arrayBuffer(), many = Array.from({ length: 3000 }, (_, i) => new File([buf], O.tag + '-m' + i + '.mp4', { type: 'video/mp4', lastModified: 1 }));
      T.put('inVidFiles', many); await T.until(() => videos.length === 3003 && videos.every((v) => v.mapDone), 'the library', 30000);
      let opened = 0; const lm = window.expLoadMeta; window.expLoadMeta = (...x) => { opened++; return lm(...x); }; try { await O.fix(); } finally { window.expLoadMeta = lm; }
      T.assert(opened > 5 && opened <= O.plan().length, opened + ' clips were opened for ' + O.plan().length + ' cuts'); T.assert(new Set(O.names()).size === O.names().length, 'clips come twice while others were not used');
      M.beats = Array.from({ length: 1750 }, (_, i) => i * 0.34); S.cutN = 2; derive(); const z = performance.now(); ordStale(); const n = ordSegs().length, ms = performance.now() - z; T.assert(n > 800 && ms < 1500, n + ' cuts took ' + Math.round(ms) + ' ms'); const y = performance.now(); ordSave(); ordStale(); const w = performance.now(); ordSegs(); window.__ms = [Math.round(ms), Math.round(performance.now() - w)]; T.assert(__ms[1] < 400, 'planned again in ' + __ms[1] + ' ms');
    });
    console.log('      planned in ' + await page(() => __ms.join(' ms, again in ')) + ' ms');
  }],

  ['clips lane: a click selects, dragging swaps, right-click takes another clip, a double click goes there', async ({ page, drag, key }) => {
    await page(setup);
    const spot = (i) => page((i) => { const r = edc.getBoundingClientRect(), s = ordSegs()[i]; return [r.left + xOf((s.t0 + s.t1) / 2), r.top + (LN.clip[0] + LN.clip[1]) / 2]; }, i);
    const at = async (i, moves = [], mod) => { const p = await spot(i); await drag(p[0], p[1], moves, mod); await page(() => T.sleep(80)); };
    await page(async () => {
      await O.load({ clips: 7, set: { trans: 'none' } }); edToggle(true); edTab('grid'); await T.sleep(200); ED.follow = ED.fit = false; ED.pps = 60; ED.t0 = 0; await T.sleep(80);
      const r = edc.getBoundingClientRect(); window.__p = [r.left + xOf(5), r.top + (LN.clip[0] + LN.clip[1]) / 2];
    });
    let p = await page(() => __p); await drag(p[0], p[1], []);   // no fixed order yet: the click opens the tab with the switch
    await page(async () => {
      T.assert(document.querySelector('#edTabs button.on').dataset.tab === 'clips' && $('edOrd').offsetParent && !$('ordSelBox').offsetParent && ED.ocr == null, 'a click without a fixed order');
      await O.fix(); O.a = O.names(); ED.undo = []; T.assert(ordView().length > 15, 'the lane is empty');
    });
    await at(4); await page(() => { const s = ordSel(); T.assert(s && s.i === 4 && $('ordWhere').textContent.includes(s.clip.name) && $('ordPick').offsetParent && $('ordList').children.length === 7 && document.querySelector('#ordList .sel').__clip === s.clip, 'the click: ' + $('ordWhere').textContent); T.assert(!ED.undo.length && O.names().join() === O.a.join(), 'a click changes something'); });
    await at(4, [2, 1, 0]); await page(() => T.assert(!ED.undo.length, 'a click with a shaky hand swaps'));
    await at(4, [30, 120]);   // two cuts (of 1 s) to the right
    await page(() => { const n = O.names(), w = O.a.slice(); [w[4], w[6]] = [w[6], w[4]]; T.assert(n.join() === w.join(), 'dragged: ' + n + ' / ' + w); T.assert(ED.undo.length === 1 && ordSel().i === 6, 'steps ' + ED.undo.length + ', selected ' + ordSel().i); O.b = n; edUndo(); T.assert(O.names().join() === O.a.join(), 'undo'); edRedo(); T.assert(O.names().join() === O.b.join(), 'redo'); });
    // a drag that is given up by Undo, by leaving the lane's end, or because another song comes on
    await page(() => {
      const r = edc.getBoundingClientRect(), y = r.top + LN.clip[0] + 12, s = ordSegs()[3], x = r.left + xOf(s.t0 + 0.5), ev = (type, dx, b) => (type === 'mousedown' ? edc : window).dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x + dx, clientY: y, button: 0, buttons: b }));
      for (const stop of [() => edUndo(), () => edLeave()]) { const n = ED.undo.length; ev('mousedown', 0, 1); ev('mousemove', 60, 1); ev('mousemove', 65, 1); T.assert(ED.drag && ED.drag.to === ordSegs()[4].e.r, 'no drag'); stop(); ev('mouseup', 65, 0); T.assert(!ED.drag && ED.undo.length === n && O.names().join() === O.b.join(), 'a drag that was given up'); }
    });
    // right-click: another clip, not one of the neighbours', and another number
    await page(() => { ED.undo = []; O.r = ordSegs()[8].e.r; }); await at(8, [], { right: true });
    await page(async () => {
      await T.until(() => ordSegs()[8].e.r !== O.r, 'another clip'); const n = O.names(); T.assert(n[8] !== O.b[8] && n[8] !== n[7] && n[8] !== n[9] && n.every((x, i) => i === 8 || x === O.b[i]), 'right-click: ' + n); T.assert(ED.undo.length === 1 && ordSel().i === 8 && !M.order.list[ordSegs()[8].e.i].h, 'its cut');
      const seen = new Set([O.b[8]]); for (let i = 0; i < 4; i++) { seen.add(O.names()[8]); await ordDo(ordOther(ED.ocr)); T.assert(ordSel().i === 8, 'the selection is lost'); } T.assert(seen.size >= 4, 'the same clips come back too soon: ' + [...seen]);
      A.seek(0); V.reset();
    });
    p = await spot(10); await page(async ([x, y]) => { edc.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y })); await T.sleep(100); T.assert(Math.abs(A.now() - ordSegs()[10].t0) < 0.06, 'a double click goes to ' + A.now()); }, p);
    // the buttons, a cut with a pinned clip, and the message for one that cannot be done
    await page(() => {
      const n = O.names(); ED.ocr = ordSegs()[8].e.r; ordNote(); $('ordNext').click(); const q = O.names(); T.assert(q[9] === n[8] && q[8] === n[9] && ordSel().i === 9, 'Next'); $('ordPrev').click(); T.assert(O.names().join() === n.join() && ordSel().i === 8, 'Previous');
      ED.ocr = ordSegs()[0].e.r; ordNote(); T.assert($('ordPrev').disabled && !$('ordNext').disabled, 'the opening'); $('ordNext').click(); T.assert(O.names()[0] === n[1] && O.names()[1] === n[0], 'the opening cannot be swapped'); edUndo();
      secEdit(() => { M.cues.push({ id: 'c', t: 6, type: 'clip', vid: vidKey(O.files[3]), beats: 2 }); }); const s = ordUnder(6.2), l = JSON.stringify(M.order); ED.ocr = s.e.r; ordNote();
      T.assert(s.pin && $('ordOther').disabled && $('ordNext').disabled && !$('ordPick').offsetParent && $('ordWhere').textContent.includes('Pinned clip'), 'a pinned cut can be changed'); T.assert(ordSwap(s.e.r, ordSegs()[2].e.r) === ORD_PIN && JSON.stringify(M.order) === l, 'a pinned cut is swapped'); edUndo();
    });
    await page(() => { ED.ocr = ordSegs()[5].e.r; ordNote(); $('ordQ').focus(); }); await key('e'); await page(() => T.assert(ED.open, 'typing in the Find box sets off shortcuts'));
  }],

  ['clips lane: a chosen clip stays: in a group, beside itself, after edits, a reload and a backup', async ({ page, reload }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 6 }); await O.fix(); edToggle(true); edTab('clips'); const n0 = O.names(), s0 = O.sig(); ED.undo = [];
      for (const i of [0, 1]) { const v = O.clip(i); setVideoMap(v, { v: 1, type: 'video', name: v.name, beats: [], tags: ['g'] }); v.mapEdited = true; } V.fresh();
      const pick = async (i, clip) => { ED.ocr = ordSegs()[i].e.r; ED.ocm = M; ordNote(); const b = [...$('ordList').children].find((x) => x.__clip === clip); T.assert(b, 'not in the list: ' + clip.name); b.click(); await T.until(() => ordSegs()[i].clip === clip && M.order.list[ordSegs()[i].e.i].h, 'the chosen clip'); };
      const others = (i, was, why) => { const n = O.names(); T.assert(n.every((x, j) => j === i || x === was[j]), why + ' changes other cuts: ' + n + ' / ' + was); };
      const c = O.clip(4); await pick(5, c); others(5, n0, 'a choice'); T.assert(ED.undo.length === 1, 'undo steps'); edUndo(); T.assert(O.sig() === s0, 'undo'); edRedo();
      { const w = O.names(), before = O.clip(O.files.findIndex((f) => f.name === w[8])); await pick(9, before); others(9, w, 'the clip of the cut before'); const w2 = O.names(), after = O.clip(O.files.findIndex((f) => f.name === w2[13])); await pick(12, after); others(12, w2, 'the clip of the cut after'); }
      secEdit(() => { M.groups = [{ from: 4, to: 8, tag: 'g' }]; }); T.assert(ordSegs()[5].clip === c && [0, 1].some((i) => O.clip(i) === ordSegs()[6].clip), 'a chosen clip in a painted group');
      const all = O.names(); for (let i = 0; i < 4; i++) act.shift(0.03); T.assert(O.names().join() === all.join(), 'after moving the beats'); edUndo();
      // a pinned group still goes first
      secEdit(() => { M.cues.push({ id: 'c', t: ordSegs()[5].t0, type: 'clip', group: 'g', beats: 2 }); }); T.assert(ordSegs()[5].pin && ordSegs()[5].clip !== c, 'a pinned group'); edUndo(); T.assert(O.names().join() === all.join(), 'after the pinned group');
      // a clip that was there is not loaded, then another is chosen in its place; and one that is not loaded is swapped
      const gone = ordSegs()[2].clip, gf = gone.file; await removeLib('video', [gone]); T.assert(ordSegs()[2].e.state === 'missing', 'no stand-in'); const w = O.names(), i2 = ordSegs().findIndex((s) => s.e.state === 'missing' && s.i > 2), r2 = ordSegs()[2].e.r;
      ED.ocr = r2; ordNote(); T.assert($('ordWhere').textContent.includes('stands in for'), $('ordWhere').textContent); const j = ordSegs().findIndex((s, k) => k > 2 && s.e.state === 'ok'); T.assert(!ordSwap(r2, ordSegs()[j].e.r), 'swap'); T.assert(ordSegs()[2].clip.file.name === w[j] && ordSegs()[j].e.state === 'missing', 'a stand-in was swapped');
      T.put('inVidFiles', [gf]); await T.until(() => videos.length === 6 && videos.every((v) => v.mapDone), 'the clip to come back'); T.assert(ordSegs()[j].clip.file.name === gf.name, 'the clip that came back is not where it was put');
      // unplayable, slow, and two choices one after the other
      T.put('inVidFiles', [new File([new Uint8Array(5000)], O.tag + '-broken.mp4', { type: 'video/mp4' })]); await T.until(() => videos.length === 7 && videos.every((v) => v.mapDone), 'the broken file'); const bad = videos.find((v) => v.name.includes('broken')), l = JSON.stringify(M.order), u = ED.undo.length;
      T.assert((await ordChoose(ordSegs()[3].e.r, bad)).includes('cannot be played') && JSON.stringify(M.order) === l && ED.undo.length === u, 'a broken clip was put into the list'); await removeLib('video', [bad]);
      { let hic = 0; const lm = window.expLoadMeta, a = O.clip(0), b = O.clip(1), r = ordSegs()[14].e.r; EXP.meta.delete(a); window.expLoadMeta = async (...x) => { if (x[0] === a) { await T.sleep(400); if (!hic++) return null; } return lm(...x); }; const p = ordChoose(r, a); await T.sleep(20); await ordChoose(r, b); await p; window.expLoadMeta = lm; T.assert(ordSegOf(r).clip === b, 'the slower one of two choices won'); T.assert(hic === 2 && !a.bad, 'a clip that failed to be read once counts as unplayable'); T.assert(M.order.clips.every((c) => c[1] > 0), 'a clip without its length: ' + JSON.stringify(M.order.clips)); }
      const m = cleanSongMap(JSON.parse(JSON.stringify(M))); T.assert(JSON.stringify(m.order) === JSON.stringify(M.order) && m.order.list.some((e) => e.h), 'a backup loses the choices');
      secEdit(() => { delete M.groups; });   // (this check's tags are not saved)
      await DB.put('thumb|test files', O.files);   // the very same files afterwards: made again they would have other sizes, and a stand-in is chosen by name and size
      edToggle(false); flushSave(); await T.sleep(500); sessionStorage.setItem('ordsig', JSON.stringify([O.sig(), O.tag, M.order.list.filter((e) => e.h).length]));
    });
    await reload(); await page(setup);
    await page(async () => {
      const [a, tag, h] = JSON.parse(sessionStorage.getItem('ordsig')); if (!songs.length) T.put('inSongFiles', [T.song(tag + '-song1', 20)]); if (!videos.length) T.put('inVidFiles', await DB.get('thumb|test files')); await DB.del('thumb|test files');
      await T.until(() => songs.length && videos.length >= 6 && videos.every((v) => v.mapDone), 'the library'); Object.assign(S, { cutN: 2, trans: 'random', randomStart: true }); applySettings(); await playSong(0); await T.until(() => M && A.playing, 'the song'); T.stop();
      { const x = JSON.parse(O.sig()), y = JSON.parse(a); T.assert(M.order.list.filter((e) => e.h).length === h && x.length === y.length, 'choices after a reload'); y.forEach((q, i) => T.assert(JSON.stringify(q) === JSON.stringify(x[i]), 'after a reload: ' + x[i] + ' / ' + q)); }
    });
  }],

  ['clips lane: a new choice shows at once, playing or paused, and later clips of a part that plays through keep their order', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 6, photo: true, marked: 1, set: { cutN: 4 } }); await O.fix(); const other = (s) => videos.find((v) => v !== s.clip && !v.photo && v !== O.clip(0));
      // playing: the clip on screen, and the next one
      await O.go(4.2); await O.near(4.6); { const s = ordSegs()[ordIdx(A.now())], c = other(s); await ordChoose(s.e.r, c); await T.sleep(700); T.assert(V.slot[V.cur].clip === c, 'the clip on screen did not change'); O.right('a choice while it plays', 0.2); const z = ordSegs()[s.i + 1], d = videos.find((v) => v !== z.clip && v !== c && v !== O.clip(0) && !v.photo); await ordChoose(z.e.r, d); await O.near(z.t0 + 0.4); T.assert(V.slot[V.cur].clip === d, 'the next clip did not change'); O.right('the next one'); }
      await O.watch(5, 9.5, 'afterwards'); T.stop();
      // paused
      edToggle(true); const look = (why) => { const now = Math.max(0, A.now()), g = ordSegs()[ordIdx(now)], sl = V.slot[V.cur], el = V.els[V.cur]; T.assert(sl.clip === g.clip && el.classList.contains('on') && V.els[1 - V.cur] !== el && !V.els[1 - V.cur].classList.contains('on') && !A.playing, why + ': ' + sl.clip.name + ' is shown, not ' + g.clip.name); if (!g.photo) { T.assert(el.paused, why + ': the clip runs'); T.assert(Math.abs(el.currentTime - ordPos(g, now)) < 0.08, why + ': at ' + el.currentTime + ', not ' + ordPos(g, now)); } };
      for (const t of [0.4, 8.7, 13.1, 9.3]) { A.seek(t + A.lat()); V.reset(); await T.sleep(500); look('paused at ' + t); }
      for (const t of [2.2, 4.2, 6.2, 8.2, 10.2, 12.2]) { A.seek(t + A.lat()); V.reset(); await T.sleep(15); } await T.sleep(600); look('after quick steps');
      { const s = ordSegs()[ordIdx(A.now())], c = other(s); await ordChoose(s.e.r, c); await T.until(() => V.slot[V.cur].clip === c, 'the choice while paused'); await T.sleep(100); look('chosen while paused'); edUndo(); await T.sleep(500); look('undone while paused'); }
      { secEdit(() => { M.cues.push({ id: 'z', t: 12, type: 'freeze', db: 2 }); }); await T.sleep(500); const cp = window.holdCopy; let of = null; window.holdCopy = (cv, el) => { of = V.slot[V.els.indexOf(el)].clip; cp(cv, el); }; const s = ordSegs()[ordIdx(A.now())], c = other(s); await ordChoose(s.e.r, c); await T.until(() => of === c, 'the still of the new clip'); window.holdCopy = cp; edUndo(); edUndo(); }
      togglePlay(); await T.sleep(600); O.right('playing on from there', 0.2); T.stop(); await T.sleep(100);
      // a part that plays through: the cuts move, their clips do not change places
      const lens = [2.2, 3.1, 1.4, 2.7, 1.9, 2.4]; for (let i = 0; i < 6; i++) { const v = O.clip(i); setVideoMap(v, { v: 1, type: 'video', name: v.name, beats: [] }); v.mapEdited = true; } await removeLib('video', [videos.find((v) => v.photo)]);
      const files = await Promise.all(lens.map((s, i) => T.clip(O.tag + '-L' + i, i * 50, s))); await removeLib('video', videos.slice()); O.files = files; T.put('inVidFiles', files); await T.until(() => videos.length === 6 && videos.every((v) => v.mapDone), 'clips of all lengths');
      delete M.order; M.cues = []; S.cutN = 0; applySettings(); mapChanged(); await O.fix(); const G0 = O.plan(), n0 = O.names(); T.assert(G0.length > 6 && G0.length < 14, G0.length + ' cuts');
      const tail = (n, from, why) => { const m = Math.min(n.length, n0.length); T.assert(n.slice(from, m).join() === n0.slice(from, m).join(), why + ': ' + n + ' / ' + n0); };
      const s = ordSegs()[2], c = O.files.map((f, i) => O.clip(i)).filter((v) => v !== s.clip && v !== ordSegs()[1].clip && v !== ordSegs()[3].clip).sort((a, b) => Math.abs(EXP.meta.get(b).dur - s.dur) - Math.abs(EXP.meta.get(a).dur - s.dur))[0];
      await ordChoose(s.e.r, c); T.assert(O.names()[2] === c.file.name && Math.abs(ordSegs()[3].t0 - s.t1) > 0.3, 'the cuts did not move'); tail(O.names(), 3, 'a choice'); const again = O.sig(); mapChanged(); T.assert(O.sig() === again, 'another plan a moment later'); await O.watch(ordSegs()[2].t0 + 0.3, ordSegs()[3].t0 + 0.9, 'playing it through'); T.stop();
      edUndo(); T.assert(O.names().join() === n0.join(), 'undo'); ordSwap(ordSegs()[1].e.r, ordSegs()[4].e.r); const w = n0.slice(); [w[1], w[4]] = [w[4], w[1]]; { const n = O.names(), m = Math.min(n.length, w.length); T.assert(n.slice(0, m).join() === w.slice(0, m).join(), 'a swap: ' + n + ' / ' + w); }
    });
  }],

  ['clips lane: with a large library the list opens quickly and finds clips, and dragging a beat does not plan the song again', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 3 }); const buf = await O.files[0].arrayBuffer(); T.put('inVidFiles', Array.from({ length: 3000 }, (_, i) => new File([buf], O.tag + '-m' + i + '.mp4', { type: 'video/mp4', lastModified: 1 })));
      await T.until(() => videos.length === 3003 && videos.every((v) => v.mapDone), 'the library', 30000); await O.fix(); edToggle(true); edTab('clips'); await T.sleep(100);
      ED.ocm = M; ED.ocr = ordSegs()[3].e.r; const z = performance.now(); ordNote(); const ms = performance.now() - z; T.assert($('ordList').children.length === 50 && $('ordMore').textContent.includes('3003') && ms < 250, 'the list: ' + $('ordList').children.length + ' clips in ' + Math.round(ms) + ' ms, ' + $('ordMore').textContent + ', unplayable: ' + videos.filter((v) => v.bad).map((v) => v.name));
      await T.until(() => $('ordList').querySelectorAll('.vthumb.has').length >= 4, 'pictures in the list'); $('ordQ').value = 'M2987'; $('ordQ').oninput(); T.assert($('ordList').children.length === 1, 'the Find box'); $('ordQ').onkeydown({ key: 'Enter' }); await T.until(() => ordSel().clip.name.includes('-m2987'), () => 'Enter takes the clip that was found: ' + $('ordMsg').textContent + ' / ' + $('ordWhere').textContent); $('ordQ').value = ''; ordNote();
      T.assert(new Set(O.names()).size === O.names().length || O.names().length > 3003, 'clips come twice');
      const eb = window.expBuild; let n = 0; window.expBuild = (...x) => { n++; return eb(...x); }; const r = edc.getBoundingClientRect(), y = r.top + LN.beat[0] + 10, x = r.left + xOf(B[6]);
      try { edc.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y, button: 0, buttons: 1 })); for (let i = 4; i < 14; i++) { window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + i, clientY: y, buttons: 1 })); await T.sleep(40); } T.assert(ED.drag && ED.drag.moved && n === 0, n + ' plans while dragging'); window.dispatchEvent(new MouseEvent('mouseup', {})); T.assert(n > 0, 'not planned at the end'); } finally { window.expBuild = eb; }
    });
  }],

  ['clips lane: clips with their own length move the cuts after them, but not the clips of those cuts, and every cut has its own number', async ({ page }) => {
    await page(setup);
    await page(async () => {
      await O.load({ clips: 13, photo: true, set: { cutN: 4, trans: 'none' } }); const L = O.clip(12), P = videos.find((v) => v.photo), has = [L, P];   // (more clips than cuts: a clip that is there twice would bring rules of its own)
      const snap = () => ordSegs().map((s) => ({ t: +s.t0.toFixed(2), r: s.e.r, c: s.clip.file.name })), show = (A) => A.map((x) => x.t + ':' + x.c.slice(-6, -4)).join(' '), once = () => { const r = M.order.list.map((e) => e.r); return new Set(r).size === r.length; };
      const cmp = (why, A, touched) => {
        const Z = snap(), at = new Map(A.map((x) => [x.t, x])), old = new Map(A.map((x, i) => [x.r, { ...x, i }])), say = why + ': ' + show(A) + ' -> ' + show(Z); let last = -1;
        for (const z of Z) { if (touched.includes(z.r)) continue; const p = at.get(z.t), o = old.get(z.r); T.assert(!p || touched.includes(p.r) || p.c === z.c, 'another clip at ' + z.t + ', ' + say); if (o) { T.assert(o.i > last && o.c === z.c, 'out of order at ' + z.t + ', ' + say); last = o.i; } }
        T.assert(Z.filter((z) => !old.has(z.r) && !touched.includes(z.r)).length <= Math.max(1, Z.length - A.length), 'too many new cuts, ' + say); T.assert(once(), 'two cuts with one number, ' + say); mapChanged(); T.assert(show(snap()) === show(Z), 'another plan a moment later, ' + say);
      };
      for (let k = 0; k < 12; k++) {
        for (const v of has) { setVideoMap(v, { v: 1, type: 'video', name: v.name, beats: [], ...(k % 3 === 2 ? {} : { len: 3 }) }); v.mapEdited = true; } S.cutN = k % 3 === 2 ? 0 : 4; applySettings(); delete M.order; mapChanged(); await O.fix();
        let A = snap(); const G = ordSegs(), r = G[k % 2 ? 1 : 2].e.r; await ordChoose(r, has[k % 2]); cmp('a clip with its own length', A, [r]);
        A = snap(); const free = [...Array(12).keys()].map(O.clip).find((v) => !ordSegs().some((s) => s.clip === v)) || O.clip(1); await ordChoose(r, free); cmp('an ordinary one again', A, [r]);
        A = snap(); const H = ordSegs(), a = H.findIndex((s, j) => j > 0 && has.includes(s.clip)), b = H.findIndex((s, j) => j > 0 && !has.includes(s.clip)); if (a > 0) { const q = [H[a].e.r, H[b].e.r]; ordSwap(...q); cmp('swapped', A, q); }
      }
      // new cuts where others were before the beats moved; and a list from before the numbers were kept apart
      S.cutN = 2; applySettings(); delete M.order; mapChanged(); await O.fix(); const o = M.beats.slice(); M.beats = o.map((t) => t + 1); ordShift((ts) => ts.map((t) => t + 1)); mapChanged(); S.cutN = 1; applySettings(); ordSave(); T.assert(once() && M.order.list.length > 35, 'two cuts with one number');
      M.order = { ...M.order, list: M.order.list.map((e, i) => (i === 7 ? { ...e, r: M.order.list[3].r } : e)) }; ordStale(); T.assert(!once(), 'the test itself'); const r3 = M.order.list[3].r; ordSave(); T.assert(once() && M.order.list[3].r === r3, 'an old list is not put right');
    });
  }],
];
