// Realistic people: bodies sculpted from MakeHuman's free (CC0) human, with photo skin, hair and clothes, built ahead of
// time by tools/people/build.mjs onto this game's own skeleton. A person is a handful of skinned meshes that share the
// soldier's bones, each with its own bind matrices, so every animation, hit reaction and ragdoll moves them as it is.
import * as THREE from '../sdk/three.module.min.js';
import { litPatch } from './world.js';
const DIR = 'models/people/', LOADED = new Map(), WAIT = new Map(), TEX = new Map(), MATS = new Map();
export const personReady = (name) => LOADED.has(name);
export function loadPerson(name) {
  if (LOADED.has(name) || WAIT.has(name)) return WAIT.get(name) || Promise.resolve(LOADED.get(name));
  const p = Promise.all([fetch(DIR + name + '.json').then((r) => (r.ok ? r.json() : null)), fetch(DIR + name + '.bin').then((r) => (r.ok ? r.arrayBuffer() : null))])
    .then(([meta, bin]) => { WAIT.delete(name); if (!meta || !bin) return null; const P = { meta, bin, geo: new Map() }; LOADED.set(name, P); return P; }).catch(() => { WAIT.delete(name); return null; });
  WAIT.set(name, p); return p;
}
function tex(name) { let t = TEX.get(name); if (!t) { t = new THREE.TextureLoader().load(DIR + name); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = 4; TEX.set(name, t); } return t; }
function geometry(P, part) {
  let g = P.geo.get(part.name); if (g) return g;
  const b = P.bin; g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, part.pos, part.n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b, part.nrm, part.n * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b, part.uv, part.n * 2), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(b, part.si, part.n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(b, part.sw, part.n * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(part.i32 ? new Uint32Array(b, part.idx, part.tris * 3) : new Uint16Array(b, part.idx, part.tris * 3), 1));
  P.geo.set(part.name, g); return g;
}
// what each kind of surface is made of (skin has a soft sheen, eyes are wet, cloth and hair are matte)
const KIND = { skin: { roughness: 0.62 }, eye: { roughness: 0.12 }, teeth: { roughness: 0.3 }, hair: { roughness: 0.75 }, cloth: { roughness: 0.9 } };
// look: { skin: a skin texture's name (any body can wear any skin), skinTint, tint: { top, legs, shoes, gloves, suit, dress, hair, brows: colour } }
function material(P, part, hq, look) {
  const dye = look && look.tint && look.tint[part.name], skin = part.kind === 'skin' && look ? look.skin : null, st = part.kind === 'skin' && look ? look.skinTint : null;
  const key = P.meta.name + '|' + part.name + '|' + (hq ? 1 : 0) + '|' + (dye || '') + '|' + (skin || '') + '|' + (st || ''); let m = MATS.get(key); if (m) return m;
  const o = { map: skin ? tex(skin + '.webp') : part.tex ? tex(part.tex) : null, color: part.color ? new THREE.Color().setRGB(part.color[0], part.color[1], part.color[2]) : new THREE.Color(1, 1, 1) };
  if (part.alpha) { o.alphaTest = part.kind === 'hair' ? 0.3 : 0.5; o.transparent = false; } if (part.two) o.side = THREE.DoubleSide;
  m = hq ? new THREE.MeshStandardMaterial({ ...o, metalness: 0, ...(KIND[part.kind] || KIND.cloth) }) : new THREE.MeshLambertMaterial(o);
  if (dye) m.color.multiply(new THREE.Color(dye)); if (st) m.color.multiply(new THREE.Color(st));
  litPatch(m, 'dyn');   // the world's baked sun and shade fall on them as on every other body
  MATS.set(key, m); return m;
}
// the meshes of a loaded person, bound to a soldier's bones (bones: the rig's bone objects in chars.json order)
export function personMeshes(name, bones, { hq = true, skip = null, look = null } = {}) {
  const P = LOADED.get(name); if (!P) return null;
  const inv = new Float32Array(P.bin, P.meta.inv, bones.length * 16), inverses = bones.map((_, i) => new THREE.Matrix4().fromArray(inv, i * 16)), skel = new THREE.Skeleton(bones, inverses), out = [];
  for (const part of P.meta.parts) { if (skip && skip(part)) continue; const sm = new THREE.SkinnedMesh(geometry(P, part), material(P, part, hq, look)); sm.name = 'person_' + part.name; sm.frustumCulled = false; sm.userData.part = part; sm.bind(skel, new THREE.Matrix4()); out.push(sm); }
  return out;
}
export const loadPeople = (names) => Promise.all([...new Set(names)].map(loadPerson));
export function releasePeople() { for (const P of LOADED.values()) for (const g of P.geo.values()) g.dispose(); for (const t of TEX.values()) t.dispose(); for (const m of MATS.values()) m.dispose(); LOADED.clear(); TEX.clear(); MATS.clear(); }
