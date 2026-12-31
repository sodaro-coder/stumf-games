// Bots (run on the host). They buy like players do, split between bomb sites, take routes on the nav grid, hold
// angles, react to what they see and hear, plant, defuse, pick up the bomb and trade. Difficulty (picked by the
// host) sets reaction time, aim error, turn speed, headshot chance and spray control.
import { W_BY_ID, BOT_LEVELS, PHYS, BOMB, botLevelAt, forTeam } from './data.js';
import { calOf, holdover } from './ballistics.js';
import { moveStep, traceShot, eyeHeight, spreadOf, recoilAt, speedOf, aimDir } from './sim.js';
const BOT_REC = { up: 0, side: 0 }, BOT_DIR = { x: 0, y: 0, z: 0 };

const NAMES = ['Gassy Gary', 'Moist Mike', 'Butt Crack Barry', 'Stinky Pete', 'Diarrhea Dan', 'Skidmark Steve', 'Big Lenny', 'Booger', 'Lil Nugget', 'Sweaty Steve', 'Toilet Tom', 'Wet Willy', 'Bubba', 'Ur Mom', 'Dwayne', 'Pickle', 'Noodle', 'Chungus'];
export const botNames = (seed = 0) => NAMES.slice(seed % NAMES.length).concat(NAMES.slice(0, seed % NAMES.length));

const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ---- who each bot is ------------------------------------------------------------------------------------------------
// Every bot is somebody: a way of playing, drawn afresh for each match from the match's own seed, so no two matches field
// the same ten players. The difficulty the host picked still sets how good they are on average; a personality moves a
// bot a little around that (one reacts quicker but sprays wild, another is slow and exact) and decides what it likes to
// do: push or wait, take the long way round, throw things, save money, carry the big rifle. Bots only run on the host
// and only ever act through the same calls a player's client makes, so none of this can put two players out of step.
const mulberry = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const strHash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
//           aggro: takes space early   patience: holds a spot   flank: takes the long way   util: throws things   aim/react: around 1
export const STYLES = [
  { id: 'entry',   aggro: 0.9,  patience: 0.15, flank: 0.2, util: 0.5,  aim: 1.0,  react: 0.9,  gun: 'rifle' },   // first through the door
  { id: 'anchor',  aggro: 0.15, patience: 0.9,  flank: 0.1, util: 0.6,  aim: 0.95, react: 1.0,  gun: 'rifle' },   // stays on the site, careful shots
  { id: 'lurker',  aggro: 0.45, patience: 0.7,  flank: 0.9, util: 0.3,  aim: 1.0,  react: 0.95, gun: 'rifle' },   // alone, the long way, late
  { id: 'sniper',  aggro: 0.25, patience: 0.8,  flank: 0.2, util: 0.3,  aim: 0.85, react: 0.9,  gun: 'sniper' },  // wants the big rifle and a long lane
  { id: 'support', aggro: 0.5,  patience: 0.5,  flank: 0.3, util: 0.95, aim: 1.1,  react: 1.05, gun: 'rifle' },   // smokes and flashes for the others
  { id: 'rusher',  aggro: 1.0,  patience: 0.05, flank: 0.4, util: 0.2,  aim: 1.2,  react: 0.95, gun: 'smg' },     // fast, close, loud
  { id: 'saver',   aggro: 0.35, patience: 0.6,  flank: 0.3, util: 0.4,  aim: 1.0,  react: 1.1,  gun: 'cheap' },   // counts every coin
];
export function makePersona(seed, id) {
  const r = mulberry((seed ^ strHash(String(id))) >>> 0), S = STYLES[Math.floor(r() * STYLES.length)], j = (v, k = 0.22) => clamp01(v + (r() - 0.5) * 2 * k);
  return { style: S.id, gun: S.gun, aggro: j(S.aggro), patience: j(S.patience), flank: j(S.flank), util: j(S.util),
    aimK: S.aim * (0.85 + r() * 0.3), reactK: S.react * (0.85 + r() * 0.3), turnK: 0.8 + r() * 0.45, headK: 0.5 + r() * 1.1, burstK: 0.7 + r() * 0.7,
    jiggle: 0.25 + r() * 0.65,       // seconds between changes of direction when peeking
    crouchy: r(),                    // how readily he crouches into a spray
    nervy: 0.35 + r() * 0.65,        // how sharply he turns to a sound or a hit
    sloppy: r() * 0.14,              // how often he is simply caught looking the wrong way
    scan: 0.5 + r() * 1.1, phase: r() * 6.283,   // how he looks about while holding or waiting
    form: 0, rnd: r };
}

export class Bots {
  constructor(match) {
    this.m = match; this.brain = new Map(); this.plan = null; this.thinkT = 0;
    // a new seed for every match (botSeed fixes it, for tests and for replaying a match)
    this.seed = (match.botSeed != null ? match.botSeed : Math.floor(Math.random() * 4294967296)) >>> 0; this.rnd = mulberry(this.seed ^ 0x9e3779b9);
    // hit from somewhere: he turns to it as fast as his hands allow (it used to be an instant half-turn)
    match.onDamaged = (v, by) => { if (!v.bot) return; const b = this.B(v); b.hitBy = { id: by.id, x: by.x, z: by.z, t: 2 }; if (!b.target) b.alert = { yaw: Math.atan2(-(by.x - v.x), -(by.z - v.z)), t: 1.4, k: 1.6 }; };
  }
  B(p) { let b = this.brain.get(p.id); if (!b) this.brain.set(p.id, (b = { path: null, pi: 0, goal: null, target: null, react: 0, seen: 0, spray: 0, cd: 0, stuck: 0, lx: 0, lz: 0, hold: null, bought: -1, wait: 0, aiming: false, blind: 0, burst: 0, strafe: 1, strafeT: 0, heard: null, lastPath: 0,
    who: makePersona(this.seed, p.id), tk: this.rnd() * 0.1, aimYaw: 0, aimPitch: 0, glance: 0, glanceT: 2 + this.rnd() * 4, k0: p.k || 0, d0: p.d || 0 })); return b; }
  base(p) { const L = BOT_LEVELS[(p && this.m.teamLevel && this.m.teamLevel[p.team]) || this.m.botLevel] || BOT_LEVELS.normal;   // teamLevel: a level per side (the difficulty check pits levels against each other)
    return L.adaptive ? (this._al || (this._al = botLevelAt(this.m.skill == null ? 0.4 : this.m.skill))) : L; }
  // the level for one bot: the host's difficulty, moved a little by who he is and by how his match is going (a couple of
  // kills and he plays looser and quicker; dying over and over makes him hesitant). Story actors and zombies keep the plain level.
  lvl(p) {
    const L = this.base(p); if (!p || !p.id || p.zombie || p.scripted || p.npc || this.m.botGoal) return L;
    const b = this.B(p); if (b.L && b.Lfor === L) return b.L;
    const w = b.who, f = 1 - 0.1 * w.form;
    b.Lfor = L; b.L = { ...L, react: L.react * w.reactK * f, aimErr: L.aimErr * w.aimK * f, turn: L.turn * w.turnK, head: Math.min(0.6, L.head * w.headK), spray: clamp01(L.spray * (0.85 + 0.3 * (1 - w.aggro))),
      burst: Math.max(2, Math.round(L.burst * w.burstK)), push: clamp01((L.push ?? 0.35) + (w.aggro - 0.5) * 0.5) };
    return b.L;
  }

  // ---- buying ----
  // The team decides together what kind of round this is (a full buy, a forced one, or saving), from what the bots on that
  // side can afford and how the half is going; then each bot shops to his own taste inside that. Before, every bot bought
  // alone from one table: the T side was always AKs, and the same bot always held the sniper rifle.
  teamBuy(team) {
    const m = this.m, key = team + m.round; if (this._tb && this._tb[key]) return this._tb[key];
    const mates = [...m.players.values()].filter((q) => q.bot && q.team === team), n = Math.max(1, mates.length), avg = mates.reduce((a, q) => a + q.money, 0) / n, r = this.rnd;
    const pistol = m.round === 1 || m.round === m.M.half + 1, lastOfHalf = m.round === m.M.half || m.round >= (m.M.max || 99);
    const full = team === 'T' ? 3700 : 4100, long = (m.M.winTo || 4) >= 8;
    // Saving a whole round only pays in a long match. In the short formats (first to 4) a thrown round is a quarter of the
    // match, so there the poor rounds are forced: cheap guns and armour. (Measured: with real saving rounds in a first-to-4
    // the T side won about 3 rounds in 4 against the old bots' 1 in 2.)
    let kind = pistol ? 'pistol' : avg >= full ? 'full' : !long || lastOfHalf ? 'force' : avg >= 2400 ? (r() < 0.55 ? 'force' : 'eco') : (r() < 0.2 ? 'force' : 'eco');
    return ((this._tb || (this._tb = {}))[key] = kind);
  }
  buy(p) {
    const m = this.m, b = this.B(p); if (b.bought === m.round) return; b.bought = m.round;
    if (p.zombie || ['arms', 'retake', 'kz'].includes(m.kind)) return;
    const T = p.team === 'T', who = b.who, r = who.rnd, money = () => p.money, try_ = (it) => m.buy(p, it) === '', kind = this.teamBuy(p.team);
    const one = (list) => { for (const it of list) if (W_BY_ID[it] && money() >= W_BY_ID[it].price && try_(it)) return true; return false; };
    const nades = (budgetLeft, chance) => { for (const n of ['flash', 'smoke', 'he', T ? 'molotov' : 'incendiary'].sort(() => r() - 0.5)) if (money() >= budgetLeft && r() < chance) try_(n); };
    if (kind === 'pistol') {
      if (who.style === 'saver' ? r() < 0.3 : r() < 0.55) { if (money() >= 650) try_('vest'); }
      else one(who.aggro > 0.6 ? ['tec9', 'fiveseven', 'p250', 'dualies'] : ['p250', 'cz75', 'dualies']);
      if (money() >= 200 && r() < who.util) try_(r() < 0.5 ? 'flash' : 'smoke');
      if (!T && money() >= 400 && r() < 0.25) try_('defuser');
      return;
    }
    const weak = !p.inv[1] || ['mac10', 'mp9', 'ump', 'mp7', 'mp5', 'bizon', 'nova', 'sawedoff', 'mag7'].includes(p.inv[1].wid);
    if (kind === 'eco') {   // saving: maybe a better pistol, maybe one grenade, nothing else (savers buy nothing at all)
      if (who.style !== 'saver' && !p.inv[1] && r() < 0.35) one(r() < 0.4 ? ['deagle', 'p250'] : T ? ['tec9', 'p250', 'cz75', 'dualies'] : ['fiveseven', 'p250', 'cz75', 'r8', 'dualies']);
      if (who.style !== 'saver' && money() >= 1500 && r() < who.util * 0.4) try_('flash');
      return;
    }
    // a forced round is shopped like a full one (the best gun he can pay for, then armour) with fewer grenades: holding
    // money back for a rifle-and-vest pair left the defenders under-gunned (measured)
    const force = kind === 'force';
    if (weak) { const g = this.pickGun(p, who, money(), force); if (g) try_(g); }
    if (p.inv[1] && money() >= 1000) try_('vesthelm'); else if (money() >= 650) try_('vest');
    if (!T && money() >= 400 && r() < 0.45 + who.patience * 0.35) try_('defuser');
    nades(who.style === 'saver' || force ? 1500 : 500, (0.25 + who.util * 0.6) * (force ? 0.5 : 1));
    if (!p.inv[1] && money() >= 700 && r() < 0.4) try_('deagle');
  }
  // The gun for one bot on a gun round. He picks a kind of gun by his style (and how rich the round is), then the best of
  // that kind he can pay for. Before, every bot bought from one short list: no shotgun, machine gun, MP7, MP5 or Bizon was
  // ever bought (measured, tools/econ). On a forced round a cheap rifle with no vest still beats an SMG with one in these
  // short halves (measured: tools/econ/sim.mjs with RANDOM_BUY), so the rifle is not held back for armour; the other kinds
  // keep 650 back for a vest when the money allows. With no gun in reach the bold ones still take the cheapest, the careful
  // ones a better pistol and the vest.
  pickGun(p, who, money, force) {
    const T = p.team === 'T', r = who.rnd, m = this.m, ok = (id) => !!W_BY_ID[id] && forTeam(id, p.team);
    const sniperMates = [...m.players.values()].filter((q) => q !== p && q.team === p.team && q.inv[1] && W_BY_ID[q.inv[1].wid] && W_BY_ID[q.inv[1].wid].cat === 'sniper').length;
    const L = { rifle: T ? (r() < 0.75 ? ['ak47', 'sg553', 'galil'] : ['sg553', 'ak47', 'galil']) : (r() < 0.45 ? ['m4a4', 'm4a1s', 'aug', 'famas'] : r() < 0.8 ? ['m4a1s', 'm4a4', 'famas'] : ['aug', 'm4a4', 'famas']),
      cheap: [T ? 'galil' : 'famas'], smg: ['p90', 'mp7', 'mp5', 'ump', 'bizon', T ? 'mac10' : 'mp9'].sort(() => r() - 0.5), shotgun: (T ? ['xm1014', 'nova', 'sawedoff'] : ['xm1014', 'mag7', 'nova']).sort(() => r() - 0.5),
      mg: r() < 0.5 ? ['m249', 'negev'] : ['negev'], awp: sniperMates ? [] : ['awp'], scout: sniperMates ? [] : ['ssg08'], auto: sniperMates ? [] : [T ? 'g3sg1' : 'scar20'] };
    // how likely each kind is, by the gun he likes (who.gun) and the round: [kind, weight]
    const W = force ? { rifle: [['cheap', 7], ['smg', 2], ['shotgun', 0.8], ['scout', 0.4], ['mg', 0.4]], sniper: [['scout', 5], ['cheap', 3], ['smg', 2]], smg: [['smg', 5], ['shotgun', 2.5], ['cheap', 2.5]], cheap: [['cheap', 5], ['smg', 3], ['shotgun', 1.5]] }[who.gun]
      : { rifle: [['rifle', 16], ['smg', 1], ['shotgun', 0.5], ['mg', who.style === 'support' || who.style === 'anchor' ? 1 : 0.3], ['scout', 0.4], ['auto', 0.25]], sniper: [['awp', 8], ['auto', 1], ['scout', 2], ['rifle', 3]],
        smg: [['smg', 5], ['rifle', 3.5], ['shotgun', 1.5]], cheap: [['cheap', 5], ['rifle', 3], ['smg', 1], ['mg', 1]] }[who.gun];
    const keep = money >= 1650 ? 650 : 0, fit = (list, k) => list.filter((id) => ok(id) && W_BY_ID[id].price + k <= money);
    let tot = W.reduce((a, x) => a + x[1], 0), x = r() * tot, kindOf = W[W.length - 1][0];
    for (const [k, w] of W) { if (x < w) { kindOf = k; break; } x -= w; }
    // the chosen kind first, then the rest of his list, then the cheapest guns at all; armour kept back while it can be
    // a forced rifle: his full rifle if it still leaves a vest, else the cheap one with none. The AWP is bought without a vest
    // too (at 5,400 with one it was out of reach in a 3-round half: 0.1% of buys, measured)
    if (force) L.cheap = [...fit(L.rifle, keep), ...L.cheap];
    for (const k of [kindOf, ...W.map((w) => w[0]).filter((k) => k !== kindOf), 'cheap', 'smg']) { const c = fit(L[k] || [], k === 'cheap' || k === 'rifle' || k === 'awp' ? 0 : keep); if (c.length) return c[0]; }   // rifles in his order of taste, the rest as the list was shuffled
    if (r() < who.aggro) { const c = fit([...L.smg, ...L.shotgun, ...L.cheap], 0).sort((a, b) => W_BY_ID[a].price - W_BY_ID[b].price); if (c.length) return c[0]; }
    const pist = fit(T ? ['tec9', 'p250'] : ['fiveseven', 'p250'], 650); return pist.length && !(p.inv[2] && pist.includes(p.inv[2].wid)) ? pist[0] : null;
  }

  // ---- plan for the round (shared by the team) ----
  nearSite(x, z) { for (const [n, r] of Object.entries(this.m.W.B.sites)) if (x > r[0] - 10 && x < r[2] + 10 && z > r[1] - 10 && z < r[3] + 10) return n; return ''; }
  newRound() {
    const m = this.m, W = m.W, r = this.rnd;
    const sites = Object.keys(W.B.sites).filter((s) => !m.M.bombSite || s === m.M.bombSite);
    this.intel = null; this._al = null; this._tb = null;
    // how each bot's match is going so far (it shapes his level a little, see lvl())
    for (const p of m.players.values()) if (p.bot) { const b = this.B(p); const dk = (p.k || 0) - b.k0, dd = (p.d || 0) - b.d0; b.k0 = p.k || 0; b.d0 = p.d || 0; b.who.form = Math.max(-1, Math.min(1, b.who.form * 0.6 + dk * 0.3 - dd * 0.35)); b.L = null; }
    const LT = this.base({ team: 'T' }), push = LT.push ?? 0.35;
    // the T side's idea for the round: everyone in at once, a split through two ways in, a slow default that waits for a
    // pick, or the plain walk-in. Better bots rush more often.
    const roll = r(), strat = roll < push * 0.6 ? 'rush' : roll < push * 0.6 + 0.25 ? 'split' : roll < push * 0.6 + 0.5 ? 'slow' : 'exec';
    this.plan = { site: sites[Math.floor(r() * sites.length)] || 'A', strat, rush: strat === 'rush', ctSplit: {}, via: {} };
    const ts = [...m.players.values()].filter((q) => q.bot && q.team === 'T');
    // lurkers: the ones whose nature it is, on some rounds (it was one random bot every round)
    if (ts.length >= 3 && sites.length > 1 && strat !== 'rush') { const c = ts.filter((q) => this.B(q).who.flank > 0.55).sort(() => r() - 0.5)[0] || (r() < 0.4 ? ts[Math.floor(r() * ts.length)] : null); if (c) this.plan.lurk = { id: c.id, site: sites.find((s2) => s2 !== this.plan.site) }; }
    // the CT side: how many go to each site changes round to round (3-2, 2-3, 4-1...), and who goes where is shuffled;
    // anchors keep to "their" site more often than not
    const cts = [...m.players.values()].filter((q) => q.bot && q.team === 'CT').sort(() => r() - 0.5);
    if (sites.length > 1) {
      const nA = Math.max(cts.length > 1 ? 1 : 0, Math.min(cts.length - (cts.length > 1 ? 1 : 0), Math.round(cts.length * (0.3 + r() * 0.4))));
      cts.forEach((p, k) => { const b = this.B(p), home = b.home && sites.includes(b.home) && r() < 0.15 + b.who.patience * 0.4 ? b.home : null; this.plan.ctSplit[p.id] = home || sites[k < nA ? 0 : 1 % sites.length]; b.home = b.home || this.plan.ctSplit[p.id]; });
    } else for (const p of cts) this.plan.ctSplit[p.id] = sites[0] || 'A';
    for (const [id, b] of this.brain) {
      const q = m.players.get(id); if (!q) continue; const Lq = this.lvl(q), w = b.who;
      b.path = null; b.goal = null; b.target = null; b.hold = null; b.via = null; b.viaFor = null; b.alert = null; b.heard = null; b.roam = null; b.fwd = null; b.look = null; b.aimYaw = b.aimPitch = 0; b.deadNoted = false;
      // how long he hangs back before moving out: the plan sets the scale, his patience and the level the rest
      // (weaker sides also move out more raggedly, one after another, where good ones go together: 1.9x the spread for
      // Beginner down to 0.6x for the top level. Measured: without it attackers at the low levels won about 3 rounds in 4.)
      b.wait = r() * (strat === 'rush' ? 1 : strat === 'slow' ? 14 : 8) * (1.35 - (Lq.push ?? 0.35)) * (0.5 + w.patience) * (0.4 + 1.8 * (1 - push) * (1 - push));
      b.hesitate = r() < w.sloppy;   // this round he is caught looking the wrong way once
    }
  }

  tick(dt) {
    if (this.pend && this.pend.length) for (let i = this.pend.length - 1; i >= 0; i--) { const q = this.pend[i]; q.t -= dt; if (q.t > 0) continue; this.pend.splice(i, 1); const p = q.p;
      if (p.alive && p.nades.includes(q.type)) this.m.throwNade(p, q.type, { x: p.x + q.dx * 0.4, y: p.y + 1.5, z: p.z + q.dz * 0.4 }, { x: q.dx * q.h, y: q.h, z: q.dz * q.h });
      p.holdNade = null; if (p.cur === 4) p.cur = p.curPrev && p.inv[p.curPrev] ? p.curPrev : p.inv[1] ? 1 : p.inv[2] ? 2 : 3; }
    const m = this.m; if (m.phase === 'warmup' || m.phase === 'done') return;
    if (m.paused) { for (const p of m.players.values()) if (p.bot) { p.vx = p.vz = 0; p.plant = p.defusing = false; } return; }   // story scenes: everyone stands still
    if (m.phase === 'freeze' && this.plannedRound !== m.round) { this.plannedRound = m.round; this.newRound(); }
    // footsteps: anyone running (bot or player) is heard by the other side's bots close by, as a player hears them. Walking
    // and crouching are silent, as in the game's own sound rules.
    if ((this.stepT = (this.stepT || 0) - dt) <= 0) { this.stepT = 0.3; if (m.phase === 'live' || m.phase === 'planted') for (const q of m.players.values()) if (q.alive && !q.zombie && (q.onGround !== false) && !(q.crouch > 0.5) && Math.hypot(q.vx || 0, q.vz || 0) > 3.4) this.heard(q.x, q.z, q, 13); }
    for (const p of m.players.values()) if (p.bot) { const b = this.B(p); b.tk -= dt; const think = b.tk <= 0; if (think) b.tk += 0.1; this.step(p, dt, think); }   // ten looks a second each, not all on the same tick
  }

  visible(p, q) {
    const W = this.m.W, a = { x: p.x, y: p.y + eyeHeight(p), z: p.z }, t = { x: q.x, y: q.y + 1.3 - q.crouch * 0.4, z: q.z };
    if (!W.los(a, t)) return false;
    for (const e of this.m.effects) if (e.type === 'smoke') {  // segment-sphere: smokes block sight
      const dx = t.x - a.x, dz = t.z - a.z, L2 = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.z - a.z) * dz) / (L2 || 1)));
      if (Math.hypot(a.x + dx * u - e.x, a.z + dz * u - e.z) < e.r * 0.9) return false;
    }
    return true;
  }

  step(p, dt, think) {
    const m = this.m, W = m.W, b = this.B(p), L = this.lvl(p);
    if (!p.alive) {
      // a defender going down is news for the rest of his side: they know which site is being hit (the call a player would make)
      if (!b.deadNoted) { b.deadNoted = true; if (p.team === 'CT' && m.M.bomb && (m.phase === 'live')) { const site = W.siteAt(p.x, p.z) || this.nearSite(p.x, p.z); if (site) this.intel = { site, t: performance.now() / 1000, x: p.x, z: p.z }; } }
      p.plant = false; p.defusing = false; return;
    }
    if (p.scripted || p.walkTo) return;   // story bosses and actors move themselves
    if (m.phase === 'freeze') { this.buy(p); p.vx = p.vz = 0; return; }
    if (m.phase === 'end' || m.phase === 'over') { this.walkTo(p, b, null, dt); return; }
    b.blind = Math.max(0, b.blind - dt); b.cd -= dt;
    // the best gun that can still shoot: an empty rifle with nothing in reserve gives way to the pistol, then the knife
    // (a bot used to stand there reloading an empty gun for the rest of the round)
    const canShoot = (s) => { const i = p.inv[s]; return !!i && ((i.ammo | 0) > 0 || (i.reserve | 0) > 0); };
    const wSlot = canShoot(1) ? 1 : canShoot(2) ? 2 : 3; if (p.cur !== wSlot && !p.holdNade && !(p.cur === 5 && p.plant && !b.target)) p.cur = wSlot;
    const it = p.inv[p.cur], w = W_BY_ID[(it || {}).wid] || W_BY_ID.knife;
    // ---- perception ----
    if (think) {
      let best = null, bd = 1e9;
      if (b.blind <= 0 && !p.passive) for (const q of m.players.values()) {   // passive: an escorted NPC never picks fights
        if (!q.alive || q.team === p.team) continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        const off = Math.abs(angDiff(p.yaw, Math.atan2(-dx, -dz)));
        const fov = off < 1.15 || d < 4 || (b.heard && Math.hypot(b.heard.x - q.x, b.heard.z - q.z) < 6) || (b.hitBy && b.hitBy.id === q.id);
        if (fov && d < (m.sightRange || 90) && d < bd && this.visible(p, q) && !q.spectator && !q.npc && !q.hid) { best = q; bd = d; b.bestOff = off; }   // (hid: down the arena's hidden hole, story_sim.js holeTick)
      }
      if (best && p.team === 'CT' && m.M.bomb) { const site = W.siteAt(best.x, best.z) || this.nearSite(best.x, best.z); if (site) this.intel = { site, t: performance.now() / 1000, x: best.x, z: best.z }; }
      if (best && (!b.target || b.target !== best.id)) {   // reacting takes longer for someone at the edge of your view
        b.target = best.id; b.react = L.react * (0.7 + Math.random() * 0.6) + (b.seen > 0 ? 0 : 0.1) + Math.max(0, (b.bestOff || 0) - 0.4) * 0.35; b.spray = 0; b.settle = 0;
        b.hesitate0 = b.hesitate; if (b.hesitate) { b.hesitate = false; b.react += 0.25 + L.react * 0.8; }   // caught out: a beat too late
        const pre = !b.hesitate0 && b.holding > 0 && (b.bestOff || 0) < 0.5;   // standing still with the crosshair already on that gap: the holder's edge (a little quicker, and the aim is already settled)
        if (pre) { b.react *= 0.85; b.settle = 0.6; }
        // where he means to hit is chosen once per fight and kept for a while (it was re-rolled every tick, which made
        // the barrel jitter between head and chest), and the first flick lands a little off, more so for a big turn
        b.aimHead = Math.random() < L.head; b.aimT = 0.8 + Math.random() * 1.4;
        const miss = Math.min(0.12, L.aimErr * (0.8 + (b.bestOff || 0) * 1.2)) * (pre ? 0.4 : 1); b.aimYaw = (Math.random() - 0.5) * 2 * miss; b.aimPitch = (Math.random() - 0.5) * 1.2 * miss;
        b.alert = null;
      }
      if (!best && b.target) { const q = m.players.get(b.target); b.lastSeen = q ? { x: q.x, z: q.z, t: 3 } : null; b.target = null; }
      if (best) b.seen = 0.5; else b.seen -= 0.1;
    }
    if (b.hitBy && (b.hitBy.t -= dt) <= 0) b.hitBy = null;
    if (b.heard && (b.heard.t = (b.heard.t ?? 5) - dt) <= 0) b.heard = null;   // a sound is forgotten after a few seconds (it used to widen his awareness for the rest of the match)
    if (b.alert && (b.alert.t -= dt) <= 0) b.alert = null;
    if (b.holding > 0) b.holding -= dt;
    const tgt = b.target ? m.players.get(b.target) : null;
    // ---- combat ----
    if (tgt && tgt.alive) {
      const eye = { x: p.x, y: p.y + eyeHeight(p), z: p.z };
      // Hands off the bomb while someone is shooting at him (he used to finish a plant mid-fight). One exception, the one
      // players make: on the bomb with the clock nearly out there is no time to win the fight first, so he stays on the
      // defuse and takes the shots. How early he commits depends on the bot.
      p.plant = false;
      const bm = m.bomb, onBomb = p.team === 'CT' && bm && bm.state === 'planted' && Math.hypot(p.x - bm.x, p.z - bm.z) < 1.2;
      if (onBomb) { const need = (p.defuser ? BOMB.defuseKit : BOMB.defuse) - (bm.defuser === p.id ? (bm.dprog || 0) : 0); if (bm.timer < need + 2.5 + (1 - b.who.aggro) * 5) { p.defusing = true; p.vx = p.vz = 0; return; } }
      p.defusing = false;
      if ((b.aimT = (b.aimT || 0) - dt) <= 0) { b.aimT = 0.8 + Math.random() * 1.4; b.aimHead = Math.random() < L.head; }
      const who = b.who, lag = Math.min(0.2, 0.04 + L.react * 0.18);   // he aims at where the target was a moment ago: a moving target is tracked a little behind
      const tx = tgt.x - (tgt.vx || 0) * lag, tz = tgt.z - (tgt.vz || 0) * lag;
      const aimY = tgt.y + (b.aimHead ? 1.68 : 1.25) * (1 - tgt.crouch * 0.28);
      const dx = tx - eye.x, dz = tz - eye.z, dy = aimY - eye.y, d = Math.hypot(dx, dz);
      // the error of the hand: what the first flick left, shrinking as he corrects, with a small wander on top
      // (the wander is a slow drift toward a new small offset a few times a second, not a new random number every tick: a
      // hand does not shake at sixty times a second)
      const fade = Math.exp(-dt / (0.16 + L.react * 0.45)); b.aimYaw *= fade; b.aimPitch *= fade;
      if ((b.wT = (b.wT || 0) - dt) <= 0) { b.wT = 0.22 + Math.random() * 0.3; b.wY1 = (Math.random() - 0.5) * L.aimErr * 1.1; b.wP1 = (Math.random() - 0.5) * L.aimErr * 0.6; }
      const ease = Math.min(1, dt * 5); b.wY = (b.wY || 0) + ((b.wY1 || 0) - (b.wY || 0)) * ease; b.wP = (b.wP || 0) + ((b.wP1 || 0) - (b.wP || 0)) * ease;
      const wantYaw = Math.atan2(-dx, -dz) + b.aimYaw + b.wY, hw = W_BY_ID[(p.inv[p.cur] || {}).wid], wantPitch = Math.atan2(dy - holdover(hw && calOf(hw.id), d), d) + b.aimPitch + b.wP;   // hold over (or under) for the round's arc at this distance, like a trained shooter
      // the turn itself: fast while far off, easing in as the crosshair arrives (it was one constant speed, then a dead stop)
      const ey = angDiff(p.yaw, wantYaw), ep = wantPitch - p.pitch, rate = (a) => Math.min(L.turn, Math.abs(a) * (8 + L.turn * 2) + 0.25) * dt;
      p.yaw += Math.max(-rate(ey), Math.min(rate(ey), ey));
      p.pitch += Math.max(-rate(ep), Math.min(rate(ep), ep));
      b.react -= dt; b.settle = (b.settle || 0) + dt;
      // strafe peek / stop to shoot: each bot has his own rhythm
      b.strafeT -= dt; if (b.strafeT <= 0) { b.strafeT = who.jiggle * (0.6 + Math.random() * 0.9); b.strafe = Math.random() < 0.12 ? b.strafe : -b.strafe; }
      const precise = w.cat === 'rifle' || w.cat === 'sniper' || w.cat === 'pistol';
      const stopToShoot = precise && L.spray > 0.6 && b.react <= 0;
      const inp = { f: w.cat === 'knife' ? 1 : 0, s: stopToShoot ? 0 : b.strafe * (w.cat === 'knife' ? 0.3 : 0.6), jump: false, crouch: L.spray > 0.55 + (1 - b.who.crouchy) * 0.4 && b.spray > 3 + (1 - b.who.crouchy) * 3 && w.cat !== 'sniper', walk: false };
      if (w.cat === 'knife' && d > 1.4) { this.walkTo(p, b, [tgt.x, tgt.z], dt, true); }
      else if (d > 22 && w.cat !== 'sniper' && !stopToShoot) { b.aiming = true; this.objectives(p, b, dt); b.aiming = false; }  // far away: keep pushing while shooting
      else moveStep(W, p, inp, dt, w.speed * 0.0254);
      const onTarget = Math.abs(ey) < 0.06 + 0.4 / Math.max(d, 1);
      if (b.react <= 0 && onTarget && b.cd <= 0 && it) {
        if (w.cat === 'knife') { if (d < 1.6) { m.shot(p, 'knife', [{ id: tgt.id, group: 'chest', pen: 1 }], eye); b.cd = m.mission && m.mission.melee ? 0.95 : 0.5; } }
        else if (p.nades.includes('he') && d > 8 && d < 26 && b.heRound !== m.round && Math.random() < 0.02) { b.heRound = m.round; this.throwAt(p, 'he', tgt.x, tgt.z); b.cd = 0.8; }
        else if (it.ammo > 0) {
          this.fire(p, b, w, it, eye, L);
        } else if (!b.reloading) { b.reloading = w.reload; }
      }
    } else {
      b.spray = 0;
      // ---- objectives ----
      this.objectives(p, b, dt);
      if (think && it && it.ammo < (W_BY_ID[it.wid] || {}).mag * 0.4 && !b.reloading && it.reserve > 0) b.reloading = (W_BY_ID[it.wid] || {}).reload || 2;
    }
    p.reloading = b.reloading > 0;
    if (b.reloading) { b.reloading -= dt; if (b.reloading <= 0) { b.reloading = 0; const ww = W_BY_ID[(p.inv[p.cur] || {}).wid]; const i2 = p.inv[p.cur]; if (ww && i2) { const take = Math.min(ww.mag - i2.ammo, i2.reserve); i2.ammo += take; i2.reserve -= take; } } }
  }

  fire(p, b, w, it, eye, L) {
    const m = this.m;
    if (b.reloading) return;
    if (!w.auto && b.spray > 0 && b.cd > -0.12) return;
    const burstLen = w.auto ? Math.round(L.burst * (0.6 + Math.random() * 0.8)) : 1;
    if (b.spray >= burstLen) { b.spray = 0; b.cd = 0.25 + Math.random() * 0.25; return; }
    it.ammo--; b.cd = 60 / w.rpm; b.spray++;
    const scoped = !!w.zoom;
    const rc = recoilAt(w, b.spray - 1, BOT_REC), comp = L.spray;
    const settle = 1 + 1.6 * Math.exp(-(b.settle || 0) / 0.45), moving = Math.min(1, speedOf(p) / 2.5);
    const sp = spreadOf(w, p, scoped, b.spray) + L.aimErr * (0.3 + Math.random() * 0.75) * settle * (1 + moving * 0.8);   // (the rest of the miss is in where the hand points: see the combat step)
    const players = [...m.players.values()];
    const hitsAll = [];
    for (let k = 0; k < (w.pellets || 1); k++) {
      const yaw = p.yaw + rc.side * (1 - comp) + (Math.random() - 0.5) * (sp + (w.spread || 0)), pitch = p.pitch + rc.up * (1 - comp) + (Math.random() - 0.5) * (sp + (w.spread || 0));
      const d = aimDir(yaw, pitch, BOT_DIR);
      const tr = traceShot(m.W, players, p.id, eye, d, w);
      for (const h of tr.hits) hitsAll.push({ id: h.id, group: h.group, dist: h.dist, pen: h.pen });   // the trace result is reused
      if (k === 0) this.heard(eye.x, eye.z, p);
      if (k === 0) m.send('fire', { id: p.id, wid: w.id, o: [eye.x, eye.y, eye.z], e: tr.end ? [tr.end.x, tr.end.y, tr.end.z] : null }), m.onLocal('fire', { id: p.id, wid: w.id, o: [eye.x, eye.y, eye.z], e: tr.end ? [tr.end.x, tr.end.y, tr.end.z] : null });
    }
    if (hitsAll.length) m.shot(p, w.id, hitsAll, eye);
  }

  objectives(p, b, dt) {
    const m = this.m, W = m.W, plan = this.plan || { site: 'A' };
    p.plant = false; p.defusing = false;
    const bomb = m.bomb;
    if (m.botGoal) {   // story mode: the mission says where this bot belongs (guard post, follow the squad, escort)
      const g = m.botGoal(p);
      if (g === 'hold') { moveStep(W, p, { f: 0, s: 0 }, dt, 6); return; }
      if (g) { this.walkTo(p, b, g, dt); return; }
      if (p.team === 'T' && p.guard) { moveStep(W, p, { f: 0, s: 0 }, dt, 6); return; }
    }
    if (b.lastSeen && b.lastSeen.t > 0) { b.lastSeen.t -= dt; if (b.lastSeen.t > 0 && !(m.M.bomb && p.team === 'T' && p.inv[5])) { this.walkTo(p, b, [b.lastSeen.x, b.lastSeen.z], dt); return; } }
    if (!m.M.bomb) {
      // Player-versus-player modes without a bomb: he goes to where he last heard shooting, or roams the map from area to
      // area, and only after a long quiet spell heads for the part of the map the nearest enemy is in. (Every bot used to
      // walk straight at the first enemy on the roster, wherever he was.) Zombies and story enemies still hunt directly.
      if (p.zombie || m.botGoal || !['dm', 'arms'].includes(m.kind) || !(W.B.zones || []).length) { const e = [...m.players.values()].find((q) => q.alive && q.team !== p.team); if (e) this.walkTo(p, b, [e.x, e.z], dt); return; }
      if (b.heard) { b.roam = [b.heard.x, b.heard.z]; b.quiet = 0; }
      b.quiet = (b.quiet || 0) + dt;
      if (!b.roam || Math.hypot(p.x - b.roam[0], p.z - b.roam[1]) < 2.5 || b.stuck > 2) {
        let z = W.B.zones[Math.floor(b.who.rnd() * W.B.zones.length)];
        if (b.quiet > 12) { let e = null, ed = 1e9; for (const q of m.players.values()) if (q.alive && q.team !== p.team) { const d2 = Math.hypot(q.x - p.x, q.z - p.z); if (d2 < ed) { ed = d2; e = q; } } const zn = e && W.zoneAt(e.x, e.z), zz = zn && W.B.zones.find((k) => k[0] === zn); if (zz) z = zz; b.quiet = 6; }
        b.roam = W.randomIn([z[1], z[2], z[3], z[4]]);
      }
      return this.walkTo(p, b, b.roam, dt);
    }
    if (p.team === 'T') {
      if (bomb && bomb.state === 'dropped') { const nearest = [...m.players.values()].filter((q) => q.alive && q.team === 'T').sort((a, c) => Math.hypot(a.x - bomb.x, a.z - bomb.z) - Math.hypot(c.x - bomb.x, c.z - bomb.z))[0]; if (nearest === p) return this.walkTo(p, b, [bomb.x, bomb.z], dt); }
      if (bomb && bomb.state === 'planted') {   // post-plant: hold near the bomb, watching where the CTs come from
        if (!b.hold || b.holdFor !== 'post') { b.hold = W.randomIn([bomb.x - 7, bomb.z - 7, bomb.x + 7, bomb.z + 7]); b.holdFor = 'post'; }
        if (Math.hypot(p.x - b.hold[0], p.z - b.hold[1]) < 1.2) {
          const cs = W.B.spawns.CT[0], toCT = Math.atan2(-(cs[0] - p.x), -(cs[1] - p.z)), toBomb = Math.atan2(-(bomb.x - p.x), -(bomb.z - p.z));
          const look = Math.sin(performance.now() / 1700 + p.x) > 0 ? toCT : toBomb;
          p.yaw += angDiff(p.yaw, look + Math.sin(performance.now() / 900 + p.z) * 0.5) * Math.min(1, dt * 3); moveStep(W, p, { f: 0, s: 0, crouch: false }, dt, 6); return;
        }
        return this.walkTo(p, b, b.hold, dt);
      }
      if ((b.wait -= dt) > (p.inv[5] && !plan.rush ? -4 : 0)) return this.idle(p, b, dt, W.B.sites[plan.site]);  // the bomb carrier lets the team go first; while waiting he looks about and shifts his feet (he used to stand frozen)
      const site = W.B.sites[plan.site];
      if (p.inv[5]) {
        if (W.siteAt(p.x, p.z) === plan.site && m.siteOk(p)) { p.vx *= 0.5; p.vz *= 0.5; p.cur = 5; p.plant = true; moveStep(W, p, { f: 0, s: 0 }, dt, 6); return; }
        if (!b.goal || b.goalFor !== 'plant') { b.goal = W.randomIn([site[0] + 2, site[1] + 2, site[2] - 2, site[3] - 2]); b.goalFor = 'plant'; }
        return this.walkTo(p, b, b.goal, dt);
      }
      const lurk = plan.lurk && plan.lurk.id === p.id && !p.inv[5] && !(bomb && bomb.state === 'planted');
      if (lurk && (!b.goal || b.goalFor !== 'lurk')) { const r = W.B.sites[plan.lurk.site]; b.goal = W.randomIn([r[0] - 6, r[1] - 6, r[2] + 6, r[3] + 6]); b.goalFor = 'lurk'; }
      if (lurk) { if (Math.hypot(p.x - b.goal[0], p.z - b.goal[1]) < 1.5) return this.idle(p, b, dt, W.B.sites[plan.site], true); return this.route(p, b, b.goal, dt, 'lurk' + m.round); }
      if (!b.goal || b.goalFor !== 'site') { b.goal = W.randomIn(site); b.goalFor = 'site'; }
      // on the site with no bomb to plant: take a spot, watch the way the defenders come, and move now and then
      if (W.siteAt(p.x, p.z) === plan.site && Math.hypot(p.x - b.goal[0], p.z - b.goal[1]) < 1.5) {
        if ((b.shift = (b.shift ?? (4 + b.who.patience * 10)) - dt) <= 0) { b.shift = 4 + b.who.patience * 10 * (0.5 + b.who.rnd()); b.goal = W.randomIn([site[0] - 3, site[1] - 3, site[2] + 3, site[3] + 3]); }
        return this.idle(p, b, dt, W.B.spawns.CT[0]);
      }
      const sc = [(site[0] + site[2]) / 2, (site[1] + site[3]) / 2], ds = Math.hypot(sc[0] - p.x, sc[1] - p.z);
      if (b.utilRound !== m.round && ds < 24 && ds > 9) { b.utilRound = m.round; for (const t of ['smoke', 'flash', 'molotov']) if (p.nades.includes(t) && Math.random() < 0.7) { this.throwAt(p, t, sc[0] + (Math.random() - 0.5) * 6, sc[1] + (Math.random() - 0.5) * 6); break; } }
      return this.route(p, b, b.goal, dt, 'site' + m.round);
    }
    // CT
    if (bomb && bomb.state === 'planted') {
      const d = Math.hypot(p.x - bomb.x, p.z - bomb.z);
      if (d < 1.2) { p.defusing = true; p.vx = p.vz = 0; return; }
      return this.walkTo(p, b, [bomb.x, bomb.z], dt);
    }
    let mySite = (plan.ctSplit || {})[p.id] || 'A';
    const intel = this.intel && performance.now() / 1000 - this.intel.t < 12 ? this.intel : null;
    // a push was spotted on the other site: most rotate, after a moment that depends on the bot; an anchor stays put
    if (intel && intel.site !== mySite && W.B.sites[intel.site] && !(b.who.style === 'anchor' && b.who.patience > 0.75) && performance.now() / 1000 - intel.t > b.who.patience * 1.2) mySite = intel.site;
    const site = W.B.sites[mySite];
    if (!b.hold || b.holdFor !== mySite) {
      b.hold = W.randomIn(site); b.holdFor = mySite; b.look = null;
      // an aggressive defender takes a spot forward of the site on some rounds, toward where the attackers come from
      if (b.who.aggro > 0.6 && b.who.rnd() < b.who.aggro * 0.35 && !intel) { const ts = W.B.spawns.T[0], sc = [(site[0] + site[2]) / 2, (site[1] + site[3]) / 2], k = 0.2 + b.who.rnd() * 0.25, f = W.randomIn([sc[0] + (ts[0] - sc[0]) * k - 4, sc[1] + (ts[1] - sc[1]) * k - 4, sc[0] + (ts[0] - sc[0]) * k + 4, sc[1] + (ts[1] - sc[1]) * k + 4]); if (f && W.path(p.x, p.z, f[0], f[1])) b.hold = f; }
    }
    if (Math.hypot(p.x - b.hold[0], p.z - b.hold[1]) < 1.2) {
      // hold the angle the attackers will really come through: the last stretch of the way from their spawn to this spot
      // (it used to be the straight line to their spawn, often a wall)
      if (!b.look) { const ts = W.B.spawns.T[Math.floor(b.who.rnd() * W.B.spawns.T.length)], path = W.path(ts[0], ts[1], b.hold[0], b.hold[1]); let q = ts; if (path && path.length > 1) { let acc = 0; for (let i = path.length - 1; i > 0; i--) { acc += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); q = path[i - 1]; if (acc > 9) break; } } b.look = q; }
      // only the restless ones change spot, rarely, and never once the site is known to be under attack: a defender caught
      // walking between spots loses the fight (measured: frequent moves cost the defending side about 1 round in 6)
      if (b.who.patience < 0.35 && !intel && !b.heard && (b.shift = (b.shift ?? (14 + b.who.rnd() * 12)) - dt) <= 0) { b.shift = 14 + b.who.rnd() * 12; b.hold = W.randomIn([site[0] - 2, site[1] - 2, site[2] + 2, site[3] + 2]); b.look = null; }
      return this.idle(p, b, dt, b.look);
    }
    this.walkTo(p, b, b.hold, dt);
  }

  // Standing somewhere without a target: eyes on the way trouble will come from, sweeping at his own pace, a glance over the
  // shoulder now and then, a step to the side every so often. watch = a point [x, z] or a site rectangle.
  idle(p, b, dt, watch, crouch) {
    const W = this.m.W, who = b.who, t = performance.now() / 1000; b.holding = 0.4;
    const wx = watch ? (watch.length === 4 ? (watch[0] + watch[2]) / 2 : watch[0]) : p.x, wz = watch ? (watch.length === 4 ? (watch[1] + watch[3]) / 2 : watch[1]) : p.z - 1;
    let want = Math.atan2(-(wx - p.x), -(wz - p.z)) + Math.sin(t * who.scan + who.phase) * 0.32 + Math.sin(t * who.scan * 0.37 + who.phase * 2) * 0.18;
    if ((b.glanceT -= dt) <= 0) { b.glanceT = 6 + Math.random() * 9 * (0.4 + who.patience); b.glance = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.9); b.glanceFor = 0.3 + Math.random() * 0.4; }
    if (b.glanceFor > 0) { b.glanceFor -= dt; want += b.glance; }
    if (b.alert) want = b.alert.yaw;
    const e = angDiff(p.yaw, want), rate = Math.min(this.lvl(p).turn * (b.alert ? who.nervy * b.alert.k : 0.45), Math.abs(e) * 5 + 0.1) * dt;
    p.yaw += Math.max(-rate, Math.min(rate, e)); p.pitch *= 0.92;
    // feet: mostly still, sometimes a short step left or right (nobody stands like a statue for ten seconds)
    if ((b.fidget = (b.fidget ?? 2) - dt) <= 0) { b.fidget = 1.5 + Math.random() * 5 * (0.3 + who.patience); b.step = Math.random() < 0.55 ? (Math.random() < 0.5 ? -1 : 1) : 0; b.stepFor = 0.25 + Math.random() * 0.35; }
    const s = b.stepFor > 0 ? b.step : 0; if (b.stepFor > 0) b.stepFor -= dt;
    moveStep(W, p, { f: 0, s: s * 0.6, jump: false, crouch: !!crouch, walk: true }, dt, 6);
  }

  // The way to a goal. Not always the shortest: on a split the group goes round through another named part of the map,
  // and a bot who likes the long way takes it on his own. One extra path search per bot per round at most.
  route(p, b, goal, dt, key) {
    const m = this.m, W = m.W;
    if (b.viaFor !== key) {
      b.viaFor = key; b.via = null;
      const who = b.who, r = who.rnd, zones = W.B.zones || [], straight = Math.hypot(goal[0] - p.x, goal[1] - p.z), plan = this.plan || {};
      const split = plan.strat === 'split' && (strHash(p.id) & 1), wants = plan.strat === 'rush' ? 0 : split ? 0.9 : 0.15 + who.flank * 0.6;
      if (zones.length && straight > 20 && r() < wants) {
        const maxDetour = 1.2 + who.flank * 0.5 + (split ? 0.25 : 0), cands = [];
        for (const z of zones) { const cx = (z[1] + z[3]) / 2, cz = (z[2] + z[4]) / 2, a = Math.hypot(cx - p.x, cz - p.z), c = Math.hypot(goal[0] - cx, goal[1] - cz); if (a > 10 && c > 8 && a + c <= straight * maxDetour && a + c >= straight * 1.04) cands.push(z); }
        // on a split the group shares one way round (the plan remembers it), a loner picks his own
        let z = split && plan.via[plan.site] ? zones.find((k) => k[0] === plan.via[plan.site]) : cands[Math.floor(r() * cands.length)];
        if (z) { const v = W.randomIn([z[1], z[2], z[3], z[4]]); if (v && W.path(p.x, p.z, v[0], v[1])) { b.via = v; if (split) plan.via[plan.site] = z[0]; } }
      }
    }
    if (b.via) { if (Math.hypot(p.x - b.via[0], p.z - b.via[1]) < 3.5) b.via = null; else return this.walkTo(p, b, b.via, dt); }
    return this.walkTo(p, b, goal, dt);
  }

  walkTo(p, b, goal, dt, noLook) {
    const W = this.m.W;
    if (!goal) { moveStep(W, p, { f: 0, s: 0 }, dt, 6); return; }
    const now = performance.now();
    if (!b.path || !b.pathGoal || Math.hypot(b.pathGoal[0] - goal[0], b.pathGoal[1] - goal[1]) > 2 || (b.stuck > 1.2 && now - b.lastPath > 800)) {
      b.path = W.path(p.x, p.z, goal[0], goal[1]) || [[goal[0], goal[1]]]; b.pi = 0; b.pathGoal = goal.slice(); b.lastPath = now; b.stuck = 0;
    }
    let tgt = b.path[Math.min(b.pi, b.path.length - 1)];
    if (Math.hypot(tgt[0] - p.x, tgt[1] - p.z) < 0.6 && b.pi < b.path.length - 1) { b.pi++; tgt = b.path[b.pi]; }
    const dx = tgt[0] - p.x, dz = tgt[1] - p.z, dist = Math.hypot(dx, dz);
    if (dist < 0.4 && b.pi >= b.path.length - 1) { moveStep(W, p, { f: 0, s: 0 }, dt, 6); return; }
    const want = Math.atan2(-dx, -dz);
    if (!noLook && !b.aiming) {
      // eyes mostly on the way ahead, with a look into a side now and then (checking a corner), and toward a noise or a hit
      // for as long as it holds his attention, at the speed his hands turn
      let look = want; const who = b.who;
      if (who) { if ((b.glanceT -= dt) <= 0) { b.glanceT = 2.5 + Math.random() * 5; b.glance = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.9); b.glanceFor = 0.35 + Math.random() * 0.5; } if (b.glanceFor > 0) { b.glanceFor -= dt; look += b.glance; } }
      if (b.alert) { const e = angDiff(p.yaw, b.alert.yaw), rate = Math.min(this.lvl(p).turn * (who ? who.nervy : 1) * b.alert.k, Math.abs(e) * 6 + 0.2) * dt; p.yaw += Math.max(-rate, Math.min(rate, e)); }
      else p.yaw += angDiff(p.yaw, look) * Math.min(1, dt * 7);
      p.pitch *= 0.9;
    }
    const rel = angDiff(p.yaw, want);
    const w = W_BY_ID[(p.inv[p.cur] || {}).wid || 'knife'] || { speed: 250 };
    const before = [p.x, p.z];
    moveStep(W, p, { f: Math.cos(rel), s: -Math.sin(rel), jump: b.stuck > 0.8 && Math.random() < 0.05, crouch: false, walk: false }, dt, w.speed * 0.0254);
    const moved = Math.hypot(p.x - before[0], p.z - before[1]);
    b.stuck = moved < 0.5 * dt ? b.stuck + dt : Math.max(0, b.stuck - dt);
  }

  // lob a grenade so it lands near (tx, tz): 45° throw, speed from the distance
  throwAt(p, type, tx, tz) {
    const i = p.nades.indexOf(type); if (i < 0) return false;
    const dx = tx - p.x, dz = tz - p.z, D = Math.max(2, Math.hypot(dx, dz)), g = 20.3, v = Math.min(19, Math.sqrt(g * D * 0.9)), h = v / Math.SQRT2;
    // the grenade is in his hand for half a second first (pin pulled, arm back), so other players see it coming
    if (p.cur !== 4) p.curPrev = p.cur; p.cur = 4; p.holdNade = type;
    (this.pend || (this.pend = [])).push({ p, type, t: 0.55, dx: dx / D, dz: dz / D, h });
    return true;
  }
  // a shot or a bang nearby: he remembers where for a few seconds and, if he has nothing better to look at, turns his head
  // that way at his own speed (it used to snap most of the way round in a single tick)
  heard(x, z, by, range = 30) { for (const p of this.m.players.values()) if (p.bot && p.alive && by && by.team !== p.team && Math.hypot(p.x - x, p.z - z) < range) { const b = this.B(p); b.heard = { x, z, t: 5 }; if (!b.target && !(b.alert && b.alert.k > 1) && !(b.holding > 0 && Math.hypot(p.x - x, p.z - z) > 12 && b.who.nervy < 0.75)) b.alert = { yaw: Math.atan2(-(x - p.x), -(z - p.z)), t: (b.holding > 0 ? 0.5 : 0.9) + b.who.nervy * 0.8, k: 1 }; } }
  flashed(id, secs) { const b = this.brain.get(id); if (b) b.blind = Math.max(b.blind, secs); }
}
export { speedOf, PHYS, BOMB };
