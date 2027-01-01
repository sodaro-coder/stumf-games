// shade1: the stadium's shade back to live's brightness (ambient as live, the concrete scan lifted to the old concrete's brightness), no white specks
// from Ultra's reflections on a matt floor, and the weak tiers' bodies keep their shading under the shadow floor (phone7.test checks that shader).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K));
export default async function () {
  console.log('shade1: stadium shade as live, no reflection specks');
  { const B = MAPS.stadium.build(), c = (B.photos || {}).concrete;
    check('stadium: ambient as live (ambI 1.0) and the concrete scan tinted up ([r, g, b] past 1: the scan is darker and warmer than the old concrete)', B.ambI === 1 && c && c[0] === 'sc_concrete' && Array.isArray(c[2]) && c[2].every((v) => v > 1.2 && v < 1.6) && c[2][2] >= c[2][0], JSON.stringify(c)); }
  { const w = readFileSync(new URL('world.js', K), 'utf8');
    check('world.js takes a photo tint as [r, g, b] (linear, may pass 1) as well as a colour', /if \(Array\.isArray\(t\)\) mat\.uniforms\.tint\.value\.setRGB\(t\[0\], t\[1\], t\[2\]\); else mat\.uniforms\.tint\.value\.set\(t\);/.test(w));
    const t = new THREE.Color(); t.setRGB(1.36, 1.36, 1.42); check('a tint past 1 survives in the colour (not clamped)', t.r > 1.3 && t.b > 1.4); }
  { const g = readFileSync(new URL('game.js', K), 'utf8');
    check('SSR: bright hits on a matt floor are compressed (gloss under 0.25), polished and wet floors untouched', /hc \/= 1\.0 \+ dot\(hc, vec3\(0\.2126, 0\.7152, 0\.0722\)\) \* 40\.0 \* \(1\.0 - smoothstep\(0\.08, 0\.25, gloss\)\);/.test(g)); }
  { const c = readFileSync(new URL('chars.js', K), 'utf8');
    check('a long skirt (a dress part) sits and lies knees together, and the lying emote leans back from the waist instead of rolling the legs up', /r\.skirt = person\.some\(\(m\) => m\.userData\.part && m\.userData\.part\.name === 'dress'\)/.test(c) && /P\(hip, r\.skirt \? -sx \* 0\.02 : sx \* 0\.25, 0\.45, 0\.6\)/.test(c) && /if \(r\.skirt\) \{ for \(const \[n, k\] of \[\['Spine', 0\.5\]/.test(c)); }
}
