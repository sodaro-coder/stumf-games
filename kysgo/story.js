// Story mode: "Operation Ballin' Out", an online co-op campaign for up to four players against AI enemies, across
// every map plus three story-only ones, ending in Ballin' Arena. This file is the campaign itself, as data: the four characters (one of each per
// game), what difficulty changes, the chapters and missions (objectives, puzzles, cutscene lines, enemy waves, the
// weapons each character carries at that point) and the final boss. The mode's logic reads it; nothing here runs.
// The WORDS (every name, goal text and line) are in story_words.js: this file is the structure, and takes them from there
// at the bottom of the campaign list. Only the Velvet Rope's kept lines are still written here.
//
// Tone: a satire of a war sold as a brand (Brisket Family Brands), played straight by four people who come to matter to
// each other. Nobody's jokes are about race, religion or nationality; the villain is a hired cartoon with a contract.

import { WORDS } from './story_words.js';

// ---- the squad: one of each per game ---------------------------------------------------------------------------------
// guns: the weapon categories / ids each character may carry (pistols, grenades and items are open to everyone);
// ability: realistic gear and tactics, no superpowers. cd: seconds between uses; perLevel: uses per mission.
export const CHARACTERS = {
  wiener: {
    name: 'Sergeant Wiener', short: 'Wiener', role: 'Squad leader · heavy',
    look: { person: { n: 'wiener', pattern: { top: 'mustard' }, stubble: 0.3, tint: { top: '#c8462e', legs: '#e8b060', shoes: '#9a3a26', gloves: '#c8462e', beard: '#4a2e1a', brows: '#3a2618' } }, face: { hair: 'buzz', hairColor: '#3a2618', beard: 'mustache', beardColor: '#4a2e1a' }, body: '#c8462e', legs: '#e8b060', head: '#c8462e', skin: '#d39b7a', realHat: 'helmet', hat: 'bun', hatColor: '#e8b060', mustard: true },   // a cartoon hotdog of a man, in a bun
    bio: 'A cartoon hotdog in a bun who runs the squad like a drill instructor. Brutal, calculated, and enjoys pain a bit too much. Always has a plan, and the plan always hurts.',
    guns: { cats: ['heavy'], ids: [] },   // LMGs and shotguns
    ability: { id: 'mess_kit', name: 'Combat Medic', desc: WORDS.ability.wiener, cd: 45, radius: 10, unlock: { mission: 'w5', obj: 6 } },
  },
  cancer: {
    name: 'Captain Cancer', short: 'Cancer', role: 'Close quarters · area denial',
    look: { person: { n: 'dale', pattern: { top: 'gown' }, stubble: 1.3, stubbleColor: '#b4b0a8', shaved: 0.6, tint: { top: '#d8e2e8', legs: '#eef0f0', shoes: '#e8e8e4', beard: '#8a8580', brows: '#8a8078' } }, face: { hair: 'none', beard: 'stubble', beardColor: '#8a8580', browColor: '#8a8078' }, body: '#d8e2e8', legs: '#d8e2e8', head: '#5a3a26', hat: 'none', gown: true },   // bald, in a hospital gown; his son's skin tone (Ricky's head colour)
    bio: 'Bald, in a hospital gown, IV pole long since traded for an SMG. Has nothing to lose and says so constantly. Dark jokes, short temper, never misses a chance to correct Ricky.',
    guns: { cats: ['smg'], ids: [] },   // SMGs only
    ability: { id: 'cancer_nade', unlock: { mission: 'o1', obj: 3 }, name: 'Cancer Nade', desc: 'One per mission: a canister of hospital-grade nasty. A lingering poison cloud that hurts and slows anyone standing in it.', perLevel: 1, dps: 9, radius: 4.5, dur: 9, slow: 0.6 },
  },
  ricky: {
    name: 'Recruit Ricky', short: 'Ricky', role: 'Rifleman',
    look: { person: { n: 'ricky', goatee: 1, tint: { top: '#7a3cc8', legs: '#1a1a1a', shoes: '#e8e8e8', hair: '#141010', beard: '#1a1412', brows: '#141010' } }, face: { hair: 'short', hairColor: '#141010', beard: 'goatee', beardColor: '#1a1412' }, body: '#7a3cc8', legs: '#1a1a1a', head: '#5a3a26', hat: 'cap', hatColor: '#e8c020', capTurn: 1.2, chains: true },   // skinny, middle-aged; loud rapper fit and jewellery
    bio: 'Skinny, middle-aged, dressed like he is about to drop a mixtape: purple fit, gold chains, cap sideways. Confident about everything, right about nothing. Wiener and Cancer correct him constantly.',
    guns: { cats: ['rifle'], ids: [], noZoom: true },   // assault rifles; his sidearm is fixed (below)
    sidearm: { id: 'glock', name: 'Glock-18C "Switch"', auto: true, laser: true, mag: 50, note: 'Full-auto switch, laser, drum mag. His only secondary, always.' },
    ability: null,
  },
  igor: {
    name: 'Igor The Sniper', short: 'Igor', role: 'Marksman',
    look: { person: { n: 'igor', stubble: 0.8, tint: { top: '#4c5a3a', legs: '#3a4430', shoes: '#2a2622', gloves: '#2a2622', hair: '#5a4a3a', beard: '#6a5844', brows: '#5a4a3a' } }, face: { hair: 'short', hairColor: '#5a4a3a', beard: 'full', beardColor: '#6a5844' }, body: '#4c5a3a', legs: '#3a4430', head: '#e0b896', hat: 'toque', hatColor: '#6a4a2a', ushanka: true, gloves: '#2a2622' },
    bio: 'Extremely, aggressively Soviet. Calls everyone comrade, distrusts anything that is not a bolt action, brags about winters nobody can verify.',
    guns: { cats: ['sniper'], ids: ['sg553', 'aug'] },   // snipers and big-scope rifles only
    ability: { id: 'russian_focus', name: 'Russian Focus', desc: 'For 15 seconds: zero recoil, rock-steady scope. "Is not cheat. Is discipline."', cd: 60, dur: 15 },
  },
  // not one of the four: Private Pudding, the new recruit of Side B. Whoever plays the character a level leaves out plays him (story.js absent)
  recruit: { name: 'Private Pudding', short: 'Pudding', role: 'First day', look: { person: { n: 'pudding', tint: { top: '#4a5a3a', legs: '#3a4430', shoes: '#3a3028', hair: '#c8a060', brows: '#9a7a48' } }, face: { hair: 'short', hairColor: '#c8a060', beard: 'none', browColor: '#9a7a48' }, body: '#4a5a3a', legs: '#3a4430', head: '#d8a882', hat: 'cap', hatColor: '#4a5a3a' }, bio: 'First day on base. Wants an expresso.', guns: { cats: ['rifle'], ids: [] }, ability: null, extra: true },
};
export const SQUAD = ['wiener', 'cancer', 'ricky', 'igor'];

// ---- difficulty -------------------------------------------------------------------------------------------------------
// Real players always get 1.5x health and take reduced headshot damage. Difficulty then scales the enemies' brains
// (reaction, aim, head aim; from data.js BOT_LEVELS), their numbers, health and damage, the boss and the beam warning,
// checkpoints, and the ammo and health lying around.
export const STORY_DIFF = {
  easy: { name: 'Beginner', bot: 'easy', hpMult: 1.5, hsTaken: 2.0, enemyCount: 0.7, enemyHp: 0.8, enemyDmg: 0.6, bossHp: 0.65, beamWarn: 2.6, minions: 0.6, pickups: 1.5, revive: 6, checkpoints: 'every objective' },
  normal: { name: 'Weekend Warrior', bot: 'normal', hpMult: 1.5, hsTaken: 2.4, enemyCount: 1, enemyHp: 1, enemyDmg: 0.85, bossHp: 1, beamWarn: 2.0, minions: 1, pickups: 1, revive: 9, checkpoints: 'every objective' },
  hard: { name: 'Real Shoota', bot: 'hard', hpMult: 1.5, hsTaken: 3.0, enemyCount: 1.35, enemyHp: 1.2, enemyDmg: 1.1, bossHp: 1.5, beamWarn: 2.0, minions: 1.5, pickups: 0.7, revive: 14, checkpoints: 'every second objective' },
};
export const HS_NORMAL = 4;   // the PvP headshot multiplier (for comparison: story players take hsTaken instead)

// ---- weapons over the campaign ------------------------------------------------------------------------------------------
// Each character's loadout changes every 2-3 missions (by "tier"), on top of what they unlock and customise themselves
// (gun levels and attachments carry over from multiplayer and keep growing here).
export const ARSENAL = {
  wiener: [['nova', 'sawedoff'], ['xm1014', 'nova'], ['mag7', 'm249'], ['xm1014', 'm249'], ['negev', 'xm1014'], ['negev', 'm249'], ['negev', 'xm1014']],
  cancer: [['mac10', 'mp9'], ['mp9', 'ump'], ['mp7', 'mp5'], ['ump', 'p90'], ['p90', 'mp7'], ['bizon', 'p90'], ['p90', 'mp5']],
  ricky: [['galil', 'famas'], ['famas', 'galil'], ['ak47', 'm4a4'], ['m4a1s', 'ak47'], ['ak47', 'm4a4'], ['m4a4', 'ak47'], ['ak47', 'm4a1s']],
  recruit: [['famas'], ['famas'], ['galil'], ['m4a4'], ['m4a4'], ['m4a4'], ['m4a4']],
  igor: [['ssg08'], ['ssg08', 'sg553'], ['aug', 'ssg08'], ['awp', 'sg553'], ['scar20', 'awp'], ['g3sg1', 'awp'], ['awp', 'scar20']],
};

// ---- the boss ----------------------------------------------------------------------------------------------------------
export const BOSS = {
  id: 'ballin', name: 'Osama bin Ballin', title: 'Leader of the Ballin\' Brotherhood',
  // an extra-large flat-shaded cartoon (construction-paper style): huge head, tiny legs, basketball jersey, gold
  // sneakers, a beard you could lose a grenade in
  model: { scale: 2.6, style: 'paper', jersey: '#e8e8e0', trim: '#c8a020', beard: '#2a2420', sneakers: '#e8c020' },
  hp: 9000,   // x STORY_DIFF.bossHp, and +35% per extra player
  phases: [
    { at: 1.0, name: 'Warm-up', attacks: ['dunk', 'rocket_ball', 'minions'] },
    { at: 0.66, name: 'Full Court Press', attacks: ['dunk', 'rocket_ball', 'hide_beam', 'minions'] },
    { at: 0.33, name: 'Overtime', attacks: ['hide_beam', 'triple_ball', 'fart_bomb', 'minions'], speed: 1.25 },
  ],
  attacks: {
    dunk: { name: 'Slam Dunk', desc: 'Leaps at the furthest player and slams the ground: a shockwave ring. Jump it.', dmg: 35, radius: 6, cd: 9 },
    rocket_ball: { name: 'Rocket Ball', desc: 'Lobs a flaming basketball that bounces twice and explodes.', dmg: 45, radius: 3.5, cd: 6 },
    triple_ball: { name: 'And-One', desc: 'Three rocket balls at once, fanned out.', dmg: 40, radius: 3, cd: 8 },
    fart_bomb: { name: 'Gas Station', desc: 'Squats, strains, releases. A green cloud spreads from him; stay out.', dps: 12, radius: 7, dur: 6, cd: 18 },
    minions: { name: 'Call the Bench', desc: 'Whistles; foot soldiers run in from the edges.', count: 4, cd: 22 },
    // the signature move, the "Saddam Hussein Hiding Spot Beam". For the length of the warning a red outline lies on the
    // floor: our own drawing of a hiding spot seen from the side (hideout.js): a narrow way in running from him to his
    // target, and a low room off its foot, to one side. Then the whole outline fires: anyone inside it that he can see
    // loses HALF OF THEIR FULL HEALTH. Easy to escape: the warning is long, the way in is as narrow as the straight line
    // this replaced, and three of the four ways out of the room are a step or two. Hitting him in the face while he
    // charges staggers him and cancels it.
    // shaft: half width of the way in; room: how deep the low room is along his aim; reach: how far it runs sideways
    hide_beam: { name: 'Saddam Hussein Hiding Spot Beam', desc: 'A 2 s red outline on the floor, shaped like the hiding spot seen from the side: a narrow way in from him to you and a low room off its foot. Then the whole outline fires and takes half of your full health. Step out of the outline or get behind cover.', warn: 2.0, shaft: 1.4, room: 4, reach: 8.5, minLen: 9, maxLen: 60, dmgFrac: 0.5, cd: 14, cancelOnHeadDmg: 600 },
  },
};

// ---- one-on-one bosses (story_sim.js fatherTick / reaperTick) -------------------------------------------------------------
// vulnMul / armorMul: damage taken inside an opening (after a miss, a swing) and outside one. Telegraphs are drawn for
// every attack so each one can be read and dodged.
// stage directions belong to whoever is in shot: the last one who spoke, else the next one, else the level's own character
export function cast(ls, lead = 'wiener') {
  if (!Array.isArray(ls)) return ls;
  return ls.map((l, i) => { if (l[0] !== 'stage') return l; let w = null; for (let j = i - 1; j >= 0 && !w; j--) if (ls[j][0] !== 'stage') w = ls[j][0]; for (let j = i + 1; j < ls.length && !w; j++) if (ls[j][0] !== 'stage') w = ls[j][0]; return l[2] ? [w || lead, l[1], l[2]] : [w || lead, l[1]]; });
}
const WF = WORDS.missions.w4.boss, WR = WORDS.missions.o1.boss;
export const BOSSES = {
  father: { name: 'Dad', look: 'father', scale: 1.3, hp: 820, vulnMul: 2.4, armorMul: 0.4, swing: 24, charge: 32, bottle: 14,
    miss: WF.miss, wall: WF.wall, phaseLines: [null, cast(WF.phase2, 'dad'), cast(WF.phase3, 'dad')], after: cast(WF.after, 'wiener') },
  reaper: { name: 'Death', look: 'reaper', scale: 1.45, hp: 1500, vulnMul: 1.0, armorMul: 0.08, reapFrac: 0.42, grasp: 26,
    phaseLines: [cast(WR.phase1, 'cancer'), cast(WR.phase2, 'cancer'), null], fall: cast(WR.fall, 'cancer'), end: cast(WR.end, 'cancer') },
};
// the boss in a match: a giant in a basketball jersey, gold shorts and a gold cap, the beard and gold trainers his model names. His person is its own body with a generic face (tools/people: no one's likeness)
export const BOSS_LOOK = { person: { n: 'boss', skinTint: '#c9a27e', stubble: 0.8, tint: { top: BOSS.model.jersey, legs: BOSS.model.trim, shoes: BOSS.model.sneakers, hair: '#1a1614', beard: BOSS.model.beard, brows: '#1a1614' } }, body: BOSS.model.jersey, legs: BOSS.model.trim, head: '#a8805e', hat: 'cap', hatColor: BOSS.model.trim };
BOSS.barks = WORDS.missions.m25.boss;   // what he shouts: beam, beamCancel, dunk, minions, gas (one at random), and a line as each phase starts (phase2, phase3)
// people only the story needs (looks for the character models: same fields as the agents' looks)
export const STORY_LOOKS = {
  // the two children (w4: Frank at eleven, his little brother Danny) are stylised figures, never a person body made small and never a realistic
  // child's body (figure.js, the party children's style): a big round head, two dark eyes, short limbs, plain clothes in the Wieners' red and bun
  // yellow, the family's brown hair (the plain colours are for the moment before the character file is in)
  wiener_young: { figure: { child: true, top: '#c8442e', legs: '#d8b26a', skin: '#e2b896', hair: '#4a2e1a', shoes: '#3a3028' }, body: '#c8442e', legs: '#d8b26a', head: '#e2b896', hat: 'none' },
  wiener_little: { figure: { child: true, top: '#e06a48', legs: '#f0c47a', skin: '#e6bc9a', hair: '#5a3820', shoes: '#e8e8e4', head: 0.17 }, body: '#e06a48', legs: '#f0c47a', head: '#e6bc9a', hat: 'none' },
  // Frank's father (w4): his own body, Wiener's face a generation on, a few days' growth; a plain dark red long-sleeved top, brown wool trousers (he wore the family's bun as a hat when he was a cartoon)
  father: { person: { n: 'father', stubble: 1.0, tint: { top: '#7a2a22', legs: '#4a3c30', shoes: '#2a2420', hair: '#5a4a3e', brows: '#4a3a2e' } }, body: '#7a2a22', legs: '#4a3c30', head: '#d0a080', hat: 'none', shoes: '#2a2420', belly: true, face: { hair: 'short', hairColor: '#5a4a3e', beard: 'stubble', beardColor: '#5a4a3e' } },
  // Death (o1): very tall, a black hooded robe to the floor, black gloves; the face stays in the hood's dark (people.js: look.veil)
  reaper: { person: { n: 'reaper', veil: 1, tint: { dress: '#141416', gloves: '#101012', shoes: '#101012', brows: '#141210' } }, body: '#0e0e10', legs: '#0e0e10', head: '#d6d2c6', hat: 'none' },
  // Dr. Adebayo: hospital scrubs, top and trousers in one teal (a white top over blue-grey trousers read as a man in a sweater and jeans), white shoes
  doctor: { person: { n: 'man_polo', skin: 'middleage_darkskinned_male_diffuse', tint: { top: '#3f7f86', legs: '#3f7f86', shoes: '#e4e4e0', hair: '#141010', brows: '#141010' } }, body: '#3f7f86', legs: '#3f7f86', head: '#8a5a3a', hat: 'none', shoes: '#e4e4e0', face: { hair: 'short', hairColor: '#141010', beard: 'none' } },
  security: { person: { n: 'man_polo', skin: 'young_darkskinned_male_diffuse', stubble: 0.5, tint: { top: '#34425e', legs: '#24242c', shoes: '#141414', hair: '#141010', brows: '#141010' } }, face: { hair: 'short', hairColor: '#141010', beard: 'none' }, body: '#34425e', legs: '#24242c', head: '#8a5a3a', hat: 'cap', hatColor: '#24304a', shoes: '#141414' },   // a guard in a navy shirt and cap
  suit: { person: { n: 'man_suit', skin: 'young_darkskinned_male_diffuse', tint: { hair: '#1a1410', brows: '#1a1410' } }, body: '#1c1c20', legs: '#1c1c20', head: '#b8875e', hat: 'none', shoes: '#0e0e10', face: { hair: 'buzz', hairColor: '#1a1410', beard: 'none' } },
  winter_a: { person: { n: 'man_op', skin: 'young_lightskinned_male_diffuse', tint: { hood: '#e4e8e4', top: '#d6dad6', legs: '#c4c8c4', gloves: '#d0d4d0', shoes: '#3a3a36', brows: '#5a4a3a' } }, gear: 'snow', body: '#d6dad6', legs: '#c4c8c4', head: '#d8b896', hat: 'helmet', hatColor: '#dcdedc' },   // snow troops: whites over a balaclava, a white helmet and carrier
  winter_b: { person: { n: 'man_op', skin: 'middleage_lightskinned_male_diffuse', tint: { hood: '#d8ded4', top: '#c8d0c4', legs: '#b6beb2', gloves: '#9aa494', shoes: '#3a3a36', brows: '#5a4a3a' } }, gear: 'snow', body: '#c8d0c4', legs: '#b6beb2', head: '#caa486', hat: 'helmet', hatColor: '#a8b2a2' },
  // Two O'Clock, a year on: Dale has hair and wears Ricky's purple, Wiener is out of the suit, Pudding is in his own clothes
  dale_later: { person: { n: 'dale_later', stubble: 1.3, stubbleColor: '#b4b0a8', tint: { top: '#7a3cc8', legs: '#1a1a1a', shoes: '#2a2622', hair: '#8a8580', beard: '#8a8580', brows: '#8a8078' } }, body: '#7a3cc8', legs: '#1a1a1a', head: '#5a3a26', hat: 'none', shoes: '#2a2622', face: { hair: 'short', hairColor: '#8a8580', beard: 'stubble', beardColor: '#8a8580', browColor: '#8a8078' } },
  wiener_off: { person: { n: 'wiener_off', stubble: 0.3, tint: { top: '#e8e2d0', legs: '#5a4a3a', shoes: '#3a3028', hair: '#3a2618', beard: '#4a2e1a', brows: '#3a2618' } }, body: '#e8e2d0', legs: '#5a4a3a', head: '#d39b7a', hat: 'none', short: true, shoes: '#3a3028', face: { hair: 'buzz', hairColor: '#3a2618', beard: 'mustache', beardColor: '#4a2e1a' } },
  pudding_home: { person: { n: 'pudding', tint: { top: '#6a8a9a', legs: '#3a4458', shoes: '#e4e4e0', hair: '#c8a060', brows: '#9a7a48' } }, body: '#6a8a9a', legs: '#3a4458', head: '#d8a882', hat: 'none', shoes: '#e4e4e0', face: { hair: 'short', hairColor: '#c8a060', beard: 'none', browColor: '#9a7a48' } },
  // Take Fourteen's Brotherhood wear the squad's own cap (Ricky's, the same model and colour): "Huh. That's one of our hats." (the merch comes from the same people)
  brotherhood_a: { person: { n: 'man_work', stubble: 0.5, tint: { top: '#5a5444', legs: '#3a3a34', shoes: '#2a2622', hair: '#2a1c14', brows: '#2a1c14' } }, body: '#5a5444', legs: '#3a3a34', head: '#c89a74', hat: 'cap', hatColor: '#e8c020', shoes: '#2a2622', face: { hair: 'short', hairColor: '#2a1c14', beard: 'none' } },
  brotherhood_b: { person: { n: 'man_tee', skin: 'middleage_darkskinned_male_diffuse', stubble: 0.8, tint: { top: '#6a3a2a', legs: '#2e3440', shoes: '#e4e4e0', hair: '#141010', brows: '#141010' } }, body: '#6a3a2a', legs: '#2e3440', head: '#8a5a3a', hat: 'cap', hatColor: '#e8c020', shoes: '#e4e4e0', face: { hair: 'buzz', hairColor: '#141010', beard: 'none' } },
  brotherhood_c: { person: { n: 'man_gloves', skin: 'young_lightskinned_male_diffuse2', tint: { top: '#3a4a3a', legs: '#4a4236', gloves: '#2a2622', shoes: '#3a3028', hair: '#6a4a2a', brows: '#5a3a1a' } }, body: '#3a4a3a', legs: '#4a4236', head: '#e0b896', hat: 'cap', hatColor: '#e8c020', shoes: '#3a3028', face: { hair: 'short', hairColor: '#6a4a2a', beard: 'none' } },
  // the new faces of the script: the director of the ad (a headset, a black polo), the parking clerk, the accountant on his wedding day, two dads at the grill
  director: { person: { n: 'man_polo', skin: 'middleage_lightskinned_male_diffuse', stubble: 0.6, tint: { top: '#1c1c20', legs: '#b8a888', shoes: '#e4e4e0', hair: '#5a4a3a', brows: '#4a3a2a' } }, body: '#1c1c20', legs: '#b8a888', head: '#e0b896', hat: 'headset', hatColor: '#1a1a1a', shoes: '#e4e4e0', face: { hair: 'short', hairColor: '#5a4a3a', beard: 'none' } },
  clerk: { person: { n: 'woman_office', tint: { top: '#7a9ab8', legs: '#3a3a4a', hair: '#3a2618', brows: '#3a2618', shoes: '#2a2a2a' } }, body: '#7a9ab8', legs: '#3a3a4a', head: '#d8a882', hat: 'none', shoes: '#2a2a2a', face: { hair: 'short', hairColor: '#3a2618', beard: 'none' } },
  accountant: { person: { n: 'man_suit', skin: 'young_lightskinned_male_diffuse', tint: { hair: '#8a6a3a', brows: '#7a5a2a' } }, body: '#2a2a34', legs: '#2a2a34', head: '#e8c4a8', hat: 'none', shoes: '#0e0e10', face: { hair: 'short', hairColor: '#8a6a3a', beard: 'none' } },
  dad_a: { person: { n: 'man_polo', skin: 'middleage_darkskinned_male_diffuse', stubble: 0.7, tint: { top: '#3a6a9a', legs: '#c8b898', shoes: '#e4e4e0', hair: '#141010', brows: '#141010' } }, body: '#3a6a9a', legs: '#c8b898', head: '#8a5a3a', hat: 'none', shoes: '#e4e4e0', face: { hair: 'buzz', hairColor: '#141010', beard: 'none' } },
  dad_b: { person: { n: 'man_sweater', skin: 'middleage_lightskinned_male_diffuse2', stubble: 0.4, tint: { top: '#8a3a3a', legs: '#3a4458', shoes: '#3a3028', hair: '#8a7a6a', brows: '#6a5a4a' } }, body: '#8a3a3a', legs: '#3a4458', head: '#e0b896', hat: 'none', shoes: '#3a3028', face: { hair: 'short', hairColor: '#8a7a6a', beard: 'none' } },
  // the Velvet Rope's dancers, now the Brotherhood's: bikinis, big hair, and bomb vests
  dancer_a: { body: '#d8a07a', legs: '#d8a07a', head: '#d8a07a', bikini: '#ff2fa0', hat: 'bob', hatColor: '#f2d060', bombvest: true },
  dancer_b: { body: '#7a4e36', legs: '#7a4e36', head: '#7a4e36', bikini: '#30e0ff', hat: 'bob', hatColor: '#1a1210', bombvest: true },
  dancer_c: { body: '#f0c8a8', legs: '#f0c8a8', head: '#f0c8a8', bikini: '#ffd23a', hat: 'bob', hatColor: '#c8301e', bombvest: true },
  headliner: { body: '#c08a66', legs: '#c08a66', head: '#c08a66', bikini: '#b040ff', hat: 'bob', hatColor: '#f4f4f4', bombvest: true },
  // Zombies mode: people gone grey and pale (their own skin drained of colour: people.js look.pallor; no wound is drawn), in dirty, ripped tees and trousers (pattern 'rags'). The built body's grey-green rot stays for the weak tiers
  zombie_a: { person: { n: 'zombie_a', pallor: 0.85, skinTint: '#e2e6da', pattern: { top: 'rags', legs: 'rags' }, stubble: 0.7, tint: { eyes: '#d8cfa4', top: '#5a5e48', legs: '#4a4232', shoes: '#2e2a24', hair: '#3a3228', brows: '#3a3228' } }, body: '#4f5a3c', legs: '#3b3328', head: '#8a9a6e', hat: 'none', short: true },
  zombie_b: { person: { n: 'zombie_b', pallor: 0.85, skinTint: '#dfe4da', pattern: { top: 'rags', legs: 'rags' }, tint: { eyes: '#d8cfa4', top: '#6a5a4c', legs: '#2e3a3a', shoes: '#2a2622', hair: '#4a3a2a', brows: '#4a3a2a' } }, body: '#6a4a3a', legs: '#2e3a2a', head: '#7c8c62', hat: 'none', short: true },
  zombie_c: { person: { n: 'zombie_c', pallor: 0.8, skinTint: '#e4e6dc', pattern: { top: 'rags', legs: 'rags' }, stubble: 0.9, tint: { eyes: '#d8cfa4', top: '#4a5260', legs: '#4a3c30', shoes: '#2a2622', hair: '#2a2420', brows: '#2a2420' } }, body: '#3a4450', legs: '#4a3c30', head: '#93a07a', hat: 'none', short: true, belly: true },
};

// ---- the campaign: 12 chapters, 37 levels ---------------------------------------------------------------------------------
// The words are in story_words.js (the writer's script; tools/story/build.mjs takes in a new one).
//
// A level: { id, name, map?, tier, intro, objectives, cut: { in, out }, absent? }
//   map: overrides the chapter's map (story-only maps: barracks, barracks_night, hospital, stadium)
//   intro: the line on the black card while the level loads (the between-level transition)
//   absent: characters who are not in this level (their player plays someone else, see CHARACTERS.recruit)
// An objective: { kind, hint, ... , say, scene, done }
//   say: radio/banter lines played over gameplay when it starts (nobody stops)
//   scene: a short in-engine cutscene before it starts (everyone watches together; a checkpoint)
//   done: lines over gameplay when it is finished
// Kinds: reach, clear, defend, survive, collect, interact, defuse, escort, boss, and the story-only ones:
//   explore { points: [{ zone, label, say }] }  walk-and-talk: each point plays its lines when someone reaches it
//   stealth { zone, guards }  get there unseen; being spotted brings reinforcements (it never fails the mission)
//   revive { who }  a squadmate is down: hold USE on them while the enemy pushes
//   carry { who, zone }  that character carries the objective to the zone; everyone else keeps them alive
// Speakers: the four characters, 'boss', and the extra voices in SPEAKERS.
export const SPEAKERS = WORDS.speakers;

export const CHAPTERS = [
  { id: 'c1', map: 'range', missions: [
    { id: 'm1', map: 'barracks', tier: 0, calm: true,
      objectives: [
        { kind: 'explore', points: [{ zone: 'Bunks' }, { zone: 'Mess Hall' }, { zone: 'Infirmary' }, { zone: 'Watchtower' }] },
        { kind: 'interact', targets: 1, zone: 'Armory' },
        { kind: 'reach', zone: 'Parade Ground' },
      ] },
    { id: 'm2', tier: 0, enemyLooks: ['brotherhood_a', 'brotherhood_b', 'brotherhood_c'], actors: [{ id: 'director', look: 'director', zone: 'CT Yard', name: 'The Director' }],   // the range is a film set (setpieces.js)
      objectives: [
        { kind: 'reach', zone: 'Firing Line' },
        { kind: 'clear', zone: 'Lanes', count: 12 },
        { kind: 'interact', targets: 3, zone: 'Berm' },
      ] },
    { id: 'w3', somber: true, tier: 1,
      objectives: [
        { kind: 'reach', zone: 'Firing Line' },
        { kind: 'collect', item: 'live round', count: 3 },
        { kind: 'interact', sceneAfter: true, targets: 1, zone: 'Berm' },
        { kind: 'survive', time: 40 },
      ] },
    { id: 'w4', somber: true, map: 'wiener_house', tier: 0, calm: true, boss: true, featured: 'wiener', vision: 'flashback', music: '', scale: { wiener: 0.66 }, look: { wiener: 'wiener_young' }, loadout: { wiener: { guns: [], noKnife: true } }, actors: [{ id: 'danny', look: 'wiener_little', scale: 0.5, zone: 'Danny\'s Room', name: 'Danny' }],
      objectives: [
        { kind: 'explore', points: [{ zone: 'Kitchen' }, { zone: 'Coat Hooks' }, { zone: 'Living Room' }] },
        { kind: 'reach', zone: 'Hallway' },
        { kind: 'interact', targets: 1, zone: 'Knife Block', give: ['wiener', 'knife'] },
        { kind: 'boss', boss: 'father', zone: 'Danny\'s Room' },
      ] },
    { id: 'w5', tier: 1, featured: 'wiener', vision: 'dying', music: 'pulse', loadout: { wiener: { guns: [], armor: false } },
      objectives: [
        { kind: 'interact', targets: 1, zone: 'Firing Line', give: ['wiener', 'ak47'], music: 'pulse' },
        { kind: 'clear', zone: 'Lanes', count: 16, music: 'action', vision: '' },
        { kind: 'rescue', who: 'ricky', zone: 'North Trailers', guards: 5 },
        { kind: 'rescue', who: 'cancer', zone: 'Command', guards: 6, time: 75 },
        { kind: 'rescue', who: 'igor', zone: 'Range Tower', guards: 6 },
        { kind: 'reach', zone: 'CT Yard', music: 'pulse' },
        { kind: 'ability', who: 'wiener' },
      ] },
  ] },
  { id: 'c2', map: 'mansion', missions: [
    { id: 'r1', tier: 2, featured: 'ricky', vision: 'night', music: 'holdlow', loadout: { ricky: { guns: [], armor: false } }, enemyLook: 'suit', enemyNames: ['Big Sal', 'Little Sal', 'Medium Sal', 'Sal\'s Friend', 'New Sal', 'Not Sal', 'Vinnie', 'Vinnie (Other)'],   // he is on hold the whole time: the hold song, quiet, under the level
      objectives: [
        { kind: 'explore', points: [{ zone: 'Foyer' }, { zone: 'Study' }] },
        { kind: 'stealth', zone: 'Gallery', guards: 4 },
        { kind: 'interact', sceneAfter: true, targets: 1, zone: 'Display Case' },
        { kind: 'clear', zone: 'Ballroom', count: 6 },
        { kind: 'clear', zone: 'Kitchen', count: 5 },
        { kind: 'clear', zone: 'Garage', count: 6 },
        { kind: 'reach', zone: 'Front Gate' },
      ] },
  ] },
  { id: 'c3', map: 'town', missions: [
    { id: 'm5', tier: 1,
      objectives: [
        { kind: 'reach', zone: 'stand' },
        { kind: 'clear', zone: 'square', count: 16 },
        { kind: 'survive', time: 35 },
        { kind: 'collect', item: 'receipt', count: 4 },
      ] },
    { id: 'm6', tier: 1,
      objectives: [
        { kind: 'interact', targets: 4, puzzle: 'valves' },
        { kind: 'escort', npc: 'chef', zone: 'van' },
      ] },
    { id: 'v1', map: 'club', tier: 1, melee: true, noAbility: true, music: 'action', loadout: { all: { guns: [], armor: false } }, enemyLooks: ['dancer_a', 'dancer_b', 'dancer_c'], enemyNames: ['Destiny', 'Crystal', 'Diamond', 'Champagne', 'Cinnamon', 'Bambi', 'Raven', 'Starla', 'Chastity', 'Porsche', 'Paprika', 'Sapphire'],
      objectives: [
        { kind: 'reach', zone: 'Main Floor' },
        { kind: 'clear', zone: 'Main Floor', count: 8, scene: [['headliner', 'Boys. Welcome to the Velvet Rope. Two-drink minimum.', { cam: 'wide' }], ['headliner', '(Every dancer in the club turns around. Every one of them is wearing a bomb vest.)', { cam: 'wide', hold: 1.2 }], ['headliner', 'And a one-explosion maximum. Get them, girls.'], ['wiener', 'We have no guns. We have no grenades. We have...'], ['ricky', 'We have DICKS, Sarge. Big rubber ones. FOR GLORY!'], ['cancer', 'This is the worst day of my life and I have cancer.']], done: [['igor', '(The vest pops. Confetti. Glitter. A kazoo sound.) ...Is party popper. The vests are party poppers.'], ['wiener', 'Don\'t get comfortable. The money man is still here somewhere.']] },
        { kind: 'interact', targets: 1, zone: 'DJ Booth', say: [['ricky', 'Wait wait wait. Let me play one song first. ONE SONG.'], ['wiener', 'Ricky.'], ['ricky', 'It\'s my mixtape, Sarge, it\'s a strategic morale—'], ['wiener', 'RICKY.']] },
        { kind: 'clear', zone: 'VIP Lounge', count: 9, say: [['cancer', 'I\'ve been slapped by a stripper before. I\'ve never been slapped by nine at once.'], ['igor', 'Sit down, Captain. Is complimentary.']] },
        { kind: 'survive', time: 45, zone: 'Dressing Room', say: [['headliner', '(over the speakers) Every girl in the building, to the dressing room. Bring the glitter.'], ['wiener', 'Backs to the wall! Swing at anything with sequins!']] },
        { kind: 'defuse', puzzle: 'wires', scene: [['headliner', '(She stands in the doorway, holding a dead man\'s switch.)', { cam: 'wide' }], ['headliner', 'Mine\'s not a party popper, sugar.'], ['igor', '(Igor bonks her once, very gently, on the head with a rubber penis. She goes down.)', { cam: 'wide', hold: 1 }], ['igor', 'Somebody must cut the wires. Not me. I am holding a penis.']] },
        { kind: 'reach', zone: 'Back Exit' },
      ],
      cut: { in: [['bouncer', 'Whoa whoa whoa. Club policy. No weapons past the rope.', { cam: 'wide' }], ['wiener', 'We\'re on official—'], ['bouncer', 'No. Weapons. Past. The rope.'], ['bouncer', '(He takes the rifles. The pistols. The grenades. Ricky\'s Glock. Igor\'s sniper rifle, very slowly. Cancer\'s secret third knife.)', { hold: 1.5 }], ['bouncer', 'Gift shop\'s on the left if you need something to hold.'], ['ricky', '(The gift shop has exactly one item, in bulk.)', { cam: 'close' }], ['ricky', 'Oh, these are lightsabers now. These are our lightsabers.'], ['cancer', 'Frank, I am not going into battle holding a—'], ['wiener', 'Pick a color, Captain.']] } },
    { id: 'm7', tier: 2,
      objectives: [
        { kind: 'survive', time: 140 },
        { kind: 'defuse', puzzle: 'wires' },
        { kind: 'reach', zone: 'bridge' },
      ] },
  ] },
  { id: 'c4', map: 'crust', missions: [
    { id: 'm8', tier: 2,
      objectives: [
        { kind: 'stealth', zone: 'kitchen', guards: 6 },
        { kind: 'collect', item: 'order slip', count: 5 },
        { kind: 'clear', zone: 'dining', count: 18 },
      ] },
    { id: 'm9', tier: 2,
      objectives: [
        { kind: 'interact', targets: 3, puzzle: 'temps' },
        { kind: 'defend', zone: 'oven', time: 95 },
      ] },
    { id: 'm10', tier: 3,
      objectives: [
        { kind: 'clear', zone: 'roof', count: 18 },
        { kind: 'interact', targets: 2, zone: 'roof' },
        { kind: 'survive', time: 85 },
      ] },
  ] },
  { id: 'c5', map: 'ship', missions: [
    { id: 'm11', tier: 3,
      objectives: [
        { kind: 'stealth', zone: 'deck', guards: 6 },
        { kind: 'clear', zone: 'deck', count: 18 },
        { kind: 'collect', item: 'manifest', count: 3 },
      ] },
    { id: 'm12', tier: 3,
      objectives: [
        { kind: 'interact', targets: 4, puzzle: 'crane' },
        { kind: 'escort', npc: 'captain', zone: 'bridge' },
      ] },
    { id: 'm13', tier: 4,
      objectives: [
        { kind: 'defuse', puzzle: 'wires' },
        { kind: 'survive', time: 110 },
        { kind: 'reach', zone: 'lifeboat' },
      ] },
  ] },
  { id: 'c6', map: 'yacht', missions: [
    { id: 'm14', tier: 4,
      objectives: [
        { kind: 'reach', zone: 'stern' },
        { kind: 'collect', item: 'wristband', count: 4 },
        { kind: 'interact', targets: 1 },
      ] },
    { id: 'm15', tier: 4,
      objectives: [
        { kind: 'defuse', puzzle: 'wires' },
        { kind: 'clear', zone: 'deck', count: 20 },
      ] },
    { id: 'm16', tier: 5,
      objectives: [
        { kind: 'survive', time: 130 },
        { kind: 'reach', zone: 'jetski' },
      ] },
  ] },
  { id: 'c7', map: 'hospital', missions: [
    { id: 'o1', tier: 5, boss: true, featured: 'cancer', vision: '', music: '', loadout: { cancer: { guns: [], armor: false } }, speed: { cancer: 0.82 }, enemyLook: 'security', enemyNames: ['Security', 'Security', 'Night Security', 'Head of Security'], actors: [{ id: 'doctor', look: 'doctor', zone: 'Oncology', name: 'Dr. Adebayo' }, { id: 'clerk', look: 'clerk', zone: 'Lobby', name: 'The Clerk' }],
      objectives: [
        { kind: 'reach', zone: 'Corridor' },
        { kind: 'reach', zone: 'Stairs' },
        { kind: 'reach', zone: 'Records' },
        { kind: 'interact', calm: true, sceneAfter: true, targets: 1, zone: 'Records' },
        { kind: 'clear', zone: 'Corridor', count: 3, give: ['cancer', 'p2000'] },
        { kind: 'boss', boss: 'reaper', zone: 'Lobby Doors' },
        { kind: 'reach', zone: 'Ambulance Bay', vision: '', music: 'tender' },
      ] },
    { id: 'm18', tier: 5,
      objectives: [
        { kind: 'defend', zone: 'Ward', time: 90 },
        { kind: 'revive', who: 'cancer' },
        { kind: 'survive', time: 80 },
      ] },
    { id: 'm19', tier: 5,
      objectives: [
        { kind: 'collect', item: 'blood bag', count: 3 },
        { kind: 'interact', targets: 1, zone: 'Ward' },
        { kind: 'reach', zone: 'Roof' },
      ] },
  ] },
  { id: 'c8', map: 'nuke', missions: [
    { id: 'i1', somber: true, friendly: true, map: 'outpost', tier: 4, featured: 'igor',   // friendly: the guards know him. Caught, they call his name and walk him back to where the goal began (nobody opens fire)
      vision: 'blizzard', music: '', loadout: { igor: { guns: ['ssg08', 'usp'], armor: false } }, sight: 3.2, botSight: 12, enemyLook: 'winter_a', enemyNames: ['Sentry', 'Patrol', 'Signals Officer', 'Sentry', 'Patrol', 'Duty Officer'],
      objectives: [
        { kind: 'intel', zone: 'Eastern Post', options: ['RED SEAL 0600', 'BLUE SEAL 0600', 'BLUE SEAL 1800'], answer: 'BLUE SEAL 0600', guards: 4, look: 'winter_b' },
        { kind: 'intel', zone: 'Radio Station', options: ['RELAY 3.31', 'RELAY 4.47', 'RELAY 4.43'], answer: 'RELAY 4.47', guards: 6, look: 'winter_a' },
        { kind: 'intel', zone: 'Command Bunker', options: ['FOLDER K-1: ALERT', 'FOLDER K-7: ALERT', 'FOLDER K-7: LAUNDRY'], answer: 'FOLDER K-7: ALERT', guards: 8, look: 'winter_b' },
        { kind: 'reach', zone: 'Treeline' },
      ] },
    { id: 'm20', tier: 5,
      objectives: [
        { kind: 'reach', zone: 'lobby' },
        { kind: 'collect', item: 'badge', count: 3 },
        { kind: 'interact', targets: 3, puzzle: 'keypad' },
      ] },
    { id: 'm21', tier: 5,
      objectives: [
        { kind: 'interact', targets: 5, puzzle: 'rods' },
        { kind: 'defend', zone: 'control', time: 130 },
      ] },
    { id: 'm22', tier: 6,
      objectives: [
        { kind: 'clear', zone: 'vents', count: 20 },
        { kind: 'survive', time: 110 },
        { kind: 'reach', zone: 'truck' },
      ] },
  ] },
  { id: 'c9', map: 'dust', missions: [
    { id: 'm23', tier: 6,
      objectives: [
        { kind: 'reach', zone: 'Long Doors' },
        { kind: 'clear', zone: 'Long A', count: 22 },
        { kind: 'collect', item: 'label book', count: 2 },
        { kind: 'interact', targets: 2, zone: 'A Site' },
      ] },
    { id: 'm24', map: 'barracks_night', tier: 6,
      objectives: [
        { kind: 'explore', points: [{ zone: 'Watchtower' }, { zone: 'Bunks' }, { zone: 'Parade Ground' }, { zone: 'Mess Hall' }] },
        { kind: 'reach', hear: true, zone: 'Bunks' },
      ] },
    { id: 'm25', map: 'stadium', tier: 6, boss: true,
      objectives: [
        { kind: 'clear', zone: 'Concourse', count: 18 },
        { kind: 'boss', zone: 'Court' },
        { kind: 'clear', zone: 'Court', count: 6 },
      ] },
    { id: 'm26', map: 'stadium', tier: 6, together: true,   // four handles: the AI squad walks at the pot's corners
      objectives: [
        { kind: 'carry', hear: true, who: 'cancer', zone: 'Blast Tank' },
        { kind: 'defend', zone: 'Blast Tank', time: 60 },
      ] },
    { id: 'm27', map: 'barracks_night', tier: 6, calm: true,   // the false happy ending: all four, and the credits
      objectives: [
        { kind: 'explore', hear: true, points: [{ zone: 'Infirmary' }, { zone: 'Mess Hall' }, { zone: 'Watchtower' }, { zone: 'Armory' }] },
        { kind: 'interact', sceneAfter: true, targets: 1, zone: 'Bunks' },
        { kind: 'reach', zone: 'Parade Ground' },
      ] },
  ] },
  { id: 'c10', map: 'spaghettown', missions: [
    { id: 's1', tier: 6, absent: ['cancer'],
      objectives: [
        { kind: 'reach', zone: 'Mid' },
        { kind: 'clear', zone: 'Second Mid', count: 14 },
        { kind: 'collect', item: 'shipping seal', count: 3 },
        { kind: 'interact', sceneAfter: true, targets: 1, zone: 'Church' },
      ] },
    { id: 's2', tier: 6, absent: ['cancer'], actors: [{ id: 'accountant', look: 'accountant', zone: 'A Site', name: 'The Accountant' }],
      objectives: [
        { kind: 'stealth', zone: 'Church', guards: 6 },
        { kind: 'intel', zone: 'Apartments', answer: 'Ledger: "Catering"', options: ['Ledger: "Flowers"', 'Ledger: "Catering"', 'Ledger: "Open Bar"'], guards: 3 },
        { kind: 'defend', zone: 'A Site', time: 60 },
      ] },
  ] },
  { id: 'c11', map: 'bazaar', missions: [
    { id: 's3', tier: 6, absent: ['cancer'],
      objectives: [
        { kind: 'explore', points: [{ zone: 'Market' }, { zone: 'Short' }, { zone: 'Underpass' }] },
        { kind: 'collect', item: 'gas canister', count: 4 },
        { kind: 'survive', time: 45 },
      ] },
    { id: 's4', tier: 6, absent: ['cancer'],
      objectives: [
        { kind: 'reach', zone: 'Palace' },
        { kind: 'rescue', who: 'igor', zone: 'Palace', guards: 6 },
        { kind: 'clear', zone: 'A Site', count: 16 },
        { kind: 'interact', targets: 3, puzzle: true, zone: 'B Site' },
      ] },
  ] },
  { id: 'c12', map: 'overpants', missions: [
    // Overpants Park ends on the long call. noSkip: that closing scene cannot be skipped the first time it is played (pause
    // and quit always work; a co-op player who leaves holds nobody up). sceneCap: seconds a scene here may run (120 elsewhere).
    // endClear: nobody is left shooting when it starts. The lines marked press wait for the player (story_sim.js press).
    { id: 's5', tier: 6, absent: ['cancer'], somber: true, noSkip: 'out', sceneCap: 600, endClear: true,
      objectives: [
        { kind: 'reach', zone: 'Park' },
        { kind: 'clear', zone: 'Walkway', count: 16 },
        { kind: 'defuse' },
        { kind: 'carry', calm: true, hear: true, who: 'ricky', zone: 'Canal' },
      ] },
    // A year later. Nobody is armed and nothing attacks. Ricky is the one missing now (his player is Pudding); Cancer is
    // back, under his own name. The three goals stand where the old ones stood, so a save made here still fits.
    { id: 's6', tier: 6, absent: ['ricky'], somber: true, calm: true, lead: 'cancer', names: { cancer: 'Dale' }, look: { cancer: 'dale_later', wiener: 'wiener_off', recruit: 'pudding_home' }, sceneCap: 300, loadout: { all: { guns: [], noKnife: true, armor: false } }, actors: [{ id: 'dad_a', look: 'dad_a', zone: 'Park Stairs', name: 'A dad' }, { id: 'dad_b', look: 'dad_b', zone: 'Park Stairs', name: 'Another dad' }],
      objectives: [
        { kind: 'reach', zone: 'Park' },
        { kind: 'reach', zone: 'Fountain' },
        { kind: 'explore', hear: true, points: [{ zone: 'Restrooms' }, { zone: 'Park Stairs' }, { zone: 'CT Spawn' }] },
      ] },
  ] },
];
// the words go in: names, goal text and every line, from story_words.js ('keep' leaves a slot as written above)
for (const c of CHAPTERS) {
  Object.assign(c, WORDS.chapters[c.id] || {});
  for (const m of c.missions) {
    const w = WORDS.missions[m.id]; if (!w) continue;
    const lead = m.lead || m.featured || 'wiener', slot = (have, mine) => (have === 'keep' ? mine : Array.isArray(have) && have.length ? cast(have, lead) : undefined);
    m.name = w.name; m.intro = w.intro; m.cut = { in: slot(w.in, (m.cut || {}).in) || [], out: slot(w.out, (m.cut || {}).out) || [] };
    m.objectives.forEach((o, i) => {
      const g = (w.obj || [])[i] || {}; o.hint = g.hint || '';
      for (const k of ['say', 'scene', 'done']) { const v = slot(g[k], o[k]); if (v) o[k] = v; else delete o[k]; }
      (o.points || []).forEach((p, j) => { const gp = (g.points || [])[j] || {}; p.label = gp.label || ''; p.say = cast(gp.say || [], lead); });
    });
  }
}
export const MISSIONS = CHAPTERS.flatMap((c, ci) => c.missions.map((m, mi) => ({ ...m, chapter: c.id, chapterIndex: ci, chapterName: c.name, map: m.map || c.map, last: mi === c.missions.length - 1, first: mi === 0 }))).map((m, i) => ({ ...m, index: i }));

// ---- banter: shouts during a fight, a squadmate's shout when a player is badly hurt, and Wiener's one line after his first kill
export const BARKS = WORDS.barks;
export const LOW_HEALTH = WORDS.lowHealth;
export const FIRST_KILL = WORDS.firstKill;
export const CARDS = WORDS.cards;
export const BEATS = WORDS.beats;   // the held silence after a firefight, where Wiener's first-kill line plays, when the squad shouts at a hurt player
