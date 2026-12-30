// Physics: how bodies, bullets, grenades and loose things move. Every number in a name was measured by the check itself.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
const { MAPS } = await import(new URL('maps.js', K)); const { buildWorld } = await import(new URL('world.js', K));
const { moveStep } = await import(new URL("controller.js", K));
const worlds = {}; const world = (id) => worlds[id] || (worlds[id] = buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), 1, {}));
const DT = 1 / 64;

// walk a ramp end to end; dir +1 = downhill, -1 = uphill
function walkRamp(W, R, downhill, speed = 6) {
  const ax = R.dir.endsWith('x'), fall = R.h1 < R.h0 ? 1 : -1, go = downhill ? fall : -fall, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const p = { x: ax ? (go > 0 ? R.x0 + 0.6 : R.x1 - 0.6) : cx, z: ax ? cz : (go > 0 ? R.z0 + 0.6 : R.z1 - 0.6), y: 0, vx: ax ? go * speed : 0, vz: ax ? 0 : go * speed, vy: 0, yaw: ax ? (go > 0 ? -Math.PI / 2 : Math.PI / 2) : (go > 0 ? Math.PI : 0), crouch: 0 };
  p.y = W.groundAt(p.x, p.z, 50); let n = 0, air = 0, jolt = 0; const slope = Math.abs(R.h1 - R.h0) / R.n;
  for (let k = 0; k < 400; k++) { const x0 = p.x, z0 = p.z, y0 = p.y, on = moveStep(W, p, { f: 1, s: 0 }, DT, 6.35);
    const inside = p.x > R.x0 + 0.5 && p.x < R.x1 - 0.5 && p.z > R.z0 + 0.5 && p.z < R.z1 - 0.5; if (!inside) { if (n) break; continue; }
    n++; if (!on) air++; jolt = Math.max(jolt, Math.abs(p.y - y0) - slope * Math.hypot(p.x - x0, p.z - z0)); }
  return { n, air, jolt, slope };
}

export default async function () {
  console.log('physics: walking on slopes');
  let ramps = 0, ticks = 0, air = 0, jolt = 0, steep = 0, upAir = 0;
  for (const id of Object.keys(MAPS)) { let W; try { W = world(id); } catch (e) { continue; }
    for (const R of W.B.ramps) { const d = walkRamp(W, R, true); if (d.n < 7 || d.slope < 0.02) continue; ramps++; ticks += d.n; air += d.air; jolt = Math.max(jolt, d.jolt); if (d.slope >= 0.2) steep++;
      const u = walkRamp(W, R, false); upAir += u.air; jolt = Math.max(jolt, u.jolt); } }
  check('running down every ramp in the game the feet never leave the ground', ramps > 40 && air === 0, `${ramps} ramps (${steep} steep), ${ticks} ticks, ${air} in the air`);
  check('running up them neither', upAir === 0, upAir + ' ticks in the air');
  check('a ramp is a slope under the feet, not a staircase (no jolt over 1 cm)', jolt < 0.01, (jolt * 100).toFixed(2) + ' cm');
  const W = world('dust');
  { // a ledge is still a fall, and a jump still leaves the ground
    const flat = W.B.ramps[0], p = { x: flat.x0 + 2.5, z: (flat.z0 + flat.z1) / 2, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, crouch: 0 }; p.y = W.groundAt(p.x, p.z, 50);
    moveStep(W, p, { f: 0, s: 0, jump: true }, DT, 6.35); let top = p.y, t = 0, y0 = W.groundAt(p.x, p.z, 50); for (let k = 0; k < 200; k++) { const on = moveStep(W, p, { f: 0, s: 0 }, DT, 6.35); top = Math.max(top, p.y); t += DT; if (on) break; }
    check('a jump still leaves the ground and comes back', top - y0 > 1.2 && top - y0 < 1.6 && t > 0.6 && t < 0.9, `${(top - y0).toFixed(2)} m, ${t.toFixed(2)} s`);
    const q = { x: 10, z: 10, y: 3, vx: 6, vz: 0, vy: 0, yaw: -Math.PI / 2, crouch: 0 }, Wf = { groundAt: (x) => (x < 12 ? 3 : 0), cellTop: (cx) => (cx < 12 ? 3 : 0), B: { wallH: 9 } }; let airT = 0;
    for (let k = 0; k < 120; k++) { const on = moveStep(Wf, q, { f: 1, s: 0 }, DT, 6.35); if (!on) airT += DT; }
    check('walking off a ledge is still a fall, not a snap to the ground', airT > 0.45 && airT < 0.65 && q.y === 0, airT.toFixed(2) + ' s in the air for a 3 m drop'); }
}
