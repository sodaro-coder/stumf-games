// Console and profile checks: which profile a device gets, what the console's Auto does with frame times, and (further
// down) the single settings, the controller maths and the TV layout. Nothing here runs on a console: these are the
// rules, checked in node.
import { check } from './env.mjs';
const G = await import(new URL('../../kysgo/graphics.js', import.meta.url));
const { GraphicsSettingsManager, PROFILES, EXTRA, tierOf, codeOf, afterCrash } = G;
const XBOX = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0', hardwareConcurrency: 8 };
const PC = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', hardwareConcurrency: 12, deviceMemory: 8 };
const mk = (q = 0, nav = XBOX) => new GraphicsSettingsManager(q, { navigator: nav });
const near = (a, b, e = 0.002) => Math.abs(a - b) <= e;

export default async function () {
  console.log('profiles: Xbox Optimized and Battery Saver beside the five tiers');
  localStorage._d.clear();
  const a = mk();
  check('Auto on an Xbox picks Xbox Optimized, not Ultra', a.tier === 'xbox' && a.auto && /^Xbox Optimized/.test(a.name), a.name);
  const p = a.p;
  check('it is one 2048 sun cascade, one composite pass (bloom, grade, FXAA), no SSAO / SSR / MSAA, 1K textures', p.shadows.cascades.length === 1 && p.shadows.cascades[0].size === 2048 && p.post && p.bloom && p.grade && p.fxaa && !p.ssao && !p.ssr && !p.msaa && p.texSize === 1024 && p.nmSize === 512 && p.probes, JSON.stringify(a.postDefines()));
  check('it draws less at once than High (bodies, cases, tumbling guns) and swaps to the light soldier sooner', p.ragdolls < PROFILES.high.ragdolls && p.casings < PROFILES.high.casings && p.drops < PROFILES.high.drops && p.charLod < PROFILES.high.charLod && !p.props.hq);
  check('the world is compiled with those switches', (() => { const o = a.worldOpts(); return o.texSize === 1024 && o.dynShadows === 1 && o.pcf === 4 && o.normalMaps; })());
  localStorage._d.clear(); localStorage.setItem('cs:autoq', '0.75');
  const b = mk();
  check('a console an older version left on Performance gets Xbox Optimized once', b.tier === 'xbox' && localStorage.getItem('cs:xb1') === '1');
  check('and keeps what it then steps down to', b.stepDown() && b.tier === 'medium' && mk().tier === 'medium' && localStorage.getItem('cs:autoq') === '1');
  localStorage._d.clear(); localStorage.setItem('cs:autoq', '2'); localStorage.setItem('cs:xb1', '1');
  check('a saved Ultra from the old default is not kept by Auto', mk().tier === 'xbox');
  localStorage._d.clear();
  const u = mk(2);
  check('Ultra can still be picked by hand on the console', u.tier === 'ultra' && !u.auto && u.p.ssao && u.p.msaa === 2);
  check('Auto on a PC never lands on a side profile', (() => { localStorage._d.clear(); localStorage.setItem('cs:autoq', '1.25'); const g = mk(0, PC); return g.tier !== 'xbox' && g.tier !== 'battery'; })());
  localStorage._d.clear();
  check('saved numbers keep their meaning and the two new ones have their own', [[0.5, 'potato'], [0.75, 'low'], [1, 'medium'], [1.5, 'high'], [2, 'ultra'], [1.25, 'xbox'], [0.25, 'battery']].every(([q, t]) => tierOf(q) === t && codeOf(t) === q && mk(q, PC).tier === t && !mk(q, PC).auto));
  const bat = mk(EXTRA.battery, PC), bb = bat.pixelBand(2, 1440, 900);
  check('Battery Saver: 30 frames a second, no shadows, no post, a fixed low render scale', bat.p.fpsCap === 30 && !bat.p.shadows && !bat.postOn && bat.p.lite && near(bb.start, 0.9) && near(bb.max, 0.9) && near(bat.pixelBand(1, 1920, 1080).min, 0.6) && bat.name === 'Battery Saver', JSON.stringify(bb));
  check('a crash under a side profile restarts one sensible step lower', afterCrash(EXTRA.xbox, 'xbox').quality === 1 && afterCrash(EXTRA.battery, 'battery').quality === 0.5 && afterCrash(0, 'xbox').autoq === 0.75);
  check('every profile has every switch the game reads', Object.values(PROFILES).every((x) => ['lite', 'precip', 'casings', 'drops', 'fpsCap', 'ragdolls', 'charLod', 'targetMs'].every((k) => x[k] !== undefined) && x.props && x.pixel));

  console.log('xbox: render scale is a pixel count, whatever the TV reports');
  localStorage._d.clear();
  const g = mk(); let band = g.pixelBand(1, 1920, 1080);
  check('1080p page: starts at full scale, floor at 720p worth', near(band.start, 1) && near(band.max, 1) && near(band.min, 2 / 3), JSON.stringify(band));
  band = g.pixelBand(1, 3840, 2160);
  check('4K page: starts at half scale (1080p worth of pixels)', near(band.start, 0.5) && near(band.min, 1 / 3) && near(band.max, 0.5), JSON.stringify(band));
  band = g.pixelBand(1.5, 1280, 720);
  check('720p page at 1.5x: 1080p worth, never above the screen\'s own pixels', near(band.start, 1.5) && near(band.max, 1.5) && near(band.min, 1), JSON.stringify(band));
  check('the frame target is 60 fps and Auto steps down under about 55', band.targetMs === 16.7 && near(g.stepBudget, 1 / 55));

  console.log('xbox Auto: up only on clean frames, down within seconds of missed ones');
  const W = (o) => ({ avg: 1 / 60, late: 0, scale: 1, band: g.pixelBand(1, 1920, 1080), dpr: 1, w: 1920, h: 1080, ...o });
  let t = 0, acts = [];
  const run = (n, o) => { let last = null; for (let i = 0; i < n; i++) { const r = g.autoTick(W({ t: ++t, ...o })); if (r) { acts.push(r); last = r; } } return last; };
  check('nothing is judged in the first seconds after a map loads', run(5, { late: 1, avg: 0.05 }) === null && g.tier === 'xbox');
  t = 10; check('19 clean seconds are not enough', run(19, {}) === null && g.boost === 0);
  check('20 clean seconds at the top of the band: the first extra (more pixels, up to 1440p worth)', run(1, {}) === 'boost' && g.boost === 1 && near(g.pixelBand(1, 3840, 2160).max, 2 / 3) && localStorage.getItem('cs:xbb') === '1');
  check('one bad second alone changes nothing', run(1, { late: 0.3 }) === null && g.boost === 1);
  check('two in a row: the extra goes at once and that failure is counted', run(1, { late: 0.3 }) === 'unboost' && g.boost === 0 && localStorage.getItem('cs:xbf') === '1' && near(g.pixelBand(1, 3840, 2160).max, 0.5));
  check('and it is not tried again while locked out', run(40, {}) === null && g.boost === 0);
  t += 30; run(25, {}); check('later it may try once more', g.boost === 1, acts.join(','));
  run(2, { avg: 1 / 40 });
  check('a second failure: this console keeps the plain profile from now on', g.boost === 0 && localStorage.getItem('cs:xbf') === '2' && (t += 4000, run(60, {}) === null) && g.boost === 0);
  acts = [];
  check('missed frames without extras: pixels drop by a fifth at once and that level is capped for a while', run(2, { late: 0.2 }) === 'drop' && near(g.wantScale, 0.8) && near(g.pixelBand(1, 1920, 1080).max, 0.9));
  check('still missing at 0.8: down to the floor', run(2, { late: 0.2, scale: 0.8 }) === 'drop' && near(g.wantScale, 2 / 3));
  check('at the floor, three bad seconds: one profile down (Medium), remembered', run(2, { late: 0.2, scale: 2 / 3 }) === null && run(1, { late: 0.2, scale: 2 / 3 }) === 'step' && g.tier === 'medium' && localStorage.getItem('cs:autoq') === '1', acts.join(','));
  const m = mk(); check('next launch starts where it ended; a clean match there earns Xbox Optimized back, and no further', m.tier === 'medium' && (m.rememberHeadroom(), mk().tier === 'xbox') && (mk().rememberHeadroom(), mk().tier === 'xbox') && m.headroom(1 / 60, 1, { start: 1, max: 1 }));
  { const z = mk(); let k = 0, tt = 100; while (z.tier !== 'potato' && k++ < 200) z.autoTick({ avg: 0.05, late: 1, scale: z.pixelBand(1, 1920, 1080).min, band: z.pixelBand(1, 1920, 1080), t: ++tt });
    check('the ladder ends at the lightest profile and stays there', z.tier === 'potato' && z.autoTick({ avg: 0.05, late: 1, scale: 0.4, band: z.pixelBand(1, 1920, 1080), t: 999 }) === null && z.stepDown() === false, z.tier + ' after ' + k); }
  localStorage._d.clear();
  { const z = mk(); z.autoTick(W({ t: 50, late: 0.5 })); z.autoTick(W({ t: 51, late: 0.5 })); let r = null; for (let i = 0; i < 70 && r !== 'band'; i++) r = z.autoTick(W({ t: 52 + i, scale: 0.8, band: z.pixelBand(1, 1920, 1080) }));
    check('after a minute of clean frames the capped scale may try its old top again', r === 'band' && near(z.pixelBand(1, 1920, 1080).max, 1)); }
  check('none of this runs on other devices or with a fixed profile', mk(0, PC).autoTick(W({ t: 99, late: 1 })) === null && mk(EXTRA.xbox).autoTick(W({ t: 99, late: 1 })) === null);
  localStorage._d.clear();
}

export async function overrides() {
  const { readFileSync } = await import('node:fs');
  const { GFX_LISTS, GFX_RANGES, GFX_DEFAULTS, GFX_UI, cleanGfx, isCustomGfx, withOverrides } = G;
  console.log('graphics details: single settings on top of a profile, clamped, shown as Custom');
  localStorage._d.clear();
  check('untouched settings change nothing and are not Custom', !isCustomGfx({}) && !isCustomGfx(GFX_DEFAULTS) && JSON.stringify(withOverrides(PROFILES.high, cleanGfx({})).shadows) === JSON.stringify(PROFILES.high.shadows) && mk(1.5, PC).name === 'High');
  const junk = cleanGfx({ gShadows: 3000, gTex: '<img>', gPost: null, gAO: true, gRefl: '', gAA: 3, gScale: 9, gDraw: -5, gCap: 45, fxDensity: 99, decalLife: -4 });
  check('values that are not on a list fall back to the profile; ranges are clamped', JSON.stringify(junk) === JSON.stringify({ ...GFX_DEFAULTS, fxDensity: 1.5, decalLife: 5 }), JSON.stringify(junk));
  check('text, NaN and missing values give the defaults (density 1, decals 30 s)', (() => { const o = cleanGfx({ fxDensity: 'lots', decalLife: NaN }); return o.fxDensity === 1 && o.decalLife === 30 && cleanGfx(null).fxDensity === 1 && cleanGfx({ fxDensity: '0.5', gCap: '30' }).fxDensity === 0.5 && cleanGfx({ gCap: '30' }).gCap === 30; })());
  const on = (b, o) => withOverrides(PROFILES[b], cleanGfx(o));
  check('shadows: off, or a size with its own filter', on('high', { gShadows: 0 }).shadows === null && on('low', { gShadows: 1024 }).shadows.cascades[0].size === 1024 && on('low', { gShadows: 1024 }).shadows.pcf === 1 && on('high', { gShadows: 4096 }).shadows.pcf === 9 && on('high', { gShadows: 4096 }).shadows.cascades[0].r === 10);
  check('texture size, draw distance, frame cap', on('ultra', { gTex: 512 }).texSize === 512 && on('ultra', { gTex: 512 }).nmSize === 512 && on('low', { gTex: 1024 }).nmSize === 512 && on('high', { gDraw: 150 }).props.max === 150 && PROFILES.high.props.max === 55 && on('high', { gCap: 30 }).fpsCap === 30 && on('battery', { gCap: 0 }).fpsCap === 0 && on('battery', {}).fpsCap === 30);
  check('post off takes ambient occlusion, reflections and FXAA with it', (() => { const p = on('ultra', { gPost: 0, gAO: 1, gRefl: 32, gAA: 1 }); return !p.post && !p.ssao && !p.ssr && !p.fxaa && !p.bloom; })());
  check('ambient occlusion asked for on a profile without the composite pass brings the pass', (() => { const p = on('low', { gAO: 1 }); return p.post && p.ssao && p.grade && p.bloom === 1; })() && !on('low', {}).post);
  check('anti-aliasing: off, FXAA or MSAA, one at a time', !on('high', { gAA: 0 }).fxaa && on('high', { gAA: 4 }).msaa === 4 && !on('high', { gAA: 4 }).fxaa && on('ultra', { gAA: 1 }).msaa === 0 && on('ultra', { gAA: 1 }).fxaa);
  check('effects density scales what the match makes; decal time is passed through', on('high', { fxDensity: 0.5 }).casings === 12 && on('high', { fxDensity: 0.5 }).precip === 1300 && on('high', { fxDensity: 1.5 }).drops === 12 && on('high', { decalLife: 60 }).decalLife === 60 && on('high', {}).fx === 1 && on('potato', { fxDensity: 0.25 }).casings >= 2);
  const c = new GraphicsSettingsManager(0, { navigator: XBOX, overrides: { gScale: 0.8, gAO: 1 } }), band = c.pixelBand(1, 1920, 1080);
  check('a fixed render scale is left alone by the governor; the name says Custom', near(band.start, 0.8) && near(band.max, 0.8) && near(band.min, 0.8) && c.custom && c.name === 'Custom on Xbox Optimized (Auto)' && c.p.ssao && c.tier === 'xbox', c.name);
  check('a fixed scale never asks for more than a 4K picture', near(mk(2, PC).pixelBand(1, 1920, 1080).max, 1.5) && new GraphicsSettingsManager(1, { navigator: PC, overrides: { gScale: 1.5 } }).pixelBand(2, 3840, 2160).max <= 1.04);
  check('the profiles themselves are never written to', PROFILES.high.fpsCap === 0 && PROFILES.low.post === false && PROFILES.ultra.texSize === 1024 && PROFILES.high.props.max === 55 && PROFILES.xbox.ssao === false);
  const ui = readFileSync(new URL('../../kysgo/ui.js', import.meta.url), 'utf8'), game = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  check('Settings has a row for every one, with every choice on its list', GFX_UI.length === Object.keys(GFX_DEFAULTS).length && GFX_UI.every(([k, n, o]) => (Array.isArray(o) ? JSON.stringify(o.map((x) => x[0])) === JSON.stringify(GFX_LISTS[k]) : k in GFX_RANGES) && n) && /GFX_UI\.map\(/.test(ui) && /id="gfxReset"/.test(ui));
  check('the saved settings carry every key with its default (density 1, decals 30 s)', Object.entries(GFX_DEFAULTS).every(([k, v]) => new RegExp('\\b' + k + ': ' + String(v).replace('-', '\\-') + '[,} ]').test(game)) && /new GraphicsSettingsManager\(S\.quality, \{ overrides: S \}\)/.test(game));
}
