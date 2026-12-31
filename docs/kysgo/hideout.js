// Two things in Ballin' Arena that share one joke. (1) The boss's signature beam, the "Saddam Hussein Hiding Spot Beam":
// its danger area is our own drawing of a hiding spot seen from the side, laid flat on the floor: a narrow way in running
// from the boss to his target and a low room off its foot. (2) The hidden hole in the concourse with the man himself in
// it (further down). This file is the shape and the rules as plain numbers, shared by the host (story_sim.js: who is
// hit, who is in the hole) and by every screen (story_client.js: what is drawn), so the two can never disagree.

// ---- the beam ---------------------------------------------------------------------------------------------------------
// Everything is in the boss's own frame: u metres along his aim (dx, dz), v metres across it along (-dz, dx).
// A: the attack's numbers (story.js BOSS.attacks.hide_beam): shaft = half width of the way in, room = how far the low
// room runs along u (it ends at the foot), reach = how far it runs across from the middle of the way in.
// D: how far the foot is from the boss; side: +1 or -1, which way the room leaves the way in.
export const beamFoot = (A, dist) => Math.min(A.maxLen, Math.max(A.minLen, dist + A.room / 2));   // the target stands in the middle of the room's height
export const beamRects = (A, D, side) => [   // [u0, u1, v0, v1]: the way in down to the room, the room (they share an edge and do not overlap)
  [0, D - A.room, -A.shaft, A.shaft],
  side > 0 ? [D - A.room, D, -A.shaft, A.reach] : [D - A.room, D, -A.reach, A.shaft],
];
// the same area as one outline, in order (what is drawn on the floor during the warning)
export const beamOutline = (A, D, side) => [[0, -A.shaft], [D - A.room, -A.shaft], [D - A.room, -A.reach], [D, -A.reach], [D, A.shaft], [0, A.shaft]].map(([u, v]) => [u, side > 0 ? -v : v]);
export const beamLocal = (bm, x, z) => { const dx = x - bm.x, dz = z - bm.z; return [dx * bm.dx + dz * bm.dz, dz * bm.dx - dx * bm.dz]; };
export const beamWorld = (bm, u, v) => [bm.x + bm.dx * u - bm.dz * v, bm.z + bm.dz * u + bm.dx * v];
// is a point of the floor inside the shape (the host asks this for every player when it fires; bm: { x, z, dx, dz, d, s })
export function beamHit(A, bm, x, z) {
  const [u, v] = beamLocal(bm, x, z);
  for (const [u0, u1, v0, v1] of beamRects(A, bm.d, bm.s)) if (u >= u0 && u < u1 && v > v0 && v < v1) return true;
  return false;
}
export const beamArea = (A, D) => 2 * A.shaft * D + (A.reach - A.shaft) * A.room;   // m2, before walls cut it

// ---- the beam on screen (story_client.js; the picture rig) -----------------------------------------------------------
// One floor-hugging sheet of small quads for the fill and one for the outline, written once when a beam starts (no
// per-frame allocation): every quad lies on the surface under its own middle and is only made where the host would
// hit somebody standing there (the same sight test from his eyes), so what is drawn is exactly what is dangerous.
// Two flat pictures complete the drawing: the man lying in the room with our labels and pointer lines, and "WAY IN".
const STEP = 0.25, EDGE = 0.5, LIFT = 0.05;   // the fill's quads are 25 cm: the edge of a shadow thrown by cover is drawn to that
function sheet(THREE, maxQ, mat) {
  const pos = new Float32Array(maxQ * 12), idx = new Uint16Array(maxQ * 6); for (let q = 0; q < maxQ; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 6; m.visible = false;
  return { m, pos, maxQ, n: 0, done() { g.attributes.position.needsUpdate = true; g.setDrawRange(0, this.n * 6); } };
}
// a picture lying on the floor: a grid that follows the ground, its texture's top edge toward the boss
function decal(THREE, nu, nv) {
  const n = (nu + 1) * (nv + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) uv.set([1 - j / nv, 1 - i / nu], (j * (nu + 1) + i) * 2);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; m.renderOrder = 7; m.visible = false;
  return { m, set(bm, top, u0, u1, v0, v1) {
    const [cx, cz] = beamWorld(bm, (u0 + u1) / 2, (v0 + v1) / 2), y0 = top(cx, cz);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [x, z] = beamWorld(bm, u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv); let y = top(x, z); if (Math.abs(y - y0) > 3.4) y = y0; pos.set([x, y + LIFT + 0.02, z], (j * (nu + 1) + i) * 3); }
    g.attributes.position.needsUpdate = true;
  } };
}
// our drawing of the man in the room (a side view, as the famous diagram has it, but our own lines) and the labels.
// m: pixels per metre; the picture covers u from the foot - room - 0.6 to the foot + 2.6 and v from -(shaft + 1) to reach + 1
function roomPicture(A, side, m = 52) {
  const Wm = A.reach + A.shaft + 2, Hm = A.room + 3.2, c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.scale(c.width / (Wm * m), c.height / (Hm * m));   // (a power of two: WebGL 1 shrinks anything else)
  // canvas x runs against v (so the words read left to right for somebody facing the boss), canvas y runs along u
  const X = (v) => (side > 0 ? A.reach + 1 - v : v + A.shaft + 1) * m, Y = (u) => (u + A.room + 0.6) * m, dir = side > 0 ? -1 : 1;   // v here is "toward the room"; dir: which way that is on the canvas
  g.lineCap = g.lineJoin = 'round';
  const mid = -A.room / 2, cx = A.shaft + (A.reach - A.shaft) * 0.5;   // the room's middle
  // the man, lying on his back, feet toward the far end of the room: a big body, a tiny head, the hat and the mustache
  const P = (v, u) => [X(v), Y(u)], ink = '#e6d6b4', line = (pts, w, col = ink) => { g.strokeStyle = col; g.lineWidth = w * m; g.beginPath(); pts.forEach(([v, u], i) => (i ? g.lineTo(...P(v, u)) : g.moveTo(...P(v, u)))); g.stroke(); };
  const blob = (v, u, rv, ru, col = ink) => { g.fillStyle = col; g.beginPath(); g.ellipse(...P(v, u), rv * m, ru * m, 0, 0, Math.PI * 2); g.fill(); };
  const hv = cx - 2.3, floorU = mid + 1.25;   // head end, and the room's floor line (the drawing's "down" is away from the boss)
  line([[A.shaft + 0.5, floorU + 0.28], [A.reach - 0.5, floorU + 0.28]], 0.1, '#ffd23a');   // the mat he lies on
  blob(cx - 0.3, floorU - 0.55, 1.45, 0.62);                                                  // belly
  line([[cx + 0.9, floorU - 0.35], [cx + 2.0, floorU - 1.2], [cx + 2.9, floorU - 0.2]], 0.42);   // a knee up
  line([[cx + 2.9, floorU - 0.2], [cx + 3.25, floorU - 0.55]], 0.36);                            // the foot
  line([[cx - 1.1, floorU - 0.5], [cx - 0.2, floorU - 1.5], [cx + 0.5, floorU - 1.45]], 0.3);     // an arm, hand up: "not here"
  blob(hv, floorU - 0.5, 0.3, 0.3);                                                           // the tiny head
  blob(hv - 0.12, floorU - 0.98, 0.95, 0.3, '#ff5a4a'); line([[hv - 0.1, floorU - 1.2], [hv - 0.02, floorU - 1.5]], 0.09, '#ff5a4a');   // the oversized beret and its stalk
  g.strokeStyle = '#1a1a1a'; g.lineWidth = 0.17 * m; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(...P(hv + 0.05, floorU - 0.72)); g.quadraticCurveTo(...P(hv + 0.05 + k * 0.75, floorU - 0.5), ...P(hv + 0.05 + k * 1.0, floorU - 1.15)); g.stroke(); }   // the mustache: a handlebar three heads wide
  // the labels: our words, a line from each to its thing
  const say = (text, v, u, size, tv, tu) => {
    g.font = `900 ${Math.round(size * m)}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 0.14 * m; g.strokeStyle = '#000'; g.fillStyle = '#ffe14a';
    line([[v, u - size * 0.6], [tv, tu]], 0.07, '#ffe14a'); blob(tv, tu, 0.13, 0.13, '#ffe14a');
    g.strokeStyle = '#000'; g.lineWidth = 0.14 * m; g.strokeText(text, ...P(v, u)); g.fillText(text, ...P(v, u));
  };
  say('HIM', hv + 0.1, 1.4, 0.85, hv + 0.1, floorU - 0.1);
  say('LEG ROOM: NONE', cx + 1.75, 1.4, 0.55, cx + 2.9, floorU + 0.1);
  return c;
}
function mouthPicture(m = 64) {   // 4.6 x 1.5 m, beside the way in: an arrow and two words
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.scale(c.width / (4.6 * m), c.height / (1.5 * m));
  g.font = `900 ${Math.round(0.85 * m)}px system-ui,sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 0.14 * m; g.strokeStyle = '#000'; g.fillStyle = '#ffe14a'; g.lineJoin = 'round';
  g.strokeText('WAY IN', 1.25 * m, 0.78 * m); g.fillText('WAY IN', 1.25 * m, 0.78 * m);
  g.beginPath(); g.moveTo(0.1 * m, 0.75 * m); g.lineTo(0.65 * m, 0.3 * m); g.lineTo(0.65 * m, 0.6 * m); g.lineTo(1.1 * m, 0.6 * m); g.lineTo(1.1 * m, 0.9 * m); g.lineTo(0.65 * m, 0.9 * m); g.lineTo(0.65 * m, 1.2 * m); g.closePath(); g.stroke(); g.fill();
  return c;
}
export function beamView(THREE, A) {
  const fillM = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const lineM = new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const wallM = new THREE.MeshBasicMaterial({ color: 0xff5a40, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });   // the light standing over the shape when it fires: a curtain you can still see through
  const fill = sheet(THREE, Math.ceil(2 * A.shaft / STEP) * Math.ceil(A.maxLen / STEP) + Math.ceil(A.room / STEP) * Math.ceil((A.reach + A.shaft) / STEP) + 8, fillM);
  const edge = sheet(THREE, Math.ceil((2 * A.maxLen + 2 * A.reach + 2 * A.room + 4 * A.shaft) / EDGE) + 16, lineM);
  const box = new THREE.BoxGeometry(1, 1, 1), walls = [new THREE.Mesh(box, wallM), new THREE.Mesh(box, wallM)]; for (const w of walls) { w.visible = false; w.renderOrder = 8; }
  const room = decal(THREE, 12, 8), mouth = decal(THREE, 5, 2), pics = {};
  const group = new THREE.Group(); group.add(fill.m, edge.m, room.m, mouth.m, ...walls);
  let key = '';
  const quad = (sh, bm, W, eye, u0, u1, v0, v1, test = true) => {
    if (sh.n >= sh.maxQ) return;
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, [cx, cz] = beamWorld(bm, uc, vc), y0 = W.topAt(cx, cz);
    if (test && !W.los(eye, { x: cx, y: y0 + 1.2, z: cz })) return;   // he cannot see somebody standing here: no damage, so nothing drawn
    const o = sh.n * 12, C = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]];
    for (let k = 0; k < 4; k++) { const [x, z] = beamWorld(bm, C[k][0], C[k][1]); let y = W.topAt(x + (cx - x) * 0.04, z + (cz - z) * 0.04); if (Math.abs(y - y0) > 0.6) y = y0; sh.pos[o + k * 3] = x; sh.pos[o + k * 3 + 1] = y + LIFT; sh.pos[o + k * 3 + 2] = z; }
    sh.n++;
  };
  const lay = (bm, W) => {   // a new beam: write the sheets and place the pictures
    const eye = { x: bm.x, y: bm.y + 2.6, z: bm.z }, D = bm.d, s = bm.s, top = (x, z) => W.topAt(x, z);
    fill.n = 0; edge.n = 0;
    for (const [u0, u1, v0, v1] of beamRects(A, D, s)) for (let u = u0; u < u1 - 1e-6; u += STEP) for (let v = v0; v < v1 - 1e-6; v += STEP) quad(fill, bm, W, eye, u, Math.min(u1, u + STEP), v, Math.min(v1, v + STEP));
    const O = beamOutline(A, D, s), T = 0.09;   // the outline: a 18 cm line along every side, tested just inside it
    for (let i = 0; i < O.length; i++) {
      const [ua, va] = O[i], [ub, vb] = O[(i + 1) % O.length], L = Math.hypot(ub - ua, vb - va), n = Math.max(1, Math.ceil(L / EDGE)), along = Math.abs(ub - ua) > Math.abs(vb - va);
      for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, u0 = ua + (ub - ua) * a, u1 = ua + (ub - ua) * b, v0 = va + (vb - va) * a, v1 = va + (vb - va) * b;
        if (along) quad(edge, bm, W, eye, Math.min(u0, u1), Math.max(u0, u1), v0 - T, v0 + T); else quad(edge, bm, W, eye, u0 - T, u0 + T, Math.min(v0, v1), Math.max(v0, v1)); }
    }
    fill.done(); edge.done();
    if (typeof document !== 'undefined') {
      const pk = s > 0 ? 'a' : 'b'; if (!pics[pk]) { pics[pk] = new THREE.CanvasTexture(roomPicture(A, s)); pics[pk].colorSpace = THREE.SRGBColorSpace; } if (!pics.m) { pics.m = new THREE.CanvasTexture(mouthPicture()); pics.m.colorSpace = THREE.SRGBColorSpace; }
      room.m.material.map = pics[pk]; room.m.material.needsUpdate = true; mouth.m.material.map = pics.m;
      const va = s > 0 ? -(A.shaft + 1) : -(A.reach + 1), vb = s > 0 ? A.reach + 1 : A.shaft + 1; room.set(bm, top, D - A.room - 0.6, D + 2.6, va, vb);
      const mu = Math.max(1.2, Math.min(D - A.room - 2.2, 3)); mouth.set(bm, top, mu, mu + 1.5, -(A.shaft + 4.95), -(A.shaft + 0.35));   // always on the same side of the way in (the room, when it is on that side too, starts further out)
    }
    const R = beamRects(A, D, s); walls.forEach((w, i) => { const [u0, u1, v0, v1] = R[i], [x, z] = beamWorld(bm, (u0 + u1) / 2, (v0 + v1) / 2), y = W.topAt(x, z); w.scale.set(v1 - v0, 3.4, u1 - u0); w.position.set(x, y + 1.7, z); w.rotation.set(0, Math.atan2(bm.dx, bm.dz), 0); });
  };
  return { group,
    // bm: the host's beam ({ x, y, z, dx, dz, d, s, warn, t }) or null; W: the world; now: seconds
    tick(bm, W, now) {
      if (!bm || !W) { if (key) { key = ''; fill.m.visible = edge.m.visible = room.m.visible = mouth.m.visible = false; walls[0].visible = walls[1].visible = false; } return; }
      const k = `${bm.x}|${bm.z}|${bm.dx}|${bm.dz}|${bm.d}|${bm.s}`; if (k !== key) { key = k; lay(bm, W); }
      const hasPic = !!room.m.material.map;
      fill.m.visible = edge.m.visible = true; room.m.visible = mouth.m.visible = hasPic; walls[0].visible = walls[1].visible = !bm.warn;
      if (bm.warn) { const near = bm.t < 0.5, p = Math.abs(Math.sin(now * (near ? 26 : 9))); fillM.color.set(0xff2020); fillM.opacity = 0.14 + 0.16 * p; lineM.color.set(0xff3a2a); lineM.opacity = 0.75 + 0.25 * p; }
      else { fillM.color.set(0xfff0e8); fillM.opacity = 0.95; lineM.color.set(0xffffff); lineM.opacity = 1; }
    },
    dispose() { for (const t of Object.values(pics)) t.dispose(); fill.m.geometry.dispose(); edge.m.geometry.dispose(); room.m.geometry.dispose(); mouth.m.geometry.dispose(); box.dispose(); } };
}

// ---- the hidden hole (Ballin' Arena, the east concourse) ---------------------------------------------------------------
// A little hole dug in the floor in front of the Lost & Found hut. At its foot a passage runs under the hut's front wall
// into a low room, and there he lies on his mat. The world is a height grid (one height per cell, world.js), so nothing
// here is an overhang in the collision: the room is its own cells, walled in by the hut (nobody can get onto the lid
// that covers it), and the lid, the hut's roof and the board over the passage are looks only.
//   top view (x east, z south), the map cells from (x, z):        . . . . . W W W W W      W hut wall     D the hole's deep end
//                                                                  . . . . . W C C b W      C room         b his ledge
//                                                                  R R R D D P C C b W      R the slope out P passage under the wall
//                                                                  R R R D D P C C b W
//                                                                  . . . . . W C C b W  ... and one more row of W
export const HIDE = { depth: -2.6, grace: 12, warn: 8, lock: 30, babble: 4.5 };   // metres; seconds you may stay during a fight, when he starts to fuss, how long the hole then stays shut to you, seconds between his lines
const FLAG_SOLID = 0;   // (world.js: bots plan their paths over cells flagged 2 only, set dressing and loose props are put on those only; walking and falling go by height alone)
export function digHideout(B, x, z) {
  const dp = HIDE.depth, hut = [x + 5, z, x + 10, z + 5], cut = (x0, z0, x1, z1) => { for (let zz = z0; zz < z1; zz++) for (let xx = x0; xx < x1; xx++) B.flag[zz * B.w + xx] = FLAG_SOLID; };
  B.open(x - 1, z + 1, x + 5, z + 5, 0, 'dirt');                                 // trodden earth round the hole (its walls are this earth)
  B.block(hut[0], hut[1], hut[2], hut[3], 3.0, 'metal');                         // the hut
  B.ramp(x, z + 2, x + 3, z + 4, dp, 0, '-x', 'dirt');                           // the way back out: a slope anybody can walk up
  B.block(x + 3, z + 2, x + 5, z + 4, dp, 'dirt');                               // the hole
  B.block(x + 5, z + 2, x + 6, z + 4, dp, 'dirt');                               // under the front wall
  B.block(x + 6, z + 1, x + 8, z + 4, dp, 'dirt');                               // the room
  B.block(x + 8, z + 1, x + 9, z + 4, dp + 0.5, 'darkwood');                     // his ledge
  cut(x, z + 2, x + 3, z + 4);
  B.roof(x + 6, z + 1, x + 9, z + 4, -0.3, 'concrete').roof(x + 5, z + 2, x + 6, z + 4, -0.3, 'concrete');   // the low lid
  B.roof(x + 6, z + 1, x + 9, z + 4, 2.7, 'metal').roof(x + 5, z + 2, x + 6, z + 4, 2.7, 'metal');           // the hut's top, flush with its walls
  B.sign(x + 5 - 0.03, z + 3, 1.52, -Math.PI / 2, 'LOST\n&\nFOUND\n(mostly lost)', 2.06, 2.9, '#2c3a30', '#f3e9b0');   // the board that closes the hut's front over the passage
  B.sign(x + 9 - 0.03, z + 1.85, -1.0, -Math.PI / 2, 'NOBODY\nIS HERE', 1.3, 0.66, '#e8e0c8', '#7a1a14');              // his own notice, over the ledge
  B.prop('lamp', x + 6.3, z + 1.3, {});                                          // light for the room: the level's own lamp (its post is the room's prop, its head is up inside the hut)
  B.zone('Lost & Found', x - 1, z, x + 10, z + 5);
  // box: everything below the floor (who is "in the hole"); room: where you have found him; out: where the thrown-out land
  B.hideout = { x, z, depth: dp, box: [x, z + 1, x + 9, z + 4], room: [x + 5, z + 1, x + 9, z + 4], out: [x - 1.6, z + 3], bed: [x + 8.5, z + 2.5, dp + 0.5] };
  return B;
}
// is somebody at (x, z) with their feet at y down in the hole (the lower half of the slope counts, the upper half is "out")
export const inHideout = (h, x, z, y) => !!h && y < h.depth * 0.5 && x >= h.box[0] && x < h.box[2] && z >= h.box[1] && z < h.box[3];
export const inHideRoom = (h, x, z, y) => inHideout(h, x, z, y) && x >= h.room[0] && z >= h.room[1] && x < h.room[2] && z < h.room[3];
// what he says: made-up sounds only. No word of any language, no accent, nothing spelled to sound like one (boss.test.mjs
// holds a word list they are checked against)
export const BABBLE = ['Blorp! Fnib glonka, fnib!', 'Snorfle plimbo? Wibba-woop.', 'Mrrf. Gnarp floob gnarp.', 'Pibba... nyoop hoomf.', 'Skrabbo bweh, tibbo tibbo!', 'Yoff plep! Dibbo frubb?'];
export const BABBLE_WARN = ['Fwip fwip! Glorn... glorn!', 'Hrmf! Plimbo yoff, plimbo!'], BABBLE_OUT = ['GLORN! Pfffbt!'];

// ---- the man in the room (story_client.js; the picture rig) ------------------------------------------------------------
// A cartoon of one man, a joke on him alone: a tiny head, a giant mustache, an oversized beret, a wild beard, a big belly
// and no leg room. Built here from plain shapes. He lies on his back on the ledge, head to the south, head lifted to
// stare at whoever walks in, one finger up. Beside him: a desk fan, a tin, a lantern.
// He is painted, not lit: the light of his lantern is worked into the colours once, here, so he reads the same on every
// graphics setting however dark the room's own shading comes out (the level's light reaches no prop under a roof).
export function hideoutView(THREE, h, W) {
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color(), LX = -0.33, LY = 0.72, LZ = 0.61;
  const add = (list, geo, col, pos, rot = [0, 0, 0], sc = [1, 1, 1]) => {
    const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(_m.compose(new THREE.Vector3(...pos), _q.setFromEuler(_e.set(...rot)), new THREE.Vector3(...sc))); g.computeVertexNormals();
    const n = g.attributes.position.count, c = new Float32Array(n * 3), N = g.attributes.normal.array; _c.set(col);
    for (let i = 0; i < n; i++) { const d = N[i * 3] * LX + N[i * 3 + 1] * LY + N[i * 3 + 2] * LZ, k = (0.5 + 0.62 * Math.max(0, d) + 0.1 * Math.max(0, N[i * 3 + 1])) * (0.96 + ((i * 7919) % 13) / 160); c[i * 3] = Math.min(1, _c.r * k * 1.06); c[i * 3 + 1] = Math.min(1, _c.g * k); c[i * 3 + 2] = Math.min(1, _c.b * k * 0.9); }   // lantern light from above, the room's side and his feet's end, a little warm
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); list.push(g);
  };
  const merge = (list) => { let n = 0; for (const g of list) n += g.attributes.position.count; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); return out; };
  const SPH = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b), CAP = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10), CYL = (r0, r1, l, s = 12) => new THREE.CylinderGeometry(r0, r1, l, s), BOX = (x, y, z) => new THREE.BoxGeometry(x, y, z), CONE = (r, l) => new THREE.ConeGeometry(r, l, 7);
  // a limb from a to b
  const limb = (list, a, b, r, col) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); _e.setFromQuaternion(_q); add(list, CAP(r, L), col, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [_e.x, _e.y, _e.z]); };
  // figure space: x from his feet (-) to his head (+), y up from the ledge, z toward the room
  const COAT = '#80855f', TROUSER = '#5a544c', SKIN = '#d6aa80', HAIR = '#241d17', GREY = '#9a968e', WHITE = '#f1eee4', BERET = '#4c6638', body = [], still = [];
  add(still, BOX(2.34, 0.05, 0.86), '#8e3b2c', [0.05, 0.025, 0]); for (const x of [-0.85, -0.25, 0.35, 0.95]) add(still, BOX(0.09, 0.052, 0.86), '#d8c690', [x, 0.027, 0]);   // the mat
  add(still, BOX(0.42, 0.24, 0.56), '#a39a86', [0.9, 0.17, 0], [0, 0, 0.28]);                                                                                  // the pillow
  add(body, SPH(0.3, 18, 12), COAT, [0.2, 0.3, 0], [0, 0, 0], [1.75, 0.95, 1.22]);     // chest and shoulders
  limb(body, [-0.38, 0.2, 0.15], [-0.72, 0.6, 0.2], 0.115, TROUSER); limb(body, [-0.72, 0.6, 0.2], [-1.0, 0.17, 0.17], 0.095, TROUSER);       // the near leg, knee up
  limb(body, [-0.38, 0.2, -0.15], [-0.68, 0.52, -0.2], 0.115, TROUSER); limb(body, [-0.68, 0.52, -0.2], [-1.0, 0.15, -0.16], 0.095, TROUSER);  // the far leg
  for (const z of [0.17, -0.16]) { add(body, SPH(0.1, 10, 8), '#b9b4a6', [-1.06, 0.22, z], [0, 0, 0.5], [0.8, 1.7, 0.9]); }                    // socks, toes up
  add(body, SPH(0.035, 8, 6), SKIN, [-1.1, 0.4, 0.2]);                                                                                         // and a toe through one of them
  limb(body, [0.42, 0.42, -0.3], [0.1, 0.5, -0.34], 0.085, COAT); limb(body, [0.1, 0.5, -0.34], [-0.05, 0.6, -0.1], 0.075, COAT); add(body, SPH(0.075, 8, 6), SKIN, [-0.08, 0.63, -0.05]);   // the far arm, hand on his belly
  limb(body, [0.42, 0.36, 0.32], [0.08, 0.2, 0.44], 0.085, COAT); limb(body, [0.08, 0.2, 0.44], [-0.22, 0.42, 0.3], 0.075, COAT); add(body, SPH(0.07, 8, 6), SKIN, [-0.25, 0.47, 0.27]);       // the near arm along his side, hand on his belly too
  limb(body, [-0.25, 0.5, 0.27], [-0.24, 0.66, 0.26], 0.022, SKIN);                                                                             // one finger up: "a moment"
  // the head: tiny, lifted off the pillow to stare at whoever walks in. Face frame: u toward the crown (half along the
  // body, half up), n out of the face (toward the room), r across it
  const HC = [0.95, 0.5, 0.1], R = 0.1, V = (x, y, z) => new THREE.Vector3(x, y, z), u = V(0.64, 0.74, 0.2).normalize(), n = V(-0.1, -0.15, 1).projectOnPlane(u).normalize(), r = new THREE.Vector3().crossVectors(u, n);
  const F = (up, across, out) => [HC[0] + u.x * up + r.x * across + n.x * out, HC[1] + u.y * up + r.y * across + n.y * out, HC[2] + u.z * up + r.z * across + n.z * out];
  const FR = (roll = 0, tip = 0) => { _q.setFromRotationMatrix(_m.makeBasis(r, u, n)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tip, 0, roll))); const e = new THREE.Euler().setFromQuaternion(_q); return [e.x, e.y, e.z]; };   // a part turned with the face (local x across, y to the crown, z out)
  const head = [];
  add(head, SPH(R, 16, 12), SKIN, HC); limb(head, [0.66, 0.4, 0.03], F(-0.07, 0, -0.03), 0.07, COAT);   // (and the collar it rises out of)
  for (const s of [-1, 1]) { add(head, SPH(0.046, 12, 8), WHITE, F(0.03, s * 0.047, R * 0.78)); add(head, SPH(0.02, 8, 6), '#101010', F(0.026, s * 0.04, R * 0.78 + 0.036)); add(head, BOX(0.085, 0.03, 0.03), HAIR, F(0.092, s * 0.05, R * 0.8), FR(-s * 0.45)); }   // goggle eyes, heavy brows
  add(head, SPH(0.016, 8, 6), SKIN, F(-0.012, 0, R + 0.008));                                                                                   // a plain small nose
  // the mustache: one fat bushy bar under his nose, more than twice as wide as his head, drooping past the corners of his mouth and
  // turned up a little at its ends (four long thin pieces curling up to his hat read as an insect's feelers, not as a mustache)
  for (const s of [-1, 1]) { const P = [F(-0.042, 0, R * 1.0), F(-0.058, s * 0.085, R * 0.97), F(-0.07, s * 0.17, R * 0.86), F(-0.045, s * 0.225, R * 0.76)], rr = [0.044, 0.041, 0.03]; for (let i = 0; i < 3; i++) limb(head, P[i], P[i + 1], rr[i], HAIR);
    add(head, SPH(0.026, 8, 6), HAIR, F(-0.028, s * 0.238, R * 0.74)); }
  // the beard: wild, every way but tidy, greying, down over his collar
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, k = (i * 37) % 7, len = 0.13 + k * 0.035, sp = 0.5 + ((i * 13) % 5) * 0.2, across = Math.cos(a) * 0.06, out = Math.sin(a) * 0.04 + 0.05;
    const from = F(-0.075, across, out), to = F(-0.075 - len, across * (1 + sp * 2.4), out + Math.sin(a) * sp * 0.13 + 0.03), d = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]); _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); _e.setFromQuaternion(_q);
    add(head, CONE(0.026 + (k % 3) * 0.007, d.length()), i % 4 === 0 ? WHITE : i % 3 === 0 ? GREY : HAIR, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], [_e.x, _e.y, _e.z]); }
  // the beret: far too big, a floppy plate pushed back off his brow like a halo, its band on the crown of his head and a bobble on top
  add(head, SPH(0.31, 22, 10), BERET, F(R + 0.0, 0.05, -0.17), FR(-0.2, -0.75), [1, 0.2, 1]); add(head, CYL(R * 0.8, R * 0.95, 0.03, 16), BERET, F(R * 0.93, 0, -0.03), FR()); add(head, SPH(0.035, 8, 6), '#c8402e', F(R + 0.06, 0.06, -0.12));   // (the band sits on his crown: at his brow it was a green bar across the middle of the tiny face)
  // beside him: a desk fan at his feet, a tin, a lantern at his head
  add(still, CYL(0.1, 0.12, 0.03), '#2a2c30', [-0.98, 0.065, -0.25]); add(still, CYL(0.016, 0.016, 0.2, 6), '#2a2c30', [-0.98, 0.17, -0.25]); add(still, new THREE.TorusGeometry(0.14, 0.012, 5, 18), '#9aa0a8', [-0.98, 0.32, -0.25], [0, Math.PI / 2, 0]);
  add(still, CYL(0.055, 0.055, 0.12), '#b03a2a', [0.95, 0.11, -0.33]); add(still, CYL(0.056, 0.056, 0.05), '#e8e0c8', [0.95, 0.11, -0.33]);
  add(still, CYL(0.05, 0.06, 0.03), '#3a3a3e', [1.12, 0.065, 0.3]); add(still, CYL(0.06, 0.03, 0.04), '#3a3a3e', [1.12, 0.215, 0.3]);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const group = new THREE.Group(), fig = new THREE.Group(), belly = new THREE.Mesh((() => { const l = []; add(l, SPH(0.3, 18, 12), COAT, [0, 0, 0], [0, 0, 0], [1.25, 1, 1.2]); return merge(l); })(), mat);
  belly.position.set(-0.12, 0.34, 0); fig.add(new THREE.Mesh(merge(still), mat), new THREE.Mesh(merge(body), mat), new THREE.Mesh(merge(head), mat), belly);
  const blades = new THREE.Mesh((() => { const l = []; for (let k = 0; k < 3; k++) add(l, BOX(0.012, 0.11, 0.05), '#d8dce4', [0, Math.cos(k * 2.094) * 0.06, Math.sin(k * 2.094) * 0.06], [k * 2.094, 0, 0]); return merge(l); })(), mat); blades.position.set(-0.98, 0.32, -0.25); fig.add(blades);
  const glow = new THREE.Mesh(SPH(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.1), fog: false })); glow.position.set(1.12, 0.14, 0.3); fig.add(glow);
  // onto the ledge: his length runs along the map's z (head south), the room is to the west (-x)
  fig.position.set(h.bed[0], h.bed[2], h.bed[1] - 0.14); fig.rotation.y = -Math.PI / 2; fig.scale.setScalar(1.05); group.add(fig);
  // what he says: a bubble over him (our made-up sounds), drawn once per line
  let bub = null, bubT = 0, tex = null;
  const say = (text, secs = 3.6) => {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); if (!g || !g.fillRect) return;
    g.fillStyle = '#f1ecd9'; g.strokeStyle = '#111'; g.lineWidth = 6; const rr = 34; g.beginPath(); g.moveTo(rr, 6); g.lineTo(512 - rr, 6); g.quadraticCurveTo(506, 6, 506, rr); g.lineTo(506, 96 - rr + 6); g.quadraticCurveTo(506, 96, 512 - rr, 96); g.lineTo(300, 96); g.lineTo(256, 124); g.lineTo(240, 96); g.lineTo(rr, 96); g.quadraticCurveTo(6, 96, 6, 96 - rr + 6); g.lineTo(6, rr); g.quadraticCurveTo(6, 6, rr, 6); g.closePath(); g.fill(); g.stroke();
    let fs = 44; g.fillStyle = '#0a0a0a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${fs}px system-ui,sans-serif`; while (g.measureText(text).width > 470 && fs > 16) { fs -= 2; g.font = `900 ${fs}px system-ui,sans-serif`; } g.fillText(text, 256, 52);
    if (tex) tex.dispose(); tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    if (!bub) { bub = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })); bub.scale.set(1.32, 0.33, 1); bub.position.set(h.bed[0] - 0.3, h.bed[2] + 1.12, h.bed[1] + 0.72); bub.renderOrder = 9; group.add(bub); }
    bub.material.map = tex; bub.material.needsUpdate = true; bub.visible = true; bubT = secs;
  };
  return { group, say,
    tick(dt, now) { belly.scale.setScalar(1 + Math.sin(now * 1.7) * 0.035); blades.rotation.x = now * 14; if (bub && bub.visible) { bubT -= dt; if (bubT <= 0) bub.visible = false; else bub.position.y = h.bed[2] + 1.12 + Math.sin(now * 5) * 0.012; } },
    dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); mat.dispose(); glow.material.dispose(); if (tex) tex.dispose(); if (bub) bub.material.dispose(); } };
}
