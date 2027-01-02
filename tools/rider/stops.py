"""How much form has the cloth? Stops between its valleys and its lit folds, measured in the finished picture.
   python3 tools/rider/stops.py frame.png "x,y x,y ..." : polygon round the black side of the mantle, in pixels. Prints valley (5 %), the brightest fold, and the share of the area that stands three stops over the valley."""
import sys
import numpy as np
from PIL import Image, ImageDraw
im = Image.open(sys.argv[1]).convert('RGB'); m = Image.new('L', im.size); ImageDraw.Draw(m).polygon([tuple(float(v) for v in p.split(',')) for p in sys.argv[2].split()], fill=255)
a = np.asarray(im, float) / 255; lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4); L = lin @ np.array([0.2126, 0.7152, 0.0722]); v = L[np.asarray(m) > 0]; lo = max(np.percentile(v, 5), 2e-4); hi = np.percentile(v, 95)
print(f'valley {lo:.4f}  median {np.median(v):.4f}  lit fold (95 %) {hi:.4f}  = {np.log2(hi / lo):.1f} stops;  three stops over the valley: {100 * np.mean(v > 8 * lo):.0f} % of the area, two stops: {100 * np.mean(v > 4 * lo):.0f} %')
