// Footprints: where someone walks on snow, sand or bare earth each step leaves the mark of a boot, left and right in
// turn, pointing the way he went; the oldest are written over (a ring of PRINT_MAX in one draw call). Each machine's
// own, never sent. Snow keeps a deep print, sand a faint one, earth a fainter.
import * as THREE from '../sdk/three.module.min.js';
export const PRINT_MAX = 192, PRINT_ON = { snow: [0.55, 0x6f7f96], sand: [0.3, 0x6b5a3c], dirt: [0.22, 0x3c3226] }, STRIDE = 0.72;
function soleTex() { const w = 32, h = 64, d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x + 0.5) / w - 0.5, v = (y + 0.5) / h;
    const ball = 1 - Math.hypot(u / 0.36, (v - 0.68) / 0.27), heel = 1 - Math.hypot(u / 0.27, (v - 0.2) / 0.17), a = Math.max(0, Math.min(1, Math.max(ball, heel) * 3.5)), tread = 0.75 + 0.25 * Math.sin(v * 60), i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(255 * a * tread); }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(0.115, 0.27, 1), _c = new THREE.Color();
export function createPrints({ scene = null, W = null } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1), mat = new THREE.MeshBasicMaterial({ map: soleTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const im = new THREE.InstancedMesh(geo, mat, PRINT_MAX); im.name = 'prints'; im.count = 0; im.frustumCulled = false; im.renderOrder = 2; im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PRINT_MAX * 3), 3); if (scene) scene.add(im);
  const who = new Map(); let next = 0, made = 0;
  const kindAt = (x, z) => { if (!W || !W.mat || !W.matName || !W.idx) return null; const i = W.idx(Math.floor(x), Math.floor(z)); return i >= 0 ? PRINT_ON[W.matName(W.mat[i])] || null : null; };
  return { mesh: im, setWorld(w) { W = w; who.clear(); im.count = 0; next = 0; },
    // per walker per frame: id, feet position, velocity, on the ground
    step(id, x, y, z, vx, vz, onGround = true) {
      let s = who.get(id); if (!s) who.set(id, s = { x, z, side: 1, d: 0 }); const dx = x - s.x, dz = z - s.z, dd = Math.hypot(dx, dz); s.x = x; s.z = z; if (!onGround || dd > 2) { s.d = 0; return false; }
      s.d += dd; if (s.d < STRIDE) return false; s.d = 0; const k = kindAt(x, z); if (!k) return false; const sp = Math.hypot(vx, vz); if (sp < 0.4) return false;
      const ux = vx / sp, uz = vz / sp; s.side = -s.side; _p.set(x - uz * 0.11 * s.side, (W.groundAt ? W.groundAt(x, z, y + 0.3) : y) + 0.012, z + ux * 0.11 * s.side);
      _q.setFromEuler(_e.set(-Math.PI / 2, 0, Math.atan2(-ux, -uz), 'YXZ')); _m.compose(_p, _q, _s); im.setMatrixAt(next, _m); _c.setHex(k[1]); im.setColorAt(next, _c);
      next = (next + 1) % PRINT_MAX; im.count = Math.min(PRINT_MAX, im.count + 1); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; mat.opacity = 1; made++; return true; },
    forget(id) { who.delete(id); }, clear() { who.clear(); im.count = 0; next = 0; }, stats() { return { shown: im.count, made, walkers: who.size, cap: PRINT_MAX }; },
    dispose() { if (im.parent) im.parent.remove(im); geo.dispose(); mat.map.dispose(); mat.dispose(); } };
}
