// Sums up tools/econ/sim.mjs output:  node tools/econ/report.mjs a.json [b.json ...]  (prints one JSON summary)
// Every number here is measured in the node simulation (bots against bots), not in a browser or with people.
import { readFileSync } from 'node:fs';
export function summarize(matches, { cats } = {}) {
  const R = matches.flatMap((m) => m.rounds.map((r) => ({ ...r, mrounds: m.rounds.length }))).filter((r) => r.kind && r.kind.T);
  const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0, pct = (a, b) => b ? +(100 * a / b).toFixed(1) : 0, r0 = (x) => Math.round(x);
  // money before buying, by round of the half, and by what happened the round before
  const byRound = {}; for (const r of R) { const k = r.n; (byRound[k] || (byRound[k] = [])).push(r); }
  const curve = Object.fromEntries(Object.entries(byRound).map(([k, a]) => [k, { start: r0(avg(a.flatMap((r) => [r.start.T, r.start.CT]))), spend: r0(avg(a.flatMap((r) => [r.spend.T, r.spend.CT])) / 5), n: a.length }]));
  // lossStreak at the round's start (sim.js): 1 = won the last round (or a fresh half), 2 = lost one, 3+ = lost two or more
  const after = { win: [], loss1: [], loss2: [] };
  for (const r of R) { if (r.n === 1 || r.n === 4) continue; for (const t of ['T', 'CT']) { const s = r.streak[t]; (s <= 1 ? after.win : s === 2 ? after.loss1 : after.loss2).push(r.start[t]); } }
  // round types and how each matchup ends
  const kinds = {}, vs = {}; for (const r of R) { for (const t of ['T', 'CT']) kinds[r.kind[t]] = (kinds[r.kind[t]] || 0) + 1;
    if (!r.winner) continue; const key = [r.kind.T, r.kind.CT].sort().join(' v '); const v = vs[key] || (vs[key] = { n: 0, richer: 0 });
    v.n++; const rich = r.kit.T >= r.kit.CT ? 'T' : 'CT'; if (r.winner === rich) v.richer++; }
  for (const v of Object.values(vs)) v.richerWins = pct(v.richer, v.n);
  // kit gap (team kit value) against the round
  const gaps = [[0, 2000], [2000, 5000], [5000, 10000], [10000, 1e9]].map(([lo, hi]) => { const a = R.filter((r) => r.winner && Math.abs(r.kit.T - r.kit.CT) >= lo && Math.abs(r.kit.T - r.kit.CT) < hi);
    return { gap: `${lo}-${hi < 1e9 ? hi : '+'}`, n: a.length, richerWins: pct(a.filter((r) => r.winner === (r.kit.T >= r.kit.CT ? 'T' : 'CT')).length, a.length) }; });
  // guns carried (gun rounds only: not the two pistol rounds)
  const gr = R.filter((r) => r.kind.T !== 'pistol'), guns = {}, cat = {}; let pr = 0, prim = 0, arm = [0, 0, 0];
  for (const r of gr) for (const [, g, hasPrim, a] of r.guns) { pr++; if (hasPrim) prim++; arm[a]++; guns[g] = (guns[g] || 0) + 1; const c = cats ? cats[g] || '?' : '?'; cat[c] = (cat[c] || 0) + 1; }
  const pist = {}; for (const r of R.filter((r) => r.kind.T === 'pistol')) for (const [, g] of r.guns) pist[g] = (pist[g] || 0) + 1;
  const share = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, pct(v, n)]));
  // snowball: the round after a win (inside a half), the pistol round's pull on the next round and the match
  let nx = 0, nxw = 0, p2 = 0, p2w = 0, pm = 0, pmw = 0, bothP = 0, bothPw = 0;
  for (const m of matches) { const rs = m.rounds;
    for (let i = 1; i < rs.length; i++) { const a = rs[i - 1], b = rs[i]; if (b.n === 4 || !a.winner || !b.winner) continue; nx++; if (a.winner === b.winner) nxw++; if (a.n === 1 || a.n === 4) { p2++; if (a.winner === b.winner) p2w++; } }
    // sides swap at round 4: the team that was T in round 1 is CT from round 4
    const team1 = (t) => t, teamOf = (n, side) => n <= 3 ? side : side === 'T' ? 'CT' : 'T';
    if (rs[0] && rs[0].winner && m.winner) { pm++; const fw = teamOf(rs[rs.length - 1].n, m.winner); if (rs[0].winner === fw) pmw++; }   // winner's round-1 side
    if (rs[3] && rs[0].winner && rs[3].winner && m.winner) { const a = rs[0].winner, b = teamOf(4, rs[3].winner); if (a === b) { bothP++; if (teamOf(rs[rs.length - 1].n, m.winner) === a) bothPw++; } }
    void team1; }
  // kills per round carried, by gun (the gun a player held as his best weapon when the round went live; all rounds)
  const carried = {}, kills = {}; for (const r of R) for (const [, g] of r.guns) carried[g] = (carried[g] || 0) + 1; for (const m of matches) for (const [w, n] of Object.entries(m.kills || {})) kills[w] = (kills[w] || 0) + n;
  const kpr = Object.fromEntries(Object.entries(carried).filter(([g, n]) => g !== '-' && n >= 20).sort((a, b) => b[1] - a[1]).map(([g, n]) => [g, { rounds: n, killsPerRound: +((kills[g] || 0) / n).toFixed(2) }]));
  // what a gun is worth, from each player-round: kills while carrying it and how often its carrier died
  const pg = {}; for (const r of R) for (const [g, k, d] of r.pstat || []) { const x = pg[g] || (pg[g] = [0, 0, 0]); x[0]++; x[1] += k; x[2] += d; }
  const worth = Object.fromEntries(Object.entries(pg).filter(([g, x]) => g !== '-' && x[0] >= 30).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]).map(([g, x]) => [g, { n: x[0], kpr: +(x[1] / x[0]).toFixed(2), survive: +(100 - 100 * x[2] / x[0]).toFixed(0), kd: +(x[1] / Math.max(1, x[2])).toFixed(2) }]));
  const tw = R.filter((r) => r.winner === 'T').length, draws = R.filter((r) => !r.winner).length;
  const len = matches.map((m) => m.sec), rpm = matches.map((m) => m.rounds.length), close = matches.filter((m) => { const s = m.rounds.reduce((a, r) => (r.winner ? (a[r.n <= 3 ? r.winner : r.winner === 'T' ? 'CT' : 'T']++, a) : a), { T: 0, CT: 0 }); return Math.abs(s.T - s.CT) <= 1; }).length;
  return { matches: matches.length, rounds: R.length, tRoundWin: pct(tw, R.length - draws), draws: pct(draws, R.length), matchSec: r0(avg(len)), roundsPerMatch: +avg(rpm).toFixed(2), closeMatches: pct(close, matches.length),
    moneyCurve: curve, startMoney: { afterWin: r0(avg(after.win)), afterLoss: r0(avg(after.loss1)), afterTwoLosses: r0(avg(after.loss2)) },
    roundTypes: share(kinds, R.length * 2), matchups: vs, kitGap: gaps,
    snowball: { nextRoundSameWinner: pct(nxw, nx), afterPistolSameWinner: pct(p2w, p2), pistolR1WinnerTakesMatch: pct(pmw, pm), bothPistolsWinnerTakesMatch: pct(bothPw, bothP) },
    gunRounds: { playerRounds: pr, withPrimary: pct(prim, pr), armour: { none: pct(arm[0], pr), vest: pct(arm[1], pr), helmet: pct(arm[2], pr) }, byCategory: share(cat, pr), byGun: share(guns, pr) }, pistolRounds: share(pist, Object.values(pist).reduce((a, b) => a + b, 0)), killsByGun: kpr, worth };
}
// coins a player would be paid for each bot line (backend.js matchDone's formula, as data), and per hour of play
export function coinRate(matches, overheadSec = 30) {
  const out = { bots: [], people: [] }; let sec = 0;
  for (const m of matches) { sec += m.sec + overheadSec; if (!m.players) continue;
    const swap = m.rounds.length > 3;
    for (const p of m.players) { const rw = m.rounds.filter((r) => r.winner && r.winner === (swap && r.n <= 3 ? (p.team === 'T' ? 'CT' : 'T') : p.team)).length, win = m.winner === p.team, draw = !m.winner;
      const base = Math.min(600, (win ? 300 : draw ? 150 : 100) + p.k * 10 + rw * 20 + p.mvp * 25), xp = 100 + p.k * 15 + rw * 20 + (win ? 150 : 0);
      out.bots.push([base * 0.5, xp]); out.people.push([base, xp]); } }
  const per = (a) => { const c = a.reduce((s, x) => s + x[0], 0) / a.length, x = a.reduce((s, y) => s + y[1], 0) / a.length; return { coinsPerMatch: Math.round(c), xpPerMatch: Math.round(x) }; };
  const mph = 3600 / (sec / matches.length);
  const vb = per(out.bots), vp = per(out.people);
  return { minutesPerMatch: +(sec / matches.length / 60).toFixed(1), matchesPerHour: +mph.toFixed(2), overheadSecEstimated: overheadSec,
    vsBots: { ...vb, coinsPerHour: Math.round(vb.coinsPerMatch * mph), xpPerHour: Math.round(vb.xpPerMatch * mph) }, withPeople: { ...vp, coinsPerHour: Math.round(vp.coinsPerMatch * mph), xpPerHour: Math.round(vp.xpPerMatch * mph) } };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const files = process.argv.slice(2), all = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).matches);
  const root = JSON.parse(readFileSync(files[0], 'utf8')).root; const { W_BY_ID } = await import(root + 'data.js');
  const cats = Object.fromEntries(Object.values(W_BY_ID).map((w) => [w.id, w.cat])); cats['-'] = 'none';
  console.log(JSON.stringify({ ...summarize(all, { cats }), coins: coinRate(all) }, null, 1));
}
