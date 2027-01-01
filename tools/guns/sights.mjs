// phone5: each real gun's own sights (models.js realSights: the front post and rear notch, or an optic's centre) measured by the game's own code
// on the FULL model files and written into models/manifest.json (sights, per model). They were measured from whichever file of a model was
// fitted first and kept for the match: a soldier's light file fitted before your own gun gave your sights the light file's points (P90 15 cm off,
// R8 14 cm, MAC-10 8 cm, PP-Bizon 7 cm rear), and a phone now builds your own gun from the light file first. Run after a model file changes:
//   node tools/guns/sights.mjs [kysgo folder=kysgo]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(process.argv[2] || 'kysgo'), K = pathToFileURL(ROOT + '/');
await import('../../tests/kysgo/env.mjs');
globalThis.fetch = async (u) => { const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
globalThis.__NO_STORED_SIGHTS = true;   // measure, do not read back
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)); M.setModelQuality(1);
for (const w of D.WEAPONS) if (M.REAL_GUN[w.id]) { const g = M.makeGun(w.id, null, '#333', '#222', false, null, { full: true }); for (let i = 0; i < 500 && !g.userData.real; i++) await sleep(10); }
const manF = path.join(ROOT, 'models/manifest.json'), man = JSON.parse(readFileSync(manF, 'utf8')); let n = 0;
for (const e of Object.values(man)) delete e.sights;
for (const [mid, S] of M.sightInfo) { if (!man[mid] || !S || S.err) continue; man[mid].sights = { optic: !!S.optic, p: S.p, ...(S.rear ? { rear: S.rear } : {}) }; n++; }
writeFileSync(manF, JSON.stringify(man, null, 1)); console.log('sights written for', n, 'models'); process.exit(0);
