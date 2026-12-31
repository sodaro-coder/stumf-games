// Multiplayer without a network: what the host sends each peer in a ten-player match under heavy fire with the new
// effects (glass, crates, loose things, ragdolls, footprints), set against the live version; that the effects only one
// machine draws never touch the game's state; and that hits register when shots and moves arrive late, bunched, out of
// order or resent (0 / 80 / 200 ms, jitter, 5% loss), through game.js's own host handler (cut out of it as text).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), { buildWorld } = await import(new URL('world.js', K)), { Match } = await import(new URL('sim.js', K)), { Bots, botNames } = await import(new URL('bots.js', K)), D = await import(new URL('data.js', K));
const src = (f) => readFileSync(new URL(f, K), 'utf8');
// the live version (main, 97d179d) in the same match, measured with this same driver: per peer, host to client
const LIVE = { msg: 124.1, bytes: 36443 };
let now = 0; const clockOn = () => Object.defineProperty(globalThis.performance, 'now', { value: () => now * 1000, configurable: true });
const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

// a ten-player deathmatch on Hospital (four panes, 28 loose things; no mode lists it, but its host code is the same and
// it has the most to break) with hard bots; nine more players hold a rifle trigger at the glass, the props and the loose
// things (90 rounds a second in all) and an HE lands among them every 3 s. Snapshots at 20 Hz as game.js sends them.
function match(secs, { heavy = true, onEv = null } = {}) {
  const rng = seeded(7), keepRandom = Math.random; Math.random = rng;   // (the bots use Math.random: seeded, so the run is the same every time)
  try {
    const W = buildWorld({ tex: { canvas: () => null } }, MAPS.hospital, new THREE.Scene(), 1, { probes: false, streamDelay: 1e9 });
    const per = {}, rec = (type, data, to) => { const n = JSON.stringify({ t: type, d: data }).length, k = type === 'ev' ? 'ev:' + data.type : type, o = per[k] || (per[k] = { n: 0, b: 0 }), w = to ? 1 / 9 : 1; o.n += w; o.b += n * w; if (type === 'ev' && onEv) onEv(data); };
    let m = null; const onLocal = (type, d) => { if (type === 'fire' && d && d.e && m.shotPath) m.shotPath(d.o, d.e, d.wid); };   // the host's own onFire: what a shot's path breaks
    m = new Match({ W, mode: 'dm', mapId: 'hospital', botLevel: 'hard', send: rec, rng, onLocal }); m.fillBots(botNames(0)); const bots = new Bots(m); m.start();
    const DT = 1 / 60; for (let i = 0; i < 900 && /^(freeze|warmup)$/.test(m.phase); i++) { now += DT; bots.tick(DT); m.tick(DT); }
    for (const k in per) delete per[k];
    const tg = []; for (const o of m.movables.list) tg.push([o.x0, o.y0 + 0.3, o.z0]); for (const q of m.destruct.list) tg.push([q.x, (q.y ?? W.groundAt(q.x, q.z, 9)) + 1, q.z]);
    let snapT = 0, fireT = 0, nadeT = 0, shots = 0;
    for (let i = 0; i < secs * 60; i++) { now += DT; bots.tick(DT); m.tick(DT); snapT += DT; if (snapT >= 0.05) { snapT = 0; rec('snap', m.snap()); }
      if (!heavy) continue; fireT += DT; nadeT += DT;
      while (fireT >= 1 / 90) { fireT -= 1 / 90; const g = tg[Math.floor(rng() * tg.length)], a = rng() * 6.28, msg = { id: 'p' + (shots++ % 9), wid: 'ak47', o: [g[0] + Math.sin(a) * 6, g[1] + 0.4, g[2] + Math.cos(a) * 6], e: [g[0] + (rng() - 0.5) * 0.6, g[1] + (rng() - 0.5) * 0.4, g[2] + (rng() - 0.5) * 0.6], s: 'ak47', sup: 0 }; rec('fire', msg); onLocal('fire', msg); }
      if (nadeT >= 3) { nadeT = 0; const g = tg[Math.floor(rng() * tg.length)], th = [...m.players.values()].find((p) => p.alive); if (th) { th.nades = ['he']; m.throwNade(th, 'he', { x: g[0] + 1, y: g[1] + 1.2, z: g[2] }, { x: -1, y: 1, z: 0 }); } } }
    const tot = Object.values(per).reduce((a, o) => ({ n: a.n + o.n, b: a.b + o.b }), { n: 0, b: 0 });
    return { m, W, per, msg: tot.n / secs, bytes: tot.b / secs, rate: (k) => (per[k] ? per[k].n / secs : 0), bps: (k) => (per[k] ? per[k].b / secs : 0) };
  } finally { Math.random = keepRandom; }
}
// everything the game's state is: players, glass and props, loose things, the collision grid
function stateHash(m, W) {
  let h = 0; const add = (v) => { h = (Math.imul(h ^ Math.round((v || 0) * 1000), 2654435761) >>> 0); };
  for (const p of m.players.values()) { add(p.x); add(p.y); add(p.z); add(p.hp); add(p.alive ? 1 : 0); }
  for (const v of m.destruct.state) add(v); for (const v of m.destruct.hp) add(v); for (const q of m.movables.q) { add(q.x); add(q.y); add(q.z); add(q.yaw); }
  for (let x = 0.5; x < W.B.w; x += 1) for (let z = 0.5; z < W.B.d; z += 1) add(W.topAt ? W.topAt(x, z) : W.H(Math.floor(x), Math.floor(z)));
  return h;
}

// hit registration over a bad line. The shooter stands still, the victim strafes 10 m across at 4.5 m/s 16 m away
// (peek: a stand-in wall beyond x = edge, which the victim walks behind; the shooter fires only while his screen shows
// him in the open). Each message is delayed (base + jitter); a lost one is sent again a round trip later; ordered = a
// reliable ordered channel (WebRTC's default, as the game's): nothing is delivered before an earlier one. The shooter's
// screen follows the snapshots the way game.js eases toward them; he aims exactly at what it shows.
const GJS = src('game.js'), ia = GJS.indexOf('    function hostRecv(t, d, peer) {'), ib = GJS.indexOf('\n    }\n', ia);
const mkRecv = new Function('match', 'send', 'acStrike', 'W_BY_ID', 'rosterAtt', 'supSound', 'shotSound', 'onFire', 'bots', 'myId', GJS.slice(ia, ib + 6) + '\nreturn hostRecv;');
function lagRun(W, { lat = 0, jit = 0, loss = 0, ordered = true, peek = false, cheat = false, secs = 16, seed = 3 }) {
  const rng = seeded(seed), m = new Match({ W, mode: 'dm', mapId: 'dust', botLevel: 'normal', send: () => {}, rng, onLocal: () => {} });
  const S = m.add('S', { name: 'S', team: 'T' }), V = m.add('V', { name: 'V', team: 'CT' }); m.start();
  for (let i = 0; i < 600 && m.phase !== 'live'; i++) { now += 1 / 60; m.tick(1 / 60); }
  const strikes = [], recv = mkRecv(m, () => {}, (p, peer, why) => strikes.push(why), D.W_BY_ID, () => null, () => 's', () => 's', () => {}, null, 'host');
  const sp = W.B.spawns.T[0]; let base = null;
  for (let r = 0; r < 40 && !base; r++) for (let k = 0; k < 16 && !base; k++) { const sx = sp[0] + Math.cos(k) * r, sz = sp[1] + Math.sin(k) * r, sy = W.groundAt(sx, sz, 60); let ok = true;
    for (let u = -5; u <= 6 && ok; u++) { const vx = sx + u, vz = sz + 16, vy = W.groundAt(vx, vz, 60); ok = Math.abs(vy - sy) < 0.4 && W.los({ x: sx, y: sy + 1.6, z: sz }, { x: vx, y: vy + 1.2, z: vz }) && W.los({ x: sx, y: sy + 1.6, z: sz }, { x: vx, y: vy + 0.4, z: vz }); } if (ok) base = [sx, sy, sz]; }
  if (!base) return null;
  const [sx, sy, sz] = base, EDGE = sx + 3, keep = { los: W.los, ray: W.ray, thickness: W.thickness, density: W.density };
  if (peek) { W.los = (p, q) => (q.x > EDGE || p.x > EDGE ? false : keep.los(p, q)); W.thickness = () => 9; W.density = () => 1; W.ray = (o, d, L, t = 0) => { const tc = d.x ? (EDGE - o.x) / d.x : -1; return tc > t && tc < L ? { t: tc, m: 0, side: true } : keep.ray(o, d, L, t); }; }
  try {
    const span = cheat ? 11 : 10, vAt = (t) => { const ph = (t * 4.5 / span) % 2, u = ph < 1 ? ph : 2 - ph, x = sx - 5 + u * span; return [x, W.groundAt(x, sz + 16, 60), sz + 16]; };
    const chans = {}, wire = (ch, fn) => { const q = chans[ch] || (chans[ch] = { last: 0, list: [] }); let d = lat + rng() * jit; if (rng() < loss) d += 2 * lat + 60; let at = now + d / 1000; if (ordered) at = Math.max(at, q.last); q.last = Math.max(q.last, at); q.list.push([at, fn]); };
    const pump = () => { for (const q of Object.values(chans)) { q.list.sort((x, y) => x[0] - y[0]); while (q.list.length && q.list[0][0] <= now) q.list.shift()[1](); } };
    let hits = 0, claimed = 0; const dmg = m.damage.bind(m); m.damage = (v, by, ...r) => { if (by === S && v === V) hits++; return dmg(v, by, ...r); };
    const view = { x: null, z: null, tx: 0, tz: 0 }, DT = 1 / 240, t0 = now; let poseT = 0, snapT = 0, fireT = 0;
    S.inv[1] = { wid: 'ak47', ammo: 999, reserve: 999 }; S.cur = 1; S.ping = Math.round(2 * lat + jit);   // (the host measures every peer's round trip: game.js session.ping)
    for (let i = 0; i < secs / DT; i++) { now += DT; const vp = vAt(now - t0);
      poseT += DT; if (poseT >= 1 / 30) { poseT = 0; const vd = [+vp[0].toFixed(2), +vp[1].toFixed(2), +vp[2].toFixed(2), 0, 0, 0, 4, 1]; wire('V', () => recv('pose', vd, 'V'));
        const yaw = view.x == null ? 0 : Math.atan2(-(view.x - sx), -(view.z - sz)), sd = [sx, sy, sz, +yaw.toFixed(3), 0, 0, 4, 1]; wire('S', () => recv('pose', sd, 'S')); }
      if (i % 4 === 0) { m.tick(1 / 60); V.hp = 1e6; V.armor = 0; S.hp = 100; snapT += 1 / 60; if (snapT >= 0.05) { snapT = 0; const r = m.snap().p.find((q) => q[0] === 'V'); if (r) wire('snap', () => { view.tx = r[1]; view.tz = r[3]; if (view.x == null) { view.x = r[1]; view.z = r[3]; } }); } }
      if (view.x != null) { const k = Math.min(1, DT * 14); view.x += (view.tx - view.x) * k; view.z += (view.tz - view.z) * k; }
      fireT += DT; if (fireT >= 0.1 && view.x != null && now > t0 + 1) { fireT = 0; if (cheat ? V.x > EDGE + 2.6 : !peek || view.x <= EDGE - 0.3) { claimed++; const d = { w: 'ak47', h: [{ id: 'V', group: 'chest', pen: 1 }], o: [sx, sy + 1.6, sz], e: [view.x, sy + 1.2, view.z], sup: 0 }; wire('S', () => recv('shot', d, 'S')); } }
      pump(); }
    for (let i = 0; i < 240; i++) { now += 1 / 60; pump(); m.tick(1 / 60); V.hp = 1e6; }
    return { claimed, hits, rate: hits / Math.max(1, claimed), strikes };
  } finally { Object.assign(W, keep); }
}

export default async function () {
  clockOn();
  console.log('net: what the host sends each peer in a ten-player match under heavy fire, against the live version');
  const T = match(60), fx = T.rate('ev:brk') + T.rate('ev:mov') + T.rate('ev:brks') + T.rate('ev:movs'), fxB = T.bps('ev:brk') + T.bps('ev:mov');
  const top = Object.entries(T.per).sort((a, b) => b[1].b - a[1].b).slice(0, 5).map(([k, o]) => `${k} ${(o.n / 60).toFixed(1)}/s ${(o.b / 60 / 1024).toFixed(1)} KB/s`).join(', ');
  check(`per peer no more than 15% over the live version (live ${LIVE.msg} messages, ${(LIVE.bytes / 1024).toFixed(1)} KB a second)`, T.bytes <= LIVE.bytes * 1.15 && T.msg <= LIVE.msg * 1.25, `now ${T.msg.toFixed(1)} messages, ${(T.bytes / 1024).toFixed(1)} KB a second (measured here, node): ${top}`);
  check('glass, props and loose things under heavy fire stay small: under 20 events and 2 KB a second per peer', fx < 20 && fxB < 2048 && T.rate('ev:brk') > 0 && T.rate('ev:mov') > 0, `${fx.toFixed(1)} events, ${(fxB / 1024).toFixed(2)} KB a second (${T.rate('ev:brk').toFixed(2)} brk, ${T.rate('ev:mov').toFixed(2)} mov)`);
  check('nothing a ragdoll, a footprint, debris or a hit effect does is sent: those modules have no way to send', ['fx2.js', 'prints.js', 'ragdoll.js', 'gunfx.js', 'hurt.js', 'fx.js'].every((f) => !/\.send\(|toHost\(|session\./.test(src(f))) && !/\bsend\(/.test(src('movables.js').slice(src('movables.js').indexOf('export function createMovablesFx'))) && !/\bsend\(/.test(src('destruct.js').slice(src('destruct.js').indexOf('export function createDestructFx'))));

  console.log('net: effects only one machine draws leave the game\'s state alone');
  { const evs = [], R = match(20, { onEv: (e) => evs.push(e) }), h0 = stateHash(R.m, R.W);
    const { createDestructFx } = await import(new URL('destruct.js', K)), { createMovablesFx } = await import(new URL('movables.js', K)), { createPrints } = await import(new URL('prints.js', K));
    const sc = new THREE.Scene(), dfx = createDestructFx({ scene: sc }), mfx = createMovablesFx({ scene: sc }), pr = createPrints({ scene: sc, W: R.W });
    dfx.setWorld(R.W, () => R.m.destruct, []); mfx.setWorld(R.m.movables); let played = 0;
    for (const e of evs) { if (e.type === 'brk') { dfx.play(e.data); played++; } if (e.type === 'mov') { mfx.play(e.data); played++; } dfx.tick(1 / 60); mfx.tick(1 / 60); }
    for (let k = 0; k < 600; k++) { dfx.tick(1 / 60); mfx.tick(1 / 60); for (const p of R.m.players.values()) pr.step(p.id, p.x + k * 0.02, p.y, p.z, 1.2, 0, true); }
    const Wo = buildWorld({ tex: { canvas: () => null } }, MAPS.outpost, new THREE.Scene(), 1, { probes: false, streamDelay: 1e9 }), grid = (Wx) => { let h = 0; for (let x = 0.5; x < Wx.B.w; x += 1) for (let z = 0.5; z < Wx.B.d; z += 1) h = Math.imul(h ^ Math.round(Wx.topAt(x, z) * 1000), 2654435761) >>> 0; return h; }, g0 = grid(Wo), po = createPrints({ scene: sc, W: Wo });
    for (const s of Wo.B.spawns.T.concat(Wo.B.spawns.CT)) for (let k = 0; k < 240; k++) po.step('w' + s[0], s[0] + Math.sin(k * 0.02) * k * 0.02, Wo.groundAt(s[0], s[1], 60), s[1] + k * 0.02, 1.2, 1.2, true);   // (Outpost: snow takes prints; Hospital's floors take none)
    check('drawing every break and every moving thing, and footprints in the snow, changes nothing the host decides', played > 20 && po.stats().made > 10 && stateHash(R.m, R.W) === h0 && grid(Wo) === g0, `${played} events drawn, ${po.stats().made} prints`); }

  console.log('net: hits register over a bad line (game.js\'s own host handler)');
  const W = buildWorld({ tex: { canvas: () => null } }, MAPS.dust, new THREE.Scene(), 1, { probes: false, streamDelay: 1e9 }), rows = [], bad = [];
  for (const peek of [false, true]) for (const [lat, jit, loss] of [[0, 0, 0], [80, 20, 0.05], [200, 40, 0.05]]) for (const ordered of [true, false]) {
    const r = lagRun(W, { lat, jit, loss, ordered, peek }); if (!r) { bad.push('no open floor'); continue; }
    const tag = `${peek ? 'corner' : 'open'} ${lat} ms${ordered ? '' : ' unordered'}`; rows.push(`${tag} ${r.hits}/${r.claimed}`);
    if (r.rate < (peek && lat >= 200 ? 0.92 : peek && lat ? 0.97 : 0.99) || r.strikes.filter((w) => w === 'hits outside the aim').length) bad.push(`${tag}: ${(r.rate * 100).toFixed(1)}% ${r.strikes.join('/')}`);
  }
  check('rifle hits register at 0, 80 and 200 ms with jitter and 5% loss, in the open (all) and at a corner (97% at 80 ms, 92% at 200 ms: a resent shot can land after the half second kept) (was 50-93%: bunched shots failed the fire-rate check, a target just behind cover took nothing)', !bad.length, (bad.join('; ') || rows.join(', ')));
  { const r0 = lagRun(W, { peek: true, cheat: true }), r2 = lagRun(W, { peek: true, cheat: true, lat: 200 });
    check('a claimed hit on someone who has been behind the wall longer than the shooter\'s round trip is still refused', r0 && r2 && r0.claimed + r2.claimed > 4 && r0.hits + r2.hits === 0, r0 && `${r0.hits}/${r0.claimed} at 0 ms, ${r2.hits}/${r2.claimed} at 200 ms`); }
  { const m = new Match({ W, mode: 'dm', mapId: 'dust', send: () => {}, onLocal: () => {} }), S = m.add('S', { name: 'S', team: 'T' }), V = m.add('V', { name: 'V', team: 'CT' }); m.start(); for (let i = 0; i < 600 && m.phase !== 'live'; i++) { now += 1 / 60; m.tick(1 / 60); }
    S.inv[1] = { wid: 'ak47', ammo: 999, reserve: 999 }; V.x = S.x + 1.5; V.z = S.z; V.y = S.y; let n = 0; const dmg = m.damage.bind(m); m.damage = (v, by, ...r) => { if (by === S) n++; return dmg(v, by, ...r); };
    for (let i = 0; i < 300; i++) { now += 1 / 60; V.hp = 1e6; V.alive = true; if (i % 2 === 0) m.shot(S, 'ak47', [{ id: 'V', group: 'chest', pen: 1 }], { x: S.x, y: S.y + 1.6, z: S.z }); m.tick(1 / 60); }   // 30 shots a second claimed for 5 s
    const cap = 5 / (60 / D.W_BY_ID.ak47.rpm * 0.7) + 0.5 / (60 / D.W_BY_ID.ak47.rpm * 0.7) + 2;
    check('a client claiming shots faster than the gun fires is still held to the old long-run cap (1/0.7 of its rate)', n <= cap && n > 5 / (60 / D.W_BY_ID.ak47.rpm), `${n} of 150 claims in 5 s taken (cap ${cap.toFixed(0)})`); }
}
