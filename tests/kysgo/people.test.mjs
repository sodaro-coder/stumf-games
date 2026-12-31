import { check } from './env.mjs';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
// The built people (kysgo/models/people, made by tools/people/build.mjs): every file of every level of detail is read
// and checked, then one person is put on the game's skeleton and its helper bones are moved.
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K);

export default async function () {
  console.log('people: skin weights, levels of detail, helper bones');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const names = readdirSync(DIR).filter((n) => /^[a-z_]+\.json$/.test(n) && n !== 'used.json').map((n) => n.slice(0, -5)).sort();
  check('twelve people are built', names.length === 12, names.join(' '));
  let badSum = 0, badIdx = 0, badTri = 0, verts = 0, noLevels = [], noRig = [], sizes = [], over = [];
  const BUDGET = [48000, 13500, 4200];   // triangles a person may cost at the full, mid and low level
  for (const n of names) { const m = JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), nb = m.bones.length + (m.helpers || []).length;
    if (!m.rest || m.rest.length !== m.bones.length * 3 || !m.helpers || m.helpers.length !== 24 || m.helpers.some((h) => h.q.length !== 4 || h.a.length !== 3 || !(h.of < m.bones.length) || !(h.p < m.bones.length))) noRig.push(n);
    if (!m.lod || m.lod.length !== 3) { noLevels.push(n); continue; }
    m.lod.forEach((L, lv) => { const f = new URL(L.bin, DIR); if (!existsSync(f) || statSync(f).size !== L.bytes) { noLevels.push(n + ':' + lv); return; }
      const b = readFileSync(f), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); let tris = 0;
      if (L.inv + nb * 64 > ab.byteLength) badIdx++;
      for (const p of L.parts) { const sw = new Uint8Array(ab, p.sw, p.n * 4), si = new Uint8Array(ab, p.si, p.n * 4), ix = p.i32 ? new Uint32Array(ab, p.idx, p.tris * 3) : new Uint16Array(ab, p.idx, p.tris * 3); tris += p.tris; verts += p.n;
        for (let i = 0; i < p.n; i++) { if (sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3] !== 255) badSum++; for (let k = 0; k < 4; k++) if (sw[i * 4 + k] && si[i * 4 + k] >= nb) badIdx++; }
        for (let i = 0; i < ix.length; i++) if (ix[i] >= p.n) badTri++; }
      if (tris !== L.tris) badTri++; if (tris > BUDGET[lv]) over.push(n + ':' + lv + '=' + tris); if (lv === 0) sizes.push([n, tris, m.lod[1].tris, m.lod[2].tris]); }); }
  check('every person carries its own joint places and 24 helper bones', noRig.length === 0, noRig.join(' '));
  check('every person has three levels of detail, each file as long as its list says', noLevels.length === 0, noLevels.join(' '));
  check('the four weight bytes of every vertex of every level add up to exactly 255', badSum === 0 && verts > 300000, badSum + ' of ' + verts);
  check('no vertex is tied to a bone the skeleton lacks, no triangle to a vertex its part lacks', badIdx === 0 && badTri === 0, badIdx + ' ' + badTri);
  check('triangle budgets: full <= 48,000, mid <= 13,500, low <= 4,200', over.length === 0, over.join(' '));
  check('the mid level is under half of the full one and the low level under a sixth', sizes.length === 12 && sizes.every(([, a, b, c]) => b < a * 0.5 && c < a / 6), sizes.map((s) => s.join('/')).join(' '));

  // one person on the game's skeleton
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), PP = await import(new URL('people.js', K));
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/people\/man_tee(\.\d)?\.(json|bin))$/.test(String(u))) return { ok: false };
    const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  let ok = true;
  try { C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); await PP.loadPerson('man_tee', 2); await PP.loadPerson('man_tee', 0); await PP.loadPerson('man_tee', 1); } catch (e) { ok = false; }
  globalThis.fetch = real;
  if (!ok || !C.charsReady() || !PP.personReady('man_tee', 0)) { check('a person loads without a screen', false); return; }
  const look = S.AGENT_BY_ID.a_t_gamer.look, meta = JSON.parse(readFileSync(new URL('man_tee.json', DIR), 'utf8')), lv = PP.personLevels('man_tee');
  check('the three levels report their triangles and that they are loaded', lv.length === 3 && lv.every((l, k) => l.loaded && l.tris === meta.lod[k].tris));
  const drawn = (r) => { let t = 0; r.g.traverse((o) => { if (o.isSkinnedMesh && o.name.startsWith('person_')) t += o.geometry.index.count / 3; }); return t; };
  const r0 = C.makeSoldier({ ...look, lod: 0 }, 'T', true), r1 = C.makeSoldier({ ...look, lod: 1 }, 'T', true), r2 = C.makeSoldier({ ...look }, 'T', false);
  check('look.lod picks the level; a built-quality (weak tier) soldier takes the low one', drawn(r0) === meta.lod[0].tris && drawn(r1) === meta.lod[1].tris && drawn(r2) === meta.lod[2].tris, [drawn(r0), drawn(r1), drawn(r2)].join(' '));
  check('a far soldier costs under 4,200 triangles of body', drawn(r2) <= 4200, String(drawn(r2)));
  const sm = []; r0.g.traverse((o) => { if (o.isSkinnedMesh && o.name.startsWith('person_')) sm.push(o); }); const skel = sm[0].skeleton, B = Object.fromEntries(skel.bones.map((b) => [b.name.replace('mixamorig', ''), b]));
  check('the skeleton is the rig\'s 49 bones and the helpers, one shared by every part', skel.bones.length === 73 && sm.every((m) => m.skeleton.bones.length === 73) && ['LeftArmHalf', 'LeftArmTw0', 'LeftArmTw2', 'RightForeArmHalf', 'RightForeArmTwist2', 'LeftUpLegHalf', 'RightUpLegTw1', 'RightLegHalf'].every((n) => B[n] && B[n].isBone));
  // at rest: as tall as the game's human, soles on the ground, a person's proportions
  r0.g.updateMatrixWorld(true); const v = new THREE.Vector3(), ext = (m) => { let lo = 1e9, hi = -1e9; m.skeleton.update(); const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); } return [lo, hi]; };
  const body = ext(sm.find((m) => m.name === 'person_body')), shoes = ext(sm.find((m) => m.name === 'person_shoes'));
  check('he stands 1.79 m from his soles to the top of his head, as the built human does', Math.abs(body[1] - 1.786) < 0.012 && Math.abs(shoes[0]) < 0.012, body[1].toFixed(3) + ' ' + shoes[0].toFixed(3));
  const wp = (n) => B[n].getWorldPosition(new THREE.Vector3()), H = body[1], d = (a, b) => wp(a).distanceTo(wp(b));
  const prop = { hip: wp('LeftUpLeg').y / H, shoulder: wp('LeftArm').y / H, knee: wp('LeftLeg').y / H, thigh: d('LeftUpLeg', 'LeftLeg') / H, shank: d('LeftLeg', 'LeftFoot') / H, forearm: d('LeftForeArm', 'LeftHand') / H, trunk: (wp('Neck').y - wp('Hips').y) / H };
  check('joint heights and limb lengths are a person\'s (hip 0.53, knee 0.29, shoulder 0.80-0.82, thigh and shank 0.245, forearm 0.146 of his height; trunk 0.29)',
    Math.abs(prop.hip - 0.53) < 0.015 && Math.abs(prop.knee - 0.285) < 0.015 && prop.shoulder > 0.79 && prop.shoulder < 0.825 && Math.abs(prop.thigh - 0.245) < 0.01 && Math.abs(prop.shank - 0.246) < 0.01 && Math.abs(prop.forearm - 0.146) < 0.01 && prop.trunk > 0.28 && prop.trunk < 0.31, JSON.stringify(Object.fromEntries(Object.entries(prop).map(([k, x]) => [k, +x.toFixed(3)]))));
  // helpers follow their limb, whatever moved it
  const arm = B.LeftArm, half = B.LeftArmHalf, q0 = half.userData.q.clone(), ax = half.userData.a.clone(), deg = (a, b) => a.angleTo(b) * 180 / Math.PI, upd = () => r0.g.updateMatrixWorld(true);
  arm.quaternion.copy(q0); upd();
  check('in the pose the body was sculpted in every upper-arm helper is where the arm is', deg(half.quaternion, q0) < 0.1 && [0, 1, 2].every((k) => deg(B['LeftArmTw' + k].quaternion, q0) < 0.1) && half.position.distanceTo(arm.position) < 1e-6);
  arm.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(ax, Math.PI / 2)); upd();
  const tw = [0, 1, 2].map((k) => deg(B['LeftArmTw' + k].quaternion, q0));
  check('an upper arm twisted 90 degrees about its own length: none at the shoulder, 30 and 60 on the way to the elbow', deg(half.quaternion, q0) < 0.2 && tw[0] < 0.2 && Math.abs(tw[1] - 30) < 0.3 && Math.abs(tw[2] - 60) < 0.3, tw.map((x) => x.toFixed(1)).join(' '));
  const perp = new THREE.Vector3(1, 0, 0).cross(ax).normalize(); arm.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(perp, 1.2)); upd();
  check('an upper arm swung 69 degrees: the half-way bone has gone half of it, the twist bones all of it', Math.abs(deg(half.quaternion, q0) - 34.4) < 0.3 && [0, 1, 2].every((k) => deg(B['LeftArmTw' + k].quaternion, arm.quaternion) < 0.2), deg(half.quaternion, q0).toFixed(1));
  arm.quaternion.copy(q0); arm.updateWorldMatrix(true, true); arm.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(perp, 1.0)); half.updateWorldMatrix(true, false);
  check('a helper read without a whole-scene update has still followed (it works itself out in its own updateMatrix)', Math.abs(deg(half.quaternion, q0) - 28.65) < 0.3, deg(half.quaternion, q0).toFixed(1));
  const hand = B.RightHand, t1 = B.RightForeArmTwist1, t2 = B.RightForeArmTwist2, hq = t1.userData.q.clone(), fa = t1.userData.a.clone(), id = new THREE.Quaternion();
  hand.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(fa, 80 * Math.PI / 180)).multiply(hq); upd();
  check('a hand turned 80 degrees about the forearm: the forearm\'s skin turns 40 half-way and 80 at the wrist', Math.abs(deg(t1.quaternion, id) - 40) < 0.3 && Math.abs(deg(t2.quaternion, id) - 80) < 0.3, deg(t1.quaternion, id).toFixed(1) + ' ' + deg(t2.quaternion, id).toFixed(1));
  arm.scale.setScalar(0.001); upd(); check('a limb shrunk away (severed) takes its helpers with it', half.scale.x < 0.01 && B.LeftArmTw1.scale.x < 0.01); arm.scale.setScalar(1);
  // the clips' hip path starts from this body's own hip height
  const rigHips = JSON.parse(readFileSync(new URL('chars.json', K), 'utf8')).characters[0].bones[0].t, idle = r0.act.idle.getClip().tracks.find((t) => /Hips\.position$/.test(t.name)), plain = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_default.look, plain: false, hat: 'balaclava' }, 'T', false).act.idle.getClip().tracks.find((t) => /Hips\.position$/.test(t.name));
  const off = [0, 1, 2].map((k) => idle.values[k] - plain.values[k]), want = [0, 1, 2].map((k) => meta.rest[k] - rigHips[k]);
  check('the clips move a person\'s hips from their own height (the rig stands 5 cm taller in its boots)', idle !== plain && off.every((x, k) => Math.abs(x - want[k]) < 1e-3) && want[2] < -3 && want[2] > -8 && idle.values.length === plain.values.length, want.map((x) => x.toFixed(2)).join(' '));
}
