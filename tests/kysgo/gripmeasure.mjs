// What a viewer sees of the support hand on a gun, measured on the posed skin itself (the mesh as drawn, not the solver's finger bars):
// for each finger how far its flesh rises above the handguard's top line where it is, the fan between neighbouring fingers as seen from the
// side (the angle of each finger's last two bones in the gun's side plane), and which side of the gun each fingertip is on. Shared by
// zhands.test.mjs and the tools that print the numbers for every gun.
const FN = ['Index', 'Middle', 'Ring', 'Pinky'], idx = new WeakMap();
// the body mesh's vertices that belong to each finger bone of one hand (by their heaviest weight)
function fingerVerts(mesh, B, side) {
  let m = idx.get(mesh); if (m && m[side]) return m[side]; if (!m) idx.set(mesh, (m = {}));
  const bones = mesh.skeleton.bones, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, want = new Map();
  for (const fn of FN.concat('Thumb')) for (let k = 1; k <= 3; k++) { const b = B[side + 'Hand' + fn + k]; if (b) want.set(bones.indexOf(b), fn + k); }
  const out = {}; for (let i = 0; i < si.count; i++) { let bw = 0, bi = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = si.getComponent(i, c); } } const nm = want.get(bi); if (nm) (out[nm] || (out[nm] = [])).push(i); }
  return (m[side] = out);
}
// the top of the gun's section at a point along it (gun space, metres): the highest surface within 3.5 cm of the middle, from the grasp field
export function topAt(G, f, z) {
  const CELL = 0.004, iz0 = Math.round((z - f.z0) / CELL - 0.5); let top = -Infinity;
  for (let iz = Math.max(0, iz0 - 1); iz <= Math.min(f.nz - 1, iz0 + 1); iz++) for (let iy = f.ny - 1; iy >= 0; iy--) { const y = f.y0 + (iy + 0.5) * CELL; if (y <= top) break; let hit = false;
    for (let ix = 0; ix < f.nx; ix++) { const x = f.x0 + (ix + 0.5) * CELL; if (Math.abs(x) > 0.035) continue; if (f.g[iz * f.sxy + iy * f.nx + ix] * 0.00025 < 0.0025) { hit = true; break; } } if (hit) { top = Math.max(top, y); break; } }
  return top;
}
// p: a soldier (makeSoldier) holding gm, posed; returns { fingers: { Index: { rise, tipRise, side, ang, dir }, ..., Thumb }, spread: [index-middle, middle-ring, ring-little] (degrees between
// their last two bones' lines, + where they fan apart, - where they close in), side: the same seen from the gun's side (signed the same way), gap: flesh between neighbours (metres), maxRise / maxTipRise (metres above the top line, + above), maxSpread }
export function supportLook(THREE, G, p, gm, side = 'Left') {
  const f = G.gunField(gm); if (!f) return null; let body = null; p.g.traverse((o) => { if (o.isSkinnedMesh && /person_body/.test(o.name) && o.visible !== false) body = body || o; }); if (!body) return null;
  const B = p.bones, V = fingerVerts(body, B, side), sW = new THREE.Vector3().setFromMatrixColumn(gm.matrixWorld, 0).length(), inv = new THREE.Matrix4().copy(gm.matrixWorld).invert(), v = new THREE.Vector3();
  const toG = (w) => w.applyMatrix4(inv).multiplyScalar(sW), at = (i) => toG(body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld)), joint = (nm) => toG(B[side + 'Hand' + nm].getWorldPosition(new THREE.Vector3()));
  const res = { fingers: {}, spread: [], side: [], maxRise: -1, maxTipRise: -1, maxSpread: 0 };
  for (const fn of FN.concat('Thumb')) { const last = V[fn + '3'] ? 3 : 2, dv = V[fn + last]; if (!dv) continue; const j = joint(fn + last), jm = joint(fn + 2);   // (from the second joint: the middle and end bones; the little finger's and thumb's second bone carries both)
    let far = 0, rise = -1, tipRise = -1; const pts = dv.map((i) => at(i).clone()); for (const q of pts) far = Math.max(far, q.distanceTo(j));
    const tip = new THREE.Vector3(); let n = 0; for (const q of pts) { const r = q.y - topAt(G, f, q.z); if (r > tipRise) tipRise = r; if (q.distanceTo(j) > 0.7 * far) { tip.add(q); n++; } } tip.multiplyScalar(1 / Math.max(1, n));
    for (let k = 1; k < last; k++) for (const i of V[fn + k] || []) { const q = at(i); const r = q.y - topAt(G, f, q.z); if (r > rise) rise = r; } rise = Math.max(rise, tipRise);
    const d = tip.clone().sub(jm), ang = Math.atan2(d.y, -d.z) * 57.2958;   // (in the side plane: 0 = pointing forward along the bore, 90 = straight up)
    res.fingers[fn] = { rise, tipRise, side: tip.x, ang, tip: tip.clone(), dir: d.clone().normalize(), jm: jm.clone() };
    if (fn !== 'Thumb') { res.maxRise = Math.max(res.maxRise, rise); res.maxTipRise = Math.max(res.maxTipRise, tipRise); } }
  // the gap between neighbouring fingers at their middle and end bones (flesh to flesh, mm apart: a holding hand's fingers lie against each other; open gaps read as a spread hand)
  res.gap = []; { const pts = {}; for (const fn of FN) { const last = V[fn + '3'] ? 3 : 2; pts[fn] = [].concat(V[fn + 2] || [], last === 3 ? V[fn + 3] || [] : []).map((i) => at(i).clone()); }
    for (let i = 0; i < 3; i++) { const A = pts[FN[i]], Bp = pts[FN[i + 1]]; if (!A.length || !Bp.length) continue; let m = Infinity; for (const a of A) for (const b of Bp) { const d = a.distanceToSquared(b); if (d < m) m = d; } res.gap.push(Math.sqrt(m)); } }
  res.maxGap = Math.max(0, ...res.gap);
  for (let i = 0; i < 3; i++) { const a = res.fingers[FN[i]], b = res.fingers[FN[i + 1]]; if (!a || !b) continue; let d = Math.abs(a.ang - b.ang); if (d > 180) d = 360 - d; const sd = Math.hypot(a.tip.y - b.tip.y, a.tip.z - b.tip.z) >= Math.hypot(a.jm.y - b.jm.y, a.jm.z - b.jm.z) ? 1 : -1; res.side.push(d * sd); const d3 = Math.acos(Math.max(-1, Math.min(1, a.dir.dot(b.dir)))) * 57.2958 * (a.tip.distanceTo(b.tip) >= a.jm.distanceTo(b.jm) ? 1 : -1); res.spread.push(d3); res.maxSpread = Math.max(res.maxSpread, d3); }   // (+: the tips further apart than the middle joints, a fan; -: closing in, as fingers that lie against each other do)
  return res;
}
