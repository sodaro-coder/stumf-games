// How far forward each gun's firing hand may slide on its pistol grip (chars.js TRIG_FW, metres along the bore) so the trigger finger can curl onto the trigger: the largest step
// at which the hand still wraps the grip as fire.test.mjs asks (palm on it, middle and ring fingers' flesh on it and round the front, their middle joints no more than `AH` ahead of
// the grip's measured front edge: a little inside the test's 2.2 cm) at that step and every smaller one. Node only (no screen). Prints the table to paste into chars.js.
// usage: cd <repo> && node tools/guns/trigfw.mjs [all | id,id] [steps cm, default 0,0.4,0.8,1.2]
const K = new URL('../../kysgo/', import.meta.url);
await import(new URL('../../tests/kysgo/env.mjs', import.meta.url));
const { readFileSync, existsSync } = await import('node:fs');
globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
const THREE = await import(new URL('../sdk/three.module.min.js', K)), C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), PP = await import(new URL('people.js', K)), G = await import(new URL('grasp.js', K)), FM = await import(new URL('../../tests/kysgo/firemeasure.mjs', import.meta.url));
M.setModelQuality(1); G.graspSync(true); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await sleep(20); await PP.loadPerson('man_tee', 0); const look = { ...S.AGENT_BY_ID.a_t_gamer.look, lod: 0 };
const AH = 0.021, arg = process.argv[2] || 'all', list = arg === 'all' ? D.WEAPONS.filter((w) => M.REAL_GUN[w.id]).map((w) => w.id) : arg.split(','), steps = (process.argv[3] || '0,0.4,0.8,1.2').split(',').map((x) => +x / 100), sc = new THREE.Scene(), dt = 1 / 60, out = {};
for (const id of list) { let best = 0, log = [];
  for (const fw of steps) { C.TRIG_FW[id] = fw; const p = C.makeSoldier({ ...look }, 'T', true); sc.add(p.g); M.setTpGun(p, id, null); let gm = null; for (let k = 0; k < 150; k++) { await sleep(10); gm = p.tpGun.children[0]; if (gm && gm.userData.real) break; }
    const H = gm && gm.userData.hand; if (!H || H.wrist || id === 'p90') { sc.remove(p.g); log = null; break; }   // (stock-wrist guns and the P90's thumbhole keep their own holds)
    for (let k = 0; k < 60; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false }); } for (let k = 0; k < 60; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, aim: 1 }); }
    sc.updateMatrixWorld(true); const L = FM.firingLook(THREE, G, p, gm), f = L.fingers, ah = Math.max(L.ahead.Middle, L.ahead.Ring); sc.remove(p.g);
    const ok = L.palm <= 0.008 && Math.max(f.Middle.pad, f.Ring.pad) <= 0.004 && f.Pinky.pad <= 0.012 && f.Middle.side < 0.002 && f.Ring.side < 0 && f.Pinky.side < 0 && f.Thumb.side < -0.0005 && ah <= AH; log.push(`${(fw * 100).toFixed(1)}:${(ah * 100).toFixed(1)}${ok ? '' : 'x'}`);
    if (!ok) break; best = fw; }
  delete C.TRIG_FW[id]; if (log) { out[id] = +best.toFixed(3); console.log('#', id, log.join(' ')); } }
console.log('TRIG_FW = ' + JSON.stringify(out).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': '));
process.exit(0);
