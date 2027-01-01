// phone5: what the world's chunk size does to draws and triangles over many views, not one still. Builds a map as the game does
// (world.js, the profile's world options, the map's compiled visibility set where it has one) with each chunk size asked for, then
// looks from the spawns and from random standing spots (seeded), eight directions each, at a phone's landscape view (74 degree
// vertical, 844x390), and counts the world meshes three would draw (bounding sphere in the frustum, PVS tile visible) and their
// triangles. Only the world's own meshes: people, guns and placed props do not change with the chunk size. Counts in node (no GPU).
//   node tools/phone/chunkcull.mjs <kysgo folder> <map> <tier: potato|low|medium|high> [chunk tiles list=2,4,8] [spots=40] [ua=android|iphone]
import path from 'node:path';
const [, , ROOT0 = 'kysgo', MAP = 'barracks', TIER = 'low', LIST = '2,4,8', SPOTS = '40', UAK = 'android'] = process.argv;
const ROOT = path.resolve(ROOT0);
await import('../../tests/kysgo/env.mjs');
const UA = UAK === 'iphone' ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  : 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const THREE = await import(path.join(ROOT, '../sdk/three.module.min.js'));
const { MAPS } = await import(path.join(ROOT, 'maps.js')), Wm = await import(path.join(ROOT, 'world.js')), G = await import(path.join(ROOT, 'graphics.js'));
let PV = null, PD = null; try { PV = await import(path.join(ROOT, 'pvs.js')); PD = (await import(path.join(ROOT, 'pvs_data.js'))).PVS_DATA; } catch (e) { /* an old checkout */ }
const gfx = new G.GraphicsSettingsManager(G.codeOf ? G.codeOf(TIER) : G.QSTEPS[G.TIERS.indexOf(TIER)], { navigator: { userAgent: UA, hardwareConcurrency: 8, maxTouchPoints: 5 } });
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const cam = new THREE.PerspectiveCamera(73.74, 844 / 390, 0.05, 400); cam.rotation.order = 'YXZ';
const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
const out = { map: MAP, tier: TIER, ua: UAK, runs: [] };
for (const ct of LIST.split(',').map(Number)) {
  seed = 12345;
  const opt = { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }; if (ct) opt.chunkTiles = ct; else delete opt.chunkTiles;
  const W = Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[MAP], new THREE.Scene(), gfx.q, opt), B = W.B;
  W.group.updateMatrixWorld(true);
  const meshes = []; W.group.traverse((o) => { if (o.isMesh && o.visible && o.geometry && o.geometry.attributes.position) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); meshes.push(o); } });
  const tris = (o) => ((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  let culler = null; const pd = PD && PD[MAP];
  if (pd && PV && pd.hash === PV.mapHash(B)) { culler = new PV.PVSCuller(PV.decodePVS(pd), B); for (const c of W.chunks) { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); const bb = c.geometry.boundingBox; culler.addBox(c, bb.min.x, bb.min.z, bb.max.x, bb.max.z); } }
  // standing spots: every spawn, then random cells on the spawns' floor heights (within 1.5 m) that are not inside a block
  const sp = [...(B.spawns.T || []), ...(B.spawns.CT || [])].map((s) => [s[0], s[1]]), hs = sp.map(([x, z]) => W.H(Math.floor(x), Math.floor(z)));
  const spots = sp.slice(0, 12); let guard = 0;
  while (spots.length < +SPOTS && guard++ < 50000) { const x = 1 + rnd() * (B.w - 2), z = 1 + rnd() * (B.d - 2), h = W.H(Math.floor(x), Math.floor(z)); if (hs.some((v) => Math.abs(v - h) < 1.5) && W.H(Math.floor(x) + 1, Math.floor(z)) - h < 1.5 && W.H(Math.floor(x) - 1, Math.floor(z)) - h < 1.5) spots.push([x, z]); }
  const D = [], T = [];
  for (const [x, z] of spots) for (let k = 0; k < 8; k++) {
    cam.position.set(x, W.groundAt(x, z, 60) + 1.6, z); cam.rotation.set(-0.04, k * Math.PI / 4, 0); cam.updateMatrixWorld(true);
    if (culler) culler.update(cam.position, (a, b) => W.groundAt(a, b, 60));
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    let d = 0, t = 0; for (const o of meshes) { if (!o.visible) continue; let vis = true, p = o; while (p) { if (!p.visible) { vis = false; break; } p = p.parent; } if (!vis) continue;
      if (o.frustumCulled !== false) { sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); if (!fr.intersectsSphere(sph)) continue; }
      d++; t += tris(o); }
    D.push(d); T.push(t);
  }
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, q = (a, f) => [...a].sort((p, r) => p - r)[Math.floor(f * (a.length - 1))];
  out.runs.push({ chunkTiles: ct || 'desktop', views: D.length, pvs: !!culler, chunks: W.chunks.length, drawsMean: +mean(D).toFixed(1), drawsP90: q(D, 0.9), trisMean: Math.round(mean(T)), trisP90: q(T, 0.9), trisMax: Math.max(...T) });
  if (W.dispose) W.dispose();
}
console.log(JSON.stringify(out));
process.exit(0);
