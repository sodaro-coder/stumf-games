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
  const { PEOPLE } = await import(new URL('../../tools/people/people.mjs', import.meta.url)), sp = (n) => PEOPLE.find((p) => p.name === n);
  check('Dale\'s bodies have the same skin photo as Ricky\'s and no strand-shell beard', ['dale', 'dale_later'].every((n) => sp(n).skin === sp('ricky').skin && !sp(n).wear.some((w) => w.make === 'beard')));
}
