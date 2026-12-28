/* "What's new" screen.
   - The list is App/updates.json, newest first. To announce something, add an entry at the top with the next number "n".
     "why" is an optional opening paragraph.
   - Each person sees an entry once. The last number they saw is 'pq.seenup', saved with their progress so it
     follows their account to every device. All past updates stay on the What's new page (#news).
   - That number is never written until the account has finished syncing: an early write would make this
     device look newer than the cloud and replace newer progress. */
(function () {
  const KEY = 'pq.seenup', LS = window.localStorage;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = k => { try { return LS.getItem(k) } catch (e) { return null } };
  const day = d => { const [y, m, n] = d.split('-').map(Number); return new Date(y, m - 1, n).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) };
  let list = null, last = 0, open = false, running = false, held = 0;
  async function load() {
    try { const r = await fetch('App/updates.json', { cache: 'no-store' }); if (!r.ok) throw 0; list = (await r.json()).sort((a, b) => b.n - a.n) } catch (e) { list = list || [] }
    last = Date.now(); return list;
  }
  /* ready = past the code screen, account settled, nothing else on screen */
  const cloud = () => window.PQCloud;
  const guest = () => { try { return JSON.parse(sessionStorage.getItem('pq.unlocked') || '{}').uid === 'guest' } catch (e) { return false } };
  const settled = () => { const c = cloud(); return guest() || !!(c && (!c.user || c.status === 'synced')) };
  const clear = () => !document.documentElement.classList.contains('pqgate') && !document.querySelector('.fgw') && ['play', 'modal'].every(i => { const e = document.getElementById(i); return !e || e.hidden });
  const seen = () => Math.max(+(get(KEY) || 0), held);
  function mark(n) {
    held = Math.max(held, n);
    const go = () => { if (!settled()) return setTimeout(go, 1500); if (+(get(KEY) || 0) < held) try { LS.setItem(KEY, String(held)) } catch (e) {} };
    go();
  }
  function isNew() { try { const s = JSON.parse(get('pq.state') || '{}'); return !s.xp && !get('fbq_v1') } catch (e) { return false } }

  const css = document.createElement('style');
  css.textContent = `
.upw{position:fixed;inset:0;z-index:65;background:#0f1330;color:#f3f5ff;overflow-y:auto;display:flex;flex-direction:column;font:16px/1.45 Rubik,Nunito,system-ui,sans-serif}
.upi{width:100%;max-width:620px;margin:auto;padding:calc(28px + env(safe-area-inset-top,0px)) 18px 18px}.upi:focus{outline:none}
.upi h1{font-size:clamp(34px,10vw,46px);line-height:1.02;font-weight:900;margin:0 0 20px;color:#ffd23f}
.upe{padding:18px 0;border-top:1px solid #2e3778}.upe small{color:#a6addb;font-weight:700;font-size:14px}
.upe h2{font-size:23px;line-height:1.15;font-weight:900;margin:2px 0 10px}
.upe p{margin:0 0 10px;font-weight:500}.upe ul{margin:0;padding:0 0 0 20px}.upe li{margin:7px 0;font-weight:500}
.upf{position:sticky;bottom:0;width:100%;background:#0f1330;border-top:1px solid #2e3778;padding:12px 18px calc(12px + env(safe-area-inset-bottom,0px))}
.upf div{max-width:620px;margin:0 auto;display:grid;gap:6px}
.upf button,.upf a{min-height:50px;border-radius:14px;font:inherit;font-weight:800;display:grid;place-items:center;border:0;cursor:pointer;text-decoration:none}
.upf button{background:#ffd23f;color:#0f1330;font-size:17px}.upf a{color:#7cf3ff;min-height:44px}
.upf button:focus-visible,.upf a:focus-visible{outline:3px solid #7cf3ff;outline-offset:2px}`;
  document.head.appendChild(css);
  const entry = u => `<section class="upe"><small>${esc(day(u.date))}</small><h2>${esc(u.title)}</h2>${u.why ? `<p>${esc(u.why)}</p>` : ''}<ul>${u.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`;

  function show(L, more) {
    if (open) return; open = true;
    const back = document.activeElement, w = document.createElement('div'); w.className = 'upw';
    w.innerHTML = `<div class="upi" role="dialog" aria-modal="true" aria-label="What's new" tabindex="-1"><h1>What's new</h1>${L.map(entry).join('')}</div><div class="upf"><div><button type="button">Got it</button>${more ? '<a href="#news">See all updates</a>' : ''}</div></div>`;
    const top = Math.max(...L.map(u => u.n)), over = document.body.style.overflow;
    const close = () => { open = false; w.remove(); document.body.style.overflow = over; mark(top); if (back && back.isConnected) back.focus({ preventScroll: true }) };
    w.querySelector('button').onclick = close; const a = w.querySelector('a'); if (a) a.onclick = close;
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close() });
    document.body.style.overflow = 'hidden'; document.body.appendChild(w); w.firstChild.focus({ preventScroll: true });
  }
  async function check() {
    if (running || open) return; running = true;
    let calm = 0;   // needs a quiet second, so a sync that reloads the page doesn't flash the screen
    while (calm < 3) { await new Promise(r => setTimeout(r, 350)); calm = settled() && clear() ? calm + 1 : 0 }
    if (!list) await load();
    running = false;
    if (!list.length || !clear()) return;
    const s = seen();
    if (!s && isNew()) return mark(list[0].n);   // brand-new account: nothing is "new" to them
    const L = list.filter(u => u.n > s); if (L.length) show(L.slice(0, 3), list.length > Math.min(3, L.length));
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 10 * 60 * 1000) { list = null; check() } });

  window.PQUpdates = {
    check,
    async page(el) { const L = list && list.length ? list : await load(); if (el.isConnected) el.innerHTML = L.length ? L.map(entry).join('') : '<p class="note">Can\'t load updates right now.</p>' }
  };
  check();
})();
