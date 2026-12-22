# «Sábado noche»: ambiente de bar, música y efectos originales, sintetizados aquí, más la locución (voz/sabado.mp3).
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
amb=np.zeros((N,2)); F=lambda f:f/60
S0,E0=11.0,21.0
def bp(x,f0,q):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); f[0]=1e-6; return np.fft.irfft(X/np.sqrt(1+q*q*(f/f0-f0/f)**2),len(x))
# ─ murmullo: veinte personas hablando sin que se entienda nada ─
VOC=[(700,1150),(450,1900),(320,2300),(480,900),(340,750)]
def persona(d,seed):
    r=np.random.default_rng(seed); n=int(d*SR); out=np.zeros(n); f0=r.choice([105,120,135,185,205,225])*r.uniform(.93,1.07); t=r.uniform(0,.6)
    while t<d-.3:
        fr=r.uniform(1.0,2.6); end=min(t+fr,d-.25); base=r.uniform(.9,1.15)
        while t<end:
            sd=r.uniform(.11,.24); m=int(sd*SR); tt_=np.arange(m)/SR
            f=f0*base*(1+.12*np.sin(2*np.pi*r.uniform(1,3)*tt_+r.uniform(0,6)))*r.uniform(.92,1.1); ph=2*np.pi*np.cumsum(f)/SR
            s=sum(np.sin(h*ph)/h**.8 for h in range(1,22)); a,b=VOC[r.integers(5)]
            y=bp(s,a,4)+.55*bp(s,b,6)+.12*bp(r.standard_normal(m),r.uniform(2500,4500),2)*(r.random()<.4)
            i=int(t*SR); y=y*np.sin(np.pi*np.linspace(0,1,m))**.7*r.uniform(.5,1); y=y[:n-i]; out[i:i+len(y)]+=y; t+=sd*r.uniform(.8,1.05)
        t+=r.uniform(.25,1.3)
    return out/ (np.sqrt((out**2).mean())+1e-9)
def murmullo(d,gente,seed):
    x=np.zeros((int(d*SR),2)); r=np.random.default_rng(seed)
    for k in range(gente):
        p=lp(persona(d,seed*100+k),r.uniform(1100,2600)); pan=r.uniform(-.9,.9); g=r.uniform(.5,1); th=(pan+1)*np.pi/4; x+=np.stack([p*np.cos(th),p*np.sin(th)],1)*g
    aire=np.stack([lp(hp(rng.standard_normal(len(x)),180),900) for _ in range(2)],1); x+=aire*2.2
    return x/np.sqrt((x**2).mean())
def rampa(t,pts): return np.interp(t,[p[0] for p in pts],[p[1] for p in pts])
T_=np.arange(N)/SR
B=murmullo(11.8,20,3); C_=murmullo(6.0,11,8)
n=len(B); amb[:n]+=B*rampa(T_[:n],[(0,.5),(.25,1),(3.9,1),(4.1,.72),(6.9,.72),(7.1,1),(10.5,1.12),(10.95,1),(11.25,0)])[:,None]*.062
i=int(20.8*SR); n=len(C_); amb[i:i+n]+=C_*rampa(T_[i:i+n],[(20.8,0),(21.2,1),(25.7,1),(26.15,0)])[:,None]*.052
def copa(f,d=.9):
    t=tt(d); r=[1,2.32,4.25,6.63]; return fade(sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*(7+5*j))/(1+j*1.3) for j,k in enumerate(r) if f*k<18000),.0006,.05)
def plato():
    t=tt(.22); return fade(sum(np.sin(2*np.pi*f*t)*np.exp(-t*q) for f,q in ((1870,28),(3120,36),(4710,48),(6350,60)))*.4+hp(rng.standard_normal(len(t)),2500)*np.exp(-t*120)*.35,.0005,.03)
for t0,f,g,p in ((.55,2300,.05,.5),(.67,2720,.04,.55),(1.55,1980,.035,-.6),(3.05,2480,.05,-.3),(7.35,2150,.05,.6),(8.25,2600,.04,-.5),(10.2,2350,.05,.4),(21.75,2250,.05,.4),(21.87,2690,.045,.45),(24.35,2420,.04,-.4)): put(amb,t0,copa(f),g,p,.5)
for t0,g,p in ((1.15,.06,-.7),(2.45,.07,.6),(3.5,.05,-.2),(6.9,.05,.3),(8.6,.07,.7),(9.9,.06,-.6),(21.5,.06,.05),(23.6,.04,-.5)): put(amb,t0,plato(),g,p,.45)
# ─ el móvil vibra sobre la barra: lejos en el primer plano, encima en el segundo ─
def buzz(d):
    t=tt(d); x=np.tanh(2.2*np.sin(2*np.pi*152*t)*(.65+.35*np.sign(np.sin(2*np.pi*27*t)))); rat=hp(rng.standard_normal(len(t)),1800)*(np.sin(2*np.pi*27*t)>.6)*.16; return fade(x+rat,.012,.03)
def tono(d=.62):  # timbre propio, dos notas
    t=tt(d); y=np.zeros(len(t))
    for k in range(4):
        i=int(k*.15*SR); q=pluck((88,93)[k%2],.3); q=q[:len(y)-i]; y[i:i+len(q)]+=q
    return fade(y,.002,.05)
BZ=[(0,.05,900),(1,.06,1100),(2,.07,1300),(3,.09,1700)]+[(4,.27,3600),(5,.27,3600),(6,.24,3600)]+[(7,.10,1500),(8,.10,1500),(9,.12,1700),(10,.13,2000)]
for t0,g,fc in BZ: put(fx,t0,hp(lp(buzz(.62),fc),120),g,-.15 if t0<4 else 0,.12); put(fx,t0,lp(tono(),fc*1.6),g*.75,-.15,.35)
# ─ tensión: pulso sordo que se aprieta hasta la pregunta ─
def drone(m,d):
    t=tt(d); return lp(saw(hz(m)*1.004,t,10)+saw(hz(m)*.996,t,10),420)*(.75+.25*np.sin(2*np.pi*t*2))
t=tt(11.0); put(mus,0,fade(drone(33,11.0)*np.interp(t,[0,4,10.4,10.9],[.25,.55,1,0]),.4,.05),.085,0,.1)
for q in range(22):
    if q*.5<4: g=.10 if q%2==0 else 0
    elif q*.5<10.5: g=.17+.012*(q-8)
    else: g=0
    if g: t=tt(.22); put(mus,q*.5,fade(np.sin(2*np.pi*(52*t+1.6*(1-np.exp(-40*t))))*np.exp(-t*15)),g*1.2)
for q in range(8,21): put(mus,q*.5+.25,stab((57,60,57,63)[q%4],.18,600+90*(q-8)),.045+.004*(q-8),(-.3,.3)[q%2],.4)
t=tt(1.35); put(fx,9.6,fade(hp(rng.standard_normal(len(t)),1200)*(t/1.35)**2.6,.01,.01),.13,0,.2)
# ─ entra Mesa: el mismo tema del anuncio animado ─
kicks=[]; bar=0; T=S0
while T<E0-1e-6:
    ch,b=CH[bar%4]
    for off in (0,.375,.75,1.25,1.625):
        for j,m in enumerate(ch): put(mus,T+off,stab(m,.3,2100+500*(bar%2)),.125,(-.5,-.15,.2,.5)[j],.35)
    for off,d,o in ((0,.3,0),(.5,.18,12),(.75,.22,0),(1.25,.2,0),(1.5,.18,12),(1.75,.2,7)): put(mus,T+off,bass(b+o,d),.105)
    if bar:
        for off,m in MEL[bar%4]: put(mus,T+off,pluck(m),.19,.25*(-1)**bar,.55)
    for q in range(4):
        tq=T+q*.5
        if abs(tq-20.5)>.01: put(drum,tq,K,.33); kicks.append(tq)
        if q%2: put(drum,tq,CL,.42,0,.15)
        put(drum,tq+.25,hat(.09,42),.13,.2)
        for s16 in (.125,.375): put(drum,tq+s16,hat(),.06,-.25)
    T+=2; bar+=1
for c in (11,16.1,26):
    t=tt(1.3); put(drum,c,fade(hp(rng.standard_normal(len(t)),4200)*np.exp(-t*3.6)),.075,0,.3)
# ─ la calma: sin batería, acordes largos y unas notas sueltas ─
for t0,(ch,b),d in ((21.0,([65,69,72,76],41),2.6),(23.5,([67,71,74,79],43),2.6)):
    for j,m in enumerate(ch+[b,b+12]):
        t=tt(d); x=(saw(hz(m)*1.002,t,7)+saw(hz(m)*.998,t,7))*.5; put(mus,t0,fade(lp(x,1300),.18,.6),.062,(-.5,-.15,.2,.5,0,0)[j],.6)
for t0,m in ((21.0,84),(21.5,81),(23.5,83),(24.0,86),(24.5,79),(25.0,83)): put(mus,t0,pluck(m,.9),.15,.2,.8)
# ─ final con el logo ─
for j,m in enumerate([53,60,65,69,72,76,79]):
    t=tt(3.9); x=(saw(hz(m)*1.002,t,9)+saw(hz(m)*.998,t,9))*.5; put(mus,26,fade(lp(x,2200)*np.exp(-t*.7),.01,.5),.105,(j-3)/5,.6)
put(drum,26,K,.4); put(mus,26,bass(41,1.4),.14)
for i,m in enumerate([84,88,91,96]): put(mus,26.33+i*.125,pluck(m,1.0),.24,(-.3,.1,.3,0)[i],.8)
for i,m in enumerate([79,84]): put(mus,28.6+i*.125,pluck(m,1.2),.22,0,.8)
sc=np.ones(N)
for k in kicks:
    i=int(k*SR); n=int(.26*SR); sc[i:i+n]=np.minimum(sc[i:i+n],.38+.62*np.linspace(0,1,n)**1.3)
mus*=sc[:,None]
# ─ efectos de las pantallas (los tiempos salen del remapeo de src/sabado.tsx) ─
RM=dict(book=[(650,188),(806,424),(864,486),(910,534),(976,640)],menu=[(966,712),(1068,838)],web=[(1058,1074),(1160,1204)],panel=[(1150,1312),(1290,1482)])
def en(s,g): return np.interp(g,[p[1] for p in RM[s]],[p[0] for p in RM[s]])/60
def tap():
    t=tt(.05); return fade(np.sin(2*np.pi*1150*t)*np.exp(-t*120)+.4*hp(rng.standard_normal(len(t)),3000)*np.exp(-t*220),.0005,.01)
def whoosh(d=.42):
    t=tt(d); return fade(lp(hp(rng.standard_normal(len(t)),500),3800)*np.sin(np.pi*t/d)**2.4,.01,.03)
def popx(f0,f1,d=.12):
    t=tt(d); f=f1+(f0-f1)*np.exp(-t*45); return fade(np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*26),.001)
for g in (246,294,356,412): put(fx,en('book',g),tap(),.5)
for i,m in enumerate((84,91)): put(fx,en('book',426)+i*.09,pluck(m,.7),.27,0,.5)
for g,m in ((530,88),(588,91),(634,93)): put(fx,en('book',g),pluck(m,.45),.2,.2,.4)
put(fx,en('menu',782),pluck(96,.3),.17,0,.3)
for i,g in enumerate((1118,1138,1158)): put(fx,en('web',g),popx(560+i*90,340+i*60),.24,(-.4,.4,-.4)[i],.1)
for i in range(5): put(fx,en('panel',1352+i*8),popx(480+i*60,360+i*50,.08),.17,0,.05)
for c in (650,866,964,1058,1152,1250,1548): put(fx,F(c)-.04,whoosh(),.18 if c in(650,1250,1548) else .13,0,.15)
put(fx,28.6,tap(),.45)
# ─ reverberación corta ─
t=tt(1.5); ir=np.stack([lp(rng.standard_normal(len(t))*np.exp(-t*4.4),5200) for _ in range(2)],1); ir/=np.sqrt((ir**2).sum(0))
L=2**int(np.ceil(np.log2(N+len(ir)))); wet=np.fft.irfft(np.fft.rfft(send,L,axis=0)*np.fft.rfft(ir,L,axis=0),L,axis=0)[:N]
# ─ locución ─
import subprocess
def load(p,af):
    return np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-af',af,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,'<f4').astype(float)
V=load('voz/sabado.mp3','highpass=f=85,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1.1:g=2.5,deesser=i=0.25,acompressor=threshold=-24dB:ratio=3:attack=8:release=120:makeup=2')
def cut(a,b): return fade(V[int((a-.035)*SR):int((b+.09)*SR)].copy(),.012,.05)
def rms(x): e=np.abs(x); return np.sqrt((x[e>.02]**2).mean())
#        entra  toma 2: desde–hasta
FR=[(.12,.08,3.63),(4.32,5.12,7.11),(7.56,8.58,9.45),(8.82,9.62,10.75),(11.22,12.03,15.09),(14.5,16.21,17.65),(16.25,18.74,21.57),(19.42,22.56,23.94),(22.06,24.94,26.14),(25.98,27.20,27.68),(26.6,28.76,30.85),(28.82,31.89,32.62)]
vo=np.zeros(N); pl=[]
for t0,a,b in FR:
    x=cut(a,b); x*=.16/rms(x); i=int(t0*SR); vo[i:i+len(x)]+=x[:N-i]; pl.append((round(t0,2),round(t0+len(x)/SR,2)))
assert all(p[1]<=q[0]+.02 for p,q in zip(pl,pl[1:])),pl
act=np.zeros(N)
for a,b in pl: act[max(0,int((a-.08)*SR)):int((b+.05)*SR)]=1
M=480; c=act[::M]; e=np.zeros(len(c)); y=0
for i,v in enumerate(c): y+=(v-y)*(.16 if v>y else .035); e[i]=y
e=np.interp(np.arange(N),np.arange(len(c))*M,e)
D=lambda x,db:x*(10**(-db*e/20))[:,None]
fondo=D(mus+drum+wet*.55,8.5)*.8+D(fx,9)*.8+D(amb,5)
m=fondo+vo[:,None]*1.35
m=np.tanh(m*1.15)/1.15
en_=np.ones(N); n=int(.35*SR); en_[-n:]=np.linspace(1,0,n)**1.5; m*=en_[:,None]; m*=.9/np.abs(m).max()
w=wave.open('voz/mix-sabado.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(m,-1,1)*32767).astype('<i2').tobytes()); w.close()
g=lambda x:20*np.log10(np.sqrt((x**2).mean())+1e-9); print(pl)
for a,b in pl: s=slice(int(a*SR),int(min(b,30)*SR)); print(f'{a:5.2f} voz-fondo {g(vo[s]*1.35)-g(fondo[s].mean(1)):.1f} dB')
for k,(a,b) in dict(bar=(0,4),movil=(4,7),camarero=(7,11),mesa=(11,21),calma=(21,26),fin=(26,30)).items(): s=slice(a*SR,b*SR); print(k,'total',round(g(m[s]),1),'amb',round(g(amb[s]),1),'mus',round(g((mus+drum)[s]),1),'fx',round(g(fx[s]),1))
