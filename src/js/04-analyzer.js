/* ============================================================ beat analyzer (pure, runs in a worker) */
// <analyzer>
function downmixDecimate(chans, D) {
  const n = chans[0].length, m = Math.floor(n / D), ch = chans.length;
  const x = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    let s = 0; const o = i * D;
    for (let c = 0; c < ch; c++) { const d = chans[c]; for (let j = 0; j < D; j++) s += d[o + j]; }
    x[i] = s / (D * ch);
  }
  return x;
}

function analyzeCore(x, sr) {
  const N = 512, H = 128, NB = N / 2, hop = H / sr;
  const nF = Math.floor((x.length - N) / H) + 1;
  if (nF < 300) return null;
  const SHIFT = 0.0255;   // onset delay calibrated on synthetic drum tracks (seconds)
  // ---- FFT setup
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2);
  for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos((-2 * Math.PI * i) / N); sinT[i] = Math.sin((-2 * Math.PI * i) / N); }
  const bits = Math.log2(N), rev = new Uint16Array(N);
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) if ((i >> b) & 1) r |= 1 << (bits - 1 - b); rev[i] = r; }
  const re = new Float32Array(N), im = new Float32Array(N);
  function fft() {
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let s = 0; s < N; s += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = s + j, b = a + half;
          const tr = re[b] * cosT[k] - im[b] * sinT[k], ti = re[b] * sinT[k] + im[b] * cosT[k];
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  }
  // ---- onset envelopes (log-spectral flux): full band + low band (kick)
  const ampL = new Float32Array(nF), ampM = new Float32Array(nF), ampH = new Float32Array(nF), flat = new Float32Array(nF);   // loudness per band, not compressed: tells drums apart
  const prev = new Float32Array(NB), low = new Float32Array(nF), mid = new Float32Array(nF), high = new Float32Array(nF);
  for (let t = 0; t < nF; t++) {
    const o = t * H;
    for (let i = 0; i < N; i++) { re[rev[i]] = x[o + i] * win[i]; im[rev[i]] = 0; }
    fft();
    let fl = 0, fm = 0, fh = 0, pl = 0, pm = 0, ph = 0, ln = 0, sn = 0;
    for (let k = 1; k < NB; k++) {
      const pw = re[k] * re[k] + im[k] * im[k];
      if (k <= 8) pl += pw; else if (k <= 40) pm += pw; else ph += pw;
      if (k >= 16 && k <= 120) { ln += Math.log(pw + 1e-12); sn += pw; }
      const m = Math.log(1 + (1000 * Math.sqrt(pw)) / N);
      const d = m - prev[k];
      if (d > 0) { if (k <= 8) fl += d; else if (k <= 40) fm += d; else fh += d; }
      prev[k] = m;
    }
    if (t > 0) { low[t] = fl; mid[t] = fm; high[t] = fh; }
    ampL[t] = Math.sqrt(pl); ampM[t] = Math.sqrt(pm); ampH[t] = Math.sqrt(ph);
    flat[t] = Math.exp(ln / 105) / (sn / 105 + 1e-12);   // near 0 for notes, much higher for noise
  }
  function prep(a) {
    const n = a.length, cs = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + a[i];
    const out = new Float32Array(n), w = 47;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1);
      const v = a[i] - (cs[hi] - cs[lo]) / (hi - lo);
      out[i] = v > 0 ? v : 0; sum += out[i];
    }
    const mean = sum / n || 1e-9;
    for (let i = 0; i < n; i++) out[i] = Math.min(8, out[i] / mean);
    const sm = new Float32Array(n);
    for (let i = 0; i < n; i++) sm[i] = 0.25 * (out[Math.max(0, i - 1)] + out[Math.min(n - 1, i + 1)]) + 0.5 * out[i];
    return sm;
  }
  const el = prep(low), em = prep(mid), eh = prep(high);
  const e = new Float32Array(nF);          // kick-weighted combined onset envelope
  for (let i = 0; i < nF; i++) e[i] = el[i] + 0.6 * em[i] + 0.3 * eh[i];
  const interp = (a, p) => { const i = Math.floor(p); if (i < 0 || i >= a.length - 1) return 0; const f = p - i; return a[i] * (1 - f) + a[i + 1] * f; };
  // ---- global tempo: how well the onsets repeat half a beat, one beat and four beats later (autocorrelation), with a mild
  // preference for middling tempos. Each repeat is only compared with onsets a few seconds away, so a band that drifts or a
  // file whose tempo is not a round number scores as well as a drum machine (one fixed grid over the whole song would not)
  const mean0 = e.reduce((a, v) => a + v, 0) / nF, dev = Float32Array.from(e, (v) => v - mean0), acs = new Map();
  const acAt = (L) => {
    let v = acs.get(L);
    if (v === undefined) { let sum = 0; for (let i = L; i < nF; i++) sum += dev[i] * dev[i - L]; v = sum / Math.max(1, nF - L); acs.set(L, v); }
    return v;
  };
  const ac = (lag) => { const i = Math.floor(lag), f = lag - i; return (acAt(i) * (1 - f) + acAt(i + 1) * f) / (acAt(0) || 1); };
  const salience = (bpm) => {
    const L = 60 / bpm / hop;
    let v = 0, w = 0;
    for (const [beats, k] of [[0.5, 0.5], [1, 1], [4, 1]]) if (beats * L < nF * 0.6) { v += k * ac(beats * L); w += k; }
    return (v / (w || 1)) * Math.exp(-0.5 * Math.pow(Math.log2(bpm / 130) / 0.9, 2));
  };
  let bestBpm = 120, bestSc = -1e9;
  for (let bpm = 60; bpm <= 200; bpm += 0.25) { const sc = salience(bpm); if (sc > bestSc) { bestSc = sc; bestBpm = bpm; } }
  // to a finer value: the repeat many beats on pins it down
  for (const beats of [4, 8, 16]) {
    const L = (beats * 60) / bestBpm / hop;
    if (L * 1.02 > nF * 0.6) break;
    let top = Math.round(L);
    for (let l = Math.round(L * 0.99); l <= Math.round(L * 1.01); l++) if (acAt(l) > acAt(top)) top = l;
    const a = acAt(top - 1), b = acAt(top), c = acAt(top + 1), den = a - 2 * b + c, off = den < -1e-12 ? Math.max(-1, Math.min(1, (0.5 * (a - c)) / den)) : 0;
    if (b > 0) bestBpm = (beats * 60) / ((top + off) * hop);
  }
  // ---- a cross-rhythm (a part playing three against two, say) repeats too, and can win over the beat. The beat itself is
  // still the one heard on its own at the start and at the end: if one grid over the whole song, at another tempo, sits far
  // better on the sounds there than the tempo found above, that is the tempo of the song
  {
    const onGrid = (a, z, P) => {   // the onsets between two frames, on the best-placed grid of this period
      let best = 0;
      for (let ph = 0; ph < P; ph++) { let v = 0, c = 0; for (let p = a + ph; p < z; p += P) { v += interp(e, p); c++; } if (c && v / c > best) best = v / c; }
      return best;
    };
    let other = 120, top = -1;
    for (let bpm = 60; bpm <= 200; bpm += 0.5) { const v = onGrid(0, nF, 60 / bpm / hop) * Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 0.65, 2)); if (v > top) { top = v; other = bpm; } }
    const apart = Math.log2(other / bestBpm);
    if (Math.abs(apart - Math.round(apart)) > 0.06) {   // (not simply its double or half)
      let fine = other, fineV = -1;
      for (let b = other * 0.99; b <= other * 1.01; b += other * 0.0005) { const v = onGrid(0, nF, 60 / b / hop); if (v > fineV) { fineV = v; fine = b; } }
      const P = 60 / fine / hop, Q = 60 / bestBpm / hop, edge = Math.round(nF * 0.15);
      if (onGrid(0, edge, P) > 1.25 * onGrid(0, edge, Q) && onGrid(nF - edge, nF, P) > 1.25 * onGrid(nF - edge, nF, Q) && fineV >= onGrid(0, nF, Q)) bestBpm = fine;
    }
  }
  // ---- dynamic-programming beat tracker (Ellis 2007). periodsAt(t): the beat period(s), in frames, expected around frame t
  function track(periodsAt, alpha = 100) {   // alpha: how strongly it holds to the tempo
    const cs = new Float32Array(nF), bp = new Int32Array(nF).fill(-1), pens = new Map();
    const penFor = (T) => {
      let p = pens.get(T);
      if (!p) { p = { lo: Math.max(1, Math.round(T / 2)), hi: Math.round(T * 2) }; p.pen = new Float32Array(p.hi + 2); for (let d = p.lo; d <= p.hi; d++) p.pen[d] = alpha * Math.pow(Math.log(d / T), 2); pens.set(T, p); }
      return p;
    };
    for (let t = 0; t < nF; t++) {
      let best = 0, bi = -1;
      for (const T of periodsAt(t)) {
        const { lo, hi, pen } = penFor(T);
        for (let d = lo; d <= hi; d++) { const p = t - d; if (p < 0) break; const v = cs[p] - pen[d]; if (v > best) { best = v; bi = p; } }
      }
      cs[t] = e[t] + best; bp[t] = bi;
    }
    const last = periodsAt(nF - 1)[0];
    let end = nF - 1, bv = -1;
    for (let t = Math.max(0, nF - Math.round(last * 1.5)); t < nF; t++) if (cs[t] > bv) { bv = cs[t]; end = t; }
    const frames = [];
    for (let t = end; t >= 0; t = bp[t]) { frames.push(t); if (bp[t] < 0) break; }
    return frames.reverse();
  }
  // ---- tempo changes: the tempo in windows of 10 s, holding still unless the music clearly moves on
  function sections() {
    const W = Math.round(10 / hop), step = Math.round(1 / hop);
    if (nF < W * 2.5) return null;
    const cands = [];
    for (let bpm = Math.max(60, bestBpm * 0.6); bpm <= Math.min(200, bestBpm * 1.67); bpm *= 1.012) cands.push(bpm);
    const n = Math.floor((nF - W) / step) + 1, sc = [];
    for (let w = 0; w < n; w++) {
      const a = w * step, row = new Float32Array(cands.length);
      let top = 1e-9;
      for (let k = 0; k < cands.length; k++) {
        const P = 60 / cands[k] / hop;
        let best = 0;
        for (let ph = 0; ph < P; ph += 1) { let v = 0, c = 0; for (let p = a + ph; p < a + W; p += P) { v += interp(e, p); c++; } if (c && v / c > best) best = v / c; }
        row[k] = best * Math.exp(-0.5 * Math.pow(Math.log2(cands[k] / bestBpm) / 0.9, 2));
        if (row[k] > top) top = row[k];
      }
      for (let k = 0; k < cands.length; k++) row[k] /= top;
      sc.push(row);
    }
    // best path through the windows: staying put is free, a neighbouring tempo is cheap, a jump costs
    let acc = Float64Array.from(sc[0]);
    const back = [];
    for (let w = 1; w < n; w++) {
      let m = 0;
      for (let k = 1; k < cands.length; k++) if (acc[k] > acc[m]) m = k;
      const next = new Float64Array(cands.length), from = new Int16Array(cands.length);
      for (let k = 0; k < cands.length; k++) {
        let v = acc[m] - 2, f = m;
        for (let j = Math.max(0, k - 2); j <= Math.min(cands.length - 1, k + 2); j++) { const u = acc[j] - 0.03 * Math.abs(j - k); if (u > v) { v = u; f = j; } }
        next[k] = v + sc[w][k]; from[k] = f;
      }
      back.push(from); acc = next;
    }
    let k = 0;
    for (let j = 1; j < cands.length; j++) if (acc[j] > acc[k]) k = j;
    const path = new Array(n);
    for (let w = n - 1; w >= 0; w--) { path[w] = cands[k]; if (w) k = back[w - 1][k]; }
    // cut where it jumps
    const cuts = [0];
    for (let w = 1; w < n; w++) if (Math.abs(path[w] / path[w - 1] - 1) > 0.05) cuts.push(w);
    cuts.push(n);
    let segs = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const part = path.slice(cuts[i], cuts[i + 1]).sort((p, q) => p - q);
      segs.push({ a: cuts[i], b: cuts[i + 1], bpm: part[part.length >> 1] });
    }
    segs = segs.filter((g) => g.b - g.a >= 6);   // (a few windows of something else are a fill or a break)
    const merged = [];
    for (const g of segs) { const l = merged[merged.length - 1]; if (l && Math.abs(g.bpm / l.bpm - 1) < 0.05) l.b = g.b; else merged.push({ ...g }); }
    if (merged.length < 2) return null;
    return merged.map((g, i) => ({ from: i ? ((merged[i - 1].b + g.a) / 2) * step + W / 2 : 0, T: 60 / g.bpm / hop }));
  }
  const T0 = 60 / bestBpm / hop;
  let frames = track(() => [T0]);
  let segmented = false;
  // Beats that stray in the middle of a song, when its start and its end lie on one and the same even grid, are a
  // cross-rhythm in a steady song and not a change of tempo: the even grid is carried straight through it
  let steady = null;
  if (!evenEnough(toTimes(frames), 60 / bestBpm)) {
    const held = track(() => [T0], 1500), line = fitGrid(toTimes(held), 60 / bestBpm);
    const off = (t) => Math.abs(t - line.A - line.B * Math.round((t - line.A) / line.B));
    const onLine = (list) => list.filter((t) => off(t) < 0.04).length / Math.max(1, list.length);
    const loose = toTimes(frames), edge = (x.length / sr) * 0.15;
    // (a cross-rhythm throws beats far off the grid; a band that speeds up and slows down leaves them only a little off)
    const strays = loose.map(off).filter((d) => d >= 0.04).sort((p, q) => p - q), farOff = strays.length && strays[strays.length >> 1] > 0.065;
    if (farOff && line.rms < 0.025 && onLine(loose.filter((t) => t < edge)) >= 0.8 && onLine(loose.filter((t) => t > x.length / sr - edge)) >= 0.8) {
      steady = [];
      for (let k = Math.round((loose[0] - line.A) / line.B); line.A + k * line.B <= loose[loose.length - 1] + 0.04; k++) steady.push(line.A + k * line.B);
    }
  }
  const parts = steady || evenEnough(toTimes(frames), 60 / bestBpm) ? null : sections();
  if (parts) {
    const margin = 6 / hop;
    const near = (t) => {   // close to a change, both tempos are allowed and the tracker picks the moment
      const list = [];
      parts.forEach((g, i) => { const end = i + 1 < parts.length ? parts[i + 1].from : nF; if (t >= g.from - margin && t < end + margin) list.push(g.T); });
      return list.length ? list : [T0];
    };
    const other = track(near), fit = (f) => f.reduce((a, t) => a + e[t], 0) / Math.max(1, f.length);
    const even = (f) => { let ok = 0; for (let i = 1; i < f.length; i++) if (near(f[i]).some((T) => Math.abs((f[i] - f[i - 1]) / T - 1) < 0.06)) ok++; return ok / Math.max(1, f.length - 1); };
    // taken only if the beats then come out clearly more regular, and sit on sounds as well as before
    if (even(other) > even(frames) + 0.04 && fit(other) > fit(frames) * 0.99) { frames = other; segmented = true; }
  }
  if (frames.length < 8) return null;
  // sub-frame refinement -> seconds
  function toTimes(list) {
    return list.map((f) => {
      let d = 0;
      if (f > 0 && f < nF - 1) { const a = e[f - 1], b = e[f], c = e[f + 1], den = a - 2 * b + c; if (den < -1e-6) d = clamp(0.5 * (a - c) / den, -1, 1); }
      return (f + d) * hop + SHIFT;
    });
  }
  // a straight line through beat number -> time, leaving out strays
  function fitGrid(list, period) {
    let keep = list.map(() => true), A = list[0], B = period;
    for (let pass = 0; pass < 3; pass++) {
      let sn = 0, si = 0, st = 0, sii = 0, sit = 0;
      list.forEach((t, i) => { if (!keep[i]) return; sn++; si += i; st += t; sii += i * i; sit += i * t; });
      const den = sn * sii - si * si; if (!den) break;
      B = (sn * sit - si * st) / den; A = (st - B * si) / sn;
      keep = list.map((t, i) => Math.abs(t - (A + B * i)) < 0.04);
    }
    let rms = 0, kn = 0;
    list.forEach((t, i) => { if (keep[i]) { rms += Math.pow(t - (A + B * i), 2); kn++; } });
    rms = Math.sqrt(rms / Math.max(1, kn));
    return { A, B, rms, even: kn / list.length > 0.9 && rms < 0.02 };
  }
  function evenEnough(list, period) { return list.length > 1 && fitGrid(list, period).even; }
  let times = steady || toTimes(frames);
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  const dur = x.length / sr;
  // ---- half or double tempo: what the drums do on the beats and halfway between them
  const jump = (a, t) => { const f = Math.round((t - SHIFT) / hop); let hi = 0; for (let j = Math.max(3, f - 3); j <= Math.min(nF - 1, f + 3); j++) if (a[j] - a[j - 3] > hi) hi = a[j] - a[j - 3]; return hi; };
  const noisiness = (t) => {   // at the sharpest middle-band attack near t
    const f = Math.round((t - SHIFT) / hop); let hi = 0, at = f;
    for (let j = Math.max(3, f - 3); j <= Math.min(nF - 1, f + 3); j++) if (ampM[j] - ampM[j - 3] > hi) { hi = ampM[j] - ampM[j - 3]; at = j; }
    return Math.max(flat[Math.max(0, Math.min(nF - 1, at))], flat[Math.max(0, Math.min(nF - 1, at + 1))]);
  };
  const hits = (list) => list.map((t) => ({ l: jump(ampL, t), m: jump(ampM, t), h: jump(ampH, t), n: noisiness(t) }));
  const on = hits(times), off = hits(times.slice(1).map((t, i) => (t + times[i]) / 2)), all = on.concat(off);
  const loud = (key) => all.map((v) => v[key]).sort((p, q) => p - q)[Math.floor(all.length * 0.9)] || 0;
  const bigL = loud('l'), bigM = loud('m'), bigH = loud('h');
  const share = (list, is) => list.filter(is).length / Math.max(1, list.length), mean = (list, key) => list.reduce((a, v) => a + v[key], 0) / Math.max(1, list.length);
  const isKick = (v) => v.l > 0.25 * bigL, isSnare = (v) => v.m > 0.35 * bigM && v.h > 0.2 * bigH && v.n > 0.3, isDrum = (v) => isKick(v) || v.m > 0.35 * bigM;
  let bpm = bestBpm;
  if (bpm <= 100) {
    // kick and snare take turns on the beats and halfway between: the real beat is twice as fast
    const turns = (snares, kicks) => share(snares, isSnare) >= 0.7 && share(kicks, isKick) >= 0.35 && share(kicks, isSnare) <= 0.2 && mean(snares, 'l') < 0.4 * mean(kicks, 'l');
    if (turns(on, off) || turns(off, on)) { times = times.flatMap((t, i) => (i + 1 < times.length ? [t, (t + times[i + 1]) / 2] : [t])); bpm *= 2; }
  } else if (bpm >= 125) {
    // every other beat has no drum on it at all: the real beat is half as fast
    for (const keep of [0, 1]) {
      const strong = on.filter((v, i) => i % 2 === keep), weak = on.filter((v, i) => i % 2 !== keep);
      if (share(strong, isDrum) >= 0.85 && share(weak, isDrum) <= 0.1 && share(off, isDrum) <= 0.1) { times = times.filter((t, i) => i % 2 === keep); bpm /= 2; break; }
    }
  }
  // ---- robust linear fit: constant tempo -> use a perfectly regular grid
  const line = fitGrid(times, 60 / bpm), A0 = line.A, rms = line.rms;
  let B0 = line.B;
  const grid = !segmented && line.even;
  let beats = [];
  if (grid) {
    const k0 = Math.ceil(-A0 / B0 - 1e-6), k1 = Math.floor((dur - A0) / B0 + 1e-6);
    for (let k = k0; k <= k1; k++) beats.push(A0 + k * B0);
  } else {
    const iv = []; for (let i = 1; i < times.length; i++) iv.push(times[i] - times[i - 1]);
    const med = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
    const ivF = med(iv.slice(0, 8)), ivL = med(iv.slice(-8));
    const head = []; for (let t = times[0] - ivF; t >= 0; t -= ivF) head.unshift(t);
    const tail = []; for (let t = times[times.length - 1] + ivL; t <= dur; t += ivL) tail.push(t);
    beats = head.concat(times, tail);
    B0 = med(iv);
  }
  // ---- downbeat: bar position whose beats carry the most kick energy; if a backbeat (snare on 2 and 4) is
  //      visible in the mid/high bands, the downbeat must be one of the two beats without it
  const BAR = 4, sumL = new Float64Array(BAR), sumH = new Float64Array(BAR);
  beats.forEach((t, i) => {
    const f = Math.round((t - SHIFT) / hop); let ml = 0, mh = 0;
    for (let q = -2; q <= 2; q++) { const j = f + q; if (j >= 0 && j < nF) { ml = Math.max(ml, el[j]); mh = Math.max(mh, em[j] + eh[j]); } }
    sumL[mod(i, BAR)] += ml; sumH[mod(i, BAR)] += mh;
  });
  function mod(a, n) { return ((a % n) + n) % n; }
  let down = 0;
  const pairA = sumH[0] + sumH[2], pairB = sumH[1] + sumH[3];
  let cand = [0, 1, 2, 3];
  if (pairB > pairA * 1.15) cand = [0, 2]; else if (pairA > pairB * 1.15) cand = [1, 3];
  down = cand[0]; for (const p of cand) if (sumL[p] > sumL[down]) down = p;
  const byHarmony = harmonyDown(beats);
  if (byHarmony >= 0) down = byHarmony;
  return { beats, bpm: 60 / B0, bar: BAR, down, grid, rms, coarseBpm: bestBpm };
  // ---- chords mostly change where a bar starts: how much the notes change at each place in the bar (-1: no clear answer)
  function harmonyDown(list) {
    const M = 4096, hr = new Float32Array(M), hi = new Float32Array(M), notes = [];
    const note = new Int8Array(M / 2).fill(-1);   // which of the twelve notes each frequency belongs to (90 to 1100 Hz)
    for (let k = 1; k < M / 2; k++) { const f = (k * sr) / M; if (f >= 90 && f <= 1100) note[k] = mod(Math.round(12 * Math.log2(f / 55)), 12); }
    const half = [];   // the edges of every half beat
    for (let i = 0; i < list.length; i++) { const next = i + 1 < list.length ? list[i + 1] : list[i] + B0; half.push(list[i], (list[i] + next) / 2); }
    half.push(list[list.length - 1] + B0);
    for (let h = 0; h + 1 < half.length; h++) {
      const a = Math.max(0, Math.round(half[h] * sr)), z = Math.min(x.length, Math.round(half[h + 1] * sr), a + M), c = new Float32Array(12);
      if (z - a > 256) {
        for (let n = 0; n < M; n++) { hr[n] = a + n < z ? x[a + n] * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (z - a))) : 0; hi[n] = 0; }
        spectrum(hr, hi);
        for (let k = 1; k < M / 2; k++) if (note[k] >= 0) c[note[k]] += Math.sqrt(hr[k] * hr[k] + hi[k] * hi[k]);
      }
      notes.push(c);
    }
    // chords change at one place in the bar: on a beat, or half a beat ahead of it
    const sum = new Float64Array(8), count = new Float64Array(8);
    for (let h = 1; h < notes.length; h++) {
      let ab = 0, aa = 0, bb = 0;
      for (let n = 0; n < 12; n++) { const p = notes[h - 1][n], q = notes[h][n]; ab += p * q; aa += p * p; bb += q * q; }
      if (aa < 1e-6 || bb < 1e-6) continue;
      sum[h % 8] += 1 - ab / Math.sqrt(aa * bb); count[h % 8]++;
    }
    const by = Array.from(sum, (v, p) => v / Math.max(1, count[p])), barAt = (p) => mod(Math.ceil(p / 2), 4);
    let top = 0;
    for (let p = 1; p < 8; p++) if (by[p] > by[top]) top = p;
    const rest = by.reduce((m, v, p) => (barAt(p) !== barAt(top) && v > m ? v : m), 0), mean = by.reduce((a, v) => a + v, 0) / 8;
    // (only when one place stands far above the others: a weak preference is no better than chance on real recordings,
    // and the drums are the better guide there)
    return by[top] > 0.02 && by[top] > rest * 2 && by[top] - mean > 0.01 ? barAt(top) : -1;
  }
  function spectrum(re, im) {   // in-place FFT of any power-of-two length
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j |= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const ang = (-2 * Math.PI) / size, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let s0 = 0; s0 < n; s0 += size) {
        let cr = 1, ci = 0;
        for (let k = 0; k < size / 2; k++) {
          const a = s0 + k, b = a + size / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
}
// </analyzer>

function runAnalysis(x, sr) {
  return new Promise((res) => {
    try {
      const src = 'const analyzeCore=' + analyzeCore.toString() + ';onmessage=function(e){try{postMessage({r:analyzeCore(e.data.x,e.data.sr)})}catch(err){postMessage({err:String(err)})}}';
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = (ev) => { w.terminate(); if (ev.data.err) { console.warn('analyzer:', ev.data.err); res(null); } else res(ev.data.r); };
      w.onerror = () => { w.terminate(); try { res(analyzeCore(x, sr)); } catch (e) { res(null); } };
      w.postMessage({ x, sr });
    } catch (e) {
      try { res(analyzeCore(x, sr)); } catch (e2) { res(null); }
    }
  });
}

