"""Fracton vertical film. Times are seconds, coordinates are in the 1080 x 1920 frame."""
from pathlib import Path
import math,sys,subprocess as sp,json,bisect,time
import moderngl as gl
from PIL import Image
from math import sin,cos,pi
from functools import lru_cache

fps=60
quick='--proof' in sys.argv
W,H=(540,960) if quick else (1080,1920)
ctx=gl.create_standalone_context()
program=ctx.program(vertex_shader="""#version 330
out vec2 pix;
void main(){
 vec2 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 pix=uv*vec2(1080.,1920.);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}""",fragment_shader=Path('stage.glsl').read_text())
quad=ctx.vertex_array(program,[])
fbo=ctx.simple_framebuffer((W,H),components=4)
fbo.use()
ctx.enable(gl.BLEND)
ctx.blend_func=gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA
@lru_cache(maxsize=13)
def texture(path):
 with Image.open(path) as im:
  tex=ctx.texture(im.size,4,im.convert('RGBA').tobytes())
 tex.repeat_x=tex.repeat_y=False
 tex.build_mipmaps()
 tex.anisotropy=4.
 return tex
# Screens recorded by takes.mjs, and where the app was tapped to get from one to the next.
def take(name):return 'work/takes/'+name+'.png'
TAPS=json.loads(Path('work/takes/taps.json').read_text())
RISE=sorted(p.stem for p in Path('work/takes').glob('rise[0-9]*.png'))+['risen']
def blend(a,b,t):return a+(b-a)*t
def curve(t,a,b):
 v=min(1.,max(0.,(t-a)/(b-a)))
 return v*v*(3.-2.*v)
def glide(t,a,b):
 v=min(1.,max(0.,(t-a)/(b-a)))
 return 1.-(1.-v)**4
def uniform(name,v):program[name].value=v
def draw(path,layer,x,y,width,alpha=1.,angles=(0.,0.,0.),spin=0.):
 if alpha<.002 or width<1:return
 uniform('layer',layer);uniform('center',(x,y));uniform('width',width);uniform('opacity',min(alpha,1.))
 uniform('angles',tuple(a*pi/180 for a in angles));uniform('spin',spin)
 if layer==1:
  if isinstance(path,tuple):
   path,other,mode,phase=path
   texture(other).use(1)
   uniform('phase',phase)
  else:
   mode=0
   texture(path).use(1)
  uniform('transition',mode)
  uniform('nextPlate',1)
  uniform('systemBar',2)
  texture('system-bar.png').use(2)
 texture(path).use(0)
 quad.render(vertices=3)
def text(name,y,w=1080,a=1.,x=540):draw('work/'+name+'.png',2,x,y,w,a)
def phone(img,x,y,w,yaw=0.,pitch=0.,roll=0.,a=1.):draw(img,1,x,y,w,a,(pitch,yaw,roll))
def label(name,u,end):
 show=glide(u,0,.47)
 fade=curve(u,end-.32,end)
 text(name+'-title',194+28*(1.-show)-18*fade,950+14*show,show*(1.-fade))

def switch(a,b,t,start,end,mode=3):
 if t<=start:return a
 if t>=end:return b
 return (a,b,mode,curve(t,start,end))

def rise(t):
 # Space the recorded animation frames evenly. Only blend adjacent chart states.
 pos=(len(RISE)-1)*min(1,max(0,t))
 i=int(pos)
 return switch(take(RISE[i]),take(RISE[min(i+1,len(RISE)-1)]),pos,i,i+1,1)

def screen_at(j,u):
 if j==0:
  touches(u,(.36,'search'),(2.14,'result'))
  for until,name in [(.70,'library'),(.87,'typed1'),(1.04,'typed2'),(2.36,'typed3')]:
   if u<until:return take(name)
  return switch(take('typed3'),take('overview'),u,2.36,2.71)
 if j==1:
  touches(u,(.92,'chart'))
  return switch(take('breakdown'),take('curve'),u,.95,1.12,1)
 if j==2:
  touches(u,(1.39,'pair'))
  return switch(take('pair'),take('details'),u,1.45,1.83)
 if j==3:
  touches(u,(2.43,'alerts'))
  if u<2.4:
   return switch(take('feed'),take('scrolled'),u,.48,1.86,2)
  return switch(take('scrolled'),take('alerts'),u,2.48,2.86,4)
 if j==4:
  touches(u,(.99,'entry'),(3.23,'notes'))
  if u<3:
   return switch(take('diary'),take('graph'),u,1.04,1.44)
  return switch(take('graph'),take('notes'),u,3.28,3.65,5)
 touches(u,(.78,'cumulative'))
 if u<.82:return take('bars')
 return rise((u-.82)/.86)

# The main camera stays on the entire device through each chapter.
def camera(t):
 v=t-4.8
 start=glide(t,2.4,3.55)
 rise=curve(t,4.23,5.08)
 x=540+14*sin(v*1.03)+72*(1-start)
 y=955+113*rise+7*sin(.84*v)
 size=674-40*rise+10*sin(v*1.17-.45)-179*(1-start)
 yaw=37*(1-start)+6*sin(.96*v+.6)
 pitch=-2.7*cos(.72*v)+3*(1-start)
 roll=1.18*sin(.83*v)+4*(1-start)
 return x,y,size,yaw,pitch,roll

def touches(u,*events):
 for when,name in events:
  if 0<u-when<.435:uniform('tap',(*TAPS[name],(u-when)/.435))
def render(t):
 uniform('tap',(0.,0.,0.))
 uniform('time',t)
 fade=(.77+.23*curve(t,0,.3))*(1-curve(t,35.56,36))
 uniform('fall',fade)
 pulse=sum(math.exp(-((t-at)/.125)**2) for at in [2.4,4.8,9.6,12,16.8,21.6,26.4,28.8,31.2])
 uniform('flash',pulse)
 uniform('tint',(1.,.395,.094))
 iris='../fracton-site/public/images/landing/hero-eye.webp'
 if t<2.4:
  z=glide(t,0,1.42)
  push=curve(t,1.92,2.52)
  draw(iris,0,540,934,2450+2700*(1.-z)+1800*push,.94,spin=.18*(1-z)-t*.04)
  text('phi',918,475-110*z,(.68+.32*curve(t,0,.28))*(1-curve(t,.53,.88)))
  text('wordmark',945+56*(1.-glide(t,.62,1.23)),815+45*t,curve(t,.61,.97)*(1.-curve(t,2.04,2.39)))
  return
 elif t<4.8:
  s=glide(t,2.4,3.6)
  draw(iris,0,540,950,3600-900*s,.72-.51*curve(t,4.04,4.8),spin=-.1-(t-2.4)*.062)
  phone(take('welcome'),*camera(t),a=curve(t,2.4,2.68))
  return
 elif t<31.2:
  cuts=[4.8,9.6,12.,16.8,21.6,26.4,28.8,31.2]
  j=bisect.bisect_right(cuts,t)-1
  u=t-cuts[j]
  draw(iris,0,540+220*sin(.37*(t-4.8)),955+144*sin(.44*(t-4.8)),2780+218*sin(.65*(t-4.8)),.21+.035*sin(t*1.1),spin=-.25+.045*(t-4.8))
  if j<6:
   screen=screen_at(j,u)
   if u<.14:
    prior=take(['welcome','overview','curve','details','alerts','notes'][j])
    screen=switch(prior,screen,u,0,.14,1)
   phone(screen,*camera(t))
   label(['search','time','combo','labs','notes','stats'][j],u,cuts[j+1]-cuts[j])
  else:
   # Two side views unfold behind a centered hero phone, inside the portrait frame.
   s=curve(u,0,.90)
   out=curve(u,1.79,2.39)
   spread=curve(u,.10,1.09)*(1-out)
   for direction,name in [(-1,'feed'),(1,'overview')]:
    phone(take(name),540+direction*298*spread,970+28*spread,345+18*spread,24*direction,0,4*direction*spread,spread)
   pose=[blend(a,b,s) for a,b in zip(camera(t),(540,951,465+13*u,-6+4*u,1,0))]
   pose[2]*=1-.18*out
   phone(switch(take('risen'),take('graph'),u,.02,.22,1),*pose,a=1.-out)
  return
 u=t-31.2
 enter=glide(u,0,1.38)
 draw(iris,0,540,849,3070+1450*(1-enter)-235*curve(u,1.,2.5)-88*u,.91,spin=-.11*u+.23*(1-enter))
 text('wordmark',854-172*curve(u,.8,1.5),922-147*curve(u,.8,1.5),curve(u,0,.34))
 text('tagline',941+72*(1-glide(u,.96,1.8)),873,curve(u,.98,1.49))
 text('call',1650+60*(1-glide(u,1.51,2.33)),1010,curve(u,1.53,2.))

if __name__=='__main__':
 if '--frames' in sys.argv:
  for t in map(float,sys.argv[sys.argv.index('--frames')+1:]):
   render(t)
   Image.frombytes('RGB',(W,H),fbo.read(components=3)).save('work/frame%.2f.png'%t)
  sys.exit()
 Path('output').mkdir(exist_ok=True)
 target='work/proof.mp4' if quick else 'output/Fracton-Vertical-v3.mp4'
 codec=['-c:v','libx264','-preset','medium','-crf','16'] if '--cpu' in sys.argv else ['-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','17','-b:v','11M','-maxrate','23M','-bufsize','32M']
 encode=sp.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',f'{W}x{H}','-r',str(fps),'-i','-','-i','work/score.wav','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',*codec,'-g','120','-c:a','aac','-b:a','256k','-movflags','+faststart','-metadata','title=Fracton | Use drugs more safely.',target],stdin=sp.PIPE)
 start=time.time()
 for i in range(36*fps):
  render(i/fps)
  encode.stdin.write(fbo.read(components=4))
  if i%240==0:print(i,round(time.time()-start,1),flush=True)
 encode.stdin.close()
 sys.exit(encode.wait())
