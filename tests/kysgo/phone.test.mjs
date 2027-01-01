import { check } from './env.mjs';
const G = await import(new URL('../../kysgo/graphics.js', import.meta.url));
const E = await import(new URL('../../sdk/engine.js', import.meta.url));
const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', hardwareConcurrency: 6, maxTouchPoints: 5 };
const PC = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', hardwareConcurrency: 12, deviceMemory: 8 };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// A phone's frames, simulated: what the page sees each frame for a render scale s.
//  cap30:  Low Power Mode. 30 frames a second whatever is drawn (a little timer jitter)
//  gpu:    the GPU's time grows with the pixels drawn (ms at scale 1.75 given), shown on a 60 Hz screen (vsync: whole 16.7 ms slots)
const cap30 = () => () => (33.33 + (Math.random() - 0.5) * 0.6) / 1000;
const gpu = (ms175) => (s) => Math.ceil((ms175 * (s / 1.75) ** 2) / 16.667 - 1e-6) * 16.667 / 1000;
// game.js's loop, reduced to the governor and Auto's step down (autoCheck); `phone` picks which governor the game uses
function play(frames, seconds, phone) {
  localStorage._d.clear(); const gfx = new G.GraphicsSettingsManager(0, { navigator: IPHONE }); let scale = 0, steps = 0;
  const mk = () => { const b = gfx.pixelBand(3, 844, 390), o = { start: b.start, max: b.max, min: b.min, targetMs: b.targetMs }, set = (s) => { scale = s; };
    return phone ? G.phoneGovernor(set, o) : E.qualityGovernor(set, o); };
  let gov = mk(), govMin = gfx.pixelBand(3, 844, 390).min, sum = 0, n = 0;
  for (let t = 0; t < seconds;) { const dt = frames(scale); t += dt; gov(dt);
    if (phone && gov.capped) { sum = 0; n = 0; continue; }
    sum += dt; n++; if (sum < 4) continue; const avg = sum / n; sum = 0; n = 0;
    if (avg > gfx.stepBudget && scale <= govMin + 0.06 && gfx.stepDown()) { steps++; govMin = gfx.pixelBand(3, 844, 390).min; gov = mk(); } }
  return { tier: gfx.tier, scale, steps, saved: localStorage.getItem('cs:autoq'), capped: !!gov.capped };
}

export default async function () {
  console.log('phone: the graphics fit for phones, and the governor that tells a 30 fps screen from too many pixels');
  localStorage._d.clear();
  const ph = new G.GraphicsSettingsManager(0, { navigator: IPHONE }), b = ph.pixelBand(3, 844, 390);
  check('an iPhone still starts Auto on High, now with the phone fit', ph.tier === 'high' && ph.p.pixel.phone && ph.p.sharpen > 0, ph.tier);
  check('phone High draws 1.75x the CSS size at first (23% fewer pixels than the live 2x), up to 2.25x, down to 1x', near(b.start, 1.75) && near(b.max, 2.25) && near(b.min, 1) && b.start * b.start < 4 * 0.78);
  check('the band never asks for more than the screen has (a 2x phone stops at 2x)', ph.pixelBand(2, 844, 390).max <= 2 && ph.pixelBand(2, 844, 390).start <= 2);
  check('phone High: sharpening in the composite, the 2K shadow map over 8 m, far people in one draw, the light gun from 7 m', ph.postDefines().SHARPEN === '' && +ph.postDefines().SHARP_K > 0 && ph.p.shadows.cascades[0].size === 2048 && ph.p.shadows.cascades[0].r === 8 && ph.p.people.far === 2 && ph.p.gunFar === 7);
  check('the shadow map costs no more memory than live High\'s', ph.p.shadows.cascades.reduce((a, c) => a + c.size * c.size, 0) <= 2048 * 2048);
  const pc = new G.GraphicsSettingsManager(1.5, { navigator: PC });
  check('a desktop on High is untouched (no phone fit, no sharpening define)', !pc.p.pixel.phone && !('SHARPEN' in pc.postDefines()) && pc.p.shadows.cascades[0].r === 10);
  const ov = new G.GraphicsSettingsManager(1.5, { navigator: IPHONE, overrides: { gScale: 0.8, gShadows: 0 } });
  check('a player\'s own render scale and shadow choice still win over the phone fit', near(ov.pixelBand(3, 844, 390).start, 0.8 * 3 > 3 ? 3 : Math.min(0.8 * 3, Math.sqrt(8847360 / (844 * 390)))) && !ov.p.shadows);
  const md = new G.GraphicsSettingsManager(1, { navigator: IPHONE });
  check('phone Medium: 1.4x up to 2x, sharpened', near(md.pixelBand(3, 844, 390).start, 1.4) && near(md.pixelBand(3, 844, 390).max, 2) && md.postDefines().SHARPEN === '');
  const xb = new G.GraphicsSettingsManager(0, { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) Edg/131', hardwareConcurrency: 8 } });
  check('Xbox Optimized is untouched', xb.tier === 'xbox' && !xb.p.pixel.phone && !('SHARPEN' in xb.postDefines()));
  check('no new setting keys: every saved graphics key is still the same list', Object.keys(G.GFX_DEFAULTS).join() === 'gShadows,gTex,gPost,gAO,gRefl,gAA,gScale,gDraw,gCap,fxDensity,decalLife');

  // Low Power Mode: the engine's governor with Auto's step down (as live) against the phone governor
  const old = play(cap30(), 300, false), neu = play(cap30(), 300, true);
  check('as live, a 30 fps Low Power iPhone walks all the way down to the lightest profile and saves it (the bug)', old.tier === 'potato' && old.steps >= 3 && old.saved === '0.5', JSON.stringify(old));
  check('with the phone governor it stays on High, sees the cap and goes back to its starting scale', neu.tier === 'high' && neu.steps === 0 && neu.capped && near(neu.scale, 1.75), JSON.stringify(neu));
  // a phone really short of GPU time: resolution still gives way, and it finds 60 fps
  const heavy = play(gpu(24), 120, true);
  check('a phone whose GPU is too slow for 1.75x still drops resolution until frames fit (and is not taken for a capped screen)', heavy.tier === 'high' && !heavy.capped && heavy.scale < 1.6 && heavy.scale >= 1, JSON.stringify(heavy));
  for (const ms of [30, 34]) { const h = play(gpu(ms), 150, true); check(`a GPU that needs ${ms} ms a frame at 1.75x (30 fps under vsync) is still treated as short of GPU (shown at 30 or 20 fps under vsync), not as a capped screen: it finds 60 fps`, !h.capped && h.scale < 1.4 && h.steps === 0, JSON.stringify(h)); }
  const fine = play(gpu(12), 120, true);
  check('a phone with room climbs above the start toward 2.25x', fine.scale > 1.75 && !fine.capped, JSON.stringify(fine));
  { let s = 0; const g = G.phoneGovernor((x) => { s = x; }, { start: 1.75, max: 2.25, min: 1, targetMs: 17 }); for (let i = 0; i < 60 * 20; i++) g(1 / 30); const held = s; for (let i = 0; i < 60 * 10; i++) g(1 / 60);
    check('when the cap lifts (charger, Low Power off) the governor leaves the capped state', !g.capped && near(held, 1.75)); }
  // the in-match HUD and the touch buttons at phone sizes, laid out from the style sheets (tools/phone/hudlayout.mjs):
  // positions from the cascade, text box sizes estimated. iPhone 14/15 (47 px notch side), Pro Max (59), SE (no notch)
  { const { execFileSync } = await import('node:child_process'), { readFileSync } = await import('node:fs'), { tmpdir } = await import('node:os');
    const tool = new URL('../../tools/phone/hudlayout.mjs', import.meta.url).pathname, root = new URL('../../kysgo', import.meta.url).pathname;
    for (const [w, h, ins] of [[844, 390, '47,0,47,21'], [932, 430, '59,0,59,21'], [667, 375, '0,0,0,0']]) for (const aim of ['', 'aiming']) {
      const f = tmpdir() + `/kysgo_hud_${w}${aim}.json`; execFileSync(process.execPath, [tool, root, String(w), String(h), ins, f, ...(aim ? [aim] : [])]); const r = JSON.parse(readFileSync(f, 'utf8'));
      check(`phone HUD ${w}x${h}${aim ? ' aiming' : ''}: nothing overlaps, nothing under the notch or home bar, every button 44 px or more`, r.overlaps.length === 0 && r.outsideSafeArea.length === 0 && r.touchUnder44.length === 0 && r.boxes.filter((b) => !b.hidden).length >= 18, [...r.overlaps, ...r.outsideSafeArea].join('; ')); } }
  const GJ = (await import('node:fs')).readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  check('game: phones use the phone governor, and Auto does not step a capped phone down', /gfx\.mobile && !gfx\.xbox && b\.max > b\.min \? phoneGovernor\(set, o\)/.test(GJ) && /if \(gov\.capped\) return;/.test(GJ));
  check('game: the composite sharpens for Ultra and for the phone fit', /#if defined\(ULTRA_HQ\) \|\| defined\(SHARPEN\)/.test(GJ) && /wgt = -amp \* SHARP_K/.test(GJ));
}
