/* Protocol Quest offline mode (task 66). App/offline.js turns this on.
   - With signal, everything still comes from the site first, so a fix is seen as soon as it's live. The saved copy is
     only used when there's no signal, or the site hasn't answered in 4 seconds.
   - CORE is saved on the first visit. Pictures are saved as they're seen, or all at once from Profile.
   - The Firebase files must be saved with the app. Without them cloud.js can't run, progress made offline isn't marked
     as new, and the next sync would replace it. When cloud.js moves to another Firebase version, change FB here too
     (Tools/check.js looks for this).
   - Sign-in, syncing and progress never pass through here.
   To switch offline mode off for everyone, replace this whole file with:
     self.addEventListener('install',()=>self.skipWaiting());
     self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.map(x=>caches.delete(x)))).then(()=>self.registration.unregister()))); */
const CACHE = 'pq-offline-1';
const FB = 'https://www.gstatic.com/firebasejs/13.5.1/';
const CORE = ['index.html', 'App/lock.js', 'App/flag.js', 'App/games.js', 'App/updates.js', 'App/offline.js', 'App/cloud.js', 'App/icon.png',
  'App/protocols.json', 'App/pharm.json', 'App/scenarios.json', 'App/rx.json', 'App/dest.json', 'App/pagegames.json', 'App/updates.json', 'App/srs.js',
  'Fill/index.html', 'Streets/index.html', 'Streets/crew.html', 'Streets/streets.js', 'App/plan.js', 'App/ranks.js'];
const LIBS = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => FB + f);
const WAIT = 4000, STAMP = 'offline-saved-on';
const home = new URL('./', self.location).href;
/* one saved copy per file, whatever comes after the "?" */
const keyOf = u => { const x = new URL(u); x.search = x.hash = ''; if (x.pathname.endsWith('/')) x.pathname += 'index.html'; return x.href };
const isFont = u => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u);
let weakUntil = 0;

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  // all or nothing: half an app offline is worse than none. The browser tries again on the next visit.
  await c.addAll([...CORE.map(f => new Request(home + f, { cache: 'no-cache' })), ...LIBS.map(f => new Request(f, { mode: 'cors', credentials: 'omit' }))]);
  await stamp(c);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('pq-offline-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
const stamp = c => c.put(home + STAMP, new Response(String(Date.now())));

async function tell(m) { for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage(m) }
async function fromSite(req, key, c) {
  const r = await fetch(req);
  if (r.status === 200 && r.type === 'basic' && !r.redirected) {
    const copy = r.clone();
    c.put(key, copy).then(() => key.endsWith('App/protocols.json') && stamp(c)).catch(() => {});   // storage full: carry on without a copy
  }
  return r;
}
async function site(e) {
  const req = e.request, key = keyOf(req.url), c = await caches.open(CACHE), saved = () => c.match(key);
  const net = fromSite(req, key, c); e.waitUntil(net.catch(() => {}));
  const old = await saved();
  if (!old) return net;
  if (Date.now() < weakUntil) return old;
  const got = await Promise.race([net.catch(() => null), new Promise(r => setTimeout(r, WAIT, null))]);
  if (got && got.status < 500) return got;
  weakUntil = Date.now() + 30000;   // don't make every other file wait too
  tell({ offline: 1 });
  return (await saved()) || net;
}
async function lib(req) {   // these never change once published
  const c = await caches.open(CACHE), old = await c.match(req.url);
  if (old) return old;
  const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(req.url, r.clone()).catch(() => {});
  return r;
}
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || q.headers.has('range')) return;
  if (q.url.startsWith(home)) e.respondWith(site(e));
  else if (LIBS.includes(q.url) || isFont(q.url)) e.respondWith(lib(q));
});
self.addEventListener('message', e => { if (e.data === 'state') e.waitUntil((async () => {
  const s = await (await caches.open(CACHE)).match(home + STAMP);
  e.source.postMessage({ saved: s ? +(await s.text()) : 0, offline: Date.now() < weakUntil ? 1 : 0 });
})()) });
