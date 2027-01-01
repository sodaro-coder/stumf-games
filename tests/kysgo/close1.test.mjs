// close1: the close-up list. First person: the support palm up under every handguard and pump, not a fist hanging 2 to 3 cm below it (the arms load only with a screen: pictures in harness close1_fp.mjs).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
export default async function () {
  console.log('close1: first-person support palm');
  { const FP = readFileSync(new URL('fparms.js', K), 'utf8'), hold = (k) => JSON.parse('[' + new RegExp(`^  ${k}: \\{[^\\n]*palm: \\[([^\\]]+)\\]`, 'm').exec(FP)[1] + ']');
    check('first person: the support palm under a handguard or a pump faces up (for the mirrored left hand the hold gives [0, -1]; [0, 1] closed it into a fist hanging under the gun)', hold('fore')[1] < -0.5 && hold('pump')[1] < -0.5); }
}
