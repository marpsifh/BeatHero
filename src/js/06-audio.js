/* ============================================================ audio engine */
const XF_IN = Float32Array.from({ length: 64 }, (_, i) => Math.sin((i / 63) * Math.PI / 2)), XF_OUT = Float32Array.from({ length: 64 }, (_, i) => Math.cos((i / 63) * Math.PI / 2));   // equal-power crossfade curves
const A = {
  ctx: null, gain: null, buf: null, src: null, sg: null, tails: [], loop: null, lp: null, playing: false, startCtx: 0, startPos: 0,
  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.gain = this.ctx.createGain(); this.gain.gain.value = S.volume; this.gain.connect(this.ctx.destination);
    this.songBus = this.ctx.createGain(); this.songBus.connect(this.gain);   // the song goes through here: the clips' own sound can lower it
    this.cgain = this.ctx.createGain(); this.cgain.gain.value = S.volume; this.cgain.connect(this.ctx.destination);   // the video clips' own sound
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 2048; this.an.smoothingTimeConstant = 0.78; this.gain.connect(this.an);   // a side branch for the visualizer
  },
  lat() { return (this.ctx ? (this.ctx.outputLatency || this.ctx.baseLatency || 0) : 0) - S.latency / 1000; },
  raw() {
    if (!this.buf) return 0;
    let p = this.playing ? this.ctx.currentTime - this.startCtx + this.startPos : this.startPos;
    const L = this.lp; if (L && this.playing && p >= L.b) p = L.a + ((p - L.a) % (L.b - L.a));   // a looping source keeps counting: fold the time back into the loop
    return clamp(p, -1, this.buf.duration);
  },
  now() { return this.raw() - this.lat(); },    // position of the sound that is audible right now
  stopSrc() {
    if (this.src) { this.src.onended = null; try { this.src.stop(); } catch (e) {} try { this.src.disconnect(); } catch (e) {} this.src = null; }
    if (this.sg) { try { this.sg.disconnect(); } catch (e) {} this.sg = null; }
    this.lp = null;
  },
  killTails() { for (const t of this.tails) { t.s.onended = null; try { t.s.stop(); } catch (e) {} try { t.sg.disconnect(); } catch (e) {} } this.tails = []; },
  beginTail(dur) {   // crossfade: the song that is playing keeps sounding, fading out, while the next one starts
    const s = this.src, sg = this.sg; if (!s || !sg) return;
    const t = this.ctx.currentTime, tail = { s, sg };
    sg.gain.cancelScheduledValues(t); sg.gain.setValueAtTime(1, t); sg.gain.setValueCurveAtTime(XF_OUT, t, dur);
    s.onended = () => { try { sg.disconnect(); } catch (e) {} this.tails = this.tails.filter((x) => x !== tail); };
    try { s.stop(t + dur + 0.1); } catch (e) {}
    this.tails.push(tail); this.src = null; this.sg = null; this.lp = null; this.playing = false;
  },
  startAt(pos, fadeIn) {   // fadeIn: seconds, for the song that comes in during a crossfade
    this.stopSrc();
    pos = clamp(pos, 0, Math.max(0, this.buf.duration - 0.05));
    const s = this.ctx.createBufferSource(); s.buffer = this.buf;
    const sg = this.ctx.createGain(); s.connect(sg); sg.connect(this.songBus);   // every source has its own gain, so two songs can overlap
    if (this.loop && pos >= this.loop.b) { this.loop = null; if (typeof loopLeft === 'function') loopLeft(); }   // started past the loop: it is off now
    const L = this.loop && pos < this.loop.b ? this.loop : null;
    if (L) { s.loop = true; s.loopStart = L.a; s.loopEnd = L.b; }
    const when = this.ctx.currentTime + 0.05;
    if (fadeIn > 0.05) { sg.gain.value = 0; sg.gain.setValueCurveAtTime(XF_IN, when, fadeIn); }
    s.start(when, pos);
    s.onended = () => { if (this.src === s) { this.playing = false; this.src = null; this.startPos = this.buf.duration; onSongEnd(); } };
    this.src = s; this.sg = sg; this.lp = L ? { a: L.a, b: L.b } : null; this.startCtx = when; this.startPos = pos; this.playing = true; this.gen = (this.gen || 0) + 1;
  },
  setLoop(l) {   // loop a part of the song (editor). The browser loops the source itself, so there is no gap
    this.loop = l && l.b - l.a >= 0.25 ? { a: l.a, b: l.b } : null;
    if (!this.buf || !this.playing || !this.src) return;
    const L = this.loop, t = this.raw(), now = this.ctx.currentTime;
    if (L && t >= L.b) { V.onSeek(); this.startAt(L.a); V.reset(); }   // the playhead is past the loop: go into it
    else if (L) { const s = this.src; s.loop = false; s.loopStart = L.a; s.loopEnd = L.b; s.loop = true; this.startCtx = now; this.startPos = t; this.lp = { a: L.a, b: L.b }; }
    else if (this.lp) { this.src.loop = false; this.startCtx = now; this.startPos = t; this.lp = null; }
  },
  pause() { this.killTails(); if (!this.playing) return; const r = this.raw(); this.stopSrc(); this.playing = false; this.startPos = r; },
  resume() { if (this.playing || !this.buf) return; this.ctx.resume(); this.startAt(Math.max(0, this.startPos)); },
  seek(p) { if (!this.buf) return; this.killTails(); V.onSeek(); if (this.playing) this.startAt(p); else this.startPos = clamp(p, 0, this.buf.duration); },
  stopAll(keepTails) { this.stopSrc(); if (!keepTails) this.killTails(); this.playing = false; this.buf = null; this.startPos = 0; },
};

async function detect(buf, file) {
  const chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const D = 4, x = downmixDecimate(chans, D), sr = buf.sampleRate / D;
  await sleep(20);
  const r = await runAnalysis(x, sr);
  return makeMap(file, buf.duration, r);
}

