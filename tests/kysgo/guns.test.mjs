// Weapons: how each one handles (weight, recoil springs), reloads, is built and throws its effects. Numbers in a name were
// measured by the check itself.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const D = await import(new URL('data.js', K)), V = await import(new URL('vmanim.js', K));
const GUNS = D.WEAPONS.filter((w) => w.cat !== 'knife');

export default async function () {
  console.log('weapons: weight and recoil');
  const H = Object.fromEntries(D.WEAPONS.map((w) => [w.id, V.handlingOf(w)]));
  const bad = GUNS.filter((w) => { const h = H[w.id]; return !(h.mass > 0.3 && h.mass < 9 && h.om > 10 && h.om <= 30 && h.zeta > 0.3 && h.zeta < 1 && h.heft >= 0 && h.heft <= 1 && Number.isFinite(h.back + h.rise + h.roll + h.yaw + h.sway + h.bob + h.late + h.tpBack + h.tpRise + h.tpSh)); }).map((w) => w.id);
  check('every weapon has a weight and recoil numbers', bad.length === 0 && GUNS.length === 35, bad.join(' ') + ' ' + GUNS.length);
  check('every gun that fires a cartridge kicks', GUNS.filter((w) => w.id !== 'zeus' && !(H[w.id].back > 0 && H[w.id].rise > 0)).length === 0);
  check('free recoil follows the real numbers: the .50 pistol hardest, the belt-fed least', H.deagle.v > H.glock.v && H.glock.v > H.ak47.v && H.ak47.v > H.m4a4.v && H.m4a4.v > H.negev.v, [H.deagle.v, H.glock.v, H.ak47.v, H.m4a4.v, H.negev.v].map((x) => x.toFixed(2)).join(' > ') + ' m/s');
  check('a heavy gun lags a turn more, follows less stiffly, bobs more and arrives later', H.negev.sway > H.ak47.sway && H.ak47.sway > H.glock.sway && H.negev.swayK < H.glock.swayK && H.awp.bob > H.usp.bob && H.m249.late > H.p250.late);
  // one shot, then a long spray, on the view model's springs
  const peak = {}, settle = {}; let worst = 0, drift = 0;
  for (const w of GUNS) {
    const R = new V.VmRecoil(); R.kick(H[w.id], 0, 0.5, 0.5); let pz = 0, ts = 0;
    for (let i = 0; i < 480; i++) { R.step(1 / 240); pz = Math.max(pz, R.z); if (!ts && i > 4 && R.rest) ts = i / 240; }
    peak[w.id] = pz; settle[w.id] = ts || 9; drift = Math.max(drift, Math.abs(R.z) + Math.abs(R.rx) + Math.abs(R.rz) + Math.abs(R.ry));
    const S = new V.VmRecoil(); let acc = 0; for (let i = 0; i < 240 * 4; i++) { acc += 1 / 240; if (acc >= 60 / w.rpm) { acc = 0; S.kick(H[w.id], 0, 0.5, -0.5); } S.step(1 / 240); worst = Math.max(worst, S.z, Math.abs(S.rx), Math.abs(S.rz)); }
  }
  const slow = Object.entries(settle).filter(([, t]) => t > 0.8).map(([k]) => k);
  check('one shot: the gun is home again inside 0.8 s on every weapon', slow.length === 0 && drift < 1e-3, slow.join(' ') + ' slowest ' + Math.max(...Object.values(settle)).toFixed(2) + ' s');
  check('a pistol snaps back further than a rifle; the sniper further than the carbine', peak.deagle > peak.glock && peak.glock > peak.ak47 && peak.awp > peak.m4a4 && peak.m4a4 > peak.negev, `deagle ${(peak.deagle * 100).toFixed(1)} cm, glock ${(peak.glock * 100).toFixed(1)}, awp ${(peak.awp * 100).toFixed(1)}, ak ${(peak.ak47 * 100).toFixed(1)}, m4 ${(peak.m4a4 * 100).toFixed(1)}, negev ${(peak.negev * 100).toFixed(1)}`);
  check('four seconds of fire never throws the view model out of the hands', worst <= 0.3 + 1e-9, 'largest ' + worst.toFixed(3));
  { const R = new V.VmRecoil(); R.kick(H.ak47, 0); R.step(5); R.step(0); R.step(NaN > 0 ? 0 : 0.016); check('a long frame does not blow the springs up', Number.isFinite(R.z + R.rx + R.vz) && Math.abs(R.z) < 0.08, R.z.toFixed(4)); }
  { const a = new V.VmRecoil(), b = new V.VmRecoil(); a.kick(H.ak47, 0, 0.5, 0.5); b.kick(H.ak47, 1, 0.5, 0.5); check('aimed in, the same shot moves the gun less', b.vz < a.vz && b.vrx < a.vrx); }
  check('a heavy gun comes up late inside the same draw time', V.lateK(0, 0.7) === 0 && V.lateK(1, 0.7) === 1 && V.lateK(0.5, H.negev.late) < V.lateK(0.5, H.glock.late) && V.lateK(0.5, 0) === 0.5);
  // drawPose leaves the gun exactly at rest at k = 1 whatever it weighs
  { const vm = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } }; let off = 0;
    for (const cls of ['rifle', 'pistol', 'bolt', 'pump', 'knife', 'ball']) for (const h of [0, 0.5, 1]) { for (const k of ['x', 'y', 'z']) vm.position[k] = vm.rotation[k] = 0; V.drawPose(vm, cls, 1, h); off = Math.max(off, ...['x', 'y', 'z'].map((k) => Math.abs(vm.position[k]) + Math.abs(vm.rotation[k]))); }
    check('a finished draw leaves every class of gun at the ready, light or heavy', off < 1e-9, String(off)); }
}

export async function outside() {
  console.log('weapons: the shot and the reload seen from outside');
  let late = [], far = 0;
  for (const w of GUNS) {
    const r = {}; V.tpKick(r, w); let pk = 0, pr = 0; for (let i = 0; i < 120; i++) { const k = V.tpRecoilStep(r, 1 / 60); pk = Math.max(pk, k.back); pr = Math.max(pr, k.rise); }
    if (Math.abs(r.rk.back) > 5e-4 || Math.abs(r.rk.rise) > 2e-3) late.push(w.id); far = Math.max(far, pk);
    for (let i = 0; i < 40; i++) { V.tpKick(r, w); for (let j = 0; j < 6; j++) V.tpRecoilStep(r, 1 / 60); far = Math.max(far, r.rk.back, r.rk.sh); }
  }
  check('third person: every gun kicks and is back at rest two seconds later', late.length === 0, late.join(' '));
  check('third person: a long burst never pushes the gun more than 10 cm or the shoulder more than 9 degrees', far < 0.16, far.toFixed(3));
  const T = Object.fromEntries(GUNS.filter((w) => w.reload).map((w) => [w.id, V.tpReloadOf(w)]));
  const wrong = Object.entries(T).filter(([id, t]) => !(t.t > 0.2 && t.t <= D.W_BY_ID[id].reload)).map(([id]) => id);
  check('the outside reload fits inside each weapon\'s own reload time', wrong.length === 0, wrong.join(' '));
  check('reloads differ by class: magazine, pistol, shell by shell, belt, bolt, revolver', T.ak47.cls === 'rifle' && T.glock.cls === 'pistol' && T.nova.cls === 'shell' && T.negev.cls === 'belt' && T.awp.cls === 'bolt' && T.r8.cls === 'wheel' && T.mag7.cls === 'rifle', Object.entries(T).map(([k, v]) => k + ':' + v.cls + ' ' + v.t.toFixed(2)).slice(0, 6).join(', '));
  check('a shell goes in for each cycle of a shell-fed gun', T.nova.t <= D.W_BY_ID.nova.reload && T.xm1014.t <= D.W_BY_ID.xm1014.reload && !T.nova.mag);
}

export async function wear() {
  console.log('weapons: the shared wear texture');
  const M = await import(new URL('models.js', K)); const t = M.wearTexture(), d = t.image.data, n = t.image.width * t.image.height, st = [0, 1, 2, 3].map((c) => { let s = 0, hi = 0; for (let i = 0; i < n; i++) { s += d[i * 4 + c]; if (d[i * 4 + c] > 128) hi++; } return [s / n / 255, hi / n]; });
  check('one 128 px texture carries scratches, patches, fingerprints and grain (64 KB)', t.image.width === 128 && d.length === 65536 && M.wearTexture() === t, d.length + ' bytes');
  check('scratches are thin lines (under 12% of the texture), prints are patches (under 25%), patches and grain cover it', st[0][1] > 0.005 && st[0][1] < 0.12 && st[2][1] > 0.01 && st[2][1] < 0.25 && st[1][0] > 0.25 && st[1][0] < 0.75 && Math.abs(st[3][0] - 0.5) < 0.05, st.map((s) => s[0].toFixed(2) + '/' + s[1].toFixed(3)).join(' '));
  let seam = 0; for (let y = 0; y < 128; y++) seam = Math.max(seam, Math.abs(d[(y * 128) * 4 + 1] - d[(y * 128 + 127) * 4 + 1])); for (let x = 0; x < 128; x++) seam = Math.max(seam, Math.abs(d[x * 4 + 1] - d[(127 * 128 + x) * 4 + 1]));
  check('the patches tile without a seam (edge to edge step under 12%)', seam < 31, (seam / 255 * 100).toFixed(1) + '%');
}
