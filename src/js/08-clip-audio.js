/* ============================================================ clip audio (the video clips' own sound; shared by the live engine and the export) */
const AUD_TAU = 0.02;   // seconds: how fast a clip's sound follows its target level (also the fade-in at a cut)
const clipVolOf = (clip) => (clip && clip.map && clip.map.vol != null ? clip.map.vol / 100 : 1);   // the clip's own volume (Library), 0..1
const audGate = (rate) => (S.clipWarp || (rate >= 0.85 && rate <= 1.18) ? 1 : 0);   // a clip that is warped a lot would change pitch (the pitch follows the speed, live and in the export): silent unless the setting allows it
function planSpeed(p, t, last) {   // the speed a warped clip is planned to play at around song time t (the live engine only steers around it); last: kept across a loop or repeat jump
  if (!p) return 1;
  const r = (vtAt(p, t + 0.05) - vtAt(p, t - 0.05)) / 0.1;
  return r > 0 && r < 20 ? clamp(r, S.warpMin, S.warpMax) : last;
}
function audioCueLevel(t) {   // 0..1: the Clip audio level at song time t. Settings level until the first cue; each cue sets a level and fades to it
  if (freezeAt(t)) return 0;   // a clip that stands still is silent
  let prev = clamp(S.clipAudio / 100, 0, 1);
  if (M && M.cues) for (const c of M.cues) {
    if (c.type !== 'audio') continue;
    if (c.t > t) break;
    const to = clamp((c.level == null ? 100 : c.level) / 100, 0, 1), fd = c.fade > 0 ? c.fade : 0;
    if (fd > 0 && t < c.t + fd) return prev + (to - prev) * ((t - c.t) / fd);
    prev = to;
  }
  return prev;
}

