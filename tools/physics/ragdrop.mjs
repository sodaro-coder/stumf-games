// The body drop set: 72 limp bodies (shot, blown up, against a wall, on steps, off a tower, over a crate) on a real map,
// stepped at 60 Hz, and what is measured on every step. Used by the tests and from the shell:
//   node tools/physics/ragdrop.mjs        prints the numbers
const K = new URL('../../kysgo/', import.meta.url);
export const CASES = [[30, 27, { dir: { x: 1, y: 0, z: 0 }, imp: 12, at: 'Chest' }], [38, 46, { dir: { x: 0, y: 0, z: 1 }, imp: 8, at: 'Chest' }], [19.6, 10, { dir: { x: -1, y: 0, z: 0 }, imp: 20, at: 'Chest' }], [30, 27, { vel: { x: 6, y: 5, z: 2 } }], [43.5, 46, { vel: { x: 2.5, y: 0, z: 0 } }], [23.6, 21, { dir: { x: 1, y: 0, z: 0 }, imp: 30, at: 'HeadC' }], [30, 30, { dir: { x: 0, y: 0, z: -1 }, imp: 40, at: 'LUp' }], [41, 43, { vel: { x: -3, y: 2, z: 4 } }], [26.5, 21, { vel: { x: -5, y: 3, z: 0 } }]];
// a stand-in skeleton with the soldier's bone names and a person's proportions
export function standIn(THREE, x, y, z, yaw) { const g = new THREE.Group(), B = {}, mk = (nm, par, px, py, pz) => { const bn = new THREE.Bone(); bn.name = nm; bn.position.set(px, py, pz); (par ? B[par] : g).add(bn); B[nm] = bn; };
  mk('Hips', null, 0, 0.98, 0); mk('Spine', 'Hips', 0, 0.1, 0); mk('Spine1', 'Spine', 0, 0.12, 0); mk('Spine2', 'Spine1', 0, 0.12, 0); mk('Neck', 'Spine2', 0, 0.16, 0); mk('Head', 'Neck', 0, 0.1, 0); mk('HeadTop_End', 'Head', 0, 0.2, 0);
  for (const [S, sg] of [['Left', 1], ['Right', -1]]) { mk(S + 'Shoulder', 'Spine2', 0.06 * sg, 0.12, 0); mk(S + 'Arm', S + 'Shoulder', 0.13 * sg, 0, 0); mk(S + 'ForeArm', S + 'Arm', 0.02 * sg, -0.27, 0); mk(S + 'Hand', S + 'ForeArm', 0.01 * sg, -0.26, 0.03); mk(S + 'UpLeg', 'Hips', 0.1 * sg, -0.06, 0); mk(S + 'Leg', S + 'UpLeg', 0, -0.44, 0.01); mk(S + 'Foot', S + 'Leg', 0, -0.42, -0.02); mk(S + 'ToeBase', S + 'Foot', 0, -0.06, 0.14); }
  g.position.set(x, y, z); g.rotation.y = yaw; g.updateMatrixWorld(true); return { g, bones: B, t: 0 }; }
export const energy = (R, rd) => { let e = 0; for (const [nm, q] of Object.entries(rd.P)) if (!q.off) e += R.RAG_MASS[nm] * (0.5 * q.p.distanceToSquared(q.o) * 3600 + 9.81 * q.p.y); return e; };
export async function dropSet(Wb, { cases = CASES, per = 8, seed = 11, secs = 8.5 } = {}) {
  const THREE = await import(new URL('../sdk/three.module.min.js', K)), R = await import(new URL('ragdoll.js', K));
  const rr = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + seed / 4294967296 * (b - a); };
  const m = { runs: 0, bad: 0, asleep: 0, below: 0, inside: 0, vmax: 0, gain: 0, gainRamp: 0, stretch: 0, lying: 0, deep: 0, limFrames: 0, limWorst: 0, simFrames: 0, simWorst: 0, frames: 0, rest: [], jitter: 0, moveAsleep: 0, hash: 0 };
  for (const [x, z, o] of cases) for (let k = 0; k < per; k++) { const ramp = x >= 36 && x < 44.5 && z >= 42 && z < 50; const r = standIn(THREE, x + rr(-0.2, 0.2), Wb.topAt(x, z), z + rr(-0.2, 0.2), rr(0, 6.28)), rd = R.startRagdoll(r, Wb, o); if (!rd) { m.bad++; continue; } m.runs++;
    const L0 = rd.C.filter((c) => !c.min).map((c) => c.L), e0 = energy(R, rd); let eMax = e0, tRest = -1, last = [], dPrev = null; const dNow = new Float64Array(54);
    for (let t = 0; t < secs; t += 1 / 60) { R.stepRagdoll(r, 1 / 60); const e = energy(R, rd); if (!Number.isFinite(e)) m.bad++; eMax = Math.max(eMax, e); m.frames++;
      if (rd.asleep && tRest < 0) { tRest = t; m.jitter = Math.max(m.jitter, ...last); }
      const ov = R.ragdollLimits(r), os = R.ragdollLimits(r, true); if (ov > 0.5) m.limFrames++; m.limWorst = Math.max(m.limWorst, ov); if (os > 5) m.simFrames++; m.simWorst = Math.max(m.simWorst, os);
      let sp = 0, di = 0; for (const q of Object.values(rd.P)) { const v = q.p.distanceTo(q.o) * 60; if (dPrev) sp = Math.max(sp, Math.hypot(q.d.x - dPrev[di], q.d.y - dPrev[di + 1], q.d.z - dPrev[di + 2]) * 60); dNow[di] = q.d.x; dNow[di + 1] = q.d.y; dNow[di + 2] = q.d.z; di += 3; m.vmax = Math.max(m.vmax, v); { const dp = Wb.topAt(q.p.x, q.p.z) + q.rad - q.p.y; if (dp > 0.02 && dp < 0.4) { m.below++; m.deep = Math.max(m.deep, dp); } } if (Wb.topAt(q.p.x, q.p.z) > q.p.y + 0.4) m.inside++; }
      dPrev = dPrev || new Float64Array(54); dPrev.set(dNow);
      if (!rd.asleep) { last.push(sp); if (last.length > 6) last.shift(); } else if (tRest >= 0 && t > tRest + 0.02) m.moveAsleep = Math.max(m.moveAsleep, sp);
      rd.C.filter((c) => !c.min).forEach((c, i) => { m.stretch = Math.max(m.stretch, Math.abs(c.a.p.distanceTo(c.b.p) - L0[i]) / L0[i]); }); }
    if (ramp) m.gainRamp = Math.max(m.gainRamp, (eMax - e0) / e0); else m.gain = Math.max(m.gain, (eMax - e0) / e0); if (rd.asleep) { m.asleep++; m.rest.push(tRest); }
    rd.C.filter((c) => !c.min).forEach((c, i) => { m.lying = Math.max(m.lying, Math.abs(c.a.p.distanceTo(c.b.p) - L0[i]) / L0[i]); });
    for (const q of Object.values(rd.P)) m.hash = (Math.imul(m.hash, 31) + Math.round(q.p.x * 1e4) + Math.round(q.p.y * 1e4) * 7 + Math.round(q.p.z * 1e4) * 13) | 0; }
  m.rest.sort((a, b) => a - b); m.restMed = m.rest[m.rest.length >> 1] ?? -1; m.restMax = m.rest[m.rest.length - 1] ?? -1;
  return m;
}
// one body thrown along level ground: how far it slides and how long until it lies still
export async function slide(Wb, x, z, speed, dirx = 1, dirz = 0) { const THREE = await import(new URL('../sdk/three.module.min.js', K)), R = await import(new URL('ragdoll.js', K));
  const r = standIn(THREE, x, Wb.topAt(x, z), z, 0), rd = R.startRagdoll(r, Wb, { vel: { x: speed * dirx, y: 0, z: speed * dirz } }), x0 = rd.P.Hips.p.x, z0 = rd.P.Hips.p.z; let t = 0, tStop = -1;
  for (; t < 8.5 && !rd.asleep; t += 1 / 60) { R.stepRagdoll(r, 1 / 60); if (tStop < 0 && rd.P.Hips.p.distanceTo(rd.P.Hips.o) * 60 < 0.05 && rd.P.Hips.p.y < Wb.topAt(rd.P.Hips.p.x, rd.P.Hips.p.z) + 0.4) tStop = t; }
  return { dist: Math.hypot(rd.P.Hips.p.x - x0, rd.P.Hips.p.z - z0), t, tStop, asleep: rd.asleep }; }
if (process.argv[1] && process.argv[1].endsWith('ragdrop.mjs')) { const { world } = await import(new URL('../tests/kysgo/sim.test.mjs', K)); const Wb = world('barracks'); const t0 = performance.now(), m = await dropSet(Wb), ms = performance.now() - t0; const { rest, ...o } = m; console.log(JSON.stringify(o), 'ms per body-step', (ms / m.frames).toFixed(3)); console.log('slide 6 m/s', JSON.stringify(await slide(Wb, 30, 27, 6)), 'slide 3 m/s', JSON.stringify(await slide(Wb, 30, 27, 3))); process.exit(0); }
