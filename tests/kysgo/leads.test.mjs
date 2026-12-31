import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// Ricky and Dale side by side (one skin photo, one tone), the shaved scalp, Ricky's goatee, the caps, the last hand faults.
// Source and file checks: what the picture rig measured is in the commit messages; these keep the pieces from being undone.
const K = new URL('../../kysgo/', import.meta.url), src = (f) => readFileSync(new URL(f, K), 'utf8');
export default async function leads() {
  console.log('leads: Dale\'s skin and stubble, the scalp');
  const P = src('people.js');
  check('skin blotches and oily patches are read blurred (mip bias): sharp, the pore cells drew a white net over a bald crown lit from behind', /texture2D\(normalMap, vMapUv \* 3\.0, 3\.0\)\.a - 0\.6/.test(P) && /float pn = texture2D\(normalMap, vMapUv \* 3\.0, 3\.0\)\.a/.test(P));
  check('grey growth (stubbleColor) and a shaved scalp\'s shadow (shaved) are drawn on the skin, keyed into the material', /look\.stubbleColor/.test(P) && /look\.shaved/.test(P) && /psc \* \(0\.3 \+ 2\.4 \* sdot\)/.test(P) && /'\|b' \+ look\.stubble \+ '\|' \+ \(look\.stubbleColor/.test(P));
  const { CHARACTERS, STORY_LOOKS } = await import(new URL('story.js', K)), d = CHARACTERS.cancer.look.person, r = CHARACTERS.ricky.look.person;
  check('Dale wears Ricky\'s skin photo, with grey growth and a shaved scalp; a year on the same grey growth', d.n === 'dale' && !d.skin && !r.skin && d.stubble > 1 && d.shaved > 0 && STORY_LOOKS.dale_later.person.stubbleColor === d.stubbleColor);
  check('a short goatee is drawn on the skin (the stubble picture\'s blue): fine strokes down the face over their roots\' shadow, matte, at every level', /pgo = smoothstep\(0\.06, 0\.9, texture2D\(pStub, vMapUv\)\.b\)/.test(P) && /vRest\.z \* 3\.2/.test(P) && /\* 0\.8 \* pgo/.test(P) && /\* \(1\.0 - pgo\)/.test(P) && /look\.goatee \? \+look\.goatee : 0;/.test(P) && r.goatee === 1);
  const { PEOPLE } = await import(new URL('../../tools/people/people.mjs', import.meta.url)), sp = (n) => PEOPLE.find((p) => p.name === n);
  check('Ricky\'s goatee has no strand shells (they read as one solid black mass); the shared goatee zone keeps the moustache and the chin apart', !sp('ricky').wear.some((w) => w.make === 'beard') && /goatee: \(ax, y, z\) => Math\.max\(ZONE\.mustache\(ax, y, z, 0\.12\)/.test(readFileSync(new URL('../../tools/people/build.mjs', import.meta.url), 'utf8')));
  check('Dale\'s bodies have the same skin photo as Ricky\'s and no strand-shell beard', ['dale', 'dale_later'].every((n) => sp(n).skin === sp('ricky').skin && !sp(n).wear.some((w) => w.make === 'beard')));
}
