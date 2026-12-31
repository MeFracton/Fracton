// Records every screen of the film from the running app into work/takes, with the tap positions the film shows.
import fs from 'node:fs';
import {open,openJournal,PHONE} from './rig.mjs';
const out='work/takes/',taps={},seed=fs.readFileSync('demo.js','utf8');
fs.mkdirSync(out,{recursive:true});
const session=async(name,work,storage)=>{if(only.length&&!only.includes(name))return;const p=await open({view:PHONE,accent:'amber',storage});try{await work(p,name=>p.shot(out+name+'.png'));}finally{await p.close();}};
const only=process.argv.slice(2);
if(only.length&&fs.existsSync(out+'taps.json'))Object.assign(taps,JSON.parse(fs.readFileSync(out+'taps.json','utf8')));
// Name chapters (search combos labs diary stats) to retake only those.
const results=await Promise.allSettled([
 session('search',async(p,snap)=>{
  await p.go('/substances/',1500);await p.js(`document.dispatchEvent(new CustomEvent('dosing:show-onboarding'))`);await p.wait(1500);await snap('welcome');
  for(const slug of ['caffeine','lsd'])await p.go('/substances/'+slug+'/',1500);
  await snap('overview');taps.timingTab=await p.tap('[role=tab]','Timing',1500);await snap('breakdown');
  taps.chart=await p.tap('button','Chart',2500);await snap('curve');
  await p.go('/substances/',1500);await snap('library');
  taps.search=await p.tap('input[type=search],input','',600);
  for(const [i,letter] of [...'LSD'].entries()){await p.type(letter);await p.wait(900);await snap('typed'+(i+1));}
  taps.result=(await p.find('a[href="/substances/lsd/"]')).map((v,i)=>Math.round((v+(i?PHONE.top:0))*PHONE.scale));
 }),
 session('combos',async(p,snap)=>{
  await p.go('/combinations/?substances=alcohol,tramadol',3000);await snap('pair');
  taps.pair=await p.tap('a[href*="combinations/pair"]','',3500);await snap('details');
 }),
 session('labs',async(p,snap)=>{
  await p.go('/samples/?tab=pills',4000);await p.photos();
  await snap('feed');
  const scroller=`[...document.querySelectorAll('*')].filter(e=>e.scrollHeight>e.clientHeight+300&&/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.offsetParent).sort((a,b)=>b.clientHeight-a.clientHeight)[0]||document.scrollingElement`;
  await p.js(`(()=>{window.box=${scroller};box.scrollTop=315;})()`);
  taps.scrolled=await p.js('box.scrollTop')*PHONE.scale;await p.photos();await snap('scrolled');
  taps.alerts=await p.tap('[role=tab]','Alerts',4000);await p.photos();await snap('alerts');
 }),
 session('diary',async(p,snap)=>{
  // At noon, whatever the time is: shortly after midnight the last experience would still be active.
  await p.send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const D=Date,shift=new D().setHours(12,0,0,0)-D.now();window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+shift)}static now(){return D.now()+shift}};})()`});
  await openJournal(p,seed);await p.go('/journal/',2500);await snap('diary');
  taps.entry=await p.tap('.journal-experience','A day in the studio',3500);await snap('graph');
  taps.notes=await p.tap('[role=tab]','Notes',1500);await snap('notes');
 }),
 session('stats',async(p,snap)=>{
  await openJournal(p,seed);
  // Slow the page's clock so every step of the chart animation is a full-resolution frame.
  await p.send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const D=Date,now=D.now.bind(D);let base=now(),virtual=base,rate=1;const t=()=>virtual+(now()-base)*rate;
   window.__rate=r=>{virtual=t();base=now();rate=r;};window.Date=class extends D{constructor(...a){a.length?super(...a):super(t())}static now(){return t()}};})()`});
  await p.go('/journal/consumption/',2500);await p.tap('button','Day',2000);await snap('bars');
  await p.js('__rate(.12)');taps.cumulative=await p.tap('button','Cumulative',0);
  for(let i=0;i<40;i++){await snap('rise'+String(i).padStart(2,'0'));}
  await p.js('__rate(1)');await p.wait(2500);await snap('risen');
 }),
]);
for(const r of results)if(r.status==='rejected')console.error(r.reason.message);
fs.writeFileSync(out+'taps.json',JSON.stringify(taps,null,1));console.log(taps);
process.exit(results.some(r=>r.status==='rejected')?1:0);
