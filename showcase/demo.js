// Fictional local data for an isolated Android device.
(async () => {
 const journal=window.dosingApp.journal;
 const existing=journal.read().experiences;
 if(existing.length && existing.some(e=>!e.id.startsWith('show-'))) throw Error('Use an empty demo device');
 const date=(day,time)=>new Date(new Date().setHours(time,0,0,0)-86400000*day).toISOString();
 const entry=(id,s,time,dose)=>({id,substance:s,substanceSlug:s.toLowerCase(),pwSlug:s.toLowerCase(),substanceHref:'/substances/'+s.toLowerCase()+'/',time,roa:'oral',dose,unit:'mg',notes:'',liveLogEnabled:false});
 const names=['Sunday morning','A quiet evening','Coffee with friends','Morning run','Studio session','Before bed','Study break','On the train','Early start','Coffee after lunch','Reading outside','A walk by the lake','Evening routine','At the library','Saturday in town','Morning at home'];
 const experiences=names.map((name,i)=>{
 const day=1+Math.floor(i*1.6), evening=[1,5,12].includes(i),hr=evening?21:8+(i%4);
 const entries=[entry('day'+i,evening?'Melatonin':'Caffeine',date(day,hr),evening?1:80)];
 if(i%3===0)entries.push(entry('extra'+i,'Caffeine',date(day,hr+4),40));
 return {id:'show-'+i,name,entries,checkIns:[]};});
 experiences[0].name='A day in the studio';
 experiences[0].entries.push(entry('third','Caffeine',date(1,15),35));
 experiences[0].checkIns=[{id:'one',timestamp:date(1,10),notesMarkdown:'Morning walk and a few hours of drawing.',intensity:3,enjoyment:4,effects:[]},{id:'two',timestamp:date(1,14),notesMarkdown:'Took a break outside after lunch.',intensity:2,enjoyment:4,effects:[]}];
 localStorage.setItem('dosing.substanceColors.v1',JSON.stringify({caffeine:'#ffb74d',melatonin:'#9575cd'}));
 if(!await journal.writeDurably({experiences})) throw Error('Save failed');
})()
