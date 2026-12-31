/* ============================================================ beat map (current song) */
let M = null;                 // map object (same shape that gets stored)
let B = new Float64Array(0);  // beat times (s)
let DF = new Uint8Array(0);   // 1 = downbeat
let persistTimer = 0;
let curFile = null;

function makeMap(file, dur, r) {
  const m = { v: 1, type: 'song', name: file.name, size: file.size, duration: dur, bar: 4, down: 0, grid: true, source: 'auto' };
  if (r) { m.bpm = r.bpm; m.bar = r.bar; m.down = r.down; m.grid = r.grid; m.beats = r.beats.map((t) => +t.toFixed(4)); }
  else { m.source = 'default'; m.bpm = 120; m.beats = []; for (let t = 0; t <= dur; t += 0.5) m.beats.push(+t.toFixed(4)); if (m.beats.length < 2) m.beats.push(0.5); }
  return m;
}
function lowerBound(a, v) { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < v) lo = mid + 1; else hi = mid; } return lo; }
/* ---- rhythm patterns: positions (in beats from the start of a bar) at which the beatbar shows a hit */
const rangeN = (n) => { const r = []; for (let i = 0; i < n; i++) r.push(i); return r; };
const subN = (n, d) => { const r = []; for (let i = 0; i < n * d; i++) r.push(i / d); return r; };
const PATS = {
  beat:       { name: 'Every beat',  col: '#3fe0ff', f: (n) => rangeN(n) },
  half:       { name: 'Half-time',   col: '#5b8cff', f: (n) => rangeN(n).filter((p) => p % 2 === 0) },
  bar:        { name: 'Bar start',   col: '#ffcf33', f: () => [0] },
  backbeat:   { name: 'Backbeat',    col: '#ff4fa3', f: (n) => rangeN(n).filter((p) => p % 2 === 1) },
  offbeat:    { name: 'Off-beats',   col: '#b69cff', f: (n) => rangeN(n).map((p) => p + 0.5) },
  eighths:    { name: '8ths',        col: '#4cd97b', f: (n) => subN(n, 2) },
  sixteenths: { name: '16ths',       col: '#ff9f43', f: (n) => subN(n, 4) },
  triplets:   { name: 'Triplets',    col: '#00c2a8', f: (n) => subN(n, 3) },
  sync:       { name: 'Syncopated',  col: '#ff6b6b', f: (n) => { const r = []; for (let e = 0; e < n; e += 2) { r.push(e); if (e + 1.5 < n) r.push(e + 1.5); } return r; } },
  rest:       { name: 'Rest',        col: '#777777', f: () => [] },
};
const PAT_KEYS = Object.keys(PATS);
const PCACHE = {};
function patFr(pat, n) {   // positions grouped by the beat they fall in -> fractions of that beat
  const k = pat + '|' + n; if (PCACHE[k]) return PCACHE[k];
  const by = Array.from({ length: n }, () => []);
  for (const p of (PATS[pat] || PATS.beat).f(n)) { const b = Math.min(n - 1, Math.floor(p + 1e-9)); by[b].push(+(p - b).toFixed(6)); }
  return (PCACHE[k] = by);
}
let CUTB = [];                       // beat indices of 'force a cut' cues (and of pinned-clip markers)
let BACK = new Set();                // beats where a group painted on less than a bar ends: the next regular cut stays where it was
let SUBS = [];                       // cut / pinned-clip positions between beats (beat position, fractional)
let PINS = [];                       // pinned-clip markers snapped to beats: [{k, end, c}]  k..end = beat range the clip is pinned to
let HASF = false;                    // true when the Video speed lane has any section
let AUDCUES = false;                 // true when the song has Clip audio cues
let SPDL = [];                       // the Video speed lane as it is in force (the stored stretches follow the bar lines)
let SEG = [];                        // runs of beats with one cut length and video speed: [{i,s,e,t0,t1,n,f,cf,cut,anchor}]; n = null means the Settings default
let BARS = [];                       // [{s,e,t0,t1}]  s..e = beat index range of the bar
let PATB = [];                       // the hit pattern of every beat
let HT = new Float64Array(0);        // hit times shown on the beatbar
let HK = new Uint8Array(0);          // hit kind: 2 = bar start, 1 = on a beat, 0 = between beats
let HS = new Uint8Array(0);          // 1 = hand-added hit
/* ---- painted lanes, beat by beat. Painting covers whole bars, or single beats with Shift. Pattern, Cut length and Video speed
   mark the stretches that start or end inside a bar (b: 1): those are read beat by beat, the others bar by bar, so that they stay
   on the bar lines if the bar start is moved afterwards */
const BAR_LANES = ['patterns', 'sections', 'speeds'];
const beatEnd = (i) => (i + 1 < B.length ? B[i + 1] : B[i] + (B[i] - B[i - 1]));
const beatMid = (i) => (B[i] + beatEnd(i)) / 2;
function laneT(t) {   // the middle of the beat that t belongs to: painted stretches are looked up there, so a small change of the beats does not move them to the next beat
  const n = B.length; if (n < 2 || t >= beatEnd(n - 1) || t < B[0] - 0.1 * (B[1] - B[0])) return t;
  return beatMid(Math.floor(beatPos(t, 0.1) + 1e-6));
}
function beatEdge(t) {   // the beat a painted stretch starts or ends at (B.length: the end of the last beat)
  const n = B.length, i = lowerBound(B, t); if (n < 2) return i;
  return i > 0 && t <= beatMid(i - 1) ? i - 1 : i;
}
function beatVals(key, vk) {   // the value painted on every beat (null: none)
  const a = (M && M[key]) || [], out = new Array(B.length).fill(null);
  if (!a.length) return out;
  const byBar = BAR_LANES.includes(key), fine = byBar ? a.filter((x) => x.b) : a, whole = byBar ? a.filter((x) => !x.b) : [];
  const at = (list, tm) => list.find((x) => tm >= x.from && tm < x.to);
  for (const bar of BARS) {
    const w = at(whole, beatMid((bar.s + bar.e) >> 1));   // (the middle of a beat, never the line between two: a bar start moved by half a bar would find either stretch, or none)
    for (let i = bar.s; i < bar.e; i++) { const x = at(fine, beatMid(i)) || w; if (x) out[i] = x[vk]; }
  }
  return out;
}
function computeBars() {
  BARS = [];
  if (!M || B.length < 2) return;
  const n = M.bar, d0 = mod(M.down, n), starts = [];
  if (d0 > 0) starts.push(0);
  for (let i = d0; i < B.length; i += n) starts.push(i);
  const endT = B[B.length - 1] + (B[B.length - 1] - B[B.length - 2]);
  for (let k = 0; k < starts.length; k++) {
    const s = starts[k], e = k + 1 < starts.length ? starts[k + 1] : B.length;
    const t0 = B[s], t1 = e < B.length ? B[e] : endT;
    BARS.push({ s, e, t0, t1 });
  }
  PATB = beatVals('patterns', 'pat').map((p) => p || 'beat');
}
const cleanTags = (a) => { const o = []; if (!Array.isArray(a)) return o; for (const t of a) { if (t == null) continue; const x = String(t).trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 24); if (x && !o.includes(x)) o.push(x); if (o.length >= 8) break; } return o; };
const mapUseful = (m) => !!m && !!((m.beats && m.beats.length) || m.len > 0 || (m.tags && m.tags.length) || (m.vol != null && m.vol < 100) || m.in != null || m.out != null);   // a video map is kept if it holds marks, a play length or tags
const mTags = (v) => (v && v.map && v.map.tags) || [];   // tags typed by the user (saved with the clip's map)
const vTags = (v) => { const m = mTags(v), a = (v && v.autoTags) || []; return a.length ? Array.from(new Set(m.concat(a))) : m; };   // plus the folder names
function allTags() { const st = new Set(); for (const v of videos) for (const t of vTags(v)) st.add(t); if (M && M.groups) for (const g of M.groups) st.add(g.tag); return Array.from(st).sort(); }
function laneValAt(key, vk, tm) { const a = M && M[key]; if (a) for (const x of a) if (tm >= x.from && tm < x.to) return x[vk]; return null; }
const groupAtTime = (tm) => laneValAt('groups', 'tag', laneT(tm));
function cleanLane(a, vk, okv) {   // painted bar ranges {from,to,<vk>}
  if (!Array.isArray(a)) return undefined;
  const out = [];
  for (const x of a.slice(0, 3000)) { if (!x || !Number.isFinite(x.from) || !Number.isFinite(x.to) || !(x.to > x.from)) continue; const v = okv(x[vk]); if (v != null) out.push({ from: x.from, to: x.to, [vk]: v, ...(x.b ? { b: 1 } : {}) }); }
  return out.length ? out : undefined;
}
const cleanGroups = (a) => cleanLane(a, 'tag', (v) => cleanTags([v])[0] || null);
const cleanSpeeds = (a) => cleanLane(a, 'f', (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0.2 && n <= 5 && Math.abs(n - 1) > 0.001 ? Math.round(n * 1000) / 1000 : null; });   // Video speed lane: marks go f times faster than the song's beats
/* runs of beats with the same cut length and video speed.
   cut: a clip never runs across the start of this one. A change of cut length always cuts. A change of speed cuts where whole
   bars are painted; a speed painted on a few beats only (no whole bar) plays on in the same clip, unless it leaves the video's
   beats between the song's beats, and then the clip is cut where it ends.
   cf: the speed the cuts follow (a few beats of another speed do not change the cuts).
   anchor: the beat the cuts are counted from: a bar line, or the start of a cut length painted on a few beats. After such a
   passing change the cuts go on as before it, on the bar lines */
function computeSegs() {
  SEG = []; HASF = false; SPDL = [];
  if (!M || !BARS.length) return;
  const N = B.length, cut = beatVals('sections', 'cut'), spd = beatVals('speeds', 'f'), line = new Uint8Array(N + 1);
  if (M.speeds) SPDL = laneRuns('speeds', 'f', spd);
  for (const bar of BARS) line[bar.s] = 1;
  line[N] = 1;
  for (let i = 0; i < N; i++) {
    const n = cut[i], f = spd[i] || 1, g = SEG[SEG.length - 1];
    if (g && g.n === n && g.f === f) g.e = i + 1; else SEG.push({ i: SEG.length, s: i, e: i + 1, n, f });
  }
  const whole = (s, e) => BARS.some((b) => b.s >= s && b.e <= e);
  const mark = (key, out) => {   // does the run of one speed (one cut length) that a segment belongs to hold a whole bar?
    for (let a = 0, z; a < SEG.length; a = z) {
      for (z = a + 1; z < SEG.length && SEG[z][key] === SEG[a][key];) z++;
      const long = whole(SEG[a].s, SEG[z - 1].e);
      for (let k = a; k < z; k++) SEG[k][out] = long;
    }
  };
  mark('f', 'fLong'); mark('n', 'nLong');
  const fd = M.downbeats && M.downbeats.length ? M.downbeats[0] : 0;
  // grids: per cut length and speed, the anchor last used over a whole bar (to start with, the unpainted song's own)
  const grids = new Map([['null|1', fd]]);
  let off = 0;   // video beats gone by since the last cut
  for (const g of SEG) {
    const p = SEG[g.i - 1];
    g.t0 = B[g.s]; g.t1 = g.e < N ? B[g.e] : beatEnd(N - 1);
    g.cf = g.fLong ? g.f : p ? p.cf : 1;
    if (!p) { g.cut = true; g.anchor = g.cf === 1 ? fd : g.s; }
    else {
      off += p.f * (p.e - p.s);
      const uneven = Math.abs(off - Math.round(off)) > 1e-6 && (g.f === 1 || g.fLong);
      g.cut = g.n !== p.n || (g.f !== p.f && ((g.fLong && p.fLong && line[g.s] === 1) || uneven));
      const known = grids.get(g.n + '|' + g.cf), back = !(p.nLong && p.fLong) && known !== undefined;   // after a passing change: as before it
      let bar = g.s;
      if (back) g.anchor = known;
      else if (g.cut) { while (g.nLong && bar > 0 && !line[bar]) bar--; g.anchor = bar; }   // (a short stretch counts from where it starts)
      else if (g.cf !== p.cf) { while (bar < N && !line[bar]) bar++; g.anchor = bar; }
      else g.anchor = p.anchor;
      g.back = back && g.cut;
      if (g.cut) off = 0;
    }
    if (whole(g.s, g.e)) grids.set(g.n + '|' + g.cf, g.anchor);
  }
  HASF = SEG.some((g) => g.f !== 1);
  let w = 0; for (let i = 0; i < SEG.length; i++) { SEG[i].W0 = w; if (SEG[i + 1]) w += SEG[i].f * (SEG[i + 1].s - SEG[i].s); }   // W0: how many lane beats have gone by at the segment's start
}
function segAt(k) { if (!SEG.length) return null; let lo = 0, hi = SEG.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (SEG[m].s <= k) lo = m; else hi = m - 1; } return SEG[lo]; }
const laneW = (pp) => { const g = segAt(pp); return g ? g.W0 + g.f * (pp - g.s) : pp; };   // beat position -> position on the Video speed lane (lane beats; continuous across sections)
const nAt = (k) => { const g = segAt(k); return g && g.n != null ? g.n : S.cutN; };   // clip length (beats) in force at beat k; <= 0 = play through
const nAtBeat = (k) => (k >= 0 && k < B.length ? nAt(k) : S.cutN);
const isBnd = (k) => { const g = segAt(k); if (g && g.i > 0 && g.s === k && g.cut) return true; return CUTB[lowerBound(CUTB, k)] === k; };   // a segment start that cuts, or a forced cut
function strictCut(k) {
  if (isBnd(k)) return true;
  const n = nAt(k), g = segAt(k); if (!(n > 0)) return false;
  if (g && g.cf !== 1) { const x = ((k - g.anchor) * g.cf) / n; return Math.abs(x - Math.round(x)) < 1e-6; }   // a Video speed section: a clip is n lane beats long
  return mod(k - (g ? g.anchor : 0), n) === 0;
}
function BT(p) {   // time of beat position p (fractions allowed; extrapolated outside the song's beats)
  const n = B.length; if (!n) return 0;
  if (p <= 0) return B[0] + p * (n > 1 ? B[1] - B[0] : 0.5);
  if (p >= n - 1) return B[n - 1] + (p - (n - 1)) * (n > 1 ? B[n - 1] - B[n - 2] : 0.5);
  const i = Math.floor(p); return B[i] + (p - i) * (B[i + 1] - B[i]);
}
function beatPos(t, tol) {   // song time -> beat position: a fraction when t is between beats; within `tol` of a beat (default 0.02) counts as that beat
  const n = B.length; if (!n) return 0;
  const i = lowerBound(B, t + 1e-9) - 1; if (i < 0) return 0; if (i >= n - 1) return n - 1;
  const f = (t - B[i]) / (B[i + 1] - B[i]), e = tol == null ? 0.02 : tol;
  return f < e ? i : f > 1 - e ? i + 1 : i + f;
}
function laneSubAfter(p, guard) {   // first cut after beat position p that falls between song beats in a Video speed section (cuts follow the lane's beats there); guard: not closer than half a clip, like the normal grid
  if (!HASF) return Infinity;
  return laneSubAfter0(p, guard);
}
function laneSubAfter0(p, guard) {
  if (!HASF) return Infinity;
  for (let g = segAt(Math.floor(p + 1e-6)); g; g = SEG[g.i + 1]) {
    const n = g.n != null ? g.n : S.cutN;
    if (g.cf === 1 || !(n > 0)) continue;
    const st = n / g.cf, e = Math.min(g.e, B.length), need = guard ? st / 2 : 1e-6;
    for (let m = Math.floor((Math.max(p, g.s) - g.anchor) / st + 1e-6) + 1; ; m++) {
      const q = g.anchor + m * st; if (q >= e - 1e-6) break;
      if (q > p + need && Math.abs(q - Math.round(q)) > 1e-6) return q;
    }
  }
  return Infinity;
}
const subAfter = (p) => { for (const q of SUBS) if (q > p + 1e-6) return q; return Infinity; };   // first in-between cut after beat position p
const fAt = (k) => { if (!HASF) return 1; const g = segAt(Math.floor(k + 1e-6)); return g ? g.cf : 1; };   // the speed the cuts follow at beat position k
const subFrom = (t) => { let r = Infinity; for (const q of SUBS) if (BT(q) >= t) { r = q; break; } return HASF ? Math.min(r, laneSubAfter(beatPos(t, 0) - 1e-5)) : r; };   // first in-between cut at or after time t
function nextBoundary(k, noSub) { const k0 = Math.floor(k + 1e-6), g = segAt(k0); let i = g ? g.i + 1 : 0; while (SEG[i] && !SEG[i].cut) i++; let b = SEG[i] ? SEG[i].s : B.length; const j = lowerBound(CUTB, k0 + 1); if (j < CUTB.length) b = Math.min(b, CUTB[j]); return noSub ? b : Math.min(b, subAfter(k)); }
function computeCueCuts() {
  const st = new Set(), pins = [], sub = new Set(), put = (p) => { if (Number.isInteger(p)) st.add(p); else sub.add(p); };
  if (M && M.cues && B.length) for (const c of M.cues) {
    if (c.type === 'cut') put(beatPos(c.t, 0.1));   // (0.1: after a small shift of the beats a cue still belongs to its beat)
    else if (c.type === 'clip') { const k = beatPos(c.t, 0.1); if (!pins.some((p) => p.k === k)) { pins.push({ k, c, end: 0 }); put(k); } }
  }
  if (M && M.groups && B.length) for (const g of M.groups) for (const tm of [g.from, g.to]) { const k = beatEdge(tm); if (k > 0 && k < B.length) st.add(k); }   // a group starts or ends here: do not let the old group's clip run on
  BACK = new Set();
  if (M && M.groups && B.length) for (const g of M.groups) {
    if (!g.b) continue;   // (painted over whole bars)
    const a = beatEdge(g.from), z = beatEdge(g.to);
    if (z - a < M.bar && !BARS.some((b) => b.s >= a && b.e <= z)) BACK.add(z);
  }
  pins.sort((a, b) => a.k - b.k);
  pins.forEach((p, i) => { p.end = Math.min(B.length, p.k + clamp(Math.round(p.c.beats) || 8, 1, 512), i + 1 < pins.length ? pins[i + 1].k : B.length); });   // a later marker takes over
  PINS = pins; CUTB = Array.from(st).sort((a, b) => a - b); SUBS = Array.from(sub).sort((a, b) => a - b);
  AUDCUES = !!(M && M.cues && M.cues.some((c) => c.type === 'audio'));
}
function pinAtBeat(k) { for (let i = PINS.length - 1; i >= 0; i--) if (PINS[i].k <= k + 1e-6) return k < PINS[i].end - 1e-6 ? PINS[i] : null; return null; }
const picsOn = () => S.usePics || !videos.some((v) => !v.photo && !v.bad);   // "Include pictures" (with no video to play, the pictures are used whatever it says)
function pinCands(c) {   // clips a pinned marker may show: one chosen clip, or every clip of a group
  if (!c) return [];
  const pics = picsOn(), okv = (v) => !v.bad && (v.photo ? pics : !S.markedOnly || v.vm);
  if (c.group) return videos.filter((v) => okv(v) && vTags(v).includes(c.group));
  if (!c.vid) return [];
  const v = videos.find((x) => okv(x) && vidKey(x.file) === c.vid); return v ? [v] : [];
}
const pinClip = (c) => pinCands(c)[0] || null;
function pinWhy(c) {   // why the chosen clip of a marker cannot be shown
  const v = videos.find((x) => vidKey(x.file) === c.vid);
  return ' · ' + (!v ? 'clip not loaded' : v.bad ? 'this browser cannot play the clip' : v.photo ? 'pictures are switched off in the Library' : 'the clip has no beat marks and "Only clips with marks" is on');
}
function genHits() {
  if (!M || !B.length) { HT = new Float64Array(0); HK = new Uint8Array(0); HS = new Uint8Array(0); return; }
  if (!BARS.length) { HT = B; HK = DF; HS = new Uint8Array(B.length); return; }
  const n = M.bar, ed = M.edits || { add: [], del: [] };
  const delSet = new Set(ed.del.map((t) => Math.round(t * 1000)));
  const ts = [], ks = [], ss = [];
  for (const bar of BARS) {
    for (let i = bar.s; i < bar.e; i++) {
      const fr = patFr(PATB[i], n);
      const pos = mod(i - M.down, n), iv = i + 1 < B.length ? B[i + 1] - B[i] : (i > 0 ? B[i] - B[i - 1] : 0.5);
      for (const f of fr[pos]) {
        const t = B[i] + f * iv, key = Math.round(t * 1000);
        if (delSet.has(key) || delSet.has(key - 1) || delSet.has(key + 1)) continue;
        ts.push(t); ks.push(pos === 0 && f === 0 ? 2 : f === 0 ? 1 : 0); ss.push(0);
      }
    }
  }
  const pats = ts.slice();
  for (const a of ed.add) {
    const q = lowerBound(pats, a - 0.01); if (q < pats.length && pats[q] <= a + 0.01) continue;   // the pattern has a hit there already
    const j = lowerBound(B, a - 0.01);
    ts.push(a); ks.push(j < B.length && Math.abs(B[j] - a) < 0.01 ? 1 : 0); ss.push(1);
  }
  const idx = ts.map((_, i) => i).sort((a, b) => ts[a] - ts[b]);
  HT = Float64Array.from(idx, (i) => ts[i]); HK = Uint8Array.from(idx, (i) => ks[i]); HS = Uint8Array.from(idx, (i) => ss[i]);
}
function derive() {
  ordStale();
  B = Float64Array.from(M ? M.beats : []);
  DF = new Uint8Array(B.length);
  const dl = [];
  if (M) for (let i = 0; i < B.length; i++) if (mod(i - M.down, M.bar) === 0) { DF[i] = 1; dl.push(i); }
  if (M) M.downbeats = dl;
  computeBars(); genHits(); computeSegs(); computeCueCuts();
  if (typeof edSync === 'function') edSync();
  if (typeof cdSync === 'function') cdSync();
  if (typeof cueSync === 'function') cueSync();
  if (typeof styleSync === 'function') styleSync();
  ordSync();
  $('bpmTxt').textContent = M ? M.bpm.toFixed(1) + ' BPM' + (M.source === 'manual' ? ' (edited)' : '') : '';
  $('bpmVal').textContent = M ? M.bpm.toFixed(2) : '-';
  if (M) $('barSel').value = String(M.bar);
}
function setMap(m) {
  if (m && pendingSave && pendingSave.m !== m && curFile && mapKey(pendingSave.f) === mapKey(curFile)) { clearTimeout(persistTimer); pendingSave = null; }   // a replacement map for the same song supersedes a waiting save
  if (m) { m.patterns = m.patterns || []; m.edits = m.edits || { add: [], del: [] }; }
  undoForget(); taps = [];
  M = m; derive(); A.loop = null;   // a loop belongs to the song it was set on
  if (typeof cdLoadStyle === 'function') cdLoadStyle();
  if (typeof bbLoadLook === 'function') bbLoadLook();
  if (typeof npLoadLook === 'function') npLoadLook();
}
function edSaveSet(t, st) { const sv = $('edSave'); if (!sv) return; sv.textContent = t; sv.dataset.s = st || 'ok'; }   // the little status pill in the editor
let pendingSave = null;   // {m, f}: the map and file whose save is waiting for the debounce
function flushSave() {   // write a waiting save now (song change, closing the page), to the file it belongs to
  clearTimeout(persistTimer); const p = pendingSave; pendingSave = null; if (!p) return;
  bkMark(mapKey(p.f));
  DB.put(mapKey(p.f), p.m).then((ok) => { if (!ok) bkMark(mapKey(p.f)); if (M === p.m) edSaveSet(ok ? 'saved' : 'not saved (no browser storage)', ok ? 'ok' : 'bad'); });
}
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });
function persistMap() {
  clearTimeout(persistTimer);
  edSaveSet('saving…', 'busy');
  if (curSong >= 0 && songs[curSong] && M) { const st = M.source === 'manual' ? 'edited' : 'auto'; if (songs[curSong].state !== st) { songs[curSong].state = st; renderLib(); } }
  if (M && curFile) { pendingSave = { m: M, f: curFile }; persistTimer = setTimeout(flushSave, 400); }
}
function mapChanged() { const held = HOLD.key; derive(); ordSave(); persistMap(); V.onSeek(); HOLD.key = held; V.reset(); }   // onSeek: warp plans point at the old grid (but an edit is no jump: a freeze keeps its still)
function medianInterval() {
  const iv = []; for (let i = 1; i < M.beats.length; i++) iv.push(M.beats[i] - M.beats[i - 1]);
  iv.sort((a, b) => a - b); return iv[iv.length >> 1] || 0.5;
}
function beatAt(beats, t) {   // where time t lies in a list of beats, counted in beats (also before the first and after the last)
  const i = clamp(lowerBound(beats, t + 1e-9) - 1, 0, beats.length - 2);
  return i + (t - beats[i]) / (beats[i + 1] - beats[i]);
}
function beatTime(beats, p) { const i = clamp(Math.floor(p), 0, beats.length - 2); return beats[i] + (p - i) * (beats[i + 1] - beats[i]); }
// deleted hits are remembered by their time: when a beat is dragged, they go along
const delMove = (del, from, to) => (from.length < 2 || to.length < 2 ? del.slice() : del.map((t) => +beatTime(to, beatAt(from, t)).toFixed(6)));
function delRegrid(del, old, anchor, p, ratio, anchorWas) {   // a new steady grid of period p through anchor: each deletion stays as many beats from the anchor as it was
  if (old.length < 2) return del.slice();
  const step = (old[old.length - 1] - old[0]) / (old.length - 1), steady = old.every((t, i) => !i || Math.abs(t - old[i - 1] - step) < 0.0005);
  const pos = steady ? (t) => (t - old[0]) / step : (t) => beatAt(old, t);   // (a steady grid can be counted on past the end of the song)
  const was = anchorWas == null ? Math.round(pos(anchor)) : anchorWas, mult = Math.abs(ratio - 2) < 0.06 ? 2 : Math.abs(ratio - 0.5) < 0.015 ? 0.5 : 1;   // half or double: the music's beats have not moved
  return del.map((t) => +(anchor + (pos(t) - was) * mult * p).toFixed(6));
}
function regen(bpm, anchor, anchorPos = 0, anchorWas) {   // anchor = time of a beat whose position in the bar is anchorPos (0 = downbeat)
  bpm = clamp(bpm, 30, 300);
  const p = 60 / bpm, dur = M.duration;
  const k0 = Math.ceil(-anchor / p - 1e-6), k1 = Math.floor((dur - anchor) / p + 1e-6);
  const beats = [];
  for (let k = k0; k <= k1; k++) beats.push(+(anchor + k * p).toFixed(4));
  const move = (ts) => delRegrid(ts, M.beats, anchor, p, bpm / M.bpm, anchorWas);
  if (M.edits) M.edits.del = move(M.edits.del); ordShift(move);
  M.beats = beats; M.bpm = bpm; M.grid = true; M.down = mod(-k0 - anchorPos, M.bar); M.source = 'manual';
}
function anchorTime() {
  const now = A.now(); let best = 0, bd = 1e9;
  for (let i = 0; i < B.length; i++) if (DF[i]) { const d = Math.abs(B[i] - now); if (d < bd) { bd = d; best = i; } }
  return B.length ? B[best] : 0;
}
let taps = [], tapUndone = false;
const burstT = {};
function undoForget() { ED.recSnap = false; tapUndone = false; for (const k in burstT) delete burstT[k]; }
function undoBurst(key = 'map') { const t = performance.now(); if (t - (burstT[key] || 0) > 900) pushUndo(); burstT[key] = t; }   // rapid repeats (held key, quick clicks) share one undo step
const act = {
  bpm(d) { if (!M) return; undoBurst(); regen(M.bpm + d, anchorTime()); mapChanged(); },
  half() { if (!M) return; pushUndo(); regen(M.bpm / 2, anchorTime()); mapChanged(); },
  double() { if (!M) return; pushUndo(); regen(M.bpm * 2, anchorTime()); mapChanged(); },
  shift(d) { if (!M) return; undoBurst(); if (M.edits) M.edits.del = M.edits.del.map((t) => +(t + d).toFixed(4)); M.beats = M.beats.map((t) => +(t + d).toFixed(4)); ordShift((ts) => ts.map((t) => t + d)); M.source = 'manual'; mapChanged(); },
  rotate() { if (!M) return; pushUndo(); M.down = mod(M.down + 1, M.bar); M.source = 'manual'; mapChanged(); },
  setBpm(v) { if (!M || !(v >= 30)) return false; pushUndo(); regen(v, anchorTime()); mapChanged(); },
  setOffset(v) {   // time of the first beat
    if (!M || !(v >= 0) || !B.length) return false;
    pushUndo();
    const d = v - M.beats[0];
    if (M.grid) regen(M.bpm, v, mod(0 - M.down, M.bar), 0);
    else { if (M.edits) M.edits.del = M.edits.del.map((t) => +(t + d).toFixed(4)); M.beats = M.beats.map((t) => +(t + d).toFixed(4)); ordShift((ts) => ts.map((t) => t + d)); }
    M.source = 'manual'; mapChanged();
  },
  setDown() {   // make the beat nearest the playhead the start of a bar
    if (!M || !B.length) return;
    const now = A.now(); let best = 0, bd = 1e9;
    for (let i = 0; i < B.length; i++) { const d = Math.abs(B[i] - now); if (d < bd) { bd = d; best = i; } }
    pushUndo(); M.down = mod(best, M.bar); M.source = 'manual'; mapChanged();
  },
  steady() {   // replace an irregular (detected / hand-moved) grid by a perfectly regular one: least-squares fit
    if (!M || B.length < 4) return;
    pushUndo();
    let sn = 0, si = 0, st = 0, sii = 0, sit = 0;
    for (let i = 0; i < B.length; i++) { sn++; si += i; st += B[i]; sii += i * i; sit += i * B[i]; }
    const den = sn * sii - si * si, b = (sn * sit - si * st) / den, a = (st - b * si) / sn;
    regen(60 / b, a, mod(0 - M.down, M.bar)); mapChanged();
  },
  bar(n) { if (!M || !(n >= 2 && n <= 7) || n === M.bar) return; pushUndo(); M.bar = n; M.down = mod(M.down, n); M.source = 'manual'; mapChanged(); },
  tap() {
    if (!M || !A.playing) return;
    const t = performance.now() / 1000, s = A.now();
    if (taps.length && t - taps[taps.length - 1].t > 2.5) { taps = []; tapUndone = false; }
    taps.push({ t, s });
    if (taps.length >= 4) {
      if (!tapUndone) { pushUndo(); tapUndone = true; }   // one undo step for a whole run of taps
      const first = taps[Math.max(0, taps.length - 8)], last = taps[taps.length - 1];
      const n = taps.length - Math.max(0, taps.length - 8) - 1;
      regen(60 / ((last.t - first.t) / n), last.s); mapChanged();
    }
  },
  async redetect() {
    if (!curFile || !A.buf) return;
    const file = curFile, tok = loadTok, old = M;   // the song can change while we analyze
    setMsg('Analyzing beats…');
    const m = await detect(A.buf, file);
    if (tok !== loadTok) return;
    if (old && m.source === 'default') { setMsg('No steady beat found: your beat map was left as it is'); setTimeout(() => setMsg(''), 3500); return; }
    edLeave();   // (a drag or typed text in progress belongs to the old beats)
    const before = old && M === old ? snapOf() : null, history = before && ED.undoFor === old ? ED.undo : [], loop = old && ED.loop && ED.loop.m === old ? ED.loop : null;
    if (old) { for (const k of ['patterns', 'edits', 'countdown', 'cues', 'sections', 'groups', 'looks', 'speeds', 'trp', 'trans', 'bg', 'clipSize', 'clipPos', 'bbLook', 'npLook', 'npText', 'order']) if (old[k]) m[k] = old[k]; }   // these are tied to time, not to the beat grid we just replaced
    setMsg(''); setMap(m); ordSave(); persistMap();
    if (before) { ED.undoFor = m; ED.undo = history; ED.redo = []; pushUndo(before); setMsg('Beats found again. Undo in the editor brings the old map back'); setTimeout(() => setMsg(''), 3500); }
    if (loop) { loop.m = m; loopApply(); }
    V.onSeek(); V.reset();
  },
};

