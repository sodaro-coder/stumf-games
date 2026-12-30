import json, subprocess, sys, os
root = sys.argv[1]
idx = json.load(open(os.path.join(root, 'kysgo/vo/index.json'), encoding='utf-8'))
out = {}; tot = 0; n = 0
for key, fid in idx.items():
    p = os.path.join(root, 'kysgo/vo', fid + '.mp3')
    d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip())
    tot += d; n += 1
    text = key.split('|', 1)[1]
    if not key.startswith('announcer:') and d + 0.4 > 1.6 + len(text) * 0.045: out[key] = round(d, 2)
print(n, 'clips', round(tot, 1), 's;', len(out), 'longer than their slot; longest', max(out.values()))
js = "// Recorded lines that run longer than the reading time their text gets (seconds, measured from the files in vo/ with ffprobe).\n// story_time.js uses this so a line stays up until its voice has finished. Rebuild after re-recording: python3 tests/kysgo/tools/vodur.py <repo root>\nexport const VO_LONG = " + json.dumps(out, ensure_ascii=False, indent=0, sort_keys=True).replace('\n', '\n  ').replace('\n  }', '\n}') + ";\n"
open(os.path.join(root, 'kysgo/vo_long.js'), 'w', encoding='utf-8').write(js)
