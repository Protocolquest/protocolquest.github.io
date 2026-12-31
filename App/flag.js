/* Protocol Quest flags: "something's wrong here" tickets for every section.
   - Each kind of screen has its own list of things that can be wrong (KINDS below).
   - A person's own flags live in localStorage 'pq.flags' and sync with their progress.
     Street flags are made on the Streets map and live with Streets progress ('fbq_v1').
   - When signed in, every flag is also sent to the shared Firestore collection 'flags'
     (see PQCloud.flags in cloud.js). Only the site owner's account can read that inbox. */
(function () {
  const OTHER = ['other', 'Other'];
  const KINDS = {
    card: { btn: 'Flag this card', o: [['q', 'Question is wrong or unclear'], ['a', 'Answer is wrong'], ['inc', 'Answer is incomplete'], ['cfd', "Doesn't match CFD protocol"], ['ref', 'Wrong protocol or page number'], ['x', 'Extra info is wrong'], OTHER] },
    question: { btn: 'Flag this question', o: [['q', 'Question is wrong or unclear'], ['a', 'Marked answer is wrong'], ['choices', 'Answer choices are bad'], ['two', 'More than one answer is right'], ['cfd', "Doesn't match CFD protocol"], ['ref', 'Wrong protocol or page number'], ['x', 'Explanation or extra info is wrong'], OTHER] },
    drugq: { btn: 'Flag this drug question', o: [['dose', 'Dose is wrong'], ['ind', 'Indication is wrong'], ['a', 'Marked answer is wrong'], ['choices', 'Answer choices are bad'], ['two', 'More than one answer is right'], ['cfd', "Doesn't match my dose doc"], OTHER] },
    rapid: { btn: 'Flag this dose question', o: [['dose', 'mg/kg dose is wrong'], ['max', 'Max dose is wrong or missing'], ['math', 'Math or rounding is wrong'], ['ind', 'Drug or indication is wrong'], ['choices', 'Answer choices are bad'], OTHER] },
    rhythm: { btn: 'Flag this strip', o: [['strip', "Strip doesn't look like the answer"], ['a', 'Marked rhythm is wrong'], ['read', 'Strip is hard to read'], ['choices', 'Answer choices are bad'], ['x', 'Explanation or CFD treatment is wrong'], OTHER] },
    dest: { btn: 'Flag this destination', o: [['hosp', 'Hospital choice is wrong'], ['cat', 'Patient is in the wrong category'], ['pt', 'Patient description is unclear'], ['cam', 'Air medical note is wrong'], OTHER] },
    chart: { btn: 'Flag this chart', o: [['cell', 'A √, √2 or ✗ is wrong'], ['hosp', 'Hospital is missing or outdated'], ['col', 'Patient type is wrong'], OTHER] },
    order: { btn: 'Flag this order', o: [['ord', 'Steps are in the wrong order'], ['miss', 'A step is missing'], ['extra', "A step doesn't belong"], ['lvl', 'BLS / AEMT / Paramedic level is wrong'], ['sit', 'Situation is wrong or unclear'], ['word', 'Step wording is wrong'], OTHER] },
    call: { btn: 'Flag this decision', o: [['a', 'Marked answer is wrong'], ['choices', 'Answer choices are bad'], ['two', 'More than one answer is right'], ['pt', "Story or vitals don't fit"], ['strip', 'Rhythm on the monitor is wrong'], ['x', 'Explanation is wrong'], ['cfd', "Doesn't match CFD protocol"], OTHER] },
    page: { btn: 'Flag this page game', o: [['key', 'Book answer is wrong'], ['ok', 'My answer should count'], ['cover', 'A blank covers the wrong thing'], ['blank', "Something shouldn't be blanked"], ['miss', 'Something should be blanked'], ['ord', 'Order rule is wrong'], OTHER] },
    blank: { btn: 'Flag this blank', o: [['key', 'Book answer is wrong'], ['ok', 'My answer should count'], ['cover', 'Blank covers the wrong thing'], ['blank', "This shouldn't be blanked"], ['ord', 'Order rule is wrong'], ['label', 'Hint or section label is wrong'], OTHER] },
    proto: { btn: 'Flag this protocol', o: [['name', 'Name, section or age is wrong'], ['ref', 'Wrong book page'], ['term', 'A term is wrong or missing'], ['refs', 'Procedures or policies list is wrong'], ['drugs', 'Drugs list is wrong'], ['calls', "A call or game doesn't belong here"], OTHER] },
    book: { btn: 'Flag this book page', o: [['ref', 'Wrong page shown'], ['read', 'Page is hard to read'], ['old', 'Page is out of date'], OTHER] },
    drug: { btn: 'Flag this drug', o: [['ad', 'Adult dose or indication'], ['pd', 'Peds dose or indication'], ['cls', 'Class or mechanism'], ['contra', 'Contraindications'], ['adv', 'Side effects or warnings'], ['onset', 'Onset / duration'], ['int', 'Interactions'], ['pearl', 'Pearls'], ['src', 'Source link'], OTHER] },
    rx: { btn: 'Flag this med', o: [['use', 'Used for'], ['how', 'How it works or class'], ['watch', 'Watch for'], ['ems', 'On a call notes'], ['cfd', 'CFD protocol link or page'], ['src', 'Source link'], OTHER] },
    section: { btn: 'Flag a problem in this section', o: [['miss', 'A protocol is missing'], ['wrong', 'Something is in the wrong section'], ['name', 'Name or page number is wrong'], ['bug', 'A button or game is broken'], OTHER] },
    formulary: { btn: 'Flag a problem with this list', o: [['miss', 'A drug is missing'], ['cat', 'Drug is in the wrong category'], ['name', 'Name is wrong'], ['bug', 'A button or quiz is broken'], OTHER] },
    site: { btn: 'Flag a problem with this page', o: [['bug', 'A button or link is broken'], ['num', 'A number or score is wrong'], ['look', 'Something looks off'], ['typo', 'Typo'], OTHER] },
    crew: { btn: 'Flag this street', o: [['hl', 'Highlighted part of the street'], ['dot', 'Dot on the street'], ['name', 'Street name'], ['box', 'Box number'], OTHER] },
    street: { btn: 'Flag this street', o: [] }
  };
  const KEY = 'pq.flags', SENT = 'pq.flagsent', LS = window.localStorage;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const read = (k, d) => { try { return JSON.parse(LS.getItem(k)) || d } catch (e) { return d } };
  const write = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); return true } catch (e) { return false } };
  const day = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
  const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c } return (a >>> 0).toString(36) + (b >>> 0).toString(36) };
  const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s };
  const api = () => window.PQCloud && window.PQCloud.flags;

  /* ---------- the person's own flags ---------- */
  const mine = () => { const l = read(KEY, []); return Array.isArray(l) ? l : [] };
  const find = id => mine().find(f => f.id === id);
  function streets() {   // flags made on the Streets map, in the same shape
    const H = { part: 'part is missing', extra: 'too much', road: 'wrong road' };
    return ((read('fbq_v1', {}) || {}).flags || []).map(f => ({ id: 'st:' + f.b + '|' + f.n, kind: 'street', where: 'Streets · Box ' + f.b, title: f.n, d: f.d,
      what: f.t.map(k => k === 'hl' ? 'Highlighted part' + (f.h ? ' (' + H[f.h] + ')' : '') : k === 'dot' ? 'Dot in the wrong spot' : k === 'name' ? 'Name' + (f.nm ? ' (should be ' + f.nm + ')' : ' is wrong') : 'Other').join(', '),
      note: f.ot || '', detail: f.pts && f.pts.length ? 'Marked at ' + f.pts.map(p => p.join(',')).join(' ') : '' }));
  }
  const all = () => mine().concat(streets());
  const line = f => `[${f.where}] ${f.title}\n  Problem: ${f.what}${f.note ? '\n  Note: ' + f.note : ''}${f.detail ? '\n  Shown: ' + f.detail : ''}`;

  /* ---------- sending tickets ---------- */
  let busy = false, again = false;
  async function sync() {
    const a = api(); if (!a || !a.ready()) return;
    if (busy) { again = true; return }
    busy = true;
    for (const f of all()) {
      const sig = hash(JSON.stringify([f.what, f.note, f.detail, f.d]));
      if (read(SENT, {})[f.id] === sig) continue;
      try {
        await a.send(hash(f.id), { kind: f.kind, where: cut(f.where, 200), title: cut(f.title, 400), what: cut(f.what, 400), note: cut(f.note, 500), detail: cut(f.detail, 1500), at: Date.now() });
        const s = read(SENT, {}); s[f.id] = sig; write(SENT, s);
      } catch (e) { break }   // inbox not switched on yet, or offline: tried again next time
    }
    busy = false; paint();
    if (again) { again = false; sync() }
  }
  const isSent = f => read(SENT, {})[f.id] === hash(JSON.stringify([f.what, f.note, f.detail, f.d]));
  function withdraw(id) {   // take back a ticket that was already sent
    const s = read(SENT, {}); if (!(id in s)) return; delete s[id]; write(SENT, s);
    const a = api(); if (a && a.ready()) a.remove(a.ticket(hash(id))).catch(() => {});
  }
  function remove(id) {
    if (id.startsWith('st:')) { const S = read('fbq_v1', null); if (S && S.flags) { S.flags = S.flags.filter(f => 'st:' + f.b + '|' + f.n !== id); write('fbq_v1', S) } }
    else write(KEY, mine().filter(f => f.id !== id));
    withdraw(id);
  }

  /* ---------- styles ---------- */
  const css = document.createElement('style');
  css.textContent = `
.fgb{display:block;width:100%;min-height:44px;margin-top:10px;padding:8px 12px;border:0;border-radius:12px;background:none;color:#ffd23f;font:inherit;font-weight:700;font-size:15px;text-align:center;cursor:pointer}
.fgb:hover{background:#1a2050}
.fgfoot{margin-top:34px;border-top:1px solid #2e3778;padding-top:6px}
.fgw{position:fixed;inset:0;z-index:70;background:rgba(5,8,25,.72);display:flex;align-items:flex-end;justify-content:center;color:#f3f5ff;font-family:Rubik,Nunito,system-ui,sans-serif;font-size:16px;line-height:1.4}
.fgi{width:100%;max-width:620px;max-height:92vh;max-height:92svh;overflow-y:auto;background:#141a3e;border:1px solid #2e3778;border-radius:24px 24px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));text-align:left}
@media(min-width:700px){.fgw{align-items:center}.fgi{border-radius:24px}}
.fgi:focus{outline:none}
.fgi h2{font-size:24px;line-height:1.15;margin:0;font-weight:900}.fgi .fgs{color:#a6addb;font-size:14px;font-weight:600;margin:4px 0 0;overflow-wrap:anywhere}
.fgo{display:grid;gap:7px;margin-top:12px}
.fgo button{border:2px solid #2e3778;background:#0b0f26;color:inherit;border-radius:12px;font:inherit;font-weight:700;font-size:15.5px;min-height:46px;padding:9px 13px;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.fgo button[aria-pressed=true]{border-color:#ffd23f;background:#33301f;color:#ffd23f}
.fgi textarea{width:100%;margin-top:9px;padding:11px;background:#0b0f26;color:inherit;border:2px solid #2e3778;border-radius:12px;font:inherit;font-size:16px;resize:vertical}
.fgi textarea[hidden]{display:none}.fgi textarea:focus{outline:none;border-color:#7cf3ff}
.fgr{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:12px}
.fgbt{min-height:48px;border-radius:14px;border:1px solid #2e3778;background:#232a63;color:#f3f5ff;font:inherit;font-weight:800;padding:10px 16px;cursor:pointer}
.fgbt.y{background:#ffd23f;color:#0f1330;border-color:transparent}.fgbt:disabled{opacity:.4;cursor:default}
.fgw button:focus-visible,.fgb:focus-visible,.fgl button:focus-visible{outline:3px solid #7cf3ff;outline-offset:2px}
.fgl{display:grid;gap:8px;margin-top:10px}
.fgc{background:#1a2050;border:1px solid #2e3778;border-radius:14px;padding:12px 14px;overflow-wrap:anywhere}
.fgc b{display:block;font-size:16px;line-height:1.3}.fgc small{display:block;color:#a6addb;font-size:13.5px;font-weight:600}
.fgc p{margin:6px 0 0;font-size:15px}.fgc .n{color:#ffd23f}
.fgc .fgx{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:8px}
.fgc .fgbt,.fgh .fgbt{min-height:44px;font-size:14px;padding:8px 14px}
.fgh{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.fgcode{width:100%;margin-top:10px;padding:12px;background:#0b0f26;color:#f3f5ff;border:1px solid #2e3778;border-radius:12px;font:13px/1.45 ui-monospace,Menlo,monospace;white-space:pre;overflow:auto}
.tflag{float:right;min-width:44px;min-height:44px;margin:-10px -12px 0 6px;border:0;background:none;color:#a6addb;font-size:19px;cursor:pointer}.tflag.on{color:#ffd23f}
.fgt{position:fixed;left:50%;top:calc(14px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:80;background:#ffd23f;color:#0f1330;font:800 15px Rubik,Nunito,system-ui,sans-serif;border-radius:99px;padding:11px 18px;max-width:90vw}`;
  document.head.appendChild(css);
  function toast(t) { document.querySelectorAll('.fgt').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'fgt'; d.setAttribute('role', 'status'); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200) }

  /* ---------- pop-up ---------- */
  function sheet(html) {
    const back = document.activeElement, w = document.createElement('div'); w.className = 'fgw';
    w.innerHTML = `<div class="fgi" role="dialog" aria-modal="true" aria-label="Flag a problem" tabindex="-1">${html}</div>`;
    const close = () => { w.remove(); if (back && back.isConnected) back.focus({ preventScroll: true }) };
    ['click', 'submit'].forEach(n => w.addEventListener(n, e => { e.stopPropagation(); if (e.target === w && !w.querySelector('textarea')) close() }));
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close() });   // game shortcuts stay off while typing
    document.body.appendChild(w); w.firstChild.focus({ preventScroll: true });
    return { w, close };
  }
  /* item: {kind, id, where, title, detail, choices} */
  function open(item, after) {
    const K = KINDS[item.kind], old = find(item.id), on = new Set(old ? old.t : []); if (old && old.note) on.add('other');   // older flags could hold a note without Other
    const { w, close } = sheet(`<h2>What's wrong?</h2><p class="fgs">${esc(item.where)}<br>${esc(cut(item.title, 220))}</p>
      <div class="fgo">${K.o.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${on.has(k)}">${esc(l)}</button>`).join('')}</div>
      <textarea rows="3" maxlength="500" placeholder="Type what's wrong" aria-label="Type what's wrong" hidden></textarea>
      <div class="fgr"><button type="button" class="fgbt" data-x>Cancel</button><button type="button" class="fgbt y" data-ok>${old ? 'Update flag' : 'Send flag'}</button></div>
      <p class="fgs">Goes to the site owner with your name and shift.</p>`);
    const ta = w.querySelector('textarea'), ok = w.querySelector('[data-ok]'); ta.value = old ? old.note : '';
    const upd = () => { ta.hidden = !on.has('other'); ok.disabled = !on.size || (on.has('other') && !ta.value.trim()) };
    w.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute('aria-pressed', on.has(k)); upd(); if (k === 'other' && on.has(k)) { ta.focus(); ta.scrollIntoView({ block: 'nearest' }) } });
    ta.oninput = upd; upd();
    w.querySelector('[data-x]').onclick = close;
    ok.onclick = () => {
      const t = K.o.map(x => x[0]).filter(k => on.has(k));
      const f = { id: item.id, kind: item.kind, where: item.where, title: cut(item.title, 400), t, what: K.o.filter(x => on.has(x[0])).map(x => x[1]).join(', '), note: on.has('other') ? ta.value.replace(/\s+/g, ' ').trim() : '',
        detail: cut((item.detail || '') + (on.has('choices') && item.choices ? ' · Choices: ' + item.choices.join(' | ') : ''), 1500), d: day() };
      if (!write(KEY, mine().filter(x => x.id !== f.id).concat(f))) { toast("Couldn't save. This browser's storage is full or off."); return }
      close(); toast('Flag saved'); if (after) after(); paint(); sync();
    };
  }
  /* pick one item from a round that had no time to stop */
  function choose(items) {
    const { w, close } = sheet(`<h2>Which one?</h2><p class="fgs">Newest first.</p><div class="fgo">${items.map((x, i) => `<button type="button" data-i="${i}">${find(x.id) ? '⚑ ' : ''}${esc(cut(x.title, 160))}</button>`).join('')}</div><div class="fgr" style="grid-template-columns:1fr"><button type="button" class="fgbt" data-x>Cancel</button></div>`);
    w.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { close(); open(items[+b.dataset.i]) }); w.querySelector('[data-x]').onclick = close;
  }
  function button(item, cls = '') {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fgb ' + cls;
    const lab = () => { b.textContent = '⚑ ' + (find(item.id) ? 'Flagged. Edit your flag' : KINDS[item.kind].btn) }; lab();
    b.onclick = e => { e.stopPropagation(); open(item, lab) }; return b;
  }
  function roundButton(items) {
    const seen = new Set(), L = items.slice().reverse().filter(x => !seen.has(x.id) && seen.add(x.id)).slice(0, 30);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fgb'; b.textContent = '⚑ Something wrong? Flag one from this round';
    b.onclick = e => { e.stopPropagation(); choose(L) }; return b;
  }
  function footer(item) { const d = document.createElement('div'); d.className = 'fgfoot'; d.appendChild(button(item)); return d }

  /* ---------- lists on the Profile page ---------- */
  const card = (f, btn, by = '') => `<div class="fgc"><small>${esc(f.where)}</small><b>${esc(f.title)}</b><p>${esc(f.what)}</p>${f.note ? `<p class="n">${esc(f.note)}</p>` : ''}${f.detail ? `<small style="margin-top:6px">${esc(f.detail)}</small>` : ''}<div class="fgx"><small>${by}</small>${btn}</div></div>`;
  async function copy(text, box) { try { await navigator.clipboard.writeText(text); toast('Copied') } catch (e) { let t = box.querySelector('.fgcode'); if (!t) { t = document.createElement('textarea'); t.className = 'fgcode'; t.rows = 6; t.readOnly = true; box.appendChild(t) } t.value = text; t.select(); toast('Select the text and copy it') } }
  let mineEl = null, inboxEl = null;
  function paint() {
    if (!mineEl || !mineEl.isConnected) return;
    const L = all().slice().reverse();
    mineEl.innerHTML = `<h2 class="sec">Your flags <small>${L.length || 'None yet'}</small></h2>${L.length ? `<div class="fgl">${L.map((f, i) => card(f, `<button type="button" class="fgbt" data-rm="${i}">Remove</button>`, isSent(f) ? 'Sent' : 'Saved, not sent yet')).join('')}</div><div class="fgh"><button type="button" class="fgbt" data-cp>Copy list</button></div>` : '<p class="note">Tap ⚑ anywhere on the site when something is wrong.</p>'}`;
    mineEl.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to remove'; return } remove(L[+b.dataset.rm].id); paint() });
    const c = mineEl.querySelector('[data-cp]'); if (c) c.onclick = () => copy('Protocol Quest flags\n\n' + L.map(line).join('\n\n'), mineEl);
  }
  /* the site's complete Firestore rules, with this account as the owner */
  const rules = uid => `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // The old 6-digit-code sign-ins are shut out for good.
    function real() {
      return request.auth != null
        && !request.auth.token.get('email', '').matches('.*@pq-codes[.]example[.]com');
    }
    // Whose progress this sign-in opens. A username + code sign-in has a made-up address, and claims says who it belongs to.
    function claim() { return /databases/$(database)/documents/claims/$(request.auth.uid); }
    function me() {
      return request.auth.token.get('email', '').matches('.*@pq-users[.]example[.]com') && exists(claim())
        ? get(claim()).data.main : request.auth.uid;
    }
    function signedIn() {
      return real() && me() != 'closed';
    }
    // Only the owner's own email or Google sign-in. A 6-digit code never counts, so guessing it opens nothing here.
    function owner() {
      return real() && request.auth.uid == '${uid}';
    }

    // Each person's progress: only they can see it or change it.
    match /users/{id} {
      allow read, write: if signedIn() && me() == id;
    }

    // Leaderboard: everyone signed in can look, you can only change your own row.
    match /board/{id} {
      allow read: if signedIn();
      allow delete: if signedIn() && me() == id;
      allow create, update: if signedIn() && me() == id
        && request.resource.data.keys().hasOnly(['name','crew','crewKey','xp','level','streak','updatedAt','agency'])
        && request.resource.data.name.size() <= 30
        && request.resource.data.crew.size() <= 60;
    }

    // Usernames: one owner each inside an agency. The sign-in page has to look one up before anyone is signed in,
    // so a single name can be read by anyone. Only the owner can list them.
    match /usernames/{id} {
      function shape() {
        let d = request.resource.data;
        return d.keys().hasOnly(['uid','agency','name','v','door'])
          && d.name.matches('[a-z0-9._]{3,20}')
          && id == d.agency + '_' + d.name;
      }
      allow get: if true;
      allow list: if owner();
      allow create: if signedIn() && request.resource.data.uid == me() && shape();
      allow update: if (owner() || (signedIn() && resource.data.uid == me()))
        && request.resource.data.uid == resource.data.uid && shape();
      allow delete: if signedIn() && resource.data.uid == me();
    }

    // Which progress a username + code sign-in opens. A sign-in can only point at an account whose username names it.
    match /claims/{id} {
      allow get: if real() && (request.auth.uid == id || owner() || resource == null || resource.data.main == me());
      allow create: if (owner() && request.resource.data.main == 'closed')
        || (real() && request.auth.uid == id
          && (request.resource.data.main == 'closed'
            || (get(/databases/$(database)/documents/usernames/$(request.resource.data.u)).data.door == id
              && get(/databases/$(database)/documents/usernames/$(request.resource.data.u)).data.uid == request.resource.data.main)));
      allow update: if request.resource.data.main == 'closed'
        && (owner() || (signedIn() && resource.data.main == me()));
      allow delete: if signedIn() && resource != null && resource.data.main == request.auth.uid;
    }

    // Tickets: anyone signed in can send their own, only the owner can read them.
    match /flags/{ticket} {
      function good() {
        return request.resource.data.from == me()
          && request.resource.data.keys().hasOnly(['from','name','crew','kind','where','title','what','note','detail','at'])
          && request.resource.data.title.size() <= 400
          && request.resource.data.what.size() <= 400
          && request.resource.data.note.size() <= 500
          && request.resource.data.detail.size() <= 1500;
      }
      allow read: if owner();
      allow create: if signedIn() && good();
      allow update: if signedIn() && resource.data.from == me() && good();
      allow delete: if owner() || (signedIn() && resource.data.from == me());
    }
  }
}`;
  /* owner only: look up a username, or give someone a one-time code */
  function freshCode() { let c; do { c = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0') } while (/^(\d)\1+$|^(\d\d)\2+$|^(\d{3})\3$/.test(c) || '01234567890'.includes(c) || '09876543210'.includes(c)); return c }
  async function people(el) {
    let L; try { L = await window.PQCloud.people.list() } catch (e) { el.innerHTML = '<p class="note">Can\'t load people. Publish the newest rules below, then try again.</p>'; return }
    el.innerHTML = '<p>Someone forgot their username? It\'s listed here. Forgot their code? Tap New code and send them what it shows. They\'ll choose their own when they sign in, and their old code stops working on new devices.</p><div class="fgl">' + L.map((p, i) => `<div class="fgc"><small>${esc(p.crew)}</small><b>${esc(p.who || p.name)}</b><p>Username: ${esc(p.name)}</p><div class="fgx"><small data-out="${i}"></small><button type="button" class="fgbt" data-nc="${i}">New code</button></div></div>`).join('') + '</div>';
    el.querySelectorAll('[data-nc]').forEach(b => b.onclick = async () => {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again for a new code'; return }
      b.disabled = true; const p = L[+b.dataset.nc], out = el.querySelector(`[data-out="${b.dataset.nc}"]`), code = freshCode();
      try { await window.PQCloud.people.reset(p.id, code); out.innerHTML = `New code for ${esc(p.name)}: <b style="font-size:20px">${code}</b>`; b.remove() } catch (e) { b.disabled = false; toast("Couldn't change it. Try again.") }
    });
  }
  let filt = 'all';
  const AREA = { street: 'Streets', crew: 'Streets', drug: 'Drugs', drugq: 'Drugs', rapid: 'Drugs', rx: 'Drugs', formulary: 'Drugs', rhythm: 'Rhythms', call: 'Calls', dest: 'Destinations', chart: 'Destinations', order: 'Page and order games', page: 'Page and order games', blank: 'Page and order games', site: 'Site' };
  const area = f => AREA[f.kind] || 'Protocols';
  async function inbox(el, full) {
    inboxEl = el; el.dataset.full = full ? 1 : '';
    const a = api();
    if (!a || !a.ready()) { el.innerHTML = full ? '<p class="note">Sign in on the Profile tab to open the inbox.</p>' : ''; return }
    if (full && !el.innerHTML) el.innerHTML = '<p class="note">Loading tickets…</p>';
    let T;
    try { T = await a.list() } catch (e) {
      if (!el.isConnected) return;
      const no = e && e.code === 'permission-denied';
      if (!full) { el.innerHTML = ''; return }
      if (no && window.PQCloud.byDoor) {
        el.innerHTML = '<p>The inbox and people list only open with the owner\'s email or Google sign-in. A username and 6-digit code can\'t open them, on purpose.</p><div class="fgh"><button type="button" class="fgbt" data-old>I\'m the owner</button></div>';
        el.querySelector('[data-old]').onclick = () => window.PQLock.oldWay(); return;
      }
      el.innerHTML = no ? `<p>The inbox isn't open to this account. If you own the site, turn it on once:</p><ol><li>Open your Firebase project, then Firestore Database, then Rules.</li><li>Copy what's there into a note as a backup. Then select all of it and paste this over the top.</li><li>Tap Publish, then come back here and tap Check again.</li></ol><textarea class="fgcode" rows="12" readonly aria-label="Rules to paste">${esc(rules(a.uid()))}</textarea><div class="fgh"><button type="button" class="fgbt y" data-cp>Copy rules</button><button type="button" class="fgbt" data-re>Check again</button></div>` : `<p class="note">Can't load tickets right now.</p><div class="fgh"><button type="button" class="fgbt" data-re>Try again</button></div>`;
      const c = el.querySelector('[data-cp]'); if (c) c.onclick = () => copy(rules(a.uid()), el);
      el.querySelector('[data-re]').onclick = () => { sync(); inbox(el, full) }; return;
    }
    if (!el.isConnected) return;
    if (!full) { el.innerHTML = `<h2 class="sec">Ticket inbox</h2><a class="fgbt y" href="#inbox" style="display:block;text-align:center;text-decoration:none">${T.length ? T.length + ' open ticket' + (T.length > 1 ? 's' : '') : 'No open tickets'}</a>`; return }
    const draw = () => {
      const areas = [...new Set(T.map(area))].sort(); if (filt !== 'all' && !areas.includes(filt)) filt = 'all';
      const L = T.filter(f => filt === 'all' || area(f) === filt);
      el.innerHTML = `<div class="chipsrow">${['all', ...areas].map(x => `<button type="button" class="fchip" data-ar="${esc(x)}" aria-pressed="${filt === x}">${x === 'all' ? 'All' : esc(x)} (${x === 'all' ? T.length : T.filter(f => area(f) === x).length})</button>`).join('')}</div>
        <div class="fgh"><button type="button" class="fgbt y" data-cp ${L.length ? '' : 'disabled'}>Copy ${L.length} for Claude</button><button type="button" class="fgbt" data-re>Refresh</button></div>
        <div class="fgl">${L.map((f, i) => card(f, `<button type="button" class="fgbt" data-dn="${i}">Done</button>`, esc([f.name, f.crew, new Date(f.at).toLocaleDateString()].filter(Boolean).join(' · ')))).join('') || '<p class="note">No open tickets.</p>'}</div>
        <details data-people style="margin-top:26px"><summary style="cursor:pointer;min-height:44px;font-weight:700">People and forgotten codes</summary><div class="fgpp"><p class="note">Loading…</p></div></details>
        <details data-rules style="margin-top:26px"><summary style="cursor:pointer;min-height:44px;font-weight:700">Firebase security rules</summary><p>These are the site's complete rules with your account as the owner. In Firebase, open Firestore, then Rules. Copy what's there into a note as a backup, then select all of it, paste this over the top and tap Publish.</p><textarea class="fgcode" rows="12" readonly aria-label="Complete Firebase rules">${esc(rules(a.uid()))}</textarea><div class="fgh"><button type="button" class="fgbt y" data-rl>Copy rules</button></div></details>`;
      el.querySelector('[data-rl]').onclick = () => copy(rules(a.uid()), el.querySelector('[data-rules]'));
      el.querySelector('[data-people]').ontoggle = e => { if (e.target.open) people(e.target.querySelector('.fgpp')) };
      el.querySelectorAll('[data-ar]').forEach(b => b.onclick = () => { filt = b.dataset.ar; draw() });
      el.querySelector('[data-re]').onclick = () => inbox(el, true);
      el.querySelector('[data-cp]').onclick = () => copy('Protocol Quest tickets\n\n' + L.map(f => line(f) + '\n  From: ' + f.name).join('\n\n'), el);
      el.querySelectorAll('[data-dn]').forEach(b => b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to clear'; return } b.disabled = true; const f = L[+b.dataset.dn]; try { await a.remove(f.doc); T = T.filter(x => x !== f); draw() } catch (e) { b.disabled = false; toast("Couldn't clear it. Try again.") } });
    };
    draw();
  }

  window.PQFlag = { open, button, roundButton, footer, find, sync, withdraw, mountMine(el) { mineEl = el; paint() }, inbox };
  const hook = () => { if (!api()) return; if (window.PQCloud.onChange) { let last = null; window.PQCloud.onChange(() => { const u = api().ready() ? api().uid() : null; if (u === last) return; last = u; sync(); if (inboxEl && inboxEl.isConnected) inbox(inboxEl, !!inboxEl.dataset.full) }) } sync() };
  if (api()) hook(); else window.addEventListener('pqcloud', hook, { once: true });
})();
