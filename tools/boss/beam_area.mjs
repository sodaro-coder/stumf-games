// usage: node tools/boss/beam_area.mjs [samples]   measures the boss's beam on the real arena, in node (no graphics):
// the floor it covers (m2, with the same sight test the host uses), the share of the arena floor left safe, how many of a
// standing squad of four it catches, and how often its target escapes with a few simple ways of moving. The same numbers
// for the straight line it replaced (half width 1.4 m, 60 m long) are printed beside it.
import '../../tests/kysgo/env.mjs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), { buildWorld } = await import(new URL('world.js', K)), { BOSS, STORY_DIFF } = await import(new URL('story.js', K));
const { moveStep } = await import(new URL('controller.js', K)), H = await import(new URL('hideout.js', K));
const N = +(process.argv[2] || 400), A = BOSS.attacks.hide_beam, W = buildWorld({ tex: { canvas: () => null } }, MAPS.stadium, new THREE.Scene(), 1, {}), B = W.B;
let s = 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const OLD = { w: 1.4, len: 60 };
const oldHit = (bm, x, z) => { const dx = x - bm.x, dz = z - bm.z, along = dx * bm.dx + dz * bm.dz, across = Math.abs(dx * bm.dz - dz * bm.dx); return along > 0 && along < OLD.len && across < OLD.w; };
const newHit = (bm, x, z) => H.beamHit(A, bm, x, z);
const seen = (bm, by, x, z) => W.los({ x: bm.x, y: by + 2.6, z: bm.z }, { x, y: W.groundAt(x, z, 60) + 1.2, z });
// the floor a player can stand on, as points 0.5 m apart (each stands for 0.25 m2)
const pts = []; for (let z = 0.25; z < B.d; z += 0.5) for (let x = 0.25; x < B.w; x += 0.5) { const i = W.idx(Math.floor(x), Math.floor(z)); if (i >= 0 && W.flag[i] === 2) pts.push([x, z]); }
const floor = pts.length * 0.25, court = pts.filter(([x, z]) => x > 30 && x < 60 && z > 22 && z < 48);
const pick = (l) => l[Math.floor(rnd() * l.length)];
const WAYS = ['stand', 'side (either)', 'back', 'toward him', 'any way', 'best of 8'];
const R = {}; for (const k of ['old', 'new']) R[k] = { area: 0, squad: 0, n: 0, dodge: {} };
const escape = (hit, bm, by, t0, ang, time) => {   // run from t0 along ang for `time` seconds with the game's own movement; true = not hit at the end
  const p = { x: t0[0], z: t0[1], y: W.groundAt(t0[0], t0[1], 60), vx: 0, vy: 0, vz: 0, yaw: ang, crouch: 0, prone: 0 };
  for (let t = 0; t < time; t += 1 / 30) moveStep(W, p, { f: 1, s: 0 }, 1 / 30, 5.4);
  return !(hit(bm, p.x, p.z) && seen(bm, by, p.x, p.z));
};
for (let n = 0; n < N; n++) {
  const bp = rnd() < 0.6 ? pick(court) : pick(pts), squad = [0, 1, 2, 3].map(() => pick(pts));
  const far = squad.slice().sort((a, c) => Math.hypot(c[0] - bp[0], c[1] - bp[1]) - Math.hypot(a[0] - bp[0], a[1] - bp[1]))[0], d = Math.hypot(far[0] - bp[0], far[1] - bp[1]); if (d < 3) { n--; continue; }
  const bm = { x: bp[0], z: bp[1], dx: (far[0] - bp[0]) / d, dz: (far[1] - bp[1]) / d, d: H.beamFoot(A, d), s: rnd() < 0.5 ? 1 : -1 }, by = W.groundAt(bp[0], bp[1], 60);
  const toBoss = Math.atan2(-(bp[0] - far[0]), -(bp[1] - far[1]));
  for (const [k, hit] of [['old', oldHit], ['new', newHit]]) {
    const r = R[k]; r.n++;
    for (const [x, z] of pts) if (hit(bm, x, z) && seen(bm, by, x, z)) r.area += 0.25;
    for (const q of squad) if (hit(bm, q[0], q[1]) && seen(bm, by, q[0], q[1])) r.squad++;
    for (const diff of ['easy', 'normal']) for (const react of [0.4, 1.0]) {
      const time = STORY_DIFF[diff].beamWarn - react, key = (w) => `${w} | ${diff} ${STORY_DIFF[diff].beamWarn}s, reacts ${react}s`;
      const add = (w, ok) => { const e = r.dodge[key(w)] || (r.dodge[key(w)] = [0, 0]); e[0] += ok ? 1 : 0; e[1]++; };
      add('stand', escape(hit, bm, by, far, 0, 0));
      add('side (either)', escape(hit, bm, by, far, toBoss + (rnd() < 0.5 ? 1 : -1) * Math.PI / 2, time));
      add('back', escape(hit, bm, by, far, toBoss + Math.PI, time));
      add('toward him', escape(hit, bm, by, far, toBoss, time));
      add('any way', escape(hit, bm, by, far, rnd() * Math.PI * 2, time));
      let any = false; for (let a = 0; a < 8 && !any; a++) any = escape(hit, bm, by, far, toBoss + a * Math.PI / 4, time); add('best of 8', any);
    }
  }
}
console.log(`arena floor a player can stand on: ${floor.toFixed(0)} m2 (measured in node on the real map, ${N} random boss / squad placements, squad of four standing still unless stated)`);
for (const k of ['old', 'new']) { const r = R[k]; console.log(`${k === 'old' ? 'old line 2.8 x 60 m' : `new shape (way in ${2 * A.shaft} m wide, room ${A.room} x ${A.reach + A.shaft} m)`}: floor covered ${(r.area / r.n).toFixed(1)} m2 on average, safe floor ${(100 - r.area / r.n / floor * 100).toFixed(2)}%, squad members inside when it starts ${(r.squad / r.n).toFixed(2)} of 4`); }
console.log('the target is not hit (share of placements):');
for (const key of Object.keys(R.old.dodge)) { const o = R.old.dodge[key], w = R.new.dodge[key]; console.log(`  ${key.padEnd(44)} old ${(o[0] / o[1] * 100).toFixed(0).padStart(3)}%   new ${(w[0] / w[1] * 100).toFixed(0).padStart(3)}%`); }
process.exit(0);
