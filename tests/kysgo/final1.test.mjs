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
}
