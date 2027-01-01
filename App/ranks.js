/* Ranks: the names, badges and level-up screen. Used by index.html, App/cloud.js (leaderboard) and Streets/.
   To change a name, edit it here and nowhere else. Order is lowest to highest.
   PER is how many levels each rank lasts. The last rank never ends: every PER levels it gets the next number
   (EMS God, EMS God 2, EMS God 3...) and its badge changes colour and shape.
   Levels themselves come from XP and never change here. Nothing about ranks is saved except pq.state "lv",
   the last level the person has been shown. */
(function () {
  const GROUPS = [
    { name: 'Crew', c: '#9db8ff', d: '#3a4f9e', ranks: ['Ride-Along', 'Probie', 'Stretcher Fetcher', 'Vitals Rookie', 'Siren Starter', 'Night Shift Survivor'] },
    { name: 'Medic', c: '#3ddc84', d: '#0f7a55', ranks: ['Street Medic', 'IV Sniper', 'Rhythm Reader', 'Tube Wrangler', 'Code Runner', 'Senior Medic'] },
    { name: 'Command', c: '#ffd23f', d: '#b8660a', ranks: ['FTO', 'Lieutenant', 'Captain', 'Battalion Chief', 'Deputy Chief', 'Medical Director'] },
    { name: 'Legend', c: '#ff8be0', d: '#6a2bd9', ranks: ['Black Cloud', 'Flatline Fighter', 'Lifesaver', 'ROSC Hunter', "Reaper's Rival", 'Legend of the Bay'] },
    { name: 'Mythic', c: '#ff9a5c', d: '#c4123a', ranks: ['Phoenix', 'Titan', 'Stormbringer', 'Immortal', 'Death Defier', 'EMS God'] }
  ];
  let PER = 5;
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const ALL = GROUPS.flatMap((g, t) => g.ranks.map((name, p) => ({ name, t, p })));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* everything about one level */
  function info(level) {
    const lv = Math.max(1, Math.floor(level) || 1), i = Math.min(Math.floor((lv - 1) / PER), ALL.length - 1), r = ALL[i], top = i === ALL.length - 1;
    const into = lv - 1 - i * PER, more = top ? Math.floor(into / PER) : 0, step = into % PER;
    const g = GROUPS[r.t], hue = (45 + more * 77) % 360, num = k => r.name + (k ? ' ' + (k + 1) : '');
    return {
      level: lv, i, rank: r.name, t: r.t, p: r.p, group: g.name, color: more ? `hsl(${hue} 100% 72%)` : g.c, deep: more ? `hsl(${(hue + 60) % 360} 85% 38%)` : g.d, more, step, top,
      name: top ? num(more) : r.name + (PER > 1 ? ' ' + ROMAN[step] : ''),
      next: top ? num(more + 1) : ALL[i + 1].name, nextAt: (i + 1 + more) * PER + 1
    };
  }

  /* one picture per rank, on a 24 x 24 grid */
  const ART = [
    '<path d="M2 15V8h12v7M14 10h4l4 3v2M2 15h20"/><circle cx="7" cy="16.5" r="2"/><circle cx="17" cy="16.5" r="2"/><path d="M6 11.500h4M8 9.500v4"/>',
    '<path d="M3 16c0-6 4-9 9-9s9 3 9 9zM1.500 16h21M12 7v5M8 8.500l1 4M16 8.500l-1 4"/>',
    '<path d="M2 9h17l3-3M5 9l12 8M17 9L5 17"/><circle cx="4.500" cy="18.500" r="1.500"/><circle cx="17.500" cy="18.500" r="1.500"/>',
    '<path d="M5 3v6a4.500 4.500 0 0 0 9 0V3M4 3h2M13 3h2M9.500 13.500V16a5 5 0 0 0 10 0v-3"/><circle cx="19.500" cy="10.500" r="2.300"/>',
    '<path d="M7 17v-4a5 5 0 0 1 10 0v4M5 20h14v-3H5zM12 2v3M3.500 6l2 1.800M20.500 6l-2 1.800"/>',
    '<path fill="currentColor" d="M20 15A9 9 0 1 1 10 3a7.500 7.500 0 0 0 10 12z"/><path d="M17 3.500v4M15 5.500h4M20.500 9v2M19.500 10h2"/>',
    '<path d="M3 8h18v12H3zM8.500 8V5h7v3M12 10.500v7M8.500 14h7"/>',
    '<path d="M4 20l4-4M7 13l4 4 8-8-4-4zM14 4l6 6M10 10l2 2M12.500 7.500l2 2"/>',
    '<path d="M1.500 12.500H7l2-5 4 10 3-7 1 2h5.500"/>',
    '<path d="M18 3v7c0 6-4 10-12 10M14 3v7c0 4-3 6-8 6M12.500 3h7M6 16v4"/><path d="M14 7h4"/>',
    '<path d="M13.500 2L5 13.500h6L10 22l9-12h-6.500z"/>',
    '<path d="M4 9.500l8-5 8 5M4 15l8-5 8 5M4 20.500l8-5 8 5"/>',
    '<path d="M1.500 9L12 4l10.500 5L12 14zM6 11.500V17c3 2.500 9 2.500 12 0v-5.500M22 9.500V16"/>',
    '<rect x="9.500" y="4" width="5" height="16" rx="1.200" fill="currentColor"/>',
    '<rect x="5" y="4" width="5" height="16" rx="1.200" fill="currentColor"/><rect x="14" y="4" width="5" height="16" rx="1.200" fill="currentColor"/>',
    '<path fill="currentColor" d="M12 2.500l2.800 6.200 6.700.7-5 4.500 1.400 6.600-5.900-3.400-5.900 3.400 1.400-6.600-5-4.500 6.700-.7z"/>',
    '<polygon fill="currentColor" points="6.500,6 8,10 12,10.200 8.900,12.700 10,16.700 6.500,14.400 3,16.700 4.100,12.700 1,10.200 5,10"/><polygon fill="currentColor" points="17.500,6 19,10 23,10.200 19.900,12.700 21,16.700 17.500,14.400 14,16.700 15.100,12.700 12,10.200 16,10"/>',
    '<path d="M12 2v20M12 6c-4-4-9-2-10-1 2 3 6 4 10 3M12 6c4-4 9-2 10-1-2 3-6 4-10 3M8.500 12c0-2 7-1.500 7 1s-6 2-6 4 4 1.800 4 3"/>',
    '<path fill="currentColor" d="M6 14a4 4 0 0 1 .3-8 6 6 0 0 1 11-.500A4.300 4.300 0 0 1 18 14z"/><path d="M8 17l-1.500 4M12.500 17L11 21M17 17l-1.500 4"/>',
    '<path d="M1.500 17H9l3-13 3.500 16 2-3h5M2 7l4 4M6 7l-4 4"/>',
    '<path d="M12 20.500C4 15 2.500 11.500 2.500 8.500a4.800 4.800 0 0 1 9.500-1.500 4.800 4.800 0 0 1 9.500 1.500c0 3-1.500 6.500-9.500 12z"/>',
    '<path d="M12 20.500C4 15 2.500 11.500 2.500 8.500a4.800 4.800 0 0 1 9.500-1.500 4.800 4.800 0 0 1 9.500 1.500c0 3-1.500 6.500-9.500 12z"/><path d="M4.500 12h4l1.500-3 3 6 1.500-3h5"/>',
    '<path d="M6 17.500C3.500 16 3 13.500 3 11a9 8.500 0 0 1 18 0c0 2.500-.5 5-3 6.500V21H6zM10 21v-2.500M14 21v-2.500"/><circle cx="8.500" cy="11.500" r="1.800" fill="currentColor"/><circle cx="15.500" cy="11.500" r="1.800" fill="currentColor"/>',
    '<path fill="currentColor" d="M3 16L2 6l5.500 4L12 3l4.500 7L22 6l-1 10z"/><path d="M3 20h18"/>',
    '<path fill="currentColor" d="M12 22c-5 0-8-3-8-7 0-3 2-4.500 3-7 1.500 1 2 2 2 3.500C10.500 9 11.500 6 11 2c4 2 5.500 5.500 5 9 1-.5 1.500-1.500 1.500-2.500C19.500 10.500 20 13 20 15c0 4-3 7-8 7z"/>',
    '<path fill="currentColor" d="M2 20L9 6l4 7 2.500-4L22 20z"/><path d="M9 2v1M4 4l.7.7M14 4l-.7.7"/>',
    '<path d="M3 4h18M5 8h15M8 12h10M10 16h6M12 20h2" stroke-width="2.400"/>',
    '<path d="M12 12c-2-3-3.500-4.500-5.500-4.500a4.500 4.500 0 0 0 0 9C8.500 16.500 10 15 12 12s3.500-4.500 5.500-4.500a4.500 4.500 0 0 1 0 9C15.500 16.500 14 15 12 12z" stroke-width="2.400"/>',
    '<path d="M5 2.500h14M5 21.500h14M7 2.500c0 5 4 6.500 4 9.500s-4 4.500-4 9.500M17 2.500c0 5-4 6.500-4 9.500s4 4.500 4 9.500"/><path fill="currentColor" d="M8.500 20.500c.500-3 2.500-3.500 3.500-4.500 1 1 3 1.500 3.500 4.500z"/>',
    '<path fill="currentColor" d="M13.500 7L7 15h4.500L10 22l7-9h-4.500z"/><ellipse cx="12" cy="4" rx="7" ry="2.300"/>'
  ];
  const star = (cx, cy, R, r, n, rot = -90) => Array.from({ length: n * 2 }, (_, k) => { const a = (rot + k * 180 / n) * Math.PI / 180, q = k % 2 ? r : R; return (cx + q * Math.cos(a)).toFixed(1) + ',' + (cy + q * Math.sin(a)).toFixed(1) }).join(' ');
  const SHIELD = 'M60 14C72 22 84 25 97 25C99 60 90 88 60 106C30 88 21 60 23 25C36 25 48 22 60 14Z';
  const WING = 'M30 74C14 72 4 60 1 42C10 50 18 52 26 52C16 46 10 38 9 28C18 37 26 40 33 41Z';
  let uid = 0;

  /* The badge. Each group has its own shape; inside a group every rank adds something: a ring, wings, a top star, two side stars, then a gem. */
  function badge(level, size = 96, small = size < 48) {
    const f = info(level), g = { c: f.color, d: f.deep }, id = 'rk' + (++uid), on = `url(#${id})`, edge = '#fff';
    const shape = [
      (s, x) => `<circle cx="60" cy="60" r="${44 * s}" ${x}/>`,
      (s, x) => `<path d="${SHIELD}" transform="translate(60 60) scale(${s}) translate(-60 -60)" ${x}/>`,
      (s, x) => `<polygon points="${star(60, 60, 53 * s, 41 * s, 8)}" stroke-linejoin="round" ${x}/>`,
      (s, x) => `<polygon points="${star(60, 60, 55 * s, 43 * s, 14)}" stroke-linejoin="round" ${x}/>`,
      (s, x) => `<polygon points="${star(60, 60, 56 * s, (f.top ? [38, 42, 34, 45] : [44])[f.more % (f.top ? 4 : 1)] * s, f.top ? 10 + f.more % 5 * 2 : 20)}" stroke-linejoin="round" ${x}/>`
    ][f.t];
    const wings = f.p >= 2 || f.t >= 3 ? `<g fill="${on}" stroke="${edge}" stroke-opacity=".55" stroke-width="1.500"><path d="${WING}"/><path d="${WING}" transform="matrix(-1 0 0 1 120 0)"/></g>` : '';
    const ring = f.p >= 1 ? shape(.84, `fill="none" stroke="${edge}" stroke-opacity=".75" stroke-width="2"${f.t === 0 ? ' stroke-dasharray="5 4"' : ''}`) : '';
    const crown = f.p >= 3 ? `<polygon points="${star(60, 11, 11, 4.8, 5)}" fill="#fff" stroke="${g.d}" stroke-width="2" stroke-linejoin="round"/>` : '';
    const mini = x => `<polygon points="${star(x, 17, 6.5, 2.8, 5)}" fill="#fff" stroke="${g.d}" stroke-width="1.500" stroke-linejoin="round"/>`;
    const extra = (f.p >= 4 ? mini(37) + mini(83) : '') + (f.p >= 5 ? `<path d="M60 96l9 9-9 11-9-11z" fill="#fff" stroke="${g.d}" stroke-width="2" stroke-linejoin="round"/><path d="M51 105h18" stroke="${g.d}" stroke-width="1.500"/>` : '');
    const gap = 13;
    const pips = small || PER < 2 ? '' : Array.from({ length: PER }, (_, k) => `<circle cx="${60 + (k - (PER - 1) / 2) * gap}" cy="126" r="4.200" fill="${k <= f.step ? g.c : 'none'}" stroke="${g.c}" stroke-width="1.600"/>`).join('');
    return `<svg class="rkb" width="${size}" height="${small ? size : Math.round(size * 134 / 120)}" viewBox="0 0 120 ${small ? 120 : 134}" role="img" aria-label="${esc(f.name)} badge"><defs><linearGradient id="${id}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${g.c}"/>${f.t === 3 ? '<stop offset=".5" stop-color="#b980ff"/>' : ''}<stop offset="1" stop-color="${g.d}"/></linearGradient></defs>${wings}${shape(1, `fill="${on}" stroke="${edge}" stroke-width="3"`)}${shape(.72, 'fill="#0b0f26" fill-opacity=".82"')}${ring}<g transform="translate(60 60) scale(1.900) translate(-12 -12)" color="#fff" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round">${ART[f.i] || ART[ART.length - 1]}</g>${crown}${extra}${pips}</svg>`;
  }

  const css = document.createElement('style');
  css.textContent = `.rkb{display:block;flex:none;max-width:100%}
.rkup{position:fixed;inset:0;z-index:75;display:grid;place-items:center;overflow:hidden auto;text-align:center;padding:calc(20px + env(safe-area-inset-top,0px)) 20px calc(20px + env(safe-area-inset-bottom,0px));background:#080b1f;color:#f3f5ff;font-family:Rubik,system-ui,sans-serif;animation:rkin .25s ease-out}
.rkup::before{content:"";position:fixed;inset:0;background:radial-gradient(circle at 50% 42%,var(--rk) 0,transparent 58%);opacity:.34}
.rkup .s{position:fixed;inset:0;opacity:0}
.rkup .s.r{background:linear-gradient(90deg,#ff1f3d,transparent 62%)}.rkup .s.b{background:linear-gradient(270deg,#1f5bff,transparent 62%)}
.rkup.siren .s{animation:rks 1s ease-in-out 4}.rkup.siren .s.b{animation-delay:.5s}
.rkup .in{position:relative;max-width:520px;width:100%}
.rkup .k{font-weight:800;font-size:20px;color:var(--rk)}
.rkup .rkb{margin:14px auto 18px;width:min(58vw,34vh,250px);height:auto;filter:drop-shadow(0 12px 34px var(--rk));animation:rkpop .6s cubic-bezier(.2,1.5,.4,1) both .1s}
.rkup h2{font-size:clamp(34px,10vw,58px);font-weight:900;line-height:1.02;letter-spacing:-.02em;margin:0;text-wrap:balance}
.rkup p{margin:12px 0 0;font-size:17px;color:#c3c8ee}
.rkup button{margin-top:26px;min-height:52px;padding:0 34px;border:0;border-radius:16px;background:var(--rk);color:#0f1330;font:800 18px Rubik,system-ui,sans-serif;cursor:pointer}
.rkup button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@keyframes rkin{from{opacity:0}}@keyframes rkpop{from{opacity:0;transform:scale(.3) rotate(-14deg)}}@keyframes rks{0%,100%{opacity:0}45%{opacity:.62}}
.rklist{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:8px 14px;margin:10px 0 4px;padding:0;list-style:none}
.rklist li{display:flex;align-items:center;gap:12px;padding:6px 8px;border-radius:14px;font-weight:800}
.rklist small{display:block;font-weight:600;color:#a6addb;font-size:13px}
.rklist .far .rkb{opacity:.45;filter:grayscale(.7)}.rklist .far b{color:#a6addb}
.rklist .now{outline:2px solid #ffd23f}
@media(prefers-reduced-motion:reduce){.rkup,.rkup *{animation:none!important}}`;
  document.head.appendChild(css);

  /* Full-screen level-up. A new rank gets the siren; a level inside the same rank doesn't. */
  let open = null;
  function celebrate(from, to, o = {}) {
    if (open) open();
    const a = info(from), b = info(to), fresh = b.i > a.i || b.more > a.more, moved = b.t > a.t, back = document.activeElement;
    const el = document.createElement('div');
    el.className = 'rkup' + (fresh ? ' siren' : ''); el.style.setProperty('--rk', b.color);
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Level ' + to + ', ' + b.name);
    const left = b.nextAt - to;
    el.innerHTML = `<i class="s r"></i><i class="s b"></i><div class="in"><div class="k">${moved ? 'Welcome to ' + esc(b.group) : fresh ? 'New rank' : 'Level up'}</div>${badge(to, 250)}<h2>${esc(b.name)}</h2><p>Level ${to}. ${esc(b.next)} in ${left} more level${left === 1 ? '' : 's'}.</p><button type="button">Keep going</button></div>`;
    const close = () => { if (open !== close) return; open = null; removeEventListener('keydown', key, true); el.remove(); if (back && back.isConnected && back.focus) back.focus({ preventScroll: true }); if (o.done) o.done() };
    const key = e => { e.stopImmediatePropagation(); if (e.key === 'Tab') { e.preventDefault(); return } if (e.key === 'Escape') { e.preventDefault(); close() } };
    open = close; addEventListener('keydown', key, true);
    el.querySelector('button').addEventListener('click', e => { e.stopPropagation(); close() });
    document.body.appendChild(el); el.querySelector('button').focus({ preventScroll: true });
    if (o.confetti) o.confetti();
    if (o.beep) (fresh ? [660, 880, 660, 880, 1320] : [880, 1320]).forEach((f, k) => setTimeout(() => o.beep(f, .2), k * 190));
  }

  /* every rank, with the person's own marked */
  const list = level => { const me = info(level); return GROUPS.map((g, t) => `<h3 style="color:${g.c};margin:16px 0 0;font-size:17px">${g.name}</h3><ul class="rklist">${g.ranks.map((n, p) => { const i = ALL.findIndex(r => r.t === t && r.p === p), at = i * PER + 1, last = i === ALL.length - 1; return `<li class="${i === me.i ? 'now' : i > me.i ? 'far' : ''}">${badge(at, 46, true)}<span><b>${esc(n)}</b><small>Level ${at}${last ? ' and up, a new number every ' + PER : PER > 1 ? ' to ' + (at + PER - 1) : ''}</small></span></li>` }).join('')}</ul>`).join('') };

  window.PQRank = { info, name: l => info(l).name, badge, list, celebrate, isOpen: () => !!open, get per() { return PER }, set per(n) { PER = n }, ALL, GROUPS };
})();
