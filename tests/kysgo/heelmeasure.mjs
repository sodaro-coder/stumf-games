// Where a gun's grip shows through the firing hand (fire3: the back strap of a pistol's grip stood out through the heel of the hand, a dark triangle on the Glock, in the side
// views). Measured on the posed skin (the mesh as drawn): the hand's skin points (palm, heel, wrist, finger roots) that lie inside the gun's solid (rays from each point cross the
// gun's triangles an odd number of times, two of three rays agreeing) and face the viewer: towards the firing hand's side or behind the gun (the skin's normal within 60 degrees
// of +x or of +z, gun space). Skin pressed into the grip's side faces the gun (-x) and is left out: a viewer does not see it. Depth: how far inside the gun's surface.
const vCache = new WeakMap(), gCache = new WeakMap();
function handVerts(mesh, B, side) { let m = vCache.get(mesh); if (m && m[side]) return m[side]; if (!m) vCache.set(mesh, (m = {})); const bones = mesh.skeleton.bones, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, want = new Set([bones.indexOf(B[side + 'Hand']), bones.indexOf(B[side + 'ForeArm'])]);
  for (const fn of ['Index', 'Middle', 'Ring', 'Pinky']) { const b = B[side + 'Hand' + fn + '1']; if (b) want.add(bones.indexOf(b)); }
  const out = []; for (let i = 0; i < si.count; i++) { let bw = 0, bi = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = si.getComponent(i, c); } } if (want.has(bi)) out.push(i); } return (m[side] = Int32Array.from(out)); }
function gunTris(THREE, gm, sW) {   // every visible mesh of the gun, in gun space (metres), as one flat list of triangles
  let c = gCache.get(gm); if (c && c.n === gm.children.length && c.real === gm.userData.real) return c.T; const inv = new THREE.Matrix4().copy(gm.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), out = [];
  gm.traverse((o) => { if (!o.isMesh || !o.visible || o === gm.userData.flash) return; for (let q = o.parent; q && q !== gm; q = q.parent) if (!q.visible) return; const P = o.geometry.attributes.position, ix = o.geometry.index; if (!P) return; M.multiplyMatrices(inv, o.matrixWorld); const n = ix ? ix.count : P.count;
    for (let k = 0; k < n; k++) { v.fromBufferAttribute(P, ix ? ix.getX(k) : k).applyMatrix4(M).multiplyScalar(sW); out.push(v.x, v.y, v.z); } });
  const T = Float32Array.from(out); gCache.set(gm, { n: gm.children.length, real: gm.userData.real, T }); return T; }
function rayHits(T, ox, oy, oz, dx, dy, dz) { let n = 0; for (let a = 0; a < T.length; a += 9) { const b = a + 3, c = a + 6;
    const e1x = T[b] - T[a], e1y = T[b + 1] - T[a + 1], e1z = T[b + 2] - T[a + 2], e2x = T[c] - T[a], e2y = T[c + 1] - T[a + 1], e2z = T[c + 2] - T[a + 2], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) continue;
    const id = 1 / det, tx = ox - T[a], ty = oy - T[a + 1], tz = oz - T[a + 2], u = (tx * px + ty * py + tz * pz) * id; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (dx * qx + dy * qy + dz * qz) * id; if (w < 0 || u + w > 1) continue; if ((e2x * qx + e2y * qy + e2z * qz) * id > 0) n++; } return n; }
const RAYS = [[0.97, 0.17, 0.13], [-0.2, 0.96, 0.19], [0.15, -0.3, 0.94]].map((r) => { const l = Math.hypot(...r); return r.map((x) => x / l); });
// returns { n (skin points shown through, 1 mm or more inside), depth (metres, the deepest), at (gun space, cm as an array), pts }
export function gripThrough(THREE, G, FM, p, gm, side = 'Right', sx = side === 'Left' ? -1 : 1) {
  const f = G.gunField(gm), body = FM.bodyOf(p); if (!f || !body) return null; const B = p.bones, VI = handVerts(body, B, side), sW = new THREE.Vector3().setFromMatrixColumn(gm.matrixWorld, 0).length(), inv = new THREE.Matrix4().copy(gm.matrixWorld).invert(), T = gunTris(THREE, gm, sW);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), g = body.geometry, nrm = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = body.skeleton.bones, bi = body.skeleton.boneInverses, M = new THREE.Matrix4(), Bm = new THREE.Matrix4(), acc = new Float64Array(16);
  body.skeleton.update(); const PV = new Map();   // posed place and normal of each hand vertex (gun space)
  for (const i of VI) { body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld).applyMatrix4(inv).multiplyScalar(sW);
    acc.fill(0); for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (!w) continue; Bm.multiplyMatrices(bones[si.getComponent(i, k)].matrixWorld, bi[si.getComponent(i, k)]); for (let e = 0; e < 16; e++) acc[e] += Bm.elements[e] * w; }
    M.fromArray(acc); M.premultiply(body.bindMatrixInverse).multiply(body.bindMatrix); n.fromBufferAttribute(nrm, i).transformDirection(M).transformDirection(body.matrixWorld).transformDirection(inv); PV.set(i, [v.x, v.y, v.z, n.x, n.y, n.z]); }
  // the skin's surface every 2 mm or closer (its vertices lie 4 to 8 mm apart: a corner of the grip came through between them)
  const ix = g.index, nt = (ix ? ix.count : si.count) / 3; let cnt = 0, depth = 0, at = null, area = 0; const pts = [], q = [0, 0, 0], qn = [0, 0, 0];
  for (let t = 0; t < nt; t++) { const A = PV.get(ix ? ix.getX(t * 3) : t * 3), Bv = PV.get(ix ? ix.getX(t * 3 + 1) : t * 3 + 1), Cv = PV.get(ix ? ix.getX(t * 3 + 2) : t * 3 + 2); if (!A || !Bv || !Cv) continue;
    if (G.fieldAt(f, (A[0] + Bv[0] + Cv[0]) / 3, (A[1] + Bv[1] + Cv[1]) / 3, (A[2] + Bv[2] + Cv[2]) / 3) > 0.02) continue;
    const L = Math.max(Math.hypot(A[0] - Bv[0], A[1] - Bv[1], A[2] - Bv[2]), Math.hypot(A[0] - Cv[0], A[1] - Cv[1], A[2] - Cv[2])), m = Math.max(1, Math.ceil(L / 0.002)), ta = 0.5 * Math.hypot(...[0, 1, 2].map((k) => { const u = [Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], w = [Cv[0] - A[0], Cv[1] - A[1], Cv[2] - A[2]]; return u[(k + 1) % 3] * w[(k + 2) % 3] - u[(k + 2) % 3] * w[(k + 1) % 3]; })), per = ta / ((m + 1) * (m + 2) / 2);
    for (let a = 0; a <= m; a++) for (let b = 0; a + b <= m; b++) { const wa = a / m, wb = b / m, wc = 1 - wa - wb; for (let k = 0; k < 3; k++) { q[k] = A[k] * wc + Bv[k] * wa + Cv[k] * wb; qn[k] = A[k + 3] * wc + Bv[k + 3] * wa + Cv[k + 3] * wb; }
      const d = G.fieldAt(f, q[0], q[1], q[2]); if (d < 0.001 || d > 0.03) continue; const nl = Math.hypot(qn[0], qn[1], qn[2]); if (!(qn[0] * sx > 0.5 * nl || qn[2] > 0.5 * nl)) continue;
      let odd = 0; for (const r of RAYS) if (rayHits(T, q[0], q[1], q[2], r[0], r[1], r[2]) & 1) odd++; if (odd < 2) continue;
      cnt++; area += per; pts.push([q[0], q[1], q[2], d]); if (d > depth) { depth = d; at = [q[0] * 100, q[1] * 100, q[2] * 100]; } } }
  return { n: cnt, area, depth, at, pts };
}
