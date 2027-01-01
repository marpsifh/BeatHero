# BeatHero source

`viewer.html` (one folder up) is the app. It is **built** from the files here; do not edit it by hand.

```
node build.js            # rebuilds ../viewer.html
node build.js out.html   # builds somewhere else (for testing)
node test/run.js         # then check the built app (about six minutes)
```

The build refuses to write the output if the script has a syntax error, a top-level function, const,
let or class name is declared twice (all the files share one scope, so a second function would silently
replace the first), an element id is used twice, or a placeholder is missing. Two top-level `var`s with
the same name are not caught. Files are joined in file-name order, so the numeric prefixes matter.

## Test

`node test/run.js` opens the built `viewer.html` in a hidden Chrome (or Edge) with a throwaway profile, so
your own library and settings are not touched. It needs only Node 22 or newer. It makes its own song,
clips and photo and checks loading, cutting, the two editors, cues, backup, titles, export and the
message for unusable files. Each check also fails on any error the app reports.

- `node test/run.js some.html` tests another build; `--show` opens a visible window.
- The checks are the `CHECKS` list in `test/run.js`; the helpers they use are in `test/page-helpers.js`.
  `test/timing.js` (cuts, marks and sound on time), `test/match.js` (the exported video looks like the screen), `test/order.js` (songs with a fixed clip order)
  `test/checkup.js` (faults found in the full checkup of 23 December 2026) and `test/fixes.js` (bugs that were fixed one by one) add theirs. When a bug is fixed, add a check to `fixes.js` that fails without the fix.
- `$env:ONLY='warp'; node test/run.js` (PowerShell) runs just the checks whose name matches. The timing checks and the
  comparison of transitions can fail on a busy computer: run them again on their own before believing them.
- `test/match.js` holds the playing app at one moment, takes a picture of the screen, lets the export draw the same
  moment and compares the two, for about 75 moments (looks, backgrounds, transitions, cues, text, beat bars). A new
  effect needs a line there. When two pictures differ it names the place and saves them side by side (left the
  screen, right the video) in the temporary folder. `$env:MATCH='C:\some\folder'` prints every difference and saves
  every pair in that folder, which has to exist. It compares pictures before they are compressed, at 1920 x 1080. The
  visualizers are both given the same sound.
- It is a basic test: it does not cover the folder pickers, remembered folders, drag and drop, every look of the
  beat bar or how anything sounds.

## Layout

- `page.html` – the page skeleton. The `<!--@css-->`, `<!--@html-->` and `<!--@js-->` lines are replaced by the parts below.
- `css/` – styles, in cascade order (later files win ties).
- `html/` – the panels and overlays: stage, export, help, tour, HUD, beat-map editor, video editor, library, preview, countdown, settings.
- `js/` – the program. All files are joined into **one script**, so they share one top-level scope (a `const` in
  `02-settings.js` is visible in `17-editor.js`). Do not turn them into modules.

### js/ map

| File | What is in it |
| --- | --- |
| 01-helpers | `$`, `clamp`, `mod`, `fmtT` |
| 02-settings | defaults `DEF`, saved settings `S`, the saved default beat bar look `BBD` and its validation `cleanBB` |
| 03-storage | IndexedDB (`DB`), map keys, background image |
| 04-analyzer | beat detection (runs in a worker built from `analyzeCore.toString()`; keep it self-contained) |
| 05-beatmap | the current song's map `M`, beats `B`, hits `HT`/`HK`, bars, cut segments, lanes (`laneValAt`, `groupAtTime`) |
| 06-audio | song playback engine `A` |
| 07-warp | speed warping of mapped clips |
| 08-clip-audio | the clips' own sound |
| 08b-photos | still photos as clips: decoding, pan and zoom on a canvas that acts as a video element, which pictures in a folder count |
| 09-video-engine | the video engine `V`: the two video elements, clip choice, cuts, jumps |
| 09b-clip-order | fixed clip order: the list saved with a song (`M.order`), which clip belongs at a cut (`ordPick`, used by the planner `expBuild`), and playback that follows the plan (`ordReset`, `ordDue`; `ordStill` while paused). Changing a cut's clip: `ordChoose`, `ordSwap`, `ordOther`, all through `ordEdit` |
| 10-maps-io | import / export of maps and backups |
| 10b-auto-backup | the automatic backup: when it saves, its dated files, what it says when it cannot |
| 11-library | folders, song and video lists, thumbnails, queue, playback control |
| 12-beatbar | the beat bar renderer `drawBar`, its helpers, loudness, the settings preview `bbPrevDraw` |
| 13-countdown | the countdown |
| 14-cues | cue types, placing, copy/paste, templates |
| 15-help-tours | Help panel, What's new (three folding groups: keep each point to a line or two, and extend an existing one where it fits), tours |
| 16-ui-wiring | main loop `frame`, screen effects, transitions `transFor`, Settings panel, beat bar presets and My looks |
| 16f-pictures | the logo and Picture cues: the stored pictures (`pic\|name`), and `picDraw`, which the screen, the editor preview and the export share |
| 16g-freeze | Freeze cues: which one holds (`freezeAt`), the still laid over the clips (`#hold`), `shownEl` (what is seen of the clips) |
| 17-editor | the beat-map editor, plus `LOOKS` (colour looks) and the lane painting tools |
| 17b-clip-lane | the Clips lane and tab: drawing the plan, selecting, dragging, the list of clips to choose from |
| 18-video-editor | the video beat-map editor |
| 19 to 23 | video export: MP4 writer, encoders, offline cut planning, frame drawing, Export panel |
| 23b-tabs | the app open in two tabs: takes over what the other tab changed in `localStorage` (`tabTake`: a new shared key needs a line there), and says that it is open twice |
| 24-api | `window.fmv` (used by tests) |

## Notes

- The built file is saved with CRLF line endings, as before. The source files may use either.
- Keep the user's warp-speed limits as they are: the defaults `warpMin` / `warpMax` in `js/02-settings.js` and the slider limits in `html/11-settings-panel.html`.
- **Old name:** the app was called Beat Viewer. The storage keys (`beatviewer.*`), the database name, the folder picker ids and `"app":"beatviewer"` in backups keep the old name on purpose: renaming them would lose people's saved work and refuse their backups.
- **Version:** the release date, written once, in the `appVer` line at the top of What's new (`html/03-help-panel.html`). Change it by hand for each release (a second one on the same day: add `.2`).
- **Edit `src/`, not `viewer.html`.** The build refuses to overwrite a `viewer.html` that was changed by hand since the last build (it keeps a fingerprint in `src/.last-build`); `node build.js --force` overrides that and discards the hand edits.
- Backups of older single-file versions (`viewer_before_*.backup.html`) and source copies (`src_before_*`) stay in the local folder; git ignores them.
