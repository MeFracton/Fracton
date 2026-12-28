import {createCanvas,fs,set,wordmark} from './brand.mjs';

// Transparent title plates for the motion renderer. Render lettering at twice final resolution.
function plate(name,w,h,paint) {
 const canvas=createCanvas(w*2,h*2),c=canvas.getContext('2d');c.scale(2,2);
 paint(c,w,h);fs.writeFileSync('work/'+name+'.png',canvas.toBuffer('image/png'));
}
function typeset(c,text,x,y,font,size,color='#fffbf4',tracking=0) {
 set(c,font,size,color);
 if(!tracking){c.textAlign='center';c.fillText(text,x,y);return;}
 const chars=[...text],width=chars.reduce((a,b)=>a+c.measureText(b).width,0)+(chars.length-1)*tracking;
 x-=width/2;
 for (let char of chars){c.fillText(char,x,y);x+=c.measureText(char).width+tracking;}
}
plate('wordmark',920,330,(c)=>wordmark(c,460,225,222,true));
plate('phi',330,330,(c)=>typeset(c,'ϕ',165,224,'Symbol',285));
plate('tagline',1060,288,c=>{
 typeset(c,'Use drugs',530,113,'Title',112,'#fffaf5',-4);
 typeset(c,'more safely.',530,231,'Title',112,'#fffaf5',-4);
});
plate('call',1020,224,c=>{
 typeset(c,'fracton.me',510,94,'Semibold',84,'#fffaf5',-2);
 typeset(c,'FREE  /  OPEN SOURCE',510,174,'Code',31,'#ffb956',4);
});
for (const [file,caption,kicker] of [
 ['search','Find a substance.','01   /   LIBRARY'],
 ['time','Explore the timing.','02   /   TIMELINE'],
 ['combo','Check combinations.','03   /   INTERACTIONS'],
 ['labs','See lab results.','04   /   DRUG CHECKING'],
 ['notes','Keep a private log.','05   /   JOURNAL'],
 ['stats','Spot patterns.','06   /   HISTORY']
]){
 plate(file+'-title',1080,244,c=>{
 typeset(c,kicker,540,65,'Code',29,'#ffbc66',4);
 typeset(c,caption,540,179,'Title',caption.length>=19?88:95,'#fffaf4',-3.1);
 });
}
