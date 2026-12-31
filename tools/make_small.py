#!/usr/bin/env python3
"""Small WebP copies, so that phones load the site quickly.
img/m/<name>.webp  480 px wide, for product cards (the product page still uses the big photo); img/v/<name>.jpg becomes img/m/v-<name>.webp
img/w/<name>.webp  logo, poster and family photos
Run it after adding or changing photos: python3 tools/make_small.py  (only new or changed photos are made)"""
import os, sys, glob
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'img')
def one(a):
    src, dst, w, q = a
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src) and '-f' not in sys.argv: return 0
    m = Image.open(src); alpha = m.mode in ('RGBA', 'LA', 'P'); m = m.convert('RGBA' if alpha else 'RGB')
    if w and m.width > w: m = m.resize((w, round(m.height * w / m.width)), Image.LANCZOS)
    m.save(dst, 'WEBP', quality=q, method=6); return 1
def main():
    os.makedirs(f'{R}/m', exist_ok=True); os.makedirs(f'{R}/w', exist_ok=True)
    J = [(f, f'{R}/m/{os.path.basename(f)[:-4]}.webp', 480, 74) for f in glob.glob(f'{R}/*.jpg')]
    J += [(f, f'{R}/m/v-{os.path.basename(f)[:-4]}.webp', 480, 72) for f in glob.glob(f'{R}/v/*.jpg')]  # vesti shirts
    J += [(f'{R}/{n}', f'{R}/w/{o or os.path.splitext(os.path.basename(n))[0]}.webp', w, q) for n, w, q, o in [('fam-models.jpg', 1080, 72, ''), ('fam-models.jpg', 780, 68, 'fam-models-s'), ('fam-couple.jpg', 720, 74, ''), ('fam-kids.jpg', 720, 74, ''), ('logo.png', 600, 88, ''), ('logo-banner.png', 640, 88, ''), ('logo-emblem.png', 160, 90, ''), ('q/saree.jpg', 330, 76, ''), ('q/combo.jpg', 330, 76, ''), ('q/vesti.jpg', 330, 76, ''), ('q/girl.jpg', 330, 76, ''), ('q/boy.jpg', 330, 76, ''), ('q/royal.jpg', 330, 76, '')]]
    with ProcessPoolExecutor() as x: n = sum(x.map(one, J, chunksize=8))
    print(len(J), 'photos,', n, 'made')
main()
