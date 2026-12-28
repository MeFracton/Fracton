"""Original score, 100 bpm, 15 bars. Run from showcase/."""
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io.wavfile import write

sr=48000
rng=np.random.default_rng(763)
tau=2*np.pi
mix=np.zeros((36*sr,2))
room=np.zeros_like(mix)

def clock(sec): return np.arange(round(sec*sr))/sr
def hz(note): return 440*2**((note-69)/12)
def put(at,x,gain,pan=0,send=0):
    i=round(at*sr)
    n=min(len(x), len(mix)-i)
    if n<=0: return
    v=x[:n,None]*gain*np.sqrt([1-pan,1+pan])
    mix[i:i+n]+=v
    room[i:i+n]+=v*send

def noise(t,lo,hi):
    sos=signal.butter(2,[lo,hi],'bandpass',fs=sr,output='sos')
    x=signal.sosfilt(sos,rng.normal(size=len(t)))
    return x/np.std(x)

def env(t,attack,decay,tail=.04):
    return (1-np.exp(-t/attack))*np.exp(-t/decay)*np.clip((t[-1]-t)/tail,0,1)**2

def glass(at,n,gain,pan):
    t=clock(2.6)
    a=tau*hz(n)*t
    x=np.sin(a+.82*np.sin(2.002*a)*np.exp(-t*14))
    x+=.24*np.sin(2.003*a)*np.exp(-t*5)+.1*np.sin(4.01*a)*np.exp(-t*12)
    x*=env(t,.003,.43)
    put(at,x,gain,pan,.51)
    put(at+.45,x,gain*.205,-pan,.45)
    put(at+.90,x,gain*.085,pan,.32)

def bed(at,notes,gain):
    t=clock(5.)
    for j,n in enumerate(notes):
        for side in (-1,1):
            a=tau*t*hz(n)*2**(side*.0038)+rng.uniform(0,tau)
            a+=.12*np.sin(tau*t*.41+j*1.6)
            x=np.sin(a)+.21*np.sin(2*a)+.08*np.sin(3*a)
            put(at+j*.022,x*env(t,.26,2.7,2.4),gain,side*.72,.45)

def bass(at,n,gain,length=.48):
    t=clock(length)
    a=hz(n)*t*tau
    x=np.sin(a)+.35*np.sin(2*a)+.11*np.sin(3*a)
    put(at,x*env(t,.019,length*.87,min(.2,length*.4)),gain)

def kick(at,gain):
    t=clock(.48)
    tone=np.sin(tau*(49*t+2.6*(1-np.exp(-44*t))+.36*(1-np.exp(-420*t))))
    put(at,(tone+.035*noise(t,2400,6800)*np.exp(-235*t))*env(t,.0009,.113),gain)

def tick(at,gain,pan):
    t=clock(.105)
    x=np.sin(tau*t*813)+.61*np.sin(tau*t*1297)+.63*noise(t,3500,8100)
    put(at,x*env(t,.00045,.011),gain,pan,.49)

def brush(at,gain):
    t=clock(.29)
    x=noise(t,940,6900)*(.62+.38*np.cos(t*383)*np.exp(-t*46))
    put(at,x*env(t,.0013,.053),gain,.09,.49)
    put(at,np.sin(tau*t*209)*env(t,.001,.031),gain*.9,-.08,.22)

# F#m9, Dmaj9, Aadd9, E6sus. Let the title settle on A.
chords=[(30,[52,57,61,68]),(38,[54,57,61,64]),(33,[52,59,61,64]),(35,[52,56,61,66])]
motifs=[[(0,73),(3,76),(6,68),(11,69)],[(0,66),(6,73),(10,76),(14,73)],
        [(0,71),(2,73),(6,76),(11,68)],[(0,66),(5,64),(9,68),(12,71)]]
for bar,c in enumerate([0,1,0,1,2,3,0,1,2,3,0,1,3,2,2]):
    at=2.4*bar
    root,notes=chords[c]
    bed(at,notes,.029 if bar!=14 else .016)
    if 2<=bar<=11:
        for i in [0,6,8,11]:
            if i==8 and bar%2 or i==11 and not bar%2: continue
            kick(at+i*.15,.50 if not i else .37)
        for i in [4,12]: brush(at+i*.15+.008,.088)
        for i in [2,3,6,9,10,14,15]:
            t=clock(.14)
            put(at+i*.15+(.013 if i%2 else 0),noise(t,7200,14100)*env(t,.001,.017 if i%2 else .033),.013 if i%2 else .029,.42*(-1)**i,.15)
        bass(at+.066,root,.22,.71)
        bass(at+.909,root+12,.105,.26)
        bass(at+1.285,root,.178,.49)
        bass(at+1.81,root+7 if bar%2 else root+12,.095,.34)
    elif bar<14:
        kick(at,.415 if bar else .26)
        bass(at+.07,root,.176,1.87 if bar!=13 else 3.5)
    line=motifs[c]
    if bar==0: line=[(1,73),(6,76),(8,80)]
    if bar in (1,5,9): line=[(0,78),(5,76),(10,73)]
    if bar==12: line=[(0,71),(3,73),(6,76),(9,80)]
    if bar==13: line=[(0,69),(1,73),(2,76),(8,81)]
    if bar==14: line=[]
    for i,(step,n) in enumerate(line):
        glass(at+.15*step,n,[.12,.084,.093,.074][i],[-.21,.33,-.19,.25][i])
    if 4<=bar<=11:
        for i,k in enumerate([3,7,10,14]):
            glass(at+k*.15,notes[(i+bar)%4],.042,(-1)**i*.58)

for at in [5.16,6.94,10.52,13.39,19.23,22.59,24.83,27.18]: tick(at,.118,-.09)
for at in [2.4,4.8,9.6,12,16.8,21.6,26.4,28.8,31.2]:
    t=clock(1.7)
    for side in [-1,1]:
        sweep=noise(t,370,3100)*np.exp(-abs(t-.74)/np.where(t<.74,.146,.26))
        put(at-.77+side*.018,sweep,.037 if at in (4.8,28.8,31.2) else .022,side*.84,.51)

# Stereo tails with a short pre-delay.
for k in range(2):
    t=clock(2.9)
    ir=noise(t,190,4900)*env(t,.055,.47,.4)
    ir/=np.linalg.norm(ir)
    mix[1370:,k]+=.68*signal.fftconvolve(room[:,k],ir)[:len(mix)-1370]
mix=signal.sosfilt(signal.butter(2,30,'highpass',fs=sr,output='sos'),mix,axis=0)
mix*=np.clip((36-clock(36)[:,None])/1.86,0,1)**2
mix=.876*np.tanh(1.51*mix)
Path('work').mkdir(exist_ok=True)
write('work/score.wav',sr,(mix*32767).astype('int16'))

