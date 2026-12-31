/* <export-sim> */
/* ============================================================ video export, part 3: planning the cuts offline */
var EXP = { busy: false, cancel: false, urls: new Map(), meta: new Map(), okPhotos: new WeakSet() };
function expRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function expUrl(clip) { let u = EXP.urls.get(clip); if (!u) { u = URL.createObjectURL(clip.file); EXP.urls.set(clip, u); } return u; }
function expTrueDur(v) {   // a recorded or streamed WebM does not say how long it is: going to its far end makes the browser find out
  if (v.duration !== Infinity) return Promise.resolve();
  return new Promise((res) => {
    const tm = setTimeout(fin, 6000); function fin() { clearTimeout(tm); v.removeEventListener('durationchange', look); res(); }
    function look() { if (isFinite(v.duration)) fin(); }
    v.addEventListener('durationchange', look); v.currentTime = 1e9;
  });
}
function expLoadMeta(clip, url) {   // -> {dur, w, h}, or null when this browser cannot play the file
  if (clip.photo) return Promise.resolve({ photo: true });   // (a photo is read when it is drawn: decoding a whole photo library up front would take far too long)
  return new Promise((res) => {
    const v = document.createElement('video'); v.muted = true; v.preload = 'metadata'; let done = false;
    const fin = (r) => { if (done) return; done = true; clearTimeout(tm); v.onloadedmetadata = v.onerror = null; v.removeAttribute('src'); v.load(); res(r); };
    const tm = setTimeout(() => fin(undefined), 8000);   // too slow this time: not remembered as unplayable
    v.onloadedmetadata = () => expTrueDur(v).then(() => fin(isFinite(v.duration) && v.duration > 0.1 && v.videoWidth ? { dur: v.duration, w: v.videoWidth, h: v.videoHeight } : null));
    v.onerror = () => fin(null);
    v.src = url || expUrl(clip);
  });
}
async function expPreflight(progress) {   // duration and size of every clip that could be picked
  let list = videos.filter((v) => !v.bad && !EXP.meta.has(v)), n = 0; const total = list.length, again = [];
  const work = async (last) => { while (list.length) { const c = list.shift(), m = await expLoadMeta(c); if (m === null && !last) again.push(c); else { if (m !== undefined) EXP.meta.set(c, m); progress && progress(++n); } if (EXP.cancel) return; } };
  await Promise.all([work(), work(), work(), work()]);
  if (again.length && !EXP.cancel) { await sleep(400); list = again.slice(); await Promise.all([work(1), work(1), work(1), work(1)]); }   // (a file can fail to be read just once: only a second failure counts)
  return total;
}
async function expPlanChecked(R1, seed, ui, stop) {   // plan the cuts; a photo the plan uses that cannot be read is left out and the cuts are planned again, before anything is rendered
  for (;;) {
    if (ordOn()) { ORDER.slow.clear(); await ordOpen(M.order, R1, { url: expUrl, stop: () => EXP.cancel, progress: (n) => ui.phase('Checking the video clips… ' + n) }); stop(); }   // (only the clips that are used)
    const plan = expBuild(0, R1, seed), todo = [...new Set(plan.segs.filter((s) => s.photo && !EXP.okPhotos.has(s.clip)).map((s) => s.clip))];
    if (!todo.length) return plan;
    ui.phase('Checking the photos…');
    let bad = 0;
    const work = async () => { while (todo.length) { stop(); const c = todo.shift(); try { (await phDecode(c.file)).close(); EXP.okPhotos.add(c); } catch (e) { c.bad = true; bad++; } } };
    await Promise.all([work(), work(), work()]);
    if (!bad) return plan;
    ordStale(); renderVidList();
  }
}
// The cut list: [{t0, clip, dur, w, h, start, plan, loop, pin, len, tr}], t0 = song time the clip appears. It replays the live engine's decisions
// (V.decide / V.afterCut / makePlan) on a virtual clock, with a seeded random generator so the same seed gives the same film.
// A song with a fixed clip order: the clips come from its list, and every cut has its own random numbers (see the clip order part).
function expBuild(R0, R1, seed, order = M && M.order) {
  const sv = { rnd: Math.random, bags: V.bags, last: V.lastClip, warned: V.warnedMarks }, badWas = [];
  for (const v of videos) if (!v.bad && (order ? EXP.meta.get(v) === null || ORDER.slow.has(v) : !EXP.meta.get(v))) { badWas.push(v); v.bad = true; }   // files that would not load stay out of the picks
  Math.random = expRng(seed); V.bags = {}; V.lastClip = null; V.warnedMarks = true;
  try {
    if (order) ordBegin(order);
    const at = (T, k) => (order ? ordAt(T, k) : null);
    const hasB = B.length > 1, segs = [];
    const mk = (d, T0, sure) => {
      if (d.clip.photo) return { clip: d.clip, photo: true, dur: phHold(), t0: T0, start: 0, vt0: 0, plan: null, loop: !!d.loop, pin: d.pin || null, len: d.len || 0 };
      const m = EXP.meta.get(d.clip) || { dur: ordDur(d.clip) }, dur = m.dur, span = d.span, T1 = T0 != null && span != null ? T0 + span : null;
      const plan = sure === false ? null : makePlan(d.clip, T0, T1, d.from);
      let st = 0;
      if (plan) st = Math.min(plan.startVT, Math.max(0, dur - 0.1));
      else if (d.from != null) st = Math.min(d.from % dur, Math.max(0, dur - 0.1));
      else if (d.loop && S.randomStart) { const room = dur - (span || 8) - 0.3; if (room > 0) st = Math.random() * room; }
      return { clip: d.clip, dur, w: m.w, h: m.h, t0: T0, start: st, vt0: st, plan, loop: !!d.loop, pin: d.pin || null, len: d.len || 0 };
    };
    const kp0 = hasB ? beatPos(R0, 0) : -1, pc0 = hasB && R0 > B[0] - 0.35 ? pinAtBeat(kp0) : null;   // (a clip pinned to a first beat that comes later starts there)
    let cur, k = Infinity; const e0 = at(R0, -1);
    if (pc0 && pinCands(pc0.c).length) {   // the song starts inside a pinned clip's range
      cur = mk(V.decide(Math.max(0, kp0)), R0); k = V.afterCut(Math.max(0, kp0), cur);
    } else {
      const d = V.startDecision();
      if (!d.clip) return { segs: [], none: true };
      cur = mk(d, R0, false);
      if (hasB) {   // the same choice the live engine makes when playback starts: the first cut
        const kNow = clamp(lowerBound(B, R0 + 1e-9) - 1, 0, Math.max(0, B.length - 1)), through = nAt(kNow) <= 0;
        let t = R0 + 0.35;
        if (through) t = Math.max(t, R0 + (cur.dur > 0 ? cur.dur - cur.start : 8 * medianInterval()));
        let p = through ? Math.min(V.firstCutAfter(t, true), nextBoundary(kNow, true)) : V.firstCutAfter(t, false);
        const sa = subFrom(R0 + 0.35); if (sa < p) p = sa;
        k = p;
        if (S.useMaps && cur.clip.vm && k < B.length) { const plan = makePlan(cur.clip, R0, BT(k)); if (plan) { cur.plan = plan; cur.start = Math.min(plan.startVT, Math.max(0, cur.dur - 0.1)); cur.vt0 = Math.max(0, plan.startVT); } }
      }
    }
    V.lastClip = cur.clip; segs.push(cur); cur.k = kp0; if (order) { cur.e = e0; ORDER.ctx.prev = cur.clip; }
    const kinds = Object.keys(TRANS_KF);
    let guard = 0;
    while (hasB && Number.isFinite(k) && k >= 0 && k < B.length && BT(k) < R1 - 0.001 && guard++ < 50000) {
      const T0 = BT(k), e = at(T0, k), d = V.decide(k);
      if (!d.clip) break;
      const s = mk(d, T0); V.lastClip = d.clip; s.k = k; if (order) { s.e = e; ORDER.ctx.prev = d.clip; Math.random = expRng(e.r ^ 0x5bd1e995); }   // (prepare() does this live: a clip is not picked twice in a row)
      const trc = transFor(T0); let kind = trc.kind; if (kind === 'random') kind = kinds[Math.floor(Math.random() * kinds.length)];
      s.tr = TRANS_KF[kind] ? kind : null; s.trMs = transMsOf(trc);
      segs.push(s);
      let kn = V.afterCut(k, s); if (!(kn > k + 1e-6)) kn = Math.floor(k + 1e-6) + 1;
      k = kn;
    }
    segs.forEach((s, i) => { s.i = i; s.t1 = i + 1 < segs.length ? segs[i + 1].t0 : Infinity; });
    return { segs, nextCut: hasB && k >= 0 && k < B.length ? BT(k) : -1 };   // nextCut: the first cut after the part that is planned (the beat bar shows it coming)
  } finally { ordEnd(); Math.random = sv.rnd; V.bags = sv.bags; V.lastClip = sv.last; V.warnedMarks = sv.warned; for (const v of badWas) v.bad = false; }
}
// Video time to show at each output frame. Frames are asked for in order; a warped clip follows the same speed control as the live engine (V.warp),
// stepped per frame instead of by playbackRate.
function expStepper(seg) {
  if (seg.photo) return (t) => Math.max(0, t - seg.t0);   // a photo's clock just runs
  const p = seg.plan, dur = seg.dur;
  let pos = seg.vt0, tp = null, rate = 1, lastRaw = 1, lastVt = null;
  return (t) => {
    if (!p) {
      const vt = seg.start + Math.max(0, t - seg.t0);
      return seg.loop ? vt % dur : Math.min(vt, dur - 0.02);
    }
    if (tp != null) pos += rate * (t - tp); else if (t > seg.t0 + 0.001) pos = vtAt(p, t);   // an excerpt that starts in the middle of this clip
    tp = t;
    const vtT = vtAt(p, t);
    if (vtT >= dur - 0.04) return Math.min(pos, dur - 0.04);   // the plan ran out of video: the last frame stays
    let raw = (vtAt(p, t + 0.06) - vtAt(p, t - 0.06)) / 0.12;
    if (!(raw > 0)) raw = lastRaw; lastRaw = raw;
    if (p.rep) { if (lastVt != null && vtT < lastVt - 0.04) pos = vtT; lastVt = vtT; }   // a repeat: back to the start of the part
    const r = clamp(raw, S.warpMin, S.warpMax), clamped = raw < S.warpMin || raw > S.warpMax, err = pos - vtT;
    if ((!clamped || p.cyc) && Math.abs(err) > 0.4) pos = vtT;
    else rate = clamp(r * (1 - clamp(err * 1.5, -0.3, 0.3)), 0.1, 8);
    return Math.min(Math.max(0, pos), dur - 0.02);
  };
}
/* </export-sim> */

