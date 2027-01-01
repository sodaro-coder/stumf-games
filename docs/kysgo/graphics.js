// GraphicsSettingsManager: the one place that decides how the game is drawn. Five tiers (Potato and Ultra around the
// three core ones: Low, Medium, High) and two profiles built for one job each (Xbox Optimized, Battery Saver); every
// renderer, world, model and post-processing switch reads its profile instead of comparing quality numbers or tier
// names. A player can change single settings on top of any profile (shown as Custom). Also here: the short-range
// dynamic sun shadows for players (Medium and up, soft-filtered on High), the post-processing defines and the rolling
// frame-time numbers Auto and the performance box read.
//
// The lighting pipeline stays baked: the environment's sun shadows and ambient occlusion come from the lightmap
// (world.js), players and props are lit by interpolating the baked light-probe grid. The dynamic shadow map is the only
// real-time shadow, it only contains players, and it is only drawn on tiers that ask for it.
import * as THREE from '../sdk/three.module.min.js';
import { LIGHT } from './world.js';

export const TIERS = ['potato', 'low', 'medium', 'high', 'ultra'];
// the four profiles players pick (Ultra, High, Medium, Performance); 'potato' is only Auto's emergency floor (a weak
// phone that cannot hold even Performance, or a graphics crash), shown as Performance (saver)
export const TIER_NAMES = ['Performance (saver)', 'Performance', 'Medium', 'High', 'Ultra'];
export const QSTEPS = [0.5, 0.75, 1, 1.5, 2];   // the saved setting's numbers (settings and Auto memory use these)
// two profiles stand beside the ladder and are never reached by stepping along it. Their saved numbers sit between the
// ladder's, so every setting saved before they existed still means what it meant.
export const EXTRA = { xbox: 1.25, battery: 0.25 };
export const PROFILE_IDS = [...TIERS, 'xbox', 'battery'];
export const RIM = { post: 1.0, plain: 0.3 };   // phone7: body outline sheen with / without the composite (bodyRim below)
export const PROFILE_NAMES = { potato: TIER_NAMES[0], low: TIER_NAMES[1], medium: TIER_NAMES[2], high: TIER_NAMES[3], ultra: TIER_NAMES[4], xbox: 'Xbox Optimized', battery: 'Battery Saver' };
export const codeOf = (tier) => EXTRA[tier] ?? QSTEPS[TIERS.indexOf(tier)];
const XBOX_LADDER = ['potato', 'low', 'medium', 'xbox'];   // what Auto walks on the console: its own profile on top, never High or Ultra by itself

// what each tier turns on. Numbers are engine parameters, not hints:
//  texSize      which shipped photo maps stream in (512 / 1024 px);  nmSize: their normal maps (hero surfaces keep texSize)
//  mipBias      added to every world texture lookup's mip level (+1 = half resolution, less memory bandwidth)
//  nearestMip   no blending between mip levels (cheaper filtering)
//  normalMaps   painted normal + roughness maps on the world;   detail: close-up grit layer;  macro: large-scale variation
//  aniso        anisotropic filtering (capped by the GPU)
//  bakeK        lightmap texels per metre
//  probes       light-probe interpolation for players and props (otherwise a flat hemisphere light)
//  shadows      dynamic sun shadow cascades for players: [{ r: half-size m, size: px }], pcf: filter taps (1, 4 or 9)
//  post         HDR composite pass;   bloom: quarter-resolution bloom (0 = off);   grade: ACES + colour grade + vignette + grain
//  ssao         screen-space ambient occlusion in the composite
//  ssr          screen-space reflections: ray-march steps (0 = off); smoothness comes from the world's roughness maps
//  msaa         samples on the HDR render target (0 = off);  fxaa: one-pass FXAA in the composite
//  hqModels     shiny PBR guns / bevelled parts / detailed soldiers
//  dress        set dressing geometry (beams, pipes, rubble);   clouds;   env: per-map reflection map
//  props        real placed models (glb.js placeModels): hq = load the full files at all (else only the light ones),
//               near = full detail within this many metres, max = nothing drawn beyond (litter has its own 30 m)
//  charLod      metres: soldiers nearer than this draw the full mesh, further the light one; charFar: pixels tall (1080-line screen) under which they draw the far one (chars.js SOLDIER_FAR, 100 unset);  shadowLo: the player shadow
//               map draws every soldier with the light mesh (a shadow 10 m wide cannot show 48k triangles of detail)
//  people       realistic people (people.js) for the looks that are one: { near, far: level of detail (0 full ~35k
//               triangles, 1 mid ~12k, 2 low ~4k, drawn as one joined mesh) within and beyond the size an ordinary man has at `at`
//               metres on a 1080-line 74-degree view (chars.js personPick), full: only the nearest this many may take the
//               near level (0 = all) }; null: the built body stays (no download)
//  gunFar       a gun in another player's hands switches to its far level (models/<id>_far.bin: one draw, ~500-1500 triangles) beyond
//               this many metres on a 1080-line 74-degree view (scaled by the camera's field of view); 0/absent: never (models.js)
//  ragdolls     bodies that may be falling limp at once (ragdoll.js); more deaths at the same moment use the death clip
//  pixel        render scale band for the frame-time governor: start / max as multiples of the screen's pixel ratio;
//               or { px, maxPx, minPx }: a number of pixels to draw whatever the screen reports (the console: a TV);
//               or { fixed, dprCap }: one scale the governor leaves alone (fixed x the screen's pixel ratio, up to dprCap)
//  lite         the light sound set and plain combat effects;   precip: rain / snow flakes;   casings: spent cases on
//               the ground at once;   drops: dropped guns drawn tumbling at once
//  fpsCap       frames drawn per second at most (0 = every frame the screen shows)
//  budget       megabytes of textures / geometry this profile is meant to stay under (estimated from sizes, see memEstimate)
const BASE = {
  fx: 1, decalLife: 30,   // (the player's effects density and decal time: GFX_RANGES)
  texSize: 512, mipBias: 0, nearestMip: false, normalMaps: false, detail: false, macro: true, aniso: 1, bakeK: 4, probes: true,
  shadows: null, post: false, bloom: 0, grade: false, ssao: false, ssr: 0, msaa: 0, fxaa: false,
  hqModels: false, nmSize: 512, props: { hq: false, near: 0, max: 40 }, charLod: 6, people: null, shadowLo: true, ragdolls: 2, dress: true, clouds: true, env: false, chars: true, lite: false, precip: 2600, casings: 10, drops: 3, fpsCap: 0, budget: null, pixel: { start: 1, max: 1, min: 0.4 }, targetMs: 25,   // frame-time targets: Performance 30-60 fps (25 ms keeps 40 with room), Medium/High a steady 60, Ultra 60-120
};
export const PROFILES = {
  // integrated graphics at its weakest: everything that costs per pixel is off
  potato: { ...BASE, q: 0.5, lite: true, precip: 0, ragdolls: 1, mipBias: 1.5, nearestMip: true, macro: false, bakeK: 2, probes: false, dress: false, clouds: false, pixel: { start: 0.5, max: 0.5, min: 0.4 } },
  // LOW: maximum fps. Higher mip bias, no dynamic shadows (lightmaps only), no post-processing at all, no AA
  low: { ...BASE, q: 0.75, lite: true, precip: 1200, mipBias: 1, nearestMip: true, clouds: false, pixel: { start: 0.75, max: 0.75, min: 0.4 } },
  // MEDIUM: balanced. Full-resolution textures (bias 0), short-range player shadows, colour grade + quarter-res bloom, FXAA
  medium: { ...BASE, q: 1, texSize: 1024, normalMaps: true, aniso: 4, shadows: { cascades: [{ r: 9, size: 1024 }], pcf: 1 },
    post: true, bloom: 1, grade: true, fxaa: true, hqModels: true, props: { hq: false, near: 0, max: 45 }, people: { near: 1, far: 2, at: 6 }, gunFar: 8, charLod: 3.5, ragdolls: 4, env: true, casings: 24, drops: 6, pixel: { start: 1, max: 1, min: 0.55 }, targetMs: 16.7 },
  // HIGH: built for integrated graphics (a Ryzen 3200U / Vega 3 mini PC holds it): the realism comes from what is nearly
  // free at run time. Baked lightmaps and light probes, a photographed HDR sky for reflections (PMREM, once per map),
  // scanned PBR textures with detail normals, ONE soft sun cascade for players only, and one composite pass (ACES, grade,
  // quarter-resolution bloom, vignette, grain, FXAA). No SSAO, no SSR, no MSAA: those cost bandwidth an iGPU hasn't got.
  // The render scale drops (to 0.6) before the frame rate does.
  high: { ...BASE, q: 1.5, texSize: 1024, normalMaps: true, detail: true, aniso: 8, bakeK: 6, shadows: { cascades: [{ r: 10, size: 2048 }], pcf: 4 },
    post: true, bloom: 1, grade: true, fxaa: true, hqModels: true, props: { hq: false, near: 0, max: 55 }, people: { near: 0, far: 1, at: 7 }, gunFar: 10, charLod: 4, charFar: 80, ragdolls: 6, env: true, casings: 24, drops: 8, pixel: { start: 1, max: 1, min: 0.6 }, targetMs: 17 },
  // ULTRA: the showcase, for a real graphics card (picked by hand; Auto never starts here, not on a console either).
  // Everything High has, plus one big soft sun cascade (9-tap filtered), SSAO, screen-space reflections on wet and
  // polished floors, 2x MSAA, 16x filtering, the finest lightmap, more blood and debris, and up to 1.5x the screen's
  // pixels where the frame time allows it.
  ultra: { ...BASE, q: 2, texSize: 1024, normalMaps: true, detail: true, aniso: 16, bakeK: 8, shadows: { cascades: [{ r: 14, size: 4096 }], pcf: 9 },
    post: true, bloom: 1, grade: true, ssao: true, ssr: 32, msaa: 2, hqModels: true, nmSize: 1024, props: { hq: true, near: 12, max: 1e9 }, people: { near: 0, far: 1, at: 10 }, gunFar: 14, charLod: 10, charFar: 60, shadowLo: false, ragdolls: 10, env: true, gore: 2, casings: 40, drops: 12, pixel: { start: 1, max: 1.5, min: 0.75 }, targetMs: 16.7 },
  // XBOX OPTIMIZED: what Auto picks in Edge on an Xbox, built to hold 60 fps on a Series S as well as a Series X.
  // Nothing here was measured on a console: it assumes a GPU that is short of memory bandwidth at 4K, a browser tab
  // the system closes when it grows too large, and a TV that may report 1080p or 4K. So it is High's nearly-free
  // realism (baked light and probes, sky reflections, scanned 1K textures with 512 normal maps) with ONE 2048 sun
  // cascade, one composite pass (bloom, grade, FXAA), no SSAO, no SSR, no MSAA, the light soldier mesh beyond 3.5 m,
  // fewer bodies, cases and tumbling guns at once, and 1080p worth of pixels that gives ground (down to 720p worth)
  // before the frame rate does. Auto may add to it on measured headroom (boosts below) and takes that back at once.
  xbox: { ...BASE, q: 1.5, texSize: 1024, normalMaps: true, detail: true, aniso: 4, bakeK: 6, shadows: { cascades: [{ r: 10, size: 2048 }], pcf: 4 },
    post: true, bloom: 1, grade: true, fxaa: true, hqModels: true, props: { hq: false, near: 0, max: 50 }, people: { near: 1, far: 2, at: 6, full: 4 }, gunFar: 7, charLod: 3.5, ragdolls: 4, env: true, casings: 16, drops: 6, precip: 2000,
    pixel: { px: 1920 * 1080, maxPx: 1920 * 1080, minPx: 1280 * 720 }, targetMs: 16.7, budget: { texMB: 640, geoMB: 128 } },   // budget: a guess at what a console's browser tab holds comfortably, not a measured limit
  // BATTERY SAVER: a laptop or phone off the charger. Half the frames (30 a second), about a third of the pixels, no
  // dynamic shadows, no post-processing, the light sound set. Picked by hand only.
  battery: { ...BASE, q: 0.75, lite: true, precip: 800, mipBias: 1, nearestMip: true, clouds: false, ragdolls: 1, casings: 6, drops: 2, props: { hq: false, near: 0, max: 30 }, fpsCap: 30, pixel: { fixed: 0.6, dprCap: 1.5 }, targetMs: 33.3 },
};
// what Auto may add to Xbox Optimized, one step at a time, while measured frames hold (see autoTick): first more pixels
// (up to 1440p worth), then ambient occlusion. Each is dropped the moment frames are missed.
export const XBOX_BOOSTS = [{ maxPx: 2560 * 1440 }, { ssao: true }];
// PHONES (gfx.mobile: an iPhone, iPad or Android phone) on Medium or High: the same cheap realism, fitted to a 6-inch screen
// held a foot away. The live build drew High at 2x the CSS size (1688x780 on an 844x390 iPhone) and up to 2.5x, with no
// sharpening, so most of the frame went on pixels the eye cannot separate at that size, and the FXAA pass softened what
// they showed. Here: fewer pixels (1.75x, up to 2.25x with headroom, 23% fewer than live at the start) with contrast-
// adaptive sharpening in the composite that already runs (four neighbour taps), the sun shadow map the same size over a
// smaller square (8 m: sharper edges near you, same memory and fill), people beyond about 5 m on screen in their one-draw
// low level with only the two nearest allowed the full body (at 683 lines a mid or low body is as many pixels tall as the
// full one shows detail for), and the light gun mesh from 7 m. A player's own single settings still win (withOverrides).
// Nothing here was measured on a phone: the frame cost was counted in the software rig (phone-audit.md).
// Sharpening (phone3): 0.2 tripled the texel-level grit on camouflage, asphalt and brick (mean laplacian in rig crops 5 -> 14)
// while edges gained nothing (CAS already holds back at high contrast); now 0.12, and none on a lone speck (game.js SHARP_LO/HI).
// The world is bucketed in 128 m chunks (chunkTiles 8: a material is one draw for the whole of most maps, where desktop
// keeps 32 m chunks that frustum and visibility culling can drop) and a material's set dressing joins its surfaces
// (joinChunks). Rig, three maps at phone size: world draws less than half, scene triangles +15-30% (vertex work is cheap
// next to a draw call in a phone browser: an estimate, not measured on a phone). The picture is the same (phone3_NOTES.txt).
// the frame cap: draw this screen frame or keep the last picture up. At a 60 cap a 60 Hz screen's frames arrive 14-19 ms
// apart (timer jitter) and the old 2 ms slack skipped some of them: a dropped frame on a phone that was already at 60
export function capStep(acc, dt, cap) { const T = 1 / cap; acc += dt; if (acc + dt / 2 < T) return { acc, draw: false }; return { acc: Math.min(Math.max(-dt / 2, acc - T), T), draw: true }; }   // (drawn when now is nearer the cap's period than the next frame would be; at most half a frame of debt carried)
// Frame cap on a phone or tablet: none by default, as live (every frame the screen shows); Settings > Frame cap offers 60 and 30
// (less heat, longer matches before the phone slows itself) and 120. Saves that already hold a gCap keep it (same key and values).
export const PHONE_TUNE = {
  high: { pixel: { phone: true, start: 1.75, max: 2.25, min: 1 }, sharpen: 0.12, chunkTiles: 8, joinChunks: true, people: { near: 0, far: 2, at: 7, full: 2 }, gunFar: 7, shadows: { cascades: [{ r: 8, size: 2048 }], pcf: 4 }, props: { hq: false, near: 0, max: 50 } },
  medium: { pixel: { phone: true, start: 1.4, max: 2, min: 0.8 }, sharpen: 0.12, chunkTiles: 8, joinChunks: true, people: { near: 1, far: 2, at: 6, full: 2 }, gunFar: 6 },
  low: { chunkTiles: 8, joinChunks: true }, potato: { chunkTiles: 8, joinChunks: true },   // (the light tiers keep their own pixels and looks: only the world's chunks, as above)
};
// ---- single settings a player can change on top of whichever profile is in use (Settings > Graphics details) ---------
// Each is saved with the game's other settings under its key. The first value of a list means "as the profile says".
// What comes out of storage is someone's text: every value is put back on its list or inside its range before use.
//  gShadows  player shadow map: off, or its size         gTex    world texture size
//  gPost     the composite pass (bloom, colour grade)    gAO     ambient occlusion        gRefl  reflection ray steps
//  gAA       0 off, 1 FXAA, 2 / 4 MSAA samples           gScale  render scale as a share of the screen's own pixels (0 = adaptive)
//  gDraw     metres placed props are drawn to            gCap    frames drawn a second at most (0 = no cap)
//  fxDensity how much of the particles, cases and debris is made (0.25-1.5)     decalLife  seconds holes and stains stay
export const GFX_LISTS = { gShadows: [-1, 0, 1024, 2048, 4096], gTex: [-1, 512, 1024], gPost: [-1, 0, 1], gAO: [-1, 0, 1], gRefl: [-1, 0, 16, 32], gAA: [-1, 0, 1, 2, 4], gScale: [0, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5], gDraw: [-1, 25, 40, 60, 90, 150], gCap: [-1, 0, 30, 60, 120] };
export const GFX_RANGES = { fxDensity: [0.25, 1.5, 1], decalLife: [5, 120, 30] };
export const GFX_DEFAULTS = Object.fromEntries([...Object.entries(GFX_LISTS).map(([k, l]) => [k, l[0]]), ...Object.entries(GFX_RANGES).map(([k, r]) => [k, r[2]])]);
// the rows Settings shows for them: [key, label, [[value, name], ...]] for a list, [key, label, step] for a range
const AS = 'As the profile';
export const GFX_UI = [
  ['gShadows', 'Player shadows', [[-1, AS], [0, 'Off'], [1024, '1024 (hard edge)'], [2048, '2048 (soft)'], [4096, '4096 (softest, heavy)']]],
  ['gTex', 'Texture size', [[-1, AS], [512, '512 (less memory)'], [1024, '1024']]],
  ['gPost', 'Post effects (bloom, colour grade)', [[-1, AS], [0, 'Off (also ambient occlusion, reflections and FXAA)'], [1, 'On']]],
  ['gAO', 'Ambient occlusion', [[-1, AS], [0, 'Off'], [1, 'On']]],
  ['gRefl', 'Reflections (wet and polished floors)', [[-1, AS], [0, 'Off'], [16, 'On'], [32, 'On, finer']]],
  ['gAA', 'Anti-aliasing', [[-1, AS], [0, 'Off'], [1, 'FXAA'], [2, 'MSAA 2x'], [4, 'MSAA 4x']]],
  ['gScale', 'Render scale', [[0, 'Adaptive (drops before the frame rate does)'], [0.5, '50% of the screen'], [0.6, '60%'], [0.7, '70%'], [0.8, '80%'], [0.9, '90%'], [1, '100%'], [1.25, '125%'], [1.5, '150%']]],
  ['fxDensity', 'Effects density (particles, cases, debris)', 0.05],
  ['decalLife', 'Decals stay (seconds)', 5],
  ['gDraw', 'Prop draw distance', [[-1, AS], [25, '25 m'], [40, '40 m'], [60, '60 m'], [90, '90 m'], [150, '150 m']]],
  ['gCap', 'Frame cap', [[-1, AS], [0, 'None'], [30, '30 fps'], [60, '60 fps'], [120, '120 fps']]],
];
const numOf = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? +v : NaN);
export function cleanGfx(S) {
  const o = {}, src = S || {};
  for (const k in GFX_LISTS) { const v = numOf(src[k]); o[k] = GFX_LISTS[k].includes(v) ? v : GFX_LISTS[k][0]; }
  for (const k in GFX_RANGES) { const [a, b, d] = GFX_RANGES[k], v = numOf(src[k]); o[k] = Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
  return o;
}
export const isCustomGfx = (S) => { const o = cleanGfx(S); return Object.keys(GFX_DEFAULTS).some((k) => o[k] !== GFX_DEFAULTS[k]); };
// the profile with the player's own choices laid over it (o: cleanGfx's result)
export function withOverrides(base, o) {
  const p = { ...base, props: { ...base.props } };
  if (o.gTex > 0) { p.texSize = o.gTex; p.nmSize = Math.min(base.nmSize, o.gTex); }
  if (o.gShadows === 0) p.shadows = null; else if (o.gShadows > 0) p.shadows = { cascades: [{ r: base.shadows ? base.shadows.cascades[0].r : 10, size: o.gShadows }], pcf: o.gShadows >= 4096 ? 9 : o.gShadows >= 2048 ? 4 : 1 };
  if (o.gAO >= 0) p.ssao = !!o.gAO;
  if (o.gRefl >= 0) p.ssr = o.gRefl;
  if (o.gAA >= 0) { p.fxaa = o.gAA === 1; p.msaa = o.gAA > 1 ? o.gAA : 0; }
  if (o.gPost === 0) { p.post = false; p.bloom = 0; p.grade = false; p.ssao = false; p.ssr = 0; p.fxaa = false; }   // no composite pass: nothing that lives in it
  else if (!p.post && (o.gPost === 1 || p.ssao || p.ssr || p.fxaa)) { p.post = true; p.bloom = 1; p.grade = true; }   // AO, reflections or FXAA asked for on a profile without the pass: it comes with them
  if (o.gScale > 0) p.pixel = { fixed: o.gScale };
  if (o.gDraw > 0) p.props.max = o.gDraw;
  if (o.gCap >= 0) p.fpsCap = o.gCap;
  p.fx = o.fxDensity; p.decalLife = o.decalLife;
  if (o.fxDensity !== 1) { p.casings = Math.max(2, Math.round(base.casings * o.fxDensity)); p.drops = Math.max(1, Math.round(base.drops * o.fxDensity)); p.precip = Math.round(base.precip * o.fxDensity); }
  return p;
}
// after the graphics driver crashed: Auto restarts on a light tier; a quality the player fixed themselves stays fixed, one step lower
export const afterCrash = (quality, tier) => { const q = +quality || 0; if (!q) return { quality: 0, autoq: tier === 'high' || tier === 'ultra' || tier === 'xbox' ? 0.75 : 0.5 };
  if (Math.abs(q - EXTRA.xbox) < 0.01) return { quality: 1, autoq: null }; if (Math.abs(q - EXTRA.battery) < 0.01) return { quality: 0.5, autoq: null };   // the two side profiles: Medium under Xbox Optimized, the lightest under Battery Saver
  const i = QSTEPS.reduce((b, s, k) => (Math.abs(s - q) < Math.abs(QSTEPS[b] - q) ? k : b), 0); return { quality: QSTEPS[Math.max(0, i - 1)], autoq: null }; };
export const tierOf = (q) => { for (const k in EXTRA) if (Math.abs(EXTRA[k] - q) < 0.01) return k; let best = 0; QSTEPS.forEach((s, i) => { if (Math.abs(s - q) < Math.abs(QSTEPS[best] - q)) best = i; }); return TIERS[best]; };

// desktop / mini-PC integrated graphics (shared memory): AMD APUs (Vega 3/6/8, "AMD Radeon(TM) Graphics"), Intel UHD/Iris/HD
// ANDROID: the GPU name the browser reports (WEBGL_debug_renderer_info; Chrome may wrap it in "ANGLE (Qualcomm, Adreno (TM) 740, ...)").
// 'high': flagship GPUs of 2022 on (Snapdragon 8 Gen 1+ Adreno 730-750 and 8xx, Mali-G715/G720/G925 and every Immortalis, Samsung
// Xclipse 920+), about an A15-A16 iPhone's class by published benchmarks (not measured here); 'medium': the year or two before
// (Adreno 640-725, Mali-G77/G78/G710 and G610-G615). Anything else, or no name, stays on Performance at 0.75x as live.
export function androidGpuTier(r) {
  const s = String(r || '');
  if (/Adreno[^0-9]{0,12}(7[3-9]\d|[89]\d\d)\b|Immortalis|Mali-G(715|72\d|92\d)\b|Xclipse 9[2-9]\d/i.test(s)) return 'high';
  if (/Adreno[^0-9]{0,12}(6[4-9]\d|7[0-2]\d)\b|Mali-G(7[78]|710|61\d)\b/i.test(s)) return 'medium';
  return null;
}
export const isIntegrated = (r) => /Radeon\(TM\) (Vega \d+ )?Graphics|Radeon Vega \d|Vega \d+ Graphics|AMD Radeon Graphics|Intel.*(UHD|Iris|HD) Graphics/i.test(String(r || ''));
// iOS / iPadOS major version (0 = not Apple touch). iPads ask for the desktop site (Macintosh + touch); Safari 26
// freezes the OS number in the UA at 18, so the larger of the OS and Safari version numbers is taken.
export const iosVersion = (nav) => { const ua = String((nav && nav.userAgent) || '');
  if (!(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1))) return 0;
  const os = +((ua.match(/OS (\d+)_/) || [])[1] || 0), sv = +((ua.match(/Version\/(\d+)/) || [])[1] || 0); return Math.max(os, sv) || 15; };
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

export class GraphicsSettingsManager {
  // setting: the saved quality number (0 = Auto). Auto starts from what this device managed before, or a guess from
  // its cores / memory / platform, and later steps down (or remembers headroom) from measured frame times.
  constructor(setting = 0, env = {}) {
    this.auto = !setting;
    const nav = env.navigator || (typeof navigator !== 'undefined' ? navigator : {});
    this.xbox = /Xbox/i.test(nav.userAgent || '');   // Edge on Xbox (Series X or S: the UA does not say which reliably): its own profile and Auto ladder
    this.iosVer = iosVersion(nav); this.ios = this.iosVer > 0; this.iphone = /iPhone|iPod/.test(nav.userAgent || ''); this.phone = /Mobi|Android/i.test(nav.userAgent || ''); this.mobile = this.ios || this.phone; this.android = /Android/i.test(nav.userAgent || '') && !this.xbox; this.hq = true;
    this.ov = cleanGfx(env.overrides); this.custom = isCustomGfx(this.ov);   // the player's single settings (game.js passes its saved settings)
    this.trim = false;   // textures cut for memory (overBudget / trimTextures), for this visit only
    this.boost = 0; this.scaleCeil = Infinity; this.wantScale = null; this.climb = { bad: 0, good: 0, lock: 0, back: 60, since: -1e9, ceilUntil: 0 };
    let q = setting;
    if (this.auto) {
      const saved = +(store.get('cs:autoq') || 0), weak = (nav.hardwareConcurrency || 4) <= 4 || (nav.deviceMemory || 8) <= 4 || /Mobi|Android|iPhone|iPad|CrOS|PlayStation|Nintendo|SMART-TV|SmartTV|Tizen|Web0S|webOS|CrKey|AFT[A-Z]/i.test(nav.userAgent || '');   // phones, Chromebooks, TV browsers and handheld consoles start on Low
      // a remembered top tier counts where Auto is allowed to reach it by itself: recent iPhones (rememberHeadroom below).
      // It used to be thrown away for everyone, and an iPhone that had just earned the step up was sent down to
      // Performance for its next match instead, because a phone falls back to the 'weak' guess.
      q = QSTEPS.includes(saved) && (saved < 2 || this.iosVer >= 17) ? saved : weak ? 0.75 : 1;
      // Edge on Xbox starts on Xbox Optimized: once whatever an earlier version left behind (that one started the
      // console on Ultra, which is the likely reason it ran badly, and may have ended on Performance), after that
      // from what the console held. The extras it earned before (XBOX_BOOSTS) come back with it and are re-checked.
      if (this.xbox) {
        const t = tierOf(saved), keep = store.get('cs:xb1') === '1' && saved > 0 && XBOX_LADDER.includes(t);
        q = keep ? codeOf(t) : EXTRA.xbox; if (!keep) { store.set('cs:xb1', '1'); store.set('cs:autoq', String(q)); }
        this.boost = Math.max(0, Math.min(XBOX_BOOSTS.length, Math.round(+(store.get('cs:xbb') || 0)) || 0));
      }
      // iPhone / iPad: Apple's phone GPUs are strong (A12 and later run iOS 17+), so they start on High with the real
      // models, once (a phone that saved Performance before this gets High once too); Auto still steps down from there.
      // iOS 15-16 (A9-A11) start on Medium. A tab the phone killed while loading or in the first seconds of play
      // (iOS kills it for memory without a context-lost event) comes back one tier lower: see bootMark().
      const iv = this.iosVer;
      // iPads (some A10 models run iPadOS 17-18) start on Medium and climb to High on measured headroom
      if (iv && store.get('cs:ios1') !== '1') { store.set('cs:ios1', '1'); q = iv >= 17 && this.iphone ? QSTEPS[3] : iv >= 15 ? QSTEPS[2] : QSTEPS[1]; store.set('cs:autoq', String(q)); }
      // a tab killed twice in a row while loading or in the first 20 s of play (the flag is cleared when the page is
      // left or hidden normally, so only a kill in the foreground counts): one tier down
      const died = store.get('cs:boot');
      if (died && (iv || /Mobi|Android/i.test(nav.userAgent || ''))) {
        const k = +(store.get('cs:bootk') || 0) + 1;
        if (k >= 2) { const i = Math.max(0, TIERS.indexOf(tierOf(+died)) - 1); q = Math.min(q, QSTEPS[i]); store.set('cs:autoq', String(q)); store.set('cs:bootk', '0'); } else store.set('cs:bootk', String(k));
      }
      store.set('cs:boot', '');
    }
    this.floatRT = true; this.maxAniso = 16; this.listeners = [];
    this.set(q, true);
  }
  set(q, silent = false) {
    this.tier = tierOf(q); this.code = codeOf(this.tier); this.resolve();
    if (!silent) this.listeners.forEach((f) => f(this));
    return this;
  }
  // the profile in use: the tier's own, plus what Auto earned on the console, with the player's single settings on top
  resolve() {
    let p = PROFILES[this.tier];
    if (this.tier === 'xbox' && this.boost > 0) { p = { ...p, pixel: { ...p.pixel } }; for (let i = 0; i < this.boost; i++) { const s = XBOX_BOOSTS[i]; if (s.maxPx) p.pixel.maxPx = s.maxPx; if (s.ssao) p.ssao = true; } }
    if (this.mobile && !this.xbox && PHONE_TUNE[this.tier]) p = { ...p, ...PHONE_TUNE[this.tier] };   // a phone's fit of Medium / High (above)
    if (this.trim) p = { ...p, texSize: 512, nmSize: 512 };
    p = withOverrides(p, this.ov);
    this.p = p; this.q = p.q; LIGHT.mipBias.value = p.mipBias; return p;
  }
  get name() { return (this.custom ? 'Custom on ' : '') + PROFILE_NAMES[this.tier] + (this.tier === 'ultra' && this.mobile ? ' (mobile)' : '') + (this.tier === 'xbox' && this.boost ? ' +' + this.boost : '') + (this.auto ? (this.igpu ? ' (Auto, integrated graphics)' : ' (Auto)') : ''); }
  onChange(f) { this.listeners.push(f); }
  // read once the renderer exists: what this GPU can actually do
  probe(renderer) {
    const caps = renderer.capabilities;
    this.floatRT = caps.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
    this.maxAniso = caps.getMaxAnisotropy();
    this.maxSamples = caps.isWebGL2 ? caps.maxSamples || 4 : 0;
    // integrated graphics on a desktop or mini PC (AMD Vega / "Radeon Graphics" APUs, Intel UHD / Iris): High is built
    // for exactly these, so Auto starts there (once; after that it remembers what the device really managed)
    try {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    } catch (e) { this.gpu = ''; }
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    this.igpu = isIntegrated(this.gpu) && !this.xbox && !/Mobi|Android|iPhone|iPad/i.test(nav.userAgent || '');   // (the console's AMD chip must not be sent to High as a mini PC's would)
    // an Android phone with a strong GPU starts on the phone fit of High or Medium with the real models and people, once (Auto
    // steps it down from there on measured frames, and remembers); a weak or unnamed one stays on Performance at 0.75x
    this.agpu = this.android ? androidGpuTier(this.gpu) : null;   // (this.android: from the user agent the constructor was given)
    if (this.auto && this.agpu && store.get('cs:and1') !== '1') { store.set('cs:and1', '1'); const q = QSTEPS[this.agpu === 'high' ? 3 : 2]; store.set('cs:autoq', String(q)); if (this.tier !== tierOf(q)) this.set(q, true); }
    if (this.auto && this.igpu && store.get('cs:igpu') !== '1') { store.set('cs:igpu', '1'); store.set('cs:autoq', String(QSTEPS[3])); if (this.tier !== 'high') this.set(QSTEPS[3], true); }
    return this;
  }
  get postOn() { return this.p.post && this.floatRT; }
  get msaa() { return Math.min(this.p.msaa, this.maxSamples ?? 4); }
  get aniso() { return Math.min(this.xbox && this.tier === 'ultra' ? 8 : this.p.aniso, this.maxAniso || 1); }
  // Auto steps effects down (a tier) when the frame stays over this budget at the lowest render scale
  get stepBudget() { return this.xbox ? 1 / 55 : this.mobile && this.tier === 'ultra' ? 1 / 50 : 1 / 40; }   // a phone on Ultra steps down under ~50 fps
  get shadowsOn() { return !!this.p.shadows; }
  // the frame-time governor's render-scale band for this screen (w, h: the page's size in CSS pixels)
  pixelBand(dpr = 1, w = (typeof innerWidth !== 'undefined' && innerWidth) || 1920, h = (typeof innerHeight !== 'undefined' && innerHeight) || 1080) {
    const b = this.p.pixel, ultra = this.tier === 'ultra', cap = (o) => { const max = Math.max(o.min, Math.min(o.max, this.scaleCeil)); return { ...o, max, start: Math.min(o.start, max) }; };
    if (b.fixed) { const s = Math.max(0.25, Math.min(b.fixed * Math.min(dpr, b.dprCap || 1e9), Math.sqrt(8847360 / Math.max(1, w * h)))); return { start: s, max: s, min: s, targetMs: this.p.targetMs }; }   // never more than a 4K picture's worth of pixels
    if (b.px) {   // a number of pixels, not a multiple of what the screen reports: a console's browser may call the same 4K TV 1920 or 3840 wide
      const area = Math.max(1, w * h), s = (px) => Math.min(dpr, Math.sqrt(px / area)), start = s(b.px);
      return cap({ start, max: Math.max(start, s(b.maxPx || b.px)), min: Math.min(start, s(b.minPx || b.px)), targetMs: this.p.targetMs });
    }
    if (ultra && this.xbox) {   // Ultra picked by hand on the console: start near 1440p, let the scaler move between 0.6 and 1.0 of the canvas
      const full = dpr, s1440 = Math.min(full, 2560 / w);
      return { start: s1440, max: full, min: 0.6 * full, targetMs: 16.7 };
    }
    if (b.phone) return cap({ start: Math.min(dpr, b.start), max: Math.min(dpr, b.max), min: Math.min(dpr, b.min), targetMs: this.p.targetMs });   // a phone on Medium / High (PHONE_TUNE): multiples of the CSS size, never past the screen's own pixels
    if (this.mobile && ultra) return { start: Math.min(dpr, 2), max: Math.min(dpr, 2.5), min: 1, targetMs: 16.7 };   // Mobile Ultra: sharp first, the governor pulls down
    if (this.mobile && (this.tier === 'high' || this.tier === 'medium')) {   // a 3x Retina phone at 1 CSS px is ~850x390 (blurry): High starts at 2x, up to 2.5x with headroom, the governor pulls down
      const hi = this.tier === 'high';
      return { start: Math.min(dpr, hi ? 2 : 1.5), max: Math.min(dpr, hi ? 2.5 : 2), min: hi ? 1 : 0.8, targetMs: this.p.targetMs };
    }
    return ultra ? { start: Math.min(1.5, dpr * b.start), max: Math.min(2, dpr * b.max), min: b.min, targetMs: this.p.targetMs }
      : { start: Math.min(dpr, 1) * b.start, max: Math.min(1.5, dpr * b.max), min: this.auto && this.tier !== 'potato' ? Math.max(b.min, 0.55) : b.min, targetMs: this.p.targetMs };
  }
  // everything buildWorld needs to compile a map for this tier
  worldOpts() {
    const p = this.p;
    return { chunkTiles: p.chunkTiles, joinChunks: !!p.joinChunks, quality: p.q, texSize: p.texSize, nmSize: p.nmSize, normalMaps: p.normalMaps, detail: p.detail, macro: p.macro, dress: p.dress, realProps: p.dress, nearestMip: p.nearestMip,
      aniso: this.aniso, bakeK: p.bakeK, probes: p.probes, dynShadows: p.shadows ? p.shadows.cascades.length : 0, pcf: p.shadows ? p.shadows.pcf : 0, bodyRim: this.bodyRim };
  }
  // phone7: how strongly a body's outline catches the light round it (world.js litPatch, ambK.w). Set so a soldier stands out from what is behind him about
  // equally on every tier (measured, rig, club / night barracks / stadium shade at 7 m): the composite's grade lifts blacks and flattens the picture, so
  // the tiers that draw it take more than the plain ones (Potato, Performance, Battery Saver), whose darker bodies already stood out more
  get bodyRim() { return this.postOn ? RIM.post : RIM.plain; }
  // the HDR target's options (MSAA samples, depth texture for SSAO)
  targetOpts(w, h, depth) {
    const o = { type: THREE.HalfFloatType, samples: this.msaa };
    if (depth && (this.p.ssao || this.p.ssr)) { o.depthTexture = new THREE.DepthTexture(w, h); o.depthTexture.type = THREE.UnsignedIntType; }
    return o;
  }
  // composite shader defines for this tier
  postDefines() {
    const p = this.p, d = {};
    if (this.tier === 'ultra' && this.hq) d.ULTRA_HQ = '';
    if (p.bloom) d.BLOOM = ''; if (p.grade) d.GRADE = ''; if (p.ssao) d.SSAO = ''; if (p.ssr) { d.SSR = ''; d.SSR_STEPS = String(this.mobile ? Math.min(24, p.ssr) : p.ssr); } if (p.fxaa) d.FXAA = ''; if (p.sharpen && !d.ULTRA_HQ) { d.SHARPEN = ''; d.SHARP_K = p.sharpen.toFixed(3); d.SHARP_LO = (p.sharpLo ?? 1).toFixed(2); d.SHARP_HI = (p.sharpHi ?? 2.5).toFixed(2); }
    return d;
  }
  // the rungs Auto walks on this device: the five tiers, or the console's own (Xbox Optimized on top)
  get ladder() { return this.xbox ? XBOX_LADDER : TIERS; }
  // Auto: one rung down (true if it changed). Never below Potato, never into Ultra by itself.
  stepDown() {
    const L = this.ladder; let i = L.indexOf(this.tier); if (i < 0) i = L.length - 1;   // a tier that is not a rung here (saved by hand-edited storage): join the ladder one below its top
    if (!this.auto || i <= 0) return false; this.set(codeOf(L[i - 1])); store.set('cs:autoq', String(this.code)); return true;
  }
  rememberHeadroom() {
    if (!this.auto) return;
    if (this.xbox) { const i = XBOX_LADDER.indexOf(this.tier); if (i >= 0 && i < XBOX_LADDER.length - 1) store.set('cs:autoq', String(codeOf(XBOX_LADDER[i + 1]))); return; }   // the console climbs back to its own profile, never past it
    const i = TIERS.indexOf(this.tier); if (i >= 0 && (i < 2 || ((this.igpu || this.iosVer >= 17) && i < 3) || (this.iosVer >= 17 && i === 3))) store.set('cs:autoq', String(QSTEPS[i + 1]));   // an Apple phone holding 60 fps on High at 2.5x tries Mobile Ultra next match
  }
  // phones: set while a map loads and for the first seconds of play; a tab killed in that window (memory) leaves it set
  bootMark(on, ok) { if (!this.auto) return; store.set('cs:boot', on ? String(this.code) : ''); if (ok) store.set('cs:bootk', '0'); }
  // headroom worth a step up next match: desktops well under their budget at full scale; Apple devices and the console
  // (60 Hz: the frame time cannot fall under the screen's) holding ~60 fps at the top of their band
  headroom(avg, scale, band) { return (avg < 1 / 75 && scale >= band.start - 0.01) || ((this.ios || this.xbox) && avg < 1 / 56 && scale >= band.max - 0.01); }
  // Ultra's per-pixel extras (wider SSAO, refined reflections, halation, sharpening) are the first thing Auto sheds,
  // before a whole tier: a console that can't hold them stays on Ultra without them
  shedExtras() { if (!this.auto || this.tier !== 'ultra' || !this.hq) return false; this.hq = false; return true; }
  // memory: is this estimate (memEstimate) over the profile's budget, and Auto's answer to it (smaller textures from the
  // next map on; not remembered, so a visit that fits keeps the full ones)
  overBudget(mem) { const b = this.p.budget; return !!(b && mem && (mem.texMB > b.texMB || mem.geoMB > b.geoMB)); }
  trimTextures() { if (!this.auto || this.trim) return false; this.trim = true; this.resolve(); return true; }
  setBoost(n) { this.boost = Math.max(0, Math.min(XBOX_BOOSTS.length, n | 0)); store.set('cs:xbb', String(this.boost)); this.resolve(); }
  // ---- Auto on the console, once a second of play (game.js autoCheck) ----
  // win: { avg: mean frame seconds, late: share of frames that missed their slot, scale: the render scale now, band:
  // pixelBand(), t: seconds since the map was built }. Returns what the game must do now, or null:
  //   'unboost'  an extra Auto added goes again          'drop'  the render scale falls to this.wantScale at once
  //   'step'     one profile down (the map is rebuilt)   'boost' the next extra is tried
  //   'band'     the render scale may try its old top again (the governor is rebuilt)
  // Down is fast (two bad seconds in a row: the governor alone takes 4 s a step), up is slow and on probation (20 clean
  // seconds at the top of the band; an extra that fails within 30 s waits twice as long each time, and after two
  // failures on this console it is not tried again by itself). With vsync a frame time cannot show how much room is
  // left, only that every frame arrived: so "headroom" here means exactly that, measured, and nothing more.
  autoTick(win) {
    if (!this.auto || !this.xbox || win.t < 10) return null;   // (loading stalls and first-use uploads are not the GPU's steady state)
    const c = this.climb, band = win.band, target = (band.targetMs || 16.7) / 1000, top = this.tier === 'xbox';
    if (c.ceilUntil && win.t >= c.ceilUntil) { c.ceilUntil = 0; this.scaleCeil = Infinity; this.wantScale = win.scale; return 'band'; }
    if (win.late >= 0.1 || win.avg > target * 1.2) {
      c.good = 0; if (++c.bad < 2) return null;
      if (top && this.boost > 0) {
        const failed = win.t - c.since < 30; c.bad = 0; this.setBoost(this.boost - 1); this.wantScale = Math.min(win.scale, this.pixelBand(win.dpr || 1, win.w, win.h).max);
        c.lock = win.t + (failed ? c.back : 60); if (failed) { c.back = Math.min(1800, c.back * 2); store.set('cs:xbf', String(+(store.get('cs:xbf') || 0) + 1)); }
        return 'unboost';
      }
      if (win.scale > band.min + 0.05) {   // pixels go first, and that level is not tried again for a while
        c.bad = 0; this.wantScale = Math.max(band.min, win.scale - 0.2); this.scaleCeil = Math.max(band.min, win.scale - 0.1); c.ceilUntil = win.t + c.back; c.back = Math.min(1800, c.back * 2); return 'drop';
      }
      if (c.bad >= 3 && this.stepDown()) { c.bad = 0; this.scaleCeil = Infinity; c.ceilUntil = 0; this.wantScale = null; return 'step'; }
      return null;
    }
    c.bad = 0;
    if (!top || this.boost >= XBOX_BOOSTS.length || win.t < c.lock || win.late >= 0.01 || win.avg > target * 1.06 || win.scale < band.max - 0.01 || this.scaleCeil < Infinity || +(store.get('cs:xbf') || 0) >= 2) { c.good = 0; return null; }
    if (++c.good < 20) return null;
    c.good = 0; c.since = win.t; this.setBoost(this.boost + 1); this.wantScale = win.scale; return 'boost';
  }
}

// ---- the render-scale governor for phones (game.js uses it in place of the engine's when gfx.mobile) ---------------
// The engine's governor reads every slow frame as too many pixels. On a phone that is often false: an iPhone in Low Power
// Mode (and Safari in some other states) hands the page 30 frames a second whatever it draws, so the old governor cut the
// resolution to its floor in ~30 s and Auto then stepped the profile down, rebuilt the map and saved the lower tier:
// High -> Medium -> Performance -> the lightest, a blurrier game for every later visit, with no frame gained (simulated
// in tests/kysgo/phone.test.mjs). This one checks that a step down paid: after four steps that did not shorten the
// frame (half the pixels: a GPU-bound frame under vsync's 16.7 / 33.3 ms slots shows a gain by then), or at its floor,
// while frames arrive evenly at ~33 ms, it calls the screen capped, goes back to the scale it had and holds it (capped: Auto does not step
// the profile down either); a lifted cap (frames back near the target) ends it. It also reacts in 2 s windows instead
// of 4 and moves in eighths, so a firefight costs resolution for seconds, not half a minute. A raise that does not hold
// is remembered as too much and tried again later, twice as late each time (as the engine's does).
// o: { start, max, min, targetMs } (pixelBand's numbers). Returns f(dt seconds) with f.capped and f.scale().
export function phoneGovernor(setScale, o = {}) {
  const min = o.min ?? 1, max = o.max ?? 2, target = o.targetMs || 17, WIN = 2, STEP = 0.125, UP = 0.1;
  let scale = Math.max(min, Math.min(max, o.start ?? max)), clock = 0, t = 0, sum = 0, n = 0, dev = 0, warm = 3, good = 0, upAt = -1e9, ceil = Infinity, ceilUntil = 0, backoff = 30, lastGood = scale;
  let probe = 0, noGain = 0, restore = scale, capAvg = 0, prevAvg = 0;
  const f = (dt) => {
    if (!(dt > 0) || dt > 0.5) return;   // (a hidden tab or a load stall is not a frame)
    const ms = dt * 1000; sum += ms; n++; dev += Math.abs(ms - (prevAvg || ms)); t += dt;
    if (warm > 0) { warm -= dt; if (warm <= 0) { t = 0; sum = 0; n = 0; dev = 0; } return; }   // the first seconds: shaders and uploads, not the steady state
    if (t < WIN) return;
    const avg = sum / n, even = dev / n < 2.5; clock += t; t = 0; sum = 0; n = 0; dev = 0; prevAvg = avg;
    if (probe) {   // the window after a step down: did it pay?
      if (avg < probe * 0.93) noGain = 0; else noGain++;
      probe = 0;
      if ((noGain >= 4 || (noGain && scale <= min + 1e-6)) && even && Math.abs(avg - 33.3) < 3) { f.capped = true; capAvg = avg; noGain = 0; scale = restore; good = 0; setScale(scale); return; }
    }
    if (f.capped) {
      if (avg < target * 1.1) { f.capped = false; good = 0; return; }   // the cap is gone (charger, Low Power off): the normal rules again
      if (avg > capAvg * 1.25 && scale > min) { scale = Math.max(min, scale - STEP); setScale(scale); }   // slower than the cap itself: real load on top of it
      return;
    }
    if (avg > target * 1.2 && scale > min) {
      if (clock - upAt <= WIN * 3) { ceil = scale; ceilUntil = clock + backoff; backoff = Math.min(300, backoff * 2); scale = Math.max(min, lastGood); upAt = -1e9; }   // the raise did not hold
      else { if (!noGain) restore = scale; probe = avg; scale = Math.max(min, scale - STEP); }
      good = 0; setScale(scale);
    } else if (avg < target * 1.08 && scale < max) {
      noGain = 0; const next = Math.min(max, scale + UP);
      if (++good >= 3 && (next < ceil - 1e-6 || clock >= ceilUntil)) { if (clock >= ceilUntil) ceil = Infinity; lastGood = scale; scale = next; good = 0; upAt = clock; setScale(scale); }
    } else { good = 0; if (avg <= target * 1.2) noGain = 0; }
  };
  f.capped = false; f.scale = () => scale; setScale(scale);
  return f;
}

// ---- dynamic sun shadows for players (Medium and up) ------------------------------------------------------------------
// Only objects on CASTER_LAYER are drawn into the shadow map (the player models), with one shared depth material, from
// an orthographic camera looking along the sun. Each cascade is a square around the camera's position (pushed toward
// where it's looking), snapped to whole shadow texels so the edges don't crawl when you move. The world shader
// samples it (with 1, 4 or 9 taps) only where the baked sun already reaches, so it costs a texture read per pixel and
// one depth-only draw of the nearby players per cascade.
export const CASTER_LAYER = 2;
export function markCaster(obj) { obj.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) o.layers.enable(CASTER_LAYER); }); return obj; }
export class DynamicShadows {
  constructor(cfg, opt = {}) {   // opt.lo: soldiers cast with their light mesh (the profile's shadowLo)
    this.cfg = cfg; this.cams = []; this.rts = [];
    this.depthMat = new THREE.MeshDepthMaterial(); this.depthMat.side = THREE.DoubleSide;
    this.v = new THREE.Vector3(); this.f = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.rx = new THREE.Vector3(); this.ry = new THREE.Vector3();
    cfg.cascades.forEach((c, i) => {
      const cam = new THREE.OrthographicCamera(-c.r, c.r, c.r, -c.r, 0.5, 160); cam.layers.set(CASTER_LAYER);
      const rt = new THREE.WebGLRenderTarget(c.size, c.size, { depthBuffer: true, depthTexture: new THREE.DepthTexture(c.size, c.size) });
      rt.depthTexture.type = THREE.UnsignedIntType; rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
      this.cams.push(cam); this.rts.push(rt);
      LIGHT['dsTex' + i].value = rt.depthTexture;
    });
    LIGHT.dsInfo.value.set(cfg.cascades.length, 1 / cfg.cascades[0].size, cfg.cascades[1] ? 1 / cfg.cascades[1].size : 0, cfg.pcf);
    // the same map read on the bodies, guns and props themselves (world.js litPatch): the lookup is pushed out along the
    // normal by two shadow texels and compared 1.5 cm early. Where a soldier casts with his light mesh but is drawn with
    // the full one the two surfaces differ by a centimetre or two, so both margins are wider there (fine creases don't
    // self-shadow on those tiers; arms, guns, heads and other players still do).
    const tx = (2 * cfg.cascades[0].r) / cfg.cascades[0].size;
    // how much sun a player's shadow leaves, on the ground and on bodies alike: a tenth where the map is filtered (a
    // building's baked shadow next to it leaves none: at a quarter a player's shadow read as a paler, separate thing),
    // a quarter with the single hard tap, whose texel steps would show more the darker it is
    LIGHT.dsDyn.value.set(tx * 2 + (opt.lo ? 0.012 : 0.003), (opt.lo ? 0.06 : 0.015) / (160 - 0.5), cfg.pcf > 1 ? 0.1 : 0.25, 0);
  }
  // sunDir: unit vector toward the sun; eye: the view camera
  update(renderer, scene, eye, sunDir) {
    eye.getWorldDirection(this.f); this.f.y = 0; if (this.f.lengthSq() < 1e-6) this.f.set(0, 0, -1); this.f.normalize();
    const prevT = renderer.getRenderTarget(), prevO = scene.overrideMaterial, prevB = scene.background, prevF = scene.fog;
    scene.overrideMaterial = this.depthMat; scene.background = null; scene.fog = null;
    this.cfg.cascades.forEach((c, i) => {
      const cam = this.cams[i], texel = (2 * c.r) / c.size;
      // centre: ahead of the eye by 40% of the cascade. The camera's orientation is fixed (looking down the sun) and its
      // position is snapped to whole texels across the light's view plane, so shadow edges never shimmer as you move.
      this.v.copy(eye.position).addScaledVector(this.f, c.r * 0.4);
      cam.position.set(0, 0, 0); cam.up.copy(this.up); cam.lookAt(-sunDir.x, -sunDir.y, -sunDir.z); cam.updateMatrixWorld(true);
      this.rx.setFromMatrixColumn(cam.matrixWorld, 0); this.ry.setFromMatrixColumn(cam.matrixWorld, 1);
      const lx = this.v.dot(this.rx), ly = this.v.dot(this.ry);
      cam.position.copy(this.v).addScaledVector(this.rx, Math.round(lx / texel) * texel - lx).addScaledVector(this.ry, Math.round(ly / texel) * texel - ly).addScaledVector(sunDir, 80);
      cam.updateMatrixWorld(true);
      renderer.setRenderTarget(this.rts[i]); renderer.clear(true, true, false); renderer.render(scene, cam);
      LIGHT['dsMat' + i].value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    });
    scene.overrideMaterial = prevO; scene.background = prevB; scene.fog = prevF; renderer.setRenderTarget(prevT);
  }
  dispose() { this.rts.forEach((r) => { r.depthTexture.dispose(); r.dispose(); }); this.depthMat.dispose(); LIGHT.dsInfo.value.x = 0; LIGHT.dsTex0.value = LIGHT.dsTex1.value = null; }
}

// ---- frame times: the last few hundred frames, for the performance box -------------------------------------------------
// push() per drawn frame (one array write); read() once a second sorts a copy and gives the mean, the slowest 1% of
// frames averaged ("1% worst": what the bad moments feel like, where the mean hides them), the single worst, and the
// share of frames slower than lateMs. No allocation per frame.
export class FrameStats {
  constructor(n = 600) { this.buf = new Float32Array(n); this.tmp = new Float32Array(n); this.i = 0; this.n = 0; this.out = { frames: 0, fps: 0, avg: 0, low1: 0, worst: 0, late: 0 }; }
  push(ms) { this.buf[this.i] = ms; this.i = (this.i + 1) % this.buf.length; if (this.n < this.buf.length) this.n++; }
  reset() { this.i = 0; this.n = 0; }
  read(lateMs = 25) {
    const n = this.n, o = this.out; o.frames = n; if (!n) { o.fps = o.avg = o.low1 = o.worst = o.late = 0; return o; }
    const t = this.tmp.subarray(0, n); t.set(this.buf.subarray(0, n)); t.sort();
    let sum = 0, late = 0; for (let i = 0; i < n; i++) { sum += t[i]; if (t[i] > lateMs) late++; }
    const k = Math.max(1, Math.round(n / 100)); let slow = 0; for (let i = n - k; i < n; i++) slow += t[i];
    o.avg = sum / n; o.fps = o.avg > 0 ? 1000 / o.avg : 0; o.low1 = slow / k; o.worst = t[n - 1]; o.late = late / n; return o;
  }
}

// ---- memory: an estimate from sizes, for the profile budgets and the performance box ----------------------------------
// No browser says what a tab's textures and meshes take on the GPU, so this adds up what their sizes imply: every
// distinct picture under the given roots (width x height x 4 bytes, a third more with mipmaps, more for float ones)
// and every distinct geometry's vertex and index arrays. Textures that share one picture source are one upload and are
// counted once; dup counts the same FILE loaded as two separate pictures (two uploads of one asset). It walks the
// scene, so call it after a map is built or every few seconds, never per frame.
const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'lightMap', 'envMap', 'bumpMap', 'specularMap', 'gradientMap', 'clearcoatNormalMap', 'sheenColorMap', 'transmissionMap', 'thicknessMap'];
export function memEstimate(...roots) {
  const srcs = new Set(), geos = new Set(), arrays = new Set(), files = new Map(); let texB = 0, geoB = 0, dup = 0, tris = 0;
  const addT = (t) => {
    if (!t || !t.isTexture) return; const key = t.source || t; if (srcs.has(key)) return; srcs.add(key);
    const im = t.image || {}, one = Array.isArray(im) ? im[0] || {} : im, w = one.width || one.videoWidth || 0, h = one.height || one.videoHeight || 0; if (!w || !h) return;
    let b = w * h * (t.type === THREE.FloatType ? 16 : t.type === THREE.HalfFloatType ? 8 : 4) * (Array.isArray(im) ? im.length : 1) * (one.depth > 1 ? one.depth : 1);
    if (t.generateMipmaps || (t.mipmaps && t.mipmaps.length > 1)) b *= 4 / 3; texB += b;
    const f = typeof one.src === 'string' && one.src && !one.src.startsWith('blob:') && !one.src.startsWith('data:') ? one.src.split('?')[0] : ''; if (f) { if (files.has(f)) dup++; else files.set(f, 1); }
  };
  const addA = (a) => { const arr = a && (a.data ? a.data.array : a.array); if (arr && !arrays.has(arr)) { arrays.add(arr); geoB += arr.byteLength || 0; } };
  for (const root of roots) {
    if (!root) continue; addT(root.environment); addT(root.background);
    root.traverse((o) => {
      const g = o.geometry; if (g && !geos.has(g)) { geos.add(g); for (const k in g.attributes) addA(g.attributes[k]); addA(g.index); tris += (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3; }
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) { for (const k of TEX_KEYS) if (m[k]) addT(m[k]); if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) addT(v); } }
      if (o.isSkinnedMesh && o.skeleton && o.skeleton.boneTexture) addT(o.skeleton.boneTexture);
    });
  }
  return { texMB: texB / 1048576, geoMB: geoB / 1048576, textures: srcs.size, geometries: geos.size, tris: Math.round(tris), dup };
}
// the picture buffers a profile allocates for a canvas of w x h device pixels (computed from their formats, not read
// from the GPU): the two HDR targets with their depth and MSAA copies, bloom, and the player shadow map
export function targetBytes(p, w, h, samples = p.msaa || 0) {
  let b = 0; const px = w * h;
  if (p.post) { const col = 8 * (1 + samples), depA = (p.ssao || p.ssr ? 4 : 0) + 4 * Math.max(1, samples), depB = 4 * Math.max(1, samples); b += px * (col * 2 + depA + depB); if (p.bloom) b += (px / 16) * 8; }
  else b += px * 8 * (samples > 0 ? samples : 0);   // straight to the screen: only the canvas's own MSAA copies count here
  if (p.shadows) for (const c of p.shadows.cascades) b += c.size * c.size * 4;
  return b;
}
