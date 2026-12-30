import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// Impacts, glass, breakable props, debris and bodies at rest, and what the reduced-violence setting must never show.
// The real effects and destruction code runs here without a screen; what it made is counted.
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const { createCombatFx, matClass, SURFACE, MARK_UV } = await import(new URL('fx2.js', K));
  const { Particles } = await import(new URL('fx.js', K));
  const { MAT_LIST } = await import(new URL('world.js', K));
  const { world } = await import('./sim.test.mjs'); const W = world('barracks'); const sp = W.B.spawns.T[0] || W.B.spawns.CT[0];
  const X = sp[0], Z = sp[1], Y = W.groundAt(X, Z, 50), dir = { x: 0, y: 0, z: -1 };
  const rec = () => { const r = { emits: [], smokes: [], sounds: [], emit(x, y, z, o) { r.emits.push(o); }, smoke(x, y, z, o) { r.smokes.push(o); }, at(n, x, y, z, c, range, extra) { r.sounds.push([n, extra]); }, play() {} }; return r; };
  const make = (o = {}) => { const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), r = rec(); cam.position.set(X, Y + 1.6, Z + 2); return { r, cam, fx: createCombatFx({ scene, W, parts: r, audio: r, cam, hq: false, ...o }) }; };
  const drawn = (fx) => { const out = []; fx.root.traverse((o) => { if (o === fx.root || !(o.isMesh || o.isSprite || o.isLine) || (o.isInstancedMesh && o.count === 0)) return; for (let p = o; p && p !== fx.root; p = p.parent) if (!p.visible) return; out.push(o); }); return out; };

  console.log('impacts: the surface under a round decides the mark, the debris and the sound');
  {
    const classes = new Set([...Object.keys(SURFACE), 'water']), bad = MAT_LIST.filter((m) => !classes.has(matClass(m)));
    check('every map material belongs to a class with its own mark', bad.length === 0 && MAT_LIST.every((m) => matClass(m) === 'water' || MARK_UV[matClass(m)]), `${MAT_LIST.length} materials, unknown: ${bad.join(',') || 'none'}`);
    const want = { concrete: 'concrete', asphalt: 'concrete', plaster: 'plaster', sandwall: 'plaster', brick: 'brick', metal: 'metal', cred: 'metal', bus: 'metal', wood: 'wood', crate: 'wood', fence: 'wood', tile: 'tile', sand: 'sand', snow: 'sand', dirt: 'dirt', grass: 'dirt', carpet: 'cloth', velvet: 'cloth', water: 'water', glass: 'glass', nosuch: 'concrete' };
    const wrong = Object.entries(want).filter(([m, c]) => matClass(m) !== c);
    check('brick is brick, a container is metal, a crate is wood, grass is soil, carpet is cloth, water is water', wrong.length === 0, wrong.map(([m, c]) => `${m}: ${matClass(m)} not ${c}`).join('; ') || `${Object.keys(want).length} checked`);
    const { fx, r } = make(), hit = (m, i) => { r.emits.length = r.smokes.length = r.sounds.length = 0; for (let k = 0; k < 4; k++) fx.tick(1 / 60); return fx.impact({ x: X + i * 0.2, y: Y + 1, z: Z - 3, side: true }, dir, m); };
    const marks = fx.root.getObjectByName('marks'), uv = marks.geometry.attributes.iUV, cellOf = (i) => [uv.getX(i), uv.getY(i), uv.getZ(i)].map((v) => +v.toFixed(3)).join(',');
    let okCell = 0, n = 0; const seen = new Set();
    for (const m of MAT_LIST) { const c = matClass(m); if (c === 'water') continue; const before = marks.count; fx.impact({ x: X + n * 0.2, y: Y + 1, z: Z - 3, side: true }, dir, m); const cell = cellOf(marks.count - 1); if (marks.count === before + 1 && cell === MARK_UV[c].map((v) => +v.toFixed(3)).join(',')) okCell++; seen.add(cell); n++; }
    check('each material leaves its own class of mark (the atlas cell on the instance)', okCell === n && seen.size >= 9, `${okCell}/${n} right, ${seen.size} different marks`);
    for (let k = 0; k < 90; k++) fx.tick(1 / 60);   // (sparks and droplets gone: what is left on screen is the marks)
    check('every mark of every material is one draw call', drawn(fx).length === 1 && drawn(fx)[0] === marks, drawn(fx).map((o) => o.name || o.type).join(','));
    check('wood throws long splinters and a knock', hit('crate', 1) === 'wood' && r.emits[0].stretch >= 4 && !r.emits[0].glow && r.sounds[0] && r.sounds[0][0] === 'impact' && r.sounds[0][1] === 'wood', JSON.stringify(r.sounds[0]));
    check('metal throws glowing sparks, no dust, and rings', hit('cred', 2) === 'metal' && r.emits[0].glow === true && r.smokes.length === 0 && r.sounds[0][1] === 'metal');
    check('plaster sheds flat flakes and pale dust in the wall\'s own colour', hit('yellow', 3) === 'plaster' && r.emits[0].stretch < 1 && r.smokes.length === 1 && /^#[0-9a-f]{6}$/.test(r.smokes[0].color) && r.emits[0].colors[0] === '#e2be50', r.emits[0].colors[0] + ' ' + (r.smokes[0] || {}).color);
    check('sand and soil puff, cloth barely', hit('sand', 4) === 'sand' && r.smokes[0].size > 0.2 && hit('grass', 5) === 'dirt' && r.sounds[0][1] === 'dirt' && hit('carpet', 6) === 'cloth' && r.emits[0].n <= 3);
    const c0 = marks.count; check('water takes no hole: a ripple and a splash', hit('water', 7) === 'water' && marks.count === c0 && r.emits.length === 1);
    check('a body is never given a wall\'s bullet hole', fx.impact({ x: X, y: Y + 1, z: Z, side: true }, dir, 'flesh') === 'flesh' && marks.count === c0);
    r.emits.length = 0; fx.impact({ x: X, y: Y + 1, z: Z - 3, side: true }, dir, 'concrete', { far: true });
    check('a round landing far away leaves its mark but throws nothing', marks.count === c0 + 1 && r.emits.length === 0);
    r.emits.length = 0; const far = make(); far.cam.position.set(X + 200, Y, Z); far.fx.impact({ x: X, y: Y + 1, z: Z - 3, side: true }, dir, 'concrete');
    check('nor one out of sight of the camera (past 45 m)', far.r.emits.length === 0 && far.fx.counts().marks === 1);
    // someone else's round: only its two ends arrive; the surface is found on this machine's own copy of the map
    const d2 = { x: 1, y: -0.25, z: 0.3 }, L = Math.hypot(d2.x, d2.y, d2.z), dn = { x: d2.x / L, y: d2.y / L, z: d2.z / L }, o = { x: X, y: Y + 1.6, z: Z }, h = W.ray(o, dn, 200);
    const e = [o.x + dn.x * h.t, o.y + dn.y * h.t, o.z + dn.z * h.t], m0 = fx.counts().marks, cls = fx.impactAlong([o.x, o.y, o.z], e);
    check('another player\'s shot marks the surface it ended on, from its end point alone', !!h && cls === matClass(W.matName(h.m)) && fx.counts().marks === m0 + 1, `${W.matName(h.m)} -> ${cls}`);
    check('a shot that ended in the air (in a body) marks nothing', fx.impactAlong([o.x, o.y, o.z], [o.x + dn.x * 1.5, o.y + dn.y * 1.5 + 0.4, o.z + dn.z * 1.5]) === null && fx.counts().marks === m0 + 1);
    const g = readFileSync(new URL('game.js', K), 'utf8');
    check('the game hands every landing round to it: your own, wall-bang exits and other players\'', /cfx\.impact\(TW\[0\], D, W\.matName\(TW\[0\]\.m\)\)/.test(g) && /W\.matName\(wh\.m\), EXIT_HOLE\)/.test(g) && /cfx\.impactAlong\(m\.o, m\.e\)/.test(g) && /impact: \(v, p, k\) =>/.test(g));
  }

  console.log('impacts: pools are fixed, marks fade on the persistence setting, counts follow the density setting');
  {
    const { fx, r } = make({ hq: true }), marks = fx.root.getObjectByName('marks'), shots = (n) => { for (let i = 0; i < n; i++) fx.impact({ x: X + (i % 50) * 0.1, y: Y + 0.5 + (i % 7) * 0.2, z: Z - 3, side: true }, dir, MAT_LIST[i % MAT_LIST.length]); };
    shots(3000); const c = fx.counts();
    check('3000 rounds leave no more marks than the pool holds', c.marks <= c.markCap && c.markCap === 120 && marks.count <= 256 && marks.instanceMatrix.count === 256, `${c.marks} of ${c.markCap}`);
    fx.setFx({ density: 0.25 }); shots(500); const lo = fx.counts();
    fx.setFx({ density: 2 }); shots(3000); const hi = fx.counts();
    check('the density setting sets how many are kept (sparse 30, dense 240), never past the buffer', lo.marks <= 30 && lo.markCap === 30 && hi.marks <= 240 && hi.markCap === 240 && marks.count <= 256, `${lo.marks}/${lo.markCap}, ${hi.marks}/${hi.markCap}`);
    fx.setFx({ density: 1 }); r.emits.length = 0; fx.impact({ x: X, y: Y + 1, z: Z - 3, side: true }, dir, 'concrete'); const n1 = r.emits[0].n;
    const P = new Particles(new THREE.Scene(), () => 0, 64); let live = 0; P.density = 0.25; P.emit(0, 1, 0, { n: 20 }); live = P.live; P.density = 2; P.emit(0, 1, 0, { n: 500 });
    check('and how much debris is thrown, inside the particle pool', n1 === SURFACE.concrete.n && live === 5 && P.live <= 64 && P.p.length === 64, `${live} of 20 at a quarter, ${P.live} alive of 64 after 1000 asked`);
    // lifetime: default 30 s then a two second fade
    fx.clear(); fx.setFx({ decalLife: 30 }); shots(20); for (let i = 0; i < 60 * 29; i++) fx.tick(1 / 60); const at29 = fx.counts().marks; for (let i = 0; i < 60 * 4; i++) fx.tick(1 / 60);
    check('a bullet hole stays 30 seconds by default, then fades away', at29 === 20 && fx.counts().marks === 0 && marks.visible === false, `${at29} at 29 s, ${fx.counts().marks} at 33 s`);
    fx.setFx({ decalLife: 5 }); shots(20); for (let i = 0; i < 60 * 4; i++) fx.tick(1 / 60); const at4 = fx.counts().marks; for (let i = 0; i < 60 * 4; i++) fx.tick(1 / 60);
    check('the persistence setting shortens it', fx.decalLife === 5 && at4 === 20 && fx.counts().marks === 0);
    fx.setFx({ decalLife: 30 }); fx.setGore(2); for (let i = 0; i < 400; i++) { fx.blood(X + (i % 9) * 0.3, Y + 1.2, Z, dir, true); fx.pool(X, Y, Z); fx.gibs(X, Y + 1, Z, 30, dir, 1); fx.he(X, Y, Z); fx.gouge({ x: X, y: Y + 1, z: Z - 3, side: true }, dir, 1); if (i % 10 === 0) for (let k = 0; k < 6; k++) fx.tick(1 / 60); }
    const b = fx.counts(); let inst = 0; fx.root.traverse((o) => { if (o.isInstancedMesh && o.count > o.instanceMatrix.count) inst++; });
    check('400 max-gore kills and blasts: blood, soot and pieces stay inside their pools too', b.splats + b.sprays + b.drips + b.pools <= b.bloodCap && b.marks <= b.markCap && inst === 0, JSON.stringify(b));
  }
}
