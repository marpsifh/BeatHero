/* ---- Settings window: shortcut list, groups that fold, find, reset, typed values, docking */
var RST_ON = false;   // (var: applySettings may run before this file has)
const SET_KEEP = ['warpMin', 'warpMax'];   // the slowest / fastest clip speed are set by hand: no reset ever touches them
const kb = (...a) => a.map((x) => '<kbd>' + x + '</kbd>').join(' ');
const KEYMAP = [   // the one list the Shortcuts tab is built from
  ['Playback', [
    [kb('Space'), 'play / pause'], [kb('&larr;') + ' ' + kb('&rarr;'), 'seek 5 seconds (song editor: step by Snap, Shift = by bar)'], [kb('N') + ' ' + kb('P'), 'next / previous song'], [kb('V'), 'next clip, on the next beat'],
  ]],
  ['Windows', [
    [kb('F'), 'fullscreen'], [kb('H'), 'hide the interface'], [kb('?') + ' / ' + kb('F1'), 'help'], [kb('L'), 'library'], [kb('S'), 'settings'],
    [kb('/'), 'jump to the Find box of the Library or Settings'], [kb('Esc'), 'clear the Find box, then close panels'],
  ]],
  ['Library', [
    [kb('Ctrl') + ' + click', 'on a song: play it and keep the window open'], ['click', 'on a song: play it and close the window'],
  ]],
  ['Beat map, any time', [
    [kb('T'), 'tap the tempo'], [kb('[') + ' ' + kb(']'), 'move the grid earlier / later'], [kb('D'), 'shift the downbeat'],
  ]],
  ['Beat map editor (song)', [
    [kb('E'), 'open / close the editor'], [kb('1') + ' ... ' + kb('0'), 'choose the hit pattern to paint'], [kb('Enter'), 'put a hit on the beat while recording'],
    [kb('Ctrl') + '+' + kb('Z') + ' / ' + kb('Y'), 'undo / redo'],
    [kb('Ctrl') + '+' + kb('C') + ' / ' + kb('V') + ' / ' + kb('D') + ' / ' + kb('A'), 'copy, paste, duplicate, select all cues (Cues tab)'],
    [kb('Delete'), 'delete the selected cue (Cues tab)'], [kb('&uarr;') + ' ' + kb('&darr;'), 'step through the cue list'],
  ]],
  ['Video beat map editor', [
    [kb('B'), 'open it for the clip on screen'], [kb('Space'), 'play / pause the clip'], [kb('&larr;') + ' ' + kb('&rarr;'), 'step one frame (Shift = 10)'],
    [kb('&uarr;') + ' ' + kb('&darr;'), 'previous / next mark'], [kb(',') + ' ' + kb('.'), 'nudge the selected mark (Shift = move all marks)'],
    [kb('M') + ' / ' + kb('Enter'), 'mark at the playhead'], [kb('Delete'), 'remove the selected mark'], [kb('I') + ' ' + kb('O'), 'set the in / out point'],
    [kb('Ctrl') + '+' + kb('Z') + ' / ' + kb('Y'), 'undo / redo'], [kb('Esc'), 'close the editor'],
  ]],
];
(function keysBuild() {
  const p = $('keysPane');
  KEYMAP.forEach(([g, rows]) => {
    const h = document.createElement('h3'); h.textContent = g; p.appendChild(h);
    const d = document.createElement('div'); d.className = 'keys';
    rows.forEach(([k, t]) => { const r = document.createElement('div'); r.className = 'krow'; r.innerHTML = '<span>' + k + '</span><span>' + t + '</span>'; d.appendChild(r); });
    p.appendChild(d);
  });
})();

/* groups (the h3 headings) fold; which ones are shut is remembered */
const SHUT_DEF = ['bar|Movement', 'bar|Color & loudness', 'bar|Hit marker', 'bar|Line and shade', 'bar|Extras'];
let SHUT = null;
try { SHUT = JSON.parse(localStorage.getItem('beatviewer.setshut')); } catch (e) {}
if (!Array.isArray(SHUT)) SHUT = SHUT_DEF.slice();
const shutSave = () => { try { localStorage.setItem('beatviewer.setshut', JSON.stringify(SHUT)); } catch (e) {} };
function setGroups() {
  document.querySelectorAll('#setPanel .spane').forEach((pane) => {
    const lab = document.createElement('div'); lab.className = 'slab'; lab.textContent = (document.querySelector('#setTabs [data-stab="' + pane.dataset.spane + '"]') || {}).textContent.trim(); pane.insertBefore(lab, pane.firstChild);
    let cur = null;
    [...pane.children].forEach((ch) => {
      if (ch.tagName === 'H3') {
        const body = document.createElement('div'); body.className = 'sgb'; ch.after(body); cur = body;
        const id = pane.dataset.spane + '|' + ch.textContent.trim(); ch.dataset.g = id; ch.tabIndex = 0; ch.setAttribute('role', 'button'); ch.title = 'Fold or unfold this group';
        const tg = () => { const on = !ch.classList.contains('shut'); ch.classList.toggle('shut', on); body.classList.toggle('shut', on); const i = SHUT.indexOf(id); if (on && i < 0) SHUT.push(id); if (!on && i >= 0) SHUT.splice(i, 1); shutSave(); };
        ch.onclick = () => { tg(); ch.blur(); }; ch.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); tg(); } };
        const shut = SHUT.includes(id); ch.classList.toggle('shut', shut); body.classList.toggle('shut', shut);
      } else if (cur && !ch.classList.contains('slab')) cur.appendChild(ch);
    });
  });
}
setGroups();
$('setFold').onclick = () => {   // fold all groups of this tab, or unfold them when all are folded
  const pane = document.querySelector('#setPanel .spane[data-spane="' + curSetTab() + '"]'), hs = [...pane.querySelectorAll('h3[data-g]')];
  const shutAll = hs.some((h) => !h.classList.contains('shut'));
  hs.forEach((h) => { h.classList.toggle('shut', shutAll); h.nextElementSibling.classList.toggle('shut', shutAll); const i = SHUT.indexOf(h.dataset.g); if (shutAll && i < 0) SHUT.push(h.dataset.g); if (!shutAll && i >= 0) SHUT.splice(i, 1); });
  shutSave(); foldLab();
};
function curSetTab() { const b = document.querySelector('#setTabs button.on'); return b ? b.dataset.stab : 'video'; }
function foldLab() {
  const pane = document.querySelector('#setPanel .spane[data-spane="' + curSetTab() + '"]'), hs = pane ? [...pane.querySelectorAll('h3[data-g]')] : [];
  $('setFold').textContent = hs.some((h) => !h.classList.contains('shut')) ? 'Fold groups' : 'Unfold groups';
  $('setFold').style.display = hs.length > 1 ? '' : 'none';
}

/* find */
function setFind() {
  const P = $('setPanel'), q = $('setQ').value.trim().toLowerCase(), terms = q.split(/\s+/).filter(Boolean);
  P.querySelectorAll('.sx').forEach((x) => x.classList.remove('sx')); P.querySelectorAll('.sdep').forEach((x) => x.classList.remove('sdep'));
  if (!terms.length) { P.classList.remove('searching'); $('setFound').textContent = ''; setTab(curSetTab()); return; }
  P.classList.add('searching');
  let n = 0;
  P.querySelectorAll('.spane').forEach((pane) => {
    let any = 0;
    const heads = [...pane.querySelectorAll('h3[data-g]')];
    pane.querySelectorAll('.row, .krow').forEach((x) => {
      const head = heads.find((h) => h.nextElementSibling.contains(x));
      if (x.__t == null) x.__t = ((head ? head.textContent + ' ' : '') + x.title + ' ' + [...x.querySelectorAll('label,.hint,option,button,span,[title]')].map((e) => e.title + ' ' + (e.tagName === 'OPTION' || e.tagName === 'LABEL' || e.tagName === 'BUTTON' || e.classList.contains('hint') || e.tagName === 'SPAN' ? e.textContent : '')).join(' ')).toLowerCase();
      const hit = terms.every((t) => x.__t.includes(t));   // (a setting that is hidden until something else is switched on is listed too, dimmed)
      x.classList.toggle('sx', !hit); if (hit) { any++; n++; if (x.style.display === 'none') x.classList.add('sdep'); }
    });
    pane.querySelectorAll('.hint.sub').forEach((h) => { const pr = h.previousElementSibling; h.classList.toggle('sx', !(pr && pr.classList.contains('row') && !pr.classList.contains('sx'))); });
    pane.querySelectorAll('h3[data-g]').forEach((h) => { const b = h.nextElementSibling, has = b.querySelector('.row:not(.sx), .krow:not(.sx)'); h.classList.toggle('sx', !has); b.classList.toggle('sx', !has); });
    pane.classList.toggle('sx', !any);
  });
  $('setFound').textContent = n ? n + ' found' : 'Nothing found';
  const sb = document.querySelector('#setPanel .sbody'); if (sb) sb.scrollTop = 0;
}
$('setQ').addEventListener('input', setFind);
new MutationObserver(() => { if ($('setPanel').classList.contains('hidden') && ($('setQ').value || $('setPanel').classList.contains('searching'))) { $('setQ').value = ''; setFind(); } }).observe($('setPanel'), { attributes: true, attributeFilter: ['class'] });
$('setQ').addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('setQ').value) { $('setQ').value = ''; setFind(); } else $('setQ').blur(); e.stopPropagation(); } });

/* reset to the defaults */
const RST = [];
function elDef(el) { const k = el.dataset.k, d = DEF[k]; return el.type === 'checkbox' ? (d ? 'on' : 'off') : el.tagName === 'SELECT' ? ((el.querySelector('option[value="' + d + '"]') || {}).textContent || d) : String(d); }
function rstEls(els) { els.forEach((el) => { const k = el.dataset.k; if (el.type === 'checkbox') el.checked = !!DEF[k]; else el.value = DEF[k]; el.dispatchEvent(new Event('input', { bubbles: true })); }); }
const rstDiff = (el) => String(S[el.dataset.k]) !== String(DEF[el.dataset.k]);
function rstInit() {
  document.querySelectorAll('#setPanel .spane .row').forEach((row) => {
    const els = [...row.querySelectorAll('[data-k]')].filter((el) => el.dataset.k in DEF && el.dataset.k !== 'bgFile' && !SET_KEEP.includes(el.dataset.k));   // (a chosen file has no standard value)
    if (!els.length) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rst'; b.textContent = '\u21BA'; b.onclick = () => rstEls(els.filter(rstDiff));
    row.appendChild(b); RST.push({ els, b });
    els.forEach((el) => { if (el.type === 'range') el.addEventListener('dblclick', () => { if (rstDiff(el)) rstEls([el]); }); });
  });
  RST_ON = true; rstUpdate();
}
function rstUpdate() {
  if (!RST_ON) return;
  RST.forEach(({ els, b }) => { const d = els.filter(rstDiff); b.style.visibility = d.length ? 'visible' : 'hidden'; if (d.length) b.title = 'Back to the standard value: ' + d.map(elDef).join(', '); });
}
$('setReset').onclick = () => {
  const tab = curSetTab(), els = [...document.querySelectorAll('#setPanel .spane[data-spane="' + tab + '"] [data-k]')].filter((el) => el.dataset.k in DEF && el.dataset.k !== 'bgFile' && !SET_KEEP.includes(el.dataset.k) && rstDiff(el)), note = $('setResetNote');
  if (!els.length) { note.textContent = 'Everything here is already on its default.'; setTimeout(() => (note.textContent = ''), 2500); return; }
  if (!confirm('Put the ' + els.length + ' changed setting' + (els.length > 1 ? 's' : '') + ' on this tab back to their defaults?' + (tab === 'maps' ? '\n\n(The slowest and fastest clip speed are left as you set them.)' : '') + (tab === 'look' ? (M && M.npLook ? '\n\nThis song\u2019s own title look goes back to the standard values.' : '\n\nThis also replaces your default song title look.') : '') + (tab === 'bar' ? (M && M.bbLook ? '\n\nThis song\u2019s own beat bar look goes back to the standard values.' : '\n\nThis also replaces your default beat bar look (the one every song without its own look uses). Save it under My looks first if you want to keep it.') : ''))) return;
  rstEls(els); note.textContent = 'Done: ' + els.length + ' back to default.'; setTimeout(() => (note.textContent = ''), 2500);
};
rstInit();

/* click a slider's number to type an exact value */
$('setPanel').addEventListener('click', (e) => {
  const o = e.target.closest ? e.target.closest('output') : null; if (!o || o.querySelector('input')) return;
  const r = o.parentNode.querySelector('input[type=range][data-k]'); if (!r) return;
  const prev = o.textContent, inp = document.createElement('input'); inp.type = 'number'; inp.className = 'numin'; inp.min = r.min; inp.max = r.max; inp.step = 'any'; inp.value = S[r.dataset.k];
  o.textContent = ''; o.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const fin = (ok) => {
    if (done) return; done = true; const v = parseFloat(inp.value); o.textContent = prev;
    if (!ok || !isFinite(v)) return;
    const step = r.getAttribute('step'), whole = !(+step < 1) && step !== 'any', n = Math.min(+r.max, Math.max(+r.min, v));
    r.step = 'any'; r.value = whole ? Math.round(n) : Math.round(n * 1000) / 1000;   // exactly as typed, not moved to the slider's steps
    r.dispatchEvent(new Event('input', { bubbles: true }));
    if (step == null) r.removeAttribute('step'); else r.setAttribute('step', step);
  };
  inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); fin(true); } else if (ev.key === 'Escape') { ev.stopPropagation(); fin(false); } });
  inp.addEventListener('blur', () => fin(true));
});
document.querySelectorAll('#setPanel output').forEach((o) => { o.title = 'Click to type an exact value'; });

/* where the window sits */
const DOCKS = ['right', 'left', 'centre'];
var DOCK = 'right'; try { const d = localStorage.getItem('beatviewer.setdock'); if (DOCKS.includes(d)) DOCK = d; } catch (e) {}
function dockEff() { return S.barLayout === 'side' && DOCK === S.barSide ? (DOCK === 'right' ? 'left' : 'right') : DOCK; }   // not over the vertical beat bar
function dockApply() { const e = dockEff(); if ($('setPanel').dataset.dock !== e) $('setPanel').dataset.dock = e; }
function dockSet(d) {
  DOCK = d; dockApply();
  $('setDock').textContent = { right: '\u21E5 Right', left: '\u21E4 Left', centre: '\u25A3 Centre' }[d];
  $('setDock').title = 'Where this window sits: ' + d + (d === 'centre' ? '' : ' of the screen, so the picture and the beat bar stay visible') + '. Click to change (narrow windows always show it in the middle).';
  try { localStorage.setItem('beatviewer.setdock', d); } catch (e) {}
  if (!$('setPanel').classList.contains('hidden')) requestAnimationFrame(() => bbPrevDraw());
}
$('setDock').onclick = () => dockSet(DOCKS[(DOCKS.indexOf(DOCK) + 1) % 3]);
dockSet(DOCK);
foldLab();
