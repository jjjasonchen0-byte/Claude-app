import json,math
K='Randwick-StL-Newtown'; d=json.load(open(f'answer-{K}.json')); I=json.load(open('city/index.json')); R=6378137
mx=lambda lo:R*math.radians(lo); my=lambda la:-R*math.asinh(math.tan(math.radians(la)))
cx,cy=mx(I['centre']['lon']),my(I['centre']['lat']); k=I['cosL']; W=lambda la,lo:[round((mx(lo)-cx)*k,2),round((my(la)-cy)*k,2)]
g=json.load(open('groups.json'))[K]; who={'you':g['home'],**{f['nickname'].lower():f for f in g['friends']}}
last={}
for s in d['seen']:
    if 'directions' not in s['url']: continue
    fr=s['url'].split('from=')[1].split('&')[0].replace('%2C',','); last[fr]=s   # the last one asked is the route to the final spot
out={}
for n,p in who.items():
    s=last[f"{p['lat']:.6f},{p['lon']:.6f}"]; b=s['body']; o=(b.get('options') or [None])[0]
    legs=[]
    if o:
        for l in o['legs']: legs.append({'mode':l['mode'],'line':l.get('line') or '','min':round(l.get('duration',0)/60,1),'pts':[W(a,c) for a,c in l['geometry']]})
    else: legs=[{'mode':'BIKE','line':'','min':b['duration']/60,'pts':[W(a,c) for a,c in b['geometry']]}]
    out[n]={'at':W(p['lat'],p['lon']),'min':b['duration']/60,'legs':legs,'to':s['url'].split('to=')[1].split('&')[0]}
    print(n,out[n]['at'],round(out[n]['min'],1),out[n]['to'],[(l['mode'],l['line'],l['min'],len(l['pts']),round(sum(math.dist(a,c) for a,c in zip(l['pts'],l['pts'][1:])))) for l in legs])
la,lo=map(float,out['you']['to'].replace('%2C',',').split(',')); out['meet']=W(la,lo); out['meetLL']=[la,lo]; print('meet',out['meet'],la,lo)
print('opera',W(-33.85678,151.2153),'bridge',W(-33.85519,151.20879),W(-33.84957,151.21228),W(-33.8575,151.2074),W(-33.8475,151.2136))
json.dump(out,open('routes.json','w'))
