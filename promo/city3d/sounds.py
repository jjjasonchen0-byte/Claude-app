# Advert 3's own little sounds, made here from scratch (so nobody's licence applies): a ferry's horn across the water,
# a bicycle bell, a tram's bell, a bus's air brakes, a few gulls. → promo/public/audio/city-*.mp3
import numpy as np, subprocess, sys, tempfile, os
from scipy.signal import butter, sosfilt, fftconvolve
SR=44100; rng=np.random.default_rng(7); OUT=sys.argv[1]
T=lambda s: np.arange(int(SR*s))/SR
def bp(x,lo,hi,o=2): return sosfilt(butter(o,[lo,hi],'band',fs=SR,output='sos'),x)
def room(x,len_s,wet,lo=150,hi=5000,pre=.02):
    n=int(SR*len_s); ir=np.stack([bp(rng.standard_normal(n)*np.exp(-np.arange(n)/SR*6.9/len_s),lo,hi) for _ in 'LR']); ir/=np.sqrt((ir**2).sum(1,keepdims=True)); ir=np.pad(ir,((0,0),(int(SR*pre),0)))
    w=np.stack([fftconvolve(x,i) for i in ir]); d=np.pad(x,(0,w.shape[1]-len(x))); return d[None]*(1-wet)+w*wet*3
def save(name,y,peak=.8):
    y=y/np.abs(y).max()*peak; f=tempfile.mktemp('.raw'); y.T.astype('<f4').tofile(f); subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i',f,'-b:a','192k',f'{OUT}/city-{name}.mp3'],check=True); os.remove(f); print(name,round(y.shape[1]/SR,2),'s, loudest at',round(float(np.abs(y).sum(0).argmax())/SR*30,1),'frames')
# horn: two reeds, a fourth apart, a little unsteady, buzzing, then the harbour's echo
t=T(1.25); env=np.clip(t/.09,0,1)*np.clip((1.25-t)/.16,0,1); h=0
for f0,a in ((174.6,1),(220,.8),(261.6,.45)):
    ph=2*np.pi*np.cumsum(f0*(1+.0025*np.sin(2*np.pi*5.1*t)-.03*np.exp(-t/.05)))/SR; h=h+a*sum(np.sin(k*ph+k)/k**.9 for k in range(1,13))
h=bp(np.tanh(h*.7),90,2400)*env; y=room(h,2.2,.42,120,2200,.05); e=np.pad(h,(int(SR*.62),0))*.22; y=np.pad(y,((0,0),(0,max(0,len(e)-y.shape[1])))); y[:,:len(e)]+=e; save('ferry-horn',y)
# a bell: struck metal, its overtones not in tune with each other, the high ones dying first
def strike(fs,d,a=1,n=1.4): t=T(n); return a*sum(g*np.sin(2*np.pi*f*t+p)*np.exp(-t/(d*q)) for f,g,q,p in fs)+a*.25*bp(rng.standard_normal(len(t)),3000,9000)*np.exp(-t/.004)
def place(hits,total): y=np.zeros(int(SR*total)); [y.__setitem__(slice(int(SR*at),int(SR*at)+len(s)),y[int(SR*at):int(SR*at)+len(s)]+s) for at,s in hits]; return y
B=[(2480,1,1,0),(2503,.6,1,1),(3910,.55,.6,2),(5620,.35,.4,0),(7350,.2,.25,1)]
hits=[(g+i*.052,strike(B,.22,.55+.45*(i%2==0),1.1)) for g in (0,.36) for i in range(5)]; save('bike-bell',room(place(hits,1.9),.5,.16,600,8000))
M=[(1046,1,1,0),(1051,.5,1,1),(2090,.6,.7,1),(2870,.5,.5,2),(5480,.25,.25,0),(523,.25,.8,1)]
save('tram-bell',room(place([(0,strike(M,.5)),(.3,strike(M,.5,.92))],2.0),.7,.2,300,7000))
# air brakes: a sharp hiss easing off, then a small one
t=T(.9); n=rng.standard_normal(len(t)); hiss=bp(n,1800,11000)*(np.clip(t/.012,0,1)*np.exp(-t/.17)+.35*np.clip((t-.42)/.01,0,1)*np.exp(-np.maximum(0,t-.42)/.07)); save('bus-air',room(hiss,.35,.14,500,8000))
# gulls: a falling, rasping cry, several birds at different distances
def cry(f,d): t=T(d); u=t/d; fr=f*(1+.38*np.sin(np.pi*np.minimum(1,u*1.5))**1.4-.25*u); ph=2*np.pi*np.cumsum(fr*(1+.012*np.sin(2*np.pi*31*t)))/SR; return sum(np.sin(k*ph)*g for k,g in ((1,.5),(2,1),(3,.55),(4,.3)))*(1+.5*np.sin(2*np.pi*43*t))*np.sin(np.pi*np.minimum(1,u*1.02))**.7
hits=[(at,cry(f,d)*g) for at,f,d,g in ((.05,760,.42,.9),(.55,740,.34,.7),(.93,720,.30,.6),(1.5,905,.36,.35),(1.9,880,.30,.3),(2.5,690,.45,.5),(3.0,670,.34,.4),(3.38,660,.28,.32))]
save('gulls',room(bp(place(hits,4.0),700,6000),1.6,.5,500,5000))
