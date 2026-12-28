from PIL import Image,ImageFilter,ImageDraw
import numpy as np
def st(n,crop,h,stroke=9,wipe=None,poly=None):
    im=Image.open(f'cut/{n}.png').convert('RGBA');a=im.split()[3]
    if wipe:
        d=ImageDraw.Draw(a)
        for w in wipe:d.rectangle(w,fill=0)
    if poly:ImageDraw.Draw(a).polygon([((x-73)/(930/990)+150,(y-543)/(930/990)+150) for x,y in poly],fill=0)
    a=a.point(lambda v:0 if v<140 else min(255,int((v-140)*2.6)))
    # biggest piece only
    from scipy import ndimage as N
    m=np.array(a)>60;l,k=N.label(m);
    if k>1:
        s=N.sum(m,l,range(1,k+1));m2=l==(1+int(np.argmax(s)));m2=N.binary_dilation(m2,iterations=2);a=Image.fromarray(np.where(m2,np.array(a),0).astype('uint8'))
    im.putalpha(a);im=im.crop(crop);r=h/im.height;im=im.resize((round(im.width*r),h),Image.LANCZOS)
    p=stroke+4;C=Image.new('RGBA',(im.width+2*p,im.height+2*p));C.paste(im,(p,p),im)
    al=C.split()[3].filter(ImageFilter.MaxFilter(2*stroke+1)).filter(ImageFilter.GaussianBlur(1.6)).point(lambda v:min(255,int(v*1.4)))
    O=Image.new('RGBA',C.size,(255,255,255,0));O.putalpha(al);O.alpha_composite(C);O.save(f'cut/st_{n}.png');print(n,O.size)
st('funke',(150,150,1100,1140),930,wipe=[(0,0,300,560)],poly=[(285,800),(372,800),(370,822),(362,850),(354,882),(325,898),(290,918)])
st('wiz2',(0,150,1152,1300),800)
st('blaq',(0,150,960,1200),640)
