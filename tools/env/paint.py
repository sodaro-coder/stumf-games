# usage: python3 -I tools/env/paint.py <out dir> [set ...]   paints the game's own surface sets (original work, no outside
# pictures): colour + normal/roughness/AO at 1024, 512 and 256 px, written as WebP for world.js (SETS). Everything is
# built from band-limited noise made in the frequency domain, so every picture tiles exactly. Deterministic (fixed seeds).
#   <set>_<size>.webp    colour, sRGB
#   <set>_<size>n.webp   R,G = tangent-space normal (OpenGL: +Y up), B = roughness, A = cavity AO
# Needs numpy and Pillow. Run offline; the game only loads the files.
import sys, os, math
import numpy as np
from PIL import Image

N = 1024
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')
FR = np.hypot(fx, fy); FR[0, 0] = 1
Y, X = np.meshgrid(np.arange(N) / N, np.arange(N) / N, indexing='ij')   # 0..1 down, 0..1 across

def norm01(a): a = a - a.min(); return a / max(a.max(), 1e-9)
def spec(seed, shape):   # tiling noise whose spectrum is `shape`
    rng = np.random.default_rng(seed); f = np.fft.fft2(rng.standard_normal((N, N))) * shape; f[0, 0] = 0
    return norm01(np.real(np.fft.ifft2(f)))
def fbm(seed, beta=2.0, lo=1, hi=N):   # 1/f^beta between two wavelengths (cycles per tile)
    return spec(seed, np.where((FR >= lo) & (FR <= hi), FR ** (-beta / 2 * 2 / 2), 0))
def aniso(seed, beta, sx, sy, lo=1):   # stretched noise: sx, sy scale the frequency axes (big = fine along that axis)
    r = np.hypot(fx / sx, fy / sy); r[0, 0] = 1
    return spec(seed, np.where(r >= lo, r ** (-beta / 2), 0))
def blur(a, s, sy=None):   # periodic gaussian, sigma in pixels (sy: a different sigma down the picture)
    sy = s if sy is None else sy
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi / N) ** 2 * ((fx * s) ** 2 + (fy * sy) ** 2))))
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def pct(a, p): return np.quantile(a, p)
def warp(a, dx, dy):   # sample a at (x + dx, y + dy), in pixels, wrapping
    xi = (np.arange(N)[None, :] + dx) % N; yi = (np.arange(N)[:, None] + dy) % N
    x0 = np.floor(xi).astype(int); y0 = np.floor(yi).astype(int); u = xi - x0; v = yi - y0; x1 = (x0 + 1) % N; y1 = (y0 + 1) % N
    return (a[y0, x0] * (1 - u) + a[y0, x1] * u) * (1 - v) + (a[y1, x0] * (1 - u) + a[y1, x1] * u) * v
def cracks(seed, width=0.006, sparse=0.5, freq=3):   # thin wandering lines: the zero crossings of a warped noise, kept in patches
    a = fbm(seed, 2.4, freq, 80); w = fbm(seed + 1, 2.0, 2, 30) - 0.5
    a = warp(a, w * 60, np.roll(w, 300, 0) * 60); line = 1 - sm(0, width, np.abs(a - 0.5))
    return line * sm(sparse, sparse + 0.12, fbm(seed + 2, 2.6, 1, 6))
def drips(mask, length):   # what runs down the picture from `mask` (rain-washed stains): a one-sided smear
    k = np.exp(-np.arange(N) / length); k[int(length * 5):] = 0
    return np.real(np.fft.ifft2(np.fft.fft2(mask) * np.fft.fft(k)[:, None]))
def grid(nu, nv, line):   # joints of an nu x nv grid: 1 in the joint; line = joint width as a fraction of the tile
    u = (X * nu) % 1; v = (Y * nv) % 1
    return 1 - sm(line * nu * 0.35, line * nu, np.minimum(u, 1 - u)) * sm(line * nv * 0.35, line * nv, np.minimum(v, 1 - v))
def cellid(nu, nv, seed, off=0):   # one random number per grid cell
    rng = np.random.default_rng(seed); t = rng.random((nv, nu)); return t[np.floor(Y * nv).astype(int) % nv, np.floor(X * nu + off).astype(int) % nu]
def lerp(a, b, t): return a + (b - a) * (t[..., None] if a.ndim == 3 or np.ndim(b) == 1 or np.ndim(a) == 1 else t)
def col(c): return np.ones((N, N, 3)) * np.array(c)

def finish(h, c, rough, tile_m, relief_mm, ao_k=1.0):
    # height (0..1 = relief_mm deep over a tile of tile_m metres) -> normal; cavity AO from the height against its own blur
    k = relief_mm / 1000 / (tile_m / N)   # height units -> pixels
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    nz = 1 / np.sqrt(dx * dx + dy * dy + 1); nx = -dx * nz; ny = dy * nz   # picture y runs down, the normal's +Y runs up
    ao = np.clip(1 - ao_k * np.clip(blur(h, 6) - h, 0, 1) * k * 0.9 - ao_k * np.clip(blur(h, 24) - h, 0, 1) * k * 0.35, 0.25, 1)
    return np.clip(c, 0, 1), np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, np.clip(rough, 0.04, 1), ao], -1)

def plaster():   # lime plaster on a block wall: trowelled, patched once, chipped at a few spots, hairline cracks, rain marks
    trowel = aniso(1, 2.6, 1, 3) * 0.5 + aniso(2, 2.6, 3, 1) * 0.5; grain = fbm(3, 0.6, 60, 500); big = fbm(4, 3.0, 1, 6)
    patch = sm(pct(fbm(5, 3.2, 1, 5), 0.78), pct(fbm(5, 3.2, 1, 5), 0.8), fbm(5, 3.2, 1, 5) + (fbm(6, 1.5, 20, 200) - 0.5) * 0.04)
    chipn = fbm(7, 2.2, 5, 60) * 0.7 + fbm(8, 3, 1, 4) * 0.3; chip = sm(pct(chipn, 0.9955), pct(chipn, 0.998), chipn)
    cr = np.maximum(cracks(9, 0.004, 0.62), cracks(19, 0.003, 0.7, 5) * 0.6)
    h = 0.55 + trowel * 0.22 + grain * 0.05 + patch * 0.06 - chip * 0.4 - cr * 0.3
    tone = 0.93 + big * 0.1 + (trowel - 0.5) * 0.06 + (grain - 0.5) * 0.04
    c = col([0.80, 0.765, 0.69]) * tone[..., None]
    c = lerp(c, col([0.815, 0.79, 0.725]) * (0.96 + grain * 0.06)[..., None], blur(patch, 3) * 0.55)   # the newer patch: cooler, flatter
    stain = sm(0.5, 0.85, drips(sm(0.62, 0.8, fbm(10, 2.4, 2, 12)) * (aniso(11, 1.5, 8, 0.6) > 0.55), 90) * 0.02)
    c = c * (1 - stain[..., None] * np.array([0.10, 0.12, 0.16]))
    c = lerp(c, col([0.60, 0.585, 0.55]) * (0.85 + grain * 0.3)[..., None], chip * 0.85)   # grey render under the chips
    c = c * (1 - cr * 0.4)[..., None] * (1 - sm(0, 1, blur(chip, 5)) * 0.08)[..., None]
    rough = 0.86 - patch * 0.06 + chip * 0.1 - (trowel - 0.5) * 0.08
    return finish(h, c, rough, 3.0, 2.2)

def concrete():   # cast in place: board-marked form panels, tie holes, pour lines, air pores, streaks below the ties
    pu, pv = 3, 2; seam = grid(pu, pv, 0.0035); big = fbm(21, 3.0, 1, 5); mid = fbm(22, 2.0, 6, 60); fine = fbm(23, 0.8, 80, 500)
    pan = cellid(pu, pv, 24); pour = sm(0.45, 0.55, warp(aniso(25, 3, 0.5, 4), 0, (fbm(26, 2.5, 1, 4) - 0.5) * 120))
    poren = fbm(27, 0.9, 40, 260); pore = sm(pct(poren, 0.988), pct(poren, 0.994), poren)
    u = (X * pu) % 1; v = (Y * pv) % 1; hole = np.zeros((N, N))
    for hu, hv in [(0.16, 0.2), (0.84, 0.2), (0.16, 0.8), (0.84, 0.8)]: hole = np.maximum(hole, 1 - sm(0.0045, 0.0065, np.hypot((u - hu) / pu * 1.0, (v - hv) / pv)))
    board = aniso(28, 1.6, 0.35, 12) * 0.6 + aniso(29, 2.2, 0.5, 5) * 0.4   # the grain the form boards left
    h = 0.6 + (board - 0.5) * 0.10 + (mid - 0.5) * 0.10 + fine * 0.03 - seam * 0.30 - hole * 0.55 - pore * 0.35 + (pan - 0.5) * 0.04
    tone = 0.90 + big * 0.12 + (pan - 0.5) * 0.07 + (pour - 0.5) * 0.06 + (board - 0.5) * 0.05 + (fine - 0.5) * 0.05
    c = col([0.565, 0.555, 0.53]) * tone[..., None]
    run = np.clip(drips(hole + seam * 0.25 * (np.abs(v - 0.5) > 0.49), 60) * 0.09, 0, 1) * (0.5 + aniso(30, 1.5, 10, 0.5))
    c = c * (1 - np.clip(run, 0, 0.5)[..., None] * np.array([0.22, 0.24, 0.28]))
    white = sm(0.6, 1.0, fbm(31, 2.8, 2, 14)) * 0.06 * (0.5 + fbm(32, 1.2, 20, 200)); c = c + white[..., None] * (1 - seam[..., None])   # lime bloom
    c = c * (1 - seam * 0.35 - hole * 0.6 - pore * 0.45)[..., None]
    rough = 0.80 - (board - 0.5) * 0.12 - sm(0.6, 0.9, big) * 0.10 + pore * 0.1 + seam * 0.1
    return finish(h, c, rough, 4.0, 3.0)

def metal():   # corrugated galvanised sheet: lapped sheets, screws on the crests, zinc gone dull, rust creeping from laps and screws
    ribs = 26; rib = 0.5 + 0.5 * np.cos(X * ribs * 2 * math.pi); sheets = 3
    su = (X * sheets + 0.02) % 1; lap = 1 - sm(0.0, 0.012, su); sid = cellid(sheets, 1, 41, 0.02)
    fine = fbm(42, 0.8, 60, 500); big = fbm(43, 2.8, 1, 6); span = np.floor(fbm(44, 1.8, 10, 60) * 7) / 7   # zinc crystals: flat-toned patches
    screw = np.zeros((N, N)); washer = np.zeros((N, N))
    for sv in (0.06, 0.56):
        for k in range(0, ribs, 3):
            d = np.hypot((X - (k + 0.0) / ribs + 0.5) % 1 - 0.5, ((Y - sv + 0.5) % 1 - 0.5))
            screw = np.maximum(screw, 1 - sm(0.0035, 0.005, d)); washer = np.maximum(washer, 1 - sm(0.007, 0.0085, d))
    lapv = 1 - sm(0.0, 0.01, np.abs(Y - 0.04))   # the lap between courses
    rn = fbm(45, 2.2, 3, 80); seedm = washer * 1.0 + lapv * (rn > 0.5) * 0.6 + lap * (rn > 0.62) * 0.4
    rust = np.clip(drips(seedm, 46) * 0.085, 0, 1) * (0.35 + rn * 1.1) + sm(0.80, 0.92, rn * 0.6 + big * 0.5) * 0.8
    rust = sm(0.25, 0.75, rust * (0.75 + (1 - rib) * 0.5))   # it sits in the valleys first
    h = rib * 0.92 + fine * 0.02 + washer * 0.05 + screw * 0.06 - lap * 0.05 + rust * 0.01 * fbm(46, 1, 40, 300)
    zinc = col([0.60, 0.63, 0.65]) * (0.86 + span * 0.12 + (sid - 0.5) * 0.10 + (big - 0.5) * 0.10 + (fine - 0.5) * 0.04)[..., None]
    rc = lerp(col([0.36, 0.17, 0.085]), col([0.50, 0.27, 0.12]), fbm(47, 1.2, 20, 300)) * (0.8 + fine * 0.4)[..., None]
    c = lerp(zinc * (0.90 + rib * 0.14)[..., None], rc, rust); c = c * (1 - lap * 0.35 - lapv * 0.25)[..., None]; c = lerp(c, col([0.34, 0.35, 0.36]), screw)
    rough = 0.42 + span * 0.10 + rust * 0.48 + (fine - 0.5) * 0.06
    return finish(h, c, rough, 2.0, 18.0, 0.35)

def snow():   # wind-packed snow: long soft drifts, sastrugi ripples across the wind, crust that glints
    drift = fbm(61, 3.4, 1, 6); rip = warp(aniso(62, 2.4, 0.45, 2.6, 3), (fbm(63, 2.5, 1, 5) - 0.5) * 90, 0); grain = fbm(64, 0.5, 80, 500); mid = fbm(65, 2.0, 8, 60)
    h = drift * 0.62 + rip * 0.26 + mid * 0.08 + blur(grain, 1.2) * 0.02
    hol = sm(0.0, 0.5, blur(h, 14) - h + 0.03) ; shade = 0.5 + (h - blur(h, 40)) * 2.2
    c = lerp(col([0.905, 0.93, 0.965]), col([0.80, 0.86, 0.95]), np.clip(hol * 1.5 + (0.5 - shade) * 0.6, 0, 1)) * (0.97 + (grain - 0.5) * 0.05)[..., None]
    glint = (grain > pct(grain, 0.985)) * 1.0
    rough = 0.58 - sm(0.5, 0.8, rip) * 0.16 + (mid - 0.5) * 0.08
    return finish(h, c, rough, 4.0, 60.0, 0.5)

def vinyl():   # hospital floor: 30 cm composition tiles laid quarter-turned, waxed, scuffed along the walking lines
    n = 8; seam = grid(n, n, 0.0009); tid = cellid(n, n, 81); turn = ((np.floor(X * n) + np.floor(Y * n)) % 2).astype(bool)
    sa = aniso(82, 1.0, 5, 1.2, 6); sb = aniso(83, 1.0, 1.2, 5, 6); sp = np.where(turn, sa, sb); sp2 = np.where(turn, np.roll(sb, 211, 1), np.roll(sa, 97, 0))
    chips = sm(pct(sp, 0.80), pct(sp, 0.86), sp); dark = sm(pct(sp2, 0.9), pct(sp2, 0.94), sp2); fine = fbm(84, 0.7, 60, 500); big = fbm(85, 3, 1, 5)
    c = col([0.745, 0.775, 0.735]) * (0.97 + (tid - 0.5) * 0.05)[..., None]
    c = lerp(c, col([0.86, 0.87, 0.83]), chips * 0.75); c = lerp(c, col([0.50, 0.56, 0.54]), dark * 0.7)
    scuff = sm(0.55, 0.8, aniso(86, 2.2, 0.5, 4, 2)) * sm(0.4, 0.7, big); marks = sm(pct(aniso(87, 1.4, 0.4, 9, 8), 0.992), 1, aniso(87, 1.4, 0.4, 9, 8))
    c = c * (1 - scuff * 0.06 - marks * 0.35 - (big - 0.5) * 0.05)[..., None]
    c = c * (1 - seam * 0.28)[..., None]; c = c * (1 - sm(0, 1, blur(seam, 5)) * 0.07)[..., None]   # grime worked into the joints
    h = 0.6 - seam * 0.5 + fine * 0.02 + (tid - 0.5) * 0.03
    rough = 0.24 + scuff * 0.22 + marks * 0.3 + seam * 0.4 + (fine - 0.5) * 0.04 + (tid - 0.5) * 0.05
    return finish(h, c, rough, 2.44, 0.6)

def marble():   # polished stone, 60 cm slabs in a chequer: white with grey veins, black with pale ones; each slab cut elsewhere
    n = 4; seam = grid(n, n, 0.0012); tid = cellid(n, n, 101); tid2 = cellid(n, n, 102); chk = ((np.floor(X * n) + np.floor(Y * n)) % 2)
    w1 = fbm(103, 2.8, 2, 16) - 0.5; w2 = fbm(104, 2.8, 2, 16) - 0.5
    def veins(seed, lo, hi, wd):
        a = aniso(seed, 3.2, lo, hi, 1.5); a = warp(a, w1 * 90 + tid * 700, w2 * 90 + tid2 * 700); return (1 - sm(0, wd, np.abs(a - 0.5))) * sm(0.35, 0.6, warp(fbm(seed + 50, 2.8, 1, 8), tid2 * 400, tid * 400))
    v1 = veins(105, 1.0, 2.2, 0.012); v2 = veins(106, 2.6, 1.2, 0.005); cloud = warp(fbm(107, 3.0, 1, 10), tid * 500, tid2 * 500); fine = fbm(108, 0.8, 80, 500)
    white = col([0.86, 0.85, 0.82]) * (0.93 + cloud * 0.1)[..., None]; white = lerp(white, col([0.55, 0.56, 0.58]), np.clip(blur(v1, 1.5) * 0.7 + v2 * 0.35, 0, 1))
    black = col([0.055, 0.055, 0.06]) * (0.8 + cloud * 0.6)[..., None]; black = lerp(black, col([0.62, 0.58, 0.48]), np.clip(v2 * 0.55 + blur(v1, 1.2) * 0.3, 0, 1))
    c = lerp(white, black, chk); c = c * (1 - seam * 0.55)[..., None]
    h = 0.6 - seam * 0.5 + fine * 0.01
    rough = 0.10 + (cloud - 0.5) * 0.05 + np.clip(v1 + v2, 0, 1) * 0.05 + seam * 0.5 + sm(0.6, 0.9, fbm(109, 2.6, 1, 6)) * 0.10
    return finish(h, c, rough, 2.4, 0.5)

def ceiling():   # suspended ceiling: 60 cm mineral-fibre panels, pin holes and worm fissures, painted T-bars, one old leak
    n = 4; bar = grid(n, n, 0.0052); tid = cellid(n, n, 121); fine = fbm(122, 0.6, 60, 500)
    pin = fbm(123, 0.4, 90, 400); pins = sm(pct(pin, 0.965), pct(pin, 0.98), pin)
    wa = aniso(124, 1.2, 6, 1.5, 10); wb = aniso(125, 1.2, 1.5, 6, 10); worms = np.maximum(sm(pct(wa, 0.985), pct(wa, 0.993), wa), sm(pct(wb, 0.985), pct(wb, 0.993), wb))
    pit = np.maximum(pins, worms) * (1 - bar)
    h = 0.6 + fine * 0.06 - pit * 0.5 + bar * 0.12 - sm(0.0, 1.0, blur(bar, 2.5)) * 0.10 * (1 - bar)   # panels sit a touch above the bars' face
    c = col([0.86, 0.855, 0.83]) * (0.96 + (tid - 0.5) * 0.05 + (fine - 0.5) * 0.05)[..., None]
    ring = fbm(126, 3.2, 1, 4); leak = sm(pct(ring, 0.93), pct(ring, 0.97), ring); edge = sm(0.0, 0.5, leak) * (1 - sm(0.5, 1.0, leak))
    c = c * (1 - pit * 0.6)[..., None]
    c = lerp(c, col([0.90, 0.90, 0.89]), bar * (1 - grid(n, n, 0.0012) * 0.4))
    rough = 0.92 - bar * 0.45
    return finish(h, c, rough, 2.4, 2.5)

SETS = {'plaster2': plaster, 'concrete2': concrete, 'metal2': metal, 'snow2': snow, 'vinyl': vinyl, 'marble': marble, 'ceiling': ceiling}

def save(out, name, c, n):
    c8 = (np.clip(c, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8) if False else (np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)   # colours above are picked as display (sRGB) values
    n8 = (np.clip(n, 0, 1) * 255 + 0.5).astype(np.uint8); total = 0
    for s in (1024, 512, 256):
        ci = Image.fromarray(c8, 'RGB'); ni = Image.fromarray(n8, 'RGBA')
        if s != N: ci = ci.resize((s, s), Image.LANCZOS); ni = ni.resize((s, s), Image.LANCZOS)
        a = os.path.join(out, f'{name}_{s}.webp'); b = os.path.join(out, f'{name}_{s}n.webp')
        ci.save(a, 'WEBP', quality=86, method=6); ni.save(b, 'WEBP', quality=90, method=6, exact=True)
        total += os.path.getsize(a) + os.path.getsize(b)
    return total

if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for name in (sys.argv[2:] or SETS):
        c, n = SETS[name](); print(name, save(out, name, c, n), 'bytes', 'rough mean %.2f' % n[..., 2].mean(), 'ao mean %.2f' % n[..., 3].mean())
