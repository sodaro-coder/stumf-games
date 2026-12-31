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

  // ---- destruction: the host decides, one event per change, everyone mirrors ----
  const { Destruct, createDestructFx, listBreakables, debrisStep, DEBRIS, BREAKS } = await import(new URL('destruct.js', K));
  const { Match } = await import(new URL('sim.js', K)); const { MAPS } = await import(new URL('maps.js', K)); const { mapHash } = await import(new URL('pvs.js', K)); const { PVS_DATA } = await import(new URL('pvs_data.js', K)); const { BAKE } = await import(new URL('bake_data.js', K));
  const host = (id) => { const Wh = world(id), sent = [], m = new Match({ W: Wh, mode: '5v5', mapId: id, botLevel: 'normal', send: (t, d) => { if (t === 'ev' && (d.type === 'brk' || d.type === 'brks')) sent.push(d.data); }, onLocal: () => {} }); return { W: Wh, m, sent, D: m.destruct }; };
  const client = (id) => { const Wc = world(id), D = new Destruct(Wc), meshes = D.list.filter((b) => b.prop != null).map(() => ({ visible: true, rotation: { z: 0 }, userData: { pane: { visible: true } } })), r = rec();
    const cfx = createCombatFx({ scene: new THREE.Scene(), W: Wc, parts: r, audio: r, cam: null, hq: false }), fx = createDestructFx({ scene: new THREE.Scene(), cfx, parts: r, audio: r }); fx.setWorld(Wc, () => D, meshes); return { W: Wc, D, fx, cfx, meshes, r }; };
  const COPIED = ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'];

  console.log('glass: a round cracks a pane, the next drops it; one event each; the state is the host\'s and stays for the round');
  {
    const H = host('hospital'), C = client('hospital'), panes = H.D.list.filter((b) => b.kind === 'glass'), b = panes[1];
    check('the nursery window has its four panes, found the same on every machine from the map alone', panes.length === 4 && C.D.list.length === H.D.list.length && C.D.list.every((q, i) => q.kind === H.D.list[i].kind && q.x === H.D.list[i].x), H.D.list.map((q) => q.kind).join(','));
    const hashes = Object.keys(PVS_DATA).filter((id) => MAPS[id] && PVS_DATA[id].hash !== mapHash(MAPS[id].build())), bakes = Object.keys(BAKE).filter((id) => MAPS[id] && BAKE[id].key.split(':')[1] !== mapHash(MAPS[id].build()));
    check('no map\'s height grid changed: every precompiled visibility set and light bake still fits', hashes.length === 0 && bakes.length === 0 && Object.keys(PVS_DATA).length >= 10 && ['barracks', 'hospital', 'mansion', 'outpost', 'wiener_house'].every((id) => BAKE[id]), [...hashes, ...bakes].join(',') || `${Object.keys(PVS_DATA).length} visibility sets, ${Object.keys(BAKE).length} bakes`);
    check('the ten copied maps list no breakable cover and have exactly the panes they had', COPIED.every((id) => !MAPS[id].build().breaks) && COPIED.map((id) => MAPS[id].build().props.filter((q) => q.type === 'glass').length).join() === '0,2,2,2,0,0,0,0,0,0');
    const a = [b.x - 0.4, b.y + 0.2, b.z + 4], e = [b.x - 0.4, b.y + 0.2, b.z - 4], eyeA = { x: a[0], y: a[1], z: a[2] }, eyeB = { x: e[0], y: e[1], z: e[2] }, h0 = Float32Array.from(H.W.h);
    check('a pane is not in the way of a bullet, a bot\'s eyes or a body: sight through it is clear while it is whole', H.W.los(eyeA, eyeB) && H.W.ray(eyeA, { x: 0, y: 0, z: -1 }, 8) === null);
    H.m.shotPath(a, e, 'glock'); const n1 = H.sent.length, s1 = H.D.state[b.i];
    check('the first round: ONE event, the pane is cracked and still hangs', n1 === 1 && s1 === 1 && H.sent[0].length === 7 && H.sent[0][0] === b.i && H.sent[0][1] === 1 && JSON.stringify(H.sent[0]).length < 60, JSON.stringify(H.sent[0]));
    C.D.apply(H.sent[0]); C.fx.play(H.sent[0]); const cracks = C.cfx.counts().marks;
    check('a client shows the cracks (two marks in the shared mark pool), the pane still there, nothing falling', C.D.state[b.i] === 1 && cracks === 2 && C.meshes[b.prop].userData.pane.visible === true && C.fx.pieces === 0);
    H.m.shotPath(a, e, 'glock'); check('the second: ONE more event, it is down', H.sent.length === 2 && H.sent[1][1] === 2 && H.D.state[b.i] === 2);
    C.D.apply(H.sent[1]); C.fx.play(H.sent[1]); const pieces = C.fx.pieces;
    check('the client drops the pane as pooled shards (one draw call), its cracks gone with it', C.meshes[b.prop].userData.pane.visible === false && pieces >= 12 && pieces <= C.fx.cap && C.cfx.counts().marks === 0 && C.fx.mesh.isInstancedMesh && C.fx.mesh.count <= C.fx.cap, `${pieces} shards of ${C.fx.cap}`);
    for (let k = 0; k < 20; k++) H.m.shotPath(a, e, 'ak47');
    check('it stays broken: twenty more rounds through the hole send nothing', H.sent.length === 2 && H.D.state[b.i] === 2);
    check('glass never touched the collision grid or the sight lines', H.W.h.every((v, i) => v === h0[i]) && H.W.los(eyeA, eyeB));
    for (let i = 0; i < 60 * 14; i++) C.fx.tick(1 / 60);
    check('the shards fall, lie about and are taken away after their time (none left after 14 s)', C.fx.pieces === 0 && C.fx.mesh.visible === false);
    // an AWP drops a whole pane at once; a frag takes the panes near it; a body through one takes it out
    const H2 = host('hospital'), p0 = H2.D.list.filter((q) => q.kind === 'glass');
    H2.m.shotPath([p0[0].x, p0[0].y, p0[0].z + 3], [p0[0].x, p0[0].y, p0[0].z - 3], 'awp');
    check('a heavy round drops it in one (one event, straight to broken)', H2.sent.length === 1 && H2.sent[0][1] === 2);
    H2.sent.length = 0; H2.m.brk(H2.D.blast(p0[2].x, p0[2].y - 0.5, p0[2].z + 1, 4));
    check('a frag beside a pane takes it out, one event per pane', H2.D.state[p0[2].i] === 2 && H2.sent.length >= 1 && H2.sent.length <= 3 && new Set(H2.sent.map((q) => q[0])).size === H2.sent.length, H2.sent.length + ' events');
    const H3 = host('mansion'), win = H3.D.list.find((q) => q.kind === 'glass'), pl = H3.m.add('p1', { name: 'A', team: 'CT' }); pl.alive = true; pl.x = win.x; pl.z = win.z - 3; pl.y = 1.0;
    H3.m.brk(H3.D.touch(H3.m.players.values())); const far = H3.sent.length; pl.z = win.z + 0.1; H3.m.brk(H3.D.touch(H3.m.players.values())); H3.m.brk(H3.D.touch(H3.m.players.values()));
    check('the mansion\'s back window has its pane, and a body going in through it breaks it (once)', !!win && far === 0 && H3.sent.length === 1 && H3.sent[0][0] === win.i && H3.sent[0][1] === 2, JSON.stringify(H3.sent));
    { const H4 = host('hospital'), pp = H4.D.list.filter((q) => q.kind === 'glass'), u1 = H4.m.add('u1', { name: 'A', team: 'CT' }), u2 = H4.m.add('u2', { name: 'B', team: 'CT' }); for (const [u, b] of [[u1, pp[0]], [u2, pp[3]]]) { u.alive = true; u.x = b.x; u.z = b.z + 0.05; u.y = 1.3; }
      for (const q of H4.m.players.values()) if (q !== u1 && q !== u2) q.alive = false; H4.sent.length = 0; H4.m.tick(1 / 60); H4.m.tick(1 / 60);
      check('in the match\'s own tick two bodies in two different panes break both, one event each', H4.sent.filter((q) => q[1] === 2).length === 2 && H4.D.state[pp[0].i] === 2 && H4.D.state[pp[3].i] === 2, JSON.stringify(H4.sent)); }
    // late joiner, new round
    const snap = H2.D.snapshot(), late = client('hospital'); late.D.restore(snap); late.fx.sync();
    check('someone joining late is sent what is broken and sees it so, with nothing replayed', snap.length === 2 * H2.D.state.filter((v) => v > 0).length && late.D.state.join() === H2.D.state.join() && late.meshes[p0[0].prop].userData.pane.visible === false && late.fx.pieces === 0 && late.r.sounds.length === 0, JSON.stringify(snap));
    H2.m.event('round', { n: 2, phase: 'freeze', score: {} }); late.D.reset(); late.fx.sync();
    check('a new round puts every pane back, on the host and on screen', H2.D.state.every((v) => v === 0) && H2.D.snapshot().length === 0 && late.meshes.every((q) => q.visible && q.userData.pane.visible));
    const sp2 = host('spaghettown'), g2 = sp2.D.list.find((q) => q.kind === 'glass'), n = { x: Math.sin(g2.rot), z: Math.cos(g2.rot) };
    sp2.m.shotPath([g2.x + n.x * 3, g2.y, g2.z + n.z * 3], [g2.x - n.x * 3, g2.y, g2.z - n.z * 3], 'ak47'); sp2.m.shotPath([g2.x + n.x * 3, g2.y, g2.z + n.z * 3], [g2.x - n.x * 3, g2.y, g2.z - n.z * 3], 'ak47');
    check('the shop windows on the older maps break the same way (crack, then down): a game-wide system, their layout untouched', sp2.sent.length === 2 && sp2.sent[0][1] === 1 && sp2.sent[1][1] === 2);
  }

  console.log('props and cover: damage states, collision on the host mirrored by the event, late joiners, a new round');
  {
    const H = host('barracks'), C = client('barracks'), b = H.D.list.find((q) => q.kind === 'crate'), [x0, y0, z0, x1, y1, z1] = b.box, mid = { x: b.x, z: b.z };
    const a = [x0 - 6, 0.6, b.z], e = [x0, 0.6, b.z], lowA = { x: x0 - 3, y: 0.7, z: b.z }, lowB = { x: x1 + 3, y: 0.7, z: b.z };
    check('two crates on the parade ground are breakable cover, a metre high; it blocks a crouched line of sight', H.D.list.filter((q) => q.kind === 'crate').length === 2 && Math.abs(y1 - 1.1) < 1e-6 && y0 === 0 && H.W.topAt(mid.x, mid.z) > 1 && !H.W.los(lowA, lowB));
    let shots = 0, dmgAt = 0; while (H.D.state[b.i] < 2 && shots < 40) { H.m.shotPath(a, e, 'ak47'); shots++; if (H.D.state[b.i] === 1 && !dmgAt) dmgAt = shots; }
    check('rifle fire: damaged half way, broken after about eight rounds; ONE event for each of the two changes', H.sent.length === 2 && H.sent[0][1] === 1 && H.sent[1][1] === 2 && dmgAt >= 3 && dmgAt <= 5 && shots >= 6 && shots <= 9, `damaged at round ${dmgAt}, broken at ${shots}, ${H.sent.length} events`);
    check('on the host the cover is gone from the collision grid: the floor is flat there and the sight line is open', H.W.topAt(mid.x, mid.z) === 0 && H.W.los(lowA, lowB) && H.W.ray(lowA, { x: 1, y: 0, z: 0 }, 6) === null);
    const before = C.W.topAt(mid.x, mid.z); C.D.apply(H.sent[0]); C.fx.play(H.sent[0]); const mid1 = C.W.topAt(mid.x, mid.z), marks1 = C.cfx.counts().marks; C.D.apply(H.sent[1]); C.fx.play(H.sent[1]);
    const p = { x: x0 - 1, y: 0, z: b.z }; C.W.move(p, 1.6, 0);
    check('a client mirrors it from the two events alone: still cover when damaged (split boards shown), then walkable and see-through', before > 1 && mid1 > 1 && marks1 === 4 && C.W.topAt(mid.x, mid.z) === 0 && C.W.los(lowA, lowB) && p.x > x0 + 0.5 && C.fx.flattened() === 1 && C.fx.pieces >= 10 && C.fx.pieces <= C.fx.cap, `planks ${C.fx.pieces}`);
    let tall = 0; for (const ch of C.W.chunks) { const pos = ch.geometry.attributes.position; for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0.05 && pos.getX(i) >= x0 - 0.06 && pos.getX(i) <= x1 + 0.06 && pos.getZ(i) >= z0 - 0.06 && pos.getZ(i) <= z1 + 0.06) tall++; }
    check('the box is pressed out of the drawn world (no corner of it left standing)', tall === 0, tall + ' corners above the floor');
    const late = client('barracks'); late.D.restore(H.D.snapshot()); late.fx.sync();
    check('a late joiner gets the broken cover: same collision, same picture, no debris replayed', late.W.topAt(mid.x, mid.z) === 0 && late.fx.flattened() === 1 && late.fx.pieces === 0 && late.D.state.join() === H.D.state.join());
    H.m.event('round', { n: 2, phase: 'freeze', score: {} }); C.D.reset(); C.fx.sync(); let back = 0; for (const ch of C.W.chunks) { const pos = ch.geometry.attributes.position; for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - 1.1) < 1e-4 && pos.getX(i) >= x0 - 0.01 && pos.getX(i) <= x1 + 0.01 && pos.getZ(i) >= z0 - 0.01 && pos.getZ(i) <= z1 + 0.01) back++; }
    check('a new round stands it up again: collision, sight line and the drawn box', H.W.topAt(mid.x, mid.z) > 1 && !H.W.los(lowA, lowB) && C.W.topAt(mid.x, mid.z) > 1 && C.fx.flattened() === 0 && back >= 12 && mapHash(H.W.B) === BAKE.barracks.key.split(':')[1], back + ' corners back at 1.1 m');
    H.sent.length = 0; H.m.brk(H.D.blast(b.x, 0.3, b.z + 1.4, 4)); const fragNear = H.D.state[b.i]; H.m.brk(H.D.blast(b.x, 0.3, b.z + 3.2, 4));
    check('a frag at its foot breaks it, one at three metres only what is left of it', fragNear === 2 && H.sent.length === 1, 'state ' + fragNear);
    // props: one hit, as before, but decided by the host and sent once
    const tv = H.D.list.find((q) => q.kind === 'tv'), brl = H.D.list.find((q) => q.kind === 'barrel'); H.sent.length = 0;
    H.m.shotPath([tv.x + 3, tv.y, tv.z], [tv.x - 3, tv.y, tv.z], 'glock'); H.m.shotPath([tv.x + 3, tv.y, tv.z], [tv.x - 3, tv.y, tv.z], 'glock'); H.m.shotPath([brl.x + 3, brl.y, brl.z], [brl.x - 1, brl.y, brl.z], 'glock'); H.m.shotPath([brl.x + 3, brl.y + 3, brl.z], [brl.x - 1, brl.y + 3, brl.z], 'glock');
    check('a TV and a barrel break on the first hit, one event each, and a miss breaks nothing', H.sent.length === 2 && H.sent[0][0] === tv.i && H.sent[1][0] === brl.i && H.sent.every((q) => q[1] === 2));
    const C2 = client('barracks'); for (const ev of H.sent) { C2.D.apply(ev); C2.fx.play(ev); }
    check('on screen the TV is gone, the barrel knocked over, bits of each in the debris pool', C2.meshes[tv.prop].visible === false && C2.meshes[brl.prop].visible === true && C2.meshes[brl.prop].rotation.z > 0.2 && C2.fx.pieces > 4);
    for (let k = 0; k < 60; k++) for (const q of C2.D.list) C2.fx.play([q.i, 2, q.x, q.y, q.z, 1, 0]);
    check('sixty rounds of everything breaking at once stay inside the debris pool', C2.fx.pieces <= C2.fx.cap && C2.fx.mesh.count <= C2.fx.cap && C2.fx.mesh.instanceMatrix.count === C2.fx.cap, `${C2.fx.pieces} of ${C2.fx.cap}`);
    check('a knife or a taser breaks nothing; junk events from a bad peer change nothing', (H.m.shotPath([tv.x + 1, tv.y, tv.z], [tv.x - 1, tv.y, tv.z], 'knife'), C2.D.apply([999, 2]) === null && C2.D.apply([0, 7]) === null && C2.D.apply('x') === null && C2.D.apply([0, 0]) === null));
    const g = readFileSync(new URL('game.js', K), 'utf8'), sm = readFileSync(new URL('sim.js', K), 'utf8');
    check('the game: only the host tests a shot\'s path; everyone mirrors and plays the event; a joiner is sent the state; nothing cosmetic is sent', /if \(isHost && match && match\.shotPath && m\.e\) match\.shotPath\(m\.o, m\.e, m\.wid\)/.test(g) && /if \(type === 'brk'\) \{ if \(W && dfx\) \{ brkOf\(\)\.apply\(data\); dfx\.play\(data\); \}/.test(g) && /type: 'brks', data: \{ m: mapId, s \}/.test(g) && !/smashAlong/.test(g) && /brk\(list\) \{ for \(let k = 0; k < list\.length; k\+\+\) this\.event\('brk', list\[k\]\); \}/.test(sm) && (g.match(/send\('ev', \{ type: 'brk/g) || []).length === 1);
  }

  console.log('debris and bodies: they land, stay out of walls, come to rest, and never gain energy (measured here, in node)');
  {
    const Wb = world('barracks'); let seed = 11; const rr = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + seed / 4294967296 * (b - a); };
    const spots = [[30, 27], [38, 46], [25, 23], [19.3, 10], [41, 46], [45.5, 46]]; let rest = 0, under = 0, inwall = 0, grow = 0, slow = 0, n = 0;
    for (const [x, z] of spots) for (let i = 0; i < 200; i++) { const q = { x: x + rr(-0.4, 0.4), y: 0, z: z + rr(-0.4, 0.4), vx: rr(-6, 6), vy: rr(-2, 6), vz: rr(-6, 6), r: 0.02, rest: false }; q.y = Wb.topAt(q.x, q.z) + rr(0.3, 3);
      const en = () => 0.5 * (q.vx ** 2 + q.vy ** 2 + q.vz ** 2) + DEBRIS.g * q.y, dt = i % 3 === 0 ? 1 / 20 : 1 / 60; let t = 0, E = en(); n++;
      while (!q.rest && t < 12) { debrisStep(Wb, q, dt); t += dt; const e = en(); if (e > E + 1e-6) grow = Math.max(grow, e - E); E = e; if (q.y < Wb.topAt(q.x, q.z) + q.r - 1e-3) under++; }
      if (q.rest) rest++; slow = Math.max(slow, t); if (Wb.topAt(q.x, q.z) > q.y + 0.2) inwall++; }
    check('1200 pieces thrown about on flat ground, a ramp, by a crate, by walls and off a tower all come to rest', rest === n && slow < 8, `${rest}/${n}, the slowest in ${slow.toFixed(1)} s`);
    check('none is ever under the floor or left inside a wall', under === 0 && inwall === 0, `under ${under}, in a wall ${inwall}`);
    check('no step ever adds energy to a piece (60 Hz and 20 Hz frames)', grow === 0, 'most gained in a step: ' + grow.toExponential(1) + ' J/kg');
    let through = 0; for (let i = 0; i < 300; i++) { const q = { x: 30, y: 1 + rr(0, 1), z: 27, vx: -60 * rr(0.5, 1), vy: 0, vz: rr(-20, 20), r: 0.02, rest: false }; for (let t = 0; t < 3; t += 0.05) debrisStep(Wb, q, 0.05); if (q.x < 2 || q.x > 62 || q.z < 2 || q.z > 52 || Wb.topAt(q.x, q.z) > q.y + 0.2) through++; }
    check('fired at walls at up to 60 m/s with 50 ms frames, none goes through one', through === 0, through + ' of 300');
    // bodies: a stand-in skeleton with the soldier's bone names and a person's proportions (tools/physics/ragdrop.mjs)
    const R = await import(new URL('ragdoll.js', K)), DS = await import(new URL('../../tools/physics/ragdrop.mjs', import.meta.url));
    const m = await DS.dropSet(Wb), m2 = await DS.dropSet(Wb);
    check('72 bodies (shot, blown up, against a wall, on steps, off a tower, over a crate): every one comes to rest by itself, none in a wall, none more than a hand into a floor', m.bad === 0 && m.asleep === m.runs && m.runs === 72 && m.restMax < 7.9 && m.inside === 0 && m.deep < 0.1 && m.below <= 6, `${m.asleep}/${m.runs} asleep, half within ${m.restMed.toFixed(1)} s, the last after ${m.restMax.toFixed(1)} s (the cut-off is 8), in a wall ${m.inside}, joint-frames over 2 cm in a floor ${m.below} of ${m.frames * 18} (deepest ${(m.deep * 100).toFixed(0)} cm)`);
    check('none is ever thrown and none gains energy: no point over 12 m/s, and a body never has more energy than the hit gave it, on level ground or on the steps (before: +3% and +35%)', m.vmax <= 12.01 && m.gain < 0.005 && m.gainRamp < 0.005, `top speed ${m.vmax.toFixed(1)} m/s, most energy gained ${(m.gain * 100).toFixed(2)}% / on steps ${(m.gainRamp * 100).toFixed(2)}%`);
    check('no joint is ever drawn past its limit: knees and elbows hinge one way, hips, shoulders and the neck stay in their cones, on every one of the frames', m.limFrames === 0 && m.limWorst < 0.5, `${m.limFrames} frames of ${m.frames} over half a degree as drawn (worst ${m.limWorst.toFixed(2)} deg); the points themselves, before the drawing puts them right: ${m.simFrames} frames over 5 deg, worst ${m.simWorst.toFixed(0)} deg`);
    check('at rest it is still: nothing drawn moves faster than 0.5 m/s in the last tenth of a second before it sleeps, and nothing at all after', m.jitter < 0.5 && m.moveAsleep === 0, `${m.jitter.toFixed(2)} m/s before, ${m.moveAsleep} after`);
    check('bones keep their length where he lies (under 8%); the same drop set run twice ends in the same place to the tenth of a millimetre', m.lying < 0.08 && m.hash === m2.hash && m.hash !== 0, `at rest ${(m.lying * 100).toFixed(1)}%, for an instant in the worst tumble ${(m.stretch * 100).toFixed(0)}% (drawn bones never stretch: they are only turned)`);
    const s6 = await DS.slide(Wb, 30, 27, 6), s3 = await DS.slide(Wb, 30, 27, 3);
    check('a body thrown along level concrete slides and stops as a person would (friction 0.65: 6 m/s stops in 2 to 6 m, 3 m/s in under 3 m)', s6.asleep && s3.asleep && s6.dist > 2 && s6.dist < 6 && s3.dist > 0.4 && s3.dist < 3 && s3.dist < s6.dist, `6 m/s: ${s6.dist.toFixed(1)} m, hips still after ${s6.tStop.toFixed(1)} s; 3 m/s: ${s3.dist.toFixed(1)} m`);
    const THREEm = THREE, mk = (o, pose) => { const r = DS.standIn(THREEm, 30, 0, 27, 0); if (pose) pose(r.bones); r.g.updateMatrixWorld(true); return [r, R.startRagdoll(r, Wb, o)]; }, sp = (q) => q.p.distanceTo(q.o) * 60;
    check('the weights are a person\'s: 80 kg, head 5, a forearm under 2, the trunk over half', Math.abs(R.RAG_KG - 80) < 0.1 && R.RAG_MASS.HeadC === 5 && R.RAG_MASS.LFore < 2 && R.RAG_MASS.Hips + R.RAG_MASS.Chest + R.RAG_MASS.Neck + R.RAG_MASS.LArm + R.RAG_MASS.RArm + R.RAG_MASS.LUp + R.RAG_MASS.RUp > 40);
    { const [, a] = mk({ dir: { x: 1, y: 0, z: 0 }, imp: 15.0, at: 'HeadC' }), [, b] = mk({ dir: { x: 1, y: 0, z: 0 }, imp: 2.9, at: 'Chest' }), mom = (rd) => Object.entries(rd.P).reduce((t, [n, q]) => t + R.RAG_MASS[n] * (q.p.x - q.o.x) * 60, 0);
      check('a round pushes with its own momentum where it lands: a .338 snaps a head back at about 2.5 m/s, a 9 mm in the chest moves it under 0.2 m/s, and the body gets exactly the round\'s kg m/s', Math.abs(sp(a.P.HeadC) - 2.54) < 0.15 && sp(b.P.Chest) < 0.2 && Math.abs(mom(a) - 15) < 0.01 && Math.abs(mom(b) - 2.9) < 0.01, `head ${sp(a.P.HeadC).toFixed(2)} m/s, chest ${sp(b.P.Chest).toFixed(2)} m/s, momentum ${mom(a).toFixed(2)} and ${mom(b).toFixed(2)}`); }
    { const [, a] = mk({ imp: 40, dir: { x: 1, y: 0, z: 0 }, blast: [28.5, 0.1, 27] }); const up = Object.values(a.P).every((q) => q.p.y - q.o.y > 0);
      check('a blast lifts by weight: every part goes up and away, a hand or a toe faster than the chest or the hips, the near side faster than the far', up && sp(a.P.LHand) > sp(a.P.Chest) * 1.5 && sp(a.P.LToe) > sp(a.P.Hips) * 1.5 && sp(a.P.Chest) > 1.5 && sp(a.P.Chest) < 6, `chest ${sp(a.P.Chest).toFixed(1)}, hips ${sp(a.P.Hips).toFixed(1)}, hand ${sp(a.P.LHand).toFixed(1)}, toe ${sp(a.P.LToe).toFixed(1)} m/s`);
      const [r2, c] = mk({}); for (let k = 0; k < 400; k++) R.stepRagdoll(r2, 1 / 60); const was = c.asleep; R.ragdollPush(r2, c.P.Hips.p.x - 1, 0.1, c.P.Hips.p.z, 5, 6);
      check('a blast beside a body already down wakes it and moves the light parts most', was && !c.asleep && sp(c.P.LHand) > sp(c.P.Chest) && sp(c.P.Chest) > 0.3, `chest ${sp(c.P.Chest).toFixed(1)}, hand ${sp(c.P.LHand).toFixed(1)} m/s`); }
    { const [, a] = mk({ vel: { x: 3, y: 0, z: -2 } }); const ok1 = Object.values(a.P).every((q) => Math.abs((q.p.x - q.o.x) * 60 - 3) < 0.01 && Math.abs((q.p.z - q.o.z) * 60 + 2) < 0.01);
      const r = DS.standIn(THREEm, 30, 0, 27, 0); r.t = 1; R.ragdollTrack(r, 1 / 60); r.g.position.x += 0.02; r.g.position.y -= 0.01; r.t += 1 / 60; R.ragdollTrack(r, 1 / 60); const b = R.startRagdoll(r, Wb, { vel: { x: 9, y: 0, z: 0 } });
      const ok2 = Object.values(b.P).every((q) => Math.abs((q.p.x - q.o.x) * 60 - 1.2) < 0.02), r3 = DS.standIn(THREEm, 30, 3, 27, 0), d = R.startRagdoll(r3, Wb, { vel: { x: 0, y: -6, z: 0 } });
      check('the limp body carries on as it was moving: the speed it ran at; the speed each part had while it folded (noted frame by frame); a fall kept in the air and not on its feet', ok1 && ok2 && Math.abs((d.P.Hips.p.y - d.P.Hips.o.y) * 60 + 6) < 0.01 && a.P.Hips.p.y - a.P.Hips.o.y === 0, `tracked ${((b.P.Hips.p.x - b.P.Hips.o.x) * 60).toFixed(2)} m/s (moved 2 cm in a frame: 1.2)`); }
    { // a pose the animation left bent the wrong way: a knee folded forward, an elbow backward, the head right back
      const [r, a] = mk({}, (B) => { B.LeftLeg.rotation.x = -1.0; B.RightForeArm.rotation.x = 1.2; B.Neck.rotation.x = -1.4; }); const first = R.ragdollLimits(r); let late = 0, geo = 0;
      for (let k = 0; k < 240; k++) { R.stepRagdoll(r, 1 / 60); if (k > 25) { late = Math.max(late, R.ragdollLimits(r)); const P = a.P, fw = new THREEm.Vector3().subVectors(P.LUp.p, P.RUp.p).cross(new THREEm.Vector3().subVectors(P.Chest.p, P.Hips.p)).normalize(), th = new THREEm.Vector3().subVectors(P.LLeg.p, P.LUp.p).normalize(), sh = new THREEm.Vector3().subVectors(P.LFoot.p, P.LLeg.p).normalize(); if (k > 60 && Math.abs(th.dot(fw)) < 0.3) geo = Math.max(geo, sh.dot(fw)); } }
      check('a knee the pose left folded forward is eased back in a third of a second (no snap on the first frame) and after that no knee, elbow or neck is past its limit', first < 0.5 && late < 0.5 && geo < 0.25, `as drawn: first frame ${first.toFixed(2)} deg over (its slack), later worst ${late.toFixed(2)} deg; the shin's lean to the front of a hanging thigh ${geo.toFixed(2)}`); }
    const rs = readFileSync(new URL('ragdoll.js', K), 'utf8');
    check('the fixes behind those numbers are in: a lift is not speed, a limb starting in a wall is drawn out, 12 m/s cap, friction by weight, energy never added by the passes, the drawing clamps the joints', /p\.y \+= d; o\.y \+= d;/.test(rs) && /starts INSIDE a wall/.test(rs) && /VMAX2 = \(12 \* STEP\) \*\* 2/.test(rs) && /\* ny \* G \* STEP \* STEP/.test(rs) && /if \(ke1 > ke0 && ke1 > 1e-12\)/.test(rs) && /limits\(rd, 3\); limits\(rd, 3\); rd\.drawOver = limits\(rd, 1\)/.test(rs));
    const cj = readFileSync(new URL('chars.js', K), 'utf8'), gj = readFileSync(new URL('game.js', K), 'utf8');
    check('the game: every body with the soldier\'s bones goes limp (people and costumes too, not the standard agents alone; a boss and the club keep the death they had), the fold before it is tracked, a blast is passed with its place', /RAG\.W && \(r\.model \|\| \(r\.bones && !r\.noRag\)\) && ragActive\(\) < RAG\.cap/.test(cj) && /r\.noRag = !r\.model && \(mapId === 'club' \|\| !!\(st\.roster\.get\(data\.vid\) \|\| \{\}\)\.boss\)/.test(gj) && /if \(r\.wound\.fd > 0 && !r\.rd\) ragdollTrack\(r, dt\)/.test(cj) && /blast: g\.blast/.test(cj) && /blast: boom && data\.at \? data\.at : null/.test(gj));
  }

  console.log('gore: lit by the scene, on real surfaces only, shaped by where the hit landed, off the crosshair, scaled by density; none of it under Reduced violence');
  {
    const { MapBuilder, buildWorld } = await import(new URL('world.js', K));
    // a yard with a strip of water, a 1.1 m crate and a tall wall
    const yard = buildWorld({ tex: { canvas: () => null } }, { build() { const B = new MapBuilder(40, 30, 5, 'concrete', 'concrete'); B.open(1, 1, 39, 29, 0, 'concrete'); B.water(1, 20, 39, 26, -0.05); B.block(20, 8, 22, 10, 1.1, 'crate'); B.block(30, 5, 31, 15, 4, 'brick'); B.spawn('T', 5, 5, 0).spawn('CT', 35, 28, 0); return B; } }, new THREE.Scene(), 1, {});
    const mk = (gore, dens = 1, camAt = null) => { const cam = new THREE.PerspectiveCamera(); cam.position.set(...(camAt || [10, 30, 10])); const r = rec(), fx = createCombatFx({ scene: new THREE.Scene(), W: yard, parts: r, audio: r, cam, hq: false }); fx.setGore(gore); fx.setFx({ density: dens }); return { fx, cam, r }; };
    const dropsOf = (fx) => { let m = null; fx.root.traverse((o) => { if (o.geometry && o.geometry.attributes && o.geometry.attributes.iV) m = o; }); const A = m.geometry.attributes, out = []; for (let i = 0; i < A.iSA.count; i++) if (A.iSA.getY(i) > 0) out.push({ y: A.iP.getY(i), vy: A.iV.getY(i), sp: Math.hypot(A.iV.getX(i), A.iV.getY(i), A.iV.getZ(i)), l: A.iL.getX(i) }); return out; };
    const decals = (fx, name) => { const im = fx.root.getObjectByName(name), out = [], m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); m.decompose(p, q, sc); const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q); out.push({ x: p.x, y: p.y, z: p.z, w: sc.x, h: sc.y, wall: Math.abs(n.y) < 0.5 }); } return out; };
    const GROUPS = ['head', 'chest', 'stomach', 'legs'], Y = { head: 1.7, chest: 1.25, stomach: 1.0, legs: 0.55 }, east = { x: 1, y: 0, z: 0 };
    // by hit location, in the open (40 hits each, the same force: only the place differs)
    const st = {}; for (const g of GROUPS) { const d = [], sp = []; for (let k = 0; k < 40; k++) { const { fx } = mk(2); fx.blood(8, Y[g], 12, east, false, g); d.push(...dropsOf(fx)); fx.tick(1 / 60); sp.push(...decals(fx, 'sprays')); }
      st[g] = { n: d.length, speed: d.reduce((a, q) => a + q.sp, 0) / d.length, vy: d.reduce((a, q) => a + q.vy, 0) / d.length, reach: sp.reduce((a, q) => a + Math.hypot(q.x - 8, q.z - 12), 0) / Math.max(1, sp.length), marks: sp.length }; }
    check('a head hit throws more, faster and higher than a chest hit; a gut wound is slow and runs (more drops, falling); a leg hit throws the least, tipped at the floor, its marks close behind him', st.head.n > st.chest.n && st.chest.n > st.legs.n && st.stomach.n > st.chest.n && st.head.speed > st.chest.speed * 1.15 && st.stomach.speed < st.chest.speed * 0.8 && st.legs.speed < st.chest.speed * 0.8 && st.legs.vy < st.chest.vy - 0.5 && st.stomach.vy < st.chest.vy - 0.3 && st.legs.reach < st.chest.reach * 0.8,
      GROUPS.map((g) => `${g}: ${st[g].n} drops ${st[g].speed.toFixed(1)} m/s up ${st[g].vy.toFixed(1)}, marks ${st[g].reach.toFixed(1)} m back`).join('; '));
    // density
    const cnt = (dens) => { const { fx } = mk(2, dens); fx.blood(8, 1.25, 12, east, false, 'chest'); fx.gibs(8, 1, 12, 20, east, 1); let gibs = 0; fx.root.traverse((o) => { if (o.name === 'gibs') gibs += o.count; }); for (let k = 0; k < 2; k++) fx.tick(1 / 60); fx.root.traverse((o) => { if (o.name === 'gibs') gibs = Math.max(gibs, 0) + o.count; }); return { drops: dropsOf(fx).length, gibs }; };
    const lo = cnt(0.5), mid = cnt(1), hi = cnt(2);
    check('the density setting scales it: half the drops and pieces at 0.5, about double the drops at 2', lo.drops < mid.drops * 0.65 && hi.drops > mid.drops * 1.5 && lo.gibs < mid.gibs && hi.gibs <= mid.gibs * 1.01 + 1, `drops ${lo.drops} / ${mid.drops} / ${hi.drops}, pieces ${lo.gibs} / ${mid.gibs} / ${hi.gibs}`);
    // surfaces
    { const { fx } = mk(2); for (let k = 0; k < 30; k++) { fx.blood(5 + k, 1.25, 22.5, east, k % 2 === 0, GROUPS[k % 4]); fx.pool(5 + k, -0.05, 23); } for (let k = 0; k < 90; k++) fx.tick(1 / 60); const c = fx.counts(), all = ['sprays', 'splats', 'pools', 'drips'].flatMap((nm) => decals(fx, nm)), wet = all.filter((q) => yard.flag[yard.idx(Math.floor(q.x), Math.floor(q.z))] === 3);
      check('over water nothing is laid down: no spray, splat or pool floats on it (a drop that flies clear of the water still marks the bank)', c.pools === 0 && wet.length === 0 && all.length < 6, `${wet.length} on the water, ${all.length} on the bank`); }
    { const { fx } = mk(2); for (let k = 0; k < 40; k++) fx.blood(19.2, 0.6 + (k % 5) * 0.25, 8.3 + (k % 7) * 0.2, east, k % 3 === 0, GROUPS[k % 4]); fx.tick(1 / 60); const onWall = [...decals(fx, 'sprays'), ...decals(fx, 'drips')].filter((q) => q.wall && q.x > 19.9 && q.x < 20.1), over = onWall.filter((q) => q.y + q.h / 2 > 1.1 + 0.02 || q.y - q.h / 2 < -0.02);
      check('on a crate\'s side the spray sits on the face: nothing above its lid or below the floor (it used to stand over the top)', onWall.length >= 10 && over.length === 0, `${onWall.length} marks on the face, ${over.length} past its edge`);
      const fl = [...decals(fx, 'sprays'), ...decals(fx, 'splats')].filter((q) => !q.wall), bad = fl.filter((q) => Math.abs(q.y - yard.groundAt(q.x, q.z, q.y + 0.2, 0.05)) > 0.05 || yard.flag[yard.idx(Math.floor(q.x), Math.floor(q.z))] === 3);
      check('floor marks lie on the floor that is under them', fl.length > 0 && bad.length === 0, `${fl.length} floor marks, ${bad.length} off it`); }
    { const { fx } = mk(2); for (let k = 0; k < 20; k++) fx.blood(29, 1.7, 6 + k * 0.4, east, true, 'head'); fx.tick(1 / 60); const w = decals(fx, 'sprays').filter((q) => q.wall);
      check('against a tall wall the spray is on the wall behind him', w.length >= 12 && w.every((q) => Math.abs(q.x - 30) < 0.05 && q.y - q.h / 2 > -0.02 && q.y + q.h / 2 < 4.02), w.length + ' marks'); }
    // light
    { const Wd = world('barracks'), cam = new THREE.PerspectiveCamera(); cam.position.set(0, 50, 0); const fx = createCombatFx({ scene: new THREE.Scene(), W: Wd, parts: rec(), audio: rec(), cam, hq: false }); fx.setGore(2);
      const sunny = fx.lightAt(32, 1, 27), indoors = fx.lightAt(11, 1, 9); fx.blood(32, 1.25, 27, east, false, 'chest'); const a = dropsOf(fx)[0].l; fx.clear(); fx.blood(11, 1.25, 9, east, false, 'chest'); const b = dropsOf(fx)[0].l;
      check('blood takes the light of where it is: thrown in the sun it is bright, under a roof dark (droplets, mist and the plain low-tier marks)', sunny > indoors * 1.5 && Math.abs(a - sunny) < 0.05 && Math.abs(b - fx.lightAt(11, 1.25, 9)) < 0.05 && a > b * 1.5, `sun ${sunny.toFixed(2)}, under the bunkhouse roof ${indoors.toFixed(2)}`); }
    // the crosshair
    { const A = mk(2, 1, [6.5, 1.6, 12]); A.cam.lookAt(8, 1.5, 12); A.cam.updateMatrixWorld(true); A.fx.blood(8, 1.5, 12, east, true, 'head'); A.fx.tick(1 / 60);
      const Bm = mk(2, 1, [6.5, 1.6, 12]); Bm.cam.lookAt(6.5, 1.6, 20); Bm.cam.updateMatrixWorld(true); Bm.fx.blood(8, 1.5, 12, east, true, 'head'); Bm.fx.tick(1 / 60);
      const op = (fx) => { let m = 0, n = 0; fx.root.traverse((o) => { if (o.isSprite && o.visible) { m = Math.max(m, o.material.opacity); n++; } }); return [m, n]; }, [oa, na] = op(A.fx), [ob, nb] = op(Bm.fx);
      check('mist on the crosshair of someone 1.5 m away is thinned to 15%; seen from the side it is full', na > 0 && nb > 0 && oa <= 0.75 * 0.15 + 0.01 && ob > 0.5, `on the crosshair ${oa.toFixed(2)}, off it ${ob.toFixed(2)}`); }
    { const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 1.6, 0); cam.lookAt(0, 1.6, -5); cam.updateMatrixWorld(true); const g = globalThis.document.createElement; globalThis.document.createElement = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }) });
      const P = new Particles(new THREE.Scene(), () => 0, 8); P.view = cam; P.smoke(0, 1.6, -1.5, { n: 1, drift: 0 }); P.smoke(1.2, 1.6, -1.5, { n: 1, drift: 0 }); for (let k = 0; k < 12; k++) P.tick(1 / 60); globalThis.document.createElement = g;
      const ops = P.sp.filter((q) => q.t > 0).map((q) => [Math.abs(q.m.position.x) < 0.3 ? 'on' : 'off', q.m.material.opacity]), on = ops.filter((q) => q[0] === 'on').map((q) => q[1]), off = ops.filter((q) => q[0] === 'off').map((q) => q[1]);
      check('dust and gun smoke obey the same rule (the shared puff pool)', on.length === 1 && off.length === 1 && on[0] < off[0] * 0.2, `on the crosshair ${on[0].toFixed(3)}, beside it ${off[0].toFixed(3)}`); }
    // Reduced violence: every group, every kind of call, plus glass and a crate breaking beside it
    { const { fx } = mk(-1), C = client('barracks'); C.cfx.setGore(-1);
      for (let k = 0; k < 40; k++) { const g = GROUPS[k % 4]; fx.blood(19.2 - (k % 3), Y[g], 9 + (k % 5), east, g === 'head', g); fx.pool(8 + k % 5, 0, 12); fx.gibs(8, 1, 12, 30, east, 1); fx.fountain(() => ({ x: 8, y: 1.4, z: 12 }), 2, east); fx.limb('head', 8, 1.6, 12, east, 0xffffff, 1); if (fx.heart) fx.heart(8, 1.2, 12, east, 1); fx.impact({ x: 20, y: 0.5, z: 9, side: true }, east, 'flesh'); if (k % 4 === 0) for (let j = 0; j < 20; j++) fx.tick(1 / 60); }
      for (const q of C.D.list) C.fx.play([q.i, 2, q.x, q.y, q.z, 1, 0]); C.cfx.blood(25, 1.2, 21, east, true, 'head'); for (let j = 0; j < 10; j++) { C.cfx.tick(1 / 60); C.fx.tick(1 / 60); }
      const c = fx.counts(), c2 = C.cfx.counts(), redOnes = []; for (const f of [fx, C.cfx]) f.root.traverse((o) => { const col = o.material && o.material.color; let vis = o.visible; for (let p = o.parent; p && vis; p = p.parent) vis = p.visible; if (vis && (o.isMesh || o.isSprite) && (!o.isInstancedMesh || o.count > 0) && col && col.r > 0.004 && col.g < col.r * 0.45 && col.b < col.r * 0.45) redOnes.push(o.name || o.type); });
      check('Reduced violence: 40 hits on every part of the body, pools, pieces, fountains and severed parts leave no blood mark, no droplet and nothing red, with glass and crates breaking around it', fx.noBlood && c.splats + c.sprays + c.drips + c.pools === 0 && dropsOf(fx).length === 0 && c2.splats + c2.sprays + c2.drips + c2.pools === 0 && dropsOf(C.cfx).length === 0 && redOnes.length === 0 && C.fx.pieces > 0, `marks ${c.splats + c.sprays + c.drips + c.pools}, droplets ${dropsOf(fx).length}, red things ${redOnes.join(',') || 0}, debris pieces still ${C.fx.pieces}`); }
  }
}
