#!/usr/bin/env node
/* Protocol Quest pre-push check. Run from anywhere in the repo:  node Tools/check.js
   It only reads files. It never edits, commits or pushes anything.

   PROBLEM = fix before pushing (exit code 1).
   already live / note = worth knowing, but this push didn't cause it, so it doesn't block (exit code 0).
   Exit code 2 = the checker itself couldn't run.   --all lists every ID instead of a short summary.

   "Before" means the live site: origin/main, refreshed from GitHub first. Older versions in the git
   history are compared too, as notes. To compare with something else: --base=<branch or commit>
   One department's own folder, before it's part of the app:
     node Tools/check.js --dept=<folder> --strict --ban=CFD,Crowley
   --strict means every card needs its page (p) and exact line (s). --ban lists words that belong to other departments.
   No script can tell whether a dose is right. A person still compares every dose card with the page.
   After an upload, GitHub runs this by itself with --base set to the version before that upload
   (.github/workflows/check.yml), because by then the live site is already the new version. */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { spawnSync } = require('child_process');

const git = (args, cwd) => spawnSync('git', args, {
  cwd: cwd || ROOT, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 60000,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
});
let ROOT = __dirname;
const top = git(['rev-parse', '--show-toplevel']);
if (top.status !== 0) { console.error('Could not run: this folder is not a git repo.'); process.exit(2) }
ROOT = top.stdout.trim();

/* ---------- results ---------- */
const SECTIONS = [];
let cur;
const section = name => SECTIONS.push(cur = { name, problems: [], notes: [], live: [], info: '' });
const problem = m => { if (!cur.problems.includes(m)) cur.problems.push(m) };
const note = m => { if (!cur.notes.includes(m)) cur.notes.push(m) };
const ALL = process.argv.includes('--all');
/* one line per group of similar ids, or every id with --all */
function summarize(items, add) {
  const groups = new Map();
  for (const x of items) groups.set(x.group, [...(groups.get(x.group) || []), x]);
  for (const [group, list] of groups) if (ALL || list.length === 1) list.forEach(x => add(x.text)); else add(`${list.length} ${group} (for example ${list[0].id}). Add --all to list them`);
}

/* ---------- files ---------- */
const lsFiles = (...a) => git(['-c', 'core.quotepath=off', 'ls-files', '-z', ...a]).stdout.split('\0').filter(Boolean);
const deleted = new Set(lsFiles('--deleted'));
const tracked = new Set(lsFiles().filter(f => !deleted.has(f)));             // what a push would publish
const untracked = new Set(lsFiles('--others', '--exclude-standard'));         // on disk, not added to git yet
const FILES = [...tracked, ...untracked].sort();
const byLower = new Map(FILES.map(f => [f.toLowerCase(), f]));
const cache = {};
const read = f => cache[f] ??= fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\uFEFF/, '');
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
const ext = f => path.posix.extname(f).toLowerCase();

/* ---------- reading the app's data ---------- */
/* Pull one definition (starting at `start`) out of a source file: try each closing bracket until it compiles. */
function grab(text, start, close, wrap) {
  const from = text.indexOf(start);
  if (from < 0) return null;
  for (let i = text.indexOf(close, from); i >= 0 && i - from < 200000; i = text.indexOf(close, i + 1)) {
    const src = wrap(text.slice(from, i + 1), start);
    try { new vm.Script(src) } catch (e) { continue }
    return vm.runInNewContext(src, {}, { timeout: 2000 });
  }
  return null;
}
const grabFn = (text, name) => grab(text, 'function ' + name + '(', '}', s => '(' + s + ')');
const grabValue = (text, start, close) => grab(text, start, close, s => '(' + s.slice(start.length - 1) + ')');

const protoName = p => p.name + ({ A: ' (adult)', P: ' (peds)' }[p.age] || '');
/* Each list entry is [id, label, content, group]. Every id people's progress is saved under. `load(file)` returns a file's text, or null if it isn't there. */
const ID_FILES = ['App/protocols.json', 'App/scenarios.json', 'App/pharm.json', 'App/rx.json', 'App/pagegames.json', 'Streets/streets.js'];
const KINDS = {
  protocol: ['App/protocols.json', d => d.map(p => [p.id, p.name])],
  card: ['App/protocols.json', d => d.flatMap(p => p.cards.map(c => [c.id, `"${c.q}" in ${protoName(p)}`, c.q + '\n' + c.a, protoName(p), c.v || 1]))],
  call: ['App/scenarios.json', d => d.map(c => [c.id, c.title])],
  drug: ['App/pharm.json', d => d.drugs.map(x => [x.id, x.name])],
  // drug and Rx card ids are built from the question wording, so ask the app's own function for them
  'drug card': ['App/pharm.json', (d, html) => cardsFrom(html, 'drugCards', d.drugs)],
  'Rx med': ['App/rx.json', d => d.map(x => [x.id, x.name])],
  'Rx card': ['App/rx.json', (d, html) => cardsFrom(html, 'rxCards', d)],
  'fill-in page': ['App/pagegames.json', d => Object.entries(d).map(([k, v]) => [k, v.title])],
  street: ['Streets/streets.js', d => Object.entries(d.boxes).flatMap(([b, v]) => v.s.map(s => [b + '|' + s.n, `${s.n}, box ${b}`]))]
};
function cardsFrom(html, fn, list) {
  const f = html && grabFn(html, fn);
  return f ? list.flatMap(x => f(x).map(c => [c.id, `"${c.q}"`, c.q + '\n' + c.a, '', c.v || 1])) : null;
}
const parseData = (file, text) => JSON.parse(file.endsWith('.js') ? text.replace(/^\s*window\.FBS\s*=/, '').replace(/;\s*$/, '') : text);

/* ---------- one department's folder (--dept) ---------- */
const option = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
if (process.argv.some(a => /^--dept(=|$)/.test(a))) {
  const dir = path.resolve(option('dept'));
  if (!option('dept') || !fs.existsSync(dir)) { console.error('Could not run: no such folder. Use --dept=<folder>'); process.exit(2) }
  const c = checkContent(dir, { strict: process.argv.includes('--strict'), ban: option('ban').split(',').map(s => s.trim()).filter(Boolean) });
  console.log(`Protocol Quest department check\n${c.info}\n`);
  for (const [title, map] of [['PROBLEMS', c.errors], ['NOTES', c.warns]]) {
    console.log(`${title}: ${[...map.values()].reduce((n, l) => n + l.length, 0)}`);
    for (const [k, l] of map) { console.log(`  ${k}: ${l.length}`); (ALL ? l : l.slice(0, 5)).forEach(x => console.log('    - ' + x)); if (!ALL && l.length > 5) console.log(`    ...and ${l.length - 5} more. Add --all to list them`) }
  }
  process.exit(c.errors.size ? 1 : 0);
}

/* ---------- 1. JSON ---------- */
section('JSON files');
/* JSON.parse silently keeps only the last of two equal keys, so look for them separately */
function duplicateKeys(text) {
  const out = [], stack = [];
  const re = /"(?:[^"\\]|\\.)*"|[{}[\]]/g;
  let m;
  while ((m = re.exec(text))) {
    const t = m[0], at = stack[stack.length - 1];
    if (t === '{') stack.push(new Set());
    else if (t === '[') stack.push(null);
    else if (t === '}' || t === ']') stack.pop();
    else if (at && /^\s*:/.test(text.slice(re.lastIndex, re.lastIndex + 20))) {
      const k = JSON.parse(t);
      if (at.has(k)) out.push([k, lineAt(text, m.index)]);
      at.add(k);
    }
  }
  return out;
}
const DATA = {};
const jsonFiles = FILES.filter(f => ext(f) === '.json');
for (const f of [...jsonFiles, 'Streets/streets.js']) {
  if (!FILES.includes(f)) continue;               // a missing data file is reported under IDs
  try { DATA[f] = parseData(f, read(f)) } catch (e) {
    problem(`${f} doesn't parse: ${e.message}`); continue;
  }
  for (const [k, line] of duplicateKeys(read(f))) problem(`${f}:${line} has the key "${k}" twice in one group. The first one is ignored`);
}
cur.info = `${jsonFiles.length} files, plus the street data`;

/* ---------- 2. scripts ---------- */
section('Scripts');
const pages = FILES.filter(f => ext(f) === '.html');
const jsFiles = FILES.filter(f => /\.(js|mjs)$/i.test(f));
const loadedBy = new Map();   // script file -> pages that load it
const modules = new Set(jsFiles.filter(f => ext(f) === '.mjs'));
const inline = [];
for (const f of pages) {
  const text = read(f).replace(/<!--[\s\S]*?-->/g, s => s.replace(/[^\n]/g, ' '));
  for (const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const type = (m[1].match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1] || '';
    const src = (m[1].match(/\bsrc\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (type && type !== 'module' && !/javascript/i.test(type)) continue;
    if (!src) { inline.push({ f, code: m[2], line: lineAt(text, m.index + m[0].indexOf('>') + 1), module: type === 'module' }); continue }
    if (/^(?:[a-z]+:)?\/\//i.test(src)) continue;
    const file = path.posix.join(path.posix.dirname(f), src.split(/[?#]/)[0]);
    loadedBy.set(file, [...(loadedBy.get(file) || []), f]);
    if (type === 'module') modules.add(file);
  }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pqcheck-'));
function syntax(code, name, line, isModule) {
  if (!isModule) {
    try { new vm.Script(code, { filename: name, lineOffset: line - 1 }) } catch (e) {
      problem(`${(String(e.stack).match(/^(.*:\d+)$/m) || [, name])[1]} ${e.message}`);
    }
    return;
  }
  // modules (import/export) need Node's own check, which only takes a file
  const file = path.join(tmp, 'check.mjs');
  fs.writeFileSync(file, '\n'.repeat(line - 1) + code);
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) {
    const n = (r.stderr.match(/check\.mjs:(\d+)/) || [])[1], msg = (r.stderr.match(/^\w*Error:.*$/m) || ['syntax error'])[0];
    problem(`${name}${n ? ':' + n : ''} ${msg.replace(/^\w*Error: /, '')}`);
  }
}
for (const f of jsFiles) syntax(read(f), f, 1, modules.has(f) || (f.startsWith('Tools/') && /^\s*(import|export)\b/m.test(read(f))));
for (const s of inline) syntax(s.code, s.f, s.line, s.module);
fs.rmSync(tmp, { recursive: true, force: true });
cur.info = `${jsFiles.length} script files and ${inline.length} scripts inside pages`;

/* ---------- 3. links ---------- */
section('Links to files');
let linkCount = 0;
function exists(target, where) {
  linkCount++;
  const t = path.posix.normalize(target).replace(/^\//, '');
  if (tracked.has(t)) return true;
  if (untracked.has(t)) { problem(`${where} uses ${t}, which is on this computer but hasn't been added to git, so it would be missing on the site`); return false }
  const real = byLower.get(t.toLowerCase());
  problem(real ? `${where} uses ${t}, but the file is ${real} (capital letters don't match)` : `${where} uses ${t}, which doesn't exist`);
  return false;
}
const EXT = /\.(?:jpe?g|png|gif|webp|svg|ico|js|mjs|json|html?|css|mp3|wav|m4a|ogg|mp4|woff2?|ttf|pdf|txt|webmanifest)$/i;
const WILD = '\0';   // stands for a ${...} filled in while the app runs
/* Every quoted path in a page or script, plus src=, href= and url(...) */
function findPaths(text) {
  const out = [];
  for (const m of text.matchAll(/["'`]|=(?=[\w.\/])|\burl\(\s*/g)) {
    let i = m.index + m[0].length, p = '';
    const start = i;
    while (i < text.length && p.length < 300) {
      if (text.startsWith('${', i)) {
        let depth = 0; const from = i;
        for (; i < text.length && i - from < 500; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && !--depth) { i++; break } }
        p += WILD;
      } else if (/[\w.\/%~@:-]/.test(text[i])) p += text[i++];
      else break;
    }
    const attr = /(?:\b(?:src|href|poster)\s*=\s*|\burl\(\s*["']?)$/i.test(text.slice(Math.max(0, start - 12), start).replace(/["'`]$/, ''));
    const end = text[i] || '', q = m[0];
    // a whole string (or one that goes on with ?query or #hash), not a word in the middle of a sentence
    const whole = /["'`?#]/.test(end) || (attr && /[\s>)]/.test(end));
    if (p && whole && (q !== '=' || attr) && !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(p)) out.push({ p, attr, i: start });
  }
  return out;
}
const wildRe = p => new RegExp('^' + p.split(WILD).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+') + '$');
function checkPaths(file, page) {
  const text = read(file), dir = path.posix.dirname(page);
  // folders joined on by code, as in fetch('App/'+f)
  const joined = [...text.matchAll(/["'`]([\w.\/-]+\/)["'`]\s*\+/g)].map(m => m[1]);
  for (const { p, attr, i } of findPaths(text)) {
    const where = `${file}:${lineAt(text, i)}`;
    const full = path.posix.normalize(p.startsWith('/') ? p.slice(1) : path.posix.join(dir, p));
    if (p.includes(WILD)) {
      const fixed = p.split(WILD).join('');
      if (!(EXT.test(p) && /\w/.test(fixed.replace(EXT, ''))) && !(attr && /^[\w.\/]*\/\0/.test(p))) continue;
      linkCount++;
      const re = wildRe(full);
      if (FILES.some(f => re.test(f))) continue;
      const loose = new RegExp(re.source, 'i'), hit = FILES.find(f => loose.test(f)), shown = full.split(WILD).join('*');
      problem(hit ? `${where} uses ${shown}, but the files are named like ${hit} (capital letters don't match)` : `${where} uses ${shown}, and no file matches`);
    } else if (EXT.test(p)) {
      if (/^\.\w+$/.test(p)) continue;                                            // just an extension, like '.jpg'
      const tries = [full, ...(p.includes('/') ? [] : joined.map(j => path.posix.join(dir, j, p)))];
      const hit = tries.find(t => tracked.has(t));
      if (hit) linkCount++; else exists(tries.find(t => byLower.has(t.toLowerCase())) || full, where);
    } else if (/\bhref\s*=\s*["'`]$/.test(text.slice(Math.max(0, i - 12), i)) && /^[\w.\/-]*\w[\w.\/-]*$/.test(p)) {
      const t = full.replace(/\/$/, '');
      if (t === '.' || t === '..') continue;
      if (tracked.has(t)) linkCount++; else exists(t + '/index.html', where);      // a link to a folder
    }
  }
}
for (const f of pages) checkPaths(f, f);
for (const f of FILES.filter(f => ext(f) === '.css')) checkPaths(f, f);
for (const f of jsFiles) {
  if (f.startsWith('Tools/')) continue;
  if (!loadedBy.has(f)) { note(`${f} isn't loaded by any page, so its links weren't checked`); continue }
  for (const page of new Set(loadedBy.get(f))) checkPaths(f, page);               // paths in a script start from the page
}
for (const [f, by] of loadedBy) if (modules.has(f) && FILES.includes(f))
  for (const m of read(f).matchAll(/\b(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"'?#]+)/g)) exists(path.posix.join(path.posix.dirname(f), m[1]), f);

/* files named by the data: book pages, fill-in pages and street maps */
const bookPage = (n, where) => exists(`Pages/p-${String(n).padStart(3, '0')}.jpg`, where);
const range = (a, b, where) => { for (let n = a; n <= (b || a); n++) bookPage(n, where) };
const PG = DATA['App/pagegames.json'];
for (const p of DATA['App/protocols.json'] || []) {
  if (p.p) range(p.p[0], p.p[1], `Protocol "${p.name}" (${p.id})`);
  for (const [k] of p.pg || []) { linkCount++; if (PG && !Object.hasOwn(PG, k)) problem(`Protocol "${p.name}" (${p.id}) links to fill-in page ${k}, which isn't in App/pagegames.json`) }
}
for (const [k, v] of Object.entries(PG || {})) exists('Pages/' + v.img, `Fill-in page "${v.title}" (${k})`);
const BOOK = FILES.includes('index.html') && grabValue(read('index.html'), 'BOOK={', '}');
for (const list of Object.values(BOOK || {})) for (const [title, a, b] of list) range(a, b, `Book page "${title}" in index.html`);
if (!BOOK) note('Could not find the BOOK page list in index.html, so those page images were not checked');
const FBS = DATA['Streets/streets.js'];
for (const b of Object.keys(FBS ? FBS.boxes : {})) for (const k of ['blank', 'labeled', 'ref']) exists(`Streets/Maps/${b}_${k}.jpg`, `Box ${b}`);
cur.info = `${linkCount} links and file names`;

/* ---------- 4 and 5. ids ---------- */
const html = FILES.includes('index.html') ? read('index.html') : null;
function idsFrom(data, page) {
  const out = {};
  for (const [kind, [file, list]] of Object.entries(KINDS)) {
    try { out[kind] = data[file] ? list(data[file], page) : null } catch (e) { out[kind] = null }
  }
  return out;
}
const NOW = idsFrom(DATA, html);

/* the live site, to compare with */
const wanted = (process.argv.find(a => a.startsWith('--base=')) || '').slice(7);
const base = wanted || 'origin/main', WAS = wanted ? 'was there before' : 'is on the live site';
let offline = false;
if (!wanted && git(['fetch', '--quiet', 'origin', 'main:refs/remotes/origin/main']).status !== 0)
  offline = true;
const sha = git(['rev-parse', '--verify', '--quiet', base + '^{commit}']).stdout.trim();
const RN = (FILES.includes('Streets/index.html') && grabValue(read('Streets/index.html'), 'RN={', '}')) || {};
const show = (ref, f) => { const r = git(['show', ref + ':' + f]); return r.status === 0 ? r.stdout.replace(/^\uFEFF/, '') : null };
const memo = new Map();
function idsAt(ref) {
  const data = {};
  for (const f of ID_FILES) {
    const blob = git(['rev-parse', '--verify', '--quiet', ref + ':' + f]).stdout.trim();
    if (!blob) continue;
    if (!memo.has(blob)) { let d = null; try { d = parseData(f, show(ref, f)) } catch (e) {} memo.set(blob, d) }
    data[f] = memo.get(blob);
  }
  return idsFrom(data, show(ref, 'index.html'));
}
const LIVE = sha ? idsAt(sha) : {};
/* If a data file was already broken in that version, use the last version of it that could be read.
   Otherwise the upload that repairs the file could drop ids without anyone noticing. */
for (const [kind, [file]] of Object.entries(KINDS)) if (sha && !LIVE[kind] && show(sha, file) != null)
  for (const h of git(['log', '--format=%H', sha, '--', file, 'index.html']).stdout.split('\n').filter(Boolean)) if ((LIVE[kind] = idsAt(h)[kind])) break;

section('Duplicate IDs');
function duplicates(list) {
  const seen = new Map();
  for (const x of list || []) if (x[0] != null && x[0] !== '') seen.set(x[0], [...(seen.get(x[0]) || []), x]);
  return new Map([...seen].filter(([, l]) => l.length > 1));
}
const known = [];
for (const [kind, [file]] of Object.entries(KINDS)) {
  if (!NOW[kind]) { problem(`Could not read the ${kind} IDs from ${file}`); continue }
  for (const [id, label] of NOW[kind]) if (id == null || id === '') problem(`${file}: a ${kind} has no ID: ${label}`);
  const before = duplicates(LIVE[kind]);
  for (const [id, uses] of duplicates(NOW[kind])) {
    const same = uses.every(x => x[2] !== undefined && x[2] === uses[0][2]);
    const text = `${kind} ID ${id} is used ${uses.length} times, ${same ? 'same question and answer' : 'for DIFFERENT content'}: ${uses.map(x => x[1]).join('  AND  ')}`;
    // the same duplicate on the live site isn't this push's doing, unless its content has since split apart
    const old = before.get(id), oldSame = old && old.every(x => x[2] === old[0][2]);
    if (!old || uses.length > old.length || (oldSame && !same)) problem(text);
    else known.push({ id, text, group: same ? `${kind} IDs are shared by ${uses.map(x => x[3]).join(' and ')}, same question and answer in both` : text });
  }
}
summarize(known, m => cur.live.push(m));
const count = k => (NOW[k] || []).length;
cur.info = Object.keys(KINDS).map(k => `${count(k)} ${k}${count(k) === 1 ? '' : 's'}`).join(', ');

section('Missing IDs');
if (offline) note("Couldn't reach GitHub, so this compared with the last copy of the live site this computer has");
const nowSets = Object.fromEntries(Object.entries(NOW).map(([k, l]) => [k, l && new Set(l.map(x => x[0]))]));
function isGone(kind, id) {
  const set = nowSets[kind];
  if (!set || set.has(id)) return false;          // an unreadable file is already a problem above
  if (kind !== 'street') return true;
  const [box, name] = id.split('|');
  return !(RN[name] && set.has(box + '|' + RN[name]));   // renamed, and saved stats are carried over
}
if (!sha) problem(`Could not find ${base}, so nothing could be compared`);
else {
  const liveSets = {}, lost = [];
  for (const [kind, list] of Object.entries(LIVE)) {
    liveSets[kind] = new Set((list || []).map(x => x[0]));
    if (!list && show(sha, KINDS[kind][0]) != null) note(`Could not read the ${kind} IDs on the live site`);
    for (const [id, label] of list || []) if (isGone(kind, id)) problem(`${kind} ID ${id} ${WAS} but missing now: ${label}`);
  }
  // ids that were already lost before the live version
  const past = git(['log', '--format=%H %cs', sha, '--', ...ID_FILES, 'index.html']).stdout.trim().split('\n').filter(Boolean);
  const told = new Set();
  for (const line of past) {
    const [h, date] = line.split(' ');
    for (const [kind, list] of Object.entries(idsAt(h))) for (const [id, label] of list || []) {
      if (liveSets[kind].has(id) || told.has(kind + id) || !isGone(kind, id)) continue;
      told.add(kind + id);
      const when = `last seen in ${h.slice(0, 7)}, ${date}`;
      lost.push({ id, text: `${kind} ID ${id} was removed before the current live version (${when}): ${label}`, group: `${kind} IDs were removed before the current live version, ${when}` });
    }
  }
  summarize(lost, note);
  if (git(['rev-parse', '--is-shallow-repository']).stdout.trim() === 'true') note('This copy of the repo has a shortened history, so older removals may not show');
  cur.info = `compared with ${wanted ? 'the version before' : 'the live site'} (${sha.slice(0, 7)}) and ${past.length} older versions`;
}

/* ---------- changed answers ---------- */
/* A card whose answer really changed needs "v" raised, so people who learned the old answer see it as new again.
   Rewording doesn't need it, and a script can't tell which it was, so this only reminds. */
section('Changed answers');
{
  const same = s => s.slice(s.indexOf('\n') + 1).toLowerCase().replace(/[^a-z0-9<>≤≥%./]+/g, ' ').trim(), changed = [];
  let n = 0;
  for (const kind of ['card', 'drug card']) {
    const old = new Map((LIVE[kind] || []).map(x => [x[0], x]));
    for (const x of NOW[kind] || []) {
      const o = old.get(x[0]);
      if (!o) continue;
      if (x[4] < o[4]) problem(`${kind} ${x[0]}: "v" went down from ${o[4]} to ${x[4]}. It can only go up: ${x[1]}`);
      if (same(o[2]) === same(x[2])) continue;
      n++;
      if (x[4] === o[4]) changed.push({ id: x[0], text: `${kind} ${x[0]} has a different answer now. If the meaning changed, raise "v" to ${o[4] + 1} so it goes back to not learned: ${x[1]}`, group: `${kind}s have a different answer now with the same "v". Raise it on the ones whose meaning changed` });
    }
  }
  summarize(changed, note);
  cur.info = `${n} compared with ${wanted ? 'the version before' : 'the live site'}`;
}

/* ---------- department content ---------- */
/* Works on the main app or on any department's own folder that holds App/, Pages/ and maybe Streets/. */
function checkContent(root, { strict = false, ban = [] } = {}) {
  const errors = new Map(), warns = new Map();
  const add = (map, k, x) => map.set(k, [...(map.get(k) || []), x]);
  const err = (k, x) => add(errors, k, x), warn = (k, x) => add(warns, k, x);
  const has = f => fs.existsSync(path.join(root, f)), text = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/^\uFEFF/, '');
  const load = (f, need) => {
    if (!has(f)) { if (need) err('Missing file', f); return null }
    try { return parseData(f, text(f)) } catch (e) { err("File doesn't parse", `${f}: ${e.message}`); return null }
  };
  const page = n => has(`Pages/p-${String(n).padStart(3, '0')}.jpg`);
  const protos = load('App/protocols.json', true) || [], seen = new Map(), byQ = new Map(), used = new Set();
  let cards = 0;
  for (const p of protos) {
    const who = protoName(p), rng = p.p || [];
    if (!rng.length) err('Protocol has no page numbers', who);
    else for (let n = rng[0]; n <= rng[rng.length - 1]; n++) { used.add(n); if (!page(n)) err('Page image missing', `${who}: p. ${n}`) }
    if (!(p.cards || []).length) err('Protocol has no cards', who);
    for (const c of p.cards || []) {
      cards++;
      const q = String(c.q || '').trim(), a = String(c.a || '').trim(), tag = `${who}: ${q.slice(0, 90)}`;
      if (!q || !a || !c.id) err('Card missing its ID, question or answer', tag);
      if (seen.has(c.id)) { if (seen.get(c.id) !== q + '\n' + a) err('Same ID on two different cards', tag); else (strict ? err : warn)('Same card and ID used twice', tag) }
      seen.set(c.id, q + '\n' + a);
      byQ.set(q.toLowerCase(), new Set([...(byQ.get(q.toLowerCase()) || []), a]));
      if (/^([^:]{3,}): \1:/i.test(q)) warn('Label repeated in the question', tag);
      if (/\bstep \d+\b/i.test(q)) warn('Step number card', tag);
      if (strict && !(c.p && c.s)) err('Card has no page or source line', tag);
      if (c.p && rng.length && (c.p < rng[0] || c.p > rng[rng.length - 1])) err('Card page is outside its protocol', tag);
      if (c.ex && !/not /i.test(c.ex.src || '')) warn('Extra note not labeled as outside info', tag);
    }
  }
  for (const [q, a] of byQ) if (a.size > 1) (strict ? err : warn)('Same question, different answers', `${q.slice(0, 90)} -> ${[...a].join(' | ').slice(0, 140)}`);
  const images = has('Pages') ? fs.readdirSync(path.join(root, 'Pages')).map(f => (f.match(/^p-(\d+)\.jpg$/) || [])[1]).filter(Boolean).map(Number) : [];
  const spare = images.filter(n => !used.has(n)).sort((a, b) => a - b);
  if (protos.length && spare.length) warn('Book page not used by any protocol', spare.join(', '));
  for (const d of (load('App/pharm.json') || {}).drugs || []) {
    if (!(d.doses || []).length) warn('Drug has no doses', d.name);
    for (const r of d.doses || []) if (!r.dose || !r.ind) err('Dose is missing its dose or indication', d.name);
  }
  for (const s of load('App/scenarios.json') || []) (s.steps || []).forEach((st, i) => {
    const o = st.o || [], c = st.c || [];
    if (o.length && (!c.length || c.some(x => !(x in o)))) err('Call decision has no valid answer', `${s.title}, decision ${i + 1}`);
    if (st.p && !page(st.p)) err('Page image missing', `${s.title}: p. ${st.p}`);
  });
  for (const [k, g] of Object.entries(load('App/pagegames.json') || {})) if (!has('Pages/' + g.img)) err('Page image missing', `fill-in page ${k}: ${g.img}`);
  load('App/dest.json');
  let boxes = 0, streets = 0;
  for (const [b, v] of Object.entries((load('Streets/streets.js') || {}).boxes || {})) {
    boxes++;
    for (const k of ['blank', 'ref', 'labeled']) if (!has(`Streets/Maps/${b}_${k}.jpg`)) err('Map image missing', `${b}_${k}.jpg`);
    if ((v.poly || []).length < 3) err('Box has no boundary', b);
    if (!v.s.some(s => s.b)) (strict ? err : warn)('Box has no streets inside it', b);
    for (const s of v.s) {
      streets++;
      if (!s.n || (s.r || []).length < 4) err('Street is missing its name or line', `box ${b}: ${s.n}`);
      if (s.b && !(s.mb || []).length) (strict ? err : warn)('Street in the box has no marker', `box ${b}: ${s.n}`);
    }
  }
  if (ban.length) {
    const re = new RegExp('\\b(' + ban.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'i');
    const walk = (f, o) => { if (typeof o === 'string') { if (re.test(o)) err("Another department's name", `${f}: ${o.slice(0, 90)}`) } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (re.test(k)) err("Another department's name", `${f}: ${k.slice(0, 90)}`); walk(f, v) } };
    if (has('App')) for (const f of fs.readdirSync(path.join(root, 'App')).filter(f => f.endsWith('.json'))) walk('App/' + f, load('App/' + f));
    walk('Streets/streets.js', load('Streets/streets.js'));
  }
  return { errors, warns, info: `${protos.length} protocols, ${cards} cards, ${images.length} pages, ${boxes} map boxes, ${streets} streets` };
}
const listed = (map, add) => { for (const [k, l] of map) add(`${k}: ${l.length}${l.length === 1 ? '' : ' in total'}. ${(ALL ? l : l.slice(0, 1)).join('  AND  ')}${!ALL && l.length > 1 ? '  (--all lists them)' : ''}`) };
section('Content');
{ const c = checkContent(ROOT); listed(c.errors, problem); listed(c.warns, note); cur.info = c.info }

/* ---------- written wrong answers ---------- */
/* A card can carry its own wrong answers in `w`. The app only uses the list if at least 3 are usable. */
section('Written wrong answers');
{
  const plain = s => s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  let n = 0;
  for (const p of DATA['App/protocols.json'] || []) for (const c of p.cards || []) {
    if (!Object.hasOwn(c, 'w')) continue;
    n++;
    const where = `card ${c.id}, "${c.q}" in ${protoName(p)}`;
    if (!Array.isArray(c.w)) { problem(`${where}: w has to be a list of 3 wrong answers`); continue }
    const seen = new Set();
    let usable = 0;
    for (const x of c.w) {
      if (typeof x !== 'string' || !x.trim()) { problem(`${where}: one wrong answer is blank or isn't text`); continue }
      if (plain(x) === plain(c.a)) { problem(`${where}: the wrong answer "${x}" is the same as the right answer`); continue }
      if (seen.has(plain(x))) { problem(`${where}: the wrong answer "${x}" is listed twice`); continue }
      seen.add(plain(x)); usable++;
      if (c.a.length <= 70 && x.length > 70) note(`${where}: the wrong answer "${x}" is over 70 characters, so it may not fit in the games`);
    }
    if (usable < 3) problem(`${where}: has ${usable} usable wrong answer${usable === 1 ? '' : 's'}, and needs at least 3`);
  }
  cur.info = `${n} card${n === 1 ? '' : 's'} with their own`;
}

/* ---------- 6. saved-progress keys ---------- */
section('Treatment Order groups');
{
  let n = 0;
  for (const p of JSON.parse(read('App/protocols.json'))) for (const f of p.flow || []) {
    const seen = new Set(); let last;
    for (const x of f.steps) { if (x.g != null && x.g !== last) { if (seen.has(x.g)) problem(`${protoName(p)}, ${f.label}: group "${x.g}" is split up. Steps in one group must be next to each other, or give the second part another name`); seen.add(x.g); n++ } last = x.g }
    for (const g of seen) if (f.steps.filter(x => x.g === g).length < 2) problem(`${protoName(p)}, ${f.label}: group "${g}" has only one step`);
  }
  cur.info = n + ' groups where any order counts';
}

section('Offline mode');
if (FILES.includes('sw.js')) {
  const sw = read('sw.js'), core = grabValue(sw, 'CORE = [', ']') || [], V = t => [...new Set([...t.matchAll(/firebasejs\/([\d.]+)\//g)].map(m => m[1]))].join();
  if (!core.length) problem('Could not find the CORE list in sw.js');
  for (const x of core) if (!FILES.includes(x)) problem(`sw.js saves ${x}, which isn't there, so offline mode would never turn on`);
  for (const x of FILES) if (/^(App|Fill|Streets)\/[^/]+\.(js|json|html)$/.test(x) && !core.includes(x)) problem(`${x} isn't in the CORE list in sw.js, so it would be missing without signal`);
  if (V(sw) !== V(read('App/cloud.js'))) problem(`sw.js saves Firebase ${V(sw)} but App/cloud.js uses ${V(read('App/cloud.js'))}. They must match, or progress made without signal can be lost`);
  cur.info = `${core.length} files saved for use without signal`;
}

section('Saved-progress KEYS');
const ONLY_IN_LOCK = ['pq.cloud'];     // on purpose
const keysIn = text => { const k = text && (grabValue(text, 'KEYS = [', ']') || grabValue(text, 'KEYS=[', ']')); return k ? [...k] : null };
const KEYF = ['App/cloud.js', 'App/lock.js'];
const [cloud, lock] = KEYF.map(f => FILES.includes(f) ? keysIn(read(f)) : null);
KEYF.forEach((f, i) => {
  const k = [cloud, lock][i];
  if (!k) return problem(`Could not find the KEYS list in ${f}`);
  for (const x of new Set(k.filter((x, j) => k.indexOf(x) !== j))) problem(`${f} lists ${x} twice`);
  const old = sha && keysIn(show(sha, f));
  for (const x of old || []) if (!k.includes(x)) problem(`${f}: ${x} ${WAS.replace(/^(is|was)/, '$1 in KEYS')} but missing now, so that progress would stop being saved`);
});
if (cloud && lock) {
  for (const k of cloud) if (!lock.includes(k)) problem(`${k} is in App/cloud.js but not in App/lock.js`);
  for (const k of lock) if (!cloud.includes(k) && !ONLY_IN_LOCK.includes(k)) problem(`${k} is in App/lock.js but not in App/cloud.js`);
  for (const k of ONLY_IN_LOCK) {
    if (cloud.includes(k)) problem(`${k} should only be in App/lock.js, but it's in App/cloud.js too`);
    if (!lock.includes(k)) problem(`${k} should be in App/lock.js, but it isn't`);
  }
  cur.info = `${cloud.length} in App/cloud.js, ${lock.length} in App/lock.js`;
}

/* ---------- report ---------- */
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const total = SECTIONS.reduce((n, s) => n + s.problems.length, 0), liveN = known.length;
console.log('Protocol Quest check\n');
for (const s of SECTIONS) {
  console.log(`${s.problems.length ? '✗' : '✓'} ${s.name}: ${s.problems.length ? plural(s.problems.length, 'problem') : s.live.length ? 'nothing new' : 'OK'}${s.info ? ` (${s.info})` : ''}`);
  for (const m of s.problems) console.log('    PROBLEM       ' + m);
  for (const m of s.live) console.log('    already live  ' + m);
  for (const m of s.notes) console.log('    note          ' + m);
}
if (untracked.size) console.log(`\nNot added to git yet, so not part of a push: ${[...untracked].join(', ')}`);
console.log(`\n${total ? plural(total, 'problem') + (wanted ? ' found.' : ' found. Do not push yet.') : 'No new problems.'}${liveN ? ` ${plural(liveN, 'duplicate ID')} already ${wanted ? 'there before' : 'on the live site'}.` : ''}`);
process.exitCode = total ? 1 : 0;
