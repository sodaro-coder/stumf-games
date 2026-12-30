# usage: python3 -I tools/env/scan.py <folder with one scanned PBR set> <set name> <out dir> [gain=1.1] [tint=r,g,b] [sat=0.6] [lift=0.7] [hgain=1] [rough=+0.1]
# Turns a downloaded CC0 scan (Poly Haven or ambientCG file names) into the game's set format, the same one paint.py
# writes: <set>_<size>.webp (colour) and <set>_<size>n.webp (R,G normal in OpenGL convention, B roughness, A ambient
# occlusion) at 1024, 512 and 256 px. Then add the name to SETS in world.js, point a map's B.photos at it, and record
# the asset (name, author, page, licence) in kysgo/models/CREDITS.txt. The pictures are only read and resampled.
# A height map (*_disp_*, *_Displacement.*) goes into the colour file's alpha as 64 + height * 191 (never near 0, so a
# decoder that premultiplies loses nothing of the colour): world.js reads it for height-aware layers and relief.
# gain / tint / sat adjust the colour once here (a wall paint a map wants lighter or greyer than the scan); lift pulls
# what is darker than the picture's mean towards it (old footprints in a snowfield that must not read as ink); hgain
# stretches the height around its middle; rough is added to the roughness (a polished floor that reads as wet). The
# scan's ambient occlusion is rescaled so open surface (its 90th percentile) is 1: world.js multiplies light by it, and
# several scans store 0.5 on flat ground. Sizes this writes are what tests/kysgo/env.test.mjs measures.
#   colour     *_diff_*, *_col_*, *_Color.*, *albedo*        normal   *_nor_gl_*, *_NormalGL.*  (a DirectX normal, *_nor_dx_* / *_NormalDX.*, has its green flipped)
#   roughness  *_rough_*, *_Roughness.*                       AO       *_ao_*, *_AmbientOcclusion.*      or packed *_arm_* (R = AO, G = roughness)
import sys, os, re
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = 9000 * 9000
src, name, out = sys.argv[1:4]
opt = dict(a.split('=', 1) for a in sys.argv[4:])
gain = float(opt.get('gain', 1)); tint = [float(x) for x in opt.get('tint', '1,1,1').split(',')]; sat = float(opt.get('sat', 1)); lift = float(opt.get('lift', 0)); radd = float(opt.get('rough', 0)); hgain = float(opt.get('hgain', 1))
files = [f for f in sorted(os.listdir(src)) if f.lower().endswith(('.jpg', '.jpeg', '.png'))]
def pick(*pats):
    for p in pats:
        for f in files:
            if re.search(p, f, re.I): return os.path.join(src, f)
    return None
col = pick(r'_diff_', r'_col_', r'_color\.', r'albedo', r'basecolor'); ngl = pick(r'_nor_gl_', r'_normalgl\.'); ndx = pick(r'_nor_dx_', r'_normaldx\.')
rough = pick(r'_rough_', r'_roughness\.'); ao = pick(r'_ao_', r'_ambientocclusion\.'); arm = pick(r'_arm_'); disp = pick(r'_disp_', r'_displacement\.', r'_height')
if not col or not (ngl or ndx): sys.exit('need a colour map and a normal map in ' + src)
def load(p, mode, s): return np.asarray(Image.open(p).convert(mode).resize((s, s), Image.LANCZOS), dtype=np.uint8)
total = 0
for s in (1024, 512, 256):
    qc, qn = (78, 74) if s > 256 else (60, 58)   # the 256 px files are what a map shows first: they must arrive at once
    n = load(ngl or ndx, 'RGB', s).copy()
    if not ngl: n[..., 1] = 255 - n[..., 1]
    a = load(arm, 'RGB', s) if arm else None
    r = a[..., 1] if a is not None else load(rough, 'L', s) if rough else np.full((s, s), 217, np.uint8)
    o = a[..., 0] if a is not None else load(ao, 'L', s) if ao else np.full((s, s), 255, np.uint8)
    o = np.clip(o.astype(np.float32) / max(np.percentile(o, 90), 1) * 255, 90, 255).astype(np.uint8)
    if radd: r = np.clip(r.astype(np.float32) + radd * 255, 0, 255).astype(np.uint8)
    ca = os.path.join(out, f'{name}_{s}.webp'); na = os.path.join(out, f'{name}_{s}n.webp')
    c = load(col, 'RGB', s).astype(np.float32)
    if lift: m = c.mean(axis=(0, 1)); c = np.where(c < m, c + (m - c) * lift, c)
    if gain != 1 or sat != 1 or tint != [1, 1, 1]:
        g = c @ np.array([0.2126, 0.7152, 0.0722], np.float32); c = (g[..., None] + (c - g[..., None]) * sat) * gain * np.array(tint, np.float32)
    c = np.clip(c + 0.5, 0, 255).astype(np.uint8)
    if disp:   # height, stretched to the range the scan really uses (a 2nd..98th percentile window), then 64..255
        h = load(disp, 'L', s).astype(np.float32); lo, hi = np.percentile(h, 2), np.percentile(h, 98); h = np.clip((h - lo) / max(hi - lo, 1), 0, 1); h = np.clip(0.5 + (h - 0.5) * hgain, 0, 1)
        Image.fromarray(np.dstack([c, (64 + h * 191 + 0.5).astype(np.uint8)]), 'RGBA').save(ca, 'WEBP', quality=qc, alpha_quality=60, method=6, exact=True)
    else: Image.fromarray(c, 'RGB').save(ca, 'WEBP', quality=qc, method=6)
    Image.fromarray(np.dstack([n[..., 0], n[..., 1], r, o]), 'RGBA').save(na, 'WEBP', quality=qn, alpha_quality=70, method=6, exact=True)
    total += os.path.getsize(ca) + os.path.getsize(na)
print(name, total, 'bytes', 'colour', os.path.basename(col), 'normal', os.path.basename(ngl or ndx), 'rough/ao', os.path.basename(arm or rough or 'none'), os.path.basename(ao or ''), 'height', os.path.basename(disp or 'none'))
