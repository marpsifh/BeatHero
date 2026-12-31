/* ============================================================ Freeze cues: the clip's picture stands still for a while */
// The clip is not stopped: a still of it is laid over it, and the clip, the cuts and the warping go on underneath. So the
// video is on the beat again the moment the freeze ends. The export does the same with a still of its own (see getFrame).
// (Only function declarations here. The state is HOLD, in settings.)
function freezeAt(t) {   // the Freeze cue that holds the picture at song time t, or null. A later one takes over from an earlier one
  let c = null;
  for (const x of (M && M.cues) || []) { if (x.t > t) break; if (x.type === 'freeze') c = x; }
  return c && t < c.t + cueDur(c) ? c : null;
}
const freezeKey = (c) => (c ? c.id + '|' + c.t : '');   // which hold it is (cues are made anew by an undo)
function cutHidden(T) {   // a cut at song time T that falls inside a freeze is not seen. One on its first or last beat is
  const a = freezeAt(T - 0.02); return !!a && a === freezeAt(T + 0.02);
}
function holdCopy(c, el) {   // the picture of a clip, on a canvas that answers like a clip
  const k = Math.min(1, 3840 / el.videoWidth), w = Math.round(el.videoWidth * k), h = Math.round(el.videoHeight * k);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d'); g.clearRect(0, 0, w, h); g.drawImage(el, 0, 0, w, h);
  c.videoWidth = w; c.videoHeight = h; c.readyState = 4; c.__fit = el.__fit || ''; c.style.objectFit = c.__fit; c.currentTime = 'still ' + ++HOLD.n;   // (a new "time": the blurred background is drawn again)
}
function shownEl() { return HOLD.on ? $('hold') : V.els[V.cur]; }   // what is seen of the clips right now
function freezeFrame(now) {   // every frame, on screen
  const c = A.buf && V.started ? freezeAt(now) : null, key = freezeKey(c);
  if (key === HOLD.key) return;
  if (V.mid && A.playing && ordOn()) return;   // (after a jump the right clip is on its way)
  if (V.started && A.playing && V.nextCutTime != null && now >= V.nextCutTime - 0.012) return;   // a cut on this very beat comes first
  if (c) {
    const el = V.els[V.cur]; if (el.readyState < 2 || !el.videoWidth || el.seeking) return;   // (tried again on the next frame)
    try { holdCopy($('hold'), el); } catch (e) { return; }
  }
  HOLD.key = key; HOLD.on = !!c; $('clips').classList.toggle('held', HOLD.on);
}
