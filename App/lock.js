/* Protocol Quest code screen + accounts on this device.
   - Every time the site opens it asks: "Type your code to get into Protocol Quest".
     The code decides whose account opens ("Welcome back, Tristan"), so several people can
     share one computer or iPad and nobody lands in someone else's account.
   - New here (no code yet) → Create an account → choose a 6-digit code.
   - Locks again after 15 minutes away.
   Sign-in itself (email/password or Google) and syncing live in cloud.js (Firebase). */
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
    '#pqGate .err{margin-top:12px;background:#41202a;color:#ffd0d6;border-radius:12px;padding:10px 12px;font-weight:700;font-size:14.5px}' +
    '#pqGate .ok{margin-top:12px;background:#173d2b;color:#bff3d6;border-radius:12px;padding:10px 12px;font-weight:700;font-size:14.5px}' +
    '#pqGate .hi{font-size:28px;font-weight:900;margin-top:18px}#pqGate .hi span{color:#ffd23f}';
  var cssEl = null;
  function addCss() { if (cssEl) return; cssEl = document.createElement('style'); cssEl.textContent = css; (document.head || document.documentElement).appendChild(cssEl) }

  var el, mode, pin = '', first = '', note = null, tries = 0, lockUntil = 0, cloudOk = null, choices = null, busy = false;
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
  function codeMode(m) { return m === 'lock' || m === 'setpin' || m === 'confirm' }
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

  function render() {
    if (!mode) return hide();
    ensure();
    el.classList.toggle('top', codeMode(mode) || (mode === 'wait' && !!ui));
    if (mode === 'wait' && ui) { ui.ft.innerHTML = '<p>Checking your code…</p>'; return }   // keeps the keypad open
    var h = '', foot = '';
    if (mode === 'lock') {
      h = logo + '<h2>Type your code to get into Protocol Quest</h2><p>Tap the boxes and enter your 6-digit code</p>'; foot = msg() +
        (tries >= 3 ? '<button class="btn go" data-a="in">Sign in with your email and password instead</button>' : '') +
        '<button class="btn' + (tries >= 3 ? '' : ' go') + '" data-a="up">New here? Create an account</button>' +
        '<button class="lnk" data-a="forgot">Forgot your code? Sign in with your email and password</button>' +
        (cloudOk === false ? '<p style="margin-top:14px">Can\'t reach the sign-in server right now.</p><button class="lnk" data-a="guest">Continue without saving</button>' : '');
    } else if (mode === 'choose') {
      h = logo + '<h2>Which account is yours?</h2>' + choices.map(function (a) { return '<button class="btn" data-pick="' + esc(a.uid) + '">' + esc(a.name || 'Account') + '</button>' }).join('');
    } else if (mode === 'hello') {
      h = logo + '<div class="hi">Welcome back, <span>' + esc(note && note.name || '') + '</span></div>';
    } else if (mode === 'setpin' || mode === 'confirm') {
      h = logo + '<h2>' + (mode === 'setpin' ? 'Choose a 6-digit code' : 'Enter it again') + '</h2><p>' +
        (mode === 'setpin' ? 'This is how you get in every time, on any phone or computer. Keep it to yourself: anyone with your code can open your account.' : 'Type the same code to confirm it.') + '</p>'; foot = msg();
    } else if (mode === 'welcome') {
      h = logo + '<h2>Create an account to save your progress</h2><p>Your XP, streaks and study progress are saved to your account and follow you to any device. You\'ll pick a 4-digit code to get in.</p>' +
        '<button class="btn go" data-a="up">Create an account</button><button class="btn" data-a="in">I already have an account</button>' + msg() +
        (cloudOk === false ? '<p style="margin-top:14px">Can\'t reach the sign-in server right now.</p><button class="lnk" data-a="guest">Continue without saving</button>' : '');
    } else if (mode === 'up' || mode === 'in' || mode === 'reset') {
      var up = mode === 'up', rs = mode === 'reset';
      h = logo + '<h2>' + (up ? 'Create your account' : rs ? 'Reset your password' : 'Sign in') + '</h2>' +
        (up ? '<p>Your email and password are your account. We\'ll email you a link to confirm your email. Next you\'ll choose a 6-digit code, and that code is what you\'ll type to get in each time, on any device. Your email and password are only the backup.</p>' :
         rs ? '<p>We\'ll email you a link to set a new password. Then sign in here and you can choose a new code too.</p>' :
         '<p>Use the email and password for your account.</p>') +
        '<form data-f="' + mode + '">' +
        (up ? '<input name="name" placeholder="Your name (shows on the leaderboard)" maxlength="30" autocomplete="nickname" required>' +
          '<div style="display:flex;gap:10px"><select name="station" aria-label="Station"><option value="">Station…</option><option value="1">Station 1</option><option value="2">Station 2</option></select>' +
          '<select name="shift" aria-label="Shift"><option value="">Shift…</option><option value="A">A shift</option><option value="B">B shift</option><option value="C">C shift</option></select></div>' : '') +
        '<input name="email" type="email" placeholder="Email" autocomplete="email" autocapitalize="none" required value="' + esc(note && note.email || '') + '">' +
        (rs ? '' : '<input name="pw" type="password" placeholder="Password' + (up ? ' (6+ characters)' : '') + '" autocomplete="' + (up ? 'new-password' : 'current-password') + '" required>') +
        '<button class="btn go">' + (up ? 'Create account' : rs ? 'Send reset email' : 'Sign in') + '</button></form>' +
        (rs ? '' : '<button class="btn" data-a="google">' + (up ? 'Sign up with Google instead' : 'Continue with Google') + '</button>') + msg() +
        (mode === 'in' ? '<button class="lnk" data-a="reset">Forgot your password too?</button><br>' : '') +
        '<button class="lnk" data-a="back">Back</button>';
    } else if (mode === 'after') {
      h = logo + '<h2>You\'re signed in' + (note && note.name ? ', ' + esc(note.name) : '') + '</h2><p>Keep your 6-digit code, or choose a new one?</p>' +
        '<button class="btn go" data-a="keep">Keep my code</button><button class="btn" data-a="newcode">Choose a new code</button>';
    } else if (mode === 'wait') {
      h = logo + '<p style="margin-top:18px">Loading your account…</p>';
    }
    if (codeMode(mode)) codeScreen(h, foot);
    else { ui = null; el.innerHTML = '<div class="box">' + h + '</div>' }
    if (note && note.shake) note.shake = false;
  }
  function show(m, n) { mode = m; note = n || null; pin = ''; busy = false; render() }
  function home() { show('lock') }

  function enter(acct, code) {   // the right code was typed for this account
    tries = 0;
    var c = cloud();
    if (acct.relink && !(c && c.uid === acct.uid)) {   // code is right, but this browser lost the sign-in: sign in again with the code
      if (c && c.codeLogin && code) { show('wait'); return c.codeLogin(code).catch(function (err) { show('lock', { t: c.errorText(err) }) }) }
      A.switchTo(acct.uid);
      return show('in', { ok: 1, relink: 1, email: acct.email || '', t: 'Code accepted, but this browser lost your sign-in. Enter your password once to reconnect.' });
    }
    var switching = A.active() !== acct.uid;
    A.switchTo(acct.uid); A.markUnlocked(acct.uid);
    show('hello', { name: acct.name || 'back' });
    setTimeout(function () { if (switching) location.reload(); else hide() }, switching ? 700 : 900);
  }
  function typed(v) {
    if (!codeMode(mode) || busy) return paint();
    v = String(v).replace(/\D/g, '').slice(0, 6);
    if (mode === 'lock' && Date.now() < lockUntil) return show('lock', { t: 'Too many wrong codes. Wait ' + Math.ceil((lockUntil - Date.now()) / 1000) + ' seconds.' });
    pin = v; paint();
    if (pin.length < 6) return;
    busy = true;
    var p = pin;
    if (mode === 'lock') {
      var accts = withCode();
      Promise.all(accts.map(function (a) { return hash(p, a.salt) })).then(function (hs) {
        var m = accts.filter(function (a, i) { return hs[i] === a.h });
        if (m.length === 1) return enter(m[0], p);
        if (m.length > 1) { choices = m; return show('choose') }
        var c = cloud();
        if (c && c.codeLogin) {   // not saved on this device: ask the server which account the code opens
          show('wait');
          return c.codeLogin(p).catch(function (err) { tries++; show('lock', { t: err && err.code === 'pq/no-code' ? (tries >= 3 ? 'Still not matching. You can sign in with your email and password instead.' : 'That code doesn\'t match an account.') : c.errorText(err), shake: true }) });
        }
        tries++;
        if (tries % 5 === 0) { lockUntil = Date.now() + 30000; return show('lock', { t: 'Too many wrong codes. Wait 30 seconds, or sign in with your password.', shake: true }) }
        show('lock', { t: tries >= 3 ? 'Still not matching. You can sign in with your password instead.' : 'That code doesn\'t match an account on this device.', shake: true });
      });
    } else if (mode === 'setpin') {
      var c = cloud(), me = c && c.uid;
      var others = withCode().filter(function (a) { return a.uid !== me });
      Promise.all(others.map(function (a) { return hash(p, a.salt) })).then(function (hs) {
        if (others.some(function (a, i) { return hs[i] === a.h })) return show('setpin', { t: 'Someone on this device already uses that code. Pick a different one.', shake: true });
        first = p; show('confirm');
      });
    } else if (mode === 'confirm') {
      if (p !== first) return show('setpin', { t: 'The codes didn\'t match. Try again.', shake: true });
      var s = newSalt();
      hash(p, s).then(function (h) {
        var c = cloud(), uid = c && c.uid; if (!uid) return home();
        var pinRec = { h: h, salt: s, c6: 1 };
        show('wait');
        var done = function () {
          var acct = A.upsert({ uid: uid, h: h, salt: s, c6: 1, name: c.displayName() });
          A.markUnlocked(uid); show('hello', { name: acct.name || '' }); setTimeout(hide, 900);
        };
        c.setCode(p, pinRec).then(done, function (err) {
          if (err && err.code === 'pq/code-taken') return show('setpin', { t: c.errorText(err), shake: true });
          c.savePin(pinRec).catch(function () {}); done();   // server not ready: the code still works on this device
        });
      });
    }
  }

  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target)) return;
    var pk = e.target.closest('[data-pick]'); if (pk) return enter(A.find(pk.getAttribute('data-pick')));
    var a = e.target.closest('[data-a]'); if (!a) return;
    var act = a.getAttribute('data-a'), c = cloud();
    if (act === 'up' || act === 'in' || act === 'reset') return show(act);
    if (act === 'back') return home();
    if (act === 'keep') { var c0 = cloud(); if (c0 && c0.uid) A.markUnlocked(c0.uid); return hide() }
    if (act === 'newcode') return show('setpin');
    if (act === 'guest') { A.markUnlocked('guest'); return hide() }
    if (act === 'forgot') return show('in', { ok: 1, t: 'Sign in with your email and password (or Google), then you\'ll choose a new code.', forgot: 1 });
    if (act === 'google') {
      if (!c) return show(mode, { t: 'Still connecting. Try again in a second.' });
      c.login('google').catch(function (err) { show(mode, { t: c.errorText(err) }) });
    }
  });
  document.addEventListener('submit', function (e) {
    if (!el || !el.contains(e.target)) return;
    var f = e.target.closest('[data-f]'); if (!f) return; e.preventDefault();
    var c = cloud(); if (!c) return show(mode, { t: 'Still connecting. Try again in a second.' });
    var v = {}; new FormData(f).forEach(function (val, key) { v[key] = String(val).trim() });
    var m = f.getAttribute('data-f'), forgot = note && (note.relink ? 'relink' : note.forgot);
    var p = m === 'reset' ? c.resetPassword(v.email).then(function () { show('in', { ok: 1, t: 'Check your email for the reset link.' }) })
      : c.login(m === 'up' ? 'up' : 'in', v, forgot);
    show('wait');
    p.catch(function (err) { show(m, { t: c.errorText(err) }) });
  });
  document.addEventListener('keydown', function (e) {
    if (!el || !ui || !codeMode(mode) || e.target === ui.input || e.ctrlKey || e.metaKey || e.altKey) return;   // typing works even before the box is clicked
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); ui.input.focus(); typed(pin + e.key) } else if (e.key === 'Backspace') { e.preventDefault(); ui.input.focus(); typed(pin.slice(0, -1)) }
  });
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
    if (hiddenAt && Date.now() - hiddenAt > AWAY && withCode().length && A.unlocked() !== 'guest') { del(UNL, SS); if (!mode) show('lock') }
  });

  /* called by cloud.js once it knows who is signed in on this device */
  window.PQLock = {
    onAuth: function (u, remotePin, fresh) {
      if (!u) { if (A.unlocked() !== 'guest' && !(mode === 'up' || mode === 'in' || mode === 'reset')) home(); return }
      var acct = A.upsert({ uid: u.uid, name: u.name || (A.find(u.uid) || {}).name || '' });
      if (remotePin && remotePin.h && remotePin.c6 && !acct.c6) acct = A.upsert({ uid: u.uid, h: remotePin.h, salt: remotePin.salt, c6: 1 });
      if (!acct.h || !acct.c6 || fresh === 'forgot') return show('setpin');
      if (fresh === 'in') { A.markUnlocked(u.uid); return show('after', { name: acct.name }) }
      if (fresh) { A.markUnlocked(u.uid); show('hello', { name: acct.name }); return setTimeout(hide, 900) }
      if (A.unlocked() === u.uid) hide(); else if (mode !== 'lock' && mode !== 'hello') home();
    },
    cloudFailed: function () { cloudOk = false; if (mode === 'welcome' || mode === 'wait' || mode === 'lock') home() },
    changeCode: function () { show('setpin') }
  };

  function needGate() { var u = A.unlocked(); if (u === 'guest') return false; return !(u && u === A.active()) }
  function start() {
    if (!needGate()) return;
    if (rget(SS, 'pq.fresh')) show('wait');
    else if (withCode().length) show('lock');
    else if (A.active()) show('wait');
    else show('lock');
    setTimeout(function () { if (!window.PQCloud) { cloudOk = false; if (mode === 'wait' || mode === 'welcome' || mode === 'lock') home() } }, 8000);
  }
  if (needGate()) { addCss(); document.documentElement.classList.add('pqgate') }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
