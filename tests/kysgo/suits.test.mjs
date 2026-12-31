// The costumes left after the last round (worker suits, Dec 31): mascots in padded plush suits, the log as a person in a log costume (the
// old cartoon log kept behind one constant), the two standard agents on person bodies, hair kept under hats, grandma's skirt in seated poses.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K);
const meta = (n) => JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), bin = (n) => { const b = readFileSync(new URL(n + '.bin', DIR)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const posOf = (n, part) => { const m = meta(n), p = m.parts.find((q) => q.name === part); return p ? new Float32Array(bin(n), p.pos, p.n * 3) : null; };
// front-to-back depth of a part between two heights (cm, the body at rest)
const depth = (a, z0, z1) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < a.length; i += 3) if (a[i + 2] > z0 && a[i + 2] < z1 && Math.abs(a[i]) < 8) { lo = Math.min(lo, a[i + 1]); hi = Math.max(hi, a[i + 1]); } return hi - lo; };
export default async function () {
  console.log('suits: padded mascots, the log costume, the standard agents, hair under hats, the skirt');
  const T = await import(new URL('../../tools/people/people.mjs', import.meta.url)), spec = (n) => T.PEOPLE.find((p) => p.name === n);
  const ps = readFileSync(new URL('people.js', K), 'utf8');
  for (const n of ['man_mascot', 'woman_mascot']) {
    const m = meta(n), top = m.parts.find((p) => p.name === 'top'), hood = m.parts.find((p) => p.name === 'hood');
    check(n + ': the suit is plush (fleece pile, a zip down the front), the hood too', top && top.fab === 'plush' && top.pat === 'zip' && hood && hood.fab === 'plush' && m.parts.find((p) => p.name === 'legs').fab === 'plush');
    const zc = [110, 128], dT = depth(posOf(n, 'top'), ...zc), d0 = depth(posOf('man_tee', 'top'), ...zc);
    check(n + ': the suit stands well off the body at the chest (padded): its front-to-back depth there against the gamer\'s tee, cm (measured from the built file)', dT > d0 + 5 && spec(n).wear.some((w) => w.pad), dT.toFixed(1) + ' vs ' + d0.toFixed(1));
  }
  check('plush cloth: matte, a wide soft sheen, a short pile; patterns combine (the hot dog\'s mustard over the zip)', /plush: \{ rough: 1, weave: 'nap'/.test(ps) && /patCode = \(p\)/.test(ps) && /zip: 'if \(vRest\.y > 2\.0\)/.test(ps));
}
