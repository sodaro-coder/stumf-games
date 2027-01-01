// Realistic animated soldiers: a Mixamo character with Mixamo motion-captured animations (idle, walk/run in every
// direction, crouch, jump, fire, reload, throw, hit, death, dance), packed by STUMF into chars.json + chars.bin and
// rebuilt here without any loader library. Each player gets its own bones and animation mixer; the mesh, textures and
// clips are shared. The upper body bends with the player's aim, the gun sits in the right hand, and agents' joke
// headgear rides on the head bone.
import { startRagdoll, stepRagdoll, stopRagdoll, ragdollLose, ragdollTrack } from './ragdoll.js';
import * as THREE from '../sdk/three.module.min.js';
import { litPatch } from './world.js';
import { glowMask, glowify, gunSurface } from './models.js';
import { loadGLB, modelManifest, modelFile, texTierKey } from './glb.js';
import { personReady, personMeshes, personClips, peopleTier, clothWeave, cullSphere } from './people.js';
import { figureMeshes, figureClips } from './figure.js';
import { tpRecoilStep } from './vmanim.js';
import { graspHand, gunGap, levelHand, pastEdge } from './grasp.js';
import { woundPose } from './hurt.js';

let D = null, P = null;
// the real soldiers (models/, assetbuild.py): photographed-texture operators on a Mixamo skeleton, so the game's own
// Mixamo clips play on them by bone name. CT: the black-clad SWAT operator; T: the multicam operator. Each is ONE skinned
// mesh with one atlas material (one draw call). hq: the full model; otherwise the light one (phones). Cloth in the
// shade is lit only by the sky: the sky light is raised (1.8) and the baked cavity AO softened so multicam reads, not black.
// KYS_RAWSKY keeps that raise: world.js scales every other body's sky down to the ground's, which took the soldiers 2-3x darker than live.
export const SOLDIER_MODEL = { CT: 'operator', T: 'operator2' };
const MODELS = { hi: {}, lo: {} }, MP = {};
let MV = 0;
export const soldierModelsV = () => MV;   // goes up when a soldier model arrives (the game rebuilds its rigs with it)
function loadSoldierModels(tier) {
  const key = texTierKey(tier);   // Ultra's 2K files and High's 1K ones are separate loads (Auto can step Ultra down)
  return MP[key] || (MP[key] = modelManifest().then((man) => Promise.all(Object.entries(SOLDIER_MODEL).map(([team, id]) => (man[id]
    ? loadGLB(modelFile(man[id], tier)).then((m) => { if (texTierKey(tier) !== key) return; m.scene.traverse((o) => { if (o.material && o.material.isMeshStandardMaterial) { o.material.envMapIntensity = 1.8; o.material.aoMapIntensity = 0.6; o.material.defines = { ...o.material.defines, KYS_RAWSKY: '', KYS_BODY: '', KYS_SHEEN: '0.1' }; o.material.needsUpdate = true; } }); const old = MODELS[tier][team]; MODELS[tier][team] = m; MV++; if (old && old !== m) setTimeout(() => old.scene.traverse((o) => { if (o.material) for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) if (o.material[k]) o.material[k].dispose(); }), 3000); }).catch((e) => console.warn('soldier model', id, e.message)) : null)))));
}
// the far level (tools/people/soldierfar.mjs: the light file cut to 2000-2600 triangles, geometry and skin only): put on the soldier's own body mesh past FAR_PX, drawn with its own material
const FARG = {}; let FARP = null;
function loadSoldierFar() { return FARP || (FARP = modelManifest().then((man) => Promise.all(Object.entries(SOLDIER_MODEL).map(([team, id]) => (man[id] && man[id].files.far ? loadGLB(man[id].files.far).then((m) => { m.scene.traverse((o) => { if (o.isSkinnedMesh && !FARG[team]) FARG[team] = o.geometry; }); MV++; }) : null)))).catch(() => null)); }
// hq: true / false = also fetch the real soldier models for that tier (the game does); left out = the built soldier only
// (menu pictures never trigger the big download)
// a step down: the real soldiers' textures leave the GPU (they upload again if a soldier still wears them)
export function releaseSoldiers() { for (const t of ['hi', 'lo']) for (const m of Object.values(MODELS[t])) if (m) m.scene.traverse((o) => { if (o.material) for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) o.material[k].dispose(); }); }
// lightFirst (phones): the light soldier and the far level first (2.6 MB, not 11), so a match on a phone line shows real
// soldiers seconds sooner; the full one waits for loadSoldierFull(), which game.js calls once the match is drawing
export const loadSoldierFull = () => loadSoldierModels('hi');
export function loadChars(hq, lightFirst = false) {
  if (!P) P = Promise.all([fetch('chars.json').then((r) => (r.ok ? r.json() : null)), fetch('chars.bin').then((r) => (r.ok ? r.arrayBuffer() : null))])
    .then(([j, b]) => { D = j && b ? build(j, b) : null; return D; }).catch(() => null);
  if (hq !== undefined) { if (hq && lightFirst) loadSoldierModels('lo').then(() => loadSoldierFar()); else loadSoldierModels(hq ? 'hi' : 'lo').then(() => { if (hq) loadSoldierModels('lo'); loadSoldierFar(); }); }   // High and up: the light one too, for soldiers far away; every tier: the far geometry
  return P;
}
// a working copy of a loaded model: its own bones, the skinned mesh bound to them; geometry and material shared
function cloneRig(src) {
  const c = src.clone(true), a = [], b = []; src.traverse((o) => a.push(o)); c.traverse((o) => b.push(o));
  const map = new Map(a.map((o, i) => [o, b[i]]));
  b.forEach((o, i) => { if (o.isSkinnedMesh) { const sk = a[i].skeleton; o.bind(new THREE.Skeleton(sk.bones.map((x) => map.get(x)), sk.boneInverses), o.bindMatrix); o.frustumCulled = false; } });
  return c;
}
export const charsReady = () => !!D;

const UPPER = /Spine|Neck|Head|Shoulder|Arm|Hand/;
const LEANF = 0;   // negative about the rig's right (+x) tips the chest forward   // radians of forward lean for an armed stance (spread over the three spine bones)   // bones an upper-body overlay (fire, reload, throw, hit) may move
function build(j, bin) {
  const c = j.characters[0];
  const meshes = c.meshes.map((m) => {
    const g = new THREE.BufferGeometry(), n = m.count;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, m.position, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, m.normal, n * 3), 3, true));
    if (m.uv >= 0) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, m.uv, n * 2), 2));
    if (m.ao >= 0 && m.ao != null) g.setAttribute('ao', new THREE.BufferAttribute(new Uint8Array(bin, m.ao, n), 1, true));   // baked ambient occlusion (charbuild.py)
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bin, m.skinIndex, n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bin, m.skinWeight, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(m.index32 ? new Uint32Array(bin, m.index, m.indexCount) : new Uint16Array(bin, m.index, m.indexCount), 1));
    const inv = new Float32Array(bin, m.inverses, m.joints.length * 16), inverses = m.joints.map((_, k) => new THREE.Matrix4().fromArray(inv, k * 16));
    return { g, inverses, joints: m.joints, bind: new THREE.Matrix4().fromArray(m.bindMatrix), name: m.name };
  });
  const clips = {};
  for (const cl of c.clips) {
    const times = new Float32Array(cl.n); for (let k = 0; k < cl.n; k++) times[k] = k / cl.fps;
    const tracks = [];
    for (const t of cl.tracks) {
      const bone = c.bones[t.b].n;
      if (t.k === 'q') { const q = new Int16Array(bin, t.o, cl.n * 4), v = new Float32Array(cl.n * 4); for (let i = 0; i < v.length; i++) v[i] = q[i] / 32767; tracks.push(new THREE.QuaternionKeyframeTrack(bone + '.quaternion', times, v)); }
      else tracks.push(new THREE.VectorKeyframeTrack(bone + '.position', times, new Float32Array(bin, t.o, cl.n * 3)));
    }
    clips[cl.name] = new THREE.AnimationClip(cl.name, cl.dur, tracks);
    clips[cl.name].loop = cl.loop;
  }
  for (const k of ['fire', 'reload', 'throw', 'hit']) {   // upper-body versions: the legs keep walking underneath
    const src = clips[k]; if (!src) continue;
    clips[k + 'Up'] = new THREE.AnimationClip(k + 'Up', src.duration, src.tracks.filter((t) => UPPER.test(t.name.split('.')[0])));
  }
  return { c, meshes, clips, tex: new Map(), mats: new Map() };
}

function texture(name) {
  if (D.tex.has(name)) return D.tex.get(name);
  const t = new THREE.TextureLoader().load(name); t.colorSpace = name.includes('_n_') ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.flipY = false;
  D.tex.set(name, t); return t;
}
// one material per (team, tint, quality, glow); tint = an agent's colour washed over the uniform; glow = a Mythic
// outfit's energy veins, which crawl over the uniform and pulse
function material(team, tint, hq, glow, costume = null) {
  const key = `${team}|${tint || ''}|${hq}|${glow ? glow.glow + glow.t : ''}|${costume ? costume.key : ''}`;
  if (D.mats.has(key)) return D.mats.get(key);
  const res = hq ? 1024 : 512;
  const m = new THREE.MeshLambertMaterial({ map: texture(`soldier_${team === 'CT' ? 'ct' : 't'}_${res}.jpg`), normalMap: hq ? texture(`soldier_n_${res}.jpg`) : null });
  if (tint && !costume) m.color.set(tint).lerp(new THREE.Color(1, 1, 1), glow ? 0.15 : 0.35);
  if (glow) glowify(m, glowMask({ t: glow.t, glow: glow.glow }, 3), 0.9);
  litPatch(m, 'body');
  if (costume) dye(m, costume);
  D.mats.set(key, m); return m;
}

// ---- costumes: the soldier re-dyed per body region -----------------------------------------------------------------
// The uniform photo keeps every seam, scratch and fold; only its colours change. Regions come from the model's rest
// pose (centimetres, z up, front +y): head, torso, arms, hips, legs. Armour plates and the undersuit stay told apart
// (plates take the colour, the suit a darker cut of it), bare-skin costumes smooth the armour detail out to skin, and
// a few outfits add a pattern: the mime's stripes, the hotdog's mustard squiggle, the cone's reflective bands.
const SKINNY = (L) => L.body === L.head || !!L.speedo || !!L.bikini;
export function costumeOf(L) {
  if (!L || L.plain || L.model === 'log') return null;
  const skin = SKINNY(L), c = (v, d) => new THREE.Color(v || d);
  const cs = {
    head: c(L.head, '#c89a74'), torso: c(L.body), arms: c(L.arms || L.body), hips: c(L.speedo || L.bikini || L.hips || L.legs), legs: c(L.legs),
    skin: skin ? 1 : 0, speedo: L.speedo || L.bikini ? 1 : 0, bikini: L.bikini ? 1 : 0, stripes: L.stripes ? 1 : 0, mustard: L.mustard ? 1 : 0, bands: L.hat === 'cone' ? 1 : 0, belly: L.belly ? 1 : 0,
  };
  cs.key = [L.head, L.body, L.legs, L.speedo, L.stripes, L.mustard, L.hat, L.belly, L.bikini].join(',');
  return cs;
}
function dye(m, cs) {
  m.color.set(1, 1, 1);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, { cHead: { value: cs.head }, cTorso: { value: cs.torso }, cArms: { value: cs.arms }, cHips: { value: cs.hips }, cLegs: { value: cs.legs },
      cFlags: { value: new THREE.Vector4(cs.skin, cs.stripes, cs.mustard, cs.bands) }, cFlags2: { value: new THREE.Vector4(cs.speedo, cs.belly, cs.bikini || 0, 0) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nuniform vec3 cHead; uniform vec3 cTorso; uniform vec3 cArms; uniform vec3 cHips; uniform vec3 cLegs; uniform vec4 cFlags; uniform vec4 cFlags2;')
      .replace('#include <map_fragment>', `#include <map_fragment>
	{
		vec3 tx = diffuseColor.rgb; float lum = dot(tx, vec3(0.299, 0.587, 0.114));
		float plate = smoothstep(0.07, 0.2, lum), z = vRest.z, ax = abs(vRest.x);
		vec3 c = cTorso; float skinR = cFlags.x;
		if (z > 152.0) { c = cHead; skinR = 1.0; }
		else if (ax > 20.0 && z > 96.0) c = cArms;
		else if (z < 90.0) c = cLegs;
		else if (z < 106.0) { c = cHips; if (cFlags2.x > 0.5) skinR = 0.0; }
		if (cFlags.y > 0.5 && z > 96.0 && z < 152.0 && ax < 20.0 && fract(z / 11.0) < 0.5) c = vec3(0.05);   // mime stripes
		if (cFlags.w > 0.5 && ((z > 112.0 && z < 120.0) || (z > 128.0 && z < 136.0))) c = vec3(0.92, 0.94, 0.9);   // reflective cone bands
		if (cFlags.z > 0.5 && vRest.y > 4.0 && z > 92.0 && z < 150.0 && abs(vRest.x - sin(z * 0.55) * 7.0) < 2.2) c = vec3(0.95, 0.72, 0.05);   // mustard
		if (cFlags2.z > 0.5 && z > 124.0 && z < 135.0 && ax < 17.0) { c = cHips; skinR = 0.0; }   // a bikini top
		c = max(c, vec3(0.05));   // near-black outfits still show their folds and plates
		// plates take the colour with the photo's light and scratches; the undersuit a darker, matte cut of it
		float detail = plate > 0.5 ? clamp(lum / 0.36, 0.35, 1.35) : clamp(0.55 + lum * 9.0, 0.5, 1.2);
		vec3 dyed = c * mix(0.42 * detail, detail, plate);
		vec3 bare = c * mix(0.88, 1.06, smoothstep(0.0, 0.4, lum));   // skin: the armour detail smoothed away
		diffuseColor.rgb = mix(dyed, bare, skinR);
	}`);
  };
  const k0 = m.customProgramCacheKey;
  m.customProgramCacheKey = () => k0() + '|costume';
  return m;
}

// ---- the realistic agent: a human body in real clothes (charbuild.py) for every ordinary agent ----------------------
// Joke and Mythic costumes keep the armoured soldier; agents in a uniform, a balaclava, a helmet or a shemagh are the
// human: shirt, plate carrier, cargo trousers, balaclava, gloves and boots, each in a scanned fabric (Poly Haven),
// coloured from the agent's look.
const HAT_UP = 0.11, HAT_BACK = 0.03, HAT_FIT = 0.94;
// the same hats on a realistic person's head: [up, back, size (or size across, up, front to back)] for each. Measured in the
// hat's own frame on the twelve bodies (they agree within a centimetre): eyes at 0.22, brows 0.24, hairline 0.29, crown
// 0.33 (hair 0.345), ears at 0.225 and 9.5 cm out, the skull's middle 3.5 cm forward of the head bone. A hat's rim goes
// where the head is as wide as the rim (higher up, where the skull narrows, it reads as floating): a cap's rim and a
// toque's band a finger above the brows, a cone's brim there too with the head inside it, a beret as a soft cap over the
// crown (it was a flat disc), a headset's cups on the ears, curlers in the hair. The mascot pieces (swirl, beak, stem) and the dunce cap are drawn
// to the person's head in hat() itself (PM), so they take no lift; the helmet's is the gear helmet's [up, forward, size]; the shemagh and the balaclava are knitted into the body (tools/people BALA).
const PHAT = { cap: [0.036, -0.022, 0.95], toque: [-0.002, -0.025, 1.1], cone: [0.002, -0.035, 1.18], beret: [-0.081, -0.035, 0.73, 1.33, 0.81], headset: [0.127, -0.02, 0.76], curlers: [0.01, -0.022, 0.95], bun: [0.045, -0.03, 0.9], swirl: [0, 0, 1], beak: [0, 0, 1], stem: [0, 0, 1], dunce: [0, 0, 1], helmet: [0.116, -0.032, 0.76], shemagh: [0, 0, 1], balaclava: [0, 0, 1], ...(globalThis.__PHAT || {}) }, PHAT0 = [0, 0, 1];
// the squad's own pieces on a person's head: the hot dog's bun against the hood; a cap and the fur hat are drawn to the head's own measure (hat()), so they take no fit
const PHAT_OWN = { ushanka: [0, 0, 1], bun: [0.045, -0.03, 0.9], cap: [0, 0, 1], ...(globalThis.__PHAT_OWN || {}) }, phatOf = (L) => PHAT_OWN[L.ushanka ? 'ushanka' : L.hat] || PHAT[L.hat];
// where a mascot's pieces go on the onesie's hood, in the head group's own frame (PHAT0): its crown, the brow edge of its opening, how far forward that edge is, the top of a full head of hair
const PM = { crown: 0.322, brow: 0.25, front: -0.108, hair: 0.385, ...(globalThis.__PM || {}) };
// a helmet on a person (over the operator's balaclava): [up, forward, size] for the gear helmet built for the small head, and the smoked visor that hangs from it
const HELM_P = PHAT.helmet, VEST_P = [-0.065, -0.045, 1.06, 1.12, 0.92, ...(globalThis.__VEST_P || [])].slice(-5);
const HUMAN_HATS = new Set(['balaclava', 'helmet', 'shemagh', 'none', undefined]);
// A costume that is a person in ordinary clothes with their own hat or hair (a cardigan and curlers, chef's whites), or
// in nothing but a pair of trunks. They used to be the armoured soldier painted in the costume's colours, which read as
// pink or skin-coloured armour. They are people, so they get the human body: a bare head under their own hat, no plate
// carrier, plain cloth without the flannel check; a trunks look is skin all over with the trunks drawn on (bareSkin).
export const bareSkin = (L) => !!L && !!L.speedo && !L.bikini && !L.real && !L.glow && !L.model;
// A story character drawn as a person (they have a face: hair, a beard) is one too, on every tier: the hospital gown, the
// gold chains and the fur hat their lines talk about are theirs whether or not the device runs the detailed models.
// hat: 'none' is a bare head too (a doctor, a zombie, a man in a suit: they were drawn in a balaclava and a plate carrier).
export const civLook = (L) => !!L && !L.plain && !L.glow && !L.model && !L.bikini && !L.mustard && !L.eyes
  && (bareSkin(L) || !L.speedo && L.body !== L.head && (!HUMAN_HATS.has(L.hat) || L.hat === 'none' || !!L.face || !!L.gown));
// A mascot suit (the hotdog, the banana, the pigeon, the hazmat suit: one colour head to toe, or googly eyes, or mustard):
// a person in a fleece suit with its hood up and their face showing through it, the mascot's head pieces on top.
export const suitLook = (L) => !!L && !L.plain && !L.glow && !L.model && !L.bikini && !L.speedo && (!!L.eyes || !!L.mustard || L.body === L.head);
// ordinary clothes have sleeves to the wrist (the body's shirt stops above the elbow); a gown, rags (short: true) and bare skin don't
export const longSleeves = (L) => civLook(L) && !bareSkin(L) && !L.gown && !L.short;
// what a player sees of their own arms in first person: the sleeve and the hand of the look they wear
export function armColours(L, team) {
  const def = team === 'T' ? ['#5e5440', '#2c2824'] : ['#33445c', '#1e2126'];
  if (!L) return def;
  if (L.model === 'log' && L.person) return [L.person.tint.top, L.gloves];   // the log costume: brown sleeves out of the arm holes, gloves
  if (L.figure) { const sk = L.figure.skin || '#e0b090'; return [sk, sk, true]; }   // a child figure: short sleeves, bare forearms and hands
  if (suitLook(L)) return [L.body, L.body];
  if (civLook(L)) { const sk = L.head || '#c89a74', long = longSleeves(L); return [long ? L.body : sk, L.gloves || sk, !long]; }   // third: the forearm is bare skin, not cloth
  return def;
}
export const isHuman = (L) => !!L && (!!L.real || civLook(L) || suitLook(L) || !L.glow && !L.model && !L.speedo && !L.bikini && !L.stripes && !L.mustard && !L.belly && !L.eyes && L.body !== L.head && HUMAN_HATS.has(L.hat));   // real: a story character on the realistic body (bare head, its own clothes)
const CLOTH = { human_shirt: 'linen', human_pants: 'twill', human_vest: 'cordura', human_belt: 'cordura', human_bala: 'knit', human_glove: 'leather', human_boot: 'leather', human_shemagh: 'linen', human_helmet: 'cordura' };
const HEADGEAR = { human_helmet: (L) => L.hat === 'helmet', human_shemagh: (L) => L.hat === 'shemagh', human_visor: (L) => !!L.visor };
function clothTex(name) {
  const k = 'cloth:' + name; if (D.tex.has(k)) return D.tex.get(k);
  const t = new THREE.TextureLoader().load(`cloth_${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
  D.tex.set(k, t); return t;
}
function humanColors(L, team) {
  const ct = team === 'CT';
  if (bareSkin(L)) { const sk = L.head || '#c89a74';   // skin where the shirt, trousers and gloves were; the belt is the trunks' waistband; plain white trainers
    return { human_shirt: sk, human_pants: sk, human_glove: sk, human_skin: sk, human_bala: sk, human_belt: sk, human_boot: '#e6e2d8', human_vest: sk,
      human_eye: '#e6e0d6', human_iris: '#3a2416', human_helmet: ct ? '#2a3646' : '#5e5944', human_shemagh: '#d8c6a0', human_visor: '#0c0e12' }; }
  const civ = civLook(L);
  if (suitLook(L)) { const lg = L.legs || L.body;
    return { human_shirt: L.body, human_pants: lg, human_glove: L.body, human_skin: L.skin || '#d8a888', human_bala: L.head || L.body, human_belt: L.body, human_boot: '#' + new THREE.Color(lg).multiplyScalar(0.62).getHexString(), human_vest: L.body,
      human_eye: '#e6e0d6', human_iris: '#3a2416', human_helmet: ct ? '#2a3646' : '#5e5944', human_shemagh: '#d8c6a0', human_visor: '#0c0e12' }; }
  if (L.gown && civ) { const sk = L.head || '#c89a74';   // a hospital gown: one garment to above the knee, bare shins, grip socks
    return { human_shirt: L.body, human_pants: sk, human_glove: sk, human_skin: sk, human_bala: sk, human_belt: L.body, human_boot: L.shoes || '#d6d8d2', human_vest: L.body,
      human_eye: '#e6e0d6', human_iris: '#3a2416', human_helmet: ct ? '#2a3646' : '#5e5944', human_shemagh: '#d8c6a0', human_visor: '#0c0e12' }; }
  return {
    human_shirt: L.body || (ct ? '#3c4e66' : '#7a6a4a'), human_pants: L.legs || (ct ? '#2c3442' : '#4e4636'),
    human_vest: ct ? '#2a3038' : '#5e5944', human_belt: '#23211d', human_bala: L.hat === 'balaclava' ? (L.hatColor || '#22231f') : (ct ? '#1c2028' : '#2a2822'),
    human_glove: civ ? (L.gloves || L.head || '#c89a74') : '#1d1c1a', human_boot: civ ? (L.shoes || '#2a2622') : ct ? '#1e1e20' : '#3a2e24', human_skin: L.head || '#c89a74', human_eye: '#e6e0d6', human_iris: '#3a2416',
    human_helmet: L.hat === 'helmet' ? (L.hatColor || '#2a3646') : (ct ? '#2a3646' : '#5e5944'), human_shemagh: L.hatColor || '#d8c6a0', human_visor: '#0c0e12',
  };
}
function humanMat(part, L, team, hq) {
  const col = humanColors(L, team)[part] || '#888', cloth = CLOTH[part], plaid = (part === 'human_shirt' && team !== 'CT') || part === 'human_shemagh' ? 1 : 0;
  const key = `h|${part}|${col}|${hq}|${plaid}`;
  if (D.mats.has(key)) return D.mats.get(key);
  const rough = part === 'human_eye' || part === 'human_iris' || part === 'human_visor' ? 0.15 : part === 'human_skin' ? 0.55 : part === 'human_boot' ? 0.6 : part === 'human_helmet' ? 0.6 : 0.95;
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: part === 'human_visor' ? 0.4 : 0 });
  if (part === 'human_boot') m.side = THREE.DoubleSide;   // the lofted boot's end caps
  litPatch(m, 'body');
  { // baked ambient occlusion: creases, collars, under the plate carrier
    const lit0 = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      lit0(sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao;\nvarying float vAO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = ao;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAO;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.indirectDiffuse *= vAO; reflectedLight.directDiffuse *= mix(1.0, vAO, 0.55); reflectedLight.indirectSpecular *= vAO;' + (part === 'human_skin'
          // skin: light scattered under it. Shadowed sides keep a warm red, edges facing away (ears, nose, fingers against the light) glow a little
          ? '\n\t{ float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0); reflectedLight.indirectDiffuse *= vec3(1.1, 0.96, 0.93); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.85, 0.22, 0.12) * 0.22 * rim * rim * vAO; }' : ''));
    };
    m.customProgramCacheKey = () => part === 'human_skin' ? 'human-ao-skin' : 'human-ao';
  }
  if (cloth && hq) {
    const lit = m.onBeforeCompile, det = clothTex(cloth), nrm = clothTex(cloth + 'n');   // (lighting + AO already patched in)
    const tile = { linen: 1 / 45, twill: 1 / 40, cordura: 1 / 34, knit: 1 / 26, leather: 1 / 36 }[cloth];   // cm per repeat (the scans are ~0.3-0.5 m across)
    m.onBeforeCompile = (sh, r) => {
      lit(sh, r);
      Object.assign(sh.uniforms, { detTex: { value: det }, nrmTex: { value: nrm }, tileK: { value: tile }, plaidOn: { value: plaid }, soleOn: { value: part === 'human_boot' ? 1 : 0 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRestP;\nvarying vec3 vRestN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestP = position; vRestN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRestP; varying vec3 vRestN; uniform sampler2D detTex; uniform sampler2D nrmTex; uniform float tileK; uniform float plaidOn; uniform float soleOn;
vec4 tri3(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.yz * tileK) * w.x + texture2D(t, p.xz * tileK) * w.y + texture2D(t, p.xy * tileK) * w.z; }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
	vec3 tw = pow(abs(normalize(vRestN)), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
	float hDet = tri3(detTex, vRestP, tw).r;
	vec3 tN = tri3(nrmTex, vRestP, tw).rgb;
	diffuseColor.rgb *= 0.8 + hDet * 0.4;
	if (plaidOn > 0.5) {   // a worn flannel check
		vec2 g = fract(vec2(vRestP.x + vRestP.y * 0.3, vRestP.z) / 5.2);
		float band = smoothstep(0.62, 0.66, g.x) * smoothstep(0.98, 0.94, g.x) + smoothstep(0.62, 0.66, g.y) * smoothstep(0.98, 0.94, g.y);
		float thin = smoothstep(0.03, 0.0, abs(g.x - 0.3)) + smoothstep(0.03, 0.0, abs(g.y - 0.3));
		diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, clamp(band, 0.0, 1.0) * 0.8) + vec3(0.06, 0.05, 0.035) * thin;
	}
	if (soleOn > 0.5 && vRestP.z < 2.8) diffuseColor.rgb *= 0.3;   // rubber sole`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = clamp(roughnessFactor * mix(0.75, 1.15, tN.b), 0.05, 1.0);');
    };
    m.customProgramCacheKey = () => 'human-cloth';
  }
  D.mats.set(key, m); return m;
}

// ---- the human in ONE draw call -------------------------------------------------------------------------------------
// The body's parts (shirt, trousers, boots, gloves, balaclava, belt, plate carrier, skin, eyes, and a shemagh or visor
// when worn) are merged into one skinned mesh with a per-vertex part number, and one material colours and finishes each
// part from small uniform arrays: its colour, roughness, metalness, which scanned fabric it is made of, and flags (flannel
// check, rubber sole, skin). The fabrics live in one texture array (normal xy + roughness + height per layer), sampled
// triplanar in the body's rest space so the weave stays put on the cloth as it moves; the height also bumps the
// lighting (a real weave, not a flat colour). A soldier is 1 draw (2 with a bought helmet) instead of 11-13, in the
// main pass and in the shadow pass: about 250 fewer draw calls with ten players, which is what weak integrated
// graphics run out of first. The helmet stays its own mesh so a bought one can show.
const HPARTS = ['human_shirt', 'human_pants', 'human_boot', 'human_glove', 'human_bala', 'human_belt', 'human_vest', 'human_shemagh', 'human_visor', 'human_skin', 'human_eye', 'human_iris'];
const CLOTH_IDX = { linen: 0, twill: 1, cordura: 2, knit: 3, leather: 4 }, CLOTH_TILE = [1 / 45, 1 / 40, 1 / 34, 1 / 26, 1 / 36];

// ---- story faces: hair, beard and brows grown from the realistic body's own head (no re-rig) ------------------------
// The scalp, jaw and brow triangles of the skin mesh are copied, pushed out along their normals by a few millimetres and
// drawn with a procedural strand texture; they keep the skin's bone weights, so they move with the head. Styles:
// hair: 'buzz' | 'short' | 'none';  beard: 'full' | 'goatee' | 'stubble' | 'mustache' | 'none';  plus colours.
let strandTex = null;
function strands() {
  if (strandTex) return strandTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 900; k++) { const x = Math.random() * 128, y = Math.random() * 128, l = 6 + Math.random() * 14, v = 90 + Math.random() * 120 | 0;
    g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y + l); g.stroke(); }
  strandTex = new THREE.CanvasTexture(c); strandTex.wrapS = strandTex.wrapT = THREE.RepeatWrapping; strandTex.colorSpace = THREE.SRGBColorSpace; return strandTex;
}
// where each face part grows, from the eyes in head-width centimetres: [up from, up to, side from, side to, min facing, fwd from, fwd to]
// (zones checked on close-ups: kysgo s14/faces)
export const FACE_ZONES = {
  hair: [[6.5, 99, 0, 99, -2, -99, 99], [3.4, 99, 0, 99, -2, -99, -1], [-3, 99, 0, 99, -2, -99, -7], [-0.5, 99, 6.4, 99, -2, -99, -1.5]],   // crown; above the forehead but back from the brow; the back; above the ears
  brow: [[0.9, 2.9, 0.8, 5.4, 0.3, -99, 99]],
  mustache: [[-6.7, -4.5, 0, 3.1, 0.2, -99, 99]],
  goatee: [[-12, -7.4, 0, 3, 0.1, -99, 99]],
  full: [[-12.5, -3.6, 0, 7.2, -0.45, -6, 99]],
};
export const faceInfo = new Map();   // triangles picked per face part (tests read it)
function faceParts(F) {
  const key = 'face|' + JSON.stringify(F); if (D.tex.has(key)) return D.tex.get(key);
  const m = D.meshes.find((q) => q.name === 'human_skin'), eye = D.meshes.find((q) => q.name === 'human_eye'); if (!m || !eye) return null;
  const hi = D.c.bones.findIndex((b) => /Head$/.test(b.n)); if (hi < 0) return null;
  const P = m.g.attributes.position, N = m.g.attributes.normal, SI = m.g.attributes.skinIndex, SW = m.g.attributes.skinWeight, ix = m.g.index.array, n = P.count;
  const v = new THREE.Vector3(), headW = new Float32Array(n);
  const inHead = new Set([hi]); for (let pass = 0; pass < 6; pass++) D.c.bones.forEach((b, j) => { if (inHead.has(b.p)) inHead.add(j); });   // the head and what hangs off it (jaw, eyes, lids)
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (inHead.has(m.joints[SI.getComponent(i, k)])) headW[i] += SW.getComponent(i, k);
  // the head's frame in the mesh's own space: centre of the head-weighted vertices, up = the body's long axis, forward
  // = from the head's centre toward the eyes
  const c = new THREE.Vector3(); let cn = 0; for (let i = 0; i < n; i++) if (headW[i] > 0.9) { c.add(v.fromBufferAttribute(P, i)); cn++; } if (!cn) return null; c.divideScalar(cn);
  // up: the axis the head sits along from the body's middle (the longest extent was the arm span in the T pose, which
  // put "up" sideways: brows and moustache came out empty)
  const mid = new THREE.Vector3(); for (let i = 0; i < n; i++) mid.add(v.fromBufferAttribute(P, i)); mid.divideScalar(n); const toHead = c.clone().sub(mid), up = new THREE.Vector3();
  { const a = [Math.abs(toHead.x), Math.abs(toHead.y), Math.abs(toHead.z)], k = a.indexOf(Math.max(...a)); up.setComponent(k, Math.sign(toHead.getComponent(k)) || 1); }
  const ec = new THREE.Box3().setFromBufferAttribute(eye.g.attributes.position).getCenter(new THREE.Vector3());
  // forward: across the line of the two eyes (the eye mesh is widest from eye to eye), towards the side of the head the
  // eyes sit near (the head centre was biased to the face, so "head centre to eyes" pointed sideways on this body)
  const eb = new THREE.Box3().setFromBufferAttribute(eye.g.attributes.position), es = eb.getSize(new THREE.Vector3()), fw = new THREE.Vector3();
  { const hz = [0, 1, 2].filter((k) => !up.getComponent(k)), lat = es.getComponent(hz[0]) > es.getComponent(hz[1]) ? hz[0] : hz[1], fk = hz[0] === lat ? hz[1] : hz[0];
    const HM = D.meshes.find((q) => q.name === 'human_bala') || m, HP = HM.g.attributes.position, HS = HM.g.attributes.skinIndex, HW = HM.g.attributes.skinWeight;   // the whole head (the hood mesh), not the band of skin round the eyes
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < HP.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (inHead.has(HM.joints[HS.getComponent(i, k)])) w += HW.getComponent(i, k); if (w > 0.5) { const x = v.fromBufferAttribute(HP, i).getComponent(fk); lo = Math.min(lo, x); hi = Math.max(hi, x); } }
    fw.setComponent(fk, hi - ec.getComponent(fk) < ec.getComponent(fk) - lo ? 1 : -1); }
  const eyeUp = ec.clone().sub(c).dot(up), unit = 8.4;   // unit ~ the old head unit, kept for the lift and the strand tiling
  const side = new THREE.Vector3().crossVectors(up, fw);
  // measured from the eyes in centimetres (the head's width read as 14 cm), the face's own front by the normals: brows
  // 1-3 cm over the eyes, the moustache 4.6-6.8 cm under them, the chin to 12 cm, the scalp above the forehead
  const hbx = new THREE.Box3(); for (let i = 0; i < n; i++) if (headW[i] > 0.9) hbx.expandByPoint(v.fromBufferAttribute(P, i)); const cm = Math.abs(hbx.getSize(new THREE.Vector3()).dot(side)) / 14, nv = new THREE.Vector3();   // (the head read as 14 cm ear to ear)
  // picked on the bare head's two meshes: the skin (the band round the eyes) and the hood mesh under it (worn bare, as
  // skin: forehead, scalp, cheeks, lips, chin), each triangle by where its middle sits. Landmarks from the hood mesh
  // itself: the nose tip (the head's furthest point forward on the centre line) and the chin (the lowest forward-facing
  // point on it); every part is placed in nose-to-chin lengths (NC) from the nose tip, the way a face is proportioned
  const A = [0, 0, 0, 0], Bv = [0, 0, 0, 0], Cv = [0, 0, 0, 0], out = [], cnt = {};
  const bala = D.meshes.find((q) => q.name === 'human_bala'), meshes = [m, bala].filter(Boolean);
  const LM = { nose: ec, NC: cm };
  const build = (kind, lift, col, alpha, tile) => {
    if (window.__faceCol) col = window.__faceCol[kind] || col;   // (test films: each part in its own colour)
    const pos = [], nrm = [], uv = [], si = [], sw = [], idx = [];
    for (const M of meshes) {
      const P = M.g.attributes.position, N = M.g.attributes.normal, SI = M.g.attributes.skinIndex, SW = M.g.attributes.skinWeight, ix = M.g.index.array, hw = new Float32Array(P.count);
      for (let i = 0; i < P.count; i++) for (let k = 0; k < 4; k++) if (inHead.has(M.joints[SI.getComponent(i, k)])) hw[i] += SW.getComponent(i, k);
      const rel = (i, o) => { v.fromBufferAttribute(P, i).sub(LM.nose); nv.fromBufferAttribute(N, i); o[0] = v.dot(up) / LM.NC; o[1] = v.dot(fw) / LM.NC; o[2] = v.dot(side) / LM.NC; o[3] = nv.normalize().dot(fw); };
      const pickTri = (i0, i1, i2) => { if (kind === 'hair' && (hw[i0] < 0.5 || hw[i1] < 0.5 || hw[i2] < 0.5)) return false;
        rel(i0, A); rel(i1, Bv); rel(i2, Cv);
        const u = (A[0] + Bv[0] + Cv[0]) / 3, f = (A[1] + Bv[1] + Cv[1]) / 3, s = Math.abs((A[2] + Bv[2] + Cv[2]) / 3), nf = (A[3] + Bv[3] + Cv[3]) / 3;
        const T = (window.__faceTune || FACE_ZONES)[kind === 'stubble' ? 'full' : kind];
        if (!T) return false;
        return T.some((z) => u > z[0] && u < z[1] && s >= z[2] && s < z[3] && nf > z[4] && f > z[5] && f < z[6]) && !(kind === 'full' && u < -5.4 && u > -7.6 && s < 2.6 && nf > 0.5);   // (full: the lips left bare)
      };
      const map = new Map();
      for (let t = 0; t < ix.length; t += 3) { if (!pickTri(ix[t], ix[t + 1], ix[t + 2])) continue; cnt[kind] = (cnt[kind] || 0) + 1;
        for (let q = 0; q < 3; q++) { const i = ix[t + q]; if (!map.has(i)) { map.set(i, pos.length / 3); v.fromBufferAttribute(N, i).normalize(); const p0 = new THREE.Vector3().fromBufferAttribute(P, i).addScaledVector(v, lift * unit);
          pos.push(p0.x, p0.y, p0.z); nrm.push(v.x, v.y, v.z); const qq = p0.clone().sub(c); uv.push(qq.dot(side) / unit * tile, qq.dot(up) / unit * tile);
          for (let k = 0; k < 4; k++) { si.push(M.joints[SI.getComponent(i, k)]); sw.push(SW.getComponent(i, k)); } } idx.push(map.get(i)); } }
    }
    faceInfo.set(kind + '|' + JSON.stringify(F), cnt[kind] || 0);
    if (!idx.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx);
    const mat = litPatch(new THREE.MeshStandardMaterial({ color: col, map: strands(), roughness: 0.72, transparent: alpha < 1, opacity: alpha, depthWrite: alpha >= 1, polygonOffset: true, polygonOffsetFactor: -2 }), 'body');
    out.push({ g, mat });
  };
  if (F.hair && F.hair !== 'none') build('hair', F.hair === 'buzz' ? 0.004 : 0.009, F.hairColor || '#2a1d14', F.hair === 'buzz' ? 0.85 : 1, 6);
  if (F.beard && F.beard !== 'none') build(F.beard === 'stubble' ? 'full' : F.beard, F.beard === 'stubble' ? 0.0015 : 0.006, F.beardColor || F.hairColor || '#2a1d14', F.beard === 'stubble' ? 0.55 : 1, 9);
  build('brow', F.brow === 'thick' ? 0.004 : 0.002, F.browColor || F.beardColor || F.hairColor || '#2a1d14', 0.95, 12);
  D.tex.set(key, out); return out;
}
function humanGeo(shemagh, visor, bare, belly, nude, noVest) {
  const key = 'hgeo|' + (shemagh ? 1 : 0) + (visor ? 1 : 0) + (bare ? 1 : 0) + (belly ? 1 : 0) + (nude ? 1 : 0) + (noVest ? 1 : 0); if (D.tex.has(key)) return D.tex.get(key);
  const list = D.meshes.filter((m) => HPARTS.includes(m.name) && (m.name !== 'human_shemagh' || shemagh) && (m.name !== 'human_visor' || visor) && !((bare || noVest) && m.name === 'human_vest'));
  let nv = 0, ni = 0; for (const m of list) { nv += m.g.attributes.position.count; ni += m.g.index.count * (m.name === 'human_boot' ? 2 : 1); }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), ao = new Uint8Array(nv).fill(255), part = new Float32Array(nv);
  const si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v0 = 0, i0 = 0;
  for (const m of list) {
    const g = m.g, n = g.attributes.position.count, pi = HPARTS.indexOf(m.name), na = g.attributes.normal;
    pos.set(g.attributes.position.array, v0 * 3);
    for (let k = 0; k < n; k++) { nrm[(v0 + k) * 3] = na.getX(k); nrm[(v0 + k) * 3 + 1] = na.getY(k); nrm[(v0 + k) * 3 + 2] = na.getZ(k); }
    if (g.attributes.uv) uv.set(g.attributes.uv.array, v0 * 2);
    if (g.attributes.ao) ao.set(g.attributes.ao.array, v0);
    part.fill(bare && m.name === 'human_bala' ? HPARTS.indexOf('human_skin') : pi, v0, v0 + n);   // bare: the hood mesh is the head itself, in skin
    const sk = g.attributes.skinIndex.array; for (let k = 0; k < n * 4; k++) si[v0 * 4 + k] = m.joints[sk[k]];   // the part's joint list -> the whole rig's bone numbers
    sw.set(g.attributes.skinWeight.array, v0 * 4);
    const ix = g.index.array, c = g.index.count;
    for (let k = 0; k < c; k++) idx[i0 + k] = ix[k] + v0;
    i0 += c;
    if (nude && m.name === 'human_pants') {   // bare legs have no cargo pockets: the pockets are small loose pieces of the trouser mesh, tucked inside the thigh
      const P = g.attributes.position, first = new Map(), par = new Int32Array(n), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
      for (let k = 0; k < n; k++) { const kk = P.getX(k).toFixed(2) + ',' + P.getY(k).toFixed(2) + ',' + P.getZ(k).toFixed(2); if (!first.has(kk)) first.set(kk, k); par[k] = first.get(kk); }
      for (let k = 0; k < c; k += 3) { const a = find(ix[k]); par[find(ix[k + 1])] = a; par[find(ix[k + 2])] = a; }
      const size = new Map(); for (let k = 0; k < n; k++) { const r = find(k); size.set(r, (size.get(r) || 0) + 1); }
      for (let k = 0; k < n; k++) if (size.get(find(k)) < 40) pos[(v0 + k) * 3] *= 0.72;
    }
    if (m.name === 'human_boot') { for (let k = 0; k < c; k += 3) { idx[i0 + k] = ix[k] + v0; idx[i0 + k + 1] = ix[k + 2] + v0; idx[i0 + k + 2] = ix[k + 1] + v0; } i0 += c; }   // the lofted boot's end caps: both sides
    v0 += n;
  }
  if (belly) for (let k = 0; k < nv; k++) {   // a beer belly: the front of the trunk pushed out, most at the navel (rest pose, cm: +y is forward, z is up)
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2]; if (z < 88 || z > 146 || Math.abs(x) > 24) continue;
    const front = Math.min(1, Math.max(0, (y + 2) / 9)), w = Math.exp(-(x * x) / 190 - (z - 116) * (z - 116) / 170) * front;
    pos[k * 3 + 1] = y + w * 8.5; pos[k * 3] = x * (1 + w * 0.12); pos[k * 3 + 2] = z - w * 1.5;   // it also sags a little
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('ao', new THREE.BufferAttribute(ao, 1, true)); g.setAttribute('part', new THREE.BufferAttribute(part, 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  D.tex.set(key, g); return g;
}
// the five scanned fabrics in one atlas: RGB = normal xy + roughness, A = height (detail). Stacked one above the other,
// each with a 32 px wrapped border so the smaller mip levels don't bleed one fabric into the next. Sampled with explicit
// gradients so the tiling seam picks the right mip level.
const CL_S = 512, CL_PAD = 32, CL_SLOT = CL_S + 2 * CL_PAD;
function clothArray() {
  if (D.tex.has('clothArr')) return D.tex.get('clothArr');
  const names = Object.keys(CLOTH_IDX), H = CL_SLOT * names.length, data = new Uint8Array(CL_S * H * 4);
  for (let k = 0; k < data.length; k += 4) { data[k] = 128; data[k + 1] = 128; data[k + 2] = 200; data[k + 3] = 128; }
  const t = new THREE.DataTexture(data, CL_S, H, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  const load = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
  names.forEach((n, L) => Promise.all([load(`cloth_${n}n.jpg`), load(`cloth_${n}.jpg`)]).then(([nm, hm]) => {
    if (!nm || !hm) return;
    const c = document.createElement('canvas'); c.width = c.height = CL_S; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(nm, 0, 0, CL_S, CL_S); const a = g.getImageData(0, 0, CL_S, CL_S).data; g.drawImage(hm, 0, 0, CL_S, CL_S); const b = g.getImageData(0, 0, CL_S, CL_S).data;
    for (let y = 0; y < CL_SLOT; y++) {
      const sy = ((y - CL_PAD) % CL_S + CL_S) % CL_S, o = ((L * CL_SLOT + y) * CL_S) * 4, i0 = sy * CL_S * 4;
      for (let x = 0; x < CL_S * 4; x += 4) { data[o + x] = a[i0 + x]; data[o + x + 1] = a[i0 + x + 1]; data[o + x + 2] = a[i0 + x + 2]; data[o + x + 3] = b[i0 + x]; }
    }
    t.needsUpdate = true;
  }));
  D.tex.set('clothArr', t); return t;
}
function humanBodyMat(L, team, hq) {
  const nude = bareSkin(L), civ = civLook(L), suit = suitLook(L), gown = civ && !!L.gown, cols = humanColors(L, team), plaidShirt = team !== 'CT' && !civ && !suit;
  const pat = !civ && !suit ? 0 : L.mustard ? 3 : L.stripes ? (L.hat === 'cone' ? 2 : 1) : 0, patCol = new THREE.Color(pat === 3 ? '#f2b80c' : pat === 2 ? '#eaf0e6' : '#0d0d0d');   // drawn on the shirt: a mime's stripes, hi-vis bands, a mustard squiggle
  const key = 'hb|' + HPARTS.map((p) => cols[p]).join(',') + '|' + hq + '|' + plaidShirt + '|' + (nude ? L.speedo : gown ? 'gown' + (L.legs || L.body) : civ ? 'civ' + (L.gloves || '') + (longSleeves(L) ? 'L' : 'S') : suit ? 'suit' : '') + '|' + pat;
  // bare skin: a civilian's hands (unless they wear gloves); everything but the trunks on a trunks look; the legs under a gown
  const SKINNED = nude ? ['human_shirt', 'human_pants', 'human_glove', 'human_belt'] : gown ? ['human_glove', 'human_pants'] : civ && !L.gloves ? ['human_glove'] : [];
  const DRAWN = nude ? ['human_pants', 'human_shirt', 'human_belt'] : gown ? ['human_pants'] : [];   // 8: a garment drawn on bare skin between two heights (the trunks overlap three parts at the waist)
  const garment = new THREE.Color(nude ? L.speedo : gown ? (L.legs || L.body) : '#000'), cut = nude ? new THREE.Vector3(73, 1.05, 107.5) : new THREE.Vector3(57, 0, 400);   // hem height, how much it rises toward the hip, top (rest pose, cm)
  if (D.mats.has(key)) return D.mats.get(key);
  const pCol = HPARTS.map((p) => new THREE.Color(cols[p] || '#888'));
  const pMat = HPARTS.map((p) => {
    const bare = SKINNED.includes(p);
    const rough = p === 'human_eye' || p === 'human_iris' ? 0.12 : p === 'human_visor' ? 0.15 : p === 'human_skin' || bare ? 0.5 : p === 'human_boot' ? 0.6 : 0.95;
    const cloth = CLOTH[p] && hq && !bare ? CLOTH_IDX[suit && p !== 'human_boot' ? 'knit' : CLOTH[p]] : -1;   // a mascot suit is fleece all over
    const flags = ((p === 'human_shirt' && plaidShirt) || p === 'human_shemagh' ? 1 : 0) + (p === 'human_boot' ? 2 : 0) + (p === 'human_skin' || bare ? 4 : 0) + (DRAWN.includes(p) ? 8 : 0) + (gown && (p === 'human_shirt' || p === 'human_pants' || p === 'human_belt') ? 16 : 0)   // 16: the gown's small print
      + (pat && p === 'human_shirt' ? 32 : 0) + (suit && p === 'human_bala' ? 64 : 0) + ((suit || longSleeves(L)) && p === 'human_skin' ? 128 : 0) + (suit && p === 'human_skin' ? 256 : 0);   // 32: the shirt's pattern; 64: a hood with the face showing; 128: sleeves to the wrist; 256: the neck covered too
    return new THREE.Vector4(rough, p === 'human_visor' ? 0.4 : 0, cloth, flags);
  });
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  litPatch(m, 'body');
  const lit = m.onBeforeCompile, arr = hq ? clothArray() : null;
  m.onBeforeCompile = (sh, r) => {
    lit(sh, r);
    Object.assign(sh.uniforms, { pCol: { value: pCol }, pMat: { value: pMat }, trunkCol: { value: garment }, trunkCut: { value: cut }, shirtPat: { value: new THREE.Vector4(patCol.r, patCol.g, patCol.b, pat) }, clothArr: { value: arr }, clothTile: { value: CLOTH_TILE } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao;\nattribute float part;\nvarying float vAO;\nvarying float vPart;\nvarying vec3 vRestP;\nvarying vec3 vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = ao; vPart = part; vRestP = position; vRestN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vAO; varying float vPart; varying vec3 vRestP; varying vec3 vRestN;
uniform vec3 pCol[${HPARTS.length}]; uniform vec4 pMat[${HPARTS.length}]; uniform float clothTile[5]; uniform vec3 trunkCol; uniform vec3 trunkCut; uniform vec4 shirtPat;
${hq ? `uniform sampler2D clothArr;
vec4 clothAt(vec2 p, float layer) { vec2 q = vec2(p.x, (${CL_PAD.toFixed(1)} + fract(p.y) * ${CL_S.toFixed(1)} + layer * ${CL_SLOT.toFixed(1)}) / ${(CL_SLOT * 5).toFixed(1)});
  vec2 k = vec2(1.0, ${(CL_S / (CL_SLOT * 5)).toFixed(6)}); return textureGrad(clothArr, q, dFdx(p) * k, dFdy(p) * k); }` : ''}
vec3 hbBump(vec3 sp, vec3 sn, vec2 dH) { vec3 sx = normalize(dFdx(sp)), sy = normalize(dFdy(sp)), r1 = cross(sy, sn), r2 = cross(sn, sx); float det = dot(sx, r1); return normalize(abs(det) * sn - sign(det) * (dH.x * r1 + dH.y * r2)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
	int hp = int(vPart + 0.5); vec4 hm = pMat[hp]; float hFlags = hm.w, hCloth = hm.z, hDet = 0.5, hRough = 0.5, hSkin = step(0.5, mod(floor(hFlags / 4.0), 2.0)), hBase = hm.x;
	vec3 hCol = pCol[hp];
	float hGar = 1.0;
	if (mod(floor(hFlags / 8.0), 2.0) > 0.5) {   // a garment drawn on bare skin (trunks cut high at the hip, a gown to above the knee), in the body's rest pose (cm, z up)
		float cut = trunkCut.x + abs(vRestP.x) * trunkCut.y, tr = smoothstep(cut - 0.4, cut + 0.4, vRestP.z) * smoothstep(trunkCut.z + 0.4, trunkCut.z - 0.4, vRestP.z);   // from the hem up to the waistband
		float seam = max(smoothstep(1.2, 0.0, abs(vRestP.z - cut - 1.0)), smoothstep(1.0, 0.0, abs(vRestP.z - trunkCut.z + 2.1)) * 0.8);   // the stitched hem and the elastic waistband
		hCol = mix(hCol, trunkCol * (1.0 - seam * 0.22), tr); hSkin *= 1.0 - tr; hBase = mix(hBase, 0.78, tr); hGar = tr;
	}
	float hSleeve = 0.0;
	if ((mod(floor(hFlags / 128.0), 2.0) > 0.5 && abs(vRestP.x) > 13.0) || (hFlags > 255.5 && vRestP.z < 153.0)) { hCol = pCol[0]; hSkin = 0.0; hBase = pMat[0].x; hCloth = pMat[0].z; hSleeve = 1.0; }   // the forearms (and a suit's neck) are part of the skin mesh: covered by the shirt's cloth
	if (mod(floor(hFlags / 32.0), 2.0) > 0.5 || (hSleeve > 0.5 && shirtPat.w > 0.5)) {   // the shirt's pattern, in the rest pose (the arms lie along x)
		float pz = vRestP.z, on = 0.0;
		if (shirtPat.w < 1.5) on = step(fract((abs(vRestP.x) > 22.0 ? abs(vRestP.x) : pz) / 8.0), 0.5);                              // a mime's hoops, round the sleeves too
		else if (shirtPat.w < 2.5) on = step(112.0, pz) * step(pz, 119.0) + step(128.0, pz) * step(pz, 135.0);                      // two reflective bands
		else on = step(2.0, vRestP.y) * step(110.0, pz) * step(pz, 152.0) * smoothstep(2.3, 1.7, abs(vRestP.x - sin(pz * 0.5) * 6.0));   // a squiggle of mustard down the front
		hCol = mix(hCol, shirtPat.rgb, on); if (shirtPat.w > 1.5 && shirtPat.w < 2.5) hBase = mix(hBase, 0.35, on);
	}
	if (mod(floor(hFlags / 64.0), 2.0) > 0.5) {   // a mascot hood: the wearer's face shows through an oval opening with a stitched rim (forehead 181, eyes 174, chin 156)
		vec2 f = vec2(vRestP.x / 7.7, (vRestP.z - 168.3) / 12.4); float d = dot(f, f), open = smoothstep(1.05, 0.95, d) * step(0.1, normalize(vRestN).y);
		hCol = mix(hCol * (1.0 - 0.3 * smoothstep(0.35, 0.0, abs(d - 1.2)) * step(0.1, normalize(vRestN).y)), pCol[9], open); hSkin = open; hBase = mix(hBase, 0.5, open); hCloth = mix(hCloth, -1.0, open);
	}
	if (mod(floor(hFlags / 16.0), 2.0) > 0.5) {   // a hospital gown's print: small faded diamonds
		vec2 q = abs(fract(vec2(vRestP.x + vRestP.y * 0.6, vRestP.z) / 3.4) - 0.5);
		hCol = mix(hCol, hCol * vec3(0.66, 0.8, 0.9), smoothstep(0.2, 0.14, q.x + q.y) * hGar);
	}
	diffuseColor.rgb *= hCol;
	${hq ? `{
		float layer = max(hCloth, 0.0), tk = clothTile[int(layer)];
		vec3 tw = pow(abs(normalize(vRestN)), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
		vec4 cs = clothAt(vRestP.yz * tk, layer) * tw.x + clothAt(vRestP.xz * tk, layer) * tw.y + clothAt(vRestP.xy * tk, layer) * tw.z;
		float on = step(-0.5, hCloth); hDet = mix(0.5, cs.a, on); hRough = mix(0.5, cs.b, on);
		diffuseColor.rgb *= mix(1.0, 0.8 + cs.a * 0.4, on);
	}` : ''}
	if (mod(hFlags, 2.0) > 0.5) {   // a worn flannel check
		vec2 g = fract(vec2(vRestP.x + vRestP.y * 0.3, vRestP.z) / 5.2);
		float band = smoothstep(0.62, 0.66, g.x) * smoothstep(0.98, 0.94, g.x) + smoothstep(0.62, 0.66, g.y) * smoothstep(0.98, 0.94, g.y);
		float thin = smoothstep(0.03, 0.0, abs(g.x - 0.3)) + smoothstep(0.03, 0.0, abs(g.y - 0.3));
		diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, clamp(band, 0.0, 1.0) * 0.8) + vec3(0.06, 0.05, 0.035) * thin;
	}
	if (mod(floor(hFlags / 2.0), 2.0) > 0.5 && vRestP.z < 2.8) diffuseColor.rgb *= 0.3;   // rubber sole`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = clamp(hBase * mix(0.75, 1.15, hRough), 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = hm.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	${hq ? 'normal = hbBump(-vViewPosition, normal, vec2(dFdx(hDet), dFdy(hDet)) * step(-0.5, hCloth) * 1.5);   // the weave catches the light' : ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	reflectedLight.indirectDiffuse *= vAO; reflectedLight.directDiffuse *= mix(1.0, vAO, 0.55); reflectedLight.indirectSpecular *= vAO;
	if (hSkin > 0.5) {   // skin: light scattered under it. Shadowed sides keep a warm red, edges facing away glow a little
		float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
		reflectedLight.indirectDiffuse *= vec3(1.1, 0.96, 0.93); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.85, 0.22, 0.12) * 0.22 * rim * rim * vAO;
	}`);
  };
  m.customProgramCacheKey = () => 'human-body-' + (hq ? 'hq' : 'lq');
  m.userData.human = { cols, pMat, garment, cut, bare: SKINNED, drawn: DRAWN, pat };   // what the shader was given (tests read it)
  D.mats.set(key, m); return m;
}

// clip speeds (metres per second at timeScale 1) for matching the feet to the ground speed
// how fast to play a moving clip and how long to make its stride so that the planted foot covers the ground at the body's
// real speed: both grow with the speed, as a person's cadence and step length do (cadence alone made a sprint a blur of
// tiny steps; capped as it was, the feet slid at every speed but one)
export function gaitOf(name, sp) {
  const r0 = sp / SPEED[name], run = name.startsWith('run'), k = Math.max(0.8, Math.min(run ? 1.35 : 1.4, Math.sqrt(r0)));
  return [Math.max(0.45, Math.min(name === 'crouchWalk' ? 2 : run ? 1.85 : 1.5, r0 / k)), k];
}
const SPEED = { walk: 1.0, walkBack: 2.3, walkLeft: 2.85, walkRight: 1.45, run: 3.0, runBack: 2.5, runLeft: 2.35, runRight: 2.75, crouchWalk: 0.6 };   // m/s the planted foot covers at the clip's own speed (measured: harness calib.mjs)
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3(), _fw = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
export function makeSoldier(look, team, hq = true) {
  // the default T / CT agents are the plain soldier in their team's uniform; every costume shows: its colours, its headgear
  let L = look || {};
  if (L.model === 'log' && L.person && personReady(L.person.n || L.person)) L = { ...L, model: undefined, real: true };   // the log costume: a person in it once the body has loaded (until then, and on the weak tiers, the cartoon log)
  const plainAgent = !!L.plain;
  const tint = plainAgent && !L.glow ? null : L.body;
  const g = new THREE.Group(), holder = new THREE.Group(); holder.rotation.y = 0; g.add(holder);   // the converted rig already faces -z, like the game's players (measured: the support hand is in front at -z)
  const c = D.c, root = new THREE.Group();
  root.position.fromArray(c.root.t); root.quaternion.fromArray(c.root.q); root.scale.fromArray(c.root.s); holder.add(root);
  const bones = c.bones.map((b) => { const o = new THREE.Bone(); o.name = b.n; o.position.fromArray(b.t); o.quaternion.fromArray(b.q); o.scale.fromArray(b.s); o.userData.q0 = o.quaternion.clone(); return o; });
  c.bones.forEach((b, i) => { if (b.p >= 0) bones[b.p].add(bones[i]); else root.add(bones[i]); });
  const tk = team === 'CT' ? 'CT' : 'T', MD = isHuman(L) && L.plain && hq && !(L.person && personReady(L.person.n || L.person)) ? (MODELS.hi[tk] || MODELS.lo[tk]) : null;   // (once the standard agent's person body is loaded it is drawn instead: the masked operator in the team's colours)   // the team's standard agent on Medium and up; bought agents and story looks keep their own costume until remodelled; phones keep the built soldier
  if (MD) return modelSoldier(MD, L, team, g, holder);
  // a stylised figure (the story's children: figure.js): its own mesh on these bones, no built body, no person, no hat
  const fig = L.figure ? figureMeshes(L.figure, bones, root) : null;
  const human = !fig && isHuman(L) && D.meshes.some((m) => m.name.startsWith('human_')), civ = human && civLook(L), suit = human && suitLook(L), bareHead = (!!L.real && !suit) || civ, hatOn = bareHead || suit;
  const mat = human || fig ? null : material(team, tint, hq, L.glow ? { glow: L.glow, t: L.glowT || 'circuit' } : null, costumeOf(L));
  let humanHelm = null;
  // a realistic person (people.js: a sculpted body with photo skin, hair and clothes) where the look names one and it is loaded.
  // look.lod picks its level of detail (0 full, 1 mid, 2 low; the weak tiers' built-quality soldiers take the low one), from the levels that were loaded
  const pn = human && L.person ? (L.person.n || L.person) : null, hc = pn && typeof L.person === 'object' && !L.person.noHat && !HUMAN_HATS.has(L.hat) ? hatClipOf(L, pn) : null, pOpts = pn ? { hq, look: typeof L.person === 'object' ? (hc ? { ...L.person, hatClip: hc } : L.person) : null, skip: (pt) => (pt.name === 'hair' && L.person.hair === false) } : null, person = pn && personReady(pn) ? personMeshes(pn, bones, { ...pOpts, lod: L.lod ?? (hq ? 0 : 2) }) : null;
  if (person) for (const m of person) root.add(m);
  else if (human) {   // one skinned mesh for the whole body (+ the helmet on its own, hidden until worn or bought)
    const sm = new THREE.SkinnedMesh(humanGeo(L.hat === 'shemagh', !!L.visor, bareHead, !!L.belly && (civ || suit), bareSkin(L) || (civ && !!L.gown) || suit, suit), humanBodyMat(L, team, hq)); sm.frustumCulled = false; root.add(sm);
    const inv = c.bones.map(() => new THREE.Matrix4()), m0 = D.meshes.find((m) => m.name === 'human_shirt');
    m0.joints.forEach((j, k) => inv[j].copy(m0.inverses[k]));
    sm.bind(new THREE.Skeleton(bones, inv), m0.bind);
    if (hatOn && L.face) for (const f of faceParts(suit ? { ...L.face, hair: 'none' } : L.face) || []) { const fm = new THREE.SkinnedMesh(f.g, f.mat); fm.frustumCulled = false; root.add(fm); fm.bind(sm.skeleton, m0.bind); }   // hair, beard and brows on the story characters
    const hm = D.meshes.find((m) => m.name === 'human_helmet');
    if (hm) { const wear = L.hat === 'helmet', hs = new THREE.SkinnedMesh(hm.g, humanMat('human_helmet', L, team, hq)); hs.frustumCulled = false; root.add(hs); hs.bind(sm.skeleton, m0.bind); humanHelm = hs; hs.visible = wear; hs.userData.worn = wear; }
  }
  if (L.model !== 'log' && !human && !fig) for (const m of D.meshes) {
    if (m.name.startsWith('human_') !== human) continue;
    const wear = HEADGEAR[m.name] ? HEADGEAR[m.name](L) : true;
    if (!wear && m.name !== 'human_helmet') continue;   // the helmet is kept (hidden) so a bought one can show
    const sm = new THREE.SkinnedMesh(m.g, human ? humanMat(m.name, L, team, hq) : mat); sm.frustumCulled = false; root.add(sm);
    sm.bind(new THREE.Skeleton(m.joints.map((i) => bones[i]), m.inverses), m.bind);
    if (m.name === 'human_helmet') { humanHelm = sm; sm.visible = wear; sm.userData.worn = wear; }
  }
  const byName = Object.fromEntries(bones.map((b) => [b.name.replace('mixamorig', ''), b]));
  if (L.model === 'log') { g.updateMatrixWorld(true); logBody(byName, hq); }
  const mixer = new THREE.AnimationMixer(root), act = {};
  for (const [k, clip] of Object.entries(person ? personClips(pn, D.clips) : fig ? figureClips(D.clips, fig.hipsOff) : D.clips)) { const a = mixer.clipAction(clip); a.setLoop(clip.loop ? THREE.LoopRepeat : THREE.LoopOnce); if (!clip.loop) a.clampWhenFinished = true; act[k] = a; }
  act.idle.play();
  const tpGun = new THREE.Group(); g.add(tpGun);
  const head = new THREE.Group(); g.add(head);
  if (fig) { /* the figure's hair is its own */ }
  else if (!human) hat(head, L);
  else if (person && L.person.noHat) { /* their hair is their own now (the mullet and the bob were hats) */ }
  else if ((hatOn || person) && !HUMAN_HATS.has(L.hat)) {   // the hats were modelled for the small built head, whose middle is 5 cm above the head bone; the human skull's middle is 17 cm above it and 3 cm further back (measured on the rest pose), so their own hat is lifted to sit on the skull, not over the eyes
    const hg = new THREE.Group(); if (person) { const f = (L.hat === 'headset' ? PHAT0 : phatOf(L)) || PHAT0; hg.position.set(0, f[0], f[1]); hg.scale.set(f[2], f[3] ?? f[2], f[4] ?? f[2]); } else { hg.position.set(0, HAT_UP, HAT_BACK); hg.scale.setScalar(HAT_FIT); } head.add(hg); hat(hg, L, true, !!person);
  }   // the human's headgear is fitted to its head (charbuild.py); a story character's own hat sits on the bare head
  // the gear you bought, worn on top of the uniform: a plate carrier with its pouches, a ballistic helmet
  const chest = new THREE.Group(); chest.visible = false; g.add(chest);
  const vest = gearMesh(vestParts(team)); chest.add(vest);
  const bomb = L.bombvest ? gearMesh(bombVestParts()) : null; if (bomb) { chest.add(bomb); chest.visible = true; }
  const chain = L.chains && human ? gearMesh(chainParts(!!person)) : null; if (chain) { chest.add(chain); chest.visible = true; vest.visible = false; }   // (the human never shows the strap-on vest: it has its own)
  const helm = gearMesh(helmetParts(team)); helm.visible = false; head.add(helm);
  // a masked operator on a person body (the SWAT, the shemagh, the Mythics): the plate carrier and the helmet are worn, fitted to this body (they were built for the small soldier)
  const carrier = person && (L.hat === 'helmet' || L.hat === 'shemagh' || L.hat === 'balaclava') && !L.glow ? gearMesh(vestParts(team, L.gear ? GEAR[L.gear] : null)) : null;
  if (carrier) { carrier.position.set(0, VEST_P[0], VEST_P[1]); carrier.scale.set(VEST_P[2], VEST_P[3], VEST_P[4]); chest.add(carrier); chest.visible = true; vest.visible = false; }
  if (person && L.hat === 'helmet') { const hp = new THREE.Group(); hp.position.set(0, HELM_P[0], HELM_P[1]); hp.scale.setScalar(HELM_P[2]); hp.add(gearMesh(helmetParts(team, L.gear ? GEAR[L.gear] : null))); head.add(hp);
    if (L.visor) { const vm = new THREE.Mesh(new THREE.SphereGeometry(0.172, 24, 8, Math.PI * 1.25, Math.PI * 0.5, Math.PI * 0.41, Math.PI * 0.15), new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.7, side: THREE.DoubleSide })); vm.position.set(0, 0.165, 0.012); hp.add(vm); } }   // (a smoked face shield, the shell's own curve, from the brim down to the nose)
  const headCol = L.hat === 'balaclava' || (human && !bareHead && !L.hat) ? (L.hatColor || '#22231f') : L.hat === 'helmet' ? (L.hatColor || '#2a3646') : L.head || '#c89a74', armCol = L.arms || L.body || (team === 'CT' ? '#3c4e66' : '#7a6a4a');   // what a severed piece looks like (gore)
  const r = { soldier: true, carrier, headCol, armCol, human, humanHelm, ownHat: hatOn && !HUMAN_HATS.has(L.hat), g, holder, root, bones: byName, mixer, act, base: 'idle', tpGun, head, chest, helm, vest, bomb, chain, tpKey: '', over: null, t: 0, dieDone: false };
  if (person) { r.person = { n: pn, bones, root, opts: pOpts, meshes: person }; r.personLod = person[0].userData.lod;  r.skirt = person.some((m) => m.userData.part && m.userData.part.name === 'dress'); }   // shade1: a long skirt sits and lies knees together (emotePose)   // (personLevel changes the level in place)
  r.cull = cullSphere(bones[0]); root.traverse((o) => { if (o.isSkinnedMesh) { o.frustumCulled = true; o.boundingSphere = r.cull; } });   // every body here is culled with one sphere that follows its hips (personPick): off screen and out of the sun's shadow box it costs no draw
  if (fig) { r.figure = true; r.child = !!L.figure.child; }   // a child's body is never cut or wounded (game.js goreKill, bodyWound)
  // where the head and hand sit relative to their bones at rest: lets props follow the animated bones
  g.updateMatrixWorld(true);
  r.headCorr = byName.Head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(g.getWorldQuaternion(new THREE.Quaternion()));
  r.chestCorr = byName.Spine2.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(g.getWorldQuaternion(new THREE.Quaternion()));
  return r;
}
// the game's clips on a model: rotations play as they are (both are Mixamo rigs); the hips' movement is carried from
// the built soldier's frame (z-up centimetres) into the model's, relative to each one's standing hips
function modelClips(MD, hips) {
  if (MD.clips) return MD.clips;
  const c = D.c, hb = c.bones.find((b) => /Hips$/.test(b.n));
  const A = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().fromArray(c.root.q), new THREE.Vector3().fromArray(c.root.s));
  const pw = hips.parent.matrixWorld.clone().setPosition(0, 0, 0), M = pw.invert().multiply(A);   // game root space -> model hips-parent space (g sits at the origin here)
  const r0 = new THREE.Vector3().fromArray(hb.t), r1 = hips.position.clone(), v = new THREE.Vector3();
  const pq = new THREE.Quaternion(); hips.parent.matrixWorld.decompose(v, pq, new THREE.Vector3());
  const Cq = pq.clone().invert().multiply(new THREE.Quaternion().fromArray(c.root.q)), qa = new THREE.Quaternion();
  const Kq = new THREE.Quaternion().fromArray(hb.q).invert().multiply(Cq.clone().invert()).multiply(hips.userData.q0 || hips.quaternion);
  MD.clips = {};
  for (const [k, clip] of Object.entries(D.clips)) {
    const tracks = clip.tracks.map((t) => {
      if (/Hips\.quaternion$/.test(t.name)) {   // the root bone's turn, carried across frames: q' = C q K (rest pose matched)
        const n = t.clone(), a = n.values;
        for (let i = 0; i < a.length; i += 4) { qa.fromArray(a, i); qa.premultiply(Cq).multiply(Kq); qa.toArray(a, i); }
        return n;
      }
      if (!/Hips\.position$/.test(t.name)) return t;
      const n = t.clone(), a = n.values;
      for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).sub(r0).applyMatrix4(M).add(r1); a[i] = v.x; a[i + 1] = v.y; a[i + 2] = v.z; }
      // a looping move is played in place (as the walk and run clips already are): the strafe and back-pedal clips carry
      // their own travel along the ground (up to 0.75 m out and back each cycle), which put the body off its own feet and
      // hitbox and slid the feet
      if (clip.loop) for (let i = 0; i < a.length; i += 3) { a[i] = r1.x; a[i + 2] = r1.z; }
      return n;
    });
    MD.clips[k] = new THREE.AnimationClip(clip.name, clip.duration, tracks); MD.clips[k].loop = clip.loop;
  }
  return MD.clips;
}
const MODEL_ANK0 = 1.52;   // the scanned soldiers' flat-foot knee-ankle-toe angle (87 degrees)
function modelSoldier(MD, L, team, g, holder) {
  const root = cloneRig(MD.scene); root.rotation.y = Math.PI; holder.add(root);   // the model faces +z; players face -z
  const byName = {};
  root.traverse((o) => { if (o.isBone) { const n = o.name.replace(/^mixamorig[:_]?/i, '').replace(/_\d+$/, ''); o.name = 'mixamorig' + n; o.userData.q0 = o.quaternion.clone(); byName[n] = o; } if (o.isMesh) { o.castShadow = true; } });
  g.updateMatrixWorld(true);
  const mixer = new THREE.AnimationMixer(root), act = {};
  for (const [k, clip] of Object.entries(modelClips(MD, byName.Hips))) { const a = mixer.clipAction(clip); a.setLoop(clip.loop ? THREE.LoopRepeat : THREE.LoopOnce); if (!clip.loop) a.clampWhenFinished = true; act[k] = a; }
  act.idle.play();
  const tpGun = new THREE.Group(); g.add(tpGun);
  const head = new THREE.Group(); g.add(head);
  const chest = new THREE.Group(); chest.visible = false; g.add(chest);
  const vest = gearMesh(vestParts(team)); vest.visible = false; chest.add(vest);
  const bomb = L.bombvest ? gearMesh(bombVestParts()) : null; if (bomb) { chest.add(bomb); chest.visible = true; }
  const helm = gearMesh(helmetParts(team)); helm.visible = false; head.add(helm);
  const headCol = team === 'CT' ? '#1d1f22' : '#2c2e26', armCol = team === 'CT' ? '#24262a' : '#5d5a40';
  let body = null; root.traverse((o) => { if (o.isSkinnedMesh && !body) body = o; });
  const far = MODELS.lo[team === 'CT' ? 'CT' : 'T'];
  let geoLo = null; if (far && far !== MD) far.scene.traverse((o) => { if (o.isSkinnedMesh && !geoLo) geoLo = o.geometry; });
  const r = { soldier: true, model: true, team: team === 'CT' ? 'CT' : 'T', body, geoHi: body && body.geometry, geoLo, headCol, armCol, human: true, humanHelm: null, g, holder, root, bones: byName, mixer, act, base: 'idle', tpGun, head, chest, helm, vest, bomb, tpKey: '', over: null, t: 0, dieDone: false };
  // the scans' bind pose has the toes pointed 27 degrees down (knee-ankle-toe 117 degrees) and the ToeBase bone level with the ankle: read off the bind, legs() took an upright shin
  // over a flat foot for 27 degrees of bend, lifted both heels 7-13 cm to undo it and folded the knees to 104-124 degrees. Their own idle clip stands flat at 80-87 degrees (measured)
  r.ank0 = { Left: MODEL_ANK0, Right: MODEL_ANK0 }; r.footPhi0 = -0.02;
  g.updateMatrixWorld(true);
  r.headCorr = byName.Head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(g.getWorldQuaternion(new THREE.Quaternion()));
  r.chestCorr = (byName.Spine2 || byName.Spine1).getWorldQuaternion(new THREE.Quaternion()).invert().multiply(g.getWorldQuaternion(new THREE.Quaternion()));
  return r;
}
// gore: the piece that comes off (a head in its helmet, mask and goggles; an arm in its sleeve and glove) cut from the
// soldier's own mesh: every triangle whose vertices all hang mostly on those bones, as a still mesh with the same
// material. Built once per model and kind; centred so it tumbles about its middle.
export function cutPiece(r, kind) {
  if (!r || !r.model || !r.body) return null;
  const geo = r.geoHi || r.body.geometry, cache = geo.userData.pieces || (geo.userData.pieces = {});
  if (cache[kind] !== undefined) return cache[kind];
  const re = kind === 'head' ? /(Head|Neck)/ : /^hand/.test(kind) ? new RegExp('^mixamorig' + (kind === 'handLeft' ? 'Left' : 'Right') + 'Hand') : new RegExp('^mixamorig' + (kind === 'armLeft' ? 'Left' : 'Right') + '(Arm|ForeArm|Hand)');
  const bones = r.body.skeleton.bones, want = new Set(); bones.forEach((b, i) => { if (re.test(b.name)) want.add(i); });
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, ix = geo.index.array, n = si.count, mine = new Uint8Array(n);
  for (let v = 0; v < n; v++) { let w = 0; for (let k = 0; k < 4; k++) if (want.has(si.getComponent(v, k))) w += sw.getComponent(v, k); mine[v] = w > 0.5 ? 1 : 0; }
  const keep = []; for (let t = 0; t < ix.length; t += 3) if (mine[ix[t]] && mine[ix[t + 1]] && mine[ix[t + 2]]) keep.push(ix[t], ix[t + 1], ix[t + 2]);
  if (keep.length < 30) return (cache[kind] = null);
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'tangent']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(keep);
  const pa = geo.attributes.position, bb = new THREE.Box3(), _v = new THREE.Vector3();   // the piece's own bounds (computeBoundingBox would measure every vertex of the shared buffer: the whole body)
  for (const i of keep) bb.expandByPoint(_v.fromBufferAttribute(pa, i));
  g.boundingBox = bb; g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); const c = bb.getCenter(new THREE.Vector3());
  // where it was cut off (in the bind pose): a head at the bottom of the neck, an arm at its body end (the end nearer the
  // middle), and which way that raw face looks, so the flying piece shows its meat where it really came away
  const head = kind === 'head', inner = Math.abs(bb.min.x) < Math.abs(bb.max.x) ? bb.min.x : bb.max.x;
  const cut = head ? new THREE.Vector3(c.x, bb.min.y, c.z) : new THREE.Vector3(inner, c.y, c.z), cutDir = head ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(Math.sign(inner - c.x) || 1, 0, 0);
  const rad = head ? Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.28 : Math.min(bb.max.y - bb.min.y, bb.max.z - bb.min.z) * 0.42;
  return (cache[kind] = { geometry: g, material: r.body.material, center: c, cut, cutDir, rad });
}
// A person's level of detail changed in place (0 full, 1 mid, 2 low, 3 the low one joined into one draw; personPick chooses): the same bones, pose,
// wounds and state, only the skinned meshes are exchanged. people.js keeps one geometry for each level and part, so a
// change makes a skeleton and a few mesh objects, nothing more. False when that level is not loaded or is the one worn.
export function personLevel(r, lod) {
  const p = r.person; if (!p || r.personLod === lod || !personReady(p.n, lod)) return false;
  if (lod === 3 && (r.pTry = (r.pTry || 0) - 1) > 0) return false;   // the joined level waits for its textures: asked again every 20th frame, not every frame
  const next = personMeshes(p.n, p.bones, { ...p.opts, lod }); if (next === false) r.pNo3 = true; if (!next) { r.pTry = 20; return false; } if (!next.length || next[0].userData.lod === r.personLod) return false;
  if (p.meshes[0] && p.meshes[0].skeleton) p.meshes[0].skeleton.dispose(); for (const m of p.meshes) p.root.remove(m);
  for (const m of next) p.root.add(m); p.meshes = next; r.personLod = next[0].userData.lod; return true;
}
// ---- which level each person is drawn at (game.js calls these every frame) ----------------------------------------
// By the size a body takes on the screen, not by metres: the profile's people.at is the distance at which an ordinary
// man stands 1080 pixels' worth of a 74-degree view away from his near level; what counts is how tall he is drawn
// (render height, field of view, zoom, his scale), so a scope keeps him detailed and a lower render scale lets go sooner.
// Only the nearest people.full bodies (by distance) may take the near level at all; the rest take the far one wherever
// they stand. The far level is the joined one (people.js: one draw) once it is ready, else its parts.
const REF_PX = 1080 / (2 * Math.tan(73.74 * Math.PI / 360));   // pixels a metre at one metre on the reference screen
let _rk = []; const _rkN = { n: 0 };
export function peopleRank(rigs, x, z, full) {   // marks r.pTop on the nearest `full` people (all of them when full is 0); no allocation once the list has grown
  let k = 0; for (const r of rigs) { if (!r.person) continue; if (!r.g.visible) { r.pTop = !full; continue; }   // (your own body in first person, the gibbed: they take no place)
    const dx = r.g.position.x - x, dz = r.g.position.z - z; r.pD2 = dx * dx + dz * dz; r.pTop = !full; _rk[k++] = r; } _rkN.n = k;
  if (!full) return; for (let t = 0; t < Math.min(full, k); t++) { let b = -1; for (let i = 0; i < k; i++) { const r = _rk[i]; if (!r.pTop && (b < 0 || r.pD2 < _rk[b].pD2)) b = i; } if (b >= 0) _rk[b].pTop = true; }
  for (let i = 0; i < k; i++) _rk[i] = null;   // (no body is kept alive by this list)
}
// the level this person wants now (and moves the body's cull sphere to its hips). pxPerM: render height / (2 tan(fov / 2)) of the camera that draws him
export function personPick(r, dist, pxPerM, pp) {
  if (r.cull && r.bones && r.bones.Hips) r.cull.center.copy(r.bones.Hips.position);
  if (!r.person || !pp) return r.personLod; const px = 1.8 * (r.g.scale.x || 1) * pxPerM / Math.max(dist, 0.01), at = 1.8 * REF_PX / pp.at;   // (pixels tall now; pixels tall at the profile's line)
  if (r.pFar === undefined) r.pFar = px < at; else if (r.pFar ? px > at * 1.12 : px < at * 0.88) r.pFar = !r.pFar;   // 12% either side of the line: one standing on it does not flicker between two meshes
  return r.pFar || r.pTop === false ? (pp.far === 2 && !r.pNo3 && personReady(r.person.n, 3) ? 3 : pp.far) : pp.near;
}
// both, for a list of { r } (the picture rig and the tests use it; game.js runs the same two inside its own loop)
export function peopleFrame(list, cam, pp, P) {
  const rs = list.map((o) => o.r); peopleRank(rs, cam.position.x, cam.position.z, pp && pp.full || 0); const ppm = (P && P.pxH || 1080) / (2 * Math.tan(cam.fov * Math.PI / 360));
  for (const r of rs) { const want = personPick(r, Math.hypot(r.g.position.x - cam.position.x, r.g.position.z - cam.position.z), ppm, pp); if (r.person && want !== r.personLod && personLevel(r, want)) r.pChanged = true; }   // (pChanged: the caller marks it a shadow caster again, as game.js does)
}
// distance detail: beyond the tier's charLod (graphics.js; 9 m by default) the soldier swaps to the light mesh (same skeleton and atlas layout, about a sixth of the
// triangles). A frame's work: one comparison
// Past farPx pixels tall on the reference screen (a 1080-line 74-degree view, as the person bodies go: personPick) it takes the far level, and its shadow is cast with it
// too (r.geoSh: game.js casts with it on the light-shadow tiers). It is culled with one sphere round its hips, against the camera and the sun's shadow camera (the operators
// were never culled: every one was drawn in both passes wherever it stood, behind the camera too).
export const SOLDIER_FAR = { px: 100, band: 0.12, rad: 1.3 };
const _cw = new THREE.Vector3(), _cm = new THREE.Matrix4();
export function soldierLOD(r, dist, near = 9, farPx = SOLDIER_FAR.px, pxPerM = REF_PX) {   // pxPerM: the drawing camera's render height / (2 tan(fov / 2)), as personPick: a scope's narrow view counted (the far level's open seams at the trousers and shoulder are fine only while small on the screen: through a 10x scope, at the 14 m line by metres, a soldier stood a third of the screen tall)
  if (!r.model || !r.body) return;
  if (!r.cull) { r.cull = new THREE.Sphere(new THREE.Vector3(), 1); r.body.frustumCulled = true; r.body.boundingSphere = r.cull; }
  { const b = r.body, h = r.bones.Hips; b.updateWorldMatrix(true, false); h.getWorldPosition(_cw); _cm.copy(b.matrixWorld).invert(); r.cull.center.copy(_cw).applyMatrix4(_cm); r.cull.radius = SOLDIER_FAR.rad / Math.max(1e-6, _cw.setFromMatrixColumn(b.matrixWorld, 0).length()); }   // (in the body mesh's own space, where three tests it)
  if (!r.geoLo) { const far = MODELS.lo[r.team]; if (far) far.scene.traverse((o) => { if (o.isSkinnedMesh && !r.geoLo && o.geometry !== r.geoHi) r.geoLo = o.geometry; }); if (!r.geoLo) return; }
  const gf = FARG[r.team] || null, px = 1.8 * (r.g.scale.x || 1) * pxPerM / Math.max(dist, 0.01), dEq = dist * REF_PX / pxPerM;   // (dEq: the distance at which he looks this size on the reference screen: the light mesh's line in metres goes by that too)
  if (r.sFar === undefined) r.sFar = px < farPx; else if (r.sFar ? px > farPx * (1 + SOLDIER_FAR.band) : px < farPx * (1 - SOLDIER_FAR.band)) r.sFar = !r.sFar;   // (either side of the line by 12%: one standing on it does not flicker)
  const g = r.sFar && gf ? gf : dEq > near ? r.geoLo : r.geoHi; if (r.body.geometry !== g) r.body.geometry = g; r.geoSh = r.sFar && gf ? gf : r.geoLo;
}
// swap the looping base animation with a short cross-fade
const LOCO = new Set(['walk', 'walkBack', 'walkLeft', 'walkRight', 'run', 'runBack', 'runLeft', 'runRight']);
function base(r, name, scale = 1) {
  const a = r.act[name]; if (!a) return;
  a.timeScale = name === 'crouch' ? 0 : scale;   // the crouch clip stands all the way up and back down every 3 s: hold its crouched frame
  if (name === 'crouch') a.time = 0;
  if (r.base === name) return;
  const prev = r.act[r.base];
  a.reset().setEffectiveWeight(1).play();
  if (prev && LOCO.has(r.base) && LOCO.has(name)) a.time = (prev.time / prev.getClip().duration) % 1 * a.getClip().duration;   // same foot forward: no pop between gaits
  if (prev) prev.crossFadeTo(a, LOCO.has(r.base) && LOCO.has(name) ? 0.25 : 0.2, false);   // 0.2-0.25 s blends: no pops between states
  r.base = name;
}
// ---- stagger: a hit shoves the body and the legs step to catch it -----------------------------------------------------
// A bullet or a blast gives the hips a push (m/s, world x/z). A damped spring brings them back over the feet; while the
// body is pushed the feet stay planted where they were, and once the hips have gone further than a foot can cover
// (6.5 cm past it) that leg picks up and steps under the body, then the other; as the body comes back they step home.
// A leg hit buckles the knee as well. Looks only: the hips move 18 cm at most, the hit boxes stay where the game has them.
export const STAG = { K: 46, C: 8.5, MAX: 0.18, STEP: 0.065, HOME: 0.03, LIFT: 0.075, VMAX: 2.6, PUSH: 1.6 };
const newFoot = () => ({ x: 0, z: 0, fx: 0, fz: 0, tx: 0, tz: 0, t: 0, d: 0.18, lift: 0, steps: 0 });
export function soldierShove(r, dx, dz, power = 1, zone = 'chest') {
  if (!r || !r.soldier || r.dead) return;
  const l = Math.hypot(dx, dz); if (!(l > 1e-6) || !(power > 0)) return;
  const s = r.stag || (r.stag = { ox: 0, oz: 0, vx: 0, vz: 0, buckle: 0, live: 0, next: 'Left', feet: { Left: newFoot(), Right: newFoot() } });
  const imp = Math.min(2.4, STAG.PUSH * power) * (zone === 'head' ? 0.75 : zone === 'legs' ? 0.6 : 1);
  s.vx += dx / l * imp; s.vz += dz / l * imp; const sp = Math.hypot(s.vx, s.vz); if (sp > STAG.VMAX) { s.vx *= STAG.VMAX / sp; s.vz *= STAG.VMAX / sp; }
  if (zone === 'legs') s.buckle = Math.min(1, s.buckle + 0.8 * power);
  s.live = 1.8;
}
// one frame of it. planted: the feet are placed from the hips (standing or crouched still), so they can be left behind and stepped
export function staggerTick(s, dt, planted = true) {
  if (!s || s.live <= 0) return false;
  s.live -= dt; const h = Math.min(dt, 1 / 30);
  for (let n = Math.max(1, Math.ceil(dt / h)); n > 0; n--) { s.vx += (-STAG.K * s.ox - STAG.C * s.vx) * h; s.vz += (-STAG.K * s.oz - STAG.C * s.vz) * h; s.ox += s.vx * h; s.oz += s.vz * h; }
  const o = Math.hypot(s.ox, s.oz); if (o > STAG.MAX) { s.ox *= STAG.MAX / o; s.oz *= STAG.MAX / o; }
  s.buckle = Math.max(0, s.buckle - dt * 2.2);
  const F = s.feet, sp = Math.hypot(s.vx, s.vz);
  for (const k of ['Left', 'Right']) { const f = F[k];
    if (!planted) { f.x = s.ox; f.z = s.oz; f.t = 0; f.lift = 0; continue; }   // on the move the clip carries the feet: they simply go with the body
    if (f.t > 0) { f.t -= dt; const u = 1 - Math.max(0, f.t) / f.d, e = u * u * (3 - 2 * u); f.x = f.fx + (f.tx - f.fx) * e; f.z = f.fz + (f.tz - f.fz) * e; f.lift = Math.sin(u * Math.PI) * STAG.LIFT; if (f.t <= 0) { f.x = f.tx; f.z = f.tz; f.lift = 0; } } }
  if (planted && !(F.Left.t > 0) && !(F.Right.t > 0)) {   // one foot at a time: the one the body has left furthest behind (the other next, when they tie)
    const lag = (f) => Math.hypot(s.ox - f.x, s.oz - f.z), lL = lag(F.Left), lR = lag(F.Right), calm = Math.hypot(s.ox, s.oz) < 0.04 && sp < 0.3;
    const away = (f) => Math.hypot(f.x, f.z), mL = calm ? away(F.Left) : lL, mR = calm ? away(F.Right) : lR;   // calm again: what counts is how far a foot still stands from home
    const k = Math.abs(mL - mR) < 0.015 ? s.next : mL > mR ? 'Left' : 'Right', f = F[k], d = calm ? away(f) : lag(f);
    if (calm) for (const g of [F.Left, F.Right]) if (away(g) <= STAG.HOME) { g.x *= Math.max(0, 1 - dt * 8); g.z *= Math.max(0, 1 - dt * 8); }   // the last couple of centimetres ease out
    if (d > (calm ? STAG.HOME : STAG.STEP)) {
      const lead = calm ? 0 : 0.1; let tx = s.ox + s.vx * lead, tz = s.oz + s.vz * lead; const tl = Math.hypot(tx, tz); if (tl > 0.24) { tx *= 0.24 / tl; tz *= 0.24 / tl; }
      if (calm) { tx = 0; tz = 0; }
      f.fx = f.x; f.fz = f.z; f.tx = tx; f.tz = tz; f.d = 0.15 + Math.min(0.1, d * 0.4); f.t = f.d; f.steps++; s.next = k === 'Left' ? 'Right' : 'Left';
    }
  }
  if (s.live <= 0) { s.ox = s.oz = s.vx = s.vz = 0; for (const k of ['Left', 'Right']) Object.assign(F[k], { x: 0, z: 0, t: 0, lift: 0 }); }
  return true;
}
// what the support hand has found about its hold on this gun over the frames (where along the handguard, how far across, the palm's turn, the reach of the shoulder): kept from the start
// of a reload and put back at its end, so the hand comes back to the grip it had (found again from the lowered pose of the reload, it settled up to 11 mm off along the handguard)
const HOLD_KEEP_T = 0.6, HOLD_KEEP = ['slPrev', 'slGun', 'reachX', 'reachGun', 'lphi', 'lkE', 'lkT', 'lkLock', 'lkSh', 'snapL', 'extraL', 'extraGun'];
export function soldierEvent(r, kind) {   // one-shot upper-body moves: 'fire' | 'reload' | 'throw' | 'hit'
  if (kind === 'reload') { if (!(r.reloadT > 0)) { const K = {}; for (const k of HOLD_KEEP) K[k] = r[k]; r.holdKeep = K; } r.reloadT = r.reloadD = (r.reloadS && r.reloadS.t) || 1.6; }   // the left hand leaves the gun to swap the mag (how long and where to: vmanim.js tpReloadOf, set by the caller as r.reloadS)
  if (kind === 'throw' && r.human !== undefined) { r.throwT = THROW_T; return; }   // the real soldiers throw by IK (heldPose); the clip is for the simple rigs
  const a = r.act[kind + 'Up']; if (!a || r.dead) return;
  const speed = { fire: 1.6, reload: 1.1, throw: 2.2, hit: 1.4 }[kind] || 1;
  a.reset(); a.setLoop(THREE.LoopOnce); a.clampWhenFinished = false; a.timeScale = speed; a.setEffectiveWeight(kind === 'fire' ? 2 : 3); a.play();
}
// ---- body axes and limb hinges ---------------------------------------------------------------------------------------
// Every bone carries the body's own right / up / back axes from the bind pose (bindQ). A bone is posed by saying where
// those axes should point in the world (setFrame), so a spine or a head is set from the stance itself, whatever the clip
// under it did; frameOf reads the axes a posed bone carries.
const _fq = new THREE.Quaternion(), _fq2 = new THREE.Quaternion(), _mb = new THREE.Matrix4(), _mc = new THREE.Matrix4(), _hx = new THREE.Vector3();
function bindQ(r, b) { let q = b.userData.bq; if (!q) { q = b.userData.bq = new THREE.Quaternion(); for (let o = b; o && o !== r.g; o = o.parent) q.premultiply((o.userData && o.userData.q0) || o.quaternion); } return q; }
function setFrame(r, b, F) { b.parent.getWorldQuaternion(_fq).invert(); b.quaternion.copy(_fq.multiply(F).multiply(bindQ(r, b))); b.updateMatrixWorld(true); }
function frameOf(r, b, out) { return b.getWorldQuaternion(out).multiply(_fq2.copy(bindQ(r, b)).invert()); }
// An elbow or a knee is a hinge: it folds about one axis fixed in the upper bone. At the bind pose that axis is the body's
// up for an arm (the forearm folds forward) and the body's left for a leg (the shin folds back). The limb is solved so the
// fold is square to that axis, which also settles the upper bone's twist: turned the shortest way, as before, the elbow
// folded sideways or backwards through the bone (measured: the fold lay 0.5 to -0.9 off the hinge on every hold).
const HINGE = { Right: new THREE.Vector3(0, 1, 0), Left: new THREE.Vector3(0, -1, 0), Leg: new THREE.Vector3(-1, 0, 0) };
function limbAxes(r, b, child, hingeBody) {   // the bone's long axis and hinge in its own space (once a bone)
  let A = b.userData.ax;
  if (!A) { const bq = bindQ(r, b), l = child.position.clone().normalize(), d0 = l.clone().applyQuaternion(bq), h = hingeBody.clone().addScaledVector(d0, -hingeBody.dot(d0)).normalize().applyQuaternion(bq.clone().invert());
    h.addScaledVector(l, -h.dot(l)).normalize(); A = b.userData.ax = { l, h, m: new THREE.Matrix4().makeBasis(l, h, new THREE.Vector3().crossVectors(l, h)).transpose() }; }
  return A;
}
function aimBone(b, A, dirW, hingeW) {   // the bone's long axis along dirW, its hinge along hingeW (unit, square to each other)
  _mb.makeBasis(dirW, hingeW, _hx.crossVectors(dirW, hingeW)).multiply(A.m); _iq.setFromRotationMatrix(_mb);
  b.parent.getWorldQuaternion(_ip).invert(); b.quaternion.copy(_ip.multiply(_iq)); b.updateMatrixWorld(true);
}
// two-bone IK in world space: bend upper -> lower -> end so the end reaches target, the elbow towards pole
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _t3 = new THREE.Vector3(), _t4 = new THREE.Vector3(), _t5 = new THREE.Vector3(), _t6 = new THREE.Vector3();
const _k1 = new THREE.Vector3(), _k2 = new THREE.Vector3(), _ia = new THREE.Vector3(), _ib = new THREE.Vector3(), _ic = new THREE.Vector3(), _ie = new THREE.Vector3(), _id = new THREE.Vector3(), _in = new THREE.Vector3(), _iq = new THREE.Quaternion(), _iw = new THREE.Quaternion(), _ip = new THREE.Quaternion();
function rotateWorld(b, from, to) {   // turn bone b so the world direction `from` becomes `to`
  _iq.setFromUnitVectors(from, to); b.getWorldQuaternion(_iw); b.parent.getWorldQuaternion(_ip).invert();
  b.quaternion.copy(_ip.multiply(_iq.multiply(_iw))); b.updateMatrixWorld(true);
}
function ik2(upper, lower, end, target, pole, r = null, hinge = null, shutA = 0.6) {
  if (!upper || !lower || !end) return;
  upper.getWorldPosition(_ia); lower.getWorldPosition(_ib); end.getWorldPosition(_ic);
  const la = _ia.distanceTo(_ib), lb = _ib.distanceTo(_ic), shut = Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(shutA));   // elbows and knees close to ~35 degrees at most, like a person's
  _id.copy(target).sub(_ia); const dist = Math.min(Math.max(_id.length(), shut), (la + lb) * 0.9985); _id.normalize();   // (never quite straight: a locked joint has no side to fold to)
  const cosA = (la * la + dist * dist - lb * lb) / (2 * la * dist), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _in.copy(pole).sub(_ia); _in.addScaledVector(_id, -_in.dot(_id)); if (_in.lengthSq() < 1e-8) _in.set(0, -1, 0); _in.normalize();
  _ie.copy(_ia).addScaledVector(_id, la * cosA).addScaledVector(_in, la * sinA);   // where the elbow should be
  if (r && hinge) {   // a hinge: both bones set whole, the fold square to the joint's own axis
    const n = _k2.crossVectors(_in, _id).normalize();
    aimBone(upper, limbAxes(r, upper, lower, hinge), _k1.copy(_ie).sub(_ia).normalize(), n);
    lower.getWorldPosition(_ib); _k1.copy(_ia).addScaledVector(_id, dist).sub(_ib).normalize(); n.addScaledVector(_k1, -n.dot(_k1)).normalize();
    aimBone(lower, limbAxes(r, lower, end, hinge), _k1, n); return;
  }
  rotateWorld(upper, _k1.copy(_ib).sub(_ia).normalize(), _k2.copy(_ie).sub(_ia).normalize());
  lower.getWorldPosition(_ib); end.getWorldPosition(_ic);
  rotateWorld(lower, _k1.copy(_ic).sub(_ib).normalize(), _k2.copy(target).sub(_ib).normalize());
}
// the turn of q about the unit axis ax (the rest of q swings the axis itself)
function twistAng(q, ax) { let a = 2 * Math.atan2(q.x * ax.x + q.y * ax.y + q.z * ax.z, q.w); if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI; return a; }
// Palm up / palm down is a turn of the forearm's two bones, not of the wrist. The solved forearm has no twist of its own,
// so all of the hand's turn about the forearm sat in the wrist (measured 100 to 160 degrees: a wrung sleeve). The forearm
// takes 62% of it, and the whole is kept inside what an arm can do from the neutral, thumb-up hand: 85 degrees palm
// down, 92 palm up (past that the hand gives, not the arm).
const PRON = 1.48, SUP = 1.6, _tw = new THREE.Quaternion(), _tw2 = new THREE.Quaternion();
function shareTwist(r, side) {
  const B = r.bones, fa = B[side + 'ForeArm'], h = B[side + 'Hand']; if (!fa || !h || !h.userData.q0 || !fa.userData.ax) return;
  const ax = fa.userData.ax.l, sx = side === 'Right' ? 1 : -1;
  const t = twistAng(_tw.copy(h.quaternion).multiply(_tw2.copy(h.userData.q0).invert()), ax), tc = Math.max(sx > 0 ? -PRON : -SUP, Math.min(sx > 0 ? SUP : PRON, t)), tf = tc * 0.62;
  fa.quaternion.multiply(_tw.setFromAxisAngle(ax, tf));
  h.quaternion.premultiply(_tw.setFromAxisAngle(ax, tc - t - tf)); fa.updateMatrixWorld(true);
}
// rotate a bone about a world-space axis (works whatever the bone's own axes are)
function turnWorld(b, axis, ang) {
  b.parent.getWorldQuaternion(_q); _ax.copy(axis).applyQuaternion(_q.invert()).normalize();
  b.quaternion.premultiply(_q2.setFromAxisAngle(_ax, ang)); b.updateMatrixWorld(true);
}
// close a hand's fingers: each joint turns about the axis across the knuckles, towards the palm
const _cA = new THREE.Vector3(), _cB = new THREE.Vector3(), _cC = new THREE.Vector3(), _cN = new THREE.Vector3(), _cT = new THREE.Vector3();
const PALM_S = { Left: 1, Right: -1 };
const CURL_REL = { Index: 0.6, Middle: 0.9, Ring: 1.1, Pinky: 1.3 };   // an idle hand: the little finger curled most, the index least
function knuckleAxis(r, side, out) {   // across the knuckles, square to the fingers: what every finger joint folds about
  const B = r.bones, hand = B[side + 'Hand'], mid = B[side + 'HandMiddle1'], idx = B[side + 'HandIndex1'], pin = B[side + 'HandPinky1']; if (!hand || !mid || !idx || !pin) return null;
  hand.getWorldPosition(_cA); mid.getWorldPosition(_cB); const f = _cB.sub(_cA).normalize(); idx.getWorldPosition(_cC); pin.getWorldPosition(_cN); const across = _cC.sub(_cN).normalize();
  out.crossVectors(f, across).multiplyScalar(PALM_S[side]);   // out of the palm
  return out.crossVectors(_cB.copy(f), _cC.copy(out)).normalize();   // a turn about this folds a finger towards the palm (the old axis was the palm's own normal: fingers fanned sideways instead of closing)
}
function curlHand(r, side, amt, relaxed = false) {
  const B = r.bones, th = B[side + 'HandThumb1'], axis = knuckleAxis(r, side, _cN);
  if (!axis || !th) return;
  for (const fn of ['Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) { const b = B[side + 'Hand' + fn + k]; if (b && b.userData.q0) { b.quaternion.copy(b.userData.q0); b.updateMatrixWorld(true); } }
  const open = relaxed ? Math.max(0, Math.min(1, (1.25 - amt) / 0.65)) : 0;   // a loose hand's fingers differ (the index straightest); closing into a fist they come level
  for (const fn of ['Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) { const b = B[side + 'Hand' + fn + k]; if (b) turnWorld(b, axis, amt * (1 + (CURL_REL[fn] - 1) * open) * (k === 1 ? 0.9 : 1.1)); }
  if (relaxed) {   // the thumb comes in beside the index finger (at the bind pose it stands 40 degrees out from the hand)
    const t2 = B[side + 'HandThumb2'], i1 = B[side + 'HandIndex1'], i2 = B[side + 'HandIndex2']; if (!t2 || !i1 || !i2 || !th.userData.q0) return;
    th.quaternion.copy(th.userData.q0); th.updateMatrixWorld(true); th.getWorldPosition(_cA); const td = t2.getWorldPosition(_cB).sub(_cA).normalize(), want = i1.getWorldPosition(_cC).lerp(i2.getWorldPosition(_cT), 0.5).sub(_cA).normalize();
    const ax = _cT.crossVectors(td, want), sn = ax.length(); if (sn > 1e-4) turnWorld(th, ax.multiplyScalar(1 / sn), Math.min(Math.asin(Math.min(1, sn)), 0.3 + 0.2 * (1 - open)));
  }
}
// The trigger finger on a built stand-in gun: laid straight along the frame above the trigger guard; on the trigger while aiming or firing.
const _tf = new THREE.Vector3(), _tg2 = new THREE.Vector3();
function triggerFinger(r, fire) {
  const B = r.bones, i1 = B.RightHandIndex1, i2 = B.RightHandIndex2, i3 = B.RightHandIndex3, gd = r._gd; if (!i1 || !i2 || !gd || !i1.userData.q0) return;
  for (const b of [i1, i2, i3]) if (b && b.userData.q0) b.quaternion.copy(b.userData.q0); i1.updateMatrixWorld(true);
  const d = _tf.copy(i2.getWorldPosition(_tf)).sub(i1.getWorldPosition(_tg2)).normalize(), want = _tg2.copy(gd).addScaledVector(r._gu, 0.1).normalize();
  if (d.dot(want) > 0.3) rotateWorld(i1, d, d.lerp(want, 0.85).normalize());   // (a hand turned well away from the frame keeps its own finger line)
  if (fire > 0.01) { const ax = knuckleAxis(r, 'Right', _cN); if (ax) { turnWorld(i1, ax, 0.3 * fire); turnWorld(i2, ax, 1.0 * fire); if (i3) turnWorld(i3, ax, 0.5 * fire); } }
}
const FINGERS = []; for (const fn of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) FINGERS.push(fn + k);
// wrap a hand round a cylinder (a pistol grip, a handguard): A = { p: a point on its axis, d: the axis direction, rad }.
// Each finger joint bends only the way a finger bends (towards the palm, up to ~95 degrees), picked so the next joint
// sits on the surface; the thumb closes round the other side. Gives a real fist round the part, whatever its size.
const _wa = new THREE.Vector3(), _wb = new THREE.Vector3(), _wc = new THREE.Vector3();
const _pfU = [0, 0, 0, 0, 0], _pfW = [0, 0, 0, 0, 0], _pfC = [0, 0, 0, 0, 0], _pfT = [0, 0, 0, 0, 0], _wd = new THREE.Vector3();
// how far a point lies from the middle line of what a hand closes on: a round bar, or (A.box) a part with flat sides: then the distance to its rounded section, plus the bar's radius so both read alike
function axisDist(p, A) { _wa.copy(p).sub(A.p); _wa.addScaledVector(A.d, -_wa.dot(A.d)); if (!A.box) return _wa.length();
  const b = A.box, y = _wa.dot(b.u) - b.off, x = _wa.dot(_wd.crossVectors(A.d, b.u)), qx = Math.abs(x) - (b.w - b.r), qy = Math.abs(y) - (b.h / 2 - b.r); return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - b.r + A.rad; }
function wrapHand(r, side, A) {
  const B = r.bones, hand = B[side + 'Hand'], m1 = B[side + 'HandMiddle1'], i1 = B[side + 'HandIndex1'], p1 = B[side + 'HandPinky1'];
  if (!hand || !m1 || !i1 || !p1) return;
  { const L = (r.wrapLast || (r.wrapLast = {}))[side] || (r.wrapLast[side] = { p: new THREE.Vector3(), d: new THREE.Vector3(), rad: 0 }); L.p.copy(A.p); L.d.copy(A.d); L.rad = A.rad; }   // what the hand closed on (tests read it)
  // The fingers' fold depends only on where the part lies in the hand. A steady hold keeps that the same from frame to
  // frame, so the solved fold is kept and reused until the part has moved 4 mm or turned 3 degrees in the hand (the
  // search below turns finger joints ~300 times a hand: it was most of the cost of posing a soldier).
  { const C2 = (r.wrapC || (r.wrapC = {}))[side] || (r.wrapC[side] = { p: new THREE.Vector3(9, 9, 9), d: new THREE.Vector3(), rad: -1, q: FINGERS.map(() => new THREE.Quaternion()), ok: false });
    hand.getWorldQuaternion(_iw).invert(); _wa.copy(A.p).sub(hand.getWorldPosition(_wb)).applyQuaternion(_iw); _wc.copy(A.d).applyQuaternion(_iw);
    if (C2.ok && C2.rad === A.rad && C2.bw === (A.box ? A.box.w + A.box.h : 0) && _wa.distanceToSquared(C2.p) < 1.6e-5 && _wc.dot(C2.d) > 0.9986) { for (let i = 0; i < FINGERS.length; i++) { const b = B[side + 'Hand' + FINGERS[i]]; if (b) b.quaternion.copy(C2.q[i]); } hand.updateMatrixWorld(true); return; }
    C2.p.copy(_wa); C2.d.copy(_wc); C2.rad = A.rad; C2.bw = A.box ? A.box.w + A.box.h : 0; C2.ok = false; }
  for (const fn of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) { const b = B[side + 'Hand' + fn + k]; if (b && b.userData.q0) b.quaternion.copy(b.userData.q0); }
  hand.updateMatrixWorld(true);
  const h = hand.getWorldPosition(new THREE.Vector3()), f = m1.getWorldPosition(new THREE.Vector3()).sub(h).normalize();
  const across = i1.getWorldPosition(new THREE.Vector3()).sub(p1.getWorldPosition(new THREE.Vector3()));
  const n = new THREE.Vector3().crossVectors(f, across).normalize().multiplyScalar(PALM[side]), kax = new THREE.Vector3().crossVectors(n, f).normalize();
  if (A.box) { const dm = B[side + 'HandMiddle2'].getWorldPosition(new THREE.Vector3()).sub(m1.getWorldPosition(new THREE.Vector3())).normalize();   // a hand that holds has its fingers side by side: each one's own line (as the hand was modelled they fan out, and each is bent a little more than the last) is turned towards the middle finger's
    for (const fn of ['Index', 'Ring', 'Pinky']) { const b1 = B[side + 'Hand' + fn + '1'], b2 = B[side + 'Hand' + fn + '2']; if (!b1 || !b2) continue; const df = b2.getWorldPosition(new THREE.Vector3()).sub(b1.getWorldPosition(new THREE.Vector3())).normalize(); if (df.dot(dm) < 0.9995) rotateWorld(b1, df, df.clone().lerp(dm, 0.9).normalize()); }
    hand.updateMatrixWorld(true); }
  const R = A.rad + 0.009;   // finger thickness
  let mcp = 0;   // the middle finger's knuckle is solved first: the others fold at least 85% as far (a knuckle that starts inside the part's round was left standing straight beside its neighbours)
  for (const fn of ['Middle', 'Index', 'Ring', 'Pinky', 'Thumb']) {
    const bs = [1, 2, 3].map((k) => B[side + 'Hand' + fn + k]).filter(Boolean); if (bs.length < 2) continue;
    let Lc = null;   // a bar a hand can close on: each finger bone lies as a chord on the bar's round (a slanted finger winds round it as a helix: a wider round), so the three joints' turns follow from the bones' own lengths; the knuckle adds the cup of the palm
    if (fn !== 'Thumb' && A.rad < 0.035 && !A.box) { const p0 = bs[0].getWorldPosition(new THREE.Vector3()), p1 = bs[1].getWorldPosition(new THREE.Vector3()), p2 = bs[2] ? bs[2].getWorldPosition(new THREE.Vector3()) : null, l1 = p0.distanceTo(p1), l2 = p2 ? p1.distanceTo(p2) : l1 * 0.75, l3 = l2 * 0.8,   // (the little finger has two bones in this rig: its second carries both end joints)
      fd = p1.sub(p0).normalize().dot(A.d), Re = (A.rad + 0.008) / Math.max(HT.helix, 1 - fd * fd), as = (x) => Math.asin(Math.min(1, x / (2 * Re)));
      Lc = p2 ? [0, as(l1) + as(l2), as(l2) + as(l3)] : [0, as(l1) + as(l2) + 0.5 * as(l3)]; }
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i], after = () => i + 1 < bs.length ? bs[i + 1].getWorldPosition(_wb) : bs[i].getWorldPosition(_wb).addScaledVector(_wc.copy(_wb).sub(bs[i - 1].getWorldPosition(_wc)), 0.8);
      let ax;
      if (fn === 'Thumb') {   // the thumb turns towards the axis, round the near side
        const j = b.getWorldPosition(new THREE.Vector3()), seg = after().clone().sub(j), to = A.p.clone().addScaledVector(A.d, j.clone().sub(A.p).dot(A.d)).sub(j);
        ax = new THREE.Vector3().crossVectors(seg, to); if (ax.lengthSq() < 1e-10) continue; ax.normalize();
      } else {
        ax = kax.clone(); const q = b.quaternion.clone(), a0 = after().clone(); turnWorld(b, ax, 0.3); const moved = after().clone().sub(a0).dot(n); b.quaternion.copy(q); b.updateMatrixWorld(true);
        if (moved < 0) ax.negate();   // flexing moves the finger towards the palm side
      }
      const q0 = b.quaternion.clone(), cost = (ang) => { b.quaternion.copy(q0); turnWorld(b, ax, ang); const d = axisDist(after(), A); return Math.abs(d - R) + (d < R ? (R - d) * 4 : 0) + ang * 0.004; };
      let best = 0, bc = Infinity;
      {
      for (let ang = -0.1; ang <= 1.65; ang += 0.175) { const c = cost(ang); if (c < bc) { bc = c; best = ang; } }
      for (let ang = best - 0.12; ang <= best + 0.12; ang += 0.04) { const c = cost(ang); if (c < bc) { bc = c; best = ang; } } }
      if (Lc) { best = Math.max(best, i ? Lc[i] : Math.max(HT.cup, 0.85 * mcp)); if (!i && fn === 'Middle') mcp = best; }
      else if (A.box && fn !== 'Thumb' && !i) { if (fn === 'Middle') mcp = best; else best = mcp + Math.max(-HT.lfan, Math.min(HT.lfan, best - mcp)); }   // (the knuckles fold nearly together, as a hand's do)   // (the search finds the turn that lays the next joint on the round; on a part that is not round, or with a knuckle already inside it, the chord's own turn is the least a holding finger closes)
      b.quaternion.copy(q0); turnWorld(b, ax, Math.max(-0.1, Math.min(fn === 'Thumb' ? 1.2 : 1.65, best + (A.tip && fn !== 'Thumb' && i ? A.tip : 0))));   // (A.tip: the end joints press in a little further: a hand that holds, not one that rests)
    }
  }
  { const C2 = r.wrapC[side]; for (let i = 0; i < FINGERS.length; i++) { const b = B[side + 'Hand' + FINGERS[i]]; if (b) C2.q[i].copy(b.quaternion); } C2.ok = true; }
}
// turn a hand so its fingers (wrist to middle knuckle) run along fWant and its palm faces nWant
const PALM = { Left: 1, Right: -1 };   // index-to-pinky crossed with the fingers points out of the palm on the right, the back on the left
function orientHand(r, side, fWant, nWant) {
  const B = r.bones, h = B[side + 'Hand'], m = B[side + 'HandMiddle1'], ix = B[side + 'HandIndex1'], pk = B[side + 'HandPinky1'];
  if (!h || !m || !ix || !pk) return;
  const a = h.getWorldPosition(new THREE.Vector3()), f = m.getWorldPosition(new THREE.Vector3()).sub(a).normalize();
  rotateWorld(h, f, fWant.clone().normalize());
  h.getWorldPosition(a); f.copy(m.getWorldPosition(new THREE.Vector3())).sub(a).normalize();
  const across = ix.getWorldPosition(new THREE.Vector3()).sub(pk.getWorldPosition(new THREE.Vector3()));
  const n = new THREE.Vector3().crossVectors(f, across).normalize().multiplyScalar(PALM[side]);
  const nw = nWant.clone().addScaledVector(f, -nWant.dot(f)); if (nw.lengthSq() < 1e-6) return;
  rotateWorld(h, n, nw.normalize());
}
// put the middle of a palm on a point with the hand turned as asked (IK on the wrist, corrected by the palm offset).
// straight: how far (radians) the fingers' line may swing in the palm's own plane to follow the forearm, so the wrist
// stays straight on a grip instead of cocked to one side.
function reachPalm(r, side, palmAt, fWant, nWant, pole, straight = 0, dev = 0, along = 0) {
  const B = r.bones, h = B[side + 'Hand'], m = B[side + 'HandMiddle1'], pa = V(), pb = V(), fp = V(), f = V().copy(fWant).normalize(), n = V().copy(nWant).normalize(), n0 = V().copy(n), hinge = HINGE[side];
  for (let pass = 0; pass < 3; pass++) {
    const tgt = V().copy(palmAt);
    for (let k = 0, nk = dev > 0 ? HT.iter : 3; k < nk; k++) {
      ik2(B[side + 'Arm'], B[side + 'ForeArm'], h, tgt, pole, r, hinge);
      if (straight > 0) { const fa = h.getWorldPosition(pa).sub(B[side + 'ForeArm'].getWorldPosition(pb)); fa.addScaledVector(n, -fa.dot(n)); if (fa.lengthSq() > 1e-6) { fa.normalize(); const f0 = pb.copy(fWant).addScaledVector(n, -fWant.dot(n)).normalize(), a = Math.acos(Math.max(-1, Math.min(1, f0.dot(fa)))); f.copy(f0).lerp(fa, a > straight ? straight / a : 1).normalize(); } }
      else if (dev > 0) { const fa = h.getWorldPosition(pa).sub(B[side + 'ForeArm'].getWorldPosition(pb));
        { const fu = pb.copy(fa).normalize(), sb = fu.dot(n0), lim = Math.sin(HT.lextMax); n.copy(n0); if (Math.abs(sb) > lim) n.addScaledVector(fu, -(sb - Math.sign(sb) * lim)).normalize(); }   // bent back further than a wrist goes in comfort: the palm tips with the forearm instead (the heel of the hand leaves what it holds, the fingers' roots stay on it)
        fa.addScaledVector(n, -fa.dot(n)); if (fa.lengthSq() > 1e-6) { fa.normalize(); const f0 = pb.copy(fWant).addScaledVector(n, -fWant.dot(n)).normalize(), a = Math.acos(Math.max(-1, Math.min(1, f0.dot(fa)))); f.copy(fa).lerp(f0, a > dev ? dev / a : 1).normalize(); if (k || pass) f.lerp(fp, 0.5).normalize(); fp.copy(f); } }   // dev: the hand lies along the forearm and the wrist bends sideways by up to this much to bring the fingers across what they hold
      orientHand(r, side, f, n);
      if (!m) break;
      h.getWorldPosition(pa).lerp(m.getWorldPosition(pb), 0.55); tgt.add(pb.copy(palmAt).addScaledVector(f, -along).sub(pa));
    }
    const out = outOfBody(r, B[side + 'ForeArm'].getWorldPosition(pa)); if (!out) break;   // the elbow went into the ribs: swing it out and solve again
    pole = V().copy(pole).addScaledVector(out, 0.6);
  }
  shareTwist(r, side);
  h.getWorldPosition(pa); if (m) pa.lerp(m.getWorldPosition(pb), 0.55); if (along) pa.addScaledVector(f, along); (r.holdErr || (r.holdErr = {}))[side] = pa.distanceTo(palmAt);   // how far the palm ended from where it should close (tests read it)
  return pa.sub(palmAt);   // and which way
}
// the torso as a capsule (hips to neck, vest thickness): a point inside it gets the outward direction to push it along
const TORSO_R = 0.17;
function outOfBody(r, p) {
  const B = r.bones; if (!B.Hips || !B.Neck) return null;
  const a = B.Hips.getWorldPosition(new THREE.Vector3()), ax = B.Neck.getWorldPosition(new THREE.Vector3()).sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ax) / ax.lengthSq())), d = p.clone().sub(a.addScaledVector(ax, t));
  const len = d.length(); if (len >= TORSO_R) return null;
  return len < 1e-4 ? null : d.multiplyScalar(1 / len);
}
// ---- stance: the pelvis, the back, the collar bones and the head are set from what he holds and how he moves ----------
// The converted clips carry a rifle stance of their own (pelvis turned 40 degrees, the back arched 15 degrees backwards,
// the left shoulder 14 cm lower than the right: measured on the idle) and every pass that corrected it left its own lean.
// They now drive the legs only. From the pelvis up the body is built each frame: turned a little to the firing side
// (bladed), leaning into the gun from the hips, the back rounding a few degrees more, the collar bones lifting and
// reaching with the arms, the head level on the aim. All of it eased (0.12 s), so a stance flows into the next.
//   bH / bC: the pelvis / the chest turned to the firing side;  lH / lS: the pelvis tipped forward / the back rounded;
//   cu / cf (R, L): a collar bone lifted / brought forward;  radians
const ST_KEYS = ['bH', 'bC', 'lH', 'lS', 'cuR', 'cfR', 'cuL', 'cfL'], _SW = { bH: 0, bC: 0, lH: 0, lS: 0, cuR: 0, cfR: 0, cuL: 0, cfL: 0 };
const HOLD_OF = { rifle: 'long', smg: 'long', heavy: 'long', sniper: 'long', pistol: 'pistol', zeus: 'pistol', knife: 'knife', grenade: 'nade', c4: 'bomb' };
function stanceStep(r, dt, cls, cat, sp, crouch, air, rest, prone, kneel) {
  r._cls = cls;
  const W = _SW, a = r.hA || 0, run = /^run/.test(r.base) && !crouch, mv = sp > 0.3, set = (bH, bC, lH, lS, cuR = 0, cfR = 0, cuL = 0, cfL = 0) => { W.bH = bH; W.bC = bC; W.lH = lH; W.lS = lS; W.cuR = cuR; W.cfR = cfR; W.cuL = cuL; W.cfL = cfL; };
  if (prone > 0.5) set(0, 0, 0, -0.32, 0.1, 0.2, 0.1, 0.2);
  else if (kneel) set(0, 0, 0.1, 0.22);
  else if (rest || cls === 'none') { if (crouch) set(0, 0, mv ? 0.1 : 0.2, mv ? 0.36 : 0.3); else if (run) set(0, 0, 0.16, 0.16); else set(0, 0, mv ? 0.05 : 0.02, mv ? 0.09 : 0.035); }
  else if (cls === 'long') {
    if (crouch) set(mv ? 0.1 : 0.32, mv ? 0.14 : 0.4, mv ? 0.1 : 0.18, mv ? 0.34 : 0.3);
    else if (air) set(0.1, 0.14, 0.05, 0.15);
    else if (run) set(0, 0.1, 0.16, 0.17);
    else if (mv) set(0.08, 0.14, 0.07, 0.17);
    else set(0.32, 0.4 - HT.sq * a, 0.05, 0.15 + 0.04 * a);   // the hips and feet bladed, the shoulders nearly square behind the gun (turned as far as the hips, the chest carries the butt out past the eye: 23 cm off the middle, measured)
    if (cat === 'sniper' || cat === 'heavy') { W.lS += 0.04; W.bH += 0.06; }   // a heavy gun is held lower and tighter, the body more behind it
    { const sb = clamp((r.slideL || 0) * HT.lblade, 0, r.vertLa ? 0.36 : 0.22) * (run || prone > 0.5 ? 0 : 1); W.bC += sb; W.bH += sb * 0.5; const rx = (r.reachX || 0) * (run || prone > 0.5 ? 0 : 1); W.bC += rx; W.bH += rx * 0.5; W.cfL += rx * 0.6; }   // (reachX: a handguard whose start is still past the arm, see the support hand: the chest turns and the collar bone reaches until the hand is on it)   // a handguard out of reach: the support side turns forward, as a short-armed shooter blades up to a long gun
    W.cuR = 0.1 + 0.14 * a; W.cfR = 0.22 + 0.1 * a; W.cuL = 0.05; W.cfL = 0.42 + (!run ? clamp((r.vertLa ? r.slideL || 0 : 0) * 3, 0, 0.12) : 0);   // (a grip or handguard past the arm's reach: the collar bone reaches forward too, before the hand gives up the handguard for the magazine well)   // the firing shoulder shrugs up into the stock, the other reaches for the handguard
  } else if (cls === 'pistol') {
    if (crouch) set(0.08, 0.08, mv ? 0.1 : 0.18, mv ? 0.34 : 0.28); else if (run) set(0, 0, 0.16, 0.2); else if (mv) set(0, 0.05, 0.06, 0.13); else set(0.1, 0.1, 0.04, 0.1 + 0.04 * a);
    W.cuR = W.cuL = 0.04 + 0.06 * a; W.cfR = W.cfL = 0.1 + 0.2 * a;   // both shoulders roll forward behind the gun
  } else if (cls === 'knife') { if (crouch) set(mv ? 0.05 : 0.2, mv ? 0.15 : 0.25, mv ? 0.1 : 0.18, mv ? 0.34 : 0.28); else if (run) set(0, 0.08, 0.16, 0.2); else if (mv) set(0.05, 0.15, 0.07, 0.17); else set(0.25, 0.3, 0.06, 0.16); W.cfR = W.cfL = 0.06; }
  else { if (crouch) set(0.1, 0.15, mv ? 0.1 : 0.18, mv ? 0.34 : 0.28); else if (run) set(0, 0, 0.16, 0.18); else set(mv ? 0 : 0.12, mv ? 0.05 : 0.15, 0.04, 0.1); W.cfR = W.cfL = 0.08; }   // a grenade, the bomb
  const S = r.st || (r.st = { ...W }), k = 1 - Math.exp(-dt / 0.12);
  for (const key of ST_KEYS) S[key] += (W[key] - S[key]) * k;
  return S;
}
const _AX = new THREE.Vector3(1, 0, 0), _AY = new THREE.Vector3(0, 1, 0), _AZ = new THREE.Vector3(0, 0, 1), _sq = new THREE.Quaternion(), _F1 = new THREE.Quaternion(), _F2 = new THREE.Quaternion(), _F3 = new THREE.Quaternion();
// the body's axes leaning forward by `lean`, rolled to the right by `roll`, then turned to the firing side by `blade` (the lean is towards the target, not towards wherever the chest faces)
const stanceF = (out, Qg, lean, roll, blade) => out.copy(Qg).multiply(_sq.setFromAxisAngle(_AX, -lean)).multiply(_sq.setFromAxisAngle(_AZ, -roll)).multiply(_sq.setFromAxisAngle(_AY, -blade));
function setPelvis(r, osc = 0) { const S = r.st; if (!S || !r.bones.Hips) return; setFrame(r, r.bones.Hips, stanceF(_F1, r.g.getWorldQuaternion(_F3), S.lH, (r._lean || 0) * 0.1, S.bH - osc)); }
const SPINE_C = [['Spine', 0.3], ['Spine1', 0.65], ['Spine2', 1]];
function trunk(r, pitch, prone) {
  const B = r.bones, S = r.st; if (!S || !B.Spine || !B.Head) return;
  const Qg = r.g.getWorldQuaternion(_F3), p = Math.max(-1.2, Math.min(1.2, pitch));
  const fl = S.lS + (p < 0 ? -p * 0.38 : -p * 0.2);   // looking down the back rounds over with it; looking up it only straightens (a back bends 25 degrees backwards, not 55)
  const br = Math.sin(r.t * 1.45) * (prone > 0.5 ? 0.004 : 0.011) * (1 - 0.5 * (r.hA || 0)), w = clamp(r.yawW || 0, -4, 4), lead = w * 0.065, lagC = -w * 0.03;   // breathing: the chest rises and falls every 4.3 s (half as much while aiming); turning: the head leads the turn by up to 15 degrees and the chest trails it a little
  let top = B.Spine;
  for (const [n, c] of SPINE_C) if (B[n]) { setFrame(r, B[n], stanceF(_F1, Qg, S.lH + fl * c - br * (c > 0.5 ? c : 0), 0, S.bH + (S.bC - S.bH) * c - lagC * c)); top = B[n]; }
  // the head on the aim: level across, looking where the player looks, whatever the chest is turned to
  const fw = _t5.set(0, 0, -1).applyQuaternion(Qg); fw.y = 0; if (fw.lengthSq() < 1e-6) fw.set(0, 0, -1); fw.normalize();
  _F2.setFromAxisAngle(_AY, Math.atan2(-fw.x, -fw.z) + lead).multiply(_sq.setFromAxisAngle(_AX, p * 0.88 - 0.07));   // (eyes a touch below level: the built head's face points 4 degrees up at the bind pose)
  frameOf(r, top, _F1);
  if (B.Neck) setFrame(r, B.Neck, _F1.slerp(_F2, 0.45)); setFrame(r, B.Head, _F2);
  frameOf(r, top, _F1); const cU = _t5.set(0, 1, 0).applyQuaternion(_F1), cB = _t6.set(0, 0, 1).applyQuaternion(_F1);
  for (const [side, sx, cu, cf] of [['Right', 1, S.cuR, S.cfR], ['Left', -1, S.cuL, S.cfL]]) { const sh = B[side + 'Shoulder']; if (!sh || !sh.userData.q0) continue; sh.quaternion.copy(sh.userData.q0); sh.updateMatrixWorld(true); if (cf) turnWorld(sh, cU, sx * cf); turnWorld(sh, cB, sx * (cu + br * 0.9)); }
}
// where the butt of a long gun goes: a place on the chest, 7 cm inboard of the firing shoulder's joint and 3 cm below it.
// It is fixed to the chest (the shoulder moves 10 cm over it between a relaxed arm and a mounted rifle), and how far the
// chest stands out there differs by body, so it is read once per body from its own mesh, the collar bone set half way
// to a mounted rifle. Checked by casting rays at the posed meshes (harness pose_diag.mjs GEO=1): the plate ends within
// 3 cm of the cloth on the built soldier and on a heavy person, aimed, ready and crouched.
const CAL = new Map();
// The hold's numbers in one place (metres, radians; exported so the picture rig can try values). px, py: the pocket from the shoulder joint (inboard, below);
// lift / inb: how far the butt may ride from it (3 cm in all: it went 11 cm to the throat to bring the sights to the eye); rollN, flexN, clav, rollS: how far the
// head, collar bone and back go to the stock (flexN 0.8, clav 0.3: guns with sights low over an in-line stock, the M4A1-S, SCAR, MP7, M249, Negev, MP9, AUG, need the cheek down on the stock and the shoulder shrugged up to it; at 0.5 / 0.2 the eye stood 4 to 7 cm over their sights and the gun read as held low, away from the face); ride: the pocket's share of the shoulder's shrug; toe: a high-sighted gun mounts by the toe of its plate;
// r*: the firing palm on the grip (right, up, forward of the socket; its line; wrist give; elbow flare); l*: the support hand (palm's angle round the
// handguard, sideways wrist bend, elbow, knuckle's place, reach as a share of the arm, how much a short reach turns the body); cup: a holding knuckle's least bend
export const HT = { px: 0.075, py: 0, liftLo: -0.025, liftHi: 0.022, inbHi: 0.018, rollN: 0.36, flexN: 0.8, clav: 0.3, rollS: 0.1, ride: 0.4, toe: 0.03, sq: 0, rx: 0.028, ry: -0.004, rz: -0.03, rfx: -0.12, rfy: -0.1, rst: 0.2, flare: 0.4, lphi: 0.15, lphiLo: 0.05, lphiHi: 0.5, lext: 0.07, lextMax: 0.33, lsoft: 0.9, lgap: 0.011, lrad: 0.65, ltip: 0.5, lsig: 0, ldev: 0.25, lpx: -0.16, lk: -0.4, lkB: 0.9, lfan: 0.25, helix: 0.35, iter: 6, lreach: 0.95, lreachUp: 0.006, lreachMax: 0.3, lblade: 1.3, cup: 0.45, hipUp: 0.14, rpx: 0.03, rbk: 0.015, rdn: 0.01, rph0: -0.15, kgap: 0.019, kgapL: 0.02, rphi: 0.32, rtx: 0.3, rnz: 0.33, ptx: -0.05, lkG: 0.9, kiL: 0.002, vdrop: 0.026, vblade: 8, lhinge: 0.4, lix: 0.008, lpk: 0.022, rfw: 0, rnzP: 0.12 };   // (rnzP: a pistol's palm turned less towards the front than a rifle's: turned as far, the back of its short grip stood out through the heel of the hand, 0.9 to 2.2 cm2 of the USP's and Glock's grip showing through the skin in the side views; 0.0 to 0.3 at 0.12, tests/kysgo/heelmeasure.mjs)
// how far each gun's firing hand sits forward of the measured grip place (metres, along the bore): the trigger finger's knuckle stood 6 to 7.6 cm from the trigger, beyond what a curled finger reaches (it met the trigger only straight, and read as pointing); measured by tools/guns/trigfw.mjs, each as far as the wrap allows
const RNZ_KEEP = new Set(['r8']);   // (the revolver keeps the rifle's turn: its grip showed nowhere through the hand, and turned less its trigger finger no longer curled onto the trigger)
export const TRIG_FW = { glock: 0.012, usp: 0.008, p2000: 0.008, dualies: 0.012, p250: 0.008, tec9: 0.012, fiveseven: 0.012, cz75: 0.012, deagle: 0.004, r8: 0.008, mp5: 0.008, ump: 0.004, bizon: 0.004, xm1014: 0.008, m249: 0.004, negev: 0.008, galil: 0.004, famas: 0.004, ak47: 0.004, m4a4: 0.012, m4a1s: 0.004, awp: -0.01, g3sg1: 0.004, scar20: 0.012 };
function bodyCal(r) {
  let key = '', first = null; r.root.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.skinIndex && !first) { first = o; key = o.geometry.uuid; } });
  let c = CAL.get(key); if (c) return c;
  c = { p: new THREE.Vector3(0.14, 0.07, -0.12), gx: 0, gy: -0.5 };   // from the upper spine bone, in the chest's axes (right, up, back)
  try { const B = r.bones, top = B.Spine2 || B.Spine1, sh = B.RightShoulder, arm = B.RightArm; r.g.updateMatrixWorld(true);
    if (first && top && arm && sh && B.RightForeArm) { const F = frameOf(r, top, new THREE.Quaternion()), cR = new THREE.Vector3(1, 0, 0).applyQuaternion(F), cU = new THREE.Vector3(0, 1, 0).applyQuaternion(F), cF = new THREE.Vector3(0, 0, -1).applyQuaternion(F), v = new THREE.Vector3(), qs = sh.quaternion.clone(), qa = arm.quaternion.clone(), O = top.getWorldPosition(new THREE.Vector3()); let d = -1, n = 0, dx = -1, dy = -1;
      const J = arm.getWorldPosition(new THREE.Vector3()).sub(O), jx = J.dot(cR) - HT.px, jy = J.dot(cU) - HT.py; c.j = new THREE.Vector3(J.dot(cR), J.dot(cU), J.dot(cF));
      turnWorld(sh, cU, 0.25); turnWorld(sh, cF, -0.2); rotateWorld(arm, B.RightForeArm.getWorldPosition(new THREE.Vector3()).sub(arm.getWorldPosition(v)).normalize(), new THREE.Vector3().addScaledVector(cR, 0.2).addScaledVector(cU, -0.75).addScaledVector(cF, 0.6).normalize());
      r.root.traverse((m) => { if (!m.isSkinnedMesh || !m.geometry.attributes.skinIndex) return; const want = new Set(['Spine1', 'Spine2', 'RightShoulder', 'Neck'].map((k) => m.skeleton.bones.indexOf(B[k])).filter((i) => i >= 0)), si = m.geometry.attributes.skinIndex, P = m.geometry.attributes.position; m.skeleton.update();
        for (let i = 0; i < P.count; i++) { if (!want.has(si.getX(i))) continue; m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).sub(O); const x = v.dot(cR) - jx, y = v.dot(cU) - jy, z = v.dot(cF);
          if (Math.abs(x) < 0.03 && Math.abs(y) < 0.02) { n++; d = Math.max(d, z); } else if (!n && Math.abs(x) < 0.05 && Math.abs(y) < 0.04) d = Math.max(d, z - 0.015);
          if (Math.abs(x + 0.06) < 0.025 && Math.abs(y) < 0.025) dx = Math.max(dx, z); if (Math.abs(x) < 0.03 && Math.abs(y - 0.045) < 0.02) dy = Math.max(dy, z); } });   // and 6 cm further inboard, 4.5 cm higher: which way the chest falls away
      sh.quaternion.copy(qs); arm.quaternion.copy(qa); sh.updateMatrixWorld(true); r.root.traverse((m) => { if (m.isSkinnedMesh) m.skeleton.update(); });
      if (d > 0.02) { c.p.set(jx, jy, -Math.min(0.15, d - 0.01)); if (n && dx > 0) c.gx = clamp((dx - d) / -0.06, -1, 1); if (n && dy > 0) c.gy = clamp((dy - d) / 0.045, -0.7, 0.3); } c.n = n; } } catch (e) { /* a body with no readable mesh keeps the soldier's own chest */ }   // (1 cm in from the outermost point there: the plate beds into cloth and flesh; 15 cm in front of the spine at most, or the arms cannot close on the gun: a heavy chest takes the plate deeper)
  CAL.set(key, c); return c;
}
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pf = new THREE.Vector3(), _pu = new THREE.Vector3();
// ---- range of motion: no joint turns further from its relaxed (bind) pose than a person's can. Elbows and knees are
// hinges solved by ik2 (bend one way only, ~35 degrees fully shut); the spine, neck and head are capped here.
const ROM = { Spine: 0.5, Spine1: 0.5, Spine2: 0.5, Neck: 0.6, Head: 0.75 }, NECK_ROM = { Neck: 0.6, Head: 0.75 };
const _rq = new THREE.Quaternion(), _rI = new THREE.Quaternion();
function limitJoints(r, names = ROM) {
  const B = r.bones;
  for (const n in names) {
    const b = B[n], q0 = b && b.userData.q0; if (!q0) continue;
    _rq.copy(q0).invert().multiply(b.quaternion); if (_rq.w < 0) { _rq.x *= -1; _rq.y *= -1; _rq.z *= -1; _rq.w *= -1; }
    const ang = 2 * Math.acos(Math.min(1, _rq.w)), max = names[n]; if (ang <= max) continue;
    _rq.slerp(_rI.identity(), 1 - max / ang); b.quaternion.copy(q0).multiply(_rq); b.updateMatrixWorld(true);
  }
}
// ---- legs: the converted clips bend every knee backwards (a bird's leg) and stand on locked knees with the hips thrust
// out past the feet. Each frame both legs are solved again hip -> knee -> ankle with the knee pointing forward over the
// toes (a touch outward), the ankle keeping the clip's foot angle. Standing still the feet go under the hips, shoulder
// width, one a half step ahead, and the hips drop a few cm so the knees keep a soft bend; crouched the feet sit ahead of
// the hips (sitting back on the heels, knees over the toes) instead of under them.
const STILL = new Set(['idle', 'turnLeft', 'turnRight', 'fire', 'reload', 'hit']);
const FOOT_MID = {};   // per clip and foot: the middle of the foot's path from its hip (forward, sideways), over one cycle
const TURNED = new Set(['walk', 'walkBack', 'walkLeft', 'walkRight', 'run', 'runBack', 'runLeft', 'runRight']);
// ---- standing still: where the feet stand, and stepping to turn -----------------------------------------------------
// A stance per kind of hold, from the body's middle (m ahead, m to the side, toes turned out in radians, left then right;
// then how far the hips sit back): a long gun is held bladed, the support-side foot a step ahead and the firing-side foot
// behind it turned out; a pistol nearly square; empty hands with the feet under the hips. Kneeling (crouched and still,
// planting, defusing): the support foot flat ahead, the firing-side knee on the ground under the hip, that foot on its toes.
// The feet stay where they stand in the world while the body turns over them (the pelvis lags with them, the back takes
// up the twist, the chest and head stay on the aim). When a foot is more than ~13 cm or ~45 degrees from where the
// stance wants it, it lifts and steps there, then the other follows: a turn in place is stepped, not slid.
const FEET = { long: [0.17, 0.13, 0.08, -0.15, 0.15, 0.6, 0.03], pistol: [0.07, 0.13, 0.12, -0.06, 0.14, 0.25, 0.02], knife: [0.15, 0.13, 0.1, -0.12, 0.15, 0.5, 0.03], nade: [0.08, 0.12, 0.12, -0.06, 0.13, 0.3, 0.01], bomb: [0.06, 0.12, 0.12, -0.05, 0.13, 0.2, 0.01], none: [0.03, 0.105, 0.14, -0.02, 0.105, 0.16, 0], kneel: [0.34, 0.13, 0.05, -0.44, 0.1, 0.1, 0.03] };
const HIP_KNEEL = 0.57, HIP_CROUCH = 0.555;   // hips above the floor kneeling / in a moving crouch: they put the eyes at the sim's crouched eye height (1.17 m; the squat had them at 1.04)
const wrapA = (a) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const newStand = () => ({ x: 0, z: 0, a: 0, ix: 0, iz: 0, ia: 0, fx: 0, fz: 0, fa: 0, t: 0, d: 0.24, lift: 0, steps: 0 });
function stillFeet(r, dt, ox, oz, rt, fw, T, calm) {
  const F = r.ft || (r.ft = { on: false, fresh: true, next: 'Left', settle: 0, lag: 0, Left: newStand(), Right: newStand() }), yawB = Math.atan2(-fw.x, -fw.z);
  for (const [k, sx, i] of [['Left', -1, 0], ['Right', 1, 3]]) { const f = F[k]; f.ix = ox + rt.x * sx * T[i + 1] + fw.x * (T[i] - T[6]); f.iz = oz + rt.z * sx * T[i + 1] + fw.z * (T[i] - T[6]); f.ia = yawB - sx * T[i + 2]; }
  if (!F.on) { F.on = true; for (const k of ['Left', 'Right']) { const f = F[k], l = !F.fresh && r.lastFt && r.lastFt[k]; f.x = l ? l.x : f.ix; f.z = l ? l.z : f.iz; f.a = f.ia; f.t = 0; f.lift = 0; } F.settle = 2; F.fresh = false; }   // just stopped: the feet are where the stride left them, and settle into the stance
  for (const k of ['Left', 'Right']) { const f = F[k]; if (!(f.t > 0)) continue; f.t -= dt; const u = 1 - Math.max(0, f.t) / f.d, e = u * u * (3 - 2 * u);
    f.x = f.fx + (f.ix - f.fx) * e; f.z = f.fz + (f.iz - f.fz) * e; f.a = f.fa + wrapA(f.ia - f.fa) * e; f.lift = Math.sin(u * Math.PI) * 0.05; if (f.t <= 0) { f.x = f.ix; f.z = f.iz; f.a = f.ia; f.lift = 0; } }
  if (calm && !(F.Left.t > 0) && !(F.Right.t > 0)) {
    const err = (f) => Math.hypot(f.x - f.ix, f.z - f.iz) + 0.17 * Math.abs(wrapA(f.a - f.ia)), eL = err(F.Left), eR = err(F.Right), k = Math.abs(eL - eR) < 0.01 ? F.next : eL > eR ? 'Left' : 'Right', f = F[k], e = Math.max(eL, eR);
    if (e > (F.settle > 0 ? 0.03 : 0.13)) { f.fx = f.x; f.fz = f.z; f.fa = f.a; f.d = 0.2 + Math.min(0.1, e * 0.3); f.t = f.d; f.steps++; F.next = k === 'Left' ? 'Right' : 'Left'; F.settle = F.settle > 0 ? F.settle - 1 : 1; }
    else F.settle = 0;
  }
  F.lag = wrapA(wrapA(F.Left.a - T[2] - yawB) * 0.5 + wrapA(F.Right.a + T[5] - yawB) * 0.5);   // how far the feet stand behind the body's turn: the pelvis stays with them
  return F;
}
function legs(r, rt, rest, crouched, moving) {
  const B = r.bones; if (!B.Hips || !B.LeftUpLeg || !B.RightUpLeg) return;
  const up = _pu.set(0, 1, 0), fw = _pf.set(0, 1, 0).cross(rt).normalize().clone();
  if (r.proneK > 0.5) {   // lying: the legs straight out behind him, a little apart, the feet turned out and laid flat (solved as a standing man's they folded up under the body)
    const Qg = r.g.getWorldQuaternion(_F3), gz = _t5.set(0, 0, 1).applyQuaternion(Qg), gx = _t6.set(1, 0, 0).applyQuaternion(Qg); setFrame(r, B.Hips, Qg);
    for (const [side, sx] of [['Left', -1], ['Right', 1]]) { const hp = B[side + 'UpLeg'], kn = B[side + 'Leg'], ft = B[side + 'Foot']; if (!hp || !kn || !ft || !hp.userData.q0) continue;
      hp.quaternion.copy(hp.userData.q0); kn.quaternion.copy(kn.userData.q0); ft.quaternion.copy(ft.userData.q0); hp.updateMatrixWorld(true); turnWorld(hp, gz, sx * 0.14); turnWorld(kn, gx, 0.12); turnWorld(ft, gx, 0.9); }
    return;
  }
  const still = !moving && (rest || STILL.has(r.base) || crouched);
  const hips = B.Hips.getWorldPosition(new THREE.Vector3());
  const SG = r.stag && r.stag.live > 0 && !r.dead ? r.stag : null, sgK = still ? 1 : 0.6;
  if (SG) { staggerTick(SG, r._dt || 1 / 60, still); hips.x += SG.ox * sgK; hips.z += SG.oz * sgK; const p = hips.clone(); B.Hips.parent.worldToLocal(p); B.Hips.position.copy(p); B.Hips.updateMatrixWorld(true); }   // shoved: the hips go, the feet stay (below)
  const gy0 = r.g.getWorldPosition(_pa).y;   // the floor the body stands on (the rig's origin)
  r._floorY = gy0 + 0.085;
  const dt = r._dt || 1 / 60, knl = still && crouched, T = FEET[knl ? 'kneel' : rest ? 'none' : r._cls || 'none'];
  r.crK = Math.max(0, Math.min(1, (r.crK ?? (crouched ? 1 : 0)) + (crouched ? dt : -dt) / 0.28)); r.knK = Math.max(0, Math.min(1, (r.knK ?? (knl ? 1 : 0)) + (knl ? dt : -dt) / 0.28));   // how far down into the crouch / onto the knee he is (0.28 s each way, eased where used)
  r.ftB = still ? 1 : Math.max(0, (r.ftB ?? 0) - dt / 0.14);   // moving off: the feet leave where they stood over 0.14 s
  if (still && r.gaitF) r.gaitF.base = '';
  const SF = still ? stillFeet(r, dt, hips.x - (SG ? SG.ox : 0), hips.z - (SG ? SG.oz : 0), rt, fw, T, !SG) : (r.ft && (r.ft.on = false), null);
  if (still && !SG && !rest && !crouched) { const sw = Math.sin(r.t * 0.7) * 0.011 * (1 - 0.6 * (r.hA || 0)); hips.x += rt.x * sw - fw.x * T[6]; hips.z += rt.z * sw - fw.z * T[6]; const p = hips.clone(); B.Hips.parent.worldToLocal(p); B.Hips.position.copy(p); B.Hips.updateMatrixWorld(true); }   // idle: the weight drifts from foot to foot, a centimetre each way every nine seconds; the hips sit a little back
  else if (knl && !SG) { hips.x -= fw.x * T[6]; hips.z -= fw.z * T[6]; const p = hips.clone(); B.Hips.parent.worldToLocal(p); B.Hips.position.copy(p); B.Hips.updateMatrixWorld(true); }
  const yStill = still ? Math.min(B.LeftFoot.getWorldPosition(_pa).y, B.RightFoot.getWorldPosition(_pb).y) : 0;
  const L = {};
  for (const [side, sx] of [['Left', -1], ['Right', 1]]) {
    const hp = B[side + 'UpLeg'], kn = B[side + 'Leg'], ft = B[side + 'Foot']; if (!hp || !kn || !ft) return;
    const foot = ft.getWorldPosition(new THREE.Vector3()), q = ft.getWorldQuaternion(new THREE.Quaternion());
    let tgt = foot.clone();
    // The walking and running clips were made for a body facing the other way: played as they are, the planted foot
    // travels forwards under the body and the lifted one swings back (a moonwalk, measured on all eight directions).
    // Each foot's place is turned half round about its own hip, which is the stride as it was made.
    // Each foot's path is turned half round about the middle of its own swing (learned per clip as it plays), which
    // is the stride as it was made, and it is lengthened or shortened with the speed so the planted foot stays put.
    let turned = false, fly = 0;
    if (!still && TURNED.has(r.base)) { const hj = hp.getWorldPosition(_pa), ox = foot.x - hj.x, oz = foot.z - hj.z, of = ox * fw.x + oz * fw.z, os = ox * rt.x + oz * rt.z;
      const ac = r.act[r.base], ph = ac ? Math.min(15, Math.floor((ac.time / ac.getClip().duration) % 1 * 16)) : 0, key = r.base + side, M = FOOT_MID[key] || (FOOT_MID[key] = { f: new Float32Array(16), s: new Float32Array(16), n: new Uint8Array(16), mf: 0, ms: 0, c: 0 });
      if (!M.n[ph]) { M.n[ph] = 1; M.f[ph] = of; M.s[ph] = os; M.c++; M.mf = 0; M.ms = 0; for (let i = 0; i < 16; i++) if (M.n[i]) { M.mf += M.f[i] / M.c; M.ms += M.s[i] / M.c; } }
      const k = r.stride || 1; let nf = 0.03 + (M.mf - of) * k, ns = M.ms + (M.ms - os) * k;
      // A leg reaches about 45 cm ahead of and behind its hip with the hips at a walking height. The clips keep each foot
      // on the ground for half of every stride, which at a run is 70 cm each way: the hips had to sink 27 cm for the legs
      // to reach it (a lunge at every step). Past its reach a foot now leaves the ground (the heel kicking up behind, the
      // foot carried low ahead before it lands), so a run has a moment with both feet off the ground and the hips stay up.
      { const mv = r._mv, spd = mv ? mv.sp : 0, cs = ns - sx * 0.1, len = Math.hypot(nf, cs), al = mv && len > 1e-4 ? Math.max(0, ((fw.x * nf + rt.x * cs) * mv.x + (fw.z * nf + rt.z * cs) * mv.z) / len) : 0, Rb = Math.min(0.45, 0.3 + 0.045 * spd), R = Rb + (Math.min(0.34, 0.24 + 0.025 * spd) - Rb) * al; if (len > R) { const ex = len - R, q2 = (R + ex * 0.45) / len; nf *= q2; ns = sx * 0.1 + cs * q2; fly = Math.min(0.28 - 0.2 * al, ex * (1.5 - 1.0 * al)); } }   // (it lands nearer the hip than it leaves: 34 cm ahead, 45 behind at a run)
      tgt.x = hj.x + fw.x * nf + rt.x * ns; tgt.z = hj.z + fw.z * nf + rt.z * ns; turned = true; }
    // crouched and moving: the clip's feet hardly move (he slid along in a squat). The steps are made here: each foot
    // stands still on the ground while the body passes over it, then lifts and comes forward, at the body's own speed
    else if (!still && r.base === 'crouchWalk' && r._mv && r._mv.sp > 0.25) { const mv = r._mv, hj = _pa.copy(hips).addScaledVector(rt, sx * 0.1), Ls = Math.max(0.3, Math.min(0.6, 0.32 + mv.sp * 0.12)), ST = 0.56;
      if (sx < 0) r.cwPh = ((r.cwPh || 0) + ST * mv.sp * (r._dt || 1 / 60) / Ls) % 1;
      const ph = ((r.cwPh || 0) + (sx < 0 ? 0 : 0.5)) % 1, u = ph < ST ? ph / ST : (ph - ST) / (1 - ST), off = ph < ST ? Ls * (0.5 - u) : Ls * (-0.5 + u * u * (3 - 2 * u)), lift = ph < ST ? 0 : Math.sin(Math.PI * u) * 0.07;
      tgt.x = hj.x + fw.x * 0.1 + rt.x * sx * 0.03 + mv.x * off; tgt.z = hj.z + fw.z * 0.1 + rt.z * sx * 0.03 + mv.z * off; tgt.y = gy0 + 0.085 + lift; turned = true; }
    let yawF = null, toes = false;
    if (still) {   // standing where it stood (stillFeet), not where the clip has it
      const f = SF[side]; tgt = new THREE.Vector3(f.x, (crouched ? gy0 + 0.1 : yStill) + f.lift, f.z); yawF = f.a;
      if (knl && sx > 0) { tgt.y = gy0 + 0.17 + f.lift; toes = !(f.t > 0); }   // kneeling: the back foot on its toes behind the knee
      if (SG) { const g = SG.feet[side]; tgt.x += g.x; tgt.z += g.z; tgt.y += g.lift; }   // shoved: planted where it was until it steps under the body
    } else { if (r.ftB > 0 && r.ft) { const f = r.ft[side], e = r.ftB * r.ftB * (3 - 2 * r.ftB); tgt.x += (f.x - tgt.x) * e; tgt.z += (f.z - tgt.z) * e; }
      const G = r.gaitF || (r.gaitF = { b: 0, Left: new THREE.Vector3(), Right: new THREE.Vector3(), fromLeft: new THREE.Vector3(), fromRight: new THREE.Vector3(), base: '' }), lp = _t6.copy(tgt); r.g.worldToLocal(lp);
      if (sx < 0) { if (G.base && G.base !== r.base + (r.wasAir ? '~' : '')) { G.b = 1; G.fromLeft.copy(G.Left); G.fromRight.copy(G.Right); } G.base = r.base + (r.wasAir ? '~' : ''); G.b = Math.max(0, G.b - dt / 0.16); }   // a change of gait (walk to run, a new direction, leaving the ground): the feet ease from where the last stride had them, over 0.16 s (they jumped 35 cm in a frame)
      if (G.b > 0) { const e = G.b * G.b * (3 - 2 * G.b); lp.lerp(G['from' + side], e); tgt.copy(lp); r.g.localToWorld(tgt); }
      G[side].copy(lp);
      (r.lastFt || (r.lastFt = { Left: { x: 0, z: 0 }, Right: { x: 0, z: 0 } }))[side].x = tgt.x; r.lastFt[side].z = tgt.z; }

    // the ground under each foot (steps, stairs, ramps): the foot goes where the floor really is, not where the clip
    // put it on flat ground. Two height-grid reads a soldier, only near the camera (r.feetIK)
    if (RAG.W && r.feetIK && RAG.W.groundAt) { const gf = RAG.W.groundAt(tgt.x, tgt.z, gy0 + 0.45, 0.06); if (gf > gy0 - 0.6 && Math.abs(gf - gy0) > 0.015) tgt.y += Math.max(-0.45, Math.min(0.45, gf - gy0)); }
    const len = hp.getWorldPosition(_pa).distanceTo(kn.getWorldPosition(_pb)) + _pb.distanceTo(foot);
    L[side] = { hp, kn, ft, tgt, q, sx, len, turned, lift: foot.y, yawF, toes, fly };
  }
  if (r.st && !(r.proneK > 0.5)) setPelvis(r, SF ? Math.max(-0.6, Math.min(0.6, SF.lag * 0.85)) : 0);   // the pelvis as the stance has it (after the clip's feet were read where the clip's own pelvis put them), turned with the feet while they stand behind a turn
  // on the move the clips carry no height of their own (the hips start each frame at the bind pose): the body comes
  // down until the lower foot is on the floor, both feet with it, so a walking or strafing soldier never floats
  // (and a still crouch: the held squat frame left the feet in the air)
  if (!still && !r.wasAir && L.Left && L.Right) { const ank = 0.085, gap = Math.min(L.Left.tgt.y, L.Right.tgt.y) - (gy0 + ank); if (gap > 0.005) { L.Left.tgt.y -= gap; L.Right.tgt.y -= gap; r._gap = Math.min(0.5, gap); } else r._gap = 0; } else r._gap = 0;
  for (const k in L) if (L[k].fly) L[k].tgt.y += L[k].fly;   // (a foot past its reach is in the air)
  // hips down until each leg reaches with a soft knee (standing ~165 degrees, never locked straight)
  // hips height: both knees softly bent (~166 degrees on average), neither leg forced past straight, the feet staying put
  let soft = 0, hard = -0.04, n = 0;
  for (const k in L) { const l = L[k]; let d = l.hp.getWorldPosition(_pa).y - l.tgt.y, bx = _pa.x - l.tgt.x, bz = _pa.z - l.tgt.z;
    if (!still) { const back = Math.max(0, Math.min(1, (bx * fw.x + bz * fw.z - 0.12) / 0.2)) * (l.tgt.y - gy0 < 0.12 ? 1 : 0); d -= 0.085 * back; bx -= fw.x * 0.06 * back; bz -= fw.z * 0.06 * back; }   // a foot on the ground behind the body reaches it from its toes, the heel up (the ankle 8 cm higher): the hips need not come down for it (they sank 11 cm at a walk and 18 at a run to keep the back heel flat)
    const h2 = bx * bx + bz * bz;
    soft += d - Math.sqrt(Math.max(0, (l.len * 0.992) ** 2 - h2)); hard = Math.max(hard, d - Math.sqrt(Math.max(0, (l.len * 0.999) ** 2 - h2))); n++; }
  // On the move the hips used to come down by all of that gap: the clips stride with the knees deeply bent, which held a
  // walking head 11 cm and a running head 21 cm under the standing one (and under the head's hit box, which does not
  // move). The feet still go to the floor, but the hips only come down as far as the legs need to reach their stride,
  // plus 2 cm of give in the knees.
  const give = still ? 0 : r._gap > 0 ? 0.02 : 0;
  const drop = Math.min(still ? 0.1 : 0.3, still && !crouched ? Math.max(hard, soft / n) + (rest ? 0 : 0.008) : Math.max(crouched ? 0 : -HT.hipUp, hard) + give) + (r.dipY || 0);   // + a landing / leg-hit dip (armed and still, the knees a little softer)
  // crouching: the hips go to a height of their own, eased down and up over 0.28 s whatever the clips do: 0.555 m in a
  // moving crouch, 0.57 m down on one knee. With the back as the stance has it that puts the eyes at 1.15 to 1.17 m, the
  // sim's crouched eye height (1.168), and the head inside the crouched head box (1.08 to 1.34): the squat it replaces
  // held the eyes at 1.04 m, most of the head below its own hit box.
  let hy = hips.y - Math.min(drop, 0.6);
  if (!crouched && !r.wasAir) r.yStand = hy - gy0;
  if (r.crK > 0.001) { const e = r.crK * r.crK * (3 - 2 * r.crK), k = r.knK * r.knK * (3 - 2 * r.knK), yC = gy0 + HIP_CROUCH + (HIP_KNEEL - HIP_CROUCH) * k - (r.dipY || 0), yS = crouched ? gy0 + (r.yStand ?? 1.02) : hy; hy = Math.min(yS + (yC - yS) * e, crouched ? 9e9 : hips.y - hard); }
  { const rel = hy - gy0; r.hyS = r.hyS == null ? rel : r.hyS + (rel - r.hyS) * (1 - Math.exp(-dt / 0.04)); hy = gy0 + r.hyS; }   // the hips' height eased over a few frames: leaving the ground, landing and changing gait moved them 7 cm in one
  if (Math.abs(hy - hips.y) > 1e-3) { hips.y = hy; const p = hips.clone(); B.Hips.parent.worldToLocal(p); B.Hips.position.copy(p); B.Hips.updateMatrixWorld(true); }
  for (const k in L) { const l = L[k]; let heel = 0;
   for (let pass = 0; pass < 4; pass++) {
    const hp = l.hp.getWorldPosition(new THREE.Vector3()), cross = Math.max(0, -l.sx * ((l.tgt.x - hp.x) * rt.x + (l.tgt.z - hp.z) * rt.z));   // how far the foot stands across from its own hip (a strafe's crossing step)
    const kf = l.yawF != null ? _t5.set(-Math.sin(l.yawF), l.toes ? -0.5 : 0, -Math.cos(l.yawF)) : fw;   // a standing foot's knee goes over its own toes (the kneeling one down to the floor)
    const pole = hp.clone().lerp(l.tgt, 0.5).addScaledVector(kf, 0.6).addScaledVector(rt, l.yawF != null ? 0 : l.sx * (0.12 + cross * 2.2));   // knee forward, a little out over the little toe (further out as the foot crosses: the thigh came 38 degrees across the body)
    ik2(l.hp, l.kn, l.ft, l.tgt, pole, r, HINGE.Leg);
    l.ft.parent.getWorldQuaternion(_q).invert(); l.ft.quaternion.copy(_q.multiply(pass ? l.qb : l.q)); l.ft.updateMatrixWorld(true);   // the foot keeps its angle to the ground (on a second pass: the angle the first pass gave it)
    const toeB = B[k + 'ToeBase'];
    if (pass) { /* only the heel changes now */ }
    else if (toeB && l.turned) {   // the foot's own angle, by where it is in the step: flat on the ground, heel up as it leaves behind the body, toes up as it comes down in front
      const a = l.ft.getWorldPosition(new THREE.Vector3()), d = toeB.getWorldPosition(new THREE.Vector3()).sub(a), h = Math.hypot(d.x, d.z) || 0.15;
      const hpw = l.hp.getWorldPosition(_pb), along = (a.x - hpw.x) * fw.x + (a.z - hpw.z) * fw.z, up2 = Math.max(0, a.y - (r._floorY ?? a.y)), w = Math.max(0, Math.min(1, (along + 0.1) / 0.25)), ws = w * w * (3 - 2 * w);
      const ph = (r.footPhi0 ?? -0.42) + (1 - ws) * -Math.min(0.85, up2 * 4.2) + ws * Math.min(0.3, up2 * 2.2);
      const want = fw.clone().addScaledVector(rt, l.sx * 0.06).normalize().multiplyScalar(Math.cos(ph)); want.y = Math.sin(ph); rotateWorld(l.ft, d.normalize(), want.normalize());
    }
    else if (toeB && !still) {   // the clips also turn the trailing foot round (toes pointing back): same heel-to-toe pitch, toes forward
      const a = l.ft.getWorldPosition(new THREE.Vector3()), d = toeB.getWorldPosition(new THREE.Vector3()).sub(a), back = d.dot(fw);
      if (back < 0) { const want = d.clone().addScaledVector(fw, -2 * back); rotateWorld(l.ft, d.normalize(), want.normalize()); }
    }
    if (still && !pass) {   // toes where the stance turned them, heel-to-toe level as the clip had it
      const toe = B[k + 'ToeBase'];
      if (toe) { const a = l.ft.getWorldPosition(new THREE.Vector3()), d = toe.getWorldPosition(new THREE.Vector3()).sub(a), h = Math.hypot(d.x, d.z);
        if (!crouched && !(r.kneel > 0.5) && r.footPhi0 == null && h > 0.05) r.footPhi0 = Math.max(-0.6, Math.min(-0.2, Math.atan2(d.y, h)));   // the flat foot's own heel-to-toe angle, for the walking feet
        const ya = l.yawF ?? Math.atan2(-fw.x, -fw.z), want = new THREE.Vector3(-Math.sin(ya), 0, -Math.cos(ya)).multiplyScalar(h); want.y = d.y;
        if (l.toes) { const kd = l.kn.getWorldPosition(_pb).sub(a).normalize(), ax = _t6.crossVectors(kd, _pu.set(0, 1, 0)).normalize(), A0 = r.ank0 || (r.ank0 = {}), a0 = A0[k] ?? (A0[k] = l.ft.position.clone().negate().angleTo(toe.position.clone().applyQuaternion(l.ft.userData.q0 || l.ft.quaternion))); want.copy(kd).applyAxisAngle(ax, -(a0 - DORSI + 0.04)); }   // kneeling: the back foot stands on its toes behind the knee, bent up as far as an ankle goes
        rotateWorld(l.ft, d.normalize(), want.normalize()); if (l.toes) break; }
    }
    // the ankle: a shin leans 25 degrees over a flat foot and no further (the squat and the long strides had it at 50 to
    // 78). Past that the heel comes off the ground: the foot turns about the ball of the foot, which stays where it
    // stood, the ankle rises and moves forward with it, and the leg is solved again to the new ankle
    if (!toeB) break;
    if (r.wasAir && l.ft.userData.q0) { l.ft.quaternion.copy(l.ft.userData.q0); l.ft.updateMatrixWorld(true); turnWorld(l.ft, rt, -0.3); break; }   // off the ground the feet hang from the shins, toes a little down
    if (!pass) { l.a0 = l.tgt.clone(); l.t0 = toeB.getWorldPosition(new THREE.Vector3()).sub(l.ft.getWorldPosition(_pa)).add(l.tgt); l.qb = l.ft.getWorldQuaternion(new THREE.Quaternion()); }   // where the ball of the foot stands with the foot as the gait has it
    if (heel) turnWorld(l.ft, rt, -heel);
    const A0 = r.ank0 || (r.ank0 = {}), a0 = A0[k] ?? (A0[k] = l.ft.position.clone().negate().angleTo(toeB.position.clone().applyQuaternion(l.ft.userData.q0 || l.ft.quaternion)));
    const fp = l.ft.getWorldPosition(_pa), over = a0 - _pb.copy(l.kn.getWorldPosition(_pb)).sub(fp).angleTo(_t6.copy(toeB.getWorldPosition(_t6)).sub(fp)) - DORSI;
    if (over < 0.02 || pass === 3) break;
    heel = Math.min(0.85, heel + over); l.tgt.copy(l.a0).sub(l.t0).applyAxisAngle(rt, -heel).add(l.t0);
   }
   const toeE = B[k + 'ToeBase']; if (toeE && !l.toes && !r.wasAir && r.ank0 && r.ank0[k] != null) { const toeB = toeE, a0 = r.ank0[k], fp = l.ft.getWorldPosition(_pa), an = a0 - _pb.copy(l.kn.getWorldPosition(_pb)).sub(fp).angleTo(_t6.copy(toeB.getWorldPosition(_t6)).sub(fp)); if (an > DORSI + 0.03) turnWorld(l.ft, rt, -(an - DORSI)); else if (an < -0.9) turnWorld(l.ft, rt, -(an + 0.9)); }   // whatever is left (a foot in the air between two stances): the foot gives, not the ankle
  }
}
const DORSI = 0.44;
// ragdolls: the world they fall in and how many may fall at once (graphics tier: bodies that have settled don't count)
const RAG = { W: null, cap: 4, live: new Set() };
export function setRagdolls(W, cap) { RAG.W = W; RAG.cap = cap; for (const r of RAG.live) if (!r.rd) RAG.live.delete(r); }
function ragActive() { let n = 0; for (const r of RAG.live) { if (!r.rd) RAG.live.delete(r); else if (!r.rd.asleep) n++; } return n; }
export function ragdollStats() { let n = 0, s = 0; for (const r of RAG.live) if (r.rd) (r.rd.asleep ? s++ : n++); return { active: n, asleep: s, cap: RAG.cap }; }
export { ragdollLose };
// per frame: pick the base animation from how the player moves, then aim, gun and props
const _q3 = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
const _VP = Array.from({ length: 640 }, () => new THREE.Vector3()), _gq = new THREE.Quaternion(), _gq2 = new THREE.Quaternion(); let _vi = 0;
const V = () => _VP[_vi++ % 640];
// how fast each kind of death goes down: a headshot drops on the spot, a blade slumps slowly, a heavy hit throws
const DIE_SPEED = { head: 1.55, knife: 0.7, heavy: 1.2, body: 1 };
export function poseSoldier(r, { dt = 1 / 60, vx = 0, vz = 0, vy = 0, yaw = 0, crouch = 0, pitch = 0, dead = 0, emote = null, lean = 0, prone = 0, rest = 0, plant = 0, defuse = 0, near = false, aim = 0, air: airIn = null }) {
  r.t += dt; _vi = 0; let secWant = null, secW = 0, strideWant = 1;
  if (!r.cal && r.root) r.cal = bodyCal(r);   // (the first frame: the bones still stand at the bind pose)
  { const yw = r.g.rotation.y, d = r.yawP == null ? 0 : wrapA(yw - r.yawP) / Math.max(dt, 1e-3); r.yawP = yw; r.yawW = (r.yawW || 0) + ((Math.abs(d) < 12 ? d : 0) - (r.yawW || 0)) * Math.min(1, dt * 7); }   // how fast he is turning (radians a second, smoothed)
  r.feetIK = near && !!r.model;
  // kneeling to plant or defuse the bomb (from the snapshot's plant progress / the bomb's defuse progress: no new network data)
  const kneelWant = !dead && !emote && (plant > 0 || defuse > 0) && Math.hypot(vx, vz) < 0.6 ? 1 : 0; r.kneel = (r.kneel || 0) + (kneelWant - (r.kneel || 0)) * Math.min(1, dt * 8);
  // landing: the knees take the weight (a dip that springs back), measured from the fall speed the body had
  // in the air: told by the game where it knows the floor (running down a ramp has a fall's speed but both feet on the ground:
  // it played the jump); otherwise guessed from the vertical speed as before
  const air = airIn != null ? !!airIn : Math.abs(vy) > 2.2; if (r.wasAir && !air && (r.fallV || 0) < -2.5) r.landT = 0.32; r.wasAir = air; r.fallV = air ? vy : 0;
  r.landT = Math.max(0, (r.landT || 0) - dt);
  const lk = r.landT > 0 ? Math.sin((1 - r.landT / 0.32) * Math.PI) : 0, legHit = r.flinch && r.flinch.t > 0 && r.flinch.zone === 'legs' ? Math.sin(Math.min(1, ((r.flinch.d || 0.22) - r.flinch.t) / (r.flinch.d || 0.22)) * Math.PI) : 0;
  r._dt = dt; const sg = r.stag && r.stag.live > 0 ? r.stag : null;
  r.dipY = lk * 0.09 + legHit * 0.07 + (sg ? Math.hypot(sg.ox, sg.oz) * 0.3 + sg.buckle * 0.1 : 0);   // scratch vectors from the pool below: no allocations per soldier per frame
  if (dead) {
    if (!r.dead) { r.dead = true; r.rag = r.rag || { t: 0, force: 1, head: false };
      // the body goes limp (ragdoll.js) from the pose it was in, pushed by the round's real momentum; past the tier's
      // number of bodies falling at once (or with no world yet), the death clip as before
      if (RAG.W && (r.model || (r.bones && !r.noRag)) && ragActive() < RAG.cap) { const g = r.rag;   /* every body with the soldier's bones: the standard agents, the people and the built costumes (it used to be the standard agents alone: everyone else played the death clip) */ if (startRagdoll(r, RAG.W, { dir: g.dir, imp: g.imp || 0, at: g.at || 'Chest', vel: g.vel, lost: r.lost, blast: g.blast })) RAG.live.add(r); }
      if (!r.rd) { for (const a of Object.values(r.act)) a.stop(); const d = r.act.die; d.reset(); d.setLoop(THREE.LoopOnce); d.clampWhenFinished = true; d.timeScale = DIE_SPEED[r.rag.zone] || 1; d.play(); r.base = 'die'; }
    }
  } else {
    if (r.dead) { r.dead = false; r.rag = null; if (r.rd) { stopRagdoll(r); RAG.live.delete(r); for (const a of Object.values(r.act)) a.stop(); } r.act.die.stop(); r.base = ''; base(r, 'idle'); }
    const sp = Math.hypot(vx, vz), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = -(vx * sy) - vz * cy, side = vx * cy - vz * sy;   // speed along where they face, and to their right
    if (r.rootS) r.root.scale.copy(r.rootS); else r.rootS = r.root.scale.clone();   // emotes may squash the whole body: reset first
    if (emote) {
      const a = emote.anim;
      base(r, EMOTE_CLIP[a] || 'idle', a === 'chicken' ? 1.3 : a === 'zombie' ? 0.45 : 1);
    }
    else if (air) base(r, 'jump');
    else if (r.kneel > 0.5) base(r, 'crouchWalk', 0);   // down on a knee over the bomb
    else if (crouch > 0.5) { if (sp > 0.3) { const [ts, k] = gaitOf('crouchWalk', sp); base(r, 'crouchWalk', ts); strideWant = k; } else base(r, 'crouchWalk', 0); }   // still: the squat held
    else if (sp < 0.35) base(r, 'idle');
    else {
      // the walk clips stride at about 1 m/s and the run clips at about 3: a walk is used up to a brisk 2 m/s and the run
      // from there (the walk was stretched to 3.7 m/s, which no walk covers: the feet skated)
      const run = sp > (String(r.base).startsWith('run') ? 1.8 : 2.1), ax = Math.abs(f) >= Math.abs(side) * 0.8;
      const fw = f >= 0 ? (run ? 'run' : 'walk') : (run ? 'runBack' : 'walkBack'), sd = side > 0 ? (run ? 'runRight' : 'walkRight') : (run ? 'runLeft' : 'walkLeft');
      const name = ax ? fw : sd;
      { const [ts, k] = gaitOf(name, sp); base(r, name, ts); strideWant = k; }
      // moving diagonally: the other direction's clip blends in by the angle (walking forward-right is half "walk"
      // and half "walk right", feet in step), instead of snapping to whichever axis is bigger
      const other = ax ? sd : fw, w2 = Math.min(Math.abs(f), Math.abs(side)) / (Math.abs(f) + Math.abs(side) + 1e-6);
      if (w2 > 0.08) secWant = other, secW = w2 * 1.6;
    }
  }
  r.stride = (r.stride || 1) + (strideWant - (r.stride || 1)) * Math.min(1, dt * 8);
  { const sp0 = Math.hypot(vx, vz); r._mv = sp0 > 0.05 ? { x: vx / sp0, z: vz / sp0, sp: sp0 } : null; }
  { // the blended second clip: in step with the main one, faded in and out
    if (r.sec && r.sec !== secWant) { const o = r.act[r.sec]; if (o) o.fadeOut(0.2); r.sec = null; }
    if (secWant) {
      const a2 = r.act[secWant], a1 = r.act[r.base];
      if (a2 && a1) {
        if (r.sec !== secWant) { a2.reset(); a2.setEffectiveWeight(0); a2.play(); r.sec = secWant; }
        a2.stopFading(); a2.timeScale = 0; a2.time = (a1.time / a1.getClip().duration) % 1 * a2.getClip().duration;
        a2.setEffectiveWeight(Math.min(1, a2.getEffectiveWeight() + 0.12) > secW ? secW : Math.min(1, a2.getEffectiveWeight() + 0.12));
      }
    }
  }
  if (!r.rd && r.bones.Hips) { if (!r.hips0) r.hips0 = r.bones.Hips.position.clone(); else r.bones.Hips.position.copy(r.hips0); }   // the hips start each frame where the clip (or the bind pose) has them: the dips below never pile up
  if (r.rd) stepRagdoll(r, dt); else r.mixer.update(dt);   // a ragdoll owns the bones: the clips stand still under it
  r.g.updateMatrixWorld(true);
  const B = r.bones;
  if (r.dead && r.rag && !r.rd) {   // ragdoll-style reaction on top of the fall: limbs whip with the hit, then settle (damped)
    const g = r.rag; g.t += dt;
    const k = Math.exp(-g.t * 3.2) * g.force, w = Math.sin(g.t * 13), w2 = Math.sin(g.t * 9 + 1.3);
    _v.set(1, 0, 0).applyQuaternion(r.g.getWorldQuaternion(_q2.identity()));
    if (B.Head) turnWorld(B.Head, _v, (g.head ? 0.9 : 0.35) * k * w);
    if (B.Spine2) turnWorld(B.Spine2, _v, 0.25 * k * w2);
    _t1.set(0, 0, 1).applyQuaternion(r.g.getWorldQuaternion(_q2.identity()));
    if (B.RightArm) turnWorld(B.RightArm, _t1, 0.7 * k * w2);
    if (B.LeftArm) turnWorld(B.LeftArm, _t1, -0.7 * k * w);
    if (B.RightUpLeg) turnWorld(B.RightUpLeg, _v, 0.3 * k * w2);
    if (B.LeftUpLeg) turnWorld(B.LeftUpLeg, _v, -0.25 * k * w);
    const z = g.zone, e = Math.min(1, g.t * 2.5);
    if (z === 'head') {   // the lights go out: knees buckle forward, the head snaps back with the hit
      if (B.RightLeg) turnWorld(B.RightLeg, _v, 0.9 * e); if (B.LeftLeg) turnWorld(B.LeftLeg, _v, 0.8 * e);
      if (B.Head) turnWorld(B.Head, _v, -0.5 * Math.exp(-g.t * 2) * g.force);
    } else if (z === 'knife') {   // curled round the wound: arms in, chin down
      if (B.RightArm) turnWorld(B.RightArm, _t1, -0.6 * e); if (B.LeftArm) turnWorld(B.LeftArm, _t1, 0.6 * e);
      if (B.Spine1) turnWorld(B.Spine1, _v, 0.35 * e); if (B.Head) turnWorld(B.Head, _v, 0.4 * e);
    } else if (z === 'heavy') {   // thrown: the chest caves back, arms fly up
      if (B.Spine2) turnWorld(B.Spine2, _v, -0.4 * e * g.force); if (B.RightArm) turnWorld(B.RightArm, _t1, 0.8 * e); if (B.LeftArm) turnWorld(B.LeftArm, _t1, -0.8 * e);
    }
    r.g.updateMatrixWorld(true);
  }
  if (!r.dead) {
    // aim: bend the spine and head with the pitch; procedural emotes on top of the idle pose
    _v.set(1, 0, 0).applyQuaternion(r.g.getWorldQuaternion(_q2.identity()));   // the character's right
    const gunCat = (r.tpGun && r.tpGun.userData && r.tpGun.userData.cat) || 'rifle', held = r.tpGun && r.tpGun.children.length > 0, p = Math.max(-1.2, Math.min(1.2, pitch));
    r.proneK = prone;
    if (!emote) {
      const cr = crouch > 0.5 || r.kneel > 0.5; r._cr = crouch; r._lean = lean || 0;
      stanceStep(r, dt, held ? HOLD_OF[gunCat] || 'long' : 'none', gunCat, Math.hypot(vx, vz), cr, air, rest, prone, r.kneel > 0.5);   // how the body stands for what it holds
      legs(r, _v, rest, cr, Math.hypot(vx, vz) > 0.3 || Math.abs(vy) > 2.2);   // knees forward, hips over the feet (the pelvis set to the stance inside)
      _v.set(1, 0, 0).applyQuaternion(r.g.getWorldQuaternion(_q2.identity()));
      trunk(r, pitch, prone);   // the back, the collar bones and the head
    } else if (emote.anim !== 'tpose') {   // an emote: the body stands (or squats) the way it does without one, legs solved and the back and head set, then the emote poses on top (on the raw clip the knees bent backwards, the legs crossed and the body leaned 41 degrees back)
      const a = emote.anim, sq = a === 'tbag' && Math.floor(emote.t * 5) % 2 === 1;
      stanceStep(r, dt, 'none', gunCat, 0, sq, false, 0, 0, false); legs(r, _v, 0, sq, !!EMOTE_CLIP[a]); _v.set(1, 0, 0).applyQuaternion(r.g.getWorldQuaternion(_q2.identity())); trunk(r, 0, 0);
    }
    if (lean && !emote) {   // leaning (Q / E while aimed in): the spine rolls about the facing direction
      _fw.set(0, 0, -1).applyQuaternion(r.g.getWorldQuaternion(_q2.identity()));
      for (const n of ['Spine', 'Spine1', 'Spine2']) if (B[n]) turnWorld(B[n], _fw, lean * 0.165);   // (29 degrees of side bend in the back, the rest from the pelvis: a back bends ~30 to the side)
      if (B.Head) turnWorld(B.Head, _fw, -lean * 0.12);
    }
    if (r.stag && r.stag.live > 0 && !emote) {   // shoved: the trunk tips the way the hips went, the head held level over it
      const sg2 = r.stag, o = Math.hypot(sg2.ox, sg2.oz);
      if (o > 0.004) { const ax = _t4.set(sg2.oz, 0, -sg2.ox).normalize(), a = Math.min(0.26, o * 1.3); if (B.Spine) turnWorld(B.Spine, ax, a * 0.6); if (B.Spine1) turnWorld(B.Spine1, ax, a * 0.4); if (B.Head) turnWorld(B.Head, ax, -a * 0.6); }
    }
    if (r.flinch && r.flinch.t > 0 && !emote) {   // shot: the body jerks away from the hit where it landed, then recovers
      // head: the head snaps back on the neck; chest: the shoulders driven back; stomach: he folds forward over it;
      // legs: the knee gives (the hips dip, see legs()) and he leans over it. Only where a hit event exists (your shots
      // and every hit confirm): a bot's non-lethal hit on another bot has none.
      const f = r.flinch, z = f.zone || 'chest', k = Math.sin(Math.min(1, f.t / (f.d || 0.22)) * Math.PI) * 0.3 * (f.k || 1), ax = _t4.set(f.z, 0, -f.x).normalize(), sp1 = B.Spine2 || B.Spine1;
      if (z === 'head') { if (B.Neck) turnWorld(B.Neck, ax, k * 0.9); if (B.Head) turnWorld(B.Head, ax, k * 1.3); if (sp1) turnWorld(sp1, ax, k * 0.25); }
      else if (z === 'stomach') { if (B.Spine) turnWorld(B.Spine, _v, -k * 0.9); if (B.Spine1) turnWorld(B.Spine1, _v, -k * 0.6); if (B.Head) turnWorld(B.Head, _v, k * 0.3); }
      else if (z === 'legs') { if (B.Spine) turnWorld(B.Spine, _v, -k * 0.5); if (B.Spine1) turnWorld(B.Spine1, ax, k * 0.25); }
      else { if (B.Spine1) turnWorld(B.Spine1, ax, k * 0.5); if (sp1 && sp1 !== B.Spine1) turnWorld(sp1, ax, k * 0.6); else if (B.Spine) turnWorld(B.Spine, ax, k * 0.4); if (B.Head) turnWorld(B.Head, ax, k * 0.4 * (f.k || 1)); }
      f.t -= dt;
    }
    if (!emote) limitJoints(r);
    if (emote) { emotePose(r, emote, dt); limitJoints(r); }   // (whatever an emote asks of the back and the neck, they stay inside a person's range)
  }
  // the gun: shouldered for rifles, held out in both hands for pistols, pointing where the player aims. The animation
  // drives legs, hips and spine; the arms are then solved onto the gun (right hand on the grip, left on the foregrip),
  // so every soldier really holds their weapon whatever the clip underneath is doing.
  const hand = B.RightHand, tg = r.tpGun, gm = tg.children[0];
  if (hand && gm) {
    tg.visible = !emote && !r.dead;
    const cat = (tg.userData || {}).cat || 'rifle', armed = !emote && !r.dead && B.RightArm && B.LeftArm;
    // ready stance: between shots the muzzle rests a little low (rifles at low ready, pistols at a compressed ready),
    // snapping level the moment they fire (r.flashT is set on every shot) and easing back down after a second
    r.aimK = (r.flashT || 0) > 0 ? 1 : Math.max(0, (r.aimK || 0) - dt * 0.8);
    const low = (cat === 'pistol' ? 0.2 : cat === 'sniper' ? 0.1 : 0.16) * (1 - r.aimK) * (1 - prone);
    const ap = Math.max(-1.2, Math.min(1.2, pitch)) - low + prone * Math.PI / 2 * 0.94;   // prone: the body lies forward, the gun still points ahead
    if (armed && rest && !['pistol', 'zeus', 'knife', 'grenade', 'c4'].includes(cat)) {
      // at rest (menus, showcases): the relaxed two-handed low ready. The rifle lies across the body at the belt, muzzle
      // to the left and a little down; right hand on the grip by the right hip, left hand under the handguard, elbows
      // bent and tucked down by the sides.
      const q = r.g.getWorldQuaternion(_q2.identity()), rt = V().set(1, 0, 0).applyQuaternion(q), fw = V().set(0, 0, -1).applyQuaternion(q), up = V().set(0, 1, 0);
      const hips = B.Hips.getWorldPosition(V());
      const grip = V().copy(hips).addScaledVector(rt, 0.15).addScaledVector(fw, 0.21).addScaledVector(up, 0.12);   // pistol grip at the right belt, a fist in front of the vest
      const dir = V().addScaledVector(rt, -0.8).addScaledVector(fw, 0.5).addScaledVector(up, 0.2).normalize();   // across the belly, muzzle up towards the left shoulder
      // the rifle is placed first, then each palm is closed onto it: right palm round the pistol grip (fingers forward
      // under the trigger guard, palm against the grip's right side), left palm up under the handguard, fingers over the far side
      const zA = _t4.copy(dir).negate(), yA = _v.set(0, 1, 0).addScaledVector(zA, -zA.y).normalize(), xA = _t2.crossVectors(yA, zA);
      _m.makeBasis(xA, yA, zA); _q.setFromRotationMatrix(_m);
      r.g.getWorldQuaternion(_q2).invert(); tg.quaternion.copy(_q2.multiply(_q));
      tg.position.copy(grip); r.g.worldToLocal(tg.position);
      if (gm.userData.grip) gm.position.copy(gm.userData.grip).multiply(gm.scale).negate();
      tg.updateMatrixWorld(true);
      const X = V().copy(xA), Y = V().copy(yA);
      r.wrapR = { p: V().copy(grip), d: V().copy(Y).multiplyScalar(-0.988).addScaledVector(dir, -0.156).normalize(), rad: 0.022 };   // the pistol grip: down and raked back
      reachPalm(r, 'Right', V().copy(grip).addScaledVector(X, 0.03).addScaledVector(Y, -0.012), V().copy(dir).addScaledVector(Y, 0.16).addScaledVector(X, -0.25), V().copy(X).negate(),
        B.RightArm.getWorldPosition(V()).addScaledVector(up, -0.6).addScaledVector(rt, 0.4).addScaledVector(fw, -0.3), 0.5);   // elbow down and back by the ribs (kept out of them)
      const fore = (gm.userData.fore ? gm.localToWorld(V().copy(gm.userData.fore)) : V().copy(grip).addScaledVector(dir, 0.3)).addScaledVector(Y, -0.035).addScaledVector(X, -0.01);   // palm against the underside of the handguard
      r.wrapL = { p: V().copy(fore).addScaledVector(Y, 0.053), d: V().copy(dir), rad: 0.024 };   // the handguard, palm under it
      reachPalm(r, 'Left', fore, V().copy(X).addScaledVector(dir, 0.35).addScaledVector(Y, 0.2), Y,
        B.LeftArm.getWorldPosition(V()).addScaledVector(up, -0.7).addScaledVector(rt, -0.35).addScaledVector(fw, -0.05));   // elbow down at the side, bent ~90 degrees
      r.restGrip = true; r.graspGun = gm;
    } else if (armed && cat !== 'knife' && cat !== 'grenade' && cat !== 'c4') holdGun(r, cat, tg, gm, dt, pitch, aim, crouch, prone);
    else if (armed && r.human !== undefined && B.RightForeArm && B.LeftForeArm) heldPose(r, cat, ap, dt, tg, gm);   // knife, grenade, bomb: up in the hand, readable
    else {   // (the simple rigs) carried in the right hand as animated
      hand.getWorldPosition(_v); r.g.worldToLocal(_v);
      tg.position.copy(_v); tg.rotation.set(ap, 0, 0, 'YXZ');
      if (gm.userData.grip) gm.position.copy(gm.userData.grip).multiply(gm.scale).negate();
    }
    if (armed && (r.kneel || 0) > 0.5 && !r.dead) kneelHands(r, cat, tg, gm, r.plantK || 0, r.defuseK || 0);   // planting / defusing: both hands down on the bomb
    reloadMag(r, cat);
  } else if (!emote && !r.dead && r.soldier && B.Hips) armsFree(r, dt, crouch);   // nothing in the hands
  const swap = !r.dead && !emote ? swapArms(r, dt, tg, gm) : 0;   // a change of weapon: the arms carry over from where they were
  if (r.human && !r.dead && !emote && gm) {   // the hands close round what they hold, like a person's grip
    // a real gun model (its grip measured: models/manifest.json hands): each finger is folded onto the gun's own surface (grasp.js); the firing hand first, so the other can lie over its fingers on a pistol. The built stand-in guns keep the fold round a bar below
    const gg = r.restGrip && !swap && r.graspGun === gm && gm.userData.hand ? gm : null, fireK = Math.max(0, Math.min(1, ((r.aimK || 0) - 0.75) / 0.2)), Hd = gg ? gm.userData.hand : null;
    const trK = r._gun === gm ? Math.max(fireK, clamp(((r.hA || 0) - 0.35) / 0.45, 0, 1)) : 0;   // the trigger finger: on the trigger while the gun is up in the aim or firing, along the frame otherwise (low ready, running, reloading: holdGun's r.hA)
    const gR = !!(gg && r.wrapR) && graspHand(r, 'Right', gm, { trigger: trK, wrist: !!(Hd && Hd.wrist), trig: Hd ? gm.localToWorld(V().set(0.004 / gm.scale.x, Hd.trig[0], Hd.trig[1])) : null });
    const gL = !!(gg && r.wrapL) && graspHand(r, 'Left', gm, { obs: r.wrapL.onHand && gR ? r.grasp.Right.bars : null, together: !!r.wrapL.bar, hinge: r.wrapL.bar ? HT.lhinge : 0 });
    if (gL) { /* closed on the gun */ } else if (r.restGrip && r.wrapL && !swap) wrapHand(r, 'Left', r.wrapL); else if ((tg.userData || {}).cat !== 'knife') curlHand(r, 'Left', 0.55);
    if (gR) { /* closed on the gun */ } else if (r.restGrip && r.wrapR && !swap) wrapHand(r, 'Right', r.wrapR); else if (r.restGrip) curlHand(r, 'Right', 0.95);
    if (!gR && r._gd && r._gun === gm && !swap && r.wrapR) triggerFinger(r, trK);   // (the built stand-in guns: the same rule)
  }
  r.restGrip = false; r.wrapL = r.wrapR = null; r.graspGun = null;
  if (r.reloadT > 0) { r.reloadT -= dt; if (r.reloadT <= 0 && r.holdKeep) r.holdKeepT = HOLD_KEEP_T; }
  else if (r.holdKeep) { if (r.holdKeep.slGun && r.slGun !== r.holdKeep.slGun) r.holdKeep = null; else { Object.assign(r, r.holdKeep); r.holdKeepT -= dt; if (!(r.holdKeepT > 0)) r.holdKeep = null; } }   // (held while the gun comes back up into the aim: found again on the way up, it settled elsewhere)
  if (!r.dead && !emote && B.Head) limitJoints(r, NECK_ROM);   // the neck and head inside a person's range, whatever the holds asked of them
  if (r.wound && !emote) { woundPose(r, dt, ik2, turnWorld, rotateWorld); if (r.wound.fd > 0 && !r.rd) ragdollTrack(r, dt); }   // hit: a hand to the wound, a body that gives at the knees (hurt.js); while it folds, where its joints are is noted, so the limp body starts with their speed
  // head props follow the head bone
  if (B.Spine2 && r.chest.visible) {   // the vest rides the upper spine
    B.Spine2.getWorldPosition(_v); r.g.worldToLocal(_v); r.chest.position.copy(_v);
    B.Spine2.getWorldQuaternion(_q).multiply(r.chestCorr); r.g.getWorldQuaternion(_q2).invert(); r.chest.quaternion.copy(_q2.multiply(_q));
  }
  if (B.Head && r.head.children.length) {
    B.Head.getWorldQuaternion(_q).multiply(r.headCorr); r.g.getWorldQuaternion(_q2).invert(); r.head.quaternion.copy(_q2.multiply(_q));
    B.Head.getWorldPosition(_v); r.g.worldToLocal(_v); r.head.position.copy(_v).add(_t1.set(0, -0.12, 0).applyQuaternion(r.head.quaternion));   // 12 cm down the HEAD's own axis (it was straight down, so a hat slid off a head that tilted or lay flat)
  }
}
// ---- a gun in both hands (third person) ---------------------------------------------------------------------------
// The gun is placed on the body, then the body closes on it, the way a shooter mounts a rifle:
//   long guns (rifle, SMG, shotgun, sniper, machine gun): the butt plate goes into the firing shoulder's pocket (a place
//   on the chest, in front of the joint and inboard of the arm: bodyCal) and stays there aimed or not. AIMED, the bore
//   lies on the aim and the head comes to the gun: the neck and upper back roll towards the stock, the neck reaches
//   forward and down, the collar bone lifts and the butt rides a little high and inboard in the pocket, until the line
//   through the gun's own sights passes through the right eye (solved each frame from the gun's sockets: butt, sight,
//   grip_R, support_L). READY (not firing: idle, walking, crouched), the butt stays in the pocket and the muzzle drops
//   ~28 degrees forward and down; RUNNING it drops further and across the body, the butt low on the chest.
//   pistols: AIMED, both arms out with the elbows unlocked and the sights on the eye line; READY, drawn back to the
//   chest with the muzzle down; RUNNING, lower still.
// The firing hand closes on the grip and the other under the handguard (slid back until that elbow keeps a bend), each
// wrist straight on its forearm, the elbows hanging down and a little out. The three holds blend over ~0.2 s.
const EYE = new THREE.Vector3(0.032, 0.115, -0.105);   // the right eye from the head bone, in the head's own axes (measured on the built body and a person: 11.5 cm up; 9 to 13 cm forward, which lies along the sight line and so does not matter)
const _Fe = new THREE.Quaternion(), _Fc = new THREE.Quaternion(), _hq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const eyeAt = (r, o) => o.copy(EYE).applyQuaternion(frameOf(r, r.bones.Head, _Fe)).add(r.bones.Head.getWorldPosition(_t6));
const ease = (x) => x * x * (3 - 2 * x), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const LKB = (gm) => (gm.userData.hand ? HT.lkG : HT.lkB);   // how far across the handguard the fingers' first joints go (in half widths): with the gun's surface known (grasp.js), past the far edge, so the fingers can stand up its far side
function holdGun(r, cat, tg, gm, dt, pitch, aim, crouch, prone) {
  const B = r.bones, S = gm.userData.sock || {}, s = gm.scale.x, R0 = S.R ? S.R.position : (gm.userData.grip || V().set(0, 0, 0)), stock = !!S.B && (S.B.position.z - R0.z) * s > 0.12;
  const pistol = cat === 'pistol' || cat === 'zeus' || (!(S.L && S.L.visible !== false) && !(S.B && (S.B.position.z - R0.z) * s > 0.2)), heavy = cat === 'sniper' || cat === 'heavy', gq = _gq.copy(r.g.getWorldQuaternion(_q2.identity())), up = V().set(0, 1, 0);
  const fwv = V().set(0, 0, -1).applyQuaternion(gq); fwv.y = 0; fwv.normalize(); const rtv = V().crossVectors(fwv, up);   // level forward and right (lying prone the body's own forward points into the ground)
  const aimWant = !(r.reloadT > 0) && (aim > 0 || (r.aimK || 0) > 0.01 || prone > 0.5) ? 1 : 0, runWant = !aimWant && /^run/.test(r.base) && !(crouch > 0.5) ? 1 : 0;
  const kS = 1 - Math.exp(-dt / 0.075); r.hA = (r.hA ?? aimWant) + (aimWant - (r.hA ?? aimWant)) * kS; r.hR = (r.hR ?? runWant) + (runWant - (r.hR ?? runWant)) * kS;
  const RK = tpRecoilStep(r, dt), RS = r.reloadT > 0 ? (r.reloadS || RS0) : null, rOut = RS ? Math.sin(Math.min(1, (1 - r.reloadT / (r.reloadD || 1.6)) * 1.25) * Math.PI) : 0;   // the shot's kick (vmanim.js tpKick) and how far into a reload the hands are
  const top = B.Spine2 || B.Spine1;
  if (RK && RK.sh && top) turnWorld(top, up, -RK.sh);   // the butt drives the firing shoulder back; the gun (placed from the shoulder pocket below) goes with it
  const hA = ease(clamp(r.hA, 0, 1)), hR = ease(clamp(r.hR, 0, 1)) * (1 - hA), pa = clamp(pitch, -1.2, 1.2) + (RK ? RK.rise : 0);
  const dirOf = (a, side, o) => o.copy(fwv).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).addScaledVector(rtv, side).normalize();
  const dirA = dirOf(pa, 0, V()), dirRd = dirOf(Math.min(pa, 0.4) - (pistol ? 0.8 : heavy ? 0.5 : 0.44), pistol ? 0 : -0.3, V()), dirRn = pistol ? dirOf(-0.95, -0.05, V()) : V().copy(fwv).multiplyScalar(0.66).addScaledVector(rtv, -0.36).addScaledVector(up, -0.66).normalize();   // running with a long gun: the butt slips down under the arm, the muzzle down across the support foot
  const dir = V().copy(dirRd).lerp(dirA, hA).lerp(dirRn, hR).normalize();
  if (RS) dir.addScaledVector(up, -Math.sin(RS.dip * rOut)).normalize();   // a reload: the muzzle drops (a pistol or revolver comes up) while the hand works
  const zA = V().copy(dir).negate(), yA = V().copy(up).addScaledVector(zA, -zA.y).normalize(), xA = V().crossVectors(yA, zA);
  if (RS) { yA.addScaledVector(xA, RS.cant * rOut).normalize(); xA.crossVectors(yA, zA); }   // and the gun rolls its magazine well in toward the hand
  _m.makeBasis(xA, yA, zA); _q.setFromRotationMatrix(_m); const gunQ = _gq2.copy(_q);
  const off = (P, o) => o.copy(P).sub(R0).multiplyScalar(s).applyQuaternion(gunQ);   // a socket's offset from grip_R in the world, at this orientation
  const Ek = S.E && S.E.visible !== false ? S.E.position : V().copy(R0).setY((S.B && !pistol ? S.B.position.y + 0.04 / s : R0.y) + 0.09 / s), grip = V();   // (a gun with no sight measured: a sight line 13 cm above the butt plate's middle, 9 cm above a pistol's grip)
  frameOf(r, top, _Fc); const cR = V().set(1, 0, 0).applyQuaternion(_Fc), cU = V().set(0, 1, 0).applyQuaternion(_Fc), cF = V().set(0, 0, -1).applyQuaternion(_Fc);
  const eye = V(), sgt = V(), miss = V();
  if (pistol) {
    eyeAt(r, eye); off(Ek, sgt);
    const shR = B.RightArm.getWorldPosition(V()), reach = 0.965 * (shR.distanceTo(B.RightForeArm.getWorldPosition(_t1)) + B.RightForeArm.getWorldPosition(_t1).distanceTo(B.RightHand.getWorldPosition(_t2))) + (gm.userData.hand ? 0.025 : 0.07);   // (the palm's middle is 7 cm past the wrist)
    const gA = V().copy(eye).addScaledVector(dirA, 0.66).sub(sgt);   // the sights on the eye line, as far out as the arms go
    for (let k = 0; k < 30 && gA.distanceTo(shR) > reach; k++) gA.addScaledVector(dirA, -0.01);   // with the elbows unlocked (bent ~30 degrees)
    const chest = top.getWorldPosition(V()), gR = V().copy(chest).addScaledVector(fwv, 0.31).addScaledVector(up, -0.25).addScaledVector(rtv, 0.03);   // low ready: both arms out and down, the gun in front of the belt, along the forearms
    const gRn = V().copy(chest).addScaledVector(fwv, 0.27).addScaledVector(up, -0.2).addScaledVector(rtv, 0.06);
    grip.copy(gR).lerp(gA, hA).lerp(gRn, hR);
    if (RK) grip.addScaledVector(dirA, -RK.back);   // a pistol's kick comes back through the wrists and elbows
  } else {
    const Bk = stock ? V().copy(S.B.position) : V().copy(R0).setZ(R0.z + 0.27 / s), cal = r.cal || (r.cal = bodyCal(r)); if (stock) Bk.y -= clamp((Ek.y - Bk.y) * s - 0.1, 0, HT.toe) / s;   // sights high over the stock (a straight-line stock, an optic): the toe of the plate goes in the pocket and its heel stands above the shoulder, as shooters mount such a gun   // no stock (a machine pistol, a sawn-off): held as if it had one, the grip a forearm in front of the shoulder
    const N = B.Neck, H = B.Head, S1 = B.Spine1, CL = B.RightShoulder, Q0 = _hq;
    if (N) Q0[0].copy(N.quaternion); Q0[1].copy(H.quaternion); Q0[2].copy(top.quaternion); if (S1 && S1 !== top) Q0[3].copy(S1.quaternion); if (CL) Q0[4].copy(CL.quaternion);
    let lift = 0.012, inb = 0.012, rollN = 0, rollS = 0, flexN = 0, clav = 0;
    const butt = V(), shR = V(), pocket = V(), uA = V().copy(up).addScaledVector(dir, -dir.dot(up)).normalize(), rA = V().crossVectors(dir, uA);
    for (let it = 0; it < 5; it++) {
      if (it && it < 4) {   // the head to the gun: back to where the stance had these bones, then the turns found so far
        if (N) N.quaternion.copy(Q0[0]); H.quaternion.copy(Q0[1]); top.quaternion.copy(Q0[2]); if (S1 && S1 !== top) S1.quaternion.copy(Q0[3]); if (CL) CL.quaternion.copy(Q0[4]);
        (S1 && S1 !== top ? S1 : top).updateMatrixWorld(true);
        if (S1 && S1 !== top) turnWorld(S1, fwv, rollS * 0.45); turnWorld(top, fwv, rollS * 0.55);
        if (CL && clav) turnWorld(CL, cF, -clav);
        if (N) { turnWorld(N, fwv, rollN); turnWorld(N, rtv, -flexN); } turnWorld(H, fwv, -0.35 * rollN); turnWorld(H, rtv, 0.5 * flexN);
        frameOf(r, top, _Fc); cR.set(1, 0, 0).applyQuaternion(_Fc); cU.set(0, 1, 0).applyQuaternion(_Fc); cF.set(0, 0, -1).applyQuaternion(_Fc);
      }
      B.RightArm.getWorldPosition(shR); top.getWorldPosition(pocket); if (cal.j) { _t1.copy(shR).sub(pocket); pocket.addScaledVector(cU, HT.ride * (_t1.dot(cU) - cal.j.y)).addScaledVector(cF, HT.ride * (_t1.dot(cF) - cal.j.z)); }   // the pocket is flesh under the collar bone: it rides up and forward with the shrugged shoulder, 40% of the joint's own travel (it lies that far along the collar bone)
      pocket.addScaledVector(cR, cal.p.x).addScaledVector(cU, cal.p.y).addScaledVector(cF, -cal.p.z);
      { const by = -0.012 * (1 - hA) + lift * hA - 0.065 * hR, bx = -inb * hA - 0.016 * (1 - hA) + 0.06 * hR; butt.copy(pocket).addScaledVector(cU, by).addScaledVector(cR, bx).addScaledVector(cF, cal.gx * bx + cal.gy * by); }   // on the chest's own surface there
      grip.copy(butt).sub(off(Bk, _t1));
      if (hA < 0.02) break;
      eyeAt(r, eye); sgt.copy(grip).add(off(Ek, _t1)); miss.copy(sgt).addScaledVector(dir, eye.sub(sgt).dot(dir)).sub(eyeAt(r, eye));   // how far the eye is off the line through the sights
      let mU = miss.dot(uA), mR = miss.dot(rA); r.sightMiss = Math.hypot(mU, mR);
      if (it === 4) break;
      { const g = it === 3 ? 1 : 0.35, l1 = clamp(lift - (it === 3 ? 1 : 0.18) * mU, HT.liftLo, HT.liftHi), i1 = clamp(inb + g * mR, 0, HT.inbHi); mU += l1 - lift; mR -= i1 - inb; lift = l1; inb = i1; }   // the gun gives: the butt inboard and a little high in the pocket (all it can on the last pass)
      if (it === 3) continue;
      rollS = clamp(rollS + mR * 0.9 * hA, -0.04, HT.rollS); rollN = clamp(rollN + mR * 4 * hA, -0.12, HT.rollN);   // the head goes to the stock
      flexN = clamp(flexN - mU * 9 * hA, -0.1, HT.flexN); clav = clamp(clav - mU * 3.5 * hA, 0, HT.clav);        // forward and down onto it, the shoulder shrugging up
    }
    if (hA < 0.02) r.sightMiss = 0; r.hd = { lift, inb, rollN, rollS, flexN, clav };
    { const la = shR.distanceTo(B.RightForeArm.getWorldPosition(_t1)) + B.RightForeArm.getWorldPosition(_t1).distanceTo(B.RightHand.getWorldPosition(_t2)), w = _t1.copy(grip).addScaledVector(dir, -0.07).addScaledVector(uA, -0.04), shL = B.LeftArm.getWorldPosition(_t2), w2 = _t3.copy(grip).addScaledVector(dir, 0.01).addScaledVector(rA, -0.03); let bed = 0;
      for (; bed < 0.1 && (w.distanceTo(shR) > 0.92 * la || (bed < 0.1 && w2.distanceTo(shL) > 0.95 * la)); bed += 0.005) { w.addScaledVector(dir, -0.005); w2.addScaledVector(dir, -0.005); grip.addScaledVector(dir, -0.005); }
      r.bedIn = bed; }   // a stock longer than the arms allow (the built guns' 40 cm against the models' 30 to 35): the butt beds deeper, up to 10 cm, so the firing elbow keeps its bend and the other hand reaches the gun in front of the trigger guard
    if (RK && !stock) grip.addScaledVector(dirA, -RK.back);   // nothing on the shoulder: the arms take it
    r.pocketErr = stock ? _t1.copy(grip).add(off(Bk, _t2)).sub(pocket).length() : 0;   // how far the butt plate sits from the pocket (tests read it)
  }
  tg.quaternion.copy(_q.copy(gq).invert().multiply(gunQ));
  tg.position.copy(grip); r.g.worldToLocal(tg.position);
  gm.position.copy(R0).multiplyScalar(s).negate();
  tg.updateMatrixWorld(true);
  const shR = B.RightArm.getWorldPosition(V()), shL = B.LeftArm.getWorldPosition(V()), flare = pistol ? 0.4 : heavy ? 0.45 : HT.flare;
  (r._gd || (r._gd = new THREE.Vector3())).copy(dir); (r._gu || (r._gu = new THREE.Vector3())).copy(yA); r._gun = gm;
  r.wrapR = { p: V().copy(grip), d: V().copy(yA).multiplyScalar(-0.988).addScaledVector(dir, -0.156).normalize(), rad: pistol ? 0.019 : 0.022 };
  // the firing hand: the palm lies on the grip's right side with its heel behind the back strap, the knuckles stand in a row down the front strap (along the grip's own rake), so the hand's line runs forward along the bore; the wrist cocks to get there, as it does on a real rifle
  const Hd = gm.userData.hand, hlR = B.RightHandMiddle1 ? B.RightHand.getWorldPosition(_t2).distanceTo(B.RightHandMiddle1.getWorldPosition(_t4)) : 0.1; r.graspGun = gm;
  if (r.snapGun !== gm) { r.snapGun = gm; r.snapR = r.snapL = 0; r.lkT = undefined; r.lkLock = false; }
  if (Hd) {   // the real model's own grip (models/manifest.json hands, measured by tools/guns/holds.mjs): the middle finger's knuckle goes on the grip's right side directly under the trigger guard, so the middle, ring and little fingers wrap the grip below the guard and the index lies along the frame beside it; the hand's line runs forward, tipped down by a third of the grip's rake (the wrist of a stock is taken from above and behind, a pistol grip from straight behind) and 17 degrees outward, the palm turned to face forward as well as in: the heel and the web of the hand come round behind the grip and the thumb can cross to its far side (a palm laid flat on the grip's side left the thumb nowhere to go)
    const pg = Hd.wrist ? 0 : 1, mk = gm.localToWorld(V().set(0, Hd.mk[0] + pg * (Hd.n[0] * HT.rbk + Hd.a[0] * HT.rdn) / gm.scale.x, Hd.mk[1] + pg * (Hd.n[1] * HT.rbk + Hd.a[1] * HT.rdn) / gm.scale.x)), ph = HT.rphi * Math.acos(clamp(Hd.n[1], -1, 1)) * (Hd.n[0] >= 0 ? 1 : -1) + (pg ? HT.rph0 : 0.06);   // a pistol grip: the knuckles stand a little behind its front edge and lower, so the fingers cross its front (from where the measure puts the middle finger they wrapped the air or the magazine 2 to 3 cm ahead of it) and the wrist sits behind the grip's middle, not over its top (the grip's lower back stood out behind the forearm); the wrist of a stock keeps the old place
    if (pg) mk.addScaledVector(dir, Hd.fw !== undefined ? Hd.fw : (TRIG_FW[gm.userData.wid] !== undefined ? TRIG_FW[gm.userData.wid] : HT.rfw));   // the hand slid forward on the grip along the bore so the trigger finger can curl onto the trigger (TRIG_FW, per gun: as far as the middle and ring fingers still cross the grip's front)
    r.lastMiss = reachPalm(r, 'Right', mk.addScaledVector(xA, HT.rpx + (r.snapR || 0)), V().copy(dir).multiplyScalar(Math.cos(ph)).addScaledVector(yA, -Math.sin(ph)).addScaledVector(xA, Hd.wrist ? -0.05 : HT.rtx), V().copy(xA).negate().addScaledVector(dir, Hd.wrist ? 0 : pistol && !RNZ_KEEP.has(gm.userData.wid) ? HT.rnzP : HT.rnz).addScaledVector(yA, Hd.wrist ? -0.35 : 0),
      V().copy(shR).addScaledVector(up, -1).addScaledVector(xA, flare).addScaledVector(dir, -0.25), pistol ? 0.3 : HT.rst, 0, 0.45 * hlR);
    if (B.RightHandMiddle1) { const d = gunGap(gm, B.RightHandMiddle1.getWorldPosition(_t1)); r.snapR = clamp((r.snapR || 0) - (d - HT.kgap) * 0.5, -0.025, 0.03); }   // the palm against the grip's side: the knuckle's bone a palm's thickness off the surface (found over the next frames)
  } else
  r.lastMiss = reachPalm(r, 'Right', V().copy(grip).addScaledVector(xA, pistol ? 0.03 : HT.rx).addScaledVector(yA, pistol ? -0.012 : HT.ry).addScaledVector(dir, pistol ? 0 : HT.rz), V().copy(dir).addScaledVector(yA, pistol ? 0.12 : HT.rfy).addScaledVector(xA, pistol ? -0.22 : HT.rfx), V().copy(xA).negate(),
    V().copy(shR).addScaledVector(up, -1).addScaledVector(xA, flare).addScaledVector(dir, -0.25), pistol ? 0.3 : HT.rst);   // elbow down and a little out
  { const ms = r.lastMiss; if (ms && ms.lengthSq() > 1e-4) { grip.add(ms); if (r.wrapR) r.wrapR.p.add(ms); tg.position.copy(grip); r.g.worldToLocal(tg.position); tg.updateMatrixWorld(true); r.holdErr.Right = 0; } }   // the arm came up short: the gun goes to the hand (never a gap)
  r.restGrip = true;
  const hasFore = !pistol && S.L && S.L.visible !== false;
  let fore, fW, nW, lw = null; const hlL = B.LeftHandMiddle1 ? B.LeftHand.getWorldPosition(_t2).distanceTo(B.LeftHandMiddle1.getWorldPosition(_t4)) : 0.1;
  let vert = hasFore && Hd && Hd.vert && Hd.vfore ? 1 : 0, onHand = false;
  if (vert) { const la = shL.distanceTo(B.LeftForeArm.getWorldPosition(_t1)) + B.LeftForeArm.getWorldPosition(_t1).distanceTo(B.LeftHand.getWorldPosition(_t2)); if (Hd.fore && gm.localToWorld(_t3.set(0, Hd.vfore[0], Hd.vfore[1])).addScaledVector(dir, -0.95 * hlL).addScaledVector(xA, -0.01).distanceTo(shL) > 1.15 * la) vert = 0; r.vertGap = _t3.distanceTo(shL) / la; r.vertLa = la; } if (!vert) r.vertLa = 0;   // (out of this arm's reach even straight: the hand takes the gun's underside behind it instead; a grip far out (the M4's, the SCAR's) is still held: the support side blades forward, below)
  if (!hasFore && Hd) { const ag = V().copy(yA).multiplyScalar(Hd.a[0]).addScaledVector(dir, -Hd.a[1]); onHand = true;   // a pistol (or a gun with nothing in front of the grip): the other hand wraps the firing hand: its knuckles in front of the grip's left edge a finger lower, its palm on the grip's left side and the firing hand's fingertips
    fore = gm.localToWorld(V().set(0, Hd.mk[0], Hd.mk[1])).addScaledVector(ag, 0.03).addScaledVector(dir, 0.024).addScaledVector(xA, -(0.03 + (r.snapL || 0))); fW = V().copy(dir).addScaledVector(yA, -0.25).addScaledVector(xA, HT.ptx); nW = V().copy(xA).addScaledVector(dir, 0.3); }
  else if (!hasFore) { fore = V().copy(grip).addScaledVector(xA, -0.045).addScaledVector(yA, -0.03).addScaledVector(dir, 0.01); fW = V().copy(dir).addScaledVector(yA, -0.15); nW = V().copy(xA); }
  else if (vert) {   // a vertical grip under the muzzle (MP9, MP7, AUG): held like the firing grip, from the other side
    fore = gm.localToWorld(V().set(0, Hd.vfore[0], Hd.vfore[1])).addScaledVector(xA, -(HT.rpx + (r.snapL || 0))).addScaledVector(yA, -HT.vdrop); fW = V().copy(dir).addScaledVector(yA, -0.1).addScaledVector(xA, -HT.rtx); nW = V().copy(xA).addScaledVector(dir, HT.rnz);
    lw = { p: gm.localToWorld(V().set(0, Hd.vfore[0], Hd.vfore[1])), d: V().copy(yA).negate(), rad: 0.02 }; r.slideAll = r.shortL = 0; r.slideL = Math.max(0, (r.vertGap || 0) - 0.84) * (r.vertLa || 0.55) * HT.vblade; }   // (a grip at the end of the reach: the support shoulder turns forward until the elbow keeps a little bend)
  else {
    // the other hand takes the handguard as a hand takes a bar: the palm against its underside, a little to the near side, the fingers
    // going under and up the far side, the thumb up the near side. The hand's line may swing in the palm's plane to lie along the
    // forearm (reachPalm), so the wrist bends back but not sideways. (At a run the hand lies over the top instead.)
    // The forearm comes up to the handguard from below, behind and the near side, and the hand carries on along it: the palm turns round the handguard
    // (r.lphi, found from where the forearm ended last frame) until the forearm lies nearly in the palm's own plane, so the wrist is not bent back; that puts
    // the palm under the handguard and a little to the far side, the handguard running across it at a slant, the fingers up the far side and the thumb up the
    // near one. (The palm was held at a fixed angle on the near side with the fingers square across: a wrist bent 45 degrees back and 45 sideways.)
    const ud = gm.userData, hw = clamp((ud.foreR || 0.024) * s, 0.017, 0.032), cx = V().copy(gm.localToWorld(V().copy(S.L.position))).addScaledVector(yA, hw), ph = r.lphi ?? HT.lphi, e = V().copy(yA).multiplyScalar(-Math.cos(ph)).addScaledVector(xA, -Math.sin(ph)), t = V().copy(xA).multiplyScalar(Math.cos(ph)).addScaledVector(yA, -Math.sin(ph));
    fW = V().copy(t).multiplyScalar(Math.cos(HT.lsig)).addScaledVector(dir, Math.sin(HT.lsig)); nW = V().copy(e).negate();
    fore = V().copy(cx).addScaledVector(e, hw + HT.lgap).addScaledVector(t, HT.lk * hw);   // where the middle finger's knuckle goes: against the handguard on the palm's side of it, a little towards the fingers
    if (hR > 0.001) { const eR = V().copy(yA).multiplyScalar(0.55).addScaledVector(xA, -0.83), fR = V().copy(dir).multiplyScalar(0.5).addScaledVector(xA, 0.6).addScaledVector(yA, -0.6); e.lerp(eR, hR).normalize(); fW.lerp(fR, hR).normalize(); nW.copy(e).negate(); fore.lerp(_t1.copy(cx).addScaledVector(eR, hw + 0.012), hR); }   // carried low at a run, the palm lies on the handguard from above and outside
    // out of reach with a bent elbow: the hand slides back along the handguard, as far as the handguard goes (ud.foreBack: clear of the magazine); only an arm too short even for that goes on to the magazine well
    const reach = (HT.lreach - 0.03 * hR) * (shL.distanceTo(B.LeftForeArm.getWorldPosition(_t1)) + B.LeftForeArm.getWorldPosition(_t1).distanceTo(B.LeftHand.getWorldPosition(_t2))), ahead = _t1.copy(fore).sub(grip).dot(dir), hl = hlL, wo = _t3.copy(dir).multiplyScalar(-0.8 * hl).addScaledVector(t, -0.55 * hl).addScaledVector(e, 0.02).lerp(_t4.copy(fW).multiplyScalar(-0.085), hR);   // (the wrist lies a hand's length from the knuckle: behind it, to the near side and below)
    const lim1 = Math.max(0, ahead - Math.max(0.15, (ud.foreBack || 0.2) * s)), lim2 = Math.max(0, ahead - 0.06); let sl = 0;
    for (const st = 0.01; sl < lim2 && _t1.copy(fore).add(wo).distanceTo(shL) > reach; ) { const d = Math.min(st, (sl < lim1 ? lim1 : lim2) - sl); fore.addScaledVector(dir, -d); cx.addScaledVector(dir, -d); sl += d; if (d < 1e-5) break; }
    const slHard = sl;   // (what the arm's length forced: stanceStep turns the body by that much only)
    // and further back along the handguard, as far as the handguard goes, until the elbow has the bend of a held gun (HT.lsoft of the arm's length): the elbow comes
    // down under the gun and the forearm up to it steeply enough for the knuckles to lie along it (a near-straight arm met it at 36 degrees: only the first finger reached)
    for (const st = 0.01, soft = reach * HT.lsoft / (HT.lreach - 0.03 * hR), k = 1 - hR; k > 0.5 && sl < lim1 && _t1.copy(fore).add(wo).distanceTo(shL) > soft; ) { const d = Math.min(st, lim1 - sl); fore.addScaledVector(dir, -d); cx.addScaledVector(dir, -d); sl += d; if (d < 1e-5) break; }
    if (Hd && r.slGun === gm && r.slPrev !== undefined && r.slPrev !== sl && Math.abs(sl - r.slPrev) < 0.0105 && r.slPrev <= lim2) { const d = r.slPrev - sl; fore.addScaledVector(dir, -d); cx.addScaledVector(dir, -d); sl = r.slPrev; }   // (one step either way of where it was: it stays. The body turns with the slide and the shoulder with it,
    r.slPrev = sl; r.slGun = gm;   // so a hand at the edge of its reach stepped a centimetre back and forth frame after frame, and its fingers were folded again each time)
    if (ud.foreY !== undefined) { const dy = (ud.foreY - S.L.position.y) * s * ease(clamp(sl / 0.06, 0, 1)); fore.addScaledVector(yA, dy); cx.addScaledVector(yA, dy); }   // back from the socket the underside is where the model has it there (the socket can sit on a foregrip or a rail)
    if (r.extraL && r.extraGun === gm) { const d = Math.min(r.extraL, lim2 - sl); if (d > 0) { fore.addScaledVector(dir, -d); cx.addScaledVector(dir, -d); sl += d; } }
    r.slideL = slHard + Math.max(0, sl - Math.max(slHard, lim1)); r.slideAll = sl; r.shortL = Math.max(0, sl - lim1);
    // the hand pushed back off the handguard onto the receiver (an arm short of where the handguard starts: the M4A1-S held up at the eye left the palm on the magazine
    // well with its fingers standing up the receiver's side): the support side reaches on (stanceStep: more turn of the chest and the collar bone) a little each frame
    // until the hand is back on the handguard, and lets go slowly once there is room. Gun by gun: a new gun starts from none. People's bodies only: the
    // old built body (Low tiers) keeps the hold it had (its shoulder went past its range reaching on for the AK)
    if (r.reachGun !== gm) { r.reachGun = gm; r.reachX = 0; } r.reachX = clamp((r.reachX || 0) + (r.person && hR < 0.5 && r.shortL > 0.004 ? HT.lreachUp : sl < lim1 - 0.015 ? -HT.lreachUp * 0.3 : 0), 0, HT.lreachMax);   // (stanceStep turns the support side forward by what the hand had to give)
    // where the hand ended up along the gun, the gun as it is there (models.js foreProf: underside, top and sides, centimetre by centimetre, measured on the file): the knuckles go
    // against that underside (a socket on a foregrip or a rail put them up to 4 cm under the UMP) and the fingers close on that section, wide or narrow, not on a round bar of a guessed size
    // (HT.lkB: the knuckles under the far edge, so the gun lies in the palm and the fingers stand up its far side; r.lkE: as far across as the shoulder allows, see below)
    let box = null, hw2 = hw;
    if (ud.foreProf) { const pf = ud.foreProf, lp = gm.worldToLocal(_t1.copy(cx)), k0 = Math.floor((pf.z - lp.z) / 0.01) - 4; let n = 0;
      for (let k = k0 - 2; k <= k0 + 2; k++) if (k >= 0 && k < pf.u.length && pf.u[k] !== null && pf.l[k] + pf.r[k] > 16) { _pfU[n] = pf.u[k]; _pfW[n] = (pf.l[k] + pf.r[k]) / 2; _pfC[n] = (pf.r[k] - pf.l[k]) / 2; _pfT[n++] = pf.t[k]; }
      if (n > 2) { const md = (a) => { for (let i = 1; i < n; i++) { const x = a[i]; let j = i - 1; for (; j >= 0 && a[j] > x; j--) a[j + 1] = a[j]; a[j + 1] = x; } return a[n >> 1] * 0.001; }, u = md(_pfU), w = clamp(md(_pfW) * s, 0.012, 0.038), c = md(_pfC), top = md(_pfT), k = 1 - clamp(hR * 4, 0, 1);
        hw2 = clamp(w, 0.015, 0.03); const h = clamp((top - u) * s, 2 * hw2, 0.085), d1 = gm.localToWorld(_t1.set(c, u + hw2 / s, lp.z)).sub(cx);
        cx.addScaledVector(d1, k); fore.addScaledVector(d1, k).addScaledVector(e, (hw2 - hw) * k).addScaledVector(t, ((r.lkE ?? LKB(gm)) * hw2 - HT.lk * hw) * k); box = { u: V().copy(yA), w, h, r: Math.min(0.009, w * 0.6), off: h / 2 - hw2 }; } }
    lw = { p: cx, d: V().copy(dir), rad: hw2 * HT.lrad, lim: lim2, sl, tip: HT.ltip, box, bar: hR < 0.5 };
  }
  if (RS && B.Hips) {   // reload, by class of weapon: the left hand goes to the mag pouch and brings a fresh one up; a shotgun's hand feeds the port under the receiver; a belt-fed's goes over the feed cover
    const to = RS.to === 'port' ? V().copy(grip).addScaledVector(dir, 0.1).addScaledVector(yA, -0.07).addScaledVector(xA, -0.03) : RS.to === 'top' ? V().copy(grip).addScaledVector(dir, 0.12).addScaledVector(yA, 0.11).addScaledVector(xA, -0.04) : B.Hips.getWorldPosition(V()).addScaledVector(rtv, -0.18).addScaledVector(up, 0.05);
    fore.lerp(to, RS.to === 'pouch' ? rOut : Math.min(1, rOut * 1.6));
  }
  r.wrapL = r.reloadT > 0 ? null : !hasFore ? { p: V().copy(grip), d: V().copy(r.wrapR.d), rad: 0.042, onHand } : lw;   // pistol: round the firing hand
  const lpole = V().copy(shL).addScaledVector(up, -1).addScaledVector(xA, hasFore ? HT.lpx : -0.4).addScaledVector(dir, hasFore ? 0.1 : -0.25);
  const under = hasFore && !vert;   // the palm under a handguard
  if (under && !RS && Hd && lw) { fore.addScaledVector(nW, r.snapL || 0); }   // (pressed up against it: see below)
  reachPalm(r, 'Left', fore, fW, nW, lpole, RS ? 0.3 + 1.4 * Math.min(1, rOut * 1.6) : under ? (hR > 0.5 ? 1.1 * hR : 0) : 0.4, under && !RS ? HT.ldev : 0, under && !RS ? 0.45 * hlL * (1 - hR) : !under && Hd && !RS ? 0.45 * hlL : 0);
  const level = under && !RS && Hd && lw && lw.bar && B.LeftHandMiddle1 && B.LeftHandIndex1 && B.LeftHandPinky1; if (level) levelHand(B.LeftHand, B.LeftHandMiddle1, B.LeftHandIndex1, B.LeftHandPinky1, gm, 'Left', r);   // the knuckles in a row along the handguard (grasp.js), before the palm is pressed to it
  if (Hd && !RS && B.LeftHandMiddle1 && r.wrapL) { const ob = onHand && r.grasp && r.grasp.Right ? r.grasp.Right.bars : null, d = Math.min(gunGap(gm, B.LeftHandMiddle1.getWorldPosition(_t1), ob), under && B.LeftHandIndex1 ? gunGap(gm, B.LeftHandIndex1.getWorldPosition(_t1), ob) + HT.kiL : 9), k = under ? 1 : -1; { const e = d - (onHand ? 0.03 : HT.kgapL); r.snapL = clamp((r.snapL || 0) + k * (level ? (Math.abs(e) < 0.0015 ? 0 : 0.3 * (e - Math.sign(e) * 0.0015)) : 0.5 * e), -0.03, 0.035); } }   // the palm on the gun (a pistol: on the firing hand's fingers): the knuckle's bone a palm's thickness off what it holds   // (the bar lies across the roots of the fingers, not the middle of the palm)   // elbow down under the gun
  if (under && !RS && lw && B.LeftForeArm && B.LeftHand) {   // the palm's angle round the handguard for the next frame: the one that leaves the wrist bent back by HT.lext and no more
    const fa = B.LeftHand.getWorldPosition(_t1).sub(B.LeftForeArm.getWorldPosition(_t3)).normalize(), A = fa.dot(yA), Bx = fa.dot(xA), R = Math.hypot(A, Bx), want = clamp(R > 1e-4 ? Math.atan2(Bx, A) - Math.acos(Math.min(1, Math.sin(HT.lext) / R)) : HT.lphi, HT.lphiLo, HT.lphiHi), k = r.lphi === undefined ? 1 : Math.min(1, dt * 12);
    r.lphi = (r.lphi ?? want) + (want - (r.lphi ?? want)) * k; }
  if (under && !RS && lw && lw.box && B.LeftArm && B.LeftForeArm) {   // reaching that far across, the upper arm may cross the chest further than a shoulder goes (aiming up, a long gun): the knuckles come back towards the near edge until it does not
    const un = B.LeftForeArm.getWorldPosition(_t1).sub(B.LeftArm.getWorldPosition(_t3)).normalize(), lift = Math.acos(clamp(-un.dot(cU), -1, 1)) * 57.2958, ac = lift > 60 && lift < 125 ? Math.atan2(un.dot(cF), -un.dot(cR)) * 57.2958 : 0, e0 = r.lkE ?? LKB(gm);
    r.lkE = ac > 127 ? Math.max(HT.lk, e0 - Math.min(0.2, (ac - 127) * 0.04)) : ac < 121 ? Math.min(r.lkT ?? LKB(gm), e0 + 0.03) : e0; if (r.lkE > (r.lkT ?? 9)) r.lkE = Math.max(HT.lk, r.lkT); r.lkSh = ac > 121 ? r.lkE : 9; }
  if ((r.shortL || 0) >= 0.03) r.lkT = undefined;
  if (under && !RS && lw && lw.bar && Hd && B.LeftHandIndex1 && (r.shortL || 0) < 0.03) {   // how far across the knuckles go, found for this gun: the index knuckle under the handguard's far edge (HT.lix past it). The hand crosses the handguard on a slant, so a fixed
    // reach across (in half widths) left the index knuckle under the middle of a wide one (the fingers then cannot close together on it) or the little finger's 6 to 7 cm out past a narrow one.
    // (Not where the arm is too short for the handguard and the hand has gone back past it, onto the receiver: there a reach found across a magazine's front drops the hand to the magazine)
    const pe = pastEdge(gm, B.LeftHandMiddle1.getWorldPosition(_t1)), pp = B.LeftHandPinky1 ? pastEdge(gm, B.LeftHandPinky1.getWorldPosition(_t1)) : null, hw3 = Math.max(0.015, lw.box ? lw.box.w : 0.02), er = Math.max(pe === null ? -1 : pe - HT.lix, pp === null ? -1 : pp - HT.lpk);   // (and the little finger's knuckle no more than HT.lpk past it)
    if (er > -1 && !(r.lkLock && Math.abs(er) < 0.008)) { if (Math.abs(er) < 0.003) r.lkLock = true; else { r.lkLock = false; r.lkT = clamp(Math.min((r.lkE ?? LKB(gm)) - 0.4 * er / hw3, r.lkSh ?? 9), 0.6, 1.6); } } }   // (never further across than the shoulder lets it, above)   // (found, it stays until the hand is 8 mm off it: a hand that hunts for the edge moves on the gun every frame, and its fingers are folded again each time)
  if (under && !RS && lw) {   // the wrist is where the solved hand puts it, not where it was guessed: an arm that ended straighter than asked slides the hand back by the difference and closes again (the extra is kept for this gun, and eases off when the arm has room)
    const la = B.LeftArm.getWorldPosition(_t1).distanceTo(B.LeftForeArm.getWorldPosition(_t3)) + _t3.distanceTo(B.LeftHand.getWorldPosition(_t2)), ext = _t1.distanceTo(_t2) / la, want = HT.lreach - 0.03 * hR, room = lw.lim - lw.sl;
    if (ext > want + 0.012 && room > 0.002) { const d = Math.min(room, (ext - want) * la * 1.4); fore.addScaledVector(dir, -d); lw.p.addScaledVector(dir, -d); r.slideL += d; r.extraL = (r.extraGun === gm ? r.extraL || 0 : 0) + d; r.extraGun = gm; reachPalm(r, 'Left', fore, fW, nW, lpole, 0, HT.ldev, 0.45 * hlL * (1 - hR)); if (level) levelHand(B.LeftHand, B.LeftHandMiddle1, B.LeftHandIndex1, B.LeftHandPinky1, gm, 'Left', r); }
    else if (ext < want - 0.03 && r.extraL) r.extraL *= 0.97;
  }
}
// ---- empty hands: the arms hang from the shoulders with a soft elbow and swing against the legs (walking), or pump
// with the elbows bent (running); crouched they come forward over the thighs. (The clips' own arms hold a rifle that
// is not there: with no weapon they crossed in front of the face.)
function freeStep(r, dt, crouch) {   // how much of a run and of a crouch the free arms show, and where the legs are in their stride (the right foot ahead: +1)
  const B = r.bones, run = /^run/.test(r.base) ? 1 : 0, k = Math.min(1, dt * 9), cr = crouch > 0.5 ? 1 : 0; r.fR = (r.fR ?? run) + (run - (r.fR ?? run)) * k; r.fC = (r.fC ?? cr) + (cr - (r.fC ?? cr)) * k;
  let sw = 0; if (r._mv && B.RightFoot && B.LeftFoot) { const q = r.g.getWorldQuaternion(_q2.identity()), fw = _t3.set(0, 0, -1).applyQuaternion(q); sw = clamp(B.RightFoot.getWorldPosition(_t1).sub(B.LeftFoot.getWorldPosition(_t2)).dot(fw) / 0.5, -1, 1); }
  r.swA = (r.swA || 0) + (sw - (r.swA || 0)) * Math.min(1, dt * 14);
}
function freeWrist(r, side, sx, rt, fw, up, sh, o) {   // where a free arm's wrist hangs
  const B = r.bones, L = sh.distanceTo(B[side + 'ForeArm'].getWorldPosition(_t1)) + B[side + 'ForeArm'].getWorldPosition(_t1).distanceTo(B[side + 'Hand'].getWorldPosition(_t2));
  const s = -sx * (r.swA || 0), ang = s * 0.36 + 0.04; o.copy(sh).addScaledVector(up, -Math.cos(ang) * L * (0.972 - 0.02 * Math.max(0, s))).addScaledVector(fw, Math.sin(ang) * L * 0.97).addScaledVector(rt, sx * 0.05);   // the walk: a pendulum from the shoulder, the hand passing the thigh
  _t1.copy(sh).addScaledVector(up, -0.25 + 0.07 * s).addScaledVector(fw, 0.17 + 0.2 * s).addScaledVector(rt, sx * 0.02); _t2.copy(sh).addScaledVector(up, -0.36).addScaledVector(fw, 0.24).addScaledVector(rt, sx * 0.03);   // the run: elbows at ~90 degrees; the crouch: forearms forward over the thighs
  return o.lerp(_t1, (r.fR || 0) * (1 - (r.fC || 0))).lerp(_t2, r.fC || 0);
}
function armsFree(r, dt, crouch) {
  const B = r.bones; if (!B.RightArm || !B.LeftArm || !B.RightForeArm || !B.LeftForeArm || !B.RightHand || !B.LeftHand) return;
  const { rt, fw, up } = bodyAxes(r); fw.y = 0; fw.normalize(); freeStep(r, dt, crouch);
  for (const [side, sx] of [['Right', 1], ['Left', -1]]) {
    const a = B[side + 'Arm'], f = B[side + 'ForeArm'], h = B[side + 'Hand'], sh = a.getWorldPosition(V()), w = freeWrist(r, side, sx, rt, fw, up, sh, V());
    ik2(a, f, h, w, V().copy(sh).addScaledVector(fw, -1).addScaledVector(rt, sx * 0.3).addScaledVector(up, -0.3), r, HINGE[side]);
    const fd = V().copy(h.getWorldPosition(_t1)).sub(f.getWorldPosition(_t2)).normalize();
    orientHand(r, side, V().copy(fd).addScaledVector(fw, 0.08), V().copy(rt).multiplyScalar(-sx).addScaledVector(fw, -0.3 - 0.5 * r.fC).addScaledVector(up, -0.6 * r.fC));   // the wrist straight, the palm to the thigh (down over it when crouched)
    shareTwist(r, side); curlHand(r, side, 0.5 + 0.75 * r.fR, true);   // hanging loose; closed to a loose fist at a run
  }
}
// ---- changing weapon: nothing jumps. The solved hold is where the arms are going; for a quarter of a second after the
// weapon in the hands changes they travel there from where they were (each arm bone turned from its last pose to the
// new one, eased), and the new weapon rides the firing hand up into the hold instead of appearing in place with the
// hands snapping to it (measured: the hands moved 50 to 66 cm in one frame on a switch).
const ARM_BONES = ['RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'], SWAP_T = 0.26, _sm = new THREE.Matrix4(), _sm2 = new THREE.Matrix4();
function swapArms(r, dt, tg, gm) {
  const B = r.bones, key = r.tpKey + (gm ? '' : '~'), W = r.sw || (r.sw = { key, t: 0, last: ARM_BONES.map(() => new THREE.Quaternion()), from: ARM_BONES.map(() => new THREE.Quaternion()), init: false });
  if (W.init && W.key !== key) { W.t = SWAP_T; for (let i = 0; i < 8; i++) W.from[i].copy(W.last[i]); }
  W.key = key; let e = 0;
  if (W.t > 0 && B.RightHand) {
    W.t -= dt; const u = 1 - Math.max(0, W.t) / SWAP_T; e = 1 - u * u * (3 - 2 * u);
    const rel = gm ? _sm.copy(B.RightHand.matrixWorld).invert().multiply(tg.matrixWorld) : null;   // the weapon as the solved hand holds it
    for (let i = 0; i < 8; i++) { const b = B[ARM_BONES[i]]; if (b) b.quaternion.slerp(W.from[i], e); }
    for (const n of ['RightShoulder', 'LeftShoulder']) if (B[n]) B[n].updateMatrixWorld(true);
    if (rel) { _sm2.copy(r.g.matrixWorld).invert().multiply(B.RightHand.matrixWorld).multiply(rel).decompose(tg.position, tg.quaternion, _s); tg.scale.set(1, 1, 1); tg.updateMatrixWorld(true); }
  }
  for (let i = 0; i < 8; i++) { const b = B[ARM_BONES[i]]; if (b) W.last[i].copy(b.quaternion); }
  W.init = true; return e > 0.02 ? e : 0;
}
// ---- the knife, a grenade and the bomb in the hand (third person). The item is placed in the hand first, then the arm is
// solved onto it, as with the guns: a knife at the ready (fist at the lower chest, blade forward and up, edge down, the
// free hand up as a guard); a grenade up by the shoulder, ready to throw, the free hand forward; the bomb held in front
// in both hands. A throw (soldierEvent 'throw') winds the arm back behind the head with the body turned, whips it over
// and through (the grenade leaves the hand at the snap) and follows through across the body.
const THROW_T = 0.62;
function bodyAxes(r) { const q = r.g.getWorldQuaternion(_q2.identity()); return { rt: V().set(1, 0, 0).applyQuaternion(q), fw: V().set(0, 0, -1).applyQuaternion(q), up: V().set(0, 1, 0) }; }
function placeItem(r, tg, gm, at, dir, upHint) {   // the item's -z along dir, its y towards upHint, its grip on `at`
  const zA = V().copy(dir).negate().normalize(), yA = V().copy(upHint).addScaledVector(zA, -upHint.dot(zA)).normalize(), xA = V().crossVectors(yA, zA);
  _m.makeBasis(xA, yA, zA); _q.setFromRotationMatrix(_m); r.g.getWorldQuaternion(_gq2).invert(); tg.quaternion.copy(_gq2.multiply(_q));
  tg.position.copy(at); r.g.worldToLocal(tg.position);
  if (gm.userData.grip) gm.position.copy(gm.userData.grip).multiply(gm.scale).negate();
  tg.updateMatrixWorld(true);
}
function heldPose(r, cat, ap, dt, tg, gm) {
  const B = r.bones, { rt, fw, up } = bodyAxes(r), shR = B.RightArm.getWorldPosition(V()), shL = B.LeftArm.getWorldPosition(V());
  const th = r.throwT > 0 ? 1 - r.throwT / THROW_T : -1; if (r.throwT > 0) r.throwT -= dt;
  const sp = B.Spine1 || B.Spine;   // (the T soldier file has no Spine2)
  let at, dir, palmN, fing, pole, item = true;
  if (cat === 'c4') {   // the bomb carried in front at the belt in both hands
    at = V().copy(B.Hips.getWorldPosition(V())).addScaledVector(fw, 0.28).addScaledVector(up, 0.12).addScaledVector(rt, 0.06);
    placeItem(r, tg, gm, at, V().copy(rt).negate(), up);
    reachPalm(r, 'Right', V().copy(at).addScaledVector(rt, 0.1), V().copy(fw).addScaledVector(up, -0.3), V().copy(rt).negate(), V().copy(shR).addScaledVector(up, -0.5).addScaledVector(rt, 0.5));
    reachPalm(r, 'Left', V().copy(at).addScaledVector(rt, -0.1), V().copy(fw).addScaledVector(up, -0.3), V().copy(rt), V().copy(shL).addScaledVector(up, -0.5).addScaledVector(rt, -0.5));
    curlHand(r, 'Right', 0.7); curlHand(r, 'Left', 0.7); return;
  }
  if (th >= 0) {   // the throw: wind up (0-0.42), whip over (0.42-0.6), follow through (0.6-1)
    const wind = sm01(0, 0.38, th) * (1 - sm01(0.42, 0.6, th)), go = sm01(0.42, 0.6, th), fol = sm01(0.6, 1, th);
    if (sp) turnWorld(sp, up, -0.55 * wind + 0.45 * go * (1 - fol * 0.6));   // the shoulders turn back, then through
    if (B.Spine) turnWorld(B.Spine, rt, -0.25 * go * (1 - fol));          // and the chest comes down over the throw
    const back = V().copy(shR).addScaledVector(up, 0.26).addScaledVector(fw, -0.38).addScaledVector(rt, 0.12);
    const rel = V().copy(shR).addScaledVector(up, 0.12).addScaledVector(fw, 0.55).addScaledVector(rt, -0.02);
    const done = V().copy(B.Hips.getWorldPosition(V())).addScaledVector(fw, 0.42).addScaledVector(rt, -0.12).addScaledVector(up, 0.12);
    const rdy = V().copy(shR).addScaledVector(up, 0.06).addScaledVector(fw, 0.1).addScaledVector(rt, 0.16);
    at = th < 0.42 ? rdy.lerp(back, sm01(0, 0.38, th)) : th < 0.6 ? back.lerp(rel, sm01(0.42, 0.6, th)) : rel.lerp(done, fol);
    dir = V().copy(up).lerp(fw, sm01(0.42, 0.6, th)); palmN = V().copy(fw).lerp(V().copy(up).negate(), fol); fing = V().copy(up).lerp(fw, sm01(0.4, 0.62, th));
    pole = V().copy(shR).addScaledVector(up, -0.3).addScaledVector(rt, 0.6).addScaledVector(fw, -0.2);
    item = th < 0.52;
    reachPalm(r, 'Left', V().copy(shL).addScaledVector(fw, 0.42 - 0.2 * go).addScaledVector(up, 0.02 - 0.25 * fol).addScaledVector(rt, 0.12 * go), V().copy(fw), V().copy(rt), V().copy(shL).addScaledVector(up, -0.6).addScaledVector(rt, -0.3));   // the free arm points the throw
  } else if (cat === 'knife') {
    // a low guard: the knife fist in front of the firing-side hip, forearm level, the blade forward and a little up and
    // in; the empty hand open in front of the belly on the other side. At a run both arms pump as empty arms do, the
    // knife carried in the fist (the guard used to stay frozen in front of the chest while the legs ran).
    freeStep(r, dt, r._cr || 0); const kf = (r.fR || 0) * (1 - (r.fC || 0)), fwl = V().copy(fw); fwl.y = 0; fwl.normalize();
    const wR = freeWrist(r, 'Right', 1, rt, fwl, up, shR, V()), wL = freeWrist(r, 'Left', -1, rt, fwl, up, shL, V()), fR = V().copy(wR).sub(shR).addScaledVector(fwl, 0.25).normalize(), fL = V().copy(wL).sub(shL).addScaledVector(fwl, 0.25).normalize();
    at = V().copy(shR).addScaledVector(fw, 0.27).addScaledVector(up, -0.34 + ap * 0.08).addScaledVector(rt, -0.03).lerp(wR.addScaledVector(fR, 0.07), kf);
    fing = V().copy(fw).multiplyScalar(0.75).addScaledVector(up, -0.65 + ap * 0.4).lerp(fR, kf).normalize(); palmN = V().copy(rt).negate();
    pole = V().copy(shR).addScaledVector(up, -0.6).addScaledVector(rt, 0.35).addScaledVector(fw, -0.3 - 0.7 * kf);
    reachPalm(r, 'Left', V().copy(shL).addScaledVector(fw, 0.3).addScaledVector(up, -0.28).addScaledVector(rt, 0.1).lerp(wL.addScaledVector(fL, 0.07), kf), V().copy(fw).multiplyScalar(0.9).addScaledVector(up, 0.15).addScaledVector(rt, 0.2).lerp(fL, kf), V().copy(rt).multiplyScalar(0.6 + 0.4 * kf).addScaledVector(fw, 0.3 - 0.6 * kf).addScaledVector(up, -0.5 + 0.5 * kf),
      V().copy(shL).addScaledVector(up, -0.6).addScaledVector(rt, -0.35).addScaledVector(fw, -0.2 - 0.8 * kf), 0.5);   // the empty hand: open, low, palm down and in
  } else {   // a grenade up by the shoulder, ready to go; the other hand forward
    at = V().copy(shR).addScaledVector(up, 0.06).addScaledVector(fw, 0.1).addScaledVector(rt, 0.16);
    dir = V().copy(up); palmN = V().copy(fw); fing = V().copy(up).addScaledVector(fw, 0.3).normalize();
    pole = V().copy(shR).addScaledVector(up, -0.6).addScaledVector(rt, 0.5).addScaledVector(fw, -0.1);
    reachPalm(r, 'Left', V().copy(shL).addScaledVector(fw, 0.36).addScaledVector(up, -0.12).addScaledVector(rt, 0.08), V().copy(fw), V().copy(rt), V().copy(shL).addScaledVector(up, -0.6).addScaledVector(rt, -0.3));
  }
  reachPalm(r, 'Right', at, fing, palmN, pole, cat === 'knife' ? 0.25 : 0);
  // the item in the closed hand: the palm's middle, a finger's width out of it
  const h = B.RightHand.getWorldPosition(V()), m = B.RightHandMiddle1 ? B.RightHandMiddle1.getWorldPosition(V()) : V().copy(h).addScaledVector(fing, 0.08);
  const pc = V().copy(h).lerp(m, 0.6).addScaledVector(palmN, cat === 'knife' ? 0.02 : 0.035);
  if (cat === 'knife' && B.RightHandIndex1 && B.RightHandPinky1) dir = V().copy(B.RightHandIndex1.getWorldPosition(_t1)).sub(B.RightHandPinky1.getWorldPosition(_t2)).normalize().multiplyScalar(0.75).addScaledVector(V().copy(m).sub(h).normalize(), 0.65).normalize();   // a forward grip: the blade leaves the thumb side of the fist, slanted along the fingers
  tg.visible = tg.visible && item;
  placeItem(r, tg, gm, pc, cat === 'knife' ? dir : V().copy(fw), cat === 'knife' ? V().copy(palmN).negate().addScaledVector(up, 0.3) : up);
  if (cat === 'knife') r.wrapR = { p: V().copy(pc), d: V().copy(dir), rad: 0.016 }; else curlHand(r, 'Right', 0.62);
  if (cat === 'knife') r.restGrip = true;
  curlHand(r, 'Left', th >= 0 ? 0.25 : cat === 'knife' ? 0.35 + 0.3 * (r.fR || 0) : 0.3, true);
}
function sm01(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// planting: both hands set the bomb on the floor in front of the knee and tap the keypad; defusing: both hands down at
// the bomb, the right working the wires, the head over it
function kneelHands(r, cat, tg, gm, plantK, defuseK) {
  const B = r.bones, { rt, fw, up } = bodyAxes(r), gy = r.g.getWorldPosition(V()).y, shR = B.RightArm.getWorldPosition(V()), shL = B.LeftArm.getWorldPosition(V());
  const spot = V().copy(B.Hips.getWorldPosition(V())).addScaledVector(fw, 0.48); spot.y = gy + 0.06;
  if (B.Spine) turnWorld(B.Spine, rt, -0.35);   // bent over the bomb
  if (B.Head) turnWorld(B.Head, rt, -0.3);
  const t = r.t, tap = cat === 'c4' ? Math.max(0, Math.sin(t * 14)) * 0.03 : 0, work = defuseK > 0 ? Math.sin(t * 9) * 0.03 : 0;
  if (cat === 'c4') { placeItem(r, tg, gm, V().copy(spot).addScaledVector(up, 0.02), V().copy(rt).negate(), up); }
  reachPalm(r, 'Right', V().copy(spot).addScaledVector(rt, 0.08 + work).addScaledVector(up, 0.07 + tap), V().copy(fw).addScaledVector(up, -0.6), V().copy(up).negate(), V().copy(shR).addScaledVector(rt, 0.5).addScaledVector(up, -0.2));
  reachPalm(r, 'Left', V().copy(spot).addScaledVector(rt, -0.1).addScaledVector(up, 0.07), V().copy(fw).addScaledVector(up, -0.6), V().copy(up).negate(), V().copy(shL).addScaledVector(rt, -0.5).addScaledVector(up, -0.2));
  if (cat !== 'c4' && tg) tg.visible = false;   // the gun is slung while the hands work
  curlHand(r, 'Right', 0.35); curlHand(r, 'Left', 0.3);
  void plantK;
}
// a reload seen from outside: the left hand brings a fresh magazine up from the pouch and seats it (the empty one has
// already dropped to the floor: game.js fx). One small box, only while it is in the hand.
let magGeoTP = null, magMatTP = null;
const RS0 = { cls: 'rifle', t: 1.6, dip: 0, cant: 0, mag: true, to: 'pouch' };   // the reload before per-class reloads (anything that sets no r.reloadS)
function reloadMag(r, cat) {
  const RS = r.reloadS || RS0, on = r.reloadT > 0 && !r.dead && RS.mag && ['rifle', 'smg', 'heavy', 'sniper', 'pistol'].includes(cat) && r.bones.LeftHand;
  if (!on) { if (r.tpMag) r.tpMag.visible = false; return; }
  if (!r.tpMag) {
    if (!magGeoTP) { magGeoTP = new THREE.BoxGeometry(0.03, 0.13, 0.065); magGeoTP.translate(0, -0.03, 0); magMatTP = new THREE.MeshStandardMaterial({ color: 0x23231f, roughness: 0.55, metalness: 0.35 }); }
    r.tpMag = new THREE.Mesh(magGeoTP, magMatTP); r.tpMag.castShadow = false; r.g.add(r.tpMag);
  }
  const k = 1 - r.reloadT / (r.reloadD || 1.6); r.tpMag.visible = k > 0.25 && k < 0.78; r.tpMag.scale.setScalar(cat === 'pistol' ? 0.7 : RS.cls === 'belt' ? 1.5 : 1);   // a pistol magazine, a rifle's, an ammunition box
  if (!r.tpMag.visible) return;
  const B = r.bones, h = B.LeftHand.getWorldPosition(V()), m = B.LeftHandMiddle1 ? B.LeftHandMiddle1.getWorldPosition(V()) : V().copy(h);
  r.tpMag.position.copy(h.lerp(m, 0.5)); r.g.worldToLocal(r.tpMag.position);
  B.LeftHand.getWorldQuaternion(_q); r.g.getWorldQuaternion(_q2).invert(); r.tpMag.quaternion.copy(_q2.multiply(_q));
}
// emotes. A few ride a clip of their own (the dance, the chicken, the zombie's shuffle); the rest stand on the solved
// legs and are posed here: the hands are placed in the body's own frame (right, up, forward, from the shoulder, the head,
// the chest or the hips) and the arms solved onto them with the same hinged elbows and shared forearm twist as a gun hold,
// so no elbow bends backwards and no forearm wrings. The old poses were turns about the world axes, authored when the
// model faced the other way: a wave crossed the arm over the face, a spin twisted the spine 180 degrees on the hips, the
// zombie's head lay on its shoulder. Seated and lying emotes lower the hips to the floor and solve the legs onto feet
// placed on it; a roll or a spin turns the whole body at the hips, never the back against the pelvis.
const EMOTE_CLIP = { dance: 'dance', chicken: 'dance', zombie: 'walk' };
function emotePose(r, e, dt) {
  const B = r.bones, t = e.t, s = Math.sin, a = e.anim; if (!B.Hips || !B.RightArm || !B.LeftArm || a === 'tpose') { if (a === 'tpose') { for (const x of Object.values(r.act)) x.stop(); r.base = ''; } return; }
  const { rt, fw, up } = bodyAxes(r); fw.y = 0; fw.normalize();
  const W = (n) => B[n].getWorldPosition(V()), P = (o, x, y, z) => V().copy(o).addScaledVector(rt, x).addScaledVector(up, y).addScaledVector(fw, z);
  const ground = r.g.getWorldPosition(V()).y;
  // seated on the floor: the hips come down to it and the legs are solved onto feet set out in front, knees up
  const seat = a === 'sit' || a === 'worm' || a === 'lmao';
  if (seat) {
    const hp = W('Hips'), scoot = a === 'worm' ? s(t * 5) * 0.07 : 0, want = P(V().set(hp.x, ground + 0.13, hp.z), 0, 0, -0.16 + scoot);
    B.Hips.parent.worldToLocal(want); B.Hips.position.copy(want); B.Hips.updateMatrixWorld(true);
    turnWorld(B.Hips, rt, 0.3 - (a === 'worm' ? s(t * 5) * 0.08 : 0));   // sitting back on the seat bones (upright on them the thighs had to fold 20 degrees past a hip's range to keep the knees up)
    for (const [sd, sx] of [['Right', 1], ['Left', -1]]) { const hip = W(sd + 'UpLeg'), ft = P(V().set(hip.x, ground + 0.08, hip.z), r.skirt ? sx * 0.05 : sx * (a === 'sit' ? 0.2 : 0.12), 0, a === 'lmao' ? 0.62 : 0.66 + (a === 'worm' ? -scoot * 0.5 : 0));
      ik2(B[sd + 'UpLeg'], B[sd + 'Leg'], B[sd + 'Foot'], ft, P(hip, r.skirt ? -sx * 0.02 : sx * 0.25, 0.45, 0.6), r, HINGE.Leg); }   // shade1: in a long skirt the knees stay together: spread, the hem opened into a hollow under the lap (grandma)
    if (a === 'lmao') {   // rolled onto the back laughing: the whole body tips back about the hips and rocks from side to side, the knees up and kicking
      if (r.skirt) { for (const [n, k] of [['Spine', 0.5], ['Spine1', 0.35]]) if (B[n]) { turnWorld(B[n], rt, k * (1 + s(t * 9) * 0.12)); turnWorld(B[n], fw, s(t * 4.2) * 0.12); } }   // a long skirt: thrown back from the waist, the legs stay on the floor (rolled over, the cloth balled up round the raised legs and showed under it)
      else { turnWorld(B.Hips, rt, 1.05 + s(t * 9) * 0.06); turnWorld(B.Hips, fw, s(t * 4.2) * 0.38);
      for (const [sd, ph] of [['Right', 0], ['Left', 1.9]]) turnWorld(B[sd + 'Leg'], rt, -0.25 * (0.5 + 0.5 * s(t * 11 + ph))); }
    }
  }
  if (a === 'twerk') {   // a low squat, feet wide where they stand, knees out over the toes (the game's crouch is a kneel: one knee went to the floor)
    const ft = { Right: W('RightFoot'), Left: W('LeftFoot') }, q = Math.floor(t * 7) / 7, hp = W('Hips').addScaledVector(up, -0.3 + s(q * 31) * 0.04).addScaledVector(fw, -0.06);
    B.Hips.parent.worldToLocal(hp); B.Hips.position.copy(hp); B.Hips.updateMatrixWorld(true);
    for (const [sd, sx] of [['Right', 1], ['Left', -1]]) { const hip = W(sd + 'UpLeg'); ik2(B[sd + 'UpLeg'], B[sd + 'Leg'], B[sd + 'Foot'], ft[sd].addScaledVector(rt, sx * 0.06), P(hip, sx * 0.35, 0, 0.6), r, HINGE.Leg); }
  }
  if (a === 'heli') turnWorld(B.Hips, up, (t * 9) % (Math.PI * 2));   // spinning on the spot: the whole body turns, feet and all
  if (a === 'fart' || a === 'twerk') { const k = a === 'fart' ? 0.22 : 0.62; for (const n of ['Spine', 'Spine1']) if (B[n]) turnWorld(B[n], rt, -k * 0.5); }   // bent forward over the knees
  if (a === 'twerk') { const q = Math.floor(t * 7) / 7, b = s(q * 31); turnWorld(B.Hips, up, s(q * 13) * 0.2); r.root.scale.set(r.rootS.x * (1 - b * 0.05), r.rootS.y * (1 + b * 0.08), r.rootS.z * (1 - b * 0.05)); }   // the cheap phone filter: choppy 7 fps, the whole body squashing (the frame where the head spun round on the neck is gone)
  if (a === 'headbang') { if (B.Spine2) turnWorld(B.Spine2, rt, -(0.12 + s(t * 13) * 0.16)); }
  if (a === 'fart') turnWorld(B.Hips, fw, s(t * 3) * 0.06);
  r.g.updateMatrixWorld(true);
  // the arms: hanging free first (both), then the emote's hands where it wants them
  armsFree(r, dt, 0);
  const H = W('Head'), C = B.Spine2 ? W('Spine2') : W('Spine1'), Hp = W('Hips'), Sh = { Right: W('RightArm'), Left: W('LeftArm') };
  if (a === 'heli') { rt.copy(Sh.Right).sub(Sh.Left).setY(0).normalize(); fw.crossVectors(up, rt); }   // spinning: the body's own right and front, not the facing it started from (the arms were held still while the body turned under them)
  const arm = (sd, tgt, pole, fist = 0.5, fdir = null, palm = null) => { const sx = sd === 'Right' ? 1 : -1, A = B[sd + 'Arm'], F = B[sd + 'ForeArm'], Hd = B[sd + 'Hand']; ik2(A, F, Hd, tgt, pole, r, HINGE[sd]);
    const fd = V().copy(Hd.getWorldPosition(_t1)).sub(F.getWorldPosition(_t2)).normalize(); orientHand(r, sd, fdir || fd, palm || V().copy(rt).multiplyScalar(-sx)); shareTwist(r, sd); curlHand(r, sd, fist, fist < 0.9); };
  const both = (f) => { for (const [sd, sx] of [['Right', 1], ['Left', -1]]) f(sd, sx, Sh[sd]); };
  switch (a) {
    case 'wave': { const sw = s(t * 9); arm('Right', P(Sh.Right, 0.3 + sw * 0.09, 0.3, 0.08), P(Sh.Right, 0.6, -0.3, -0.1), 0.15, V().copy(up).addScaledVector(rt, sw * 0.45), V().copy(fw)); break; }   // the hand up beside the head, open, palm out, waving side to side from the elbow
    case 'salute': arm('Right', P(H, 0.07, 0.11, 0.1), P(Sh.Right, 0.7, 0.05, -0.05), 0.05, P(V().set(0, 0, 0), -0.75, 0.25, 0.2).normalize(), V().copy(fw).multiplyScalar(-0.3).addScaledVector(up, -1)); break;   // fingertips to the right brow, the elbow out at shoulder height
    case 'dab': arm('Right', P(Sh.Right, 0.48, 0.32, 0.12), P(Sh.Right, 0.3, -0.4, -0.3), 0.3); arm('Left', P(H, 0.16, 0.04, 0.24), P(Sh.Left, -0.3, 0.6, 0.6), 0.6); if (B.Head) { turnWorld(B.Head, rt, -0.42); turnWorld(B.Head, up, -0.35); } break;   // one arm thrown up and out, the face ducked into the other elbow
    case 'cry': both((sd, sx) => arm(sd, P(H, sx * 0.035, 0.02, 0.13), P(Sh[sd], sx * 0.25, -0.6, 0.35), 0.35, up, V().copy(fw).negate())); if (B.Head) turnWorld(B.Head, rt, -(0.35 + s(t * 14) * 0.06)); for (const n of ['RightShoulder', 'LeftShoulder']) if (B[n]) turnWorld(B[n], fw, (n[0] === 'R' ? -1 : 1) * Math.max(0, s(t * 7)) * 0.08); break;   // hands over the eyes, head down, shoulders hitching
    case 'flex': { const q = 0.03 * s(t * 6); both((sd, sx) => arm(sd, P(Sh[sd], sx * (0.2 - q), 0.25, 0.02), P(Sh[sd], sx * 0.7, -0.05, -0.1), 1)); break; }   // a double biceps: elbows out at shoulder height, fists up by the ears, squeezing
    case 'floss': { const ph = s(t * 7), fb = Math.max(-1, Math.min(1, Math.cos(t * 7) * 4)); both((sd, sx) => arm(sd, P(Hp, ph * 0.36 + sx * 0.06, -0.08, sx * fb * 0.4), P(Sh[sd], sx * 0.4, -0.2, -sx * fb), 0.8)); turnWorld(B.Hips, fw, -ph * 0.1); break; }   // both straight arms swung side to side, one in front of the body and one behind, the hips swinging against them
    case 'chicken': { const fl = s(t * 12) * 0.3; both((sd, sx) => arm(sd, P(Sh[sd], sx * 0.06, -0.14, 0.06), P(Sh[sd], sx * 0.6, -0.15 + fl, -0.25), 1)); if (B.Head) turnWorld(B.Head, rt, -0.2 * Math.max(0, s(t * 6))); break; }   // wings: fists in the armpits, elbows flapping; the head pecks
    case 'worm': both((sd, sx) => arm(sd, P(V().set(Hp.x, ground + 0.06, Hp.z), sx * 0.22, 0, -0.3), P(Sh[sd], sx * 0.4, 0, -0.5), 0.1, V().copy(fw).negate().addScaledVector(rt, sx * 0.9).addScaledVector(up, -0.5), V().copy(up).negate().addScaledVector(fw, 0.5))); break;   // sat on the floor, hands planted behind, scooting along on the backside
    case 'sit': both((sd, sx) => { const kn = W(sd + 'Leg'); arm(sd, P(kn, sx * 0.02, 0.06, 0.04), P(Sh[sd], sx * 0.5, -0.4, 0), 0.4, fw, V().copy(up).negate()); }); if (B.Head) turnWorld(B.Head, up, s(t * 0.8) * 0.4); break;   // sat on the floor, forearms on the knees, looking round
    case 'lmao': both((sd, sx) => { const sp = W('Spine1'); arm(sd, V().copy(sp).addScaledVector(up, 0.14).addScaledVector(rt, sx * 0.06), V().copy(Sh[sd]).addScaledVector(rt, sx * 0.4).addScaledVector(up, 0.2), 0.6); }); if (B.Head) turnWorld(B.Head, rt, s(t * 18) * 0.12); break;   // holding the belly
    case 'fart': both((sd, sx) => arm(sd, P(Hp, sx * 0.19, 0.1, 0.02), P(Sh[sd], sx * 0.6, -0.2, -0.2), 0.7, V().copy(up).negate().addScaledVector(rt, -sx * 0.4), V().copy(rt).multiplyScalar(-sx))); if (B.Head) turnWorld(B.Head, up, 0.6 + s(t * 2) * 0.1); break;   // hands on the hips, a little bent, looking back over the shoulder
    case 'twerk': both((sd, sx) => { const kn = W(sd + 'Leg'); arm(sd, P(kn, sx * 0.02, 0.08, 0.05), P(Sh[sd], sx * 0.5, -0.1, -0.2), 0.4, V().copy(up).negate(), V().copy(fw).negate()); }); break;   // hands on the knees in the squat
    case 'griddy': { const ph = s(t * 9); both((sd, sx) => arm(sd, P(Sh[sd], sx * 0.18, -0.38 + sx * ph * 0.12, sx * ph * 0.25), P(Sh[sd], sx * 0.5, -0.2, -0.3), 0.9)); for (const [sd, sx] of [['Right', 1], ['Left', -1]]) { const tap = Math.max(0, sx * ph); if (B[sd + 'Leg']) turnWorld(B[sd + 'Leg'], rt, -tap * 0.5); } break; }   // arms pumping, a heel kicked up on each beat
    case 'headbang': arm('Right', P(Sh.Right, 0.12, 0.5, 0.12), P(Sh.Right, 0.6, 0.1, -0.1), 0.8, up, V().copy(fw)); if (B.Head) turnWorld(B.Head, rt, -(0.25 + s(t * 13) * 0.3)); break;   // a fist up (horns), the head nodding hard
    case 'heli': both((sd, sx) => arm(sd, P(Sh[sd], sx * 0.56, 0.03, 0), P(Sh[sd], sx * 0.3, 0, -0.5), 0.1, V().copy(rt).multiplyScalar(sx), V().copy(up).negate())); break;   // arms straight out as it spins
    case 'clap': { const o = Math.max(0, s(t * 2.6)); both((sd, sx) => arm(sd, P(C, sx * (0.012 + o * 0.13), 0.04, 0.3), P(Sh[sd], sx * 0.5, -0.5, 0), 0.1, fw, V().copy(rt).multiplyScalar(-sx))); break; }   // slow claps in front of the chest
    case 'zombie': both((sd, sx) => arm(sd, P(Sh[sd], sx * 0.05, -0.08 + sx * s(t * 2) * 0.03, 0.55), P(Sh[sd], sx * 0.3, -0.5, 0.2), 0.3, fw, V().copy(up).negate())); if (B.Head) { turnWorld(B.Head, fw, 0.42 + s(t * 2) * 0.1); turnWorld(B.Head, rt, -0.15); } break;   // arms out in front, the head lolling to one side
    case 'tbag': break;   // up and down: the squat is the legs' (above)
    case 'dance': break;   // the clip's own arms
    default: break;
  }
}

// Tung Tung Tung Sahur: an original brainrot character riding the soldier's skeleton. A bark-covered log for a body with a
// wide-eyed face, stick arms and legs, and a baseball bat slung on its back. Parts hang off the bones, so every
// animation (walk, run, crouch, die, emotes) moves it, janky stick limbs and all.
let logMats = null;
function logBody(B, hq) {
  if (!logMats) {
    const bark = hq ? new THREE.MeshStandardMaterial({ color: '#7a5030', roughness: 0.9, metalness: 0 }) : new THREE.MeshLambertMaterial({ color: '#7a5030' });
    if (hq) gunSurface(bark, 'gwood', { tile: 4, albedo: 1.4, normal: 1.6 });
    const end = new THREE.MeshLambertMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#d8b07a'; x.fillRect(0, 0, 128, 128);
      for (let r = 6; r < 64; r += 5 + Math.random() * 3) { x.strokeStyle = `rgba(120,80,40,${0.25 + Math.random() * 0.3})`; x.lineWidth = 1.5; x.beginPath(); x.arc(64 + Math.random() * 2, 64 + Math.random() * 2, r, 0, 7); x.stroke(); }
      x.strokeStyle = '#6a4424'; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 61, 0, 7); x.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() });
    logMats = { bark, end, white: new THREE.MeshLambertMaterial({ color: '#f6f2ea' }), black: new THREE.MeshBasicMaterial({ color: '#0a0806' }), stick: bark, bat: hq ? new THREE.MeshStandardMaterial({ color: '#c8a070', roughness: 0.45 }) : new THREE.MeshLambertMaterial({ color: '#c8a070' }) };
    for (const m of [logMats.end, logMats.white]) litPatch(m, 'dyn');
    if (!hq) litPatch(logMats.bark, 'dyn');
  }
  const M = logMats, wp = (b) => b.getWorldPosition(new THREE.Vector3());
  const add = (bone, mesh) => { if (bone) bone.attach(mesh); };
  const between = (a, b, r, mat, ext = 0) => {   // a stick from bone a to bone b (world space at rest), hung on a
    if (!a || !b) return; const pa = wp(a), pb = wp(b), d = pb.clone().sub(pa), L = d.length() + ext;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, L, 8), mat); m.position.copy(pa).addScaledVector(d.normalize(), L / 2 - ext / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); add(a, m);
  };
  // the log: from the hips to well above the head, ends showing growth rings
  const hip = wp(B.Hips), top = wp(B.Head).add(new THREE.Vector3(0, 0.28, 0)), H = top.y - hip.y + 0.12;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.215, H, 18, 1, true), M.bark); body.position.set(hip.x, hip.y - 0.12 + H / 2, hip.z); add(B.Spine, body);
  for (const [y, rx] of [[hip.y - 0.12 + H, -Math.PI / 2], [hip.y - 0.12, Math.PI / 2]]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), M.end); e.position.set(hip.x, y, hip.z); e.rotation.x = rx; add(B.Spine, e); }
  for (let k = 0; k < 3; k++) { const kn = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.bark); kn.scale.set(1, 0.6, 0.5); kn.position.set(hip.x + (k - 1) * 0.12, hip.y + 0.2 + k * 0.22, hip.z + 0.19 * (k === 1 ? -1 : 1)); add(B.Spine, kn); }   // knots
  // the face, on the front (players face -z)
  const hd = wp(B.Head), fz = -0.2;
  for (const sd of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 10), M.white); eye.scale.set(1, 1.25, 0.6); eye.position.set(hd.x + sd * 0.075, hd.y + 0.08, hd.z + fz); add(B.Spine2 || B.Spine, eye);
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), M.black); pu.position.set(hd.x + sd * 0.07, hd.y + 0.075, hd.z + fz - 0.035); add(B.Spine2 || B.Spine, pu);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.02), M.black); brow.position.set(hd.x + sd * 0.075, hd.y + 0.17, hd.z + fz - 0.01); brow.rotation.z = sd * 0.35; add(B.Spine2 || B.Spine, brow);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14, Math.PI), M.black); mouth.position.set(hd.x, hd.y - 0.06, hd.z + fz - 0.005); mouth.rotation.z = Math.PI; add(B.Spine2 || B.Spine, mouth);
  // stick limbs and stubby hands/feet
  for (const s of ['Left', 'Right']) {
    between(B[s + 'Arm'], B[s + 'ForeArm'], 0.026, M.stick, 0.02); between(B[s + 'ForeArm'], B[s + 'Hand'], 0.022, M.stick, 0.02);
    between(B[s + 'UpLeg'], B[s + 'Leg'], 0.034, M.stick, 0.02); between(B[s + 'Leg'], B[s + 'Foot'], 0.03, M.stick, 0.02);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M.stick); hand.position.copy(wp(B[s + 'Hand'])); add(B[s + 'Hand'], hand);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.16), M.stick); foot.position.copy(wp(B[s + 'Foot'])).add(new THREE.Vector3(0, -0.03, -0.04)); add(B[s + 'Foot'], foot);
  }
  // the bat, slung across the back
  const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.016, 0.8, 12), M.bat); bat.position.set(hd.x - 0.05, hd.y - 0.35, hd.z + 0.25); bat.rotation.z = 0.7; add(B.Spine1 || B.Spine, bat);
}

// hats as made things: a surface turned from (around, down) parameters with its own colour per vertex (seams, stitching, creases,
// crust), so a cap reads as six cotton panels and a bun as baked bread, not as a smooth shell of one colour
function paramGeo(nu, nv, at, wrap = true) {   // at(u in [0,1), v in [0,1]) -> [x, y, z, r, g, b]
  const cu = wrap ? nu : nu + 1, P = new Float32Array(cu * (nv + 1) * 3), Cc = new Float32Array(cu * (nv + 1) * 3), ix = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < cu; i++) { const o = at(i / nu, j / nv), k = (j * cu + i) * 3; P[k] = o[0]; P[k + 1] = o[1]; P[k + 2] = o[2]; Cc[k] = o[3]; Cc[k + 1] = o[4]; Cc[k + 2] = o[5]; }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * cu + i, b = j * cu + (wrap ? (i + 1) % nu : i + 1), c = a + cu, d = b + cu; ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('vcol', new THREE.BufferAttribute(Cc, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const gs = (x, w) => Math.exp(-(x / w) * (x / w)), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash3 = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
// a six-panel cotton cap on a person's head: the crown puffs between its seams, the seams and two rows of top-stitching beside each are drawn darker,
// the front stands taller than the back, a cloth band at the edge, a curved stitched brim (tipped down, its sides bent down) turned by `turn`
// each body's head and hair where a cap sits, measured in the hat group's frame (picture rig, leads_scene HEADM, Dec 31): the forehead's front 2 cm above the
// brows (zf), the back of the head 3.2 cm lower (zb), the half width above the ears (hw), the top of the hair (top). A cap is drawn to them, a few millimetres of
// cloth out: the old one-size crown stood 2 cm off every side and 3.5 cm over the hair, a bowl riding on the head
// hair kept inside a hat (people.js hatClip): [the band's height at the front, how far it dips at the back, the skull's middle front to back, margin] in the hat frame (m).
// A cap's band is the one capParts draws (a finger above the brows, over the ears, 3.2 cm lower at the back); its crown is drawn to the head's measure, so hair past it came through
const hatClipOf = (L, pn) => { const t = L.ushanka ? 'ushanka' : L.hat, f = CAP_FIT[pn] || CAP_FIT0; return t === 'cap' ? [0.2435, 0.032, (f[0] + f[1]) / 2, 0.006] : HAT_CLIP[t] || null; };
const HAT_CLIP = {};
const CAP_FIT = { ricky: [-0.1296, 0.0755, 0.0795, 0.3297], boss: [-0.1377, 0.0757, 0.08, 0.3273], pudding: [-0.1354, 0.0751, 0.083, 0.327], man_work: [-0.1336, 0.093, 0.0991, 0.3495], man_tee: [-0.135, 0.0695, 0.0839, 0.3465],
  man_trunks: [-0.1365, 0.0695, 0.0798, 0.3438], man_polo: [-0.1358, 0.0703, 0.0796, 0.3368], man_gloves: [-0.136, 0.0673, 0.0934, 0.3436], man_suit: [-0.1367, 0.0692, 0.0964, 0.3417], man_shorts: [-0.1358, 0.069, 0.0938, 0.3364], wiener_off: [-0.1358, 0.0768, 0.0802, 0.3258], dale: [-0.1282, 0.0707, 0.0754, 0.3247] }, CAP_FIT0 = [-0.135, 0.071, 0.084, 0.34];
// a six-panel cotton cap, to a head's measure: the crown sits down on the head (its band a finger above the brows in front, over the tops of the ears, low at the
// back), structured front panels, seams with two rows of stitching and an eyelet on each panel, a covered button; a cloth band round its edge; a curved brim with
// rows of stitching and a stitched edge, darker under. -> [{ geo, uv }] parts in the hat frame with vertex colours and a uv in centimetres (for the cloth's weave)
function capParts(c, turn, fit = CAP_FIT0, hairC = '#1a1614') {
  // dyed cotton, a little faded: three tenths of the way to its own grey and a touch darker (a saturated golden yellow over a smooth dome read as a hard hat's plastic)
  const C = new THREE.Color(c), Cl = 0.2126 * C.r + 0.7152 * C.g + 0.0722 * C.b; C.lerp(new THREE.Color(Cl, Cl, Cl), 0.3).multiplyScalar(0.9);
  const YF = 0.2435, DB = 0.032, Z0 = (fit[0] + fit[1]) / 2, RZ = (fit[1] - fit[0]) / 2 + 0.004, RX = fit[2] + 0.004, YT = fit[3] + 0.006;   // (the crown presses the hair a little: 6 mm over its top, not 8)
  const yb = (ps) => YF - DB * Math.pow(Math.max(0, -Math.cos(ps)), 1.4) - 0.004 * Math.sin(ps) ** 2;   // the band's height round the HEAD (ps: the head's own angle, 0 = the forehead)
  const rIn = (ps) => 1 / Math.hypot(Math.sin(ps) / RX, Math.cos(ps) / RZ), out = [];
  const col = (k) => [C.r * k, C.g * k, C.b * k], uvg = (g, su, sv, nu, nv, wrap = true) => { const cu = wrap ? nu : nu + 1, uv = new Float32Array(cu * (nv + 1) * 2); for (let j = 0; j <= nv; j++) for (let i = 0; i < cu; i++) { uv[(j * cu + i) * 2] = i / nu * su; uv[(j * cu + i) * 2 + 1] = j / nv * sv; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
  // the crown. u: round the cap from its front (the brim's side), v: from the band (0) to the button (1) (paramGeo's rows run the other way: its winding faces out from the top down)
  const NU = 96, NV = 28, OA = 0.036, OH = 0.05, inside = [];   // the back opening over the strap: an arch 7.2 cm wide, 5 cm tall (OA, OH)
  const crownAt = (u, v) => { const th = u * Math.PI * 2, ps = th + turn, ph = v * Math.PI / 2, pu = (u * 6 + 0.5) % 1, seam = Math.min(pu, 1 - pu), front = Math.max(0, Math.cos(th)) ** 2, n = 2.15 + 0.45 * front;   // (the front panels are stiffened: steeper, then flatter over the top)
    const s = Math.pow(Math.cos(ph), 2 / n), h = Math.pow(Math.sin(ph), 2 / n), puff = 1 + (0.005 + 0.008 * front) * Math.sin(Math.PI * v) ** 1.3 + 0.034 * Math.sin(Math.PI * pu) ** 1.5 * Math.sin(2 * ph) - 0.02 * gs(seam, 0.02) * Math.sin(ph * 2);   // each panel fills out between its seams and the seams pull in (the crown was one smooth dome)
    const y0 = yb(ps), ri = rIn(ps), wr = 1 + 0.006 * Math.sin(th * 3 + 5 * v) * Math.sin(Math.PI * v) * (1 - front) + 0.004 * Math.sin(th * 11 + 3 * Math.sin(th * 2)) * sm(0.15, 0.5, v) * (1 - sm(0.8, 1, v))
      + 0.022 * (0.6 + 0.4 * Math.sin(th * 5 + 2.1 + 4 * v)) * Math.sin(th * 2 - 1.3 * v + 0.7) * Math.sin(Math.PI * v) * (1 - 0.6 * front) + 0.014 * (0.5 + 0.5 * Math.sin(th * 9 - 6 * v + 0.4)) * sm(0.2, 0.6, v) * (1 - front) + 0.012 * (0.5 + 0.5 * Math.sin(th * 13 + 1.7)) * gs(v - 0.12, 0.08) * (1 - front);   // (outward only: dented in, the crown let the scalp through at the top)   // (cotton is never even: soft dents and rises of 1-2 mm a few centimetres across, less on the stiffened front, and small bunches of cloth above the band at the sides and back)
    return { th, ps, ph, pu, seam, front, v, s, h, y0, ri, r: ri * s * puff * wr, ht: y0 + (YT - y0) * h }; };
  const vAtH = (u, hh) => { let a = 0, b = 1; for (let k = 0; k < 18; k++) { const m = (a + b) / 2, q = crownAt(u, m); if (q.ht - q.y0 < hh) a = m; else b = m; } return crownAt(u, (a + b) / 2); };   // the crown's point at a height over the band
  const arch = (th, hh, ri) => { const a = Math.atan2(Math.sin(th - Math.PI), Math.cos(th - Math.PI)) * ri / OA, b = hh / OH; return a * a + b * b; };
  const crown = uvg(paramGeo(NU, NV, (u, v0) => {
    const { th, ps, ph, pu, seam, front, v, s, y0, ri, r, ht } = crownAt(u, 1 - v0); inside.push(arch(th, ht - y0, ri) < 1);
    const stitch = gs(seam - 0.045, 0.008) + gs(seam - 0.075, 0.008), edge = gs(v * (YT - y0) - 0.011, 0.0016);   // two rows of stitches beside each seam; one round the crown a centimetre above its edge
    const eye = gs(pu - 0.5, 0.03 / Math.max(0.3, s)) * gs(v - 0.72, 0.022);   // the eyelet: a small stitched hole near the top of each panel
    let k = 1 - 0.2 * gs(seam, 0.012) * sm(0.03, 0.12, v) - 0.08 * stitch * sm(0.05, 0.15, v) * (1 - sm(0.9, 0.97, v)) - 0.12 * edge - 0.55 * eye + 0.05 * (hash3(u * 60, v * 30, 1) - 0.5) - 0.06 * gs(v - 1, 0.1) + 0.05 * Math.sin(Math.PI * pu) * sm(0.1, 0.6, v) - 0.07 * (1 - sm(0.0, 0.3, v));   // (each panel's middle catches a little more light than its seams; the lower crown a little darker, worn)
    k *= 1 - 0.14 * gs(Math.cos(th) + 1, 0.35) * sm(0.55, 0.95, Math.cos(ph) + 0.2) * sm(0.0, 0.35, 1 - v);   // (the back's opening over the strap shades a little)
    return [-Math.sin(ps) * r, ht, Z0 - Math.cos(ps) * r, ...col(k)]; }), 58, 15, NU, NV);
  { const ix = crown.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) if (inside[ix[i]] + inside[ix[i + 1]] + inside[ix[i + 2]] < 2) keep.push(ix[i], ix[i + 1], ix[i + 2]); crown.setIndex(keep); }   // the opening (faces with two corners in the arch go)
  out.push(crown);
  // what shows through the opening: the wearer's hair (the hair inside a cap is not drawn, so the opening showed bare scalp), a surface 6 mm inside the crown in the hair's colour
  const HC = new THREE.Color(hairC); out.push(uvg(paramGeo(16, 8, (t, w) => { const th = Math.PI + (t * 2 - 1) * (OA + 0.004) / rIn(Math.PI + turn), hh = w * (OH + 0.004), q2 = vAtH(th / (Math.PI * 2), hh), rr = q2.r - 0.006, k = 0.75 + 0.2 * hash3(t * 40, w * 40, 5);
    return [-Math.sin(q2.ps) * rr, q2.ht, Z0 - Math.cos(q2.ps) * rr, HC.r * k, HC.g * k, HC.b * k]; }, false), 7, 5, 16, 8, false));
  // the opening's binding: a strip of the same cloth 1.2 cm wide over its cut edge (it covers the faces' steps), from the band on one side over the top to the band on the other
  out.push(uvg(paramGeo(40, 2, (t, w) => { const f = t * Math.PI, grow = (w - 0.5) * 0.012, ri0 = rIn(Math.PI + turn), A = OA + grow, H = OH + grow, th = Math.PI + Math.cos(f) * A / ri0, hh = Math.max(0, Math.sin(f) * H), q = vAtH(th / (Math.PI * 2), hh), rr = q.r + 0.0022 * (1 - 0.6 * Math.abs(w - 0.5) * 2);
    return [-Math.sin(q.ps) * rr, q.ht, Z0 - Math.cos(q.ps) * rr, ...col(0.78 - 0.08 * gs(w - 0.5, 0.2))]; }, false), 14, 1.2, 40, 2, false));
  // the band: a strip of the same cloth round the edge, 9 mm tall, nearly flush (proud, it read as a hard hat's ledge), stitched along its top
  out.push(uvg(paramGeo(NU, 3, (u, v0) => { const v = 1 - v0, ps = u * Math.PI * 2 + turn, st = gs(Math.cos(u * Math.PI * 2) + 1, 0.12), r = rIn(ps) * (1.004 + 0.012 * st), y = yb(ps) - 0.0005 - 0.003 * st + v * (0.009 + 0.008 * st), k = 0.93 - 0.04 * (1 - v) - 0.14 * gs(v - 0.85, 0.1) - 0.12 * st; return [-Math.sin(ps) * r, y, Z0 - Math.cos(ps) * r, ...col(k)]; }), 58, 1, NU, 3));
  // the brim: a crescent from the band at the front, 7.2 cm out at its middle, tapering to nothing into the band at both sides (its ends met the head as a 4 mm
  // stub dropped 3 cm: a chopped vertical edge); it falls away in proportion to how far out it reaches (more at the sides: the curve of a worn brim), so its
  // lip stays above the brows everywhere (Ricky's sideways brim came down over his eye, the boss's over his lids). Top (sd 1) and the darker underside, 4 mm apart
  const BW = 1.15, Lb = (b) => { const t = Math.min(1, Math.abs(b) / BW), q = 1 - t * t; return 0.072 * Math.pow(q, 1.25) * (1 + 0.6 * t * t); },
    brimAt = (b, v, sd) => { const ps = turn + b, t = b / BW, ri = rIn(ps) * 0.996, L = Lb(b), rr = ri + L * v, y = yb(ps) + 0.0025 - L * v * (0.11 + 0.3 * t * t) - 0.07 * L * v * v + sd * 0.002 * (1 - 0.5 * t * t * t * t); return [-Math.sin(ps) * rr, y, Z0 - Math.cos(ps) * rr]; };
  for (const sd of [1, -1]) { const g = uvg(paramGeo(48, 10, (u, v) => { const b = (u * 2 - 1) * BW, p = brimAt(b, v, sd), k = sd > 0 ? 1 - 0.16 * [0.3, 0.48, 0.66, 0.84].reduce((a, q) => a + gs(v - q, 0.02), 0) - 0.2 * gs(v - 0.955, 0.015) - 0.06 * gs(v - 1, 0.04) : 0.6 - 0.1 * gs(v - 0.955, 0.02); return [...p, ...col(k)]; }, false), 22, 7, 48, 10, false);
    if (sd < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); } out.push(g); }   // (the underside faces down)
  out.push(uvg(paramGeo(48, 1, (u, v) => { const b = (u * 2 - 1) * BW, p = brimAt(b, 1, 0); p[1] += (v - 0.5) * 0.004; return [...p, ...col(0.68)]; }, false), 22, 0.4, 48, 1, false));   // its edge, bound in the same cloth
  out.push(uvg(paramGeo(12, 6, (u, v) => { const th = u * Math.PI * 2, ph = v * Math.PI / 2; return [Math.sin(th) * Math.sin(ph) * 0.011, YT - 0.002 + Math.cos(ph) * 0.004, Z0 + Math.cos(th) * Math.sin(ph) * 0.011, ...col(0.86)]; }), 3, 1, 12, 6));   // the covered button on top
  return out;
}
// a soft bread bun half, standing beside the head: crust browned where the oven reached it, the cut face pale crumb turned to the head
function bunHalf(c, sd) {
  const C = new THREE.Color(c), crust = new THREE.Color('#a8602a'), crumb = new THREE.Color(c).lerp(new THREE.Color('#fbeacb'), 0.6), o = new THREE.Color();
  return paramGeo(32, 20, (u, v) => {
    const th = u * Math.PI * 2, ph = v * Math.PI, sx = Math.sin(ph) * Math.sin(th), sz = Math.sin(ph) * Math.cos(th), sy = Math.cos(ph), lump = 1 + 0.035 * Math.sin(th * 3 + v * 5) * Math.sin(ph) + 0.02 * (hash3(u * 9, v * 9, sd) - 0.5);
    let x = sx * 0.06 * lump, z = sz * 0.085 * lump, y = sy * 0.16 * (1 - 0.12 * sy * sy); const cut = -sd * x > 0.022;   // (the side towards the head is sliced flat)
    if (cut) x = -sd * 0.022 + (x + sd * 0.022) * 0.12;
    const ex = sm(-0.2, 0.9, sd * sx * 0.7 + sy * 0.5 + 0.2), k = 0.92 + 0.12 * hash3(u * 23, v * 17, 3 + sd);
    if (cut) o.copy(crumb).multiplyScalar(0.95 + 0.08 * hash3(u * 31, v * 29, sd)); else o.copy(C).lerp(crust, 0.78 * ex).multiplyScalar(k);
    return [x, y, z, o.r, o.g, o.b]; });
}
// fur: shells over a shape, each a little further out and thinner (alpha-tested noise), darker at the root and lighter at the tips, so a fur hat reads as fur and not as a cap
let furTex = null, furMat = null;
function furShells(geos, c, n = 9, h = 0.011) {
  if (!furTex) { const N = 64, d = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { const v = Math.floor(Math.pow(hash3(i % N, Math.floor(i / N), 7.3), 0.8) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    furTex = new THREE.DataTexture(d, N, N); furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping; furTex.repeat.set(14, 7); furTex.magFilter = THREE.NearestFilter; furTex.minFilter = THREE.LinearMipmapLinearFilter; furTex.generateMipmaps = true; furTex.needsUpdate = true;
    furMat = litPatch(new THREE.MeshLambertMaterial({ vertexColors: true, alphaMap: furTex, alphaTest: 0.5, side: THREE.DoubleSide }), 'body'); }
  const C = new THREE.Color(c), out = []; for (const g0 of geos) { const g = g0.index ? g0.toNonIndexed() : g0.clone(); if (!g.attributes.normal) g.computeVertexNormals(); const P = g.attributes.position, Nn = g.attributes.normal, m = P.count;
    for (let k = 1; k <= n; k++) { const t = k / n, pos = new Float32Array(m * 3), col = new Float32Array(m * 4), lv = 0.62 + 0.55 * t, a = 1.9 - 1.25 * t;   // (pass where noise * a > 0.5: every texel at the root, the longest hairs only at the tips)
      for (let i = 0; i < m; i++) { const dd = h * t * (0.75 + 0.5 * hash3(P.getX(i) * 50, P.getY(i) * 50, P.getZ(i) * 50)); pos[i * 3] = P.getX(i) + Nn.getX(i) * dd; pos[i * 3 + 1] = P.getY(i) + Nn.getY(i) * dd - 0.003 * t * t; pos[i * 3 + 2] = P.getZ(i) + Nn.getZ(i) * dd; col[i * 4] = Math.min(1, C.r * lv); col[i * 4 + 1] = Math.min(1, C.g * lv); col[i * 4 + 2] = Math.min(1, C.b * lv); col[i * 4 + 3] = a; }
      const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.BufferAttribute(pos, 3)); s.setAttribute('normal', Nn.clone()); s.setAttribute('uv', g.attributes.uv.clone()); s.setAttribute('color', new THREE.BufferAttribute(col, 4)); out.push(s); } }
  return out.length ? new THREE.Mesh(mergeFlat(out), furMat) : null;
}
function mergeFlat(gs0) { let n = 0; for (const g of gs0) n += g.attributes.position.count; const names = Object.keys(gs0[0].attributes), A = {}; for (const k of names) A[k] = new Float32Array(n * gs0[0].attributes[k].itemSize);
  let o = 0; for (const g of gs0) { for (const k of names) A[k].set(g.attributes[k].array, o * g.attributes[k].itemSize); o += g.attributes.position.count; } const g = new THREE.BufferGeometry(); for (const k of names) g.setAttribute(k, new THREE.BufferAttribute(A[k], gs0[0].attributes[k].itemSize)); return g; }

// joke agents keep their signature headgear, worn over the soldier's helmet (local origin = the head bone)
let hatMat = null, capM = null, capK = -1;
const capMat = () => { const k = peopleTier().shade; if (capM && capK === k) return capM; capK = k; capM = litPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.15, normalMap: clothWeave('twill'), normalScale: new THREE.Vector2(0.9, 0.9), side: THREE.DoubleSide }), 'body');
  // the twill's ribs (16 a centimetre) fade out once a pixel spans a third of one: finer than that the picture cannot hold them and they beat into rings (moire) across the crown
  const lit = capM.onBeforeCompile, key = capM.customProgramCacheKey(); capM.extensions = { ...(capM.extensions || {}), derivatives: true };
  capM.onBeforeCompile = (sh, r) => { lit(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - smoothstep(0.3, 0.7, 16.0 * max(length(dFdx(vNormalMapUv)), length(dFdy(vNormalMapUv)))));')); };
  capM.customProgramCacheKey = () => key + '|capTwill'; return capM; };   // (double-sided: the inside of the crown shows through the opening at the back)   // cotton twill: matte, the fine diagonal ribs catch the light (it was one smooth colour, a plastic shell)
function mergeParts(list) { let n = 0; for (const p of list) n += p.attributes.position.count; const A = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), uv: new Float32Array(n * 2) }; let o = 0;
  for (const p of list) { const k = p.attributes.position.count; for (const [nm, w] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) if (p.attributes[nm]) A[nm].set(p.attributes[nm].array, o * w); o += k; }
  const g = new THREE.BufferGeometry(); for (const [nm, w] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) g.setAttribute(nm, new THREE.BufferAttribute(A[nm], w)); return g; }
function hat(head, L, onHead = false, personHead = false) {   // onHead: on a bare human head (the face must stay open), not over the soldier's helmet
  if (!hatMat) hatMat = litPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'body');
  const c = L.hatColor || '#333', parts = [], extra = [];
  const add = (geo, col, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    geo.applyMatrix4(_m.compose(_v.set(x, y, z), _q.setFromEuler(new THREE.Euler(rx, ry, rz)), _s.set(sx, sy, sz)));
    const n = geo.attributes.position.count, cc = new THREE.Color(col), arr = new Float32Array(n * 3); { const lum = 0.2126 * cc.r + 0.7152 * cc.g + 0.0722 * cc.b; if (lum > 0.6) cc.multiplyScalar(0.6 / lum); }   // (white hats glowed in sun, like white cloth: people.js WHITE_MAX)
    const vc = geo.attributes.vcol; if (vc) { const k = cc.r + cc.g + cc.b > 0 ? 1 : 1; for (let i = 0; i < n; i++) { const lum = 0.2126 * vc.getX(i) + 0.7152 * vc.getY(i) + 0.0722 * vc.getZ(i), q = lum > 0.6 ? 0.6 / lum : k; arr[i * 3] = vc.getX(i) * q; arr[i * 3 + 1] = vc.getY(i) * q; arr[i * 3 + 2] = vc.getZ(i) * q; } geo.deleteAttribute('vcol'); }   // (its own colours per vertex: seams, stitching, crust)
    else for (let i = 0; i < n; i++) arr.set([cc.r, cc.g, cc.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); parts.push(geo.index ? geo.toNonIndexed() : geo);
  };
  switch (L.hat) {
    case 'bun': if (personHead) { for (const sd of [-1, 1]) add(bunHalf(c, sd), c, sd * 0.118, 0.17, 0.012, 0, 0, -sd * 0.07); break; }   // a soft bread roll each side of the hood, cut face in, stopping above the shoulders (they were two capsules as tall as the head)
      add(new THREE.CapsuleGeometry(0.075, 0.24, 3, 8), c, -0.14, 0.14, 0, 0, 0, 0.1, 1, 1, 0.8); add(new THREE.CapsuleGeometry(0.075, 0.24, 3, 8), c, 0.14, 0.14, 0, 0, 0, -0.1, 1, 1, 0.8); break;
    case 'swirl': if (personHead) {   // on a person in the onesie: a soft brown swirl sewn on top of the hood, in three plump turns and a curled tip, sitting down on the crown
        for (let k = 0; k < 3; k++) add(new THREE.TorusGeometry(0.074 - k * 0.02, 0.03 - k * 0.006, 10, 24), c, 0, PM.crown + 0.012 + k * 0.042, 0.012 - k * 0.004, Math.PI / 2, 0, k * 0.6);
        add(new THREE.ConeGeometry(0.022, 0.06, 12), c, 0.005, PM.crown + 0.15, 0.004, 0, 0, -0.35); break; }
      for (let k = 0; k < 3; k++) add(new THREE.TorusGeometry(0.11 - k * 0.028, 0.048 - k * 0.009, 6, 14), c, 0, 0.3 + k * 0.07, 0, Math.PI / 2); add(new THREE.ConeGeometry(0.035, 0.09, 8), c, 0.01, 0.52, 0); break;
    case 'curlers': if (personHead) {   // rollers set in rows over the skull, each with its hair wound round it (they were five loose bars floating over the head)
        const hc = (L.person && L.person.tint && L.person.tint.hair) || (L.face && L.face.hairColor) || '#cfcfd4', R = 0.129;
        for (const [ph, ths] of [[-0.86, [-0.4, 0.4]], [-0.26, [-0.8, 0, 0.8]], [0.36, [-0.8, 0, 0.8]], [0.98, [-0.4, 0.4]]]) for (const th of ths) for (const [rr, len, col] of [[0.018, 0.07, c], [0.0225, 0.05, hc]]) {
          const g = new THREE.CylinderGeometry(rr, rr, len, 14); g.rotateZ(Math.PI / 2); g.translate(0, R, 0); g.rotateZ(-th); g.rotateX(ph); add(g, col, 0, 0.212, 0); }
        break; }
    case 'curlers': for (let k = 0; k < 5; k++) add(new THREE.CylinderGeometry(0.026, 0.026, 0.1, 8), c, -0.09 + k * 0.045, 0.3, 0.01 - (k % 2) * 0.04, Math.PI / 2); break;
    case 'beak': if (personHead) { add(new THREE.ConeGeometry(0.026, 0.085, 12), c, 0, PM.brow - 0.004, PM.front - 0.03, -Math.PI / 2 - 0.25, 0, 0, 1, 1, 0.7); add(new THREE.SphereGeometry(0.026, 12, 8), '#e8e2d8', 0, PM.brow + 0.01, PM.front - 0.004, 0, 0, 0, 1.1, 0.6, 0.6); break; }   // a felt beak sewn on the hood's brow, over the face (the pale cere above it)
      add(new THREE.ConeGeometry(0.045, 0.16, 8), c, 0, 0.13, -0.17, -Math.PI / 2); break;
    case 'stem': if (personHead) { add(new THREE.CylinderGeometry(0.014, 0.02, 0.09, 10), c, 0.008, PM.crown + 0.04, 0.008, 0, 0, -0.25); add(new THREE.SphereGeometry(0.016, 8, 6), '#2a1a0a', 0.02, PM.crown + 0.085, 0.008); break; }   // the banana's stem, stuffed felt, on the hood's crown
      add(new THREE.CylinderGeometry(0.016, 0.022, 0.12, 6), c, 0.01, 0.33, 0, 0, 0, -0.2); break;
    case 'mullet': add(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), c, 0, onHead ? 0.25 : 0.2, 0.01, 0, 0, 0, onHead ? 0.9 : 1, onHead ? 0.8 : 1, 1); add(new THREE.BoxGeometry(0.2, 0.2, 0.06), c, 0, 0.05, 0.12); break;   // business up front, party in the back
    case 'headset': if (personHead) {   // on a person's head, at its own measure (ears 9.9 cm out, 20.5 cm above this group's origin and 2 cm forward; hair to 35 cm): a padded band over the crown, two cups on the ears, a short boom to the mouth
        const ex = 0.097, ey = 0.205, ez = -0.02, a = ex + 0.022, top = 0.35, b = top - (ey + 0.02), acc = L.body || '#3a8a2a', pad = '#' + new THREE.Color(c).lerp(new THREE.Color('#555'), 0.35).getHexString();
        const at = (t) => [a * Math.cos(t), ey + 0.02 + b * Math.sin(t)], N = 14, t0 = 0.2;
        for (let k = 0; k < N; k++) { const ta = t0 + (Math.PI - 2 * t0) * k / N, tb = t0 + (Math.PI - 2 * t0) * (k + 1) / N, A = at(ta), Bq = at(tb), len = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]), ang = Math.atan2(Bq[1] - A[1], Bq[0] - A[0]), mid = Math.abs((ta + tb) / 2 - Math.PI / 2) < 0.62;
          add(new THREE.BoxGeometry(len * 1.12, 0.006, 0.026), c, (A[0] + Bq[0]) / 2, (A[1] + Bq[1]) / 2, ez, 0, 0, ang);                                                                      // the band
          if (mid) add(new THREE.BoxGeometry(len * 1.1, 0.009, 0.032), pad, (A[0] + Bq[0]) / 2 * 0.955, ey + 0.02 + ((A[1] + Bq[1]) / 2 - ey - 0.02) * 0.955, ez, 0, 0, ang); }   // its cushion, on the hair
        for (const sd of [-1, 1]) {
          add(new THREE.BoxGeometry(0.006, 0.06, 0.012), c, sd * (a + 0.001), ey + 0.03, ez);                                                 // the slider the cup hangs from
          add(new THREE.CylinderGeometry(0.037, 0.043, 0.024, 18), c, sd * (ex + 0.022), ey, ez, 0, 0, sd * -Math.PI / 2, 1.14, 1, 1);        // the cup's shell, taller than wide
          add(new THREE.CylinderGeometry(0.024, 0.026, 0.004, 16), acc, sd * (ex + 0.035), ey, ez, 0, 0, sd * -Math.PI / 2, 1.14, 1, 1);      // its cap, in the wearer's colour
          add(new THREE.TorusGeometry(0.029, 0.012, 8, 18), pad, sd * (ex + 0.004), ey, ez, 0, Math.PI / 2, 0, 1, 1.14, 1); }                 // the ear cushion
        { const A = new THREE.Vector3(-(ex + 0.02), ey - 0.03, ez - 0.03), Bq = new THREE.Vector3(-0.058, 0.146, -0.152), d = Bq.clone().sub(A), boom = new THREE.CylinderGeometry(0.0032, 0.0032, d.length(), 6);
          boom.applyMatrix4(new THREE.Matrix4().compose(A.clone().add(Bq).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1))); add(boom, c, 0, 0, 0);
          add(new THREE.SphereGeometry(0.0095, 10, 8), pad, Bq.x, Bq.y, Bq.z, 0, 0.5, 0, 1, 1, 1.5); }                                        // the microphone's foam, beside the mouth
        break; }
      add(new THREE.TorusGeometry(0.135, 0.014, 6, 16, Math.PI), c, 0, 0.18, 0); for (const sd of [-1, 1]) add(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 12), c, sd * 0.135, 0.13, 0, 0, 0, Math.PI / 2); add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), c, -0.11, 0.08, -0.08, 0.9, 0, 0); break;
    case 'toque': if (L.ushanka && personHead) {   // the fur hat on a person's head, at its own measure (see 'cap'): a round crown down to a finger above the brows, the flaps turned up all round as one soft roll, the ear flaps tied up on top, a brass badge; fur shells over all of it (furShells)
        const dk = '#' + new THREE.Color(c).multiplyScalar(0.62).getHexString(), base = [];
        const sh = (geo, x, y, z, rx, ry, rz, sx, sy, sz) => { add(geo.clone(), dk, x, y, z, rx, ry, rz, sx, sy, sz); geo.applyMatrix4(_m.compose(_v.set(x, y, z), _q.setFromEuler(new THREE.Euler(rx, ry, rz)), _s.set(sx, sy, sz))); base.push(geo); };
        sh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, 0.268, -0.03, 0, 0, 0, 0.094, 0.094, 0.116);
        sh(new THREE.TorusGeometry(1, 0.2, 10, 28), 0, 0.293, -0.03, Math.PI / 2, 0, 0, 0.093, 0.118, 0.13);   // the roll: 2 cm thick, from the brows' height to the top of the forehead
        for (const sd of [-1, 1]) sh(new THREE.SphereGeometry(1, 12, 8, sd > 0 ? Math.PI - 0.6 : -0.6, 1.2, 0.22, 0.95), 0, 0.268, -0.03, 0, 0, 0, 0.094 * 1.1, 0.094 * 1.05, 0.116 * 1.08);   // the ear flaps, folded up over the crown's sides to meet at the top   // the ear flaps, folded up over the crown
        add(new THREE.SphereGeometry(1, 8, 6), '#3a2a1c', 0, 0.36, -0.03, 0, 0, 0, 0.012, 0.006, 0.01);   // the tie on top
        add(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 10), '#a8843a', 0, 0.29, -0.181, Math.PI / 2);   // the badge, on the fur
        extra.push(furShells(base, c)); break; }
      if (L.ushanka && onHead) {   // a fur hat: a low crown, the flaps folded up all round and tied on top, a brass badge
        const fur = '#' + new THREE.Color(c).multiplyScalar(1.28).getHexString();
        add(new THREE.SphereGeometry(0.125, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.5), c, 0, 0.222, 0, 0, 0, 0, 0.97, 0.74, 1.1);
        add(new THREE.CylinderGeometry(0.131, 0.127, 0.062, 16, 1, true), fur, 0, 0.243, 0, 0, 0, 0, 0.97, 1, 1.1);
        for (const sd of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.075, 0.1), fur, sd * 0.118, 0.262, 0.012, 0, 0, sd * -0.1);   // the ear flaps, turned up
        add(new THREE.BoxGeometry(0.1, 0.07, 0.022), fur, 0, 0.262, -0.137, -0.08);                                             // the front flap
        add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 10), '#b08a3a', 0, 0.262, -0.151, Math.PI / 2);                     // the badge
        break; }
      if (personHead) {   // a chef's toque on a person's head: a straight band round the brow, the tall crown swelling out above it in soft pleats and domed over (one smooth shape with its folds in it, darker in each fold)
        const pr = [[0.098, 0.232], [0.1, 0.236], [0.1, 0.3], [0.098, 0.306], [0.104, 0.32], [0.118, 0.37], [0.13, 0.43], [0.136, 0.47], [0.132, 0.5], [0.116, 0.53], [0.08, 0.55], [0.035, 0.558], [0.001, 0.56]], C2 = new THREE.Color(c);
        const at = (t) => { const f = t * (pr.length - 1), i0 = Math.min(pr.length - 2, Math.floor(f)), w = f - i0; return [pr[i0][0] + (pr[i0 + 1][0] - pr[i0][0]) * w, pr[i0][1] + (pr[i0 + 1][1] - pr[i0][1]) * w]; };
        add(paramGeo(64, 36, (u, v) => { const [r0, y] = at(v), th = u * Math.PI * 2, pl = sm(0.31, 0.36, y) * (1 - sm(0.5, 0.545, y)), wv = Math.cos(th * 18 + 0.4 * Math.sin(th * 3)), r = r0 * (1 + 0.03 * pl * wv) + 0.004 * (1 - pl) * sm(0.5, 0.56, y) * Math.sin(th * 7), k = 1 - 0.16 * pl * Math.max(0, -wv) - 0.06 * gs(y - 0.306, 0.006) + 0.03 * (hash3(u * 30, v * 30, 2) - 0.5);
          return [Math.sin(th) * r, y, Math.cos(th) * r, C2.r * k, C2.g * k, C2.b * k]; }), c, 0, -0.03, 0.005, 0, 0, 0, 0.88, 0.93, 0.94);
        break; }
      add(new THREE.CylinderGeometry(0.115, 0.1, 0.12, 14), c, 0, 0.3, 0); add(new THREE.SphereGeometry(0.14, 14, 9), c, 0, 0.4, 0, 0, 0, 0, 1, 0.6, 1); break;   // tall chef's hat
    case 'bob': if (onHead) {   // a shell of hair open at the face (the opening is 46 degrees either side of straight ahead), with its inside closed so no gap shows at the cheeks
        const shell = () => new THREE.SphereGeometry(0.15, 16, 10, Math.PI * 1.5 + 0.8, Math.PI * 2 - 1.6, 0, Math.PI * 0.74);
        add(shell(), c, 0, 0.16, 0.03, 0, 0, 0, 0.84, 1, 0.98); add(shell(), '#' + new THREE.Color(c).multiplyScalar(0.45).getHexString(), 0, 0.16, 0.03, 0, 0, 0, -0.82, 0.985, 0.96);
        add(new THREE.SphereGeometry(0.128, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.36), c, 0, 0.17, 0.02, 0, 0, 0, 0.98, 1, 1.12);   // the crown, closed over the forehead
      } else add(new THREE.SphereGeometry(0.15, 14, 10), c, 0, 0.16, 0.025, 0, 0, 0, 1.05, 1, 1.05); if (!onHead) add(new THREE.BoxGeometry(0.2, 0.05, 0.06), c, 0.03, 0.24, -0.11, 0, 0, -0.25); break;   // can I speak to your manager
    case 'dunce': if (personHead) { const hy = duncePos(L); add(new THREE.ConeGeometry(0.086, 0.36, 32, 1, true), c, 0, hy + 0.18, 0.015, -0.08); add(new THREE.TorusGeometry(0.085, 0.01, 8, 32), '#e8b820', 0, hy + 0.002, 0.0, Math.PI / 2 - 0.08); break; }   // a paper dunce cap perched on the hair, tipped back a little
      add(new THREE.ConeGeometry(0.125, 0.52, 16), c, 0, 0.47, 0.01); add(new THREE.TorusGeometry(0.122, 0.018, 6, 18), '#e8b820', 0, 0.22, 0.01, Math.PI / 2);   // hazmat hood visor + a dunce cap; purely cosmetic (hitboxes are fixed boxes in weapons.js)
      add(new THREE.BoxGeometry(onHead ? 0.17 : 0.2, onHead ? 0.07 : 0.09, 0.03), '#1c2a30', 0, onHead ? 0.195 : 0.14, onHead ? -0.128 : -0.155); break;
    case 'cone': add(new THREE.ConeGeometry(0.11, 0.32, 28), c, 0, 0.38, 0); add(new THREE.CylinderGeometry(0.08, 0.09, 0.03, 28), '#ffffff', 0, 0.36, 0); add(new THREE.BoxGeometry(0.26, 0.02, 0.26), c, 0, 0.22, 0); break;
    case 'beret': add(new THREE.SphereGeometry(0.14, 28, 14), c, 0.02, 0.29, 0, 0, 0, 0.18, 1.12, 0.32, 1.1); break;
    case 'shemagh': if (L.plain) break; add(new THREE.SphereGeometry(0.15, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), c, 0, 0.17, 0.005, 0, 0, 0, 1.04, 1, 1.06); add(new THREE.BoxGeometry(0.25, 0.085, 0.07), c, 0, 0.075, -0.115); add(new THREE.BoxGeometry(0.13, 0.2, 0.03), c, 0.02, 0.0, 0.13, 0.25, 0, 0.1); break;   // head wrap, face cloth, tail down the back
    case 'helmet': if (L.plain && !L.human) break; add(new THREE.SphereGeometry(0.155, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), c, 0, 0.17, 0.01, 0, 0, 0, 1.06, 0.92, 1.12); add(new THREE.CylinderGeometry(0.165, 0.17, 0.03, 16), c, 0, 0.17, 0.01, 0, 0, 0, 1, 1, 1.08);
      if (L.visor) add(new THREE.BoxGeometry(0.23, 0.07, 0.025), '#0e1014', 0, 0.13, -0.16, 0.12); break;
    case 'cap': if (personHead) {   // on a person's head, to that body's measure (CAP_FIT): six cotton panels sitting down on the head, a curved stitched brim. capTurn: worn turned (radians; Ricky's sits sideways)
        const pn = L.person && (L.person.n || L.person), cp = capParts(c, L.capTurn || 0, CAP_FIT[pn] || CAP_FIT0, (L.person && L.person.tint && L.person.tint.hair) || (L.face && L.face.hairColor) || '#1a1614');
        if (peopleTier().shade > 1) { const n0 = parts.length; for (const g of cp) add(g, c, 0, 0, 0); extra.push(new THREE.Mesh(mergeParts(parts.splice(n0)), capMat())); }   // top tiers: matte cotton with a twill weave in its own material (the hats' shared one has no texture to carry it)
        else for (const g of cp) add(g, c, 0, 0, 0);
        break; }
      add(new THREE.SphereGeometry(0.135, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), c, 0, 0.22, 0); add(new THREE.CylinderGeometry(0.1, 0.1, 0.014, 14), c, 0, 0.26, -0.11, 0, 0, 0, 1.05, 1, 1.1); break;
    default: break;
  }
  if (L.eyes && personHead) for (const sd of [-1, 1]) { add(new THREE.SphereGeometry(0.027, 14, 10), '#f4f4f0', sd * 0.046, PM.brow + 0.03, PM.front + 0.006, 0, 0, 0, 1, 1, 0.55); add(new THREE.SphereGeometry(0.012, 10, 7), '#111111', sd * 0.046 + sd * 0.004, PM.brow + 0.024, PM.front - 0.008, 0, 0, 0, 1, 1, 0.5); }   // two googly felt eyes on the hood above the face (a kigurumi's, not the wearer's)
  else if (L.eyes && onHead) for (const sd of [-1, 1]) { add(new THREE.SphereGeometry(0.036, 10, 7), '#ffffff', sd * 0.046, 0.278, -0.098); add(new THREE.SphereGeometry(0.017, 8, 5), '#111111', sd * 0.046, 0.274, -0.131); }
  else if (L.eyes) for (const sd of [-1, 1]) { add(new THREE.SphereGeometry(0.04, 10, 7), '#ffffff', sd * 0.05, 0.15, -0.13); add(new THREE.SphereGeometry(0.019, 8, 5), '#111111', sd * 0.05, 0.15, -0.168); }
  for (const m of extra) if (m) head.add(m);
  if (!parts.length) return;
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { if (!p.attributes.normal) p.computeVertexNormals(); const k = p.attributes.position.count; /* each shape keeps its own round normals: recomputed corner by corner, every hat was a faceted block */ pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); col.set(p.attributes.color.array, o * 3); o += k; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  head.add(new THREE.Mesh(g, hatMat));
  if (L.hat === 'dunce') head.add(betaTag(personHead ? duncePos(L) : null));
}
// "BETA" on the front of the dunce cap
let betaMat = null;
const duncePos = (L) => PM.hair - (L.person && /^woman/.test(L.person.n || L.person) ? 0.1 : 0.03);   // where the paper cap's rim sits on a person's hair (a woman's head is smaller)
let betaLit = null;
function betaTag(hy = null) {
  if (hy !== null) {   // on a person's cap: a small paper label on the cone's own slope, lit like the cap
    if (!betaLit) { betaTag(); betaLit = litPatch(new THREE.MeshLambertMaterial({ map: betaMat.map, side: THREE.DoubleSide }), 'dyn'); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), betaLit); m.position.set(0, hy + 0.06, -0.07); m.rotation.order = 'YXZ'; m.rotation.set(-0.31, Math.PI, 0); return m; }
  if (!betaMat) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d');
    x.fillStyle = '#f4f0e6'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#c81e1e'; x.font = '900 46px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('BETA', 64, 34);
    betaMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, side: THREE.DoubleSide });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.085), betaMat);
  m.position.set(0, 0.35, -0.098); m.rotation.order = 'YXZ'; m.rotation.set(-0.235, Math.PI, 0);   // faces forward (-z), leaning back with the cone
  return m;
}

// ---- bought gear: kevlar (a plate carrier) and a helmet, shown only while the player has them ----
export function setGear(r, armor, helmet) { if (!r || !r.chest) return; if (r.model) return; r.vest.visible = armor > 0 && !r.human;   // a real operator already wears his plate carrier and helmet
    // the human has its own plate carrier
   r.chest.visible = armor > 0 || !!r.bomb || !!r.chain || !!r.carrier; r.helm.visible = !!helmet && armor > 0 && !r.human;
  if (r.humanHelm) r.humanHelm.visible = r.humanHelm.userData.worn || (!!helmet && armor > 0 && !r.ownHat); }   // a story character keeps their own hat
let gearMat = null;
function rbox(w, h, d, rad = 0.012) {   // a box with rounded edges (pads and plates aren't sharp)
  const sh = new THREE.Shape(), x = w / 2 - rad, y = h / 2 - rad;
  sh.moveTo(-x, -h / 2); sh.lineTo(x, -h / 2); sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -y); sh.lineTo(w / 2, y); sh.quadraticCurveTo(w / 2, h / 2, x, h / 2);
  sh.lineTo(-x, h / 2); sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, y); sh.lineTo(-w / 2, -y); sh.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.002, d - rad * 2), bevelEnabled: true, bevelThickness: rad, bevelSize: rad * 0.8, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, -(d - rad * 2) / 2); return g;
}
function gearMesh(parts) {
  if (!gearMat) gearMat = litPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'body');
  let n = 0; const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p)); for (const p of flat) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of flat) { if (!p.attributes.normal) p.computeVertexNormals(); const k = p.attributes.position.count; pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); col.set(p.attributes.color.array, o * 3); o += k; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, gearMat); m.castShadow = true; return m;
}
function painted(geo, col, x, y, z, rx = 0, ry = 0, rz = 0) {
  geo.applyMatrix4(_m.compose(_v.set(x, y, z), _q.setFromEuler(new THREE.Euler(rx, ry, rz)), _s.set(1, 1, 1)));
  const n = geo.attributes.position.count, c = new THREE.Color(col), arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 0.92 + ((i * 7919) % 17) / 170; arr.set([c.r * k, c.g * k, c.b * k], i * 3); }   // a little unevenness: worn fabric, not plastic
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return geo;
}
const GEAR = { black: { cloth: '#202226', dark: '#16171a', strap: '#121315', metal: '#2e3034' }, snow: { cloth: '#c8ccc6', dark: '#9ea29c', strap: '#8a8e88', metal: '#3a3c3a' }, T: { cloth: '#7d6d50', dark: '#4e4433', strap: '#3a3226', metal: '#2a2a28' }, CT: { cloth: '#3f4a3a', dark: '#2a3127', strap: '#22281f', metal: '#1e2124' } };
// local frame: the upper spine bone, rig facing -z; y up
function vestParts(team, C0 = null) {
  const C = C0 || GEAR[team] || GEAR.CT, P = [];
  P.push(painted(rbox(0.3, 0.33, 0.05, 0.018), C.cloth, 0, 0.0, -0.14));            // front plate bag
  P.push(painted(rbox(0.3, 0.34, 0.05, 0.018), C.cloth, 0, 0.0, 0.135));            // back plate bag
  for (const sd of [-1, 1]) {
    P.push(painted(rbox(0.05, 0.19, 0.24, 0.012), C.dark, sd * 0.165, -0.06, 0));   // cummerbund
    P.push(painted(rbox(0.065, 0.025, 0.29, 0.01), C.strap, sd * 0.1, 0.17, 0));    // shoulder straps
    P.push(painted(rbox(0.07, 0.06, 0.05, 0.01), C.dark, sd * 0.13, 0.14, -0.15));  // shoulder pads
  }
  for (const x of [-0.085, 0, 0.085]) {                                              // three rifle mags up front
    P.push(painted(rbox(0.075, 0.115, 0.055, 0.012), C.cloth, x, -0.09, -0.185));
    P.push(painted(rbox(0.078, 0.025, 0.06, 0.008), C.dark, x, -0.025, -0.186));     // the flap
  }
  P.push(painted(rbox(0.2, 0.07, 0.03, 0.01), C.dark, 0, 0.085, -0.172));            // admin pouch
  for (let k = 0; k < 4; k++) P.push(painted(rbox(0.27, 0.008, 0.006, 0.002), C.strap, 0, -0.14 + k * 0.03, -0.167 + (k < 3 ? -0.0 : 0)));   // MOLLE webbing rows
  P.push(painted(rbox(0.07, 0.15, 0.05, 0.012), C.dark, -0.09, 0.02, 0.18));         // radio on the back
  P.push(painted(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 5), C.metal, -0.1, 0.17, 0.19));   // its antenna
  P.push(painted(rbox(0.11, 0.08, 0.04, 0.01), C.cloth, 0.07, -0.08, 0.175));        // hydration / GP pouch
  return P;
}
// local frame: the head bone, the same as the joke hats
function helmetParts(team, C0 = null) {
  const C = C0 || GEAR[team] || GEAR.CT, P = [];
  P.push(painted(new THREE.SphereGeometry(0.162, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.47), C.cloth, 0, 0.165, 0.012));   // the shell (high cut over the ears)
  P.push(painted(new THREE.TorusGeometry(0.16, 0.009, 5, 28), C.dark, 0, 0.17, 0.012, Math.PI / 2));                      // edge trim
  for (const sd of [-1, 1]) P.push(painted(rbox(0.012, 0.035, 0.12, 0.004), C.metal, sd * 0.158, 0.2, 0.01, 0, 0, sd * 0.15));   // side rails
  P.push(painted(rbox(0.05, 0.035, 0.02, 0.006), C.metal, 0, 0.28, -0.135, -0.5));   // NVG shroud
  P.push(painted(rbox(0.07, 0.03, 0.03, 0.006), C.strap, 0, 0.27, 0.15, 0.4));       // counterweight pouch
  P.push(painted(new THREE.TorusGeometry(0.118, 0.006, 4, 16, Math.PI), C.strap, 0, 0.12, 0.0, 0, Math.PI / 2, Math.PI));   // chin strap
  return P;
}
// a suicide vest, the cartoon kind: sticks of dynamite on a harness, wires everywhere, a timer with a red light
// two gold chains for the human body: round the back of the neck, over the collarbones and down onto the chest (measured on
// the body's rest pose; local frame: the upper spine bone at 1.393 m up and 0.037 m back, rig facing -z)
function chainParts(person = false) {
  if (person) {   // on a person (measured on Ricky in his jacket, from the chest bone): the neck is 9 cm higher and 8 cm further forward than the built body's, the jacket's front 6 cm further out
    const P = [], loop = (drop, zf, rad, col) => { const pts = [[0, 0.222, 0.004], [0.066, 0.208, -0.062], [0.066, 0.158, -0.146], [0.04, drop + 0.05, zf + 0.012], [0, drop, zf], [-0.04, drop + 0.05, zf + 0.012], [-0.066, 0.158, -0.146], [-0.066, 0.208, -0.062]].map((q) => new THREE.Vector3(...q));
      P.push(painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5), 56, rad, 5, true), col, 0, 0, 0)); };
    loop(-0.085, -0.24, 0.0062, '#e2b33a'); loop(-0.02, -0.232, 0.0046, '#f0c95a'); P.push(painted(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 14), '#e8bd48', 0, -0.11, -0.243, Math.PI / 2 - 0.05)); return P; }
  const P = [], at = (x, y, z) => new THREE.Vector3(x, y - 1.393, z - 0.037);
  const loop = (drop, zf, rad, col) => {
    const pts = [at(0, 1.532, 0.158), at(0.074, 1.518, 0.078), at(0.07, 1.476, -0.086), at(0.04, drop + 0.045, zf + 0.007), at(0, drop, zf), at(-0.04, drop + 0.045, zf + 0.007), at(-0.07, 1.476, -0.086), at(-0.074, 1.518, 0.078)];
    P.push(painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5), 56, rad, 5, true), col, 0, 0, 0));
  };
  loop(1.355, -0.131, 0.0062, '#e2b33a'); loop(1.415, -0.124, 0.0046, '#f0c95a');
  P.push(painted(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 14), '#e8bd48', 0, 1.33 - 1.393, -0.134 - 0.037, Math.PI / 2 - 0.12));   // the medallion
  return P;
}
function bombVestParts() {
  const P = [];
  for (const sd of [-1, 1]) P.push(painted(rbox(0.045, 0.02, 0.29, 0.006), '#1a1a1a', sd * 0.09, 0.15, 0));   // harness straps
  P.push(painted(rbox(0.36, 0.05, 0.27, 0.01), '#222222', 0, -0.13, 0));                                      // the belt
  for (let k = 0; k < 6; k++) { const x = -0.125 + k * 0.05;
    P.push(painted(new THREE.CylinderGeometry(0.022, 0.022, 0.17, 10), '#c0281e', x, -0.02, -0.15));
    P.push(painted(new THREE.CylinderGeometry(0.023, 0.023, 0.012, 10), '#e8d8b0', x, 0.065, -0.15)); }       // paper ends
  P.push(painted(rbox(0.3, 0.02, 0.02, 0.005), '#3a3a3a', 0, 0.02, -0.17));                                   // tape round the sticks
  P.push(painted(rbox(0.09, 0.06, 0.03, 0.006), '#2a2a2a', 0.0, 0.1, -0.165));                                // the timer
  P.push(painted(rbox(0.06, 0.025, 0.006, 0.002), '#ff2010', 0.0, 0.1, -0.182));                              // its red display
  for (const [c, x] of [['#2a6aff', -0.07], ['#ffd020', 0.07], ['#ff3030', 0.03]]) P.push(painted(new THREE.TorusGeometry(0.05, 0.004, 4, 10, Math.PI), c, x, 0.07, -0.168, 0, 0, Math.PI / 2));
  return P;
}
