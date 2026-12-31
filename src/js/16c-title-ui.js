/* ---- Song title: a look of its own per song, its own text, and placing it on the picture by dragging */
var NPP = { on: false, drag: false, dx: 0, dy: 0 };
function npSync() { document.querySelectorAll('[data-k]').forEach((el) => { const k = el.dataset.k; if (NP_KEYS.includes(k)) { if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k]; } }); }
function npEdited() {   // a title control changed: it belongs to this song if the song has its own title look, else to the default
  const look = {}; for (const k of NP_KEYS) look[k] = S[k];
  if (M) undoBurst('title');
  if (M && M.npLook) { M.npLook = look; persistMap(); } else { NPD = look; saveNPD(); }
  npStatus();
}
function npStatus() {
  const own = !!(M && M.npLook), tx = (M && M.npText) || {}, a = $('npT1'), b = $('npT2');
  $('npScope').value = own ? 'song' : 'all'; $('npScope').disabled = !M; $('npMkDef').disabled = !own;
  $('npScopeInfo').textContent = !M ? 'No song loaded: you are editing the default title look.' : own ? 'This song has its own title look; other songs are not affected.' : 'Every song without its own title look uses this one. Choose "This song only" to give this song a different one.';
  a.disabled = b.disabled = !M; if (document.activeElement !== a) a.value = tx.t1 || ''; if (document.activeElement !== b) b.value = tx.t2 || '';
}
function npLoadLook() {   // the title look in force for the song on screen: its own, else the default
  if (NPP.on) { NPP.on = NPP.drag = false; document.body.classList.remove('npPlacing'); }   // the song changed while placing: nothing is kept
  const look = M && M.npLook ? cleanNP(M.npLook) : NPD;
  Object.assign(S, look); npSync(); applySettings(); npStatus();
  if (M && A.buf && loadingTok === -1 && curFile && songs[curSong]) npShow(songs[curSong].name);   // the title on screen, too (a song that is being loaded shows its own later)
}
$('npScope').onchange = (e) => {
  if (!M) return; pushUndo();
  if (e.target.value === 'song') { const look = {}; for (const k of NP_KEYS) look[k] = S[k]; M.npLook = look; } else delete M.npLook;
  persistMap(); npLoadLook();
};
$('npMkDef').onclick = () => {   // the song's own title look becomes the default; the song goes back to following it
  if (!M || !M.npLook) return; pushUndo();
  NPD = cleanNP(M.npLook); saveNPD(); delete M.npLook; persistMap(); npLoadLook();
  setMsg('Saved as the default song title look'); setTimeout(() => setMsg(''), 2200);
};
function npTextEdited() {
  if (!M) return;
  const t = cleanNpText({ t1: $('npT1').value, t2: $('npT2').value }); undoBurst('title');
  if (t) M.npText = t; else delete M.npText;
  persistMap(); npShow(songs[curSong] ? songs[curSong].name : 'Song title', true);
}
$('npT1').addEventListener('input', npTextEdited); $('npT2').addEventListener('input', npTextEdited);
[$('npT1'), $('npT2')].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { el.blur(); e.stopPropagation(); } }));

/* place it on the picture */
function npPlaceStart() {
  if (!S.npOn || NPP.on) return;
  const ov = $('npOv'), ni = $('npIn'); npShow(songs[curSong] ? songs[curSong].name : 'Song title', true);
  if (npAnim) { npAnim.cancel(); npAnim = null; } ni.style.opacity = 1; ni.style.transform = 'none'; ov.style.display = 'block';
  NPP.orig = { npPos: S.npPos, npX: S.npX, npY: S.npY };
  const r = ov.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  S.npPos = 'free'; S.npX = r.width < W ? clamp(Math.round((r.left / (W - r.width)) * 100), 0, 100) : 50; S.npY = r.height < H ? clamp(Math.round((r.top / (H - r.height)) * 100), 0, 100) : 50;
  ov.className = 'free'; applyNp();
  NPP.on = true; document.body.classList.add('npPlacing');
}
function npPlaceEnd(cancel) {   // Done keeps the spot; Esc (cancel) puts everything back as it was
  if (!NPP.on) return; NPP.on = NPP.drag = false; document.body.classList.remove('npPlacing');
  if (cancel) { Object.assign(S, NPP.orig); $('npOv').className = S.npPos; applyNp(); npShow(songs[curSong] ? songs[curSong].name : 'Song title', true); return; }
  for (const k of ['npPos', 'npX', 'npY']) { const el = document.querySelector('[data-k="' + k + '"]'); el.value = S[k]; el.dispatchEvent(new Event('input', { bubbles: true })); }
}
$('npPlaceBtn').onclick = npPlaceStart; $('npPlaceDone').onclick = () => npPlaceEnd();
$('npOv').addEventListener('pointerdown', (e) => { if (!NPP.on) return; e.preventDefault(); const r = $('npOv').getBoundingClientRect(); NPP.dx = e.clientX - r.left; NPP.dy = e.clientY - r.top; NPP.drag = true; $('npOv').setPointerCapture(e.pointerId); });
$('npOv').addEventListener('pointermove', (e) => {
  if (!NPP.on || !NPP.drag) return;
  const r = $('npOv').getBoundingClientRect(), W = innerWidth, H = innerHeight, L = clamp(e.clientX - NPP.dx, 0, Math.max(0, W - r.width)), T = clamp(e.clientY - NPP.dy, 0, Math.max(0, H - r.height));
  S.npX = r.width < W ? Math.round((L / (W - r.width)) * 100) : 50; S.npY = r.height < H ? Math.round((T / (H - r.height)) * 100) : 50; applyNp();
});
$('npOv').addEventListener('pointerup', () => { NPP.drag = false; });
npStatus();
