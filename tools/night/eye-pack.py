# python3 tools/night/eye-pack.py DIR_WITH_PGM public/night   (after tools/night/eye.cpp)
import sys, os
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
def put(name, size, q):
    im = Image.open(os.path.join(src, name + '.pgm'))
    if name == 'iris':  # two halves that must not bleed into each other
        w, h = im.size; a = im.crop((0, 0, w, h // 2)).resize((size[0], size[1] // 2), Image.LANCZOS); b = im.crop((0, h // 2, w, h)).resize((size[0], size[1] // 2), Image.LANCZOS); im = Image.new('L', size); im.paste(a, (0, 0)); im.paste(b, (0, size[1] // 2))
    else: im = im.resize(size, Image.LANCZOS)
    f = os.path.join(dst, 'eye-' + name + '.webp'); im.convert('RGB').save(f, 'WEBP', quality=q, method=6); print(f, im.size, os.path.getsize(f))
put('iris', (3072, 1152), 84); put('skin', (1024, 1024), 82); put('lid', (2048, 512), 84)
