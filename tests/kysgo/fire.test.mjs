// The firing hand as in real life, on every real gun with a pistol grip (the model files, read without a screen; measured on the posed skin, firemeasure.mjs):
// the palm on the grip, the middle, ring and little fingers wrapped round its front with their ends on the far side, the thumb's end over on the far side; the trigger
// finger on the trigger while the gun is up in the aim, laid along the frame above the guard at the low ready, never standing off the gun. Stock-wrist guns (Nova, MAG-7,
// sawed-off, Zeus: no pistol grip) and the P90 (its grip is the bar between two holes in the stock) keep their own holds and are left out of the wrap.
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
export default async function () {
  console.log('fire: the firing hand wraps the pistol grip, the trigger finger curled on the trigger only in the aim, straight along the frame otherwise');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), PP = await import(new URL('people.js', K)), G = await import(new URL('grasp.js', K)), FM = await import('./firemeasure.mjs');
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
  const GLB = await import(new URL('glb.js', K)); GLB.forgetModels(); M.forgetRealGuns(); M.setModelQuality(1); G.graspSync(true);
  try {
    C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await sleep(20); await PP.loadPerson('man_tee', 0);
    if (!C.charsReady() || !PP.personReady('man_tee', 0)) { check('the person loads without a screen', false); return; }
    const sc = new THREE.Scene(), look = { ...S.AGENT_BY_ID.a_t_gamer.look, lod: 0 }, dt = 1 / 60, mm = (x) => (x * 1000).toFixed(0), rows = [];
    for (const w of D.WEAPONS.filter((x) => M.REAL_GUN[x.id])) { const p = C.makeSoldier({ ...look }, 'T', true); sc.add(p.g); M.setTpGun(p, w.id, null); let gm = null; for (let k = 0; k < 150; k++) { await sleep(10); gm = p.tpGun.children[0]; if (gm && gm.userData.real) break; }
      if (!gm || !gm.userData.hand) { sc.remove(p.g); continue; } const H = gm.userData.hand, step = (o) => { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, ...o }); };
      for (let k = 0; k < 60; k++) step({}); sc.updateMatrixWorld(true); const lo = FM.firingLook(THREE, G, p, gm);
      for (let k = 0; k < 60; k++) step({ aim: 1 }); sc.updateMatrixWorld(true); const up = FM.firingLook(THREE, G, p, gm);
      rows.push({ id: w.id, wrist: !!H.wrist || w.id === 'p90', lo, up }); sc.remove(p.g); }
    check('every real gun measured at the low ready and in the aim', rows.length >= 34 && rows.every((r) => r.lo && r.up), `${rows.length} guns`);
    const pg = rows.filter((r) => !r.wrist), F = (r) => r.up.fingers;
    // ---- the wrap, per gun (in the aim)
    for (const r of pg) { const f = F(r), wr = ['Middle', 'Ring', 'Pinky'], far = wr.filter((k) => !(f[k].side < (k === 'Middle' ? 0.002 : 0))), pad = Math.max(f.Middle.pad, f.Ring.pad), pk = f.Pinky.pad, ah = Math.max(r.up.ahead.Middle, r.up.ahead.Ring);
      check(`${r.id}: the firing hand wraps the pistol grip: palm on it (its nearest fifth within 8 mm), middle and ring fingers' flesh on it (within 4 mm; the little finger 12), their ends round the front on the far side, their middle joints across the front (within 2.2 cm ahead of the measured edge; they wrapped the air or the magazine 2.4 to 3.5 cm ahead), the thumb's end over on the far side`,
        r.up.palm <= 0.008 && pad <= 0.004 && pk <= 0.012 && !far.length && ah <= 0.022 && f.Thumb.side < -0.0005,
        `palm ${mm(r.up.palm)} mm, pads ${mm(f.Middle.pad)}/${mm(f.Ring.pad)}/${mm(pk)} mm, ends across ${wr.map((k) => (f[k].side * 100).toFixed(1)).join('/')} cm (- far side), middle joints ${(r.up.ahead.Middle * 100).toFixed(1)}/${(r.up.ahead.Ring * 100).toFixed(1)} cm ahead, thumb ${(f.Thumb.side * 100).toFixed(1)} cm across`); }
    // ---- the trigger finger, per gun, as the eye reads it (fire2: checked by number the finger still read as a pointing finger in the pictures): in the aim curled onto the trigger, bent at both
    // joints with its tip behind the guard's front; at the low ready straight along the frame, parallel to the bore (it rose 17 to 28 degrees: a "finger gun"). Stock-wrist guns keep their reach.
    for (const r of rows) { const a = r.up.fingers.Index, b = r.lo.fingers.Index, A = r.up.index, L = r.lo.index, W = r.wrist && r.id !== 'p90', near = Math.min(L.gaps[1], L.gaps[2]);
      check(`${r.id}: the trigger finger in the aim: its end on the trigger (within 2.6 cm of the measured trigger point, 4 cm on the stock-wrist guns whose hand sits further back), inside the guard (on a pistol grip within 1.5 cm of the gun's middle)${W ? '' : ', curled: bent 30 degrees or more at its middle joint and 20 at its end joint, its tip behind the guard\'s front'}`,
        a.trig <= (W ? 0.04 : 0.026) && (r.wrist || Math.abs(a.side) < 0.015) && (W || (A.pip >= 30 && A.dip >= 20 && (A.tipBehind === null || A.tipBehind >= 0))),
        `end ${mm(a.trig)} mm from the trigger, ${(a.side * 100).toFixed(1)} cm across; bends ${A.pip.toFixed(0)}/${A.dip.toFixed(0)} degrees; tip ${A.tipBehind === null ? 'no guard front found' : (A.tipBehind * 100).toFixed(1) + ' cm behind the guard\'s front'}`);
      check(`${r.id}: the trigger finger at the low ready: off the trigger (its end 2.5 cm or more from it, or 1.5 cm or more out to the side of the guard), ${W ? 'its flesh on the gun (within 4 mm), pointing within 45 degrees of the bore' : 'straight along the frame: its middle joint to tip within 8 degrees of the bore, its middle or end flesh within 13 mm of the gun (touching on the pistols; beside a rifle\'s open guard there is nothing nearer at the finger\'s height)'}`,
        (b.trig >= 0.025 || Math.abs(b.side) >= 0.015) && (W ? b.flesh <= 0.004 && Math.abs(b.ang) <= 45 : L.bore <= 8 && near <= 0.013),
        `end ${mm(b.trig)} mm from the trigger, ${(b.side * 100).toFixed(1)} cm across; ${L.bore.toFixed(1)} degrees from the bore (${b.ang.toFixed(1)} up); flesh off the gun ${L.gaps.map(mm).join('/')} mm (first/middle/end bone)`); }
    // ---- first person (fparms.js: the arms are not loadable without a screen; measured in the picture rig, harness fire_fpmeas.mjs)
    { const FP = readFileSync(new URL('fparms.js', K), 'utf8'), GJ = readFileSync(new URL('game.js', K), 'utf8');
      check('first person: the trigger finger follows ud.trigK (on the trigger while aiming down the sights or firing, straight along the frame otherwise: game.js sets it, off while reloading)', /IDX_REST\.curl \+ \(c\[1\] - IDX_REST\.curl\) \* k/.test(FP) && /hold\.userData\.trigK = fpTrig/.test(GJ) && /me\.reload <= 0 && hold === vm && \(me\.ads > 0\.3 \|\| mouseBtn\[0\]/.test(GJ));
      check('first person: the support thumb is laid along the gun on a handguard, pump or vertical grip (it stood out over the rail as a separate piece)', /layThumb\(A\.L, _tD\)/.test(FP) && /H === HOLD\.fore \|\| H === HOLD\.vgrip \|\| H === HOLD\.pump/.test(FP)); }
    // ---- the scanned standard agents' far level (tools/people/soldierfar.mjs) and their culling
    { const man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8')), CJ = readFileSync(new URL('chars.js', K), 'utf8'), GJ = readFileSync(new URL('game.js', K), 'utf8'), fr = ['operator', 'operator2'].map((id) => { const e = man[id], f = e && e.files.far; if (!f || !existsSync(new URL(f, K))) return null; const b = readFileSync(new URL(f, K)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString('utf8')), pr = j.meshes[0].primitives[0]; return { id, tris: j.accessors[pr.indices].count / 3, lo: e.tris.lo, joints: j.skins[0].joints.length, imgs: (j.images || []).length, bytes: b.length, hasSkin: !!(pr.attributes.JOINTS_0 !== undefined && pr.attributes.WEIGHTS_0 !== undefined) }; });
      const lo = fr.map((x, i) => { if (!x) return null; const m = man[['operator', 'operator2'][i]], b = readFileSync(new URL(m.files.lo, K)), n = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + n).toString('utf8')).skins[0].joints.length; });
      check('the two scanned standard agents have a far level: a geometry-only file (no pictures) of 3000 triangles or fewer, skinned to the same joints as their light file', fr.every((x, i) => x && x.tris <= 3000 && x.tris < x.lo && x.imgs === 0 && x.hasSkin && x.joints === lo[i]), fr.map((x) => x ? `${x.id} ${x.lo} -> ${x.tris} triangles, ${x.joints} joints, ${(x.bytes / 1024).toFixed(0)} KB` : 'missing').join('; '));
      check('the far level is picked by size on screen with a 12% band (chars.js soldierLOD, game.js passes the profile\'s charFar), casts its own shadow, and the soldier\'s body is culled with a sphere round its hips', /r\.sFar = px < farPx/.test(CJ) && /SOLDIER_FAR = \{ px: 100, band: 0\.12/.test(CJ) && /r\.body\.frustumCulled = true; r\.body\.boundingSphere = r\.cull/.test(CJ) && /soldierLOD\(r, Math\.hypot\(p\.x - cam\.position\.x, p\.z - cam\.position\.z\), P\.charLod, P\.charFar\)/.test(GJ) && /r\.body\.geometry = r\.geoSh \|\| r\.geoLo/.test(GJ)); }
  } finally { GLB.forgetModels(); M.forgetRealGuns(); globalThis.fetch = real; globalThis.createImageBitmap = cib; M.setModelQuality(1); G.graspSync(false); }
}
