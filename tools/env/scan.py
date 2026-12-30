# usage: python3 -I tools/env/scan.py <folder with one scanned PBR set> <set name> <out dir>
# Turns a downloaded CC0 scan (Poly Haven or ambientCG file names) into the game's set format, the same one paint.py
# writes: <set>_<size>.webp (colour) and <set>_<size>n.webp (R,G normal in OpenGL convention, B roughness, A ambient
# occlusion) at 1024, 512 and 256 px. Then add the name to SETS in world.js, point a map's B.photos at it, and record
# the asset (name, author, page, licence) in kysgo/models/CREDITS.txt. The pictures are only read and resampled.
#   colour     *_diff_*, *_col_*, *_Color.*, *albedo*        normal   *_nor_gl_*, *_NormalGL.*  (a DirectX normal, *_nor_dx_* / *_NormalDX.*, has its green flipped)
#   roughness  *_rough_*, *_Roughness.*                       AO       *_ao_*, *_AmbientOcclusion.*      or packed *_arm_* (R = AO, G = roughness)
import sys, os, re
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = 9000 * 9000
src, name, out = sys.argv[1:4]
files = [f for f in sorted(os.listdir(src)) if f.lower().endswith(('.jpg', '.jpeg', '.png'))]
def pick(*pats):
    for p in pats:
        for f in files:
            if re.search(p, f, re.I): return os.path.join(src, f)
    return None
col = pick(r'_diff_', r'_col_', r'_color\.', r'albedo', r'basecolor'); ngl = pick(r'_nor_gl_', r'_normalgl\.'); ndx = pick(r'_nor_dx_', r'_normaldx\.')
rough = pick(r'_rough_', r'_roughness\.'); ao = pick(r'_ao_', r'_ambientocclusion\.'); arm = pick(r'_arm_')
if not col or not (ngl or ndx): sys.exit('need a colour map and a normal map in ' + src)
def load(p, mode, s): return np.asarray(Image.open(p).convert(mode).resize((s, s), Image.LANCZOS), dtype=np.uint8)
total = 0
for s in (1024, 512, 256):
    n = load(ngl or ndx, 'RGB', s).copy()
    if not ngl: n[..., 1] = 255 - n[..., 1]
    a = load(arm, 'RGB', s) if arm else None
    r = a[..., 1] if a is not None else load(rough, 'L', s) if rough else np.full((s, s), 217, np.uint8)
    o = a[..., 0] if a is not None else load(ao, 'L', s) if ao else np.full((s, s), 255, np.uint8)
    ca = os.path.join(out, f'{name}_{s}.webp'); na = os.path.join(out, f'{name}_{s}n.webp')
    Image.fromarray(load(col, 'RGB', s), 'RGB').save(ca, 'WEBP', quality=86, method=6)
    Image.fromarray(np.dstack([n[..., 0], n[..., 1], r, o]), 'RGBA').save(na, 'WEBP', quality=90, method=6, exact=True)
    total += os.path.getsize(ca) + os.path.getsize(na)
print(name, total, 'bytes', 'colour', os.path.basename(col), 'normal', os.path.basename(ngl or ndx), 'rough/ao', os.path.basename(arm or rough or 'none'), os.path.basename(ao or ''))
