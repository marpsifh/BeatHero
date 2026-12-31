/* ============================================================ video warp (mapped clips) */
// A plan says: video mark (j + n/q) lands on song target (k0 + n); target = grid beat or pattern hit.
function markTime(vm, x) {
  const m = vm.length;
  if (x <= 0) return vm[0] + x * (vm[1] - vm[0]);
  if (x >= m - 1) return vm[m - 1] + (x - (m - 1)) * (vm[m - 1] - vm[m - 2]);
  const i = Math.floor(x); return vm[i] + (x - i) * (vm[i + 1] - vm[i]);
}
function repV(rep, jr) {   // where in the repeated timeline the real mark jr is first reached
  let v = jr; if (rep) for (const r of rep) if (r.b <= jr) v += (r.n - 1) * (r.b - r.a);
  return v;
}
function repReal(rep, x) {   // timeline position x (counting every repeat) -> position among the real marks
  let shift = 0;
  for (const r of rep) {
    const L = r.b - r.a, v0 = r.a + shift;
    if (x < v0) break;
    if (x < v0 + r.n * L) return r.a + ((x - v0) % L);   // inside a repeated part: round and round
    shift += (r.n - 1) * L;
  }
  return x - shift;
}
function vtAt(p, t) {   // video time that should be on screen at song time t
  const Tar = p.Tar, k0 = p.k0, last = Tar.length - 1;
  let x;
  if (p.pw) x = p.j + (laneW(beatPos(t, 0)) - laneW(k0) - p.oL) / p.q;   // across speed sections: counted in lane beats
  else {
    let n;
    if (t <= Tar[k0]) n = (t - Tar[k0]) / (p.o && k0 > 0 ? Tar[k0] - Tar[k0 - 1] : Tar[k0 + 1] - Tar[k0]);
    else { let i = lowerBound(Tar, t + 1e-9) - 1; if (i > last - 1) i = last - 1; n = (i - k0) + (t - Tar[i]) / (Tar[i + 1] - Tar[i]); }
    x = p.j + (n - (p.o || 0)) / p.q;
  }
  if (p.cyc && x > 0) x %= p.vlen;
  if (p.rep) x = repReal(p.rep, x);
  return markTime(p.vm, x);
}
function planEndTime(p, dur) {   // song time at which the warped clip runs out of video
  for (let i = p.k0; i < p.Tar.length; i++) if (vtAt(p, p.Tar[i]) >= dur - 0.05) return p.Tar[i];
  return Infinity;
}
function makePlan(clip, T0, T1, fromT) {   // fromT: optional start time inside the video (a pinned clip's 'start at')
  const no = (w) => { makePlan.why = w; return null; };
  makePlan.why = '';
  const vm = clip.vm;
  if (!S.useMaps) return no('video maps are off');
  if (!vm || vm.length < 3) return no('needs at least 3 marks');
  if (T0 == null || !M) return no('no song position');
  let Tar = clip.map && clip.map.land === 'hits' ? HT : B;
  let k0 = lowerBound(Tar, T0 - 0.005);
  if (Tar.length < 4 || k0 >= Tar.length - 1) return no('end of song');
  let f = 1, o = 0, oL = 0, pw = false;   // Video speed lane: f = how many times faster the marks go here; o = how far (in beats) the lane beat the marks count from lies before beat k0
  if (HASF) {   // (pw: the clip runs across the edge of a speed section, so its marks follow the lane beats through every section; oL = the same offset in lane beats)
    const pp = beatPos(T0, 0), g = segAt(Math.floor(pp + 0.01));
    let gE = T1 != null ? segAt(Math.max(pp, beatPos(T1, 0) - 1e-3)) : g;
    if (g && T1 == null) while (SEG[gE.i + 1] && !SEG[gE.i + 1].cut) gE = SEG[gE.i + 1];   // (a clip that plays through runs on to the next cut)
    // a speed that changes inside the clip, without a cut: the marks follow the beats through it, not the beatbar's hits
    if (g && Tar !== B) for (let i = g.i + 1; i <= gE.i; i++) if (!SEG[i].cut && SEG[i].f !== SEG[i - 1].f) { Tar = B; k0 = lowerBound(B, T0 - 0.005); break; }
    if (Tar === B && k0 >= B.length - 1) return no('end of song');
    if (g && Tar === B) for (let i = g.i; i <= gE.i; i++) if (SEG[i].f !== g.f) pw = true;
    if (pw) { const a = g.f === 1 ? Math.floor(pp + 0.01) : g.s + Math.floor((pp - g.s) * g.f + 0.01) / g.f; oL = laneW(a) - laneW(k0); }
    else if (g && g.f !== 1) {
      f = g.f;
      if (Tar === B) o = g.s + Math.floor((pp - g.s) * f + 0.01) / f - k0;
      else { const kS = lowerBound(Tar, B[Math.min(g.s, B.length - 1)] - 0.005); o = kS + Math.floor(Math.max(0, k0 - kS) * f + 0.01) / f - k0; }   // hits: the marks count from the section's first hit
    }
  }
  const kE = Math.min(Tar.length - 1, k0 + 16), ivS = (Tar[kE] - Tar[k0]) / Math.max(1, kE - k0);
  const iv = []; for (let i = 1; i < vm.length; i++) iv.push(vm[i] - vm[i - 1]);
  iv.sort((a, b) => a - b);
  const ivV = iv[iv.length >> 1];
  if (!(ivV > 0.02) || !(ivS > 0.02)) return no('marks too close together');
  // song targets per video mark. "Natural" doubles/halves until the speed is close to 1x; "exact" is always 1 : 1
  let q = 1;
  if (S.warpMode === 'natural') {
    let be = 1e9;
    for (const c of [0.25, 0.5, 1, 2, 3, 4]) { const e = Math.abs(Math.log(ivV / (c * ivS))) + 0.001 * Math.abs(Math.log(c)); if (e < be) { be = e; q = c; } }
  }
  q /= f;   // a faster section packs the marks closer together: the clip plays f times faster
  const rp = clip.rep && clip.rep.length ? clip.rep : null, vlen = vm.length - 1 + (rp ? rp.reduce((a, r) => a + (r.n - 1) * (r.b - r.a), 0) : 0);   // vlen: marks available, counting every repeat
  let j = 0, cyc = false, top = vlen - 1;   // top: the last mark this clip may start at
  if (T1 != null) {
    const nT = Math.max(1, pw ? Math.ceil(laneW(beatPos(T1, 0)) - laneW(k0) - oL) + 1 : f !== 1 && Tar === B ? Math.ceil(beatPos(T1, 0) - k0 - o) + 1 : lowerBound(Tar, T1 - 0.005) - k0), need = Math.ceil(nT / q) + 1, maxJ = vlen - need;
    const fj = fromT != null ? Math.min(lowerBound(vm, fromT - 0.01), vm.length - 2) : -1;
    top = maxJ; if (maxJ < 0) { cyc = true; top = 1e5; j = fj >= 0 ? repV(rp, fj) : S.randomStart ? repV(rp, Math.floor(Math.random() * (vm.length - 1))) : 0; }   // too few marks: loop around them
    else if (!rp) j = fj >= 0 ? Math.min(fj, maxJ) : S.randomStart ? Math.floor(Math.random() * (maxJ + 1)) : 0;
    else {   // with repeats the clip may start at any real mark that leaves enough marks ahead (counting the repeats)
      const ok = []; for (let r = 0; r < vm.length - 1; r++) if (repV(rp, r) <= maxJ) ok.push(r);
      const pick = fj >= 0 ? ok.filter((r) => r <= fj).pop() : S.randomStart ? ok[Math.floor(Math.random() * ok.length)] : 0;
      j = repV(rp, pick != null ? pick : 0);
    }
  }
  const p = { clip, vm, Tar, k0, T0, j, q, cyc, rep: rp, vlen, f, o, pw, oL, span: T1 != null ? T1 - T0 : null };
  if (fromT == null) while (vtAt(p, T0) < -1e-6 && p.j < top) p.j++;   // the song's first target comes later than the clip's first marks: start further on, or it would stand still until then
  p.startVT = Math.max(0, vtAt(p, T0));
  return p;
}

