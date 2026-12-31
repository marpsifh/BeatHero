/* ============================================================ video engine */
const V = {   // each slot has a video element and a photo canvas; els[i] is the one in use
  vids: [$('vA'), $('vB')], pics: [phElement($('pA')), phElement($('pB'))], els: [$('vA'), $('vB')], cur: 0, started: false, slot: [{}, {}], nextCutBeat: -1, nextCutPos: -1, nextCutTime: null,
  bags: {}, lastClip: null, tok: 0, log: [],
  fresh() { this.bags = {}; ordStale(); ordSync(); },   // the clips there are to choose from have changed
  pool(grp) {   // the clips that may play: with a group only clips of that group (all clips if none of them can play)
    let ok = videos.filter((v) => !v.bad); if (!ok.length) return { ok, pool: ok, key: '' };
    const pics = picsOn(), marked = S.markedOnly && (ok.some((v) => v.vm) || (pics && ok.some((v) => v.photo)));   // "Only clips with marks" is about videos; pictures have their own switch. All videos play only when the filter would leave nothing to show
    if (!this.warnedMarks) {
      if (S.markedOnly && !marked && ok.some((v) => !v.photo)) { this.warnedMarks = true; this.toast('No video has valid beat marks: playing all videos'); }
      else if (!S.usePics && pics && ok.some((v) => v.photo)) { this.warnedMarks = true; this.toast('No videos loaded, so the pictures are still shown'); }
    }
    ok = ok.filter((v) => (v.photo ? pics : !marked || v.vm));
    let pool = ok, key = '';
    if (grp) { const g = ok.filter((v) => vTags(v).includes(grp)); if (g.length) { pool = g; key = grp; } }
    return { ok, pool, key };
  },
  pick(grp, pinned) {   // next random clip (pinned: for a marker that shows clips of a group)
    if (ORDER.ctx) return ordPick(grp, pinned);
    const { pool, key } = this.pool(grp); if (!pool.length) return null;
    let bag = (this.bags[key] || []).filter((v) => pool.includes(v));   // clips that left the group or stopped playing drop out
    if (!bag.length) bag = pool.slice().sort(() => Math.random() - 0.5);
    let c = bag.pop();
    if (c === this.lastClip && bag.length) { const c2 = bag.pop(); bag.unshift(c); c = c2; }
    this.bags[key] = bag;
    return c;
  },
  toast(t) { setMsg(t); clearTimeout(this.toastT); this.toastT = setTimeout(() => { if ($('msg').textContent === t) setMsg(''); }, 3500); },
  decide(kp) {   // what plays from cut position kp (a beat, or a point between beats): a pinned clip, a clip with its own length, or the next random clip on the section's grid
    const ok = kp >= 0 && kp < B.length, k = Math.floor(kp + 1e-6);
    const pin = ok ? pinAtBeat(kp) : null, cands = pin ? pinCands(pin.c) : [], pc = cands.length ? (pin.c.group ? this.pick(pin.c.group, true) : cands[0]) : null;
    if (pc) {
      this.lastClip = pc;
      const end = pin.end;
      return { clip: pc, end, span: end < B.length ? BT(end) - BT(kp) : B[B.length - 1] - BT(kp) + medianInterval(), loop: true, pin, from: pin.c.from != null ? pin.c.from + (kp > pin.k + 1e-6 ? BT(kp) - BT(pin.k) : 0) : null };
    }
    const clip = this.pick(ok ? groupAtTime(BT(kp) + 0.001) : null);
    if (!clip) return { clip: null };
    if (!ok) return { clip, end: null, span: null, loop: nAtBeat(k) > 0 };
    const len = clip.map && clip.map.len > 0 ? clip.map.len : 0;
    if (len > 0) { const end = Math.min(kp + len / fAt(kp), nextBoundary(kp));   // (a clip's own length counts in the lane's beats inside a Video speed section)
      return { clip, end, span: end < B.length ? BT(end) - BT(kp) : len * medianInterval(), loop: true, len }; }
    const n = nAt(k);
    if (n <= 0) return { clip, end: null, span: null, loop: false };
    const k2 = Math.min(this.gridAfter(k), subAfter(kp), laneSubAfter(kp, true));
    return { clip, end: k2, span: k2 < B.length ? BT(k2) - BT(kp) : n * medianInterval(), loop: true };
  },
  startDecision() { return { clip: this.pick(), end: null, span: 8, loop: nAtBeat(-1) > 0 }; },
  prepare(i, d) {
    d = d || (ordOn() ? ordNext() : this.decide(this.nextCutPos));
    const clip = d.clip, span = d.span, s = this.slot[i], vid = this.vids[i], pic = this.pics[i];
    const el = clip && clip.photo ? pic : vid;
    if (this.els[i] !== el) this.els[i].classList.remove('on');
    this.els[i] = el;
    const T0 = d.seg ? d.seg.t0 : this.nextCutPos >= 0 && this.nextCutPos < B.length ? BT(this.nextCutPos) : null, T1 = T0 != null && span != null ? T0 + span : null;
    vid.pause(); pic.pause(); vid.onloadeddata = vid.onseeked = vid.onerror = null;
    s.seg = d.seg || null; s.at = d.at; s.pv = ORDER.v;
    if (!clip) { s.clip = null; s.ready = false; s.id = ++this.tok; return; }
    const my = ++this.tok; s.id = my; s.clip = clip; s.ready = false; s.failed = false; s.start = 0; s.dur = 0; s.plan = null; s.planTried = T0 != null; s.T0 = T0; s.t0 = performance.now(); this.lastClip = clip; s.pin = d.pin || null; s.len = d.len || 0; s.aRate = 1;
    const old = s.url;
    if (clip.photo) {
      s.url = null;
      if (old) { vid.removeAttribute('src'); vid.load(); URL.revokeObjectURL(old); }   // the video element of this slot lets go of its clip
      this.preparePhoto(pic, s, clip, my, i, d); return;
    }
    s.url = URL.createObjectURL(clip.file);
    el.loop = !!d.loop; el.muted = !this.eg; if (this.eg) el.preservesPitch = false; el.defaultPlaybackRate = 1; el.playbackRate = 1;
    const cannot = () => {
      if (!clip.bad) { clip.bad = true; ordStale(); this.toast('Skipping a video this browser cannot play: ' + clip.name); renderVidList(); }
      s.failed = true; s.ready = false;
    };
    el.onloadeddata = () => {
      if (s.id !== my) return;
      if (!el.videoWidth || el.duration <= 0.1) { cannot(); return; }   // only sound, or a single picture: the export cannot use it either
      clip.flop = 0;
      const du = el.duration; s.dur = isFinite(du) ? du : 0;   // (not d: that is the cut decision)
      let st = 0;
      if (s.seg) {   // a fixed clip order: as planned
        st = ordPlace(s, clip, el);
        if (st > 0.05) el.currentTime = st; else s.ready = true;
        return;
      }
      const plan = makePlan(clip, T0, T1, d.from);
      s.why = plan ? '' : makePlan.why;
      if (plan) { s.plan = plan; st = Math.min(plan.startVT, Math.max(0, s.dur - 0.1)); }
      else if (d.from != null) { st = s.dur > 0 ? Math.min(d.from % s.dur, Math.max(0, s.dur - 0.1)) : 0; }   // a pinned clip's own start point
      else if (d.loop && S.randomStart && s.dur > 0) { const room = s.dur - (span || 8) - 0.3; if (room > 0) st = Math.random() * room; }
      s.start = st;
      if (st > 0.05) el.currentTime = st; else s.ready = true;
    };
    el.onseeked = () => { if (s.id === my && !s.ready && s.start > 0.05) s.ready = true; };
    el.onerror = () => {
      if (s.id !== my) return;
      if (!clip.flop) { this.again(i, d, clip, my); return; }
      cannot();
    };
    el.src = s.url;
    if (old) URL.revokeObjectURL(old);
  },
  again(i, d, clip, my) { clip.flop = 1; setTimeout(() => { if (this.slot[i].id === my) this.prepare(i, d); }, 300); },   // a file can fail to be read just once (a sleeping disk, a network folder): only a second failure counts
  preparePhoto(pic, s, clip, my, i, d) {
    pic.readyState = 0; pic.currentTime = 0; s.dur = phHold();
    phDecode(clip.file).then((bmp) => {
      if (s.id !== my) { bmp.close(); return; }
      phGive(pic, bmp, phVariant(clip, s.T0)); if (s.seg) pic.currentTime = Math.max(0, s.at - s.seg.t0); phDraw(pic, pic.currentTime); s.ready = true; clip.flop = 0;
    }).catch(() => {
      if (s.id !== my) return;
      if (!clip.flop) { this.again(i, d, clip, my); return; }
      if (!clip.bad) { clip.bad = true; ordStale(); this.toast('Skipping a photo this browser cannot read: ' + clip.name); renderVidList(); }
      s.failed = true; s.ready = false;
    });
  },
  stop() {   // the last clip was removed: nothing of it stays on the stage
    for (let i = 0; i < 2; i++) {
      const s = this.slot[i], vid = this.vids[i];
      s.id = ++this.tok; s.clip = null; s.seg = null; s.ready = false; s.plan = null; vid.onloadeddata = vid.onseeked = vid.onerror = null;
      vid.pause(); vid.removeAttribute('src'); vid.load(); if (s.url) URL.revokeObjectURL(s.url); s.url = null;
      this.pics[i].pause(); this.pics[i].classList.remove('on'); vid.classList.remove('on');
    }
    this.lastClip = null; this.nextCutTime = null; this.nextCutBeat = -1; this.nextCutPos = -1; this.started = false;
    if (TRANS.anim) { TRANS.anim.cancel(); TRANS.anim = null; } $('ghost').style.display = 'none';
    for (const l of BG.L || []) { l.drawn = null; if (l.cv) l.cv.getContext('2d').clearRect(0, 0, l.cv.width, l.cv.height); }   // nor its blurred copy behind
  },
  async start() {
    if (this.started || !videos.length) return;
    this.started = true;
    const first = () => (ordOn() ? ordFirst() : this.startDecision());
    const i = this.cur; this.prepare(i, first());
    const t0 = performance.now();
    while (!this.slot[i].ready && performance.now() - t0 < 4000) {
      if (this.slot[i].failed) this.prepare(i, first());
      await sleep(30);
    }
    if (!this.started) return;   // everything was removed meanwhile
    this.els[i].classList.add('on');
    $('empty').style.display = 'none';
  },
  nextBeatAtOrAfter(t) { return lowerBound(B, t); },
  gridAfter(k) {   // next on-grid cut beat after k, but never closer than half a clip (avoids stutter after a manual skip)
    let k2 = k + 1; const sg = segAt(k), minGap = (sg && sg.back && sg.s === k) || BACK.has(k) ? 1 : Math.ceil(Math.max(1, nAt(k) / (sg ? sg.cf : 1)) / 2);   // (after a passing change of cut length or group, the next cut is where it would have been)
    while (k2 < B.length && !(strictCut(k2) && (k2 - k >= minGap || isBnd(k2)))) k2++;
    return k2;
  },
  setCut(k) {   // k: a beat, or a position between beats
    if (!M || !(k >= 0) || k >= B.length) { this.nextCutBeat = -1; this.nextCutPos = -1; this.nextCutTime = null; return; }
    this.nextCutPos = k; this.nextCutBeat = Math.floor(k + 1e-6); this.nextCutTime = BT(k);
  },
  firstCutAfter(t, through) {   // through: any beat will do (the clip on screen runs to its end); otherwise the next cut beat of the grid
    let k = this.nextBeatAtOrAfter(t);
    if (!through) { let g = 0; while (k < B.length && !strictCut(k) && g++ < 256) k++; }
    return k;
  },
  reset(resume) {
    if (ordOn() && this.started && !A.playing) ordStill();
    if (!M || !A.playing || !this.started) { this.nextCutBeat = -1; this.nextCutPos = -1; this.nextCutTime = null; return; }
    if (ordOn()) { ordReset(A.now()); return; }
    const now = A.now(), el = this.els[this.cur], s = this.slot[this.cur];
    let t = now + 0.35;
    const kNow = clamp(lowerBound(B, now + 1e-9) - 1, 0, Math.max(0, B.length - 1)), through = nAt(kNow) <= 0;
    if (through) {
      const rem = s.dur > 0 ? s.dur - el.currentTime : 8 * medianInterval();
      t = Math.max(t, now + rem);
      if (s.plan) { const e = planEndTime(s.plan, s.dur); if (isFinite(e)) t = Math.max(now + 0.35, e); }
    }
    const pc = pinAtBeat(beatPos(now, 0)), pcands = pc ? pinCands(pc.c) : [];
    let pinDone = !!(resume && s.len > 0 && this.nextCutPos >= 0 && this.nextCutTime > now + 0.02);   // a clip with its own length keeps the cut it already had
    if (!pinDone && pcands.length) {   // the playhead is inside a pinned clip's range: keep it, or switch to it at the next beat
      if (pcands.includes(s.clip)) { this.setCut(pc.end); pinDone = true; }
      else { const k2 = this.nextBeatAtOrAfter(now + 0.35); if (k2 < pc.end) { this.setCut(k2); pinDone = true; } }
    }
    if (!pinDone) { let p = s.len > 0 && !s.pin && !A.lp ? this.afterCut(this.nextBeatAtOrAfter(now + 0.35), s) : through ? Math.min(this.firstCutAfter(t, true), nextBoundary(kNow, true)) : this.firstCutAfter(t, false); const sa = subFrom(now + 0.35); if (sa < p) p = sa; this.setCut(p); }   // an in-between cut comes first
    if (S.useMaps && s.clip && s.clip.vm && !s.plan && !s.planTried) {   // the clip on screen was started before the song: align it now
      s.planTried = true;
      const plan = makePlan(s.clip, now, this.nextCutTime);
      if (plan) { s.plan = plan; el.currentTime = plan.startVT; } else s.why = makePlan.why;
    }
    if (el.paused && A.playing) el.play().catch(() => {});
    if (!this.slot[1 - this.cur].clip) this.prepare(1 - this.cur);
  },
  afterCut(k, s) {
    if (s.pin) return s.pin.end > k ? s.pin.end : k + 1;   // pinned: runs for its whole range
    if (s.len > 0) return Math.min(k + s.len / fAt(k), nextBoundary(k));   // the clip's own length
    const kk = Math.floor(k + 1e-6);
    if (nAt(kk) > 0) return Math.min(this.gridAfter(kk), subAfter(k), laneSubAfter(k, true));
    let rem = s.dur > 0 ? Math.max(0.5, s.dur - s.start) : 8 * medianInterval();
    if (s.plan) { const e = planEndTime(s.plan, s.dur); if (isFinite(e)) rem = Math.max(0.5, e - BT(k)); }
    return Math.min(Math.max(kk + 1, this.nextBeatAtOrAfter(BT(k) + rem)), Math.max(kk + 1, nextBoundary(k)));
  },
  cut(now) {
    const ni = 1 - this.cur, s = this.slot[ni], el = this.els[ni];
    if (ordOn() && !ordDue(now)) return;   // (not ready: it comes as soon as it is, and the cuts after it stay where they are)
    if (!s.clip || !s.ready) { this.setCut(this.nextCutBeat + 1); if (!s.clip) this.prepare(ni); return; }   // next clip not ready (or none was there to prepare): try next beat
    const old = this.els[this.cur];
    const k = this.nextCutPos, cutT = this.nextCutTime;
    if (!s.seg && s.plan && s.plan.Tar === B && s.T0 != null && Math.abs(s.T0 - cutT) > 0.02) {   // cut was postponed: re-align the clip to the real cut time
      const pl = makePlan(s.clip, cutT, s.plan.span != null ? cutT + s.plan.span : null); if (pl) { pl.j = s.plan.j; pl.startVT = Math.max(0, vtAt(pl, cutT)); s.plan = pl; el.currentTime = pl.startVT; }
    }
    if (!s.seg) transStart(old, cutT); else if (!this.mid) transStart(old, cutT, s.seg);   // before the outgoing clip is paused and its element reused
    el.classList.add('on'); old.classList.remove('on');
    el.play().catch(() => {});
    if (this.eg) { this.eg[this.cur].cur = 0; this.eg[this.cur].g.gain.setTargetAtTime(0, A.ctx.currentTime, 0.003); const oi = this.cur; setTimeout(() => { if (this.cur !== oi) old.pause(); }, 25); } else old.pause();   // (with clip audio on, the outgoing sound gets 25 ms to fade out)
    this.cur = ni;   // before warp(): it steers the element on screen
    if (s.plan) this.warp(now, s, true);
    this.log.push({ at: +now.toFixed(4), beat: cutT, err_ms: +((now - cutT) * 1000).toFixed(1), clip: s.clip.name });
    if (this.log.length > 400) this.log.shift();
    if (s.seg) { ordLate(now); ordAim(now); } else this.setCut(this.afterCut(k, s));
    if (this.eg) setTimeout(() => { if (this.cur === ni) this.prepare(1 - ni); }, 25); else this.prepare(1 - ni);
  },
  warp(now, s, force) {   // speed-warp the clip on screen so its marks land on the song's targets
    const el = this.els[this.cur], p = s.plan;
    if (!p || el.readyState < 2) return;
    if (!force && Math.abs(now - (this.lastWarp || -9)) < (p.rep ? 0.012 : 0.04)) return;   // a clip with repeats is steered every frame: its jumps have to be on time
    this.lastWarp = now;
    if (!s.seg && now < p.T0 - 0.5) { s.plan = null; s.planTried = false; this.reset(); return; }   // song went back before this plan began
    const vt = vtAt(p, now);
    if (vt >= (s.dur || 1e9) - 0.04) { if (!el.paused) el.pause(); return; }
    let raw = (vtAt(p, now + 0.06) - vtAt(p, now - 0.06)) / 0.12;
    if (!(raw > 0)) raw = p.lastRaw || 1;   // straddling a loop point
    p.lastRaw = raw;
    const r = clamp(raw, S.warpMin, S.warpMax), clamped = raw < S.warpMin || raw > S.warpMax;
    const err = el.currentTime - vt;
    this.warpErr = err; this.warpRate = r;
    if (vt < 0 && (!clamped || p.cyc) && (p.hold || Math.abs(err) > 0.4)) {   // not enough video before its first mark: the first frame waits until the clip is due (as in the export)
      p.hold = true; if (!el.paused) el.pause(); if (el.currentTime > 0.01) this.jump(el, 0); return;
    }
    p.hold = false;
    if (el.paused && A.playing) el.play().catch(() => {});
    if (p.rep) {   // the plan goes round a repeat: the clip jumps back with it, a moment early, because a seek takes a few frames to show
      const la = vtAt(p, now + 0.03), soon = la < vt - 0.04, back = p.lastVt != null && vt < p.lastVt - 0.04;
      p.lastVt = vt;
      if ((soon || back) && !(now - (p.pj || -9) < 0.07)) { p.pj = now; this.jump(el, soon ? la : vt); return; }
    }
    if ((!clamped || p.cyc) && Math.abs(err) > 0.4) { this.jump(el, vt); return; }
    const target = clamp(r * (1 - clamp(err * 1.5, -0.3, 0.3)), 0.1, 8);
    if (Math.abs(target - el.playbackRate) > 0.004) el.playbackRate = target;
  },
  jump(el, t) {   // a seek inside the clip that is playing (a loop, a repeat, a correction): its sound dips for a moment around it, so the jump does not click
    if (this.eg && A.ctx && el === this.els[this.cur]) { this.dipT = performance.now() + 300; this.eg[this.cur].g.gain.setTargetAtTime(0, A.ctx.currentTime, 0.002); }   // (held until the seek has landed, at most 300 ms: a long clip can take a while to seek)
    el.currentTime = t;
  },
  wire() {   // route the two video elements through the audio graph, so that their sound can be mixed with the song (only when clip audio is wanted)
    if (this.eg || this.noAudio || !A.ctx) return;
    try {
      this.eg = this.vids.map((el) => { const g = A.ctx.createGain(); g.gain.value = 0; A.ctx.createMediaElementSource(el).connect(g); g.connect(A.cgain); el.addEventListener('seeked', () => { if (this.dipT) this.dipT = Math.min(this.dipT, performance.now() + 12); }); el.muted = false; el.preservesPitch = false; el.webkitPreservesPitch = false; return { g, cur: 0 }; });
    } catch (e) { this.eg = null; this.noAudio = true; }
  },
  audioTick(now) {   // the level of the clip on screen follows the Clip audio setting / cues; the song ducks while it sounds
    const need = S.clipAudio > 0 || AUDCUES;
    if (!this.eg) { if (!need) return; this.wire(); if (!this.eg) return; }
    const tn = performance.now(), dt = clamp((tn - (this.aT || tn)) / 1000, 0.001, 0.1); this.aT = tn;
    const el = this.els[this.cur], sl = this.slot[this.cur], ct = A.ctx.currentTime;
    const hasA = el.webkitAudioDecodedByteCount === undefined || el.webkitAudioDecodedByteCount > 0;   // (a clip without a sound track does not duck the song)
    sl.aRate = planSpeed(sl.plan, now, sl.aRate == null ? 1 : sl.aRate);
    const tgt = need && A.playing && sl.clip && sl.ready && !el.paused && hasA ? audioCueLevel(now) * clipVolOf(sl.clip) * audGate(sl.aRate) : 0;
    this.eg.forEach((e, i) => {
      if (i !== this.cur) e.cur = 0; else e.cur += (tgt - e.cur) * (1 - Math.exp(-dt / AUD_TAU));
      if (i === this.cur && tn < (this.dipT || 0)) return;   // (held at silence while a jump settles)
      e.g.gain.setTargetAtTime(e.cur, ct, 0.004);
    });
    A.songBus.gain.setTargetAtTime(1 - (clamp(S.clipDuck, 0, 100) / 100) * clamp(this.eg[this.cur].cur, 0, 1), ct, 0.01);
  },
  onSeek() {   // the song position jumped: warp plans are tied to the old position, so rebuild them
    this.invalidatePlans(); this.lastWarp = -9; HOLD.key = null;   // (and a freeze takes a new still)
    const n = this.slot[1 - this.cur]; if (n) n.clip = null;   // the hidden clip was prepared for the old cut time
  },
  invalidatePlans() { for (const s of this.slot) { s.plan = null; s.planTried = false; } },
  tick(now) {
    if (!this.started) return;
    this.audioTick(now);
    const sc = this.slot[this.cur]; if (sc.plan) this.warp(now, sc);
    const ni = 1 - this.cur, s = this.slot[ni];
    if (this.nextCutTime == null) return;
    if (s.clip && (s.failed || (!s.ready && performance.now() - s.t0 > 5000))) { if (ordOn()) { s.clip = null; ordReset(now); return; } this.prepare(ni); }
    if (now >= this.nextCutTime - 0.012) this.cut(now);
  },
  skip() { if (!A.playing || !M) return; if (ordOn()) { this.toast('This song has a fixed clip order (editor, Clips)'); return; } this.setCut(this.nextBeatAtOrAfter(A.now() + 0.03)); },
  pause() { this.els[this.cur].pause(); },
  resume() { if (this.started) this.els[this.cur].play().catch(() => {}); },
};

