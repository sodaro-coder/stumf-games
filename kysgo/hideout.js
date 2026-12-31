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
  const P = (v, u) => [X(v), Y(u)], ink = '#fff4e0', line = (pts, w, col = ink) => { g.strokeStyle = col; g.lineWidth = w * m; g.beginPath(); pts.forEach(([v, u], i) => (i ? g.lineTo(...P(v, u)) : g.moveTo(...P(v, u)))); g.stroke(); };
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
