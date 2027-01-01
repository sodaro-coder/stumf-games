// phone4: bodies in a lit room: white cloth no longer lit from inside, black cloth no longer a silhouette (the lamp term sees the cloth's
// brightness compressed, bodies only); the world and placed props keep the lamp light they had.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
export default async function () {
  console.log('phone4: lamp light on bodies by cloth brightness');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const W = await import(new URL('world.js', K));
  const frag = (kind) => { const m = W.litPatch(new THREE.MeshStandardMaterial(), kind), sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} }; m.onBeforeCompile(sh); return { m, f: sh.fragmentShader, key: m.customProgramCacheKey() }; };
  const b = frag('body'), d = frag('dyn');
  check('a body material is flagged KYS_BODY (and a prop is not)', 'KYS_BODY' in (b.m.defines || {}) && !('KYS_BODY' in (d.m.defines || {})), `${JSON.stringify(b.m.defines)} ${JSON.stringify(d.m.defines)}`);
  const ib = b.f.indexOf('#ifdef KYS_BODY'), ie = b.f.indexOf('#else', ib), old = b.f.indexOf('lampL * material.diffuseColor * max(0.3, 0.85 + 0.45', ie);
  check('the shader keeps the old lamp line for props and the world, the compressed one for bodies', ib > 0 && ie > ib && old > ie && b.f.slice(ib, ie).includes('0.2 * sqrt(la / 0.2) / la'));
  // the curve itself (as in the shader): what a cloth of this brightness takes of the lamp, against before (its brightness as is)
  const k = (a) => 0.2 * Math.sqrt(a / 0.2) / a, white = k(0.7), black = k(0.02), mid = k(0.2);
  check('white cloth takes about half the lamp it did, black cloth three times, mid grey the same', white < 0.6 && black > 2.5 && Math.abs(mid - 1) < 1e-9, `x${white.toFixed(2)} x${black.toFixed(2)} x${mid.toFixed(2)}`);
  const src = (f) => readFileSync(new URL(f, K), 'utf8');
  check('people, built bodies, hair, hats, gear and figures use it', /litPatch\(m, 'body'\);\s+\/\/ the world's baked sun/.test(src('people.js')) && /atlas\.rt\.texture[^\n]*litPatch\(m, 'body'\)/.test(src('people.js')) && (src('chars.js').match(/'body'\)/g) || []).length >= 8 && /'body'\)\)/.test(src('figure.js')) && /KYS_RAWSKY: '', KYS_BODY: ''/.test(src('chars.js')));
  console.log('phone4: the AK magazine in others\' hands');
  const M = await import(new URL('models.js', K)), F = await import(new URL('../../tools/guns/farpoly.mjs', import.meta.url)), mag = ((M.realFit('ak_tactical') || {}).parts || {})['^magazine_ak'];
  check('the AK magazine is dark bakelite with its own gloss in others\' hands (half the file\'s colour, roughness 0.4), first person left as the file has it', mag && mag.k === 0.5 && mag.rough === 0.4 && mag.tp === 1 && /!f\.rear && !\(f\.tp && hands\)\)/.test(src('models.js')), JSON.stringify(mag));
  check('the far bake lets a part\'s own roughness win over the floor, as close up', /if \(PF\.rough !== undefined\) ro = PF\.rough;/.test(readFileSync(new URL('../../tools/guns/farpoly.mjs', import.meta.url), 'utf8')) && F.PARTS.ak_tactical['^magazine_ak'].k === 0.5);
  { const b = readFileSync(new URL('models/ak_tactical_far.bin', K)), np = b.readUInt32LE(8), o = (24 + np * 12 + np * 3 + 3) & ~3; let n = 0, r = 0; for (let i = 0; i < np; i++) { const c = b[o + i * 4], g = b[o + i * 4 + 1]; if (c > 1.4 * g) { n++; r += c; } }
    check('the AK far level was baked with it: its red-brown points average under sRGB 90 red (99 before)', n > 40 && r / n < 90, `${n} points, mean red ${(r / n).toFixed(0)}`); }
}
