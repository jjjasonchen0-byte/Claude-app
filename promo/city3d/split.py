import json; from PIL import Image
I=json.load(open('city/index.json'))['tiles']; X0=min(t['x0'] for t in I); Z0=min(t['z0'] for t in I); s=I[0]['size']; far=Image.open('light-far.png'); near={i:Image.open(f'light-near{i}.png') for i in range(5)}
for t in I:
    i,j=round((t['x0']-X0)/s),round((t['z0']-Z0)/s)
    im=near[j-3].crop(((i-3)*1536,0,(i-2)*1536,1536)) if 3<=i<9 and 3<=j<8 else far.crop((round(i*s/4),round(j*s/4),round((i+1)*s/4),round((j+1)*s/4))).resize((512,512))
    im.save(f"city/{t['name']}.png")
print('split')
