// The coin side, worked out from the game's own data (skins.js, achievements.js) and the server's rules as written in
// supabase.sql (read, never run):  node tools/econ/coins.mjs <repo root> [sim summary .json from report.mjs]
// Per case: price, the chance of each grade, the expected sell-back (80% of value) as the browser prices it and as the
// server prices it (cs_value), and the return. Then the earning side per day and per hour, and how long things take.
import { resolve } from 'node:path'; import { readFileSync } from 'node:fs';
const ROOT = resolve(process.argv[2] || '.') + '/kysgo/', SUM = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')) : null;
const { CRATES, crateOdds, itemInfo, RARITY, PASS, PASS2 } = await import(ROOT + 'skins.js');
const { LOGIN_PAY, ACHIEVEMENTS } = await import(ROOT + 'achievements.js');
const WMULT = (f) => f < 0.07 ? 1.5 : f < 0.15 ? 1.15 : f < 0.38 ? 1 : f < 0.45 ? 0.85 : 0.7;
// expected value of one roll: tier by the shown odds, item uniform in the tier, float uniform 0..1, Tally 10% (not agents),
// exactly as rollCrate (client) and cs_open_crate (server) do it. Float and Tally expectations are exact, not sampled.
const fEV = 0.07 * 1.5 + 0.08 * 1.15 + 0.23 * 1 + 0.07 * 0.85 + 0.55 * 0.7;   // E[wear multiplier] for float ~ U(0,1)
function crateEV(c, server) {
  let ev = 0; const odds = crateOdds(c);
  for (const o of odds) { const pool = c.items.filter((i) => i.tier === o.tier); let s = 0;
    for (const d of pool) { const base = RARITY[d.tier].value, st = d.kind === 'agent' ? 1 : (server || d.kind !== 'sticker') ? 1.1 : 1;   // Tally doubles 10% of the time
      // browser (itemInfo): agent 1.5, emote 0.8, sticker 0.5 and no wear; server (cs_value): agent 1.5, emote 0.8 and stickers priced like skins
      const kind = d.kind === 'agent' ? 1.5 : d.kind === 'emote' ? 0.8 : d.kind === 'sticker' ? (server ? fEV : 0.5) : fEV;
      s += base * kind * st; }
    ev += o.pct / 100 * s / pool.length; }
  return ev;
}
const crates = CRATES.filter((c) => !c.hidden).map((c) => { const cl = crateEV(c, false), sv = crateEV(c, true), top = crateOdds(c).filter((o) => o.tier >= 4).reduce((a, o) => a + o.pct, 0);
  return { id: c.id, price: c.price, sellBackClient: Math.round(cl * 0.8), sellBackServer: Math.round(sv * 0.8), returnClient: +(cl * 0.8 / c.price * 100).toFixed(1), returnServer: +(sv * 0.8 / c.price * 100).toFixed(1), legendaryPlusPct: +top.toFixed(2) }; });
// the pass: every tier's item sold back (agents/emotes at no wear; pass skins roll float 0..0.38)
const passEV = (P) => Math.round(P.tiers.reduce((a, t) => { const d = P.items.find((i) => i.id === t.def); const k = d.kind === 'agent' ? 1.5 : d.kind === 'emote' ? 0.8 : (0.07 * 1.5 + 0.08 * 1.15 + 0.23 * 1) / 0.38; return a + RARITY[d.tier].value * k * 0.8; }, 0));
const loginWeek = LOGIN_PAY.reduce((a, b) => a + b, 0), achTotal = ACHIEVEMENTS.reduce((a, x) => a + (x.pay || 0), 0);
const levelCoins = (xp) => 200 * (Math.floor(Math.sqrt(xp / 100)));   // 200 a level, level = floor(sqrt(xp/100)) + 1
const out = { crates, pass: { freeSellBack: passEV(PASS), season2SellBack: passEV(PASS2) }, loginStreakPerWeek: loginWeek, loginPerDayAvg: Math.round(loginWeek / 7), achievementsOnce: achTotal,
  quests: 'daily 3 of 12 (120-200 coins each, mean ~144) + weekly 2 (350-500); the server pays up to 500 a call inside the 4,000 a day cap', dailyCapSignedIn: 4000 };
if (SUM && SUM.coins) {
  const c = SUM.coins, ph = c.vsBots.coinsPerHour, xph = c.vsBots.xpPerHour, xpHours = (lvl) => (lvl - 1) ** 2 * 100 / xph;
  out.time = { vsBotsCoinsPerHour: ph, withPeopleCoinsPerHour: c.withPeople.coinsPerHour, xpPerHour: xph,
    levelCoinsFirst10Hours: levelCoins(xph * 10), hoursToLevel10: +xpHours(10).toFixed(1), hoursToLevel50: +xpHours(50).toFixed(1),
    hoursPerCase250VsBots: +(250 / ph).toFixed(2), hoursPerLegendaryVsBots: +(250 / ph / 0.012).toFixed(0), hoursToCapSignedInWithPeople: +(4000 / c.withPeople.coinsPerHour).toFixed(1) };
}
console.log(JSON.stringify(out, null, 1));
