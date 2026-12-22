"""python3 moonpack.py moon.u8 out.webp [preview.png]"""
import sys, numpy as np; from PIL import Image
a=np.fromfile(sys.argv[1],np.uint8); N=int(round((a.size/3)**.5)); a=a.reshape(3,N,N); Image.fromarray(a.reshape(3*N,N),'L').save(sys.argv[2],quality=90,method=6)
if len(sys.argv)>3:
    al=a[0]/255.; nx=(a[1]/255.-.5)*2; ny=(a[2]/255.-.5)*2; y,x=np.mgrid[0:N,0:N]; X=(x+.5)/N*2-1; Y=1-(y+.5)/N*2; r=X*X+Y*Y; Z=np.sqrt(np.clip(1-r,0,1))
    L=np.array([.62,-.18,.76]); L/=np.linalg.norm(L); n=np.stack([X+nx,Y+ny,Z+1e-3],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); mu0=np.clip((n@L),0,1); mu=np.clip(Z,0.05,1); im=al*mu0/(mu0+mu)*2*(r<1)
    Image.fromarray((np.clip(im,0,1)**(1/2.2)*255).astype(np.uint8)).resize((640,640),Image.LANCZOS).save(sys.argv[3])
