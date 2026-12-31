/* ============================================================ framing: where the clips sit and how they are edged, and how backgrounds move */
// Clip size and position: Settings holds the default, a song can have its own (M.clipSize, M.clipPos), and Clip size cues
// change them along the song. Like the backgrounds, everything is worked out from the song time, so the screen, the editor's
// preview and the exported video agree.
// (Only function declarations here, as in the backgrounds part. The tables CLIP_POS and BG_MOVE are in settings.)
function clipBase() {
  const s = clamp(+((M && M.clipSize) || S.clipSize) || 100, 30, 100) / 100, p = CLIP_POS[(M && M.clipPos) || S.clipPos] || CLIP_POS.c;
  return { s, x: p[0], y: p[1] };
}
function clipStateAt(t) {   // {s: size 0.3..1, x, y: -1..1 (left to right, top to bottom)} at song time t
  const base = clipBase();
  let from = base, to = base, t0 = 0, len = 0;
  const at = (u) => {
    if (!(len > 0)) return to;
    const e = expEase(clamp((u - t0) / len, 0, 1));
    return { s: from.s + (to.s - from.s) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
  };
  for (const c of (M && M.cues) || []) {
    if (c.type !== 'size') continue;
    if (c.t > t) break;
    const p = CLIP_POS[c.cp], next = { s: c.cs ? clamp(c.cs, 30, 100) / 100 : base.s, x: p ? p[0] : base.x, y: p ? p[1] : base.y };
    from = at(c.t); to = next; t0 = c.t; len = bgTransLen(c);   // (a change starts from wherever the one before it has got to)
  }
  return at(t);
}
// Where the picture goes on a W×H screen. el: the clip on screen (for its shape), bar: height of a strip beat bar at the bottom.
// {s, dx, dy: size and shift of the clips; x, y, w, h: the picture; r, b, a: corner radius, border and shadow; u: one 1080p pixel}
function clipBoxAt(t, el, W, H, bar) {
  const st = clipStateAt(t), u = H / 1080, s = st.s;
  let w = W * s, h = H * s;
  if (el && el.videoWidth && (el.__fit || S.fit) === 'contain') { const k = Math.min(W / el.videoWidth, H / el.videoHeight) * s; w = el.videoWidth * k; h = el.videoHeight * k; }
  const fx = W - w, fy = H - h, m = 0.03 * H;   // the room around the picture, and the gap kept to the screen's edges
  const dx = st.x * Math.max(0, fx / 2 - m), dy = st.y * Math.max(0, fy / 2 - m - (st.y > 0 ? bar : 0));
  const f = el ? clamp(Math.max(fx / W, fy / H) / 0.05, 0, 1) : 0;   // the frame fades in as the picture leaves the edges of the screen
  return { s, dx, dy, x: (W - w) / 2 + dx, y: (H - h) / 2 + dy, w, h, u, r: Math.min(S.clipRound * u * f, w / 2, h / 2), b: S.clipBorder * u * f, a: (S.clipShadow / 100) * f };
}
function clipPlace(now, shown) {   // every frame: move and edge the clips on screen
  const el = V.started ? shownEl() : null, on = !!(el && el.videoWidth), W = innerWidth, H = innerHeight;
  const q = clipBoxAt(now, on ? el : null, W, H, S.showBar ? bbH() : 0), px = (v) => v.toFixed(2) + 'px';
  const tf = q.s === 1 && !q.dx && !q.dy ? '' : 'translate(' + px(q.dx) + ', ' + px(q.dy) + ') scale(' + q.s.toFixed(4) + ')';
  // the corners are cut in the clips' own (unscaled) coordinates, where the picture sits in the middle
  const cut = q.r > 0 || (on && (q.b > 0 || q.a > 0)) ? 'inset(' + px((H - q.h / q.s) / 2) + ' ' + px((W - q.w / q.s) / 2) + ' round ' + px(q.r / q.s) + ')' : '';
  const op = shown >= 1 ? '' : shown.toFixed(3);
  const shadows = [q.b > 0 ? 'inset 0 0 0 ' + px(q.b) + ' ' + S.clipBorderCol : '', q.a > 0 ? '0 ' + px(16 * q.u) + ' ' + px(60 * q.u) + ' rgba(0,0,0,' + (0.9 * q.a).toFixed(3) + ')' : ''].filter(Boolean).join(', ');
  const edge = on && shown > 0 && shadows ? 'display:block;left:' + px(q.x) + ';top:' + px(q.y) + ';width:' + px(q.w) + ';height:' + px(q.h) + ';border-radius:' + px(q.r) + ';opacity:' + shown.toFixed(3) + ';box-shadow:' + shadows : '';
  const c = $('clips'), key = tf + '|' + cut + '|' + op + '|' + edge;
  if (c.__placed === key) return;
  c.__placed = key;
  c.style.transform = tf; c.style.clipPath = cut; c.style.opacity = op; $('ghostBox').style.opacity = op;
  $('clipFrame').style.cssText = edge;
}
function clipInside(g, q, W, H, draw) {   // draw in the clips' own coordinates, cut to the picture when it has a frame
  g.save();
  if (q.r > 0 || q.b > 0 || q.a > 0) { g.beginPath(); g.roundRect(q.x, q.y, q.w, q.h, q.r); g.clip(); }
  g.translate(W / 2 + q.dx, H / 2 + q.dy); g.scale(q.s, q.s); g.translate(-W / 2, -H / 2); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  draw(); g.restore();
}
function clipPaint(g, q, W, H, shown, draw, out) {   // the same on a canvas: shadow, the picture (draw), the outgoing one of a transition (out: {box, draw}), border
  const outline = () => { g.beginPath(); g.roundRect(q.x, q.y, q.w, q.h, q.r); };
  if (q.a > 0 && shown > 0) {   // only outside the picture, so nothing dark shows through it
    const z = g.getTransform().a;   // (canvas shadows ignore the transform)
    g.save(); g.globalAlpha = shown; g.beginPath(); g.rect(-W, -H, W * 3, H * 3); g.roundRect(q.x, q.y, q.w, q.h, q.r); g.clip('evenodd');
    g.shadowColor = 'rgba(0,0,0,' + (0.9 * q.a).toFixed(3) + ')'; g.shadowBlur = 60 * q.u * z; g.shadowOffsetY = 16 * q.u * z; g.fillStyle = '#000'; outline(); g.fill(); g.restore();
  }
  clipInside(g, q, W, H, draw);
  if (out) clipInside(g, out.box, W, H, out.draw);
  if (q.b > 0 && shown > 0) {
    g.save(); g.globalAlpha = shown; g.strokeStyle = S.clipBorderCol; g.lineWidth = q.b;
    g.beginPath(); g.roundRect(q.x + q.b / 2, q.y + q.b / 2, q.w - q.b, q.h - q.b, Math.max(0, q.r - q.b / 2)); g.stroke(); g.restore();
  }
}
function clipSizeOpts(first) { return first.concat([100, 90, 80, 70, 60, 50, 40, 30].map((n) => [String(n), n + ' %'])); }
function clipPosOpts(first) { return first.concat(Object.entries(CLIP_POS).map(([k, v]) => [k, v[2]])); }
function clipCueLabel(c) { return (c.cs ? c.cs + '%' : 'the song\u2019s own') + (CLIP_POS[c.cp] ? ' \u00b7 ' + CLIP_POS[c.cp][2] : ''); }

// {sc, x, y}: zoom and shift (parts of the screen) of a background at song time t. It never shows an edge: sc >= 1 + 2 * shift.
function bgMotion(spec, from, t, playing) {
  let sc = 1, x = 0, y = 0;
  const f = bgFileOf(spec), m = BG_MOVE[S.bgMove];
  if (m && (spec === 'image' || (f && !f.video))) {   // slow pan and zoom, for pictures
    const a = (Math.max(0, t - from) / m.secs) * 2 * Math.PI;
    sc = 1 + 2 * m.pan + m.zoom * (0.5 - 0.5 * Math.cos(a)); x = m.pan * Math.sin(a * 0.7); y = m.pan * 0.6 * Math.sin(a * 0.45);
  }
  if (S.bgPulse > 0 && playing && spec !== 'black') {   // a little zoom on each hit of the beat bar
    const j = lowerBound(HT, t + 1e-9) - 1;
    if (j >= 0) sc *= 1 + 0.08 * (S.bgPulse / 100) * Math.exp(-(t - HT[j]) * 9) * (HK[j] === 2 ? 1 : HK[j] === 1 ? 0.6 : 0.3);
  }
  return { sc, x, y };
}
