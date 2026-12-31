// Turns work/stills into the pictures the homepage, the README and the store listings use.
import {createCanvas,loadImage} from '@napi-rs/canvas';
import fs from 'node:fs';
const root='../',site=root+'fracton-site/public/images/landing/',stills='work/stills/';
const still=name=>loadImage(stills+name+'.png');
const canvas=(w,h)=>{const c=createCanvas(w,h),g=c.getContext('2d');g.imageSmoothingQuality='high';return [c,g];};
const save=async(c,file,quality=86)=>fs.writeFileSync(file,file.endsWith('.png')?await c.encode('png'):await c.encode('webp',quality));

const tour=['substance-overview','substance-dose','samples-pills','journal-history','experience-timeline','consumption-statistics','spending-statistics'];
for(const name of tour)for(const [suffix,w,h] of [['',700,1542],['-desktop',1600,1000]]){
 const [c,g]=canvas(w,h),image=await still(name+suffix);
 // The phone frame on the homepage is a touch shorter than the screen: trim below the gesture bar.
 g.drawImage(image,0,0,image.width,image.width*h/w,0,0,w,h);
 await save(c,site+name+suffix+'.webp');
}

const phones=['substance-dose','samples-pills','experience-timeline','spending-statistics'];
{
 const [c,g]=canvas(2000,989);
 for(const [i,name] of phones.entries()){
  const x=25+i*499,box=(inset,r,colour)=>{g.beginPath();g.roundRect(x+inset,8+inset,454-inset*2,972-inset*2,r);g.fillStyle=colour;g.fill();};
  box(0,64,'#2c3744');box(2,62,'#1b232d');
  g.save();g.beginPath();g.roundRect(x+15,23,424,942,49);g.clip();g.drawImage(await still(name),x+15,23,424,942);g.restore();
 }
 await save(c,root+'.github/images/phones.webp',90);
}
for(const [name,file] of [['samples-pills-desktop','samples'],['journal-history-desktop','journal']]){
 const [c,g]=canvas(1600,1000);g.beginPath();g.roundRect(0,0,1600,1000,24);g.clip();g.drawImage(await still(name),0,0,1600,1000);
 await save(c,root+'.github/images/'+file+'.webp',90);
}
for(const [i,name] of phones.entries()){
 // Store pages show the app without a status bar.
 const image=await still(name),top=134,height=image.height-top;
 const [f,fg]=canvas(720,Math.round(720*height/1080));fg.drawImage(image,0,top,1080,height,0,0,f.width,f.height);
 await save(f,`${root}fastlane/metadata/android/en-US/images/phoneScreenshots/${i+1}.png`);
 const [p,pg]=canvas(1080,1920),w=Math.round(1920*1080/height);
 pg.fillStyle='#0f151b';pg.fillRect(0,0,1080,1920);pg.drawImage(image,0,top,1080,height,(1080-w)/2,0,w,1920);
 await save(p,`${root}store/google-play/phone-${i+1}.png`);
}
