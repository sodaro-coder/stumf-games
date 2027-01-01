import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// Fair skin in sun, the padded trousers' knees, the guns other players hold. What the picture rig measured is in the commit messages and
// shots/tone_NOTES.txt; these keep the pieces from being undone.
const K = new URL('../../kysgo/', import.meta.url), src = (f) => readFileSync(new URL(f, K), 'utf8');
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), Y = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export default async function tone() {
  console.log('tone: fair skin in sun');
  const P = src('people.js'), m = /const FAIR_SKIN = new THREE\.Color\(([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(P);
  check('the pale skin photos are scaled per colour (FAIR_SKIN), the dark ones still by DARK_SKIN', !!m && /m\.color\.multiply\(DARK_SKIN\); else m\.color\.multiply\(FAIR_SKIN\)/.test(P) && /const DARK_SKIN = new THREE\.Color\(1\.55, 1\.95, 2\.25\)/.test(P));
  if (m) { const f = m.slice(1).map(Number), c = [228, 173, 139].map((v) => lin(v / 255)), a = c.map((v, i) => v * f[i]), y0 = Y(...c) * 0.76, y1 = Y(...a);   // a pale cheek on the photo (young_lightskinned_male: mean sRGB 228 173 139)
    check('same brightness as the old even x0.76 within 2%', Math.abs(y1 / y0 - 1) < 0.02);
    check('less orange: green at least 0.58 of red, blue at least 0.43 (the photo 0.54 and 0.33; skin is nearer 0.6 and 0.45)', a[1] / a[0] >= 0.58 && a[2] / a[0] >= 0.43); }
  check('the fair-skin sun term darkens all three colours alike (it took 20% of green and 30% of blue: a flat orange face)', (P.match(/fair \* vec3\(-0\.1\)/g) || []).length === 2 && !/vec3\(-0\.05, -0\.2, -0\.3\)/.test(P));
  check('on fair skin red, green and blue spread past the terminator closer together, in the parts and in the joined level', (P.match(/mix\(vec3\(0\.2, 0\.1, 0\.06\), vec3\(0\.17, 0\.13, 0\.11\), fair\)/g) || []).length === 2 && (P.match(/mix\(vec3\(0\.85, 0\.66, 0\.58\), vec3\(0\.9, 0\.7, 0\.62\), fair\)/g) || []).length === 2);
}
export async function knees() {
  console.log('tone: trouser creases round the leg');
  const P = src('people.js');
  check('trousers keep the leg\'s middle at the knee in their fold values (T is unused for them)', /nm === 'legs' && L\[3\] === 1\) \{ const kz = L\[1\]/.test(P) && /T\[0\] = sx \/ n; T\[1\] = sy \/ n;/.test(P));
  check('the knee and hem creases turn with the angle round the leg (wl), not round the body\'s middle (even rings on the padded suits)', /float wl = pFold\.w > 0\.0 \|\| pFold\.x < 0\.5 \? wa : atan\(p\.y - pFold\.y, ax - pFold\.x\)/.test(P) && /sin\(p\.z \* 1\.25 \+ 2\.0 \* sin\(wl \* 2\.0/.test(P) && /sin\(p\.z \* 1\.7 \+ 1\.6 \* sin\(wl \* 3\.0/.test(P));
}
export async function guns() {
  console.log('tone: far level of the guns others hold');
  const Mj = src('models.js'), Gj = src('graphics.js'), man = JSON.parse(src('models/manifest.json')), { existsSync, readFileSync: rf } = await import('node:fs');
  const guns = Object.entries(man).filter(([, e]) => e.kind === 'gun' && e.files.lo), miss = guns.filter(([, e]) => !e.files.far || !existsSync(new URL(e.files.far, K)));
  check('every gun with a light file has a far file (tools/guns/farpoly.mjs)', guns.length > 30 && !miss.length, miss.map(([k]) => k).join(' '));
  let worst = 0, bad = ''; for (const [k, e] of guns) { if (!e.files.far) continue; const b = rf(new URL(e.files.far, K)), ok = b.toString('ascii', 0, 4) === 'GFAR' && b.readUInt32LE(4) === 2, t = b.readUInt32LE(12) / 3; if (!ok) bad += k + ' '; worst = Math.max(worst, t / (e.tris.lo || 1)); if (t > 1600) bad += k + '(' + t + ') '; }
  check('far files are version 2, at most 1600 triangles and at most a quarter of the light file', !bad && worst <= 0.25, bad + ' worst ' + worst.toFixed(2));
  check('only a gun in someone else\'s hands gets the far level (never the first-person gun, never a full model)', /const wantFar = !hands && !full && GUN_FAR > 0[;,]/.test(Mj));
  check('the far level is picked by size on screen (distance scaled by the camera\'s field of view), with a band against flicker; the shadow camera draws the far one', /\* Math\.tan\(cam\.fov \* Math\.PI \/ 360\) \/ TAN37/.test(Mj) && /this\._currentLevel \? 0\.92 : 1\.08/.test(Mj) && /let far = true;\s*if \(cam\.isPerspectiveCamera\)/.test(Mj));
  check('one material for every far gun (one program), colour and finish per point', /farMats\.get\(0\)/.test(Mj) && /attribute vec2 fmr/.test(Mj));
  check('profiles set gunFar (Ultra 14, High 10, Medium 8, Xbox 7 m; the phone fit of High 7, Medium 6) and game.js passes it', (Gj.match(/gunFar: \d+/g) || []).join() === 'gunFar: 8,gunFar: 10,gunFar: 14,gunFar: 7,gunFar: 7,gunFar: 6' && (src('game.js').match(/setModelQuality\(P\.hqModels \? 1 : 0\.75, P\.gunFar\)/g) || []).length === 2);
}
