import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// Reduced violence (Gore = -1): the real effects code runs here without a screen, and what it leaves visible is counted.
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  console.log('gore: Reduced violence shows no blood, pools, chunks, wounds or severed parts');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const { createCombatFx } = await import(new URL('fx2.js', K));
  const { world } = await import('./sim.test.mjs'); const W = world('barracks'); const sp = W.B.spawns.T[0] || W.B.spawns.CT[0];
  const X = sp[0], Z = sp[1], Y = W.groundAt(X, Z, 50);
  const make = () => { const scene = new THREE.Scene(); return createCombatFx({ scene, W, parts: { emit() {} }, audio: { play() {}, at() {} }, cam: new THREE.PerspectiveCamera(), hq: false }); };
  const dir = { x: 1, y: 0, z: 0 };
  const everything = (fx) => {
    fx.blood(X, Y + 1, Z, dir, true); fx.blood(X + 1, Y + 1, Z, dir, false); fx.pool(X, Y, Z); fx.gibs(X, Y + 1, Z, 12, dir, 1);
    const bone = new THREE.Object3D(); fx.root.add(bone); fx.wound(bone, { x: X, y: Y + 1, z: Z }, dir, 1); if (fx.heart) fx.heart(X, Y + 1, Z, dir, 1);
    fx.fountain(() => ({ x: X, y: Y + 1.5, z: Z }), 2, dir); fx.limb('head', X, Y + 1.6, Z, dir, 0xffffff, 1);
    for (let i = 0; i < 30; i++) fx.tick(1 / 60, new THREE.Vector3(X, Y + 1.6, Z + 5));
  };
  const seen = (fx) => { const out = []; fx.root.traverse((o) => { if (o === fx.root || !o.visible) return; let p = o.parent, ok = true; while (p && p !== fx.root) { if (!p.visible) ok = false; p = p.parent; } if (ok && (o.isMesh || o.isSprite || o.isPoints || o.isLine)) out.push(o); }); return out; };
  const red = (o) => { const c = o.material && o.material.color; return !!c && c.r > 0.004 && c.g < c.r * 0.45 && c.b < c.r * 0.45; };   // (red-dominant at any brightness: blood mist now takes the light of where it is, so in shade it is a dark red)

  const full = make(); full.setGore(2); const base2 = seen(full).length; everything(full);
  const fullSeen = seen(full);
  check('max gore still draws blood (so this check can tell the difference)', fullSeen.length > base2 + 5 && fullSeen.some(red), `${fullSeen.length - base2} new, red ${fullSeen.filter(red).length}`);

  const off = make(); off.setGore(-1);
  off.blood(X, Y + 1, Z, dir, true); for (let i = 0; i < 3; i++) off.tick(1 / 60, new THREE.Vector3(X, Y + 1.6, Z + 5));
  const puffs = seen(off).filter((o) => o.isSprite);
  check('a hit shows a pale dust puff', puffs.length > 0 && puffs.length <= 3 && puffs.every((o) => o.material.color.getHexString() === 'cfc8bc'), `${puffs.length} puffs`);
  everything(off);
  const offSeen = seen(off);
  check('the setting reads back as no-blood and plain gore level 0', off.noBlood === true && off.gore === 0);
  check('nothing red is drawn', offSeen.filter(red).length === 0, `red ${offSeen.filter(red).length}`);
  check('no pools, chunks, wounds or parts are left behind', offSeen.filter((o) => o.isSprite || o.isMesh).length === 0, `${offSeen.length} things`);

  off.setGore(1); off.blood(X, Y + 1, Z, dir, true); for (let i = 0; i < 3; i++) off.tick(1 / 60, new THREE.Vector3(X, Y + 1.6, Z + 5));
  check('turning blood back on works without a restart', off.noBlood === false && seen(off).some(red));

  const g = readFileSync(new URL('game.js', K), 'utf8'), u = readFileSync(new URL('ui.js', K), 'utf8');
  check('settings offer the Reduced violence choice and save it as a number', u.includes('<option value="-1">Reduced violence: no blood or gore at all</option>') && /S\[k\] = [^;]*: \+e\.value/.test(u));
  check('the red screen splash is skipped', /if \(\(S\.gore \?\? 2\) >= 0\) hud\.bloodScreen/.test(g) && !/[^)] hud\.bloodScreen\(m\.dmg/.test(g.replace(/if \(\(S\.gore \?\? 2\) >= 0\) hud\.bloodScreen\(m\.dmg/g, '')));
  check('kill effects stop before any dismemberment', /if \(g <= 0\) return;/.test(g));
  check('the simple hit puff turns pale too', /const noBlood = \(\) => \(S\.gore \?\? 2\) < 0;/.test(g));
  check('a change in the menu reaches a running match', /saveSettings: \(s\) => \{[^}]*fx\.setGore\(S\.gore \?\? 2\)/.test(g));
}

export async function wounds() {
  console.log('wounds: a respawned player starts clean, and leftovers leave the scene');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const { createCombatFx } = await import(new URL('fx2.js', K));
  const { world } = await import('./sim.test.mjs'); const W = world('barracks');
  const scene = new THREE.Scene(), fx = createCombatFx({ scene, W, parts: { emit() {} }, audio: { play() {}, at() {} }, cam: new THREE.PerspectiveCamera(), hq: false });
  fx.setGore(2);
  const mk = () => { const g = new THREE.Group(), bone = new THREE.Object3D(); g.add(bone); scene.add(g); return { g, bone }; };
  const a = mk(), b = mk(), dir = { x: 1, y: 0, z: 0 };
  for (let i = 0; i < 3; i++) { fx.wound(a.bone, { x: 0, y: 1, z: 0 }, dir, 0.04); fx.wound(b.bone, { x: 0, y: 1, z: 0 }, dir, 0.04); }
  const n = (r) => r.bone.children.length;
  check('wounds attach to the player that was hit', n(a) === 3 && n(b) === 3, `${n(a)} and ${n(b)}`);
  fx.clearWounds(a.g);
  check('a respawn clears that player\'s wounds only', n(a) === 0 && n(b) === 3, `${n(a)} and ${n(b)}`);
  fx.clearWounds();
  check('a new round clears everybody\'s', n(b) === 0);
  const before = fx.root.children.length; for (let i = 0; i < 5; i++) fx.dropMag(1, 1, 1, 0); fx.clear();
  check('dropped magazines leave the scene when the map is cleared (were left attached)', fx.root.children.length <= before, `${before} -> ${fx.root.children.length}`);
  const g = readFileSync(new URL('game.js', K), 'utf8'), u = readFileSync(new URL('ui.js', K), 'utf8');
  check('the game clears wounds on respawn and on a new round', /r\.wasDead = false; if \(cfx && cfx\.clearWounds\) cfx\.clearWounds\(r\.g\)/.test(g) && /data\.phase === 'freeze' && cfx && cfx\.clearWounds\) cfx\.clearWounds\(\)/.test(g));
  check('the hit marker is removed with the rest of the HUD', /this\.chatIn, this\.hm\]\) if \(e\) e\.remove\(\)/.test(u));
}

export async function uploads() {
  console.log('effects cost: buffers are only sent to the GPU on frames where something changed');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const { createCombatFx } = await import(new URL('fx2.js', K));
  const { world } = await import('./sim.test.mjs'); const W = world('barracks'), sp = W.B.spawns.T[0], X = sp[0], Z = sp[1], Y = W.groundAt(X, Z, 50);
  const scene = new THREE.Scene(), fx = createCombatFx({ scene, W, parts: { emit() {}, smoke() {} }, audio: { play() {}, at() {} }, cam: new THREE.PerspectiveCamera(), hq: true, ultra: true });
  fx.setGore(2);
  const versions = () => { let v = 0; fx.root.traverse((o) => { if (o.isInstancedMesh) { v += o.instanceMatrix.version + (o.instanceColor ? o.instanceColor.version : 0); for (const a of Object.values(o.geometry.attributes)) if (a.isInstancedBufferAttribute) v += a.version; } else if (o.geometry && (o.isPoints || o.isLineSegments)) for (const a of Object.values(o.geometry.attributes)) v += a.version; }); return v; };
  const cam = new THREE.Vector3(X, Y + 1.6, Z + 5), dir = { x: 0, y: 0, z: -1 };
  const per = (frames) => { const v0 = versions(); for (let i = 0; i < frames; i++) fx.tick(1 / 60, cam); return (versions() - v0) / frames; };
  per(30); const idle = per(300);
  check('an empty map uploads nothing (was 2 buffers every frame)', idle === 0, idle.toFixed(2) + ' per frame');
  for (let i = 0; i < 40; i++) fx.impact({ x: X + i * 0.1, y: Y + 1, z: Z - 3, nx: 0, ny: 0, nz: 1 }, dir, 'concrete');
  const first = per(60); const still = per(300);
  check('bullet holes appear', first > 0 && fx.root.children.some((o) => o.isInstancedMesh && o.count >= 40), first.toFixed(2));
  check('40 bullet holes at rest upload nothing (was 5 buffers every frame)', still === 0, still.toFixed(2) + ' per frame');
  fx.blood(X, Y + 1.2, Z, dir, true); fx.pool(X, Y, Z); fx.gibs(X, Y + 1, Z, 12, dir, 1);
  per(30); const wet = per(600);
  check('a max-gore kill costs about half the uploads over its first 10 s (was about 20 a frame)', wet > 0 && wet < 14, wet.toFixed(2) + ' per frame');
}

export async function particles() {
  console.log('particles: every small box is drawn in one call');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const { Particles } = await import(new URL('fx.js', K));
  const scene = new THREE.Scene(), P = new Particles(scene, () => 0, 220);
  check('one object in the scene for the whole pool (was 220 meshes, one draw call each)', scene.children.length === 1 && scene.children[0].isInstancedMesh && scene.children[0].count === 220, scene.children.length + ' object');
  const im = scene.children[0];
  check('nothing is drawn while no particle is alive', im.visible === false);
  P.emit(3, 2, 4, { n: 30, colors: ['#ff0000', '#00ff00'], speed: 2, life: 0.6 });
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), c = new THREE.Color(); let at = 0, red = 0, green = 0;
  for (let i = 0; i < 220; i++) { im.getMatrixAt(i, m); pos.setFromMatrixPosition(m); if (Math.abs(pos.x - 3) < 1e-6 && Math.abs(pos.y - 2) < 1e-6 && Math.abs(pos.z - 4) < 1e-6 && m.elements[0] !== 0) { at++; im.getColorAt(i, c); if (c.r > 0.9 && c.g < 0.1) red++; if (c.g > 0.9 && c.r < 0.1) green++; } }
  check('30 boxes start where they were emitted, in the colours asked for', im.visible && P.live === 30 && at === 30 && red === 15 && green === 15, `${at} placed, ${red} red, ${green} green`);
  const v0 = im.instanceMatrix.version; for (let i = 0; i < 12; i++) P.tick(1 / 60);
  let moved = 0, below = 0; for (let i = 0; i < 220; i++) { im.getMatrixAt(i, m); pos.setFromMatrixPosition(m); if (m.elements[0] !== 0 || m.elements[5] !== 0) { if (Math.hypot(pos.x - 3, pos.z - 4) > 0.01) moved++; if (pos.y < -1e-6) below++; } }
  check('they fly, fall and never sink through the floor', moved === 30 && below === 0 && im.instanceMatrix.version > v0, `${moved} moved`);
  for (let i = 0; i < 120; i++) P.tick(1 / 60);
  const v1 = im.instanceMatrix.version; for (let i = 0; i < 60; i++) P.tick(1 / 60);
  check('when the last one dies the mesh is hidden and nothing more is uploaded', P.live === 0 && im.visible === false && im.instanceMatrix.version === v1);
  P.emit(0, 1, 0, { n: 300 }); check('asking for more than the pool holds reuses the oldest, never more than 220 alive', P.live === 220);
}
