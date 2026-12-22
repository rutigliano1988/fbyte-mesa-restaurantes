# Sigue las esquinas de la pantalla azul del móvil en los planos 1 y 2 y escribe src/quads.ts.
import subprocess,numpy as np,json
def frames(p):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    return np.frombuffer(r,np.uint8).reshape(-1,1920,1080,3)
def line(pts):
    for _ in range(4):
        u,s,v=np.linalg.svd(pts-pts.mean(0),full_matrices=False); n=v[1]; d=np.abs((pts-pts.mean(0))@n); k=d<=max(1.0,np.percentile(d,80)); pts=pts[k]
    return n,pts.mean(0)@n
def track(p,q,y0,thr):
    out=[]; q=np.array(q,float)
    for f in frames(p):
        a=f.astype(np.int16); m=((a[...,2]-a[...,0]>thr)&(a[...,2]>75)); m[:y0]=0
        ls=[]
        for i in range(4):
            A,B=q[i],q[(i+1)%4]; t=(B-A)/np.linalg.norm(B-A); n=np.array([t[1],-t[0]])  # hacia fuera (orden horario en pantalla)
            P=[]
            for s in np.linspace(.2,.8,60):
                b=A+(B-A)*s; ks=np.arange(-26,22); xy=(b+ks[:,None]*n).round().astype(int); ok=(xy[:,0]>=0)&(xy[:,0]<1080)&(xy[:,1]>=0)&(xy[:,1]<1920)
                v=np.zeros(len(ks),bool); v[ok]=m[xy[ok,1],xy[ok,0]]
                w=np.nonzero(v)[0]
                if len(w)>4 and w[-1]<len(ks)-1: P.append(b+ks[w[-1]]*n)
            ls.append(line(np.array(P)) if len(P)>15 else None)
        nq=[]
        for i in range(4):
            l1,l2=ls[i-1],ls[i]
            nq.append(np.linalg.solve(np.array([l1[0],l2[0]]),np.array([l1[1],l2[1]])) if l1 and l2 else q[i])
        q=np.array(nq); out.append(q.copy())
    return np.array(out)
tel=track('public/plano-2-telefono.mp4',[(350,1188),(592,1167),(790,1357),(465,1417)],1100,60)
bar=track('public/plano-1-bar.mp4',[(88,1628),(258,1607),(380,1722),(210,1788)],1500,60)
t=np.median(tel[:75],0); b=bar[:112]; n=len(b); x=np.arange(n)
o=np.zeros_like(b)
for i in range(4):
    for j in range(2):
        y=b[:,i,j]; w=np.ones(n)
        for _ in range(6):
            c=np.polynomial.Polynomial.fit(x,y,5,w=w); r=np.abs(y-c(x)); w=1/(1+(r/2)**2)
        o[:,i,j]=c(x)
print('desvío medio/máx del suavizado',np.abs(o-b).mean().round(2),np.abs(o-b).max().round(1)); print(t.round(1).tolist())
open('src/quads.ts','w').write('export const TEL = '+json.dumps(t.round(1).tolist())+';\nexport const BAR: number[][][] = '+json.dumps(o.round(1).tolist())+';\n')
