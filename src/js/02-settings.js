/* ============================================================ settings */
const DEF = { logo: '', logoPos: 'tl', logoSize: 15, logoOp: 100, photoMotion: 'gentle', photoTall: 'whole', photoBeats: 8, keepCopies: false, markedOnly: false, usePics: true, folderTags: true, cutN: 4, randomStart: true, fit: 'cover', clipSize: 100, clipPos: 'c', clipRound: 0, clipBorder: 0, clipBorderCol: '#ffffff', clipShadow: 0, bgMove: 'off', bgPulse: 0, bg: 'black', bgFile: '', npOn: true, npPos: 'bl', npSize: 4.5, npSecs: 5, npFont: 'sans', npColor: '#ffffff', npColor2: '#ffffff', npFx: 'shadow', npFxColor: '#000000', npCaps: false, npArtist: true, npX: 50, npY: 40, npDelay: 0, npFade: 0.8, npAlways: false, npAgain: 'never', barRing: 'cut', barRingCol: '#ff4fa3', barRingSh: 'circle', barRingStyle: 'solid', barRingW: 3, barRingGap: 7, barCdRing: true, barCdRingCol: '#ff5a4f', barCdRingSh: 'circle', barCdRingStyle: 'dashed', barCdRingW: 3, barCdRingGap: 11, viz: 'off', vizCol: '#3fe0ff', vizOp: 55, vizH: 28, trans: 'none', transMs: 160, cueUnit: 'beats', bgBlur: 24, bgDim: 40, showBar: true, lookahead: 3, barH: 120, marker: 14, barMirror: 'off', barMeet: 50, barLines: false, barCount: 'off', barTrail: 'off', barBurst: 'off', barSh2: 'circle', barSh1: 'circle', barSh0: 'circle', barC2: '#ffcf33', barC1: '#3fe0ff', barC0: '#b69cff', barSize: 100, barGlow: 12, barOutline: true, barOutCol: '#ffffff', barLayout: 'strip', barSide: 'left', barSz2: 100, barSz1: 100, barSz0: 100, barSym: '♪', barAnim: 'none', barReact: 'off', barReactAmt: 50, barMSh: 'circle', barMMode: 'follow', barMCol: '#ffffff', barLine: 'solid', barLineCol: '#ffffff', barLineOp: 30, barShade: 70, barHit: 'fade', barHitMs: 0, barCurve: 'linear', barDepth: 'off', barPath: 'straight', barCol: 'fixed', barCL: '#ff4d4d', barPanel: 'off', barTicks: false, barGhost: false, barCues: false, barCountFont: 'sans', barCountSize: 100, barCountPos: 'below', barCountWhen: 'always', barEdge: 'off', latency: 0, shuffle: true, xfade: 0, songOrder: 'name', volume: 0.85, clipAudio: 0, clipDuck: 25, clipWarp: false, useMaps: true, warpMode: 'exact', warpMin: 0.5, warpMax: 2, fx: 'pulse', fxAmt: 0.5, cdFont: 'sans', cdSize: 24, cdColor: '#ffffff', cdFxKind: 'outline', cdFxColor: '#000000', cdY: 42, cdAnim: 'pop', cdMsgSize: 8, cdMsgColor: '#ffcf33', cdMsgAnim: 'zoom', cdPos: 'free', cdGrad: 'off', cdColor2: '#ff2a2a', cdMid: false, cdColorMid: '#ffcf33', cdHideEd: true, cdDemoAuto: false, cdMsgSame: 'below' };
let S;
try { S = Object.assign({}, DEF, JSON.parse(localStorage.getItem('beatviewer.s') || '{}')); } catch (e) { S = Object.assign({}, DEF); }
const NP_FONTS = { sans: ['system-ui,"Segoe UI",Roboto,sans-serif', 700, 400], impact: ['Impact,"Arial Black",sans-serif', 400, 400], mono: ['"Cascadia Mono",Consolas,"Courier New",monospace', 700, 400], serif: ['Georgia,"Times New Roman",serif', 700, 400], script: ['"Segoe Script","Brush Script MT",cursive', 700, 400] };   // song title fonts: family, weight of the title, weight of the artist line
const saveS = () => { try { localStorage.setItem('beatviewer.s', JSON.stringify(S)); } catch (e) {} };
/* beat bar look: allowed values (a bad stored value falls back to the default) */
const BBS = ['circle', 'ring', 'square', 'diamond', 'triangle', 'star', 'hexagon', 'bar', 'heart', 'symbol', 'image'];
const BBS_IND = ['ring', 'symbol', 'image'];   // shapes only the beat indicators can have (not the hit marker)
const BBS_LAB = { circle: 'Circle', ring: 'Ring (hollow)', square: 'Square', diamond: 'Diamond', triangle: 'Arrow', star: 'Star', hexagon: 'Hexagon', bar: 'Bar', heart: 'Heart', symbol: 'Symbol (emoji or letter)', image: 'My image' };
const BB_NUM = { barSize: [50, 200], barSz2: [50, 200], barSz1: [50, 200], barSz0: [50, 200], barGlow: [0, 30], barLineOp: [5, 100], barShade: [0, 100], barReactAmt: [0, 100], lookahead: [1, 8], barH: [70, 240], marker: [4, 45], barMeet: [10, 90], barHitMs: [0, 800], barCountSize: [50, 200], barRingW: [1, 10], barRingGap: [0, 24], barCdRingW: [1, 10], barCdRingGap: [0, 24] };
const BB_KEYS = ['barSh2', 'barSh1', 'barSh0', 'barC2', 'barC1', 'barC0', 'barSize', 'barSz2', 'barSz1', 'barSz0', 'barSym', 'barAnim', 'barReact', 'barReactAmt', 'barGlow', 'barOutline', 'barOutCol', 'barMSh', 'barMMode', 'barMCol', 'barLine', 'barLineCol', 'barLineOp', 'barShade', 'barHit', 'barHitMs', 'barCurve', 'barDepth', 'barPath', 'barCol', 'barCL', 'barPanel', 'barGhost'];   // what the presets change
const BB_ALL = BB_KEYS.concat(['barLayout', 'barSide', 'lookahead', 'barH', 'marker', 'barMirror', 'barMeet', 'barLines', 'barCount', 'barTrail', 'barBurst', 'barTicks', 'barCues', 'barCountFont', 'barCountSize', 'barCountPos', 'barCountWhen', 'barEdge', 'barRing', 'barRingCol', 'barRingSh', 'barRingStyle']).concat(['barRingW', 'barRingGap', 'barCdRing', 'barCdRingCol', 'barCdRingSh', 'barCdRingStyle', 'barCdRingW', 'barCdRingGap']);   // everything that makes up "the beat bar look" (saved per song or as the default)
function cleanBB(o) {   // a full, valid look from any object (missing or bad values fall back to the defaults)
  o = o && typeof o === 'object' ? o : {}; const r = {};
  for (const k of ['barSh2', 'barSh1', 'barSh0']) r[k] = BBS.includes(o[k]) ? o[k] : DEF[k];
  r.barMSh = BBS.includes(o.barMSh) && !BBS_IND.includes(o.barMSh) ? o.barMSh : DEF.barMSh;
  r.barMMode = ['follow', 'custom'].includes(o.barMMode) ? o.barMMode : DEF.barMMode;
  r.barLine = ['solid', 'dashed', 'dotted', 'none'].includes(o.barLine) ? o.barLine : DEF.barLine;
  r.barHit = ['fade', 'shrink', 'pop', 'rise', 'stay'].includes(o.barHit) ? o.barHit : DEF.barHit;
  r.barCurve = ['linear', 'accel', 'decel'].includes(o.barCurve) ? o.barCurve : DEF.barCurve;
  r.barDepth = ['off', 'size', 'fade', 'both'].includes(o.barDepth) ? o.barDepth : DEF.barDepth;
  r.barPath = ['straight', 'arc', 'wave', 'bounce'].includes(o.barPath) ? o.barPath : DEF.barPath;
  r.barCol = ['fixed', 'loud', 'cycle', 'section'].includes(o.barCol) ? o.barCol : DEF.barCol;
  r.barPanel = ['off', 'glass', 'dark'].includes(o.barPanel) ? o.barPanel : DEF.barPanel;
  r.barCountFont = ['sans', 'impact', 'mono', 'serif'].includes(o.barCountFont) ? o.barCountFont : DEF.barCountFont;
  r.barCountPos = ['below', 'above'].includes(o.barCountPos) ? o.barCountPos : DEF.barCountPos;
  r.barCountWhen = ['always', 'bars'].includes(o.barCountWhen) ? o.barCountWhen : DEF.barCountWhen;
  r.barEdge = ['off', 'bars', 'all'].includes(o.barEdge) ? o.barEdge : DEF.barEdge;
  for (const k of ['barTicks', 'barGhost', 'barCues', 'barCdRing']) r[k] = typeof o[k] === 'boolean' ? o[k] : DEF[k];
  r.barRing = ['cut', 'bar', 'off'].includes(o.barRing) ? o.barRing : DEF.barRing;
  for (const k of ['barRingSh', 'barCdRingSh']) r[k] = ['circle', 'same', 'square', 'diamond', 'triangle', 'star', 'hexagon', 'heart'].includes(o[k]) ? o[k] : DEF[k];
  for (const k of ['barRingStyle', 'barCdRingStyle']) r[k] = ['solid', 'dashed', 'dotted'].includes(o[k]) ? o[k] : DEF[k];
  r.barLayout = ['strip', 'side', 'circle'].includes(o.barLayout) ? o.barLayout : DEF.barLayout;
  r.barSide = ['left', 'right'].includes(o.barSide) ? o.barSide : DEF.barSide;
  r.barMirror = ['off', 'both', 'alt', 'bars'].includes(o.barMirror) ? o.barMirror : DEF.barMirror;
  r.barCount = ['off', 'beat', 'full'].includes(o.barCount) ? o.barCount : DEF.barCount;
  r.barTrail = ['off', 'short', 'long'].includes(o.barTrail) ? o.barTrail : DEF.barTrail;
  r.barBurst = ['off', 'ring', 'sparks'].includes(o.barBurst) ? o.barBurst : DEF.barBurst;
  r.barLines = typeof o.barLines === 'boolean' ? o.barLines : DEF.barLines;
  r.barAnim = ['none', 'spin', 'pulse', 'wobble'].includes(o.barAnim) ? o.barAnim : DEF.barAnim;
  r.barReact = ['off', 'marker', 'all'].includes(o.barReact) ? o.barReact : DEF.barReact;
  r.barSym = typeof o.barSym === 'string' && o.barSym.trim() ? Array.from(o.barSym.trim()).slice(0, 8).join('') : DEF.barSym;
  for (const k of ['barC2', 'barC1', 'barC0', 'barOutCol', 'barMCol', 'barLineCol', 'barCL', 'barRingCol', 'barCdRingCol']) r[k] = typeof o[k] === 'string' && /^#[0-9a-f]{6}$/i.test(o[k]) ? o[k] : DEF[k];
  for (const k in BB_NUM) { const v = typeof o[k] === 'number' ? o[k] : NaN; r[k] = isFinite(v) ? Math.min(BB_NUM[k][1], Math.max(BB_NUM[k][0], v)) : DEF[k]; }
  r.barOutline = typeof o.barOutline === 'boolean' ? o.barOutline : DEF.barOutline;
  return r;
}
/* looks saved before the ring settings existed have no ring keys: they keep whatever ring is in force, instead of bringing the pink one back */
const BB_RING = ['barRing', 'barRingCol', 'barRingSh', 'barRingStyle', 'barRingW', 'barRingGap', 'barCdRing', 'barCdRingCol', 'barCdRingSh', 'barCdRingStyle', 'barCdRingW', 'barCdRingGap'];
const bbFill = (look, from) => { const r = {}; for (const k of BB_RING) r[k] = from[k]; return cleanBB({ ...r, ...look }); };   // missing ring keys come from `from`
function cleanOwnBB(o) { const r = cleanBB(o); for (const k of BB_RING) if (!o || !(k in o)) delete r[k]; return r; }   // for storing: what a look does not say stays unsaid
Object.assign(S, cleanBB(S));
// The default look: what every song without its own look uses. A song's own look is M.bbLook. S holds the look in force right now.
let BBD = (() => { try { const t = JSON.parse(localStorage.getItem('beatviewer.bbdef')); if (t && typeof t === 'object') return cleanBB(t); } catch (e) {} const o = {}; for (const k of BB_ALL) o[k] = S[k]; return o; })();   // first run of this version: the look you had becomes the default
const saveBBD = () => { try { localStorage.setItem('beatviewer.bbdef', JSON.stringify(BBD)); } catch (e) {} };
saveBBD(); Object.assign(S, BBD);
/* song title: the look (position, timing, font, colors...) can belong to one song (M.npLook) like the beat bar look; its text can be replaced per song (M.npText) */
const NP_KEYS = ['npOn', 'npPos', 'npSize', 'npSecs', 'npFont', 'npColor', 'npColor2', 'npFx', 'npFxColor', 'npCaps', 'npArtist', 'npX', 'npY', 'npDelay', 'npFade', 'npAlways', 'npAgain'];
const NP_ENUM = { npPos: ['tl', 'tc', 'tr', 'cl', 'c', 'cr', 'bl', 'bc', 'br', 'free'], npFont: Object.keys(NP_FONTS), npFx: ['none', 'shadow', 'outline', 'glow'], npAgain: ['never', 'end'] };
const NP_NUM = { npSize: [2, 14], npSecs: [1, 30], npX: [0, 100], npY: [0, 100], npDelay: [0, 30], npFade: [0.2, 3] };
function cleanNP(o) {   // a full, valid title look from any object (bad or missing values fall back to the defaults)
  o = o && typeof o === 'object' ? o : {}; const r = {};
  for (const k of NP_KEYS) {
    if (k in NP_ENUM) r[k] = NP_ENUM[k].includes(o[k]) ? o[k] : DEF[k];
    else if (k in NP_NUM) { const v = typeof o[k] === 'number' ? o[k] : NaN; r[k] = isFinite(v) ? Math.min(NP_NUM[k][1], Math.max(NP_NUM[k][0], v)) : DEF[k]; }
    else if (k === 'npColor' || k === 'npColor2' || k === 'npFxColor') r[k] = typeof o[k] === 'string' && /^#[0-9a-f]{6}$/i.test(o[k]) ? o[k] : DEF[k];
    else r[k] = typeof o[k] === 'boolean' ? o[k] : DEF[k];
  }
  return r;
}
function cleanNpText(t) { if (!t || typeof t !== 'object') return undefined; const o = {}; for (const k of ['t1', 't2']) if (typeof t[k] === 'string' && t[k].trim()) o[k] = t[k].trim().slice(0, 200); return o.t1 || o.t2 ? o : undefined; }
Object.assign(S, cleanNP(S));
let NPD = (() => { try { const t = JSON.parse(localStorage.getItem('beatviewer.npdef')); if (t && typeof t === 'object') return cleanNP(t); } catch (e) {} return cleanNP(S); })();   // the default title look; S holds the one in force right now
const saveNPD = () => { try { localStorage.setItem('beatviewer.npdef', JSON.stringify(NPD)); } catch (e) {} };
saveNPD(); Object.assign(S, NPD);
if (typeof S.bgFile !== 'string') S.bgFile = '';
// The one picture kept in the browser used to be a background choice of its own, "Image". It is now an entry among the
// background files. (Songs and cues still call it 'image'. No file name or path starts with '/'.)
const BG_KEPT = '/kept';
function bgMerged(s) { if (s.bg === 'image') { s.bg = 'file'; s.bgFile = BG_KEPT; } return s; }
bgMerged(S);
if (!['black', 'blur', 'file'].includes(S.bg)) S.bg = 'black';
const CLIP_POS = { tl: [-1, -1, 'Top left'], tc: [0, -1, 'Top center'], tr: [1, -1, 'Top right'], cl: [-1, 0, 'Middle left'], c: [0, 0, 'Center'], cr: [1, 0, 'Middle right'], bl: [-1, 1, 'Bottom left'], bc: [0, 1, 'Bottom center'], br: [1, 1, 'Bottom right'] };   // where a clip smaller than the screen sits
const BG_MOVE = { gentle: { zoom: 0.08, pan: 0.03, secs: 26 }, strong: { zoom: 0.2, pan: 0.07, secs: 16 } };   // pan and zoom of background pictures
if (!Object.prototype.hasOwnProperty.call(CLIP_POS, S.clipPos)) S.clipPos = 'c';
if (S.bgMove !== 'gentle' && S.bgMove !== 'strong') S.bgMove = 'off';
if (typeof S.logo !== 'string') S.logo = '';
if (!Object.prototype.hasOwnProperty.call(CLIP_POS, S.logoPos)) S.logoPos = DEF.logoPos;
S.logoSize = clamp(+S.logoSize || DEF.logoSize, 5, 100); S.logoOp = clamp(+S.logoOp || DEF.logoOp, 10, 100);
const HOLD = { key: '', on: false, n: 0 };   // the still a Freeze cue lays over the clips (see the freeze part)
const ORDER = { seq: null, still: 0, turn: new Map(), segs: null, m: null, v: 0, ctx: null, busy: '', slow: new Set() };   // the plan of a song with a fixed clip order (see the clip order part)
const PIC = { list: [], ready: null, v: 0, key: '', note: '' };   // the pictures for the logo and the Picture cues: [{name, blob, bmp, bad}] (see the pictures part)
const BG = { url: null, name: '', files: [], srcs: [], L: null, thumbs: new Map() };   // what shows behind the clips: the Settings picture, the background files and their folders, and the two layers on screen (see the backgrounds part)

