// Builds the single-file app: node build.js [output-file]
//
// The source lives in src/:
//   page.html        the page skeleton; the three <!--@...--> lines are replaced by the parts below
//   css/*.css        styles, joined in file-name order
//   html/*.html      the page's panels and overlays, joined in file-name order
//   js/*.js          the program, joined in file-name order into ONE script (so every file shares
//                    the same top-level scope, exactly as it did when it was one file)
//
// The output (viewer.html by default) is the only file you open or copy around. Edit the files in
// src/, then run this again. It refuses to write the output if the script has a syntax error,
// a top-level function, const, let or class name is declared twice, an element id is used twice, or a placeholder is left over. It also refuses to overwrite a viewer.html
// that was edited by hand since the last build (use --force to discard those edits).
const fs = require('fs');
const path = require('path');

process.on('uncaughtException', (e) => { console.error('NOT BUILT:\n  ' + e.message); process.exit(1); });

const root = __dirname;
const src = path.join(root, 'src');
const args = process.argv.slice(2);
const force = args.includes('--force');
const outFile = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(root, 'viewer.html'));
const stamp = path.join(src, '.last-build');   // sha256 of the viewer.html this script last wrote
const sha = (buf) => require('crypto').createHash('sha256').update(buf).digest('hex');
const isMain = outFile === path.join(root, 'viewer.html');

const lf = (s) => s.replace(/\r\n/g, '\n');
const parts = (dir, ext) => {
  const d = path.join(src, dir);
  const names = fs.readdirSync(d).filter((n) => n.endsWith(ext)).sort();
  if (!names.length) throw new Error('No ' + ext + ' files in src/' + dir);
  return names.map((n) => { let t = lf(fs.readFileSync(path.join(d, n), 'utf8')); if (!t.endsWith('\n')) t += '\n'; return t; }).join('');
};
const whereIs = (line) => {   // line of the joined script -> file and line in src/js
  const d = path.join(src, 'js');
  for (const n of fs.readdirSync(d).filter((n) => n.endsWith('.js')).sort()) {
    let t = lf(fs.readFileSync(path.join(d, n), 'utf8')); if (!t.endsWith('\n')) t += '\n';
    const len = t.split('\n').length - 1; if (line <= len) return 'src/js/' + n + ':' + line; line -= len;
  }
  return 'line ' + line;
};
const fill = (page, tag, text) => {
  const marker = '<!--@' + tag + '-->\n';
  if (page.split(marker).length !== 2) throw new Error('page.html must contain the line ' + marker.trim() + ' exactly once');
  return page.replace(marker, () => text);
};

let page = lf(fs.readFileSync(path.join(src, 'page.html'), 'utf8'));
const js = parts('js', '.js');
page = fill(page, 'css', parts('css', '.css'));
page = fill(page, 'html', parts('html', '.html'));
page = fill(page, 'js', js);

const problems = [];
try { new Function(js); } catch (e) { problems.push('JavaScript syntax error: ' + e.message); }
if (!problems.length) {
  // All the files share one scope, where a second "function foo" silently replaces the first. Read as a
  // module, the same text refuses those (not two "var"s): let Node's own parser find them.
  const r = require('child_process').spawnSync(process.execPath, ['--input-type=module', '--check'], { input: js, encoding: 'utf8' });
  if (r.status !== 0) {
    const msg = (/SyntaxError: (.*)/.exec(r.stderr || '') || [])[1] || (r.error && r.error.message) || 'the duplicate-name check could not run';
    const at = +(/\[stdin\]:(\d+)/.exec(r.stderr || '') || [])[1];
    problems.push(msg.trim() + (at ? ' (' + whereIs(at) + ')' : ''));
  }
}
const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
const dup = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
if (dup.length) problems.push('Element ids used twice: ' + dup.join(', '));
if (/<!--@/.test(page)) problems.push('A <!--@...--> placeholder is left in the output');
if (problems.length) { console.error('NOT BUILT:\n  ' + problems.join('\n  ')); process.exit(1); }

// Never overwrite edits made by hand to viewer.html: it is generated, so those edits would be lost.
if (isMain && !force && fs.existsSync(outFile) && fs.existsSync(stamp) && sha(fs.readFileSync(outFile)) !== fs.readFileSync(stamp, 'utf8').trim()) {
  console.error('NOT BUILT:\n  viewer.html was changed by hand since the last build. Move those changes into src/ first,\n  or run "node build.js --force" to discard them and rebuild from src/.');
  process.exit(1);
}
const outBuf = Buffer.from(page.replace(/\n/g, '\r\n'));   // CRLF, as the app has always been saved
fs.writeFileSync(outFile, outBuf);
if (isMain) fs.writeFileSync(stamp, sha(outBuf) + '\n');
console.log('built ' + path.basename(outFile) + ': ' + page.split('\n').length + ' lines, ' + ids.length + ' ids, syntax ok, no duplicate names');
