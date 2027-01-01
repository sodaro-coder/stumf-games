// The world: every map is a 1 m height grid (floors, platforms, ramps, walls, crates, cars) authored with a tiny
// builder. One grid gives everything the game needs, cheaply: merged meshes (one draw call per material), player
// collision (step up small ledges, slide along walls), bullet raycasts with wall penetration, line of sight for bots,
// and A* paths. That's what keeps it smooth on weak machines.
import * as THREE from '../sdk/three.module.min.js';
import { PHYS } from './data.js';
import { surface, weatherData, wearData } from './textures.js';
import { raiseBuildings, dressWorld, mergeGeos } from './dress.js';
import { doorHeads } from './interior.js';
import { PVS_TILE, mapHash } from './pvs.js';
import { bakeLight, bakeKey, bakeLamps } from './lightbake.js';

export const MATS = {  // surfaces (painted in textures.js): base colour (radar, particles), world size of one texture tile (m), wall-bang density
  sand: { c: [196, 168, 118], s: 3, d: 6 }, sandwall: { c: [214, 186, 136], s: 6, d: 4, trim: 1 },
  plaster: { c: [222, 206, 172], s: 3, d: 3, trim: 1 }, brick: { c: [150, 82, 62], s: 2, d: 5, trim: 1 },
  wood: { c: [138, 98, 58], s: 2, d: 1 }, crate: { c: [160, 118, 64], s: 1, d: 1 },
  metal: { c: [120, 128, 136], s: 2, d: 2.5 }, concrete: { c: [150, 150, 146], s: 4, d: 6, trim: 1 },
  asphalt: { c: [62, 64, 68], s: 4, d: 8 }, grass: { c: [92, 140, 70], s: 3, d: 6 },
  roof: { c: [120, 60, 50], s: 2, d: 3 }, carpet: { c: [120, 40, 46], s: 2, d: 6 }, tile: { c: [200, 200, 196], s: 1.2, d: 6 },
  cred: { c: [168, 54, 44], s: 2, d: 2.5 }, cblue: { c: [46, 92, 160], s: 2, d: 2.5 },
  cgreen: { c: [62, 128, 74], s: 2, d: 2.5 }, corange: { c: [210, 120, 40], s: 2, d: 2.5 },
  yellow: { c: [226, 190, 80], s: 3, d: 3, trim: 1 }, green: { c: [110, 168, 120], s: 3, d: 3, trim: 1 },
  fence: { c: [236, 232, 220], s: 2, d: 1 }, lava: { c: [240, 90, 20], s: 4, d: 9, glow: true },
  dirt: { c: [120, 92, 66], s: 3, d: 6 }, rock: { c: [110, 100, 92], s: 4, d: 8, trim: 1 }, bus: { c: [232, 180, 40], s: 3, d: 2 },
  water: { c: [38, 96, 128], s: 6, d: 9 }, potty: { c: [60, 110, 200], s: 1, d: 1 }, darkwood: { c: [86, 58, 40], s: 2, d: 1 },
  trim: { c: [222, 204, 166], s: 2, d: 6 }, sill: { c: [158, 140, 112], s: 2, d: 6 },
  snow: { c: [236, 240, 246], s: 3, d: 6 },   // story only (new materials go last: map hashes and PVS data key on these indices)
  neon: { c: [255, 70, 200], s: 1, d: 1, glow: true }, velvet: { c: [74, 22, 64], s: 2, d: 6 },   // the club
};
export const MAT_LIST = Object.keys(MATS);
// surfaces with no courses, boards or ribs to keep in line (poured, spread, grown): these are drawn from two shifted
// copies of their texture, traded for one another every few metres, so no crack or footprint ever comes round again
for (const k of ['sand', 'plaster', 'concrete', 'asphalt', 'grass', 'dirt', 'rock', 'snow', 'yellow', 'green', 'trim', 'sill']) MATS[k].st = 1;
// how each surface weathers (the shader's wx): [stains, rain streaks down walls, hairline cracks, darkens and pools when wet]
const WX_DEF = [0.6, 0.5, 0.3, 1], WX = { plaster: [1, 1, 0.8, 1], yellow: [1, 1, 0.8, 1], green: [1, 1, 0.8, 1], trim: [0.8, 0.8, 0.5, 1], sandwall: [0.9, 0.9, 0.6, 1], concrete: [1, 0.9, 1, 1], sill: [0.9, 0.8, 0.6, 1],
  brick: [0.7, 0.8, 0.2, 1], rock: [0.6, 0.6, 0.4, 1], roof: [0.6, 0.5, 0, 1], asphalt: [0.8, 0, 0.9, 1], tile: [0.5, 0.2, 0.3, 1], metal: [0.5, 1, 0, 1], cred: [0.4, 0.9, 0, 1], cblue: [0.4, 0.9, 0, 1], cgreen: [0.4, 0.9, 0, 1],
  corange: [0.4, 0.9, 0, 1], bus: [0.4, 0.8, 0, 1], potty: [0.4, 0.8, 0, 1], wood: [0.6, 0.4, 0, 1], darkwood: [0.5, 0.3, 0, 1], crate: [0.5, 0.3, 0, 1], fence: [0.6, 0.6, 0, 1], dirt: [0.3, 0, 0, 0.9], sand: [0.3, 0, 0, 0.8],
  grass: [0.3, 0, 0, 0.6], snow: [0, 0, 0, 0], carpet: [0.3, 0, 0, 0], velvet: [0.2, 0, 0, 0], water: [0, 0, 0, 0] };
// the sets in textures/ as WebP at 1024, 512 and 256 px: colour, and normal + roughness with cavity AO in alpha. sc_*:
// scanned surfaces (CC0, Poly Haven: models/CREDITS.txt; tools/env/scans.sh), whose colour file also carries the surface's
// height in alpha; 'ceiling': the game's own painted set (tools/env/paint.py). A map names them in B.photos; every
// older set is tx_<name>_<size>[n].jpg
export const SCANS = ['sc_concrete', 'sc_plaster', 'sc_brick', 'sc_asphalt', 'sc_metal', 'sc_planks', 'sc_parquet', 'sc_darkwood', 'sc_dirt', 'sc_snow', 'sc_grass', 'sc_rock', 'sc_roof', 'sc_stone', 'sc_terrazzo'];
export const SETS = new Set([...SCANS, 'ceiling']);
export const txFile = (set, size, n = false) => (SETS.has(set) ? `textures/${set}_${size}${n ? 'n' : ''}.webp` : `tx_${set}_${size}${n ? 'n' : ''}.jpg`);
const TX_BYTES = (px) => px * px * 4 * 4 / 3;   // RGBA8 with mipmaps (browsers keep JPEG / WebP uncompressed on the GPU)
// Which size every photo set of a map loads: sets = { name: { area m2, hero } }. Big surfaces take the tier's full size,
// middling ones half, scraps (a dresser's flower pot, 4 m2 of kerb) 256 px and no normal map; then, while the estimated
// GPU memory is over the budget, the halving that costs least is taken: the one freeing the most memory per square
// metre it blurs, a normal map counting half as much as a colour map. Returns { name: [colour px, normal px (0 = none)] }.
// Measured before this rule: Medium+ put ~40 full-size maps (130-240 MB estimated) on the GPU for every map, most of
// them covering a few square metres.
export function txPlan(sets, { texSize = 512, nmSize = 512, normalMaps = false, budget = 40, phone = false } = {}) {
  const cap = phone ? Math.min(512, texSize) : texSize, names = Object.keys(sets), total = names.reduce((a, k) => a + sets[k].area, 0) || 1, plan = {};
  for (const k of names) {
    const a = sets[k].area, sh = a / total, c = sh >= 0.06 || a >= 400 ? cap : sh >= 0.012 || a >= 60 ? Math.max(256, cap / 2) : 256;
    plan[k] = [c, normalMaps && (sh >= 0.003 || a >= 15) ? (sets[k].hero ? c : Math.min(c, Math.max(256, nmSize))) : 0];
  }
  const gpu = () => names.reduce((a, k) => a + TX_BYTES(plan[k][0]) + TX_BYTES(plan[k][1]), 0) / 1048576;
  for (let guard = 0; gpu() > budget && guard < 400; guard++) {
    let best = null, bestV = Infinity;
    for (const k of names) for (const n of [1, 0]) { const px = plan[k][n]; if (px <= 256) continue; const v = (sets[k].area + 1) * (n ? 0.5 : 1) / (px * px); if (v < bestV) { bestV = v; best = [k, n]; } }
    if (!best) break;
    plan[best[0]][best[1]] /= 2;
  }
  plan._gpuMB = gpu();
  return plan;
}
// the rest of a surface's recipe (the shader's wy and wc): [how its top edges wear and its face flakes, how far the ground's
// dirt climbs its foot, how readily dust, sand, snow and moss settle on it, oil and tyre marks]; then the colour that shows
// where it has worn through (the render under paint, rust under enamel, bleached wood, pale aggregate) and whether what
// runs down it is rust (1) or grime (0)
const WY_DEF = [0.5, 0.8, 1, 0], WC_DEF = [150, 146, 140, 0], WY = {}, WC = {};
for (const [keys, wy, wc] of [
  [['concrete'], [0.8, 1, 1, 0.6], [176, 172, 160, 0.15]], [['plaster', 'yellow', 'green', 'trim', 'sill', 'sandwall'], [1, 1, 1, 0], [150, 140, 125, 0]],
  [['brick'], [0.6, 1, 1, 0], [186, 150, 120, 0]], [['metal', 'cred', 'cblue', 'cgreen', 'corange', 'bus', 'potty'], [1, 0.7, 0.8, 0], [112, 62, 38, 1]],
  [['wood', 'darkwood', 'crate', 'fence'], [0.8, 0.9, 1, 0], [160, 150, 135, 0]], [['asphalt'], [0.3, 0.5, 1, 1], [110, 108, 104, 0]],
  [['dirt', 'sand', 'grass'], [0, 0, 0.6, 0.35], [150, 146, 140, 0]], [['tile'], [0.4, 0.8, 0.8, 0.15], [150, 146, 140, 0]], [['roof'], [0.5, 0, 1, 0], [150, 120, 100, 0]],
  [['rock'], [0.5, 0.8, 1, 0], [150, 146, 140, 0]], [['snow', 'carpet', 'velvet', 'water', 'lava', 'neon'], [0, 0, 0, 0], [150, 146, 140, 0]]]) for (const k of keys) { WY[k] = wy; WC[k] = wc; }
// how deep a surface's own relief is, in metres (mortar joints, the laps of roof tiles, gaps between boards, the ribs of
// sheet iron): on Ultra a scanned set's height slides its texture along the view ray by this much (one parallax step)
const RELIEF_M = { brick: 0.016, roof: 0.035, wood: 0.009, darkwood: 0.009, metal: 0.022, tile: 0.005 };
const MAT_ID = Object.fromEntries(MAT_LIST.map((k, i) => [k, i]));

// ---- the builder maps are written with ----------------------------------------------------------------------------
export class MapBuilder {
  constructor(w, d, wallH = 7, wallMat = 'sandwall', floorMat = 'sand') {
    this.w = w; this.d = d; this.wallH = wallH;
    this.h = new Float32Array(w * d).fill(wallH);
    this.mat = new Uint8Array(w * d).fill(MAT_ID[wallMat]);
    this.flag = new Uint8Array(w * d);  // 1 = lava, 2 = open (walkable area)
    this.rid = new Int16Array(w * d).fill(-1); this.ramps = [];  // which ramp a cell belongs to (drawn and walked as a smooth slope)
    this.floorMat = floorMat; this.wallMat = wallMat;
    this.spawns = { T: [], CT: [] }; this.sites = {}; this.zones = []; this.buy = {}; this.signs = []; this.props = []; this.duel = { T: [], CT: [] };
  }
  _rect(x0, z0, x1, z1, fn) {
    for (let z = Math.max(0, z0); z < Math.min(this.d, z1); z++) for (let x = Math.max(0, x0); x < Math.min(this.w, x1); x++) { this.rid[z * this.w + x] = -1; fn(z * this.w + x, x, z); }
  }
  open(x0, z0, x1, z1, h = 0, mat = this.floorMat) { this._rect(x0, z0, x1, z1, (i) => { this.h[i] = h; this.mat[i] = MAT_ID[mat]; this.flag[i] = 2; }); return this; }
  // stairs/ramp rising from h0 to h1 along +x ('x'), -x ('-x'), +z ('z') or -z ('-z')
  ramp(x0, z0, x1, z1, h0, h1, dir, mat = this.floorMat) {
    const n = dir.endsWith('x') ? x1 - x0 : z1 - z0, r = this.ramps.length;
    this.ramps.push({ x0, z0, x1, z1, h0, h1, dir, n });
    this._rect(x0, z0, x1, z1, (i, x, z) => {
      let k = dir.endsWith('x') ? x - x0 : z - z0; if (dir[0] === '-') k = n - 1 - k;
      this.h[i] = h0 + (h1 - h0) * (k + 1) / n; this.mat[i] = MAT_ID[mat]; this.flag[i] = 2; this.rid[i] = r;
    });
    return this;
  }
  block(x0, z0, x1, z1, h, mat = 'crate') { this._rect(x0, z0, x1, z1, (i) => { this.h[i] = h; this.mat[i] = MAT_ID[mat]; this.flag[i] = 0; }); return this; }
  // raise by h from the floor already there (crates on a raised site)
  stack(x0, z0, x1, z1, h, mat = 'crate') { this._rect(x0, z0, x1, z1, (i) => { this.h[i] += h; this.mat[i] = MAT_ID[mat]; this.flag[i] = 0; }); return this; }
  // cover drawn with real model files (glb.js placeModels): the same collision box as stack(), and when the game shows
  // models the box's own faces are skipped and real crates / barrels fill it. kind 'crates': cubes stacked to fill it;
  // 'barrels': upright drums in a grid
  crates(x0, z0, x1, z1, h, model = 'bigcrate') { return this._dressed('crates', model, 'crate', x0, z0, x1, z1, h); }
  barrels(x0, z0, x1, z1, h, model = 'barrel3') { return this._dressed('barrels', model, 'darkwood', x0, z0, x1, z1, h); }
  _dressed(kind, model, mat, x0, z0, x1, z1, h) {
    const base = this.h[Math.max(0, z0) * this.w + Math.max(0, x0)];
    this.stack(x0, z0, x1, z1, h, mat); (this.dressed || (this.dressed = [])).push({ kind, model, x0, z0, x1, z1, h, base }); return this;
  }
  solid(x0, z0, x1, z1, mat = this.wallMat, h = this.wallH) { this._rect(x0, z0, x1, z1, (i) => { this.h[i] = h; this.mat[i] = MAT_ID[mat]; this.flag[i] = 0; }); return this; }
  // deep water off the edge of a boat: deadly like lava (sharks)
  water(x0, z0, x1, z1, h = -0.8) { this._rect(x0, z0, x1, z1, (i) => { this.h[i] = h; this.mat[i] = MAT_ID.water; this.flag[i] = 3; }); return this; }
  lava(x0, z0, x1, z1, h = -0.3) { this._rect(x0, z0, x1, z1, (i) => { this.h[i] = h; this.mat[i] = MAT_ID.lava; this.flag[i] = 3; }); return this; }
  // a hollow building: walls of thickness 1 around the rect with the given gaps (doors open, windows a sill to jump over)
  house(x0, z0, x1, z1, h, mat, floor, gaps = [], fh = 0) {   // fh: floor height (a deckhouse on a boat); h and sills are absolute
    this.open(x0, z0, x1, z1, fh, floor);
    this.block(x0, z0, x1, z0 + 1, h, mat); this.block(x0, z1 - 1, x1, z1, h, mat); this.block(x0, z0, x0 + 1, z1, h, mat); this.block(x1 - 1, z0, x1, z1, h, mat);
    for (const [gx0, gz0, gx1, gz1, sill] of gaps) sill ? this.block(gx0, gz0, gx1, gz1, sill, mat) : this.open(gx0, gz0, gx1, gz1, fh, floor);
    this.roofs = this.roofs || []; this.roofs.push([x0, z0, x1, z1, h]);
    return this;
  }
  // a ceiling (tunnels, covered passages, porches): look only, but it shades what's under it in the baked light
  roof(x0, z0, x1, z1, h, mat = 'roof') { this.roofs = this.roofs || []; this.roofs.push([x0, z0, x1, z1, h, mat]); return this; }
  spawn(team, x, z, yaw = 0) { this.spawns[team].push([x, z, yaw]); return this; }
  duelSpawn(team, x, z, yaw = 0) { this.duel[team].push([x, z, yaw]); return this; }
  site(name, x0, z0, x1, z1) { this.sites[name] = [x0, z0, x1, z1]; return this; }
  zone(name, x0, z0, x1, z1) { this.zones.push([name, x0, z0, x1, z1]); return this; }
  buyzone(team, x0, z0, x1, z1) { this.buy[team] = [x0, z0, x1, z1]; return this; }
  // a sign with text painted on a board: x,z position, y height, rot = facing (radians), w,h size in m
  sign(x, z, y, rot, text, w = 3, h = 1, bg = '#2b2118', fg = '#f4e7c4') { this.signs.push({ x, z, y, rot, text, w, h, bg, fg }); return this; }
  mark(name, x, y, z, rot = 0) { this.marks = this.marks || {}; this.marks[name] = [x, y, z, rot]; return this; }   // a named spot for story cameras and effects
  prop(type, x, z, o = {}) { this.props.push({ type, x, z, ...o }); return this; }
}

// ---- lighting shared by the world and the players: the baked sun-shadow/AO texture, applied in the shader ----
export const LIGHT = { shTex: { value: null }, shInfo: { value: new THREE.Vector4(1, 1, 0, 0) }, macro: { value: null }, bake: { value: 0 } };
// tier controls (graphics.js): texture mip bias; the dynamic player-shadow cascades (depth maps, light matrices, and
// [cascades, texel 0, texel 1, filter taps]); the baked light-probe grid that lights players and props
const grey1 = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; };
Object.assign(LIGHT, { mipBias: { value: 0 }, dsTex0: { value: null }, dsTex1: { value: null }, dsMat0: { value: new THREE.Matrix4() }, dsMat1: { value: new THREE.Matrix4() },
  dsInfo: { value: new THREE.Vector4(0, 0, 0, 1) }, prTex: { value: grey1() }, prInfo: { value: new THREE.Vector4(0, 0, 0, 0) } });
// players, guns and props under the same light as the ground they stand on (litPatch): dsDyn = the player shadow map read on
// the bodies themselves [offset along the normal (m), depth bias, how much sun a shadow leaves, 0]; ambK = sky light for
// three-lit objects so it matches the surface shader's [hemisphere gain where a reflection map adds its own, that map's
// diffuse share, hemisphere gain without one, 0] (set per map in buildWorld)
Object.assign(LIGHT, { dsDyn: { value: new THREE.Vector4(0.02, 0.0002, 0.25, 0) }, ambK: { value: new THREE.Vector4(1, 1, 1, 0) } });
// the layer every surface shares (textures.js weatherData): large-scale variation, stains, cracks, puddle mask. 64 px is
// enough for the variation alone (Performance tiers); tiers that draw the weathering take 256 px with mipmaps
let macroT = null;
export const macroTex = (size = 64) => {
  if (macroT && macroT.image.width < size) { macroT.dispose(); macroT = null; }
  if (!macroT) { macroT = new THREE.DataTexture(weatherData(size), size, size, THREE.RGBAFormat, THREE.UnsignedByteType); macroT.wrapS = macroT.wrapT = THREE.RepeatWrapping; macroT.magFilter = THREE.LinearFilter; macroT.minFilter = THREE.LinearMipmapLinearFilter; macroT.generateMipmaps = true; macroT.needsUpdate = true; }
  return macroT;
};
// weathering and wetness for the map on screen: [how weathered 0..1.5, how wet 0..1, puddle level (lower = more water), 0]
LIGHT.wxG = { value: new THREE.Vector4(0.6, 0, 0.6, 0) };
// the wear layer (textures.js wearData; only the tiers that draw weathering make it), and what the map on screen lays
// on its surfaces: depC = what settles from the air [colour, roughness]; depG = [how much of it on faces that look up,
// moss at the damp foot of walls, 1 = only under open sky, 0]; dirtC = the ground's own dirt, carried up the foot of every wall
let wearT = null;
export const wearTex = () => { if (!wearT) { wearT = new THREE.DataTexture(wearData(256), 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType); wearT.wrapS = wearT.wrapT = THREE.RepeatWrapping; wearT.magFilter = THREE.LinearFilter; wearT.minFilter = THREE.LinearMipmapLinearFilter; wearT.generateMipmaps = true; wearT.needsUpdate = true; } return wearT; };
// lamps: the map's local lights baked onto its floor plan (lightbake.js bakeLamps) and [1 = this map has them, 0, 0, 0]
Object.assign(LIGHT, { lampTex: { value: null }, lampInfo: { value: new THREE.Vector4(0, 0, 0, 0) }, wear: { value: null }, depC: { value: new THREE.Vector4(0.5, 0.45, 0.38, 0.9) }, depG: { value: new THREE.Vector4(0.15, 0.1, 0, 0) }, dirtC: { value: new THREE.Color(0.2, 0.16, 0.12) } });
// the air over the map on screen: [how much the haze brightens towards the sun, how much it thins with height, the height
// it thins from, how much light a metre of air scatters]. Two things add up: the map's own fog between fogNear and fogFar
// (three's, as every other material draws it) and aerial perspective, which starts at the eye and never ends: a wall
// 60 m off is a little paler than one at 20 m on the clearest day, and that is most of what tells them apart. Both lie
// on the ground (rooftops stand clear), pool in ground lower than the map's base, lean cool away from the sun and warm
// towards it, and glow where you look into the sun. The same on players, guns and props (litPatch) as on walls, so
// nobody stands out against a hazed wall. kysSun: the sun's direction under whatever name the shader has it.
LIGHT.fogX = { value: new THREE.Vector4(0, 0, 0, 0) };
// phone7: tiers without the composite (Potato, Performance, Battery Saver: drawn straight to the screen, so three tone-maps in each material) put
// the composite's faint floor under the deepest shadows (game.js GRADE) on bodies too. Without it a soldier in shade stood near true black there
// and far blacker against the same wall than on every composite tier: two to three times easier to spot on a weak phone (rig, phone7_NOTES).
// shade1: mostly a gain on the darkest tones (x3 at black, x1.2 by L* 30) and only 0.4 of that floor: the whole floor added evenly left the bodies
// flat blue-grey cut-outs there (folds, pouches and straps gone); a gain keeps their shading
const BODY_FLOOR = `
#ifdef TONE_MAPPING
  // fair2: 0.1 of the composite's floor, not 0.4, and none in the club (AS_LIVE, lampInfo.y): the floor lifted dark cloth to the club's dark walls (soldiers
  // there 23-33% harder to see than live on weak phones) and greyed bodies on the stadium road; the gain keeps the folds (rig, fair2_NOTES)
  { vec3 e = max(gl_FragColor.rgb, 0.0), kl = mix(e / 12.92, pow((e + 0.055) / 1.055, vec3(2.4)), step(0.04045, e)); float kL = dot(kl, vec3(0.2126, 0.7152, 0.0722));
    kl = kl * (1.0 + 2.0 * exp(-kL / 0.004)) + pow(1.0 - kL, 8.0) * vec3(0.0048, 0.006, 0.0092) * 0.1 * (1.0 - lampInfo.y); gl_FragColor.rgb = sRGBTransferOETF(vec4(kl, 1.0)).rgb; }
#endif`;
THREE.ShaderChunk.kys_fog = `#ifdef USE_FOG
  {
    float fh = vWP.y - fogX.z, thin = 1.0 - fogX.y * smoothstep(1.5, 12.0, fh) + fogX.y * 0.6 * (1.0 - smoothstep(-3.0, 0.5, fh));
    float ff = clamp((1.0 - (1.0 - smoothstep(fogNear, fogFar, vFogDepth)) * exp(-fogX.w * vFogDepth)) * thin, 0.0, 1.0);
    float sunA = max(dot(normalize(vWP - cameraPosition), kysSun), 0.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(0.92, 0.97, 1.06), vec3(1.10, 1.03, 0.90), sunA * sunA) * (1.0 + fogX.x * pow(sunA, 5.0)), ff);
  }
#endif`;
// the composite's bloom (game.js): [how bright a pixel must be before it glows, 0], set per map in buildWorld: by day the
// sky, sun glints and lamps glow a little; at night, when everything is dimmer, lamps and lit windows glow properly
THREE.UniformsLib.kysPost = { bloom: { value: new THREE.Vector2(0.62, 0) } };
// ---- the world's surface shader: a lean custom one (texture, sky + sun light, baked shadow/AO, fog, tone mapping).
// Map surfaces cover most of the screen, so this is what decides the frame rate on weak machines: ~3 texture reads
// and a few multiplies per pixel, versus three's general lighting shader. Bump detail is added on High only.
Object.assign(LIGHT, { sunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() }, sunCol: { value: new THREE.Color(1, 1, 1) }, skyCol: { value: new THREE.Color(0.7, 0.75, 0.8) }, gndCol: { value: new THREE.Color(0.4, 0.35, 0.3) } });
const FAST_VS = `varying vec2 vUv; varying vec3 vWP; varying vec3 vWN;
#ifdef EDGE
attribute vec2 edge; varying vec2 vEdge;   // walls carry [4 - metres below their top edge, 4 - metres above their foot]; everything else 0
#endif
#ifdef VLAMP
attribute vec3 vlamp; varying vec3 vLampV;   // the Performance tiers: the map's lamp light averaged over each face, carried by its corners (no texture read)
#endif
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vWN = normalize(mat3(modelMatrix) * normal);
  #ifdef VLAMP
  vLampV = vlamp;
  #endif
  #ifdef EDGE
  vEdge = vec2(4.0) - edge;
  #endif
  vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FAST_FS = `varying vec2 vUv; varying vec3 vWP; varying vec3 vWN;
#ifdef RELIEF
uniform float relief;   // the relief's depth as a share of the texture's tile
#endif
uniform sampler2D map; uniform sampler2D shTex; uniform sampler2D macroTex; uniform vec4 shInfo; uniform float bakeOn;
uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 skyCol; uniform vec3 gndCol; uniform vec3 tint; uniform float mipBias;
uniform vec4 fogX;
#define kysSun sunDir
#ifdef WEATHER
uniform vec4 wx; uniform vec4 wxG;   // this material's [stains, rain streaks, cracks, takes water]; the map's (LIGHT.wxG)
uniform sampler2D wearTex; uniform vec4 wy; uniform vec4 wc; uniform vec4 depC; uniform vec4 depG; uniform vec3 dirtC; uniform float hOn;   // (WY, WC, LIGHT.depC...; hOn: the colour map's alpha is a height)
#endif
#ifdef EDGE
varying vec2 vEdge;
#endif
#ifdef LAMPS
uniform sampler2D lampTex;
#endif
#ifdef VLAMP
varying vec3 vLampV;
#endif
#ifdef DSHADOW
uniform sampler2D dsTex0; uniform sampler2D dsTex1; uniform mat4 dsMat0; uniform mat4 dsMat1; uniform vec4 dsInfo; uniform vec4 dsDyn;
// 1 = lit, 0 = in a player's shadow. Cascade 0 (sharp, near) first, cascade 1 (wider) beyond it; fades out at the edge
float dsTap(sampler2D t, vec2 uv, float z) { return step(z - 0.0015, texture2D(t, uv).r); }
float dsCascade(sampler2D t, mat4 m, float texel) {
  vec4 c = m * vec4(vWP, 1.0); vec3 q = c.xyz * 0.5 + 0.5;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0 || q.z >= 1.0) return -1.0;
  float s;
  if (dsInfo.w > 4.5) { s = 0.0; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += dsTap(t, q.xy + vec2(float(i), float(j)) * texel * 1.2, q.z); s /= 9.0; }
  else if (dsInfo.w > 1.5) { s = (dsTap(t, q.xy + vec2(-0.5, -0.5) * texel, q.z) + dsTap(t, q.xy + vec2(0.5, -0.5) * texel, q.z) + dsTap(t, q.xy + vec2(-0.5, 0.5) * texel, q.z) + dsTap(t, q.xy + vec2(0.5, 0.5) * texel, q.z)) * 0.25; }
  else s = dsTap(t, q.xy, q.z);
  vec2 e = min(q.xy, 1.0 - q.xy); return mix(1.0, s, smoothstep(0.0, 0.08, min(e.x, e.y)));
}
float dynShadow() {
  if (dsInfo.x < 0.5) return 1.0;
  float s = dsCascade(dsTex0, dsMat0, dsInfo.y);
  if (s < 0.0 && dsInfo.x > 1.5) s = dsCascade(dsTex1, dsMat1, dsInfo.z);
  return s < 0.0 ? 1.0 : s;
}
#endif
#ifdef BUMP
uniform sampler2D bumpMap;
#endif
#ifdef NMAP
uniform sampler2D nMap; uniform float nOn;
#endif
#ifdef DETAIL
uniform sampler2D dMap;
#endif
#include <common>
#include <fog_pars_fragment>
void main() {
  float mac = 0.5;
  #ifdef MACRO
  mac = texture2D(macroTex, vWP.xz * 0.037 + vec2(vWP.y * 0.029, vWP.y * 0.013)).r;
  #endif
  #ifdef STOCH
  // two copies of the texture, each shifted by its own whole-number index into the soft noise above: copy A holds the
  // even indices, copy B the odd ones, and the blend is a triangle wave between them, so a copy only ever jumps to its
  // next shift where its weight is zero (no seam, no wrong mip level at the jump, nothing needed beyond texture2D)
  float sl = mac * 7.0 + dot(vWP, vec3(0.011, 0.017, 0.013)), sA = 2.0 * floor(sl + 0.5), sB = 2.0 * floor(sl) + 1.0, sw = 1.0 - abs(fract(sl) * 2.0 - 1.0);
  // on floors each copy is also turned a quarter turn from the last (a scan's long cracks all ran one way: paving joints)
  float sT = step(0.5, abs(vWN.y)), qA = mod(sA * 0.5, 2.0) * sT, qB = mod((sB - 1.0) * 0.5, 2.0) * sT;   // A: 0 or half a turn; B: a quarter or three quarters
  vec2 uvA = (qA < 0.5 ? vUv : -vUv) + sin(vec2(3.0, 7.0) * sA), uvB = mix(vUv, qB < 0.5 ? vec2(-vUv.y, vUv.x) : vec2(vUv.y, -vUv.x), sT) + sin(vec2(3.0, 7.0) * sB);
  vec4 cA = texture2D(map, uvA, mipBias), cB = texture2D(map, uvB, mipBias);
  sw = smoothstep(0.3, 0.7, sw + dot(cB.rgb - cA.rgb, vec3(0.6)) * sw * (1.0 - sw));   // the lighter copy wins the middle of the blend: contrast survives it
  vec4 base = mix(cA, cB, sw);
  #else
  #ifdef RELIEF
  vec2 uvR = vUv;
  {   // the view ray in the surface's own axes (from screen derivatives, as the normal map below), then one step: low texels slide away from the eye
    vec3 Vr = cameraPosition - vWP; float rd = length(Vr); Vr /= max(rd, 1e-4); vec3 Ng = normalize(vWN); if (!gl_FrontFacing) Ng = -Ng;
    vec3 q1 = dFdx(vWP), q2 = dFdy(vWP); vec2 e1 = dFdx(vUv), e2 = dFdy(vUv);
    vec3 c2 = cross(q2, Ng), c1 = cross(Ng, q1), Tr = c2 * e1.x + c1 * e2.x, Br = c2 * e1.y + c1 * e2.y; float ir = max(dot(Tr, Tr), dot(Br, Br));
    if (ir > 1e-20 && rd < 22.0) { ir = inversesqrt(ir); float h0 = clamp((texture2D(map, vUv, mipBias).a - 0.251) * 1.335, 0.0, 1.0);
      uvR += vec2(dot(Vr, Tr), dot(Vr, Br)) * ir * (h0 - 1.0) * relief * (1.0 - smoothstep(9.0, 22.0, rd)); }
  }
  vec4 base = texture2D(map, uvR, mipBias);
  #else
  vec4 base = texture2D(map, vUv, mipBias);
  #endif
  #endif
  vec3 alb = base.rgb * tint;
  #ifdef MACRO
  alb *= 0.8 + 0.4 * mac;
  #endif
  float texAO = 1.0, hgt = 0.5;
  #ifdef WEATHER
  // Layers, all from the two shared mask textures read by world position (never in step with the surface's own tile):
  // walls along their length and height, floors from above. Over the base: stains and a warm/cool drift, what has run
  // down from the top edge, hairline cracks, worn edges and flakes, oil and tyre marks; further down, the ground's dirt
  // up the foot of walls, what has settled on top (dust, sand, snow), moss, and water.
  hgt = mix(0.5, clamp((base.a - 0.251) * 1.335, 0.0, 1.0), hOn);
  float flatK = step(0.5, abs(vWN.y)), upK = step(0.5, vWN.y), dTop = 4.0, foot = 4.0, wearK = 0.0, riseK = 0.0, oilK = 0.0;
  #ifdef EDGE
  dTop = vEdge.x; foot = vEdge.y;
  #endif
  vec2 wuv = mix(vec2(dot(vWP.xz, vec2(-vWN.z, vWN.x)), vWP.y), vWP.xz, flatK);
  vec4 wt = texture2D(macroTex, wuv * 0.083 + vec2(0.31, 0.57));
  vec4 wr = texture2D(wearTex, wuv * 0.19 + vec2(0.13, 0.71));
  {
    float stain = smoothstep(0.6, 0.92, wt.g + (0.5 - hgt) * 0.15) * wx.x * wxG.x;
    float streak = (1.0 - flatK) * smoothstep(0.5, 0.85, wr.g) * (0.3 * smoothstep(0.3, 0.6, mac) + 0.7 * exp(-dTop * 0.6)) * wx.y * wxG.x;   // heaviest under the edge the rain runs off
    float crack = texture2D(macroTex, wuv * 0.29).b * smoothstep(0.4, 0.62, wt.r) * wx.z * wxG.x;
    alb *= mix(vec3(0.95, 0.98, 1.03), vec3(1.05, 1.01, 0.95), wt.r);
    alb *= mix(vec3(1.0), vec3(0.70, 0.66, 0.58), min(1.0, stain * 0.75));
    alb *= mix(vec3(1.0), mix(vec3(0.60, 0.58, 0.54), vec3(0.80, 0.50, 0.32), wc.a), min(1.0, streak * 0.8));
    alb *= 1.0 - min(1.0, crack) * 0.5;
    float chip = smoothstep(0.66, 0.8, wr.r + (hgt - 0.5) * 0.3);   // raised texels go first
    wearK = (1.0 - flatK) * wy.x * min(1.0, wxG.x * 1.2) * max(1.0 - smoothstep(0.01, 0.05, dTop), chip * (1.0 - 0.85 * smoothstep(0.0, 0.7, dTop)));
    alb = mix(alb, wc.rgb * (0.8 + 0.4 * mac), wearK * 0.85);
    oilK = upK * wy.w * smoothstep(0.7, 0.9, wr.b * 0.7 + wt.g * 0.3);
    alb *= 1.0 - 0.5 * oilK - 0.35 * upK * wy.w * wr.a * smoothstep(0.3, 0.55, mac);
  }
  #endif
  vec3 N = normalize(vWN);
  if (!gl_FrontFacing) N = -N;
  #ifdef EDGE
  if (abs(vWN.y) < 0.5) N = normalize(N + vec3(0.0, 0.8, 0.0) * (1.0 - smoothstep(0.0, 0.03, vEdge.x)));   // a wall's top arris is not a knife edge: its last 3 cm turn up to the sky
  #endif
  vec3 Vd = cameraPosition - vWP; float dist = length(Vd); Vd /= max(dist, 1e-4);
  float rough = 0.85;
  #ifdef BUMP
  {
    vec3 dx = dFdx(vWP), dy = dFdy(vWP); vec2 du = dFdx(vUv), dv = dFdy(vUv);
    float h0 = texture2D(bumpMap, vUv).r, hx = texture2D(bumpMap, vUv + du).r - h0, hy = texture2D(bumpMap, vUv + dv).r - h0;
    vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
    if (abs(det) > 1e-9) { vec3 g = (hx * r1 + hy * r2) * 1.4 / det; vec3 n2 = N - g * sign(det) * 0.5; if (dot(n2, n2) > 1e-8) N = normalize(n2); }
  }
  #endif
  #ifdef NMAP
  {   // painted normal + roughness map; tangent frame from screen derivatives (no tangents needed on the merged geometry)
    #ifdef STOCH
    vec4 nA = texture2D(nMap, uvA, mipBias), nB = texture2D(nMap, uvB, mipBias);
    nA.rg -= 0.5; nB.rg -= 0.5; if (qA > 0.5) nA.rg = -nA.rg; if (sT > 0.5) nB.rg = qB < 0.5 ? vec2(nB.g, -nB.r) : vec2(-nB.g, nB.r);   // each copy's slope, turned back with it
    vec4 nm = mix(nA, nB, sw); nm.rg += 0.5;
    #else
    #ifdef RELIEF
    vec4 nm = texture2D(nMap, uvR, mipBias);
    #else
    vec4 nm = texture2D(nMap, vUv, mipBias);
    #endif
    #endif
    vec2 txy = (nm.rg * 2.0 - 1.0) * nOn;
    rough = mix(0.85, nm.b, nOn); texAO = mix(1.0, nm.a, nOn);   // (alpha: the set's own cavity shading; 1 in the older JPEG sets)
    #ifdef MACRO
    rough = clamp(rough * (0.82 + 0.36 * mac), 0.04, 1.0);   // worn smooth here, dusty there: the sheen changes over metres as the colour does
    #endif
    #ifdef DETAIL
    float df = 1.0 - smoothstep(3.0, 12.0, dist);   // close up: fine grit and pores on everything
    if (df > 0.0) txy += (texture2D(dMap, vUv * 7.0).rg * 2.0 - 1.0) * 0.55 * df * smoothstep(0.15, 0.6, nm.b);   // (a polished floor has no grit: on one it only made the reflections sparkle)
    #endif
    vec3 dp1 = dFdx(vWP), dp2 = dFdy(vWP); vec2 duv1 = dFdx(vUv), duv2 = dFdy(vUv);
    vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
    vec3 T = p2 * duv1.x + p1 * duv2.x, B = p2 * duv1.y + p1 * duv2.y;
    float im = max(dot(T, T), dot(B, B));
    if (im > 1e-20) { im = inversesqrt(im); vec3 n2 = T * im * txy.x + B * im * txy.y + N * sqrt(max(0.05, 1.0 - dot(txy, txy))); N = normalize(n2); }
  }
  #endif
  vec4 bk = texture2D(shTex, (vWP.xz + vWN.xz * 0.3) * shInfo.xy);
  float floorY = bk.b * 16.0 - 2.0;
  float shH = bk.r * 16.0 - 2.0, vis = smoothstep(shH - 0.05, shH + 0.16, vWP.y), ao = 1.0;
  if (vWN.y > 0.5) ao = bk.g * (0.55 + 0.45 * bk.g); else if (vWN.y > -0.5) {   // (floors: the crease along a wall and under a barrel goes properly dark)
    ao = mix(0.45, 1.0, smoothstep(0.0, 1.4, vWP.y - floorY));
    #ifdef WEATHER
    // the ground's dirt up the foot of the wall, higher in the joints and where the clumps mask says; a darker line where wall meets floor
    foot = min(foot, mix(4.0, max(vWP.y - floorY, 0.0), bakeOn));
    riseK = wy.y * (1.0 - smoothstep(0.0, 0.25 + wr.b * 0.9, foot + (hgt - 0.5) * 0.3)) * min(1.0, 0.4 + wxG.x);
    alb = mix(alb, dirtC * (0.75 + 0.5 * wt.r), riseK * 0.7);
    alb *= 1.0 - 0.25 * wy.y * (1.0 - smoothstep(0.0, 0.12, foot));
    #else
    #ifdef NMAP
    alb *= mix(0.62, 1.0, smoothstep(0.0, 0.5 + mac * 1.1, vWP.y - floorY) * bakeOn + (1.0 - bakeOn));   // dirt splashed up the foot of walls
    #endif
    #endif
  }
  #ifdef WEATHER
  rough = clamp(rough + riseK * 0.15 - oilK * 0.45 + wearK * 0.1, 0.05, 1.0);
  {   // what settles out of the air: on faces that look up, in the low texels first; drifted against the foot of walls, capping their tops
    float a = depG.x * wy.z * mix(1.0, mix(1.0, smoothstep(0.3, 0.42, bk.a), bakeOn), depG.z), lay = wr.b * 0.3 + (1.0 - hgt) * 0.3 + wt.g * 0.4;   // (depG.z: snow and blown sand need open sky above; dust does not)
    float cover = smoothstep(0.55, 0.9, N.y) * smoothstep(0.85 - a, 1.1 - a, lay) * min(1.0, 0.35 + a);   // (a thin dusting never hides what it lies on: it was a rash of pale spots)
    float drift = a * (0.05 + 0.32 * wr.b + 0.14 * wt.g);   // how high it lies against this stretch of wall
    cover = max(cover, (1.0 - flatK) * max(1.0 - smoothstep(drift - 0.03, drift + 0.05, foot + (hgt - 0.5) * 0.06), 1.0 - smoothstep(0.0, 0.08 * a + 1e-4, dTop - wr.r * 0.05 * a))) * step(0.001, a);
    alb = mix(alb, depC.rgb * (0.88 + 0.24 * mac), cover); rough = mix(rough, depC.a, cover); texAO = mix(texAO, 1.0, cover * 0.7);
    N = normalize(mix(N, gl_FrontFacing ? normalize(vWN) : -normalize(vWN), cover * 0.6));
    float moss = depG.y * wy.z * (1.0 - flatK) * (1.0 - smoothstep(0.1, 1.2, foot + wr.b)) * smoothstep(0.5, 0.75, wt.g * 0.5 + wr.b * 0.5 + (0.5 - hgt) * 0.4);
    alb = mix(alb, vec3(0.10, 0.14, 0.05) * (0.6 + 0.8 * wt.r), moss * 0.8);
  }
  #endif
  vis = mix(1.0, vis, bakeOn); ao = mix(1.0, ao, bakeOn) * texAO;
  #ifdef WEATHER
  if (wxG.y > 0.0) {   // rain: everything under open sky darkens and shines; water stands in the low spots of floors
    float wet = wxG.y * wx.w * mix(1.0, smoothstep(0.3, 0.42, bk.a), bakeOn), pud = 0.0;
    if (vWN.y > 0.9) pud = smoothstep(wxG.z, wxG.z + 0.06, wt.a + (mac - 0.5) * 0.2 + (0.5 - hgt) * 0.25) * wet;   // water finds the low texels first
    alb *= 1.0 - 0.28 * wet - 0.22 * pud;
    rough = mix(rough * (1.0 - 0.45 * wet), 0.04, pud);
    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), pud * 0.96));
  }
  #endif
  #ifdef DSHADOW
  if (vis > 0.01) vis *= mix(dsDyn.z, 1.0, dynShadow());   // players' shadows (they only fall where the sun reaches); dsDyn.z: the sun a shadow leaves (graphics.js)
  #endif
  float ndl = max(dot(N, sunDir), 0.0);
  float gi = mix(1.0, bk.a * 2.0, bakeOn);   // baked sky visibility + bounced sunlight (0.5 in the texture = unchanged)
  vec3 light = mix(gndCol, skyCol, N.y * 0.5 + 0.5) * ao * gi + sunCol * ndl * vis * mix(1.0, ao, 0.35);
  light += sunCol * vec3(1.0, 0.92, 0.8) * 0.22 * (0.5 - 0.5 * N.y) * ao * gi;   // warm bounce off the sunlit ground into shade
  #ifdef LAMPS
  // the map's lamps: pools on the ground, up the walls beside them (fading above the lamps' own height), out through doorways
  { vec4 lp = texture2D(lampTex, (vWP.xz + vWN.xz * 0.3) * shInfo.xy); float lh = vWP.y - floorY, top = lp.a * 16.0;   // (alpha: how high above the floor this light reaches: a room's ceiling, 7 m round a street lamp)
    light += lp.rgb * 4.0 * (0.72 + 0.28 * N.y) * (1.0 - smoothstep(top - 0.02, top + 0.12, lh)) * (1.0 - 0.6 * smoothstep(2.5, 7.0, lh)) * mix(1.0, ao, 0.6) * bakeOn; }
  #endif
  #ifdef VLAMP
  light += vLampV * 4.0 * (0.72 + 0.28 * N.y) * mix(1.0, ao, 0.6) * bakeOn * mix(0.5, 0.3, abs(N.y));   // (its height cut-off is in the corners' values)   // fingers: floors 0.45 -> 0.3: the lamp-lit road behind soldiers at the stadium still made them 2.4x easier to see on weak phones than on Ultra (rig, stadium CT |dL*| Potato 14.1 -> 12.1, live 9.2; Medium and up do not use this line)   // close1: walls at half: a wall beside a lamp, lit by its face's corners, stood brighter than the same wall lit per pixel on Medium (rig, L* behind a soldier at 7 m: night barracks hut 30.3 vs 22.2, stadium 18.5 vs 11.5), so a soldier in front of it was 1.5 to 2.3 times easier to see on Potato/Performance; lamp-lit street under him the same (floors at 0.45). After: CT |dL*| Potato/Performance/Medium night barracks 13.2/11.5/14.6, stadium 7.4/6.8/5.5; rooms still lit (mansion, hospital, Wiener house stills)
  #endif
  vec3 col = alb * light;
  #ifdef NMAP
  {   // sheen: sun glints (normalised Blinn-Phong) and the sky reflected in smooth surfaces, both with Fresnel
    float a = rough * rough, p = clamp(2.0 / max(a * a, 1e-3) - 2.0, 1.0, 2048.0);
    vec3 H = normalize(sunDir + Vd); float ndh = max(dot(N, H), 0.0), ndv = max(dot(N, Vd), 1e-3);
    float F = 0.04 + 0.96 * pow(1.0 - max(dot(Vd, H), 0.0), 5.0);
    col += sunCol * PI * (p + 8.0) / (8.0 * PI) * pow(ndh, p) * F * ndl * vis;
    vec3 R = reflect(-Vd, N); float Fv = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
    vec3 env = mix(gndCol * 0.8, skyCol * 1.25, smoothstep(-0.25, 0.35, R.y));
    col += env * Fv * (1.0 - rough) * (1.0 - rough) * ao * 1.2 * mix(mix(0.25, 1.0, vis) * min(1.0, gi), 1.0, shInfo.z);   // phone6: dimmed in shade and under cover: a smooth patch in a building's shade sees the buildings, not open sky (oil stains and puddles in shade were pale sky-blue blotches on the dark asphalt)   // fair2: not in the club (AS_LIVE, shInfo.z): its brick lost 0.35 L* of live's sheen under its roof
  }
  #endif
  float smoothK = 0.0;
  #ifdef NMAP
  smoothK = (1.0 - rough) * (1.0 - rough);   // how mirror-like this texel is: read back by the screen-space reflections
  #endif
  gl_FragColor = vec4(col, 1.0 - smoothK * 0.98);   // alpha carries it (1 = matte, as every other material writes)
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <kys_fog>
}`;
let whiteT = null, flatN = null;
const _wc = new THREE.Color(), wornCol = (c) => { _wc.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); return new THREE.Vector4(_wc.r, _wc.g, _wc.b, c[3]); };
export function fastMat({ map = null, color = 0xffffff, bump = null, nmap = null, detail = null, macro = true, side = THREE.FrontSide, shadows = 0, weather = null, stoch = false, wear = null, worn = null, lamps = false, vlamp = false, relief = 0 } = {}) {
  if (!map) { if (!whiteT) { whiteT = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); whiteT.needsUpdate = true; } map = whiteT; }
  const m = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsLib.fog, map: { value: map }, bumpMap: { value: bump }, tint: { value: new THREE.Color(color) }, shTex: LIGHT.shTex, shInfo: LIGHT.shInfo, macroTex: LIGHT.macro, bakeOn: LIGHT.bake,
      sunDir: LIGHT.sunDir, sunCol: LIGHT.sunCol, skyCol: LIGHT.skyCol, gndCol: LIGHT.gndCol, nMap: { value: nmap }, nOn: { value: nmap ? 1 : 0 }, dMap: { value: detail }, mipBias: LIGHT.mipBias,
      dsTex0: LIGHT.dsTex0, dsTex1: LIGHT.dsTex1, dsMat0: LIGHT.dsMat0, dsMat1: LIGHT.dsMat1, dsInfo: LIGHT.dsInfo, dsDyn: LIGHT.dsDyn, wx: { value: new THREE.Vector4(...(weather || [0, 0, 0, 0])) }, wxG: LIGHT.wxG, fogX: LIGHT.fogX,
      wearTex: LIGHT.wear, wy: { value: new THREE.Vector4(...(wear || WY_DEF)) }, wc: { value: wornCol(worn || WC_DEF) }, depC: LIGHT.depC, depG: LIGHT.depG, dirtC: LIGHT.dirtC, hOn: { value: 0 }, lampTex: LIGHT.lampTex, relief: { value: relief } },
    vertexShader: FAST_VS, fragmentShader: FAST_FS, fog: true, side, defines: {},
  });
  if (bump) m.defines.BUMP = ''; if (macro) m.defines.MACRO = ''; if (shadows) m.defines.DSHADOW = ''; if (weather && macro && nmap) m.defines.WEATHER = m.defines.EDGE = '';   // (needs the variation layer and the roughness path)
  if (nmap) { m.defines.NMAP = ''; if (detail) m.defines.DETAIL = ''; if (stoch && macro) m.defines.STOCH = ''; else if (relief > 0) m.defines.RELIEF = ''; if (lamps) m.defines.LAMPS = ''; }
  if (vlamp && !m.defines.LAMPS) m.defines.VLAMP = '';
  if (bump || nmap) m.extensions = { derivatives: true };
  return m;
}
// the shipped surface photos, loaded once per file (and per filter quality) for every map that uses them
const txCache = new Map(), worldTx = new Set();
export const TX = { loader: null };   // tests put a stand-in loader here; the game leaves it empty (three's own loader)
export const txCached = () => [...txCache.keys()], txReset = () => { txCache.clear(); worldTx.clear(); };   // (for tests)
export const txKey = (file, aniso = 4, quality = 1) => file + '|' + aniso + '|' + (quality < 0.75 ? 0 : 1);
// one picture leaves the GPU and the cache now (a 256 px stand-in once its full-size map is in)
export function dropTx(key, used = null) { if (used) used.delete(key); worldTx.delete(key); const p = txCache.get(key); if (p) { txCache.delete(key); p.then((t) => t && t.dispose()); } }
export function loadTx(file, srgb, aniso = 4, quality = 1, used = null) {
  const key = txKey(file, aniso, quality);
  if (used) { used.add(key); worldTx.add(key); }
  if (!txCache.has(key)) {
    txCache.set(key, new Promise((res) => {
      (TX.loader || new THREE.TextureLoader()).load(file, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        if (quality < 0.75) t.minFilter = THREE.LinearMipmapNearestFilter;
        res(t);
      }, undefined, () => res(null));
    }));
  }
  return txCache.get(key);
}
// after a map is built: free the world photos the new map (or a new graphics tier) no longer uses, so a step down from
// Ultra or High really gives the memory back
export function pruneTx(used) {
  for (const k of worldTx) if (!used.has(k) && txCache.has(k)) { txCache.get(k).then((t) => t && t.dispose()); txCache.delete(k); worldTx.delete(k); }
}
// a 1 x 1 'flat, fairly matte' normal map: what a surface uses until its painted maps have downloaded
export const flatNormal = () => { if (!flatN) { flatN = new THREE.DataTexture(new Uint8Array([128, 128, 217, 255]), 1, 1); flatN.needsUpdate = true; } return flatN; };

// three's bump mapping divides by zero when the camera is exactly level (the resting aim in an FPS): a guarded copy
const BUMP_SAFE = `#ifdef USE_BUMPMAP
uniform sampler2D bumpMap;
uniform float bumpScale;
vec2 dHdxy_fwd() {
  vec2 dSTdx = dFdx( vBumpMapUv ), dSTdy = dFdy( vBumpMapUv );
  float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
  return vec2( bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll, bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll );
}
vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
  vec3 dx = dFdx( surf_pos.xyz ), dy = dFdy( surf_pos.xyz );
  if ( dot( dx, dx ) < 1e-14 || dot( dy, dy ) < 1e-14 ) return surf_norm;
  vec3 vSigmaX = normalize( dx ), vSigmaY = normalize( dy ), R1 = cross( vSigmaY, surf_norm ), R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDirection;
  if ( abs( fDet ) < 1e-5 ) return surf_norm;
  vec3 n = abs( fDet ) * surf_norm - sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return dot( n, n ) > 1e-12 ? normalize( n ) : surf_norm;
}
#endif`;
// kind 'world': static surfaces (shadow looked up just outside the surface, AO on floors and wall bases, large-scale
// colour variation so tiling doesn't show); 'dyn': players and props (shadow at their own position); 'prop': model
// files placed in the world (glb.js placeModels): like 'dyn', but the shadow is looked up just outside the surface, so
// a crate standing on its own baked footprint isn't shaded by itself
// The sun is the only directional light in a map's scene, so the baked shade and the players' shadow map are applied to
// directional light inside three's own light loop: a muzzle flash or a blast (point lights) still lights a body that
// stands in the shade or indoors, and the sun's highlight goes out with its light (it used to glint in full shade).
const DIR_HOOK = 'getDirectionalLightInfo( directionalLight, directLight );';
const LIGHTS_BEGIN = THREE.ShaderChunk.lights_fragment_begin.includes(DIR_HOOK) ? THREE.ShaderChunk.lights_fragment_begin.replace(DIR_HOOK, DIR_HOOK + '\n\t\tdirectLight.color *= litSun;') : null;
// the players' sun-shadow map (graphics.js DynamicShadows) read on the bodies, guns and props themselves: an arm shades
// the chest, a rifle the hands, one player the next. Cascade 0 only (every profile has one). The lookup is pushed out
// along the normal (more at grazing angles) and fades at the terminator, where the light is already gone: no acne from
// a 7-18 mm shadow texel on a curved limb. 1, 4 or 9 taps as the tier's filter says; skipped where no map is drawn.
const DYN_PARS = `
uniform sampler2D dsTex0; uniform mat4 dsMat0; uniform vec4 dsInfo; uniform vec4 dsDyn; uniform vec3 dsSun; uniform vec4 ambK; uniform vec3 litSunC; uniform sampler2D lampTex; uniform vec4 lampInfo;
float dsTapD(sampler2D t, vec2 uv, float z) { return step(z, texture2D(t, uv).r); }
float dynShadowD() {
	vec3 n = normalize(vWN); if (!gl_FrontFacing) n = -n;
	float ndl = dot(n, dsSun); if (ndl <= 0.02) return 1.0;
	vec4 c = dsMat0 * vec4(vWP + n * dsDyn.x * (2.0 - ndl), 1.0); vec3 q = c.xyz * 0.5 + 0.5;
	if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0 || q.z >= 1.0) return 1.0;
	float z = q.z - dsDyn.y, tx = dsInfo.y, s = 0.0;
	// a box filter 4 texels wide on Ultra (2.7 cm), 2 on the 4-tap tiers, read texel by texel with the box's fractional cover at its two edges: the
	// shadow fades continuously across its edge. The old taps (9 or 4 hard comparisons) gave a brim or a nose 10 or 5 flat steps on the face below it
	if (dsInfo.w > 4.5) { vec2 c = q.xy / tx, b = floor(c), f = c - b; for (int i = -2; i <= 2; i++) { float wx = i == -2 ? 1.0 - f.x : i == 2 ? f.x : 1.0; for (int j = -2; j <= 2; j++) { float wy = j == -2 ? 1.0 - f.y : j == 2 ? f.y : 1.0; s += wx * wy * dsTapD(dsTex0, (b + vec2(float(i), float(j)) + 0.5) * tx, z); } } s /= 16.0; }
	else if (dsInfo.w > 1.5) { vec2 c = q.xy / tx, b = floor(c), f = c - b; for (int i = -1; i <= 1; i++) { float wx = i == -1 ? 1.0 - f.x : i == 1 ? f.x : 1.0; for (int j = -1; j <= 1; j++) { float wy = j == -1 ? 1.0 - f.y : j == 1 ? f.y : 1.0; s += wx * wy * dsTapD(dsTex0, (b + vec2(float(i), float(j)) + 0.5) * tx, z); } } s /= 4.0; }
	else s = dsTapD(dsTex0, q.xy, z);
	vec2 e = min(q.xy, 1.0 - q.xy); return mix(1.0, s, smoothstep(0.0, 0.08, min(e.x, e.y)) * smoothstep(0.02, 0.2, ndl));
}`;
export function litPatch(mat, kind = 'dyn') {
  if (kind === 'body') { kind = 'dyn'; mat.defines = { ...mat.defines, KYS_BODY: '', KYS_SHEEN: '0.1' }; }   // a person or soldier: 'dyn' with the bodies' own lamp light (below)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.shTex = LIGHT.shTex; sh.uniforms.shInfo = LIGHT.shInfo; sh.uniforms.macroTex = LIGHT.macro; sh.uniforms.bakeOn = LIGHT.bake; sh.uniforms.prTex = LIGHT.prTex; sh.uniforms.prInfo = LIGHT.prInfo;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);\n#else\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);\n#endif');
    let f = sh.fragmentShader.replace('#include <bumpmap_pars_fragment>', BUMP_SAFE).replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;\nuniform sampler2D shTex;\nuniform vec4 shInfo;\nuniform sampler2D macroTex;\nuniform float bakeOn;\nuniform sampler2D prTex;\nuniform vec4 prInfo;' + (kind === 'world' ? '' : DYN_PARS));
    if (kind === 'world') {
      f = f.replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= mix(1.0, 0.8 + 0.4 * texture2D(macroTex, vWP.xz * 0.037 + vec2(vWP.y * 0.029, vWP.y * 0.013)).r, bakeOn);');
      f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	{
		vec4 bk = texture2D(shTex, (vWP.xz + vWN.xz * 0.3) * shInfo.xy);
		float shH = bk.r * 16.0 - 2.0;
		float vis = smoothstep(shH - 0.05, shH + 0.16, vWP.y);
		float ao = 1.0;
		if (vWN.y > 0.5) ao = bk.g; else if (vWN.y > -0.5) ao = mix(0.45, 1.0, smoothstep(0.0, 1.4, vWP.y - (bk.b * 16.0 - 2.0)));
		vis = mix(1.0, vis, bakeOn); ao = mix(1.0, ao, bakeOn);
		reflectedLight.directDiffuse *= vis * mix(1.0, ao, 0.35);
		reflectedLight.indirectDiffuse *= ao * mix(1.0, bk.a * 2.0, bakeOn);
	}`);
    } else {
      sh.uniforms.dsTex0 = LIGHT.dsTex0; sh.uniforms.dsMat0 = LIGHT.dsMat0; sh.uniforms.dsInfo = LIGHT.dsInfo; sh.uniforms.dsDyn = LIGHT.dsDyn; sh.uniforms.dsSun = LIGHT.sunDir; sh.uniforms.ambK = LIGHT.ambK; sh.uniforms.litSunC = LIGHT.sunCol; sh.uniforms.lampTex = LIGHT.lampTex; sh.uniforms.lampInfo = LIGHT.lampInfo;
      // before the lights: how much sun reaches this point (the baked shade, then the players' shadow map where the sun does reach)
      f = f.replace('#include <lights_fragment_begin>', `
	vec4 litBk = texture2D(shTex, (vWP.xz + ${kind !== 'dyn' ? 'vWN.xz * 0.3' : 'vec2(0.0)'}) * shInfo.xy);
	float litVis = smoothstep(litBk.r * 16.0 - 2.05, litBk.r * 16.0 - 1.84, vWP.y);
	float litAo = mix(0.7, 1.0, smoothstep(0.0, 0.9, vWP.y - (litBk.b * 16.0 - 2.0)));
	litVis = mix(1.0, litVis, bakeOn); litAo = mix(1.0, litAo, bakeOn);
	if (dsInfo.x > 0.5 && bakeOn > 0.5 && litVis > 0.01) litVis *= mix(dsDyn.z, 1.0, dynShadowD());
	#if defined( KYS_BODY ) && defined( TONE_MAPPING )
	litVis = mix(litVis, 1.0, 0.5 * lampInfo.y);   // fair2: weak tiers (no composite), the club kept as live: bodies get half the club's pink key light from above, as live lit them (the bake's roof kept it all off, and with the floor gone they stood as dark as the brick: the measure in fair2_NOTES)
	#endif
	float litSun = litVis * mix(1.0, litAo, 0.35);
	` + (LIGHTS_BEGIN || '#include <lights_fragment_begin>'));
      // sky light: three's hemisphere light is 1/1.45 of what the surface shader gives the ground, and on Medium and up the
      // reflection map added its whole irradiance on top (computed from the maps' own numbers: 1.8 to 2.9 times the
      // ground's sky light in daylight, more on the soldiers' 1.8x reflection gain), so bodies read pale and flat beside
      // sunlit walls. Both are scaled so the total is the ground's (ambK, world.js buildWorld); reflections keep their gain.
      // KYS_RAWSKY (the scanned soldiers, chars.js): left as three gives it, their photographed cloth was shaded for that (1.8x sky) and read near black without it.
      // The surface shader's warm bounce off the sunlit ground (onto faces that look sideways or down) is added the same way.
      f = f.replace('#include <lights_fragment_end>', `
	#if defined( RE_IndirectDiffuse )
		#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		#ifndef KYS_RAWSKY
		iblIrradiance *= mix(1.0, ambK.y / max(envMapIntensity, 0.05), bakeOn); irradiance *= mix(1.0, ambK.x, bakeOn);
		#endif
		#else
		irradiance *= mix(1.0, ambK.z, bakeOn);
		#endif
		irradiance += PI * litSunC * vec3(1.0, 0.92, 0.8) * (0.22 * bakeOn * (0.5 - 0.5 * normalize(vWN).y * (gl_FrontFacing ? 1.0 : -1.0)));
	#endif
	#include <lights_fragment_end>
	{
		${LIGHTS_BEGIN ? '' : 'reflectedLight.directDiffuse *= litSun; reflectedLight.directSpecular *= litVis;'}
		// lampInfo.y: a map kept as live (AS_LIVE, the club): its props under the roof keep the sky live gave them. The bake counts the club's whole floor as
		// roofed (sky visibility near 0), so the roller shutter and pots restored from live drew near black where live's were grey-green (bodies keep the bake)
		// (the sky in their reflections alone brings the shutter back; 40% of the sky light as well made the lamp post beside it a pale lilac: rig Ultra post 88/60/100 vs live 40/29/49, now 61/42/72, shutter unchanged)
		float litLive = 0.0;
		#ifndef KYS_BODY
		litLive = lampInfo.y;
		#endif
		reflectedLight.indirectDiffuse *= litAo * mix(1.0, litBk.a * 2.0, bakeOn);
		float litOpen = 1.0;
		if (prInfo.z > 0.5) {   // light probes: the baked sky openness + bounce colour around this point, interpolated
			vec4 pr = texture2D(prTex, vWP.xz * prInfo.xy + 0.5 * prInfo.xy);
			vec3 pk = mix(vec3(1.0), pr.rgb * 2.22, bakeOn);   // a probe under the open sky stores 0.9 (walled in: 0.45): out in the open a body gets the ground's sky light in full
			reflectedLight.indirectDiffuse *= pk;
			litOpen = clamp((dot(pk, vec3(0.2126, 0.7152, 0.0722)) - 0.45) * 1.9, 0.25, 1.0);
		}
		litOpen = mix(litOpen, 1.0, litLive);
		reflectedLight.indirectSpecular *= litOpen * mix(1.0, litAo, 0.5);   // the sky in a gun's steel dims with the sky this spot sees: no bright blue sheen deep indoors
		// under a street lamp or in a lit room a body is lit as the floor it stands on. Added after the sky terms: it was inside the irradiance, so the baked
		// sky visibility (litBk.a, near 0 under a roof) took it away again and soldiers in a lit room stood black against a bright floor
		if (lampInfo.x > 0.5) {
			vec3 lampL = texture2D(lampTex, vWP.xz * shInfo.xy).rgb * 4.0 * bakeOn * mix(1.0, litAo, 0.6);
			#ifdef KYS_BODY
			// bodies (KYS_BODY): the lamp sees the cloth's brightness compressed round 0.2 (a square root): white cloth took 4x the lamp as a flat
			// wash and read lit from inside (Dale's gown, shoes), black cloth took almost none and stood as a silhouette. The hue is kept.
			// Shaped from above a little more (side faces 0.7, tops 1.2) and a soft sheen at the outline, where cloth catches the room's light.
			float la = max(dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722)), 1e-4); vec3 nV = inverseTransformDirection(normal, viewMatrix);
			reflectedLight.indirectDiffuse += lampL * (material.diffuseColor * (0.2 * sqrt(la / 0.2) / la) * max(0.2, 0.7 + 0.5 * nV.y) + KYS_SHEEN * pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 3.0) * max(0.0, 0.6 + 0.4 * nV.y));
			#else
			reflectedLight.indirectDiffuse += lampL * material.diffuseColor * max(0.3, 0.85 + 0.45 * inverseTransformDirection(normal, viewMatrix).y);   // the lamps hang above: shoulders and helmet tops catch more, the underside less
			#endif
		}
		// shade1: the phone7 outline sheen on bodies is gone: at the stadium shade and night barracks it lowered contrast; in the club it raised it only as
		// broken one-pixel neon dots that moved as the camera did (smoothed, it made soldiers the wall's brightness: lower contrast). shade1_NOTES
	}`);
    }
    sh.uniforms.fogX = LIGHT.fogX; sh.uniforms.kysSun = LIGHT.sunDir;
    f = f.replace('#include <common>', '#include <common>\nuniform vec4 fogX;\nuniform vec3 kysSun;').replace('#include <fog_fragment>', '#include <kys_fog>' + (mat.defines && mat.defines.KYS_BODY !== undefined ? BODY_FLOOR : ''));
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'lit4-' + kind;
  return mat;
}

// a mesh's faces by index ranges, as a geometry of their own (unindexed); and geometries with the same attributes joined into one
function faceSub(g, ranges) { const ix = g.index.array, out = new THREE.BufferGeometry(); let n = 0; for (const [a, b] of ranges) n += b - a;
  for (const [k, at] of Object.entries(g.attributes)) { const sz = at.itemSize, arr = new at.array.constructor(n * sz); let o = 0; for (const [a, b] of ranges) for (let i = a; i < b; i++, o++) for (let c = 0; c < sz; c++) arr[o * sz + c] = at.array[ix[i] * sz + c]; out.setAttribute(k, new THREE.BufferAttribute(arr, sz, at.normalized)); }
  return out; }
function joinGeos(list) { const gs = list.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry(), n = gs.reduce((a, g) => a + g.attributes.position.count, 0);
  for (const [k, at] of Object.entries(gs[0].attributes)) { if (!gs.every((g) => g.attributes[k])) continue; const sz = at.itemSize, arr = new at.array.constructor(n * sz); let o = 0; for (const g of gs) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(arr, sz, at.normalized)); }
  gs.forEach((g, i) => { if (g !== list[i]) g.dispose(); }); return out; }
// the same, keeping an index (the world's quads share corners: a third fewer vertices than unrolled); every geometry must have every attribute of the first
function joinIndexed(list) { const out = new THREE.BufferGeometry(), n = list.reduce((a, g) => a + g.attributes.position.count, 0), ni = list.reduce((a, g) => a + (g.index ? g.index.count : g.attributes.position.count), 0), ix = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  for (const [k, at] of Object.entries(list[0].attributes)) { const sz = at.itemSize, arr = new at.array.constructor(n * sz); let o = 0; for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(arr, sz, at.normalized)); }
  let o = 0, v = 0; for (const g of list) { const c = g.attributes.position.count; if (g.index) for (let i = 0; i < g.index.count; i++) ix[o++] = g.index.array[i] + v; else for (let i = 0; i < c; i++) ix[o++] = i + v; v += c; }
  out.setIndex(new THREE.BufferAttribute(ix, 1)); return out; }

// ---- the world built from a map ----------------------------------------------------------------------------------
// the ten maps copied from another game: game-wide fixes only, never a look of their own (their roof undersides stay tiles, as live)
export const COPIED = new Set(['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town']);
// phone7: the club stays as live drew it (the owner keeps it as it is): the wall dressing under its roof and the tiles seen from below
export const AS_LIVE = new Set(['club']);
export function buildWorld(E, def, scene, quality = 1, opt = {}) {
  const B = def.build();
  const { w, d, h, mat, flag } = B;
  const rid = B.rid, ramps = B.ramps, headless = typeof document === 'undefined';
  const idx = (x, z) => (x < 0 || z < 0 || x >= w || z >= d ? -1 : z * w + x);
  const H = (x, z) => { const i = idx(x, z); return i < 0 ? B.wallH : h[i]; };
  // ramps are smooth slopes: the slope's height at a point (clamped to the ramp)
  const slope = (r, x, z) => {
    const R = ramps[r]; let k;
    switch (R.dir) { case 'x': k = (x - R.x0) / R.n; break; case '-x': k = (R.x1 - x) / R.n; break; case 'z': k = (z - R.z0) / R.n; break; default: k = (R.z1 - z) / R.n; }
    return R.h0 + (R.h1 - R.h0) * Math.min(1, Math.max(0, k));
  };
  // the surface height at a point; a cell's height as seen from a point (ramps: the slope at the cell's nearest point)
  const topAt = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); if (i < 0) return B.wallH; return rid[i] >= 0 ? slope(rid[i], x, z) : h[i]; };
  // what you see can be taller than what you collide with: buildings rise above the playable walls (looks only)
  const hr = Float32Array.from(h); if (!headless || opt.raise) raiseBuildings(B, hr, (m) => MAT_LIST[m]);
  const topR = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); if (i < 0) return B.wallH; return rid[i] >= 0 ? slope(rid[i], x, z) : hr[i]; };
  const cellTop = (xx, zz, px, pz) => { const i = idx(xx, zz); if (i < 0) return B.wallH; const r = rid[i]; return r < 0 ? h[i] : slope(r, Math.min(xx + 1, Math.max(xx, px)), Math.min(zz + 1, Math.max(zz, pz))); };

  // --- meshes: greedy-merged tops + side faces, one mesh per material; ramps as slopes; stone coping along wall tops ---
  // geometry is bucketed per material AND per 16 m tile (the PVS tile, pvs.js): tiles off screen or behind walls are
  // skipped, and near chunks draw first so hidden surfaces behind them are rejected cheaply
  // (merged in 2×2 PVS tiles: a quarter of the draw calls; a chunk shows when any of its tiles is visible)
  // (phones bucket by bigger tiles, opt.chunkTiles; the greedy runs below still break every 32 m, so the walls and the dressing placed along them are the same everywhere)
  const T = PVS_TILE * 2, TC = PVS_TILE * (opt.chunkTiles || 2), tileOf = (x, z) => Math.max(0, Math.floor(x / TC)) + Math.max(0, Math.floor(z / TC)) * 64;
  const geo = new Map(), areaM = new Float64Array(MAT_LIST.length);   // areaM: m2 drawn per material (decides which photo sets get the full size)
  const quad = (m, a, b, c, dd, uvs, e0 = 0, e1 = 0) => {   // e0, e1: a wall's height at its two ends (the first two corners are its foot)
    areaM[m] += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * Math.hypot(dd[0] - a[0], dd[1] - a[1], dd[2] - a[2]);
    const key = m * 10000 + tileOf((a[0] + c[0]) / 2, (a[2] + c[2]) / 2);
    let g = geo.get(key); if (!g) geo.set(key, (g = { m, k0: key, pos: [], uv: [], idx: [], edge: [] }));
    const base = g.pos.length / 3;
    g.pos.push(...a, ...b, ...c, ...dd); g.uv.push(...uvs);
    if (e0 > 0 || e1 > 0) g.edge.push(4 - e0, 4, 4 - e1, 4, 4, 4 - e1, 4, 4 - e0); else g.edge.push(0, 0, 0, 0, 0, 0, 0, 0); g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // a map can photograph a material differently (B.photos: { material: [photo set, tile metres] }): Dust's walls are
  // weathered plaster over sandstone at the scan's real size instead of the shared clean blocks; collisions, sounds and
  // impacts still go by the material
  const PH = (!headless && B.photos) || {}, tileOf2 = (k) => (PH[k] ? PH[k][1] : (MATS[k] || { s: 2 }).s);
  const tsOf = (m) => 1 / tileOf2(MAT_LIST[m]);
  // a horizontal quad (y per corner: (x0,z1) (x1,z1) (x1,z0) (x0,z0)); down = facing down
  const flat = (m, x0, z0, x1, z1, ya, yb = ya, yc = ya, yd = ya, down = false) => {
    const k = tsOf(m);
    if (!down) quad(m, [x0, ya, z1], [x1, yb, z1], [x1, yc, z0], [x0, yd, z0], [x0 * k, z1 * k, x1 * k, z1 * k, x1 * k, z0 * k, x0 * k, z0 * k]);
    else quad(m, [x0, yd, z0], [x1, yc, z0], [x1, yb, z1], [x0, ya, z1], [x0 * k, z0 * k, x1 * k, z0 * k, x1 * k, z1 * k, x0 * k, z1 * k]);
  };
  // a vertical face on the dir side of column/row a, along s0..s1, bottom b0/b1 and top t0/t1 at each end, pushed out by off
  const wallFace = (m, dirx, dirz, a, s0, s1, b0, b1, t0, t1, off = 0) => {
    const f = (dirx || dirz) > 0 ? a + 1 : a, k = tsOf(m), flip = dirx > 0 || dirz < 0, sg = flip ? -1 : 1;
    const P = (s, y) => (dirx ? [f + dirx * off, y, s] : [s, y, f + dirz * off]);
    if (flip) quad(m, P(s1, b1), P(s0, b0), P(s0, t0), P(s1, t1), [s1 * k * sg, b1 * k, s0 * k * sg, b0 * k, s0 * k * sg, t0 * k, s1 * k * sg, t1 * k], t1 - b1, t0 - b0);
    else quad(m, P(s0, b0), P(s1, b1), P(s1, t1), P(s0, t0), [s0 * k * sg, b0 * k, s1 * k * sg, b1 * k, s1 * k * sg, t1 * k, s0 * k * sg, t0 * k], t0 - b0, t1 - b1);
  };
  const TRIM = MAT_ID.trim;
  const coping = (dirx, dirz, a, s0, s1, top) => {   // a capstone ledge: front, underside and cap
    const o = 0.08, ch = 0.2, lip = 0.03, e0 = s0 - o, e1 = s1 + o, f = (dirx || dirz) > 0 ? a + 1 : a, dir = dirx || dirz;
    wallFace(TRIM, dirx, dirz, a, e0, e1, top - ch, top - ch, top + lip, top + lip, o);
    const pa = f + dir * o, pb = f - dir * 0.3, lo = Math.min(pa, pb), hi2 = Math.max(pa, pb), la = Math.min(f, pa), ha = Math.max(f, pa);
    if (dirx) { flat(TRIM, la, e0, ha, e1, top - ch, top - ch, top - ch, top - ch, true); flat(TRIM, lo, e0, hi2, e1, top + lip); }
    else { flat(TRIM, e0, la, e1, ha, top - ch, top - ch, top - ch, top - ch, true); flat(TRIM, e0, lo, e1, hi2, top + lip); }
  };
  // tops: greedy rectangles of equal (height, material); ramp cells get sloped quads of their own
  const done = new Uint8Array(w * d);
  // cover dressed with real models (MapBuilder.crates / barrels): its box is not drawn, the models stand in it
  const realProps = !headless && !!opt.realProps && (opt.dress ?? quality >= 0.75), hide = new Uint8Array(w * d), placements = [];
  if (realProps) for (const c of B.dressed || []) {
    for (let z = c.z0; z < c.z1; z++) for (let x = c.x0; x < c.x1; x++) { const i = idx(x, z); if (i >= 0) { hide[i] = 1; done[i] = 1; } }
    flat(MAT_ID[B.floorMat] ?? 0, c.x0, c.z0, c.x1, c.z1, c.base + 0.002);   // the ground under the models (their rounded edges must not show a gap)
    const W0 = c.x1 - c.x0, D0 = c.z1 - c.z0, sd0 = (c.x0 * 7 + c.z0 * 13) | 0;
    if (c.kind === 'crates') {   // cubes of about 1.1 m stacked to fill the box exactly, each turned a little
      const nx = Math.max(1, Math.round(W0 / 1.1)), nz = Math.max(1, Math.round(D0 / 1.1)), ny = Math.max(1, Math.round(c.h / 1.1)), sx = W0 / nx, sz = D0 / nz, sy = c.h / ny;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) for (let k = 0; k < ny; k++) {
        const q = ((sd0 + a * 3 + b * 5 + k * 11) % 4); const sink = k ? 0 : 0.03;   // the bottom row sits 3 cm into the ground: the scan's bottom edge has a light texture seam
        placements.push({ id: c.model, x: c.x0 + (a + 0.5) * sx, y: c.base + k * sy - sink, z: c.z0 + (b + 0.5) * sz, yaw: q * Math.PI / 2, fit: q % 2 ? [sz, sy + sink, sx] : [sx, sy + sink, sz] });
      }
    } else {   // drums about 0.62 m across, upright, a little turned
      const nx = Math.max(1, Math.floor(W0 / 0.62)), nz = Math.max(1, Math.floor(D0 / 0.62)), sx = W0 / nx, sz = D0 / nz;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) placements.push({ id: (a + b) % 3 === 2 ? 'barrel2' : c.model, x: c.x0 + (a + 0.5) * sx, y: c.base, z: c.z0 + (b + 0.5) * sz, yaw: (sd0 + a * 7 + b * 3) % 6, s: c.h / 0.93 });
    }
  }
  for (let i = 0; i < w * d; i++) if (rid[i] >= 0) { done[i] = 1; const x = i % w, z = (i / w) | 0, r = rid[i]; flat(mat[i], x, z, x + 1, z + 1, slope(r, x, z + 1), slope(r, x + 1, z + 1), slope(r, x + 1, z), slope(r, x, z)); }
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const i = z * w + x; if (done[i]) continue;
    const hh = hr[i], mm = mat[i];
    let x1 = x + 1; while (x1 < w && Math.floor(x1 / T) === Math.floor(x / T) && !done[z * w + x1] && hr[z * w + x1] === hh && mat[z * w + x1] === mm) x1++;
    let z1 = z + 1;
    outer: while (z1 < d && Math.floor(z1 / T) === Math.floor(z / T)) { for (let k = x; k < x1; k++) { const j = z1 * w + k; if (done[j] || hr[j] !== hh || mat[j] !== mm) break outer; } z1++; }
    for (let zz = z; zz < z1; zz++) for (let k = x; k < x1; k++) done[zz * w + k] = 1;
    flat(mm, x, z, x1, z1, hh);
  }
  // a wall that meets a ceiling has no capstone: the ledge made every room read as a yard between garden walls (the club keeps live's ledge under its ceiling)
  const roofPre = new Float32Array(w * d).fill(-99);
  for (const [x0, z0, x1, z1, rh] of B.roofs || []) for (let z = Math.max(0, z0); z < Math.min(d, z1); z++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) roofPre[z * w + x] = Math.max(roofPre[z * w + x], rh);
  const underCeiling = (dirx, dirz, a, s0, s1, top) => { let n = 0, k = 0; const pl = (dirx || dirz) > 0 ? a + 1 : a;
    for (let sp = s0 + 0.5; sp < s1; sp += 1) { const x = dirx ? pl + dirx * 0.5 : sp, z = dirx ? sp : pl + dirz * 0.5, i = idx(Math.floor(x), Math.floor(z)); k++; if (i >= 0 && roofPre[i] > top - 0.6 && roofPre[i] < top + 1.5) n++; }
    return k > 0 && n * 2 >= k; };
  // sides: where a cell is higher than its neighbour, merged along rows
  const side = (dirx, dirz) => {
    const along = dirx ? d : w, across = dirx ? w : d;
    for (let a = 0; a < across; a++) {
      let run = null;
      const flush = () => {
        if (!run) return;
        const { s0, s1, top, bot, m } = run;
        wallFace(m, dirx, dirz, a, s0, s1, bot, bot, top, top); faces.push({ dirx, dirz, a, s0, s1, bot, top, m });
        if (MATS[MAT_LIST[m]].trim && top - bot >= 1.6 && top >= 2.2 && (AS_LIVE.has(def.id) || !underCeiling(dirx, dirz, a, s0, s1, top))) coping(dirx, dirz, a, s0, s1, top);
        run = null;
      };
      for (let b = 0; b < along; b++) {
        const x = dirx ? a : b, z = dirx ? b : a, i = z * w + x;
        const ni = idx(x + dirx, z + dirz), m = mat[i], ri = rid[i], rn = ni >= 0 ? rid[ni] : -1;
        if (ri >= 0 || rn >= 0) {   // a ramp on either side: one cell's face, following the slope
          flush();
          const f = (dirx || dirz) > 0 ? a + 1 : a, ax = dirx ? f : b, az = dirx ? b : f, bx = dirx ? f : b + 1, bz = dirx ? b + 1 : f;
          const tA = ri >= 0 ? slope(ri, ax, az) : hr[i], tB = ri >= 0 ? slope(ri, bx, bz) : hr[i];
          const bA = ni < 0 ? tA : rn >= 0 ? slope(rn, ax, az) : hr[ni], bB = ni < 0 ? tB : rn >= 0 ? slope(rn, bx, bz) : hr[ni];
          if (tA > bA + 1e-3 || tB > bB + 1e-3) wallFace(m, dirx, dirz, a, b, b + 1, bA, bB, Math.max(tA, bA), Math.max(tB, bB));
          continue;
        }
        const top = hr[i], bot = ni < 0 ? top : hr[ni];
        if (top > bot + 1e-3 && !hide[i]) {
          if (run && run.top === top && run.bot === bot && run.m === m && run.s1 === b && Math.floor(b / T) === Math.floor(run.s0 / T)) run.s1 = b + 1;
          else { flush(); run = { s0: b, s1: b + 1, top, bot, m }; }
        } else flush();
      }
      flush();
    }
  };
  const faces = [];
  side(1, 0); side(-1, 0); side(0, 1); side(0, -1);
  // the walls drawn over doorways (interior.js doorHeads, from 2.3 m up) stop bullets and sight lines, not feet: per cell the
  // slab's bottom and top. Found from the grid alone (the drawn heights rebuilt when headless), so host, peers and every
  // tier agree, Potato included, which draws the heads without the rest of the dressing.
  let slabOn = true;   // (off only while the spawns are placed below: they stay where they were before the heads stopped rounds)
  const slabLo = new Float32Array(w * d).fill(99), slabHi = new Float32Array(w * d).fill(-99), slabM = new Uint8Array(w * d);
  const heads = B.interior && opt.headBlock !== false ? doorHeads({ B, hr: headless && !opt.raise ? (() => { const a = Float32Array.from(h); raiseBuildings(B, a, (m) => MAT_LIST[m]); return a; })() : hr, flag, roofG: roofPre, matName: (m) => MAT_LIST[m] }).filter((o) => o.y1 - o.y0 > 0.05) : [];
  for (const o of heads) for (const c of o.cells) { slabLo[c] = Math.min(slabLo[c], o.y0); slabHi[c] = Math.max(slabHi[c], o.y1); slabM[c] = o.mat; }
  // set dressing (windows, lintels, beams, pipes, sand drifts, rooftop clutter): extra geometry per material
  const extra = new Map();
  const addExtra = (k, g) => { g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), key = k + '|' + tileOf(c.x, c.z); if (!extra.has(key)) extra.set(key, []); extra.get(key).push(g); };
  if (!headless && (opt.dress ?? quality >= 0.75)) dressWorld({ B, hr, mat, flag, faces, detail: quality, place: realProps ? (p) => placements.push(p) : null, matName: (m) => MAT_LIST[m], ts: (k) => 1 / tileOf2(k), add: addExtra, keepIndoor: opt.keepIndoor ?? (AS_LIVE.has(def.id) || COPIED.has(def.id)) });   // phone7: the copied maps' roofs are street overhangs, not rooms: the rule stripped their drain pipes, awnings, shutters and utility boxes
  else if (!headless) for (const o of heads) {   // undressed tiers still draw the walls over doorways: they stop rounds on every tier
    const g = new THREE.BoxGeometry(o.sx, o.y1 - o.y0, o.sz), uv = g.attributes.uv, k = Math.max(o.sx, o.y1 - o.y0, o.sz) / tileOf2(o.wallM);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
    g.translate(o.cx, (o.y0 + o.y1) / 2, o.cz); addExtra(o.wallM, g); }

  // --- baked light: for every 1/K m of floor, how high the sun's shadow reaches there, plus ambient occlusion ---
  // One small texture gives soft sun shadows on every floor, wall and player and darkened corners, for the price of a
  // texture read: nothing is re-rendered per frame, so it's as fast on a school laptop as on a gaming PC.
  const sd = B.sunDir || [0.62, 0.66, 0.42];
  let maxH = B.wallH; for (let i = 0; i < w * d; i++) if (hr[i] > maxH) maxH = hr[i];
  // ceilings: the sun can't get under them (rooms and tunnels are in shade, lit by the sky through doors and windows)
  const roofH = new Float32Array(w * d).fill(-99);
  for (const [x0, z0, x1, z1, rh] of B.roofs || []) { for (let z = Math.max(0, z0); z < Math.min(d, z1); z++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) roofH[z * w + x] = Math.max(roofH[z * w + x], rh); if (rh > maxH) maxH = rh; }
  const roofAt = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z); return ix < 0 || iz < 0 || ix >= w || iz >= d ? -99 : roofH[iz * w + ix]; };
  const occAt = (x, z) => Math.max(topR(x, z), roofAt(x, z));
  const albedo = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); const c = i < 0 ? null : (MATS[MAT_LIST[mat[i]]] || {}).c; return c || [150, 150, 150]; };
  // a bake made offline for this exact map and sun (browserdev/lightbake.mjs, see lightbake.js) replaces the quick one
  // as soon as it has downloaded; until then a coarse quick bake (2 texels per metre) keeps the load short
  const key = bakeKey(mapHash(B), sd), pre = opt.prebaked && opt.prebaked.key === key ? opt.prebaked : null;
  const bctx = { w, d, K: opt.bakeFull ? (opt.bakeK || 6) : pre ? 2 : opt.bakeK || (quality >= 2 ? 8 : quality >= 1.5 ? 6 : quality >= 0.75 ? 4 : 2), topR, roofAt, occAt, maxH, sd, albedo, indoor: B.indoor,
    blobs: B.props.map((q) => { const r = { barrel: 0.5, tree: 0.5, palm: 0.42, lamp: 0.22, tv: 0.5, speaker: 0.4, stool: 0.3 }[q.type]; return r ? [q.x, q.z, r] : null; }).filter(Boolean) };
  let { K, TW, TD, data: bake } = bakeLight(bctx, !!opt.bakeFull);
  const bakeOut = opt.bakeFull ? { key, K, TW, TD, data: bake } : null;
  let gone = false;   // set by dispose(): late downloads for this build are dropped
  // local lights, for a map that asks for them (B.lamps: the original maps; the copied ones and the club keep their light as it
  // was), on the tiers that draw weathering (Performance tiers keep their three texture reads): street lamps once
  // the map is dark (dusk and night), and in a map whose rooms are lit (B.indoor from 0.2) a lamp every seven metres
  // under each ceiling, B.lampColor or warm tungsten. Baked once here (lightbake.js bakeLamps); `fixtures` are drawn below.
  let lampT = null, lampV = null, lampB = null; const fixtures = [];   // lampV: the same bake kept on the CPU for the Performance tiers (corner values, see vLamp below)
  const lumOf = (hex, k) => { _wc.set(hex ?? 0xffffff); return (_wc.r * 0.2126 + _wc.g * 0.7152 + _wc.b * 0.0722) * k; }, bright = lumOf(B.sunColor, (B.sunI || 2.4) / Math.PI) * 0.6 + lumOf((B.amb || [])[0], 1.45 * (B.ambI || 1.1) / Math.PI);   // how bright this map's light is (about 0.9 at noon, 0.4 at night)
  // the Performance tiers read no lamp texture (their two or three reads per pixel are the budget), so there the same bake is
  // laid on the corners of each face instead: without it a night map's lit rooms were black at Potato
  const lampTier = (opt.normalMaps ?? quality >= 1) && (opt.macro ?? quality >= 0.75);
  if (!headless && B.lamps && opt.lamps !== false) {
    const dark = bright < 0.62;
    const lights = [], seenL = new Set(), lc = B.lampColor || [1, 0.78, 0.5], ik = 0.55 + (B.indoor || 0);
    if (dark) for (const q of B.props) if (q.type === 'lamp') lights.push([q.x, topR(q.x, q.z) + 3.8, q.z, 1.9, 1.34, 0.76, 11]);
    if ((B.indoor || 0) >= 0.2) for (const [x0, z0, x1, z1, rh] of B.roomLamps || B.roofs || []) {   // (B.roomLamps: only these rooms are lit)
      const nx = Math.max(1, Math.round((x1 - x0) / 7)), nz = Math.max(1, Math.round((z1 - z0) / 7));
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * (x1 - x0) / nx, z = z0 + (j + 0.5) * (z1 - z0) / nz, fl = topR(x, z);
        const lk = Math.round(x * 4) + ':' + Math.round(z * 4); if (rh - fl < 1.9 || rh - fl > 9 || Math.abs(roofAt(x, z) - rh) > 0.01 || seenL.has(lk)) continue;   // a wall or a taller room stands here; a house lists its roof twice
        seenL.add(lk); lights.push([x, rh - 0.25, z, lc[0] * ik * 1.25, lc[1] * ik * 1.25, lc[2] * ik * 1.25, 8.5]); fixtures.push([x, rh - 0.04, z]); }
    }
    if (lights.length && !lampTier) { lampV = bakeLamps({ w, d, topR, roofAt }, lights);   // phone5: the same bake as a texture for bodies, guns and props only (litPatch reads it where lampInfo.x is set):
      // on the Performance tiers (weak Android phones land there) they stood pure black in a lit room. Their few pixels take one read; the walls keep the corner values
      lampB = new THREE.DataTexture(lampV.data, lampV.LW, lampV.LD, THREE.RGBAFormat, THREE.UnsignedByteType); lampB.magFilter = lampB.minFilter = THREE.LinearFilter; lampB.needsUpdate = true; }
    else if (lights.length) { const lb = bakeLamps({ w, d, topR, roofAt }, lights); lampT = new THREE.DataTexture(lb.data, lb.LW, lb.LD, THREE.RGBAFormat, THREE.UnsignedByteType); lampT.magFilter = lampT.minFilter = THREE.LinearFilter; lampT.needsUpdate = true; }
  }
  const lampOff = grey1(); lampOff.image.data.set([0, 0, 0, 255]);
  let bakeTex = new THREE.DataTexture(bake, TW, TD, THREE.RGBAFormat, THREE.UnsignedByteType);
  bakeTex.magFilter = bakeTex.minFilter = THREE.LinearFilter; bakeTex.needsUpdate = true;
  { // sun and sky for the surface shader (same numbers as the scene's lights)
    const sl2 = Math.hypot(...sd); LIGHT.sunDir.value.set(sd[0] / sl2, sd[1] / sl2, sd[2] / sl2);
    LIGHT.sunCol.value.set(B.sunColor || 0xffffff).multiplyScalar((B.sunI || 2.4) / Math.PI);
    LIGHT.skyCol.value.set((B.amb || [])[0] || 0xffffff).multiplyScalar(1.45 * (B.ambI || 1.1) / Math.PI); LIGHT.gndCol.value.set((B.amb || [])[1] || 0x555555).multiplyScalar(1.45 * (B.ambI || 1.1) / Math.PI);
    // objects under three's lights (litPatch): their sky light made equal to this shader's. hemi = what three's hemisphere
    // light gives an upward face, env = the reflection map's mean sky (game.js setEnvHDR scales the photo to this)
    const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, hemi = lum(new THREE.Color((B.amb || [])[0] || 0xffffff)) * (B.ambI || 1.1) / Math.PI, env = Math.max(0.03, lum(new THREE.Color(B.sky || 0x88aadd)) * 1.4);
    const kI = Math.min(1, 0.45 * hemi / env); LIGHT.ambK.value.set(1.45 - kI * env / Math.max(hemi, 1e-4), kI, 1.45, 0);
  }
  const wxOn = (opt.normalMaps ?? quality >= 1) && (opt.macro ?? quality >= 0.75) && !AS_LIVE.has(def.id);   // the tiers that draw weathering (Medium and up). fair2: not the club, kept as live (stains darkened its brick 0.2 L*: rig, club wall Medium live 9.99, before 9.34, now 9.89)
  let useLight = () => { LIGHT.shTex.value = bakeTex; LIGHT.shInfo.value.set(1 / w, 1 / d, AS_LIVE.has(def.id) ? 1 : 0, 0); LIGHT.bake.value = 1; LIGHT.lampTex.value = lampT || lampB || lampOff; LIGHT.lampInfo.value.set(lampT || lampB ? 1 : 0, AS_LIVE.has(def.id) ? 1 : 0, 0, 0); if (!headless) LIGHT.macro.value = macroTex(wxOn ? 256 : 64);
    LIGHT.wxG.value.set(B.weathering ?? 0.6, B.precip === 'rain' ? 1 : B.damp || 0, B.puddles ?? 0.6, 0);
    const hz = B.haze || [0, 0, 0]; LIGHT.fogX.value.set(hz[0], hz[1], hz[2] || 0, B.air ?? 0.3 / (B.fogFar || 260));
    THREE.UniformsLib.kysPost.bloom.value.set(Math.min(0.64, Math.max(0.42, 0.72 * bright)), 0);
    if (wxOn && !headless) { LIGHT.wear.value = wearTex();
      // what lies on this map's surfaces (a map can say so in B.settle = [colour, amount, roughness] and B.moss): snow where it snows, sand over a desert floor, a little of the ground's dust anywhere else
      const fm = MATS[B.floorMat] || MATS.sand, snowy = B.floorMat === 'snow' || (B.motes && B.motes.kind === 'snow') || B.precip === 'snow';
      const st = B.settle || (snowy ? [0xeef2f8, 0.9, 0.6] : B.floorMat === 'sand' ? [(fm.c[0] << 16) | (fm.c[1] << 8) | fm.c[2], 0.32, 0.95] : [B.floorMat === 'dirt' ? 0x9c8a74 : 0x8e877c, 0.15, 0.95]);
      _wc.set(st[0]); LIGHT.depC.value.set(_wc.r, _wc.g, _wc.b, st[2]); LIGHT.depG.value.set(st[1], B.moss ?? (snowy ? 0 : (B.damp || 0) > 0.3 || B.precip === 'rain' ? 0.7 : (B.weathering ?? 0.6) > 0.8 ? 0.3 : 0.12), st[1] > 0.25 ? 1 : 0, 0);
      { const e = B.floorMat === 'grass' ? MATS.dirt.c : B.floorMat === 'snow' ? [150, 150, 152] : fm.c; LIGHT.dirtC.value.setRGB((e[0] * 0.5 + 40) / 255, (e[1] * 0.5 + 34) / 255, (e[2] * 0.5 + 28) / 255, THREE.SRGBColorSpace); } } };   // (a lawn splashes soil, not green; under snow it is grit)
  // is the sun hitting this point? (CPU side of the same bake: the first-person arms darken in the shade)
  const sunAt = (x, y, z) => {
    const tx = Math.min(TW - 1, Math.max(0, Math.floor(x * K))), tz = Math.min(TD - 1, Math.max(0, Math.floor(z * K)));
    const sh = bake[(tz * TW + tx) * 4] / 255 * 16 - 2; return Math.min(1, Math.max(0, (y - sh + 0.05) / 0.2));
  };
  // --- light probes: what lights players and props. A probe every 2 m at chest height stores how much open sky it
  // sees (16 directions, horizon found by marching the baked heights, roofs included: deep in a tunnel the ambient
  // drops) and the colour bounced up from the sunlit floor around it. Dynamic objects read it with bilinear
  // interpolation in their shader, so a player walking from the sun into a doorway darkens and tints smoothly.
  const probesOn = opt.probes ?? !headless;
  const PS = 2, PW = Math.ceil(w / PS) + 1, PD = Math.ceil(d / PS) + 1, probes = new Uint8Array(PW * PD * 4), pOk = new Uint8Array(PW * PD);
  const floorOf = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z); let lo = Infinity; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const v = topR(ix + a + 0.5, iz + b + 0.5); if (v < lo) lo = v; } return lo; };
  if (probesOn) {
    const DIRS = 16, sky = LIGHT.skyCol.value, gnd = LIGHT.gndCol.value, sun = LIGHT.sunCol.value;
    for (let j = 0; j < PD; j++) for (let i = 0; i < PW; i++) {
      const px = Math.min(w - 0.5, Math.max(0.5, i * PS)), pz = Math.min(d - 0.5, Math.max(0.5, j * PS)), fl = floorOf(px, pz);
      if (topR(px, pz) > fl + 1.6) continue;   // inside a wall: filled from its neighbours below
      const y = fl + 1.2;
      let open = 0;
      for (let k = 0; k < DIRS; k++) {
        const a = k / DIRS * 6.2832, dx = Math.cos(a), dz = Math.sin(a); let hz = 0;
        for (let t = 0.5; t < 24; t += t < 4 ? 0.5 : 1) { const e = (occAt(px + dx * t, pz + dz * t) - y) / t; if (e > hz) hz = e; }
        open += 1 - hz / Math.hypot(1, hz);   // 1 - sin(horizon elevation)
      }
      open /= DIRS;
      // bounce: the floor's colour within ~3 m, weighted by how much sun lands on it
      let br = 0, bg = 0, bb = 0, n = 0;
      for (let b = -3; b <= 3; b += 1.5) for (let a = -3; a <= 3; a += 1.5) { const c = albedo(px + a, pz + b), sv = sunAt(px + a, topR(px + a, pz + b) + 0.05, pz + b); br += c[0] / 255 * sv; bg += c[1] / 255 * sv; bb += c[2] / 255 * sv; n++; }
      br /= n; bg /= n; bb /= n;
      // relative to the plain hemisphere light the shader already applies: ambient scales with openness (never fully
      // black: light still bounces in), plus a warm/cool bounce tint
      const sk = 0.45 + 0.45 * open, bounce = 0.32 * (sun.r + sun.g + sun.b) / 3 / Math.max(0.05, (sky.r + gnd.r) / 2);
      const o = (j * PW + i) * 4, enc2 = (v) => Math.max(0, Math.min(255, Math.round(v / 2 * 255)));
      probes[o] = enc2(sk + br * bounce * 0.5); probes[o + 1] = enc2(sk + bg * bounce * 0.5); probes[o + 2] = enc2(sk + bb * bounce * 0.5); probes[o + 3] = 255; pOk[j * PW + i] = 1;
    }
    for (let pass = 0; pass < 4; pass++) for (let j = 0; j < PD; j++) for (let i = 0; i < PW; i++) {   // fill wall probes from open neighbours
      const q = j * PW + i; if (pOk[q]) continue; let r = 0, g = 0, b = 0, n = 0;
      for (let b2 = -1; b2 <= 1; b2++) for (let a2 = -1; a2 <= 1; a2++) { const ii = i + a2, jj = j + b2; if (ii < 0 || jj < 0 || ii >= PW || jj >= PD) continue; const qq = jj * PW + ii; if (pOk[qq] !== 1) continue; r += probes[qq * 4]; g += probes[qq * 4 + 1]; b += probes[qq * 4 + 2]; n++; }
      if (n) { probes[q * 4] = r / n; probes[q * 4 + 1] = g / n; probes[q * 4 + 2] = b / n; probes[q * 4 + 3] = 255; pOk[q] = 2; }
    }
    for (let q = 0; q < PW * PD; q++) { if (!pOk[q]) { probes[q * 4] = probes[q * 4 + 1] = probes[q * 4 + 2] = 128; probes[q * 4 + 3] = 255; } else if (pOk[q] === 2) pOk[q] = 1; }
  }
  const probeTex = new THREE.DataTexture(probes, PW, PD, THREE.RGBAFormat, THREE.UnsignedByteType);
  probeTex.magFilter = probeTex.minFilter = THREE.LinearFilter; probeTex.needsUpdate = true;
  // the CPU side (first-person arms and gun): the same bilinear interpolation, as an [r, g, b] ambient multiplier
  const probeAt = (x, z, out = [1, 1, 1]) => {
    if (!probesOn) { out[0] = out[1] = out[2] = 1; return out; }
    const fx = Math.min(PW - 1.001, Math.max(0, x / PS)), fz = Math.min(PD - 1.001, Math.max(0, z / PS)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    for (let c = 0; c < 3; c++) {
      const p = (ii, jj) => probes[(jj * PW + ii) * 4 + c];
      out[c] = ((p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v) / 255 * 2;
    }
    return out;
  };
  // swap in the offline bake (gzipped RGBA, same layout as the quick one at its own resolution)
  if (pre && pre.enc === 'pd1' && !headless && typeof DecompressionStream !== 'undefined') {
    fetch(pre.file).then((r) => (r.ok ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : null)).then((buf) => {
      if (gone || !buf || buf.byteLength !== pre.TW * pre.TD * 4) return;   // the map was already left: nothing to light
      const src = new Uint8Array(buf), n = pre.TW * pre.TD; bake = new Uint8Array(n * 4); K = pre.K; TW = pre.TW; TD = pre.TD;
      for (let c = 0; c < 4; c++) for (let y = 0; y < TD; y++) { let v = 0; const o = c * n + y * TW; for (let x = 0; x < TW; x++) { v = (v + src[o + x]) & 255; bake[(y * TW + x) * 4 + c] = v; } }   // undo planar + row-delta
      const old = bakeTex; bakeTex = new THREE.DataTexture(bake, TW, TD, THREE.RGBAFormat, THREE.UnsignedByteType);
      bakeTex.magFilter = bakeTex.minFilter = THREE.LinearFilter; bakeTex.needsUpdate = true;
      if (LIGHT.shTex.value === old) LIGHT.shTex.value = bakeTex;   // this map is on screen: switch now (otherwise useLight() picks it up)
      old.dispose();
    }).catch(() => { /* keep the quick bake */ });
  }
  const useProbes = () => { LIGHT.prTex.value = probeTex; LIGHT.prInfo.value.set(1 / (PS * PW), 1 / (PS * PD), probesOn ? 1 : 0, 0); };
  const useLight0 = useLight;
  useLight = () => { useLight0(); useProbes(); };
  useLight();

  const group = new THREE.Group(); scene.add(group);
  // surfaces: the painted photo maps shipped with the game (texgen.py): colour on every setting; from Medium up also a
  // normal + roughness map (light catches every brick and plank, smooth things shine), on High and Ultra 1024 px with a
  // fine detail layer up close. While they download, the quick in-browser painter fills in, so the map is never blank.
  // tier switches (graphics.js worldOpts); the old quality-number rules when called without them (tests, menu pictures)
  const texSize = opt.texSize || (quality >= 1.5 ? 1024 : 512), nmOn = opt.normalMaps ?? quality >= 1, macroOn = opt.macro ?? quality >= 0.75;
  const aniso = opt.texSize ? Math.max(1, opt.aniso || 1) : Math.min(quality >= 2 ? 16 : quality >= 1.5 ? 8 : quality >= 1 ? 4 : 1, opt.aniso || 1);
  const txQ = (opt.nearestMip ?? quality < 0.75) ? 0.5 : 1, dynSh = opt.dynShadows || 0;
  const texCache = {}, txUsed = new Set(), own = [];   // own: textures and materials only this build uses (dispose() frees them)
  const matTex = (k) => {
    if (texCache[k]) return texCache[k];
    const sf = surface(k, 128, false), mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (txQ < 0.75) t.minFilter = THREE.LinearMipmapNearestFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    return (texCache[k] = { map: mk(sf.map, true), bump: null });
  };
  // every material joins the slot of the photo set it shows (PH can rename the set, set its tile size and tint it; a
  // ceiling asks under '^' + material first, so a map can put a different set overhead than underfoot). The pictures
  // themselves stream in afterwards (startTx below).
  const slots = new Map(), slotOf = (set) => { let sl = slots.get(set); if (!sl) slots.set(set, (sl = { set, area: 0, hero: false, mats: [] })); return sl; };
  const phOf = (k, alt) => (alt && PH[alt]) || PH[k], setOf = (k, alt) => { const ph = phOf(k, alt); return ph ? ph[0] : k; };
  const photo = (mat, k, alt) => {
    const ph = phOf(k, alt), sl = slotOf(ph ? ph[0] : k); sl.mats.push(mat);
    if (ph) { sl.hero = true; if (ph[2] != null && mat.uniforms) { const t = ph[2]; if (Array.isArray(t)) mat.uniforms.tint.value.setRGB(t[0], t[1], t[2]); else mat.uniforms.tint.value.set(t); } }   // [r, g, b] may pass 1: a scan darker than the colour it replaces
    if (mat.uniforms && mat.uniforms.hOn) mat.uniforms.hOn.value = sl.set.startsWith('sc_') ? 1 : 0;   // a scanned set's colour file carries its height
  };
  const detailT = (opt.detail ?? quality >= 1.5) ? flatNormal() : null;
  const worldMat = (k, alt) => {
    if (headless) return new THREE.MeshBasicMaterial();   // simulations without a browser: geometry only
    const M = MATS[k], t = matTex(k);
    if (M.glow) { const m = new THREE.MeshBasicMaterial({ map: t.map }); photo(m, k, alt); return m; }
    const m = fastMat({ map: t.map, nmap: nmOn ? flatNormal() : null, detail: detailT, macro: macroOn, shadows: dynSh, weather: wxOn ? WX[k] || WX_DEF : null, stoch: !!M.st, wear: WY[k], worn: WC[k], lamps: !!lampT, vlamp: !!lampV,
      relief: (opt.relief ?? quality >= 2) && RELIEF_M[k] && setOf(k, alt).startsWith('sc_') ? RELIEF_M[k] / ((alt && PH[alt] ? PH[alt][1] : tileOf2(k)) || 2) : 0 });
    if (nmOn) m.uniforms.nOn.value = 0;
    photo(m, k, alt);
    return m;
  };
  // fair2: a big face where a lamp's light varies is cut into cells of about a metre and a quarter (FINE_M) whose corners each read the bake where they
  // stand (vLamp, fine): carried by four corners, the stadium lamp's pool lit a whole triangle of the 20 m road, its left side a straight diagonal (the
  // quad's split). Vertices only where a lamp reaches; no extra draws. Unlit or evenly lit faces keep their four corners.
  const FINE_M = 1.25, lampSplit = (g) => {
    const L = lampV, LW = L.LW, LD = L.LD, G = LW / w, P = g.pos, nq = P.length / 12, lit = (x, z) => { const k = (Math.min(LD - 1, Math.max(0, Math.floor(z * G))) * LW + Math.min(LW - 1, Math.max(0, Math.floor(x * G)))) * 4; return Math.max(L.data[k], L.data[k + 1], L.data[k + 2]); };
    let pos = null, uv, edge, idx, fine; const V = new Float64Array(12), T = new Float64Array(8), Ee = new Float64Array(8);
    for (let q = 0; q < nq; q++) {
      const o = q * 12, bx = P[o + 3] - P[o], by = P[o + 4] - P[o + 1], bz = P[o + 5] - P[o + 2], dx = P[o + 9] - P[o], dy = P[o + 10] - P[o + 1], dz = P[o + 11] - P[o + 2], lb = Math.hypot(bx, by, bz), ld = Math.hypot(dx, dy, dz);
      let nb = 0, nd = 0, nx0 = 0, nz0 = 0;
      if (Math.max(lb, ld) > 4) { let nx = by * dz - bz * dy, nz = bx * dy - by * dx; const nl = Math.hypot(nx, bz * dx - bx * dz, nz) || 1; nx /= nl; nz /= nl; nx0 = nx; nz0 = nz;
        const mb = Math.min(24, Math.ceil(lb / FINE_M)), md = Math.min(24, Math.ceil(ld / FINE_M)), at = (u, v) => lit(P[o] + bx * u + dx * v + nx * 0.3, P[o + 2] + bz * u + dz * v + nz * 0.3);
        // split only where the four corners' two triangles would miss the bake by 10 of 255 or more (a lamp's pool inside the face; an evenly lit room keeps four corners)
        const iu = Math.min(0.5, 0.75 / lb), iv = Math.min(0.5, 0.75 / ld), c0 = at(iu, iv), c1 = at(1 - iu, iv), c2 = at(1 - iu, 1 - iv), c3 = at(iu, 1 - iv); let err = 0;
        for (let i = 0; i <= mb && err < 10; i++) for (let j = 0; j <= md; j++) { const u = i / mb, v = j / md, tri = u >= v ? c0 + u * (c1 - c0) + v * (c2 - c1) : c0 + u * (c2 - c3) + v * (c3 - c0); err = Math.max(err, Math.abs(at(u, v) - tri)); }
        if (err >= 10) { nb = mb; nd = md; } }
      let us = null, vs = null;
      if (nb) {   // cut lines only across the lit part (a column or row of cells every line of which reads under 3 stays one span: no T-junctions, a third of the cells)
        const cols = new Uint8Array(nb + 1), rows = new Uint8Array(nd + 1);
        for (let i = 0; i <= nb; i++) for (let j = 0; j <= nd; j++) if (lit(P[o] + bx * i / nb + dx * j / nd + nx0 * 0.3, P[o + 2] + bz * i / nb + dz * j / nd + nz0 * 0.3) >= 3) { cols[i] = 1; rows[j] = 1; }
        const keep = (a, n) => { const out = [0]; for (let i = 1; i < n; i++) if (a[i - 1] || a[i] || a[i + 1]) out.push(i / n); out.push(1); return out; };
        us = keep(cols, nb); vs = keep(rows, nd); }
      if (!nb && !pos) continue;
      if (!pos) { pos = P.slice(0, o); uv = g.uv.slice(0, q * 8); edge = g.edge.slice(0, q * 8); idx = g.idx.slice(0, q * 6); fine = new Array(q).fill(0); }
      if (!nb) { const b0 = pos.length / 3; for (let k = 0; k < 12; k++) pos.push(P[o + k]); for (let k = 0; k < 8; k++) { uv.push(g.uv[q * 8 + k]); edge.push(g.edge[q * 8 + k]); } idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); fine.push(0); continue; }
      for (let k = 0; k < 12; k++) V[k] = P[o + k]; for (let k = 0; k < 8; k++) { T[k] = g.uv[q * 8 + k]; Ee[k] = g.edge[q * 8 + k]; }
      const bil = (A, n, u, v, out) => { for (let k = 0; k < n; k++) out.push((1 - u) * (1 - v) * A[k] + u * (1 - v) * A[n + k] + u * v * A[2 * n + k] + (1 - u) * v * A[3 * n + k]); };
      for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < us.length; i++) { const b0 = pos.length / 3;
        for (const [u, v] of [[us[i], vs[j]], [us[i + 1], vs[j]], [us[i + 1], vs[j + 1]], [us[i], vs[j + 1]]]) { bil(V, 3, u, v, pos); bil(T, 2, u, v, uv); bil(Ee, 2, u, v, edge); }
        idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); fine.push(1); }
    }
    if (pos) { g.pos = pos; g.uv = uv; g.edge = edge; g.idx = idx; g.fine = fine; }
  };
  const vLamp = (pos, nv, fine = null) => {
    const L = lampV, LW = L.LW, LD = L.LD, G = LW / w, out = new Uint8Array(pos.length), A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3(), Nn = new THREE.Vector3(), acc = [0, 0, 0];
    const read = (x, z) => { const tx = Math.min(LW - 1, Math.max(0, Math.floor(x * G))), tz = Math.min(LD - 1, Math.max(0, Math.floor(z * G))), k = (tz * LW + tx) * 4; return k; };
    const bil = (x, z, c) => { const fx = Math.min(LW - 1.001, Math.max(0, x * G - 0.5)), fz = Math.min(LD - 1.001, Math.max(0, z * G - 0.5)), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, k = (iz * LW + ix) * 4 + c, D = L.data;   // (texel centres: a fine face's corners read it smoothly)
      return (D[k] * (1 - u) + D[k + 4] * u) * (1 - v) + (D[k + LW * 4] * (1 - u) + D[k + LW * 4 + 4] * u) * v; };
    for (let q = 0; q + nv * 3 <= pos.length; q += nv * 3) {
      A.fromArray(pos, q); Bv.fromArray(pos, q + 3).sub(A); C.fromArray(pos, q + (nv - 1) * 3).sub(A); Nn.crossVectors(Bv, C); if (Nn.lengthSq() < 1e-12) continue; Nn.normalize();
      const nb = Math.min(12, Math.max(1, Math.round(Bv.length()))), nc = Math.min(12, Math.max(1, Math.round(C.length()))); acc[0] = acc[1] = acc[2] = 0; let n = 0, top = 0;
      for (let i = 0; i < nb; i++) for (let j = 0; j < nc; j++) { const u = (i + 0.5) / nb, v = (j + 0.5) / nc, x = A.x + Bv.x * u + C.x * v + Nn.x * 0.3, z = A.z + Bv.z * u + C.z * v + Nn.z * 0.3, k = read(x, z);
        acc[0] += L.data[k]; acc[1] += L.data[k + 1]; acc[2] += L.data[k + 2]; top += L.data[k + 3]; n++; }
      top = top / n / 255 * 16;
      // phone7: a big face (a merged street or floor rectangle, up to a chunk across) takes its light at each corner, from the metre and a half inside it,
      // not the whole face's mean: one street lamp's pool was spread over a 20 m block of road as an even wash with a hard edge, so a weak phone saw a
      // lit street where every other tier draws a dark one with a pool (soldiers stood out against it two to three times as much)
      const big = Math.max(Bv.length(), C.length()) > 4, cx0 = A.x + (Bv.x + C.x) / 2, cz0 = A.z + (Bv.z + C.z) / 2, fq = fine && fine[q / (nv * 3)];
      for (let v = 0; v < nv; v++) { const o = q + v * 3, x = pos[o], y = pos[o + 1], z = pos[o + 2], lh = y - topR(x + Nn.x * 0.3, z + Nn.z * 0.3), cut = lh > top + 0.1 ? 0 : 1 - 0.6 * Math.min(1, Math.max(0, (lh - 2.5) / 4.5));
        if (fq) { const px = x + Nn.x * 0.3, pz = z + Nn.z * 0.3; for (let c = 0; c < 3; c++) out[o + c] = Math.round(bil(px, pz, c) * cut); continue; }   // fair2: a cell of a split face: the bake where this corner stands
        if (big) { const dx = cx0 - x, dz = cz0 - z, dl = Math.hypot(dx, dz) || 1, px = x + dx / dl * 0.75 + Nn.x * 0.3, pz = z + dz / dl * 0.75 + Nn.z * 0.3; let c0 = 0, c1 = 0, c2 = 0, m = 0;
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = read(px + i * 0.6, pz + j * 0.6); c0 += L.data[k]; c1 += L.data[k + 1]; c2 += L.data[k + 2]; m++; }
          out[o] = Math.round(c0 / m * cut); out[o + 1] = Math.round(c1 / m * cut); out[o + 2] = Math.round(c2 / m * cut); continue; }
        for (let c = 0; c < 3; c++) out[o + c] = Math.round(acc[c] / n * cut); }
    }
    return new THREE.BufferAttribute(out, 3, true);
  };
  const matCache = new Map(), matFor = (k) => { if (!matCache.has(k)) matCache.set(k, k === 'glassdark' ? fastMat({ color: 0x1c2328, macro: false }) : k === 'glasswarm' || k === 'glasssky' ? glowGlass(k) : k.includes(':') ? worldMat(...k.split(':')) : worldMat(k)); return matCache.get(k); };   // 'snow:slush': a surface drawn with the map's B.photos.slush (its own tint), behaving as snow
  // interior.js windows: lit from inside after dark (the room's lamp colour, seen from out of doors), or the day's sky seen from inside
  const glowGlass = (k) => { const lc = B.lampColor || [1, 0.78, 0.5], c = k === 'glasswarm' ? new THREE.Color(lc[0] * 0.9, lc[1] * 0.75, lc[2] * 0.6) : new THREE.Color(B.fog ?? 0xc8d4e0).multiplyScalar(0.95); const m = new THREE.MeshBasicMaterial({ color: c }); own.push(m); return m; };
  const chunks = [], joinQ = new Map();
  const addChunk = (bg, k) => { bg.computeBoundingSphere(); bg.computeBoundingBox(); const mesh = new THREE.Mesh(bg, matFor(k)); mesh.matrixAutoUpdate = false; group.add(mesh); chunks.push(mesh); };
  for (const g of geo.values()) {
    if (lampV) lampSplit(g);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    bg.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    if (wxOn && !headless) bg.setAttribute('edge', new THREE.Float32BufferAttribute(g.edge, 2));
    bg.setIndex(g.idx); bg.computeVertexNormals();
    if (lampV) bg.setAttribute('vlamp', vLamp(g.pos, 4, g.fine));
    if (opt.joinChunks) { const k2 = MAT_LIST[g.m] + '|' + (g.k0 % 10000); (joinQ.get(k2) || joinQ.set(k2, []).get(k2)).push(bg); } else addChunk(bg, MAT_LIST[g.m]);
  }
  for (const [key, list] of extra) { const mg = mergeGeos(list); if (lampV) mg.setAttribute('vlamp', vLamp(mg.attributes.position.array, 3)); list.forEach((g) => g.dispose());
    if (opt.joinChunks) { if (wxOn && !headless) mg.setAttribute('edge', new THREE.Float32BufferAttribute(new Float32Array(mg.attributes.position.count * 2), 2)); (joinQ.get(key) || joinQ.set(key, []).get(key)).push(mg); } else addChunk(mg, key.split('|')[0]); }
  // phones (opt.joinChunks): a material's surfaces and its set dressing in the same tile are one draw, not two (the dressing has no
  // wall-edge heights: zeros, which is what the shader reads where the attribute is missing anyway)
  for (const [key, list] of joinQ) { if (list.length === 1) { addChunk(list[0], key.split('|')[0]); continue; } const j = joinIndexed(list); list.forEach((x) => x.dispose()); addChunk(j, key.split('|')[0]); }
  // near chunks first (call every frame with the camera): cheap, and it lets the GPU skip pixels hidden behind them
  const sortChunks = (cam) => { const p = cam.position; for (const c of chunks) { const s2 = c.geometry.boundingSphere; c.renderOrder = Math.floor(Math.max(0, Math.hypot(s2.center.x - p.x, s2.center.z - p.z) - s2.radius) / 4); } };
  // roofs over buildings (look only: walls are too tall to climb)
  const roofM = worldMat('roof'), ceilM = COPIED.has(def.id) || AS_LIVE.has(def.id) ? null : worldMat('plaster', '^plaster');   // the underside of a tiled roof is a plaster ceiling (it was roof tiles from inside too). phone5: every tier: Performance / Potato (weak Android) showed the red-brown tiles overhead, read as stretched dark wood; one more draw where a map has plain roofs. phone6: not on the ten copied maps, whose roofs live showed as dark red tiles from below too (Nuke's alcove went flat plaster)
  const roofMats = new Map(), roofMat = (rm) => roofMats.get(rm) || (roofMats.set(rm, own[own.push(worldMat(rm, '^' + rm)) - 1]), roofMats.get(rm));   // one material per named roof kind (it was one per roof)
  const roofParts = new Map(), roofLog = [], roofs = B.roofs || [], covered = (r) => !r[5] && roofs.some((o) => o[5] && o[5] !== 'roof' && o[0] === r[0] && o[1] === r[1] && o[2] === r[2] && o[3] === r[3] && o[4] === r[4]);
  for (const R of roofs) {
    if (covered(R)) continue;   // a house's own tiled roof with a metal or concrete one laid exactly over it: only the named one is drawn (the two flickered through each other)
    const [x0, z0, x1, z1, rh, rm] = R;
    const ov = rm ? 0 : 0.6, rw = x1 - x0 + ov, rd = z1 - z0 + ov, rg = new THREE.BoxGeometry(rw, 0.3, rd), r = { material: rm && rm !== 'roof' ? roofMat(rm) : roofM };   // (a roof named 'roof' is the plain one: maps lay it over a house's own roof, and the two must look the same from below)
    // the texture repeats at its real size (it was one copy stretched over the whole roof: a 60 m ceiling showed one giant blurred crack) (the club keeps live's one copy: its dark red ceiling pattern)
    if (!AS_LIVE.has(def.id)) { const uv = rg.attributes.uv, k = 1 / (PH['^' + rm] ? PH['^' + rm][1] : tileOf2(rm || 'roof')), su = [rd, rd, rw, rw, rw, rw], sv = [0.3, 0.3, rd, rd, 0.3, 0.3]; for (let i = 0; i < uv.count; i++) { const f = i >> 2; uv.setXY(i, uv.getX(i) * su[f] * k, uv.getY(i) * sv[f] * k); } }
    if (!headless) { const plain = !rm || rm === 'roof'; slotOf(plain ? 'roof' : setOf(rm, '^' + rm)).area += rw * rd; if (plain && ceilM) slotOf(setOf('plaster', '^plaster')).area += rw * rd; }
    const ceil = (!rm || rm === 'roof') && ceilM;   // +x -x +y | -y | +z -z: the underside (indices 18-24) is the plaster ceiling
    rg.translate((x0 + x1) / 2, rh + 0.15, (z0 + z1) / 2);
    if (lampV) {   // Performance tiers: the ceiling takes its room's lamp light (it was a black lid over every lit room)
      const L = lampV, G = L.LW / w, acc = [0, 0, 0]; let n = 0;
      for (let z = z0 + 0.5; z < z1; z += 1) for (let x = x0 + 0.5; x < x1; x += 1) { const k = (Math.min(L.LD - 1, Math.floor(z * G)) * L.LW + Math.min(L.LW - 1, Math.floor(x * G))) * 4; acc[0] += L.data[k]; acc[1] += L.data[k + 1]; acc[2] += L.data[k + 2]; n++; }
      const ps = rg.attributes.position, nr = rg.attributes.normal, va = new Uint8Array(ps.count * 3);
      for (let i = 0; i < ps.count; i++) if (nr.getY(i) < -0.5) for (let c = 0; c < 3; c++) va[i * 3 + c] = Math.round(acc[c] / Math.max(1, n) * 0.7);
      rg.setAttribute('vlamp', new THREE.BufferAttribute(va, 3, true));
    }
    const put = (m, g) => { const l = roofParts.get(m); if (l) l.push(g); else roofParts.set(m, [g]); };
    { let um = 0; const uv = rg.attributes.uv; for (let i = 0; i < uv.count; i++) um = Math.max(um, uv.getX(i)); roofLog.push({ w: rw, d: rd, kind: rm || 'roof', ceil: !!ceil, uvMax: um }); }   // (what the tests read: the roofs are joined below)
    if (ceil) { put(roofM, faceSub(rg, [[0, 18], [24, 36]])); put(ceilM, faceSub(rg, [[18, 24]])); rg.dispose(); } else put(r.material, rg);
  }
  // every roof of one material in one mesh (they were a mesh each, the plain ones two draws: tiles and ceiling; Barracks has twelve)
  for (const [m, list] of roofParts) { const g = joinGeos(list); list.forEach((x) => x.dispose()); g.computeBoundingSphere(); own.push(g); const r = new THREE.Mesh(g, m); r.name = 'roofs'; r.userData.ceiling = m === ceilM; r.userData.roofs = roofLog; r.matrixAutoUpdate = false; group.add(r); }

  // the lamps in lit rooms: a flat shade under the ceiling, brighter than white so it glows in the composite
  if (fixtures.length) { const lc = B.lampColor || [1, 0.78, 0.5], fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(lc[0] * 2.2, lc[1] * 2.2, lc[2] * 2.2), fog: false }), fg = new THREE.BoxGeometry(0.5, 0.06, 0.5); own.push(fm, fg);
    // all of a map's fixtures in one mesh: one draw, not one per lamp (Mansion has dozens; each was a draw call of 12 triangles)
    const bp = fg.attributes.position.array, bi = fg.index.array, nv = bp.length / 3, pos = new Float32Array(bp.length * fixtures.length), idx = new (nv * fixtures.length > 65535 ? Uint32Array : Uint16Array)(bi.length * fixtures.length);
    fixtures.forEach(([x, y, z], k) => { for (let i = 0; i < nv; i++) { pos[(k * nv + i) * 3] = bp[i * 3] + x; pos[(k * nv + i) * 3 + 1] = bp[i * 3 + 1] + y; pos[(k * nv + i) * 3 + 2] = bp[i * 3 + 2] + z; } for (let i = 0; i < bi.length; i++) idx[k * bi.length + i] = bi[i] + k * nv; });
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setIndex(new THREE.BufferAttribute(idx, 1)); mg.computeBoundingSphere(); own.push(mg);
    const f = new THREE.Mesh(mg, fm); f.name = 'lampFixtures'; f.userData.at = fixtures.map(([x, y, z]) => [x, z]); f.matrixAutoUpdate = false; f.updateMatrix(); group.add(f); }
  // --- signs (text painted onto a board) ---
  const boardM = worldMat('darkwood');
  for (const s0 of B.signs) {
    // a sign hung in a doorway's slot would sit inside the wall now drawn over the door (it vanished on the dressed tiers):
    // it moves out to that wall's face on the side it faces
    let s = s0; for (const o of heads) if (Math.abs(s.x - o.cx) < o.sx / 2 && Math.abs(s.z - o.cz) < o.sz / 2 && s.y > o.y0 && s.y < o.y1) {
      const nx = Math.sin(s.rot), nz = Math.cos(s.rot); s = { ...s0 };
      if (Math.abs(nx) > 0.5) s.x = o.cx + Math.sign(nx) * (o.sx / 2 + 0.04); if (Math.abs(nz) > 0.5) s.z = o.cz + Math.sign(nz) * (o.sz / 2 + 0.04); break; }
    const cw = 256, ch = Math.max(32, Math.round(256 * s.h / s.w));
    const c = E.tex.canvas(cw, ch, (g) => {
      g.fillStyle = s.bg; g.fillRect(0, 0, cw, ch); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6; g.strokeRect(3, 3, cw - 6, ch - 6);
      g.fillStyle = s.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      const lines = String(s.text).split('\n'); let fs = Math.min(ch / (lines.length + 0.6), 44);
      g.font = `900 ${fs}px system-ui,sans-serif`;
      while (lines.some((l) => g.measureText(l).width > cw - 16) && fs > 9) { fs -= 1; g.font = `900 ${fs}px system-ui,sans-serif`; }
      lines.forEach((l, k) => g.fillText(l, cw / 2, ch / 2 + (k - (lines.length - 1) / 2) * fs * 1.08));
      const gr = g.createLinearGradient(0, 0, cw, ch); if (gr) { gr.addColorStop(0, 'rgba(255,255,255,.06)'); gr.addColorStop(1, 'rgba(0,0,0,.18)'); g.fillStyle = gr; g.fillRect(0, 0, cw, ch); }
    });
    const t = headless ? null : new THREE.CanvasTexture(c); if (t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; own.push(t); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), headless ? new THREE.MeshBasicMaterial() : fastMat({ map: t, macro: false, side: THREE.DoubleSide })); own.push(m.material);
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.rot; group.add(m);
    const bd = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.12, s.h + 0.12, 0.05), boardM);
    bd.position.set(s.x - Math.sin(s.rot) * 0.03, s.y, s.z - Math.cos(s.rot) * 0.03); bd.rotation.y = s.rot; group.add(bd);
  }

  // --- collision helpers ---
  const R = PHYS.radius;
  // highest floor under a circle that's within stepping reach of the feet (what you stand on)
  const groundAt = (x, z, feet, r = R) => {
    let g = -50;
    // standing on a ramp you stand on the slope under you. Each ramp cell used to answer with its nearest point, and the
    // flat at the top counted too, so a ramp walked like a staircase: level for 40 cm, then a drop of up to 20 cm.
    const oi = idx(Math.floor(x), Math.floor(z)), own = oi < 0 ? -1 : rid[oi], lip = own >= 0 ? Math.max(ramps[own].h0, ramps[own].h1) : 0, here = own >= 0 ? slope(own, x, z) : 0;
    for (let zz = Math.floor(z - r); zz <= Math.floor(z + r); zz++) for (let xx = Math.floor(x - r); xx <= Math.floor(x + r); xx++) {
      let hh;
      if (own >= 0) { const i = idx(xx, zz), q = i < 0 ? -2 : rid[i]; hh = q === own || (q === -1 && Math.abs(h[i] - lip) < 0.011) ? here : cellTop(xx, zz, x, z); } else hh = cellTop(xx, zz, x, z);
      if (hh <= feet + PHYS.step + 1e-3 && hh > g) g = hh;
    }
    return g;
  };
  // move a circle (feet at y) by dx,dz, sliding along walls; anything higher than feet+step blocks
  const move = (p, dx, dz, r = R, step = PHYS.step) => {
    const lim = p.y + step + 1e-3;
    const tryAxis = (ax) => {
      const nx = ax === 0 ? p.x + dx : p.x, nz = ax === 1 ? p.z + dz : p.z;
      for (let zz = Math.floor(nz - r); zz <= Math.floor(nz + r); zz++) for (let xx = Math.floor(nx - r); xx <= Math.floor(nx + r); xx++) {
        if (cellTop(xx, zz, nx, nz) > lim) {
          if (ax === 0) p.x = dx > 0 ? Math.min(nx, xx - r - 1e-4) : Math.max(nx, xx + 1 + r + 1e-4); else p.z = dz > 0 ? Math.min(nz, zz - r - 1e-4) : Math.max(nz, zz + 1 + r + 1e-4);
          return false;
        }
      }
      if (ax === 0) p.x = nx; else p.z = nz;
      return true;
    };
    const bx = tryAxis(0), bz = tryAxis(1);
    return bx && bz;
  };
  const lavaAt = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); return i >= 0 && flag[i] === 3; };

  // --- raycast through the height grid (2D DDA), returns the first solid hit; pen() continues through thin walls ---
  // o, dir: {x,y,z}; dir normalised. returns {t, x, z, m} or null
  const ray = (o, dr, maxT, fromT = 0) => {
    let t = fromT;
    let x = Math.floor(o.x + dr.x * t), z = Math.floor(o.z + dr.z * t);
    const sx = dr.x > 0 ? 1 : -1, sz = dr.z > 0 ? 1 : -1;
    const tdx = Math.abs(dr.x) < 1e-9 ? 1e9 : Math.abs(1 / dr.x), tdz = Math.abs(dr.z) < 1e-9 ? 1e9 : Math.abs(1 / dr.z);
    const px = o.x + dr.x * t, pz = o.z + dr.z * t;
    let tmx = Math.abs(dr.x) < 1e-9 ? 1e9 : t + ((sx > 0 ? x + 1 - px : px - x) * tdx);
    let tmz = Math.abs(dr.z) < 1e-9 ? 1e9 : t + ((sz > 0 ? z + 1 - pz : pz - z) * tdz);
    for (let n = 0; n < 600; n++) {
      const tExit = Math.min(tmx, tmz, maxT);
      const ci = idx(x, z), r = ci >= 0 ? rid[ci] : -1;
      const y0 = o.y + dr.y * t, y1 = o.y + dr.y * tExit;
      if (r < 0) {
        const hh = ci < 0 ? B.wallH : h[ci];
        if (y0 < hh) return { t, x, z, m: mat[ci] ?? 0, side: true };
        if (slabOn && ci >= 0 && slabHi[ci] > -99) {   // a wall over a doorway: its faces, its underside (under: the mark faces down), its top
          const lo = slabLo[ci], hi = slabHi[ci];
          if (y0 >= lo && y0 <= hi) { if (n) return { t, x, z, m: slabM[ci], side: true }; }   // (a jumping player's eye inside a head: his own cell lets the shot out)
          if (y0 < lo && y1 >= lo) return { t: (lo - o.y) / dr.y, x, z, m: slabM[ci], side: false, under: true };
          if (y0 > hi && y1 <= hi) return { t: (hi - o.y) / dr.y, x, z, m: slabM[ci], side: false };
        }   // (before the floor: the head is above it, so a ray falling through the cell meets the head first)
        if (y1 < hh) { const th = (hh - o.y) / dr.y; return { t: th, x, z, m: mat[ci] ?? 0, side: false }; }
      } else {   // a ramp: compare with the slope where the ray enters and leaves the cell
        const f0 = y0 - slope(r, o.x + dr.x * t, o.z + dr.z * t), f1 = y1 - slope(r, o.x + dr.x * tExit, o.z + dr.z * tExit);
        if (f0 < 0) return { t, x, z, m: mat[ci], side: true };
        if (f1 < 0) return { t: t + (tExit - t) * f0 / (f0 - f1), x, z, m: mat[ci], side: false };
      }
      if (tExit >= maxT) return null;
      if (tmx < tmz) { t = tmx; tmx += tdx; x += sx; } else { t = tmz; tmz += tdz; z += sz; }
    }
    return null;
  };
  // how far the ray stays inside solid after entering at t (for wall-bangs); Infinity for floors
  const thickness = (o, dr, t, maxLen = 3) => {
    if (!false && Math.abs(dr.y) > 0.9) return Infinity;
    for (let k = 0.05; k <= maxLen; k += 0.05) {
      const tt = t + k, px = o.x + dr.x * tt, py = o.y + dr.y * tt, pz = o.z + dr.z * tt;
      if (py >= topAt(px, pz)) { const i = idx(Math.floor(px), Math.floor(pz)); if (!slabOn || i < 0 || py < slabLo[i] || py > slabHi[i]) return k; }   // (inside a doorway's head counts as solid)
    }
    return Infinity;
  };
  const los = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz); if (L < 1e-3) return true; return !ray(a, { x: dx / L, y: dy / L, z: dz / L }, L); };

  // --- navigation: A* over cells; edges allowed when the height step is small ---
  const walk = new Uint8Array(w * d);
  for (let i = 0; i < w * d; i++) walk[i] = flag[i] === 2 ? 1 : 0;
  {  // keep only the floor bots can actually reach from the T spawn (drops crate tops, sealed rooms)
    const seen = new Uint8Array(w * d), st = [], s0 = B.spawns.T[0] || B.duel.T[0];
    if (s0) { const i0 = idx(Math.floor(s0[0]), Math.floor(s0[1])); if (i0 >= 0 && walk[i0]) { seen[i0] = 1; st.push(i0); } }
    while (st.length) {
      const c = st.pop(), cx = c % w, cz = (c / w) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = idx(cx + dx, cz + dz); if (n >= 0 && !seen[n] && walk[n] && Math.abs(h[n] - h[c]) <= PHYS.step + 0.02) { seen[n] = 1; st.push(n); } }
    }
    if (st.length === 0 && s0) for (let i = 0; i < w * d; i++) if (!seen[i]) walk[i] = 0;
  }
  const passable = (a, b) => walk[b] && Math.abs(h[a] - h[b]) <= PHYS.step + 0.02;
  const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  const gScore = new Float32Array(w * d), came = new Int32Array(w * d), stamp = new Uint32Array(w * d), closed = new Uint32Array(w * d);
  let gen = 1;
  const heap = { a: [], push(i, f) { const a = this.a; a.push([f, i]); let k = a.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (a[p][0] <= a[k][0]) break; [a[p], a[k]] = [a[k], a[p]]; k = p; } },
    pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === k) break; [a[m], a[k]] = [a[k], a[m]]; k = m; } } return top[1]; } };
  const nearestWalk = (x, z) => {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let r = 0; r < 6; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const i = idx(cx + dx, cz + dz); if (i >= 0 && walk[i]) return i; }
    return -1;
  };
  const path = (fx, fz, tx, tz, maxNodes = 9000) => {
    const s = nearestWalk(fx, fz), goal = nearestWalk(tx, tz); if (s < 0 || goal < 0) return null;
    gen++; heap.a.length = 0; stamp[s] = gen; gScore[s] = 0; came[s] = -1; heap.push(s, 0);
    const gx = goal % w, gz = (goal / w) | 0; let n = 0;
    while (heap.a.length && n++ < maxNodes) {
      const cur = heap.pop(); if (cur === goal) break;
      if (closed[cur] === gen) continue; closed[cur] = gen;
      const cx = cur % w, cz = (cur / w) | 0;
      for (const [dx, dz, c] of N8) {
        const nx = cx + dx, nz = cz + dz, ni = idx(nx, nz); if (ni < 0 || !passable(cur, ni)) continue;
        if (dx && dz && (!passable(cur, idx(cx + dx, cz)) || !passable(cur, idx(cx, cz + dz)))) continue;
        const g = gScore[cur] + c + (flag[ni] === 3 ? 30 : 0);
        if (stamp[ni] !== gen || g < gScore[ni]) { stamp[ni] = gen; gScore[ni] = g; came[ni] = cur; heap.push(ni, g + Math.hypot(nx - gx, nz - gz)); }
      }
    }
    if (stamp[goal] !== gen) return null;
    const out = []; for (let c = goal; c !== -1; c = came[c]) out.push([(c % w) + 0.5, ((c / w) | 0) + 0.5]);
    out.reverse();
    // string-pull: skip points while the straight walk between stays on passable ground
    const sm = [out[0]];
    let a = 0;
    while (a < out.length - 1) {
      let b = Math.min(out.length - 1, a + 12);
      while (b > a + 1 && !walkLine(out[a], out[b])) b--;
      sm.push(out[b]); a = b;
    }
    return sm;
  };
  const walkLine = (p, q) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / 0.35);
    let prev = idx(Math.floor(p[0]), Math.floor(p[1]));
    for (let k = 1; k <= n; k++) {
      const x = p[0] + (q[0] - p[0]) * k / n, z = p[1] + (q[1] - p[1]) * k / n;
      for (const [ox, oz] of [[0.43, 0.43], [-0.43, 0.43], [0.43, -0.43], [-0.43, -0.43]]) { const j = idx(Math.floor(x + ox), Math.floor(z + oz)); if (j < 0 || !walk[j] || Math.abs(h[j] - h[prev]) > PHYS.step + 0.02 || flag[j] === 3) return false; }
      prev = idx(Math.floor(x), Math.floor(z));
    }
    return true;
  };
  const randomIn = (rect, rnd = Math.random) => {
    for (let k = 0; k < 40; k++) { const x = rect[0] + rnd() * (rect[2] - rect[0]), z = rect[1] + rnd() * (rect[3] - rect[1]), i = idx(Math.floor(x), Math.floor(z)); if (i >= 0 && walk[i]) return [x, z]; }
    return [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2];
  };
  const zoneAt = (x, z) => { for (let k = B.zones.length - 1; k >= 0; k--) { const [n, x0, z0, x1, z1] = B.zones[k]; if (x >= x0 && x < x1 && z >= z0 && z < z1) return n; } return ''; };
  const inRect = (r, x, z) => !!r && x >= r[0] && x < r[2] && z >= r[1] && z < r[3];
  const siteAt = (x, z) => { for (const [n, r] of Object.entries(B.sites)) if (inRect(r, x, z)) return n; return ''; };

  // spawns never in each other's sight: a spawn that can see any enemy spawn (or a step either side of one) moves to the
  // nearest spot it can walk to from there (same floor, open ground, within 12 m) that can't. Otherwise a scoped
  // weapon got 1-5 free kills the moment the round went live.
  {
    slabOn = false;
    const eyeAt = (x, z) => ({ x, y: groundAt(x, z, 50) + 1.55, z });
    const enemyPts = (team) => B.spawns[team].flatMap(([x, z]) => [[x, z], [x + 1.5, z], [x - 1.5, z], [x, z + 1.5], [x, z - 1.5]]);
    const exposed = (x, z, foes) => foes.some(([fx, fz]) => los(eyeAt(x, z), eyeAt(fx, fz)));
    for (const team of ['T', 'CT']) {
      const foes = enemyPts(team === 'T' ? 'CT' : 'T'), taken = new Set(), got = [], room = (x, z) => got.every(([gx, gz]) => Math.hypot(gx - x, gz - z) >= 1.7);   // teammates start at least 1.7 m apart (nobody spawns with a shoulder filling your view)
      B.spawns[team] = B.spawns[team].map(([x, z, yaw]) => {
        if (!exposed(x, z, foes) && room(x, z)) { taken.add(Math.floor(x) + ',' + Math.floor(z)); got.push([x, z]); return [x, z, yaw]; }
        const sx = Math.floor(x), sz = Math.floor(z), seen = new Set([sx + ',' + sz]), q = [[sx, sz]];
        while (q.length) {   // breadth-first over walkable neighbours: the first safe cell is the nearest one you can reach
          const [cx, cz] = q.shift(), key = cx + ',' + cz, i = idx(cx, cz);
          if (i >= 0 && flag[i] === 2 && !taken.has(key) && (!B.buy[team] || inRect(B.buy[team], cx + 0.5, cz + 0.5)) && !exposed(cx + 0.5, cz + 0.5, foes) && room(cx + 0.5, cz + 0.5)) { taken.add(key); got.push([cx + 0.5, cz + 0.5]); return [cx + 0.5, cz + 0.5, yaw]; }
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, nz = cz + dz, k2 = nx + ',' + nz, j = idx(nx, nz);
            if (seen.has(k2) || j < 0 || flag[j] !== 2 || Math.hypot(nx - sx, nz - sz) > 12 || Math.abs(h[j] - h[i]) > 0.6) continue;
            seen.add(k2); q.push([nx, nz]);
          }
        }
        return [x, z, yaw];   // nowhere safe nearby: keep it (reported by the map check)
      });
    }
  }
  slabOn = true;
  // --- texture streaming: every set shows its 256 px picture first (a few kB each: the map is textured as it appears),
  // then, once the map is up, the sizes this tier and this map's surfaces call for (txPlan) arrive two at a time, biggest
  // surface first, and each stand-in leaves the GPU as its full-size map lands. A phone is capped at 512 px.
  let txPlanned = null, streamFull = () => {};
  if (!headless) {
    for (let m = 0; m < MAT_LIST.length; m++) if (areaM[m] > 0 && slots.has(setOf(MAT_LIST[m]))) slots.get(setOf(MAT_LIST[m])).area += areaM[m];
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '', phone = opt.phone ?? /Android|iPhone|iPad|iPod|Mobile/i.test(ua), xbox = /Xbox/i.test(ua);
    const budget = opt.texBudget ?? (phone ? 24 : quality >= 2 && !xbox ? 72 : quality >= 1 ? 40 : 12) - (detailT ? 1.4 : 0);
    const sets = {}; for (const sl of slots.values()) sets[sl.set] = { area: sl.area, hero: sl.hero };
    const plan = txPlanned = txPlan(sets, { texSize, nmSize: opt.nmSize || texSize, normalMaps: nmOn, budget, phone });
    const put = (sl, t, n) => { for (const m of sl.mats) { if (n) { if (m.uniforms && m.uniforms.nMap) { m.uniforms.nMap.value = t; m.uniforms.nOn.value = 1; } } else if (m.uniforms) m.uniforms.map.value = t; else { m.map = t; m.needsUpdate = true; } } };
    const jobs = [];
    for (const sl of [...slots.values()].sort((a, b) => b.area - a.area)) for (const n of [false, true]) {
      const px = plan[sl.set][n ? 1 : 0]; if (!px) continue;
      const file = txFile(sl.set, px, n), key = txKey(file, aniso, txQ), have = txCache.has(key);
      txUsed.add(key); worldTx.add(key);   // the full-size map counts as in use from now (the caller's pruneTx must not free it between maps)
      if (px === 256 || have) { loadTx(file, !n, aniso, txQ, txUsed).then((t) => { if (t && !gone) put(sl, t, n); }); continue; }
      const low = txFile(sl.set, 256, n), lowKey = txKey(low, aniso, txQ); let full = false;
      loadTx(low, !n, aniso, txQ, txUsed).then((t) => { if (t && !gone && !full) put(sl, t, n); });
      jobs.push(() => loadTx(file, !n, aniso, txQ, txUsed).then((t) => { if (t && !gone) { full = true; put(sl, t, n); dropTx(lowKey, txUsed); } }));
    }
    if (detailT) {   // the close-up grit layer (147 kB): last in the queue, nobody is nose to a wall in the first second
      const dKey = txKey('tx_detail_512n.jpg', aniso, txQ), grit = () => loadTx('tx_detail_512n.jpg', false, aniso, txQ, txUsed).then((t) => { if (t && !gone) for (const m of [...matCache.values(), roofM, ceilM, boardM, ...own]) if (m && m.uniforms && m.uniforms.dMap) m.uniforms.dMap.value = t; });
      txUsed.add(dKey); worldTx.add(dKey); if (txCache.has(dKey)) grit(); else jobs.push(grit);
    }
    let running = 0, started = false;
    const pump = () => { while (running < 2 && jobs.length && !gone) { running++; jobs.shift()().then(() => { running--; pump(); }); } };
    streamFull = () => { if (!started) { started = true; pump(); } };
    // "once the map is up" = a quarter of a second after the first frame that draws any of it (a map built for a menu
    // picture and never shown full-screen streams nothing more); a caller can also give a plain delay or call streamFull()
    if (opt.streamDelay != null) { if (opt.streamDelay < 1e8) setTimeout(streamFull, opt.streamDelay); }
    else { const idle = THREE.Object3D.prototype.onBeforeRender, drawn = () => { for (const c of chunks) c.onBeforeRender = idle; setTimeout(streamFull, 250); }; for (const c of chunks) c.onBeforeRender = drawn; }
  }
  return { B, w, d, h, mat, flag, H, idx, group, placements, txUsed, txPlan: txPlanned, streamFull, groundAt, move, lavaAt, ray, thickness, los, path, walkLine, randomIn, zoneAt, siteAt, inRect,
    // leaving this map: the light bake, the probe grid, the placeholder pictures, sign pictures and this build's own materials leave the GPU
    // (photo textures are shared between maps and pruned by the caller; placed models keep their shared materials)
    dispose() { if (gone) return 0; gone = true; let n = 0; const free = (o) => { if (o && o.dispose) { o.dispose(); n++; } };
      free(bakeTex); free(probeTex); free(lampT); free(lampB); free(lampOff); for (const t of Object.values(texCache)) { free(t.map); free(t.bump); }
      for (const m of matCache.values()) free(m); free(roofM); if (ceilM) free(ceilM); free(boardM); for (const o of own) free(o); own.length = 0; return n; },
    topAt, cellTop, sunAt, probeAt, roofAt, useLight, bakeOut, chunks, sortChunks, density: (m) => MATS[MAT_LIST[m]]?.d ?? 6, matName: (m) => MAT_LIST[m], matTex: (k) => matTex(k).map };
}
