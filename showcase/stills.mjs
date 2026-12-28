// Retakes the homepage tour, the README pictures and the store screenshots from the running app.
import {createCanvas,loadImage} from '@napi-rs/canvas';
import fs from 'node:fs';
import {open,openJournal,PHONE,DESKTOP,PILLS} from './rig.mjs';
const seed=fs.readFileSync('history.js','utf8'),out='work/stills/';
fs.mkdirSync(out,{recursive:true});
const settled=9000; // The first sample batch and its progress bar.
async function reference(view,tag){const p=await open({view});try{
  await p.go('/substances/lsd/',3000);await p.shot(out+'substance-overview'+tag+'.png');
  await p.go('/substances/mdma/',3000);
  if(view.mobile)await p.tap('[role=tab]','Dose',1500);
  else{await p.js(`(()=>{const d=[...document.querySelectorAll('.dosing-dose-card,[data-dv2-native-panel=dosing]')].find(e=>e.offsetParent);for(let b=d;b;b=b.parentElement)if(b.scrollHeight>b.clientHeight+50&&/auto|scroll/.test(getComputedStyle(b).overflowY)){b.scrollTop+=d.getBoundingClientRect().top-190;return}scrollBy(0,d.getBoundingClientRect().top-190)})()`);await p.wait(1200);}
  await p.shot(out+'substance-dose'+tag+'.png');
 }finally{await p.close();}}
async function samples(view,tag){const p=await open({view,storage:PILLS});try{
  await p.go('/samples/',settled);
  if(view.mobile){await p.js(`(()=>{const b=[...document.querySelectorAll('*')].filter(e=>e.scrollHeight>e.clientHeight+300&&/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.offsetParent).sort((a,b)=>b.clientHeight-a.clientHeight)[0]||document.scrollingElement;b.scrollTop=143;})()`);await p.wait(2500);}
  await p.shot(out+'samples-feed'+tag+'.png');
  await p.go('/samples/?tab=alerts',4000);await p.shot(out+'sample-alerts'+tag+'.png');
 }finally{await p.close();}}
async function journal(view,tag){const p=await open({view});try{
  const id=await openJournal(p,seed);
  await p.go('/journal/',3000);await p.shot(out+'journal-history'+tag+'.png');
  await p.go('/journal/experience/?id='+id,4000);await p.shot(out+'experience-timeline'+tag+'.png');
  await p.go('/journal/consumption/',3500);await p.shot(out+'consumption-statistics'+tag+'.png');
  await p.go('/journal/spending/',3500);await p.shot(out+'spending-statistics'+tag+'.png');
 }finally{await p.close();}}
// Name one or more of reference, samples and journal to retake only those.
const only=process.argv.slice(2),wanted=[reference,samples,journal].filter(job=>!only.length||only.includes(job.name));
const jobs=[PHONE,DESKTOP].flatMap(view=>wanted.map(job=>job(view,view.mobile?'':'-desktop')));
const failed=(await Promise.allSettled(jobs)).filter(r=>r.status==='rejected');
for(const f of failed)console.error(f.reason.message);
process.exit(failed.length?1:0);
