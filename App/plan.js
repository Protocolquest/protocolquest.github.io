/* Protocol Quest daily study plan (task 70).
   Each day: a few book pages from one section, a few featured drugs, then one quiz on both plus whatever is due for review.
   - Everything comes from the department's own data (PROTOS, DRUGS, CALLS, BOOK), so it works for any department as is.
   - A protocol is never split between two days. One longer than the daily pages gets a day of its own.
   - A day stays open until it's finished, so days off never pile up. With a finish date, the pages a day are worked out
     again each time a new day is made, so missed days spread over the ones left.
   - Reviews come from the app's one schedule (App/srs.js), the same dates Flashcards and Learn use.
   - Saved inside pq.state as S.plan, so it syncs with everything else:
       t    when this plan was started (a restart gets a new one)     set   the choices on the setup page
       done {protocol id: date}   dr {drug id: times featured}        n     days finished   xd  last day the bonus was paid
       any  a day off they chose to study on
       day  today: {p: protocol ids, g: drug ids, r: {opened: 1}, q: quiz %, f: date finished, c: [call id, runs before], rev: review only} */
(function(){
const PQ=window.PQ,X=window.PQX,R=window.PQR;if(!PQ||!X||!R)return;
const {esc,svg,SECS,SEC,BOOK,BOOK_ORDER,today}=PQ;
const BONUS=25,PAGES=[1,2,4,6],NDRUGS=[0,1,2,3],MAXP=12;
const SHIFTS={'3-1':'24 on, 48 off','4-1':'24 on, 72 off','6-2':'48 on, 96 off'};
const DEF=()=>({secs:SECS.map(s=>s.id),age:'all',mode:'pages',pages:2,goal:'',when:'all',wd:[1,2,3,4,5],cyc:'3-1',st:today(),on:'on',drugs:2,order:'mix'});
let draft=null,more=false;   // the setup page's choices before they're saved

/* ---------- dates, always as 2027-01-31 ---------- */
const toD=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d,12)};
const num=k=>{const [y,m,d]=k.split('-').map(Number);return Math.round(Date.UTC(y,m-1,d)/864e5)};
const add=(k,n)=>new Date(num(k)*864e5+n*864e5).toISOString().slice(0,10);
const nice=k=>toD(k).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
const isDate=k=>/^\d{4}-\d\d-\d\d$/.test(k||'');
function studyDay(s,k){
  if(s.when==='week')return s.wd.includes(toD(k).getDay());
  if(s.when==='shift'&&isDate(s.st)){const [c,on]=s.cyc.split('-').map(Number),i=((num(k)-num(s.st))%c+c)%c;return (i<on)===(s.on==='on')}
  return true}
const nextStudy=(s,k)=>{for(let i=0;i<14;i++){if(studyDay(s,k))return k;k=add(k,1)}return k};
/* the date of the nth study day, counting from k */
const nth=(s,k,n)=>{k=nextStudy(s,k);while(--n>0)k=nextStudy(s,add(k,1));return k};
const studyDays=(s,a,b)=>{let n=0;for(let k=a,i=0;k<=b&&i<1500;i++,k=add(k,1))if(studyDay(s,k))n++;return n};

/* ---------- what there is to study ---------- */
/* every protocol, plus policies and procedures that only have a book page */
let ITEMS=null;
function items(){
  if(ITEMS)return ITEMS;const ps=PQ.PROTOS(),l=ps.map(p=>({id:p.id,sec:p.sec,age:p.age,name:p.name,p:p.p,cards:p.cards,proto:p}));
  for(const s in BOOK)for(const [name,a,b] of BOOK[s])if(!ps.some(p=>p.sec===s&&p.p[0]===a))l.push({id:'pg:'+a,sec:s,age:'',name,p:[a,b||a],cards:[]});
  return ITEMS=l.sort((x,y)=>x.p[0]-y.p[0])}
const item=id=>items().find(x=>x.id===id);
const inPlan=set=>items().filter(x=>set.secs.includes(x.sec)&&(set.age==='all'||!x.age||x.age===set.age));
const pagesOf=l=>{const s=new Set();for(const x of l)for(let i=x.p[0];i<=x.p[1];i++)s.add(i);return s.size};
const drug=id=>PQ.DRUGS().find(d=>d.id===id);
const drugsFor=set=>PQ.DRUGS().filter(d=>set.age==='all'||d.doses.some(r=>r.age===set.age));
const pp=p=>'p. '+p[0]+(p[1]!==p[0]?'–'+p[1]:'');

/* ---------- how much a day ---------- */
/* as many protocols from the front of the list as fit in the daily pages, at least one */
const take=(l,pages)=>{const p=[];for(const x of l){if(p.length&&pagesOf([...p,x])>pages)break;p.push(x)}return p};
/* study days needed. join = a day may run on into another section */
function daysFor(left,pages,join){let n=0;for(const s of join?['']:new Set(left.map(x=>x.sec))){let l=left.filter(x=>join||x.sec===s);while(l.length){l=l.slice(take(l,pages).length);n++}}return n}
/* pages a day. With a finish date: the fewest that still get there, keeping the last 2 study days for review when there's room.
   Near the end each section can have a page or two left, more sections than days, so days may then join sections */
function pace(set,left,from){
  if(set.mode!=='date'||!isDate(set.goal)||set.goal<from)return {pages:set.pages,late:set.mode==='date'&&isDate(set.goal)&&left.length>0};
  const have=studyDays(set,from,set.goal);
  for(const [keep,join] of [[2,0],[2,1],[0,0],[0,1]])for(let p=1;p<=MAXP;p++)if(daysFor(left,p,join)<=have-keep)return {pages:p,keep,join};
  return {pages:MAXP,over:1,join:1}}

/* ---------- picking a day ---------- */
const S=()=>PQ.S();
/* share of right answers in a section. With few answers it stays near the middle */
function knows(sec){let r=2,n=4;const h=S().hist||{};for(const x of items())if(x.sec===sec)for(const c of x.cards){const v=h[c.id];if(v){r+=v[0];n+=v[0]+v[1]}}return r/n}
function build(pl,pc){
  const all=inPlan(pl.set),left=all.filter(x=>!pl.done[x.id]);if(!left.length)return null;
  // mix: the section furthest behind goes next, and a weak section counts as further behind. book: one section at a time
  const order=(pl.set.order==='mix'?SECS.map(s=>s.id):BOOK_ORDER).filter(s=>left.some(x=>x.sec===s));
  let sec=order[0];
  if(pl.set.order==='mix'){const v={};for(const s of order)v[s]=(1.05-pagesOf(left.filter(x=>x.sec===s))/pagesOf(all.filter(x=>x.sec===s)))*(.5+knows(s));
    sec=order.reduce((a,b)=>v[b]<v[a]-1e-9?b:a)}
  const p=take([...left.filter(x=>x.sec===sec),...(pc.join?left.filter(x=>x.sec!==sec):[])],pc.pages);
  // drugs: the ones featured least (a well-known one counts as featured once more), then the ones today's pages use, then the weakest
  const used=new Set(p.flatMap(x=>x.proto?PQ.drugsIn(x.proto):[]).map(d=>d.id));
  const g=drugsFor(pl.set).map((d,i)=>{const m=PQ.drugPct(d),n=pl.dr[d.id]||0;return{id:d.id,k:(n+(n&&m>=.67?1:0))*1e4+(used.has(d.id)?0:1e3)+m*100+i/100}}).sort((a,b)=>a.k-b.k).slice(0,pl.set.drugs).map(d=>d.id);
  return {p:p.map(x=>x.id),g,r:{}}}
/* one call that uses today's pages: one they haven't run, or else their lowest score */
function callFor(d){
  const P=d.p.map(item).filter(x=>x&&x.proto),done=S().calls;
  const l=PQ.CALLS().filter(c=>P.some(x=>c.sec===x.sec&&c.age===(x.age||c.age)&&c.steps.some(st=>st.p>=x.p[0]&&st.p<=x.p[1])));
  const sc=c=>done[c.id]?1+done[c.id].best:0;
  const c=l.sort((a,b)=>sc(a)-sc(b))[0];return c?[c.id,(done[c.id]||{runs:0}).runs]:null}
function close(pl,day,date){day.p.forEach(id=>pl.done[id]=date);day.g.forEach(id=>pl.dr[id]=(pl.dr[id]||0)+1)}
/* the next few days after the current one. Works on a copy */
function ahead(pl,max,pc){
  const c={set:pl.set,done:Object.assign({},pl.done),dr:Object.assign({},pl.dr)},out=[];
  if(pl.day&&!pl.day.f)close(c,pl.day,'x');
  let d;while(out.length<max&&(d=build(c,pc))){out.push(d);close(c,d,'x')}return out}

/* ---------- review ---------- */
const lvl=k=>Math.min(S().box[k]||0,4);
/* everything with a review date that belongs to this plan: its protocols, and its drugs if the plan has any */
function tracked(pl){
  items();const P=new Set(inPlan(pl.set).map(x=>x.id)),drugs=pl.set.drugs?drugsFor(pl.set).flatMap(PQ.drugCards).filter(c=>!c.r||pl.set.age==='all'||c.r.age===pl.set.age):[];
  return [...new Set([...items().filter(x=>P.has(x.id)).flatMap(x=>x.cards),...drugs].map(c=>c.id))].filter(k=>R.get(k)&&!R.locked(k))}
/* due today. A card in Learn's Lock it in step has to be recalled, not picked from a list, so it waits for Learn or Reviews */
const due=pl=>tracked(pl).filter(R.isDue).sort((a,b)=>R.get(a)[0]-R.get(b)[0]||lvl(a)-lvl(b));

/* ---------- today ---------- */
function plan(){const pl=S().plan;if(!pl)return null;if(!pl.set.when)pl.set=Object.assign(DEF(),pl.set);return pl}
const ids=day=>[...day.p,...day.g];
const leftOf=pl=>inPlan(pl.set).filter(x=>!pl.done[x.id]);
function current(pl){
  let d=pl.day;
  if(d&&!d.f&&!d.rev&&!(d.p.length&&ids(d).every(id=>item(id)||drug(id))))d=null;   // the book changed since this day was made
  if(d&&d.rev&&!d.f&&!due(pl).length)d=null;
  if(!d||(d.f&&d.f!==today())){
    d=build(pl,pace(pl.set,leftOf(pl),today()));
    if(d){const c=callFor(d);if(c)d.c=c}
    else if(due(pl).length)d={p:[],g:[],r:{},rev:1}}
  return pl.day=d}
const hasQuiz=d=>!!d.rev||d.g.length>0||d.p.some(id=>item(id)&&item(id).cards.length);
const steps=d=>ids(d).map(id=>!!d.r[id]).concat(hasQuiz(d)?[d.q!=null]:[]);
const isOff=(pl,d)=>!!d&&!d.f&&!steps(d).some(Boolean)&&!studyDay(pl.set,today())&&pl.any!==today();
function check(){
  const pl=plan(),d=pl.day;
  if(!d.f&&steps(d).every(Boolean)){
    d.f=today();pl.n=(pl.n||0)+1;close(pl,d,d.f);
    if(pl.xd!==d.f){pl.xd=d.f;PQ.addXP(BONUS)}
    PQ.confetti();PQ.toast('star','Study day '+pl.n+' finished!')}
  PQ.save()}
function opened(id){const d=plan().day;if(!d||d.r[id])return;d.r[id]=1;check();PQ.route()}

function quiz(){
  const pl=plan(),d=pl.day;
  const make=()=>{
    const age={A:'Adult',P:'Pediatric'}[pl.set.age],dq=[];
    const askDrug=(id,n)=>{const x=drug(id);let got=0,guard=0;if(!x)return;
      while(got<n&&guard++<60){const k=got||n===1&&guard>1?PQ.pick(['ind','contra','cls']):'dose',q=PQ.drugQ(x,k);
        if(!q||(k==='dose'&&age&&!q.q.startsWith(age))||dq.some(o=>o.q===q.q))continue;dq.push(q);got++}};
    d.g.forEach(id=>askDrug(id,2));
    const now=d.p.map(item).filter(Boolean).flatMap(x=>x.cards),back=due(pl).filter(k=>!d.g.some(g=>k.startsWith('dc:'+g+':'))&&!now.some(c=>c.id===k)).slice(0,d.rev?12:5);
    const old=back.map(R.card);
    // little to review: add cards from finished pages that haven't been asked yet
    if(!d.rev&&back.length<2)old.push(...PQ.shuffle(items().filter(x=>pl.done[x.id]&&!d.p.includes(x.id)).flatMap(x=>x.cards).filter(c=>!R.get(c.id)&&lvl(c.id)<2)).slice(0,2-back.length));
    // every protocol read today gets asked about, two cards each on a big day
    const sets=d.p.map(item).filter(x=>x&&x.cards.length).map(x=>PQ.sampleCards(x.cards,12)),want=Math.min(now.length,Math.max(d.g.length?6:8,Math.min(sets.length*2,16))),ask=[];
    for(let i=0;ask.length<want&&i<12;i++)for(const l of PQ.shuffle(sets))if(l[i]&&ask.length<want)ask.push(l[i]);
    return [...ask.map(PQ.qForCard),...dq,...old.map(PQ.qForCard)]};
  PQ.startQuiz(d.rev?'Review':'Study plan quiz','var(--xp)',make,{noHearts:1,onDone:g=>{PQ.markDrug(g);
    if(plan()!==pl||pl.day!==d)return;
    d.q=Math.max(d.q||0,Math.round(g.right/g.qs.length*100));check()}})}

/* ---------- pages ---------- */
const secName=d=>[...new Set(d.p.map(item).filter(Boolean).map(x=>SEC[x.sec].name))].join(' and ')||'Review';
const dayText=d=>{if(d.rev)return 'Cards and drugs that are due';const l=d.p.map(item).filter(Boolean).map(x=>(x.age==='P'?'Peds ':'')+x.name);return l.slice(0,l.length>4?3:4).join(', ')+(l.length>4?` and ${l.length-3} more`:'')};
const drugText=d=>d.g.map(drug).filter(Boolean).map(x=>x.name).join(', ');
const tick=on=>`<span class="ptick${on?' on':''}" aria-hidden="true">${on?'✓':''}</span>`;
const plur=(n,w)=>n+' '+w+(n===1?'':'s');
const card=(ic,t,sub,go)=>`<a class="panel pcard" href="#plan"><span class="mi">${svg(ic)}</span><span><b>${t}</b><small>${sub}</small></span><span class="pgo">${go}</span></a>`;

function home(){
  const pl=plan();
  if(!pl)return card('book','Make a study plan','A few pages and a couple of drugs a day, then a short quiz','Start');
  const d=current(pl);
  if(!d)return card('trophy','Study plan: all caught up','Every page is covered and nothing is due for review','Open');
  if(isOff(pl,d))return card('book','No study today','Next study day: '+nice(nextStudy(pl.set,today())),'Open');
  const st=steps(d);
  return card(d.f?'star':'book',d.f?'Today’s study plan is done':'Today’s study plan',`${esc(secName(d))}: ${esc(dayText(d))}${d.g.length?' · '+esc(drugText(d)):''}`,st.filter(Boolean).length+'/'+st.length)}

function view(arg){
  const pl=plan();
  if(!pl||arg==='edit')return setup(pl);
  draft=null;more=false;
  const d=current(pl),all=inPlan(pl.set),left=leftOf(pl),tot=pagesOf(all),got=tot-pagesOf(left);
  const from=d&&d.f?add(today(),1):today(),pc=pace(pl.set,left,from),togo=daysFor(left,pc.pages,pc.join),nDue=due(pl).length,next=ahead(pl,3,pc);
  const foot=`<div class="pbtns"><a class="btn" href="#plan/edit">Change plan</a><button class="btn" data-plan="over">Start over</button></div>`;
  const when=!left.length?'Every page is covered. Reviews keep coming as they’re due.':pc.late?'<span class="pwarn">Your finish date has passed. Tap Change plan to pick a new one.</span>':pc.over?`<span class="pwarn">Your finish date is too close to cover everything, even at ${MAXP} pages a day.</span> Change the date or pick fewer sections.`:`${plur(pc.pages,'page')} each study day. On track to finish around ${nice(nth(pl.set,from,togo))}${pl.set.mode==='date'?', before your date of '+nice(pl.set.goal):''}.`;
  const prog=`<div class="panel"><div class="goal" style="margin:0"><div class="row"><span>Pages covered</span><b>${got} / ${tot}</b></div><div class="bar"><i style="width:${tot?got/tot*100:0}%"></i></div></div><p class="note" style="margin:10px 0 0">${plur(pl.n||0,'study day')} finished. ${when}</p></div>`;
  const top=(h,t)=>`<p><a class="bk1" href="#home">← Protocols</a></p><div class="band" style="--c:var(--${d&&d.p.length?item(d.p[0]).sec:'xp'})"><div><h1>${h}</h1><p>${t}</p></div></div>`;
  if(!d){const w=tracked(pl).map(k=>R.get(k)[0]-R.day()),m=w.length?Math.min(...w):0;
    return top('All caught up',`You covered all ${tot} pages.${m>0?' Next review: '+nice(add(today(),m))+'.':''}`)+`<div style="margin-top:16px">${prog}</div>${foot}`}
  if(isOff(pl,d))return top('No study today','Next study day: '+nice(nextStudy(pl.set,today())))+`<div class="panel pdone" style="border-color:var(--line)"><h2>Next up</h2><p>${esc(secName(d))}: ${esc(dayText(d))}${d.g.length?' · '+esc(drugText(d)):''}</p><button class="btn go" data-plan="any">Study anyway</button></div><h2 class="sec">Your plan</h2>${prog}${foot}`;
  const row=(id,c,t,sub,act)=>`<button class="mode" data-plan="${act}:${esc(id)}" style="--c:${c}">${tick(d.r[id])}<span><b>${t}</b><small>${sub}</small></span><span class="mr">${d.r[id]?'Again':'Open'}</span></button>`;
  const P=d.p.map(item).filter(Boolean),G=d.g.map(drug).filter(Boolean),n=(pl.n||0)+(d.f?0:1);
  const call=d.c&&PQ.CALLS().find(c=>c.id===d.c[0]),ran=call&&((S().calls[call.id]||{}).runs||0)>d.c[1];
  const rv=Math.min(nDue,d.rev?12:5),opens=nextStudy(pl.set,add(today(),1));
  const about=d.rev?plur(rv,'question')+' on what’s due':`On these pages${G.length?' and drugs':''}${rv?`, plus ${rv} due for review`:''}`;
  return top('Day '+n,d.rev?'Review':`${esc(secName(d))} · ${plur(pagesOf(P),'page')}${G.length?' · '+plur(G.length,'drug'):''}`)+
  (d.f?`<div class="panel pdone"><h2>Done for today</h2><p>${d.q!=null?`Quiz score ${d.q}%. `:''}${next.length?`The next day opens ${opens===add(today(),1)?'tomorrow':nice(opens)}.`:'That was the last of your pages. Reviews keep coming as they’re due.'}</p>${next.length?'<button class="btn go" data-plan="next">Do the next day now</button>':''}</div>`:'')+
  (P.length?`<h2 class="sec">Read</h2><div class="modes">${P.map(x=>row(x.id,`var(--${x.sec})`,esc((x.age==='P'?'Peds ':'')+x.name),'Book '+pp(x.p),'read')).join('')}</div>`:'')+
  (G.length?`<h2 class="sec">Featured drugs</h2><div class="modes">${G.map(x=>row(x.id,'var(--pharm)',esc(x.name),esc(x.brand&&x.brand!==x.name?x.brand+' · '+x.cat:x.cat),'drug')).join('')}</div>`:'')+
  (hasQuiz(d)?`<h2 class="sec">Quiz</h2><div class="modes"><button class="mode" data-plan="quiz" style="--c:var(--xp)">${tick(d.q!=null)}<span><b>Today’s quiz</b><small>${d.q!=null?'Missed cards come back tomorrow, known ones later':about}</small></span><span class="mr">${d.q!=null?'Best '+d.q+'%':'Start'}</span></button></div>`:'')+
  (call||P.length<4&&P.some(x=>x.proto)?`<h2 class="sec">Want more? <small>Optional</small></h2><div class="modes">${call?`<button class="mode" data-call="${esc(call.id)}" style="--c:var(--calls)">${tick(ran)}<span><b>Run a matching call</b><small>${esc(call.title)}</small></span><span class="mr">${ran?'Again':'Run'}</span></button>`:''}${(P.length>3?[]:P.filter(x=>x.proto)).map(x=>`<a class="mode" href="#p/${x.id}" style="--c:var(--${x.sec})"><span class="mi" style="width:34px;height:34px">${svg('cards')}</span><span><b>All games for this page</b><small>${esc(x.name)}</small></span><span></span></a>`).join('')}</div>`:'')+
  (next.length?`<h2 class="sec">Coming up</h2><div class="pnext">${next.map((x,i)=>`<div><b>Day ${n+i+1}</b><span>${esc(secName(x))}: ${esc(dayText(x))}${x.g.length?`<small>${esc(drugText(x))}</small>`:''}</span></div>`).join('')}</div>`:'')+
  `<h2 class="sec">Your plan</h2>${prog}${foot}`}

function setup(pl){
  const s=draft=draft||Object.assign(DEF(),pl?JSON.parse(JSON.stringify(pl.set)):{});
  const left=inPlan(s).filter(x=>!pl||!pl.done[x.id]),from=pl&&pl.day&&pl.day.f===today()?add(today(),1):today();
  const noDay=s.when==='week'&&!s.wd.length||s.when==='shift'&&!isDate(s.st),noDate=s.mode==='date'&&!(isDate(s.goal)&&s.goal>=from);
  const pc=noDay||noDate?null:pace(s,left,from),n=pc?daysFor(left,pc.pages,pc.join):0;
  const seg=(k,l)=>`<div class="seg" role="group">${l.map(([v,x])=>`<button data-pset="${k}:${v}" aria-pressed="${String(s[k])===String(v)}">${x}</button>`).join('')}</div>`;
  const f=(h,b,note)=>`<div class="pset"><h3>${h}</h3>${b}${note?`<p class="note">${note}</p>`:''}</div>`;
  const date=(k,l,min)=>`<label for="pd-${k}">${l}</label><input type="date" id="pd-${k}" data-pdate="${k}" value="${esc(s[k])}" ${min?`min="${min}"`:''}>`;
  const sum=!left.length?(pl&&s.secs.length?'You’ve covered everything in these sections':'Pick at least one section'):noDay?(s.when==='week'?'Pick at least one day':'Pick a day you’re on shift'):noDate?'Pick a finish date after today':
    pc.over?`${plur(pagesOf(left),'page')} won’t fit by ${nice(s.goal)}`:`${plur(pagesOf(left),'page')}${pl?' left':''}, ${pc.pages} a day. Done around ${nice(nth(s,from,n))}.`;
  return `<p><a href="${pl?'#plan':'#home'}">← ${pl?'Study plan':'Protocols'}</a></p><div class="band" style="--c:var(--xp)"><div><h1>${pl?'Change your plan':'Study plan'}</h1><p>A few book pages and featured drugs each day, then a short quiz. Cards you miss come back sooner.</p></div></div>
  <div class="panel" style="margin-top:16px">
  ${f('Sections',`<div class="chipsrow" style="margin:0">${BOOK_ORDER.filter(id=>SEC[id]).map(id=>`<button class="fchip psec1" data-pset="sec:${id}" aria-pressed="${s.secs.includes(id)}" style="--c:var(--${id})">${esc(SEC[id].name)}</button>`).join('')}</div>`)}
  ${f('Patients',seg('age',[['all','All ages'],['A','Adult'],['P','Peds']]))}
  ${f('How much',seg('mode',[['pages','Pages a day'],['date','By a date']])+(s.mode==='date'?date('goal','Test date or finish date',from):`<div class="psub">${seg('pages',PAGES.map(x=>[x,x]))}</div>`),
    s.mode==='date'?(pc&&pc.over?`<span class="pwarn">That’s too soon to cover everything, even at ${MAXP} pages a day.</span> Pick a later date, fewer sections, or adult or peds only.`:`The plan sets your pages a day and adjusts if you miss some.${pc&&pc.keep?' The last 2 study days are kept for review.':''}`):'A protocol is never split, so a longer one gets its own day.')}
  ${f('Study days',seg('when',[['all','Every day'],['week','Pick days'],['shift','By shift']])+
    (s.when==='week'?`<div class="chipsrow psub" style="margin-bottom:0">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((x,i)=>`<button class="fchip psec1" data-pset="wd:${i}" aria-pressed="${s.wd.includes(i)}" style="--c:var(--xp)">${x}</button>`).join('')}</div>`:
     s.when==='shift'?`<div class="psub">${seg('cyc',Object.entries(SHIFTS))}</div>${date('st','First day of any shift you work')}<div class="psub">${seg('on',[['on','Study on shift'],['off','Study on days off']])}</div>`:''),'If you miss a study day, it waits for you.')}
  <details class="pmore" ${more?'open':''}><summary>More options</summary>
  ${f('Drugs a day',seg('drugs',NDRUGS.map(x=>[x,x||'None'])),'Drugs used on that day’s pages come up first.')}
  ${f('Order',seg('order',[['mix','Switch sections'],['book','One at a time']]),s.order==='mix'?'A different section most days. The ones you miss most come up sooner.':'Finish a section before the next one starts, in book order.')}</details>
  <p class="psum">${sum}</p>
  <button class="btn go" data-plan="save" style="width:100%" ${s.secs.length&&pc&&(pl||left.length)?'':'disabled'}>${pl?'Save changes':'Start my plan'}</button></div>`}

function start(set){S().plan={v:2,t:Date.now(),set,done:{},dr:{},n:0,day:null}}
const V=document.getElementById('view');
const redraw=sel=>{const y=scrollY;PQ.route();scrollTo(0,y);const b=document.querySelector(sel);if(b)b.focus({preventScroll:true})};
V.addEventListener('change',e=>{const k=e.target.dataset.pdate;if(k&&draft){draft[k]=e.target.value;redraw('#pd-'+k)}});
V.addEventListener('toggle',e=>{if(e.target.classList.contains('pmore'))more=e.target.open},true);
V.addEventListener('click',e=>{
  const t=e.target.closest('[data-plan],[data-pset]');if(!t)return;
  if(t.dataset.pset){const [k,v]=t.dataset.pset.split(':'),s=draft;if(!s)return;
    const flip=(l,x)=>l.includes(x)?l.filter(y=>y!==x):[...l,x];
    if(k==='sec')s.secs=flip(s.secs,v);else if(k==='wd')s.wd=flip(s.wd,+v);else s[k]=k==='pages'||k==='drugs'?+v:v;
    redraw(`[data-pset="${k}:${v}"]`);return}
  const i=t.dataset.plan.indexOf(':'),a=i<0?t.dataset.plan:t.dataset.plan.slice(0,i),id=i<0?'':t.dataset.plan.slice(i+1),pl=plan();
  if(a==='save'){const old=pl&&pl.day;if(pl){pl.set=draft;if(old&&!old.f){pl.day=null;const d=current(pl);if(d)for(const k of ids(d))if(old.r[k])d.r[k]=1}}else start(draft);
    draft=null;PQ.save();location.hash='plan';if(location.hash==='#plan')PQ.route();scrollTo(0,0)}
  else if(a==='read'){const x=item(id);opened(id);PQ.showPages(x.name,x.p[0],x.p[1])}
  else if(a==='drug'){opened(id);location.hash='drug/'+id}
  else if(a==='quiz')quiz();
  else if(a==='next'||a==='any'){if(a==='next')pl.day=null;pl.any=today();current(pl);PQ.save();PQ.route();scrollTo(0,0)}
  else if(a==='over'){if(!t.dataset.sure){t.dataset.sure=1;t.textContent='Tap again to start over';return}start(pl.set);PQ.save();PQ.route();scrollTo(0,0)}
});
/* leaving the setup page without saving drops the choices */
addEventListener('hashchange',e=>{if(!/^#plan/.test(location.hash))draft=null;
  // a drug or protocol opened from the plan links back to the plan
  if(/#plan$/.test(e.oldURL)&&/^#(drug|p)\//.test(location.hash)){const b=document.querySelector('#view p a');if(b&&b.textContent[0]==='←'){b.href='#plan';b.textContent='← Study plan'}}});

const st=document.createElement('style');st.textContent=`
.pcard{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px;align-items:center;margin-top:16px;padding:16px 18px;text-decoration:none;color:inherit;border-color:color-mix(in srgb,var(--xp) 45%,var(--line))}
.pcard:hover{border-color:var(--xp)}
.pcard .mi{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--xp) 20%,transparent);color:var(--xp)}.pcard .mi svg{width:26px;height:26px}
.pcard b{display:block;font-size:19px;font-weight:800;line-height:1.2}.pcard small{display:block;color:var(--mute);font-size:14px;margin-top:3px}
.pgo{font-weight:900;color:#0f1330;background:var(--xp);border-radius:999px;padding:6px 14px;white-space:nowrap}
.mode:has(.ptick){grid-template-columns:34px minmax(0,1fr) auto}
.ptick{width:34px;height:34px;border-radius:50%;border:2px solid var(--line);display:grid;place-items:center;font-weight:900;color:#0f1330}.ptick.on{background:var(--ok);border-color:var(--ok)}
.pdone{margin-top:16px;border-color:var(--ok)}.pdone p{margin:6px 0 0}.pdone .btn{margin-top:14px}
.pnext{display:grid;gap:8px}.pnext div{display:grid;grid-template-columns:64px minmax(0,1fr);gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px;font-size:15px}.pnext small{display:block;color:var(--mute);font-size:13.5px}
.pbtns{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}.pbtns a{text-decoration:none;color:inherit}
.pset{margin-bottom:22px}.pset h3{font-size:17px;font-weight:800;letter-spacing:0;margin-bottom:10px}.pset .note{margin:8px 0 0}.pset .seg{flex-wrap:wrap;border-radius:22px}.pset .seg button{min-height:40px;min-width:48px}
.fchip.psec1{min-height:42px}.fchip.psec1[aria-pressed=true]{background:var(--c);color:#0f1330}
.psum{font-weight:800;font-size:18px;margin:0 0 14px}
.pset input[type=date]{min-height:44px;padding:8px 12px;border-radius:12px;background:#0b0f26;border:1px solid var(--line);font-size:16px;font-weight:700;color-scheme:dark;max-width:100%}
.pset label{display:block;font-size:14px;color:var(--mute);font-weight:600;margin:10px 0 6px}.pset .psub{margin-top:10px}
.pmore{margin-bottom:22px}.pmore summary{cursor:pointer;font-weight:800;font-size:17px;padding:8px 0;min-height:44px}.pmore .pset{margin-top:12px}
.pwarn{color:var(--gold);font-weight:700}
.btn:disabled{opacity:.5}
`;document.head.appendChild(st);
X.views.plan=view;
window.PQPlan={home};
if(PQ.PROTOS().length)PQ.route();
})();
