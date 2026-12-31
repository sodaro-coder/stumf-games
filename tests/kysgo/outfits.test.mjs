// Every costume, emote and finish on the new graphics (worker outfits, Dec 31): each agent but the log names a person body
// that is built, no id changed (owned items stay owned), every emote keeps every joint inside a person's range on the
// solved body (posemeasure.mjs, measured from the posed bones every 4 frames for 4 s), the Mythic glow survives on the
// person's cloth and on the real gun models.
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { measurer, outOfRange } from './posemeasure.mjs';
const K = new URL('../../kysgo/', import.meta.url);
export default async function () {
  console.log('outfits: every costume on a person, emotes inside a person\'s range, finishes on the real guns');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), ST = await import(new URL('story.js', K));
  const ids = S.AGENTS.map((a) => a.id).join(' ');
  check('the 23 agents keep their ids', ids === 'a_beta a_t_default a_ct_default a_t_ops a_ct_swat a_t_speedo a_ct_tighty a_t_hotdog a_ct_poo a_t_grandma a_ct_pigeon a_t_banana a_ct_mime a_t_reactor a_ct_plasma a_t_lava a_t_log a_t_florida a_t_gamer a_ct_chef a_ct_karen a_ct_cone a_ct_void', ids);
  check('the 20 emotes keep their ids and clips', S.EMOTES.map((e) => e.id + ':' + e.anim).join(' ') === 'e_wave:wave e_salute:salute e_dance:dance e_dab:dab e_cry:cry e_flex:flex e_tpose:tpose e_floss:floss e_chicken:chicken e_worm:worm e_fart:fart e_twerk:twerk e_griddy:griddy e_headbang:headbang e_heli:heli e_clap:clap e_zombie:zombie e_tbag:tbag e_sit:sit e_lmao:lmao');
  const noPerson = S.AGENTS.filter((a) => !a.look.person).map((a) => a.id).join(' ');
  check('every agent is a realistic person, but the two standard agents, which keep their scanned operator models (they read better than the person body)', noPerson === 'a_t_default a_ct_default', noPerson);
  const looks = [...S.AGENTS.map((a) => a.look), ...Object.values(ST.STORY_LOOKS), ...Object.values(ST.CHARACTERS).map((c) => c.look)].filter((l) => l && l.person), missing = [...new Set(looks.map((l) => l.person.n || l.person))].filter((n) => !existsSync(new URL('models/people/' + n + '.json', K)));
  check('every person a look names is built (models/people/<name>.json)', missing.length === 0, missing.join(' '));
  check('every person look is drawn as a person (isHuman), the glowing Mythics included', S.AGENTS.filter((a) => a.look.person && a.look.model !== 'log').every((a) => C.isHuman(a.look)));
  const ps = readFileSync(new URL('people.js', K), 'utf8'), ms = readFileSync(new URL('models.js', K), 'utf8');
  check('a Mythic outfit\'s veins glow in the person\'s cloth (glowify on cloth, keyed by colour and pattern)', /if \(gl\) glowify\(m, glowMask\(\{ t: gl\.t \|\| 'circuit', glow: gl\.color \}/.test(ps) && /'\|g' \+ gl\.color/.test(ps));
  check('a Mythic gun finish glows on the real gun models too (side-on, like its paint)', /const gk = tex\.userData\.glow; if \(gk\)/.test(ms) && /totalEmissiveRadiance \*= texture2D\(emissiveMap/.test(ms));
  // emotes on the solved body
  const real = globalThis.fetch; globalThis.fetch = async (u) => { try { if (!/^chars\.(json|bin)$/.test(String(u))) return { ok: false }; const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); globalThis.fetch = real;
  if (!C.charsReady()) { check('the character file loads without a screen', false); return; }
  const measure = measurer(THREE), sc = new THREE.Scene(), bad = [], moved = []; let fin = true;
  const p0 = C.makeSoldier(S.AGENT_BY_ID.a_t_gamer.look, 'T', false); sc.add(p0.g); for (let k = 0; k < 30; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p0, { dt: 1 / 60, yaw: 0 }); } sc.updateMatrixWorld(true); const head0 = p0.bones.Head.getWorldPosition(new THREE.Vector3()).y; sc.remove(p0.g);   // the head standing still
  for (const e of S.EMOTES) { const p = C.makeSoldier(S.AGENT_BY_ID.a_t_gamer.look, 'T', false); sc.add(p.g); const em = { anim: e.anim, t: 0, dur: 1e9 }, hp = []; let worst = 0, what = '';
    for (let k = 0; k < 240; k++) { em.t += 1 / 60; sc.updateMatrixWorld(true); C.poseSoldier(p, { dt: 1 / 60, yaw: 0, emote: em });
      if (k % 4 === 3) { sc.updateMatrixWorld(true); const m = measure(p); if (!Object.values(m).every(Number.isFinite)) fin = false; for (const b of outOfRange(m)) { const o = Math.max(b[2] - b[1], b[1] - b[3]); if (o > worst) { worst = o; what = b[0] + ' ' + b[1].toFixed(0); } }
        hp.push(p.bones.Head.getWorldPosition(new THREE.Vector3())); } }
    if (worst > 13) bad.push(e.anim + ' ' + what + ' (+' + worst.toFixed(0) + ')');
    if (!['tpose', 'sit', 'worm', 'lmao', 'twerk', 'fart', 'tbag'].includes(e.anim) && hp.some((v) => v.y < head0 * 0.88)) moved.push(e.anim);   // (standing emotes keep the head up: on the raw clips the body leaned 41 degrees back and crossed its legs)
    sc.remove(p.g); }
  check('every emote keeps every joint within 13 degrees of a person\'s range through its first 4 s, measured from the posed bones (the raw poses bent forearms 226 degrees, twisted the spine 180 on the hips, laid the head on a shoulder)', bad.length === 0 && fin, bad.join('; '));
  check('the standing emotes stand: the head stays above 88% of its standing height', moved.length === 0, moved.join(' ') + ' standing ' + head0.toFixed(2));
}
