import {createCanvas,GlobalFonts,loadImage} from '@napi-rs/canvas';
import fs from 'node:fs';
for(const face of ['Logo','Symbol','Title','Body','Semibold','Code']) GlobalFonts.registerFromPath('work/fonts/'+face+'.ttf','Fr'+face);
const iris=await loadImage('../fracton-site/public/images/landing/hero-eye.webp');
const set=(c,name,size,color='white')=>{c.font=size+'px Fr'+name;c.fillStyle=color;c.textAlign='left'};
function wordmark(c,x,y,size,center=false) {
 const parts=[['Logo','fract'],['Symbol','ϕ'],['Logo','n']];
 function width([font,word]){set(c,font,size);return c.measureText(word).width;}
 if(center)x-=parts.reduce((s,p)=>s+width(p),0)/2;
 for (const p of parts){const advance=width(p);c.fillText(p[1],x,y);x+=advance;}
}
function artboard(w,h,name){
 const canvas=createCanvas(w,h), c=canvas.getContext('2d');
 c.fillStyle='black';c.fillRect(0,0,w,h);
 const s=w/2000;c.scale(s,s);c.translate(0,h/s/2-400);
 c.save(); c.translate(1480,400);
 c.drawImage(iris,-805,-537,1610,1074);
 const grad=c.createRadialGradient(0,0,264,0,0,516);
 grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(.49,'rgba(0,0,0,.24)');grad.addColorStop(1,'#000');
 c.fillStyle=grad;c.fillRect(-860,-580,1740,1160);c.restore();
 wordmark(c,124,206,81);
 set(c,'Title',109);c.fillText('Use drugs',120,389);c.fillText('more safely.',120,508);
 set(c,'Body',35,'#c7cdd5');c.fillText('Doses, combinations, lab-tested samples',122,606);c.fillText('and a journal that stays on your device.',122,655);
 fs.writeFileSync(name,canvas.toBuffer(name.endsWith('png')?'image/png':'image/webp',96));
}
if(process.argv.includes('--wide')){
 artboard(2000,800,'work/banner.webp');
 artboard(1024,500,'work/feature-graphic.png');
}
export {createCanvas,fs,set,wordmark};
