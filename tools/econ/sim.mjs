// In-match economy bench: whole matches with the game's own Match (sim.js) and Bots (bots.js), no browser.
//   node tools/econ/sim.mjs <repo root> <maps,comma> <matches per map> [level] [mode] [out.json]
// Records, per round: each side's money before buying, the round type the bots chose, the gun each player carried,
// what each side spent on kit, who won and how. Also each match's length and every bot's match line, so the coin
// reward (backend.js matchDone's formula, copied below as data, not imported: backend.js stays untouched) can be
// turned into coins per hour. Prints one line of JSON (or writes it to out.json). Sim time, not wall time.
const ROOT = (process.argv[2] ? (await import('node:path')).resolve(process.argv[2]) : new URL('../..', import.meta.url).pathname.replace(/\/$/, '')) + '/kysgo/';
const mapIds = (process.argv[3] || 'dust').split(','), MATCHES = +(process.argv[4] || 4), LEVEL = process.argv[5] || 'normal', MODE = process.argv[6] || '5v5', OUT = process.argv[7] || '';
let SIMT = 0; Object.defineProperty(globalThis.performance, 'now', { value: () => SIMT * 1000, configurable: true });
const { MAPS } = await import(ROOT + 'maps.js'); const { buildWorld } = await import(ROOT + 'world.js');
const { Match } = await import(ROOT + 'sim.js'); const { Bots, botNames } = await import(ROOT + 'bots.js');
const { W_BY_ID, itemPrice } = await import(ROOT + 'data.js');
const THREE = await import(ROOT + '../sdk/three.module.min.js');
const DT = 1 / 60;
// ECON='{"lossBonus":[...]}' and GUNS='{"m249":{"price":4000}}' try other numbers without editing data.js (for sweeps)
{ const D = await import(ROOT + 'data.js'); if (process.env.ECON) Object.assign(D.ECON, JSON.parse(process.env.ECON)); if (process.env.GUNS) for (const [id, v] of Object.entries(JSON.parse(process.env.GUNS))) Object.assign(D.W_BY_ID[id], v); }
// RANDOM_BUY=1: a calibration run. On gun rounds every bot buys a random primary its side may use and can pay for (then armour),
// so each gun is carried often enough to measure what it is worth (kills and deaths per round carried), whatever the bots' taste.
// Money is ignored there (every bot is topped up to buy), so it measures the guns, not the economy.
if (process.env.RANDOM_BUY) { const { forTeam, BUY_MENU } = await import(ROOT + 'data.js'); const ob = Bots.prototype.buy; let seed = 12345; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  Bots.prototype.buy = function (p) { const m = this.m, b = this.B(p); if (b.bought === m.round || this.teamBuy(p.team) === 'pistol') return ob.call(this, p); b.bought = m.round;
    const prim = BUY_MENU.filter((c) => ['smg', 'heavy', 'rifle'].includes(c.key)).flatMap((c) => c.items).filter((id) => forTeam(id, p.team)); p.money = 16000;
    if (prim.length) m.buy(p, prim[Math.floor(rnd() * prim.length)]); m.buy(p, 'vesthelm'); }; }
const kit = (p) => { let v = 0; for (const s of [1, 2]) { const it = p.inv[s]; if (it && !it.fresh) v += itemPrice(it.wid); } for (const n of p.nades) v += itemPrice(n); v += p.helmet ? 1000 : p.armor > 0 ? 650 : 0; if (p.defuser) v += 400; return v; };
const rounds = [], matches = [];
for (const mapId of mapIds) {
  const W = buildWorld({ tex: { canvas: () => null } }, MAPS[mapId], new THREE.Scene(), 1, {});
  for (let mi = 0; mi < MATCHES; mi++) {
    const match = new Match({ W, mode: MODE, mapId, botLevel: LEVEL, send: () => {}, onLocal: () => {} });
    const bots = new Bots(match); match.fillBots(botNames(mi)); match.start();
    const t0 = SIMT; let pr = new Map(), cur = null, lastRound = 0, guard = 0, live = false; const mrec = { map: mapId, rounds: [], winner: null, sec: 0, players: null, kills: {} };
    match.onLocal = (t, d) => {
      if (t !== 'ev') return;
      if (d.type === 'roundEnd' && cur) { cur.winner = d.data.winner || null; cur.reason = d.data.reason; cur.sec = +(SIMT - cur.t).toFixed(1); for (const p of match.players.values()) cur.after[p.team] = (cur.after[p.team] || 0) + p.money / (MODE === '5v5' ? 5 : match.M.size); }
      if (d.type === 'kill' && d.data.kteam && d.data.kteam !== d.data.vteam) { mrec.kills[d.data.weapon] = (mrec.kills[d.data.weapon] || 0) + 1; const a = pr.get(d.data.kid); if (a) a[1]++; }   // kills by the gun that made them
      if (d.type === 'kill') { const v = pr.get(d.data.vid); if (v) v[2] = 1; }
      if (d.type === 'roundEnd' && cur) cur.pstat = [...pr.values()];   // per player: [gun carried, kills, died, team]
      if (d.type === 'matchEnd') { mrec.winner = d.data.winner || null; mrec.players = d.data.players.map((p) => ({ team: p.team, k: p.k, d: p.d, mvp: p.mvp })); }
    };
    while (match.phase !== 'done' && guard++ < 60 * 60 * 60) {
      SIMT += DT;
      if (match.round !== lastRound && match.phase === 'freeze') {   // a new round, before any bot shops
        lastRound = match.round; live = false; pr = new Map();
        const side = (t) => [...match.players.values()].filter((p) => p.team === t);
        cur = { n: match.round, t: SIMT, start: {}, after: {}, kind: {}, spend: {}, kit: {}, guns: [], streak: { ...match.lossStreak }, score: { ...match.score } };
        for (const t of ['T', 'CT']) { const s = side(t); cur.start[t] = s.reduce((a, p) => a + p.money, 0) / s.length; cur.min = cur.min || {}; cur.min[t] = Math.min(...s.map((p) => p.money)); }
        cur._m0 = new Map([...match.players.values()].map((p) => [p.id, p.money]));
        mrec.rounds.push(cur); rounds.push(cur);
      }
      bots.tick(DT); match.tick(DT);
      if (cur && !live && match.phase === 'live') {   // buying is over: what each side carries
        live = true;
        for (const t of ['T', 'CT']) { cur.kind[t] = bots._tb && bots._tb[t + match.round] || 'pistol'; cur.spend[t] = 0; cur.kit[t] = 0; }
        for (const p of match.players.values()) { cur.spend[p.team] += Math.max(0, cur._m0.get(p.id) - p.money); cur.kit[p.team] += kit(p); const g = (p.inv[1] || p.inv[2] || {}).wid || '-'; cur.guns.push([p.team, g, !!p.inv[1], p.helmet ? 2 : p.armor > 0 ? 1 : 0]); pr.set(p.id, [g, 0, 0, p.team]); }
        delete cur._m0;
      }
    }
    mrec.sec = +(SIMT - t0).toFixed(1); matches.push(mrec);
  }
}
const out = JSON.stringify({ root: ROOT, level: LEVEL, mode: MODE, maps: mapIds, matches });
if (OUT) (await import('node:fs')).writeFileSync(OUT, out); else console.log(out);
