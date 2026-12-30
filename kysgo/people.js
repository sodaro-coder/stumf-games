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
function personRig(P, bones) {
  const m = P.meta, r0 = bones[0].userData; if (r0.personRig) return r0.personRig; if (!m.rest) return bones;
  if (!P.hipsOff) P.hipsOff = new THREE.Vector3().fromArray(m.rest, 0).sub(bones[0].position);   // how far this body's hips rest from the rig's: the clips' hip path is moved by it (personClips)
  for (let i = 0; i < m.bones.length; i++) bones[i].position.fromArray(m.rest, i * 3);
  const all = bones.slice();
  for (const h of m.helpers || []) { const b = new THREE.Bone(), u = b.userData; b.name = h.n; u.of = bones[h.of]; u.q = new THREE.Quaternion().fromArray(h.q);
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
export function personMeshes(name, bones, { hq = true, skip = null, look = null } = {}) {
  const P = LOADED.get(name); if (!P) return null;
  bones = personRig(P, bones);
  const inv = new Float32Array(P.bin, P.meta.inv, bones.length * 16), inverses = bones.map((_, i) => new THREE.Matrix4().fromArray(inv, i * 16)), skel = new THREE.Skeleton(bones, inverses), out = [];
  for (const part of P.meta.parts) { if (skip && skip(part)) continue; const sm = new THREE.SkinnedMesh(geometry(P, part), material(P, part, hq, look)); sm.name = 'person_' + part.name; sm.frustumCulled = false; sm.userData.part = part; sm.bind(skel, new THREE.Matrix4()); out.push(sm); }
  return out;
}
export const loadPeople = (names) => Promise.all([...new Set(names)].map(loadPerson));
export function releasePeople() { for (const P of LOADED.values()) for (const g of P.geo.values()) g.dispose(); for (const t of TEX.values()) t.dispose(); for (const m of MATS.values()) m.dispose(); LOADED.clear(); TEX.clear(); MATS.clear(); }
