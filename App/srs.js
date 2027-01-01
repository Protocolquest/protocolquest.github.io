/* Protocol Quest review schedule and Anki-style flashcards (task 36).
   One schedule for the whole app. Flashcards, Learn, quizzes, tests and the study plan all read and move the same due date,
   so a card is never due twice.
   Saved inside pq.state, so it syncs with everything else. App/cloud.js merges it: for each card, the latest review wins.
     S.srs   {card id: [due day, days between reviews (0 = still being learned), ease %, last review in minutes, times forgotten]}
             Days are whole numbers counted from 1970 in the person's own time zone.
     S.lock  {card id: day it was typed right} = Learn's "Lock it in" step. Recalled on a later day, the card is mastered
     S.srsOpt {n: new cards a round}
   The steps and gaps are Anki's own defaults: 1 and 10 minutes, then 1 day (Easy 4), ease 250%, Hard x1.2, Easy x1.3 more,
   forgotten = ease -20 and back to 1 day. The longest gap is 180 days, so no protocol stays away for years. */
(function(){
const PQ=window.PQ;if(!PQ)return;
const {esc,svg,shuffle,SECS,SEC,today}=PQ;
const STEP=[1,10],HARD=6,EASE=250,MINEASE=130,MAXDAYS=180,ROUND=30,SEED=20,TRICKY=8;
const S=()=>PQ.S();
const dayNo=k=>{const [y,m,d]=k.split('-').map(Number);return Math.round(Date.UTC(y,m-1,d)/864e5)};
const D=()=>dayNo(today());
const mins=()=>Math.floor(Date.now()/6e4);
const dayOf=t=>{const d=new Date(t*6e4);return Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5)};
const srs=()=>S().srs||(S().srs={}),locks=()=>S().lock||(S().lock={});
const get=id=>srs()[id];
const put=(id,due,ivl,ease,lapses)=>{srs()[id]=[due,ivl,ease,mins(),lapses]};
const box=id=>S().box[id]||0;
const plur=(n,w)=>n+' '+w+(n===1?'':'s');

/* ---------- every card there is ---------- */
let CARDS=new Map(),WHERE=new Map();
function index(){CARDS=new Map();WHERE=new Map();
  const add=(c,sec)=>{if(!CARDS.has(c.id)){CARDS.set(c.id,c);WHERE.set(c.id,sec)}};
  PQ.PROTOS().forEach(p=>p.cards.forEach(c=>add(c,p.sec)));
  PQ.DRUGS().forEach(d=>PQ.drugCards(d).forEach(c=>add(c,'pharm')));
  PQ.rxAll().forEach(c=>add(c,'rx'))}
const card=id=>CARDS.get(id);

/* Progress from before there was a schedule. Those cards were studied but have no date, so they're given one: shakiest first,
   well-known ones later, and never more than SEED a day, so nobody opens the app to hundreds of reviews.
   Only in memory until the next answer is saved: saving here could replace newer progress from another device.
   Cards played only in Match or Blast get their first date the same way. */
function seed(){
  if(!PQ.PROTOS().length)return;index();
  const st=S(),R=srs(),learn=st.learn||{},d=D(),load={},todo=[];
  for(const id of CARDS.keys()){const e=R[id];if(e){const k=Math.max(e[0],d);load[k]=(load[k]||0)+1}
    else if(st.box[id]!==undefined||learn[id])todo.push([id,Math.min(4,Math.max(st.box[id]||0,learn[id]>=3?3:learn[id]||0))])}
  todo.sort((a,b)=>a[1]-b[1]||(a[0]<b[0]?-1:1));
  for(const [id,l] of todo){let k=d+[0,1,3,7,14][l];while((load[k]||0)>=SEED)k++;load[k]=(load[k]||0)+1;R[id]=[k,[1,1,4,10,21][l],EASE,0,0]}}

/* ---------- how far away the next review goes ---------- */
function hash(s){let h=7;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return h}
/* a small steady shift per card, so cards learned together don't all come back together */
const spread=(id,x)=>{if(x<2.5)return x;const r=1+.15*(Math.min(x,7)-2.5)+.1*Math.max(0,Math.min(x,20)-7)+.05*Math.max(0,x-20);return x+r*((hash(id+Math.round(x))%201)/100-1)};
function grow(id,e){
  const [due,ivl,ease,t]=e,late=Math.max(0,D()-due),gone=t?Math.max(1,D()-dayOf(t)):ivl+late;
  let h,g,z;
  if(gone<ivl){h=ivl;g=Math.max(ivl,gone*ease/100);z=Math.max(ivl,gone*ease/100*1.3)}   // asked early (the Lock it in check): never shorter than it was
  else{h=Math.max(ivl*1.2,ivl+1);g=(ivl+late/2)*ease/100;z=(ivl+late)*ease/100*1.3}
  h=Math.round(h);g=Math.max(Math.round(spread(id,g)),h+1);z=Math.max(Math.round(spread(id,z)),g+1);
  return [h,g,z].map(x=>Math.min(x,MAXDAYS))}

/* ---------- Learn's extra step ---------- */
const locked=id=>locks()[id]!==undefined&&((S().learn||{})[id]||0)<3;
const lockReady=id=>locked(id)&&locks()[id]<D();
const setLearn=(id,v)=>{const s=S();s.learn=s.learn||{};s.learn[id]=v};
function master(id){setLearn(id,3);delete locks()[id]}
function lock(id){const e=get(id),d=D();locks()[id]=d;if(e&&e[1])e[0]=Math.min(e[0],d+1);else put(id,d+1,1,e?e[2]:EASE,e?e[4]||0:0)}

/* An answer anywhere but flashcards. real = typed, not picked from a list.
   Missed: due tomorrow. Right when it's due: moves on as Good. Right before it's due: the date stays. New: first review tomorrow.
   A card waiting in Lock it in stays due until it's really recalled. */
function note(id,ok,real){
  const e=get(id),d=D(),lapses=e?e[4]||0:0;
  if(!ok){const had=e&&e[1]>0;put(id,d+1,0,had?Math.max(MINEASE,e[2]-20):e?e[2]:EASE,lapses+(had?1:0));if(locked(id)){delete locks()[id];setLearn(id,1)}return}
  if(!e){put(id,d+1,1,EASE,0);return}
  const wait=locked(id);if(wait&&!real)return;
  if(wait&&lockReady(id))master(id);
  if(e[0]<=d){const n=e[1]?grow(id,e)[1]:1;put(id,d+n,n,e[2],lapses)}}
/* for "I was right" and Undo: put one card back exactly as it was */
const PARTS=['box','learn','lock','hist','srs'];
const snap=id=>PARTS.map(k=>{const v=(S()[k]||{})[id];return v===undefined?null:JSON.stringify(v)});
const restore=(id,s)=>PARTS.forEach((k,i)=>{if(s[i]===null){if(S()[k])delete S()[k][id]}else(S()[k]=S()[k]||{})[id]=JSON.parse(s[i])});

/* ---------- what's due ---------- */
const isDue=id=>{const e=get(id);return !!e&&e[0]<=D()};
const dueIn=cards=>cards.filter(c=>isDue(c.id));
const dueAll=()=>Object.keys(srs()).filter(id=>CARDS.has(id)&&isDue(id)).map(card);
/* reviews waiting today and on each of the next n days */
function ahead(n){const d=D(),o=Array(n+1).fill(0);for(const id in srs()){if(!CARDS.has(id))continue;const k=Math.max(0,srs()[id][0]-d);if(k<=n)o[k]++}return o}
const nextDue=cards=>cards.reduce((m,c)=>{const e=get(c.id);return e?Math.min(m,e[0]):m},Infinity);
const nice=n=>{const k=n-D();return k<=0?'today':k===1?'tomorrow':k<7?new Date(n*864e5).toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'}):new Date(n*864e5).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})};
const perRound=()=>(S().srsOpt||{}).n||10;
const pill=cards=>{const d=dueIn(cards).length,n=cards.filter(c=>!get(c.id)).length;return d&&n?d+' due · '+n+' new':d?d+' due':n?n+' new':'Caught up'};

/* ---------- flashcards ---------- */
/* Like Anki: cards due today mixed with a few new ones. A new or forgotten card comes back within the round until it sticks */
function flash(title,color,cards,o={}){
  if(!cards.length){PQ.toast('cards','No cards here yet');return}
  const ids=new Set();cards=cards.filter(c=>!ids.has(c.id)&&ids.add(c.id));   // a few cards sit on two protocols
  const due=shuffle(dueIn(cards)).sort((a,b)=>get(a.id)[0]-get(b.id)[0]).slice(0,ROUND),nu=o.dueOnly?[]:cards.filter(c=>!get(c.id)).slice(0,perRound()),q=[];
  if(!due.length&&!nu.length)return caughtUp(title,color,cards);
  for(let i=0,j=0;i<due.length||j<nu.length;)q.push(j>=nu.length||i<due.length&&i*nu.length<=j*due.length?due[i++]:nu[j++]);
  const G=begin({title,color,all:cards,o,q,wait:[]});next(G)}
/* nothing due: flip through anyway, weakest first. Only a miss moves the date */
function practice(title,color,cards){
  const q=shuffle(cards).sort((a,b)=>box(a.id)-box(b.id)).slice(0,20);next(begin({title,color,all:cards,o:{},q,wait:[],cram:1}))}
function begin(g){
  const G=Object.assign({type:'flash',cards:[],i:0,shown:false,done:0,first:0,firstOk:0,xp:0,seen:new Set(),paid:new Set(),step:{},undo:[]},g);
  G.onClick=(e,t)=>act(G,t.dataset.act,e);
  G.onKey=e=>{if(e.key===' '||e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();act(G,G.shown?'g3':'flip')}
    else if(G.shown&&/^[1-4]$/.test(e.key)){if(G.cram)act(G,e.key==='1'?'g1':e.key==='2'?'g3':'');else act(G,'g'+e.key)}
    else if(e.key==='z')act(G,'fundo')};
  PQ.setG(G);return G}
function act(G,a,e){
  if(a==='flip'){if(!G.shown){G.shown=true;draw(G)}}
  else if(/^g[1-4]$/.test(a||'')&&G.shown)grade(G,+a[1],e);
  else if(a==='fundo'&&G.undo.length)undo(G)}
function next(G){
  const now=Date.now(),w=G.wait.sort((a,b)=>a.at-b.at);let c;
  const other=i=>w.length>1&&w[i].c===G.cards[0]?1-i:i;   // not the same card twice in a row if there's another
  if(w.length&&w[0].at<=now)c=w.splice(other(0),1)[0].c;
  else if(G.q.length)c=G.q.shift();
  else if(w.length)c=w.splice(other(0),1)[0].c;
  else return finish(G);
  G.cards=[c];G.i=0;G.shown=false;draw(G)}
/* new: never studied. learn: in its first steps, or forgotten. review: has a date */
function kind(G,c){const e=get(c.id);return G.step[c.id]!==undefined||e&&!e[1]?'learn':e?'review':'new'}
/* what each button does: [minutes] comes back this round, a number is days */
function choices(G,c){
  const k=kind(G,c),e=get(c.id);
  if(k==='review'){const [h,g,z]=grow(c.id,e);return [[STEP[1]],h,g,z]}
  const s=G.step[c.id]??(k==='new'?0:1);
  if(s==='again')return [[STEP[1]],[15],1,2];   // forgotten in this round
  return s===0?[[STEP[0]],[HARD],[STEP[1]],4]:[[STEP[0]],[STEP[1]],1,4]}
const gap=x=>Array.isArray(x)?x[0]+' min':x<30?plur(x,'day'):x<365?(Math.round(x/3)/10)+' mo':'1 yr';
function grade(G,n,ev){
  const c=G.cards[0],id=c.id,st=S(),e=get(id),k=kind(G,c),d=D(),ok=n>1;
  G.undo.push({id,c,s:snap(id),q:G.q.slice(),wait:G.wait.slice(),step:Object.assign({},G.step),seen:new Set(G.seen),done:G.done,first:G.first,firstOk:G.firstOk});if(G.undo.length>20)G.undo.shift();
  st.stats.cards++;PQ.asked(PQ.cardF(c,'Flashcards'));
  if(!G.seen.has(id)){G.seen.add(id);G.first++;if(ok)G.firstOk++;st.hist=st.hist||{};const h=st.hist[id]||(st.hist[id]=[0,0]);h[ok?0:1]++}
  let end=true;
  if(G.cram){if(ok)st.box[id]=Math.min(box(id)+1,4);else{st.box[id]=0;note(id,false)}}
  else{
    const to=choices(G,c)[n-1],ease=e?e[2]:EASE,lapses=e?e[4]||0:0;
    if(!ok){st.box[id]=0;if(locked(id)){delete locks()[id];setLearn(id,1)}}
    else if(k==='review'&&lockReady(id)){master(id);PQ.toast('trophy','Locked in. Card mastered!')}
    if(Array.isArray(to)){end=false;
      G.step[id]=k==='review'||G.step[id]==='again'?'again':n===1?0:n===3?1:G.step[id]??(k==='new'?0:1);
      put(id,d,0,k==='review'?Math.max(MINEASE,ease-20):ease,lapses+(k==='review'?1:0));
      G.wait.push({c,at:Date.now()+to[0]*6e4})}
    else{delete G.step[id];
      st.box[id]=n===2?Math.max(box(id),1):Math.min(box(id)+(n===4?2:1),4);
      put(id,d+to,to,k==='review'?Math.max(MINEASE,ease+(n===2?-15:n===4?15:0)):ease,lapses)}}
  if(end)G.done++;
  if(ok&&end&&!G.paid.has(id)){G.paid.add(id);G.xp+=5;PQ.addXP(5,ev)}else PQ.save();
  ok?PQ.good():PQ.beep(300,.08);next(G)}
function undo(G){const u=G.undo.pop();restore(u.id,u.s);S().stats.cards--;
  Object.assign(G,{q:u.q,wait:u.wait,step:u.step,seen:u.seen,done:u.done,first:u.first,firstOk:u.firstOk,cards:[u.c],shown:true});PQ.save();draw(G)}
function srcOf(c){
  if(c.id.startsWith('rx:'))return 'Prescription Meds · not CFD';
  if(c.id.startsWith('dc:'))return 'Drug Formulary · '+(c.k==='cls'||c.k==='adv'||c.k==='onset'?'StatPearls / FDA label, not CFD':c.k==='moa'?'your formulary doc':'CFD formulary');
  return PQ.protoName(c)}
function draw(G){
  const c=G.cards[0],k=kind(G,c),cnt={new:0,learn:G.wait.length,review:0};G.q.forEach(x=>cnt[kind(G,x)]++);cnt[k]++;
  const left=cnt.new+cnt.learn+cnt.review,e=get(c.id),ch=G.shown&&!G.cram?choices(G,c):null;
  const counts=G.cram?`<div class="combo">${G.done+1}/${G.done+left}</div>`:`<div class="fcnt" aria-label="${cnt.new} new, ${cnt.learn} learning, ${cnt.review} to review">${[['new','new'],['learn','learn'],['review','due']].map(([x,l])=>`<span class="f${x}${x===k?' on':''}"><b>${cnt[x]}</b>${l}</span>`).join('')}</div>`;
  const tag=G.cram?'Practice':lockReady(c.id)?'Lock it in':k==='new'?'New':k==='learn'?'Learning':e[4]>=TRICKY?'Tricky card':'Review';
  PQ.openPlay(PQ.head(G.done/(G.done+left),G.color,counts)+`<div class="gut"><div class="stage" style="--c:${G.color}"><div class="qcard"><div class="qtop"><span>${esc(G.o.mix?(NAMES().find(x=>x[0]===WHERE.get(c.id))||[0,G.title])[1]:G.title)}</span><span>${tag}</span></div>
  <div class="qbody flash" data-act="flip"><div class="qq">${esc(c.q)}</div>${G.shown?`<div class="ans">${esc(c.a)}</div>${c.n?`<div class="note">${esc(c.n)}</div>`:''}<div class="note">${esc(srcOf(c))}</div>${PQ.exHTML(c)}`:'<div class="tap">Say the answer, then tap to flip</div>'}</div></div>
  ${G.undo.length?'<button class="linkbtn" data-act="fundo">Undo last card</button>':''}
  <div class="pfoot">${!G.shown?'<button class="btn go" data-act="flip">Show answer</button>':G.cram?'<div class="grade"><button class="btn go again" data-act="g1">Again</button><button class="btn go gotit" data-act="g3">Got it</button></div>':
   `<div class="grade g4">${['Again','Hard','Good','Easy'].map((l,i)=>`<button class="btn go" data-act="g${i+1}" style="--c:${['var(--bad)','#ffb347','var(--ok)','#4da3ff'][i]}"><span>${l}</span><small>${gap(ch[i])}</small></button>`).join('')}</div>`}</div></div></div>`,c)}
function finish(G){
  const more=G.cram?0:dueIn(G.all).length,nu=G.cram||G.o.dueOnly?0:G.all.filter(c=>!get(c.id)).length,f=ahead(1);
  const go=G.cram?['Another 20',()=>practice(G.title,G.color,G.all)]:more?[`Keep going (${more} due)`,()=>flash(G.title,G.color,G.all,G.o)]:nu?[`${Math.min(nu,perRound())} more new`,()=>flash(G.title,G.color,G.all,G.o)]:null;
  PQ.openPlay(PQ.head(1,G.color)+`<div class="gut"><div class="stage res" style="--c:${G.color}"><div class="big">${G.done}</div><h2>${G.done===1?'card':'cards'} done</h2>
  <div class="row"><div class="stat"><b>+${G.xp}</b><span>XP</span></div><div class="stat"><b>${Math.round(G.firstOk/Math.max(1,G.first)*100)}%</b><span>right first time</span></div><div class="stat"><b>${f[1]}</b><span>due tomorrow</span></div></div>
  <p class="note">${G.cram?'Practice doesn’t move your review dates, except for cards you missed.':f[0]?plur(f[0],'card')+' still due today across the app.':'All your reviews are done for today.'}</p>
  <div class="pfoot" style="display:grid;grid-template-columns:${go?'1fr 1fr':'1fr'};gap:10px"><button class="btn" data-act="quit">Done</button>${go?`<button class="btn go" data-act="again">${go[0]}</button>`:''}</div></div></div>`);
  PQ.setG({type:'done',again:go&&go[1],color:G.color})}
function caughtUp(title,color,cards){
  PQ.openPlay(PQ.head(1,color)+`<div class="gut"><div class="stage res" style="--c:${color}"><div class="big">✓</div><h2>Nothing due in ${esc(title)}</h2><p class="note">Next review: ${nice(nextDue(cards))}. Waiting until then is what makes it stick, but you can flip through them now if you like.</p>
  <div class="pfoot" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn" data-act="quit">Done</button><button class="btn go" data-act="again">Practice anyway</button></div></div></div>`);
  PQ.setG({type:'done',again:()=>practice(title,color,cards),color})}

/* ---------- home card and Reviews page ---------- */
const NAMES=()=>[...SECS.map(s=>[s.id,s.name,s.ic]),['pharm','Drug Formulary','pill'],['rx','Prescription Meds','pill']];
function home(){
  const f=ahead(1),any=Object.keys(srs()).some(id=>CARDS.has(id));
  return `<a class="panel rcard" href="#review"><span class="mi">${svg('cards')}</span><span><b>${f[0]?plur(f[0],'card')+' to review':any?'Reviews done for today':'Reviews'}</b><small>${f[0]?'Due today':any?(f[1]?plur(f[1],'card')+' due tomorrow':'Nothing due tomorrow'):'Cards you study come back right before you’d forget them'}</small></span><span class="rgo">${f[0]?'Review':'Open'}</span></a>`}
function view(){
  const due=dueAll(),f=ahead(6),top=Math.max(...f,1),by={},tot=Object.keys(srs()).filter(id=>CARDS.has(id)).length;due.forEach(c=>{const s=WHERE.get(c.id);by[s]=(by[s]||0)+1});
  const nx=nextDue([...CARDS.values()]),day=i=>i===0?'Today':new Date((D()+i)*864e5).toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
  return `<p><a class="bk1" href="#home">← Protocols</a></p><div class="band" style="--c:var(--ok)"><div><h1>Reviews</h1><p>Each card comes back right before you’d forget it. Get it right and the wait gets longer. Miss it and it’s back tomorrow.</p></div></div>
  <div class="panel rnow"><div><b>${due.length}</b><span>${due.length?'due now':!tot?'Nothing to review yet. Start with Flashcards or Learn on any protocol.':'due now. Next review: '+nice(nx)+'.'}</span></div>${due.length?`<button class="btn go" data-rev="all" style="--c:var(--ok)">Review ${due.length>ROUND?'the first '+ROUND:due.length===1?'it':'all '+due.length}</button>`:`<a class="btn go" href="#home" style="--c:var(--ok);text-decoration:none">Pick a protocol</a>`}</div>
  ${due.length?`<h2 class="sec">By section</h2><div class="modes" style="margin-top:0">${NAMES().filter(([id])=>by[id]).map(([id,n,ic])=>`<button class="mode" data-rev="${id}" style="--c:var(--${id})"><span class="mi">${svg(ic)}</span><span><b>${esc(n)}</b></span><span class="mr">${by[id]} due</span></button>`).join('')}</div>`:''}
  ${tot?`<h2 class="sec">Next 7 days</h2><div class="panel rweek">${f.map((n,i)=>`<div><span>${day(i)}</span><span class="rt"><i style="width:${n/top*100}%"></i></span><b>${n}</b></div>`).join('')}</div>`:''}
  <h2 class="sec">New cards a round</h2><div class="panel"><div class="seg" role="group" aria-label="New cards a round">${[5,10,20].map(n=>`<button data-revn="${n}" aria-pressed="${perRound()===n}">${n}</button>`).join('')}</div><p class="note" style="margin:10px 0 0">How many new cards Flashcards adds each round. More new cards now means more reviews later.</p></div>
  <h2 class="sec">How to grade yourself</h2><div class="panel rhow"><p><b>Again</b><span>You didn’t know it, or got a number wrong.</span></p><p><b>Hard</b><span>Right, but it took a while.</span></p><p><b>Good</b><span>Right. Use this one most of the time.</span></p><p><b>Easy</b><span>Instant. It stays away longer.</span></p><p class="note" style="margin:0">Learn, quizzes, tests and flashcards all share these dates.</p></div>`}
document.getElementById('view').addEventListener('click',e=>{
  const t=e.target.closest('[data-rev],[data-revn]');if(!t)return;
  if(t.dataset.revn){S().srsOpt=Object.assign({},S().srsOpt,{n:+t.dataset.revn});PQ.save();const y=scrollY;PQ.route();scrollTo(0,y);return}
  const s=t.dataset.rev,all=s==='all',n=all?null:NAMES().find(x=>x[0]===s);
  flash(all?'Review':n[1],all?'var(--ok)':`var(--${s})`,[...CARDS.values()].filter(c=>all||WHERE.get(c.id)===s),{dueOnly:1,mix:all})});

const st=document.createElement('style');st.textContent=`
.rcard{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px;align-items:center;margin-top:16px;padding:16px 18px;text-decoration:none;color:inherit;border-color:color-mix(in srgb,var(--ok) 45%,var(--line))}
.rcard:hover{border-color:var(--ok)}
.rcard .mi{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--ok) 20%,transparent);color:var(--ok)}.rcard .mi svg{width:26px;height:26px}
.rcard b{display:block;font-size:19px;font-weight:800;line-height:1.2}.rcard small{display:block;color:var(--mute);font-size:14px;margin-top:3px}
.rgo{font-weight:900;color:#0f1330;background:var(--ok);border-radius:999px;padding:6px 14px;white-space:nowrap}
.rnow{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;margin-top:16px}.rnow>div{display:flex;gap:12px;align-items:center;flex:1 1 200px}.rnow b{font-size:46px;font-weight:900;line-height:1}.rnow span{color:var(--mute);font-weight:700}
.rweek{display:grid;gap:9px}.rweek div{display:grid;grid-template-columns:52px minmax(0,1fr) 40px;gap:10px;align-items:center;font-weight:700;font-size:15px}.rweek b{text-align:right}
.rt{height:12px;border-radius:99px;background:#0b0f26;overflow:hidden}.rt i{display:block;height:100%;border-radius:99px;background:var(--ok)}
.rhow p{margin:0 0 10px}.rhow p:not(.note){display:grid;grid-template-columns:56px minmax(0,1fr)}
.fcnt{display:flex;gap:10px;font-size:12px;font-weight:700;color:var(--mute)}.fcnt span{display:grid;justify-items:center;line-height:1.15;border-bottom:3px solid transparent;padding-bottom:2px}.fcnt b{font-size:18px}
.fcnt .fnew b{color:#6db6ff}.fcnt .flearn b{color:#ff8a95}.fcnt .freview b{color:var(--ok)}.fcnt .on{border-color:currentColor;color:var(--ink)}
.grade.g4{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.grade.g4 .btn{flex-direction:column;gap:1px;padding:8px 2px;font-size:16px}.grade.g4 small{font-size:12.5px;font-weight:700}
`;document.head.appendChild(st);
window.PQR={flash,note,snap,restore,lock,locked,lockReady,get,card,isDue,dueAll,nextDue,day:D,nice,seed,pill,home,view,sectionOf:id=>WHERE.get(id)};
if(PQ.PROTOS().length){seed();PQ.route()}
})();
