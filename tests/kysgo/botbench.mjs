// Bot behaviour measurements, run against any copy of the game:  node tests/kysgo/botbench.mjs <repo root> [map] [matches] [level]
// Prints one line of JSON: attackers' win rate, how rounds end, route variety by named map area, time spent standing
// still, aim reversals per second, hit rate, guns bought, and the cost per tick. Not part of run.mjs (it takes a minute).
const ROOT = (process.argv[2] || new URL('../..', import.meta.url).pathname.replace(/\/$/, '')) + '/kysgo/', mapId = process.argv[3] || 'dust', MATCHES = +(process.argv[4] || 4), LEVEL = process.argv[5] || 'normal';
let SIMT = 0; Object.defineProperty(globalThis.performance, 'now', { value: () => SIMT * 1000, configurable: true });
const hr = () => Number(process.hrtime.bigint()) / 1e6;
const { MAPS } = await import(ROOT + 'maps.js'); const { buildWorld } = await import(ROOT + 'world.js');
const { Match } = await import(ROOT + 'sim.js'); const { Bots, botNames } = await import(ROOT + 'bots.js');
const { W_BY_ID } = await import(ROOT + 'data.js');
const THREE = await import(ROOT + '../sdk/three.module.min.js');
const W = buildWorld({ tex: { canvas: () => null } }, MAPS[mapId], new THREE.Scene(), 1, {});
const DT = 1 / 60, cell = (x, z) => Math.floor(x / 8) + ':' + Math.floor(z / 8);
const routes = {}, ctSite = {}, guns = { T: new Map(), CT: new Map() }; const reasons = {}; let rounds = 0, tWins = 0, durSum = 0, kills = 0, botMs = 0, ticks = 0;
let aliveT = 0, idleT = 0, aimT = 0, reversals = 0, shots = 0, hitsN = 0;
for (let mi = 0; mi < MATCHES; mi++) {
  const match = new Match({ W, mode: '5v5', mapId, botLevel: LEVEL, send: () => {}, onLocal: () => {} });
  const bots = new Bots(match); match.fillBots(botNames(mi)); match.start();
  const s0 = match.shot.bind(match); match.shot = (p, wid, hits, o) => { hitsN += hits.length ? 1 : 0; return s0(p, wid, hits, o); };
  match.onLocal = (t, d) => { if (t === 'fire') shots++; if (t === 'ev' && d.type === 'roundEnd') { rounds++; if (d.data.winner === 'T') tWins++; reasons[d.data.winner + ':' + d.data.reason] = (reasons[d.data.winner + ':' + d.data.reason] || 0) + 1; durSum += SIMT - rt; } if (t === 'ev' && d.type === 'kill') kills++; };
  let rt = 0, lastRound = 0, sig = new Map(), prev = new Map(), guard = 0;
  while (match.phase !== 'done' && guard++ < 60 * 60 * 40) {
    SIMT += DT; const a = hr(); bots.tick(DT); botMs += hr() - a; ticks++; match.tick(DT);
    if (match.round !== lastRound && match.phase === 'live') {
      lastRound = match.round; rt = SIMT; sig = new Map();
      for (const p of match.players.values()) { const g = (p.inv[1] || p.inv[2] || {}).wid || '-'; guns[p.team].set(g, (guns[p.team].get(g) || 0) + 1); }
      const site = bots.plan && bots.plan.site;
      for (const p of match.players.values()) if (p.team === 'CT') { const s = ((bots.plan || {}).ctSplit || {})[p.id]; (ctSite[p.name] || (ctSite[p.name] = [])).push(s); }
      match._site = site;
    }
    if (match.phase === 'live' || match.phase === 'planted') {
      for (const p of match.players.values()) { if (!p.bot || !p.alive) continue;
        const q = prev.get(p.id) || { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, dp: 0 }; const mv = Math.hypot(p.x - q.x, p.z - q.z), dy = Math.abs(p.yaw - q.yaw), dp = p.pitch - q.pitch;
        aliveT += DT; if (mv < 0.002 && dy < 0.0005) idleT += DT;
        const b = bots.brain.get(p.id); if (b && b.target) { aimT += DT; if (dp * q.dp < 0 && Math.abs(dp) > 1e-4) reversals++; }
        prev.set(p.id, { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, dp: Math.abs(dp) > 1e-4 ? dp : q.dp });
        if (p.team === 'T' && SIMT - rt < 25) { const s = sig.get(p.id) || []; const k = W.zoneAt(p.x, p.z); if (k && !s.includes(k)) s.push(k); sig.set(p.id, s); }
      }
      if (SIMT - rt >= 25 && sig.size) { for (const s of sig.values()) { const key = match._site; (routes[key] || (routes[key] = new Map())); const g = s.join(' '); routes[key].set(g, (routes[key].get(g) || 0) + 1); } sig = new Map(); }
    }
  }
}
const out = { map: mapId, level: LEVEL, matches: MATCHES, rounds, tWinRate: +(tWins / rounds).toFixed(2), meanRoundSec: +(durSum / rounds).toFixed(1), killsPerRound: +(kills / rounds).toFixed(1),
  routes: Object.fromEntries(Object.entries(routes).map(([s, m]) => { const n = [...m.values()].reduce((a, b) => a + b, 0); return [s, { walks: n, distinct: m.size, topShare: +(Math.max(...m.values()) / n).toFixed(2) }]; })),
  ctSameSiteShare: +(Object.values(ctSite).map((a) => { const c = {}; for (const s of a) c[s] = (c[s] || 0) + 1; return Math.max(...Object.values(c)) / a.length; }).reduce((a, b) => a + b, 0) / Math.max(1, Object.keys(ctSite).length)).toFixed(2),
  idleShare: +(idleT / aliveT).toFixed(3), aimPitchReversalsPerSec: +(reversals / Math.max(1, aimT)).toFixed(1), shotsPerRound: Math.round(shots / rounds), reasons, hitRate: +(hitsN / Math.max(1, shots)).toFixed(3),
  gunsT: Object.fromEntries(guns.T), gunsCT: Object.fromEntries(guns.CT), botMsPerTick: +(botMs / ticks).toFixed(4) };
console.log(JSON.stringify(out));
