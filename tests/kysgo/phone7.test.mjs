// phone7: the club as live (see graphics.test indoors), soldiers as easy to spot on every tier (the outline sheen was removed by shade1): the composite's
// shadow floor on bodies where there is no composite, a street lamp's light taken at each corner of a big face on the weak tiers.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const gfxOf = (tier, ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)') => new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: ua, hardwareConcurrency: 8, maxTouchPoints: 0 } });
export default async function () {
  console.log('phone7: club as live, soldiers spottable alike on every tier');
  { const frag = (kind) => { const m = Wm.litPatch(new THREE.MeshStandardMaterial(), kind), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };
    const b = frag('body'), d = frag('dyn');
    check('bodies: no outline sheen (shade1); where three tone-maps (no composite), a gain on the darkest tones and a tenth of the composite\'s shadow floor (fair2; none in the club); guns and props get neither', !/ambK\.w/.test(b) && /#ifdef TONE_MAPPING[\s\S]*exp\(-kL \/ 0\.004\)[\s\S]*0\.0048, 0\.006, 0\.0092\) \* 0\.1 \* \(1\.0 - lampInfo\.y\)/.test(b) && !/0\.0048, 0\.006, 0\.0092/.test(d) && !/ambK\.w/.test(d)); }
  { const src = readFileSync(new URL('game.js', K), 'utf8'), w = readFileSync(new URL('world.js', K), 'utf8');
    check('no outline sheen anywhere (shade1): game.js sets none, graphics has no bodyRim', !/bodyRim/.test(src) && !/bodyRim/.test(readFileSync(new URL('graphics.js', K), 'utf8')));
    check('weak tiers: a big face takes its lamp light at each corner, not the whole face\'s mean', /const big = Math\.max\(Bv\.length\(\), C\.length\(\)\) > 4/.test(w)); }
  { const gfx = gfxOf('low', AND), W = Wm.buildWorld({ tex: { canvas: () => null } }, MAPS.stadium, new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 });
    let faces = 0, ramps = 0; for (const c of W.chunks) { const a = c.geometry.attributes.vlamp, p = c.geometry.attributes.position, ix = c.geometry.index; if (!a || !ix) continue;
      for (let t = 0; t + 5 < ix.count; t += 6) { const v = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2), ix.getX(t + 5)]; const xs = v.map((i) => p.getX(i)), zs = v.map((i) => p.getZ(i)), ys = v.map((i) => p.getY(i));
        if (Math.max(...ys) - Math.min(...ys) > 0.01 || Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) < 8) continue; const l = v.map((i) => a.getX(i) + a.getY(i) + a.getZ(i)); if (Math.max(...l) < 0.05) continue; faces++; if (Math.max(...l) - Math.min(...l) > 0.02) ramps++; } }
    check('stadium, Performance: lamp-lit street faces 8 m and more across fall off from the lamp instead of one even wash', faces > 0 && ramps > 0, `${ramps} of ${faces} big lit faces vary across`); }
  { const src = readFileSync(new URL('interior.js', K), 'utf8'), ph = MAPS.hospital.build().photos || {};
    check('notice boards are cork (the hospital\'s own terrazzo scan, tinted tan, fine grain), not the crate\'s planks', /fb\(f, 'sand:cork', s, 0\.025, y, bw, bh, 0\.006\)/.test(src) && !/fb\(f, 'crate', s, 0\.025/.test(src) && ph.cork && ph.cork[0] === 'sc_terrazzo' && ph.tile && ph.tile[0] === 'sc_terrazzo' && ph.cork[1] < 1); }
}
