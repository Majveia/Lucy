# grid.py <out> <cols> <cell width> <png> ...   contact sheet; a file that is missing stays black
import sys
from PIL import Image
out,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); f=sys.argv[4:]; h=w*9//16
sh=Image.new('RGB',(w*cols,h*((len(f)+cols-1)//cols)))
for i,p in enumerate(f):
    try: sh.paste(Image.open(p).convert('RGB').resize((w,h),Image.LANCZOS),((i%cols)*w,(i//cols)*h))
    except Exception as e: print('missing',p)
sh.save(out)
