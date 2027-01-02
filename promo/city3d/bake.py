# The model's light, baked once: for every spot on the ground and the roofs, how much of the sun (soft-edged)
# and of the sky it sees. A height field, shadows by max-plus doubling along each direction.
import json,sys,numpy as np,time
from PIL import Image,ImageDraw
I=json.load(open('city/index.json')); H=json.load(open('city/heights.json')); t0=time.time()
def bake(x0,z0,x1,z1,res,out,sky=40,sun=14):
    w=int(round((x1-x0)/res)); h=int(round((z1-z0)/res)); im=Image.new('F',(w,h),0); d=ImageDraw.Draw(im)
    for r in H:
        hh=r[0]; p=r[1:]
        if max(p[0::2])<x0 or min(p[0::2])>x1 or max(p[1::2])<z0 or min(p[1::2])>z1: continue
        q=[((p[i]-x0)/res,(p[i+1]-z0)/res) for i in range(0,len(p),2)]
        if len(q)>2: d.polygon(q,fill=hh)
    g=np.asarray(im,dtype=np.float32).copy()
    for t in I['tiles']:
        if t['x0']>x1 or t['x0']+t['size']<x0 or t['z0']>z1 or t['z0']+t['size']<z0: continue
        o,n=t['parts']['tr']; a=np.fromfile(f"city/{t['name']}.bin",dtype=np.float32,offset=o,count=n).reshape(-1,4)
        cx=((a[:,0]-x0)/res); cz=((a[:,1]-z0)/res); R=np.maximum(1,a[:,2]*.8/res)
        k=int(np.ceil(R.max()))if len(R) else 0
        for dx in range(-k,k+1):
            for dz in range(-k,k+1):
                m=(dx*dx+dz*dz)<=R*R; xx=(cx[m]+dx).astype(int); zz=(cz[m]+dz).astype(int); ok=(xx>=0)&(xx<w)&(zz>=0)&(zz<h)
                np.maximum.at(g,(zz[ok],xx[ok]),a[m][ok][:,2]*1.5)
    def vis(az,el,length):
        # a shadow reaches p if something towards the light stands above the ray from p
        ux,uz=np.cos(az),np.sin(az); tan=np.tan(el); S=g.copy(); n=1
        while n*res<length:
            dx,dz=int(round(ux*n)),int(round(uz*n)); 
            if dx or dz:
                T=np.full_like(S,-1e6); a,b=max(0,-dx),min(w,w-dx); c,e=max(0,-dz),min(h,h-dz)
                T[c:e,a:b]=S[c+dz:e+dz,a+dx:b+dx]-np.hypot(dx,dz)*res*tan; np.maximum(S,T,out=S)
            n*=2
        return S<=g+0.6
    rng=np.random.default_rng(3); AZ=np.arctan2(SUN[2],SUN[0]); EL=np.arcsin(SUN[1])
    su=np.zeros_like(g); 
    for i in range(sun):
        r=0.075*np.sqrt((i+.5)/sun); a=i*2.39996; su+=vis(AZ+r*np.cos(a)/np.cos(EL),EL+r*np.sin(a),420)
    sk=np.zeros_like(g)
    for i in range(sky):
        u=(i+.5)/sky; el=np.arcsin(np.sqrt(1-u*.94)); sk+=vis(i*2.39996,min(el,1.5),240)
    o=np.stack([su/sun*255,sk/sky*255,np.zeros_like(g)],-1).astype(np.uint8); Image.fromarray(o).save(out); print(out,w,h,round(time.time()-t0),'s',flush=True)
SUN=np.array([-0.66,0.60,-0.46]); SUN/=np.linalg.norm(SUN)   # late afternoon: Sydney's sun, from the north-west
json.dump(list(SUN),open('sun.json','w'))
T=I['tiles']; X0=min(t['x0'] for t in T); Z0=min(t['z0'] for t in T); s=T[0]['size']
if sys.argv[1]=='far': bake(X0,Z0,X0+10*s,Z0+11*s,4,'light-far.png')
else:
    i=int(sys.argv[2]); # near: 6 x 5 tiles round the harbour, one strip of tiles each
    bake(X0+(3)*s,Z0+(3+i)*s,X0+9*s,Z0+(4+i)*s,s/1536,f'light-near{i}.png')
