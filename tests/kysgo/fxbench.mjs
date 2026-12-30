// usage: node tests/kysgo/fxbench.mjs <repo root>
// counts GPU buffer uploads the effects code asks for (attribute versions) and CPU time, without a screen
const root = process.argv[2];
await import(root + '/tests/kysgo/env.mjs');
const THREE = await import(root + '/sdk/three.module.min.js');
const { createCombatFx } = await import(root + '/kysgo/fx2.js');
const { world } = await import(root + '/tests/kysgo/sim.test.mjs');
const W = world('barracks'), sp = W.B.spawns.T[0], X = sp[0], Z = sp[1], Y = W.groundAt(X, Z, 50);
const scene = new THREE.Scene(), fx = createCombatFx({ scene, W, parts: { emit() {}, smoke() {} }, audio: { play() {}, at() {} }, cam: new THREE.PerspectiveCamera(), hq: true, ultra: true });
fx.setGore(2);
const versions = () => { let v = 0; fx.root.traverse((o) => { if (o.isInstancedMesh) { v += o.instanceMatrix.version + (o.instanceColor ? o.instanceColor.version : 0); for (const a of Object.values(o.geometry.attributes)) if (a.isInstancedBufferAttribute) v += a.version; } else if (o.geometry && (o.isPoints || o.isLineSegments)) for (const a of Object.values(o.geometry.attributes)) v += a.version; }); return v; };
const cam = new THREE.Vector3(X, Y + 1.6, Z + 5), dir = { x: 0, y: 0, z: -1 };
const run = (label, setup, frames = 600) => { setup(); for (let i = 0; i < 30; i++) fx.tick(1 / 60, cam); const v0 = versions(), t0 = process.hrtime.bigint(); for (let i = 0; i < frames; i++) fx.tick(1 / 60, cam); const ms = Number(process.hrtime.bigint() - t0) / 1e6; console.log(label.padEnd(46), 'uploads/frame', ((versions() - v0) / frames).toFixed(2), ' ms/frame', (ms / frames).toFixed(4)); };
run('nothing on the map', () => {});
run('40 bullet holes, nothing moving', () => { for (let i = 0; i < 40; i++) fx.impact({ x: X + i * 0.1, y: Y + 1, z: Z - 3, nx: 0, ny: 0, nz: 1 }, dir, 'concrete'); });
run('a max-gore kill, 10 s after it', () => { fx.blood(X, Y + 1.2, Z, dir, true); fx.pool(X, Y, Z); fx.gibs(X, Y + 1, Z, 12, dir, 1); }, 600);
