/* Protocol Quest cloud save — Firebase (project: protocol-quest)
   Each person's progress lives in users/{uid}; only they can read or write it.
   The crew leaderboard lives in board/{uid}: name, crew, level, XP, streak only.
   Works by syncing the app's own localStorage keys, so every page (Protocols,
   Streets, page games) keeps working offline exactly as before. */
import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, initializeAuth, browserLocalPersistence, indexedDBLocalPersistence, browserPopupRedirectResolver, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, sendPasswordResetEmail, deleteUser, sendEmailVerification, signOut, GoogleAuthProvider, signInWithPopup }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyACXxwlE1pJeTP_1ZRnBz4V-Mj6YMjC6Jk",
  authDomain: "protocol-quest.firebaseapp.com",
  projectId: "protocol-quest",
  storageBucket: "protocol-quest.firebasestorage.app",
  messagingSenderId: "116793203456",
  appId: "1:116793203456:web:f07398ac8ff7d3a2c571e5"
};
/* Each account on this device gets its own Firebase app instance, so several people can stay
   signed in on one shared device; the 6-digit code (lock.js) picks whose account is open. */
const ACC = window.PQAcct;
const appFor = name => { try { return getApp(name) } catch (e) { return initializeApp(firebaseConfig, name) } };
const activeAcct = ACC && ACC.active() ? ACC.find(ACC.active()) : null;
let app = appFor(activeAcct && activeAcct.app ? activeAcct.app : '[DEFAULT]');
/* keep the sign-in in this browser's saved storage so it survives closing the browser */
const authFor = a => { try { return initializeAuth(a, { persistence: [browserLocalPersistence, indexedDBLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver }) } catch (e) { return getAuth(a) } };
let auth = authFor(app);
let db = getFirestore(app);

/* localStorage keys that make up one person's progress */
const KEYS = ['pq.state', 'fbq_v1', 'pg.best', 'hz.state', 'pq.age', 'pq.mute', 'pq.profile', 'fbs_crew_name', 'pq.flags', 'pq.flagsent', 'pq.seenup'];
const META = 'pq.cloud';
const ls = window.localStorage;
const rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
const getMeta = () => { try { return JSON.parse(rawGet(META) || '{}') } catch (e) { return {} } };
function rawGet(k) { try { return ls.getItem(k) } catch (e) { return null } }
const putMeta = m => { try { rawSet.call(ls, META, JSON.stringify(m)) } catch (e) {} };

let user = null, mainUid = null, status = 'local', timer = null, busy = false, pending = false, applying = false;
const listeners = new Set();
const UID = () => mainUid || (user && user.uid);   // the account's real id, also when signed in with a code
/* ---------- old code sign-ins ----------
   A 6-digit code used to be a sign-in of its own (a hidden email made from the code, with claims/{codeId} naming
   the account it opened), which let anyone guess codes from anywhere. Codes now only unlock a device (lock.js).
   What's left here moves those devices over: they keep working until the person signs in properly, and the first
   proper sign-in deletes the old claim so the old way in stops working. Never bring codeLogin back. */
const CODE_DOMAIN = '@pq-codes.example.com';
const viaCode = u => !!(u && u.email && u.email.endsWith(CODE_DOMAIN));
async function mainOf(u, d) { if (!viaCode(u)) return u.uid; const s = await getDoc(doc(d, 'claims', u.uid)); return s.exists() ? s.data().main : null }
const emit = () => listeners.forEach(f => { try { f() } catch (e) {} });

/* notice every progress write made by any page */
Storage.prototype.setItem = function (k, v) {
  rawSet.call(this, k, v);
  if (this === ls && !applying && KEYS.includes(k)) { const m = getMeta(); m.t = Date.now(); putMeta(m); schedule() }
};
function schedule(ms = 2500) { if (!user) return; pending = true; clearTimeout(timer); timer = setTimeout(push, ms) }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pending) push() });

function snapshotLocal() { const d = {}; KEYS.forEach(k => { const v = rawGet(k); if (v != null) d[k] = v }); return d }
function hasLocal() { return KEYS.some(k => k !== 'pq.age' && k !== 'pq.mute' && rawGet(k) != null) }
function clearLocal() { applying = true; KEYS.forEach(k => { try { rawRemove.call(ls, k) } catch (e) {} }); applying = false }
function applyRemote(data) {
  applying = true;
  KEYS.forEach(k => { try { if (data[k] != null) rawSet.call(ls, k, data[k]); else rawRemove.call(ls, k) } catch (e) {} });
  applying = false;
}
function reloadOnce() {
  try { if (sessionStorage.getItem('pq.cloud.reload')) return; sessionStorage.setItem('pq.cloud.reload', '1') } catch (e) {}
  location.reload();
}

const PQ_RANKS = ['Probie','EMT','EMT-B Pro','AEMT','Paramedic','Senior Medic','FTO','Lieutenant','Captain','Battalion Chief','Deputy Chief','Medical Director'];
const levelOf = xp => { let n = 0; while (xp >= 50 * (n + 1) * (n + 2)) n++; return n + 1 };
const dayStr = off => { const d = new Date(); d.setDate(d.getDate() + off); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
function profile() { try { return JSON.parse(rawGet('pq.profile') || '{}') } catch (e) { return {} } }
/* crews are station + shift, picked from a list so everyone on the same shift lands on the same board */
const STATIONS = ['1', '2'], SHIFTS = ['A', 'B', 'C'];
const crewOf = p => p.station && p.shift ? { crew: 'Station ' + p.station + ' · ' + p.shift + ' shift', key: 's' + p.station + '-' + p.shift.toLowerCase() } : { crew: '', key: '' };

async function push() {
  if (!user || busy) return;
  busy = true; pending = false;
  try {
    const now = Date.now();
    await setDoc(doc(db, 'users', UID()), { data: snapshotLocal(), updatedAt: now }, { merge: true });
    const m = getMeta(); m.uid = UID(); m.synced = now; if (!m.t || m.t > now) m.t = now; putMeta(m);
    await pushBoard();
    status = 'synced';
  } catch (e) { status = 'error'; pending = true; clearTimeout(timer); timer = setTimeout(push, 15000) }
  busy = false; emit();
  if (pending && status !== 'error') schedule();
}
async function pushBoard() {
  let s = {}; try { s = JSON.parse(rawGet('pq.state') || '{}') } catch (e) {}
  const p = profile(); const xp = Math.round(s.xp || 0);
  const live = s.last === dayStr(0) || s.last === dayStr(-1);
  await setDoc(doc(db, 'board', UID()), {
    name: String(p.name || user.displayName || 'Medic').slice(0, 30),
    crew: crewOf(p).crew, crewKey: crewOf(p).key,
    xp, level: levelOf(xp), streak: live ? (s.streak || 0) : 0, updatedAt: Date.now()
  });
}

let fresh = null;   // 'in' | 'up' | 'forgot' when the person just signed in on the code screen
try { fresh = sessionStorage.getItem('pq.fresh'); sessionStorage.removeItem('pq.fresh') } catch (e) {}
async function onSignedIn(au) {
  const u = { uid: UID(), displayName: au.displayName, email: viaCode(au) ? '' : au.email };
  if (ACC) ACC.upsert(Object.assign({ uid: u.uid, relink: 0, upgrade: viaCode(au) ? 1 : 0 }, u.email ? { email: u.email } : {}));
  const m = getMeta();
  if (m.uid && m.uid !== u.uid) { clearLocal(); m.t = 0 }   // safety: never mix two people's progress
  status = 'syncing'; emit();
  try {
    const snap = await getDoc(doc(db, 'users', u.uid));
    if (snap.exists()) {
      const r = snap.data();
      const localNewer = m.uid === u.uid && (m.t || 0) > (r.updatedAt || 0);
      lockAuth(u, r.pin || null, await namesFor(au, r));
      if (!viaCode(au)) tidy(r);
      if (localNewer) { m.uid = u.uid; putMeta(m); await push(); return }
      const changed = JSON.stringify(snapshotLocal()) !== JSON.stringify(r.data || {});
      applyRemote(r.data || {});
      putMeta({ uid: u.uid, t: r.updatedAt || 0, synced: r.updatedAt || 0 });
      status = 'synced'; emit();
      if (changed) reloadOnce();   // at most one reload: the guard is cleared only on a load that needed none
      else try { sessionStorage.removeItem('pq.cloud.reload') } catch (e) {}
    } else {
      m.uid = u.uid; putMeta(m);                       // first sign-in: keep what's on this device
      if (!profile().name && u.displayName) setProfile({ name: u.displayName });
      lockAuth(u, null, await namesFor(au, {}));
      await push(); tidy({});
    }
  } catch (e) { status = 'error'; m.uid = u.uid; putMeta(m); emit(); lockAuth(u, undefined) }
}

/* record the agency, and close the old code-only way into this account */
async function tidy(r) {
  try { if (r.codeAcct) { await deleteDoc(doc(db, 'claims', r.codeAcct)); await setDoc(doc(db, 'users', UID()), { codeAcct: null }, { merge: true }) } } catch (e) {}
  try {
    if (!r.agency) await setDoc(doc(db, 'users', UID()), { agency: ACC ? ACC.agency(UID()) : 'CFD54' }, { merge: true });
  } catch (e) {}   // tried again next time
}

function nameOf(u) { return profile().name || (u && u.displayName) || '' }
/* usernames: usernames/{AGENCY_name} holds the owner's uid, so two people in one agency can't share one */
async function claimName(name) {
  const agency = ACC ? ACC.agency(UID()) : 'CFD54', ref = doc(db, 'usernames', agency + '_' + name);
  const s = await getDoc(ref), taken = () => { const x = new Error('taken'); x.code = 'pq/taken'; return x };
  if (s.exists() && s.data().uid !== UID()) throw taken();
  if (!s.exists()) try { await setDoc(ref, { uid: UID(), agency, name }) } catch (e) { const n = await getDoc(ref); if (n.exists()) throw taken(); throw e }
  await setDoc(doc(db, 'users', UID()), { username: name }, { merge: true });
  if (ACC) ACC.upsert({ uid: UID(), user: name });
}
/* what the sign-in screen needs to know about this account's username. can = Firestore is ready to save one */
async function namesFor(au, r) {
  if (r.username) return { name: r.username, can: true };
  if (viaCode(au)) return { can: false };
  let want = ''; try { want = sessionStorage.getItem('pq.want') || '' } catch (e) {}
  try {
    if (want) { try { await claimName(want); try { sessionStorage.removeItem('pq.want') } catch (e) {} return { name: want, can: true } } catch (e) { if (e.code !== 'pq/taken') throw e } }
    else await getDoc(doc(db, 'usernames', 'CFD54_' + UID()));
    return { can: true };
  } catch (e) { return { can: false } }   // rules not published yet, or offline: ask another time
}
function lockAuth(u, pin, names) {
  const L = window.PQLock; if (!L) return;
  if (!u) return L.onAuth(null);
  L.onAuth({ uid: u.uid, name: nameOf(u) }, pin, fresh, names);
  fresh = null;
}
onAuthStateChanged(auth, async u => {
  const was = user;
  if (u) {
    let main = null; try { main = await mainOf(u, db) } catch (e) { main = viaCode(u) ? (activeAcct && activeAcct.uid) : u.uid }
    if (!main) { await signOut(auth).catch(() => {}); return }   // old code sign-in that has been closed: below, this device keeps its progress and asks for the password
    user = u; mainUid = main;
    if (ACC) { ACC.upsert({ uid: main, app: app.name }); if (!ACC.active()) ACC.setActive(main) }
    onSignedIn(u); emit(); return
  }
  user = null; mainUid = null;
  {
    status = 'local';
    let meant = false; try { meant = !!sessionStorage.getItem('pq.signout'); sessionStorage.removeItem('pq.signout') } catch (e) {}
    const me = ACC && ACC.active() && activeAcct ? ACC.find(ACC.active()) : null;
    if (me && (meant || !me.h)) { ACC.remove(me.uid); ACC.setActive(null); clearLocal(); putMeta({}) }   // they tapped Sign out
    else if (me) ACC.upsert({ uid: me.uid, relink: 1 });   // the sign-in was lost: keep their code and progress, ask for the password once after the code
    if (was) { try { sessionStorage.removeItem('pq.unlocked') } catch (e) {} location.reload(); return }
    lockAuth(null);
  }
  emit();
});
/* sign in or create an account from the code screen, in a fresh app slot so other people on this
   device stay signed in */
async function login(kind, v, forgot) {
  let cred;
  const slot = 'pq-' + Math.random().toString(36).slice(2, 10);
  const ap = appFor(slot), a2 = authFor(ap);
  if (kind === 'google') cred = await signInWithPopup(a2, new GoogleAuthProvider());
  else if (kind === 'up') {
    cred = await createUserWithEmailAndPassword(a2, v.email, v.pw);
    await updateProfile(cred.user, { displayName: v.name });
    try { await sendEmailVerification(cred.user) } catch (e) {}
  } else cred = await signInWithEmailAndPassword(a2, v.email, v.pw);
  const u = cred.user;
  if (kind !== 'up') {   // right person, wrong agency code: say so instead of opening the wrong department
    let snap = null; try { snap = await getDoc(doc(getFirestore(ap), 'users', u.uid)) } catch (e) {}
    if (snap && snap.exists() && (snap.data().agency || 'CFD54') !== v.agency) { await signOut(a2).catch(() => {}); const x = new Error('agency'); x.code = 'pq/agency'; throw x }
  }
  try { rawSet.call(ls, 'pq.agency', v.agency) } catch (e) {}
  const hadActive = ACC && ACC.active();
  if (ACC) {
    if (hadActive && hadActive !== u.uid) { ACC.stashActive(); ACC.restore(u.uid) }   // park the last person's progress
    ACC.upsert(Object.assign({ uid: u.uid, app: slot, agency: v.agency, rem: v.rem, email: u.email || '', relink: 0, upgrade: 0, needpw: 0, bad: 0, until: 0 }, v.name || u.displayName ? { name: v.name || u.displayName } : {}));
    ACC.setActive(u.uid);
  }
  if (kind === 'up' && v && v.name) rawSet.call(ls, 'pq.profile', JSON.stringify(Object.assign(profile(), { name: v.name }, v.station ? { station: v.station } : {}, v.shift ? { shift: v.shift } : {})));
  try { sessionStorage.setItem('pq.fresh', forgot === 'relink' || forgot === 'fuser' ? forgot : forgot ? 'forgot' : kind) } catch (e) {}
  location.reload();
}

function setProfile(p) { const cur = profile(); rawSet.call(ls, 'pq.profile', JSON.stringify(Object.assign(cur, p))); const m = getMeta(); m.t = Date.now(); putMeta(m); schedule(300) }

const ERR = {
  'pq/agency': 'That account isn\'t with this agency. Check your agency code.',
  'auth/invalid-email': 'That email address doesn\'t look right.',
  'auth/invalid-credential': 'Wrong email or account password.',
  'auth/wrong-password': 'Wrong email or account password.',
  'auth/user-not-found': 'Wrong email or account password.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters for the password.',
  'auth/too-many-requests': 'Too many tries. Wait a minute and try again.',
  'auth/network-request-failed': 'No connection. Try again when you have signal.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, or use your email and password.',
  'auth/cancelled-popup-request': 'Google sign-in was closed before it finished.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before it finished.',
  'auth/unauthorized-domain': 'This website isn\'t on the allowed list in Firebase yet (Authentication → Settings → Authorized domains).',
  'auth/operation-not-allowed': 'This sign-in method isn\'t turned on in Firebase yet.'
};
const msg = e => ERR[e && e.code] || ('Something went wrong' + (e && e.code ? ' (' + e.code + ')' : '') + '.');

/* ---------- UI: account card + leaderboard ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const css = `
.pqa{background:var(--panel,#1a2050);border:1px solid var(--line,#2e3778);border-radius:20px;padding:18px;margin-top:16px}
.pqa h3{margin:0 0 4px;font-size:19px;font-weight:900}.pqa p{margin:4px 0;color:var(--mute,#a6addb);font-weight:700;font-size:14.5px}
.pqa .f{display:grid;gap:10px;margin-top:12px}
.pqa select{padding:13px 10px;border-radius:14px;border:2px solid var(--line,#2e3778);background:var(--bg2,#141a3e);color:inherit;font:inherit;font-weight:800;font-size:16px}
.pqa input{width:100%;padding:13px 14px;border-radius:14px;border:2px solid var(--line,#2e3778);background:var(--bg2,#141a3e);color:inherit;font:inherit;font-weight:800;font-size:16px}
.pqa input:focus{outline:none;border-color:var(--c,#4da3ff)}
.pqa .r{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px}
.pqa button{font:inherit;cursor:pointer;border-radius:14px;padding:11px 16px;font-weight:900;font-size:15.5px;border:1px solid var(--line,#2e3778);background:var(--panel2,#232a63);color:inherit;min-height:46px}
.pqa button.go{background:#4da3ff;color:#0f1330;border-color:transparent}
.pqa .lnk{background:none;border:0;color:var(--xp,#7cf3ff);text-decoration:underline;padding:6px 0;min-height:0}
.pqa .err{color:#ffd0d6;background:#41202a;border-radius:12px;padding:9px 12px;font-weight:800;font-size:14.5px;margin-top:10px}
.pqa .ok{color:#bff3d6;background:#173d2b;border-radius:12px;padding:9px 12px;font-weight:800;font-size:14.5px;margin-top:10px}
.pqa .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;vertical-align:1px}
.pqb{margin-top:12px;display:grid;gap:6px}
.pqb .row{display:grid;grid-template-columns:2.2em 1fr auto;gap:10px;align-items:center;background:var(--bg2,#141a3e);border-radius:12px;padding:9px 12px;font-weight:800}
.pqb .row.me{outline:2px solid #ffd23f}
.pqb .row small{display:block;color:var(--mute,#a6addb);font-weight:700;font-size:12.5px}
.pqb .rk{color:#ffd23f;font-weight:900;text-align:center}
.pqt{display:flex;gap:8px;margin-top:12px}.pqt button{padding:8px 14px;min-height:0;border-radius:99px;font-size:14.5px}.pqt button.on{background:#4da3ff;color:#0f1330;border-color:transparent}`;
function addCss() { if (document.getElementById('pqa-css')) return; const s = document.createElement('style'); s.id = 'pqa-css'; s.textContent = css; document.head.appendChild(s) }

let boardTab = 'crew', note = null;
function accountHTML() {
  if (!user) {
    return `<div class="pqa"><h3>Save your progress</h3><p>Your progress follows you to any device and stays private to you.</p>
    <div class="r"><button class="go" data-pqa-sign="in">Sign in</button><button data-pqa-sign="up">Create account</button></div></div>`;
  }
  const p = profile();
  const st = { synced: ['#3ddc84', 'Synced'], syncing: ['#ffd23f', 'Syncing…'], error: ['#ff5a6a', 'Saved on this device — will sync when back online'], local: ['#a6addb', 'Saved on this device'] }[status] || ['#a6addb', ''];
  return `<div class="pqa"><h3>${esc(p.name || user.displayName || 'Your account')}</h3>
   <p><span class="dot" style="background:${st[0]}"></span>${st[1]} · ${ACC && (ACC.find(UID()) || {}).user ? esc(ACC.find(UID()).user) + ' · ' : ''}${viaCode(user) ? 'Signed in with your code' : esc(user.email || '')}</p>
   <form class="f" data-pqa="prof"><input name="name" placeholder="Display name" maxlength="30" value="${esc(p.name || user.displayName || '')}"><div class="r" style="margin-top:0"><select name="station" style="flex:1">${['<option value="">Station…</option>', ...STATIONS.map(x => `<option value="${x}" ${p.station === x ? 'selected' : ''}>Station ${x}</option>`)].join('')}</select>
   <select name="shift" style="flex:1">${['<option value="">Shift…</option>', ...SHIFTS.map(x => `<option value="${x}" ${p.shift === x ? 'selected' : ''}>${x} shift</option>`)].join('')}</select></div>
   <div class="r"><button class="go">Save</button><button type="button" data-pqa-code>Change my 6-digit password</button></div></form>
   ${viaCode(user) || user.emailVerified || (user.providerData || []).some(x => x.providerId === 'google.com') ? '<p>✓ Email verified</p>' : '<p>Your email isn\'t verified yet. Check your inbox for the link, so you can always reset your password.</p><div class="r"><button type="button" data-pqa-verify>Send the link again</button></div>'}
   ${note ? `<div class="${note.ok ? 'ok' : 'err'}">${esc(note.t)}</div>` : ''}
   <div class="r"><button type="button" data-pqa-lock>${window.PQLock && PQLock.kept() ? 'Stop keeping me signed in' : 'Lock or switch person'}</button><button type="button" data-pqa-out>Sign out of this device</button></div>
   <p>Signing out only removes your account from this device. Your progress stays saved in your account.</p>
</div>
   <div class="pqa"><h3>Leaderboard</h3><p>Only names, station and shift, level, XP and streak are shared. Your progress details stay private.</p>
   <div class="pqt"><button data-pqa-tab="crew" class="${boardTab === 'crew' ? 'on' : ''}">My shift</button><button data-pqa-tab="station" class="${boardTab === 'station' ? 'on' : ''}">My station</button><button data-pqa-tab="all" class="${boardTab === 'all' ? 'on' : ''}">Everyone</button></div>
   <div class="pqb" id="pqBoard"><p>Loading…</p></div></div>`;
}
async function loadBoard() {
  const el = document.getElementById('pqBoard'); if (!el || !user) return;
  try {
    let rows;
    const pr = profile();
    if (boardTab === 'crew' || boardTab === 'station') {
      if (!pr.station || (boardTab === 'crew' && !pr.shift)) { el.innerHTML = '<p>Pick your station and shift above to see your board.</p>'; return }
      const q = boardTab === 'crew' ? where('crewKey', '==', crewOf(pr).key) : null;
      rows = (await getDocs(q ? query(collection(db, 'board'), q, limit(100))
        : query(collection(db, 'board'), where('crewKey', '>=', 's' + pr.station + '-'), where('crewKey', '<=', 's' + pr.station + '-~'), limit(200)))).docs;
    } else rows = (await getDocs(query(collection(db, 'board'), orderBy('xp', 'desc'), limit(50)))).docs;
    const list = rows.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => b.xp - a.xp);
    el.innerHTML = list.length ? list.map((r, i) => `<div class="row ${r.id === UID() ? 'me' : ''}"><span class="rk">${i + 1}</span><span>${esc(r.name)}<small>${esc(PQ_RANKS[Math.min(r.level - 1, PQ_RANKS.length - 1)])} · Lv ${r.level}${boardTab === 'all' && r.crew ? ' · ' + esc(r.crew) : ''}</small></span><span>${(r.xp || 0).toLocaleString()} XP<small>🔥 ${r.streak || 0}</small></span></div>`).join('') : '<p>No one here yet.</p>';
  } catch (e) { el.innerHTML = '<p>Can\'t load the leaderboard right now.</p>' }
}
let mounted = null;
function render() { if (!mounted || !document.body.contains(mounted)) return; mounted.innerHTML = accountHTML(); loadBoard() }
listeners.add(() => render());
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-pqa]'); if (!f) return; e.preventDefault();
  const v = Object.fromEntries(new FormData(f)); note = null;
  try {
    if (f.dataset.pqa === 'prof') { setProfile({ name: (v.name || '').trim(), station: v.station || '', shift: v.shift || '' }); note = { ok: 1, t: 'Saved.' } }
  } catch (err) { note = { t: msg(err) } }
  render();
});
document.addEventListener('click', async e => {
  const t = e.target;
  const sg = t.closest('[data-pqa-sign]'); if (sg) { if (window.PQLock) window.PQLock.signIn(sg.dataset.pqaSign); return }
  if (t.closest('[data-pqa-lock]')) { if (window.PQLock) window.PQLock.lockNow(); return }
  const tb = t.closest('[data-pqa-tab]'); if (tb) { boardTab = tb.dataset.pqaTab; render(); return }
  if (t.closest('[data-pqa-verify]')) { try { await sendEmailVerification(user); note = { ok: 1, t: 'Sent. Check your inbox (and spam).' } } catch (err) { note = { t: msg(err) } } render(); return }
  if (t.closest('[data-pqa-code]')) { if (window.PQLock) window.PQLock.changeCode(); return }
  if (t.closest('[data-pqa-out]')) { await push().catch(() => {}); try { sessionStorage.setItem('pq.signout', '1') } catch (e) {} await signOut(auth); return }   // onAuthStateChanged removes it from this device
});

window.PQCloud = {
  mount(el) { addCss(); mounted = el; render() },
  displayName() { return nameOf(user) },
  login, claimName,
  resetPassword: email => sendPasswordResetEmail(auth, email),
  signOut: () => { try { sessionStorage.setItem('pq.signout', '1') } catch (e) {} return signOut(auth) },
  savePin: pin => user ? setDoc(doc(db, 'users', UID()), { pin }, { merge: true }) : Promise.reject(new Error('signed out')),
  get byCode() { return viaCode(user) },
  get uid() { return UID() },
  /* tickets from the ⚑ buttons (flag.js). Anyone signed in can send; Firestore rules let only the owner read. */
  flags: {
    ready: () => !!user && !!UID(), uid: () => UID(), ticket: id => UID() + '_' + id,
    send: (id, f) => setDoc(doc(db, 'flags', UID() + '_' + id), Object.assign({}, f, { from: UID(), name: String(nameOf(user) || 'Medic').slice(0, 30), crew: crewOf(profile()).crew })),
    list: async () => (await getDocs(query(collection(db, 'flags'), orderBy('at', 'desc'), limit(300)))).docs.map(d => Object.assign({}, d.data(), { doc: d.id })),
    remove: docId => deleteDoc(doc(db, 'flags', docId))
  },
  errorText: e => msg(e),
  get user() { return user }, get status() { return status },
  onChange(f) { listeners.add(f); return () => listeners.delete(f) },
  push
};
const findMount = () => { const el = document.getElementById('pqAccount'); if (el && el !== mounted) window.PQCloud.mount(el) };
new MutationObserver(findMount).observe(document.documentElement, { childList: true, subtree: true });
findMount();
window.dispatchEvent(new Event('pqcloud'));
