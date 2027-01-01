/* Offline mode: turns on sw.js, shows a note when a saved copy is on screen, and the "Use without signal" part of Profile.
   Whether every picture is saved is remembered with the pictures themselves (ALL), so clearing one clears both. */
(function () {
  if (!('serviceWorker' in navigator) || !window.caches || window.top !== window) return;
  const CACHE = 'pq-offline-1', ALL = new URL('offline-all-pictures', location.href.split(/[?#]/)[0]).href, DAY = 864e5;
  let saved = 0, weak = false, job = null, all = null, note = '';
  const day = t => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  const css = document.createElement('style');
  css.textContent = '#offbar{background:#ffd23f;color:#0f1330;font-weight:700;text-align:center;padding:10px 16px;border-radius:14px;margin:12px auto;max-width:1100px}#offbar[hidden]{display:none}';
  document.head.appendChild(css);

  /* ---------- the note at the top ---------- */
  const view = document.getElementById('view'), bar = document.createElement('div');
  bar.id = 'offbar'; bar.setAttribute('role', 'status'); bar.hidden = true; view.before(bar);
  function showBar() {
    const off = !navigator.onLine;
    bar.hidden = !(off || weak);
    bar.textContent = (off ? 'No signal.' : 'Weak signal.') + (saved ? ' This is the copy saved ' + day(saved) + '.' : '');
  }
  const ask = () => { const c = navigator.serviceWorker.controller; if (c) c.postMessage('state') };
  navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data || {}; if (d.saved !== undefined) saved = d.saved;
    if (d.offline !== undefined) weak = !!d.offline;
    if (d.offline && d.saved === undefined) ask();
    showBar();
  });
  addEventListener('offline', () => { ask(); showBar() }); addEventListener('online', () => { weak = false; showBar() });

  /* ---------- every book page and map ---------- */
  async function pictures() {
    const J = f => fetch(f).then(r => r.json()), set = new Set(), page = n => set.add('Pages/p-' + String(n).padStart(3, '0') + '.jpg');
    const [P, G, st] = await Promise.all([J('App/protocols.json'), J('App/pagegames.json'), fetch('Streets/streets.js').then(r => r.text())]);
    P.forEach(p => { const a = [].concat(p.p || []); for (let i = a[0]; i <= a[a.length - 1]; i++) page(i) });
    Object.values(G).forEach(g => set.add('Pages/' + g.img));
    for (const m of st.matchAll(/"(\w+)":\{"poly"/g)) ['blank', 'labeled', 'ref'].forEach(k => set.add('Streets/Maps/' + m[1] + '_' + k + '.jpg'));
    return [...set];
  }
  /* fresh = also re-check the ones already saved, so a corrected page or map replaces the old one */
  async function saveAll(fresh) {
    if (job) return; job = { n: 0, of: 0 }; note = ''; paint();
    try {
      const c = await caches.open(CACHE), L = await pictures(); job.of = L.length; let bad = 0;
      const next = async () => { while (L.length) { const u = new URL(L.pop(), location.href.split(/[?#]/)[0]).href;
        try { if (fresh || !await c.match(u)) { const r = await fetch(u, { cache: 'no-cache' }); if (r.status !== 200) throw 0; await c.put(u, r) } } catch (e) { bad++; if (!navigator.onLine) L.length = 0 }
        job.n++; paint() } };
      await Promise.all([next(), next(), next(), next()]);
      if (bad || !navigator.onLine) note = "Some pictures didn't save. Check your signal and free space, then try again.";
      else { await c.put(ALL, new Response(String(Date.now()))); all = Date.now(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}) }
    } catch (e) { note = "Couldn't save the pictures. Check your signal and try again." }
    job = null; paint();
  }
  async function readAll() { try { const r = await (await caches.open(CACHE)).match(ALL); all = r ? +(await r.text()) : 0 } catch (e) { all = 0 } }

  function html() {
    const go = !job && !all;
    return '<h2 class="sec">Use without signal</h2><p class="note">' + (job ? 'Saving pictures: ' + job.n + ' of ' + (job.of || '…') + '. Keep this page open.'
      : all ? 'Everything is saved on this device. Pictures last checked ' + day(all) + '.'
      : 'Cards, games and calls work without signal once you’ve opened the app. Book pages and maps are saved as you see them, or save them all now (about 50 MB, best on Wi-Fi).')
      + ' Sign-in on a new device, the leaderboard and Crew Battle still need signal.</p>' + (note ? '<p class="note" role="alert">' + note + '</p>' : '')
      + (go ? '<button class="btn" type="button" id="offAll">Save every page and map</button>' : '')
      + (navigator.standalone === false ? '<p class="note">On iPhone and iPad, add Protocol Quest to your Home Screen from the Share menu. Safari can clear saved copies after 7 days without a visit.</p>' : '');
  }
  function paint() { const el = document.getElementById('pqOffline'); if (el) el.innerHTML = html() }
  new MutationObserver(() => { const el = document.getElementById('pqOffline'); if (el && !el.firstChild) paint() }).observe(view, { childList: true });
  view.addEventListener('click', e => { if (e.target.id === 'offAll') saveAll(false) });

  ask(); showBar();
  // after the page has settled and the sign-in screen is gone, so saving files never slows down signing in
  const turnOn = () => document.documentElement.classList.contains('pqgate') ? setTimeout(turnOn, 2000) : navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  addEventListener('load', () => setTimeout(async () => { turnOn(); await readAll(); paint(); if (all && navigator.onLine && !weak && Date.now() - all > DAY) saveAll(true) }, 3000));
})();
