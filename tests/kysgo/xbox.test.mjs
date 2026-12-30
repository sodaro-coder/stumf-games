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

// ---- controller ----------------------------------------------------------------------------------------------------
// A page made of boxes (no browser here): enough of the DOM for gamepad.js to walk it with a pretend pad.
class Box {
  constructor(tag, x, y, w, h, attrs = {}) { this.tagName = tag.toUpperCase(); this.r = { left: x, top: y, width: w, height: h, right: x + w, bottom: y + h }; this.attrs = attrs; this.kids = []; this.parentElement = null; this.clicks = 0; this.type = attrs.type || ''; this.value = attrs.value ?? ''; this.min = attrs.min ?? ''; this.max = attrs.max ?? ''; this.step = attrs.step ?? ''; this.options = attrs.options || []; this.selectedIndex = 0; this.maxLength = -1; this.events = [];
    const cl = new Set(attrs.class ? attrs.class.split(' ') : []); this.classList = { add: (c) => cl.add(c), remove: (c) => cl.delete(c), contains: (c) => cl.has(c), toggle: (c) => (cl.has(c) ? cl.delete(c) : cl.add(c)) }; this.style = {}; this._cl = cl; }
  set className(v) { this._cl.clear(); for (const c of String(v).split(' ')) if (c) this._cl.add(c); } get className() { return [...this._cl].join(' '); }
  add(...k) { for (const c of k) { c.parentElement = this; this.kids.push(c); } return this; }
  all(out = []) { for (const k of this.kids) { out.push(k); k.all(out); } return out; }
  is(sel) { const a = this.attrs, t = this.tagName; return (t === 'BUTTON' && !a.disabled) || 'data-tab' in a || 'data-x' in a || 'data-uid' in a || this.classList.contains('cs-tile') || t === 'INPUT' || t === 'SELECT'; }
  querySelectorAll(sel) { if (sel === '.cs-modal') return this.all().filter((e) => e.classList.contains('cs-modal')); if (sel.startsWith('div, li')) return this.all().filter((e) => e.tagName === 'DIV'); if (sel === '[data-tab]') return this.all().filter((e) => 'data-tab' in e.attrs); if (/^[a-z]+$/.test(sel)) return this.all().filter((e) => e.tagName === sel.toUpperCase()); if (sel === '[data-x]') return this.all().filter((e) => 'data-x' in e.attrs); if (sel === '.cs-modal .cs-card') return []; if (sel === '.cs-modal [data-x]') return this.all().filter((e) => 'data-x' in e.attrs && e.closest('.cs-modal')); return this.all().filter((e) => e.is(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { for (let e = this; e; e = e.parentElement) if (sel === '.cs-modal' ? e.classList.contains('cs-modal') : e.is(sel)) return e; return null; }
  contains(e) { for (; e; e = e.parentElement) if (e === this) return true; return false; }
  getBoundingClientRect() { return this.r; } hasAttribute(k) { return k in this.attrs; } setAttribute(k, v) { this.attrs[k] = v; } focus() { Box.active = this; } blur() { if (Box.active === this) Box.active = null; } scrollIntoView() {} click() { this.clicks++; if (this.onclick) this.onclick({ stopPropagation() {}, preventDefault() {} }); } dispatchEvent(e) { this.events.push(e.type); return true; } appendChild(c) { return this.add(c); } remove() { if (this.parentElement) this.parentElement.kids = this.parentElement.kids.filter((k) => k !== this); this.parentElement = null; }
}

export async function controller() {
  const { readFileSync } = await import('node:fs'); const { frame, fakeClock, raf } = await import('./env.mjs');
  const P = await import(new URL('../../kysgo/gamepad.js', import.meta.url));
  console.log('controller: deadzones, response curve, triggers, vibration');
  const len = (v) => Math.hypot(v[0], v[1]);
  check('inside the centre deadzone the stick reads nothing; just past it movement starts from zero', len(P.stick(0.1, 0.1, 0.16)) === 0 && len(P.stick(0.161, 0, 0.16)) < 0.01 && len(P.stick(0.16, 0, 0.16)) === 0);
  check('a full push reads 1, and with an edge deadzone a worn stick reaching 0.9 reads 1 too', near(len(P.stick(1, 0, 0.16)), 1) && near(len(P.stick(0.9, 0, 0.16, 0.1)), 1) && len(P.stick(0.9, 0, 0.16, 0)) < 0.9 && near(len(P.stick(0.7, 0.7, 0.16, 0.02)), 1));
  check('direction is kept and nothing ever reads above 1 or as NaN', (() => { for (let a = 0; a < 6.3; a += 0.37) for (const m of [0, 0.05, 0.2, 0.5, 0.99, 1.2]) for (const [d, o] of [[0.16, 0], [0.05, 0.2], [0.35, 0.2], [0.5, 0.5]]) { const v = P.stick(Math.cos(a) * m, Math.sin(a) * m, d, o), l = len(v); if (!(l <= 1.0001) || Number.isNaN(l) || (l > 0 && Math.abs(Math.atan2(v[1], v[0]) - Math.atan2(Math.sin(a), Math.cos(a))) > 1e-6)) return false; } return true; })());
  check('response curve: linear at 1, finer near the centre above it, the same top speed, diagonals as fast as straight pushes', near(len(P.lookCurve(0.5, 0, 1)), 0.5) && near(len(P.lookCurve(0.5, 0, 1.7)), Math.pow(0.5, 1.7)) && near(len(P.lookCurve(1, 0, 3)), 1) && near(len(P.lookCurve(Math.SQRT1_2, Math.SQRT1_2, 1.7)), 1) && len(P.lookCurve(0, 0, 1.7)) === 0 && P.lookCurve(-0.5, 0, 2)[0] < 0);
  check('a trigger counts from its setting and does not flutter at the edge', !P.trigger(0.14, false, 0.15) && P.trigger(0.16, false, 0.15) && P.trigger(0.11, true, 0.15) && !P.trigger(0.08, true, 0.15) && !P.trigger(0.5, false, 0.6) && P.trigger(1, false, 0.9) && !P.trigger(0, true, 0.05));
  const rf = P.rumbleOf('fire', 1, 1), rh = P.rumbleOf('hit', 0.2, 1), rb = P.rumbleOf('blast', 1, 0.5);
  check('vibration: a shot is a short light tick, a blast long and strong, the setting scales it, off is nothing', rf.duration < 60 && rf.strongMagnitude === 0 && rf.weakMagnitude > 0 && rh.strongMagnitude > 0 && rh.strongMagnitude < P.rumbleOf('hit', 1, 1).strongMagnitude && near(rb.strongMagnitude, 0.5) && rb.duration > 250 && P.rumbleOf('blast', 1, 0) === null && P.rumbleOf('nope', 1, 1) === null);
  const map = P.padMap('default'), bj = P.padMap('bumper'), sp = P.padMap('southpaw');
  check('the button map names triggers and bumpers for every layout', map.length === 18 && map.find((r) => r[0] === 'RT')[1] === 'Fire' && map.find((r) => r[0] === 'LT')[1] === 'Aim (hold)' && map.find((r) => r[0] === 'LB')[1] === 'Grenade' && /Use/.test(map.find((r) => r[0] === 'RB')[1]) && bj.find((r) => r[0] === 'LB')[1] === 'Jump' && bj.find((r) => r[0] === 'A')[1] === 'Grenade' && sp[0][0] === 'Right stick' && sp[0][1] === 'Move' && Object.keys(P.PAD_LAYOUTS).every((k) => P.padMap(k).every((r) => r[1] !== '-')));

  console.log('controller: a walk through a page and a match with a pretend pad (no browser)');
  const page = new Box('body', 0, 0, 1280, 720), nav = new Box('div', 0, 0, 76, 720), grid = new Box('div', 76, 0, 1204, 720);
  const tabs = ['home', 'play', 'shop', 'settings'].map((n, i) => { const t = new Box('button', 8, 20 + i * 70, 60, 56, { 'data-tab': n, class: i === 0 ? 'on' : '' }); t.onclick = () => { tabs.forEach((x) => x.classList.remove('on')); t.classList.add('on'); }; return t; });
  nav.add(...tabs);
  const cells = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { const k = r * 3 + c, x = 100 + c * 390, y = 30 + r * 160; let e;
    if (k === 4) e = new Box('select', x, y, 360, 60, { options: [1, 2, 3] }); else if (k === 5) e = new Box('input', x, y, 360, 60, { type: 'range', min: 0, max: 1, step: 0.25, value: 0.5 }); else if (k === 7) e = new Box('input', x, y, 360, 60, { type: 'text' }); else if (k === 8) e = new Box('button', x, y, 360, 60, { disabled: true }); else e = new Box(k % 2 ? 'button' : 'div', x, y, 360, 120, k % 2 ? {} : { class: 'cs-tile' });
    cells.push(e); grid.add(e); }
  page.add(nav, grid);
  const pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], vibrationActuator: { n: 0, last: null, playEffect(t, o) { this.n++; this.last = { t, ...o }; return Promise.resolve('complete'); } } };
  const press = (i, v = 1) => { pad.buttons[i] = { pressed: v > 0.1, value: v }; }, release = (i) => { pad.buttons[i] = { pressed: false, value: 0 }; };
  const keep = { document: globalThis.document, gp: navigator.getGamepads, gcs: globalThis.getComputedStyle, KE: globalThis.KeyboardEvent };
  const head = new Box('head', 0, 0, 0, 0), fakeDoc = { body: page, head, documentElement: new Box('html', 0, 0, 1280, 720), createElement: (t) => new Box(t, 0, 0, 100, 40), querySelectorAll: (s) => page.querySelectorAll(s), querySelector: (s) => page.querySelector(s), contains: (e) => page.contains(e), addEventListener() {}, hasFocus: () => true, get activeElement() { return Box.active; }, scrollingElement: null };
  const input = { touch: { move: { x: 0, y: 0 }, look: { dx: 0, dy: 0 }, buttons: new Set(), tapped: new Set(), active: false } };
  let playing = false, ctl = null; const opt = { playing: () => playing, dead: () => 0.16, deadOut: () => 0.02, sens: () => 1, sensX: () => 2, sensY: () => 0.5, curve: () => 1, trigFire: () => 0.5, trigAim: () => 0.3 };
  const tick = (n = 1) => { for (let i = 0; i < n; i++) frame(16); }, tap = (i) => { press(i); tick(); release(i); tick(); };
  try {
    globalThis.document = fakeDoc; navigator.getGamepads = () => [pad]; globalThis.getComputedStyle = (e) => ({ visibility: 'visible', cursor: e.attrs && e.attrs.pointer ? 'pointer' : 'auto' }); globalThis.KeyboardEvent = class { constructor(t, o) { this.type = t; Object.assign(this, o); } };
    fakeClock(true); raf.cbs.length = 0;
    ctl = P.gamepadControls(input, opt); tick(2);
    tap(13);
    const ring = () => page.all().find((e) => e.classList.contains('kc-pad-focus'));
    check('the first press puts the focus ring on something', !!ring() && ctl.active, ring() && ring().tagName);
    // every stop on the page can be reached from every other with the d-pad alone (breadth-first over real presses)
    const stops = [...tabs, ...cells.filter((e) => !e.attrs.disabled)], DIRS = [12, 13, 14, 15], seen = new Set([ring()]), queue = [[ring(), []]]; let guard = 0;
    const goto = (path) => { ctl.nav.set(path.start); for (const d of path.keys) tap(d); };
    while (queue.length && guard++ < 400) { const [el, keys] = queue.shift(); for (const d of DIRS) { ctl.nav.set(el); tap(d); const to = ring(); if (to && !seen.has(to)) { seen.add(to); queue.push([to, [...keys, d]]); } } }
    check('every button, tile, list, slider and text box is reachable with the d-pad; the disabled one is never a stop', stops.every((e) => seen.has(e)) && !seen.has(cells[8]) && seen.size === stops.length, `${seen.size} of ${stops.length}`);
    ctl.nav.set(cells[0]); tap(15); check('right goes to the box beside, down to the one below', ring() === cells[1] && (tap(13), ring() === cells[4]), ring() && String(cells.indexOf(ring())));
    ctl.nav.set(cells[1]); tap(0); check('A clicks what the ring is on', cells[1].clicks === 1);
    ctl.nav.set(cells[4]); tap(0); tap(0); tap(2); check('on a list A steps forward and X back', cells[4].selectedIndex === 1 && cells[4].events.includes('change'));
    ctl.nav.set(cells[5]); tap(15); tap(15); tap(14); check('on a slider left and right move it by its step', +cells[5].value === 0.75, cells[5].value);
    Box.active = cells[1]; ctl.nav.set(cells[7]); check('a text box gets the ring but not the browser focus (no second keyboard)', Box.active !== cells[7] && ring() === cells[7]);
    tap(0); const osk = page.all().find((e) => e.classList.contains('kc-osk'));
    check('A on a text box opens the on-screen keyboard, in front of everything', !!osk && ctl.osk && osk.contains(ring()));
    tap(0); tap(9); check('typing a key and pressing Start puts the text in the box with the usual events', cells[7].value === '1' && cells[7].events.includes('input') && !ctl.osk, cells[7].value);
    tap(5); check('RB moves to the next tab, LB back', tabs[1].classList.contains('on') && (tap(4), tabs[0].classList.contains('on')));
    const modal = new Box('div', 200, 100, 800, 500, { class: 'cs-modal' }), ok = new Box('button', 300, 300, 200, 60), x = new Box('button', 600, 300, 200, 60, { 'data-x': '' }); let closed = 0; x.onclick = () => { closed++; modal.remove(); }; modal.add(ok, x); page.add(modal);
    tick(40); check('when a window opens the ring moves into it and stays there', modal.contains(ring()) && (tap(14), tap(12), tap(12), modal.contains(ring())));
    tap(1); check('B closes it', closed === 1); tick(40); check('and the ring comes back to the page', !!ring() && page.contains(ring()));
    // in a match
    playing = true; tick(); pad.axes = [1, 0, 0.5, 0]; input.touch.look.dx = 0; tick();
    check('in a match the left stick moves and the right stick looks, with the across and up/down speeds applied', near(input.touch.move.x, 1) && input.touch.active && near(input.touch.look.dx, P.stick(0.5, 0, 0.16, 0.02)[0] * 1050 * 0.016 * 2, 0.01), String(input.touch.look.dx));
    pad.axes = [0, 0, 0, 1]; input.touch.look.dx = input.touch.look.dy = 0; tick(); check('up/down has its own speed', near(input.touch.look.dy, 1050 * 0.016 * 0.8 * 0.5, 0.01), String(input.touch.look.dy)); pad.axes = [0, 0, 0, 0];
    press(7, 0.4); tick(); const half = input.touch.buttons.has('fire'); press(7, 0.6); tick();
    check('the right trigger fires only past its setting (0.5 here)', !half && input.touch.buttons.has('fire') && (release(7), tick(), !input.touch.buttons.has('fire')));
    input.touch.tapped.clear(); press(6, 0.35); tick(); const aimOn = input.touch.tapped.has('alt'); input.touch.tapped.clear(); tick(); const quiet = !input.touch.tapped.has('alt'); release(6); tick();
    check('the left trigger aims while held: one toggle on the pull, one on letting go', aimOn && quiet && input.touch.tapped.has('alt'));
    input.touch.tapped.clear(); press(8); tick(3); const sb = input.touch.buttons.has('score'); release(8); tick();
    check('View tapped: the scoreboard while it is down, then the quick menu', sb && input.touch.tapped.has('quick') && !input.touch.buttons.has('score'));
    input.touch.tapped.clear(); press(8); tick(30); release(8); tick(); check('View held: the scoreboard only', !input.touch.tapped.has('quick'));
    const a = pad.vibrationActuator; a.n = 0;
    check('vibration plays on the pad\'s actuator', ctl.canRumble && ctl.rumble('blast', 1, 1) && a.n === 1 && a.last.t === 'dual-rumble' && a.last.strongMagnitude === 1 && a.last.duration > 0);
    check('a shot does not cut off a blast still playing, and automatic fire is rate-limited', !ctl.rumble('fire', 1, 1) && a.n === 1 && (tick(30), ctl.rumble('fire', 1, 1)) && !ctl.rumble('fire', 1, 1) && a.n === 2);
    tick(10); check('switched off it stays silent', !ctl.rumble('hit', 1, 0) && a.n === 2);
    delete pad.vibrationActuator; check('a pad without an actuator is left alone (nothing thrown)', !ctl.canRumble && ctl.rumble('blast', 1, 1) === false);
    pad.vibrationActuator = { playEffect() { throw new Error('unsupported'); } }; tick(30); check('an actuator that refuses the effect is survived', ctl.rumble('blast', 1, 1) === false);
  } catch (e) { check('the controller walk ran to the end', false, String(e && e.stack || e).slice(0, 260)); }
  finally { fakeClock(false); raf.cbs.length = 0; globalThis.document = keep.document; navigator.getGamepads = keep.gp; globalThis.getComputedStyle = keep.gcs; globalThis.KeyboardEvent = keep.KE; }
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8'), ui = readFileSync(new URL('../../kysgo/ui.js', import.meta.url), 'utf8'), gp = readFileSync(new URL('../../kysgo/gamepad.js', import.meta.url), 'utf8');
  check('the match feeds every controller setting through its range and vibrates on fire, hits and blasts', ['padDead', 'padDeadOut', 'padSensX', 'padSensY', 'padCurve', 'padTrigFire', 'padTrigAim'].every((k) => new RegExp("padNum\\('" + k + "', [\\d.]+, [\\d.]+, [\\d.]+\\)").test(g)) && /padBuzz\('fire', 1\)/.test(g) && /padBuzz\('hit'/.test(g) && (g.match(/padBuzz\('blast'/g) || []).length === 2 && /padNum\('padVibe', 1, 0, 1\); if \(k > 0\) pad\.rumble/.test(g));
  check('Settings has a row for each, the vibration switch and the button map', ['padDead', 'padDeadOut', 'padSensX', 'padSensY', 'padCurve', 'padTrigFire', 'padTrigAim'].every((k) => ui.includes("sl('" + k + "'")) && /data-k="padVibe"/.test(ui) && /id="padMapBox"/.test(ui) && ['padDeadOut: 0.02', 'padSensX: 1', 'padSensY: 1', 'padCurve: 1.7', 'padTrigFire: 0.15', 'padTrigAim: 0.15', 'padVibe: 1'].every((k) => g.includes(k)));
  check('the quick menu covers chat, radio, emotes, drop and spray, and is built without markup from players', /if \(tt\.has\('quick'\)\) openQuick\(\);/.test(g) && (() => { const q = g.slice(g.indexOf('function openQuick()'), g.indexOf('function openPause()')); return !/innerHTML/.test(q) && /toHost\('chat', \{ text: t, team \}\)/.test(q) && /RADIO\[k\]/.test(q) && /toHost\('emote', e\.id\)/.test(q) && /key\('KeyG'\)/.test(q) && /key\('KeyN'\)/.test(q); })());
  check('vibration is only asked of an actuator that exists; pad-as-keyboard presses are swallowed; a pad that drops out pauses', /typeof a\.playEffect !== 'function'\) return false/.test(gp) && /e\.keyCode >= 195 && e\.keyCode <= 218/.test(gp) && /onDisconnect: \(\) => \{ if \(started && !uiOpen && !ended && !smoke\) openPause\(\); \}/.test(g));
}

export async function tv() {
  const { readFileSync } = await import('node:fs');
  const P = await import(new URL('../../kysgo/gamepad.js', import.meta.url));
  console.log('TV: safe margin, a picture that still fills the screen, couch-distance text');
  const src = readFileSync(new URL('../../kysgo/gamepad.js', import.meta.url), 'utf8'), g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8'), ui = readFileSync(new URL('../../kysgo/ui.js', import.meta.url), 'utf8');
  check('a console gets a 3% margin and large text by default; a desk gets neither', (() => { const c = P.tvPrefs({ tvSafe: -1, tvText: -1 }, true), d = P.tvPrefs({ tvSafe: -1, tvText: -1 }, false); return near(c.safe, 0.03) && c.text === 1.15 && d.safe === 0 && d.text === 0; })());
  check('the player\'s own choice wins, on any device, and junk falls back to the default', near(P.tvPrefs({ tvSafe: 5, tvText: 1.3 }, false).safe, 0.05) && P.tvPrefs({ tvSafe: 5, tvText: 1.3 }, false).text === 1.3 && P.tvPrefs({ tvSafe: 0, tvText: 0 }, true).safe === 0 && P.tvPrefs({ tvSafe: 0, tvText: 0 }, true).text === 0 && near(P.tvPrefs({ tvSafe: 99, tvText: '<b>' }, true).safe, 0.03) && P.tvPrefs({ tvSafe: '5', tvText: 7 }, true).text === 1.15 && P.tvPrefs(null, false).safe === 0);
  // the page's body is scaled by k about the screen's centre; what must still fill the screen is scaled by inv inside it
  const W = 1920, H = 1080, L = P.tvLayout(0.03), toScreen = (x, y, s) => [W / 2 + (x - W / 2) * s, H / 2 + (y - H / 2) * s];
  const hud0 = toScreen(0, 0, L.k), hud1 = toScreen(W, H, L.k), pic0 = toScreen(0, 0, L.k * L.inv), pic1 = toScreen(W, H, L.k * L.inv);
  check('menus and HUD sit inside the margin on every side', near(hud0[0], W * 0.03, 0.01) && near(hud0[1], H * 0.03, 0.01) && near(hud1[0], W * 0.97, 0.01) && near(hud1[1], H * 0.97, 0.01));
  check('the 3D picture and the scope overlays cover the screen edge to edge at their true size', near(pic0[0], 0, 1e-6) && near(pic0[1], 0, 1e-6) && near(pic1[0], W, 1e-6) && near(pic1[1], H, 1e-6) && near(L.k * L.inv, 1, 1e-12));
  check('the margin is capped at 10% and no margin changes nothing', P.tvLayout(0.5).k === 0.8 && P.tvLayout(0).k === 1 && P.tvLayout(0).inv === 1 && P.tvLayout(-3).k === 1 && P.tvLayout('x').k === 1);
  check('the layout is set from the saved settings at start and again whenever they are saved; the match canvas is marked full-screen', /let S = loadSet\(\);\n  applyTv\(S\);/.test(g) && /saveSet\(s\); applyTv\(s\);/.test(g) && /renderer\.domElement\.className = 'kc-full'/.test(g) && /tvSafe: -1, tvText: -1/.test(g) && /data-k="tvSafe"/.test(ui) && /data-k="tvText"/.test(ui));
  check('the full-screen overlays are scaled back out, and nothing in the TV rules zooms the page', /body>\.kc-full,html\.kc-tvsafe body>\.cs-scope,html\.kc-tvsafe body>\.cs-ads,html\.kc-tvsafe body>\.cs-flash,html\.kc-tvsafe body>\.cs-hurt\{transform:scale\(var\(--kc-inv,1\)\)/.test(src) && !/zoom/.test(src.slice(src.indexOf('const TV_CSS'), src.indexOf('let tvCss'))) && !/scale\(\.9\)/.test(src));
  const hov = [...ui.matchAll(/([^{}]*):hover([^{}]*)\{([^}]*)\}/g)].filter((m) => /display\s*:|visibility\s*:|pointer-events\s*:/.test(m[3]) || /opacity\s*:\s*1\b/.test(m[3]) && /\s/.test(m[2].trim()));
  check('no control in the menus is shown only on hover', hov.length === 0, hov.map((m) => m[0].slice(0, 60)).join(' | '));
  check('small print has a floor on a TV, scaled by the text size', ['.cs-small', '.cs-tag', '.cs-tile .w', '.cs-hud', '.cs-sb table', '.cs-nav button'].every((c) => src.includes('body.kc-tv ' + c)) && /calc\(14px\*var\(--kc-f,1\)\)/.test(src));
}

export async function memory() {
  const { readFileSync } = await import('node:fs');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  console.log('memory and loading: an estimate against a budget, shaders built before play, quiet when hidden');
  const img = (w, h, src) => ({ width: w, height: h, src }), tex = (im, mip = true) => { const t = new THREE.Texture(im); t.generateMipmaps = mip; return t; };
  const a = tex(img(1024, 1024, 'tex/wall.jpg')), b = a.clone(), c = tex(img(1024, 1024, 'tex/wall.jpg?v=2')), d = tex(img(512, 512, 'tex/floor.jpg'), false), scene = new THREE.Scene();
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9000), 3)); geo.setIndex(new THREE.BufferAttribute(new Uint16Array(3000), 1));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: a })), new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: b })), new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { t: { value: d } } })));
  let m = G.memEstimate(scene);
  check('one picture under two materials is counted once; sizes add up as bytes with mipmaps', m.textures === 2 && near(m.texMB, (1024 * 1024 * 4 * 4 / 3 + 512 * 512 * 4) / 1048576, 0.01) && m.dup === 0, JSON.stringify(m));
  check('a geometry shared by three meshes is counted once', m.geometries === 1 && near(m.geoMB, (9000 * 4 + 3000 * 2) / 1048576, 0.0001) && m.tris === 1000);
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: c }))); m = G.memEstimate(scene);
  check('the same file loaded as a second picture shows up as a duplicate', m.dup === 1 && m.textures === 3);
  check('nothing to count is zero, not an error', G.memEstimate(null, new THREE.Scene()).texMB === 0);
  localStorage._d.clear();
  const x = mk(), pc = mk(1.5, PC);
  check('Xbox Optimized has a budget; over it Auto cuts texture size for the next map, once, for this visit only', x.p.budget && !x.overBudget({ texMB: 300, geoMB: 20 }) && x.overBudget({ texMB: 900, geoMB: 20 }) && x.overBudget({ texMB: 100, geoMB: 500 }) && x.trimTextures() && x.p.texSize === 512 && x.worldOpts().texSize === 512 && !x.trimTextures() && mk().p.texSize === 1024);
  check('a profile without a budget, or one picked by hand, is never trimmed', !pc.overBudget({ texMB: 9999, geoMB: 9999 }) && !mk(EXTRA.xbox).trimTextures() && PROFILES.xbox.texSize === 1024);
  const tb = (p, w, h) => G.targetBytes(p, w, h) / 1048576;
  check('picture buffers (computed from formats): the old console default is several times the new one', tb(PROFILES.ultra, 2560, 1440) > 4 * tb(PROFILES.xbox, 1920, 1080) && near(tb(PROFILES.xbox, 1920, 1080), (1920 * 1080 * (8 * 2 + 4 + 4) + 1920 * 1080 / 16 * 8 + 2048 * 2048 * 4) / 1048576, 0.01) && tb(PROFILES.battery, 1920, 1080) === 0, `${Math.round(tb(PROFILES.ultra, 2560, 1440))} MB vs ${Math.round(tb(PROFILES.xbox, 1920, 1080))} MB`);
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  check('shaders: the map, the composite and bloom passes are built behind the loading card, a new player model when it is made', /renderer\.compile\(scene, cam\)/.test(g) && /postTarget\(\); renderer\.compile\(post\.scene, post\.cam\); if \(post\.bt\) renderer\.compile\(post\.bscene, post\.cam\)/.test(g) && /rigs\.set\(id, r\); warm\(r\.g\);/.test(g) && /const warm = \(obj\) => \{ try \{ renderer\.compile\(obj, cam, scene\); \} catch/.test(g));
  check('memory is added up once per map, not per frame, and a map change still frees the old one', /memT = 12;/.test(g) && /if \(memT > 0 && \(memT -= dt\) <= 0\) memCheck\(\);/.test(g) && /if \(W\) \{ scene\.remove\(W\.group\); if \(W\.dispose\) W\.dispose\(\);/.test(g) && /if \(W\.txUsed\) pruneTx\(W\.txUsed\)/.test(g));
  check('hidden: the sound engine stops unless an online match is on; storage that refuses does not stop a match starting', /document\.hidden && !bgKeep && ctx && ctx\.state === 'running' && ctx\.suspend/.test(g) && /audio\.background\(true\)/.test(g) && /saveGunXp\(\); audio\.background\(false\);/.test(g) && /try \{ return localStorage\.getItem\('bd:name'\); \} catch/.test(g));
  check('no WebGPU is assumed anywhere', !/navigator\.gpu|WebGPURenderer/.test(g) && !/navigator\.gpu|WebGPURenderer/.test(readFileSync(new URL('../../kysgo/graphics.js', import.meta.url), 'utf8')));
  localStorage._d.clear();
}

export async function dashboard() {
  const { readFileSync } = await import('node:fs');
  console.log('performance dashboard: frame numbers that are right and cheap');
  const fs = new G.FrameStats(600); let r = fs.read();
  check('no frames yet reads as zeros', r.frames === 0 && r.fps === 0 && r.low1 === 0 && r.late === 0);
  for (let i = 0; i < 297; i++) fs.push(16.7); for (let i = 0; i < 3; i++) fs.push(50); r = fs.read(23.4);
  check('300 frames, 3 of them slow: the mean barely moves, the 1% worst shows them', r.frames === 300 && near(r.avg, (297 * 16.7 + 150) / 300, 0.01) && near(r.low1, 50, 0.01) && near(r.worst, 50, 0.01) && near(r.late, 0.01, 1e-6) && near(r.fps, 1000 / r.avg, 0.01), JSON.stringify(r));
  for (let i = 0; i < 2000; i++) fs.push(8.3); r = fs.read(23.4);
  check('only the last 600 frames are kept', r.frames === 600 && near(r.avg, 8.3, 0.01) && near(r.low1, 8.3, 0.01) && r.late === 0);
  fs.reset(); fs.push(33); check('one frame is its own worst', fs.read(25).low1 === 33 && fs.read(25).late === 1 && fs.read(25).frames === 1);
  const big = new G.FrameStats(600); for (let i = 0; i < 600; i++) big.push(10 + (i * 7919 % 97) / 10);
  const t0 = performance.now(); for (let i = 0; i < 100000; i++) big.push(16.7); const tPush = (performance.now() - t0) / 100000 * 1e6;
  const t1 = performance.now(); for (let i = 0; i < 200; i++) big.read(25); const tRead = (performance.now() - t1) / 200;
  check('cost measured here in node: a push is nanoseconds, the once-a-second read well under a millisecond', tPush < 2000 && tRead < 1, `${tPush.toFixed(0)} ns a push, ${(tRead * 1000).toFixed(0)} us a read`);
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8'), ui = readFileSync(new URL('../../kysgo/ui.js', import.meta.url), 'utf8');
  const box = g.slice(g.indexOf('const fpsM = S.fps ?'), g.indexOf('const hud = new Hud(S);'));
  check('the box shows fps, frame time, the 1% worst, render scale, draw calls, triangles, GPU memory counts, load time, downloaded bytes and the profile', ['fps', '1% worst', 'scale ${scale.toFixed(2)}', 'draws', 'k tris', 'im.textures', 'im.geometries', 'map built in', 'assetStat.bytes', 'gfx.name', 'lastMem.texMB'].every((k) => box.includes(k)));
  check('the JS heap line appears only where the browser reports one', /performance\.memory; if \(pm && pm\.usedJSHeapSize\)/.test(box));
  check('per frame it only adds numbers: the text is built once a second, the memory walk every ten', /if \(t < 1\) return;/.test(box) && /\(memAge \+= t\) >= 10/.test(box) && box.indexOf('if (t < 1) return;') < box.indexOf('box.textContent') && (box.match(/memEstimate\(/g) || []).length === 1);
  check('with a frame cap it counts the frames actually drawn', /fpsM\(dt, draw\);/.test(g) && /if \(!drawn\) return;/.test(box));
  check('download sizes come from a guarded observer; Settings offers Off, On and Detail', /typeof PerformanceObserver !== 'undefined'/.test(g) && /<option value="2">Detail/.test(ui));
}
