// The economy step: in-match money (prices, loss bonus, what bots buy) and the coin side's drafted server change.
// The long benches are tools/econ/sim.mjs + report.mjs (1000 matches, minutes); these checks are the quick guards.
import { check } from './env.mjs';
import { world, clock, run } from './sim.test.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), ROOT = new URL('../../', import.meta.url);
const { Match } = await import(new URL('sim.js', K)); const { Bots, botNames, makePersona, STYLES } = await import(new URL('bots.js', K));
const { ECON, W_BY_ID, WEAPONS, forTeam } = await import(new URL('data.js', K));
const { summarize } = await import(new URL('tools/econ/report.mjs', ROOT));

export default async function () {
  clock.on();
  console.log('economy: the numbers');
  const lb = ECON.lossBonus;
  check('the loss bonus starts one step up (1,900) and never falls as losses mount', lb[0] === 1900 && lb.every((v, i) => !i || v >= lb[i - 1]) && lb[lb.length - 1] <= 3500, lb.join(' '));
  check('a lost pistol round now buys a cheap rifle (start 800 + first loss bonus >= Galil and FAMAS)', ECON.start + lb[0] >= Math.max(W_BY_ID.galil.price, W_BY_ID.famas.price), `${ECON.start + lb[0]} vs ${W_BY_ID.galil.price}/${W_BY_ID.famas.price}`);
  check('the three repriced guns: M249 4000, FAMAS 1950, AUG 3000 (everything else as before)', W_BY_ID.m249.price === 4000 && W_BY_ID.famas.price === 1950 && W_BY_ID.aug.price === 3000 && W_BY_ID.ak47.price === 2700 && W_BY_ID.awp.price === 4750 && W_BY_ID.m4a4.price === 3100);
  check('the original weapon names are kept', W_BY_ID.m249.name === 'M249 Big Bertha' && W_BY_ID.famas.name === 'FAMOUS' && W_BY_ID.aug.name === 'AUGH');
  check('kill rewards unchanged (SMG 600, shotguns 900, AWP 100, knife 1500)', W_BY_ID.mp9.reward === 600 && W_BY_ID.nova.reward === 900 && W_BY_ID.awp.reward === 100 && W_BY_ID.knife.reward === 1500);

  console.log('economy: what bots buy on gun rounds');
  { // pickGun alone, against a stand-in match: many bots, both sides, forced and full rounds, every budget from 1,000 to 6,000
    const m = { players: new Map() }, b = new Bots({ ...m, onDamaged: null }); b.m = m;
    const cls = { force: {}, full: {} }; let bad = '', armourLeft = 0, forceN = 0;
    for (let i = 0; i < 6000; i++) {
      const team = i % 2 ? 'T' : 'CT', money = 1000 + (i * 37) % 5000, force = money < 3700 || i % 5 === 0, who = makePersona(i * 7919, 'b' + (i % 10));
      const p = { id: 'p' + i, team, money, inv: { 2: { wid: team === 'T' ? 'glock' : 'usp' } } };
      const g = b.pickGun(p, who, money, force); if (!g) continue;
      const w = W_BY_ID[g]; if (!w || !forTeam(g, team) || w.price > money) bad = `${g} for ${team} with ${money}`;
      const k = force ? 'force' : 'full'; cls[k][w.cat] = (cls[k][w.cat] || 0) + 1;
      if (force && ['smg', 'heavy'].includes(w.cat) && money >= 1650) { forceN++; if (money - w.price >= 650) armourLeft++; }
    }
    const all = { ...cls.full }; for (const [c, n] of Object.entries(cls.force)) all[c] = (all[c] || 0) + n;
    check('never a gun the side cannot use or the bot cannot pay for', !bad, bad);
    check('every class of primary is bought sometimes (rifle, SMG, heavy, sniper)', ['rifle', 'smg', 'heavy', 'sniper'].every((c) => all[c] > 0), JSON.stringify(all));
    const fullN = Object.values(cls.full).reduce((a, b) => a + b, 0);
    check('a full buy is mostly rifles (at least 60%), a forced one is not only rifles', cls.full.rifle / fullN >= 0.6 && (cls.force.smg || 0) + (cls.force.heavy || 0) > 0, `full ${Math.round(100 * cls.full.rifle / fullN)}% rifles`);
    check('a forced SMG or shotgun leaves 650 for a vest when the money allows', forceN > 0 && armourLeft / forceN > 0.95, `${armourLeft}/${forceN}`);
    const styles = new Set(STYLES.map((s) => s.gun)); check('the four gun tastes all shop (rifle, sniper, smg, cheap)', ['rifle', 'sniper', 'smg', 'cheap'].every((g) => styles.has(g)));
    const one = (cat) => WEAPONS.filter((w) => w.cat === cat && w.price > 0).map((w) => w.id);
    const seen = new Set(); for (let i = 0; i < 6000; i++) { const team = i % 2 ? 'T' : 'CT'; const g = b.pickGun({ id: 'q' + i, team, money: 7000, inv: {} }, makePersona(i * 31, 'c' + i), 7000, i % 3 === 0); if (g) seen.add(g); }
    const missing = [...one('smg'), ...one('heavy'), ...one('rifle'), ...one('sniper')].filter((id) => !seen.has(id));
    check('with money, every SMG, shotgun, machine gun, rifle and sniper rifle turns up at least once', !missing.length, missing.join(' ') || `${seen.size} guns`);
  }

  console.log('economy: whole matches');
  { const W = world('ship'); const starts = []; let over = 0, rounds = 0, lostPistol = [];
    for (let s = 0; s < 3; s++) {
      const m = new Match({ W, mode: '5v5', mapId: 'ship', botLevel: 'normal', send: () => {}, onLocal: () => {} }); m.botSeed = 100 + s; const b = new Bots(m); m.fillBots(botNames(s)); m.start();
      let last = 0, r1 = null;
      m.onLocal = (t, d) => { if (t === 'ev' && d.type === 'roundEnd' && m.round === 1) r1 = d.data.winner; };
      for (let i = 0; i < 60 * 60 * 20 && m.phase !== 'done'; i++) { clock.t += 1 / 60;
        if (m.round !== last && m.phase === 'freeze') { last = m.round; rounds++; for (const p of m.players.values()) { starts.push(p.money); if (p.money > ECON.max) over++; } if (m.round === 2 && r1) lostPistol.push(...[...m.players.values()].filter((p) => p.team !== r1).map((p) => p.money)); }
        b.tick(1 / 60); m.tick(1 / 60); }
    }
    check('three 5v5 bot matches play out with money inside the cap at every round start', rounds >= 12 && over === 0, `${rounds} rounds`);
    check('after losing the pistol round every player starts round 2 with at least the first loss bonus', lostPistol.length > 0 && lostPistol.every((v) => v >= ECON.lossBonus[0]), lostPistol.slice(0, 10).join(' '));
  }

  console.log('economy: the bench summary (tools/econ/report.mjs) on a made-up match');
  { const r = (n, w, kT, kCT) => ({ n, winner: w, reason: 'elim', start: { T: 800, CT: 800 }, spend: { T: 0, CT: 0 }, kit: { T: kT, CT: kCT }, kind: { T: n === 1 || n === 4 ? 'pistol' : 'full', CT: n === 1 || n === 4 ? 'pistol' : 'force' }, guns: [], streak: { T: 1, CT: 1 }, score: {} });
    // T wins rounds 1-3 (the same team), then that team (now CT) wins round 4: 4-0 to the round-1 Terrorists
    const S = summarize([{ rounds: [r(1, 'T', 1, 0), r(2, 'T', 5000, 1000), r(3, 'T', 5000, 1000), r(4, 'CT', 0, 1)], winner: 'CT', sec: 300, players: [] }]);
    check('snowball: a 4-0 is 100% same winner next round, and the pistol-round winner took the match', S.snowball.nextRoundSameWinner === 100 && S.snowball.pistolR1WinnerTakesMatch === 100, JSON.stringify(S.snowball));
    check('the richer side is found by kit value', S.kitGap.find((g) => g.gap === '2000-5000').richerWins === 100); }

  console.log('economy: the coin side stays a draft');
  // the draft lives outside the public repo (KYSGO_DRAFTS, default the shared folder); skipped where it isn't present
  { const dp = (process.env.KYSGO_DRAFTS || '/mnt/project-files/kysgo/drafts') + '/economy-server-change.sql';
    if (!existsSync(dp)) { console.log('  skip the draft is not on this machine'); } else {
    const sql = readFileSync(dp, 'utf8');
    check('the server change is a draft that says NOT APPLIED and needs the owner', /^-- DRAFT/.test(sql) && /NOT APPLIED/.test(sql.slice(0, 300)) && /owner's yes/.test(sql.slice(0, 300)));
    const fns = ['cs_value', 'cs_reward', 'cs_ranked', 'cs_tour_add', 'cs_tradeup', 'cs_sticker_apply', 'cs_ai_restock'];
    const [fwd, rb] = sql.split('-- ===== ROLLBACK');
    check('every function it replaces has its original in the rollback', !!rb && fns.every((f) => fwd.includes('create or replace function ' + f + '(') && rb.includes('-- create or replace function ' + f + '(')));
    check('it leaves payment, wallets, top-up, sign-in and admin alone', !/cs_(wallet|nft|admin|login|profile|gift|claim_beta|open_crate|sell|buy|list)\w*\s*\(/i.test(fwd.replace(/^--.*$/gm, '')));
    const game = readFileSync(new URL('game.js', K), 'utf8');
    check('the end screen no longer calls a failed reward "daily coin limit reached"', game.includes('(not saved: ${lost})')); } }
}
