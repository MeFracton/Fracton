// Fictional journal for the homepage and GitHub pictures. Runs inside the rig's empty browser only.
(async () => {
 const journal=window.dosingApp.journal;
 if(journal.read().experiences.length) throw Error('Use an empty demo browser');
 const S={lsd:['LSD','sublingual','µg'],mdma:['MDMA','oral','mg'],cannabis:['Cannabis','smoked','mg'],alcohol:['Alcohol','oral','ml'],ketamine:['Ketamine','insufflated','mg'],caffeine:['Caffeine','oral','mg'],mushrooms:['Psilocybin mushrooms','oral','g'],'2c-b':['2C-B','oral','mg']};
 const slugs={cannabis:'cannabis-thc',mushrooms:'psilocybin-mushrooms'};
 const colours={lsd:'#2196f3',mdma:'#e91e63',cannabis:'#4caf50',alcohol:'#8d6e63',ketamine:'#9c27b0',caffeine:'#ffb300',mushrooms:'#ff7043','2c-b':'#26a69a'};
 const now=new Date();let n=0;
 const at=(days,h,m=0)=>{const d=new Date(now);d.setDate(d.getDate()-days);d.setHours(h,m,0,0);return d.toISOString();};
 const E=(key,time,dose,cost=null,notes='')=>{const [substance,roa,unit]=S[key],slug=slugs[key]||key;return {id:'e'+n++,time,substance,substanceSlug:slug,pwSlug:slug,substanceHref:'/substances/'+slug+'/',roa,roaIsCustom:false,dose,unit,timing:null,timingSource:null,liveLogEnabled:false,moneySpent:cost==null?null:{amount:cost,currency:'EUR'},notes};};
 const C=(time,notesMarkdown,intensity,enjoyment)=>({id:'c'+n++,timestamp:time,notesMarkdown,intensity,enjoyment,effects:[]});
 const X=(name,entries,checkIns=[])=>({id:'show-'+n++,name,entries,checkIns});
 const experiences=[
  X('Late shift',[E('caffeine',at(2,9),80,2),E('caffeine',at(2,14),60,2)]),
  X('Candyflip at home',[E('lsd',at(18,20,30),100,10,'Half a tab first, waited for it to settle.'),E('mdma',at(18,23),90,8,'Tested with Marquis and Simon\'s, both as expected.'),E('mdma',at(17,0,45),40)],[C(at(18,21,40),'Visuals starting, music feels great.',3,4),C(at(17,0,10),'Warm and talkative. Drinking water every half hour.',4,5)]),
  X('Movie night',[E('cannabis',at(31,21),15,5)]),
  X('Quiet evening',[E('ketamine',at(41,21),40,12)]),
  X('Friends over',[E('cannabis',at(52,20),15,5),E('alcohol',at(52,21),40,9)]),
  X('Museum day',[E('mushrooms',at(60,13),1.5,12)]),
  X('Studio session',[E('caffeine',at(66,10),100,3)]),
  X('Late summer party',[E('mdma',at(82,23),110,10),E('alcohol',at(82,21),40,8)]),
  X('Garden afternoon',[E('2c-b',at(95,15),15,9)]),
  X('Early train',[E('caffeine',at(92,7),80,3)]),
  X('Mushrooms in the woods',[E('mushrooms',at(104,13),2,14)]),
  X('Festival Saturday',[E('mdma',at(130,20),100,10),E('cannabis',at(130,23),20,5),E('alcohol',at(130,18),30,7)]),
  X('Rooftop dinner',[E('alcohol',at(151,20),60,18)]),
  X('Beach day',[E('cannabis',at(163,16),15,5)]),
  X('Concert',[E('2c-b',at(186,20),18,9),E('ketamine',at(185,0),30,10)]),
  X('Birthday',[E('mdma',at(214,22),100,10),E('alcohol',at(214,20),40,12)]),
  X('Study week',[E('caffeine',at(233,9),100,3),E('caffeine',at(232,9),100,3)]),
  X('Spring hike',[E('lsd',at(247,11),75,10)]),
  X('Quiet night in',[E('cannabis',at(271,21),15,5),E('ketamine',at(270,0),30,10)]),
  X('Reunion',[E('mdma',at(302,22),90,9),E('alcohol',at(302,20),40,10)]),
  X('Snow weekend',[E('mushrooms',at(325,14),1.5,12),E('cannabis',at(324,20),15,5)]),
 ];
 localStorage.setItem('dosing.substanceColors.v1',JSON.stringify(Object.fromEntries(Object.entries(colours).flatMap(([k,c])=>[[k,c],[slugs[k]||k,c],[S[k][0].toLowerCase(),c]]))));
 if(!await journal.writeDurably({experiences})) throw Error('Save failed');
 return experiences[1].id;
})()
