/* ============================================================ beatbar renderer */
const cv = $('bar'), g = cv.getContext('2d');
let dpr = 1;
function resizeBar() {
  dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr);
}
let bbAng = 0, bbLoud = 0;   // extra spin of the indicator being drawn (motion styles); loudness (0..1) at the playhead
let bbRot = 0;   // direction the beats travel, as a rotation of the shapes (0 = to the left, -90deg = downwards)
function bbMarkPct() { return S.barLayout !== 'circle' && S.barMirror !== 'off' ? S.barMeet : S.marker; }   // where the hit marker sits along the bar (in mirror mode: the meeting point)
const bbDirs = (k, i) => (S.barMirror === 'both' ? [1, -1] : S.barMirror === 'alt' ? [i % 2 ? -1 : 1] : S.barMirror === 'bars' ? [k === 2 ? -1 : 1] : [1]);   // the sides a hit comes from: 1 = the far end (right / top), -1 = the near end (left / bottom)
/* ---- beat bar motion, color and extras (shared by the player, the export and the settings preview) */
let bbTm = 0, bbFixLoud = null;   // time of the beat being drawn (for the color options); a fixed loudness for the settings preview
const bbL = (t) => (bbFixLoud != null ? bbFixLoud : loudAt(t));
const bbHitT = (mir) => (S.barHitMs > 0 ? S.barHitMs / 1000 : mir ? 0.07 : 0.3);   // seconds a beat takes to vanish after the hit (auto: quick in mirror mode, so the two sides do not pile up)
function bbHitFx(q, mir) {   // after the hit, q = 0..1: [opacity, size factor, lift]
  if (q >= 1) return [0, 1, 0];
  switch (S.barHit) {
    case 'shrink': return [1 - q * 0.5, 1 - q, 0];
    case 'pop': return [1 - q, mir ? 1 : 1 + q * 1.1, 0];   // (mirror mode: no growth, so the two sides do not pile up)
    case 'rise': return [1 - q, 1, q];
    case 'stay': return [1, 1, 0];
    default: return [1 - q, mir ? 1 : 1 + q * 0.7, 0];
  }
}
const bbG = (u) => (S.barCurve === 'accel' ? 1.5 * u - 0.5 * u * u : S.barCurve === 'decel' ? 0.5 * u + 0.5 * u * u : u);   // approach curve, 0..1 -> 0..1 (accel: quicker near the marker)
const bbDist = (dt, la2, pps) => (dt <= 0 ? dt * pps : bbG(Math.min(dt / la2, 1)) * la2 * pps);   // pixels from the marker for a beat dt seconds away
function bbDepth(dt, la2) {   // [size factor, opacity factor] for a beat that is far away
  if (dt <= 0 || S.barDepth === 'off') return [1, 1];
  const u = Math.min(dt / la2, 1);
  return [S.barDepth === 'size' || S.barDepth === 'both' ? 1 - 0.55 * u : 1, S.barDepth === 'fade' || S.barDepth === 'both' ? 1 - 0.75 * u : 1];
}
function bbPathOff(dt, la2, k) {   // sideways offset (px, + = towards the middle of the picture) of a beat on its way in
  if (dt <= 0 || S.barPath === 'straight') return 0;
  const u = Math.min(dt / la2, 1), a = 22 * k;
  if (S.barPath === 'arc') return a * 1.4 * Math.pow(u, 1.5);
  if (S.barPath === 'wave') return a * Math.sin(dt * 7) * Math.min(1, u * 3);
  return a * 1.2 * Math.abs(Math.sin(dt * 4.5)) * Math.min(1, u * 4);   // bounce
}
const bbHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const bbRgbA = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const bbMix = (a, b, f) => { const x = bbRgbA(a), y = bbRgbA(b); return bbHex(x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f); };
function bbHsl(h, s, l) { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return bbHex(f(0) * 255, f(8) * 255, f(4) * 255); }
function bbHue(hex, deg) {   // the color with its hue turned by deg degrees
  const [r, g, b] = bbRgbA(hex).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d > 1e-6) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return bbHsl((h + deg) % 360, s, l);
}
function bbSecCol(t) {   // the color of the painted Look (else the painted Group) at time t
  const lk = laneValAt('looks', 'look', t); if (lk && LOOKS[lk]) return LOOKS[lk].col;
  const tg = groupAtTime(t); if (tg) { let h = 0; for (let i = 0; i < tg.length; i++) h = (h * 31 + tg.charCodeAt(i)) % 360; return bbHsl(h, 0.7, 0.55); }
  return null;
}
function bbColK(k) {   // the color of indicator kind k (2 bar start, 1 beat, 0 off-beat) for the beat at time bbTm, after the color mode
  const base = S['barC' + k];
  if (S.barCol === 'loud') { const f = clamp((bbL(bbTm) - 0.3) / 0.6, 0, 1); return f > 0 ? bbMix(base, S.barCL, f) : base; }
  if (S.barCol === 'cycle') return bbHue(base, (bbTm * 24) % 360);
  if (S.barCol === 'section') { const c = M ? bbSecCol(bbTm) : null; return c ? bbMix(base, c, 0.7) : base; }
  return base;
}
const CUE_ICON = { text: '\u{1F4AC}', flash: '\u26A1', strobe: '\u{1F4A1}', shake: '\u{1F4F3}', punch: '\u{1F44A}', tint: '\u{1F3A8}', look: '\u{1F441}', black: '\u2B1B', cut: '\u2702', countdown: '\u23F1', clip: '\u{1F4CC}', audio: '\u{1F50A}', trans: '\u27A1', bg: '\u{1F5BC}', size: '\u2922', pic: '\u{1F4F7}', freeze: '\u2744' };
function bbEdgeVals(now) {   // the screen-edge glow on a hit: { a: opacity, c: 'r,g,b' } or null
  if (S.barEdge === 'off' || !S.showBar || !HT.length) return null;
  const j = lowerBound(HT, now + 1e-9) - 1; if (j < 0) return null;
  const k = HK[j]; if (S.barEdge === 'bars' && k !== 2) return null;
  const a = 0.6 * Math.exp(-(now - HT[j]) * 7) * (k === 2 ? 1 : k === 1 ? 0.7 : 0.4);
  if (a < 0.01) return null;
  bbTm = HT[j]; return { a, c: bbRgb(bbColK(k === 2 ? 2 : 1)) };
}
function bbOver(W, H) {   // geometry of the layouts that cover the picture (side strip, rings): where the marker sits and how big things are
  const base = Math.min(W, H), hs = clamp(base / (S.barLayout === 'circle' ? 4 : 5), 84, 216), sc = clamp(hs / 120, 0.7, 1.8), sz = S.barSize / 100;
  if (S.barLayout === 'circle') return { x: W / 2, y: H / 2, hs, sc, sz };
  return { x: S.barSide === 'right' ? W - 48 * sc : 48 * sc, y: H * (1 - bbMarkPct() / 100), hs, sc, sz };
}
function bbMarkerPt(W, H, barH) {   // the hit marker's centre and radius for a W x H picture (used to put the countdown above it)
  if (S.barLayout === 'strip') return { x: (W * bbMarkPct()) / 100, y: H - barH + barH * 0.58, r: 30 * clamp(barH / 120, 0.7, 1.8) * S.barSize / 100 };
  const o = bbOver(W, H); return { x: o.x, y: o.y, r: 30 * o.sc * o.sz };
}
const bbH = () => (S.barLayout === 'strip' ? S.barH : 0);   // height the beat bar takes from the bottom of the picture
function bbBurst(gg, x, y, u, k, scale, sz) {   // hit effect at the marker, u = 0..1 since the hit
  const col = bbRgb(bbColK(k === 2 ? 2 : 1)), e = 1 - u;
  if (S.barBurst === 'ring') {
    for (let n = 0; n < 2; n++) {
      const uu = clamp(u - n * 0.2, 0, 1); if (uu <= 0 || uu >= 1) continue;
      gg.strokeStyle = 'rgba(' + col + ',' + (Math.pow(1 - uu, 1.5) * 0.65) + ')'; gg.lineWidth = (k === 2 ? 5 : 3) * (1 - uu) + 1;
      gg.beginPath(); gg.arc(x, y, (26 + uu * (k === 2 ? 56 : 36)) * scale * sz, 0, 6.2832); gg.stroke();
    }
  } else {
    const n = k === 2 ? 14 : 8; gg.strokeStyle = 'rgba(' + col + ',' + (e * 0.9) + ')'; gg.lineWidth = 2.5; gg.lineCap = 'round'; gg.beginPath();
    for (let i = 0; i < n; i++) { const an = (i * 6.2832) / n + k * 0.3, r1 = (28 + u * 20) * scale * sz, r2 = r1 + (10 + u * 24) * scale * sz; gg.moveTo(x + Math.cos(an) * r1, y + Math.sin(an) * r1); gg.lineTo(x + Math.cos(an) * r2, y + Math.sin(an) * r2); }
    gg.stroke(); gg.lineCap = 'butt';
  }
}
function bbCounter(gg, x, y, now, scale, sz, lim, W) {   // "bar 3 · 2" / "2" under (or over) the marker
  if (!M || B.length < 2) return;
  const i = clamp(lowerBound(B, now + 1e-9) - 1, 0, B.length - 1), rel = i - M.down, bt = mod(rel, M.bar) + 1, bar = Math.floor(rel / M.bar) + 1;
  let al = 1, pop = 1;
  if (S.barCountWhen === 'bars') { if (bt !== 1) return; const el = now - B[i]; al = clamp(1 - el / 0.8, 0, 1); pop = 1 + 0.25 * Math.exp(-el * 12); if (al <= 0.01) return; }
  const txt = S.barCount === 'beat' ? String(bt) : 'Bar ' + bar + ' \u00b7 ' + bt, px = Math.round(18 * scale * Math.max(0.8, sz) * (S.barCountSize / 100) * pop);
  const fam = { sans: 'system-ui,sans-serif', impact: 'Impact,Haettenschweiler,"Arial Black",sans-serif', mono: 'ui-monospace,Consolas,monospace', serif: 'Georgia,"Times New Roman",serif' }[S.barCountFont] || 'system-ui,sans-serif';
  gg.save(); gg.globalAlpha = al;
  gg.font = '700 ' + px + 'px ' + fam; gg.textAlign = 'center'; gg.textBaseline = 'middle';
  const yy = S.barCountPos === 'above' ? Math.max(y - 24 * scale * sz * 1.15 - px * 0.55, px * 0.55 + 1) : Math.min(y + 24 * scale * sz * 1.15 + px * 0.55, lim - px * 0.55 - 1);
  const half = gg.measureText(txt).width / 2 + 4; x = clamp(x, half, W - half);   // (a marker close to the edge: the text stays on the screen)
  gg.lineWidth = 4; gg.lineJoin = 'round'; gg.strokeStyle = 'rgba(0,0,0,.6)'; gg.strokeText(txt, x, yy);
  gg.fillStyle = 'rgba(' + bbRgb(S.barMMode === 'custom' ? S.barMCol : S.barC1) + ',.95)'; gg.fillText(txt, x, yy);
  gg.restore();
}
function drawBar(now, gx, W0, H0, cutOv) {   // live: the bar canvas; the video export passes its own context, size and next cut time
  const gg = gx || g, W = W0 || cv.clientWidth, Hh = H0 || cv.clientHeight;
  if (!gx) { gg.setTransform(dpr, 0, 0, dpr, 0, 0); gg.clearRect(0, 0, W, Hh); }
  if (!S.showBar) return;
  const lay = S.barLayout, la = S.lookahead, sz = S.barSize / 100, mir = lay !== 'circle' && S.barMirror !== 'off';
  let y, mx, pps = 1, scale, hsM = Hh, o = null, rot0 = 0;
  if (lay === 'strip') { y = Hh * 0.58; mx = W * bbMarkPct() / 100; pps = (mir ? Math.max(mx, W - mx) : W - mx) / la; scale = clamp(Hh / 120, 0.7, 1.8); }   // (mirror: the same speed on both sides, so the shorter side shows fewer beats ahead)
  else { o = bbOver(W, Hh); mx = o.x; y = o.y; scale = o.sc; hsM = o.hs; if (lay === 'side') { pps = (mir ? Math.max(y, Hh - y) : y) / la; rot0 = -Math.PI / 2; } }
  bbRot = rot0; bbTm = now;
  bbBack(gg, W, Hh, y, o);
  if (!HT.length) { drawMarker(mx, y, 0, false, gg, hsM); return; }
  const j = lowerBound(HT, now + 1e-9) - 1;
  const since = j >= 0 ? now - HT[j] : 9, pulse = clamp(1 - since / 0.24, 0, 1);
  bbLoud = S.barReact !== 'off' ? loudAt(now) : 0; bbAng = 0;
  if (S.barBurst !== 'off') for (let q = j; q >= 0 && q > j - 2; q--) { const sn = now - HT[q]; if (sn >= 0 && sn < 0.6) { bbTm = HT[q]; bbBurst(gg, mx, y, sn / 0.6, HK[q], scale, sz); } }
  bbTm = now; drawMarker(mx, y, pulse, j >= 0 && HK[j] === 2, gg, hsM);
  if (S.barGhost && j + 1 < HT.length) {   // a ring closing in on the marker just before the next hit
    const dn = HT[j + 1] - now;
    if (dn > 0 && dn < 0.7) {
      const u = dn / 0.7, kk = HK[j + 1]; bbTm = HT[j + 1]; bbAng = 0;
      gg.strokeStyle = 'rgba(' + bbRgb(bbColK(kk === 2 ? 2 : 1)) + ',' + (0.12 + 0.5 * (1 - u)) + ')'; gg.lineWidth = kk === 2 ? 4 : 2.5;
      bbShape(gg, S.barMSh, mx, y, 24 * clamp(hsM / 120, 0.7, 1.8) * sz * (1 + 1.1 * u)); gg.stroke();
    }
  }
  if (S.barCount !== 'off') bbCounter(gg, mx, y, now, scale, sz, lay === 'strip' ? Hh : 1e9, W);
  const cutT = cutOv != null ? cutOv : V.nextCutBeat >= 0 && V.nextCutBeat < B.length ? V.nextCutTime : -1, cdT = cdTargetTime();
  const rM = 24 * scale * sz, Rmax = Math.min(W, Hh) * 0.46, la2 = la + 48 / pps, sdir = S.barSide === 'right' ? -1 : 1, hitT = bbHitT(mir);
  const trail = lay !== 'circle' && S.barTrail !== 'off' ? (S.barTrail === 'long' ? 0.55 : 0.25) * pps : 0;
  if (S.barTicks && lay !== 'circle' && M) {   // a small tick for every beat of the song, also the ones the hit pattern skips
    for (let n = lowerBound(B, now); n < B.length; n++) {
      const dt = B[n] - now; if (dt > la2) break;
      const bar = M.bar > 0 && mod(n - M.down, M.bar) === 0, h = (bar ? 14 : 8) * scale, dd = bbDist(dt, la2, pps), al = (bar ? 0.6 : 0.35) * bbDepth(dt, la2)[1];
      gg.strokeStyle = 'rgba(' + bbRgb(S.barLineCol) + ',' + al + ')'; gg.lineWidth = bar ? 2.5 : 1.5; gg.beginPath();
      for (const dr of mir ? [1, -1] : [1]) { if (lay === 'side') { const yy = y - dr * dd; gg.moveTo(mx - h, yy); gg.lineTo(mx + h, yy); } else { const x = mx + dr * dd; gg.moveTo(x, y - h); gg.lineTo(x, y + h); } }
      gg.stroke();
    }
  }
  if (S.barCues && lay !== 'circle' && M && M.cues && M.cues.length) {   // icons for the cues that are coming up
    const rr = 11 * scale * sz, off = 40 * scale * sz;
    gg.font = Math.round(rr * 1.25) + 'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui,sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
    for (const c of M.cues) {
      const dt = c.t - now; if (dt > la2 || dt < -0.25) continue;
      const T = CUE_TYPES[c.type]; if (!T) continue;
      const dd = dt > 0 ? bbDist(dt, la2, pps) : 0, x = lay === 'side' ? mx + sdir * off : mx + dd, yy = lay === 'side' ? y - dd : y - off;
      if (x > W + 20 || yy < -20) continue;
      gg.globalAlpha = dt < 0 ? 1 + dt / 0.25 : clamp((la2 - dt) / 0.4, 0, 1);
      gg.fillStyle = 'rgba(0,0,0,.55)'; gg.strokeStyle = T.col; gg.lineWidth = 2; gg.beginPath(); gg.arc(x, yy, rr, 0, 6.2832); gg.fill(); gg.stroke();
      gg.fillStyle = '#fff'; gg.fillText(CUE_ICON[c.type] || '\u2022', x, yy + rr * 0.06);
    }
    gg.globalAlpha = 1;
  }
  const marks = (x, yy, r, dt, t, k, ang) => {   // the ring on main beats and the one on the countdown's 0 (see bbMarkRing)
    if (dt > 0 && (S.barRing === 'cut' ? cutT >= 0 && Math.abs(t - cutT) < 0.004 : S.barRing === 'bar' && k === 2)) bbMarkRing(gg, 'barRing', k, x, yy, r, ang);
    if (S.barCdRing && cdT >= 0 && Math.abs(t - cdT) < 0.004) bbMarkRing(gg, 'barCdRing', k, x, yy, r, ang);
  };
  for (let i = lowerBound(HT, now - Math.max(0.3, hitT)); i < HT.length; i++) {
    const dt = HT[i] - now, k = HK[i];
    if (lay === 'circle' ? dt > la : dt > la2) break;
    bbTm = HT[i];
    const bl = S.barReact === 'all' ? 1 + (S.barReactAmt / 100) * 0.7 * (loudAt(HT[i]) - 0.35) : 1;   // a louder beat is drawn bigger than a quiet one
    const an = bbAnimOf(dt), r0 = (k === 2 ? 19 : k === 1 ? 12.5 : 8) * scale * sz * (S['barSz' + k] / 100) * bl * an[1];
    if (lay === 'circle') {
      let a, R;
      if (dt < 0) { const h = bbHitFx(clamp(-dt / hitT, 0, 1), false); a = h[0]; R = rM * h[1]; } else { a = clamp((1 - dt / la) * 2.2, 0, 1); R = rM + bbG(dt / la) * (Rmax - rM); }
      if (a <= 0.01) continue;
      gg.globalAlpha = a; bbAng = an[0]; bbRingInd(gg, k, mx, y, R, sz * bl); bbAng = 0;
      marks(mx, y, R, dt, HT[i], k, an[0]);
      gg.globalAlpha = 1; continue;
    }
    const dirs = bbDirs(k, i), use = dt < 0 ? [dirs[0]] : dirs;   // after the hit a beat fades out once, on its first side
    const dd = dt < 0 && S.barHit !== 'fade' ? 0 : bbDist(dt, la2, pps), dp = bbDepth(dt, la2), po = bbPathOff(dt, la2, scale * sz);
    for (const dr of use) {
      let x = mx, yy = y, a = dp[1], r = r0 * dp[0];
      if (lay === 'side') { yy = y - dr * dd; x = mx + sdir * po; if (dr > 0 ? yy < -40 : yy > Hh + 40) continue; if (dt >= 0) a *= clamp((dr > 0 ? yy : Hh - yy) / 80, 0, 1); }
      else { x = mx + dr * dd; yy = y - po; if (dr > 0 ? x > W + 40 : x < -40) continue; if (dt >= 0) a *= clamp((dr > 0 ? W - x : x) / 80, 0, 1); }
      if (dt < 0) {   // the hit style: how a beat leaves once it has reached the marker
        const h = bbHitFx(clamp(-dt / hitT, 0, 1), mir); a = h[0]; r *= h[1];
        if (h[2]) { if (lay === 'side') x += sdir * h[2] * 34 * scale; else yy -= h[2] * 34 * scale; }
      }
      if (a <= 0.01) continue;
      gg.globalAlpha = a; bbRot = dr > 0 ? rot0 : rot0 + Math.PI;
      if (S.barLines && k === 2 && lay !== 'circle') {   // a thin line across the bar at each bar start
        const hl = 46 * scale; gg.strokeStyle = 'rgba(' + bbRgb(S.barLineCol) + ',.55)'; gg.lineWidth = 2; gg.beginPath();
        if (lay === 'side') { gg.moveTo(x - hl, yy); gg.lineTo(x + hl, yy); } else { gg.moveTo(x, y - hl); gg.lineTo(x, y + hl); }
        gg.stroke();
      }
      if (trail && dt > 0) {   // a fading tail back towards where the beat came from
        const ex = lay === 'side' ? x : x + dr * trail, ey = lay === 'side' ? yy - dr * trail : yy, tc = bbRgb(bbColK(k)), gr = gg.createLinearGradient(x, yy, ex, ey);
        gr.addColorStop(0, 'rgba(' + tc + ',.55)'); gr.addColorStop(1, 'rgba(' + tc + ',0)');
        gg.strokeStyle = gr; gg.lineWidth = Math.max(2, r * 0.9); gg.lineCap = 'round'; gg.beginPath(); gg.moveTo(x, yy); gg.lineTo(ex, ey); gg.stroke(); gg.lineCap = 'butt';
      }
      bbAng = an[0]; bbInd(gg, k, x, yy, r); bbAng = 0;
      marks(x, yy, r, dt, HT[i], k, an[0]);
      gg.globalAlpha = 1;
    }
    bbRot = rot0;
  }
}
function drawMarker(mx, y, pulse, dn, gg = g, Hh = 0) {
  const sc = clamp((Hh || cv.clientHeight) / 120, 0.7, 1.8) * S.barSize / 100 * (1 + (S.barReact !== 'off' ? (S.barReactAmt / 100) * 0.6 * bbLoud : 0)), r = (24 + pulse * 6) * sc;
  const col = bbRgb(S.barMMode === 'custom' ? S.barMCol : bbColK(dn ? 2 : 1)), sh = S.barMSh, oc = bbRgb(S.barOutCol);
  if (pulse > 0) {
    gg.strokeStyle = 'rgba(' + col + ',' + (pulse * 0.6) + ')'; gg.lineWidth = 3;
    bbShape(gg, sh, mx, y, r + (1 - pulse) * 34 * sc); gg.stroke();
  }
  gg.shadowBlur = pulse * 26 * bbK(gg); gg.shadowColor = 'rgb(' + col + ')';
  gg.strokeStyle = 'rgba(' + oc + ',' + (0.6 + 0.4 * pulse) + ')'; gg.lineWidth = 3.5;
  bbShape(gg, sh, mx, y, r); gg.stroke();
  gg.shadowBlur = 0;
  gg.fillStyle = 'rgba(' + col + ',' + (0.12 + pulse * 0.4) + ')'; bbShape(gg, sh, mx, y, r); gg.fill();
}
/* ---- beat bar look: shapes, colors, line and shade (shared by the player, the export and the settings preview) */
const bbRgb = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255); };
const bbK = (gg) => (gg === g ? dpr : gg.__k || 1);   // shadowBlur does not follow the canvas transform
const bbExt = (sh) => (sh === 'bar' || sh === 'symbol' || sh === 'image' ? 1.2 : sh === 'star' || sh === 'diamond' || sh === 'triangle' ? 1.15 : 1);   // how far the shape reaches past r (for the cut / countdown rings)
const BB_SAME_GAP = { star: 2, triangle: 1.7, bar: 2, heart: 1.35, diamond: 1.25 };   // pointed shapes need more room for the same visible gap
const BB_RING_FIT = { circle: 1, square: 1.15, diamond: 1.25, triangle: 1.5, star: 1.45, hexagon: 1.08, heart: 1.35 };   // how much wider each ring shape must be to go around a beat
function bbMarkRing(gg, p, k, x, y, r, ang) {   // a ring around a beat; p picks the settings: 'barRing' (main beats) or 'barCdRing' (the countdown's 0); r = the beat's own radius
  const beat = S['barSh' + k], want = S[p + 'Sh'], rings = S.barLayout === 'circle';   // in the rings layout the beats are big outlines: the ring follows their shape, just outside
  const same = rings || (want === 'same' && !BBS_IND.includes(beat)), sh = same ? (BBS_IND.includes(beat) ? 'circle' : beat) : want === 'same' ? 'circle' : want;
  const gap = S[p + 'Gap'], R = same ? r + gap * (rings ? 1 : BB_SAME_GAP[sh] || 1) : r * bbExt(beat) * BB_RING_FIT[sh] + gap, keepRot = bbRot, keepAng = bbAng, w = S[p + 'W'], st = S[p + 'Style'];
  if (!same && sh !== 'triangle') bbRot = 0;   // only an arrow (or a copy of the beat) turns with the direction of travel
  bbAng = same ? ang || 0 : 0;
  gg.strokeStyle = S[p + 'Col']; gg.lineWidth = w;
  if (st === 'dashed') gg.setLineDash(p === 'barCdRing' ? [2 + w, 1 + w] : [4 + w, 2 + w]);   // the countdown's dashes are a little shorter
  if (st === 'dotted') { gg.setLineDash([0.1, w * 2.2]); gg.lineCap = 'round'; }
  bbShape(gg, sh, x, y, R); gg.stroke();
  gg.setLineDash([]); gg.lineCap = 'butt'; bbRot = keepRot; bbAng = keepAng;
}
function bbShape(gg, sh, x, y, r) {   // builds the path of one indicator (the arrow points the way the beats travel)
  const c = Math.cos(bbRot + bbAng), sn = Math.sin(bbRot + bbAng), P = (dx, dy) => [x + dx * c - dy * sn, y + dx * sn + dy * c];
  const poly = (pts) => { pts.forEach(([dx, dy], i) => { const q = P(dx * r, dy * r); gg[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); gg.closePath(); };
  gg.beginPath();
  if (sh === 'square') poly([[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]]);
  else if (sh === 'diamond') poly([[0, -1.15], [1.15, 0], [0, 1.15], [-1.15, 0]]);
  else if (sh === 'triangle') poly([[-1.15, 0], [0.85, -1], [0.85, 1]]);
  else if (sh === 'star') { const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.5 : 1.15; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); } poly(pts); }
  else if (sh === 'hexagon') { const pts = []; for (let i = 0; i < 6; i++) pts.push([Math.cos(i * Math.PI / 3) * 1.05, Math.sin(i * Math.PI / 3) * 1.05]); poly(pts); }
  else if (sh === 'bar') poly([[-0.28, -1.2], [0.28, -1.2], [0.28, 1.2], [-0.28, 1.2]]);
  else if (sh === 'heart') {
    const B = (ax, ay, bx, by, cx, cy) => { const a1 = P(ax * r, ay * r), b1 = P(bx * r, by * r), c1 = P(cx * r, cy * r); gg.bezierCurveTo(a1[0], a1[1], b1[0], b1[1], c1[0], c1[1]); };
    const m0 = P(0, 0.95 * r); gg.moveTo(m0[0], m0[1]); B(-1.5, -0.1, -0.7, -1.2, 0, -0.4); B(0.7, -1.2, 1.5, -0.1, 0, 0.95); gg.closePath();
  } else gg.arc(x, y, r, 0, 6.2832);
}
function bbAnimOf(dt) {   // motion style: [extra rotation, size factor] for a beat that is dt seconds away (rest = [0, 1] at the marker)
  if (dt <= 0 || S.barAnim === 'none') return [0, 1];
  if (S.barAnim === 'spin') return [dt * 3.2, 1];
  if (S.barAnim === 'wobble') return [0.45 * Math.sin(dt * 9), 1];
  return [0, 1 + 0.22 * Math.sin(dt * 10)];   // pulse
}
const BBI = { bmp: null };   // the picture for the "My image" shape (kept in this browser, not in the backup)
function bbPic(gg, sh, x, y, r, col) {   // a symbol or a picture as the indicator (not a path, so it is drawn here)
  gg.save(); gg.translate(x, y); gg.rotate(bbAng);
  gg.shadowBlur = S.barGlow * bbK(gg); gg.shadowColor = col;
  if (sh === 'image' && BBI.bmp) { const b = BBI.bmp, m = Math.max(b.width, b.height), w = (b.width / m) * r * 2.4, h = (b.height / m) * r * 2.4; gg.drawImage(b, -w / 2, -h / 2, w, h); }
  else if (sh === 'image') { gg.fillStyle = col; gg.beginPath(); gg.arc(0, 0, r, 0, 6.2832); gg.fill(); }   // no picture chosen yet
  else {
    const t = S.barSym || '♪';
    gg.font = Math.round(r * 2.3) + 'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui,sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
    if (S.barOutline) { gg.lineWidth = 3; gg.lineJoin = 'round'; gg.strokeStyle = 'rgba(' + bbRgb(S.barOutCol) + ',.85)'; gg.strokeText(t, 0, r * 0.08); }
    gg.fillStyle = col; gg.fillText(t, 0, r * 0.08);
  }
  gg.restore();
}
const LD = { buf: null, env: null, step: 0.02 };   // loudness of the song, 50 values a second, 0..1 (for "React to loudness")
function buildLoud(b) {
  const sr = b.sampleRate, c0 = b.getChannelData(0), c1 = b.numberOfChannels > 1 ? b.getChannelData(1) : null, w = Math.max(1, Math.round(sr * LD.step)), n = Math.ceil(b.length / w), e = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = i * w, z = Math.min(b.length, a + w); let sum = 0, m = 0; for (let j = a; j < z; j += 4) { const v = c1 ? (c0[j] + c1[j]) * 0.5 : c0[j]; sum += v * v; m++; } e[i] = m ? Math.sqrt(sum / m) : 0; }
  for (let i = 1; i < n; i++) e[i] = Math.max(e[i], e[i - 1] * 0.88);   // quick rise, slow fall
  const p = Float32Array.from(e).sort()[Math.floor(0.95 * (n - 1))] || 1e-6;
  for (let i = 0; i < n; i++) e[i] = Math.min(1, e[i] / p);
  LD.buf = b; LD.env = e;
}
function loudAt(t) {
  const b = A.buf; if (!b) return 0;
  if (LD.buf !== b) buildLoud(b);
  const f = t / LD.step, i = Math.floor(f); if (i < 0 || i >= LD.env.length - 1) return 0;
  return LD.env[i] + (LD.env[i + 1] - LD.env[i]) * (f - i);
}
function bbInd(gg, k, x, y, r) {   // one beat / bar start / off-beat hit
  const sh = S['barSh' + k], col = bbColK(k);
  if (sh === 'symbol' || sh === 'image') { bbPic(gg, sh, x, y, r, col); return; }
  gg.shadowBlur = S.barGlow * bbK(gg); gg.shadowColor = col;
  if (sh === 'ring') { gg.strokeStyle = col; gg.lineWidth = Math.max(3, r * 0.3); bbShape(gg, 'circle', x, y, r * 0.85); gg.stroke(); gg.shadowBlur = 0; return; }
  gg.fillStyle = col; bbShape(gg, sh, x, y, r); gg.fill();
  gg.shadowBlur = 0;
  if (S.barOutline) { gg.lineWidth = 2; gg.strokeStyle = 'rgba(' + bbRgb(S.barOutCol) + ',.85)'; gg.stroke(); }
}
function bbRingInd(gg, k, x, y, R, sz) {   // the "rings" layout: an outline of the shape that closes in on the marker
  const sh = S['barSh' + k], col = bbColK(k);
  const lw = (k === 2 ? 5 : k === 1 ? 3.5 : 2.5) * Math.max(0.8, sz), shp = BBS_IND.includes(sh) ? 'circle' : sh;
  if (S.barOutline) { gg.lineWidth = lw + 3; gg.strokeStyle = 'rgba(' + bbRgb(S.barOutCol) + ',.85)'; bbShape(gg, shp, x, y, R); gg.stroke(); }   // the outline setting: a thin border around the ring
  gg.shadowBlur = S.barGlow * bbK(gg); gg.shadowColor = col; gg.strokeStyle = col; gg.lineWidth = lw;
  bbShape(gg, shp, x, y, R); gg.stroke(); gg.shadowBlur = 0;
}
function bbBack(gg, W, Hh, y, o) {   // dark shade behind the bar and the line the beats travel along (the rings layout has neither)
  if (S.barLayout === 'circle') return;
  const f = S.barShade / 70;
  if (S.barShade > 0) {
    if (S.barLayout === 'side') {
      const x0 = o.x, w = Math.max(90, W * 0.16), xa = S.barSide === 'right' ? W : 0, xb = S.barSide === 'right' ? W - w : w, gr = gg.createLinearGradient(xa, 0, xb, 0);
      gr.addColorStop(0, 'rgba(0,0,0,' + Math.min(1, 0.7 * f) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      gg.fillStyle = gr; gg.fillRect(S.barSide === 'right' ? W - w : 0, 0, w, Hh);
    } else {
      const gr = gg.createLinearGradient(0, 0, 0, Hh);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.55, 'rgba(0,0,0,' + Math.min(1, 0.45 * f) + ')'); gr.addColorStop(1, 'rgba(0,0,0,' + Math.min(1, 0.7 * f) + ')');
      gg.fillStyle = gr; gg.fillRect(0, 0, W, Hh);
    }
  }
  if (S.barPanel !== 'off') {   // a rounded panel behind the bar: frosted glass or dark
    const glass = S.barPanel === 'glass', rd = 16;
    let x0, y0, w, h;
    if (S.barLayout === 'side') { const sc = o ? o.sc : 1, hw = 44 * sc; x0 = o.x - hw; y0 = 8; w = hw * 2; h = Hh - 16; }
    else { const sc = clamp(Hh / 120, 0.7, 1.8), hh = 44 * sc; x0 = 8; y0 = Math.max(2, y - hh); w = W - 16; h = Math.min(Hh - 2, y + hh) - y0; }
    const gr = gg.createLinearGradient(0, y0, 0, y0 + h);
    if (glass) { gr.addColorStop(0, 'rgba(255,255,255,.20)'); gr.addColorStop(1, 'rgba(255,255,255,.06)'); } else { gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,.40)'); }
    gg.beginPath(); if (gg.roundRect) gg.roundRect(x0, y0, w, h, rd); else gg.rect(x0, y0, w, h);
    gg.fillStyle = gr; gg.fill(); gg.lineWidth = 1.5; gg.strokeStyle = glass ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.12)'; gg.stroke();
  }
  if (S.barLine !== 'none') {
    gg.lineWidth = 2; gg.strokeStyle = 'rgba(' + bbRgb(S.barLineCol) + ',' + S.barLineOp / 100 + ')';
    if (S.barLine === 'dashed') gg.setLineDash([12, 9]);
    if (S.barLine === 'dotted') { gg.setLineDash([1, 10]); gg.lineWidth = 3.5; gg.lineCap = 'round'; }
    gg.beginPath();
    if (S.barLayout === 'side') { gg.moveTo(o.x, 0); gg.lineTo(o.x, Hh); } else { gg.moveTo(0, y); gg.lineTo(W, y); }
    gg.stroke(); gg.setLineDash([]); gg.lineCap = 'butt';
  }
}
function bbPrevDraw() {   // sample strip in the settings (always shown as a horizontal strip; the layouts only change where it sits on the picture)
  const c = $('bbPrev'); if (!c) return;
  const gg = c.getContext('2d'), W = c.width, H = c.height, y = H / 2, mir = S.barLayout !== 'circle' && S.barMirror !== 'off', mx = W * (mir ? 0.5 : 0.14), keep = S.barLayout;
  gg.setTransform(1, 0, 0, 1, 0, 0); gg.clearRect(0, 0, W, H); gg.fillStyle = '#16161e'; gg.fillRect(0, 0, W, H);
  S.barLayout = 'strip'; bbRot = 0; bbTm = 0; bbFixLoud = 0.5;
  bbBack(gg, W, H * 1.25, y, null);
  bbLoud = 0.5; bbAng = 0; drawMarker(mx, y, 0.4, true, gg, 120);
  const kinds = [1, 0, 1, 0, 2, 0, 1, 0], loud = [0.9, 0.2, 0.6, 0.1, 1, 0.3, 0.7, 0.4], pps = mir ? 150 : 280, la2 = 1.6, base = S.barSize / 100;
  bbLoud = 0.5;
  kinds.forEach((k, i) => {
    const dt = 0.16 + i * 0.15, an = bbAnimOf(dt), dd = bbDist(dt, la2, pps), dp = bbDepth(dt, la2), po = bbPathOff(dt, la2, base);
    bbTm = 1 + i * 2.3; bbFixLoud = loud[i]; bbAng = an[0];
    for (const dr of mir ? bbDirs(k, i) : [1]) {
      const r = (k === 2 ? 19 : k === 1 ? 12.5 : 8) * base * (S['barSz' + k] / 100) * an[1] * dp[0];
      bbRot = dr > 0 ? 0 : Math.PI; gg.globalAlpha = dp[1]; bbInd(gg, k, mx + dr * dd, y - po, r);
      if (k === 2 && S.barRing !== 'off') bbMarkRing(gg, 'barRing', k, mx + dr * dd, y - po, r, an[0]);   // the sample main beat shows the ring
      if (i === 2 && S.barCdRing) bbMarkRing(gg, 'barCdRing', k, mx + dr * dd, y - po, r, an[0]);   // and an ordinary beat the countdown's
    }
  });
  {   // one beat that has just hit, to show the hit style
    const q = 0.45, h = bbHitFx(q, mir); bbTm = 0; bbFixLoud = 0.5; bbAng = 0; bbRot = 0; gg.globalAlpha = h[0];
    if (h[0] > 0.01) bbInd(gg, 1, mx, y - h[2] * 34, 12.5 * base * (S.barSz1 / 100) * h[1]);
  }
  gg.globalAlpha = 1; bbFixLoud = null; bbAng = 0; bbRot = 0; S.barLayout = keep;
}

