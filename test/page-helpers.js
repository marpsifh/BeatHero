// Loaded into the app's page by run.js before each check. It is not part of the app.
window.T = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  assert(ok, problem) { if (!ok) throw new Error(problem); },
  async until(ready, what, ms = 15000) {
    for (let t = 0; !ready(); t += 50) { if (t > ms) throw new Error('waited in vain for ' + what); await T.sleep(50); }
  },
  put(inputId, files) {   // as if the files had been picked in the app
    const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f));
    $(inputId).files = dt.files; $(inputId).dispatchEvent(new Event('change'));
  },

  // 20 s at 120 BPM: a thump on every beat, a louder one on every fourth
  song(name, seconds = 20) {
    const sr = 44100, n = sr * seconds, buf = new DataView(new ArrayBuffer(44 + n * 4));
    const str = (at, s) => [...s].forEach((c, i) => buf.setUint8(at + i, c.charCodeAt(0)));
    str(0, 'RIFF'); buf.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 2, true);
    buf.setUint32(24, sr, true); buf.setUint32(28, sr * 4, true); buf.setUint16(32, 4, true); buf.setUint16(34, 16, true); str(36, 'data'); buf.setUint32(40, n * 4, true);
    let noise = 1;
    for (let i = 0; i < n; i++) {
      const beat = Math.floor(i / (sr / 2)), t = (i % (sr / 2)) / sr, loud = beat % 4 === 0 ? 0.9 : 0.6;
      noise = (noise * 16807) % 2147483647;
      const x = loud * Math.exp(-t * 30) * Math.sin(2 * Math.PI * 60 * t) + 0.25 * Math.exp(-t * 200) * (noise / 1073741824 - 1);
      const v = Math.round(Math.max(-1, Math.min(1, x)) * 32000);
      buf.setInt16(44 + i * 4, v, true); buf.setInt16(46 + i * 4, v, true);
    }
    return new File([buf.buffer], name + '.wav', { type: 'audio/wav', lastModified: 1 });
  },

  // a song with a drum kit: kick, snare and hi-hat, with a chord from each bar start. parts: [[BPM, seconds], ...];
  // pickup: beats before the first bar; same: the same kick on every beat and no snare; stabs: short chords halfway between
  // the beats; cross: [from, to] seconds where the drums thin out and chords hit every 3/4 beat. Gives the file and its beat times.
  drums(name, parts, { pickup = 0, same = false, stabs = false, cross = null } = {}) {
    const sr = 44100, beats = [];
    let t = 0.4;
    for (const [bpm, secs] of parts) for (const end = t + secs; t < end - 1e-6; t += 60 / bpm) beats.push(t);
    const x = new Float32Array(Math.ceil((t + 0.5) * sr));
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const add = (at, len, f) => { const i0 = Math.round(at * sr); for (let i = 0; i < len * sr && i0 + i < x.length; i++) x[i0 + i] += f(i / sr); };
    const kick = (at, v = 0.7) => add(at, 0.18, (s) => v * Math.sin(2 * Math.PI * (110 * s - 250 * s * s)) * Math.exp(-s * 22));
    const snare = (at) => add(at, 0.14, (s) => (0.4 * rnd() + 0.18 * Math.sin(2 * Math.PI * 190 * s)) * Math.exp(-s * 28));
    const hat = (at) => { let p = 0, q = 0; add(at, 0.04, (s) => { const n = rnd(), o = (n - 2 * p + q) / 2; q = p; p = n; return 0.14 * o * Math.exp(-s * 110); }); };
    const stab = (at, v) => {
      [2, 2.52, 3, 4, 6, 8].forEach((m) => add(at, 0.11, (s) => v * (m > 4 ? 0.6 : 1) * Math.sin(2 * Math.PI * 196 * m * s) * Math.min(1, s / 0.003) * Math.exp(-s * 8)));
      let p = 0; add(at, 0.06, (s) => { const n = rnd(), o = n - p; p = n; return v * 0.5 * o * Math.exp(-s * 60); });
    };
    if (cross) for (let at = cross[0], g = (60 / parts[0][0]) * 0.75; at < cross[1]; at += g) { stab(at, 0.16); add(at, 0.14, (s) => 0.5 * (0.4 * rnd() + 0.18 * Math.sin(2 * Math.PI * 190 * s)) * Math.exp(-s * 28)); }
    beats.forEach((b, i) => {
      const k = i - pickup, w = (beats[i + 1] || b + (b - beats[i - 1])) - b;
      const thin = cross && b >= cross[0] && b < cross[1];
      if (thin) { if (mod(k, 4) === 0) kick(b); } else {
        if (same || mod(k, 4) % 2 === 0) kick(b, same ? 0.55 : 0.7); else snare(b);
        if (!same) hat(b);
        if (stabs) stab(b + w / 2, 0.11); else hat(b + w / 2);
      }
      if (k >= 0 && k % 4 === 0) [1, 1.26, 1.498, 2].forEach((m) => { const f = [130.8, 174.6, 196, 146.8, 164.8, 220][(k / 4) % 6] * m; add(b, w * 3.7, (s) => 0.06 * Math.sin(2 * Math.PI * f * s) * Math.min(1, s / 0.02) * Math.exp(-s * 0.8)); });
    });
    const n = x.length, buf = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (at, s) => [...s].forEach((c, i) => buf.setUint8(at + i, c.charCodeAt(0)));
    str(0, 'RIFF'); buf.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
    buf.setUint32(24, sr, true); buf.setUint32(28, sr * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); str(36, 'data'); buf.setUint32(40, n * 2, true);
    x.forEach((v, i) => buf.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 30000), true));
    return { file: new File([buf.buffer], name + '.wav', { type: 'audio/wav', lastModified: 1 }), beats };
  },

  // a short H.264 clip, written with the app's own MP4 writer. draw: its own pictures (frame number); tone: a sound track of that many Hz
  async clip(name, hue, seconds = 6, draw, tone = 0) {
    const w = 320, h = 180, fps = 30, cv = document.createElement('canvas'), samples = [];
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    let desc = null, failed = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => {
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, dur: 1000, key: chunk.type === 'key' });
        if (!desc && meta && meta.decoderConfig && meta.decoderConfig.description) desc = new Uint8Array(meta.decoderConfig.description.slice(0));
      },
      error: (e) => { failed = e; },
    });
    enc.configure({ codec: 'avc1.42e01e', width: w, height: h, bitrate: 4e5, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } });
    for (let i = 0; i < seconds * fps; i++) {
      if (draw) draw(g, i, w, h);
      else {
        g.fillStyle = 'hsl(' + hue + ',70%,45%)'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#fff'; g.fillRect((i * 3) % w, 20, 12, h - 40); g.font = '32px sans-serif'; g.fillText(name + ' ' + i, 10, h - 10);
      }
      const frame = new VideoFrame(cv, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: i % fps === 0 }); frame.close();
      while (enc.encodeQueueSize > 6) await new Promise((r) => enc.addEventListener('dequeue', r, { once: true }));
    }
    await enc.flush(); enc.close();
    if (failed) throw failed;
    const tracks = [{ id: 1, kind: 'video', timescale: fps * 1000, samples, entry: Mp4.avc1(w, h, desc), width: w, height: h, delay: 0, playDur: samples.length / fps }];
    if (tone) {
      const sr = 48000, buf = new AudioBuffer({ length: seconds * sr, numberOfChannels: 2, sampleRate: sr });
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * tone * i) / sr); }
      const a = await expAudio(buf, 0, seconds, 'aac', 128000);
      tracks.push({ id: 2, kind: 'audio', timescale: a.timescale, samples: a.samples, entry: a.entry, delay: a.delay, playDur: seconds });
    }
    const blob = Mp4.build(tracks);
    return new File([blob], name + '.mp4', { type: 'video/mp4', lastModified: 1 });
  },

  async photo(name) {
    const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600;
    const g = cv.getContext('2d'); g.fillStyle = '#2a7'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#fff'; g.fillRect(100, 100, 300, 200);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9));
    return new File([blob], name + '.jpg', { type: 'image/jpeg', lastModified: 1 });
  },

  // load media and start the first song. The names are new on every call, so nothing saved by an earlier check applies.
  async start({ songs: count = 1, songName = '', photo = false } = {}) {
    const tag = 't' + Date.now().toString(36);
    const list = []; for (let i = 0; i < count; i++) list.push(T.song(songName || tag + '-song' + (i + 1), 20 + i));
    T.put('inSongFiles', list);
    const clips = [await T.clip(tag + '-a', 10), await T.clip(tag + '-b', 220)];
    if (photo) clips.push(await T.photo(tag + '-p'));
    T.put('inVidFiles', clips);
    await T.until(() => songs.length === count && videos.length === clips.length, 'the files to appear in the library');
    await playSong(0);
    await T.until(() => M && A.playing && V.started && V.slot[V.cur].clip, 'the first song to play');
    await T.sleep(600);
  },
  stop() { if (A.playing) togglePlay(); },

  // a clip that is black but for two white frames at each of its marks, so that what is on screen at any moment tells whether a mark is showing
  MARKS: [12, 22, 35, 44, 57, 66, 79, 90, 100, 111, 124, 133, 146, 157, 167],   // frame numbers, unevenly apart: being one mark off shows
  async marked({ marks = T.MARKS, seconds = 6, tone = 0, songs: count = 1 } = {}) {
    const tag = 'w' + Date.now().toString(36);
    const list = []; for (let i = 0; i < count; i++) list.push(T.song(tag + '-song' + (i + 1), 20 + i));
    T.put('inSongFiles', list);
    T.put('inVidFiles', [await T.clip(tag, 0, seconds, (g, i, w, h) => { g.fillStyle = marks.some((m) => i >= m && i < m + 2) ? '#fff' : '#000'; g.fillRect(0, 0, w, h); }, tone)]);
    await T.until(() => songs.length === count && videos.length === 1 && videos[0].mapDone, 'the files to appear in the library');
    Object.assign(S, { randomStart: false, cutN: 8, shuffle: false }); applySettings();
    T.marks(marks);
    await playSong(0);
    await T.until(() => M && A.playing && V.started && V.slot[V.cur].clip, 'the song to play');
  },
  marks(frames, more = {}) {   // the clip's beat map: marks at these frames
    const v = videos[0];
    setVideoMap(v, { v: 1, type: 'video', name: v.name, beats: frames.map((f) => f / 30), land: 'grid', ...more }); v.mapEdited = true;
  },

  // where sounds begin in a stretch of samples, and how loud each is: [seconds from its start, peak]
  onsets(data, sr) {
    const out = []; let last = 0;
    for (let i = 0; i < data.length - 0.05 * sr; i++) {
      if (Math.abs(data[i]) < 0.04) continue;
      if (i - last > 0.08 * sr) {   // the first sound after a quiet stretch
        let peak = 0; for (let j = i; j < i + 0.05 * sr; j++) peak = Math.max(peak, Math.abs(data[j]));
        if (peak > 0.1) out.push([i / sr, peak]);
      }
      last = i;
    }
    return out;
  },
  // what is drawn: the middle of the pixels of one color, or null
  blob(g, W, H, test) {
    const d = g.getImageData(0, 0, W, H).data; let x = 0, y = 0, n = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const p = (j * W + i) * 4; if (d[p + 3] > 100 && test(d[p], d[p + 1], d[p + 2], i, j)) { x += i + 0.5; y += j + 0.5; n++; } }
    return n > 12 ? { x: x / n, y: y / n, n } : null;
  },
};
