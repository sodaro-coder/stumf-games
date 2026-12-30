# usage: python3 -I tools/env/lowres.py <kysgo dir>   writes the 256 px stand-ins world.js streams first (tx_<set>_256.jpg
# and tx_<set>_256n.jpg) from every world set's 512 px pictures. Sets that only exist at 512 (the gun surfaces, the
# close-up grit layer) are not world surfaces and are skipped.
import sys, os, glob
from PIL import Image
d = sys.argv[1]; n = 0; total = 0
for f in sorted(glob.glob(os.path.join(d, 'tx_*_1024.jpg'))):
    s = os.path.basename(f)[3:-9]
    for suf in ('', 'n'):
        src = os.path.join(d, f'tx_{s}_512{suf}.jpg'); out = os.path.join(d, f'tx_{s}_256{suf}.jpg')
        Image.open(src).convert('RGB').resize((256, 256), Image.LANCZOS).save(out, 'JPEG', quality=82, optimize=True); n += 1; total += os.path.getsize(out)
print(n, 'files', total, 'bytes')
