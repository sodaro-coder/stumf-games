import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
const { MAPS } = await import(new URL('maps.js', K)); const { buildWorld } = await import(new URL('world.js', K));
const { Match } = await import(new URL('sim.js', K)); const { botNames } = await import(new URL('bots.js', K));
const { penAlong } = await import(new URL('weapons.js', K)); const { W_BY_ID } = await import(new URL('data.js', K));

export const world = (id) => buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), 1, {});
// a clock the sim reads through performance.now(), so a match can be fast-forwarded
export const clock = { t: 0, on() { Object.defineProperty(globalThis.performance, 'now', { value: () => clock.t * 1000, configurable: true }); } };
export const run = (m, bots, sec) => { for (let i = 0; i < sec * 60; i++) { clock.t += 1 / 60; if (bots) bots.tick(1 / 60); m.tick(1 / 60); } };

export default async function () {
  clock.on();
  console.log('sim: a claimed wall-bang is checked against the walls (was: any claim with pen < 1 was accepted)');
  const W = world('dust');
  const m = new Match({ W, mode: '5v5', mapId: 'dust', botLevel: 'normal', send: () => {}, onLocal: () => {} });
  m.fillBots(botNames(0)); m.start(); run(m, null, 16);
  const ps = [...m.players.values()], s = ps.find((q) => q.team === 'T'), v = ps.find((q) => q.team === 'CT');
  s.bot = false; s.inv[1] = { wid: 'ak47', ammo: 30, reserve: 90 };
  const o = { x: s.x, y: s.y + 1.6, z: s.z }, dist = Math.hypot(v.x - s.x, v.z - s.z);
  check('setup: the two spawns cannot see each other', !W.los(o, { x: v.x, y: v.y + 1.2, z: v.z }) && dist > 50, `${dist.toFixed(0)} m apart`);
  const hp0 = v.hp; clock.t += 1; m.shot(s, 'ak47', [{ id: v.id, group: 'head', pen: 0.99 }], o); run(m, null, 1);
  check('a "wall-bang" across the map does no damage', v.hp === hp0 && v.alive, `hp ${hp0} -> ${v.hp}`);

  // a real wall-bang: stand the two 6 m apart with a 0.5 m wooden wall between them (the map's own walls answer through
  // W.ray / W.thickness / W.density / W.los, so a stand-in wall is put there for this check and taken away after)
  {
    const sp = W.B.spawns.T[0]; s.x = sp[0] + 0.5; s.z = sp[1] + 0.5; s.y = W.groundAt(s.x, s.z, 50); v.x = s.x + 6; v.z = s.z; v.y = s.y; v.hp = 100; v.armor = 0;
    const keep = { ray: W.ray, thickness: W.thickness, density: W.density, los: W.los };
    W.ray = (o, d, L, t = 0) => (t < 3 && L > 3 ? { t: 3, m: 0, side: true } : null); W.thickness = () => 0.5; W.density = () => 1; W.los = () => false;
    const o2 = { x: s.x, y: s.y + 1.6, z: s.z }, allowed = penAlong(W, o2, { x: v.x, y: v.y + 1.3, z: v.z }, W_BY_ID.ak47);
    clock.t += 1; m.shot(s, 'ak47', [{ id: v.id, group: 'chest', pen: allowed }], o2); run(m, null, 1);
    const real = 100 - v.hp; check('a real wall-bang through a thin wall still hurts', real > 0 && v.alive, `the wall lets ${Math.round(allowed * 100)}% through: ${real} damage`);
    v.hp = 100; clock.t += 1; m.shot(s, 'ak47', [{ id: v.id, group: 'chest', pen: 0.99 }], o2); run(m, null, 1);
    check('claiming more than the wall lets through is capped at the real value', 100 - v.hp === real, `${100 - v.hp} vs ${real}`);
    W.thickness = () => 3; v.hp = 100; clock.t += 1; m.shot(s, 'ak47', [{ id: v.id, group: 'chest', pen: 0.5 }], o2); run(m, null, 1);
    check('a wall too thick for the gun stops the claim', v.hp === 100, `hp ${v.hp}`);
    Object.assign(W, keep);
  }
  // bots and clear shots are untouched
  const s2 = ps.find((q) => q.team === 'T' && q !== s), v2 = ps.find((q) => q.team === 'CT' && q !== v);
  s2.bot = false; s2.inv[1] = { wid: 'ak47', ammo: 30, reserve: 90 };
  const sp = W.B.spawns.T[0]; s2.x = sp[0] + 0.5; s2.z = sp[1] + 0.5; s2.y = W.groundAt(s2.x, s2.z, 50);
  let placed = false; for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, -4]]) { const x = s2.x + dx, z = s2.z + dz, y = W.groundAt(x, z, 50); if (Math.abs(y - s2.y) < 0.3 && W.los({ x: s2.x, y: s2.y + 1.6, z: s2.z }, { x, y: y + 1.2, z })) { v2.x = x; v2.z = z; v2.y = y; placed = true; break; } }
  v2.hp = 100; v2.armor = 0; clock.t += 1; m.shot(s2, 'ak47', [{ id: v2.id, group: 'chest', pen: 1 }], { x: s2.x, y: s2.y + 1.6, z: s2.z }); run(m, null, 1);
  check('a clear shot in the open still does full damage', placed && v2.hp < 100, `hp 100 -> ${v2.hp}`);
}

export async function rules() {
  clock.on();
  const { Bots } = await import(new URL('bots.js', K));
  const W = world('ship');
  const mk = (mode) => { const m = new Match({ W, mode, mapId: 'ship', botLevel: 'normal', send: () => {}, onLocal: () => {} }); return [m, new Bots(m)]; };
  console.log('sim: joining a running deathmatch');
  { const [m, b] = mk('dm'); m.fillBots(botNames(0)); m.start(); run(m, b, 6);
    const bot = [...m.players.values()].find((q) => q.bot); m.remove(bot.id); const p = m.add('late', { name: 'Late', team: bot.team }); run(m, b, 4);
    check('a late joiner is in the match within a few seconds (was: never)', m.phase !== 'live' || p.alive || p.d > 0, `phase ${m.phase}, alive ${p.alive}`); }
  console.log('bots: an empty gun');
  { const [m, b] = mk('1v1'); m.fillBots(botNames(0)); m.start(); run(m, b, 6);
    const [a, c] = [...m.players.values()]; for (const p of [a, c]) { for (const s of [1, 2]) if (p.inv[s]) { p.inv[s].ammo = 0; p.inv[s].reserve = 0; } p.nades = []; }
    let knife = 0; const s0 = m.shot.bind(m); m.shot = (p, wid, hits, o) => { if (wid === 'knife') knife++; return s0(p, wid, hits, o); };
    const r0 = m.round; run(m, b, 60);
    check('two bots out of ammo switch to knives and finish the round (was: both reload for ever)', (a.cur === 3 || c.cur === 3 || m.round > r0) && (knife > 0 || m.round > r0), `slots ${a.cur}/${c.cur}, ${knife} knife swings, round ${r0} -> ${m.round}`); }
}

export async function money() {
  clock.on();
  const { Bots } = await import(new URL('bots.js', K)); const { ECON, W_BY_ID, MODES } = await import(new URL('data.js', K));
  const W = world('barracks');
  const mk = (mode) => { const m = new Match({ W, mode, mapId: 'barracks', botLevel: 'normal', send: () => {}, onLocal: () => {} }); return [m, new Bots(m)]; };
  console.log('sim: round rules (ammo, the money cap, start money of 0)');
  { const [m, b] = mk('1v1'); m.fillBots(botNames(0)); m.start(); run(m, b, 1);
    const ps = [...m.players.values()]; for (const p of ps) { p.money = ECON.max - 200; if (p.inv[2]) { p.inv[2].ammo = 1; p.inv[2].reserve = 0; } }
    m.endRound(null, 'time'); m.newRound();   // a draw, then the next round's set-up
    check('a drawn round pays within the cap (was 16,900)', ps.every((p) => p.money <= ECON.max), ps.map((p) => p.money).join(' '));
    const full = ps.every((p) => { const it = p.inv[2], w = it && W_BY_ID[it.wid]; return it && it.ammo >= w.mag && it.reserve >= w.reserve; });
    check('everyone starts the next round with a full gun (a survivor carried over 1 round)', full, ps.map((p) => `${p.inv[2].ammo}/${p.inv[2].reserve}`).join(' ')); }
  { const [m] = mk('arms'); const p = m.add('x', { name: 'X' });
    check('a mode with start money 0 shows 0 (was 800)', MODES.arms.start === 0 && p.money === 0, String(p.money)); }
  { const [m] = mk('1v1'); const p = m.add('x', { name: 'X' }); check('ordinary modes still start on their own amount', p.money === (MODES['1v1'].start ?? ECON.start), String(p.money)); }
}
