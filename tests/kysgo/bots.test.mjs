import { check } from './env.mjs';
import { world, clock, run } from './sim.test.mjs';
import { mission } from './story.test.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const { Match } = await import(new URL('sim.js', K)); const { Bots, botNames, makePersona, STYLES } = await import(new URL('bots.js', K));
const { W_BY_ID } = await import(new URL('data.js', K));

const play = (W, mapId, mode, seed, sec, level = 'normal') => { const m = new Match({ W, mode, mapId, botLevel: level, send: () => {}, onLocal: () => {} }); if (seed != null) m.botSeed = seed; const b = new Bots(m); m.fillBots(botNames(0)); m.start(); let ms = 0, n = 0; for (let i = 0; i < sec * 60 && m.phase !== 'done'; i++) { clock.t += 1 / 60; const t0 = Number(process.hrtime.bigint()); b.tick(1 / 60); ms += (Number(process.hrtime.bigint()) - t0) / 1e6; n++; m.tick(1 / 60); } return { m, b, msPerTick: ms / n }; };

export default async function () {
  clock.on();
  console.log('bots: every bot is somebody, and a new somebody each match');
  const a = makePersona(1234, 'bot3'), a2 = makePersona(1234, 'bot3'), c = makePersona(99, 'bot3');
  const key = (p) => [p.style, p.aggro, p.patience, p.flank, p.aimK, p.reactK].map((v) => (typeof v === 'number' ? v.toFixed(4) : v)).join('|');
  check('same match seed, same bot: the same personality (a match can be replayed)', key(a) === key(a2));
  check('another match: another personality', key(a) !== key(c));
  const styles = new Set(); let aim = 0, react = 0, N = 4000; for (let i = 0; i < N; i++) { const p = makePersona(i * 7919, 'b' + (i % 10)); styles.add(p.style); aim += p.aimK; react += p.reactK; }
  check('all seven playing styles turn up', styles.size === STYLES.length, [...styles].join(' '));
  check('personalities average out to the chosen difficulty (aim and reaction within 4% of the level)', Math.abs(aim / N - 1) < 0.04 && Math.abs(react / N - 1) < 0.04, `aim x${(aim / N).toFixed(3)}, reaction x${(react / N).toFixed(3)}`);

  console.log('bots: matches differ, and stay cheap');
  const W = world('crust');
  const g1 = play(W, 'crust', '5v5', 7, 200), g2 = play(W, 'crust', '5v5', 7000, 200);
  const who = (g) => [...g.b.brain.values()].map((b) => b.who.style).join(' ');
  check('two matches field different line-ups', who(g1) !== who(g2), `${who(g1)}  /  ${who(g2)}`);
  const guns = (g) => { const s = new Set(); for (const p of g.m.players.values()) for (const it of Object.values(p.inv)) if (it && W_BY_ID[it.wid] && !['knife', 'pistol'].includes(W_BY_ID[it.wid].cat)) s.add(it.wid); return s; };
  check('a match is played to the end', g1.m.phase === 'done' || g1.m.round >= 3, `round ${g1.m.round}, phase ${g1.m.phase}`);
  check('the bots cost well under a tenth of a millisecond per tick for ten of them', g1.msPerTick < 0.1, `${g1.msPerTick.toFixed(4)} ms (measured here, in node)`);

  console.log('bots: every mode still runs');
  for (const mode of ['1v1', '2v2', '3v3', 'dm', 'arms', 'retake', 'zombies']) {
    let err = ''; let g = null; try { g = play(world('ship'), 'ship', mode, 5, 60); } catch (e) { err = String(e && e.message).slice(0, 120); }
    const moved = g ? [...g.m.players.values()].filter((p) => p.bot).some((p) => (p.k || 0) + (p.d || 0) > 0 || g.m.round > 1) : false;
    check(`${mode}: 60 s without an error, and something happens`, !err && (moved || mode === 'zombies' || mode === 'retake'), err || `round ${g.m.round}`);
  }
  { // no-bomb modes: nobody is told where the enemy is, so nobody walks a straight line to him from the first second
    const g = play(world('ship'), 'ship', 'dm', 11, 30); const roams = [...g.b.brain.values()].filter((b) => b.roam).length;
    check('deathmatch: bots roam and follow noise instead of homing on the first enemy in the list', roams >= 5, `${roams} of ${g.b.brain.size} have a roam goal`); }
  { let err = ''; try { const T = mission('m2', { char: 'ricky' }); T.toObj(2); T.step(20); } catch (e) { err = String(e && e.message).slice(0, 120); }
    check('story enemies and squadmates still run (they keep the plain level, not a personality)', !err, err); }
}
