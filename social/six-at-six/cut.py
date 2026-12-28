from rembg import remove,new_session
from PIL import Image
M='/home/claude/talkglitz-media/public/news/media/'
s=new_session('isnet-general-use')
for n,f in dict(funke='funke-akindele-dating-advice-big-nergy',blaq='blaqbonez-pressure-video',wiz='wizkid-white-tee-nov-2026',wiz2='wizkid-flytime-smile-mrjags',ag='adekunle-gold-black-tie-portrait-oct-2026',davido='davido-instagram-november-2026-bw',funke2='funke-akindele-jagun-jagun-2-interview').items():
    im=Image.open(M+f+'.webp').convert('RGB');o=remove(im,session=s,post_process_mask=False);o.save(f'cut/{n}.png');print(n,im.size,o.getbbox())
