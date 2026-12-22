# Música y efectos originales, sintetizados aquí. 120 ppm: 1 pulso = 30 fotogramas; el estribillo entra en 3,0 s.
import numpy as np, wave
SR=48000; N=SR*30; rng=np.random.default_rng(7)
mus=np.zeros((N,2)); drum=np.zeros((N,2)); fx=np.zeros((N,2)); send=np.zeros((N,2))
def put(bus,t,x,g=1,pan=0,rev=0):
    i=int(t*SR); 
    if i>=N: return
    if i<0: x=x[-i:]; i=0
    x=x[:N-i]; st=np.stack([x*np.cos((pan+1)*np.pi/4),x*np.sin((pan+1)*np.pi/4)],1)*g*1.2
    bus[i:i+len(x)]+=st
    if rev: send[i:i+len(x)]+=st*rev
def tt(d): return np.arange(int(d*SR))/SR
def lp(x,fc):
    X=np.fft.rfft(x,len(x)*2); f=np.fft.rfftfreq(len(x)*2,1/SR); return np.fft.irfft(X/(1+(f/fc)**4)**.5)[:len(x)]
def hp(x,fc):
    X=np.fft.rfft(x,len(x)*2); f=np.fft.rfftfreq(len(x)*2,1/SR); return np.fft.irfft(X*(f/fc)**2/(1+(f/fc)**4)**.5)[:len(x)]
def hz(m): return 440*2**((m-69)/12)
def fade(x,a=.003,r=.02):
    n=len(x); e=np.ones(n); A=int(a*SR); R=min(int(r*SR),n); e[:A]=np.linspace(0,1,A); e[-R:]*=np.linspace(1,0,R); return x*e
def saw(f,t,k=14): return sum(np.sin(2*np.pi*f*h*t)/h for h in range(1,k) if f*h<9000)
def stab(m,d=.34,fc=2600):
    t=tt(d); x=(saw(hz(m)*1.003,t)+saw(hz(m)*.997,t))*.5; return fade(lp(x,fc)*np.exp(-t*7))
def pluck(m,d=.5):
    t=tt(d); f=hz(m); x=np.sin(2*np.pi*f*t)*np.exp(-t*7)+.45*np.sin(2*np.pi*f*4*t)*np.exp(-t*26)+.18*np.sin(2*np.pi*f*9.2*t)*np.exp(-t*60); return fade(x)
def bass(m,d):
    t=tt(d); f=hz(m); x=np.tanh(1.6*(np.sin(2*np.pi*f*t)+.35*saw(f,t,8))); return fade(lp(x,900)*np.exp(-t*2.2),.004,.03)
def kick():
    t=tt(.32); ph=2*np.pi*(48*t+ (150/34)*(1-np.exp(-34*t))); return fade(np.tanh(1.7*np.sin(ph)*np.exp(-t*9)))
def clap():
    t=tt(.24); n=rng.standard_normal(len(t)); e=sum(np.where(t>=o,np.exp(-(t-o)*(90 if o<.02 else 20)),0) for o in (0,.01,.021)); return fade(hp(lp(n*e,7500),900)*.5)
def hat(d=.05,k=80):
    t=tt(d); return fade(hp(rng.standard_normal(len(t)),7000)*np.exp(-t*k),.001,.01)
K,CL=kick(),clap()
# IV – V – iii – vi en Do: Fmaj9, G6, Em7, Am9 (un acorde por compás de 2 s)
CH=[([65,69,72,76],41),([67,71,74,76],43),([64,67,71,74],40),([69,72,76,79],45)]
MEL=[[(0,84),(.75,81),(1.25,79)],[(0,79),(.5,81),(1,83),(1.5,86)],[(.25,83),(.75,79),(1.5,76)],[(0,81),(.5,84),(1,88),(1.5,86)]]
S0=3.0; E0=26.0
kicks=[]
# intro: tensión con pulsos sordos y subida
for i in range(6): put(mus,i*.5,stab([57,57,60,57,60,62][i],.22,700),.16,0,.3)
t=tt(1.5); rise=hp(rng.standard_normal(len(t)),1200)*(t/1.5)**2.6; put(fx,1.5,fade(rise,.01,.01),.13,0,.2)
bar=0; T=S0
while T<E0-1e-6:
    ch,b=CH[bar%4]
    lvl=1 if T>=5 else .8
    for off in (0,.375,.75,1.25,1.625):
        if T+off<E0: 
            for j,m in enumerate(ch): put(mus,T+off,stab(m,.3,2100+500*(bar%2)),.125*lvl,(-.5,-.15,.2,.5)[j],.35)
    for off,d,o in ((0,.3,0),(.5,.18,12),(.75,.22,0),(1.25,.2,0),(1.5,.18,12),(1.75,.2,7)):
        if T+off<E0: put(mus,T+off,bass(b-0+o,d),.105)
    if T>=7:
        for off,m in MEL[bar%4]:
            if T+off<E0: put(mus,T+off,pluck(m),.21,.25*(-1)**bar,.55)
    for q in range(4):
        tq=T+q*.5
        if tq>=E0: break
        gap=any(abs(tq-(c-.5))<.01 for c in (12,18,22))  # respiro justo antes de cada corte
        if not gap: put(drum,tq,K,.33); kicks.append(tq)
        if q%2: put(drum,tq,CL,.42,0,.15)
        put(drum,tq+.25,hat(.09,42),.13,.2)
        for s16 in (.125,.375): put(drum,tq+s16,hat(),.06,-.25)
    T+=2; bar+=1
for c in (3,12,18,22,26):  # platillo suave en cada cambio
    t=tt(1.3); put(drum,c,fade(hp(rng.standard_normal(len(t)),4200)*np.exp(-t*3.6)),.075,0,.3)
# final: acorde que queda sonando + remate con el logo
for j,m in enumerate([53,60,65,69,72,76,79]):
    t=tt(3.9); x=(saw(hz(m)*1.002,t,9)+saw(hz(m)*.998,t,9))*.5; put(mus,26,fade(lp(x,2200)*np.exp(-t*.7),.01,.5),.105,(j-3)/5,.6)
put(drum,26,K,.4); put(mus,26,bass(41,1.4),.14)
for i,m in enumerate([84,88,91,96]): put(mus,26.5+i*.125,pluck(m,1.0),.26,(-.3,.1,.3,0)[i],.8)
for i,m in enumerate([79,84]): put(mus,28.5+i*.125,pluck(m,1.2),.24,0,.8)
# compresión lateral con el bombo
sc=np.ones(N); 
for k in kicks:
    i=int(k*SR); n=int(.26*SR); sc[i:i+n]=np.minimum(sc[i:i+n],.38+.62*np.linspace(0,1,n)**1.3)[:len(sc[i:i+n])]
mus*=sc[:,None]
F=lambda f:f/60
# ─ efectos ─
def buzz(d):
    t=tt(d); return fade(np.tanh(2.2*np.sin(2*np.pi*152*t)*(.65+.35*np.sign(np.sin(2*np.pi*27*t)))),.012,.03)
for i in range(3): put(fx,i*1.0,hp(lp(buzz(.62),3200),140),.24)
def popx(f0,f1,d=.12):
    t=tt(d); f=f1+(f0-f1)*np.exp(-t*45); return fade(np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*26),.001)
for i,c in enumerate([22,46,70,92,110,124]): put(fx,F(c),popx(900+i*110,520+i*70),.36,(-.2,.2)[i%2],.1)
def tap():
    t=tt(.05); return fade(np.sin(2*np.pi*1150*t)*np.exp(-t*120)+.4*hp(rng.standard_normal(len(t)),3000)*np.exp(-t*220),.0005,.01)
for c in (246,294,356,412,948,1716): put(fx,F(c),tap(),.5)
def whoosh(d=.42):
    t=tt(d); return fade(lp(hp(rng.standard_normal(len(t)),500),3800)*np.sin(np.pi*t/d)**2.4,.01,.03)
for c in (176,488,716,1076,1316,1556): put(fx,F(c)-.2,whoosh(),.16,0,.15)
for i,m in enumerate((84,91)): put(fx,F(426)+i*.09,pluck(m,.7),.27,0,.5)      # confirmada
for c,m in ((530,88),(588,91),(634,93)): put(fx,F(c),pluck(m,.45),.2,.2,.4)      # reservas que llegan
t=tt(.53); put(fx,F(752),fade(np.sin(2*np.pi*(500*t+700*t*t))*.5*np.sin(np.pi*t/.53)),.06,0,.3)  # escaneo
put(fx,F(782),pluck(96,.3),.17,0,.3)
for c in (904,911,918,926): put(fx,F(c),tap(),.16)
for i,m in enumerate((79,86)): put(fx,F(960)+i*.07,pluck(m,.6),.24,0,.4)       # precio nuevo
for i,c in enumerate((1118,1138,1158)): put(fx,F(c),popx(560+i*90,340+i*60),.26,(-.4,.4,-.4)[i],.1)
for i in range(5): put(fx,F(1352+i*8),popx(480+i*60,360+i*50,.08),.17,0,.05)
# reverberación corta
t=tt(1.5); ir=np.stack([lp(rng.standard_normal(len(t))*np.exp(-t*4.4),5200) for _ in range(2)],1); ir/=np.sqrt((ir**2).sum(0))
L=2**int(np.ceil(np.log2(N+len(ir)))); wet=np.fft.irfft(np.fft.rfft(send,L,axis=0)*np.fft.rfft(ir,L,axis=0),L,axis=0)[:N]

import subprocess
def load(p,af='anull'):
    return np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-af',af,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,'<f4').astype(float)
V=load('voz/t1.mp3','highpass=f=85,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1.1:g=2.5,deesser=i=0.25,acompressor=threshold=-24dB:ratio=3:attack=8:release=120:makeup=2')
def cut(a,b):
    x=V[int((a-.035)*SR):int((b+.09)*SR)].copy(); return fade(x,.012,.05)
def fast(x,k):
    r=subprocess.run(['ffmpeg','-loglevel','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-af',f'atempo={k}','-f','f32le','-'],input=x.astype('<f4').tobytes(),capture_output=True,check=True)
    return np.frombuffer(r.stdout,'<f4').astype(float)
A1,A2=fast(cut(.08,1.82),1.13),fast(cut(2.13,4.02),1.13)
HOOK={'a':[(.06,A1),(.06+len(A1)/SR+.0,A2)],'b':[(.06,cut(5.21,6.60)),(1.68,cut(7.18,8.25))]}
BODY=[(3.85,9.32,12.31),(8.35,13.0,15.33),(12.25,16.05,17.58),(14.9,18.21,19.08),(16.15,19.30,20.87),(18.35,21.38,22.77),(22.35,23.33,24.37),(23.85,24.66,26.04),(26.2,26.57,28.77),(28.65,29.22,29.89)]
def rms(x): 
    e=np.abs(x); return np.sqrt((x[e>.02]**2).mean())
for h in 'ab':
    vo=np.zeros(N); pl=[]
    for t0,x in HOOK[h]+[(t,cut(a,b)) for t,a,b in BODY]:
        x=x*(.16/rms(x)); i=int(t0*SR); vo[i:i+len(x)]+=x[:N-i]; pl.append((round(t0,2),round(t0+len(x)/SR,2)))
    # la música baja mientras hay voz: ataque rápido, vuelta suave
    act=np.zeros(N)
    for a,b in pl: act[max(0,int((a-.08)*SR)):int((b+.05)*SR)]=1
    M=480; c=act[::M]; e=np.zeros(len(c)); y=0
    for i,v in enumerate(c): y+=(v-y)*(.16 if v>y else .035); e[i]=y
    e=np.interp(np.arange(N),np.arange(len(c))*M,e)
    bed=(mus+drum+wet*.55)*(10**(-8.5*e/20))[:,None]; f2=fx*(10**(-5*e/20))[:,None]
    m=bed*.8+f2*.8+vo[:,None]*1.35
    m=np.tanh(m*1.15)/1.15
    en=np.ones(N); n=int(.45*SR); en[-n:]=np.linspace(1,0,n)**1.5; m*=en[:,None]; m*=.9/np.abs(m).max()
    def wr(p,x):
        w=wave.open(p,'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes()); w.close()
    wr(f'voz/mix-{h}.wav',m)
    on=e>.6; g=lambda x:20*np.log10(np.sqrt((x**2).mean())+1e-9)
    print(h,pl); print('  voz sobre fondo (dB):',round(g(vo[on]*1.35)-g((bed*.8+f2*.8)[on].mean(1)),1))
