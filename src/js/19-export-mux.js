/* <export-all> */
/* <export-mux> */
/* ============================================================ video export, part 1: MP4 writer */
const Mp4 = (() => {
  const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const cat = (arr) => { let n = 0; for (const a of arr) n += a.length; const o = new Uint8Array(n); let p = 0; for (const a of arr) { o.set(a, p); p += a.length; } return o; };
  const u8 = (...v) => Uint8Array.from(v);
  const u16 = (...v) => { const o = new Uint8Array(2 * v.length), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return o; };
  const u32a = (v) => { const o = new Uint8Array(4 * v.length), d = new DataView(o.buffer); for (let i = 0; i < v.length; i++) d.setUint32(i * 4, v[i] >>> 0); return o; };
  const u32 = (...v) => u32a(v);
  const zeros = (n) => new Uint8Array(n);
  const box = (t, ...p) => { const b = cat(p), o = new Uint8Array(8 + b.length); new DataView(o.buffer).setUint32(0, o.length); o.set(enc(t), 4); o.set(b, 8); return o; };
  const full = (t, ver, fl, ...p) => box(t, u32(((ver << 24) | fl) >>> 0), ...p);
  const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const avc1 = (w, h, desc) => box('avc1', zeros(6), u16(1), zeros(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(0x18, 0xffff), box('avcC', desc), box('colr', enc('nclx'), u16(1, 1, 1), u8(0)));   // BT.709, limited range: what the encoder produces
  const audioHead = (ch, sr) => [zeros(6), u16(1), zeros(8), u16(ch, 16, 0, 0), u32(sr * 65536)];
  const mp4a = (ch, sr, asc, kbps) => {
    const dsi = [5, asc.length, ...asc], dcd = [0x40, 0x15, 0, 0, 0, ...u32(kbps * 1000), ...u32(kbps * 1000), ...dsi];
    const es = [0, 0, 0, 4, dcd.length, ...dcd, 6, 1, 2];
    return box('mp4a', ...audioHead(ch, sr), full('esds', 0, 0, u8(3, es.length, ...es)));
  };
  const opus = (ch, head) => {   // head: the OpusHead packet the encoder gave (little endian fields)
    const dv = new DataView(head.buffer, head.byteOffset, head.byteLength), pre = dv.getUint16(10, true), rate = dv.getUint32(12, true);
    return box('Opus', ...audioHead(ch, 48000), box('dOps', u8(0, ch), u16(pre), u32(rate), u16(0), u8(0)));
  };
  // track: {id, kind:'video'|'audio', timescale, samples:[{data, dur, key}], entry, width, height, delay (media time of the first played sample), playDur (seconds)}
  function build(tracks) {
    const MTS = 1000;
    for (const tr of tracks) {
      tr.chunks = []; let t = 0, cur = -1;
      tr.samples.forEach((s, i) => { const sec = Math.floor(t / tr.timescale); if (sec !== cur) { tr.chunks.push({ sec, first: i, n: 0, rel: 0 }); cur = sec; } tr.chunks[tr.chunks.length - 1].n++; t += s.dur; });
      tr.total = t;
    }
    const order = []; for (const tr of tracks) for (const c of tr.chunks) order.push({ tr, c });
    order.sort((a, b) => a.c.sec - b.c.sec || tracks.indexOf(a.tr) - tracks.indexOf(b.tr));
    let pos = 0; for (const { tr, c } of order) { c.rel = pos; for (let i = c.first; i < c.first + c.n; i++) pos += tr.samples[i].data.length; }
    if (pos > 4e9) throw new Error('The video is larger than 4 GB: use a lower bitrate or a shorter range');
    const ftyp = box('ftyp', enc('isom'), u32(512), enc('isom'), enc('iso2'), enc('avc1'), enc('mp41'));
    const movDur = Math.round(Math.max(...tracks.map((tr) => tr.playDur)) * MTS);
    const trak = (tr, base) => {
      const n = tr.samples.length, durM = Math.round(tr.playDur * MTS), isV = tr.kind === 'video';
      const stts = []; { let run = 0, d = -1; for (const s of tr.samples) { if (s.dur === d) run++; else { if (run) stts.push(run, d); run = 1; d = s.dur; } } if (run) stts.push(run, d); }
      const stss = []; if (isV) tr.samples.forEach((s, i) => { if (s.key) stss.push(i + 1); });
      const stsc = []; { let last = -1; tr.chunks.forEach((c, i) => { if (c.n !== last) { stsc.push(i + 1, c.n, 1); last = c.n; } }); }
      const stbl = box('stbl', full('stsd', 0, 0, u32(1), tr.entry), full('stts', 0, 0, u32(stts.length / 2), u32a(stts)), ...(isV ? [full('stss', 0, 0, u32(stss.length), u32a(stss))] : []),
        full('stsc', 0, 0, u32(stsc.length / 3), u32a(stsc)), full('stsz', 0, 0, u32(0, n), u32a(tr.samples.map((s) => s.data.length))), full('stco', 0, 0, u32(tr.chunks.length), u32a(tr.chunks.map((c) => base + c.rel))));
      return box('trak',
        full('tkhd', 0, 7, u32(0, 0, tr.id, 0, durM), zeros(8), u16(0, 0, isV ? 0 : 0x100, 0), MATRIX, u32(isV ? tr.width * 65536 : 0, isV ? tr.height * 65536 : 0)),
        box('edts', full('elst', 0, 0, u32(1, durM, tr.delay || 0, 0x10000))),
        box('mdia', full('mdhd', 0, 0, u32(0, 0, tr.timescale, tr.total), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), enc(isV ? 'vide' : 'soun'), zeros(12), enc((isV ? 'VideoHandler' : 'SoundHandler') + '\0')),
          box('minf', isV ? full('vmhd', 0, 1, u16(0, 0, 0, 0)) : full('smhd', 0, 0, u16(0, 0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl)));
    };
    const moovFor = (base) => box('moov', full('mvhd', 0, 0, u32(0, 0, MTS, movDur, 0x10000), u16(0x100, 0), zeros(8), MATRIX, zeros(24), u32(tracks.length + 1)), ...tracks.map((tr) => trak(tr, base)));
    let moov = moovFor(0); moov = moovFor(ftyp.length + moov.length + 8);
    const head = new Uint8Array(8); new DataView(head.buffer).setUint32(0, pos + 8); head.set(enc('mdat'), 4);
    const parts = [ftyp, moov, head]; for (const { tr, c } of order) for (let i = c.first; i < c.first + c.n; i++) parts.push(tr.samples[i].data);
    return new Blob(parts, { type: 'video/mp4' });
  }
  return { build, avc1, mp4a, opus };
})();
/* </export-mux> */

