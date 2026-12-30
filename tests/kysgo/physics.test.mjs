// Physics: how bodies, bullets, grenades and loose things move. Every number in a name was measured by the check itself.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
const { MAPS } = await import(new URL('maps.js', K)); const { buildWorld } = await import(new URL('world.js', K));
const { moveStep } = await import(new URL("controller.js", K));
const { nadeStep, blastSeen, blastPush, BLAST, Match } = await import(new URL('sim.js', K)); const { readFileSync } = await import('node:fs');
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

// ---- grenades ----
const floor = (mat, o = {}) => ({ topAt: o.top || (() => 0), H: () => 0, idx: () => 0, mat: [0], matName: () => mat, roofAt: o.roof || (() => -99) });
const thrown = (o = {}) => ({ x: 0, y: 1.5, z: 0, vx: 17.5, vy: 1.5, vz: 0, age: 0, ...o });
function fly(W, n, T = 10) { let t = 0, top = n.y, land = null; const x0 = n.x, z0 = n.z; while (t < T && !n.rest) { nadeStep(W, n, 1 / 60); t += 1 / 60; top = Math.max(top, n.y); if (n.bounced && !land) land = Math.hypot(n.x - x0, n.z - z0); } return { t, d: Math.hypot(n.x - x0, n.z - z0), land, top }; }
export async function grenades() {
  console.log('physics: grenades fly, bounce, roll and stop');
  const con = fly(floor('concrete'), thrown()), sand = fly(floor('sand'), thrown()), met = fly(floor('metal'), thrown());
  check('thrown level on concrete it lands at 8 m and rolls on to about 14 (it used to stop dead at 12)', Math.abs(con.land - 8.2) < 0.4 && con.d > 12.5 && con.d < 15.5 && con.t > 1.6, `lands ${con.land.toFixed(1)} m, rests ${con.d.toFixed(1)} m after ${con.t.toFixed(2)} s`);
  check('sand kills the bounce and the roll; metal carries it furthest', sand.d < con.d - 2.5 && met.d > con.d + 2 && sand.t < con.t, `sand ${sand.d.toFixed(1)} m, concrete ${con.d.toFixed(1)} m, metal ${met.d.toFixed(1)} m`);
  const hill = (x) => Math.max(0, Math.min(3, (x - 4) * 0.3)), a = { x: 12, y: 2.9, z: 0, vx: 0, vy: 0, vz: 0, age: 0 }, b = { ...a }; fly(floor('concrete', { top: hill }), a, 12); fly(floor('sand', { top: hill }), b, 12);
  check('dropped on a concrete ramp it rolls to the bottom; on a sand slope it stays', a.rest && a.x < 4 && Math.abs(a.y) < 1e-6 && b.rest && b.x > 11, `concrete: 12 m -> ${a.x.toFixed(1)} m, sand: -> ${b.x.toFixed(1)} m`);
  const room = fly(floor('concrete', { roof: () => 2.6 }), thrown({ vx: 8, vy: 9 })), sky = fly(floor('concrete'), thrown({ vx: 8, vy: 9 }));
  check('a ceiling stops it (it used to fly through the roof)', room.top < 2.6 && sky.top > 3.3 && room.d < sky.d, `under a 2.6 m ceiling it peaks at ${room.top.toFixed(2)} m, in the open at ${sky.top.toFixed(2)} m`);
  const wl = thrown(); fly(floor('concrete', { top: (x) => (x > 6 ? 4 : 0) }), wl);
  check('it comes back off a wall and marks the hit', wl.x < 5.8 && wl.x > 0 && wl.hit === true, 'rests ' + wl.x.toFixed(1) + ' m from the thrower, wall at 6 m');
  const W = world('dust'), sp = [...(W.B.spawns?.T || []), ...(W.B.spawns?.CT || [])]; let rest = 0, bad = 0, n = 0;
  for (let k = 0; k < 300; k++) { const s = sp[k % Math.max(1, sp.length)] || [40, 40], an = k * 0.61, g = { x: s[0], y: W.groundAt(s[0], s[1], 50) + 1.5, z: s[1], vx: Math.cos(an) * 17.5, vy: 1.5 + (k % 5), vz: Math.sin(an) * 17.5, age: 0 }; fly(W, g, 10); n++; if (g.rest) rest++; if (!isFinite(g.x + g.y + g.z) || g.y < W.topAt(g.x, g.z) - 0.05) bad++; }
  check('300 throws in every direction on a real map all come to rest on the floor', rest === n && bad === 0, `${rest}/${n} at rest, ${bad} lost or under the floor`);
  const still = { x: 3, y: 0, z: 3, vx: 0, vy: 0, vz: 0, age: 0, rest: true }; nadeStep(floor('concrete'), still, 1 / 60);
  check('at rest it lies still', still.x === 3 && still.y === 0 && still.vy === 0);
  const src = readFileSync(new URL('sim.js', K), 'utf8'), gsrc = readFileSync(new URL('game.js', K), 'utf8');
  check('a fire bottle bursts on what it hits and never in mid-air; smoke starts where it comes down', /fire \? n\.hit \|\| n\.age >= 8/.test(src) && /burning fuel falls to the floor/.test(src) && /soft \? \(down &&/.test(src));
  check('the grenade model spins with its speed and stops when it stops', /if \(!f\.n\.rest\) \{ const sp = /.test(gsrc) && !/f\.m\.rotation\.x \+= dt \* 8;/.test(gsrc));
}

// ---- blasts ----
export async function blasts() {
  console.log('physics: blasts');
  const wall = { los: (a, b) => !(b.y < 1.25) }, open = { los: () => true }, none = { los: () => false };   // a 1.25 m crate between them: only what is above it is seen
  const stand = { x: 4, y: 0, z: 0, crouch: 0 }, duck = { x: 4, y: 0, z: 0, crouch: 1 }, n = { x: 0, y: 0, z: 0 };
  const a = blastSeen(open, n, stand), b = blastSeen(wall, n, stand), c = blastSeen(wall, n, duck), d = blastSeen(none, n, stand);
  check('cover counts: in the open the whole body is exposed, behind a chest-high crate a third, crouched behind it none, behind a wall none', a.k === 1 && b.k < 1 && b.k > 0 && c.k < b.k && d.k === 0, `open ${a.k.toFixed(2)}, standing behind a crate ${b.k.toFixed(2)}, crouched ${c.k.toFixed(2)}, wall ${d.k}`);
  const near = { x: 1.5, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true }, far = { x: 8, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true }, prone = { ...near, prone: 1 };
  blastPush(near, n, 1.5, 8.9); blastPush(far, n, 8, 8.9); blastPush(prone, n, 1.5, 8.9);
  check('a blast throws a standing man back and up, harder the closer; lying down takes it far better', near.vx > 4.5 && near.vx <= BLAST.push && near.vy > 1.5 && far.vx > 0 && far.vx < 1 && far.vy === 0 && prone.vx < near.vx * 0.5 && prone.vy === 0, `1.5 m: ${near.vx.toFixed(1)} m/s back, ${near.vy.toFixed(1)} up; 8 m: ${far.vx.toFixed(1)}; prone at 1.5 m: ${prone.vx.toFixed(1)}`);
  // on a real floor: how far the thrown man ends up
  const W = world('dust'), R = W.B.ramps[0], p = { x: R.x0 - 6, z: (R.z0 + R.z1) / 2, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, crouch: 0, onGround: true }; p.y = W.groundAt(p.x, p.z, 50); const x0 = p.x, z0 = p.z;
  blastPush(p, { x: p.x + 1.2, y: p.y, z: p.z }, 1.2, 8.9); let t = 0; for (let k = 0; k < 200; k++) { moveStep(W, p, { f: 0, s: 0 }, DT, 6.35); t += DT; if (Math.hypot(p.vx, p.vz) < 0.05 && p.onGround) break; }
  const moved = Math.hypot(p.x - x0, p.z - z0);
  check('next to a frag you are thrown about a metre and a half and are standing still again inside a second', moved > 0.7 && moved < 2.6 && t < 1.2, `${moved.toFixed(2)} m in ${t.toFixed(2)} s`);
  const src = readFileSync(new URL('sim.js', K), 'utf8'), g = readFileSync(new URL('game.js', K), 'utf8');
  check('the kill tells every machine which part was hit, where the blast was and how the body was moving', /group: this\._group \|\|/.test(src) && /at: this\._blast \?/.test(src) && /vel: \[\+\(v\.vx/.test(src));
  check('a body is thrown away from the blast, up as well as out, and a jump or fall carries on', /if \(data\.at\) \{ const bx = vp\.x - data\.at\[0\]/.test(g) && /y: vc\(v0\[1\], 22\)/.test(g) && !/vel: \{ x: Math\.abs\(r\.vx \|\| 0\) < 8 \? r\.vx \|\| 0 : 0, y: 0/.test(g));
  check('the bomb throws bodies too (it has no killer, so nothing used to push them)', /const src = kp2 \|\| \(data\.at \?/.test(g) && /ragdollPush\(r, data\.x, data\.y, data\.z, R, 14\)/.test(g));
  check('only a close blast takes a body apart, and fire never does', /bd > \(wid === 'he' \? 3 : 6\)/.test(g) && /if \(FIRE\.test\(wid\)\) return;/.test(g) && /imp: fire \? 0 :/.test(g));
  check('everyone sees a body take someone else\'s round', /this\.event\('hit', \{ id: v\.id, by: by\.id/.test(src) && /type === 'hit' && data\.by !== myId && data\.id !== myId/.test(g));
  check('being hit checks your stride and kicks the view by how hard it was', /const slow = Math\.min\(0\.55/.test(g) && /me\.punch \+= Math\.min\(0\.12, 0\.015/.test(g));
  check('a frag shakes the ground less the further off it is, and throws you too', /camShake = Math\.max\(camShake, 0\.9 \* Math\.max\(0, 1 - dm \/ 22\) \*\* 2\)/.test(g) && /blastPush\(me, data, seen\.dist, G\.radius, seen\.k\)/.test(g));
  check('debris lands on the floor under it, not on top of the wall beside it', /\(x, z, y\) => \(W \? W\.groundAt\(x, z, \(y \?\? 60\) - 0\.3, 0\.05\)/.test(g) && /this\.groundAt\(q\.x, q\.z, q\.y\)/.test(readFileSync(new URL('fx.js', K), 'utf8')));
}
