/* ============================================================ help panel and guided tours */
const HELP = { cur: 'start' };
function helpShow(id) {
  const secs = [...document.querySelectorAll('#helpBody section')];
  if (!secs.some((x) => x.dataset.h === id)) id = 'start';
  HELP.cur = id; $('helpQ').value = ''; helpFilter();
}
function helpFilter() {
  const q = $('helpQ').value.trim().toLowerCase(), secs = [...document.querySelectorAll('#helpBody section')];
  let first = null;
  for (const sec of secs) {
    sec.querySelectorAll('mark').forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));   // clear old highlights
    sec.normalize();
    const hit = !q || sec.textContent.toLowerCase().includes(q);
    sec.dataset.hit = hit ? '1' : '';
    sec.querySelectorAll('details').forEach((d) => {   // a search unfolds the groups it finds something in; clearing it folds them as they were
      if (q) { if (d.dataset.was == null) d.dataset.was = d.open ? '1' : ''; d.open = d.textContent.toLowerCase().includes(q); }
      else if (d.dataset.was != null) { d.open = !!d.dataset.was; delete d.dataset.was; }
    });
    if (hit && !first) first = sec;
  }
  const nav = $('helpNav');
  nav.querySelectorAll('button').forEach((b) => { const sec = secs.find((x) => x.dataset.h === b.dataset.h); b.style.display = sec.dataset.hit ? '' : 'none'; b.classList.toggle('on', !q && b.dataset.h === HELP.cur); });
  for (const sec of secs) sec.classList.toggle('on', q ? !!sec.dataset.hit : sec.dataset.h === HELP.cur);   // searching shows every matching section, otherwise just the chosen one
  if (q && !first) { $('helpBody').dataset.empty = '1'; } else delete $('helpBody').dataset.empty;
  $('helpBody').scrollTop = 0;
}
(function buildHelpNav() {
  const nav = $('helpNav');
  for (const sec of document.querySelectorAll('#helpBody section')) {
    const b = document.createElement('button'); b.dataset.h = sec.dataset.h; b.textContent = sec.dataset.t; b.onclick = () => helpShow(sec.dataset.h); nav.appendChild(b);
  }
  $('helpQ').addEventListener('input', helpFilter);
  helpFilter();
})();
function helpOpen(id) {
  for (const p of ['libPanel', 'setPanel', 'cdPanel', 'expPanel']) $(p).classList.add('hidden');
  $('helpPanel').classList.remove('hidden'); helpShow(id || HELP.cur);
}
$('bHelp').onclick = () => { if ($('helpPanel').classList.contains('hidden')) helpOpen(); else $('helpPanel').classList.add('hidden'); };
document.querySelectorAll('[data-help]').forEach((b) => (b.onclick = () => helpOpen(b.dataset.help)));
$('helpTour').onclick = () => { $('helpPanel').classList.add('hidden'); tourStart('main'); };

const TOURS = {
  main: [
    { t: 'Welcome to Beat Viewer', x: 'It plays your music while your video clips are cut and synced to the beat, with a beat bar like a rhythm game. This short tour shows the main parts. You can leave at any time with Skip or <kbd>Esc</kbd>.' },
    { sel: '#bLib', t: '1. Add your music and videos', x: 'Open the Library and use <b>Add music</b> and <b>Add videos / photos</b> to load folders or files (or just drag them onto the window). Folders are remembered, and files in sub-folders are tagged with the folder name.' },
    { sel: '#hudBot', t: '2. Play a song', x: 'Click a song in the Library to start it. The tempo is found by itself and the videos are cut on the beat. <kbd>Space</kbd> plays or pauses, and the beat bar below shows every beat arriving.' },
    { sel: '#bSet', t: '3. Settings', x: 'How long clips play, backgrounds, transitions, beat effects, the song title, a visualizer and the beat bar look.' },
    { sel: '#bVE', t: '4. Map a video clip', x: 'Mark where the beats are inside a clip (or let the app detect them from its sound) and the clip will be sped up or slowed down so those moments land exactly on the song\'s beats.' },
    { sel: '#bEd', t: '5. The beat map editor', x: 'Correct the song\'s beats, paint hit patterns, choose how long each clip plays, add looks, a countdown and cues such as text, flashes and shakes. Everything is saved for the song.' },
    { sel: '#bExp', t: '6. Export a video', x: 'Render the whole thing into an MP4 (1080p, 30 or 60 fps) you can upload. Everything on screen except the buttons ends up in the video.' },
    { sel: '#bHelp', t: 'Help is always here', x: 'This button (or <kbd>?</kbd>) opens the help, which also has every keyboard shortcut and a button to replay this tour. Have fun!' },
  ],
  editor: [
    { sel: '#ed .tb.top', t: 'The toolbar', x: 'Play and seek from here, zoom the timeline, follow the playhead, and set <b>Snap</b>: everything you place snaps to a beat or a fraction of one. <b>Undo</b> and <b>Redo</b> cover every change.' },
    { sel: '#edTabs', t: 'Five tabs', x: 'Press <b>Tools</b> to hide or show them. <b>Beat grid</b>: tempo, taps and hit patterns. <b>Cuts &amp; look</b>: how long clips play, groups, looks, video speed and transitions. <b>Clips</b>: keep the same clips for this song, and choose which plays where. <b>Countdown</b> and <b>Cues</b>: text, flashes, shakes and more.' },
    { sel: '#edCv', t: 'The timeline', x: 'Click the ruler or waveform to seek. Each lane below is edited with the mouse (drag to paint, click to add, right-click to remove), and clicking a lane opens the matching tab.' },
    { sel: '#ed .edhelp', t: 'Need the details?', x: 'Open this list for every mouse action, or press <b>? Help</b> in the toolbar for the full guide.' },
  ],
};
const TOUR = { steps: null, i: 0, name: '' };
function tourSeen(name) { try { return !!localStorage.getItem('beatviewer.tour.' + name); } catch (e) { return false; } }
function tourMark(name) { try { localStorage.setItem('beatviewer.tour.' + name, '1'); } catch (e) {} }
function tourStart(name) {
  if (name === 'editor' && typeof edToolsSet === 'function') edToolsSet(true);   // the tour points at the tools
  const steps = TOURS[name]; if (!steps || TOUR.steps) return;
  for (const p of ['libPanel', 'setPanel', 'cdPanel', 'expPanel', 'helpPanel']) $(p).classList.add('hidden');
  if (VE.open) veClose();
  if (name === 'main' && ED.open) edToggle(false);   // (it would cover the buttons the tour points at)
  if (name === 'editor' && !ED.open) edToggle(true);
  wake();
  TOUR.steps = steps; TOUR.i = 0; TOUR.name = name; tourMark(name);
  const hole = document.querySelector('#tour .thole'); hole.style.transition = 'none';   // the first spotlight appears in place instead of flying in from the last tour
  $('tour').style.display = ''; tourShow();
  requestAnimationFrame(() => requestAnimationFrame(() => { hole.style.transition = ''; }));
}
function tourShow() {
  const st = TOUR.steps[TOUR.i], card = document.querySelector('#tour .tcard'), hole = document.querySelector('#tour .thole'), tr = $('tour');
  document.querySelector('#tour .tt').textContent = st.t; document.querySelector('#tour .tx').innerHTML = st.x;
  document.querySelector('#tour .tdots').innerHTML = TOUR.steps.map((_, j) => '<i class="' + (j === TOUR.i ? 'on' : '') + '"></i>').join('');
  $('tourBack').style.display = TOUR.i ? '' : 'none'; $('tourNext').textContent = TOUR.i === TOUR.steps.length - 1 ? 'Done' : 'Next'; $('tourSkip').style.display = TOUR.i === TOUR.steps.length - 1 ? 'none' : '';
  const el = st.sel ? document.querySelector(st.sel) : null, vis = el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
  tr.classList.toggle('full', !vis);
  let cx = 0, cy = 0;
  const cw = Math.min(360, innerWidth * 0.92), chh = card.offsetHeight || 170;
  if (vis) {
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect(), pad = 6;
    hole.style.left = r.left - pad + 'px'; hole.style.top = r.top - pad + 'px'; hole.style.width = r.width + 2 * pad + 'px'; hole.style.height = r.height + 2 * pad + 'px';
    const below = innerHeight - r.bottom, above = r.top;
    cx = clamp(r.left + r.width / 2 - cw / 2, 10, innerWidth - cw - 10);
    cy = below >= chh + 22 ? r.bottom + pad + 12 : above >= chh + 22 ? r.top - pad - 12 - chh : Math.max(10, (innerHeight - chh) / 2);
  } else { cx = (innerWidth - cw) / 2; cy = Math.max(10, (innerHeight - chh) / 2); }
  card.style.left = cx + 'px'; card.style.top = cy + 'px';
  requestAnimationFrame(() => { const h2 = card.offsetHeight; if (vis && h2 !== chh) { const r = el.getBoundingClientRect(); if (innerHeight - r.bottom < h2 + 22 && r.top >= h2 + 22) card.style.top = r.top - 18 - h2 + 'px'; } });
}
function tourEnd() { TOUR.steps = null; $('tour').style.display = 'none'; }
function tourNext() { if (TOUR.i >= TOUR.steps.length - 1) return tourEnd(); TOUR.i++; tourShow(); }
function tourBack() { if (TOUR.i > 0) { TOUR.i--; tourShow(); } }
$('tourNext').onclick = tourNext; $('tourBack').onclick = tourBack; $('tourSkip').onclick = tourEnd;
window.addEventListener('keydown', (e) => {   // while a tour is up it owns the keyboard
  if (!TOUR.steps) return;
  if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'Tab' || /^F\d+$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;   // the browser's own keys keep working
  if ((e.key === 'Enter' || e.key === ' ') && e.target.tagName === 'BUTTON' && e.target.closest('#tour')) { e.stopImmediatePropagation(); return; }   // a focused tour button does what it says
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.key === 'Escape') tourEnd(); else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') tourNext(); else if (e.key === 'ArrowLeft') tourBack();
}, true);
window.addEventListener('resize', () => { if (TOUR.steps) tourShow(); });
function tourMaybe(name) { if (!tourSeen(name) && !TOUR.steps) setTimeout(() => { if (!tourSeen(name) && (name !== 'editor' || ED.open)) tourStart(name); }, 450); }
tourMaybe('main');   // first visit: show the main tour once

