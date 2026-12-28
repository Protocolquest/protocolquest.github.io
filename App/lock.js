/* Protocol Quest sign-in screen + accounts on this device.
   - First time on a device: agency code, then email + password (or Google). Firebase checks that part.
   - After that, the 6-digit code opens it. The code only unlocks an account that is already signed in on
     this device, so a guessed code is useless anywhere else. Never let a code sign in by itself.
   - Several people can share a device: tap your name, then type your code.
   - 5 wrong codes = 30 second wait. 10 wrong codes = the password is needed again.
   - Locks after 15 minutes away, unless the person chose "Keep me signed in on this device".
   Sign-in itself and syncing live in cloud.js (Firebase). */
(function () {
  var KEYS = ['pq.state', 'fbq_v1', 'pg.best', 'hz.state', 'pq.age', 'pq.mute', 'pq.profile', 'fbs_crew_name', 'pq.flags', 'pq.flagsent', 'pq.seenup', 'pq.cloud'];
  var REG = 'pq.accounts', ACT = 'pq.active', UNL = 'pq.unlocked', AWAY = 15 * 60 * 1000;
  var LS = window.localStorage, SS = window.sessionStorage;
  var rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
  function rget(s, k) { try { return s.getItem(k) } catch (e) { return null } }
  function get(k, s) { try { return JSON.parse(rget(s || LS, k) || 'null') } catch (e) { return null } }
  function put(k, v, s) { try { rawSet.call(s || LS, k, JSON.stringify(v)) } catch (e) {} }
  function del(k, s) { try { rawRemove.call(s || LS, k) } catch (e) {} }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2) }).join('') }
  /* SHA-256 (plain JS fallback for browsers or frames where crypto.subtle isn't available) */
  function sha256js(str) {
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var bytes = unescape(encodeURIComponent(str)), l = bytes.length, words = [];
    for (var i = 0; i < l; i++) words[i >> 2] |= (bytes.charCodeAt(i) & 255) << (24 - (i % 4) * 8);
    words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
    var n = ((l + 8) >> 6) * 16 + 15; words[n] = l * 8;
    for (i = 0; i <= n; i++) words[i] = words[i] | 0;
    function r(x, y) { return (x >>> y) | (x << (32 - y)) }
    for (var j = 0; j < words.length; j += 16) {
      var w = words.slice(j, j + 16), a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        if (i >= 16) { var s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0 }
        var t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + (w[i] | 0)) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [H[0] + a, H[1] + b, H[2] + c, H[3] + d, H[4] + e, H[5] + f, H[6] + g, H[7] + h].map(function (x) { return x | 0 });
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8) }).join('');
  }
  function hash(pin, salt) {
    var msg = 'pq|' + salt + '|' + pin;
    try { if (window.crypto && crypto.subtle && window.isSecureContext !== false) return crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg)).then(hex).catch(function () { return sha256js(msg) }) } catch (e) {}
    return Promise.resolve(sha256js(msg));
  }
  /* ---------- agencies ----------
     Add one here and its stations and shifts show up at sign-up. */
  var AGENCIES = { CFD54: { name: 'Crowley Fire Department', stations: ['1', '2'], shifts: ['A', 'B', 'C'] } };
  var FIRST_AGENCY = 'CFD54';   // accounts made before agency codes existed belong here
  function agencyOf(c) { return AGENCIES[String(c || '').trim().toUpperCase()] || null }
  /* ---------- code rules ----------
     Checked every time a code is typed, so a rule added later also catches older codes: the person gets a
     "Your code needs to change" screen and can't go further until they pick a new one.
     Raise RULES when a rule changes, so devices that skip the code ask for it once. */
  var RULES = 1;
  function badCode(c) { return /^(\d)\1+$/.test(c) || /^(\d\d)\1+$/.test(c) || /^(\d{3})\1$/.test(c) || '01234567890'.indexOf(c) >= 0 || '09876543210'.indexOf(c) >= 0 ? 'That code is too easy to guess.' : '' }
  function newSalt() { try { var a = new Uint8Array(12); crypto.getRandomValues(a); return hex(a.buffer) } catch (e) { return Math.random().toString(16).slice(2) + Date.now().toString(16) } }

  /* ---------- accounts on this device ---------- */
  var A = {
    KEYS: KEYS,
    list: function () { return get(REG) || [] },
    find: function (uid) { return A.list().filter(function (a) { return a.uid === uid })[0] || null },
    upsert: function (e) { var l = A.list().filter(function (a) { return a.uid !== e.uid }); var old = A.find(e.uid) || {}; for (var k in e) old[k] = e[k]; l.push(old); put(REG, l); return old },
    remove: function (uid) { put(REG, A.list().filter(function (a) { return a.uid !== uid })); del('pq.acct.' + uid) },
    active: function () { return rget(LS, ACT) },
    stashActive: function () {   // park the current person's progress so the next person starts clean
      var uid = A.active(); if (!uid) return;
      var d = {}; KEYS.forEach(function (k) { var v = rget(LS, k); if (v != null) d[k] = v });
      put('pq.acct.' + uid, d);
    },
    clearLocal: function () { KEYS.forEach(function (k) { del(k) }) },
    restore: function (uid) { A.clearLocal(); var d = get('pq.acct.' + uid) || {}; for (var k in d) try { rawSet.call(LS, k, d[k]) } catch (e) {} },
    switchTo: function (uid) { if (A.active() && A.active() !== uid) A.stashActive(); if (A.active() !== uid) { A.restore(uid); try { rawSet.call(LS, ACT, uid) } catch (e) {} } },
    setActive: function (uid) { try { if (uid) rawSet.call(LS, ACT, uid); else rawRemove.call(LS, ACT) } catch (e) {} },
    agency: function (uid) { return (A.find(uid) || {}).agency || FIRST_AGENCY },
    agencyOf: agencyOf,
    unlocked: function () { var u = get(UNL, SS); return u && u.uid },
    markUnlocked: function (uid) { put(UNL, { uid: uid, t: Date.now() }, SS) }
  };
  window.PQAcct = A;
  // older single-account setup (before this screen existed): register that account
  (function migrate() {
    var meta = get('pq.cloud') || {};
    if (meta.uid && !A.find(meta.uid)) { A.upsert({ uid: meta.uid, app: '[DEFAULT]', name: '' }); if (!A.active()) A.setActive(meta.uid) }
    var old = get('pq.lock'); if (old && old.uid) { A.upsert({ uid: old.uid, h: old.h, salt: old.salt, name: old.name || '' }); del('pq.lock') }
  })();

  /* ---------- screen ---------- */
  var css = 'html.pqgate body>*:not(#pqGate){visibility:hidden}' +
    '#pqGate{position:fixed;inset:0;z-index:9999;background:#0f1330;color:#f3f5ff;font:16px/1.4 Rubik,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px 16px;overflow:auto}' +
    '#pqGate .box{width:100%;max-width:400px;text-align:center}' +
    '#pqGate .logo{font-weight:900;font-size:30px;letter-spacing:.3px;margin-bottom:4px}#pqGate .logo span{color:#ffd23f}' +
    '#pqGate h2{margin:14px 0 4px;font-size:21px;font-weight:800}#pqGate p{margin:4px 0;color:#a6addb;font-weight:600;font-size:15px}' +
    '#pqGate.top{align-items:flex-start;padding-top:max(24px,9vh)}' +
    '#pqGate .code{position:relative;display:block;max-width:330px;margin:18px auto 6px}' +
    '#pqGate .cells{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}#pqGate .cells i{height:58px;border-radius:14px;border:2px solid #2e3778;background:#141a3e;display:grid;place-items:center}' +
    '#pqGate .cells i.on::after{content:"";width:15px;height:15px;border-radius:50%;background:#7cf3ff}' +
    '#pqGate .code input:focus+.cells i.cur{border-color:#7cf3ff;box-shadow:0 0 0 3px rgba(124,243,255,.25)}' +
    '#pqGate .code.bad .cells{animation:pqshake .35s}@keyframes pqshake{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}@media(prefers-reduced-motion:reduce){#pqGate .code.bad .cells{animation:none}}' +
    '#pqGate .btn{display:block;width:100%;margin-top:12px;padding:14px;border-radius:14px;border:1px solid #2e3778;background:#232a63;color:#f3f5ff;font:inherit;font-weight:800;font-size:16px;cursor:pointer;box-shadow:none}' +
    '#pqGate .btn.go{background:#4da3ff;color:#0f1330;border-color:transparent}' +
    '#pqGate .lnk{background:none;border:0;color:#7cf3ff;font:inherit;font-weight:700;text-decoration:underline;padding:8px;cursor:pointer;margin-top:8px;box-shadow:none}' +
    '#pqGate input{width:100%;box-sizing:border-box;margin-top:10px;padding:13px 14px;border-radius:14px;border:2px solid #2e3778;background:#141a3e;color:#f3f5ff;font:inherit;font-weight:700;font-size:16px}' +
    '#pqGate select{flex:1;margin-top:10px;padding:13px 10px;border-radius:14px;border:2px solid #2e3778;background:#141a3e;color:#f3f5ff;font:inherit;font-weight:700;font-size:16px}' +
    '#pqGate input:focus{outline:none;border-color:#4da3ff}' +
    '#pqGate .code input{position:absolute;inset:0;z-index:1;width:100%;height:100%;margin:0;padding:0;border:0;background:transparent;color:transparent;caret-color:transparent;font-size:16px;text-align:center;cursor:pointer}#pqGate .code input::selection{background:transparent}' +
    '#pqGate form label{display:block;text-align:left;font-weight:700;font-size:15px;margin-top:12px}#pqGate form label input{margin-top:5px}#pqGate .ag{min-height:21px;text-align:left;font-size:14.5px;font-weight:700;margin-top:4px;color:#a6addb}#pqGate .ag b{color:#ffd23f}' +
    '#pqGate .ck{display:flex;gap:11px;align-items:flex-start;text-align:left;max-width:330px;margin:14px auto 0;font-weight:700;cursor:pointer;padding:4px 0}#pqGate .ck input{flex:none;width:24px;height:24px;margin:0;padding:0;accent-color:#7cf3ff}#pqGate .ck small{display:block;color:#a6addb;font-weight:600;font-size:14px}' +
    '#pqGate button:focus-visible{outline:3px solid #7cf3ff;outline-offset:2px}#pqGate button:disabled{opacity:.5;cursor:default}' +
    '#pqGate .err{margin-top:12px;background:#41202a;color:#ffd0d6;border-radius:12px;padding:10px 12px;font-weight:700;font-size:14.5px}' +
    '#pqGate .ok{margin-top:12px;background:#173d2b;color:#bff3d6;border-radius:12px;padding:10px 12px;font-weight:700;font-size:14.5px}' +
    '#pqGate .hi{font-size:28px;font-weight:900;margin-top:18px}#pqGate .hi span{color:#ffd23f}';
  var cssEl = null;
  function addCss() { if (cssEl) return; cssEl = document.createElement('style'); cssEl.textContent = css; (document.head || document.documentElement).appendChild(cssEl) }

  var el, mode, pin = '', first = '', note = null, cloudOk = null, busy = false;
  var sel = null, keepOn = false, tick = 0;   // sel = whose code is being asked for
  var MUST = 'pq.must';   // this tab proved an old code that breaks a rule: it has to be replaced first
  var NEWC = 'pq.newcode';   // this tab just signed in with a password and still has to choose a code (survives the refresh after progress loads)
  function ensure() {
    if (el) return;
    addCss(); document.documentElement.classList.add('pqgate');
    el = document.createElement('div'); el.id = 'pqGate'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    (document.body || document.documentElement).appendChild(el);
  }
  function hide() { if (el) { el.remove(); el = null; ui = null } document.documentElement.classList.remove('pqgate'); mode = null }
  function cloud() { return window.PQCloud }
  var logo = '<div class="logo">Protocol <span>Quest</span></div>';
  /* One real number box under six cells. Tapping it opens the phone's own number keypad
     (inputmode numeric, plus the pattern older iPhones need). The box is never rebuilt while
     someone is typing, because removing it would close the keypad. */
  var ui = null;
  function codeMode(m) { return m === 'lock' || m === 'verify' || m === 'setpin' || m === 'confirm' }
  function codeUI() {
    if (ui && el.contains(ui.input)) return ui;
    el.innerHTML = '<div class="box"><div class="hd"></div><label class="code"><input type="text" inputmode="numeric" pattern="[0-9]*" name="pq-code" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="6-digit code"><span class="cells" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span></label><div class="ft" aria-live="polite"></div></div>';
    var q = function (s) { return el.querySelector(s) };
    ui = { hd: q('.hd'), code: q('.code'), input: q('.code input'), cells: el.querySelectorAll('.cells i'), ft: q('.ft') };
    ui.input.addEventListener('input', function () { typed(ui.input.value) });
    return ui;
  }
  function paint() {
    if (!ui) return;
    if (ui.input.value !== pin) ui.input.value = pin;
    for (var i = 0; i < 6; i++) ui.cells[i].className = (i < pin.length ? 'on' : '') + (i === Math.min(pin.length, 5) ? ' cur' : '');
  }
  function codeScreen(head, foot) {
    codeUI(); ui.hd.innerHTML = head; ui.ft.innerHTML = foot; ui.code.classList.remove('bad');
    if (note && note.shake) { void ui.code.offsetWidth; ui.code.classList.add('bad') }
    paint();
    // phones only open the keypad from a tap; computers can start typing right away
    var tapped = navigator.userActivation && navigator.userActivation.isActive, mouse = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
    if ((tapped || mouse) && document.activeElement !== ui.input) ui.input.focus({ preventScroll: true });
  }
  function msg() { return note && note.t ? '<div class="' + (note.ok ? 'ok' : 'err') + '">' + esc(note.t) + '</div>' : '' }
  function withCode() { return A.list().filter(function (a) { return a.h && a.c6 }) }

  function backLink() { return A.unlocked() ? '<button class="lnk" data-a="cancel">Cancel</button>' : withCode().length ? '<button class="lnk" data-a="back">Back</button>' : '' }
  function agencyField() {
    var v = note && note.v && note.v.agency || rget(LS, 'pq.agency') || (A.list().length ? FIRST_AGENCY : '');
    return '<label>Agency code<input name="agency" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12" enterkeyhint="next" required value="' + esc(v) + '"></label><div class="ag"></div>';
  }
  function field(k) { return esc(note && note.v && note.v[k] || '') }

  function render() {
    clearInterval(tick);
    if (!mode) return hide();
    ensure();
    el.classList.toggle('top', codeMode(mode) || mode === 'in' || mode === 'up' || (mode === 'wait' && !!ui));
    if (mode === 'wait' && ui) { ui.ft.innerHTML = '<p>One moment…</p>'; return }   // keeps the keypad open
    var h = '', foot = '', me = sel && A.find(sel);
    if (mode === 'who') {
      h = logo + '<h2>Who\'s signing in?</h2>' + withCode().map(function (a) { return '<button class="btn" data-pick="' + esc(a.uid) + '">' + esc(a.name || 'Account') + '</button>' }).join('') +
        '<button class="lnk" data-a="in">Someone else</button>' + offline();
    } else if (mode === 'lock') {
      h = logo + '<h2>Welcome back' + (me && me.name ? ', ' + esc(me.name) : '') + '</h2><p>Tap the boxes and enter your 6-digit code</p>';
      foot = msg() + '<label class="ck"><input type="checkbox" data-keep' + (keepOn ? ' checked' : '') + '><span>Keep me signed in on this device<small>Skips the code. Only for your own phone or computer.</small></span></label>' +
        '<button class="lnk" data-a="forgot">Forgot your code?</button><br><button class="lnk" data-a="' + (withCode().length > 1 ? 'back' : 'in') + '">Not you?</button>' + offline();
    } else if (mode === 'verify') {
      h = logo + '<h2>Enter your current code</h2><p>Then you\'ll choose a new one.</p>'; foot = msg() + '<button class="lnk" data-a="forgot">Forgot your code?</button><br>' + backLink();
    } else if (mode === 'hello') {
      h = logo + '<div class="hi">Welcome back, <span>' + esc(note && note.name || '') + '</span></div>';
    } else if (mode === 'setpin' || mode === 'confirm') {
      h = logo + '<h2>' + (mode === 'confirm' ? 'Enter it again' : must() ? 'Your code needs to change' : 'Choose a 6-digit code') + '</h2><p>' +
        (mode === 'confirm' ? 'Type the same code to confirm it.' : must() ? 'Codes like 123456 or 111111 are too easy to guess, and yours was picked before that rule. Choose a new one to get in. Your progress stays the same.' :
          'This is how you\'ll open Protocol Quest on this device. It only works on devices you\'ve signed in on.') + '</p>';
      foot = msg() + (A.unlocked() ? '<button class="lnk" data-a="cancel">Cancel</button>' : '');
    } else if (mode === 'up' || mode === 'in') {
      var up = mode === 'up', ag = agencyOf(note && note.v && note.v.agency || rget(LS, 'pq.agency')) || AGENCIES[FIRST_AGENCY];
      var opt = function (list, a, b) { return list.map(function (x) { return '<option value="' + x + '">' + a + x + b + '</option>' }).join('') };
      h = logo + '<h2>' + (up ? 'Create your account' : 'Sign in') + '</h2>' + (note && note.why ? '<p>' + esc(note.why) + '</p>' : '') +
        '<form data-f="' + mode + '">' + agencyField() +
        (up ? '<label>Name<input name="name" maxlength="30" autocomplete="nickname" required placeholder="Shows on the leaderboard" value="' + field('name') + '"></label>' +
          '<div style="display:flex;gap:10px"><select name="station" aria-label="Station"><option value="">Station…</option>' + opt(ag.stations, 'Station ', '') + '</select>' +
          '<select name="shift" aria-label="Shift"><option value="">Shift…</option>' + opt(ag.shifts, '', ' shift') + '</select></div>' : '') +
        '<label>Email<input name="email" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" required value="' + (field('email') || esc(note && note.email || '')) + '"></label>' +
        '<label>Password<input name="pw" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '"' + (up ? ' minlength="8" placeholder="8 characters or more"' : '') + ' enterkeyhint="go" required></label>' + msg() +
        '<button class="btn go">' + (up ? 'Create account' : 'Sign in') + '</button></form>' +
        '<button class="btn" data-a="google">' + (up ? 'Sign up with Google' : 'Sign in with Google') + '</button>' +
        (up ? '<button class="lnk" data-a="in">I already have an account</button><br>' : '<button class="btn" data-a="up">New here? Create an account</button><button class="lnk" data-a="reset">Forgot your password?</button><br>') +
        backLink() + offline();
    } else if (mode === 'reset') {
      h = logo + '<h2>Forgot your password?</h2><p>Enter the email on your account and we\'ll send you a link to choose a new one.</p><form data-f="reset"><label>Email<input name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" enterkeyhint="send" required value="' + (field('email') || esc(note && note.email || '')) + '"></label>' + msg() +
        '<button class="btn go">Email me a link</button></form><button class="lnk" data-a="in">Back to sign in</button>';
    } else if (mode === 'sent') {
      h = logo + '<h2>Check your email</h2><p>If ' + esc(note.email) + ' has an account, a link is on its way. Open it, choose a new password, then come back and sign in.</p><p>Not there? Look in your spam folder. If you signed up with Google, use the Google button instead.</p>' +
        '<button class="btn go" data-a="in">Back to sign in</button><button class="btn" data-a="resend" disabled></button><button class="lnk" data-a="reset">Use a different email</button>';
    } else if (mode === 'wait') {
      h = logo + '<p style="margin-top:18px">One moment…</p>';
    }
    if (codeMode(mode)) codeScreen(h, foot);
    else { ui = null; el.innerHTML = '<div class="box">' + h + '</div>'; showAgency() }
    if (mode === 'sent') resendTimer();
    if (note && note.shake) note.shake = false;
  }
  function offline() { return cloudOk === false ? '<p style="margin-top:14px">Can\'t reach the sign-in server right now.</p><button class="lnk" data-a="guest">Continue without saving</button>' : '' }
  function showAgency() {
    var i = el && el.querySelector('[name=agency]'), o = el && el.querySelector('.ag'); if (!i || !o) return;
    var a = agencyOf(i.value); o.innerHTML = a ? '<b>' + esc(a.name) + '</b>' : i.value.trim().length > 4 ? 'No agency uses that code.' : '';
  }
  function resendTimer() {
    var b = el.querySelector('[data-a=resend]'), n = 30;
    function s() { if (!b.isConnected) return clearInterval(tick); b.disabled = n > 0; b.textContent = n > 0 ? 'Send it again in ' + n + ' seconds' : 'Send it again'; if (n-- <= 0) clearInterval(tick) }
    s(); tick = setInterval(s, 1000);
  }
  function show(m, n) { mode = m; note = n || null; pin = ''; busy = false; render() }
  function home() {
    var l = withCode(); keepOn = false;
    if (!l.length) { sel = null; return show('in') }
    if (l.length === 1) return pick(l[0].uid);
    sel = null; show('who');
  }
  function pick(uid) {
    var a = A.find(uid); if (!a) return home(); sel = uid; keepOn = false;
    if (a.needpw) return show('in', { relink: 1, email: a.email || '', why: 'There were too many wrong codes for ' + (a.name || 'this account') + '. Sign in with your password to open it again.' });
    show('lock');
  }
  function needsCode() { return must() || (rget(SS, NEWC) && rget(SS, NEWC) === (A.active() || '')) }
  function must() { return rget(SS, MUST) && rget(SS, MUST) === (A.active() || '') }

  function enter(acct, code) {   // the right code was typed for this account
    var c = cloud(), weak = badCode(code);
    A.upsert({ uid: acct.uid, bad: 0, until: 0 });
    if (weak) try { rawSet.call(SS, MUST, acct.uid) } catch (e) {}
    if (keepOn && !weak) A.upsert({ uid: acct.uid, keep: RULES });
    if ((acct.relink || acct.upgrade) && !(c && c.uid === acct.uid && !c.byCode)) {   // this browser has no full sign-in for the account
      return show('in', { relink: 1, email: acct.email || '', why: acct.upgrade ? 'One-time step: sign in with your email and password, or Google. After this, your code only works on devices you\'ve signed in on, so nobody can guess their way into your account.' : 'Your code is right, but this browser lost your sign-in. Enter your password once to reconnect.' });
    }
    var switching = A.active() !== acct.uid;
    A.switchTo(acct.uid);
    if (weak) { if (switching) { show('wait'); return location.reload() } return show('setpin') }
    A.markUnlocked(acct.uid);
    show('hello', { name: acct.name || 'back' });
    setTimeout(function () { if (switching) location.reload(); else hide() }, switching ? 600 : 700);
  }
  function wrong(a) {
    var n = (a.bad || 0) + 1;
    if (n >= 10) { A.upsert({ uid: a.uid, bad: 0, until: 0, needpw: 1, keep: 0 }); return pick(a.uid) }
    A.upsert({ uid: a.uid, bad: n, until: n % 5 ? 0 : Date.now() + 30000 });
    show(mode, { t: n % 5 ? 'That code isn\'t right.' : 'Too many wrong codes. Wait 30 seconds.', shake: true });
  }
  function typed(v) {
    if (!codeMode(mode) || busy) return paint();
    v = String(v).replace(/\D/g, '').slice(0, 6);
    var asks = mode === 'lock' || mode === 'verify', a = asks && A.find(mode === 'verify' ? A.active() : sel);
    if (asks && !a) return home();
    if (asks && Date.now() < (a.until || 0)) return show(mode, { t: 'Too many wrong codes. Wait ' + Math.ceil((a.until - Date.now()) / 1000) + ' seconds.' });
    pin = v; paint();
    if (pin.length < 6) return;
    busy = true;
    var p = pin;
    if (asks) {
      hash(p, a.salt).then(function (h) {
        if (h !== a.h) return wrong(a);
        if (mode === 'verify') { A.upsert({ uid: a.uid, bad: 0, until: 0 }); return show('setpin') }
        enter(a, p);
      });
    } else if (mode === 'setpin') {
      var old = A.find(A.active()) || {}, weak = badCode(p);
      if (weak) return show('setpin', { t: weak + ' Pick another.', shake: true });
      hash(p, old.salt || '').then(function (h) {
        if (old.h && h === old.h) return show('setpin', { t: 'That\'s your current code. Pick a different one.', shake: true });
        first = p; show('confirm');
      });
    } else if (mode === 'confirm') {
      if (p !== first) return show('setpin', { t: 'The codes didn\'t match. Try again.', shake: true });
      var s = newSalt();
      hash(p, s).then(function (h) {
        var c = cloud(), uid = c && c.uid;
        if (!uid) return show('setpin', { t: 'Still connecting. Try again in a few seconds.' });
        first = '';
        var rec = { h: h, salt: s, c6: 1, t: Date.now() };
        var acct = A.upsert({ uid: uid, h: h, salt: s, c6: 1, pt: rec.t, bad: 0, until: 0, needpw: 0, name: c.displayName() });
        del(MUST, SS); del(NEWC, SS); A.markUnlocked(uid); c.savePin(rec).catch(function () {});
        show('hello', { name: acct.name || '' }); setTimeout(hide, 800);
      });
    }
  }

  function values() { var v = {}, f = el.querySelector('form'); if (f) new FormData(f).forEach(function (val, key) { v[key] = key === 'pw' ? String(val) : String(val).trim() }); return v }
  function carry(n) { return { relink: note && note.relink, forgot: note && note.forgot, why: note && note.why, v: n } }
  function forgotKind() { return note && (note.forgot ? 'forgot' : note.relink ? 'relink' : 0) }
  function signIn(kind, v) {
    var c = cloud(), keep = carry(v), m = mode;
    function fail(t) { keep.t = t; show(m, keep) }
    if (!agencyOf(v.agency)) return fail(v.agency ? 'No agency uses that code. Check it with your department.' : 'Enter your agency code first.');
    if (kind === 'up' && String(v.pw).length < 8) return fail('Use at least 8 characters for the password.');
    if (!c) return fail('Still connecting. Try again in a second.');
    v.agency = v.agency.toUpperCase();
    var p = c.login(kind, v, forgotKind()); show('wait');   // login first: Google's window has to open straight from the tap
    p.catch(function (err) { fail(c.errorText(err)) });
  }
  function sendReset(email) {
    var c = cloud(); if (!c) return show('reset', { email: email, t: 'Still connecting. Try again in a second.' });
    show('wait');
    c.resetPassword(email).then(function () { show('sent', { email: email }) }, function (err) {
      if (err && err.code === 'auth/user-not-found') return show('sent', { email: email });   // never say whether an email has an account
      show('reset', { email: email, t: c.errorText(err) });
    });
  }

  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target)) return;
    var pk = e.target.closest('[data-pick]'); if (pk) return pick(pk.getAttribute('data-pick'));
    var a = e.target.closest('[data-a]'); if (!a) return;
    var act = a.getAttribute('data-a'), v = values(), me = A.find(mode === 'verify' ? A.active() : sel) || {};
    if (act === 'up' || act === 'in') return show(act, { v: v, email: note && note.email });
    if (act === 'reset') return show('reset', { email: v.email || note && note.email || me.email || '' });
    if (act === 'resend') return sendReset(note.email);
    if (act === 'back') return home();
    if (act === 'cancel') return hide();
    if (act === 'guest') { A.markUnlocked('guest'); return hide() }
    if (act === 'forgot') return show('in', { forgot: 1, email: me.email || '', why: 'Sign in with your email and password, or Google. Then you\'ll choose a new code.' });
    if (act === 'google') return signIn('google', v);
  });
  document.addEventListener('input', function (e) { if (el && el.contains(e.target) && e.target.name === 'agency') showAgency() });
  document.addEventListener('change', function (e) { if (el && el.contains(e.target) && e.target.hasAttribute('data-keep')) keepOn = e.target.checked });
  document.addEventListener('submit', function (e) {
    if (!el || !el.contains(e.target)) return;
    var f = e.target.closest('[data-f]'); if (!f) return; e.preventDefault();
    var v = values(), m = f.getAttribute('data-f');
    if (m === 'reset') return sendReset(v.email);
    signIn(m, v);
  });
  document.addEventListener('keydown', function (e) {
    if (!el || !ui || !codeMode(mode) || e.target === ui.input || e.ctrlKey || e.metaKey || e.altKey) return;   // typing works even before the box is clicked
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); ui.input.focus(); typed(pin + e.key) } else if (e.key === 'Backspace') { e.preventDefault(); ui.input.focus(); typed(pin.slice(0, -1)) }
  });
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
    if (hiddenAt && Date.now() - hiddenAt > AWAY && withCode().length && A.unlocked() !== 'guest' && !kept()) { del(UNL, SS); if (!mode || mode === 'verify' || mode === 'setpin' || mode === 'confirm') home() }
  });
  function kept() { var a = A.find(A.active()); return !!(a && a.keep === RULES && a.h && !a.needpw && !a.upgrade && !a.relink) }

  /* called by cloud.js once it knows who is signed in on this device.
     remotePin: the code saved with the account, null if it has none, undefined if it couldn't be loaded.
     fresh: how they just signed in on this screen ('in', 'up', 'google', 'forgot', 'relink'), or nothing. */
  window.PQLock = {
    onAuth: function (u, remotePin, fresh) {
      if (!u) { if (A.unlocked() !== 'guest' && (!mode || mode === 'wait')) { if (kept()) return; home() } return }
      var acct = A.upsert({ uid: u.uid, name: u.name || (A.find(u.uid) || {}).name || '' });
      if (remotePin && remotePin.h && remotePin.c6 && (!acct.c6 || (remotePin.t || 0) > (acct.pt || 0)))   // first time here, or the code was changed on another device
        acct = A.upsert({ uid: u.uid, h: remotePin.h, salt: remotePin.salt, c6: 1, pt: remotePin.t || 0 });
      if (fresh) {
        if (remotePin === undefined && !acct.h) return show('in', { email: acct.email || '', t: 'Couldn\'t load your account. Check your connection and sign in again.' });
        if (fresh === 'forgot' || !acct.h || !acct.c6) try { rawSet.call(SS, NEWC, u.uid) } catch (e) {}
        if (needsCode()) return show('setpin');
        A.markUnlocked(u.uid);
        show('hello', { name: acct.name });
        return void setTimeout(hide, 800);
      }
      if (A.unlocked() === u.uid) { if (mode === 'wait') hide(); return }
      if (mode && mode !== 'wait') return;   // they're already typing something
      if (needsCode()) return show('setpin');
      // a sign-in with no code yet (sign-up was never finished): the password proves who it is, never just being on this device
      if (!acct.h || !acct.c6) return show('in', { relink: 1, email: acct.email || '', why: 'Sign in once more to finish setting up your code.' });
      home();
    },
    changeCode: function () { var a = A.find(A.active()); show(a && a.h ? 'verify' : 'setpin') },
    signIn: function (m) { show(m || 'in') },
    lockNow: function () { var u = A.active(); if (u) A.upsert({ uid: u, keep: 0 }); del(UNL, SS); home() },
    kept: kept
  };

  function needGate() { var u = A.unlocked(); if (u === 'guest') return false; if (kept()) { if (u !== A.active()) A.markUnlocked(A.active()); return false } return !(u && u === A.active()) }
  function start() {
    if (!needGate()) return;
    if (rget(SS, 'pq.fresh')) show('wait');
    else if (needsCode()) show('setpin');
    else if (withCode().length) home();
    else if (A.active()) show('wait');
    else home();
    setTimeout(function () { if (!window.PQCloud) { cloudOk = false; if (mode === 'wait') home(); else if (mode === 'lock' || mode === 'who' || mode === 'in') render() } }, 8000);
  }
  if (needGate()) { addCss(); document.documentElement.classList.add('pqgate') }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
