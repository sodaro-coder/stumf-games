// Where each real gun's pistol grip, butt plate and handguard are, measured by the game's own code (models.js realAnchors) on
// the FULL model files and written into models/manifest.json (anchors, keyed by the built gun's grip). Both the full file
// (first person) and the light file (soldiers) then take the same points. Run after a model file changes, from the picture
// rig's folder (it loads the files through the rig's stand-ins for a page):
//   cd <picture rig folder, the one with glenv.mjs> && KYSGO_ROOT=<game folder> xvfb-run -a node <repo>/tools/guns/anchors.mjs
import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const { ROOT, settle } = await import(pathToFileURL(join(process.cwd(), 'glenv.mjs')).href);
globalThis.__NO_STORED_ANCHORS = true;   // measure, do not read back
const M = await import(ROOT + '/models.js'), D = await import(ROOT + '/data.js'); M.setModelQuality(1);
for (const w of D.WEAPONS) if (M.REAL_GUN[w.id]) { M.makeGun(w.id, null, '#333', '#222', false, null, { full: true }); await settle(1500); }
const manF = join(ROOT, 'models/manifest.json'), man = JSON.parse(readFileSync(manF, 'utf8')), dump = M.anchorDump(), r = (x) => (typeof x === 'number' ? +x.toFixed(4) : x), txt = (a) => a.map((x) => (x === null ? '' : x)).join(','); let n = 0;
for (const e of Object.values(man)) delete e.anchors;
for (const [k, A] of Object.entries(dump)) { const i = k.indexOf('|'), mid = k.slice(0, i), gk = k.slice(i + 1); if (!man[mid]) continue; (man[mid].anchors || (man[mid].anchors = {}))[gk] = { grip: A.grip.map(r), butt: A.butt && A.butt.map(r), fore: A.fore && A.fore.map(r), foreBack: r(A.foreBack), foreR: r(A.foreR), foreY: r(A.foreY), ...(A.foreAll ? { foreAll: 1 } : {}), ...(A.prof ? { prof: { z: A.prof.z, u: txt(A.prof.u), t: txt(A.prof.t), l: txt(A.prof.l), r: txt(A.prof.r) } } : {}) }; n++; }
writeFileSync(manF, JSON.stringify(man, null, 1)); console.log('anchors written for', n, 'guns:', Object.keys(dump).join(' ').slice(0, 900)); process.exit(0);
