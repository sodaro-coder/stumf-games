// Realistic people: bodies sculpted from MakeHuman's free (CC0) human, with photo skin, hair and clothes, built ahead of
// time by tools/people/build.mjs onto this game's own skeleton. A person is a handful of skinned meshes that share the
// soldier's bones, each with its own bind matrices, so every animation, hit reaction and ragdoll moves them as it is.
import * as THREE from '../sdk/three.module.min.js';
import { litPatch } from './world.js';
import { glowMask, glowify } from './models.js';
const DIR = 'models/people/', LOADED = new Map(), WAIT = new Map(), TEX = new Map(), MATS = new Map();
// Three levels of detail, each in its own file (models/people/<name>.bin, .1.bin, .2.bin: about 30k, 11k and 3.5k
// triangles): load the level a tier or a distance needs; personMeshes takes the one asked for, or the nearest one loaded.
const levels = (m) => (m.lod ? m.lod.length : 1), nearest = (P, lod) => { const n = levels(P.meta); lod = Math.max(0, Math.min(n - 1, lod | 0)); for (let d = 0; d < n; d++) { if (P.bins[lod + d]) return lod + d; if (P.bins[lod - d]) return lod - d; } return -1; };
export const personReady = (name, lod) => { const P = LOADED.get(name); return !!P && (lod === undefined ? nearest(P, 0) >= 0 : !!P.bins[Math.min(lod, levels(P.meta) - 1)]); };
export const personLevels = (name) => { const P = LOADED.get(name); return P ? (P.meta.lod || [{ tris: P.meta.parts.reduce((t, p) => t + p.tris, 0) }]).map((l, k) => ({ tris: l.tris, loaded: !!P.bins[k] })) : null; };
export function loadPerson(name, lod = 0) {
  const P0 = LOADED.get(name), key = name + '|' + lod; if (P0 && P0.bins[Math.min(lod, levels(P0.meta) - 1)]) return Promise.resolve(P0); if (WAIT.has(key)) return WAIT.get(key);
  const p = (P0 ? Promise.resolve(P0.meta) : fetch(DIR + name + '.json').then((r) => (r.ok ? r.json() : null))).then((meta) => { if (!meta) return null; const lv = Math.min(lod, levels(meta) - 1);
    return fetch(DIR + (meta.lod ? meta.lod[lv].bin : name + '.bin')).then((r) => (r.ok ? r.arrayBuffer() : null)).then((bin) => { if (!bin) return null; let P = LOADED.get(name); if (!P) { P = { meta, bins: [], geo: new Map() }; LOADED.set(name, P); } P.bins[lv] = bin; return P; }); })
    .then((P) => { WAIT.delete(key); return P; }, () => { WAIT.delete(key); return null; });
  WAIT.set(key, p); return p;
}
// ---- what each graphics tier gets (game.js: setPeopleTier(gfx.tier)). shade 2: skin that lets light through, pores, two
// highlights, strand-lit hair, woven cloth with a sheen (a few arithmetic lines in the one lit pass and one or two extra
// texture reads a surface; no extra passes). shade 1: the soft terminator on skin and nothing else added (Medium, Xbox
// Optimized). shade 0: plain Lambert (Performance tiers). skin / cloth / eye: the largest texture side loaded for each.
// lo: a body casts its sun shadow with its joined low mesh where that is loaded (as graphics.js shadowLo does for soldiers).
const TIERS = { ultra: { shade: 2, skin: 2048, cloth: 1024, eye: 1024 }, high: { shade: 2, skin: 1024, cloth: 1024, eye: 512, lo: true }, xbox: { shade: 1, skin: 1024, cloth: 512, eye: 512, lo: true }, medium: { shade: 1, skin: 512, cloth: 512, eye: 512, lo: true }, low: { shade: 0, skin: 512, cloth: 512, eye: 512 }, potato: { shade: 0, skin: 512, cloth: 512, eye: 512 }, battery: { shade: 0, skin: 512, cloth: 512, eye: 512 } };
let TIER = TIERS.ultra;
export const peopleTier = () => TIER;
export function setPeopleTier(name) { const t = TIERS[name] || TIERS.ultra; if (t === TIER) return; TIER = t; for (const x of TEX.values()) x.dispose(); for (const m of MATS.values()) m.dispose(); TEX.clear(); MATS.clear(); dropAtlases(); }   // the next person made takes the new sizes; memory of the old ones is given back
// a texture at the size the tier allows: the build writes name.webp at its full size (base px) and name.sN.webp for each
// smaller power of two down to 512, so a lower tier never downloads the big file
export const texFile = (name, base, want) => { const sz = Math.max(512, Math.min(base || 0, want)); return base && sz < base ? name.replace(/\.webp$/, '.s' + sz + '.webp') : name; };
function tex(name, base = 0, want = 1e9) { const f = texFile(name, base, want); let t = TEX.get(f); if (!t) { t = new THREE.TextureLoader().load(DIR + f); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = 4; TEX.set(f, t); } return t; }
function nrmTex(name, base = 0, want = 1e9) { const f = texFile(name, base, want), k = '#n' + f; let t = TEX.get(k); if (!t) { t = new THREE.TextureLoader().load(DIR + f); t.flipY = true; t.anisotropy = 4; TEX.set(k, t); } return t; }   // (linear: no sRGB decode on a normal map)
function dataTex(key, n, fill, srgb = false) { let t = TEX.get(key); if (!t) { const d = new Uint8Array(n * n * 4); fill(d, n); t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; TEX.set(key, t); } return t; }
// a height field h(x, y) that tiles -> a tangent-space normal map
const bumps = (d, n, h, k) => { const H = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = h(x, y, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * k, dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * k, l = Math.hypot(dx, dy, 1), o = (y * n + x) * 4; d[o] = 128 - 127 * dx / l; d[o + 1] = 128 - 127 * dy / l; d[o + 2] = 128 + 127 / l; d[o + 3] = Math.round(255 * Math.min(1, Math.max(0, H[y * n + x]))); } };
const rnd = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296);
// skin close up: the fine cells between pores (irregular, 1-2 mm across on the face), with the pores at their corners
const pores = () => dataTex('#pores', 256, (d, n) => { const C = 26, R = rnd(7), pt = []; for (let i = 0; i < C * C; i++) pt.push((i % C + 0.15 + 0.7 * R()) / C, (Math.floor(i / C) + 0.15 + 0.7 * R()) / C);
  bumps(d, n, (x, y) => { const u = x / n, v = y / n, cx = Math.floor(u * C), cy = Math.floor(v * C); let d1 = 9, d2 = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = ((cy + j + C) % C) * C + (cx + i + C) % C; let dx = Math.abs(pt[k * 2] - u), dy = Math.abs(pt[k * 2 + 1] - v); if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy; const q = Math.hypot(dx, dy) * C; if (q < d1) { d2 = d1; d1 = q; } else if (q < d2) d2 = q; } return Math.min(1, (d2 - d1) * 1.6) * 0.75 + 0.25 * Math.min(1, d1 * 1.4); }, 2.2); });
// cloth close up: a plain weave (threads over and under), a twill (denim's diagonal ribs), a knit (rows of v-shaped loops)
const WEAVE = { plain: (x, y, n) => { const k = 16, u = x / n * k, v = y / n * k, a = Math.abs(Math.sin(Math.PI * u)), b = Math.abs(Math.sin(Math.PI * v)); return ((Math.floor(u) + Math.floor(v)) & 1 ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a)); },
  twill: (x, y, n) => { const k = 16, u = x / n * k, v = y / n * k; return 0.5 + 0.5 * Math.sin(2 * Math.PI * (u + v)) * (0.7 + 0.3 * Math.abs(Math.sin(Math.PI * (u - v) * 2))); },
  nap: (x, y) => { const h = (a, b) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); }; return 0.5 * h(x, y) + 0.3 * h(x + 1, y + 1) + 0.2 * h(x + 2, y + 2); },   // a short pile: loose fibre ends, leaning one way (three texels along a diagonal), no rows
  knit: (x, y, n) => { const k = 10, u = x / n * k, v = y / n * k, fu = u - Math.floor(u), fv = v - Math.floor(v), d = Math.abs(fv - (0.25 + 0.5 * Math.abs(fu - 0.5) * 2)); return Math.max(0, 1 - d * 3.2) * (0.6 + 0.4 * Math.sin(Math.PI * fu)); } };
const weave = (kind, rep) => { const base = kind === 'grain' ? pores() : dataTex('#w' + kind, 128, (d, n) => bumps(d, n, WEAVE[kind], 1.6)), key = '#w' + kind + rep; let t = TEX.get(key); if (!t) { t = base.clone(); t.repeat.set(rep, rep); t.needsUpdate = true; TEX.set(key, t); } return t; };   // (clones share the one image)
export const clothWeave = (kind) => weave(kind, 1);   // (for cloth drawn elsewhere with its uv in tiles already: a cap's cotton twill, chars.js)
// what cloth is made of. rough: how matte; weave + rep: the detail normal and how many times it repeats across the garment's uv; nrm: its strength; sheen: the soft glow fibres give at grazing angles (wool most, leather none)
// fade: how much lighter than the cloth its palest places may be (a tee's stitched hems hardly at all, worn denim's knees and thighs a good deal)
const FAB = { cotton: { rough: 0.94, weave: 'plain', rep: 120, nrm: 0.35, sheen: 0.14, fade: 0.1 }, knit: { rough: 0.95, weave: 'knit', rep: 44, nrm: 0.5, sheen: 0.2 }, canvas: { rough: 0.9, weave: 'plain', rep: 40, nrm: 0.7, sheen: 0.1 }, denim: { rough: 0.88, weave: 'twill', rep: 48, nrm: 0.7, sheen: 0.07, fade: 0.55 },
  wool: { rough: 0.98, weave: 'knit', rep: 26, nrm: 0.6, sheen: 0.4 }, leather: { rough: 0.52, weave: 'grain', rep: 14, nrm: 0.35, sheen: 0, env: 0.7 }, rubber: { rough: 0.7, weave: null, sheen: 0 }, lycra: { rough: 0.6, weave: 'plain', rep: 90, nrm: 0.25, sheen: 0.2 },
  bark: { rough: 0.93, weave: null, sheen: 0 }, wood: { rough: 0.82, weave: null, sheen: 0 }, felt: { rough: 1, weave: 'nap', rep: 20, nrm: 0.3, sheen: 0.3 },   // a log costume: its bark (own normal map), its sawn end, its lining
  plush: { rough: 1, weave: 'nap', rep: 36, nrm: 0.4, sheen: 0.7, pile: 2.2, fade: 0.08 } };   // a mascot suit's fleece: fully matte, its pile catching light over a wide rim (velvet, not a knit's narrow edge)
// a pattern laid over a dyed garment (look.pattern = { top: 'stripes' }), drawn from where the cloth is on the body at
// rest (cm: x across, z up), so it needs no texture and no uv layout: 'stripes' = a mime's black hoops round the chest and
// the arms; 'bands' = two reflective grey bands round a hi-vis top; 'mustard' = a yellow squiggle down the front; 'gown' = small blue dots all over; 'rags' = grime and rips (below)
const PATTERN = { stripes: 'float ps = vRest.z - max(abs(vRest.x) - 21.0, 0.0); float pk = smoothstep(0.2, 0.3, abs(fract(ps / 6.4) - 0.5)); diffuseColor.rgb *= mix(vec3(0.035), vec3(1.0), pk);',
  mustard: 'if (vRest.y > 2.0) { float pm = (1.0 - smoothstep(1.5, 1.9, abs(vRest.x - sin(vRest.z * 0.55) * 5.5))) * smoothstep(98.0, 99.5, vRest.z) * (1.0 - smoothstep(141.0, 142.5, vRest.z)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.6, 0.03) * sampledDiffuseColor.g * 1.2, pm); }',   // the hot dog's squiggle of mustard down the chest
  gown: '{ vec2 pg = fract(vec2(vRest.x + vRest.y * 0.6, vRest.z) / 2.6 + vec2(0.5 * step(0.5, fract(vRest.z / 5.2)), 0.0)) - 0.5; diffuseColor.rgb *= mix(vec3(0.62, 0.76, 0.9), vec3(1.0), smoothstep(0.09, 0.17, length(pg))); }',   // a hospital gown's small blue print
  shemagh: '{ vec3 pc = vRest / 1.15; vec3 pq = abs(fract(pc) - 0.5); float pl = 1.0 - smoothstep(0.04, 0.09, min(min(pq.x, pq.y), pq.z)); vec3 pd = abs(fract(vRest / 0.38 + 0.25) - 0.5); float pk = (1.0 - smoothstep(0.12, 0.2, max(max(pd.x, pd.y), pd.z))) * 0.6; float pw = 0.5 + 0.5 * sin(vRest.z * 0.35 + vRest.x * 0.21) * sin(vRest.y * 0.27 - vRest.z * 0.13); diffuseColor.rgb *= (1.0 - 0.26 * max(pl, pk)) * (0.9 + 0.1 * pw); }',   // a woven head cloth: a fine dark check (1 cm) with small dots between, the dye uneven where it was wrapped (a 2.3 cm grid read as graph paper on a mask)
  // 'rags' = a zombie's clothes: grime in blotches (heavier low down), and rips: short ragged tears, pale grey skin seen through a dark torn edge, frayed threads round it. Drawn,
  // never cut through (a hole would show the inside of the garment's back: the body under a garment is not kept). Fixed places on the body at rest: two on the chest, one on the back, a knee and a shin
  rags: '{ vec3 r = vRest; float n = sin(r.x * 0.31 + r.z * 0.17) * sin(r.z * 0.23 - r.y * 0.29 + 1.7) * sin((r.x - r.y) * 0.13 + r.z * 0.07) + 0.25 * sin(r.x * 1.1 + r.z * 0.9 + r.y * 0.7); float g = smoothstep(0.02, 0.45, n + 0.25 * (1.0 - smoothstep(20.0, 110.0, r.z))) * 0.6; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.36, 0.27), g);' +
    ' float pr = 0.0, pf = 0.0, pc = 0.0; vec4 R[5]; R[0] = vec4(-8.0, 120.0, 0.55, 5.5); R[1] = vec4(9.0, 104.0, -0.4, 4.5); R[2] = vec4(5.0, 126.0, 0.25, 6.0); R[3] = vec4(-10.5, 51.0, 0.1, 4.0); R[4] = vec4(11.5, 30.0, 0.8, 3.0);' +
    ' for (int k = 0; k < 5; k++) { float side = (k == 2) ? -1.0 : 1.0; if (r.y * side < 0.0) continue; vec2 q = vec2(r.x, r.z) - R[k].xy; vec2 d = vec2(cos(R[k].z), sin(R[k].z)); float al = dot(q, d), ac = dot(q, vec2(-d.y, d.x)) + sin(al * 0.9 + float(k)) * 0.18; float u = clamp(abs(al) / R[k].w, 0.0, 1.0), tp = step(abs(al), R[k].w); float w = (0.3 + 1.3 * sqrt(1.0 - u * u)) * (0.8 + 0.2 * sin(al * 3.7 + float(k) * 2.0)) * tp; pr = max(pr, (1.0 - smoothstep(w * 0.75, w, abs(ac))) * tp); pc = max(pc, (1.0 - smoothstep(w * 0.4, w * 0.6, abs(ac))) * tp * step(0.4, w)); pf = max(pf, (1.0 - smoothstep(w, w + 0.5, abs(ac))) * tp * step(w * 0.6, abs(ac)) * (0.5 + 0.5 * sin(al * 13.0 + ac * 5.0))); }' +
    ' diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + 0.35 * pf), diffuseColor.rgb * 0.12, pr); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.37, 0.33) * (0.6 + 0.4 * sampledDiffuseColor.g), pc); }',
  camo: '{ vec3 r = vRest * 0.11; float n1 = sin(r.x * 1.7 + r.z * 1.1 + sin(r.z * 0.9 + r.y * 1.3) * 1.5) * sin(r.z * 1.3 - r.y * 1.6 + sin(r.x * 1.1) * 1.4); float n2 = sin(r.x * 2.3 - r.z * 1.9 + 2.1 + sin(r.y * 1.7 + r.z * 0.7)) * sin(r.z * 2.1 + r.x * 0.6 + r.y * 1.1 + 0.7); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.58, 0.5), smoothstep(0.14, 0.2, n1)); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.84, 0.68), smoothstep(0.24, 0.3, n2) * (1.0 - smoothstep(0.14, 0.2, n1))); }',   // a uniform's camouflage: two sets of soft-edged blotches over the dye, a darker one and a greener one, 10-20 cm across
  zip: 'if (vRest.y > 2.0) { float zx = abs(vRest.x), zo = smoothstep(90.0, 92.0, vRest.z); diffuseColor.rgb *= 1.0 - 0.3 * (1.0 - smoothstep(0.6, 0.85, zx)) * zo; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.4 + 0.015, (1.0 - smoothstep(0.13, 0.22, zx)) * step(0.45, fract(vRest.z / 0.32)) * zo); }',   // a costume's zip down the front: a darker tape and its teeth
  bands: 'float pb = max(1.0 - smoothstep(2.0, 2.5, abs(vRest.z - 117.0)), 1.0 - smoothstep(2.0, 2.5, abs(vRest.z - 127.5))) * (1.0 - smoothstep(22.0, 23.0, abs(vRest.x))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.63) * sampledDiffuseColor.g, pb);' };
const patCode = (p) => (p ? p.split('+').map((k) => PATTERN[k] || '').join('') : '');   // patterns combine: 'mustard+zip'
// a garment's folds as a height over its surface (centimetres, the garment as modelled); pFold / pFold2 come from the material (see shade)
const FOLD_H = `float pFoldH(vec3 p) {
	float ax = abs(p.x), h = 0.0, wa = atan(p.y, p.x);   // (wa only ever times a whole number: no seam where the angle wraps)
	if (pFold.w > 0.0) { vec2 d = vec2(pFold.x - ax + 0.6 * abs(p.y), p.z - pFold.y); float r = length(d) + 0.001, ph = atan(d.y, d.x);
		h = sin(ph * 7.0 + 1.3 * sin(r * 0.35)) * exp(-r / 13.0) * smoothstep(1.5, 6.0, r) * 0.55;
		float wr = sin(p.z * 0.8 + 2.6 * sin(wa * 2.0 + 0.7) + 1.3 * sin(wa * 5.0 + p.z * 0.21)) * (0.55 + 0.45 * sin(wa * 3.0 + 2.1)) + 0.5 * sin(p.z * 1.9 + 3.1 * sin(wa * 3.0 - 0.4)) * max(0.0, sin(wa * 2.0 - 1.0));   // rolls at the waist that run a way round the body, fork and die out (they were even rings, one under the other)
		h += wr * exp(-pow((p.z - pFold.z) / 7.0, 2.0)) * (0.35 + 0.65 * smoothstep(6.0, 15.0, ax)) * 0.42;
		h += sin(p.z * 1.6 + ax * 1.1 - p.y * 0.5) * exp(-pow((p.z - (pFold.y + 11.0)) / 5.0, 2.0)) * smoothstep(pFold.x - 9.0, pFold.x - 2.0, ax) * 0.3; h *= pFold.w; }
	if (pFold2.w > 0.5 && pFold2.w < 1.5) {   // trousers: pulled from the crotch out to the hips and down the thigh, creased round the knee, stacked on the shoe
		vec2 d = vec2(ax, p.z - pFold2.x); float r = length(d) + 0.001, ph = atan(d.y, d.x);
		h += sin(ph * 8.0 + 1.1 * sin(r * 0.4 + p.y * 0.2)) * exp(-r / 11.0) * smoothstep(1.5, 5.0, r) * (pFold.w > 0.0 ? 1.0 - smoothstep(pFold2.x + 5.0, pFold2.x + 11.0, p.z) : 1.0) * 0.45;   // (under a jacket the pull stops at its hem)
		float wl = pFold.w > 0.0 || pFold.x < 0.5 ? wa : atan(p.y - pFold.y, ax - pFold.x);   // the angle round the leg itself (pFold.xy: the leg's middle at the knee; trousers alone). Round the body's middle it hardly changes across a leg, so the knee and hem creases came out as even rings one under the other (worst on the padded suits' wide legs)
		if (pFold2.y > 0.5) { h += sin(p.z * 1.25 + 2.0 * sin(wl * 2.0 + p.z * 0.3) + 0.9 * sin(wl * 5.0 + 1.7)) * exp(-pow((p.z - pFold2.y) / 5.5, 2.0)) * (0.6 + 0.4 * sin(wl * 3.0 + 0.5)) * 0.42;
			h += sin(p.z * 1.7 + 1.6 * sin(wl * 3.0 - p.z * 0.4) + 0.8 * sin(wl * 2.0 + 0.6)) * exp(-pow((p.z - pFold2.z - 3.5) / 4.5, 2.0)) * (0.65 + 0.35 * sin(wl * 4.0 + 2.2)) * 0.5; } }
	if (pFold2.w > 1.5) h += sin(wa * 13.0 + 1.4 * sin(p.z * 0.13 + wa * 2.0)) * (0.55 + 0.35 * sin(wa * 5.0 + 1.0)) * (1.0 - smoothstep(pFold2.x - 14.0, pFold2.x, p.z)) * 0.85;   // a skirt: gathers that hang from the waist and deepen toward the hem
	return h;
}
`;
const KIND = { skin: { roughness: 0.62 }, eye: { roughness: 0.1 }, teeth: { roughness: 0.45, envMapIntensity: 0.3 }, hair: { roughness: 0.95, envMapIntensity: 0.12 }, cloth: { roughness: 0.9 } };
// ---- the people's own shading, added to the lit material (world.js litPatch 'dyn') at the points three's shader offers.
// Everything runs inside the one lit pass; the sun's term sits in three's directional-light loop, after litPatch has put
// the baked shade and the players' shadow map into the light's colour, so nothing here lights a body in the shade.
const HOOK = 'directLight.color *= litSun;';
const SKIN_LIGHT = (lv) => `
void pDirect(const in IncidentLight L, const in vec3 N, const in vec3 V, const in PhysicalMaterial mat, inout ReflectedLight rl) {
	float nl = dot(N, L.direction), fair = smoothstep(0.14, 0.3, dot(mat.diffuseColor, vec3(0.2126, 0.7152, 0.0722)));
	// light scattered under the skin comes back out past the terminator: red travels furthest, blue hardly at all. On fair skin the three spread closer together: with red
	// reaching three times as far as blue the band past every terminator (the upper lids under the brow, the side of the nose, the jaw) was red light alone, blue
	// at 4 to 11 of 255 (measured in the picture rig, a fair face in sun at 0.6 m): a flat orange stripe, where a real lid in sun is only a warmer, darker skin
	vec3 w = mix(vec3(0.2, 0.1, 0.06), vec3(0.17, 0.13, 0.11), fair)${lv > 1 ? ' * (1.0 + mix(1.5, 0.9, fair) * pz.g)' : ''}, wr = clamp((nl + w) / (1.0 + w), 0.0, 1.0);
	rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * (wr - clamp(nl, 0.0, 1.0)) * mix(vec3(0.85, 0.66, 0.58), vec3(0.9, 0.7, 0.62), fair);
	// the sunlit ground throws light back up: about a sixth of what falls on it, warm, onto whatever faces down or sideways. It is most of what lights a face turned
	// from the sun (the sky alone left dark skin a blue-black there: 5% of very little)
	// the upper lid sits in the eye's socket, under the brow and behind the cheek and the eye itself, which hide most of the ground from it: without that its downward face took
	// the full warm bounce on a skin already redder there, and in shade ACES's toe made it a flat orange band (measured in the picture rig, a fair face with the sun behind: lid
	// 110 54 27, 56% of its pixels flat orange, the cheek 160 98 62). Fair skin only (from a skin a little darker than the fair cut; Ricky's and Dale's skin is well under it)
	rl.indirectDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * vec3(1.0, 0.88, 0.74) * ((0.5 - 0.5 * inverseTransformDirection(N, viewMatrix).y) * 0.17) * (1.0 - 0.8 * pSock * smoothstep(0.1, 0.2, dot(mat.diffuseColor, vec3(0.2126, 0.7152, 0.0722))));
	// fair skin in full sun: the light is not all thrown straight back (it came out flat and paper-pale). Even across the three colours: this term took 20% of the green and 30%
	// of the blue, which with the warm light and ACES's shoulder made a sunlit fair face one flat orange
	rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * clamp(nl, 0.0, 1.0) * fair * vec3(-0.1);
	${lv > 1 ? `// thin parts (ears, nostril wings) glow when the light is behind them
	rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * vec3(1.0, 0.16, 0.06) * (pz.g * (0.04 + 0.96 * pow(clamp(dot(V, -L.direction), 0.0, 1.0), 2.0)) * clamp(0.12 - nl, 0.0, 1.0) * 0.8);   // (only seen against the light: lit from the front, a nose's shaded side is not red)
	// the oil on the surface: a second, tighter highlight over the broad one
	PhysicalMaterial m2 = mat; m2.roughness = max(0.26, mat.roughness * 0.6);
	rl.directSpecular += L.color * clamp(nl, 0.0, 1.0) * BRDF_GGX(L.direction, V, N, m2) * (0.045 + 0.1 * pz.r) * (1.0 - pgo);   // (stronger, the cheeks and forehead of the darker skins read as polished)` : ''}
}`;
// White cloth in direct sun came out of the lit pass at 1.18 (measured in the picture rig: sunlit concrete beside it 0.17, the map's
// glow threshold 0.42 to 0.64), so a chef's jacket, white briefs and a pale tee glowed at their edges. No cloth dye gives back more than
// this much of the light (the white of a washed cotton shirt next to this game's ground, not of paper): white stays white, under the glow.
const WHITE_MAX = 0.6;
// The dark skin photos give back 9% of red light and 3.6% of green (measured: mean sRGB 87 56 40), under the darkest skin there is, and
// were then darkened with the pale ones: a face nearly black in sun and black in shade. Brought to 14% / 7% / 4.7% (about sRGB 106 76 59), less red than the photos.
const DARK_SKIN = new THREE.Color(1.55, 1.95, 2.25);
// The pale skin photos are orange in linear light (cheek green 0.54 of red, blue 0.33; skin is nearer 0.6 and 0.45) and were darkened evenly (x0.76): times the warm light and
// ACES's shoulder, a sunlit fair cheek clipped to a flat orange (measured in the picture rig, Dust: 225 164 114 beside a grey card at 117 108 94). Same brightness, less orange.
const FAIR_SKIN = new THREE.Color(0.7, 0.8, 0.96);
// the inside of a dress (its back faces): the cloth's colour greyed and darkened to a slip's, so under the skirt reads as shade, whatever the pose (the printed inside showed between the knees sitting, and pink read as underwear)
const LINING = 'if (!gl_FrontFacing) diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, 0.25) * vec3(0.2, 0.19, 0.2);';
// (and, on the part's own picture, the dress's pale pink underlayer, its corner of the print's sheet, is the slip on either face: seen under a seated skirt it read as underwear. Not on the joined far level, whose picture is an atlas)
const LINING_UV = '\n#ifdef USE_MAP\nif (vMapUv.x < 0.6 && vMapUv.y > 0.765) diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, 0.25) * vec3(0.2, 0.19, 0.2);\n#endif\n';
// and the underside of each tier's hem (its rolled lip faces straight down, seen edge-on standing): lit more and more as if it faced the eye the more it faces the ground, but only seen edge-on; it drew as a hard black line under every tier.
// (Seen from below, where the cloth faces the eye, it stays as lit)
const HEM_UP = 'if (gl_FrontFacing) { vec3 pUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pV = normalize(vViewPosition); float pDn = dot(normal, pUp); if (pDn < 0.0) { float pDv = dot(normal, pV); normal = normalize(mix(normal, pV, smoothstep(0.0, -0.9, pDn) * (1.0 - smoothstep(0.15, 0.4, pDv)) * 0.85)); } }';
function shade(m, kind, lv, o = {}) {
  litPatch(m, 'body');   // the world's baked sun and shade fall on them as on every other body
  const std = !!m.isMeshStandardMaterial && lv > 0, lev = kind === 'cloth' && o.med ? o : null; if (!std && !o.pattern && !lev && !o.hatClip && !o.lining) return m;
  const lit = m.onBeforeCompile, key = m.customProgramCacheKey(), U = {}; let pars = '', map = '', rough = '', light = '', out = '', nrm = '', vert = null;
  if (!std) kind = '';   // Performance tiers (Lambert): only a pattern is added
  if (kind === 'skin') { U.pTone = { value: tex('skin_tone.webp') }; pars += 'uniform sampler2D pTone;\n';   // skin is not one colour: blood shows at the cheeks, the end of the nose, the ears, the knuckles (redder, a little darker); the forehead is paler
    map += 'float pt2g = 0.0; { vec2 pt2 = texture2D(pTone, vMapUv).rg; pt2g = pt2.g; diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 0.86, 0.84), pt2.r) * mix(vec3(1.0), vec3(0.95, 0.955, 0.95), pt2.g * 0.8); }';   // (the brow was painted paler than the cheeks: in direct sun it was the brightest, flattest patch of the face)
    if (lv > 1) map += '{ float pn = texture2D(normalMap, vMapUv * 3.0, 3.0).a, pq = texture2D(normalMap, vMapUv * 7.3 + 0.37, 2.0).a, pp = texture2D(normalMap, vMapUv * 64.0).a; diffuseColor.rgb *= (1.0 + (pn + pq - 1.25) * vec3(-0.045, 0.15, 0.18) * (1.0 + 0.8 * pt2g)) * (0.9 + 0.1 * smoothstep(0.2, 0.75, pp)); }';   // and never even: blotches a centimetre or two across a little redder or paler than their neighbours, each pore a darker point
    if (lv > 1) { U.pZone = { value: tex('skin_zones.webp') }; pars += 'uniform sampler2D pZone;\nvec3 pz = vec3(0.0);'; map += 'pz = texture2D(pZone, vMapUv).rgb;'; rough += 'roughnessFactor = mix(clamp(roughnessFactor - 0.12 * pz.r + (texture2D(normalMap, vMapUv * 3.0, 3.0).a - 0.6) * 0.22 + 0.14 * pst + 0.3 * pgo, 0.3, 1.0), 0.3, pz.b);';   // oilier down the middle of the face, and never even: patches a centimetre or two across are a little duller or shinier than their neighbours (read blurred, three mip levels down: sharp, the pore cells' edges drew a white net over a bald crown lit from behind)
      pars += 'float pst = 0.0; float pgo = 0.0;'; if (o.stubble || o.shaved || o.goatee) { U.pStub = { value: tex('skin_stubble.webp') }; pars += '\nuniform sampler2D pStub;\nvarying vec3 vRest;'; vert = (v) => v.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvRest = position;');   // (the body as it was modelled, in centimetres: the points keep their places on the skin as it moves)   // a day's growth where a beard grows: fine dark points that merge into a shadow at a distance
        map += 'vec2 pS2 = texture2D(pStub, vMapUv).rg; pst = pS2.g * ' + (o.stubble || 0).toFixed(2) + '; float psc = pS2.r * ' + (o.shaved || 0).toFixed(2) + '; pgo = smoothstep(0.06, 0.9, texture2D(pStub, vMapUv).b) * ' + (o.goatee || 0).toFixed(2) + '; if (pst + psc + pgo > 0.004) { vec3 sg = vRest * 9.0, si = floor(sg), sf = fract(sg); float sh = fract(sin(dot(si, vec3(127.1, 311.7, 74.7))) * 43758.5453), sd = length(sf - (vec3(fract(sh * 13.7), fract(sh * 7.3), fract(sh * 23.1)) * 0.7 + 0.15)) / (0.75 + 0.5 * fract(sh * 5.1)), sw = fwidth(sg.x) + fwidth(sg.y) + fwidth(sg.z); float sdot = mix((1.0 - smoothstep(0.17, 0.36, sd)) * step(0.12, sh), 0.2, smoothstep(0.5, 1.5, sw)); vec3 pdk = diffuseColor.rgb * vec3(0.34, 0.33, 0.36); ' + (o.stubCol ? 'float sdc = mix((1.0 - smoothstep(0.17, 0.36, sd)) * step(0.12, sh), 0.075, smoothstep(0.9, 2.2, sw)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(pdk, vec3(' + o.stubCol.map((x) => x.toFixed(4)).join(', ') + '), mix(step(0.12, fract(sh * 31.7)), 0.88, smoothstep(0.9, 2.2, sw))), min(1.0, pst * (0.06 + 2.4 * sdc)));' : 'diffuseColor.rgb = mix(diffuseColor.rgb, pdk, min(1.0, pst * (0.3 + 2.4 * sdot)));') + ' diffuseColor.rgb = mix(diffuseColor.rgb, pdk, min(1.0, psc * (0.3 + 2.4 * sdot))); if (pgo > 0.004) { vec2 gc = vec2(vRest.x * 16.0, 0.0); float gx = floor(gc.x), gr = fract(sin(gx * 91.7) * 43758.5453); gc.y = vRest.z * 3.2 + gr * 7.0; float gy = floor(gc.y), gh = fract(sin(dot(vec2(gx, gy), vec2(127.1, 311.7))) * 43758.5453), gf = fract(gc.y), gu = fract(gc.x) - (0.5 + (fract(gh * 13.7) - 0.5) * 0.5 + (fract(gh * 7.3) - 0.5) * 0.7 * (gf - 0.5)), gw = fwidth(gc.x) + fwidth(gc.y); float gs2 = (1.0 - smoothstep(0.16, 0.16 + max(0.2, gw * 0.6), abs(gu))) * step(gf, 0.55 + 0.45 * fract(gh * 23.1)) * step(gh, min(1.0, pgo * 1.15)), gcov = mix(gs2, 0.72 * min(1.0, pgo * 1.15), smoothstep(0.6, 1.6, gw)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.13, 0.12, 0.13), max(gcov, pgo * 0.5)); } }'; } }   // a short goatee (goatee, the stubble picture's blue), drawn on the skin: hairs as fine strokes about 3 mm long and 0.6 mm apart running down the face, in the body's own space, over the shadow of their roots; fewer of them towards its edges so the skin shows there; a soft haze at a distance   // grey growth (stubCol): most points pale (88%), a few dark, as salt and pepper; once the points are too small to draw the dark ones go into the haze's colour too (each cell kept its own dark or pale, so at 1-1.5 m the dark cells stood out as an even printed dot grid); points anywhere in their cell and of mixed sizes (kept to its middle half, they lined up) (at 30% dark it read as a dark speckle, not grey); it fades to a light haze at a distance (its average cover, not the dark shadow's). A shaved scalp (shaved, the stubble picture's red: where hair grows on the head) keeps a faint shadow of dark points   // (each hair its own dark point about a millimetre from the next, placed in the body's own space so they are as dense on the lip as on the jaw; seen as points from a metre and as a shadow from further off. They were a third of a millimetre apart and never seen)
    if (o.pallor) map += '{ float pp2 = ' + o.pallor.toFixed(2) + '; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))) * vec3(0.94, 1.0, 0.95), pp2); float pe = 0.0; for (int k = 0; k < 2; k++) { vec2 e = vec2(0.84, k == 0 ? 0.522 : 0.452); pe = max(pe, 1.0 - smoothstep(0.008, 0.032, length((vMapUv - e) * vec2(0.9, 1.3)))); } diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.33, 0.4), pe * pp2); }';   // and the eyes sunk in grey-violet shadow (the face's place on the skin map is the same on every MakeHuman body)   // a zombie: the blood gone out of the skin (its colour drained to grey with a little green; look.skinTint sets how light). No wound is painted
    if (o.scalp) { pars += '\nvarying float vScalp;'; map += 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(' + o.scalp.map((x) => x.toFixed(4)).join(', ') + '), smoothstep(0.3, 0.8, vScalp) * 0.9);';   // skin under hair is seen as hair: a gap between strands, or hair thinned for distance, shows the hair's colour and not a pale streak
      vert = (v) => v.replace('#include <common>', '#include <common>\nattribute float scalp;\nvarying float vScalp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvScalp = scalp;'); }
    pars += 'float pSock = 0.0;\n'; map += '{ vec2 sa = vMapUv - vec2(0.832, 0.522), sb = vMapUv - vec2(0.832, 0.452); pSock = 1.0 - smoothstep(0.55, 1.0, min(length(sa / vec2(0.011, 0.024)), length(sb / vec2(0.011, 0.024)))); float pl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), pw = 1.0 - smoothstep(0.5, 1.0, min(length(sa / vec2(0.016, 0.028)), length(sb / vec2(0.016, 0.028)))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(pl) * vec3(1.1, 0.96, 0.88) * 0.94, 0.6 * pw * smoothstep(0.08, 0.16, pl)); }';   // close1: and on fair skin the lid's own colour, a little wider round, pulled 60% of the way to a muted brown of the same brightness: the texture is redder there, and in shade or sun it still read as an orange band under the brow once the bounce was gone (rig, fair father in shade, lid B/R 0.36 -> 0.41; Ricky's lid within 1 of 255)   // the upper lids under the brow (the one skin layout: eyes at u 0.84, v 0.522 / 0.452; up is -u)
    pars += SKIN_LIGHT(lv); light = 'pDirect(directLight, geometryNormal, geometryViewDir, material, reflectedLight);';
    out += 'outgoingLight -= reflectedLight.indirectSpecular * 0.65 * smoothstep(0.2, 0.85, normalize(vWN).y);';
    if (lv > 1 && o.goatee) out += 'outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * 0.8 * pgo;';   // hair is matte: the skin's sheen over a goatee's ground made it a grey film, not dark hair   // skin facing the sky (a bald crown, the tops of the shoulders) mirrored its blue: on dark skin a purple sheen
  }
  if (kind === 'eye' && o.iris) {   // the dark ring where the cornea meets the white, the lids' shade over the white, and a small bright point of sky on the wet cornea so the eye is alive in shade too
    U.pIris = { value: new THREE.Vector4(...o.iris) }; pars += 'uniform vec4 pIris;\nfloat pEd = 1.0;';
    map += 'pEd = min(distance(vMapUv, pIris.xy), distance(vMapUv, pIris.zw));\n\tdiffuseColor.rgb *= (1.0 - 0.5 * smoothstep(0.075, 0.108, pEd) * (1.0 - smoothstep(0.108, 0.135, pEd))) * mix(1.0, 0.5, smoothstep(0.13, 0.3, pEd)) * (1.0 - 0.3 * smoothstep(0.15, 0.7, normalize(vWN).y));';
    out += 'outgoingLight += vec3(1.0, 0.98, 0.95) * (pow(max(dot(normal, normalize(normalize(vec3(-0.2, 0.36, 0.9)) + geometryViewDir)), 0.0), 420.0) * (1.0 - smoothstep(0.1, 0.16, pEd)) * min(2.5, 9.0 * dot(totalDiffuse, vec3(0.33))));'; }
  if (kind === 'hair' && !o.soft) {   // hair lit as strands: light wraps round it, and two highlights run across the strands (a thin pale one, a broad one in the hair's own colour, set apart along the strand) under the sun and under the sky
    pars += `vec3 pT = vec3(0.0, 1.0, 0.0); float pS = 0.0;
float pKK(const in vec3 T, const in vec3 H, const in float e) { float th = dot(T, H); return pow(max(1.0 - th * th, 0.0), e); }
void pDirect(const in IncidentLight L, const in vec3 N, const in vec3 V, const in PhysicalMaterial mat, inout ReflectedLight rl) {
	float nl = dot(N, L.direction), wr = clamp((nl + 0.45) / 1.45, 0.0, 1.0);
	rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * (wr - clamp(nl, 0.0, 1.0));
	${lv > 1 ? `vec3 H = normalize(L.direction + V);
	rl.directSpecular += L.color * wr * (vec3(0.014) * pKK(normalize(pT + N * (0.1 + pS)), H, 80.0) + (mat.diffuseColor * 0.16 + 0.003) * pKK(normalize(pT + N * (pS - 0.3)), H, 26.0));   // (not divided by pi like the diffuse term: these weights are small on purpose)` : ''}
}`;
    light = 'pDirect(directLight, geometryNormal, geometryViewDir, material, reflectedLight);';
    if (lv > 1) { map += '{ vec3 nW = normalize(vWN); vec3 d = normalize(vec3(nW.x * 0.35 + 0.001, -1.0, nW.z * 0.35)); pT = normalize((viewMatrix * vec4(normalize(d - nW * dot(d, nW)), 0.0)).xyz); pS = (sampledDiffuseColor.g - 0.55) * 0.55; diffuseColor.rgb += vec3(0.03, 0.026, 0.022) * pow(sampledDiffuseColor.g, 3.0); }';   // strands run down and out from the crown, along the surface; each strand's own shade shifts its highlight
      out += '{ vec3 pI = reflectedLight.indirectDiffuse / max(material.diffuseColor, vec3(0.03)), pH = normalize(normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + geometryViewDir); outgoingLight += pI * (vec3(0.03) * pKK(normalize(pT + normal * (0.1 + pS)), pH, 40.0) + (material.diffuseColor * 0.45 + 0.008) * pKK(normalize(pT + normal * (pS - 0.3)), pH, 10.0)); }'; }
    if (o.fringe) map += 'diffuseColor.a = clamp(diffuseColor.a * 2.0, 0.0, 1.0);'; }
  if (lev) { U.pLev = { value: new THREE.Vector2(lev.med, lev.fade ?? 0.15) }; pars += 'uniform vec2 pLev;'; map += '{ float pr = sampledDiffuseColor.g / pLev.x, po = pr < 1.0 ? pow(pr, 0.85) : 1.0 + pLev.y * (1.0 - exp(-(pr - 1.0) * 2.5)); diffuseColor.rgb *= 0.8 * po / max(sampledDiffuseColor.g, 0.02); }'; }   // (the garment's middle grey and fade are uniforms: every garment of a fabric shares one program; as constants each part compiled its own)   // a dyed garment: the dye, shaded by the texture relative to the cloth's own middle grey (folds and creases darker; a white-stitched hem or a faded knee only as much lighter as the fabric allows: multiplied straight, a tee's seams glowed three times as bright as its cloth)
  if (kind === 'cloth' && lv > 1 && o.sheen) {   // fibres standing off the cloth catch light at grazing angles: a soft pale rim under the sun and the sky
    pars += `void pDirect(const in IncidentLight L, const in vec3 N, const in vec3 V, const in PhysicalMaterial mat, inout ReflectedLight rl) {
	float nl = dot(N, L.direction), rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), ${(o.pile || 4).toFixed(1)});
	rl.directDiffuse += L.color * (mat.diffuseColor * 0.5 + 0.012) * (rim * clamp(nl * 0.7 + 0.3, 0.0, 1.0) * ${(o.sheen * 0.32).toFixed(3)});
}`;
    light = 'pDirect(directLight, geometryNormal, geometryViewDir, material, reflectedLight);';
    out += '{ vec3 pI = reflectedLight.indirectDiffuse / max(material.diffuseColor, vec3(0.03)); outgoingLight += pI * (material.diffuseColor * 0.5 + 0.012) * (pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), ' + (o.pile || 4).toFixed(1) + ') * ' + o.sheen.toFixed(3) + '); }'; }
  if (o.pattern && patCode(o.pattern)) { pars += 'varying vec3 vRest;'; map += patCode(o.pattern); if (std && o.pattern === 'bands') rough += 'roughnessFactor = mix(roughnessFactor, 0.38, pb);';
    vert = (v) => v.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvRest = position;'); }
  if (o.lining) { map += LINING + LINING_UV; if (std) nrm += HEM_UP; }   // a long skirt's inside: a dark slip, not its printed face (seen from below in the floor emotes, the print between the knees read as underwear)
  if (o.soft) map += 'diffuseColor.a = clamp(diffuseColor.a * ' + o.soft.toFixed(1) + ', 0.0, 1.0);';   // a brow hair is a few faint texels: full strength at its middle
  if (kind === 'cloth' && o.fold) {   // a top hangs in folds: pulled in a fan from each armpit across the chest and the back, gathered in rolls at the waist, creased over the shoulder. A height in the garment's own space (centimetres), so the folds stay in the cloth as the body moves; it tips the shading and darkens the valleys
    U.pFold = { value: new THREE.Vector4(...o.fold.slice(0, 4)) }; U.pFold2 = { value: new THREE.Vector4(...o.fold.slice(4, 8)) }; pars += `uniform vec4 pFold; uniform vec4 pFold2; varying vec3 vRest; float pFh = 0.0;
${FOLD_H}`;
    map += 'pFh = pFoldH(vRest); diffuseColor.rgb *= 1.0 - 0.2 * clamp(-pFh * 2.0, 0.0, 1.0);';
    nrm += '{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), p1 = cross(py, normal), p2 = cross(normal, px); float pdet = dot(px, p1); vec2 pdh = vec2(dFdx(pFh), dFdy(pFh)) * 0.01; normal = normalize(abs(pdet) * normal - sign(pdet) * (pdh.x * p1 + pdh.y * p2)); }';
    m.extensions = { ...(m.extensions || {}), derivatives: true };   // (dFdx above: WebGL 1 compiles it only with the extension asked for, and a mid-detail top has no normal map that would ask)
    if (!o.pattern || !patCode(o.pattern)) vert = (v) => v.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvRest = position;'); else pars = pars.replace(' varying vec3 vRest;', ''); }
  // hair under a hat (look.hatClip: the hat's band height at the front, how far it dips at the back, the skull's middle front to back, a margin; m in the hat frame, 12 cm
  // under the head bone): what would lie inside the hat's crown is not drawn, so no strand comes out through its cloth (the hair stood 1-2 cm past a fitted cap's back)
  if (o.hatClip && o.headRest) { const [hx, hy, hz] = o.headRest, c = o.hatClip; U.pHat = { value: new THREE.Vector4(hx, hy, hz, 1) }; U.pHat2 = { value: new THREE.Vector4(c[0], c[1], c[2], c[3]) };
    pars += 'uniform vec4 pHat; uniform vec4 pHat2;'; if (!/varying vec3 vRest;/.test(pars)) pars += ' varying vec3 vRest;';
    map += '{ vec3 hq = vec3((vRest.x - pHat.x) * 0.01, (vRest.z - pHat.z) * 0.01 + 0.12, -(vRest.y - pHat.y) * 0.01); float hr = max(length(vec2(hq.x, hq.z - pHat2.z)), 1e-4); if (hr < 0.2 && hq.y > pHat2.x - pHat2.y * pow(max(0.0, (hq.z - pHat2.z) / hr), 1.4) - pHat2.w) discard; }';
    if (!vert) vert = (v) => v.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvRest = position;'); }
  if (!pars && !out && !map) return m;
  m.onBeforeCompile = (sh, r) => { lit(sh, r); Object.assign(sh.uniforms, U); let f = sh.fragmentShader;
    f = f.replace('void main() {', pars + '\nvoid main() {'); if (map) f = f.replace('#include <map_fragment>', '#include <map_fragment>\n\t' + map); if (rough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\t' + rough); if (nrm) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\t' + nrm);
    if (light) f = f.replace(HOOK, HOOK + '\n\t\t' + light); if (out) f = f.replace('#include <opaque_fragment>', out + '\n\t#include <opaque_fragment>');
    sh.fragmentShader = f; if (vert) sh.vertexShader = vert(sh.vertexShader); };
  const pk = key + '|p' + kind + lv + (o.key || '') + (o.lining ? '|L' : '') + (o.hatClip && o.headRest ? '|H' + o.hatClip.join() + '@' + o.headRest.map((x) => x.toFixed(2)).join() : ''); m.customProgramCacheKey = () => pk;
  m.onBeforeCompile.toString = () => pk;   // three's default key is this function's text: a copy of the material that keeps the hook but not the key function (a tool that clones materials) still gets its own program
  return m;
}
function geometry(P, lv, part) {
  const key = lv + '|' + part.name; let g = P.geo.get(key); if (g) return g;
  const b = P.bins[lv]; g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, part.pos, part.n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b, part.nrm, part.n * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b, part.uv, part.n * 2), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(b, part.si, part.n * 4), 4));
  if (part.sc !== undefined) g.setAttribute('scalp', new THREE.BufferAttribute(new Uint8Array(b, part.sc, part.n), 1, true));   // how thickly hair stands over each point of the skin
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(b, part.sw, part.n * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(part.i32 ? new Uint32Array(b, part.idx, part.tris * 3) : new Uint16Array(b, part.idx, part.tris * 3), 1));
  P.geo.set(key, g); return g;
}
// look: { veil: the face and hands dark as the inside of a hood, pallor: 0..1 the skin's colour drained (a zombie), stubble: 0..1 a day's beard growth on the skin (top tiers), stubbleColor: its colour when it is grey (else dark points), shaved: 0..1 the shadow of a shaved scalp, goatee: 0..1 a short goatee's ground on the skin, skin: a skin texture's name (any body can wear any skin), skinTint, tint: { top, legs, shoes, gloves, suit, dress, hair, brows: colour }, pattern: { top: 'stripes' | 'bands' } }
// where a top's folds go, from the garment as it was modelled (centimetres, arms out): [the armpit's distance from the middle, its height, the waist's height, depth of fold]
function foldOf(P, part) {   // [top: half width at the chest, armpit height, waist height, strength | below: crotch, knee, hem heights, kind (0 none, 1 trousers, 2 skirt)] in the garment's own centimetres; null: no folds (tight cloth, shoes, gloves)
  if (part._fold !== undefined) return part._fold; part._fold = null; const nm = part.name; if (!/^(top|legs|suit|dress)$/.test(nm) || part.fab === 'lycra') return null;
  for (let lv = 0; lv < P.bins.length; lv++) { const b = P.bins[lv], q = b && (P.meta.lod ? P.meta.lod[lv].parts : P.meta.parts).find((x) => x.name === part.name); if (!q) continue;
    const a = new Float32Array(b, q.pos, q.n * 3); let zb = 1e9, z1 = -1e9, zc = 1e9; for (let i = 0; i < a.length; i += 3) { const z = a[i + 2]; if (z < zb) zb = z; if (z > z1) z1 = z; if (Math.abs(a[i]) < 1.2 && z < zc) zc = z; }
    const T = [0, 0, 0, 0], L = [0, 0, 0, 0]; let z0 = zb;
    if (nm === 'legs' || nm === 'suit') { if (zc > 1e8 || zc < zb + 4) zc = zb + 0.55 * (z1 - zb); const long = zc - zb > 45; L[0] = zc; L[1] = long ? zb + 0.52 * (zc - zb) + 3 : 0; L[2] = zb; L[3] = 1; z0 = zc - 4; }   // (the lowest point on the middle line is the crotch seam; the jacket of a suit ends about there)
    if (nm === 'dress') { let wz = zb + 0.6 * (z1 - zb), wm = 1e9; for (let k = 0; k < 12; k++) { const za = zb + (0.45 + 0.03 * k) * (z1 - zb); let w = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 2] - za) < 1.5 && Math.abs(a[i]) < 30) w = Math.max(w, Math.abs(a[i])); if (w > 0 && w < wm) { wm = w; wz = za; } } L[0] = wz; L[3] = 2; z0 = wz - 4; }   // (a dress is narrowest at its waist)
    if (nm !== 'legs') { let wT = 0; for (let i = 0; i < a.length; i += 3) if (a[i + 2] > z0 && a[i + 2] < z0 + 0.4 * (z1 - z0)) wT = Math.max(wT, Math.abs(a[i])); let zA = 1e9; for (let i = 0; i < a.length; i += 3) { const ax = Math.abs(a[i]); if (a[i + 2] > z0 && ax > wT + 2 && ax < wT + 7 && a[i + 2] < zA) zA = a[i + 2]; }
      if (zA > 1e8 || zA < z0 + 0.45 * (z1 - z0)) zA = z1 - 17; T[0] = wT - 1; T[1] = zA; T[2] = z0 + Math.min(12, 0.22 * (z1 - z0)); T[3] = nm === 'dress' ? 0.7 : 1; }
    if (nm === 'legs' && L[3] === 1) { const kz = L[1] || zb + 0.5 * (zc - zb); let sx = 0, sy = 0, n = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 2] - kz) < 3 && Math.abs(a[i]) > 2) { sx += Math.abs(a[i]); sy += a[i + 1]; n++; } if (n > 8) { T[0] = sx / n; T[1] = sy / n; } }   // the leg's middle at the knee (T is unused for trousers): the knee's creases go round the leg, not round the body
    part._fold = [...T, ...L]; break; }
  return part._fold;
}
function material(P, part, hq, look, fringe = false, far = false) {   // far: the lowest level of detail (its coarse face cannot carry stubble: the map smears over it)
  const pat = [part.kind === 'cloth' && part.pat, look && look.pattern && part.kind === 'cloth' && look.pattern[part.name]].filter(Boolean).join('+'), fab = part.kind === 'cloth' ? FAB[(look && look.fab && look.fab[part.name]) || part.fab] || FAB.cotton : null;   // (look.fab: a look's own cloth for a part, e.g. the shemagh's woven cotton over the knit hood)   // fringe: the second, blended pass of a head of hair (its feathered ends over what is behind them)
  const dye = look && look.tint && look.tint[part.dye || part.name], skin = part.kind === 'skin' && look ? look.skin : null, st = part.kind === 'skin' && look ? look.skinTint : null, lv = hq ? TIER.shade || 1 : 0, want = part.kind === 'skin' ? TIER.skin : part.kind === 'eye' ? TIER.eye : TIER.cloth;
  const gl = look && look.glow && part.kind === 'cloth' && part.name !== 'shoes' ? look.glow : null;
  const key = P.meta.name + '|' + part.name + '|' + lv + '|' + want + '|' + (look && look.fab && look.fab[part.name] ? 'f' + look.fab[part.name] + '|' : '') + (part.kind === 'hair' && look && look.hatClip ? 'hc' + look.hatClip.join() + '|' : '') + (dye || '') + '|' + (skin || '') + '|' + (st || '') + (fringe ? '|f' : '') + '|' + pat + (part.kind === 'skin' && look && (look.stubble || look.shaved || look.goatee) && !far ? '|b' + look.stubble + '|' + (look.stubbleColor || '') + '|' + (look.shaved || '') + '|' + (look.goatee || '') : '') + (part.kind === 'skin' && far ? '|h' + ((look && look.tint && look.tint.hair) || '') : '') + (part.kind === 'skin' && far && look && look.goatee ? '|g' + look.goatee : '') + (gl ? '|g' + gl.color + (gl.t || '') : '') + (look && look.veil && part.kind !== 'cloth' ? '|v' : '') + (part.kind === 'skin' && look && look.pallor ? '|p' + look.pallor : ''); let m = MATS.get(key); if (m) return m;
  const o = { map: skin ? tex(skin + '.webp', part.tw, want) : part.tex ? tex(part.tex, part.tw, want) : null, color: part.color ? new THREE.Color().setRGB(part.color[0], part.color[1], part.color[2]) : new THREE.Color(1, 1, 1) };
  if (part.soft) { o.transparent = true; o.depthWrite = false; o.alphaTest = 0.03; }   // brows and lashes: fine hairs blended over the skin (cut out, they break into dots at any distance)
  else if (fringe) { o.transparent = true; o.depthWrite = false; o.alphaTest = 0.02; }
  else if (part.alpha) { o.alphaTest = part.kind === 'hair' ? (lv ? 0.5 : 0.3) : 0.5; o.transparent = false; } if (part.two) o.side = THREE.DoubleSide;
  m = hq ? new THREE.MeshStandardMaterial({ ...o, metalness: 0, ...(KIND[part.kind] || KIND.cloth) }) : new THREE.MeshLambertMaterial(o);
  if (dye) { const dc = new THREE.Color(dye); if (part.kind === 'cloth') { const mx = Math.max(dc.r, dc.g, dc.b); if (mx < 0.034) dc.addScalar(0.034 - mx); }
    if (part.kind !== 'hair' && part.kind !== 'skin' && part.kind !== 'eye') { const lum = 0.2126 * dc.r + 0.7152 * dc.g + 0.0722 * dc.b; if (lum > WHITE_MAX) dc.multiplyScalar(WHITE_MAX / lum); }   // white cloth: see WHITE_MAX   // black cloth still gives back three or four per cent of the light: under that its folds, seams and weave cannot be seen at all
    m.color.multiply(dc); if (part.kind === 'hair' && !part.soft && lv) { m.color.multiplyScalar(0.85); m.color.r += 0.024; m.color.g += 0.02; m.color.b += 0.017; } }   // the darkest dyes are nearly black in linear light: real dark hair still reflects a few per cent
  if (st) m.color.multiply(new THREE.Color(st));
  if (part.kind === 'skin') { if (/darkskinned/.test(skin || part.tex || '')) m.color.multiply(DARK_SKIN); else m.color.multiply(FAIR_SKIN); }   // the painted skins are paler than skin is (light skin gives back about half the red light, they 0.84): in sun they burned out to wax
  if (lv > 1 && part.kind === 'skin') { const n = pores(); n.repeat.set(64, 64); m.normalMap = n; m.normalScale = new THREE.Vector2(0.42, 0.42); }   // (at 0.17 no pore could be seen at any distance: plastic)
  if (fab && hq) { m.roughness = fab.rough; if (fab.env) m.envMapIntensity = fab.env; if (lv > 1 && fab.weave) { m.normalMap = weave(fab.weave, fab.rep); m.normalScale = new THREE.Vector2(fab.nrm, fab.nrm); } }
  if (part.nmap && hq && lv > 1) { m.normalMap = nrmTex(part.nmap, part.tw, want); m.normalScale = new THREE.Vector2(1, 1); }   // a part's own normal map (the log costume's bark)
  if (part.name === 'lashes') { m.color.multiply(new THREE.Color(0x5a4a44)); m.opacity = 0.9; }
  if (part.kind === 'teeth') m.color.multiplyScalar(part.name === 'teeth' ? 0.26 : 0.3);   // inside a closed mouth hardly any light gets in (there is no jaw bone yet: at 0.62 the teeth showed between the lips as a white mark when he walked)
  const stub = part.kind === 'skin' && look && look.stubble && !far ? +look.stubble : 0, shaved = part.kind === 'skin' && look && look.shaved && !far ? +look.shaved : 0, stubCol = stub && look.stubbleColor ? new THREE.Color(look.stubbleColor).toArray() : null; const goatee = part.kind === 'skin' && look && look.goatee ? +look.goatee : 0;   // (a goatee at the far level too: a soft mask, not points, so the coarse face carries it)
  // (skin under hair drawn as hair: the lowest level only. Close up the hair is whole, and a value per point is too coarse for a hairline seen from a metre)
  let scalp = null; if (part.kind === 'skin' && part.sc !== undefined && hq && far) { const hp = P.meta.parts.find((q) => q.kind === 'hair' && !q.soft), hd = hp && look && look.tint && look.tint[hp.dye || hp.name], c = new THREE.Color(hd || 0x3a3028).multiplyScalar(0.42); scalp = [c.r + 0.012, c.g + 0.01, c.b + 0.009]; }
  const pal = part.kind === 'skin' && look && look.pallor ? +look.pallor : 0;
  const hc = part.kind === 'hair' && look && look.hatClip && part.name !== 'brows' && part.name !== 'lashes' && part.name !== 'beard' ? look.hatClip : null;
  shade(m, look && look.veil && part.kind === 'skin' ? 'veil' : part.kind, lv, { lining: part.name === 'dress' && !!part.two, hatClip: hc, headRest: hc ? P.headRest : null, pallor: pal, iris: part.iris, soft: part.soft ? (part.name === 'brows' ? 2.2 : 0.8) : 0, fringe, sheen: fab ? fab.sheen : 0, pile: fab ? fab.pile : 0, pattern: pat, med: fab && part.med ? part.med : 0, fade: fab ? fab.fade : undefined, stubble: stub, shaved, stubCol, goatee, scalp, fold: fab && hq ? foldOf(P, part) : null, key: (pal ? 'P' + pal : '') + (fab && hq && foldOf(P, part) ? 'F' + foldOf(P, part)[7] + (foldOf(P, part)[3] ? 't' : '') : '') + (scalp ? 'h' + scalp.map((x) => x.toFixed(3)).join() : '') + (part.soft ? 's' + part.name : fringe ? 'f' : '') + (fab ? 'c' + fab.sheen + (part.med ? 'm' : '') : '') + pat + (stub || shaved || goatee ? 'b' + stub + 's' + shaved + 'g' + goatee + (stubCol ? 'c' + stubCol.map((x) => x.toFixed(3)).join() : '') : '') });
  if (gl) glowify(m, glowMask({ t: gl.t || 'circuit', glow: gl.color }, 3), 0.6);
  if (look && look.veil && part.kind !== 'cloth') { m.color.multiplyScalar(0.012); if (m.roughness !== undefined) { m.roughness = 1; m.envMapIntensity = 0; } }   // Death's face in its hood: skin, eyes, brows and teeth all but black, with no shine (the hood's shadow alone left a lit face; nobody should see one there)   // a Mythic outfit: energy veins in its cloth that crawl and pulse (models.js animateGlow), as the old armour's did
  MATS.set(key, m); return m;
}
// ---- the low level as one draw --------------------------------------------------------------------------------------
// At the low level (2: ~4-5k triangles; Xbox Optimized and Medium past 6 m, phones) a person was 6-11 draws, one per
// part, each with its own texture and often its own program. Here the parts are joined into ONE skinned mesh that reads
// one small texture: an atlas drawn on the GPU once per look from the very textures and colours the parts use (dye,
// the garment's levels, skin tone, the iris ring, pallor), sRGB-encoded in 8 bits and decoded in the shader. What
// differs per part (roughness, reflection strength, how it is lit, its folds) comes from uniform arrays picked per
// vertex in the vertex shader, so every look without a pattern or a hat shares one program. Brows and lashes are left
// out (a pixel at that size), as are the teeth (closed mouth). The same joined mesh, untextured, is what a person casts
// into the sun-shadow map on the tiers whose soldiers already cast with a light mesh (TIER.lo): one draw a body
// instead of one per part. Nothing here runs until setPeopleRenderer has been given the renderer (no renderer: parts).
let RND = null; export const setPeopleRenderer = (r) => { RND = r; };
const ATLAS = new Map(), JOIN_N = 12, CASTER = 2;   // (graphics.js CASTER_LAYER)
const joinable = (p) => !p.soft && p.kind !== 'teeth';
const NOCAST = () => {};   // a mesh's layers.enable replaced by this never joins the shadow casters (graphics.js markCaster)
// the joined geometry of a body's low level (no texture yet: uv already moved into the atlas's tiles). One per body and
// set of parts (a look that leaves the hair off has its own). Tiles: the skin a quarter of the atlas, the rest 1/16 each.
function joinedGeo(P, skip) {
  const L = P.meta.lod && P.meta.lod[2], b = P.bins[2]; if (!L || !b) return null;
  const inc = L.parts.filter((p) => joinable(p) && !(skip && skip(p.dye === 'hair' ? { ...p, name: 'hair' } : p))), key = '3|' + inc.map((p) => p.name).join(',');
  let J = P.geo.get(key); if (J !== undefined) return J;
  const others = inc.filter((p) => p.kind !== 'skin'); if (inc.length - others.length !== 1 || others.length > JOIN_N) { P.geo.set(key, null); return null; }   // (one skin, at most twelve other parts: else the parts stay)
  const slots = [[2, 0], [3, 0], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [3, 2], [0, 3], [1, 3], [2, 3], [3, 3]]; let k = 0;
  const tiles = inc.map((p) => (p.kind === 'skin' ? [0, 0, 0.5, 0.5] : [slots[k][0] / 4, slots[k++][1] / 4, 0.25, 0.25]));
  let n = 0, t = 0; for (const p of inc) { n += p.n; t += p.tris; }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), sc = new Uint8Array(n), pk = new Uint8Array(n), idx = n > 65535 ? new Uint32Array(t * 3) : new Uint16Array(t * 3);
  let v0 = 0, i0 = 0;
  inc.forEach((p, q) => { const [x0, y0, w, h] = tiles[q], pad = 2 / 512;   // (two texels of a 512 atlas inside each tile's edge: its mip levels do not take the next tile's colour)
    pos.set(new Float32Array(b, p.pos, p.n * 3), v0 * 3); nrm.set(new Float32Array(b, p.nrm, p.n * 3), v0 * 3); si.set(new Uint8Array(b, p.si, p.n * 4), v0 * 4); sw.set(new Uint8Array(b, p.sw, p.n * 4), v0 * 4); if (p.sc !== undefined) sc.set(new Uint8Array(b, p.sc, p.n), v0);
    const u = new Float32Array(b, p.uv, p.n * 2); for (let i = 0; i < p.n; i++) { uv[(v0 + i) * 2] = x0 + pad + Math.min(1, Math.max(0, u[i * 2])) * (w - 2 * pad); uv[(v0 + i) * 2 + 1] = y0 + pad + Math.min(1, Math.max(0, u[i * 2 + 1])) * (h - 2 * pad); }
    pk.fill(q, v0, v0 + p.n); const ix = p.i32 ? new Uint32Array(b, p.idx, p.tris * 3) : new Uint16Array(b, p.idx, p.tris * 3); for (let i = 0; i < ix.length; i++) idx[i0 + i] = ix[i] + v0; v0 += p.n; i0 += ix.length; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setAttribute('scalp', new THREE.BufferAttribute(sc, 1, true)); g.setAttribute('pk', new THREE.BufferAttribute(pk, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  J = { geo: g, parts: inc, tiles, key }; P.geo.set(key, J); P.geo.set(key + '#g', g); return J;   // (the '#g' entry: releasePeople disposes what P.geo holds)
}
// the atlas: each part's texture drawn into its tile with the colour work its own material does (shade: the dye, a dyed
// garment's levels, the skin tone, the iris ring, pallor), stored sRGB-encoded so 8 bits keep the dark tones
const CMP_V = 'uniform vec4 tile; varying vec2 vU; void main() { vU = uv; gl_Position = vec4((tile.xy + uv * tile.zw) * 2.0 - 1.0, 0.0, 1.0); }';
const CMP_F = `uniform sampler2D src; uniform sampler2D tone; uniform vec3 col; uniform vec4 lev; uniform vec4 iris; uniform vec4 opt; uniform float pad; varying vec2 vU;
void main() { vec2 uv = clamp((vU - pad) / (1.0 - 2.0 * pad), 0.0, 1.0); vec4 s = opt.x > 0.5 ? texture2D(src, uv) : vec4(1.0); vec3 c = col * s.rgb;
	if (lev.x > 0.0) { float pr = s.g / lev.x, po = pr < 1.0 ? pow(pr, 0.85) : 1.0 + lev.y * (1.0 - exp(-(pr - 1.0) * 2.5)); c *= 0.8 * po / max(s.g, 0.02); }
	if (opt.y > 0.5) { vec2 t = texture2D(tone, uv).rg; c *= mix(vec3(1.0), vec3(1.05, 0.86, 0.84), t.r) * mix(vec3(1.0), vec3(0.95, 0.955, 0.95), t.g * 0.8); }
	if (iris.x + iris.y > 0.0) { float e = min(distance(uv, iris.xy), distance(uv, iris.zw)); c *= (1.0 - 0.5 * smoothstep(0.075, 0.108, e) * (1.0 - smoothstep(0.108, 0.135, e))) * mix(1.0, 0.5, smoothstep(0.13, 0.3, e)); }
	if (opt.z > 0.0) { c = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114))) * vec3(0.94, 1.0, 0.95), opt.z); float pe = 0.0; for (int k = 0; k < 2; k++) { vec2 e = vec2(0.84, k == 0 ? 0.522 : 0.452); pe = max(pe, 1.0 - smoothstep(0.008, 0.032, length((uv - e) * vec2(0.9, 1.3)))); } c *= mix(vec3(1.0), vec3(0.36, 0.33, 0.4), pe * opt.z); }
	c = clamp(c, 0.0, 1.0); gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), opt.w > 0.5 ? s.a : 0.5 + 0.5 * s.g); }`;   // (alpha: a cut-out part's own; else 0.5 + half the texture's grey, which a pattern reads (the mustard's shading) and the 0.5 cut never removes)
let CMP = null; const WHITE1 = () => dataTex('#white1', 1, (d) => d.fill(255));
// the far materials of a look's parts, as material() makes them, and whether the joined level can stand in for them
function farMats(P, J, look) {
  if (look && look.glow) return null;   // (a Mythic outfit's veins crawl: the parts keep their own material)
  return J.parts.map((p) => material(P, p, true, look, false, true));
}
function atlasFor(P, J, look, mats) {
  const key = P.meta.name + '|A|' + J.key + '|' + mats.map((m) => m.uuid).join(','); let a = ATLAS.get(key); if (a) return a;
  if (!RND) return null; for (const m of mats) if (m.map && !m.map.image) return null;   // (a texture still downloading: the parts stay a little longer)
  const tone = J.parts.some((p) => p.kind === 'skin') ? tex('skin_tone.webp') : null; if (tone && !tone.image) return null;
  if (!CMP) { const mat = new THREE.ShaderMaterial({ vertexShader: CMP_V, fragmentShader: CMP_F, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: { src: { value: null }, tone: { value: null }, col: { value: new THREE.Color() }, lev: { value: new THREE.Vector4() }, iris: { value: new THREE.Vector4() }, opt: { value: new THREE.Vector4() }, pad: { value: 0 }, tile: { value: new THREE.Vector4() } } });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false; const sc = new THREE.Scene(); sc.add(q); CMP = { mat, sc, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) }; }
  const side = TIER.atlas || 512, rt = new THREE.WebGLRenderTarget(side, side, { depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const u = CMP.mat.uniforms, prev = RND.getRenderTarget(), cc = RND.getClearColor(new THREE.Color()), ca = RND.getClearAlpha(); RND.setRenderTarget(rt); RND.setClearColor(0x000000, 0); RND.clear(true, false, false);
  J.parts.forEach((p, q) => { const m = mats[q], t = J.tiles[q], fab = p.kind === 'cloth' ? FAB[(look && look.fab && look.fab[p.name]) || p.fab] || FAB.cotton : null, veil = !!(look && look.veil && p.kind !== 'cloth');
    u.src.value = m.map || WHITE1(); u.tone.value = tone || WHITE1(); u.col.value.copy(m.color); u.tile.value.set(t[0], t[1], t[2], t[3]); u.pad.value = (2 / 512) / t[2];
    u.lev.value.set(fab && p.med ? p.med : 0, fab ? fab.fade ?? 0.15 : 0, 0, 0); u.iris.value.set(...(p.kind === 'eye' && p.iris ? p.iris : [0, 0, 0, 0]));
    u.opt.value.set(m.map ? 1 : 0, p.kind === 'skin' && !veil ? 1 : 0, p.kind === 'skin' && !veil && look && look.pallor ? +look.pallor : 0, p.alpha ? 1 : 0); RND.render(CMP.sc, CMP.cam); });
  RND.setRenderTarget(prev); RND.setClearColor(cc, ca);
  a = { rt, key }; ATLAS.set(key, a); return a;
}
// how each part is lit in the joined material (kind: 0 cloth, 1 skin, 2 hair under a hat's clip, 3 eye, 4 other hair), its roughness and reflection strength
const kindOf = (p, look) => (p.kind === 'skin' ? (look && look.veil ? 0 : 1) : p.kind === 'hair' ? (p.name === 'beard' ? 4 : 2) : p.kind === 'eye' ? 3 : 0);
const JOIN_LIGHT = `float pSkin = 0.0, pHair = 0.0;
void pDirect(const in IncidentLight L, const in vec3 N, const in vec3 V, const in PhysicalMaterial mat, inout ReflectedLight rl) {
	float nl = dot(N, L.direction), fair = smoothstep(0.14, 0.3, dot(mat.diffuseColor, vec3(0.2126, 0.7152, 0.0722))); vec3 w = mix(vec3(0.2, 0.1, 0.06), vec3(0.17, 0.13, 0.11), fair), wr = clamp((nl + w) / (1.0 + w), 0.0, 1.0);
	rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * (wr - clamp(nl, 0.0, 1.0)) * mix(vec3(0.85, 0.66, 0.58), vec3(0.9, 0.7, 0.62), fair) * pSkin;
	rl.indirectDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * vec3(1.0, 0.88, 0.74) * ((0.5 - 0.5 * inverseTransformDirection(N, viewMatrix).y) * 0.17) * pSkin;
	rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * clamp(nl, 0.0, 1.0) * fair * vec3(-0.1) * pSkin;
	float hw = clamp((nl + 0.45) / 1.45, 0.0, 1.0); rl.directDiffuse += L.color * BRDF_Lambert(mat.diffuseColor) * (hw - clamp(nl, 0.0, 1.0)) * pHair;
}`;   // (SKIN_LIGHT at level 1 for skin, the hair's wrap at level 1 for hair: the same terms, weighted by the part's kind)
function joinedMat(P, J, look, mats, atlas) {
  const pats = J.parts.map((p) => [p.kind === 'cloth' && p.pat, look && look.pattern && p.kind === 'cloth' && look.pattern[p.name]].filter(Boolean).join('+')), patSrc = pats.map((pt, q) => (pt && patCode(pt) ? `if (abs(vPk - ${q}.0) < 0.5) { ${patCode(pt).replace(/sampledDiffuseColor\.g/g, 'pG')} }` : '')).join('');   // (a pattern reads the garment's own grey, kept in the atlas's alpha)
  const hc = look && look.hatClip && P.headRest && J.parts.some((p) => kindOf(p, look) === 2) ? look.hatClip : null, key = 'J|' + atlas.key + (hc ? '|' + hc.join() : '');
  let m = MATS.get(key); if (m) return m;
  const C = [], FA = [], FB = []; for (let q = 0; q < JOIN_N; q++) { const p = J.parts[q], pm = mats[q], f = p && p.kind === 'cloth' && foldOf(P, p);
    C.push(new THREE.Vector4(pm ? pm.roughness : 1, p ? kindOf(p, look) + (p.name === 'dress' && p.two ? 10 : 0) : 0, pm ? pm.envMapIntensity : 1, 0)); FA.push(new THREE.Vector4(...(f ? f.slice(0, 4) : [0, 0, 0, 0]))); FB.push(new THREE.Vector4(...(f ? f.slice(4, 8) : [0, 0, 0, 0]))); }   // (kind +10: a dress, whose inside is drawn as a dark slip, LINING)
  const hp = P.meta.parts.find((q) => q.kind === 'hair' && !q.soft), hd = hp && look && look.tint && look.tint[hp.dye || hp.name], scc = new THREE.Color(hd || 0x3a3028).multiplyScalar(0.42);
  m = new THREE.MeshStandardMaterial({ map: atlas.rt.texture, metalness: 0, roughness: 1, alphaTest: 0.5, side: THREE.DoubleSide }); litPatch(m, 'body'); m.extensions = { derivatives: true };
  const U = { pC: { value: C }, pFA: { value: FA }, pFB: { value: FB }, pScalp: { value: new THREE.Vector3(scc.r + 0.012, scc.g + 0.01, scc.b + 0.009) } };
  if (hc) { U.pHat = { value: new THREE.Vector4(P.headRest[0], P.headRest[1], P.headRest[2], 1) }; U.pHat2 = { value: new THREE.Vector4(hc[0], hc[1], hc[2], hc[3]) }; }
  const lit = m.onBeforeCompile, pkey = m.customProgramCacheKey() + '|J' + pats.join(',') + (hc ? '|H' : '');
  m.onBeforeCompile = (sh, r) => { lit(sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float pk; attribute float scalp; uniform vec4 pC[${JOIN_N}]; uniform vec4 pFA[${JOIN_N}]; uniform vec4 pFB[${JOIN_N}]; varying vec4 vPI; varying vec4 pFold; varying vec4 pFold2; varying vec3 vRest;${patSrc ? ' varying float vPk;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvRest = position;\n\t{ int pi = int(pk + 0.5); vPI = pC[pi]; vPI.w = scalp; pFold = pFA[pi]; pFold2 = pFB[pi];${patSrc ? ' vPk = pk;' : ''} }`);
    let f = sh.fragmentShader.replace('void main() {', `varying vec4 vPI; varying vec4 pFold; varying vec4 pFold2; varying vec3 vRest; uniform vec3 pScalp; float pFh = 0.0;${patSrc ? ' varying float vPk;' : ''}${hc ? ' uniform vec4 pHat; uniform vec4 pHat2;' : ''}\n${FOLD_H}\n${JOIN_LIGHT}\nvoid main() {`);
    f = f.replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D(map, vMapUv); sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb / 12.92, pow((sampledDiffuseColor.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, sampledDiffuseColor.rgb)); float pG = sampledDiffuseColor.a * 2.0 - 1.0; diffuseColor *= sampledDiffuseColor;
	pSkin = 1.0 - step(0.5, abs(vPI.y - 1.0)); pHair = 1.0 - step(0.5, abs(vPI.y - 2.0)) + 1.0 - step(0.5, abs(vPI.y - 4.0));
	diffuseColor.rgb = mix(diffuseColor.rgb, pScalp, smoothstep(0.3, 0.8, vPI.w) * 0.9 * pSkin);
	${hc ? '{ if (abs(vPI.y - 2.0) < 0.5) { vec3 hq = vec3((vRest.x - pHat.x) * 0.01, (vRest.z - pHat.z) * 0.01 + 0.12, -(vRest.y - pHat.y) * 0.01); float hr = max(length(vec2(hq.x, hq.z - pHat2.z)), 1e-4); if (hr < 0.2 && hq.y > pHat2.x - pHat2.y * pow(max(0.0, (hq.z - pHat2.z) / hr), 1.4) - pHat2.w) discard; } }' : ''}
	${patSrc}
	pFh = pFoldH(vRest); diffuseColor.rgb *= 1.0 - 0.2 * clamp(-pFh * 2.0, 0.0, 1.0);
	if (vPI.y > 5.0) { ${LINING.replace('vec3(0.2, 0.19, 0.2)', 'vec3(0.42, 0.4, 0.42)')} }`);   // (lighter at the far level: its coarse tiers show their insides in broad patches, which at 0.2 read as holes)
    f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vPI.x;');
    f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\t{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), p1 = cross(py, normal), p2 = cross(normal, px); float pdet = dot(px, p1); vec2 pdh = vec2(dFdx(pFh), dFdy(pFh)) * 0.01; normal = normalize(abs(pdet) * normal - sign(pdet) * (pdh.x * p1 + pdh.y * p2)); }');
    f = f.replace(HOOK, HOOK + '\n\t\tpDirect(directLight, geometryNormal, geometryViewDir, material, reflectedLight);');
    f = f.replace('vec3 totalDiffuse = reflectedLight.directDiffuse', 'reflectedLight.indirectSpecular *= vPI.z;\n\tvec3 totalDiffuse = reflectedLight.directDiffuse');   // (each part's own envMapIntensity: it scales the reflection map's light, which is all of indirectSpecular here)
    f = f.replace('#include <opaque_fragment>', 'outgoingLight -= reflectedLight.indirectSpecular * 0.65 * smoothstep(0.2, 0.85, normalize(vWN).y) * pSkin;\n\t#include <opaque_fragment>');
    sh.fragmentShader = f; };
  m.customProgramCacheKey = () => pkey; m.onBeforeCompile.toString = () => pkey;
  MATS.set(key, m); return m;
}
// the joined low level for a look; null while its textures arrive; false where it cannot stand in (a glowing outfit, no renderer, too many parts)
function joined(P, bones, look, skip) {
  const J = joinedGeo(P, skip); if (!J || !RND) return false; const mats = farMats(P, J, look); if (!mats) return false; const a = atlasFor(P, J, look, mats); return a ? { J, mat: joinedMat(P, J, look, mats, a) } : null;   // false: it never will (the parts stay); null: not yet
}
let CAST_MAT = null;
export const atlasCount = () => ATLAS.size;   // (the tests and the performance notes)
// ---- a person's own skeleton ----------------------------------------------------------------------------------------
// The soldier's bones keep their names and rest turns (every clip, IK pass, hit reaction and ragdoll works on them as it
// is) but move to THIS body's joints: a person's proportions, not the rig's. Helper bones are added for the skin only:
// a 'half' bone sits on a limb's joint and turns half-way between the pose the body was sculpted in and where the limb
// is now, taking none of the limb's twist (shoulders, hips, elbows, knees keep their thickness instead of folding flat);
// three 'limb twist' bones are the upper arm or thigh with none, a third and two thirds of its twist about its own
// length, so a twisted limb turns gradually from shoulder to elbow instead of wringing the shoulder; a twist bone takes
// a share of the hand's turn about the forearm (no candy-wrapper wrists). Each works itself out in its own
// updateMatrix, so whatever moved the limb (a clip, the arm IK, a ragdoll), the helper has followed by the time anything reads it.
const _hq = new THREE.Quaternion(), _ht = new THREE.Quaternion(), _hi = new THREE.Quaternion(), OM = THREE.Object3D.prototype.updateMatrix;
// the limb's turn from its sculpted pose, in its own frame (left in _hq), and how much of it is twist about its own length
function limbTwist(u) { const a = u.a; _hq.copy(u.qi).multiply(u.of.quaternion); let ang = 2 * Math.atan2(_hq.x * a.x + _hq.y * a.y + _hq.z * a.z, _hq.w); if (ang > Math.PI) ang -= 2 * Math.PI; else if (ang < -Math.PI) ang += 2 * Math.PI; return ang; }
function halfUpdate() { const u = this.userData; this.position.copy(u.of.position); this.scale.copy(u.of.scale); const tw = limbTwist(u); _hq.multiply(_ht.setFromAxisAngle(u.a, -tw));   // (_hq is now the swing alone)
  this.quaternion.copy(u.q).multiply(_hi.identity().slerp(_hq, u.k)); OM.call(this); }
function limbUpdate() { const u = this.userData; this.position.copy(u.of.position); this.scale.copy(u.of.scale); const tw = limbTwist(u); this.quaternion.copy(u.of.quaternion).multiply(_ht.setFromAxisAngle(u.a, -tw * (1 - u.k))); OM.call(this); }
function twistUpdate() { const u = this.userData, a = u.a; _hq.copy(u.of.quaternion).multiply(u.qi); let ang = 2 * Math.atan2(_hq.x * a.x + _hq.y * a.y + _hq.z * a.z, _hq.w); if (ang > Math.PI) ang -= 2 * Math.PI; else if (ang < -Math.PI) ang += 2 * Math.PI; this.quaternion.setFromAxisAngle(a, ang * u.k); OM.call(this); }
// the sculpted hands measure 21.1 cm from the wrist joint to the middle fingertip on a 180.6 cm body (0.117 of the height; the
// norm is ~0.108 from the wrist crease, a centimetre nearer the fingers): the hand bones are a little smaller, 20.3 cm
const HAND_K = 0.96;
function personRig(P, bones) {
  const m = P.meta, r0 = bones[0].userData; if (r0.personRig) return r0.personRig; if (!m.rest) return bones;
  if (!P.hipsOff) P.hipsOff = new THREE.Vector3().fromArray(m.rest, 0).sub(bones[0].position);   // how far this body's hips rest from the rig's: the clips' hip path is moved by it (personClips)
  for (let i = 0; i < m.bones.length; i++) bones[i].position.fromArray(m.rest, i * 3);
  for (let i = 0; i < m.bones.length; i++) if (/^(Left|Right)Hand$/.test(m.bones[i].n || m.bones[i])) bones[i].scale.setScalar(HAND_K);
  const all = bones.slice();
  for (const h of m.helpers || []) { const b = new THREE.Bone(), u = b.userData; b.name = h.n; u.of = bones[h.of]; u.q = new THREE.Quaternion().fromArray(h.q).normalize();
    u.a = new THREE.Vector3().fromArray(h.a); u.qi = u.q.clone().invert();
    if (h.tw) { u.k = h.tw; b.updateMatrix = twistUpdate; } else if (h.lt !== undefined) { u.k = h.lt; b.updateMatrix = limbUpdate; } else { u.k = h.k; b.updateMatrix = halfUpdate; }
    bones[h.p].add(b); all.push(b); }
  return (r0.personRig = all);
}
// the game's clips for this body: the same turns; the hips' path keeps its shape and starts from this body's own hip height
export function personClips(name, clips) {
  const P = LOADED.get(name); if (!P || !P.hipsOff) return clips; if (P.clipsOf === clips) return P.clips;
  const o = P.hipsOff, out = {}; for (const [k, c] of Object.entries(clips)) { let moved = false; const tr = c.tracks.map((t) => { if (!/Hips\.position$/.test(t.name)) return t; moved = true; const n = t.clone(), a = n.values; for (let i = 0; i < a.length; i += 3) { a[i] += o.x; a[i + 1] += o.y; a[i + 2] += o.z; } return n; });
    out[k] = moved ? new THREE.AnimationClip(c.name, c.duration, tr) : c; out[k].loop = c.loop; }
  P.clipsOf = clips; return (P.clips = out);
}
// the meshes of a loaded person, bound to a soldier's bones (bones: the rig's bone objects in chars.json order; they are moved to this body's joints)
export function personMeshes(name, bones, { hq = true, skip = null, look = null, lod = 0 } = {}) {
  const P = LOADED.get(name), lv = P ? nearest(P, lod) : -1; if (lv < 0) return null;
  const L = P.meta.lod ? P.meta.lod[lv] : P.meta; bones = personRig(P, bones);
  const inv = new Float32Array(P.bins[lv], L.inv, bones.length * 16), inverses = bones.map((_, i) => new THREE.Matrix4().fromArray(inv, i * 16)), skel = new THREE.Skeleton(bones, inverses), out = [], cull = cullSphere(bones[0]);
  if (!P.headRest) { const hb = P.meta.bones.findIndex((b) => /Head$/.test(b.n || b)); if (hb >= 0) { const e = inverses[hb].clone().invert().elements; P.headRest = [e[12], e[13], e[14]]; } }   // (the head bone at rest, in the mesh's own centimetres: where a hat sits)
  const fit = (sm) => { sm.frustumCulled = true; sm.boundingSphere = cull; sm.bind(skel, new THREE.Matrix4()); return sm; };   // culled against the camera and the sun's shadow camera with the body's one sphere (cullSphere)
  if (lod === 3) {   // the joined low level (one draw); null while it is not ready, false where it never will be: the caller keeps what it has
    if (!hq) return false; if (lv !== 2) return null; const j = joined(P, bones, look, skip); if (!j) return j;
    const sm = fit(new THREE.SkinnedMesh(j.J.geo, j.mat)); sm.name = 'person_joined'; sm.userData.lod = 3; sm.userData.joined = true; return [sm]; }
  const lo = hq && TIER.lo && P.bins[2] ? joinedGeo(P, skip) : null;   // the joined low mesh casts for the body (TIER.lo); the parts drawn do not
  for (const part of L.parts) { if (skip && skip(part.dye === 'hair' ? { ...part, name: 'hair' } : part)) continue;   // (a second piece of hair goes when the hair goes)
    const sm = fit(new THREE.SkinnedMesh(geometry(P, lv, part), material(P, part, hq, look, false, lv > 1))); sm.name = 'person_' + part.name; sm.userData.part = part; sm.userData.lod = lv; out.push(sm);
    if (lo || part.soft || part.kind === 'eye' || part.kind === 'teeth') sm.layers.enable = NOCAST;   // (brows, lashes, eyes, teeth, tongue never cast: inside the head or thinner than a shadow texel; 5 of a body's 9-11 shadow draws)
    if (hq && lv < 2 && part.kind === 'hair' && part.alpha && !part.soft) {   // hair is drawn twice (not at the far level): its solid middle cut out and written to depth, then its feathered ends blended over the skin and the scene (no hard paper edge at the hairline, no dots)
      const fr = fit(new THREE.SkinnedMesh(sm.geometry, material(P, part, hq, look, true))); fr.name = sm.name + '_ends'; fr.userData.part = part; fr.userData.lod = lv; fr.userData.ends = true; fr.renderOrder = 2; fr.layers.enable = NOCAST; /* never a shadow caster: its solid twin casts */ out.push(fr); } }
  if (lo) { if (!CAST_MAT) CAST_MAT = new THREE.MeshBasicMaterial({ colorWrite: false }); const c = fit(new THREE.SkinnedMesh(lo.geo, CAST_MAT)); c.name = 'person_caster'; c.userData.part = { name: 'caster', kind: 'caster' }; c.userData.lod = lv; c.userData.caster = true; c.layers.set(CASTER); out.push(c); }   // (seen only by the shadow camera; the shadow pass draws it with its own depth material)
  return out;
}
// one bounding sphere a body, shared by all its skinned meshes: centred on the hips, 1.3 m round (arms up, lying down, a
// stagger), in the root's own centimetres. chars.js personPick moves it with the hips every frame. three would otherwise
// work one out from the first pose it saw and keep it; with none, every body was drawn every frame wherever it was.
export const cullSphere = (hips) => hips.userData.cull || (hips.userData.cull = new THREE.Sphere(hips.position.clone(), 130));
export const loadPeople = (names, lod = 0) => Promise.all([...new Set(names)].map((n) => loadPerson(n, lod)));
export function releasePeople() { for (const P of LOADED.values()) for (const g of P.geo.values()) if (g && g.dispose) g.dispose(); for (const t of TEX.values()) t.dispose(); for (const m of MATS.values()) m.dispose(); LOADED.clear(); TEX.clear(); MATS.clear(); dropAtlases(); }
function dropAtlases() { for (const a of ATLAS.values()) a.rt.dispose(); ATLAS.clear(); }
