import fs from 'node:fs';
const {records}=JSON.parse(fs.readFileSync('data/live-samples/records.json','utf8'));
const dd=records.filter(r=>r.sourceId==='drugsdata');
const count=(values)=>Object.entries(values.reduce((a,v)=>(a[v]=(a[v]||0)+1,a),{})).sort((a,b)=>b[1]-a[1]).slice(0,25);
console.log('DrugsData expected labels',count(dd.flatMap(r=>r.statisticsEvidence.expected.map(s=>s.label))));
console.log('DrugsData detections',count(dd.flatMap(r=>r.statisticsEvidence.detected.map(s=>s.label))));
console.log('Zero content examples',records.filter(r=>r.sourceId==='energycontrol'&&r.dose===0).slice(0,2));
