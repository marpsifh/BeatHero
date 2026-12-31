// Timing checks: what reaches the screen and the speakers, and when. run.js adds them to its own list.
// The test song thumps at every half second, louder every two seconds: those times are the reference, not what the app says the beats are.
module.exports = [
  ['beat detection: slow, fast and changing tempos, and where a bar starts, through the app itself', async ({ page }) => {
    await page(async () => {
      const tag = 'd' + Date.now().toString(36), mistakes = [];
      const wavering = (bpm, by, period) => Array.from({ length: 28 }, (_, i) => [bpm * (1 + by * Math.sin((i * 2 * Math.PI) / period)), 2]);
      const cases = [['97 BPM', [[97, 30]]], ['174 BPM', [[174, 30]]], ['70 BPM', [[70, 32]]], ['128 then 90 BPM', [[128, 30], [90, 30]]], ['the same kick on every beat, one beat before bar 1', [[117, 30]], { pickup: 1, same: true }],
        ['a band at 169 BPM whose tempo wavers', wavering(169, 0.015, 12)], ['a band at 98.6 BPM whose tempo wavers', wavering(98.6, 0.01, 11)], ['88 BPM with chords between the beats', [[88, 30]], { stabs: true }], ['125 BPM with a cross-rhythm in the middle', [[125, 58]], { cross: [20.4, 38.4] }]];
      const made = cases.map(([, parts, o], i) => T.drums(tag + i, parts, o));
      T.put('inSongFiles', made.map((m) => m.file));
      await T.until(() => songs.length === cases.length, 'the songs');
      for (let i = 0; i < cases.length; i++) {
        const [what, parts, o = {}] = cases[i], truth = made[i].beats, at = songs.findIndex((s) => s.file.name === made[i].file.name);
        M = null; playSong(at);
        await T.until(() => M && M.name === made[i].file.name, what + ': the beat map');
        const near = (t) => M.beats.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), -9);
        const found = truth.filter((t) => Math.abs(near(t) - t) < 0.04).length / truth.length;
        const inside = M.beats.filter((b) => b > truth[0] - 0.04 && b < truth[truth.length - 1] + 0.04), extra = inside.filter((b) => !truth.some((t) => Math.abs(b - t) < 0.04)).length;
        const starts = truth.filter((t, k) => k >= (o.pickup || 0) && (k - (o.pickup || 0)) % 4 === 0), onBar = starts.filter((t) => { const k = M.beats.indexOf(near(t)); return mod(k - M.down, 4) === 0; }).length / starts.length;
        const say = (x) => mistakes.push(what + ': ' + x);
        if (M.source !== 'auto') say('not analyzed (' + M.source + ')');
        if (found < 0.97 || extra > truth.length * 0.03) say(Math.round(found * 100) + '% of the beats found, ' + extra + ' extra, read as ' + M.bpm.toFixed(1) + ' BPM');
        if (parts.length === 1 && (Math.abs(M.bpm - parts[0][0]) > 0.5 || !M.grid)) say(M.bpm.toFixed(1) + ' BPM, ' + (M.grid ? 'even' : 'uneven'));
        if (parts.length > 1 && M.grid) say('laid out as one even grid');
        if (onBar < 0.9) say('only ' + Math.round(onBar * 100) + '% of the bars start where they should');
      }
      T.stop();
      T.assert(!mistakes.length, mistakes.join(' | '));
    });
  }],

  ['warp, planned: a mark is showing on every beat (grid, hits, slow marks, repeats, few marks, speed lane)', async ({ page }) => {
    await page(async () => {
      await T.marked(); T.stop();
      const v = videos[0], half = (t) => Math.round(t * 2) / 2;
      S.warpMode = 'natural'; applySettings();
      B.forEach((t) => T.assert(Math.abs(t - half(t)) < 0.02, 'a beat was found away from its thump: ' + t));
      // follow(): from the beat at 2 s, one plan step (every `every` s) is one mark further (`order`: which mark at step n)
      const follow = (what, every, order = (n) => n) => {
        const t0 = half(B[lowerBound(B, 1.9)]), p = makePlan(v, B[lowerBound(B, 1.9)], B[lowerBound(B, 1.9)] + 4);
        T.assert(p, what + ': no plan (' + makePlan.why + ')');
        const marks = [...v.vm];
        let first = null;
        for (let n = 0; n * every <= 4.001; n++) {
          const vt = vtAt(p, t0 + n * every), near = marks.reduce((a, m, i) => (Math.abs(m - vt) < Math.abs(marks[a] - vt) ? i : a), 0);
          if (first == null) first = near;
          const want = [].concat(order(n + first));
          T.assert(Math.abs(marks[near] - vt) < 0.025 && want.includes(near), what + ': ' + (n * every).toFixed(2) + ' s in, the video is at ' + vt.toFixed(3) + ' (nearest mark ' + near + ', expected mark ' + want + ')');
        }
      };
      follow('one mark per beat', 0.5);
      T.marks([10, 40, 70, 100, 130, 160]); follow('marks a second apart', 1);
      S.warpMode = 'exact'; follow('exact mode: a mark on every beat, however far apart (round again after the last)', 0.5, (n) => (n % 5 === 0 && n > 0 ? [0, 5] : n % 5)); S.warpMode = 'natural';
      T.marks(T.MARKS, { rep: [{ a: T.MARKS[1] / 30, b: T.MARKS[3] / 30, n: 2 }] }); follow('a repeated part', 0.5, (n) => (n < 3 ? n : n === 3 ? [3, 1] : n - 2));
      T.marks([30, 45, 60]); follow('fewer marks than beats', 0.5, (n) => (n % 2 === 0 && n > 0 ? [0, 2] : n % 2));
      secEdit(() => { M.speeds = [{ from: 0, to: 60, f: 2 }]; }); T.marks(T.MARKS); follow('a double speed section (round again after the last mark)', 0.25, (n) => (n % 14 === 0 && n > 0 ? [0, 14] : n % 14));
      secEdit(() => { delete M.speeds; });
      applyPaint(0, B.length - 1, false);   // two hits a beat
      T.assert(HT.length > B.length * 1.8, 'the pattern was not painted');
      T.marks(T.MARKS, { land: 'hits' }); follow('marks on the pattern hits', 0.5);
    });
  }],

  ['warp, playing: the marks show on the beats, also after rewinding, pausing and a loop', async ({ page }) => {
    await page(async () => {
      await T.marked();
      const marks = [...videos[0].vm];
      // watch the screen; each time the video passes a mark, how far is that from the nearest beat?
      const watch = async (seconds, what) => {
        const seen = [];
        for (const end = performance.now() + seconds * 1000; performance.now() < end;) {
          await new Promise(requestAnimationFrame);
          seen.push({ t: A.now(), vt: V.els[V.cur].currentTime, el: V.cur });
        }
        const off = []; let settled = seen[0].t + 0.7;
        for (let i = 1; i < seen.length; i++) {
          const a = seen[i - 1], b = seen[i];
          if (b.el !== a.el || b.vt < a.vt - 0.02 || b.t < a.t - 0.02 || b.vt > a.vt + 0.3) { settled = b.t + 0.7; continue; }   // a cut or a jump: give it a moment
          if (b.t < settled) continue;
          for (const m of marks) if (a.vt < m && b.vt >= m) { const tc = a.t + ((m - a.vt) / (b.vt - a.vt)) * (b.t - a.t); off.push(tc - Math.round(tc * 2) / 2); }
        }
        const size = off.map(Math.abs).sort((p, q) => p - q), ms = (x) => Math.round(x * 1000) + ' ms';
        T.assert(off.length >= 3, what + ': the video does not move through its marks (' + off.length + ' seen) ' + JSON.stringify(seen.filter((s, i) => i % 12 === 0).map((s) => [+s.t.toFixed(2), +s.vt.toFixed(2), s.el])));
        T.assert(size[size.length >> 1] < 0.04 && size[size.length - 1] < 0.12, what + ': marks are off the beat by ' + ms(size[size.length >> 1]) + ' typically, ' + ms(size[size.length - 1]) + ' at worst');
      };
      await watch(5, 'from the start');
      A.seek(0); V.reset(); await watch(5, 'after rewinding');
      togglePlay(); await T.sleep(400); togglePlay(); await watch(4.5, 'after a pause');
      A.seek(8.2); V.reset(); await watch(4, 'after a seek');
      A.setLoop({ a: 2, b: 5 }); A.seek(3.6); V.reset(); await watch(5.5, 'round a loop');
    });
  }],

  ...[['exactly the fastest speed', 9, 30], ['a little more than the fastest speed (2.2x)', 12, 33]].map(([what, seconds, gap]) => ['warp, playing at a limit: a clip that needs ' + what + ' keeps up', async ({ page }) => {
    await page(async (seconds, gap) => {
      const frames = []; for (let f = 15; f <= seconds * 30 - 10; f += gap) frames.push(f);
      await T.marked({ seconds, marks: frames });   // with a mark on every beat of 0.5 s: 30 frames apart is 2x
      const marks = [...videos[0].vm], seen = [];
      for (const end = performance.now() + 8000; performance.now() < end;) { await new Promise(requestAnimationFrame); seen.push({ t: A.now(), vt: V.els[V.cur].currentTime, el: V.cur }); }
      const off = []; let settled = seen[0].t + 0.7;
      for (let i = 1; i < seen.length; i++) {
        const a = seen[i - 1], b = seen[i];
        if (b.el !== a.el || b.vt < a.vt - 0.02 || b.vt > a.vt + 0.4) { settled = b.t + 0.7; continue; }
        if (b.t < settled) continue;
        for (const m of marks) if (a.vt < m && b.vt >= m) { const tc = a.t + ((m - a.vt) / (b.vt - a.vt)) * (b.t - a.t); off.push(tc - Math.round(tc * 2) / 2); }
      }
      const size = off.map(Math.abs).sort((p, q) => p - q), ms = (x) => Math.round(x * 1000) + ' ms';
      T.assert(off.length >= 6 && size[size.length >> 1] < 0.045 && size[size.length - 1] < 0.12, off.length + ' marks seen, off by ' + ms(size[size.length >> 1] || 0) + ' typically, ' + ms(size[size.length - 1] || 0) + ' at worst: ' + off.map((x) => Math.round(x * 1000)).join(' '));
    }, seconds, gap);
  }]),

  ['warp: speeds stay near the limits (the steering adds 30% at most)', async ({ page }) => {
    await page(async () => {
      await T.marked({ seconds: 9, marks: [15, 75, 135, 195, 255] });   // 2 s apart: with one mark per beat that needs 4x
      const run = async (frames, what) => {
        S.warpMode = 'exact'; applySettings(); T.marks(frames); A.seek(0.1); V.reset(); await T.sleep(700);
        let lo = 99, hi = 0; const seen = [];
        for (const end = performance.now() + 4000; performance.now() < end;) {
          await new Promise(requestAnimationFrame);
          const el = V.els[V.cur], s = V.slot[V.cur];
          if (s.plan && !el.paused) { lo = Math.min(lo, el.playbackRate); hi = Math.max(hi, el.playbackRate); seen.push({ now: performance.now() / 1000, vt: el.currentTime, el: V.cur }); }
        }
        T.assert(seen.length > 60, what + ': no warped clip was seen playing');
        const planned = planSpeed(V.slot[V.cur].plan, A.now(), 1);
        T.assert(planned <= S.warpMax && planned >= S.warpMin, what + ': the planned speed is ' + planned.toFixed(2));
        T.assert(hi <= S.warpMax * 1.3 + 0.001 && lo >= S.warpMin * 0.7 - 0.001, what + ': the speed went from ' + lo.toFixed(2) + ' to ' + hi.toFixed(2) + ' (limits ' + S.warpMin + ' to ' + S.warpMax + ')');
      };
      // the export steps its own copy of the video clock: the same limits hold there
      const exported = (frames, what) => {
        T.marks(frames);
        const p = makePlan(videos[0], B[0], B[0] + 4), step = expStepper({ plan: p, dur: 9, vt0: p.startVT, t0: B[0] });
        let last = step(B[0]), hi = 0, lo = 99;
        for (let i = 1; i < 90; i++) { const vt = step(B[0] + i / 30), r = (vt - last) * 30; last = vt; if (r > 0.001 && r < 6) { hi = Math.max(hi, r); lo = Math.min(lo, r); } }
        T.assert(hi <= S.warpMax * 1.3 + 0.001 && lo >= S.warpMin * 0.7 - 0.001, what + ' in the export: the speed went from ' + lo.toFixed(2) + ' to ' + hi.toFixed(2));
      };
      const fast = [15, 75, 135, 195, 255], slow = Array.from({ length: 40 }, (_, i) => 20 + i * 5);
      await run(fast, 'marks far apart'); exported(fast, 'marks far apart');
      await run(slow, 'marks close together'); exported(slow, 'marks close together');
    });
  }],

  ['beat bar: each beat is at the marker when it hits, and on time on the way there (every layout and mirror mode)', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); await T.sleep(200);
      Object.assign(S, { showBar: true, lookahead: 2, barCurve: 'linear', barDepth: 'off', barPath: 'straight', barAnim: 'none', barCol: 'fixed', barHit: 'fade', barHitMs: 0, barReact: 'off', barSize: 100, barSz0: 100, barSz1: 100, barSz2: 100,
        barSh0: 'circle', barSh1: 'circle', barSh2: 'circle', barMSh: 'circle', barC0: '#00ff00', barC1: '#00ff00', barC2: '#00ff00', barMMode: 'custom', barMCol: '#ff0000', barOutCol: '#ff0000', barOutline: false, barGlow: 0, barBurst: 'off', barGhost: false,
        barTrail: 'off', barTicks: false, barCues: false, barCount: 'off', barRing: 'off', barCdRing: false, barLine: 'none', barShade: 0, barPanel: 'off', barLines: false });
      const ht = HT, hk = HK;
      const green = (r, g, b) => g > 180 && r < 90 && b < 90, red = (r, g, b) => r > 120 && g < 90 && b < 90;
      const picture = (W, H, now, hits, kinds) => {
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
        HT = Float64Array.from(hits); HK = Uint8Array.from(kinds || hits.map(() => 1));
        drawBar(now, g, W, H, -1);
        return g;
      };
      const near = (got, want, what) => T.assert(got && Math.abs(got.x - want.x) <= 3 && Math.abs(got.y - want.y) <= 3, what + ': at ' + (got ? got.x.toFixed(0) + ',' + got.y.toFixed(0) : 'nowhere') + ', expected ' + want.x.toFixed(0) + ',' + want.y.toFixed(0));
      const part = (g, W, H, keep) => T.blob(g, W, H, (r, gg, b, x, y) => green(r, gg, b) && keep(x, y));
      const travel = (what, W, H, hits, kinds, pick, edge, axis) => {   // one beat, seen at three moments: from `edge` to the marker over the lookahead
        const mark = T.blob(picture(W, H, 3, [], []), W, H, red); T.assert(mark, what + ': no marker drawn');
        for (const share of [0, 0.5, 0.8]) {
          const hit = hits[pick], g = picture(W, H, hit - share * S.lookahead, hits, kinds);
          const want = { x: mark.x, y: mark.y }; want[axis] = mark[axis] + (edge - mark[axis]) * share;
          near(part(g, W, H, (x, y) => (share === 0 ? true : (axis === 'x' ? x - mark.x : y - mark.y) * (edge - mark[axis]) > 0)), want, what + ', ' + share * S.lookahead + ' s before the hit');
        }
        const gone = picture(W, H, hits[pick] + 1, hits, kinds);
        T.assert(!T.blob(gone, W, H, green) || hits.length > 1, what + ': the beat is still there a second after its hit');
      };
      const W = 1200;
      Object.assign(S, { barLayout: 'strip', barMirror: 'off', marker: 20 });
      travel('strip', W, 120, [10], [1], 0, W, 'x');
      T.assert(Math.abs(T.blob(picture(W, 120, 3, [], []), W, 120, red).x - W * 0.2) < 3, 'the marker is not where the Marker setting puts it');
      Object.assign(S, { barMirror: 'both', barMeet: 50 });
      travel('mirrored, right half', W, 120, [10], [1], 0, W, 'x');
      travel('mirrored, left half', W, 120, [10], [1], 0, 0, 'x');
      S.barMirror = 'alt';
      travel('alternating, first beat', W, 120, [10, 20], [1, 1], 0, W, 'x');
      travel('alternating, second beat', W, 120, [10, 20], [1, 1], 1, 0, 'x');
      S.barMirror = 'bars';
      travel('bar starts from their own side', W, 120, [10], [2], 0, 0, 'x');
      travel('other beats from the far side', W, 120, [10], [1], 0, W, 'x');
      for (const side of ['left', 'right']) {
        Object.assign(S, { barLayout: 'side', barSide: side, barMirror: 'off', marker: 20 });
        travel('upright on the ' + side, W, 700, [10], [1], 0, 0, 'y');
        Object.assign(S, { barMirror: 'both', barMeet: 50 });
        travel('upright on the ' + side + ', mirrored, from below', W, 700, [10], [1], 0, 700, 'y');
      }
      // rings: the radius shrinks evenly to the marker's
      Object.assign(S, { barLayout: 'circle', barMirror: 'off' });
      const radius = (g, test) => { const d = g.getImageData(0, 0, 800, 800).data; let sum = 0, n = 0; for (let y = 0; y < 800; y++) for (let x = 0; x < 800; x++) { const p = (y * 800 + x) * 4; if (d[p + 3] > 90 && test(d[p], d[p + 1], d[p + 2])) { const w = d[p + 3]; sum += w * Math.hypot(x + 0.5 - 400, y + 0.5 - 400); n += w; } } return n ? sum / n : NaN; };
      const faint = (r, g, b) => g > 150 && r < 100 && b < 100;   // (above: only the outlines, not the marker's faint filling)
      const marker = radius(picture(800, 800, 3, [], []), red), at = (dt) => radius(picture(800, 800, 10 - dt, [10]), faint);
      const r0 = at(0), r1 = at(0.4), r2 = at(1), r3 = at(1.6);
      T.assert(Math.abs(r0 - marker) < 4, 'rings: the beat hits at radius ' + r0.toFixed(1) + ', the marker is at ' + marker.toFixed(1));
      T.assert(r3 > r0 + 60 && Math.abs(r2 - (r1 + r3) / 2) < 5 && Math.abs((r2 - r0) / (r3 - r0) - 1 / 1.6) < 0.05, 'rings: not closing in evenly: ' + [r0, r1, r2, r3].map((x) => x.toFixed(0)));
      HT = ht; HK = hk;
    });
  }],

  ['beat bar on screen: it follows the sound that is heard, with the sync delay', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); await T.sleep(200);
      Object.assign(S, { showBar: true, barLayout: 'strip', barMirror: 'off', marker: 20, lookahead: 2, barC1: '#00ff00', barOutline: false, barGlow: 0, barMMode: 'custom', barMCol: '#ff0000', barBurst: 'off', barTrail: 'off', barLine: 'none', barShade: 0, barPanel: 'off', barRing: 'off', barCdRing: false, barSh1: 'circle', barHit: 'fade', barCurve: 'linear', barDepth: 'off', barPath: 'straight', barCol: 'fixed', barAnim: 'none' });
      applySettings(); A.seek(9); await T.sleep(100);
      const look = async (latency) => {
        S.latency = latency; applySettings(); HT = Float64Array.of(10); HK = Uint8Array.of(1); await T.sleep(150);
        const c = $('bar'), t = document.createElement('canvas'); t.width = c.clientWidth; t.height = c.clientHeight; const g = t.getContext('2d', { willReadFrequently: true });
        g.drawImage(c, 0, 0, t.width, t.height);
        const beat = T.blob(g, t.width, t.height, (r, gg, b) => gg > 180 && r < 90 && b < 90);
        T.assert(beat, 'no beat on the bar');
        return { x: beat.x, mx: t.width * 0.2, pps: (t.width * 0.8) / 2 };
      };
      const device = A.ctx.outputLatency || A.ctx.baseLatency || 0;
      for (const ms of [0, 300]) {
        const s = await look(ms), heard = 9 - device + ms / 1000, want = s.mx + s.pps * (10 - heard);
        T.assert(Math.abs(s.x - want) < 6, 'sync delay ' + ms + ' ms: the beat is at ' + s.x.toFixed(0) + ', expected ' + want.toFixed(0));
      }
      S.latency = 0; applySettings();
    });
  }],

  ['countdown: the numbers change on the beats and 0 lands on the chosen one (beats, seconds, cue, between beats, playing)', async ({ page }) => {
    await page(async () => {
      await T.start(); T.stop(); await T.sleep(200);
      const shown = () => (getComputedStyle($('cdNum')).display === 'none' ? '' : $('cdNum').textContent);
      const at = async (t) => { A.seek(t + A.lat()); await T.sleep(90); return shown(); };
      const Tz = Math.round(B[16] * 2) / 2;
      const expect = async (what, list) => { for (const [dt, want] of list) { const got = await at(Tz + dt); T.assert(got === want, what + ', ' + dt + ' s from the target: shows "' + got + '", expected "' + want + '"'); } };
      const set = (more) => { const c = cdCfg(true); Object.assign(c, { on: true, len: 4, step: 1, mode: 'count', zero: true, msg: '', target: B[16] }, more); cdSync(); };
      const beats = [[-2.1, ''], [-1.9, '4'], [-1.4, '3'], [-0.9, '2'], [-0.4, '1'], [-0.06, '1'], [0.06, '0'], [1.5, '']];
      set({}); await expect('counting beats', beats);
      set({ zero: false }); await expect('without the 0', [[-0.06, '1'], [0.1, '']]);
      set({ mode: 'secs', len: 3 }); await expect('counting seconds', [[-3.1, ''], [-2.9, '3'], [-1.9, '2'], [-0.9, '1'], [-0.06, '1'], [0.06, '0']]);
      set({ target: B[16] + (B[17] - B[16]) / 2 }); await expect('a target between beats', [[-0.3, '2'], [0.19, '1'], [0.31, '0']]);
      set({ on: false });
      secEdit(() => { M.cues = [{ id: 'cd', t: B[16], type: 'countdown', len: 4, step: 1, mode: 'count', zero: true }]; });
      await expect('a countdown cue', beats);
      secEdit(() => { delete M.cues; });
      set({}); A.seek(Tz - 2.4); await T.sleep(100); togglePlay();
      const first = new Map();
      for (const end = performance.now() + 2900; performance.now() < end;) { await new Promise(requestAnimationFrame); const s = shown(); if (s && !first.has(s)) first.set(s, A.now() - Tz); }
      T.stop();
      [['4', -2], ['3', -1.5], ['2', -1], ['1', -0.5], ['0', 0]].forEach(([n, want]) => T.assert(first.has(n) && first.get(n) > want - 0.035 && first.get(n) < want + 0.06, 'playing: "' + n + '" came ' + (first.has(n) ? Math.round((first.get(n) - want) * 1000) + ' ms late' : 'never')));
    });
  }],

  ['playing: seeking and looping keep the sound, the clips and the cuts together', async ({ page }) => {
    await page(async () => {
      await T.start(); S.shuffle = false; S.cutN = 2; applySettings();
      const an = A.ctx.createAnalyser(); an.fftSize = 32768; A.songBus.connect(an);
      const data = new Float32Array(an.fftSize);
      // the thumps in the last 0.7 s of sound, as positions in the song: they belong on the half seconds, the loud ones on the even seconds
      const listen = (what, loop) => {
        an.getFloatTimeDomainData(data);
        const raw = A.raw(), sr = A.ctx.sampleRate, found = T.onsets(data, sr);
        T.assert(found.length, what + ': nothing is sounding');
        for (const [at, peak] of found) {
          let t = raw - (data.length / sr - at);
          if (loop && t < loop[0]) t += loop[1] - loop[0];
          T.assert(Math.abs(t - Math.round(t * 2) / 2) < 0.035, what + ': the sound is ' + Math.round((t - Math.round(t * 2) / 2) * 1000) + ' ms off the position shown');
          const loud = peak / S.volume > 0.001 && peak > 0.72;
          T.assert(loud === (mod(Math.round(t * 2), 4) === 0), what + ': the wrong part of the song is sounding at ' + t.toFixed(2) + ' s (peak ' + peak.toFixed(2) + ')');
        }
      };
      const moving = async (what) => {
        const before = V.log.length, a = V.els[V.cur].currentTime; await T.sleep(250);
        T.assert(V.els[V.cur].currentTime !== a && !V.els[V.cur].paused, what + ': the clip is not playing');
        await T.sleep(1200);
        const cuts = V.log.slice(before);
        T.assert(cuts.length >= 1, what + ': no cuts any more');
        cuts.forEach((c) => T.assert(Math.abs(c.beat - Math.round(c.beat * 2) / 2) < 0.02 && Math.abs(c.err_ms) < 60, what + ': a cut at ' + c.beat.toFixed(3) + ' s, ' + c.err_ms + ' ms late'));
      };
      await T.sleep(900); listen('at the start');
      A.seek(10.3); V.reset(); await moving('after a seek'); listen('after a seek');
      A.seek(1.2); V.reset(); await moving('after seeking back'); listen('after seeking back');
      A.setLoop({ a: 2, b: 5 }); A.seek(3.7); V.reset();
      for (const k of [1, 2, 3]) {
        await T.sleep(1100);
        T.assert(A.raw() >= 2 && A.raw() < 5, 'the loop was left: ' + A.raw().toFixed(2));
        listen('looping, look ' + k, [2, 5]);
      }
      await moving('looping');
    });
  }],

  ['playing: crossfade, the queue and going back', async ({ page }) => {
    await page(async () => {
      await T.start({ songs: 3 }); S.shuffle = false; S.xfade = 3; applySettings();
      A.seek(A.buf.duration - 4.5); V.reset();
      const from = curSong, started = performance.now(); let switched = null, both = 0;
      for (let i = 0; i < 60; i++) {
        await T.sleep(100);
        if (curSong !== from && switched == null) switched = (performance.now() - started) / 1000;
        if (A.tails.length) both += 0.1;
      }
      T.assert(curSong === (from + 1) % 3 && switched > 1.1 && switched < 2.2, 'the next song came after ' + switched + ' s, expected about 1.5');
      T.assert(both > 2.2 && both < 3.9 && !A.tails.length, 'the songs overlapped for ' + both.toFixed(1) + ' s');
      T.assert(!V.els[V.cur].paused, 'the clips stopped at the song change');
      A.seek(A.buf.duration - 3.5); await T.until(() => A.tails.length, 'the next crossfade', 6000); A.seek(1);
      T.assert(!A.tails.length, 'the old song goes on sounding after a seek');
      // the queue
      S.xfade = 0; applySettings(); renderLib();
      const here = curSong, queued = (here + 2) % 3;
      document.querySelectorAll('.qb')[queued].click();
      T.assert(QUEUE.length === 1 && QUEUE[0] === songs[queued], 'the + button did not queue the song');
      A.seek(A.buf.duration - 0.6);
      await T.until(() => curSong === queued && A.playing && loadingTok !== loadTok, 'the queued song', 6000);
      T.assert(!QUEUE.length, 'the song stayed in the queue');
      await T.sleep(300); prevSong();
      await T.until(() => curSong === here && A.playing && loadingTok !== loadTok, 'the song before', 6000);
    });
  }],

  ['playing: a clip with sound ducks the song, a silent one does not', async ({ page }) => {
    await page(async () => {
      await T.marked({ tone: 1000 }); T.marks([]); V.onSeek(); V.reset();   // (the marks are taken away behind the app's back: tell the player)
      const an = A.ctx.createAnalyser(); an.fftSize = 2048; A.cgain.connect(an);
      const data = new Float32Array(an.fftSize);
      const clipSound = () => { an.getFloatTimeDomainData(data); return data.reduce((m, x) => Math.max(m, Math.abs(x)), 0); };
      const set = async (level) => { S.clipAudio = level; S.clipDuck = 60; applySettings(); await T.sleep(900); return { clip: clipSound(), song: A.songBus.gain.value }; };
      let s = await set(100);
      T.assert(s.clip > 0.2 * S.volume && Math.abs(s.song - 0.4) < 0.05, 'clip audio on: clip ' + s.clip.toFixed(2) + ', song at ' + s.song.toFixed(2));
      s = await set(50);
      T.assert(s.clip > 0.1 * S.volume && s.clip < 0.4 * S.volume && Math.abs(s.song - 0.7) < 0.05, 'clip audio at half: clip ' + s.clip.toFixed(2) + ', song at ' + s.song.toFixed(2));
      s = await set(0);
      T.assert(s.clip < 0.01 && s.song > 0.97, 'clip audio off: clip ' + s.clip.toFixed(2) + ', song at ' + s.song.toFixed(2));
      await set(100); togglePlay(); await T.sleep(500);
      T.assert(clipSound() < 0.01, 'the clip goes on sounding while paused');
      togglePlay();
      // a clip without a sound track
      await removeLib('video', videos.slice());
      T.put('inVidFiles', [await T.clip('mute' + Date.now().toString(36), 100)]);
      await T.until(() => V.started && V.slot[V.cur].clip && !V.els[V.cur].paused, 'the silent clip to play');
      s = await set(100);
      T.assert(s.clip < 0.01 && s.song > 0.97, 'a silent clip ducked the song to ' + s.song.toFixed(2));
    });
  }],

  ['export timing: beats in the sound and marks on screen stay together through an excerpt', async ({ page }) => {
    await page(async () => {
      await T.marked(); T.stop();
      Object.assign(S, { showBar: false, fx: 'none', npOn: false, viz: 'off', trans: 'none', clipAudio: 0, bg: 'black' }); applySettings();
      const R0 = 3.25, R1 = 9.25;
      show('expPanel'); $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input')); $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input')); $('expFrom').value = R0; $('expTo').value = R1; await T.sleep(200);
      let blob = null; await expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
      T.assert(blob, 'no video was written: ' + $('expPhase').textContent);
      const thumps = []; for (let t = Math.ceil(R0 * 2) / 2; t < R1 - 0.1; t += 0.5) thumps.push(t - R0);
      // the sound
      const sound = await A.ctx.decodeAudioData(await blob.arrayBuffer());
      const heard = T.onsets(sound.getChannelData(0), sound.sampleRate).map(([at]) => at);
      thumps.forEach((t) => T.assert(heard.some((h) => Math.abs(h - t) < 0.015), 'the sound: no thump at ' + t.toFixed(2) + ' s of the video (nearest ' + heard.reduce((a, h) => (Math.abs(h - t) < Math.abs(a - t) ? h : a), 99).toFixed(3) + ')'));
      // the picture: the frames where a white flash (a mark) begins
      const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob);
      await T.until(() => v.readyState >= 2, 'the exported file to open');
      const c = document.createElement('canvas'); c.width = 32; c.height = 18; const g = c.getContext('2d', { willReadFrequently: true });
      const flashes = []; let was = false;
      for (let i = 0; i < Math.round((R1 - R0) * 30); i++) {
        await new Promise((r) => { v.onseeked = r; v.currentTime = (i + 0.5) / 30; });
        g.drawImage(v, 0, 0, 32, 18); const white = g.getImageData(16, 9, 1, 1).data[0] > 128;
        if (white && !was && i) flashes.push(i / 30);
        was = white;
      }
      const list = flashes.map((f) => f.toFixed(2)).join(' ');
      thumps.forEach((t) => T.assert(flashes.some((f) => f - t > -0.02 && f - t < 0.05), 'the picture: no mark on screen at ' + t.toFixed(2) + ' s (marks at ' + list + ')'));
      flashes.forEach((f) => T.assert(Math.abs(f + R0 - Math.round((f + R0) * 2) / 2) < 0.06, 'the picture: a mark between the beats at ' + f.toFixed(2) + ' s (marks at ' + list + ')'));
    });
  }],

  ['export timing: clip sound is in the video when it is switched on', async ({ page }) => {
    await page(async () => {
      await T.marked({ tone: 1000 }); T.stop(); T.marks([]);
      Object.assign(S, { showBar: false, npOn: false, viz: 'off', clipDuck: 100 }); applySettings();
      show('expPanel'); $('expRes').value = '720'; $('expRes').dispatchEvent(new Event('input')); $('expPart').value = 'range'; $('expPart').dispatchEvent(new Event('input')); $('expFrom').value = 2; $('expTo').value = 5; await T.sleep(200);
      const tone = async (level) => {
        S.clipAudio = level; applySettings();
        let blob = null; await expStart({ noPicker: true, seed: 5, sink: async (b) => { blob = b; return 'ok'; } });
        T.assert(blob, 'no video was written: ' + $('expPhase').textContent);
        const s = await A.ctx.decodeAudioData(await blob.arrayBuffer()), d = s.getChannelData(0), w = (2 * Math.PI * 1000) / s.sampleRate, from = Math.floor(0.6 * s.sampleRate), n = s.sampleRate;
        let re = 0, im = 0; for (let i = from; i < from + n; i++) { re += d[i] * Math.cos(w * i); im += d[i] * Math.sin(w * i); }
        return (2 * Math.hypot(re, im)) / n;   // the strength of the clip's 1000 Hz tone
      };
      const on = await tone(100), off = await tone(0);
      T.assert(on > 0.15 * S.volume && off < 0.02, 'the clip tone in the export: ' + on.toFixed(3) + ' with clip audio on, ' + off.toFixed(3) + ' with it off');
    });
  }],
  ['painting single beats: cuts, video speed and patterns', async ({ page }) => {
    await page(async () => {
      await T.marked(); T.stop();
      const v = videos[0]; EXP.meta.set(v, { dur: 6, w: 320, h: 180 });
      M.down = 0; derive();
      T.assert(M.bar === 4 && B.length > 32, 'the test song is not the expected 4/4 grid: ' + M.bar + ' ' + B.length);
      const plan = () => expBuild(0, BT(32), 7).segs;
      const cuts = () => plan().slice(1).map((s) => +beatPos(s.t0, 0.02).toFixed(2)).filter((k) => k < 31);
      const paint = (lane, list) => {   // list: [first beat, last beat, value]
        delete M[lane]; mapChanged();
        for (const [a, b, val] of list) {
          if (lane === 'speeds') { $('edSpd').value = String(val); applySpeeds(a, b, false); } else { $('edCut').value = String(val); applyCuts(a, b, false); }
        }
      };
      const same = (got, want, what) => T.assert(got.join() === want.join(), what + ': cuts at beats ' + got.join(' ') + ', expected ' + want.join(' '));
      const onMarks = (what, from, to, clips = plan()) => {   // on every beat in the range, a mark of the video is on screen
        for (let k = from; k <= to; k++) {
          const s = clips.filter((x) => x.t0 <= B[k] + 0.001).pop(), vt = vtAt(s.plan, B[k]);
          T.assert(v.vm.some((m) => Math.abs(m - vt) < 0.025), what + ': at beat ' + k + ' the video is at ' + vt.toFixed(3) + ', between marks');
        }
      };
      const marksPassed = (clips, a, b) => { const s = clips.filter((x) => x.t0 <= B[a] + 0.001).pop(), i = (t) => v.vm.findIndex((m) => Math.abs(m - vtAt(s.plan, t)) < 0.025); return i(B[b]) - i(B[a]); };
      const bySetting = {};
      for (const n of [4, 16]) { S.cutN = n; delete M.speeds; delete M.sections; mapChanged(); bySetting[n] = cuts(); }
      for (const n of [4, 16]) for (const at of [8, 9, 11]) {   // one beat at double speed, then normal again
        S.cutN = n; paint('speeds', [[at, at, 2]]);
        T.assert(M.speeds.length === 1 && M.speeds[0].b === (at === 8 || at === 11 ? 1 : 1), 'a single beat is not marked as one: ' + JSON.stringify(M.speeds));
        same(cuts(), bySetting[n], '2x on beat ' + at + ', clips of ' + n + ' beats (a single beat must not cut)');
        onMarks('2x on beat ' + at + ', clips of ' + n, 1, 30);
      }
      S.cutN = 16; paint('speeds', [[9, 9, 2]]);
      let c = plan();
      T.assert(marksPassed(c, 9, 10) === 2 && marksPassed(c, 10, 11) === 1 && marksPassed(c, 8, 9) === 1, 'the video passes ' + [marksPassed(c, 8, 9), marksPassed(c, 9, 10), marksPassed(c, 10, 11)] + ' marks on beats 8, 9, 10 instead of 1, 2, 1');
      S.cutN = 4; paint('speeds', [[9, 9, 1.5]]);
      same(cuts(), bySetting[4].concat(10).sort((a, b) => a - b), '1.5x on one beat leaves the video between beats, so it cuts after it'); onMarks('after 1.5x', 10, 30);
      paint('speeds', [[9, 10, 0.5]]); same(cuts(), bySetting[4], 'half speed over two beats comes out even, so no cut'); onMarks('after half speed', 11, 30);
      paint('speeds', [[9, 9, 1.5], [10, 10, 1.5]]); same(cuts(), bySetting[4], '1.5x over two beats');
      paint('speeds', [[8, 11, 2]]);
      T.assert(!M.speeds[0].b, 'a whole bar is marked as single beats'); same(cuts(), Array.from(new Set(bySetting[4].concat([8, 10, 12]))).sort((a, b) => a - b), 'a whole bar at 2x cuts as before (two clips of 4 video beats)');

      // cut length on one beat in the middle of a bar: the later cuts stay where they were
      delete M.speeds;
      for (const n of [4, 16]) { S.cutN = n; paint('sections', [[9, 9, 1]]); same(cuts(), Array.from(new Set(bySetting[n].concat(9, 10))).sort((a, b) => a - b), 'clips of 1 beat on beat 9 only, otherwise ' + n); }
      S.cutN = 4; paint('sections', [[9, 9, 1], [21, 22, 2]]);
      same(cuts(), Array.from(new Set(bySetting[4].concat(9, 10, 21, 23))).sort((a, b) => a - b), 'two short stretches');

      // the same beat painted in every bar, from the very first: the cuts in between stay (also after a long stretch of another length)
      const each = (from, val) => { const list = []; for (let k = from; k < 30; k += 4) list.push([k, k, val]); return list; };
      const union = (...lists) => Array.from(new Set([].concat(...lists))).filter((k) => k >= 0 && k < 31).sort((a, b) => a - b);
      paint('sections', each(1, 1)); same(cuts(), union(bySetting[4], each(1, 1).map((x) => x[0]), each(1, 1).map((x) => x[0] + 1)), 'one beat of every bar');
      paint('sections', [[0, 7, 8], ...each(9, 1)]); same(cuts(), union([0, 8, 12, 16, 20, 24, 28], each(9, 1).map((x) => x[0]), each(9, 1).map((x) => x[0] + 1)), 'one beat of every bar after two bars of 8');
      delete M.sections;
      // a group on one beat: the clip changes at its start and end, and the next regular cut stays
      const group = (a, b) => { delete M.groups; paintLane('groups', 'tag', a, b, false, 'x'); };
      S.cutN = 4; group(10, 10); same(cuts(), union(bySetting[4], [10, 11]), 'a group on beat 10');
      S.cutN = 16; group(9, 9); same(cuts(), union(bySetting[16], [9, 10]), 'a group on beat 9, clips of 16');
      S.cutN = 4; group(8, 11); same(cuts(), bySetting[4], 'a group on a whole bar');
      group(10, 10); T.assert(cleanSongMap(JSON.parse(JSON.stringify(M))).groups[0].b === 1, 'a group on one beat loses its mark in an export or a backup');
      delete M.groups; mapChanged();

      // moving the bar start afterwards: paint over whole bars stays on bar lines, single beats stay where they are
      S.cutN = 4; paint('sections', [[8, 11, 2], [17, 17, 1]]);
      M.down = mod(M.down + 1, 4); derive();
      const starts = SEG.map((g) => g.s);
      T.assert(starts.includes(9) && starts.includes(13) && starts.includes(17) && starts.includes(18) && !starts.includes(8), 'after moving the bar start the stretches begin at beats ' + starts.join(' '));
      M.down = mod(M.down - 1, 4); delete M.sections; mapChanged();

      // a clip that plays through, and one whose marks go on the beat bar's hits
      S.cutN = 0; paint('speeds', [[8, 8, 2]]);
      c = plan(); T.assert(c[0].plan && marksPassed(c, 8, 9) === 2 && marksPassed(c, 9, 10) === 1, 'a clip that plays through does not speed up for the beat'); onMarks('play through', 1, 11, c);
      S.cutN = 16; T.marks(T.MARKS, { land: 'hits' });
      c = plan(); T.assert(marksPassed(c, 8, 9) === 2 && marksPassed(c, 9, 10) === 1, 'a clip landing on hits does not speed up for the beat'); onMarks('hits', 1, 14, c);
      delete M.speeds; T.marks(T.MARKS); mapChanged();

      // a pattern on one beat
      const before = HT.length, k = PAT_KEYS.indexOf('sixteenths');
      ED.pat = PAT_KEYS[k]; applyPaint(9, 9, false);
      T.assert(HT.length === before + 3 && M.patterns.length === 1 && M.patterns[0].b === 1, 'one beat of sixteenths adds ' + (HT.length - before) + ' hits');
      const kept = cleanSongMap(JSON.parse(JSON.stringify(M)));
      T.assert(kept && kept.patterns[0].b === 1, 'the mark for a single beat is lost in an export or a backup');
      applyPaint(9, 9, true); T.assert(HT.length === before && !M.patterns.length, 'clearing the beat leaves hits behind');
    });
  }],

  ['painting with the mouse: a drag paints bars, Shift+drag single beats', async ({ page, drag }) => {
    await page(async () => { await T.start(); T.stop(); M.down = 0; derive(); edToggle(true); await T.sleep(400); ED.fit = false; ED.follow = false; ED.pps = 60; ED.t0 = 0; await T.sleep(200); });
    const at = (lane, beat) => page((lane, beat) => {
      const r = edc.getBoundingClientRect(), x = xOf((B[beat] + B[beat + 1]) / 2), y = (LN[lane][0] + LN[lane][1]) / 2;
      T.assert(laneAt(y) === lane, 'no lane ' + lane);
      return [r.left + x, r.top + y, xOf(B[1]) - xOf(B[0])];
    }, lane, beat);
    const dragBeats = async (lane, a, b, mod) => { const p = await at(lane, a); await drag(p[0], p[1], [(b - a) * p[2] / 2, (b - a) * p[2]], mod); };
    const beats = (key, vk) => page((key, vk) => { const v = beatVals(key, vk), out = []; v.forEach((x, i) => { if (x != null) out.push(i); }); return out.join(' '); }, key, vk);
    const check = async (key, vk, want, what) => { const got = await beats(key, vk); if (got !== want) await page((m) => { throw new Error(m); }, what + ': painted beats ' + got + ', expected ' + want); };
    await page(() => { $('edSpd').value = '2'; $('edLook').value = 'gray'; $('edCut').value = '1'; ED.pat = 'eighths'; });
    await dragBeats('spd', 5, 6); await check('speeds', 'f', '4 5 6 7', 'a plain drag');
    await dragBeats('spd', 9, 9, { shift: true }); await check('speeds', 'f', '4 5 6 7 9', 'Shift+drag');
    await dragBeats('spd', 13, 13); await check('speeds', 'f', '4 5 6 7 9 12 13 14 15', 'a later plain drag keeps the single beat');
    await dragBeats('spd', 5, 6, { shift: true, right: true }); await check('speeds', 'f', '4 7 9 12 13 14 15', 'Shift+right-drag clears beats');
    await page(() => edUndo()); await check('speeds', 'f', '4 5 6 7 9 12 13 14 15', 'Undo');
    for (const [lane, key, vk] of [['cut', 'sections', 'cut'], ['look', 'looks', 'look'], ['pat', 'patterns', 'pat']]) {
      await dragBeats(lane, 10, 11, { shift: true }); await check(key, vk, '10 11', 'Shift+drag on the ' + lane + ' lane');
      await dragBeats(lane, 17, 17); await check(key, vk, '10 11 16 17 18 19', 'a plain drag on the ' + lane + ' lane');
    }
    await page(() => { T.assert(!M.looks.some((x) => x.b), 'looks carry the single-beat mark they do not need'); });
  }],
];
