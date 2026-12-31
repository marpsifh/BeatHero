/* <export-enc> */
/* ============================================================ video export, part 2: encoders */
const AAC_DELAY = 0;   // encoder delay in samples that the audio track skips (measured below)
const expRate = (kind, sr) => (kind === 'aac' && sr === 44100 ? sr : 48000);   // the rates every encoder takes: a sound card set to 96 or 192 kHz is brought down to 48
async function expSupport(w, h, fps) {   // what this browser can encode: H.264 video, AAC (or Opus) audio
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined' || typeof VideoFrame === 'undefined' || typeof AudioData === 'undefined') return { ok: false, why: 'This browser cannot encode video (no WebCodecs). Use a current Chrome or Edge.' };
  let codec = null;   // High profile first, then Main, then Constrained Baseline (some browsers only offer the lower ones)
  for (const c of fps > 30 ? ['avc1.64002A', 'avc1.4d002a', 'avc1.42e02a'] : ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const v = await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: 1e7, framerate: fps, avc: { format: 'avc' } }).catch(() => ({}));
    if (v.supported) { codec = c; break; }
  }
  if (!codec) return { ok: false, why: 'This browser cannot encode H.264 video at ' + w + '×' + h + ' (' + fps + ' fps).' };
  let audio = null;
  for (const k of ['aac', 'opus']) { const a = await AudioEncoder.isConfigSupported({ codec: k === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 }).catch(() => ({})); if (a.supported) { audio = k; break; } }
  if (!audio) return { ok: false, why: 'This browser cannot encode audio (neither AAC nor Opus).' };
  return { ok: true, codec, audio };
}
async function expResample(buf, sr) {
  if (buf.sampleRate === sr) return buf;
  const oc = new OfflineAudioContext(Math.min(2, buf.numberOfChannels), Math.ceil(buf.duration * sr), sr), s = oc.createBufferSource(); s.buffer = buf; s.connect(oc.destination); s.start();
  return oc.startRendering();
}
async function expAudio(abuf, t0, t1, kind, bitrate) {   // -> {samples, entry, timescale, delay}
  abuf = await expResample(abuf, expRate(kind, abuf.sampleRate));
  const sr = abuf.sampleRate, ch = Math.min(2, abuf.numberOfChannels), i0 = Math.max(0, Math.round(t0 * sr)), i1 = Math.min(abuf.length, Math.round(t1 * sr));
  const samples = []; let desc = null, err = null;
  const ae = new AudioEncoder({ output: (c, meta) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); if (meta && meta.decoderConfig && meta.decoderConfig.description && !desc) desc = new Uint8Array(meta.decoderConfig.description.slice ? meta.decoderConfig.description.slice(0) : meta.decoderConfig.description); samples.push({ data: d, dur: kind === 'aac' ? 1024 : Math.round((c.duration || 20000) * sr / 1e6), key: true }); }, error: (e) => { err = e; } });
  ae.configure({ codec: kind === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: sr, numberOfChannels: ch, bitrate });
  const chans = []; for (let c = 0; c < ch; c++) chans.push(abuf.getChannelData(c));
  const BL = 4096;
  for (let i = i0; i < i1; i += BL) {
    const n = Math.min(BL, i1 - i), data = new Float32Array(n * ch); for (let c = 0; c < ch; c++) data.set(chans[c].subarray(i, i + n), c * n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(((i - i0) / sr) * 1e6), data });
    ae.encode(ad); ad.close();
    while (ae.encodeQueueSize > 16) await new Promise((r) => ae.addEventListener('dequeue', r, { once: true }));
    if (err) throw err;
  }
  await ae.flush(); ae.close(); if (err) throw err;
  if (!desc || !samples.length) throw new Error('The audio encoder produced nothing');
  let entry, delay;
  if (kind === 'aac') { entry = Mp4.mp4a(ch, sr, desc, Math.round(bitrate / 1000)); delay = AAC_DELAY; }
  else { entry = Mp4.opus(ch, desc); delay = new DataView(desc.buffer, desc.byteOffset).getUint16(10, true); }
  return { samples, entry, timescale: sr, delay };
}
// frames: number of output frames; getFrame(i) -> canvas (async) holding frame i; progress(i), cancelled() are optional
async function expEncode({ w, h, fps, vbitrate, frames, getFrame, abuf, t0, t1, audioKind, abitrate = 192000, progress, cancelled }) {
  const sup = await expSupport(w, h, fps); if (!sup.ok) throw new Error(sup.why);
  const kind = audioKind || sup.audio, vs = [];
  let vdesc = null, verr = null, lastTs = -1;
  const ve = new VideoEncoder({ output: (c, meta) => {
    if (c.timestamp <= lastTs) verr = new Error('The encoder reordered frames (B-frames), which this exporter does not support');
    lastTs = c.timestamp;
    const d = new Uint8Array(c.byteLength); c.copyTo(d); vs.push({ data: d, dur: 1000, key: c.type === 'key' });
    if (meta && meta.decoderConfig && meta.decoderConfig.description && !vdesc) vdesc = new Uint8Array(meta.decoderConfig.description.slice ? meta.decoderConfig.description.slice(0) : meta.decoderConfig.description);
  }, error: (e) => { verr = e; } });
  ve.configure({ codec: sup.codec, width: w, height: h, bitrate: vbitrate, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } });
  const kf = Math.round(fps * 2);
  try {
  for (let i = 0; i < frames; i++) {
    if (cancelled && cancelled()) throw new Error('cancelled');
    const cv2 = await getFrame(i); if (verr) throw verr;
    const vf = new VideoFrame(cv2, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    ve.encode(vf, { keyFrame: i % kf === 0 }); vf.close();
    while (ve.encodeQueueSize > 6) await new Promise((r) => ve.addEventListener('dequeue', r, { once: true }));
    if (verr) throw verr;
    if (progress) progress(i + 1);
  }
  await ve.flush(); if (verr) throw verr;
  } finally { if (ve.state !== 'closed') ve.close(); }
  if (!vdesc || vs.length !== frames) throw new Error('The video encoder returned ' + vs.length + ' of ' + frames + ' frames');
  const dur = frames / fps, A2 = await expAudio(abuf, t0, t1, kind, abitrate);
  if (cancelled && cancelled()) throw new Error('cancelled');
  const tracks = [
    { id: 1, kind: 'video', timescale: fps * 1000, samples: vs, entry: Mp4.avc1(w, h, vdesc), width: w, height: h, delay: 0, playDur: dur },
    { id: 2, kind: 'audio', timescale: A2.timescale, samples: A2.samples, entry: A2.entry, delay: A2.delay, playDur: dur },
  ];
  return { blob: Mp4.build(tracks), audio: kind };
}
/* </export-enc> */

