// Drives the running app (npm run dev in fracton-site) in a throwaway headless Chrome over CDP.
// Never opens a personal profile: every run starts with an empty one and fictional data.
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';

export const site=process.env.FRACTON_URL||'http://localhost:4321';
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';

/**
 * Status bar and gesture bar heights in CSS pixels, as on a 1080 x 2400 phone.
 * The installed app starts below the status bar, so the page is that much shorter and shot() adds the bar.
 */
export const PHONE={width:405,height:900,scale:1080/405,mobile:true,top:50,bottom:24};
export const DESKTOP={width:1440,height:900,scale:1600/1440,mobile:false,top:0,bottom:0};

export async function open({view=PHONE,accent='blue',locale='en-GB',storage={}}={}){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'fracton-rig-'));
 const child=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--hide-scrollbars','--force-color-profile=srgb','--lang='+locale,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
 const endpoint=await new Promise((ok,err)=>{let log='';child.stderr.on('data',d=>{log+=d;const m=log.match(/ws:\/\/[^\s]+/);if(m)ok(m[0]);});child.on('exit',()=>err(Error('Chrome closed: '+log.slice(-400))));});
 const port=new URL(endpoint).port;
 const target=(await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page');
 const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(ok=>ws.onopen=ok);
 let id=0;const pending=new Map(),listeners=new Set();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.err(Error(m.error.message)):p.ok(m.result);}else for(const l of listeners)l(m);};
 const send=(method,params={})=>new Promise((ok,err)=>{pending.set(++id,{ok,err});ws.send(JSON.stringify({id,method,params}));});
 const js=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await send('Page.enable');await send('Runtime.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:view.width,height:view.height-view.top,deviceScaleFactor:view.scale,mobile:view.mobile});
 await send('Emulation.setLocaleOverride',{locale});
 if(view.mobile){
  await send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom:view.bottom}});
 }
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  if(location.origin!==${JSON.stringify(new URL(site).origin)})return;
  localStorage.setItem('dosing.accent.v1',${JSON.stringify(accent)});
  localStorage.setItem('dosing.more.themeMode.v1','dark');localStorage.setItem('dosing.theme.v1','dark');
  sessionStorage.setItem('dosing_onboarding_v2_shown_session','true');localStorage.setItem('dosing_onboarding_offer_dismissed_at',String(Date.now()));
  for(const [key,value] of Object.entries(${JSON.stringify(storage)}))localStorage.setItem(key,value);
  const style=document.createElement('style');
  style.textContent='astro-dev-toolbar{display:none!important}';
  (document.head||document.documentElement)?.append(style);
  document.addEventListener('DOMContentLoaded',()=>document.head.append(style));
  document.addEventListener('astro:page-load',()=>document.head.append(style));
 })()`});
 const page={send,js,wait,
  async go(url,settle=2500){
   const loaded=new Promise(ok=>{const l=m=>{if(m.method==='Page.loadEventFired'){listeners.delete(l);ok();}};listeners.add(l);});
   await send('Page.navigate',{url:site+url});await Promise.race([loaded,wait(20000)]);
   await js('document.fonts.ready.then(()=>1)');await wait(settle);
  },
  /** Centre of the first visible match, in CSS pixels. Text matches the trimmed label. */
  async find(selector,text=''){
   const p=await js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&getComputedStyle(e).visibility!=='hidden'&&(!${JSON.stringify(text)}||e.textContent.trim().replace(/\\s+/g,' ').startsWith(${JSON.stringify(text)}))});if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
   if(!p)throw Error('Not found: '+selector+' '+text);return p;
  },
  async tap(selector,text='',settle=900){
   const [x,y]=await page.find(selector,text);
   for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
   await wait(settle);return [x*view.scale,(y+view.top)*view.scale].map(Math.round);
  },
  /** Waits until every photo on the screen is there, which takes a while the first time a server fetches them. */
  async photos(limit=45000){
   for(const until=Date.now()+limit;Date.now()<until;await wait(500)){
    if(await js(`(()=>{const seen=[...document.images].filter(i=>{const r=i.getBoundingClientRect();return i.offsetParent&&r.width>40&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;});return seen.length>3&&seen.every(i=>i.complete&&i.naturalWidth);})()`))return wait(900);
   }
   console.warn('Some photos did not load');
  },
  async type(text){await send('Input.insertText',{text});},
  /** A PNG buffer of the whole screen; with a file name it is also saved. */
  async shot(file=''){
   let png=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64');
   if(view.top){
    const app=await loadImage(png),w=Math.round(view.width*view.scale),h=Math.round(view.height*view.scale),y=h-app.height;
    const canvas=createCanvas(w,h),c=canvas.getContext('2d');
    c.drawImage(await loadImage('system-bar.png'),0,0,w,y+1);c.drawImage(app,0,y);
    c.fillStyle='#f4f5f7';c.beginPath();c.roundRect(w/2-142,h-34,284,10,5);c.fill();
    png=canvas.toBuffer('image/png');
   }
   if(file){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,png);}
   return png;
  },
  async close(){ws.close();child.kill();await new Promise(ok=>child.exitCode===null?child.on('exit',ok):ok());await wait(300);try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:5});}catch{}}
 };
 return page;
}

/** The journal asks about encryption the first time it opens. */
export async function openJournal(page,seed){
 await page.go('/journal/',1500);await page.tap('button','No, continue');return page.js(seed);
}
