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
  console.log('loose things with weight: the host moves them, the others mirror them from two small events, the same run twice ends the same');
  {
    const MV = await import(new URL('movables.js', K)), { momentum } = await import(new URL('ballistics.js', K)), Wm = world('outpost'), ms = readFileSync(new URL('movables.js', K), 'utf8');
    const L = MV.listMovables(Wm, 'outpost'), L2 = MV.listMovables(world('outpost'), 'outpost'), same = L.length === L2.length && L.every((p, i) => p.kind === L2[i].kind && p.x0 === L2[i].x0 && p.z0 === L2[i].z0 && p.y0 === L2[i].y0);
    const copied = ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town', 'club'].filter((id) => MAPS[id] && MV.listMovables(world(id), id).length > 0);
    const badSpot = L.filter((p) => Wm.topAt(p.x0, p.z0) > p.y0 || p.y0 - Wm.topAt(p.x0, p.z0) > 0.5 || [...Wm.B.spawns.T, ...Wm.B.spawns.CT].some((sp) => Math.hypot(sp[0] - p.x0, sp[1] - p.z0) < 3.5));
    check('where they stand comes from the map alone: the same list from two builds, on the floor, off the spawns, capped; none on the ten maps taken from another game or in the club', same && L.length > 5 && L.length <= MV.MOV_MAX && badSpot.length === 0 && copied.length === 0, `${L.length} on outpost (${[...new Set(L.map((p) => p.kind))].join(', ')}), on copied maps: ${copied.join(',') || 'none'}`);
    // one scripted minute on the host: rounds, a blast, runners; a client mirrors from the events alone, with frames of another length
    const script = (host, sink) => { const say = (ev) => { for (const e of ev) sink(e.slice()); }; let n = 0;
      for (let f = 0; f < 60 * 20; f++) { const t = f / 60;
        if (f % 90 === 0) { const q = host.q[(f / 90 * 5) % host.n | 0]; say(host.shot([q.x - 4, q.y + 0.02, q.z + 0.01], [q.x + 4, q.y, q.z], momentum(['ak47', 'glock', 'awp', 'nova'][n++ % 4], 4))); }
        if (f === 200 || f === 700) { const q = host.q[f === 200 ? 2 : 7]; say(host.blast(q.x + 1.2, q.y, q.z + 0.5, 6, 60)); }
        if (f > 300 && f < 520) { const q = host.q[4], a = t * 2; say(host.bump([{ x: q.x - 0.3 * Math.cos(a), y: q.y - q.r, z: q.z - 0.3 * Math.sin(a), vx: 5 * Math.cos(a), vz: 5 * Math.sin(a), alive: true }])); }
        say(host.step(1 / 60)); } };
    const run = () => { const host = new MV.Movables(Wm, 'outpost'), ev = []; script(host, (e) => ev.push(e)); for (let k = 0; k < 900 && host.awake; k++) for (const e of host.step(1 / 60)) ev.push(e); return { host, ev }; };
    const A = run(), B2 = run(), starts = A.ev.filter((e) => e[1] === 1).length, rests = A.ev.filter((e) => e[1] === 2).length, bytes = JSON.stringify(A.ev).length / A.ev.length;
    check('determinism: the same twenty seconds of shots, blasts and kicks on the host twice give the same events and the same end, to the centimetre', A.host.hash() === B2.host.hash() && JSON.stringify(A.ev) === JSON.stringify(B2.ev) && A.host.awake === 0, `hash ${A.host.hash()}, ${A.ev.length} events`);
    check('event counts: one when a thing starts to move (or is hit again), one when it rests, nothing in between; an event is ten small numbers', starts > 8 && rests > 5 && rests <= starts && A.ev.every((e) => e.length <= 10 && e.every(Number.isInteger)) && bytes < 50, `${starts} starts and ${rests} rests in 20 s with 14 shots, 2 blasts and 3.7 s of running into a box; ${bytes.toFixed(0)} bytes each as JSON`);
    { const cl = new MV.Movables(world('outpost'), 'outpost'); let k = 0, worst = 0, mid = 0; const host = new MV.Movables(Wm, 'outpost'), feed = [];
      script(host, (e) => feed.push(e)); for (let j = 0; j < 900 && host.awake; j++) for (const e of host.step(1 / 60)) feed.push(e);
      // the client gets the events in order but steps with 1/45 s frames in between (its own frame rate)
      for (const e of feed) { cl.step(1 / 45, false); if (!cl.apply(e)) worst = 99; k++; if (k === (feed.length >> 1)) mid = cl.q.reduce((m, q, i) => Math.max(m, Math.hypot(q.x - host.q[i].x, q.z - host.q[i].z)), 0); }
      for (let i = 0; i < cl.n; i++) worst = Math.max(worst, Math.hypot(cl.q[i].x - host.q[i].x, cl.q[i].y - host.q[i].y, cl.q[i].z - host.q[i].z));
      check('a client that only hears the events, stepping at its own frame rate, ends with every thing exactly where the host has it', worst < 1e-9 && cl.awake === 0 && cl.hash() === host.hash(), `furthest off at the end ${worst.toFixed(4)} m`);
      const late = new MV.Movables(world('outpost'), 'outpost'), snap = JSON.parse(JSON.stringify(host.snapshot())); late.restore(snap); let off = 0; for (let i = 0; i < late.n; i++) off = Math.max(off, Math.hypot(late.q[i].x - host.q[i].x, late.q[i].y - host.q[i].y, late.q[i].z - host.q[i].z));
      check('late join: the state sent to a joiner puts every moved thing where the host has it, and only moved things are sent', off < 1e-9 && late.hash() === host.hash() && snap.length < host.n && snap.length > 3 && snap.every((e) => e.length === 6), `${snap.length} of ${host.n} things sent, furthest off ${off.toFixed(4)} m`);
      host.reset(); check('a new round puts everything back; junk from a bad peer changes nothing', host.hash() === new MV.Movables(Wm, 'outpost').hash() && host.snapshot().length === 0 && cl.apply([999, 1, 0, 0, 0, 0, 0, 0, 0, 0]) === null && cl.apply([0, 3, 0, 0, 0, 0]) === null && cl.apply('x') === null && cl.apply([0, 1, NaN, 0, 0, 0, 0, 0, 0, 0]) === null && cl.apply([0, 2, 1e9, 0, 0, 0]) === null); }
    { // drop test: every kind thrown about; energy, floors, walls, rest
      const mv = new MV.Movables(Wm, 'outpost'); let seed = 5; const rr = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + seed / 4294967296 * (b - a); }; let grow = 0, under = 0, inwall = 0, slow = 0, nan = 0, n = 0, vmax = 0; const restT = {};
      for (let rep = 0; rep < 12; rep++) { mv.reset(); for (let i = 0; i < mv.n; i++) mv.push(i, rr(-9, 9) * mv.q[i].K.kg, rr(0, 6) * mv.q[i].K.kg, rr(-9, 9) * mv.q[i].K.kg);
        const E = mv.q.map((q) => 0.5 * (q.vx ** 2 + q.vy ** 2 + q.vz ** 2) + 9.81 * q.y); let t = 0;
        while (mv.awake && t < 13) { mv.step(1 / 60); t += 1 / 60; mv.q.forEach((q, i) => { const e = 0.5 * (q.vx ** 2 + q.vy ** 2 + q.vz ** 2) + 9.81 * q.y; if (!Number.isFinite(e)) nan++; if (e > E[i] + 1e-6) grow = Math.max(grow, e - E[i]); E[i] = e; vmax = Math.max(vmax, Math.hypot(q.vx, q.vy, q.vz)); if (q.y < Wm.topAt(q.x, q.z) + q.r - 1e-3) under++; if (q.rest && !restT[rep + ':' + i]) restT[rep + ':' + i] = t; }); }
        slow = Math.max(slow, t); n += mv.n; for (const q of mv.q) if (Wm.topAt(q.x, q.z) > q.y + 0.2) inwall++; if (mv.awake) nan++; }
      const ts = Object.values(restT).sort((a, b) => a - b);
      check(`drop test: ${n} throws of every kind at up to 14 m/s all come to rest, none under a floor or in a wall, no step adds energy (a rest event rounds the height up to the centimetre: under 0.1 J/kg), no NaN`, nan === 0 && under === 0 && inwall === 0 && grow < 0.0982 && slow < 12.5 && vmax <= 14.5, `rest: half within ${ts[ts.length >> 1].toFixed(1)} s, the last after ${slow.toFixed(1)} s; top speed ${vmax.toFixed(1)} m/s; under ${under}, in a wall ${inwall}, most energy gained ${grow.toExponential(1)} J/kg`); }
    { const mv = new MV.Movables(Wm, 'outpost'), by = (kind) => mv.list.find((p) => p.kind === kind), go = (kind, mom) => { const p = by(kind); if (!p) return null; mv.reset(); const q = mv.q[p.i], e = mv.shot([q.x - 3, q.y, q.z], [q.x + 3, q.y, q.z], mom); return e.length ? Math.hypot(q.vx, q.vy, q.vz) : 0; };
      const can = go('can', momentum('ak47')) ?? go('bottle', momentum('ak47')), drum = go('drum', momentum('ak47')) ?? go('tyre', momentum('ak47')), drumP = go('drum', momentum('glock')) ?? go('tyre', momentum('glock')), miss = (() => { mv.reset(); const q = mv.q[0]; return mv.shot([q.x - 3, q.y + 1.5, q.z], [q.x + 3, q.y + 1.5, q.z], 9).length; })();
      check('weight decides: a rifle round sends a can or a bottle flying and barely shifts a drum or a tyre; a pistol round does not move one enough to tell anyone; a round that passes over moves nothing', can > 4 && drum > 0 && drum < 1 && drumP === 0 && miss === 0, `can ${can.toFixed(1)} m/s, drum ${drum.toFixed(2)} m/s, by a 9 mm ${drumP}`);
      mv.reset(); const q0 = mv.q[0]; const ev = mv.blast(q0.x + 1, q0.y, q0.z, 6, 60).length, far = (mv.reset(), mv.blast(q0.x + 6.5, q0.y + 400, q0.z, 6, 60).length + mv.blast(q0.x, q0.y + 6.2, q0.z, 6, 60).length);
      check('a blast throws what is near and nothing beyond its radius', ev >= 1 && far === 0 && Math.hypot(q0.vx, q0.vz) === 0); }
    const g = readFileSync(new URL('game.js', K), 'utf8'), sm = readFileSync(new URL('sim.js', K), 'utf8');
    check('they block nobody and stop no round: nothing in the mover or the hit test reads them; the list never asks the graphics setting', !/movables|Movables/.test(readFileSync(new URL('controller.js', K), 'utf8')) && !/movables/.test(readFileSync(new URL('world.js', K), 'utf8')) && !/quality|detail|headless|dress/.test(ms.slice(ms.indexOf('export function listMovables'), ms.indexOf('export class Movables'))));
    check('the game: the host\'s match shoots, blasts, bumps and steps them and sends each word once; every machine mirrors and plays it; a joiner is sent the state; a new round resets', /this\.mov\(this\.movables\.shot\(o, e, momentum\(wid/.test(sm) && /this\.mov\(this\.movables\.bump\(this\.players\)\); this\.mov\(this\.movables\.step\(dt\)\)/.test(sm) && (sm.match(/this\.movables\.blast\(/g) || []).length === 2 && /if \(this\.movables\) this\.movables\.reset\(\)/.test(sm) && /if \(type === 'mov'\) \{ if \(W && mfx\) \{ movOf\(\)\.apply\(data\); mfx\.play\(data\); \}/.test(g) && /type: 'movs', data: \{ m: mapId, s \}/.test(g) && /mv\.step\(dt, false\); mfx\.tick\(\)/.test(g));
    { const fx = MV.createMovablesFx({ scene: new THREE.Scene() }), mv = new MV.Movables(Wm, 'outpost'); fx.setWorld(mv); const n1 = fx.count(), g1 = new Set(fx.root.children.map((m) => m.userData.plain.geometry.uuid)).size; fx.setWorld(mv); mv.push(0, 30, 10, 0); for (let k = 0; k < 30; k++) { mv.step(1 / 60); fx.tick(); }
      check('drawing: one mesh per thing and no more after the map is set again, one shared shape and material per kind, a moving thing\'s mesh follows it', n1 === mv.n && fx.count() === mv.n && fx.root.children.length === mv.n && g1 <= MV.MOV_KINDS.length && Math.abs(fx.root.children[0].position.x - mv.q[0].x) < 1e-6, `${fx.count()} meshes, ${g1} shapes`); fx.dispose(); }
  }

  console.log('movement feel (off until the owner says yes) and boot prints');
  {
    const C = await import(new URL('controller.js', K)), PR = await import(new URL('prints.js', K)), Wo = world('outpost'), Wb = world('barracks'), g = readFileSync(new URL('game.js', K), 'utf8');
    const spot = (W, want) => { for (let z = 6; z < W.d - 6; z++) for (let x = 6; x < W.w - 6; x++) { let ok = true; for (let a = -5; a <= 5 && ok; a++) for (let b = -1; b <= 1 && ok; b++) { const i = W.idx(x + a, z + b); ok = i >= 0 && W.flag[i] === 2 && W.h[i] === W.h[W.idx(x, z)] && !(W.B.rid && W.B.rid[i] >= 0) && (W.matName(W.mat[i]) === want) === true; } if (ok) return [x + 0.5, z + 0.5]; } return null; };
    const run = (W, at, feel, secs = 3) => { C.CVARS.sv_feel = feel; const p = { x: at[0] - 4, y: W.groundAt(at[0] - 4, at[1], 5), z: at[1], vx: 0, vy: 0, vz: 0, yaw: -Math.PI / 2, crouch: 0, prone: 0 }; let t = 0, tTop = -1, top = 0; const tr = [];
      for (; t < secs; t += DT) { C.moveStep(W, p, { f: 1, s: 0 }, DT, 6); const sp = Math.hypot(p.vx, p.vz); top = Math.max(top, sp); if (tTop < 0 && sp > 5.4) tTop = t; tr.push(p.x); } const x1 = p.x; let stop = 0; for (let k = 0; k < 400 && Math.hypot(p.vx, p.vz) > 0.01; k++) { C.moveStep(W, p, { f: 0, s: 0 }, DT, 6); stop += DT; } C.CVARS.sv_feel = 0; return { top, tTop, stop, slide: p.x - x1, tr }; };
    const snow = spot(Wo, 'snow'), conc = spot(Wb, 'concrete') || spot(Wb, 'dirt') || spot(Wb, 'sand');
    if (snow && conc) { const a0 = run(Wo, snow, 0, 1.6), a1 = run(Wo, snow, 1, 1.6), c0 = run(Wb, conc, 0, 1.6), c1 = run(Wb, conc, 1, 1.6);
      check('switched off (as shipped) nothing changes; switched on, an ordinary floor is still the classic floor step for step', c0.tr.every((v, i) => v === c1.tr[i]) && c0.stop === c1.stop && C.CVARS.sv_feel === 0);
      check('on snow, switched on: the same top speed, slower to reach it and longer to stop', Math.abs(a1.top - a0.top) < 0.02 && a1.tTop > a0.tTop * 1.1 && a1.slide > a0.slide * 1.15 && a0.tr.some((v, i) => v !== a1.tr[i]), `top ${a0.top.toFixed(2)} / ${a1.top.toFixed(2)} m/s; 5.4 m/s after ${a0.tTop.toFixed(2)} s / ${a1.tTop.toFixed(2)} s; stops in ${a0.slide.toFixed(2)} m / ${a1.slide.toFixed(2)} m (classic / on)`); }
    else check('a level strip of snow and one of plain floor to measure on', false, `${snow} ${conc}`);
    { const drop = (h, feel) => { C.CVARS.sv_feel = feel; const at = conc, p = { x: at[0] - 3, y: Wb.groundAt(at[0], at[1], 5) + h, z: at[1], vx: 5, vy: 0, vz: 0, yaw: -Math.PI / 2, crouch: 0, prone: 0 }; let after = -1, rec = 0, hopped = false;
        for (let k = 0; k < 300; k++) { C.moveStep(Wb, p, { f: after < 0 ? 1 : 0, s: 0, jump: after >= 0 && p.recover > 0 }, DT, 6); if (after < 0 && p.onGround) after = Math.hypot(p.vx, p.vz); if (p.recover > 0) { rec += DT; if (p.vy > 0) hopped = true; } } C.CVARS.sv_feel = 0; return { after, rec, landV: p.landV, hopped }; };
      const j0 = drop(1.2, 1), f0 = drop(5, 0), f1 = drop(5, 1);
      check('a long fall, switched on: part of the run speed is lost on landing and the legs take a moment (no jump meanwhile); a jump-high drop costs nothing; switched off a fall costs nothing', f1.after < f0.after * 0.85 && f1.rec > 0.1 && f1.rec <= 0.47 && !f1.hopped && j0.rec === 0 && f0.rec === 0 && Math.abs(j0.after - f0.after) < 0.3, `5 m drop at 5 m/s (lands at ${f1.landV.toFixed(1)} m/s down): keeps ${f0.after.toFixed(2)} m/s classic, ${f1.after.toFixed(2)} on, ${f1.rec.toFixed(2)} s to recover; 1.2 m drop: ${j0.after.toFixed(2)} m/s, no recovery`); }
    { const pr = PR.createPrints({ scene: new THREE.Scene(), W: Wo }); let n = 0, x = snow[0] - 4; for (let k = 0; k < 600; k++) { x += 5 / 60; if (x > snow[0] + 4) break; if (pr.step('a', x, Wo.groundAt(x, snow[1], 5), snow[1], 5, 0, true)) n++; }
      const m4 = new THREE.Matrix4(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(); pr.mesh.getMatrixAt(0, m4); p0.setFromMatrixPosition(m4); pr.mesh.getMatrixAt(1, m4); p1.setFromMatrixPosition(m4);
      let air = 0; for (let k = 0; k < 200; k++) if (pr.step('b', snow[0] + k * 0.05, 3, snow[1], 5, 0, false)) air++; let none = 0; { const pb = PR.createPrints({ W: Wb }); for (let k = 0; k < 200; k++) if (pb.step('c', conc[0] - 4 + k * 0.04, 0, conc[1], 5, 0, true) && !PR.PRINT_ON[Wb.matName(Wb.mat[Wb.idx(Math.floor(conc[0] - 4 + k * 0.04), Math.floor(conc[1]))])]) none++; pb.dispose(); }
      for (let k = 0; k < 4000; k++) pr.step('d', snow[0] - 4 + (k % 100) * 0.08, 0, snow[1] + (k % 7) * 0.1, k % 200 < 100 ? 5 : -5, 0, true);
      check('boot prints: one a stride on snow, left and right in turn, on the ground, none in the air or on a hard floor, never more than the ring holds', n >= 9 && n <= 12 && Math.abs(Math.abs(p0.z - p1.z) - 0.22) < 0.02 && Math.abs(p0.y - Wo.groundAt(p0.x, p0.z, 5) - 0.012) < 1e-6 && air === 0 && none === 0 && pr.stats().shown === PR.PRINT_MAX && pr.mesh.count === PR.PRINT_MAX, `${n} prints in 8 m at 5 m/s, feet ${Math.abs(p0.z - p1.z).toFixed(2)} m apart, cap ${PR.PRINT_MAX}`); pr.dispose(); }
    check('the game: prints for everyone seen and for the player, each machine its own (nothing sent)', /prints\.step\(p\.id, p\.x, p\.y, p\.z, r\.vx \|\| 0, r\.vz \|\| 0/.test(g) && /prints\.step\(myId, me\.x, me\.y, me\.z/.test(g) && !/send\([^)]*print/.test(g));
  }

}
