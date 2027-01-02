"""python3 moonpack.py moon.u8 out.webp [preview.png]"""
import sys, numpy as np; from PIL import Image
a=np.fromfile(sys.argv[1],np.uint8); N=int(round((a.size/3)**.5)); a=a.reshape(3,N,N); Image.fromarray(a.reshape(3*N,N),'L').save(sys.argv[2],quality=90,method=6)
if len(sys.argv)>3: Image.fromarray(np.concatenate([(np.clip((a[i]/255.)**2*1.5,0,1)**(1/2.2)*255).astype(np.uint8) for i in range(3)],1)).resize((1500,500),Image.LANCZOS).save(sys.argv[3])
