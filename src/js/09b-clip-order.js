/* ============================================================ fixed clip order: the same clips at the same cuts, on screen and in exported videos */
// M.order = { seed, clips: [[key of the clip's file, its length in s (0: not known, or a photo)]], list: [{ t, c, r, h? }] }
// list: one entry per cut (the first one, at 0, is the clip the song opens with). t = song time of the cut, c = index in clips,
// r = the cut's own random number: where the clip starts, its first mark and a Random transition follow from it. h: 1 = the user chose the clip for this cut (it is
// left alone, also where a group is painted or where it plays twice in a row; only a Pinned clip cue goes before it).
// There is one planner, expBuild. It asks ordPick (through V.pick) which clip belongs at a cut. Playback does not decide anything by
// itself for such a song: it follows the planned segments (ordSegs), so what plays is what gets exported.
// (Only function declarations here. The state is ORDER, in settings.)
const ordOn = () => !!(M && M.order), ORD_PIN = 'A Pinned clip cue decides what plays here (Cues tab)', ORD_WAIT = 'The clips are still being read: try again in a moment';
function ordStale() { ORDER.segs = null; }   // something the plan depends on changed: it is made again when it is needed
function ordSegs() {   // the whole song's segments, in order
  if (!ordOn()) return [];
  if (!ORDER.segs || ORDER.m !== M) { ORDER.segs = videos.length ? expBuild(0, Infinity, 0).segs : []; ORDER.m = M; ORDER.v++; }
  return ORDER.segs;
}
function ordIdx(t) {   // which segment is on screen at song time t
  const G = ordSegs(); let lo = 0, hi = G.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (G[m].t0 <= t + 0.015) lo = m; else hi = m - 1; }
  return hi < 0 ? -1 : lo;
}
function ordMix(a, b) { let h = Math.imul(a ^ (b + 0x9e3779b9), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h = Math.imul(h ^ (h >>> 16), 0x9e3779b1); return (h ^ (h >>> 15)) >>> 0; }
function ordHash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h >>> 0; }
const ordName = (key) => key.slice(6, key.lastIndexOf('|'));   // 'video|name|size' -> name
/* ---- while the planner runs */
function ordBegin(o) {
  const x = { o, e: null, prev: null, used: new Set(), uses: new Map(), seq: ORDER.seq, sj: -1, pools: new Map(), byKey: new Map(), byName: new Map() };
  for (const v of videos) { const k = vidKey(v.file); if (!x.byKey.has(k)) x.byKey.set(k, v); x.byName.set(v.file.name, x.byName.has(v.file.name) ? null : v); }
  x.clips = o.clips.map(([k]) => x.byKey.get(k) || x.byName.get(ordName(k)) || null);   // (a file that was changed on the disk has another size: its name will do, if there is only one)
  for (const e of o.list) { const v = x.clips[e.c]; if (v) x.uses.set(v, (x.uses.get(v) || 0) + 1); }
  x.tol = ordTol(); x.rs = new Set(o.list.map((e) => e.r)); ORDER.ctx = x;
}
function ordTol() { return Math.min(0.15, (B.length > 1 ? medianInterval() : 0.5) / 4); }   // how far a cut may be from its entry
function ordNew(r, has) { while (has.has(r)) r = ordMix(r, 0x51ed270b); return r; }   // (a number is what a cut is known by: no two cuts have the same)
function ordEnd() { ORDER.ctx = null; }
function ordAt(T, k) {   // the planner has come to the cut at song time T: find its entry (or make one up), and let chance follow from it
  const x = ORDER.ctx, L = x.o.list, tol = x.tol;
  let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].t < T) lo = m + 1; else hi = m; }
  let i = -1;
  for (const j of [lo, lo - 1]) if (L[j] && !x.used.has(j) && (L[j].t === 0) === (T === 0) && Math.abs(L[j].t - T) <= tol && (i < 0 || Math.abs(L[j].t - T) < Math.abs(L[i].t - T))) i = j;
  if (x.seq) i = ordFollow(x, T, k, i);
  if (i >= 0) x.used.add(i);
  x.ph = x.nh; x.nh = false;   // (was the clip of the cut before this one chosen by the user?)
  x.e = { t: T, i, r: i >= 0 ? L[i].r : ordNew(ordMix(x.o.seed, Math.round(T * 1000)), x.rs), was: i >= 0 ? x.clips[L[i].c] : null, state: i >= 0 ? 'ok' : 'new' };
  if (i < 0) x.rs.add(x.e.r);
  x.next = L[i >= 0 ? i + 1 : lo] ? x.clips[L[i >= 0 ? i + 1 : lo].c] : null;
  Math.random = expRng(x.e.r);
  return x.e;
}
function ordFollow(x, T, k, i) {   // the plan right after the clip of a cut was changed. Clips that play through and clips with a length of their own move the cuts after them: those keep their entries, in the same order. (x.seq: the entries of the cuts as they were. i: the entry found by its time)
  const L = x.o.list, n = x.seq[x.sj + 1], free = n && !x.used.has(n.i) ? n : null, thru = k >= 0 && nAt(Math.floor(k + 1e-6)) <= 0 && !isBnd(k);
  let to = -1;
  if (thru) { i = free && !free.bnd ? free.i : -1; if (i >= 0) to = x.sj + 1; }
  else {
    for (let q = x.sj + 1; q < x.seq.length && L[x.seq[q].i].t <= T + x.tol; q++) { const e = L[x.seq[q].i]; if (!x.used.has(x.seq[q].i) && (e.t === 0) === (T === 0) && Math.abs(e.t - T) <= x.tol && (to < 0 || Math.abs(e.t - T) < Math.abs(L[x.seq[to].i].t - T))) to = q; }
    if (to < 0 && free && free.bnd && k >= 0) {   // no cut was here: the next one has come here, unless it is about to come at its own time
      const v = x.clips[L[free.i].c], z = V.afterCut(k, { pin: null, len: v && v.map && v.map.len > 0 ? v.map.len : 0 });
      if (BT(z) > L[free.i].t + x.tol) to = x.sj + 1;
    }
    if (to >= 0) i = x.seq[to].i;
  }
  if (to >= 0) x.sj = to; return i;
}
function ordPick(grp, pinned) {   // the clip of this cut. In place of V.pick while the planner runs
  const x = ORDER.ctx, e = x.e;
  let P = x.pools.get(grp || ''); if (!P) { const q = V.pool(grp); P = { list: q.pool, set: new Set(q.pool), all: new Set(q.ok) }; x.pools.set(grp || '', P); }
  if (!P.list.length) return null;
  if (e.was && !pinned && x.o.list[e.i].h && P.all.has(e.was)) { x.nh = true; return e.was; }
  if (e.was && P.set.has(e.was) && (e.was !== x.prev || x.ph || P.list.length < 2)) return e.was;   // (next to a chosen clip the same one may come again: choosing changes no other cut)
  if (e.i >= 0 && !pinned) e.state = !e.was || !P.all.has(e.was) ? 'missing' : P.set.has(e.was) ? 'twice' : 'group';   // group: its clip does not belong to the group painted here. missing: not loaded, not playable, or switched off. twice: it is on screen already (the cut between them is gone)
  let best = null, bu = 0, bh = 0;
  for (const v of P.list) {
    if (P.list.length > 1 && v === x.prev) continue;
    const u = (pinned || e.state === 'missing' || e.state === 'twice' ? 0 : x.uses.get(v) || 0) + (P.list.length > 2 && v === x.next ? 1e6 : 0);   // a new cut gets the clip that is used least. A stand-in follows from the cut alone, so other changes to the library leave it as it is
    if (best && u > bu) continue;
    const h = ordMix(e.r, v.kh || (v.kh = ordHash(vidKey(v.file))));
    if (!best || u < bu || h < bh) { best = v; bu = u; bh = h; }
  }
  if (e.state === 'new' || e.state === 'group') x.uses.set(best, (x.uses.get(best) || 0) + 1);
  return best;
}
function ordDur(clip) {   // how long a clip is, when it was not opened yet
  const x = ORDER.ctx, t = x.durs || (x.durs = new Map(x.clips.map((v, i) => [v, x.o.clips[i][1]]))); return t.get(clip) || 0;
}
/* ---- playback. V.oseg: the segment that comes next, V.mid: it is one the song is already in the middle of (after a jump) */
const ordSame = (a, b) => !!a && !!b && a.clip === b.clip && Math.abs(a.t0 - b.t0) < 0.15;
function ordPos(seg, t) { return seg.photo || seg.dur > 0 ? expStepper(seg)(Math.max(t, seg.t0)) : 0; }   // where in its clip a segment is at song time t
function ordAim(now) {   // what comes next, and when. -> is the right clip on screen already?
  const G = ordSegs(), i = ordIdx(now), sc = V.slot[V.cur];
  let n = null, mid = false;
  if (i >= 0) {
    if (ordSame(sc.seg, G[i]) && !sc.failed) { sc.seg = G[i]; n = G[i + 1] || null; }
    else if (G[i + 1] && G[i + 1].t0 < now + 0.3) n = G[i + 1];   // (no time left to show this one)
    else { n = G[i]; mid = true; }
  }
  V.oseg = n; V.mid = mid;
  V.nextCutPos = n && !mid ? n.k : -1; V.nextCutBeat = n && !mid ? Math.floor(n.k + 1e-6) : -1; V.nextCutTime = n ? (mid ? now + 0.25 : n.t0) : null;   // (a clip needs a moment to be ready)
  return i >= 0 && sc.seg === G[i];
}
function ordNext() { const n = V.oseg; return n ? { clip: n.clip, loop: n.loop, pin: n.pin, len: n.len, span: null, seg: n, at: V.nextCutTime } : { clip: null }; }
function ordFirst() { const n = ordSegs()[Math.max(0, ordIdx(A.now()))]; return n ? { clip: n.clip, loop: n.loop, pin: n.pin, len: n.len, span: null, seg: n, at: Math.max(n.t0, A.now()) } : { clip: null }; }
function ordPlace(s, clip, el) {   // the clip has been opened: its plan, and where it starts
  if (s.dur > 0 && Math.abs(s.dur - s.seg.dur) > 0.02) {   // its length was not known, or another one was: plan again with the right one
    EXP.meta.set(clip, { dur: s.dur, w: el.videoWidth, h: el.videoHeight }); ordStale();
    const f = ordSegs().find((g) => ordSame(g, s.seg)); if (f) { if (V.oseg === s.seg) V.oseg = f; s.seg = f; s.pv = ORDER.v; }
  }
  const g = s.seg; s.plan = g.plan ? { ...g.plan } : null; s.planTried = true; s.start = 0;   // (a copy: the player keeps notes in it)
  if (!(s.dur > 0)) s.dur = g.dur;
  const st = ordPos(g, s.at); s.start = st; return st;
}
function ordReset(now) {   // the song was started, moved or edited
  ORDER.still++;
  const el = V.els[V.cur], sc = V.slot[V.cur], hid = V.slot[1 - V.cur];
  if (ordAim(now) && sc.ready) {   // the right clip is on screen: in the right place too?
    const g = sc.seg; if (!g.plan) sc.plan = null; else if (!sc.plan || sc.pv !== ORDER.v) sc.plan = { ...g.plan };
    sc.pv = ORDER.v; if (!g.photo) el.loop = !!g.loop;
    const want = ordPos(g, now); let off = Math.abs(el.currentTime - want); if (g.loop && !g.plan && g.dur > 0) off = Math.min(off, g.dur - off);
    if (off > (g.plan ? 0.25 : 0.12)) { if (g.photo) el.currentTime = want; else V.jump(el, want); }
  }
  if (el.paused && A.playing) el.play().catch(() => {});
  const same = hid.clip && !hid.failed && hid.pv === ORDER.v && hid.seg === V.oseg && !V.mid && hid.at === V.nextCutTime;
  if (!same) V.prepare(1 - V.cur);
}
function ordDue(now) {   // the cut is due: can it be made?
  const s = V.slot[1 - V.cur], n = V.oseg; if (!n) { V.nextCutTime = null; return false; }
  if (s.clip && s.ready && s.seg === n) return true;
  const G = ordSegs(), i = ordIdx(now);
  if (!s.clip || s.seg !== n || (i >= 0 && !ordSame(G[i], n) && G[i].t0 > n.t0)) { ordAim(now); V.prepare(1 - V.cur); }   // by now another clip is due
  return false;
}
function ordLate(now) {   // a clip that came on late goes to where it would have been
  const s = V.slot[V.cur], el = V.els[V.cur]; if (now - s.at < 0.1) return;
  const want = ordPos(s.seg, now); if (s.seg.photo) el.currentTime = want; else if (!s.plan) V.jump(el, want);
}
async function ordStill() {   // paused: the playhead was moved, or the song edited. Show the clip that is planned there
  const my = ++ORDER.still, off = () => my !== ORDER.still || A.playing || !V.started || !ordOn() || VE.open || EXP.busy || loadingTok !== -1;
  for (let n = 0; n < 5 && !off(); n++) {
    const now = Math.max(0, A.now()), g = ordSegs()[ordIdx(now)], sc = V.slot[V.cur], el = V.els[V.cur]; if (!g) return;
    if (ordSame(sc.seg, g) && sc.ready) {
      sc.seg = g; sc.pv = ORDER.v; sc.plan = g.plan ? { ...g.plan } : null; const want = ordPos(g, now); if (Math.abs(el.currentTime - want) > 0.03) el.currentTime = want;
      return;
    }
    const i = 1 - V.cur; V.prepare(i, { clip: g.clip, loop: g.loop, pin: g.pin, len: g.len, span: null, seg: g, at: Math.max(now, g.t0) });
    for (const z = performance.now(); !V.slot[i].ready && !V.slot[i].failed && performance.now() - z < 5000;) { await sleep(20); if (off()) return; }
    if (!V.slot[i].ready) continue;   // (it cannot be played: another one stands in)
    V.els[i].classList.add('on'); el.classList.remove('on'); V.cur = i; HOLD.key = null;   // (a freeze takes its still from the clip that is shown now)
    return;
  }
}
async function ordShow(tok) {   // the song's opening clip, before the song starts (the last song's clip is still on screen)
  const i = 1 - V.cur, d = ordFirst(); if (!d.clip) return;
  V.oseg = d.seg; V.prepare(i, d);
  for (const z = performance.now(); !V.slot[i].ready && performance.now() - z < 4000;) { if (V.slot[i].failed) V.prepare(i, ordFirst()); await sleep(20); if (tok !== loadTok) return; }
  if (!V.slot[i].ready || !V.started) return;
  const old = V.els[V.cur]; V.els[i].classList.add('on'); old.classList.remove('on'); old.pause(); V.cur = i;
}
/* ---- keeping the list up to date */
function ordClipIdx(o, clip) {   // where a clip is in the order's table of clips (added when it is new)
  const k = vidKey(clip.file), m = EXP.meta.get(clip), d = clip.photo || !m ? 0 : m.dur; let i = o.clips.findIndex((c) => c[0] === k);
  if (i < 0) { i = o.clips.length; o.clips.push([k, d]); } else if (d) o.clips[i] = [k, d];
  return i;
}
function ordWrite(o, segs) {   // put what was planned into the list: new cuts, clips for a newly painted group, exact times. Entries without a cut stay, for when the cut comes back
  const at = new Map(o.clips.map(([k], i) => [k, i])), L = o.list.map((e) => ({ ...e }));
  const idx = (clip) => { const k = vidKey(clip.file), m = EXP.meta.get(clip), d = clip.photo || !m ? 0 : m.dur; let i = at.get(k); if (i == null) { i = o.clips.length; at.set(k, i); o.clips.push([k, d]); } else if (d) o.clips[i] = [k, d]; return i; };
  for (const s of segs) {
    const e = s.e, t = +s.t0.toFixed(4);
    if (e.i < 0) L.push({ t, c: idx(s.clip), r: e.r }); else { L[e.i].t = t; if (e.state === 'group') L[e.i].c = idx(s.clip); else if (e.was === s.clip) { const m = EXP.meta.get(s.clip); o.clips[L[e.i].c] = [vidKey(s.clip.file), m && m.dur ? m.dur : o.clips[L[e.i].c][1]]; } }
  }
  L.sort((a, b) => a.t - b.t); o.list = L.slice(0, 20000);
}
function ordSave() {   // after an edit: cuts that are new get their clip for good. (A stand-in is never saved)
  if (!ordOn() || !videos.length || videos.some((v) => v.mapP && !v.mapDone)) return false;
  if (new Set(M.order.list.map((e) => e.r)).size < M.order.list.length) { const has = new Set(); M.order = { ...M.order, list: M.order.list.map((e) => { const r = ordNew(e.r, has); has.add(r); return r === e.r ? e : { ...e, r }; }) }; ordStale(); }   // (lists from before numbers were kept apart)
  const G = ordSegs(); if (!G.length) return false;
  if (!G.some((s) => s.e.state === 'new' || s.e.state === 'group' || Math.abs(M.order.list[s.e.i].t - s.t0) > 0.0002)) return false;
  const o = { seed: M.order.seed, clips: M.order.clips.map((c) => c.slice()), list: M.order.list }; ordWrite(o, G); M.order = o; ordStale(); return true;
}
function ordShift(fn) {   // the beats move: the cuts go along (fn: times -> times). The opening stays where it is
  if (!ordOn()) return; const L = M.order.list, mv = L.filter((e) => e.t !== 0), to = fn(mv.map((e) => e.t));
  const by = new Map(mv.map((e, i) => [e, to[i]])); M.order.list = L.map((e) => (by.has(e) ? { ...e, t: +(by.get(e) || 0.0001).toFixed(4) } : e)).sort((a, b) => a.t - b.t);
}
function cleanOrder(o) {   // from a file: only what is valid
  if (!o || typeof o !== 'object' || !Array.isArray(o.clips) || !Array.isArray(o.list)) return undefined;
  const clips = o.clips.slice(0, 20000).map((c) => (Array.isArray(c) && typeof c[0] === 'string' && c[0].startsWith('video|') ? [c[0].slice(0, 600), Number.isFinite(c[1]) && c[1] > 0 ? c[1] : 0] : null));
  const list = o.list.slice(0, 20000).filter((e) => e && Number.isFinite(e.t) && e.t >= 0 && Number.isInteger(e.c) && clips[e.c] && Number.isFinite(e.r)).map((e) => ({ t: e.t, c: e.c, r: e.r >>> 0, ...(e.h ? { h: 1 } : {}) })).sort((a, b) => a.t - b.t);
  return list.length ? { seed: (Number.isFinite(o.seed) ? o.seed : 0) >>> 0, clips: clips.map((c) => c || ['video||0', 0]), list } : undefined;
}
/* ---- changing the clip of a cut. A cut is named by its number r, which goes along when the beats move. Each action is one step for Undo */
const ordSegOf = (r) => ordSegs().find((s) => s.e.r === r) || null;
function ordCopy() { const o = { seed: M.order.seed, clips: M.order.clips.map((c) => c.slice()), list: M.order.list }; ordWrite(o, ordSegs()); return o; }   // (every cut of the song has its entry in it)
function ordEdit(fn) {   // fn(o, of): change the copy o; of(r) is the entry of a cut
  const G = ordSegs(), o = ordCopy(), by = new Map(o.list.map((e) => [e.r, e])), ent = G.map((s) => by.get(s.e.r));
  fn(o, (r) => by.get(r));
  const thru = (k) => k >= 0 && nAt(Math.floor(k + 1e-6)) <= 0 && !isBnd(k);
  if (G.some((s) => thru(s.k)) || videos.some((v) => v.map && v.map.len > 0)) {   // cuts may move
    const at = new Map(o.list.map((e, i) => [e, i])); let P = null;
    ORDER.seq = ent.map((e, j) => ({ i: at.get(e), bnd: !thru(G[j].k) }));
    try { P = expBuild(0, Infinity, 0, o).segs; } finally { ORDER.seq = null; }
    const used = new Set(P.map((s) => s.e.i)), tol = ordTol(), T = P.map((s) => s.t0), by = (t) => { const j = lowerBound(T, t); return Math.min(Math.abs((T[j] ?? 1e9) - t), Math.abs((T[j - 1] ?? 1e9) - t)) <= tol; };
    const keep = o.list.filter((e, i) => used.has(i) || (!by(e.t) && !thru(Math.floor(beatPos(e.t, 0.02) + 1e-6)))), now = new Map(keep.map((e, i) => [e, i]));   // (an entry that is left over there would come up again at some other cut)
    for (const s of P) if (s.e.i >= 0) s.e.i = now.get(o.list[s.e.i]);
    o.list = keep; ordWrite(o, P);
  }
  secEdit(() => { M.order = o; });
}
const ordReading = () => videos.some((v) => v.mapP && !v.mapDone);
function ordTurn(r) { const n = {}; ORDER.turn.set(r, n); return () => ORDER.turn.get(r) === n; }   // of two choices for one cut the later one counts, whichever clip opens first
async function ordReady(clip) {   // can this clip be used? Its length has to be known before it is put into the list
  if (clip.photo) { if (!EXP.okPhotos.has(clip)) try { (await phDecode(clip.file)).close(); EXP.okPhotos.add(clip); } catch (e) { clip.bad = true; ordStale(); renderVidList(); } }
  else if (!EXP.meta.get(clip)) { await ordMetas([clip], {}); ORDER.slow.clear(); ordStale(); }
  return !clip.bad && (clip.photo || !!EXP.meta.get(clip));
}
async function ordChoose(r, clip) {   // this clip at this cut. -> '' or why not
  const m = M, s0 = ordSegOf(r); if (!s0) return 'That cut is gone'; if (s0.pin) return ORD_PIN; if (ordReading()) return ORD_WAIT;
  const mine = ordTurn(r), ok = await ordReady(clip); if (!mine()) return '';
  if (!ok) return (clip.bad ? 'This clip cannot be played: ' : 'This clip takes too long to open: ') + clip.name;
  if (M !== m || !ordOn() || EXP.busy || !videos.includes(clip)) return 'The song has changed';
  const s = ordSegOf(r); if (!s) return 'That cut is gone'; if (s.pin) return ORD_PIN;
  ordEdit((o, of) => { const e = of(r); e.c = ordClipIdx(o, clip); e.h = 1; });
  return '';
}
function ordSwap(r1, r2) {   // two cuts change clips. The numbers go along, so each clip still starts where it did
  const a = ordSegOf(r1), b = ordSegOf(r2); if (!a || !b || a === b) return 'There is no other cut there'; if (a.pin || b.pin) return ORD_PIN; if (ordReading()) return ORD_WAIT;
  ordEdit((o, of) => {
    const x = of(r1), y = of(r2); for (const [s, e] of [[a, x], [b, y]]) if (s.e.state === 'twice') e.c = ordClipIdx(o, s.clip);   // (what is seen there is swapped)
    [x.c, y.c] = [y.c, x.c]; [x.r, y.r] = [y.r, x.r]; x.h = y.h = 1;
  });
  return '';
}
async function ordOther(r) {   // another clip for this cut, picked at random among those that are used least. -> { r: the cut's new number } or { why }
  const m = M, tried = ORDER.tried && ORDER.tried.r === r ? ORDER.tried.set : new Set(), mine = ordTurn(r); if (ordReading()) return { why: ORD_WAIT };
  for (;;) {
    const G = ordSegs(), s = ordSegOf(r); if (!s) return { why: 'That cut is gone' }; if (s.pin) return { why: ORD_PIN };
    const near = new Set([G[s.i - 1], G[s.i + 1]].filter(Boolean).map((x) => x.clip)), pool = V.pool(groupAtTime(s.t0 + 0.001)).pool.filter((v) => v !== s.clip); if (!pool.length) return { why: 'There is no other clip to choose from' };
    tried.add(s.clip);
    let L = pool.filter((v) => !near.has(v) && !tried.has(v)); if (!L.length) { tried.clear(); tried.add(s.clip); L = pool.filter((v) => !near.has(v)); } if (!L.length) L = pool;
    const uses = new Map(); for (const x of G) uses.set(x.clip, (uses.get(x.clip) || 0) + 1);
    const least = Math.min(...L.slice(0, 5000).map((v) => uses.get(v) || 0)); L = L.filter((v) => (uses.get(v) || 0) <= least);
    const clip = L[Math.floor(Math.random() * L.length)], ok = await ordReady(clip); if (!mine()) return {};
    if (M !== m || !ordOn() || EXP.busy) return { why: 'The song has changed' };
    if (!ok) { if (!clip.bad) return { why: 'This clip takes too long to open: ' + clip.name }; continue; }
    if (!ordSegOf(r)) return { why: 'That cut is gone' };
    const n = Math.floor(Math.random() * 4294967296); ordEdit((o, of) => { const e = of(r); e.c = ordClipIdx(o, clip); e.r = n; delete e.h; });
    ORDER.tried = { r: n, set: tried }; return { r: n };
  }
}
/* ---- making the list */
async function ordMetas(clips, o) {   // open these clips to learn their length: { url, stop, progress }. One that cannot be played is marked, one that takes too long is left out this time
  const todo = clips.slice(), n = todo.length; let k = 0;
  const work = async () => {
    while (todo.length) {
      if (o.stop && o.stop()) return;
      const c = todo.shift(), own = o.url ? null : URL.createObjectURL(c.file);   // (an address of its own: an export lets go of the shared ones when it ends)
      let m = await expLoadMeta(c, own || o.url(c)); if (m === null) { await sleep(400); m = await expLoadMeta(c, own || o.url(c)); }   // (a file can fail to be read just once: only a second failure counts)
      if (own) URL.revokeObjectURL(own);
      if (m) EXP.meta.set(c, m); else if (m === null) { EXP.meta.set(c, null); c.bad = true; renderVidList(); } else ORDER.slow.add(c);
      ordStale(); if (o.progress) o.progress(++k, n);
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}
async function ordOpen(o, R1, opt) {   // plan with order o, opening only the clips it uses. A clip that turns out not to play is replaced, and so on until all are known
  for (;;) {
    const segs = expBuild(0, R1, 0, o).segs, todo = [...new Set(segs.map((s) => s.clip))].filter((c) => !c.photo && !EXP.meta.get(c));
    if (!todo.length || (opt.stop && opt.stop())) return segs;
    await ordMetas(todo, opt);
  }
}
async function ordMake() {   // Fixed clip order was switched on
  if (!M || !videos.length || EXP.busy || EXP.batch || ORDER.busy) return false;
  const m = M, o = { seed: Math.floor(Math.random() * 4294967296), clips: [], list: [] }, gone = () => M !== m || EXP.busy;
  ORDER.busy = 'Choosing the clips…'; ordSync();
  try {
    await Promise.all(videos.map((v) => v.mapP).filter(Boolean)); if (gone()) return false;
    const segs = await ordOpen(o, Infinity, { stop: gone, progress: (k, n) => { ORDER.busy = 'Opening the chosen clips… ' + k + ' of ' + n; ordSync(); } });
    if (gone() || !segs.length) return false;
    ordWrite(o, segs); ORDER.busy = ''; if (ED.drag) edLeave(); secEdit(() => { M.order = o; }); return true;
  } finally { ORDER.busy = ''; ORDER.slow.clear(); ordSync(); }
}
function ordSync() {   // the switch in the editor, and what there is to say about it
  const cb = $('edOrd'); if (!cb) return;
  cb.checked = ordOn() || !!ORDER.busy; cb.disabled = !!ORDER.busy || !M || (!videos.length && !ordOn());
  clearTimeout(ORDER.syncT); if (!ORDER.busy && ordOn() && ED.open) { ORDER.syncT = setTimeout(ordNote, 200); return; }   // (not on every step of a drag)
  $('edOrdN').textContent = ORDER.busy; ordPanel();
}
function ordNote() {
  if (ED.drag && !ORDER.segs) { ORDER.syncT = setTimeout(ordNote, 200); return; }
  let t = ORDER.busy;
  if (!t && ordOn()) { const n = new Set(ordSegs().filter((s) => s.e.state === 'missing').map((s) => s.e.i)).size; t = n ? n + (n === 1 ? ' cut shows' : ' cuts show') + ' a stand-in: the clip is not loaded, or switched off in the Library' : ''; }
  $('edOrdN').textContent = t; ordPanel();
}
