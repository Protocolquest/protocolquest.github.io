/* Protocol Quest add-ons: ECG engine + rhythm game, arcade modes, destination game */
(function(){
const PQ=window.PQ;if(!PQ)return;
const {esc,shuffle,pick,svg}=PQ;
const X=window.PQX={views:{}};

/* ================= ECG ENGINE (synthetic training tracings) ================= */
const FS=250;
const g=(t,mu,sd,a)=>a*Math.exp(-((t-mu)**2)/(2*sd*sd));
const sig=(t,a,b,k=60)=>1/(1+Math.exp(-k*(t-a)))-1/(1+Math.exp(-k*(t-b)));
const BASE={I:{p:.1,q:.05,r:.8,s:.1,t:.25},II:{p:.15,q:.05,r:1.1,s:.15,t:.35},III:{p:.05,q:.05,r:.45,s:.2,t:.12},aVR:{p:-.12,q:0,r:.12,s:.8,t:-.3},aVL:{p:.05,q:.05,r:.4,s:.25,t:.1},aVF:{p:.1,q:.05,r:.75,s:.15,t:.22},
V1:{p:.07,q:0,r:.2,s:1.0,t:.1},V2:{p:.08,q:0,r:.35,s:1.3,t:.45},V3:{p:.08,q:0,r:.7,s:.9,t:.45},V4:{p:.08,q:.03,r:1.2,s:.5,t:.4},V5:{p:.08,q:.05,r:1.3,s:.25,t:.35},V6:{p:.08,q:.05,r:1.1,s:.1,t:.3}};
const LEADS=['I','II','III','aVR','aVL','aVF','V1','V2','V3','V4','V5','V6'];
function prof(lead,mods){
  const b=Object.assign({r2:0,st:0,delta:0,pr0:0,tsd:.045,swide:1},BASE[lead]);
  for(const m of mods||[])m(lead,b);
  return b;
}
const M={
 inf:(L,b)=>{if(['II','III','aVF'].includes(L)){b.st+=L==='III'?.32:.26;b.t+=.2}if(['I','aVL'].includes(L)){b.st-=.16;b.t-=.15}if(L==='V2')b.st-=.08},
 ant:(L,b)=>{const v={V1:.15,V2:.36,V3:.38,V4:.26};if(v[L]){b.st+=v[L];b.t+=.25;b.q=L!=='V4'?.25:b.q;b.r*=.6}if(['III','aVF'].includes(L))b.st-=.07},
 lat:(L,b)=>{if(['I','aVL','V5','V6'].includes(L)){b.st+=.22;b.t+=.15}if(['III','aVF'].includes(L)){b.st-=.16;b.t-=.1}},
 rbbb:(L,b)=>{if(L==='V1'||L==='V2'){b.r=.22;b.s=.35;b.r2=L==='V1'?.85:.55;b.t=-.2;b.st=-.05}if(['I','aVL','V5','V6'].includes(L)){b.s=.38;b.swide=2.6}},
 lbbb:(L,b)=>{if(['V1','V2','V3'].includes(L)){b.r=.06;b.s=1.5;b.swide=2.2;b.st+=.14;b.t=.4}if(['I','aVL','V5','V6'].includes(L)){b.q=0;b.s=0;b.r=1.2;b.r2=.9;b.st-=.1;b.t=-.28}if(L==='V4'){b.r=.4;b.s=.9;b.swide=1.8}},
 wpw:(L,b)=>{b.delta=Math.sign(b.r-b.s||1)*.32;b.q=0},
 hyperk:(L,b)=>{if(['II','aVF','V2','V3','V4','V5'].includes(L)){b.t=Math.abs(b.t)*2.6+.4;b.tsd=.026}b.p*=.4},
 peri:(L,b)=>{if(L==='aVR'){b.st-=.14;b.pr0=.06}else if(L!=='V1'){b.st+=.14;b.pr0=-.06}},
 vt:(L,b)=>{const pos={aVR:1.1,V1:-.9,V2:-1.2,V3:-1.3,V4:-1.2,V5:-1,V6:-.8,I:-.7,II:-.6,III:-.4,aVL:-.3,aVF:-.6};b.vt=pos[L];b.p=Math.abs(b.p)*.8}
};
/* beat waveform at lead profile b, beat {tb, pr, w, kind} */
function beatAt(t,bt,b){
  let v=0;const w=bt.w||1;
  if(bt.pr!=null&&bt.kind!=='v')v+=g(t,bt.tb-bt.pr+.05,.022,b.p*(bt.pAmp??1));
  if(b.pr0&&bt.pr!=null)v+=b.pr0*sig(t,bt.tb-bt.pr+.1,bt.tb-.005,90);
  if(bt.kind==='paced')v+=g(t,bt.tb-.008,.0025,1.6);
  if(bt.kind==='v'||bt.kind==='paced'){
    const a=b.vt??(bt.kind==='paced'?-.9:1.3)*(bt.sign||1);
    v+=g(t,bt.tb+.07,.035,a)+g(t,bt.tb+.33,.07,-a*.45);
    return v;
  }
  if(bt.delta||b.delta&&bt.wpw)v+=g(t,bt.tb+.0,.025,(b.delta||.3)*(bt.delta?1:1));
  v+=g(t,bt.tb+.01,.008,-b.q)+g(t,bt.tb+.03*w,.011*w,b.r)+g(t,bt.tb+.056*w,.012*w*b.swide,-b.s);
  if(b.r2)v+=g(t,bt.tb+.085*w,.014*w,b.r2);
  if(b.st)v+=b.st*sig(t,bt.tb+.065*w,bt.tb+.3,45);
  v+=g(t,bt.tb+.28+(w-1)*.06,b.tsd*(w>1.3?1.3:1),b.t*(bt.tAmp??1));
  return v;
}
/* rhythm specs -> event lists */
function series(start,dur,rr,jit=0){const a=[];let t=start;while(t<dur){a.push(t);t+=rr()*(1+(Math.random()-.5)*jit)}return a}
const RG={
 sinus:(o)=>({beats:series(.3,o.dur,()=>60/o.rate,.03).map(tb=>({tb,pr:o.pr||.16,w:o.w||1,wpw:o.wpw}))}),
 svt:(o)=>({beats:series(.2,o.dur,()=>60/o.rate,.005).map(tb=>({tb,pr:null,w:o.w||1}))}),
 af:(o)=>({beats:series(.25,o.dur,()=>o.lo+Math.random()*(o.hi-o.lo)).map(tb=>({tb,pr:null,w:o.w||1})),base:'af'}),
 flutter:(o)=>{const fw=.2,beats=[];let i=0;for(let t=.1;t<o.dur;t+=fw,i++){const ratio=o.vary?pick([2,2,3,4]):o.ratio;if(i%(o.vary?1:ratio)===0&&(!o.vary||Math.random()<1/ratio))beats.push({tb:t+.11,pr:null,w:1})}return {beats,base:'flutter'}},
 avb1:(o)=>RG.sinus(Object.assign({},o,{pr:.32})),
 w1:(o)=>{const beats=[],ps=[];const prs=[.16,.26,.34];let t=.3,k=0;while(t<o.dur){if(k===3){ps.push(t);k=0}else{beats.push({tb:t+prs[k]-.16,pr:prs[k],w:1});k++}t+=60/o.rate}return {beats,ps}},
 w2:(o)=>{const beats=[],ps=[];let t=.3,k=0;while(t<o.dur){if(k===o.drop-1){ps.push(t);k=0}else{beats.push({tb:t,pr:.18,w:1.4});k++}t+=60/o.rate}return {beats,ps}},
 avb3:(o)=>{const ps=series(.15,o.dur,()=>60/o.prate,.02);const beats=series(.55,o.dur,()=>60/o.vrate,.02).map(tb=>({tb,pr:null,w:o.w||1.7,kind:o.w>1.5?'v':undefined}));return {beats,ps}},
 junct:(o)=>({beats:series(.3,o.dur,()=>60/o.rate,.02).map(tb=>({tb,pr:.07,pAmp:-1.2,w:1}))}),
 idio:(o)=>({beats:series(.4,o.dur,()=>60/o.rate,.04).map(tb=>({tb,pr:null,kind:'v'}))}),
 vt:(o)=>({beats:series(.2,o.dur,()=>60/o.rate,.01).map(tb=>({tb,pr:null,kind:'v'})),ps:o.diss?series(.1,o.dur,()=>.85,.02):[]}),
 bigem:(o)=>{const beats=[];let t=.3,k=0;const rr=60/o.rate;while(t<o.dur){if(k%2===0){beats.push({tb:t,pr:.16,w:1});t+=rr*.6}else{beats.push({tb:t,pr:null,kind:'v'});t+=rr*1.4}k++}return {beats}},
 paced:(o)=>({beats:series(.3,o.dur,()=>60/o.rate,0).map(tb=>({tb,pr:null,kind:'paced'}))}),
 pac:(o)=>{const beats=[];let t=.3,k=0;const rr=60/o.rate;while(t<o.dur){const early=k===3||k===7;beats.push({tb:t,pr:.14,w:1,pAmp:early?.6:1});t+=early?rr*1.15:(k===2||k===6?rr*.62:rr);k++}return {beats}},
 vf:(o)=>({beats:[],base:o.fine?'vff':'vf'}),
 tdp:(o)=>({beats:[],base:'tdp'}),
 asys:(o)=>({beats:[],ps:o.pwave?series(.4,o.dur,()=>60/40):[],base:'flat'})
};
function sample(spec,lead,dur,mods,t0=0){
  const ev=RG[spec.g](Object.assign({dur:dur+t0+1},spec));
  const b=prof(lead,mods);const n=Math.round(dur*FS);const out=new Float32Array(n);
  const ph=[Math.random()*6,Math.random()*6,Math.random()*6,Math.random()*6];
  for(let i=0;i<n;i++){
    const t=t0+i/FS;let v=0;
    for(const bt of ev.beats){if(Math.abs(t-bt.tb)<.7)v+=beatAt(t,Object.assign({delta:spec.wpw?1:0},bt),Object.assign({},b,spec.wpw?{}:{delta:0}))}
    for(const pt of ev.ps||[])if(Math.abs(t-pt)<.2)v+=g(t,pt+.05,.022,b.p);
    const lf=(lead==='aVR'?-1:1)*(BASE[lead].r>BASE[lead].s?1:.6);
    if(ev.base==='af')v+=.045*Math.sin(2*Math.PI*6.3*t+ph[0])+.035*Math.sin(2*Math.PI*8.7*t+ph[1])+.02*Math.sin(2*Math.PI*11*t+ph[2]);
    if(ev.base==='flutter'){const x=((t-.1)/.2)%1;v+=-.18*lf*(x<.75?x/.75:1-(x-.75)/.25)+.09*lf}
    if(ev.base==='vf'||ev.base==='vff'){const a=ev.base==='vf'?.55:.12;v+=a*(Math.sin(2*Math.PI*4.6*t+ph[0])*.6+Math.sin(2*Math.PI*6.1*t+ph[1])*.4+Math.sin(2*Math.PI*3.3*t+ph[2])*.3)*(.7+.3*Math.sin(2*Math.PI*.4*t+ph[3]))}
    if(ev.base==='tdp')v+=1.2*Math.sin(2*Math.PI*3.8*t+ph[0])*Math.sin(2*Math.PI*t/2.6+ph[1]);
    v+=.012*Math.sin(2*Math.PI*.33*t+ph[3])+(Math.random()-.5)*.012;
    out[i]=v;
  }
  return out;
}
/* SVG rendering: 25 mm/s, 10 mm/mV; 1 mm = 4 px */
const PX=4;
function trace(arr,x0,y0){let d='';for(let i=0;i<arr.length;i+=2){const x=x0+(i/FS)*25*PX,y=y0-arr[i]*10*PX;d+=(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)}return d}
function grid(id){return `<defs><pattern id="s${id}" width="${PX}" height="${PX}" patternUnits="userSpaceOnUse"><path d="M${PX} 0V${PX}H0" fill="none" stroke="#f6b9c4" stroke-width=".4"/></pattern><pattern id="b${id}" width="${PX*5}" height="${PX*5}" patternUnits="userSpaceOnUse"><rect width="${PX*5}" height="${PX*5}" fill="url(#s${id})"/><path d="M${PX*5} 0V${PX*5}H0" fill="none" stroke="#ec8597" stroke-width=".9"/></pattern></defs>`}
let gid=0;
X.strip=function(spec,opts={}){
  const dur=opts.dur||6,id=++gid,W=dur*25*PX,H=opts.h||150;
  const lead=spec.lead||'II';const a=sample(spec,lead,dur,spec.mods||[]);
  return `<svg class="ecg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="ECG strip">${grid(id)}<rect width="${W}" height="${H}" fill="${opts.dark?'#03140a':'#fff5f6'}"/>${opts.dark?'':`<rect width="${W}" height="${H}" fill="url(#b${id})"/>`}<path d="${trace(a,0,H*.62)}" fill="none" stroke="${opts.dark?'#69ff9e':'#141414'}" stroke-width="${opts.dark?1.8:1.3}" stroke-linejoin="round"/><text x="6" y="16" font-size="13" font-weight="700" fill="${opts.dark?'#69ff9e':'#333'}">${lead}</text></svg>`;
};
X.twelve=function(spec){
  const id=++gid,cw=2.5*25*PX,rh=130,W=cw*4,H=rh*4;
  const order=[['I','aVR','V1','V4'],['II','aVL','V2','V5'],['III','aVF','V3','V6']];
  let paths='';
  order.forEach((row,ri)=>row.forEach((L,ci)=>{const a=sample(spec,L,2.5,spec.mods||[],ci*2.5);paths+=`<path d="${trace(a,ci*cw,ri*rh+rh*.6)}" fill="none" stroke="#141414" stroke-width="1.2"/><text x="${ci*cw+6}" y="${ri*rh+18}" font-size="15" font-weight="700" fill="#333">${L}</text>${ci?`<path d="M${ci*cw} ${ri*rh+rh*.45}v30" stroke="#141414" stroke-width="1.4"/>`:''}`}));
  const r=sample(spec,'II',10,spec.mods||[]);paths+=`<path d="${trace(r,0,3*rh+rh*.6)}" fill="none" stroke="#141414" stroke-width="1.2"/><text x="6" y="${3*rh+18}" font-size="15" font-weight="700" fill="#333">II</text>`;
  return `<div class="scroll"><svg class="ecg12" viewBox="0 0 ${W} ${H}" role="img" aria-label="12-lead ECG">${grid(id)}<rect width="${W}" height="${H}" fill="#fff5f6"/><rect width="${W}" height="${H}" fill="url(#b${id})"/>${paths}</svg></div>`;
};

/* rhythm library: answer name, difficulty, spec, teaching point, CFD action */
const R=[
 {id:'nsr',n:'Normal sinus rhythm',d:1,s:()=>({g:'sinus',rate:62+Math.random()*30}),why:'Regular, 60–100, upright P before every narrow QRS, PR 0.12–0.20 s.',cfd:'No rhythm-specific treatment.'},
 {id:'sb',n:'Sinus bradycardia',d:1,s:()=>({g:'sinus',rate:38+Math.random()*14}),why:'Sinus rhythm under 60: every P conducts with a normal PR.',cfd:'Symptomatic and < 50: Bradycardia protocol (p. 84).'},
 {id:'st',n:'Sinus tachycardia',d:1,s:()=>({g:'sinus',rate:108+Math.random()*28,pr:.14}),why:'Sinus rhythm over 100 with visible P waves; rate usually < 150 in adults; treat the cause.',cfd:'Find the cause: fever, pain, hypovolemia, hypoxia.'},
 {id:'vf',n:'Ventricular fibrillation (coarse)',d:1,s:()=>({g:'vf'}),why:'Chaotic, no identifiable QRS complexes.',cfd:'Defibrillate 360 J, CPR, epi + bicarb (p. 80).'},
 {id:'as',n:'Asystole',d:1,s:()=>({g:'asys'}),why:'Flat line: confirm in two leads and check gain and connections.',cfd:'CPR, epinephrine, no shock (p. 80).'},
 {id:'vt',n:'Monomorphic ventricular tachycardia',d:1,s:()=>({g:'vt',rate:150+Math.random()*50}),why:'Fast, regular, wide (≥ 0.12 s), uniform complexes with no preceding P waves.',cfd:'Pulse: WCT protocol (p. 92). Pulseless: defibrillate.'},
 {id:'svt',n:'SVT',d:2,s:()=>({g:'svt',rate:170+Math.random()*50}),why:'Regular narrow-complex tachycardia, usually > 150 with no visible P waves.',cfd:'Vagal → adenosine 12 mg (p. 90).'},
 {id:'af',n:'Atrial fibrillation (controlled)',d:2,s:()=>({g:'af',lo:.6,hi:1.15}),why:'Irregularly irregular narrow QRS, no P waves, wavy fibrillatory baseline.',cfd:'Treat when sustained > 120 (p. 90).'},
 {id:'afr',n:'Atrial fibrillation with RVR',d:2,s:()=>({g:'af',lo:.32,hi:.55}),why:'Irregularly irregular, fast (> 100) and no P waves.',cfd:'Sustained > 120: diltiazem 20 mg (10 mg if ≥ 60), SBP ≥ 90 (p. 90).'},
 {id:'afl',n:'Atrial flutter',d:2,s:()=>({g:'flutter',ratio:pick([2,4])}),why:'Sawtooth flutter waves at about 300/min with fixed conduction (2:1 = 150, 4:1 = 75).',cfd:'NCT / AF-RVR protocol (p. 90).'},
 {id:'avb1',n:'1st-degree AV block',d:2,s:()=>({g:'avb1',rate:64+Math.random()*16}),why:'Sinus rhythm with constant PR > 0.20 s; every P conducts.',cfd:'Usually no treatment.'},
 {id:'jx',n:'Junctional rhythm',d:2,s:()=>({g:'junct',rate:44+Math.random()*14}),why:'Regular, 40–60, narrow QRS with absent or inverted P waves close to the QRS.',cfd:'Symptomatic < 50: Bradycardia protocol (p. 84).'},
 {id:'idio',n:'Idioventricular rhythm',d:2,s:()=>({g:'idio',rate:28+Math.random()*10}),why:'Slow (20–40), wide QRS, no P waves: a ventricular escape rhythm.',cfd:'Pulseless: PEA (p. 80). Pulse, symptomatic and < 50: Bradycardia protocol (p. 84).'},
 {id:'big',n:'Sinus rhythm with PVC bigeminy',d:2,s:()=>({g:'bigem',rate:72}),why:'Every other beat is an early, wide PVC followed by a pause.',cfd:'Treat the patient and the cause.'},
 {id:'pace',n:'Ventricular paced rhythm',d:2,s:()=>({g:'paced',rate:70}),why:'Pacer spike before each wide QRS at a fixed rate.',cfd:'Check capture with a pulse.'},
 {id:'pac',n:'Sinus rhythm with PACs',d:2,s:()=>({g:'pac',rate:78}),why:'Early beats with a different-looking P wave and a narrow QRS; no full compensatory pause.',cfd:'Usually benign.'},
 {id:'w1',n:'2nd-degree AV block type I (Wenckebach)',d:3,s:()=>({g:'w1',rate:80}),why:'PR lengthens beat to beat until a P wave drops; grouped beating.',cfd:'Symptomatic < 50: no atropine in 2nd- or 3rd-degree block; consider pacing early (p. 84).'},
 {id:'w2',n:'2nd-degree AV block type II',d:3,s:()=>({g:'w2',rate:80,drop:pick([3,4])}),why:'Constant PR with sudden non-conducted P waves; often wide QRS.',cfd:'Do not use atropine; consider pacing early (p. 84).'},
 {id:'avb3',n:'3rd-degree (complete) AV block',d:3,s:()=>({g:'avb3',prate:84,vrate:36,w:1.8}),why:'P waves march through at their own rate; slow wide escape; no relationship between P and QRS.',cfd:'No atropine; pace at 60 (p. 84).'},
 {id:'tdp',n:'Torsades de pointes',d:3,s:()=>({g:'tdp'}),why:'Polymorphic VT whose amplitude twists around the baseline.',cfd:'Magnesium 2 g (p. 90/80).'},
 {id:'vff',n:'Fine ventricular fibrillation',d:3,s:()=>({g:'vf',fine:1}),why:'Low-amplitude chaotic waves. Not asystole: turn up the gain and check another lead.',cfd:'Shockable: defibrillate 360 J (p. 80).'},
 {id:'pwa',n:'P-wave asystole (ventricular standstill)',d:3,s:()=>({g:'asys',pwave:1}),why:'P waves with no QRS complexes at all.',cfd:'Pulseless: asystole/PEA branch (p. 80).'},
 {id:'wpw',n:'WPW (pre-excitation)',d:3,s:()=>({g:'sinus',rate:74,pr:.09,w:1.25,wpw:1,mods:[M.wpw]}),why:'Short PR (< 0.12 s), slurred delta-wave upstroke, slightly wide QRS.',cfd:'Tachycardia with WPW: amiodarone 150 mg over 10 min. Adenosine and diltiazem are contraindicated (p. 90).'},
 {id:'aflv',n:'Atrial flutter, variable block',d:3,s:()=>({g:'flutter',vary:1}),why:'Sawtooth flutter waves with changing conduction, so the rhythm is irregular. Look for the flutter waves to tell it from AF.',cfd:'NCT / AF-RVR protocol (p. 90).'}
];
const T12=[
 {id:'n12',n:'Normal 12-lead',d:2,s:()=>({g:'sinus',rate:72}),why:'Normal axis, narrow QRS, R-wave progression across V1–V6, no ST changes.',cfd:'—'},
 {id:'inf',n:'Inferior STEMI',d:2,s:()=>({g:'sinus',rate:68,mods:[M.inf]}),why:'ST elevation in II, III, aVF (III > II) with reciprocal depression in I and aVL.',cfd:'STEMI ≥ 1 mm in 2 contiguous leads. Inferior: hold nitro (p. 86).'},
 {id:'ant',n:'Anterior STEMI',d:2,s:()=>({g:'sinus',rate:88,mods:[M.ant]}),why:'ST elevation V1–V4 with loss of R-wave height.',cfd:'Code STEMI, aspirin, nitro if SBP ≥ 90 (p. 86).'},
 {id:'lat',n:'Lateral STEMI',d:3,s:()=>({g:'sinus',rate:80,mods:[M.lat]}),why:'ST elevation in I, aVL, V5, V6 with reciprocal depression in III and aVF.',cfd:'Code STEMI (p. 86).'},
 {id:'rbbb',n:'Right bundle branch block',d:3,s:()=>({g:'sinus',rate:74,w:1.55,mods:[M.rbbb]}),why:'QRS ≥ 0.12, rSR′ “rabbit ears” in V1, and a wide slurred S in I and V6.',cfd:'Not a STEMI equivalent by itself.'},
 {id:'lbbb',n:'Left bundle branch block',d:3,s:()=>({g:'sinus',rate:78,w:1.7,mods:[M.lbbb]}),why:'QRS ≥ 0.12, deep wide QS in V1, broad notched R in I and V6, and discordant ST/T changes.',cfd:'Can mask STEMI: treat the patient.'},
 {id:'wpw12',n:'WPW pattern',d:3,s:()=>({g:'sinus',rate:76,pr:.09,w:1.3,wpw:1,mods:[M.wpw]}),why:'Short PR with delta waves in multiple leads and a slightly widened QRS.',cfd:'Avoid adenosine and diltiazem if tachycardic; use amiodarone (p. 90).'},
 {id:'hk',n:'Hyperkalemia (peaked T waves)',d:3,s:()=>({g:'sinus',rate:70,mods:[M.hyperk]}),why:'Tall, narrow, tented T waves (most obvious in V2–V4) with flattened P waves.',cfd:'Arrest with hyperkalemia/renal history: calcium chloride 1 g (p. 80).'},
 {id:'peri',n:'Pericarditis',d:3,s:()=>({g:'sinus',rate:96,mods:[M.peri]}),why:'Diffuse concave ST elevation with PR depression; aVR shows ST depression and PR elevation; no reciprocal changes.',cfd:'Not a STEMI pattern, but treat as chest pain.'},
 {id:'svta',n:'SVT with aberrancy (RBBB)',d:3,s:()=>({g:'svt',rate:176,w:1.55,mods:[M.rbbb]}),why:'Regular wide tachycardia with a typical RBBB shape (rSR′ in V1, normal axis, no AV dissociation). The textbook clue for aberrancy.',cfd:'CFD WCT protocol: assume VT and treat as VT (p. 93).'},
 {id:'vt12',n:'Ventricular tachycardia',d:3,s:()=>({g:'vt',rate:170,diss:1,mods:[M.vt]}),why:'Very wide regular complexes, negative concordance V1–V6, a positive aVR (northwest axis), and dissociated P waves.',cfd:'WCT protocol: amiodarone 150 mg over 10 min if stable (p. 92).'}
];
const CONF={nsr:['sb','st','avb1','pac'],sb:['nsr','jx','avb1','w1'],st:['svt','nsr','afl','afr'],svt:['st','afl','afr','vt'],af:['afr','aflv','pac','nsr'],afr:['af','svt','aflv','st'],afl:['aflv','af','svt','st'],aflv:['afl','af','afr','w1'],avb1:['nsr','w1','w2','sb'],jx:['sb','idio','avb3','pwa'],idio:['jx','avb3','vt','pwa'],big:['pac','vt','pace','afr'],pace:['idio','vt','big','avb3'],pac:['big','af','nsr','w1'],w1:['w2','avb3','avb1','pac'],w2:['w1','avb3','avb1','pwa'],avb3:['w2','w1','idio','jx'],vt:['svt','tdp','vf','idio'],tdp:['vf','vt','vff','afr'],vf:['vff','tdp','vt','as'],vff:['as','vf','pwa','tdp'],as:['vff','pwa','idio','vf'],pwa:['as','avb3','w2','vff'],wpw:['avb1','nsr','big','pace'],
 n12:['inf','peri','rbbb'],inf:['lat','peri','ant'],ant:['peri','lbbb','inf'],lat:['inf','peri','ant'],rbbb:['lbbb','svta','wpw12'],lbbb:['rbbb','ant','vt12'],wpw12:['lbbb','rbbb','n12'],hk:['ant','peri','n12'],peri:['inf','ant','hk'],svta:['vt12','rbbb','lbbb'],vt12:['svta','lbbb','rbbb']};
const ALL={};[...R,...T12].forEach(r=>ALL[r.id]=r);
X.rhythmSVG=(id,opts={})=>{const r=ALL[id];if(!r)return '';const sp=r.s();if(opts.rate&&sp.rate)sp.rate=opts.rate;return T12.includes(r)&&!opts.strip?X.twelve(sp):X.strip(sp,opts)};

function rhythmQs(kind,diff,n=10){
  const pool=(kind==='12'?T12:R).filter(r=>diff==='mix'?true:r.d===+diff);
  const qs=[];const src=shuffle(pool);
  for(let i=0;i<n;i++){const r=src[i%src.length];
    const conf=(CONF[r.id]||[]).map(id=>ALL[id]).filter(Boolean);const extra=shuffle((kind==='12'?T12:R).filter(x=>x.id!==r.id&&!conf.includes(x)));
    const opts=shuffle([r,...conf.slice(0,3),...extra].slice(0,4));
    const sp=r.s();
    qs.push({q:kind==='12'?'Interpret this 12-lead.':'Interpret this rhythm (lead II, 6-second strip).',html:kind==='12'?X.twelve(sp):X.strip(sp),o:opts.map(x=>x.n),c:[opts.indexOf(r)],x:r.why+(/p\. ?\d/.test(r.cfd)?' CFD: '+r.cfd:/\w/.test(r.cfd)?' General EMS practice, not CFD: '+r.cfd:''),src:'ecg',color:'var(--card)'});}
  return qs;
}

/* ================= DESTINATION ================= */
let DEST=null;fetch('App/dest.json').then(r=>r.json()).then(d=>DEST=d).catch(()=>{});
const VIG={
 'Pediatric medical':['6-year-old with fever, vomiting and dehydration','10-year-old with an asthma attack, improving after nebs','3-year-old with a febrile seizure, now post-ictal'],
 'Pediatric trauma':['8-year-old struck by a car with a deformed femur','12-year-old trampoline fall, head injury, GCS 13','5-year-old dog bite to the face with active bleeding'],
 'Pediatric burns':['4-year-old with scald burns to the chest and both arms','11-year-old with a flash burn to the face and hands from a firework'],
 'Obstetrical emergencies':['34 weeks pregnant with heavy vaginal bleeding','36 weeks pregnant, BP 168/104 with a headache and blurred vision','Eclamptic seizure 2 weeks postpartum'],
 'Major trauma':['GSW to the head (Level I: penetrating trauma to the head)','Stab wound to the neck (Level I)','MVC driver intubated in the field (Level I)','Fall from 20 ft with an unstable pelvis (Level II)','Abdominal GSW with SBP 82 (Level I)'],
 'Minor trauma':['Ground-level fall with an isolated closed wrist fracture','Forearm laceration with bleeding controlled, stable vitals','Low-speed MVC with neck pain, stable vitals and a normal exam'],
 'Amputations':['Traumatic amputation of the hand in a table saw','Partial amputation of the forearm in farm machinery'],
 'Major burns':['House fire victim with 35% TBSA partial and full thickness burns','Industrial burn, 25% TBSA with a secured airway'],
 'Minor burns':['Adult with a 2% TBSA partial-thickness burn to the hand from a stove','Small grease burn to the forearm, < 5% TBSA, normal vitals'],
 'Adult medical':['Adult with pneumonia symptoms and fever','Adult with abdominal pain and normal vitals','Adult hypoglycemic who refuses to stay home after D10'],
 'STEMI':['Inferior STEMI on the 12-lead','Anterior STEMI with ST elevation V1–V4'],
 'Comprehensive stroke':['Suspected stroke; the stroke screen points to a comprehensive stroke center'],
 'Primary stroke':['Suspected stroke; a primary stroke center is appropriate'],
 'LVAD':['LVAD patient with a low-flow alarm and dizziness','LVAD patient with a fall and a driveline injury']};
function destQ(){
  if(!DEST)return null;
  const col=pick(DEST.cols),ci=DEST.cols.indexOf(col);const H=Object.entries(DEST.hosp);
  const first=H.filter(([,v])=>v[ci]===1).map(([h])=>h),second=H.filter(([,v])=>v[ci]===2).map(([h])=>h),no=H.filter(([,v])=>v[ci]===0).map(([h])=>h);
  const vig=pick(VIG[col]);
  if(Math.random()<.6||!second.length){
    const c=shuffle(first).slice(0,Math.min(3,first.length)),d=shuffle(no).slice(0,6-c.length);const o=shuffle([...c,...d]);
    return {multi:1,q:`${vig}. Which hospitals are FIRST-CHOICE destinations?`,sub:'Category: '+col,o,c:o.map((x,i)=>c.includes(x)?i:-1).filter(i=>i>=0),x:`${col} first choice: ${first.join(', ')}.${second.length?' Appropriate but not first choice (√2): '+second.join(', ')+'.':''}${first.concat(second).some(h=>DEST.cam.includes(h))?' Baylor Medical Dallas and Parkland: consider air medical.':''}`,src:'cfd',color:'var(--pol)'};
  }
  const h=pick([...first,...second,...shuffle(no).slice(0,2)]);const v=DEST.hosp[h][ci];
  const o=['First-choice destination','Appropriate, but not first choice','Not an appropriate destination'];
  return {q:`${vig}. Is ${h} an appropriate destination?`,sub:'Category: '+col,o,c:[v===1?0:v===2?1:2],x:`${h} for ${col}: ${o[v===1?0:v===2?1:2]}.${DEST.cam.includes(h)&&v?' Consider air medical.':''}`,src:'cfd',color:'var(--pol)'};
}
X.destQs=n=>()=>{const a=[];for(let i=0;i<n*3&&a.length<n;i++){const q=destQ();if(q&&!a.some(x=>x.q===q.q))a.push(q)}return a};

/* ================= ARCADE ================= */
let src='all',age='all';
function pool(){
  let cards;
  if(src==='pharm')cards=PQ.DRUGS().flatMap(d=>PQ.drugCards(d));
  else cards=PQ.PROTOS().filter(p=>(src==='all'||p.sec===src)&&(age==='all'||!p.age||p.age===age)).flatMap(p=>p.cards);
  return cards.filter(c=>c.a&&c.a.length<=70&&c.q.length<=140);
}
const MODES=[
 {id:'ast',n:'Blast',d:'Fly the ship, dodge the rocks and shoot the one with the right answer.',ic:'bolt',c:'#7cf3ff'},
 {id:'match',n:'Match Up',d:'Pair 6 questions with their answers as fast as you can. Wrong pairs add +2 s.',ic:'cards',c:'#ff6bd6'},
 {id:'swipe',n:'True or False Rush',d:'45 seconds. Is this the right answer? Streaks multiply your points.',ic:'quiz',c:'#3ddc84'},
 {id:'dest',n:'Destination Dash',d:'Patient → hospital. Pick first-choice destinations from the CFD approved hospital list.',ic:'siren',c:'#c0c6e0'},
 {id:'order',n:'Treatment Order',d:'Build the treatment sequence for a real protocol branch, first move to last. Hard mode slips in a step that doesn\'t belong.',ic:'list',c:'#ffd23f'},
 {id:'chart',n:'Destination Chart',d:'The Policy 3 hospital chart with every box blank. Fill in √, √2 or ✗ yourself, then check it.',ic:'shield',c:'#c0c6e0'},
 {id:'rush',n:'Rhythm Rush',d:'60 seconds of rhythm strips. Wrong answers cost 3 seconds.',ic:'heart',c:'#ff5a6a'}
];
function tileM(m,st){return `<button class="tile" data-mode="${m.id}" style="--c:${m.c}"><div class="ic">${svg(m.ic)}</div><h3>${esc(m.n)}</h3><div class="meta">${esc(m.d)}</div><div class="meta">${m.id==='chart'?'Best: '+(st.arcade?.chart_full??'—')+(st.arcade?.chart_full!=null?'%':''):m.id==='dest'?'12 hospitals · patient → destination':m.id==='rush'?'Best: '+(st.arcade?.rush_all??st.arcade?.rush??'—'):m.id==='order'?'Best: '+(st.arcade?.['order_'+src]??'—')+' · '+flowPool().length+' protocols':'Best: '+(st.arcade?.[m.id+'_'+src]??'—')}</div></button>`}
const MM=id=>MODES.find(m=>m.id===id);
X.views.practice=()=>{
  const n=pool().length;const st=PQ.S();
  const grp=(h,sub,body,c)=>`<section class="pgrp" style="--c:${c}"><h2 class="sec">${h} <small>${sub}</small></h2>${body}</section>`;
  return `<div class="band" style="--c:#7cf3ff"><div><h1>Practice</h1><p>Every game in one place, grouped by the skill it trains.</p></div></div>
  ${grp('Recall','Know the protocol facts',`<div class="chipsrow">${[['all','All protocols'],...PQ.SECS.map(s=>[s.id,s.name]),['pharm','Pharmacology']].map(([k,l])=>`<button class="fchip" data-asrc="${k}" aria-pressed="${src===k}">${esc(l)}</button>`).join('')}</div>
  ${src!=='pharm'?`<div class="seg" role="group" style="--c:#7cf3ff">${[['all','All ages'],['A','Adult'],['P','Peds']].map(([k,l])=>`<button data-aage="${k}" aria-pressed="${age===k}">${l}</button>`).join('')}</div>`:''}
  <p class="note">${n} cards in this deck</p><div class="tiles" style="margin-top:12px">${['ast','match','swipe'].map(id=>tileM(MM(id),st)).join('')}</div>`,'#7cf3ff')}
  ${grp('Sequencing','Think in the right order',`<div class="tiles">${tileM(MM('order'),st)}</div>`,'#3ddc84')}
  ${grp('Rhythms','3-lead strips and 12-leads, drawn fresh every round',`<div class="drills">${[['1','3-lead · Basic','NSR, brady, tach, VF, VT, asystole'],['2','3-lead · Intermediate','AF, flutter, blocks, junctional, PVCs, paced'],['3','3-lead · Hard','Wenckebach vs Mobitz II, complete block, torsades, fine VF, WPW'],['mix','3-lead · Mixed','Everything']].map(([k,a,b])=>`<button class="drill" data-rq="3:${k}">${a}<small>${b}</small></button>`).join('')}${[['2','12-lead · Core','Normal, inferior and anterior STEMI'],['3','12-lead · Hard','Lateral STEMI, BBBs, WPW, hyperK, pericarditis, SVT w/ aberrancy vs VT'],['mix','12-lead · Mixed','All 12-lead patterns']].map(([k,a,b])=>`<button class="drill" data-rq="12:${k}">${a}<small>${b}</small></button>`).join('')}</div><div class="tiles" style="margin-top:12px">${tileM(MM('rush'),st)}</div><p class="note">Simulated tracings for training. Practise on real strips too.</p>`,'#ff5a6a')}
  ${grp('Transport','Pick the right hospital',`<div class="tiles">${tileM(MM('chart'),st)}${tileM(MM('dest'),st)}</div>`,'#b980ff')}
  ${grp('Dosing','Weight-based peds math under the clock',`<div class="tiles"><button class="tile" data-go="rapid" style="--c:#ffb347"><div class="ic">${svg('clock')}</div><h3>Rapid Fire</h3><div class="meta">60 seconds of random kids, real CFD mg/kg doses and caps. Wrong answers cost 3 seconds.</div><div class="meta">Best: ${st.stats?.rapidBest??0}</div></button></div>`,'#ffb347')}`;
};
document.getElementById('view').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;const ds=t.dataset;
  if(ds.asrc){src=ds.asrc;PQ.route();return}
  if(ds.aage){age=ds.aage;PQ.route();return}
  if(ds.rq){const [k,d]=ds.rq.split(':');PQ.startQuiz(k==='12'?'12-lead':'Rhythm strips','var(--card)',()=>rhythmQs(k,d,k==='12'?8:10));return}
  if(ds.mode){const m=ds.mode;
    if(m==='dest'){PQ.startQuiz('Destination Dash','var(--pol)',X.destQs(10),{noHearts:0});return}
    if(m==='rush')return startRush();
    if(m==='order')return orderMenu('all');
    if(m==='chart')return chartMenu();
    const cards=pool();if(cards.length<8){PQ.toast('cards','Pick a bigger deck for this game');return}
    if(m==='ast')return startAst(cards);if(m==='match')return startMatch(cards);if(m==='swipe')return startSwipe(cards);}
});
function best(key,score,higher=true){const st=PQ.S();st.arcade=st.arcade||{};const k=key+'_'+src;const old=st.arcade[k];if(old==null||(higher?score>old:score<old)){st.arcade[k]=score;PQ.save();return true}return false}
const distract=(card,cards,n=3)=>{const wr=PQ.written(card,n);if(wr)return wr;const home=cards.filter(c=>c.id!==card.id&&c.a!==card.a);return PQ.buildDis(card.a,shuffle(home).slice(0,40),n)};

/* ---- Blast: fly the ship, shoot the rock carrying the right answer ---- */
(function(){if(document.getElementById('pq-blast-css'))return;const st=document.createElement('style');st.id='pq-blast-css';st.textContent=`
.bl0{position:fixed;inset:0;display:flex;flex-direction:column;gap:8px;max-width:900px;margin:0 auto;padding:calc(8px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none}
.blh{display:flex;align-items:center;gap:10px}.blh .x{flex:none;width:44px;height:44px;border-radius:12px;background:var(--panel);border:1px solid var(--line);display:grid;place-items:center;font-weight:900}.blh .x svg{width:20px;height:20px}
.blh b{font-size:24px;font-weight:900;font-variant-numeric:tabular-nums}.blh .mx{color:var(--gold);font-weight:900;font-size:15px}.blh .lv{margin-left:auto;display:flex;gap:5px}.blh .lv svg{width:17px;height:20px}
.blq{font-weight:800;font-size:16.5px;line-height:1.28;text-wrap:balance;min-height:2.56em;display:flex;align-items:center}
.blf{position:relative;flex:1 1 auto;min-height:170px;border-radius:18px;overflow:hidden;background:#050716;border:1px solid var(--line)}
.blf canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.blo{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:10px;text-align:center;padding:16px;background:rgba(5,7,22,.86);overflow:auto}.blo[hidden]{display:none}
.blo h2{font-size:30px;font-weight:900;margin:0}.blo p{margin:0;max-width:34em;font-size:15.5px;font-weight:600;color:#d5daf8;line-height:1.4}.blo .btn{min-width:170px;margin-top:4px}
.bla{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.bla div{display:flex;gap:8px;align-items:center;background:var(--bg2);border:2px solid var(--line);border-radius:12px;padding:6px 9px;font-weight:700;font-size:14px;line-height:1.22;min-height:44px;overflow-wrap:anywhere}
.bla i{flex:none;font-style:normal;font-weight:900;font-size:17px;color:#7cf3ff;width:1.05em;text-align:center}
.bla .ok{border-color:var(--ok);background:color-mix(in srgb,var(--ok) 18%,var(--bg2))}.bla .no{border-color:var(--bad);opacity:.5;text-decoration:line-through}
.blc{display:grid;grid-template-columns:1fr 1fr .8fr 1fr 1.25fr;gap:7px}
.blc button{min-height:62px;border-radius:16px;background:var(--panel);border:1px solid var(--line);font-weight:900;font-size:14px;display:grid;place-content:center;justify-items:center;gap:1px;touch-action:none;-webkit-user-select:none;user-select:none}
.blc svg{width:24px;height:24px}.blc .fire{background:#ff5a6a;color:#0f1330;border-color:transparent}.blc button.dn{filter:brightness(1.45)}
@media(max-height:620px){.blq{font-size:15px;min-height:0}.blc button{min-height:50px}.bla div{font-size:13px;min-height:36px;padding:4px 8px}}
@media(max-height:480px) and (min-width:560px){.bla{grid-template-columns:repeat(4,1fr)}}
`;document.head.appendChild(st)})();
function startAst(cards){
  const TAU=Math.PI*2,R=(a,b)=>a+Math.random()*(b-a),C='#7cf3ff';
  const G={type:'x',cards,pts:0,right:0,xp:0,streak:0,lives:3,wave:0,on:false,over:false};
  G.stop=()=>{cancelAnimationFrame(G.raf);clearTimeout(G.tm);ro.disconnect();removeEventListener('keydown',kd,true);removeEventListener('keyup',ku,true);removeEventListener('blur',blur);document.removeEventListener('visibilitychange',vis)};
  PQ.setG(G);
  const shipSVG='<svg viewBox="0 0 17 20" aria-hidden="true"><path d="M8.5 1L16 19 8.5 15 1 19z" fill="none" stroke="#7cf3ff" stroke-width="2" stroke-linejoin="round"/></svg>';
  const ic=(d)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  PQ.openPlay(`<div class="bl0"><div class="blh"><button class="x" data-act="quit" aria-label="Quit">${svg('x')}</button><b id="blP">0</b><span class="mx" id="blM"></span><span class="lv" id="blL"></span><button class="x" id="blPause" aria-label="Pause">❚❚</button></div>
  <div class="blq" id="blQ" aria-live="polite"></div><div class="blf" id="blF"><canvas id="blC"></canvas><div class="blo" id="blO"></div></div><div class="bla" id="blA"></div>
  <div class="blc" id="blB"><button data-k="l" aria-label="Turn left">${ic('<path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/>')}</button><button data-k="r" aria-label="Turn right">${ic('<path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6"/>')}</button><button data-k="w" aria-label="Warp to a random spot">Warp</button><button data-k="u" aria-label="Thrust">${ic('<path d="M12 20V5M5 12l7-7 7 7"/>')}Thrust</button><button class="fire" data-k="f" aria-label="Fire">Fire</button></div></div>`);
  const $=id=>document.getElementById(id),F=$('blF'),cv=$('blC'),x=cv.getContext('2d'),O=$('blO');
  let W=300,H=300,last=0,fireT=0;const key={};
  let ship={x:0,y:0,vx:0,vy:0,a:-Math.PI/2,inv:0,dead:0},aim=null,rocks=[],shots=[],bits=[],ufo=null,ufoT=0,stars=[];
  function size(){const r=F.getBoundingClientRect();if(!r.width)return;const ow=W,oh=H,d=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;cv.width=Math.round(W*d);cv.height=Math.round(H*d);x.setTransform(d,0,0,d,0,0);
    [ship,...rocks,...shots,...(ufo?[ufo]:[])].forEach(o=>{o.x*=W/ow;o.y*=H/oh});if(!stars.length)stars=Array.from({length:50},()=>[Math.random(),Math.random(),R(.15,.6)]);draw()}
  const spd=()=>Math.min(1+G.wave*.05,2.1),k=()=>Math.max(.8,Math.min(1.25,Math.sqrt(W*H)/400));
  const RAD={ans:27,mid:19,sm:11};
  function rock(t,px,py,v,dir,ltr){const n=11,s=Array.from({length:n},()=>R(.8,1.12));return{t,x:px,y:py,vx:Math.cos(dir)*v,vy:Math.sin(dir)*v,r:RAD[t]*k(),s,a:0,sp:R(-.5,.5),ltr}}
  function edge(){let p,g=0;do{p=Math.random()<W/(W+H)?[R(0,W),Math.random()<.5?0:H]:[Math.random()<.5?0:W,R(0,H)]}while(gap(p[0],p[1],ship)<Math.min(W,H)*.36&&g++<30);return p}
  /* distance on a field whose edges wrap around */
  const wd=(a,b,L)=>{let d=(a-b)%L;if(d>L/2)d-=L;if(d<-L/2)d+=L;return d};
  const gap=(px,py,o)=>Math.hypot(wd(px,o.x,W),wd(py,o.y,H));
  function hud(){$('blP').textContent=G.pts.toLocaleString();const m=mult();$('blM').textContent=m>1?'×'+m:'';$('blL').innerHTML=shipSVG.repeat(Math.max(0,G.lives));$('blL').setAttribute('aria-label',G.lives+' ships left')}
  const mult=()=>G.streak>=8?4:G.streak>=5?3:G.streak>=2?2:1;
  function next(){let card,g=0;do card=pick(G.cards);while(G.cur&&card===G.cur.card&&g++<9);
    const o=shuffle([card.a,...distract(card,G.cards)]);G.wave++;G.cur={card,o,c:o.indexOf(card.a),out:new Set(),missed:false,done:false};
    $('blQ').textContent=card.q;legend();rocks=rocks.filter(r=>r.t!=='ans');
    o.forEach((_,i)=>{const[a,b]=edge();rocks.push(rock('ans',a,b,R(17,27)*spd()*k(),R(0,TAU),i))});
    for(let i=0;i<Math.min(3,Math.floor(G.wave/4))&&rocks.length<12;i++){const[a,b]=edge();rocks.push(rock('mid',a,b,R(26,40)*spd()*k(),R(0,TAU)))}
    ship.inv=Math.max(ship.inv,1.6);ufo=null;ufoT=Math.max(11,24-G.wave*.5)}
  function legend(){const c=G.cur;$('blA').innerHTML=c.o.map((t,i)=>`<div class="${c.done&&i===c.c?'ok':c.out.has(i)?'no':''}"><i>${'ABCD'[i]}</i><span>${esc(t)}</span></div>`).join('')}
  function burst(px,py,col,n=14){for(let i=0;i<n;i++){const a=R(0,TAU),v=R(30,150);bits.push({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v,t:R(.3,.8),l:R(2,8),a:R(0,TAU),col})}}
  function split(r){const t=r.t==='ans'?'mid':'sm';if(r.t==='sm'||rocks.length>16)return;for(const s of[-1,1])rocks.push(rock(t,r.x,r.y,R(38,58)*spd()*k(),Math.atan2(r.vy,r.vx)+s*R(.5,1.1)))}
  function hitRock(r){rocks.splice(rocks.indexOf(r),1);
    if(r.t!=='ans'){burst(r.x,r.y,'#b9c0ee',9);split(r);G.pts+=r.t==='mid'?20:40;PQ.beep(190,.06);hud();return}
    const c=G.cur,id=c.card.id,box=PQ.S().box;
    if(!c.seen){c.seen=true;PQ.asked(PQ.cardF(c.card,'Blast',c.o))}
    if(r.ltr===c.c){c.done=true;G.right++;G.streak++;G.pts+=(c.missed?50:100)*mult();burst(r.x,r.y,'#3ddc84',26);
      if(!c.missed)box[id]=Math.min((box[id]||0)+1,4);const xp=c.missed?3:6;G.xp+=xp;PQ.addXP(xp);PQ.good();
      if(G.right%10===0&&G.lives<5){G.lives++;PQ.toast('rocket','Extra ship!')}
      rocks.filter(q=>q.t==='ans').forEach(q=>burst(q.x,q.y,'#4a5599',7));rocks=rocks.filter(q=>q.t!=='ans');ufo=null;legend();hud();
      G.tm=setTimeout(()=>{if(PQ.getG()===G&&!G.over)next()},900)}
    else{c.missed=true;c.out.add(r.ltr);G.streak=0;box[id]=0;PQ.save();PQ.bad();burst(r.x,r.y,'#ff5a6a',14);split(r);legend();hud()}}
  function die(){if(ship.inv>0||ship.dead>0||G.over||G.cur.done)return;G.lives--;G.streak=0;burst(ship.x,ship.y,C,26);PQ.bad();aim=null;hud();
    if(G.lives<=0){G.over=true;ship.dead=9e9;G.cur.done=true;if(!G.cur.seen)PQ.asked(PQ.cardF(G.cur.card,'Blast',G.cur.o));legend();G.tm=setTimeout(end,2000);return}ship.dead=1.1}
  function home(){Object.assign(ship,{x:W/2,y:H/2,vx:0,vy:0,a:-Math.PI/2,inv:2.6,dead:0})}
  function end(){if(PQ.getG()!==G)return;G.stop();const nb=best('blast',G.pts);PQ.save();PQ.finishCustom('Blast · '+G.right+' right',G.pts.toLocaleString(),nb&&G.pts>0,G.xp,()=>startAst(cards),C)}
  function shoot(lock){if(ship.dead>0||shots.filter(s=>!s.bad).length>=5)return;const v=430*k();shots.push({x:ship.x+Math.cos(ship.a)*13,y:ship.y+Math.sin(ship.a)*13,vx:Math.cos(ship.a)*v,vy:Math.sin(ship.a)*v,t:.62*Math.max(W,H)/v,lock});PQ.beep(880,.03)}
  function warp(){if(ship.dead>0||!G.on)return;let p,g=0;do p=[R(20,W-20),R(20,H-20)];while(g++<12&&rocks.some(r=>gap(p[0],p[1],r)<r.r+34));burst(ship.x,ship.y,C,8);Object.assign(ship,{x:p[0],y:p[1],vx:0,vy:0});ship.inv=Math.max(ship.inv,.5);PQ.beep(300,.08)}
  /* tap the field: turn to that spot and fire; a tapped rock gets a leading, locked-on shot */
  function tap(px,py){if(!G.on||ship.dead>0)return;let hit=null,bd=26;for(const r of[...rocks,...(ufo?[ufo]:[])]){const d=Math.hypot(r.x-px,r.y-py)-r.r;if(d<bd){bd=d;hit=r}}aim={r:hit,x:px,y:py,t:.6}}
  function aimA(){const r=aim.r;let tx=aim.x,ty=aim.y;if(r){const v=430*k();let t=0;for(let i=0;i<4;i++){tx=r.x+r.vx*t;ty=r.y+r.vy*t;t=Math.hypot(tx-ship.x,ty-ship.y)/v}}return Math.atan2(ty-ship.y,tx-ship.x)}
  const mv=(o,dt)=>{o.x=(o.x+o.vx*dt+W)%W;o.y=(o.y+o.vy*dt+H)%H};
  function step(dt){
    if(ship.dead>0){ship.dead-=dt;if(ship.dead<=0)home()}
    else{ship.inv=Math.max(0,ship.inv-dt);
      if(key.l||key.r){aim=null;ship.a+=(key.r?1:-1)*(key.l&&key.r?0:3.9)*dt}
      if(aim){aim.t-=dt;const d=Math.atan2(Math.sin(aimA()-ship.a),Math.cos(aimA()-ship.a)),m=16*dt;if(Math.abs(d)<=m){ship.a+=d;shoot(aim.r);aim=null}else{ship.a+=Math.sign(d)*m;if(aim.t<=0)aim=null}}
      if(key.u){ship.vx+=Math.cos(ship.a)*210*k()*dt;ship.vy+=Math.sin(ship.a)*210*k()*dt}
      const f=Math.pow(.62,dt);ship.vx*=f;ship.vy*=f;const v=Math.hypot(ship.vx,ship.vy),mx=230*k();if(v>mx){ship.vx*=mx/v;ship.vy*=mx/v}mv(ship,dt);
      fireT-=dt;if(key.f&&fireT<=0){shoot();fireT=.24}}
    rocks.forEach(r=>{mv(r,dt);r.a+=r.sp*dt});bits.forEach(b=>{b.x+=b.vx*dt;b.y+=b.vy*dt;b.t-=dt});bits=bits.filter(b=>b.t>0);
    /* saucer shows up when a question drags on */
    if(!G.cur.done){if(!ufo){ufoT-=dt;if(ufoT<=0){const s=Math.random()<.5;ufo={x:s?1:W-1,y:R(H*.15,H*.85),vx:(s?1:-1)*52*k(),vy:0,r:13*k(),f:1.6,z:0};PQ.beep(620,.12)}}
      else{ufo.z+=dt;ufo.vy=Math.sin(ufo.z*1.7)*34*k();mv(ufo,dt);ufo.f-=dt;if(ufo.f<=0&&ship.dead<=0){const a=Math.atan2(ship.y-ufo.y,ship.x-ufo.x)+R(-.28,.28),v=150*k();shots.push({x:ufo.x,y:ufo.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,t:2.4,bad:1});ufo.f=Math.max(1.1,2.3-G.wave*.04);PQ.beep(240,.05)}}}
    for(const s of shots.slice()){const n=Math.max(1,Math.ceil(Math.hypot(s.vx,s.vy)*dt/7));   // small sub-steps so fast shots can't skip a rock
      for(let i=0;i<n&&s.t>0;i++){s.t-=dt/n;mv(s,dt/n);
        if(s.bad){if(gap(s.x,s.y,ship)<9){s.t=0;die()}continue}
        if(ufo&&gap(s.x,s.y,ufo)<ufo.r+3){s.t=0;burst(ufo.x,ufo.y,'#ffd23f',22);ufo=null;ufoT=14;G.pts+=200;PQ.beep(520,.12);hud();continue}
        const r=rocks.find(r=>gap(s.x,s.y,r)<r.r+2&&!(s.lock&&r!==s.lock&&r.t==='ans'&&rocks.includes(s.lock)));
        if(r&&!(r.t==='ans'&&G.cur.done)){s.t=0;hitRock(r)}}}
    shots=shots.filter(s=>s.t>0);
    if(ship.dead<=0&&ship.inv<=0){if(rocks.some(r=>gap(ship.x,ship.y,r)<r.r*.88+7)||(ufo&&gap(ship.x,ship.y,ufo)<ufo.r+8))die()}
  }
  /* bright line over a soft wide one: vector-monitor glow without slow blurs */
  function line(path,col,w=2){x.lineJoin='round';x.lineCap='round';x.strokeStyle=col;x.globalAlpha=.2;x.lineWidth=w*3.4;x.beginPath();path();x.stroke();x.globalAlpha=1;x.lineWidth=w;x.beginPath();path();x.stroke()}
  function wrap(o,r,fn){for(const dx of[0,o.x<r?W:o.x>W-r?-W:null])for(const dy of[0,o.y<r?H:o.y>H-r?-H:null]){if(dx==null||dy==null)continue;x.save();x.translate(o.x+dx,o.y+dy);fn();x.restore()}}
  function draw(){x.clearRect(0,0,W,H);stars.forEach(([a,b,o])=>{x.globalAlpha=o;x.fillStyle='#fff';x.fillRect(a*W,b*H,1.4,1.4)});x.globalAlpha=1;
    for(const r of rocks)wrap(r,r.r*1.2,()=>{const n=r.s.length;x.save();x.rotate(r.a);const p=()=>{r.s.forEach((s,i)=>{const a=i/n*TAU;x[i?'lineTo':'moveTo'](Math.cos(a)*r.r*s,Math.sin(a)*r.r*s)});x.closePath()};x.beginPath();p();x.fillStyle=r.t==='ans'?'#101742':'#0a0d22';x.fill();line(p,r.t==='ans'?'#f3f5ff':'#8f98d0');x.restore();
      if(r.t==='ans'){x.fillStyle=C;x.font=`900 ${Math.round(r.r*1.02)}px Rubik,system-ui,sans-serif`;x.textAlign='center';x.textBaseline='middle';x.fillText('ABCD'[r.ltr],0,1.5)}});
    if(ufo)wrap(ufo,ufo.r*1.5,()=>{const u=ufo.r;line(()=>{x.moveTo(-u*1.35,u*.15);x.lineTo(-u*.6,-u*.25);x.lineTo(u*.6,-u*.25);x.lineTo(u*1.35,u*.15);x.lineTo(u*.6,u*.6);x.lineTo(-u*.6,u*.6);x.closePath();x.moveTo(-u*.42,-u*.25);x.arc(0,-u*.25,u*.42,Math.PI,0)},'#ffd23f')});
    shots.forEach(s=>{x.fillStyle=s.bad?'#ffd23f':'#fff';x.beginPath();x.arc(s.x,s.y,s.bad?3:2.4,0,TAU);x.fill()});
    bits.forEach(b=>{x.globalAlpha=Math.min(1,b.t*2.2);x.strokeStyle=b.col;x.lineWidth=1.8;x.beginPath();x.moveTo(b.x,b.y);x.lineTo(b.x+Math.cos(b.a)*b.l,b.y+Math.sin(b.a)*b.l);x.stroke()});x.globalAlpha=1;
    if(!(ship.dead>0)&&W>0){const blink=ship.inv>0&&Math.floor(ship.inv*9)%2;wrap(ship,16,()=>{x.rotate(ship.a);line(()=>{x.moveTo(14,0);x.lineTo(-10,8.5);x.lineTo(-6,0);x.lineTo(-10,-8.5);x.closePath()},blink?'#3b7f8c':C,2.2);if(key.u&&G.on)line(()=>{x.moveTo(-8,4);x.lineTo(-15-Math.random()*7,0);x.lineTo(-8,-4)},'#ffb347',2)})}
  }
  function loop(t){if(PQ.getG()!==G)return;const dt=Math.min(.04,(t-last)/1000||0);last=t;if(G.on){step(dt);draw()}G.raf=requestAnimationFrame(loop)}
  function show(h,p,b,fn){G.on=false;for(const q in key)key[q]=0;O.innerHTML=`<h2>${h}</h2>${p}<button class="btn go" style="--c:${C}">${b}</button>`;O.hidden=false;O.querySelector('button').onclick=e=>{e.stopPropagation();O.hidden=true;fn()}}
  function pause(){if(G.on&&!G.over&&!G.cur.done)show('Paused','','Keep flying',()=>{ship.inv=Math.max(ship.inv,1.2);G.on=true})}
  const blur=()=>{for(const q in key)key[q]=0;pause()},vis=()=>{if(document.hidden)blur()};
  const KM={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'w',' ':'f',a:'l',d:'r',w:'u',s:'w'};
  const kd=e=>{const q=KM[e.key.length===1?e.key.toLowerCase():e.key];
    if(!O.hidden){if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();O.querySelector('button').click()}return}
    if(e.key.toLowerCase()==='p'){pause();return}if(!q)return;e.preventDefault();if(q==='w'){if(!e.repeat)warp();return}key[q]=1};
  const ku=e=>{const q=KM[e.key.length===1?e.key.toLowerCase():e.key];if(q){e.preventDefault();key[q]=0}};
  addEventListener('keydown',kd,true);addEventListener('keyup',ku,true);addEventListener('blur',blur);document.addEventListener('visibilitychange',vis);
  document.querySelectorAll('#blB button').forEach(b=>{const q=b.dataset.k,off=()=>{key[q]=0;b.classList.remove('dn')};
    b.addEventListener('pointerdown',e=>{e.preventDefault();if(!G.on)return;try{b.setPointerCapture(e.pointerId)}catch(_){}b.classList.add('dn');if(q==='w')warp();else{if(q==='f'){fireT=.24;shoot()}key[q]=1}});
    ['pointerup','pointercancel','lostpointercapture'].forEach(n=>b.addEventListener(n,off));b.addEventListener('contextmenu',e=>e.preventDefault())});
  cv.addEventListener('pointerdown',e=>{e.preventDefault();const r=cv.getBoundingClientRect();tap(e.clientX-r.left,e.clientY-r.top)});
  $('blPause').onclick=e=>{e.stopPropagation();pause()};
  const ro=new ResizeObserver(size);size();home();ro.observe(F);hud();
  show('Blast','<p>Shoot the rock with the right answer. Tap a rock to aim and fire, or fly with the buttons.</p><p>A wrong rock splits and comes at you. Take too long and a saucer shows up.</p><p>3 ships. Every 10 right earns another.</p>','Launch',()=>{G.on=true;home();next()});
  G.raf=requestAnimationFrame(loop);
}
/* ---- Match ---- */
function startMatch(cards){
  const set=[];for(const c of shuffle(cards)){if(set.length>=6)break;if(!set.some(s=>s.a===c.a))set.push(c)}
  const tiles=shuffle(set.flatMap((c,i)=>[{i,t:c.q,k:'q'},{i,t:c.a,k:'a'}]));
  const G={type:'x',set,tiles,sel:null,done:new Set(),pen:0,t0:performance.now(),stop:()=>clearInterval(G.tm)};PQ.setG(G);
  const draw=()=>{PQ.openPlay(PQ.head(G.done.size/6,'#ff6bd6',`<div class="combo" id="mt">0.0s</div>`)+`<div class="gut"><div class="stage"><div class="matchgrid">${G.tiles.map((x,j)=>`<button class="mtile ${x.k} ${G.done.has(x.i)?'gone':''} ${G.sel===j?'sel':''}" data-mj="${j}" ${G.done.has(x.i)?'disabled':''}>${esc(x.t)}</button>`).join('')}</div><p class="note" style="text-align:center">Tap a question, then its answer. Wrong pairs add 2 seconds.</p></div></div>`)};
  draw();G.tm=setInterval(()=>{const el=document.getElementById('mt');if(el)el.textContent=((performance.now()-G.t0)/1000+G.pen).toFixed(1)+'s'},100);
  const fin=()=>{clearInterval(G.tm);G.set.forEach(c=>PQ.asked(PQ.cardF(c,'Match Up')));const sec=+((performance.now()-G.t0)/1000+G.pen).toFixed(1);const nb=best('match',sec,false);const xp=Math.max(10,Math.round(90-sec));PQ.addXP(xp);PQ.finishCustom('Match Up',sec+' s',nb,xp,()=>startMatch(cards),'#ff6bd6')};
  G.onClick=(e,t)=>{if(t.dataset.mj==null||G.lock)return;const j=+t.dataset.mj;
    if(G.sel==null){G.sel=j;draw();return}
    if(G.sel===j){G.sel=null;draw();return}
    const a=G.tiles[G.sel],b=G.tiles[j];const e1=document.querySelector(`[data-mj="${G.sel}"]`),e2=document.querySelector(`[data-mj="${j}"]`);
    G.sel=null;G.lock=true;
    if(a.i===b.i&&a.k!==b.k){[e1,e2].forEach(x=>x&&x.classList.add('ok'));PQ.good();setTimeout(()=>{G.lock=false;if(PQ.getG()!==G)return;G.done.add(a.i);PQ.S().box[G.set[a.i].id]=Math.min((PQ.S().box[G.set[a.i].id]||0)+1,4);if(G.done.size===6)return fin();draw()},380)}
    else{[e1,e2].forEach(x=>x&&x.classList.add('bad'));G.pen+=2;PQ.bad();setTimeout(()=>{G.lock=false;if(PQ.getG()===G)draw()},450)}
  };
}
/* ---- True/False rush ---- */
function startSwipe(cards){
  const G={type:'x',score:0,streak:0,end:Date.now()+45000,stop:()=>clearInterval(G.tm)};PQ.setG(G);
  const next=()=>{const c=pick(cards);const truth=Math.random()<.5;G.cur={c,truth,shown:truth?c.a:(distract(c,cards,1)[0]||c.a)};if(G.cur.shown===c.a)G.cur.truth=true};
  const draw=(fb)=>{const left=Math.max(0,Math.ceil((G.end-Date.now())/1000));PQ.openPlay(PQ.head(1-left/45,'#3ddc84',`<div class="combo">${G.score}</div>`)+`<div class="gut"><div class="stage"><div class="timer" id="swt" style="color:#3ddc84">${left}</div><div class="qcard" style="margin-top:12px;--c:#3ddc84"><div class="qtop"><span>True or False${G.streak>=3?' · streak ×'+(G.streak>=6?3:2):''}</span><span>← false · true →</span></div><div class="qbody"><div class="qq">${esc(G.cur.c.q)}</div><div class="swans">${esc(G.cur.shown)}</div>${fb?`<div class="fb ${fb.ok?'good':'badf'}"><b>${fb.ok?'Correct':'Nope'}</b>${esc(fb.q)} → ${esc(fb.a)}</div>`:''}</div></div><div class="grade" style="margin-top:14px"><button class="btn go" style="--c:var(--bad)" data-tf="0">✗ False</button><button class="btn go" style="--c:var(--ok)" data-tf="1">✓ True</button></div></div></div>`)};
  const ans=v=>{if(G.lock)return;const ok=v===G.cur.truth;const btn=document.querySelector(`[data-tf="${v?1:0}"]`);const box=document.querySelector('.swans');if(box){box.style.color=G.cur.truth?'var(--ok)':'var(--bad)';box.style.outline='3px solid '+(ok?'var(--ok)':'var(--bad)')}G.lock=true;setTimeout(()=>{G.lock=false;if(PQ.getG()===G)ans2(v,ok)},ok?350:900)};
  const ans2=(v,ok)=>{PQ.asked(PQ.cardF(G.cur.c,'True or False Rush',['Shown as '+(G.cur.truth?'true':'false')+': '+G.cur.shown]));if(ok){G.streak++;G.score+=G.streak>=6?3:G.streak>=3?2:1;PQ.good()}else{G.streak=0;PQ.bad()}const fb={ok,q:G.cur.c.q,a:G.cur.c.a};next();draw(fb)};
  G.onClick=(e,t)=>{if(t.dataset.tf!=null)ans(t.dataset.tf==='1')};
  G.onKey=e=>{if(e.key==='ArrowRight')ans(true);if(e.key==='ArrowLeft')ans(false)};
  next();draw();
  G.tm=setInterval(()=>{const left=Math.max(0,Math.ceil((G.end-Date.now())/1000));const el=document.getElementById('swt');if(el)el.textContent=left;if(left<=0){clearInterval(G.tm);const nb=best('swipe',G.score);PQ.addXP(G.score*3);PQ.finishCustom('True or False Rush',G.score+' pts',nb,G.score*3,()=>startSwipe(cards),'#3ddc84')}},250);
}

/* ---- Treatment Order ---- */
function flowPool(){const all=PQ.PROTOS().filter(p=>p.flow&&p.flow.length);const f=all.filter(p=>(src==='all'||src==='pharm'||p.sec===src)&&(age==='all'||!p.age||p.age===age));return f.length?f:all}
let oHard=false,oSec='all',oAge='all',oQ='';
(function(){if(document.getElementById('pq-order-css'))return;const st=document.createElement('style');st.id='pq-order-css';st.textContent=`
.otabs{display:flex;gap:8px;overflow-x:auto;padding:2px 0 6px;margin-top:12px;scrollbar-width:none}.otabs::-webkit-scrollbar{display:none}
.otab{flex:none;background:var(--bg2);border:1px solid var(--line);border-radius:999px;padding:7px 13px;font-weight:800;font-size:14px;color:var(--mute);min-height:36px}
.otab.on{color:#0f1330;background:var(--c,var(--gold));border-color:var(--c,var(--gold))}
.osearch{width:100%;margin-top:10px;background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:12px 14px;color:var(--ink);font:inherit;font-size:16px}
.osearch:focus{outline:2px solid var(--gold);outline-offset:1px}
.olist{display:grid;gap:8px;margin-top:12px}
.orow{display:grid;grid-template-columns:4px minmax(0,1fr) auto;gap:12px;align-items:center;text-align:left;background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:11px 14px 11px 0;overflow:hidden;min-height:52px}
.orow:hover{border-color:var(--c)}.orow i{align-self:stretch;background:var(--c);border-radius:0 3px 3px 0}
.orow b{font-size:15px;line-height:1.25;display:block}.orow small{display:block;color:var(--mute);font-size:12.5px;font-weight:600;margin-top:2px}
.orow .ag{font-size:11px;font-weight:800;padding:3px 8px;border-radius:99px;background:#0b0f26;color:var(--c);white-space:nowrap}
.ohead{font-size:13px;font-weight:800;color:var(--mute);letter-spacing:.04em;margin:14px 0 0}
.oempty{color:var(--mute);padding:14px;text-align:center}
.orow[hidden],.oempty[hidden]{display:none}
`;document.head.appendChild(st)})();
function orderMenu(sec,age){
  const G={type:'x'};PQ.setG(G);if(sec){oSec=sec;oAge=age||'all';oQ=''}
  const all=PQ.PROTOS().filter(p=>p.flow&&p.flow.length);
  const secs=PQ.SECS.filter(s=>all.some(p=>p.sec===s.id));
  const vis=()=>all.filter(p=>(oSec==='all'||p.sec===oSec)&&(oAge==='all'||!p.age||p.age===oAge));
  const draw=()=>{
    const list=vis();
    const rows=list.map(p=>{const sec=PQ.SEC[p.sec];const nb=p.flow.length;return `<button class="orow" data-om="pick:${p.id}" data-q="${esc((p.name+' '+(sec?sec.name:'')+' '+(p.age==='P'?'peds pediatric':'adult')).toLowerCase())}" style="--c:var(--${p.sec})"><i></i><span><b>${esc(p.name)}</b><small>${esc(sec?sec.name:'')} · ${nb} situation${nb>1?'s':''} · p. ${p.p[0]}</small></span><span class="ag">${p.age==='P'?'Peds':p.age==='A'?'Adult':'All'}</span></button>`}).join('');
    PQ.openPlay(PQ.head(0,'#ffd23f')+`<div class="gut"><div class="stage"><div class="qcard" style="--c:#ffd23f"><div class="qtop"><span>Treatment Order</span><span>${all.length} protocols</span></div><div class="qbody">
    <div class="qq">Put the interventions in protocol order.</div><p class="qhint" style="font-size:15px">Pick any protocol below, or go random. Tap steps to build your sequence, tap a placed step to pull it back, then check.</p>
    <div class="drills"><button class="drill" data-om="mode:easy" style="${oHard?'':'border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)'}">Standard${oHard?'':' ✓'}<small>Every step belongs</small></button><button class="drill" data-om="mode:hard" style="${oHard?'border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)':''}">Hard${oHard?' ✓':''}<small>One step doesn't belong. Leave it out.</small></button></div>
    <button class="btn go" data-om="go:random" style="width:100%;margin-top:12px">Random 5 from ${oSec==='all'?'all sections':esc(PQ.SEC[oSec].name)}${oAge==='all'?'':oAge==='P'?' · Peds':' · Adult'} (${list.length})</button>
    <div class="ohead">CHOOSE A PROTOCOL</div>
    <div class="otabs"><button class="otab ${oSec==='all'?'on':''}" data-om="sec:all">All</button>${secs.map(s=>`<button class="otab ${oSec===s.id?'on':''}" data-om="sec:${s.id}" style="--c:var(--${s.id})">${esc(s.name)}</button>`).join('')}</div>
    <div class="otabs" style="margin-top:0"><button class="otab ${oAge==='all'?'on':''}" data-om="age:all">Adult + Peds</button><button class="otab ${oAge==='A'?'on':''}" data-om="age:A">Adult</button><button class="otab ${oAge==='P'?'on':''}" data-om="age:P">Peds</button></div>
    <input class="osearch" id="oq" type="search" placeholder="Search protocols…" autocomplete="off" value="${esc(oQ)}">
    <div class="olist" id="olist">${rows||'<p class="oempty">Nothing here for that filter.</p>'}</div><p class="oempty" id="onone" hidden>No protocol matches that search.</p>
    <p class="note" style="margin-top:12px">Order follows the flowchart or procedure in your book. ${all.some(p=>p.flow.some(f=>f.steps.some(x=>x.g!=null)))?'Steps the book lists together count in any order within their group. Numbered steps have to match.':'Steps in the same box often happen together, but you\'re graded on printed order.'}</p></div></div></div></div>`,G);
    const q=document.getElementById('oq');
    const filt=()=>{oQ=q.value;const t=oQ.trim().toLowerCase().split(/\s+/).filter(Boolean);let n=0;document.querySelectorAll('#olist .orow').forEach(r=>{const ok=t.every(w=>r.dataset.q.includes(w));r.hidden=!ok;if(ok)n++});const nn=document.getElementById('onone');if(nn)nn.hidden=!!n||!list.length};
    q.addEventListener('input',filt);filt();
  };
  G.onClick=(e,t)=>{const v=t.dataset.om;if(!v)return;const [k,x]=v.split(/:(.*)/);
    if(k==='mode'){oHard=x==='hard';draw();return}
    if(k==='sec'){oSec=x;draw();return}
    if(k==='age'){oAge=x;draw();return}
    if(k==='go'){const l=vis();if(!l.length)return PQ.toast('list','Nothing to pick from that filter');return startOrder(oHard,null,l)}
    if(k==='pick'){const p=all.find(y=>y.id===x);if(p)startOrder(oHard,p)}
  };
  draw();
}
function startOrder(hard,only,list){
  const strip=s=>s.filter(x=>!/^transport$/i.test(x.t.trim()));
  /* Steps next to each other with the same "g" are one section of the page, like a bullet list: any order inside it counts.
     A step without "g" has to be in its exact spot, which is what numbered steps and arrows need.
     Returns one true/false for each placed step. */
  const grade=c=>{const ok=c.placed.map(()=>false);for(let i=0;i<c.steps.length;){let j=i+1;if(c.steps[i].g!=null)while(j<c.steps.length&&c.steps[j].g===c.steps[i].g)j++;
    const want=c.steps.slice(i,j).map(s=>s.t);for(let k=i;k<j&&k<c.placed.length;k++){const it=c.placed[k],n=it.k===-1?-1:want.indexOf(it.t);if(n>=0){ok[k]=true;want.splice(n,1)}}i=j}return ok};
  const anyOrder=(c,i)=>{const g=c.steps[i].g;return g!=null&&((c.steps[i-1]||{}).g===g||(c.steps[i+1]||{}).g===g)};
  const usable=p=>{const ok=p.flow.filter(f=>strip(f.steps).length>=3);return ok.length?ok:p.flow};
  const pool=only?[only]:(list&&list.length?list:flowPool());
  const order=only?shuffle(usable(only).slice()):null;
  const G={type:'x',hard,round:0,rounds:only?Math.max(order.length,1):5,score:0,max:0,perfect:0};PQ.setG(G);
  function newRound(){
    const p=only||pick(pool);const b=only?order[G.round%order.length]:pick(usable(p));
    let steps=strip(b.steps).slice(0,16);
    let extra=null;
    if(hard){const others=PQ.PROTOS().filter(x=>x.flow&&x!==p).flatMap(x=>x.flow.flatMap(f=>f.steps)).filter(x=>!/^transport$/i.test(x.t)&&!steps.some(s=>s.t===x.t)&&x.lvl!=='D'&&!/monitor|IV\/IO|oxygen|12-lead|glucose/i.test(x.t));/* leave out steps that could belong here: nothing that shares most of its words with a step anywhere in this protocol */
      const wd=t=>new Set(t.toLowerCase().match(/[a-z]{4,}/g)||[]),own=p.flow.flatMap(f=>f.steps.map(s=>wd(s.t)));
      const safe=others.filter(x=>{const a=[...wd(x.t)];return a.length&&!own.some(o=>a.filter(y=>o.has(y)).length>=a.length/2)});extra=pick(safe.length?safe:others)}
    const items=steps.map((s,i)=>({...s,k:i}));if(extra)items.push({...extra,k:-1});
    G.cur={p,b,steps,items:shuffle(items),placed:[],checked:false};draw();
  }
  function draw(){
    const c=G.cur;const color=`var(--${c.p.sec})`;
    const good=c.checked?grade(c):[];const placedHTML=c.placed.map((it,i)=>{let cls='';if(c.checked)cls=good[i]?'done':'bad';return `<button class="seqitem ${cls}" data-un="${i}" ${c.checked?'disabled':''}><span class="n">${i+1}</span><span class="lv ${it.lvl}">${it.lvl==='D'?'◆':it.lvl}</span><span>${esc(it.t)}</span></button>`}).join('')||'<p class="note" style="padding:10px">Tap the first intervention below…</p>';
    const left=c.items.filter(it=>!c.placed.includes(it));
    const poolHTML=left.map(it=>{const j=c.items.indexOf(it);return `<button class="seqitem ${c.checked&&it.k===-1?'done':''}" data-pl="${j}" ${c.checked?'disabled':''}><span class="n">+</span><span class="lv ${it.lvl}">${it.lvl==='D'?'◆':it.lvl}</span><span>${esc(it.t)}${c.checked&&it.k===-1?' — correctly left out':''}</span></button>`}).join('');
    let res='';
    if(c.checked){
      const right=good.filter(Boolean).length;
      res=`<div class="fb ${c.ok?'good':'badf'}"><b>${c.ok?'Perfect sequence!':right+' of '+c.steps.length+' in the right spot'}</b>${c.extraPlaced?'The extra step "'+esc(c.extraT)+'" isn\'t part of this protocol branch. ':''}Book order:<ol style="margin:6px 0 0;padding-left:20px">${c.steps.map((s,i)=>`<li${anyOrder(c,i)?' style="border-left:3px solid var(--gold);padding-left:8px"':''}><span class="lv ${s.lvl}" style="display:inline-block;margin-right:6px">${s.lvl==='D'?'◆':s.lvl}</span>${esc(s.t)}</li>`).join('')}</ol>${c.steps.some((s,i)=>anyOrder(c,i))?'<p style="margin:8px 0 0">Steps with a gold line are listed together in the book, so any order within that group counts.</p>':''}<span class="src">${esc(c.p.name)} · book p. ${c.p.p[0]}</span></div>`;
    }
    const need=c.steps.length;
    PQ.openPlay(PQ.head(G.round/G.rounds,color,`<div class="combo">${G.score}</div>`)+`<div class="gut"><div class="stage" style="--c:${color}"><div class="qcard"><div class="qtop"><span>Round ${G.round+1}/${G.rounds} · ${c.p.age==='P'?'Peds':c.p.age==='A'?'Adult':''}</span><span>${hard?'Hard':'Standard'}</span></div><div class="qbody">
      <div class="qq">${esc(c.p.name)}</div><p class="qhint" style="font-size:16px;color:var(--ink)">Situation: <b>${esc(c.b.label==='Start'?'Opening treatment':c.b.label)}</b> · ${need} steps${hard?' + 1 that doesn\'t belong':''}</p>
      <h3 style="font-size:14px;color:var(--mute);margin:16px 0 6px">YOUR SEQUENCE</h3><div class="seqlist" style="margin-top:0">${placedHTML}</div>
      ${left.length?`<h3 style="font-size:14px;color:var(--mute);margin:16px 0 6px">${c.checked?'LEFT OUT':'TAP TO PLACE'}</h3><div class="seqlist" style="margin-top:0">${poolHTML}</div>`:''}
      ${res}</div></div>
      <div class="pfoot">${c.checked?`<button class="btn go" data-oa="next">${G.round+1<G.rounds?(only?'Next situation':'Next protocol'):'See results'}</button>`:`<button class="btn go" data-oa="check" ${c.placed.length>=need?'':'disabled style="opacity:.5"'}>Check order</button>`}</div></div></div>`,c);
  }
  function check(e){
    const c=G.cur;c.checked=true;
    const right=grade(c).filter(Boolean).length;c.extraPlaced=c.placed.some(it=>it.k===-1);c.extraT=(c.items.find(it=>it.k===-1)||{}).t;
    c.ok=right===c.steps.length&&!c.extraPlaced&&c.placed.length===c.steps.length;
    G.score+=right;G.max+=c.steps.length;
    const xp=right*4+(c.ok?15:0)+(c.ok&&hard?10:0);PQ.addXP(xp,e);
    if(c.ok){G.perfect++;PQ.good();PQ.confetti()}else PQ.bad();
    draw();
  }
  G.onClick=(e,t)=>{const c=G.cur;
    if(t.dataset.pl!=null&&!c.checked){const it=c.items[+t.dataset.pl];if(c.placed.length<c.steps.length+(hard?1:0)){c.placed.push(it);PQ.beep(520,.03);draw()}return}
    if(t.dataset.un!=null&&!c.checked){c.placed.splice(+t.dataset.un,1);draw();return}
    if(t.dataset.oa==='check'&&c.placed.length>=c.steps.length)return check(e);
    if(t.dataset.oa==='next'){G.round++;if(G.round>=G.rounds){const pct=Math.round(G.score/G.max*100);const st=PQ.S();st.arcade=st.arcade||{};const k=only?'order_p_'+only.id:'order_'+src;const nb=st.arcade[k]==null||pct>st.arcade[k];if(nb)st.arcade[k]=pct;PQ.save();return PQ.finishCustom(only?'Treatment Order · '+only.name:'Treatment Order',pct+'%',nb,G.perfect*15,()=>startOrder(hard,only,list),'#ffd23f')}newRound()}
  };
  newRound();
}
X.orderMenu=orderMenu;X.orderFor=p=>startOrder(false,p);
X.orderList=l=>startOrder(false,null,l);X.startMatch=startMatch;X.startAst=startAst;X.startSwipe=startSwipe;

/* ---- Destination Chart fill-in ---- */
const SYM=['','√','√2','✗'];
function chartMenu(){
  if(!DEST){PQ.toast('shield','Chart still loading, try again in a second');return}
  const G={type:'x'};PQ.setG(G);
  PQ.openPlay(PQ.head(0,'#c0c6e0')+`<div class="gut"><div class="stage"><div class="qcard" style="--c:#c0c6e0"><div class="qtop"><span>Destination Chart</span><span>Policy 3 · p. 10</span></div><div class="qbody">
  <div class="qq">Fill in the hospital destination chart.</div><p class="qhint" style="font-size:15px">Tap a box to cycle √ → √2 → ✗. √ = appropriate · √2 = appropriate, not first choice · ✗ = not appropriate. Pediatric columns = 14 YOA and younger.</p>
  <div class="drills"><button class="drill" data-cm="col">One column<small>A patient type, all 12 hospitals</small></button><button class="drill" data-cm="row">One hospital<small>Every patient type for one hospital</small></button><button class="drill" data-cm="full">Full chart<small>All 168 boxes, like the real page</small></button></div></div></div></div></div>`);
  G.onClick=(e,t)=>{if(t.dataset.cm)startChart(t.dataset.cm)};
}
function startChart(mode){
  const H=Object.keys(DEST.hosp),C=DEST.cols;
  let rows=H,cols=C.map((c,i)=>i);
  if(mode==='col'){cols=[Math.floor(Math.random()*C.length)]}
  if(mode==='row'){rows=[pick(H)]}
  const ans={};const truth=(h,ci)=>DEST.hosp[h][ci]===1?1:DEST.hosp[h][ci]===2?2:3;
  const G={type:'x',mode,rows,cols,ans,checked:false,t0:Date.now()};PQ.setG(G);
  const short=c=>c.replace('Obstetrical emergencies','OB emergencies').replace('Comprehensive stroke','Comp. stroke');
  function draw(){
    const total=rows.length*cols.length,filled=Object.keys(ans).length;
    let right=0;
    let head=`<tr><th class="hcell">Hospital</th>${cols.map(ci=>`<th class="ccell"><span>${esc(short(C[ci]))}</span></th>`).join('')}</tr>`;
    let body=rows.map(h=>`<tr><th class="hcell">${esc(h)}${DEST.cam.includes(h)?' <small>(CAM)</small>':''}</th>${cols.map(ci=>{const k=h+'|'+ci,v=ans[k]||0;let cls='';if(G.checked){const ok=v===truth(h,ci);if(ok)right++;cls=ok?'ok':'bad'}return `<td><button class="dcell ${cls}" data-dc="${esc(k)}" ${G.checked?'disabled':''}>${G.checked&&v!==truth(h,ci)?`<s>${SYM[v]||'–'}</s> ${SYM[truth(h,ci)]}`:SYM[v]}</button></td>`}).join('')}</tr>`).join('');
    if(mode==='row'){const h=rows[0];right=0;const bodyR=cols.map(ci=>{const k=h+'|'+ci,v=ans[k]||0;let cls='';if(G.checked){const ok=v===truth(h,ci);if(ok)right++;cls=ok?'ok':'bad'}return `<tr><th class="hcell">${esc(C[ci])}</th><td><button class="dcell ${cls}" data-dc="${esc(k)}" ${G.checked?'disabled':''}>${G.checked&&v!==truth(h,ci)?`<s>${SYM[v]||'–'}</s> ${SYM[truth(h,ci)]}`:SYM[v]}</button></td></tr>`}).join('');
      head=`<tr><th class="hcell">Patient type</th><th class="ccell">${esc(h)}${DEST.cam.includes(h)?' (CAM)':''}</th></tr>`;body=bodyR}
    const title=mode==='col'?C[cols[0]]:mode==='row'?rows[0]:'Approved Hospital Destinations';
    PQ.openPlay(PQ.head(G.checked?1:filled/total,'#c0c6e0',`<div class="combo">${filled}/${total}</div>`)+`<div class="gut"><div class="stage" style="max-width:1100px;--c:#c0c6e0"><div class="qcard"><div class="qtop"><span>${esc(title)}</span><span>${G.checked?right+'/'+total+' correct':'Tap to cycle √ · √2 · ✗'}</span></div><div class="qbody" style="padding:14px">
      <div class="scroll dchart"><table class="dtab ${mode}">${head}${body}</table></div>
      ${G.checked?`<div class="fb ${right===total?'good':'badf'}"><b>${right===total?'Perfect chart!':Math.round(right/total*100)+'% correct'}</b>Red boxes show your answer crossed out, then the chart's answer. Baylor Medical Dallas and Parkland: consider air medical (CAM).<span class="src">Policy 3 · Transportation: Destination Decisions · book p. 10</span></div>`:''}
    </div></div><div class="pfoot" style="display:grid;grid-template-columns:${G.checked?'1fr 1fr':'1fr 2fr'};gap:10px">${G.checked?`<button class="btn" data-act="quit">Done</button><button class="btn go" data-ca="again">New ${mode==='full'?'attempt':'round'}</button>`:`<button class="btn" data-ca="fillx">Blanks → ✗</button><button class="btn go" data-ca="check" ${filled<total?'disabled style="opacity:.5"':''}>Check chart</button>`}</div></div></div>`,G);
    G.right=right;G.total=total;
  }
  G.onClick=(e,t)=>{
    if(t.dataset.dc!=null&&!G.checked){const k=t.dataset.dc;ans[k]=((ans[k]||0)%3)+1;PQ.beep(500,.02);draw();return}
    if(t.dataset.ca==='fillx'){rows.forEach(h=>cols.forEach(ci=>{const k=h+'|'+ci;if(!ans[k])ans[k]=3}));draw();return}
    if(t.dataset.ca==='check'){G.checked=true;draw();const pct=Math.round(G.right/G.total*100);const xp=Math.round(G.right*(mode==='full'?1:3));PQ.addXP(xp,e);if(pct===100){PQ.confetti();PQ.good()}else PQ.bad();if(mode==='full'){const st=PQ.S();st.arcade=st.arcade||{};if(st.arcade.chart_full==null||pct>st.arcade.chart_full)st.arcade.chart_full=pct;PQ.save()}return}
    if(t.dataset.ca==='again')startChart(mode);
  };
  draw();
}
X.chartMenu=chartMenu;
/* ---- Rhythm Rush ---- */
function startRush(){
  const G={type:'x',score:0,end:Date.now()+60000,stop:()=>clearInterval(G.tm)};PQ.setG(G);
  const next=()=>{G.q=rhythmQs('3','mix',1)[0]};
  const draw=fb=>{const left=Math.max(0,Math.ceil((G.end-Date.now())/1000));PQ.openPlay(PQ.head(1-left/60,'#ff5a6a',`<div class="combo">${G.score}</div>`)+`<div class="gut"><div class="stage"><div class="timer" id="rrt" style="color:#ff5a6a">${left}</div><div class="qcard" style="margin-top:12px;--c:#ff5a6a"><div class="qtop"><span>Rhythm Rush</span><span>score ${G.score}</span></div><div class="qbody"><div class="ecgbox">${G.q.html}</div><div class="opts">${G.q.o.map((o,i)=>`<button class="opt" data-ri="${i}"><span class="k">${'ABCD'[i]}</span><span>${esc(o)}</span></button>`).join('')}</div>${fb?`<div class="fb ${fb.ok?'good':'badf'}"><b>${fb.ok?'+1':'Miss: '+esc(fb.a)}</b>${esc(fb.x)}</div>`:''}</div></div></div></div>`)};
  G.onClick=(e,t)=>{if(t.dataset.ri==null||G.lock)return;const k=+t.dataset.ri,ok=k===G.q.c[0];G.lock=true;PQ.asked(PQ.quizF(G.q,'Rhythm Rush'));document.querySelectorAll('[data-ri]').forEach((b,i)=>{b.disabled=true;if(i===G.q.c[0])b.classList.add('right');else if(i===k)b.classList.add('wrong')});if(ok){G.score++;PQ.good()}else{G.end-=3000;PQ.bad()}const fb={ok,a:G.q.o[G.q.c[0]],x:G.q.x};setTimeout(()=>{G.lock=false;if(PQ.getG()!==G)return;next();draw(fb)},ok?600:1400)};
  next();draw();
  G.tm=setInterval(()=>{const left=Math.max(0,Math.ceil((G.end-Date.now())/1000));const el=document.getElementById('rrt');if(el)el.textContent=left;if(left<=0){clearInterval(G.tm);const st=PQ.S();st.arcade=st.arcade||{};const nb=G.score>(st.arcade.rush_all||0);if(nb)st.arcade.rush_all=G.score;PQ.addXP(G.score*8);PQ.finishCustom('Rhythm Rush',G.score+' rhythms',nb,G.score*8,startRush,'#ff5a6a')}},250);
}
})();
