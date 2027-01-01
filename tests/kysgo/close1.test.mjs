// close1: the close-up list. First person: the support palm up under every handguard and pump, not a fist hanging 2 to 3 cm below it (the arms load only with a screen: pictures in harness close1_fp.mjs).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
export default async function () {
  console.log('close1: first-person support palm');
  { const FP = readFileSync(new URL('fparms.js', K), 'utf8'), hold = (k) => JSON.parse('[' + new RegExp(`^  ${k}: \\{[^\\n]*palm: \\[([^\\]]+)\\]`, 'm').exec(FP)[1] + ']');
    check('first person: the support palm under a handguard or a pump faces up (for the mirrored left hand the hold gives [0, -1]; [0, 1] closed it into a fist hanging under the gun)', hold('fore')[1] < -0.5 && hold('pump')[1] < -0.5); }
  { const w = readFileSync(new URL('world.js', K), 'utf8');
    check('club (kept as live): props under its roof keep the sky live gave them (the shutter drew near black), bodies keep the bake', /LIGHT\.lampInfo\.value\.set\(lampT \|\| lampB \? 1 : 0, AS_LIVE\.has\(def\.id\) \? 1 : 0, 0, 0\)/.test(w) && /float litLive = 0\.0;\s*#ifndef KYS_BODY\s*litLive = lampInfo\.y;/.test(w)); }
  { const pj = readFileSync(new URL('people.js', K), 'utf8');
    check('fair upper lids: the lid colour muted towards a brown of the same brightness (it read as an orange band), fair skin only', /pw = 1\.0 - smoothstep\(0\.5, 1\.0, min\(length\(sa \/ vec2\(0\.016, 0\.028\)\)/.test(pj) && /0\.6 \* pw \* smoothstep\(0\.08, 0\.16, pl\)/.test(pj)); }
  { const w = readFileSync(new URL('world.js', K), 'utf8');
    check('weak tiers: lamp light carried by face corners at half on walls and 0.3 on floors (fingers: 0.45 before) (walls beside lamps stood brighter than Medium draws them, so soldiers in front of them were 1.5 to 2.3x easier to spot)', /light \+= vLampV \* 4\.0 \* \(0\.72 \+ 0\.28 \* N\.y\) \* mix\(1\.0, ao, 0\.6\) \* bakeOn \* mix\(0\.5, 0\.3, abs\(N\.y\)\);/.test(w)); }
}
