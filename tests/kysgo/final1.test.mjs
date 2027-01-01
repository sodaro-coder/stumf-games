import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// The final pass on people's close-up flaws and the AK's far model. What the picture rig measured is in the commit messages and
// shots/final1_NOTES.txt; these keep the pieces from being undone.
const K = new URL('../../kysgo/', import.meta.url), src = (f) => readFileSync(new URL(f, K), 'utf8');
export default async function final1() {
  console.log('final1: guns other players hold, close and far alike');
  const Mj = src('models.js'), F = await import(new URL('../../tools/guns/farpoly.mjs', import.meta.url)), M = await import(new URL('models.js', K));
  check('a REAL_FIT part with a rear tint gets its own material copy (vertex colours on the file\'s one shared material turned the AK\'s magazine and every other part black)', /f\.rear && !o\.material\.vertexColors\) \{ const m = o\.material\.clone\(\); m\.vertexColors = true;/.test(Mj) && !/f\.rear\) o\.material\.vertexColors = true;/.test(Mj));
  const want = {}; for (const mid of ['ak_tactical', 'aks', 'm4a1', 'deagle', 'mp5']) { const p = (M.realFit(mid) || {}).parts || {}; for (const [re, f] of Object.entries(p)) if (!f.rear) (want[mid] = want[mid] || {})[re] = f; }
  check('the far bake repeats models.js REAL_FIT parts (colour, metal, roughness per part), so far and close agree', JSON.stringify(want) === JSON.stringify(F.PARTS), JSON.stringify(F.PARTS));
  const man = JSON.parse(src('models/manifest.json'));
  check('the MP7 far level keeps its stock rods (a larger budget, recorded in the tool)', F.MIN.g_mp7 === 1200 && man.g_mp7.tris.far >= 1100 && man.g_mp7.tris.far <= 1300, man.g_mp7.tris.far);
  console.log('final1: upper lids in shade');
  const P = src('people.js');
  check('the ground bounce is mostly hidden from the upper lids (eye socket mask on the one skin layout), fair skin only (dark skins stay as they were)', /pSock = 1\.0 - smoothstep\(0\.55, 1\.0, min\(length\(sa \/ vec2\(0\.011, 0\.024\)\)/.test(P) && /\(1\.0 - 0\.8 \* pSock \* smoothstep\(0\.1, 0\.2, dot\(mat\.diffuseColor/.test(P));
  { const dark = [0.14, 0.07, 0.047], y = 0.2126 * dark[0] + 0.7152 * dark[1] + 0.0722 * dark[2]; check('Ricky\'s and Dale\'s skin (DARK_SKIN, about 14% / 7% / 4.7%) is under the socket mask\'s gate', y < 0.1, y.toFixed(3)); }
  console.log('final1: caps read as cotton');
  const C = src('chars.js');
  check('a cap\'s colour is dyed cotton, faded toward its grey (a saturated yellow dome read as a hard hat)', /C\.lerp\(new THREE\.Color\(Cl, Cl, Cl\), 0\.3\)\.multiplyScalar\(0\.9\)/.test(C));
  check('the crown\'s panels fill out between seams that pull in, and the cotton is uneven (outward only, so the scalp never comes through)', /0\.034 \* Math\.sin\(Math\.PI \* pu\) \*\* 1\.5/.test(C) && /0\.02 \* gs\(seam, 0\.02\)/.test(C) && /0\.022 \* \(0\.6 \+ 0\.4 \* Math\.sin/.test(C));
  check('an opening at the back over the strap, bound, with the wearer\'s hair colour showing through it', /OA = 0\.036, OH = 0\.05/.test(C) && /inside\[ix\[i\]\] \+ inside\[ix\[i \+ 1\]\] \+ inside\[ix\[i \+ 2\]\] < 2/.test(C) && /const HC = new THREE\.Color\(hairC\)/.test(C) && /L\.person\.tint\.hair\) \|\| \(L\.face && L\.face\.hairColor\)/.test(C));
  check('the twill\'s normal fades once a pixel spans a third of a rib (moire on the crown)', /16\.0 \* max\(length\(dFdx\(vNormalMapUv\)\), length\(dFdy\(vNormalMapUv\)\)\)/.test(C) && /\|capTwill/.test(C));
  console.log('final1: grey growth');
  check('grey growth: points anywhere in their cell and of mixed sizes; once too small to draw, dark and pale go into one haze colour (the dark cells made an even dot grid at 1-1.5 m)', /\* 0\.7 \+ 0\.15\)\) \/ \(0\.75 \+ 0\.5 \* fract\(sh \* 5\.1\)\)/.test(P) && /mix\(step\(0\.12, fract\(sh \* 31\.7\)\), 0\.88, smoothstep\(0\.9, 2\.2, sw\)\)/.test(P));
  console.log('final1: Beta\'s collar');
  { const B = readFileSync(new URL('../../tools/people/build.mjs', import.meta.url), 'utf8'), Pm = readFileSync(new URL('../../tools/people/people.mjs', import.meta.url), 'utf8');
    check('openAll: every free edge of a garment counts as an opening, so the skin under its edge stays (the tucked tee\'s folded collar took the neck away above it); woman_tee uses it', /if \(over && !it\.openAll\) rim\.delete\(i\);/.test(B) && /toigo_basic_tucked_t-shirt', 0\.3\), tucked: true, openAll: true/.test(Pm)); }
}
