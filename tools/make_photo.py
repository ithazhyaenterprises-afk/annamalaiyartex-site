"""Writes data/photo.bin and data/photo.json, used by the search by photo (photo.js).
Run after adding product photos (after tools/make_price.py):  python3 tools/make_photo.py
Per product photo: 8 x 8 mean colours of the middle square (Lab, 192 bytes), then its main and second colour (Lab, 6 bytes)."""
import json, os, re
import numpy as np
from PIL import Image
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
items = json.load(open(os.path.join(root, 'data', 'items.json')))
colr = {k: v.split() for k, v in json.loads(re.search(r'const COLR=(\{.*?\})', open(os.path.join(root, 'index.html'), encoding='utf8').read()).group(1)).items()}
def tag(c):
    _, k, n = c.split('-'); n = int(n) - 1
    return colr[k][n // 16 if k == 'KDS' else n]
def lab(a):
    a = a / 255.; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
    x = a @ np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]).T / np.array([.9505, 1, 1.089])
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def letter(L):
    l, C, h = L[..., 0], np.hypot(L[..., 1], L[..., 2]), np.degrees(np.arctan2(L[..., 2], L[..., 1])) % 360
    o = np.full(l.shape, 'K'); o[(C < 14) & (l > 78)] = 'W'; c = C >= 14
    for a, b, k in ((18, 48, 'R'), (48, 72, 'O'), (72, 108, 'Y'), (108, 205, 'G'), (205, 296, 'B'), (296, 332, 'V')): o[c & (h >= a) & (h < b)] = k
    o[c & ((h >= 332) | (h < 18))] = 'P'
    o[c & (l < 34) & ((h >= 340) | (h < 45))] = 'M'; o[c & (l < 45) & (h >= 45) & (h < 85)] = 'N'
    return o
near = {'P': 'PVR', 'R': 'RMPO', 'M': 'MRPN', 'O': 'ORYN', 'Y': 'YON', 'G': 'GB', 'B': 'BVG', 'V': 'VPB', 'N': 'NOM', 'K': 'KWN', 'W': 'WKY'}
q = lambda L: np.clip(np.round(np.stack([L[..., 0] * 2.55, L[..., 1] + 128, L[..., 2] + 128], -1)), 0, 255).astype(np.uint8)
codes, out, seen = [], [], set()
for c, v in items.items():
    if v[1] in seen: continue
    seen.add(v[1]); im = Image.open(os.path.join(root, v[1])).convert('RGB'); w, h = im.size; s = min(w, h)
    L = lab(np.asarray(im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((128, 128), Image.BOX), float))
    mid = L[24:108, 24:104].reshape(-1, 3); t = letter(mid); pair = []
    for k in (tag(c) * 2)[:2]:
        for z in near[k]:
            m = mid[t == z]
            if len(m) > 60: break
        else: m = mid
        pair.append(np.median(m, 0))
    codes.append(c); out.append(np.concatenate([q(L.reshape(8, 16, 8, 16, 3).mean((1, 3))).ravel(), q(np.array(pair)).ravel()]))
np.array(out, np.uint8).tofile(os.path.join(root, 'data', 'photo.bin'))
json.dump(codes, open(os.path.join(root, 'data', 'photo.json'), 'w'), separators=(',', ':'))
print(len(codes), 'photos,', os.path.getsize(os.path.join(root, 'data', 'photo.bin')) // 1024, 'KB')
