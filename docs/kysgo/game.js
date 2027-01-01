// KYS:GO (tactical kit): menus, then a match. The host's browser runs the Match + Bots (solo play is a host
// with no peers); everyone simulates their own movement and shooting locally and the host settles damage, money,
// rounds and the bomb, then sends 20 snapshots a second. Rendering is one merged mesh per material plus simple
// box-built players, so it holds 60 fps on weak integrated graphics.
import * as THREE from '../sdk/three.module.min.js';
import { WEAPONS, W_BY_ID, G_BY_ID, MODES, PHYS, BOMB, U, slotOf, itemName, forTeam, RANKS, rankOf, RANKED_BOTS, PLACEMENTS, BOT_LEVELS, myRegion, RADIO } from './data.js';
import { buildWorld, LIGHT, pruneTx } from './world.js';
import { WEATHER, applyWeather, Precip, EnvFx } from './weather.js';
import { SPRAY_BY_ID, sprayCanvas } from './sprays.js';
import { KIT_BY_ID, playKit } from './musickits.js';
import { GraphicsSettingsManager, DynamicShadows, markCaster, afterCrash, memEstimate, FrameStats, phoneGovernor, capStep } from './graphics.js';
import { PVSCuller, decodePVS, mapHash } from './pvs.js';
import { PVS_DATA } from './pvs_data.js';
import { BAKE } from './bake_data.js';
import { MAPS } from './maps.js';
import { mobileControls } from './mobile.js';
import { hostAway, AwayWatch } from './away.js';
import { gamepadControls, applyTv } from './gamepad.js';
import { loadingCard } from './loading.js';
import { registerCustom, registerLocal } from './mapedit.js';
import { Match, moveStep, traceShot, eyeHeight, eyePos, leanOff, LEAN, spreadOf, recoilAt, nadeStep, speedOf, aimDir, blastSeen, blastPush } from './sim.js';
import { Bots, botNames } from './bots.js';
import { StoryMatch } from './story_sim.js';
import { storyClient } from './story_client.js';
import { makeMusic } from './music.js';
import { MISSIONS, CHAPTERS, CHARACTERS, SQUAD, BOSS, BOSS_LOOK, STORY_LOOKS } from './story.js';   // (BOSS_LOOK: the boss in a match, a giant in a basketball jersey and a gold cap)
import { Profile } from './backend.js';
import { Menu, Hud, injectCss, esc, weaponIcon } from './ui.js';
import { releaseThumbs, setThumbPeople } from './thumbs.js';
import { line, sfxFor, hasLine } from './voices.js';
import { createCombatFx } from './fx2.js';
import { Destruct, createDestructFx } from './destruct.js';
import { Movables, createMovablesFx } from './movables.js';
import { createPrints } from './prints.js';
import { Particles, textPop, skyDome, funnyKey, inspectStyle, INSPECT_SOUND, applyInspect, KILL_FX } from './fx.js';
import { itemInfo, AGENT_BY_ID, AGENTS, ITEM_BY_ID, EMOTE_BY_ID, skinSound, isMythic } from './skins.js';
import { ATTACH, XP_RULES, gunLevel, unlocksAt } from './guns.js';
import { releaseSoldiers, loadChars, loadSoldierFull, charsReady, makeSoldier, poseSoldier, soldierEvent, setGear, soldierModelsV, soldierLOD, personLevel, peopleRank, personPick, cutPiece, setRagdolls, ragdollStats, ragdollLose, civLook, suitLook, armColours, soldierShove } from './chars.js';
import { ragdollPush } from './ragdoll.js';
import { releaseRealGuns, REAL_GUN, realGunFile, setTpGun, makePlayer, posePlayer, makeGun, makeFingerGun, makeKnife, makeGrenade, makeBomb, makeProp, skinTexture, lam, basic, setModelQuality, setFpLightFirst, animateGlow, flareGlow, fireFlash } from './models.js';
import { setModelTexTier, placeModels, releaseLoaded, model as propModel } from './glb.js';
import { setPeopleTier, loadPerson, personReady, releasePeople, setPeopleRenderer } from './people.js';
import { calOf, goreOf, momentum } from './ballistics.js';
import { HURT, EV as HEV, RING_CAP, makeHurt, hurtReset, hurtHit, hurtBlast, hurtShot, hurtKill, hurtTick, hurtSounds, comfortOf, painVoice, shakeOf, voiceOf, woundStart, collapseStart, woundUndo } from './hurt.js';
import { loadArms, armsReady, makeArms, poseArms, hideBuiltArms } from './fparms.js';
import { createGunFx, portOf } from './gunfx.js';
import { budgetCache } from './lru.js';
import { PROTO, compat, mine, refusal, TOO_NEW_FOR_OLD, app } from './netver.js';
// how much room a prop has under a roof (0 = open sky): tall plants are potted and sized to the room
const roomAbove = (Wx, p) => { const y = Wx.H(Math.floor(p.x), Math.floor(p.z)), r = Wx.roofAt ? Wx.roofAt(p.x, p.z) : -99; return r > y + 1 ? r - y : 0; };
import { vmClass, drawPose, holsterPose, flourishPose, inspectPose, movePose, FLOURISH, INSPECT, handlingOf, VmRecoil, lateK, tpKick, tpReloadOf } from './vmanim.js';
let pmT = 0;

const SET_KEY = 'cs:settings:v1';
// story mode: Ricky's sidearm, a full-auto Glock with a drum mag (story_sim.js hands it out with sw: true)
const GLOCK_SW = { ...W_BY_ID.glock, name: 'Glock-18C "Switch"', auto: true, rpm: 1100, mag: 50, reserve: 150, burst: false };
export const STORY_KEY = 'cs:story:v1';
export const storyProgress = () => { try { return Object.assign({ unlocked: 0, best: {}, chars: {} }, JSON.parse(localStorage.getItem(STORY_KEY) || '{}')); } catch (e) { return { unlocked: 0, best: {}, chars: {} }; } };
const saveStory = (s) => { try { localStorage.setItem(STORY_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } };
// sun, sky light, fog and sky for a map (shared by the match and the menu's map pictures)
function dressScene(sc, B, shadows, clouds = true, skySize = 2048) {
  for (const l of sc.children.filter((c) => c.isLight)) sc.remove(l);
  const dir = B.sunDir || [0.6, 0.7, 0.4], L = Math.hypot(...dir), d = dir.map((v) => v / L), fog = B.fog || 0xaaaaaa;
  sc.background = new THREE.Color(fog); sc.fog = new THREE.Fog(fog, B.fogNear || 70, B.fogFar || 260);
  sc.add(new THREE.HemisphereLight((B.amb || [])[0] || 0xffffff, (B.amb || [])[1] || 0x555555, B.ambI || 1.1));
  const sun = new THREE.DirectionalLight(B.sunColor || 0xffffff, B.sunI || 2.4); sun.position.set(d[0] * 90, d[1] * 90, d[2] * 90); sc.add(sun);
  if (shadows) { sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); const c = sun.shadow.camera; c.left = c.bottom = -24; c.right = c.top = 24; c.near = 1; c.far = 220; sun.shadow.bias = -0.0008; sc.add(sun.target); }
  const sky = skyDome(sc, fog, B.sky || 0x6f9fd8, d, B.sunColor || 0xffffff, clouds, B.photo ? { name: B.photo, size: skySize, tint: B.photoTint } : null);
  return { sun, sky, dir: d };
}
const TOUCH_DEG = 0.15;   // phone look speed at sensitivity 1 (degrees per pixel of finger travel)
const DEF_SET = { gore: 2,  vmX: 0, vmY: 0, vmZ: 0, vmFov: 60, xStyle: 'classic', voicePack: 'classic', crouchKey: 'ctrl', voice: 1, sens: 1.6, fov: 90, vol: 0.6, xSize: 5, xGap: 0, xThick: 2, xOutline: 0.6, xColor: '#55ff55', xDyn: 0, xDot: 0, quality: 0, fps: 0, hand: 1, recoilHelp: 0, touchSens: 1, bright: 1, killcam: 1, replay: 0, padLayout: 'default', padInvert: 0, padDead: 0.16, padDeadOut: 0.02, padSensX: 1, padSensY: 1, padCurve: 1.7, padTrigFire: 0.15, padTrigAim: 0.15, padVibe: 1, tvSafe: -1, tvText: -1, gShadows: -1, gTex: -1, gPost: -1, gAO: -1, gRefl: -1, gAA: -1, gScale: 0, gDraw: -1, gCap: -1, fxDensity: 1, decalLife: 30, gyro: 0, gyroSens: 1, gyroInv: 0, tSize: 1, tAlpha: 1, tLefty: 0, haptics: 1, hudMin: 0, hitFx: 2 };
// what the page has downloaded so far (the performance box shows it): added up as files arrive, where the browser
// reports resource sizes. A file from another site without timing permission counts as a file of 0 bytes.
const assetStat = { bytes: 0, files: 0 };
try { if (typeof PerformanceObserver !== 'undefined') new PerformanceObserver((l) => { for (const e of l.getEntries()) { assetStat.files++; assetStat.bytes += e.encodedBodySize || e.transferSize || 0; } }).observe({ type: 'resource', buffered: true }); } catch (e) { /* not supported: the box says so */ assetStat.files = -1; }
const loadSet = () => { try { return Object.assign({}, DEF_SET, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { return { ...DEF_SET }; } };
const saveSet = (s) => { try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } };
// which sound a shot makes: a joke skin's own sound, else the gun's (knives: hit or miss)
const shotSound = (wid, skin, hit) => {
  if (wid === 'knife') return skinSound(skin, hit ? 'hit' : 'miss') || (hit ? 'stab' : 'knife');
  return skinSound(skin, 'fire') || wid;
};
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ---- positional synth sound (no audio files: every sound is generated, so nothing is copied) -------------------------
// Each gun has its own recipe (crack, body, low thump, length, tail) so they're told apart by ear the way you learn
// guns in the classic game; distance muffles and adds an echo tail. Joke skins swap in their own sounds.
const GUN_SND = {  // [crack Hz, body Hz, thump Hz, length s, loudness, tail]
  glock: [3600, 1900, 180, 0.12, 0.7, 0.2], usp: [0, 900, 120, 0.09, 0.35, 0.05], p2000: [3300, 1700, 170, 0.13, 0.75, 0.2], dualies: [3500, 1800, 170, 0.12, 0.75, 0.2],
  p250: [3200, 1600, 160, 0.14, 0.8, 0.22], tec9: [3800, 2000, 190, 0.11, 0.75, 0.2], fiveseven: [4200, 2300, 200, 0.12, 0.75, 0.22], cz75: [3700, 1900, 180, 0.11, 0.7, 0.2],
  deagle: [2600, 900, 90, 0.32, 1.25, 0.6], r8: [2400, 850, 80, 0.36, 1.3, 0.65],
  mac10: [4000, 2100, 160, 0.08, 0.7, 0.15], mp9: [4300, 2300, 170, 0.08, 0.7, 0.15], mp7: [3900, 2000, 150, 0.09, 0.75, 0.18], mp5: [0, 1100, 120, 0.08, 0.4, 0.06],
  ump: [3000, 1400, 120, 0.12, 0.85, 0.22], p90: [4500, 2500, 180, 0.07, 0.7, 0.14], bizon: [3800, 1800, 150, 0.09, 0.7, 0.16],
  nova: [2000, 700, 70, 0.4, 1.3, 0.6], xm1014: [2200, 800, 80, 0.32, 1.2, 0.5], sawedoff: [1800, 650, 65, 0.42, 1.35, 0.6], mag7: [2100, 750, 70, 0.38, 1.3, 0.55],
  m249: [2600, 1100, 90, 0.16, 1.05, 0.35], negev: [2800, 1200, 100, 0.13, 1.0, 0.3],
  galil: [2900, 1300, 110, 0.15, 0.95, 0.35], famas: [3100, 1400, 120, 0.14, 0.9, 0.32], ak47: [2500, 1000, 85, 0.2, 1.15, 0.45], m4a4: [3200, 1500, 110, 0.15, 1.0, 0.38],
  m4a1s: [0, 1000, 110, 0.1, 0.45, 0.08], sg553: [2800, 1200, 100, 0.17, 1.05, 0.4], aug: [3000, 1300, 105, 0.16, 1.0, 0.38],
  ssg08: [3400, 1500, 90, 0.3, 1.1, 0.7], awp: [2200, 700, 55, 0.55, 1.5, 1.1], g3sg1: [2600, 1000, 80, 0.26, 1.15, 0.6], scar20: [2700, 1050, 85, 0.25, 1.15, 0.6],
  zeus: null, knife: null,
};
// real recordings (snd/, browserdev/sndbuild.py: CC0 firearm library): each gun plays its calibre class; silenced guns
// keep the synthesised suppressed shot. Medium and up load close + far versions (the far one is the echo tail and the
// sound from across the map), Performance only the small close ones.
const GUN_CLASS = { glock: 'p9', p2000: 'p9', dualies: 'p9', p250: 'p9', tec9: 'p9', fiveseven: 'p9', cz75: 'p9', deagle: 'p45', r8: 'rev',
  mac10: 'smg', mp9: 'smg', mp7: 'smg', ump: 'smg', p90: 'smg', bizon: 'smg', nova: 'sg', xm1014: 'sg', sawedoff: 'sgp', mag7: 'sgp',
  m249: 'r556', negev: 'r556', galil: 'r556', famas: 'r556', m4a4: 'r556', sg553: 'r556', aug: 'r556', ak47: 'r762',
  ssg08: 'r308', g3sg1: 'r308', scar20: 'r308', awp: 'r338' };
const SND_FILES = ['p9', 'p45', 'rev', 'smg', 'r556', 'r762', 'r308', 'r338', 'sg', 'sgp'].flatMap((c) => [c + '_near', c + '_far'])
  .concat(['magout_r', 'magin_r', 'bolt_r', 'magout_p', 'magin_p', 'slide_p', 'pump', 'shell_in', 'clink1', 'clink2', 'clink3']);
// a spent case on the floor: the clink's pitch and brightness by what it lands on (dull on sand and dirt, bright on metal)
const CASE_SURF = { metal: [1.15, 1, 9000], cred: [1.1, 1, 8000], cblue: [1.1, 1, 8000], cgreen: [1.1, 1, 8000], corange: [1.1, 1, 8000], bus: [1.1, 1, 8000],
  wood: [0.8, 0.8, 3500], crate: [0.8, 0.8, 3500], darkwood: [0.8, 0.8, 3500], roof: [0.85, 0.8, 4000], fence: [0.85, 0.8, 4000],
  sand: [0.9, 0.35, 1400], dirt: [0.85, 0.35, 1300], grass: [0.85, 0.3, 1200], carpet: [0.8, 0.3, 1100], snow: [0.85, 0.25, 1000] };
const STEP_SND = { metal: [1800, 0.07, 'clank'], cred: [1500, 0.06, 'clank'], cblue: [1500, 0.06, 'clank'], cgreen: [1500, 0.06, 'clank'], corange: [1500, 0.06, 'clank'], bus: [1600, 0.06, 'clank'],
  wood: [600, 0.06, 'knock'], crate: [650, 0.06, 'knock'], darkwood: [550, 0.06, 'knock'], fence: [700, 0.05, 'knock'], roof: [600, 0.05, 'knock'],
  sand: [900, 0.07, 'soft'], dirt: [700, 0.07, 'soft'], grass: [800, 0.08, 'soft'], carpet: [500, 0.05, 'soft'] };
const MAX_LIVE = 48, VO_KEEP = 150;   // most recorded sounds at once; seconds of decoded speech kept (about 29 MB at 48 kHz, estimated)
function makeAudio(getVol) {
  let ctx = null, master = null, verb = null, mlp = null, occl = null, voOut = null, live = 0, thinF = null, ringO = null, ringG = null, ringV = 0, ringIdle = 0, mufK = 0, hurtK = 0, thinK = 0;
  const ensure = () => {
    if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); master = ctx.createGain(); mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 20000; thinF = ctx.createBiquadFilter(); thinF.type = 'highpass'; thinF.frequency.value = 10; thinF.Q.value = 0.5; master.connect(thinF); thinF.connect(mlp);   // thinF: the world loses its body for a moment after a kill up close (hurt.js); at 10 Hz it passes everything   // mlp: the world goes muffled (dying, memories)
      // everything ends in a limiter: a full firefight plus a grenade used to add up past full scale and crackle
      let end = ctx.destination; if (ctx.createDynamicsCompressor) { const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 9; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.18; lim.connect(ctx.destination); end = lim; }
      mlp.connect(end); voOut = ctx.createGain(); voOut.connect(end);   // voOut: recorded speech follows the volume setting but skips the muffle, so story lines stay clear in those scenes
      // a cheap echo for far shots: a feedback delay through a lowpass
      verb = ctx.createDelay(1); verb.delayTime.value = 0.13; const fb = ctx.createGain(); fb.gain.value = 0.35; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      verb.connect(lp); lp.connect(fb); fb.connect(verb); lp.connect(master); }
    if (ctx.state !== 'running' && ctx.state !== 'closed') { try { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not allowed yet */ } }   // 'suspended', and iOS's 'interrupted' after a call or an app switch
    master.gain.value = getVol(); voOut.gain.value = getVol(); loadSamples(); return ctx; };
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, ensure, { passive: true });   // a touch only counts as 'the player allowed sound' on release, so those events unlock too
  // hidden (another tab, the console's home screen): the sound engine stops with the picture, unless an online match
  // is on (a host's match runs on in the background and its players may be talking). Back in view it starts again.
  let bgKeep = false;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ensure(); else if (document.hidden && !bgKeep && ctx && ctx.state === 'running' && ctx.suspend) { try { const r = ctx.suspend(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* closed */ } } });   // back from another app
  let noiseBuf = null;
  const noise = () => { if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s; };
  let far = 0;  // 0 near .. 1 far (set by at())
  let sTier = 'hi', sLoaded = '', indoorAt = null; const bufs = new Map();
  const loadSamples = () => { if (!ctx || sLoaded === sTier) return; sLoaded = sTier; bufs.clear(); const t = sTier;
    for (const n of SND_FILES) { if (t === 'lo' && n.endsWith('_far')) continue;
      fetch('snd/' + t + '/' + n + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? ctx.decodeAudioData(b) : null)).then((buf) => { if (buf && sLoaded === t) bufs.set(n, buf); }).catch(() => {}); } };
  const sample = (n, v, pan, { rate = 1, lp = 0, wet = 0, delay = 0 } = {}) => { const b = bufs.get(n); if (!b) return false;
    if (live >= MAX_LIVE && v < 0.3) return true;   // a very busy moment: the quiet far-off sounds are the ones left out
    const s0 = ctx.createBufferSource(), g = ctx.createGain(); s0.buffer = b; live++; s0.onended = () => { live--; }; s0.playbackRate.value = rate; g.gain.value = v; s0.connect(g);
    let node = g; if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; g.connect(f); node = f; }
    node.connect(out(pan, wet)); s0.start(ctx.currentTime + delay); return true; };
  // a recorded shot: the close recording fading into the far one with distance (muffled by out()), its tail through the
  // echo under a roof or far off; small random pitch so a burst never sounds like one sample looped
  const shotSample = (wid, v, p) => { const c = GUN_CLASS[wid]; if (!c || !bufs.get(c + '_near')) return false;
    const r = 0.96 + Math.random() * 0.08, room = indoorAt ? indoorAt() : 0, wet = Math.min(0.9, far * 0.8 + room * 0.6), farB = bufs.get(c + '_far');
    sample(c + '_near', v * (farB ? 1 - far * 0.85 : 1) * 1.1, p, { rate: r, wet: room * 0.35 });
    if (farB) sample(c + '_far', v * (0.18 + far * 0.75 + room * 0.25), p, { rate: r, wet });
    return true; };
  const FOLEY_FB = { magout_p: 'magout', magin_p: 'magin', slide_p: 'bolt', magout_r: 'magout', magin_r: 'magin', bolt_r: 'bolt', pump: 'bolt', shell_in: 'shell' };
  const foley = (n, v, p, extra) => {
    if (n === 'case') { const m = CASE_SURF[extra] || [1, 0.7, 6000]; return sample('clink' + (1 + Math.floor(Math.random() * 3)), v * 0.55 * m[1], p, { rate: m[0] * (0.9 + Math.random() * 0.25) * (extra === 'shell' ? 0.6 : 1), lp: m[2] }); }
    if (n === 'magout') n = 'magout_r'; else if (n === 'magin') n = 'magin_r'; else if (n === 'bolt') n = 'bolt_r'; else if (n === 'shell') n = 'shell_in';
    return FOLEY_FB[n] ? sample(n, v * 1.2, p) : false; };
  const out = (pan, wet = 0) => { const g = ctx.createGain(); let n = g; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000 - far * 15000; g.connect(lp);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; lp.connect(p); p.connect(master); if (wet) { const w = ctx.createGain(); w.gain.value = wet; p.connect(w); w.connect(verb); } } else lp.connect(master);
    return n; };
  const burst = (dur, freq, vol, pan, q = 0.7, type = 'lowpass', delay = 0, wet = 0) => { const s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + delay; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f); f.connect(g); g.connect(out(pan, wet)); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05); };
  const tone = (type, f0, f1, dur, vol, pan, delay = 0, wet = 0, vib = 0) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.setValueAtTime(f0 * 0.35, t); lg.gain.exponentialRampToValueAtTime(1, t + dur); l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(out(pan, wet)); o.start(t); o.stop(t + dur + 0.05); };
  const gun = (r, v, p) => { const [crack, body, thump, len, loud, tail] = r, V = v * loud;
    if (crack) burst(0.025, crack, V * 0.9, p, 0.8, 'highpass');
    burst(len, body, V, p, 0.9, 'lowpass', 0, tail * (0.3 + far));
    tone('sine', thump * 2.2, thump, len * 0.9, V * 0.55, p);
    if (tail > 0.3) burst(tail, body * 0.6, V * 0.25 * (0.4 + far), p, 0.5, 'lowpass', len * 0.6, 0.4); };
  // a vowel from a buzzing source through moving formant filters: cheap speech-like noises with no audio files
  const vox = (delay, dur, f0a, f0b, fm, vol, pan) => {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(), dst = out(pan);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0a, t); o.frequency.exponentialRampToValueAtTime(f0b, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fm.forEach(([a, b], i) => { const f = ctx.createBiquadFilter(), fg = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 9; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + dur * 0.8); fg.gain.value = [1, 0.7, 0.35][i] || 0.3; o.connect(f); f.connect(fg); fg.connect(g); });
    g.connect(dst); o.start(t); o.stop(t + dur + 0.05);
  };
  const wub = (v, p) => {   // a dubstep wobble: a low saw through a lowpass swept by an LFO
    const t = ctx.currentTime, o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), l = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
    o.type = o2.type = 'sawtooth'; o.frequency.value = 55; o2.frequency.value = 55.6; f.type = 'lowpass'; f.Q.value = 12; f.frequency.value = 500; l.frequency.value = 6; lg.gain.value = 420;
    l.connect(lg); lg.connect(f.frequency); o.connect(f); o2.connect(f); f.connect(g); g.gain.setValueAtTime(v * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1); g.connect(out(p));
    [o, o2, l].forEach((x) => { x.start(t); x.stop(t + 1.15); });
  };
  const SND = {
    // story sounds
    key: (v, p) => { tone('sine', 697, 697, 0.16, v * 0.12, p); tone('sine', 1209, 1209, 0.16, v * 0.1, p); },   // a phone key (the tone for 1): the long call's "press one"
    // a round landing, by what it landed on (fx2.js SURFACE.snd): stone cracks, metal rings, wood knocks, soil thumps, cloth and water barely speak
    impact: (v, p, k) => { const r = 0.9 + Math.random() * 0.2;
      if (k === 'metal') { tone('triangle', 2100 * r, 1500 * r, 0.09, v * 0.2, p); burst(0.03, 4200, v * 0.4, p, 4, 'bandpass'); }
      else if (k === 'wood') { burst(0.05, 900 * r, v * 0.55, p, 2.2, 'bandpass'); tone('sine', 260 * r, 140, 0.06, v * 0.3, p); }
      else if (k === 'glass' || k === 'tile') { burst(0.05, 5600 * r, v * 0.4, p, 3, 'highpass'); tone('triangle', 3200 * r, 2600, 0.05, v * 0.1, p, 0.01); }
      else if (k === 'dirt') { burst(0.07, 420 * r, v * 0.55, p, 1); }
      else if (k === 'soft') { burst(0.05, 700 * r, v * 0.3, p, 1); }
      else if (k === 'water') { burst(0.12, 1800 * r, v * 0.4, p, 1.2, 'bandpass'); tone('sine', 520 * r, 240, 0.1, v * 0.15, p); }
      else { burst(0.045, 2400 * r, v * 0.5, p, 1.6, 'bandpass'); burst(0.08, 700, v * 0.25, p, 1, 'lowpass', 0.01); } },
    glass: (v, p) => { burst(0.25, 5200, v * 0.5, p, 2, 'highpass'); for (let k = 0; k < 5; k++) tone('triangle', 2400 + k * 700, 1800 + k * 600, 0.12, v * 0.08, p, k * 0.03); },
    punch: (v, p) => { burst(0.12, 300, v * 0.9, p, 0.8); tone('sine', 110, 50, 0.16, v * 0.6, p); },
    heartbeat: (v) => { tone('sine', 70, 40, 0.18, v * 0.7, 0); tone('sine', 66, 38, 0.16, v * 0.5, 0, 0.26); },
    pickup: (v, p) => { tone('triangle', 660, 990, 0.09, v * 0.25, p); tone('triangle', 990, 1320, 0.1, v * 0.2, p, 0.07); },
    heal: (v) => { for (let k = 0; k < 4; k++) tone('sine', 523 * Math.pow(1.26, k), 523 * Math.pow(1.26, k), 0.5, v * 0.12, 0, k * 0.07); burst(0.4, 3000, v * 0.12, 0, 0.6, 'bandpass'); },
    unlock: (v) => { for (let k = 0; k < 5; k++) tone('triangle', 392 * Math.pow(1.19, k), 392 * Math.pow(1.19, k), 0.4, v * 0.14, 0, k * 0.09); },
    wind: (v) => burst(1.6, 700, v * 0.25, 0, 0.5, 'bandpass'),
    step: (v, p, m) => { const [f, d, k] = STEP_SND[m] || [1100, 0.05, 'hard']; burst(d, f, v * (k === 'soft' ? 0.35 : 0.45), p, k === 'clank' ? 6 : 1.2, k === 'clank' ? 'bandpass' : 'lowpass'); if (k === 'clank') tone('triangle', f * 1.3, f, 0.08, v * 0.12, p); if (k === 'knock') tone('sine', 180, 120, 0.06, v * 0.25, p); },
    land: (v, p) => { burst(0.1, 500, v * 0.55, p); tone('sine', 120, 60, 0.1, v * 0.3, p); },
    knife: (v, p) => burst(0.13, 5200, v * 0.4, p, 2, 'highpass'), stab: (v, p) => { burst(0.08, 2400, v * 0.6, p, 1); tone('sine', 300, 120, 0.08, v * 0.3, p); },
    zeus: (v, p) => { tone('sawtooth', 1800, 200, 0.35, v * 0.35, p, 0, 0, 40); burst(0.3, 6000, v * 0.4, p, 1, 'highpass'); },
    pin: (v) => { tone('triangle', 2400, 3100, 0.04, v * 0.22, 0); burst(0.03, 5200, v * 0.25, 0, 3, 'highpass'); },   // the pin and spoon
    hit: (v) => { burst(0.05, 1800, v * 0.8, 0, 1.5, 'bandpass'); tone('sine', 240, 110, 0.07, v * 0.5, 0); tone('square', 1900, 1700, 0.025, v * 0.22, 0); },   // the body-hit thud with a clear tick on top
    head: (v) => { tone('square', 2600, 2400, 0.05, v * 0.25, 0); tone('sine', 4200, 3900, 0.14, v * 0.2, 0); burst(0.05, 3000, v * 0.3, 0, 3, 'bandpass'); },
    armor: (v) => { tone('triangle', 1500, 1200, 0.06, v * 0.25, 0); burst(0.04, 2500, v * 0.3, 0, 4, 'bandpass'); },
    hurt: (v) => { burst(0.12, 900, v * 0.6, 0); tone('sine', 160, 90, 0.12, v * 0.3, 0); },
    magout: (v, p) => { tone('square', 900, 700, 0.025, v * 0.18, p); burst(0.03, 2500, v * 0.25, p, 3, 'bandpass'); },
    magin: (v, p) => { tone('square', 700, 500, 0.03, v * 0.2, p); burst(0.04, 1800, v * 0.3, p, 3, 'bandpass', 0.03); },
    bolt: (v, p) => { burst(0.05, 3000, v * 0.3, p, 2, 'bandpass'); tone('square', 1200, 900, 0.02, v * 0.15, p, 0.06); burst(0.05, 2200, v * 0.3, p, 2, 'bandpass', 0.09); },
    shell: (v, p) => { burst(0.05, 1500, v * 0.3, p, 2, 'bandpass'); tone('triangle', 500, 400, 0.04, v * 0.2, p, 0.04); },
    empty: (v) => tone('square', 1800, 1800, 0.02, v * 0.2, 0), deploy: (v) => { burst(0.05, 2500, v * 0.2, 0, 2, 'bandpass'); tone('square', 500, 650, 0.03, v * 0.12, 0, 0.04); },
    beep: (v, p) => tone('square', 1900, 1900, 0.07, v * 0.25, p), planted: (v) => { for (let k = 0; k < 4; k++) tone('square', 1900, 1900, 0.05, v * 0.2, 0, k * 0.1); },
    plantbeep: (v) => tone('square', 1400, 1400, 0.04, v * 0.15, 0), defusing: (v) => burst(0.06, 2600, v * 0.25, 0, 3, 'bandpass'),
    defused: (v) => { tone('sine', 700, 1400, 0.4, v * 0.35, 0); }, explode: (v, p) => { burst(2.2, 380, v * 1.9, p, 0.5, 'lowpass', 0, 0.6); tone('sine', 65, 22, 1.6, v * 0.9, p); burst(0.3, 3000, v * 0.6, p, 0.5, 'highpass'); },
    he: (v, p) => { burst(1.1, 600, v * 1.5, p, 0.6, 'lowpass', 0, 0.5); tone('sine', 85, 28, 0.8, v * 0.7, p); burst(0.08, 4000, v * 0.5, p, 0.5, 'highpass'); },
    flash: (v, p) => { burst(0.2, 5000, v * 0.9, p, 1, 'highpass'); burst(0.25, 900, v * 0.7, p); }, ring: (v) => tone('sine', 3300, 3200, 3, v * 0.1, 0),
    smoke: (v, p) => burst(1.8, 800, v * 0.45, p, 0.4), fire: (v, p) => { burst(0.9, 1600, v * 0.55, p); burst(0.2, 3000, v * 0.4, p, 1, 'highpass'); }, bounce: (v, p) => { tone('square', 700, 500, 0.03, v * 0.25, p); burst(0.03, 2000, v * 0.2, p, 2, 'bandpass'); },
    buy: (v) => { tone('square', 700, 700, 0.04, v * 0.2, 0); tone('square', 1050, 1050, 0.05, v * 0.2, 0, 0.05); }, round: (v) => { tone('triangle', 440, 440, 0.12, v * 0.25, 0); tone('triangle', 660, 660, 0.18, v * 0.25, 0, 0.13); },
    win: (v) => [523, 659, 784, 1046].forEach((f, k) => tone('triangle', f, f, 0.22, v * 0.22, 0, k * 0.12)), lose: (v) => [392, 330, 262].forEach((f, k) => tone('triangle', f, f * 0.98, 0.25, v * 0.22, 0, k * 0.15)),
    tick: (v) => tone('square', 2400, 2400, 0.012, v * 0.15, 0), reveal: (v) => [660, 880].forEach((f, k) => tone('triangle', f, f, 0.2, v * 0.3, 0, k * 0.1)),
    rare: (v) => [523, 659, 784, 1046, 1318].forEach((f, k) => tone('triangle', f, f, 0.3, v * 0.35, 0, k * 0.09)), radio: (v) => { burst(0.08, 3000, v * 0.2, 0, 3, 'bandpass'); tone('square', 1200, 1200, 0.03, v * 0.15, 0); },
    // ---- the joke skins ----
    wetslap: (v, p) => { burst(0.11, 1100, v * 1.0, p, 1.8, 'bandpass'); tone('sine', 190, 55, 0.14, v * 0.7, p); burst(0.09, 700, v * 0.6, p, 1.4, 'bandpass', 0.04); burst(0.16, 2600, v * 0.35, p, 3, 'bandpass', 0.06); tone('sine', 420, 140, 0.09, v * 0.25, p, 0.05, 0, 40); burst(0.06, 4200, v * 0.2, p, 4, 'bandpass', 0.12); },
    doing: (v, p) => { tone('sine', 140, 300, 0.9, v * 0.55, p, 0, 0, 26); tone('triangle', 280, 600, 0.7, v * 0.18, p, 0.02, 0, 26); burst(0.07, 900, v * 0.35, p, 1.6, 'bandpass'); },
    squelch: (v, p) => { burst(0.13, 800 + Math.random() * 500, v * 0.7, p, 2.2, 'bandpass'); burst(0.1, 2600, v * 0.3, p, 3.5, 'bandpass', 0.05); tone('sine', 260, 90, 0.11, v * 0.3, p, 0.02, 0, 30); },
    pewpew: (v, p) => { const r = 0.92 + Math.random() * 0.16; burst(0.018, 900, v * 0.5, p, 1.2, 'bandpass'); vox(0.012, 0.2, 230 * r, 150 * r, [[320, 360], [2300, 850], [2900, 2400]], v * 0.9, p); },   // a guy going "pew!"
    airhorn: (v, p) => { [[0, 0.16], [0.21, 0.11], [0.36, 0.62]].forEach(([d, l]) => [466, 554, 698].forEach((f) => tone('sawtooth', f, f * 0.985, l, v * 0.16, p, d))); },
    hitmarker: (v) => { tone('square', 3200, 3000, 0.02, v * 0.25, 0); burst(0.03, 6000, v * 0.4, 0, 2, 'highpass'); },
    wow: (v, p) => vox(0, 0.62, 190, 130, [[750, 420], [1150, 800], [2600, 2500]], v * 0.8, p),
    wub: (v, p) => wub(v, p),
    fart: (v, p) => { const f = 70 + Math.random() * 50; tone('sawtooth', f * 1.3, f, 0.5, v * 0.45, p, 0, 0, 28); burst(0.45, 300, v * 0.35, p, 2, 'lowpass'); },
    squirt: (v, p) => { burst(0.35, 3200, v * 0.55, p, 1.5, 'bandpass'); burst(0.25, 5000, v * 0.3, p, 1, 'highpass', 0.05); },
    boing: (v, p) => tone('sine', 120, 380, 0.5, v * 0.5, p, 0, 0, 16),
    squeak: (v, p) => { tone('sawtooth', 900, 1700, 0.18, v * 0.3, p, 0, 0, 30); tone('sawtooth', 1700, 700, 0.25, v * 0.3, p, 0.17, 0, 30); },
    squish: (v, p) => { burst(0.15, 600, v * 0.7, p, 2, 'lowpass'); tone('sine', 220, 70, 0.15, v * 0.4, p); },
    fwoop: (v, p) => { tone('sine', 250, 950, 0.18, v * 0.5, p); burst(0.12, 1200, v * 0.4, p, 2, 'bandpass', 0.1); },
    crunch: (v, p) => { for (let k = 0; k < 4; k++) burst(0.03, 2500 + k * 300, v * 0.45, p, 2, 'bandpass', k * 0.03); },
    flop: (v, p) => { burst(0.12, 800, v * 0.8, p, 1.4, 'bandpass'); tone('sine', 130, 60, 0.12, v * 0.5, p); burst(0.08, 500, v * 0.4, p, 1, 'lowpass', 0.07); },
    whoosh: (v, p) => burst(0.2, 1800, v * 0.35, p, 1.5, 'bandpass'),
    whizz: (v, p) => { burst(0.16, 2600, v * 0.3, p, 3, 'bandpass'); tone('sawtooth', 1900, 700, 0.16, v * 0.05, p); },   // a ricochet going past: a falling buzz
    ricochet: (v, p) => { tone('sine', 3400 + Math.random() * 800, 1400, 0.28, v * 0.16, p, 0, 0, 18); burst(0.04, 5000, v * 0.2, p, 2, 'highpass'); },
    shimmer: (v, p) => { [880, 1320, 1760, 2640, 1980].forEach((f, k) => tone('sine', f, f * 1.01, 0.9 - k * 0.1, v * 0.16, p, k * 0.07)); tone('sine', 110, 55, 1.2, v * 0.35, p); burst(0.6, 6000, v * 0.12, p, 1, 'highpass', 0.05); },
  };
  Object.assign(SND, hurtSounds({ ctx: () => ctx, noise, out, vox }));   // breath, the voice of someone hit (hurt.js)
  const setMuf = (tc) => mlp.frequency.setTargetAtTime(20000 * Math.pow(0.012, Math.max(mufK, hurtK)), ctx.currentTime, tc);   // the story's mood and a hit's dulled hearing share the one filter: the duller of the two
  // the announcer and radio voice: the browser's own text-to-speech (works offline with system voices)
  // Each speaker keeps one English system voice (picked by name, so the squad sound different from each other and from
  // the announcer). A story line ('scene') cuts off whatever was playing; the announcer and radio only speak when no
  // scene line is talking, and queue behind each other instead of cutting each other off.
  let voices = [], sceneTalk = 0;
  const loadVoices = () => { try { const all = speechSynthesis.getVoices(); const en = all.filter((v) => /^en[-_]/i.test(v.lang) || /^en$/i.test(v.lang)); voices = en.length ? en : all; } catch (e) { voices = []; } };
  try { if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; setInterval(() => { try { if (speechSynthesis.speaking && speechSynthesis.paused) speechSynthesis.resume(); } catch (e) { /* gone */ } }, 4000); } } catch (e) { /* no speech */ }
  const voiceFor = (who) => { if (!voices.length) loadVoices(); if (!voices.length) return null; let h = 7; for (const c of String(who || 'announcer')) h = (h * 31 + c.charCodeAt(0)) >>> 0; const pref = voices.filter((v) => /Google|Microsoft|Daniel|Alex|Samantha|Fred|Arthur|Aaron|Karen/i.test(v.name)); const pool = pref.length >= 2 ? pref : voices; return pool[h % pool.length]; };
  // recorded voices (voicebuild.py: a neural voice per character): every scripted line has a real recording in vo/;
  // the browser's text-to-speech is only the fallback (players' typed radio chat, or before the index has loaded)
  let VO = null, voNode = null, voUntil = 0, voSeq = 0;
  const voBufs = budgetCache(VO_KEEP);   // decoded speech kept in memory, in seconds; older lines are decoded again if replayed (their files stay in the browser's cache)
  try { fetch('vo/index.json').then((r) => (r.ok ? r.json() : null)).then((d) => { VO = d; }).catch(() => {}); } catch (e) { /* offline */ }
  const voGet = (id) => { let p = voBufs.get(id); if (!p) { p = fetch('vo/' + id + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? ctx.decodeAudioData(b) : null)).then((buf) => { if (buf) voBufs.cost(id, buf.duration); else voBufs.delete(id); return buf; }).catch(() => { voBufs.delete(id); return null; }); voBufs.set(id, p, 0); } return p; };
  const voSay = (text, o) => {
    const id = VO && VO[(o.who || 'announcer:classic') + '|' + text]; if (!id || !ensure()) return false;
    const scene = !!o.scene, now = performance.now();
    if (!scene && (now < voUntil || now < sceneTalk)) return true;   // someone is talking: the line is skipped (it was recorded, so never robot-voiced)
    if (scene) { try { if (voNode) voNode.stop(); } catch (e) { /* ended */ } try { speechSynthesis.cancel(); } catch (e) { /* none */ } }
    voUntil = now + 400 + text.length * 60;   // until the clip reports its real length
    const mine = ++voSeq;
    voGet(id).then((buf) => {
      if (!buf || mine !== voSeq) return;   // a newer line started while this one was still downloading: it stays silent instead of talking over it
      const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; g.gain.value = 1.25;   // master already carries the volume setting
      src.connect(g); g.connect(voOut); src.start(); voNode = src;
      voUntil = performance.now() + buf.duration * 1000 + 150; if (scene) sceneTalk = voUntil;
    });
    return true;
  };
  const say = (text, pitch = 0.75, rate = 1.05, o = {}) => { try {
    if (getVol() <= 0 || !text) return;
    if (voSay(text, o)) return;
    if (!window.speechSynthesis) return;
    const scene = !!o.scene; if (!scene && (performance.now() < sceneTalk || (speechSynthesis.speaking && o.noQueue))) return;
    const u = new SpeechSynthesisUtterance(text); u.volume = Math.min(1, getVol() * 1.3); u.pitch = pitch; u.rate = rate; const v = voiceFor(o.who); if (v) u.voice = v;
    if (scene) { speechSynthesis.cancel(); sceneTalk = performance.now() + 900 + text.length * 70; }
    speechSynthesis.speak(u);
  } catch (e) { /* no voices */ } };
  return {
    background: (keep) => { bgKeep = !!keep; },
    wake: () => ensure(),   // the first controller press starts the sound (browsers only allow audio after an input)
    play(name, vol = 1, pan = 0, extra) { if (!ensure()) return; far = 0; try { const pp = Math.max(-1, Math.min(1, pan)); if (GUN_SND[name]) { if (!shotSample(name, vol, pp)) gun(GUN_SND[name], vol, pp); } else if (!foley(name, vol, pp, extra)) { const fb = SND[name] ? name : FOLEY_FB[name] || (name === 'case' ? 'shell' : null); if (fb && SND[fb]) SND[fb](vol, pp, extra); } } catch (e) { /* audio busy */ } },
    setTier(t) { sTier = t === 'lo' ? 'lo' : 'hi'; if (ctx) loadSamples(); },
    indoor(fn) { indoorAt = fn; },   // () => 0 open sky .. 1 under a roof, at the listener
    samples: () => [...bufs.keys()],
    at(name, x, y, z, cam, range = 60, extra) {  // positional: volume by distance, pan by angle, muffled when far
      if (!ensure()) return;
      const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dy(y, cam), dz); if (d > range) return;
      const ang = Math.atan2(-dx, -dz) - cam.rotation.y, side = Math.sin(ang), behind = Math.cos(ang) < -0.3;
      let wall = false; try { wall = d > 2 && !!occl && !occl(x, y, z, cam.position); } catch (e) { wall = false; }
      far = Math.min(1, d / range + (wall ? 0.55 : 0) + (behind ? 0.12 : 0));   // through a wall: dull and quieter; behind you: a bit duller
      try { const v = Math.max(0.05, 1 - d / range) ** 1.3 * (wall ? 0.55 : 1), p = Math.max(-1, Math.min(1, -side * 0.8)); if (GUN_SND[name]) { if (!shotSample(name, v, p)) gun(GUN_SND[name], v, p); } else if (!foley(name, v, p, extra)) { const fb = SND[name] ? name : FOLEY_FB[name] || (name === 'case' ? 'shell' : null); if (fb && SND[fb]) SND[fb](v, p, extra); } } catch (e) { /* audio busy */ }
      far = 0;
    },
    say,
    talking: () => performance.now() < voUntil,   // a recorded line is being spoken (or fetched)
    warm(text, who) { const id = VO && VO[(who || 'announcer:classic') + '|' + text]; if (id && ctx) voGet(id); },   // download and decode ahead of time
    occlude(fn) { occl = fn; },   // (x, y, z, listener) -> true when the listener can see the spot
    ctx: () => ensure(), bus: () => (ensure(), master),
    muffle(k) { if (!ensure()) return; mufK = Math.max(0, Math.min(1, k)); setMuf(0.35); },   // 0 clear .. 1 underwater
    // hit and kill (hurt.js, every frame; never starts the sound engine by itself): hearing dulled 0..1, the ringing tone's
    // gain (capped here whatever is asked; it follows the volume setting and skips the muffle), the world thinned 0..1
    hurt(muf, ring, thin) { if (!ctx || !mlp) return; muf = Math.max(0, Math.min(1, muf || 0)); ring = Math.max(0, Math.min(RING_CAP, ring || 0)); thin = Math.max(0, Math.min(1, thin || 0));
      try {
        if (Math.abs(muf - hurtK) > 0.01 || (muf === 0 && hurtK !== 0)) { hurtK = muf; setMuf(0.06); }
        if (Math.abs(thin - thinK) > 0.01 || (thin === 0 && thinK !== 0)) { thinK = thin; thinF.frequency.setTargetAtTime(10 + 890 * thin * thin, ctx.currentTime, 0.08); }
        if (ring > 0.0004 && !ringO) { ringO = ctx.createOscillator(); ringG = ctx.createGain(); ringO.type = 'sine'; ringO.frequency.value = 3950; ringG.gain.value = 0; ringO.connect(ringG); ringG.connect(voOut); ringO.start(); ringV = 0; }
        if (ringG && (Math.abs(ring - ringV) > 0.0004 || (ring === 0 && ringV !== 0))) { ringV = ring; ringG.gain.setTargetAtTime(ring, ctx.currentTime, 0.05); }
        if (ringO) { ringIdle = ring > 0 ? 0 : ringIdle + 1; if (ringIdle > 600) { ringO.stop(); ringG.disconnect(); ringO = ringG = null; ringIdle = 0; } }   // silent for ten seconds: the tone's oscillator is let go
      } catch (e) { /* audio busy */ } },
    selfTest() { if (!ensure()) return ['no audio']; const bad = []; for (const [k, f] of Object.entries(SND)) { try { f(0.001, 0, 'metal'); } catch (e) { bad.push(k + ': ' + e.message); } } for (const [k, r] of Object.entries(GUN_SND)) if (r) { try { gun(r, 0.001, 0); } catch (e) { bad.push(k + ': ' + e.message); } } return bad; },
  };
}
const dy = (y, cam) => y - cam.position.y;

// ======================================================================================================================
// the match renderer, with fallbacks: the best settings first, then plainer ones (no MSAA, default GPU, then whatever the
// browser will give even on a slow or blocklisted GPU), so the game starts wherever WebGL exists at all
function makeRenderer(P) {
  const tries = [{ antialias: P.msaa > 0, powerPreference: 'high-performance' }, { antialias: false, powerPreference: 'default' },
    { antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false, depth: true, stencil: false }];
  for (const o of tries) { try { const r = new THREE.WebGLRenderer(o); if (r.getContext()) return r; } catch (e) { /* next */ } }
  return null;
}
function webglHelp() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;z-index:999;display:grid;place-items:center;background:#0b0e13;color:#eef;font:16px system-ui;padding:24px;text-align:center';
  d.innerHTML = '<div style="max-width:560px"><h2 style="margin:0 0 12px">KYS:GO couldn\'t start 3D graphics</h2><p>Your browser didn\'t give the game a WebGL graphics context. Usually one of these fixes it:</p>' +
    '<ol style="text-align:left;line-height:1.6"><li>Reload the page (Ctrl+F5).</li><li>Close other tabs with games, maps or 3D in them.</li>' +
    '<li>Chrome / Edge: Settings → System → turn on <b>Use graphics acceleration when available</b>, then restart the browser.</li>' +
    '<li>Update your graphics driver or browser.</li></ol><button id="whelp" style="margin-top:14px;padding:10px 18px;border:0;border-radius:8px;background:#f2a33a;font-weight:800">Try again</button></div>';
  document.body.appendChild(d); d.querySelector('#whelp').onclick = () => location.reload();
}
export default function start({ cfg, E, N, smoke }) {
  injectCss();
  // installable app (Android / PC: Chrome or Edge install it; iPhone: Add to Home Screen): manifest, icon, offline cache
  // (a preview copy on the same site is never installed and never gets a service worker: tools/preview builds it without sw.js)
  if (!smoke && !cfg.preview) {
    try { if (!document.querySelector('link[rel=manifest]')) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.json'; document.head.appendChild(l); } } catch (e) { /* no head */ }
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });
    // appshell.js: the service worker and its safe-moment updates, iPhone icons / launch screens / status bar, the
    // iPhone install screen and moving saves from Safari into the app (a preview never loads it: tools/preview leaves it out)
    if (location.protocol !== 'file:') import('./appshell.js').then((m) => m.boot({ cfg, toast: (t) => toast(t) })).catch(() => {});
  }
  let S = loadSet();
  applyTv(S);   // TV-safe margin and couch-distance text (consoles by default) from the first screen, not from the first match
  const profile = new Profile(cfg);
  if (profile.signedIn) profile.sync();
  const audio = makeAudio(() => S.vol);
  const toast = (t) => { const d = document.createElement('div'); d.className = 'cs'; d.textContent = t; d.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:400;background:#151b24;border:1px solid #2c3442;padding:10px 16px;border-radius:8px;font-weight:700'; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); };
  if (profile.justConfirmed) setTimeout(() => toast('Email confirmed. You\'re signed in.'), 900);
  // map tiles: a real 3D shot of the map (rendered once, cached), the flat plan meanwhile or without WebGL
  const mapShots = new Map();
  let shotR = null, shotIdle = 0;
  const mapShot = (id) => {
    if (mapShots.has(id)) return mapShots.get(id);
    try {
      if (!shotR) { shotR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); shotR.setPixelRatio(1); shotR.setSize(440, 260, false); }
      const sc = new THREE.Scene(), Wd = buildWorld(E, MAPS[id], sc, 1, { bakeK: 2, aniso: 4 }), B = Wd.B;
      dressScene(sc, B, false);
      for (const pr of B.props) Wd.group.add(makeProp({ ...pr, y: Wd.H(Math.floor(pr.x), Math.floor(pr.z)), fit: roomAbove(Wd, pr) }));
      const site = Object.values(B.sites)[0] || [0, 0, B.w, B.d], tx = (site[0] + site[2]) / 2, tz = (site[1] + site[3]) / 2;
      const cam = new THREE.PerspectiveCamera(48, 440 / 260, 0.5, 400), span = Math.max(B.w, B.d);
      cam.position.set(tx + span * 0.32, span * 0.42, tz + span * 0.42); cam.lookAt(tx, 0, tz);
      shotR.render(sc, cam);
      const url = shotR.domElement.toDataURL('image/jpeg', 0.85);
      Wd.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); if (Wd.dispose) Wd.dispose();
      mapShots.set(id, url); clearTimeout(shotIdle); shotIdle = setTimeout(() => { try { if (shotR) { shotR.dispose(); shotR.forceContextLoss(); } } catch (e) { /* gone */ } shotR = null; }, 4000);   // give the context back when idle
      return url;
    } catch (e) { try { if (shotR) shotR.dispose(); } catch (e2) { /* gone */ } shotR = null; return null; }   // not cached: tried again next time
  };
  const mapPreview = (c, id) => {
    flatPreview(c, id);
    setTimeout(() => { const url = mapShot(id); if (!url || !c.isConnected) return; const im = new Image(); im.onload = () => c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.src = url; }, 30);
  };
  const flatPreview = (c, id) => {
    const B = MAPS[id].build(), g = c.getContext('2d'), sx = c.width / B.w, sz = c.height / B.d, s = Math.min(sx, sz);
    g.fillStyle = '#0b0e13'; g.fillRect(0, 0, c.width, c.height);
    const ox = (c.width - B.w * s) / 2, oz = (c.height - B.d * s) / 2;
    for (let z = 0; z < B.d; z++) for (let x = 0; x < B.w; x++) { const i = z * B.w + x; if (B.flag[i] === 2 || B.flag[i] === 3) { g.fillStyle = B.flag[i] === 3 ? '#c43' : `hsl(35,${20 + B.h[i] * 5}%,${44 + B.h[i] * 6}%)`; g.fillRect(ox + x * s, oz + z * s, Math.ceil(s), Math.ceil(s)); } }
    g.fillStyle = '#ff6a4a'; g.font = 'bold 13px system-ui'; for (const [n, r] of Object.entries(B.sites)) g.fillText(n, ox + (r[0] + r[2]) / 2 * s - 4, oz + (r[1] + r[3]) / 2 * s + 4);
  };
  const cmapOf = (id) => (MAPS[id] && MAPS[id].custom ? MAPS[id].def : undefined);
  try { registerLocal(); } catch (e) { /* no saved maps */ }
  let menu = null;
  // Play: the loading card goes up first and gets a frame drawn before the map is built (that build holds the page for
  // seconds on a console); story missions have their own chapter card
  const playWithCard = (o) => { const lc = o && !o.story && !o.smoke ? loadingCard({ THREE, title: cfg.title || 'KYS:GO', map: (MAPS[o.map] || {}).name || '', mode: (MODES[o.mode] || {}).name || '', first: o.host ? '' : 'Connecting to the host…' }) : null;
    if (!lc) return runMatch(o); requestAnimationFrame(() => setTimeout(() => { try { runMatch({ ...o, lc }); } catch (e) { lc.close(); throw e; } }, 0)); };
  const showMenu = () => { if (app.setSafe) app.setSafe(true);   // the menu: a safe moment to switch to a downloaded update (appshell.js)
    menu = new Menu(cfg, profile, { play: (o) => { menu.hide(); playWithCard(o); }, lobbies: (fn) => N.lobbyBrowser(cfg.id, fn), toast, audio, sound: (n) => audio.play(n), mapPreview, settings: () => S, saveSettings: (s) => { S = s; saveSet(s); applyTv(s); const fx = window.__cs && window.__cs.cfx; if (fx) { fx.setGore(S.gore ?? 2); fx.setFx({ density: S.fxDensity ?? 1, decalLife: S.decalLife ?? 30 }); } }, announce: (k) => { const l = line(S.voicePack, k); audio.say(l.text, l.pitch, l.rate, { who: 'announcer:' + S.voicePack }); } }); menu.show(); gamepadControls(E.input, { playing: () => false, onActive: () => audio.wake() }); };
  if (smoke) { let m = 'dust', md = '5v5'; try { const u = new URLSearchParams(location.search), q = u.get('map'), qm = u.get('mode'); if (MAPS[q]) m = q; if (MODES[qm] && !MODES[qm].hidden) md = qm; var wq = u.get('weather'), sm = u.get('story'), so = +u.get('obj') || 0; } catch (e) { /* no page */ }
    // ?smoke&story=<mission>: a story mission straight away (the scripted chapter checks use it)
    if (sm != null && sm !== '') runMatch({ story: { mission: +sm, obj: so, diff: 'normal', host: 'ricky' }, mode: md, map: m, bot: 'normal', host: true, solo: true, smoke: true });
    else runMatch({ mode: md, map: m, bot: 'normal', host: true, solo: true, smoke: true, weather: wq }); }
  else showMenu();

  // ====================================================================================================================
  function runMatch(opt) {
    if (app.setSafe) app.setSafe(false);   // never switch the game's files under a running match
    const solo = !!opt.solo, isHost = !!opt.host, lc = opt.lc || null;
    const hostWatch = new AwayWatch(); let awayOn = 0;   // a client's view of a host that went quiet (away.js)   // lc: the loading card (loading.js), when Play put one up
    const myName = ((profile.d.clan ? `[${profile.d.clan}] ` : '') + (profile.d.name || (() => { try { return localStorage.getItem('bd:name'); } catch (e) { return null; } })() || 'Player' + Math.floor(Math.random() * 900 + 100))).slice(0, 20);
    let session = null, lobby = null, myId = 'me', ended = false;   // declared before anything that can end the match early (no 3D, pings)
    if (!solo) {
      session = N.session(cfg.id, { code: opt.code, host: isHost, name: myName }); audio.background(true);   // online: the sound engine stays up while the tab is hidden
      myId = session.id;
      history.replaceState(null, '', '#' + session.code);
      session.onVoice((stream, peer) => { const a = new Audio(); a.autoplay = true; a.srcObject = stream; voiceEls.set(peer, a); a.play().catch(() => {}); setTimeout(() => voiceMute(), 0); });
      const pingIv = setInterval(async () => {
        if (ended) { clearInterval(pingIv); return; }
        try {
          if (session.isHost && match) for (const peer of session.peers()) { const ms = await session.ping(peer); const q = match.players.get(peer); if (q && ms != null) q.ping = Math.round(ms); }
          else if (session.hostId && session.hostId !== myId) { const ms = await session.ping(session.hostId); if (ms != null) pingTag.textContent = `ping ${Math.round(ms)} ms`; }
          voiceMute();
        } catch (e) { /* peer gone */ }
      }, 3000);
      if (isHost && opt.pub) { lobby = N.lobbyBrowser(cfg.id, () => {}); lobby.announce({ code: session.code, name: (opt.ranked ? 'RANKED · ' : '') + myName + "'s lobby", players: 1, max: MODES[opt.mode].size * 2, mode: opt.mode, map: opt.map, ranked: !!opt.ranked, region: myRegion(), rr: ((profile.d.rank || {}).rr) | 0, pv: PROTO }); }
    }
    const loadout = { T: profile.loadoutFor('T'), CT: profile.loadoutFor('CT') };
    const myAtt = (wid) => ((loadout[me.team] || {}).att || {})[wid] || null;
    const rosterAtt = (id, wid) => { const r = st.roster.get(id); return (r && r.att && r.att[wid]) || null; };
    // a player's skin on a gun, as the third-person model's paint (same real model; the texture is shared per skin)
    const tpSkins = new Map(), rosterSkin = (id, wid) => { const r = st.roster.get(id), sk = r && r.skins && r.skins[wid]; if (!sk || !sk.def) return [null, ''];
      const k = sk.def + '|' + (sk.float ?? '') + '|' + (sk.seed ?? ''); if (!tpSkins.has(k)) { const si = itemInfo(sk); tpSkins.set(k, si && si.paint ? skinTexture(sk, si) : null); if (tpSkins.size > 40) tpSkins.delete(tpSkins.keys().next().value); } return [tpSkins.get(k), k]; };
    const supSound = (w) => (w.cat === 'pistol' ? 'usp' : 'm4a1s');
    // gun XP earned this match (damage, kills, round wins with each gun), saved at the end
    const gunXP = {}; let gunXPSaved = false;
    const addXp = (wid, n) => { const w = W_BY_ID[wid]; if (!w || w.cat === 'knife' || n <= 0) return; gunXP[wid] = (gunXP[wid] || 0) + n; };
    const saveGunXp = async () => { if (gunXPSaved) return []; gunXPSaved = true; try { return await profile.gunXp(gunXP); } catch (e) { return []; } };
    // recoil help: the admin's account only (checked on the server at sign-in). It cuts recoil to about a third. In an
    // online match everyone is told it's on, in chat, when you join: no secret advantage over friends.
    const touchPlayer = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();
    // recoil help: phones always (thumbs vs a mouse); on PC only the admin account, switched in Settings or the pause menu
    const rhK = () => (touchPlayer || (typeof pad !== 'undefined' && pad.active) || (S.recoilHelp && profile.admin) ? 0.4 : 1);
    const story = opt.story || null;   // co-op story mission: { mission, diff, host: character }
    if (story) { opt.mode = 'story'; opt.map = (MISSIONS[story.mission] || MISSIONS[0]).map; }
    const hello = { kit: KIT_BY_ID[S.kit] && profile.level >= KIT_BY_ID[S.kit].lv ? S.kit : 'default', char: story ? story.host : (() => { try { return localStorage.getItem('cs:story:char') || undefined; } catch (e) { return undefined; } })(), name: myName, loadout, agent: { T: loadout.T.agent, CT: loadout.CT.agent }, knife: { T: loadout.T.knife, CT: loadout.CT.knife }, ...mine() };   // ...mine(): which builds this one plays with (netver.js)

    // ---- renderer & scene ----
    // graphics: one GraphicsSettingsManager decides every switch (graphics.js). A fixed tier, or Auto (setting 0): start
    // from what this device managed before (or a guess from its cores/memory), then step down whenever it can't hold
    // ~40 fps even at reduced resolution. Remembered per device.
    const gfx = new GraphicsSettingsManager(S.quality, { overrides: S }), AUTO = gfx.auto;
    let Q = gfx.q, P = gfx.p;
    setModelQuality(P.hqModels ? 1 : 0.75, P.gunFar); setFpLightFirst(gfx.mobile); setModelTexTier(gfx.tier === 'ultra' && !gfx.mobile); setPeopleTier(gfx.tier === 'ultra' && gfx.mobile ? 'high' : gfx.tier);   // people.js: skin shading level and texture sizes by tier
    if (P.hqModels) { const a = loadArms('hi'); if (lc) lc.track('Arms', a); }   // the real first-person arms (Medium and up; Performance keeps the built ones)
    // Realistic people (people.js) for the looks that are one, where the profile has them (graphics.js `people`: the level of
    // detail within and beyond a distance; a phone takes the mid and the low one). pGen is in every rig's key: when the tier
    // changes or the people are released, the rigs are built again from what the new tier loads. A person that has not
    // arrived (or cannot be fetched) is drawn as the built body meanwhile.
    let fullAsked = false, fullWait = 0;   // (phones: whether the full soldier files have been asked for yet; frames drawn since the card went)
    let pGen = 0, peoOf = null, peoV = null; const pAsked = new Set(), peo = () => { if (peoOf !== P.people) { peoOf = P.people; peoV = P.people ? (gfx.mobile ? { near: Math.max(1, P.people.near), far: 2, at: P.people.at, full: P.people.full || 4 } : P.people) : null; } return peoV; };   // (worked out once for a profile: this is asked for every soldier every frame)
    const needPerson = (n, lv) => { const k = n + '|' + lv; if (pAsked.has(k)) return; pAsked.add(k); loadPerson(n, lv).then((ok) => { if (ok) pAsked.delete(k); }); if (lc && lc.open) lc.track('People', loadPerson(n, lv)); };   // (the second call is the same download: people.js keeps one promise per person and level)   // (asked once; a failed download is not asked for every frame)
    const dropPeople = () => { pGen++; pAsked.clear(); releasePeople(); const pp = peo(); setThumbPeople(pp ? pp.near : null); };
    setThumbPeople(peo() ? peo().near : null);
    if (P.chars) { const c = loadChars(P.hqModels ? true : undefined, gfx.mobile); if (lc) lc.track('Soldiers', c); }   // a phone: the light soldiers first, the full ones once the match is drawing (below)   // the real soldiers: Medium and up only
    // free every other WebGL context first (menu backdrop, map and item pictures): browsers cap how many can exist
    try { if (shotR) { shotR.dispose(); shotR.forceContextLoss(); shotR = null; } } catch (e) { shotR = null; }
    try { releaseThumbs(); } catch (e) { /* none */ }
    const renderer = makeRenderer(P);
    if (!renderer) { ended = true; try { if (session) session.leave(); if (lobby) lobby.close(); } catch (e) { /* never joined */ } if (lc) lc.close(); webglHelp(); return; }   // no 3D here: don't leave an online seat and lobby entry behind
    setPeopleRenderer(renderer);   // people.js draws each look's joined low-level texture with it (once per look)
    // everything this match hangs on the page or a timer is listed here, so quit() can take all of it down again
    const offs = [], on = (t, type, fn, o) => { t.addEventListener(type, fn, o); offs.push(() => t.removeEventListener(type, fn, o)); };
    gfx.probe(renderer);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; renderer.domElement.className = 'kc-full';   // on a TV the picture covers the whole screen, the HUD stays inside the safe margin
    document.body.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(74, 1, 0.05, 400); cam.rotation.order = 'YXZ'; scene.add(cam);
    const vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10), vmScene = new THREE.Scene();
    const vmHemi = new THREE.HemisphereLight(0xffffff, 0x666666, 1.2), vmSun = new THREE.DirectionalLight(0xffffff, 1.6); vmSun.position.set(1, 2, 1);
    const vmFill = new THREE.DirectionalLight(0xfff2e0, 0.5); vmFill.position.set(-1, 0.9, 0.25);   // soft fill from the left and above: the gun always reads (not from the eye: faces turned to the camera, like the AK's receiver end, flared white in its highlight)
    // a kick light from above and behind the gun: edges, rails and worn steel catch a line of light (the sky behind a
    // gun held at the hip), so a black rifle still shows its shape in the sun instead of a flat silhouette
    const vmRim = new THREE.DirectionalLight(0xfff6ea, 1.2); vmRim.position.set(0.5, 1.4, -1.6);
    vmScene.add(vmHemi, vmSun, vmFill, vmRim);
    // a knife slash leaves a quick bright arc across the view (a stab: a short streak straight ahead)
    const slashMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 28, 1, Math.PI * 0.18, Math.PI * 0.64), new THREE.MeshBasicMaterial({ color: 0xdfe8f0, transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    slashMesh.position.set(0, -0.08, -0.55); slashMesh.renderOrder = 9; vmScene.add(slashMesh); let slashT = 0;
    const slashFx = (dir) => { slashT = 0.16; slashMesh.rotation.set(dir ? 0 : Math.PI / 2, 0, dir ? (dir > 0 ? -0.35 : Math.PI + 0.35) : 0); slashMesh.scale.set(dir ? 1 : 0.35, 1, 1); };
    // the final look (Medium and up, graphics.js decides what's in it): the frame is drawn in HDR (2x MSAA on Medium,
    // 4x on High), then ONE composite pass does all of it: screen-space ambient occlusion from the depth buffer (High),
    // a soft bloom on the brightest things (muzzle flashes, the sun, glowing skins), ACES filmic tone mapping, a gentle
    // contrast/colour grade (cool shadows, warm highlights), a vignette and fine film grain. Low and Potato skip it and
    // draw straight to the screen with no post-processing at all.
    const post = { rt: null, w: 0, h: 0 };
    const POST_FS = `uniform sampler2D tex; uniform sampler2D vmTex; uniform sampler2D depthTex; uniform vec2 res; uniform float time; uniform float exposure; uniform float ads; uniform vec3 camNF; uniform float cine; uniform float focusZ; uniform float aperture; uniform float hurtV; uniform float hurtS; varying vec2 vUv;
        vec3 comp(vec2 p) { vec4 v = texture2D(vmTex, p); return texture2D(tex, p).rgb * (1.0 - v.a) + v.rgb; }   // world + the gun layer (premultiplied)
        vec3 aces(vec3 c) { const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
          const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
          c = i * c; vec3 a = c * (c + 0.0245786) - 0.000090537, b = c * (0.983729 * c + 0.4329510) + 0.238081; return clamp(o * (a / b), 0.0, 1.0); }
        #ifdef BLOOM
        uniform sampler2D bloomTex;
        #endif
        #ifdef FXAA
        // FXAA (the cheap PC variant): four half-pixel corner taps find the edge direction, two or four taps along it
        // smooth it; flat areas leave after the corner taps. Luma is taken after a soft tone curve so HDR edges behave.
        float lumH(vec3 c) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
        vec3 fxaa(vec3 rgbM) {
          vec2 px = 1.0 / res;
          float nw = lumH(comp(vUv + vec2(-0.5, 0.5) * px)), ne = lumH(comp(vUv + vec2(0.5, 0.5) * px)), sw = lumH(comp(vUv + vec2(-0.5, -0.5) * px)), se = lumH(comp(vUv + vec2(0.5, -0.5) * px)), m = lumH(rgbM);
          float mn = min(m, min(min(nw, ne), min(sw, se))), mx = max(m, max(max(nw, ne), max(sw, se)));
          if (mx - mn < max(0.04, mx * 0.125)) return rgbM;
          vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
          float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078125));
          dir = clamp(dir * rcp, -8.0, 8.0) * px;
          vec3 a = 0.5 * (comp(vUv - dir * 0.1667) + comp(vUv + dir * 0.1667));
          vec3 b = a * 0.5 + 0.25 * (comp(vUv - dir * 0.5) + comp(vUv + dir * 0.5));
          float lb = lumH(b); return (lb < mn || lb > mx) ? a : b;
        }
        #endif
        vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        #if defined(SSAO) || defined(SSR)
        float lin(vec2 p) { float z = texture2D(depthTex, p).r * 2.0 - 1.0; return 2.0 * camNF.x * camNF.y / (camNF.y + camNF.x - z * (camNF.y - camNF.x)); }
        // 8 taps on a rotated ring sized to ~0.45 m in the world. A tap occludes by how far it stands in front of THIS
        // SURFACE'S OWN PLANE, within range: the plane through this pixel, from its one-pixel depth steps (1/depth is linear
        // across the screen on a flat surface; the smaller step each way, so an edge next door is not taken for a slope).
        // It compared raw depths before, so every floor seen at eye level and every wall seen at an angle counted half its
        // ring as cover: measured in the picture rig (Fort Brisket yard, 1280x720) 69% of the frame was darkened, by 16
        // levels of 255 on average, with noise on flat sunlit ground. 4 more depth reads; Ultra only, as before.
        float ssao() {
          float z = lin(vUv); if (z > 60.0) return 1.0;
          vec2 px = 1.0 / res; float w = 1.0 / z, wl = 1.0 / lin(vUv - vec2(px.x, 0.0)), wr = 1.0 / lin(vUv + vec2(px.x, 0.0)), wd = 1.0 / lin(vUv - vec2(0.0, px.y)), wu = 1.0 / lin(vUv + vec2(0.0, px.y));
          vec2 gw = vec2(abs(wr - w) < abs(w - wl) ? wr - w : w - wl, abs(wu - w) < abs(w - wd) ? wu - w : w - wd);
          float rad = 0.45 * res.y / (2.0 * camNF.z * z), rot = fract(sin(dot(vUv * res, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832, o = 0.0;
          rad = clamp(rad, 2.0, 40.0);
          for (int k = 0; k < 8; k++) { float a = float(k) * 0.7854 + rot, r = rad * (0.35 + 0.65 * fract(float(k) * 0.618 + 0.3)); vec2 q = vec2(cos(a), sin(a)) * r;
            float d = 1.0 / max(w + dot(gw, q), 0.0025) - lin(vUv + q / res); o += step(0.04, d) * (1.0 - smoothstep(0.35, 1.2, d)); }
          #ifdef ULTRA_HQ
          // Ultra: 8 more taps on a small contact ring (~0.15 m: creases, feet on the floor, crates against walls) and a
          // second rotation from a 4x4 interleaved pattern so the noise averages out instead of crawling
          float rad2 = clamp(0.15 * res.y / (2.0 * camNF.z * z), 1.5, 14.0), o2 = 0.0; vec2 ip = mod(floor(vUv * res), 4.0); float rot2 = rot + (ip.x * 4.0 + ip.y) * 0.3927;
          for (int k = 0; k < 8; k++) { float a = float(k) * 0.7854 + rot2, r = rad2 * (0.4 + 0.6 * fract(float(k) * 0.618 + 0.7)); vec2 q = vec2(cos(a), sin(a)) * r;
            float d = 1.0 / max(w + dot(gw, q), 0.0025) - lin(vUv + q / res); o2 += step(0.012, d) * (1.0 - smoothstep(0.12, 0.45, d)); }
          o2 *= 1.0 - smoothstep(25.0, 45.0, z);   // creases this fine are under a pixel out there, and the depth buffer's own steps reach the 12 mm threshold
          return (1.0 - o / 8.0 * 0.3) * (1.0 - o2 / 8.0 * 0.35);   // (fair2: 0.3; stadium Ultra CT 6.3 -> 6.6, T 3.0 -> 3.2, live 6.4 / 3.1) (the wide ring at 0.42, not 0.6: it darkened the wall behind a soldier at the stadium by 2 L*, so Ultra saw him less easily than live and 2.4x less than a weak phone; rig, stadium CT |dL*| Ultra 5.9 -> 6.3, live 6.4)
          #else
          return 1.0 - o / 8.0 * 0.6;
          #endif
        }
        #endif
        #ifdef SSR
        // screen-space reflections: smooth surfaces (alpha < 1 in the frame, from the world's roughness maps) reflect
        // what is already on screen. A ray marched in view space from each glossy pixel, tested against the depth
        // buffer; rougher surfaces scatter the ray (blurrier, weaker reflections); faded at the screen edges, with
        // distance along the ray and by Fresnel (grazing angles reflect most), times the map's wetness.
        uniform float ssrK; uniform vec3 upV;
        vec3 vpos(vec2 p) { float z = lin(p); vec2 nd = p * 2.0 - 1.0; return vec3(nd.x * camNF.z * (res.x / res.y) * z, nd.y * camNF.z * z, -z); }
        vec3 ssr(vec3 base, float gloss) {
          float z = lin(vUv); if (z > 50.0) return base;
          vec2 px = 1.0 / res; vec3 P = vpos(vUv), N = normalize(cross(vpos(vUv + vec2(px.x, 0.0)) - P, vpos(vUv + vec2(0.0, px.y)) - P));
          vec3 V = normalize(P); float up = dot(N, upV);
          if (up < -0.2 || (up < 0.6 && gloss < 0.55)) return base;   // floors readily, walls only when really polished, never ceilings
          float j = fract(sin(dot(vUv * res, vec2(12.9898, 78.233)) + time * 7.0) * 43758.5453), rough = 1.0 - sqrt(gloss);
          vec3 jit = vec3(j, fract(j * 7.13), fract(j * 3.71)) - 0.5;
          vec3 R = normalize(reflect(V, normalize(N + jit * rough * 0.35)));
          float st = 0.12 + z * 0.012; vec3 Q = P + N * 0.02 + R * st * j;
          for (int i = 0; i < SSR_STEPS; i++) {
            Q += R * st; st *= 1.12;
            if (Q.z > -0.06) break;
            vec2 uv = vec2(Q.x / (-Q.z * camNF.z * res.x / res.y), Q.y / (-Q.z * camNF.z)) * 0.5 + 0.5;
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
            float d = -Q.z - lin(uv);
            if (d > 0.0 && d < st * 1.6 + 0.15) {
              #ifdef ULTRA_HQ
              { vec3 A = Q - R * st, B = Q;   // Ultra: halve the last step five times so the reflection meets its object
                for (int b = 0; b < 5; b++) { vec3 M = (A + B) * 0.5; vec2 mu = vec2(M.x / (-M.z * camNF.z * res.x / res.y), M.y / (-M.z * camNF.z)) * 0.5 + 0.5;
                  if (-M.z - lin(mu) > 0.0) { B = M; uv = mu; } else A = M; } }
              #endif
              vec3 hc = texture2D(tex, uv).rgb; hc /= 1.0 + dot(hc, vec3(0.2126, 0.7152, 0.0722)) * 40.0 * (1.0 - smoothstep(0.08, 0.25, gloss));   // shade1: on a matt floor (gloss ~0.1: the stadium's concrete) the widely jittered rays that land on a lamp's bright pool left lone white specks (Ultra); their bright hits are compressed there, the hospital's tile (0.4) and wet streets (0.55) keep their mirror (rig probes)
              float edge = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x) * smoothstep(0.0, 0.12, uv.y) * smoothstep(1.0, 0.88, uv.y);
              float fres = 0.06 + 0.94 * pow(1.0 - max(dot(-V, N), 0.0), 4.0), fade = 1.0 - float(i) / float(SSR_STEPS);
              return mix(base, hc * mix(vec3(1.0), base / max(dot(base, vec3(0.33)), 0.05) * 0.33, 0.25), clamp(ssrK * gloss * fres * edge * fade * 1.6, 0.0, 0.8));
            }
          }
          return base;
        }
        #endif
        void main() {
          vec4 g = texture2D(vmTex, vUv);
          if (ads > 0.01) {   // aimed in: the gun body goes soft (depth of field) around a sharp sight picture, like R6
            float r = ads * 0.55 * smoothstep(0.14, 0.42, length((vUv - 0.5) * vec2(res.x / res.y, 1.0)));
            if (r > 0.01) { vec4 b = vec4(0.0); float j = fract(sin(dot(vUv * res, vec2(39.3468, 11.135))) * 43758.5453) * 6.2832;
              for (int k = 0; k < 12; k++) { float a = float(k) * 0.5236 + j; b += texture2D(vmTex, vUv + vec2(cos(a), sin(a)) / res * (1.0 + r * (1.4 + float(k) * 0.5))); } g = mix(g, b / 12.0, min(1.0, r * 1.2)); }
          }
          vec4 w4 = texture2D(tex, vUv); vec3 wc = w4.rgb;
          if (cine > 0.01) {   // cutscenes: a shallow depth of field on whoever is talking, and a touch of lens fringing at the edges
            vec2 ca = (vUv - 0.5) * 0.0035 * cine; wc.r = mix(wc.r, texture2D(tex, vUv + ca).r, 0.8); wc.b = mix(wc.b, texture2D(tex, vUv - ca).b, 0.8);
            #if defined(SSAO) || defined(SSR)
            float coc = clamp(abs(lin(vUv) - focusZ) / max(focusZ, 0.6) * aperture, 0.0, 1.0);
            #else
            float coc = smoothstep(0.2, 0.7, length((vUv - 0.5) * vec2(res.x / res.y, 1.0))) * min(1.0, aperture);
            #endif
            coc *= cine;
            if (coc > 0.02) { vec3 b = vec3(0.0); float j = fract(sin(dot(vUv * res, vec2(39.3468, 11.135))) * 43758.5453) * 6.2832;
              for (int k = 0; k < 12; k++) { float a = float(k) * 0.5236 + j; b += texture2D(tex, vUv + vec2(cos(a), sin(a)) / res * (1.0 + coc * (1.5 + float(k) * 0.45))).rgb; }
              wc = mix(wc, b / 12.0, min(1.0, coc * 1.2)); }
          }
          #ifdef SSAO
          wc *= ssao();
          #endif
          #ifdef SSR
          { float gloss = clamp((1.0 - w4.a) / 0.98, 0.0, 1.0); if (gloss > 0.06 && ssrK > 0.0) wc = ssr(wc, gloss); }
          #endif
          vec3 c = wc * (1.0 - g.a) + g.rgb;
          #if defined(ULTRA_HQ) || defined(SHARPEN)
          if (ads < 0.01 && cine < 0.01) {   // contrast-adaptive sharpening: four neighbours, less where the local contrast is already high (Ultra; phones, which draw fewer pixels than the screen has: graphics.js PHONE_TUNE)
            vec2 px = 1.0 / res; vec3 n = comp(vUv + vec2(0.0, px.y)), s2 = comp(vUv - vec2(0.0, px.y)), e = comp(vUv + vec2(px.x, 0.0)), w2 = comp(vUv - vec2(px.x, 0.0));
            vec3 c0 = comp(vUv), mn = min(c0, min(min(n, s2), min(e, w2))), mx = max(c0, max(max(n, s2), max(e, w2)));
            #ifdef SHARP_K
            // phones: a texel-sized speck (camouflage print, brick and concrete grit) differs from all four neighbours at once, its
            // laplacian 3-4x its local range; an edge or a thin line reaches 1-2x. The specks are left as they are, edges keep the full amount
            float busy = abs(dot(n + s2 + e + w2 - 4.0 * c0, vec3(0.2126, 0.7152, 0.0722))) / max(dot(mx - mn, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
            vec3 amp = sqrt(clamp(min(mn, 1.0 - min(mx, 1.0)) / max(mx, 1e-4), 0.0, 1.0)), wgt = -amp * SHARP_K * (1.0 - smoothstep(SHARP_LO, SHARP_HI, busy));
            #else
            vec3 amp = sqrt(clamp(min(mn, 1.0 - min(mx, 1.0)) / max(mx, 1e-4), 0.0, 1.0)), wgt = -amp * 0.16;
            #endif
            c = max(c + wgt * (n + s2 + e + w2 - 4.0 * c0) / (1.0 + 4.0 * wgt), 0.0);   // the detail from the raw frame, added to the lit one
          }
          #endif
          #ifdef FXAA
          if (ads < 0.01 && cine < 0.01) c = fxaa(c);
          #endif
          #ifdef BLOOM
          { vec2 bp = 4.0 / res;   // the bright parts, already cut and shrunk to a quarter of the size: nine soft taps make the glow
            vec3 bl = texture2D(bloomTex, vUv).rgb * 2.0;
            bl += texture2D(bloomTex, vUv + vec2(1.5, 0.0) * bp).rgb + texture2D(bloomTex, vUv - vec2(1.5, 0.0) * bp).rgb + texture2D(bloomTex, vUv + vec2(0.0, 1.5) * bp).rgb + texture2D(bloomTex, vUv - vec2(0.0, 1.5) * bp).rgb;
            bl += 0.6 * (texture2D(bloomTex, vUv + vec2(2.6, 2.6) * bp).rgb + texture2D(bloomTex, vUv - vec2(2.6, 2.6) * bp).rgb + texture2D(bloomTex, vUv + vec2(2.6, -2.6) * bp).rgb + texture2D(bloomTex, vUv - vec2(2.6, -2.6) * bp).rgb);
            c += bl * (0.6 / 8.4);
            #ifdef ULTRA_HQ
            { vec3 hw = vec3(0.0); for (int k = 0; k < 8; k++) { float a = float(k) * 0.7854 + 0.39; hw += texture2D(bloomTex, vUv + vec2(cos(a), sin(a)) * 6.5 * bp).rgb; }
              c += hw * vec3(1.0, 0.9, 0.8) * (0.22 / 8.0); }   // a wide, slightly warm halo round the sun, flashes and lamps (lens halation)
            #endif
          }
          #endif
          c = aces(c * exposure / 0.6);
          #ifdef GRADE
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);                                   // contrast
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.08);   // a touch more colour
          c = c * (vec3(1.0) + (1.0 - l) * vec3(-0.06, 0.0, 0.07)) + l * vec3(0.016, 0.006, -0.012);   // cool shadows (scaled: black stays black; an added blue lifted dark red blood to purple and dark guns to navy), warm highlights
          c += pow(1.0 - l, 8.0) * vec3(0.0048, 0.006, 0.0092);   // a faint, slightly cool floor under the deepest shadows: night maps stay readable (the old blue lift did that, but tinted blood and dark guns purple; this one is 4x weaker in blue and lifts every channel)
          vec2 q = vUv - 0.5; c *= 1.0 - 0.32 * pow(length(q * vec2(1.25, 1.0)) * 1.3, 2.4);   // vignette
          c += (fract(sin(dot(vUv * res + time * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.007 * min(1.0, 0.2 + l * 8.0);   // grain (faint in near-black: linear noise there is a visible speckle after sRGB)
          #endif
          if (cine > 0.01) {   // the film look: teal shadows, warm skin and highlights, deeper contrast, heavier vignette and grain
            float lc = dot(c, vec3(0.2126, 0.7152, 0.0722));
            vec3 film = c + (1.0 - smoothstep(0.0, 0.5, lc)) * lc * vec3(-0.02, 0.006, 0.025) + smoothstep(0.3, 1.0, lc) * vec3(0.03, 0.012, -0.022);
            film = mix(film, film * film * (3.0 - 2.0 * film), 0.12);
            vec2 q2 = vUv - 0.5; film *= 1.0 - 0.22 * pow(length(q2 * vec2(1.1, 1.0)) * 1.35, 2.2);
            film += (fract(sin(dot(vUv * res + time * 47.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.014;
            c = mix(c, film, cine);
          }
          if (hurtV + hurtS > 0.002) {   // badly hurt (hurt.js): the edges close in and the colour drains; the middle of the view stays clear, nothing flashes
            float hr = length((vUv - 0.5) * vec2(1.15, 1.0)) * 1.42, hl = dot(c, vec3(0.2126, 0.7152, 0.0722));   // hr: 0 in the middle .. 1.08 in the corners
            c = mix(c, vec3(hl), hurtS * (0.55 + 0.45 * smoothstep(0.1, 0.9, hr)));
            c *= 1.0 - hurtV * smoothstep(1.0 - 0.75 * hurtV, 1.15, hr);
          }
          gl_FragColor = vec4(srgb(clamp(c, 0.0, 1.0)), 1.0);
        }`;
    post.mat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: null }, vmTex: { value: null }, depthTex: { value: null }, bloomTex: { value: null }, res: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, exposure: { value: 1.08 }, ads: { value: 0 }, cine: { value: 0 }, hurtV: { value: 0 }, hurtS: { value: 0 }, focusZ: { value: 3 }, aperture: { value: 1 }, camNF: { value: new THREE.Vector3(0.05, 400, 1) }, ssrK: { value: 1 }, upV: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: POST_FS, defines: gfx.postDefines(), depthTest: false, depthWrite: false,
    });
    post.scene = new THREE.Scene(); post.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post.mat); post.quad.frustumCulled = false; post.scene.add(post.quad);
    post.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // bloom's bright pass, at a quarter of the frame's size (a sixteenth of the pixels): four bilinear taps average each
    // 4x4 block of the world + gun layers and keep only the bright part (the sky's edge, sun glints, lamps, muzzle flashes, glowing skins)
    post.bmat = new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, vmTex: { value: null }, px: { value: new THREE.Vector2(1, 1) }, thr: THREE.UniformsLib.kysPost.bloom }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tex; uniform sampler2D vmTex; uniform vec2 px; uniform vec2 thr; varying vec2 vUv;
        vec3 comp(vec2 p) { vec4 v = texture2D(vmTex, p); return texture2D(tex, p).rgb * (1.0 - v.a) + v.rgb; }
        void main() { vec3 c = comp(vUv + vec2(-1.0, -1.0) * px) + comp(vUv + vec2(1.0, -1.0) * px) + comp(vUv + vec2(-1.0, 1.0) * px) + comp(vUv + vec2(1.0, 1.0) * px);
          c *= 0.25; float l = max(c.r, max(c.g, c.b));   // a soft knee at the map's own threshold (world.js): the part of the pixel above it glows, in its own colour (it was a hard cut at 0.9, which daylight never reached)
          gl_FragColor = vec4(c * (max(l - thr.x, 0.0) / max(l, 1e-4)), 1.0); }` });
    post.bscene = new THREE.Scene(); { const q = new THREE.Mesh(post.quad.geometry, post.bmat); q.frustumCulled = false; post.bscene.add(q); }
    // the HDR pass needs float render targets; many Android GPUs can't render to them, so check rather than assume
    const postOn = () => gfx.postOn;
    // if the phone's GPU gives up (context lost), drop to Potato and restart instead of leaving a black screen
    on(renderer.domElement, 'webglcontextlost', (e) => { e.preventDefault(); if (smoke || ended) return; const fixed = !!(+S.quality), c = afterCrash(S.quality, gfx.tier);
      try { S.quality = c.quality; saveSet(S); if (c.autoq != null) localStorage.setItem('cs:autoq', String(c.autoq)); } catch (er) { /* private mode */ }
      toast(fixed ? 'Graphics crashed on this device: restarting one quality step lower (you can change it back in Settings)' : 'Graphics crashed on this device: restarting on the lightest settings (Auto steps back up when it can)'); setTimeout(() => location.reload(), 1500); });
    const _dbs = new THREE.Vector2(), _cc = new THREE.Color();
    const postTarget = () => {
      const v = renderer.getDrawingBufferSize(_dbs), w = Math.max(1, v.x | 0), h = Math.max(1, v.y | 0);
      if (!post.rt || post.w !== w || post.h !== h) {
        if (post.rt) { if (post.rt.depthTexture) post.rt.depthTexture.dispose(); post.rt.dispose(); post.vt.dispose(); }
        if (post.bt) { post.bt.dispose(); post.bt = null; }
        post.rt = new THREE.WebGLRenderTarget(w, h, gfx.targetOpts(w, h, true)); post.vt = new THREE.WebGLRenderTarget(w, h, gfx.targetOpts(w, h, false));
        if (gfx.p.bloom) { post.bt = new THREE.WebGLRenderTarget(Math.max(1, w >> 2), Math.max(1, h >> 2), { type: THREE.HalfFloatType, depthBuffer: false }); post.bmat.uniforms.px.value.set(1 / w, 1 / h); }
        post.mat.uniforms.bloomTex.value = post.bt ? post.bt.texture : null;
        post.mat.uniforms.depthTex.value = post.rt.depthTexture || null;
        post.w = w; post.h = h; post.mat.uniforms.res.value.set(w, h);
      }
      return post.rt;
    };
    // the gun in your hands has its own lights (vmSun and the rest follow the map's sun and probes); the map's baked shade and
    // the players' shadow map are looked up by world position, which means nothing in the gun's own little scene, so they
    // are switched off for this draw (the gun files' materials carry them for the guns other players hold)
    const drawVm = () => { const b = LIGHT.bake.value; LIGHT.bake.value = 0; renderer.render(vmScene, vmCam); LIGHT.bake.value = b; };
    const freePost = () => { if (post.rt) { if (post.rt.depthTexture) post.rt.depthTexture.dispose(); post.rt.dispose(); post.vt.dispose(); post.rt = post.vt = null; } if (post.bt) { post.bt.dispose(); post.bt = null; } post.w = post.h = 0; };
    // tier switches that live outside the map: post defines and target, models, the dynamic player shadows
    let dsh = null;
    const applyTier = () => {
      Q = gfx.q; P = gfx.p; audio.setTier(P.lite ? 'lo' : 'hi'); try { if (W) setRagdolls(W, P.ragdolls ?? 3); } catch (e) { /* first profile: before the world exists */ } setModelQuality(P.hqModels ? 1 : 0.75, P.gunFar); setModelTexTier(gfx.tier === 'ultra' && !gfx.mobile); setPeopleTier(gfx.tier === 'ultra' && gfx.mobile ? 'high' : gfx.tier);   // people.js: skin shading level and texture sizes by tier
      if (applyTier.done) { releaseSoldiers(); releaseRealGuns(); releaseLoaded(); dropPeople(); } else setThumbPeople(peo() ? peo().near : null);   // a step down: every real model's textures leave the GPU; what is still drawn uploads its own again
      applyTier.done = true;
      if (P.hqModels) loadArms('hi');   // (a tier that became one with real models after the start: an Android phone's GPU named in probe(), an integrated desktop GPU)
      if (P.chars) { loadChars(P.hqModels ? true : undefined, gfx.mobile); if (gfx.mobile && P.hqModels && fullAsked) loadSoldierFull(); }   // a step down from Ultra swaps the 2K soldiers for the 1K ones
      post.mat.defines = gfx.postDefines(); post.mat.needsUpdate = true; post.w = 0;
      if (!P.post) freePost();   // a tier that draws straight to the screen gives the full-size picture buffers back (about 50 MB at 1080p, estimated)
      if (dsh) { dsh.dispose(); dsh = null; }
      if (P.shadows && renderer.capabilities.isWebGL2) dsh = new DynamicShadows(gfx.mobile && gfx.tier === 'ultra' ? { ...P.shadows, cascades: P.shadows.cascades.map((c) => ({ ...c, r: Math.min(c.r, 8), size: Math.min(c.size, 2048) })) } : P.shadows, { lo: P.shadowLo });   // Mobile Ultra: a 2K shadow map (48 MB less) drawn over a smaller area, so the shadows near you are sharper than desktop Ultra's (7.8 mm texels)
    };
    applyTier();
    const resize = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = vmCam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); vmCam.updateProjectionMatrix(); };
    addEventListener('resize', resize); resize();
    renderer.autoClear = false;
    let scale = gfx.pixelBand(devicePixelRatio || 1).start;
    const mkGov = (from) => { const b = gfx.pixelBand(devicePixelRatio || 1), o = { start: from != null ? Math.max(b.min, Math.min(b.max, from)) : b.start, max: b.max, min: b.min, targetMs: b.targetMs }, set = (s) => { if (window.__lockPR) return; scale = s; renderer.setPixelRatio(s); };
      return gfx.mobile && !gfx.xbox && b.max > b.min ? phoneGovernor(set, o) : E.qualityGovernor(set, o); };   // phones: the governor that tells a 30 fps screen from too many pixels (graphics.js phoneGovernor)   // from: carry on at this scale (a console step that is not a new profile)
    let govMin = gfx.pixelBand(devicePixelRatio || 1).min;
    let gov = mkGov(), perfSum = 0, perfN = 0, bootT = 0, secT = 0, secN = 0, secLate = 0, playT = 0, capAcc = 0;
    on(window, 'pagehide', () => gfx.bootMark(false)); on(document, 'visibilitychange', () => { if (document.hidden) gfx.bootMark(false); });   // left normally: not a crash
    // the console's Auto (graphics.js autoTick), once a second: an extra it added goes, pixels drop, or a profile down,
    // within seconds of missed frames; an extra comes on only after 20 clean seconds at the top of the band
    const autoAct = (act) => {
      if (act === 'step') { applyTier(); buildMap(mapId); vmKey = ''; setViewModel(); toast('Graphics: ' + gfx.name + ' to keep it smooth'); }
      else if (act === 'boost' || act === 'unboost') { P = gfx.p; post.mat.defines = gfx.postDefines(); post.mat.needsUpdate = true; post.w = 0; }
      govMin = gfx.pixelBand(devicePixelRatio || 1).min; gov = mkGov(act === 'step' ? null : gfx.wantScale ?? scale);
    };
    // Auto: still under ~40 fps at the lowest resolution step -> one preset down (the map is rebuilt lighter)
    const autoCheck = (dt) => {
      if (!AUTO || !W || uiOpen || dt > 0.5) return;
      if (gfx.xbox) { secT += dt; secN++; playT += dt; if (dt * 1000 > (P.targetMs || 16.7) * 1.4) secLate++;   // late: the frame missed its slot (1.4 x the profile's frame time: 23 ms at 60 fps)
        if (secT >= 1) { const act = gfx.autoTick({ avg: secT / secN, late: secLate / secN, scale, band: gfx.pixelBand(devicePixelRatio || 1), dpr: devicePixelRatio || 1, t: playT }); secT = 0; secN = 0; secLate = 0; if (act) { autoAct(act); perfSum = 0; perfN = 0; return; } } }
      perfSum += dt; perfN++; if (perfSum < 4) return;
      const avg = perfSum / perfN; perfSum = 0; perfN = 0;
      if (bootT >= 0 && (bootT += 4) > 20) { bootT = -1; gfx.bootMark(false, true); }   // 20 s of play survived: the phone holds this tier
      if (gov.capped) return;   // a phone whose screen gives 30 frames whatever is drawn (Low Power Mode): a lighter profile would gain nothing
      if (avg > gfx.stepBudget && scale <= govMin + 0.06 && gfx.shedExtras()) { post.mat.defines = gfx.postDefines(); post.mat.needsUpdate = true; }   // Ultra's extras go first
      else if (avg > gfx.stepBudget && scale <= govMin + 0.06 && gfx.stepDown()) {   // effects go before the resolution drops under the band's floor (0.6 on Xbox)
        applyTier(); buildMap(mapId); vmKey = ''; setViewModel(); govMin = gfx.pixelBand(devicePixelRatio || 1).min; gov = mkGov();
        toast('Graphics: ' + gfx.name + ' to keep it smooth');
      } else if (gfx.headroom(avg, scale, gfx.pixelBand(devicePixelRatio || 1))) gfx.rememberHeadroom();   // headroom: next match one step up
    };
    // Show FPS (settings). On: frames per second, frame time, the render scale the governor picked, draw calls,
    // triangles and the profile. Detail: the performance dashboard, which adds the slowest 1% of frames, late frames,
    // the picture's size, what the renderer holds in GPU memory (counts) with megabytes estimated from sizes, the JS
    // heap where the browser reports one, how long the map took to build, and what the page has downloaded. Per frame
    // it only adds numbers; the text is rebuilt once a second and the memory estimate every ten.
    const fpsM = S.fps ? (() => {
      const box = document.createElement('div'); box.className = 'kc-perf'; box.style.cssText = 'position:fixed;left:6px;top:6px;font:12px/1.35 monospace;color:#bff;background:rgba(0,0,0,.45);padding:3px 6px;border-radius:4px;z-index:60;pointer-events:none;white-space:pre';
      document.body.appendChild(box); offs.push(() => box.remove()); renderer.info.autoReset = false;
      const fs = new FrameStats(600), detail = S.fps >= 2; let n = 0, t = 0, acc = 0, worst = 0, calls = 0, tris = 0, memAge = 99;
      return (dt, drawn = true) => { t += dt; acc += dt; if (!drawn) return;   // a capped frame that drew nothing is part of the next drawn frame's time
        n++; fs.push(acc * 1000); worst = Math.max(worst, acc); acc = 0; calls += renderer.info.render.calls; tris += renderer.info.render.triangles; renderer.info.reset();
        if (t < 1) return;
        let s = `${n} fps  ${(t / n * 1000).toFixed(1)} ms (worst ${(worst * 1000).toFixed(0)})\n${gfx.name}  scale ${scale.toFixed(2)}\n${Math.round(calls / n)} draws  ${Math.round(tris / n / 1000)}k tris`;
        if (detail) {
          const r = fs.read((P.targetMs || 16.7) * 1.4), v = renderer.getDrawingBufferSize(_dbs), im = renderer.info.memory, b = P.budget;
          s += `\n1% worst ${r.low1.toFixed(1)} ms  late ${(r.late * 100).toFixed(1)}%  ${v.x | 0}x${v.y | 0}${P.fpsCap ? '  cap ' + P.fpsCap : ''}`;
          s += `\nGPU: ${im.textures} textures  ${im.geometries} meshes  ${renderer.info.programs ? renderer.info.programs.length : 0} shaders`;
          if ((memAge += t) >= 10) { memAge = 0; try { lastMem = memEstimate(scene, vmScene); } catch (e) { lastMem = null; } }
          if (lastMem) s += `\nabout ${lastMem.texMB.toFixed(0)} MB textures${b ? ' of ' + b.texMB : ''}  ${lastMem.geoMB.toFixed(0)} MB meshes${lastMem.dup ? '  ' + lastMem.dup + ' loaded twice' : ''}`;
          const pm = typeof performance !== 'undefined' && performance.memory; if (pm && pm.usedJSHeapSize) s += `\nJS heap ${(pm.usedJSHeapSize / 1048576).toFixed(0)} MB`;
          s += `\nmap built in ${(loadMs / 1000).toFixed(2)} s  ` + (assetStat.files >= 0 ? `loaded ${(assetStat.bytes / 1048576).toFixed(1)} MB in ${assetStat.files} files` : 'download sizes not reported here');
        }
        box.textContent = s; n = 0; t = 0; worst = 0; calls = 0; tris = 0; };
    })() : () => {};
    const hud = new Hud(S);

    let culler = null, lobbyPanel = null, sunLight = null, sky = null, parts = null, cfx = null, sunDir = [0.6, 0.7, 0.4];
    // destruction (destruct.js): the host's match decides what broke; this machine mirrors the state (and cover's collision)
    // and plays the debris. brkOf: the state in force here; pendBrk: what a late joiner was sent before its map was up
    let dfx = null, brkOwn = null, pendBrk = null;
    const brkOf = () => (match && match.destruct && match.destruct.W === W ? match.destruct : brkOwn && brkOwn.W === W ? brkOwn : (brkOwn = new Destruct(W)));
    // loose things with weight (movables.js): the same pattern. The host's match moves them; this machine runs the same steps between the host's two words on a thing
    let mfx = null, movOwn = null, pendMov = null, prints = null;   // prints: boot marks on snow, sand and earth (prints.js), this machine's own
    const movOf = () => (match && match.movables && match.movables.W === W ? match.movables : movOwn && movOwn.W === W ? movOwn : (movOwn = new Movables(W, mapId)));
    const movSync = () => { if (!W || !mfx) return; const mv = movOf(); if (pendMov && pendMov.m === mapId) { mv.restore(pendMov.s); pendMov = null; } mfx.setWorld(mv); };
    const brkSync = () => { if (!W || !dfx) return; if (pendBrk && pendBrk.m === mapId) { brkOf().restore(pendBrk.s); pendBrk = null; } dfx.setWorld(W, brkOf, W.breakables); };
    let W = null, mode = opt.mode, mapId = opt.map, botLevel = opt.bot || 'normal', match = null, bots = null, started = false;
    let weather = WEATHER[opt.weather] ? opt.weather : 'day', precip = null; const sprays = [], envFx = new EnvFx();
    // ranked: bots only on Normal or Hard, real players fill one team first, and that team must be all real to start
    let ranked = !!opt.ranked; if (ranked && !RANKED_BOTS.includes(botLevel)) botLevel = 'hard';
    const rankedReady = () => { if (!match) return false; const n = MODES[mode].size; return [...match.players.values()].filter((q) => !q.bot && q.team === 'T').length >= n || [...match.players.values()].filter((q) => !q.bot && q.team === 'CT').length >= n; };
    // ---- the campaign (story mode) ------------------------------------------------------------------------------------
    // One session for the whole campaign. A level ends -> everyone banks their rewards once -> a black card with the next
    // level's line while it loads behind it -> gameplay starts when every player has loaded (or after 25 s). The last
    // level of a chapter ends on the chapter hub: the same party picks characters and loadouts and readies up; the host
    // starts the next chapter. Every checkpoint is saved on the host, so a crash or a quit resumes from there.
    let SC = null, storyMusic = null;
    // the hidden achievement for finding who is down the arena's hole: marked in the profile the moment the host says so, no coins
    const foundHideout = () => { const a = profile.d.ach || (profile.d.ach = { got: [] }); if (a.hideout) return; a.hideout = 1; profile.achievements({}).then((l) => { for (const x of l) toast(`🏅 Achievement: ${x.name}${x.paid ? ' · +' + x.paid + ' coins' : ''}`); }).catch(() => {}); };
    const storyUI = () => { if (!SC) { hud.el.classList.add('story'); SC = storyClient({ scene, myId, audio, isHost, onSkip: () => toHost('skipVote', 1), canvas: renderer.domElement, music: (storyMusic = makeMusic(audio)), onDirect: storyDirect, onPress: (i) => toHost('storyPress', i), onPause: () => { if (!uiOpen && !ended) openPause(); }, inputKind: () => (pad.active ? 'pad' : mob ? 'touch' : 'keys'), onFound: foundHideout }); SC.setCamera(cam); if (W) SC.setWorld(W); } return SC; };
    // a scene's staging for this player's own character (the host moves the AI ones): stand here, walk there, slow down
    let slowT = 0, slowK = 1;
    function storyDirect(o, zoneAt) {
      const mine = myChar(), at = (z) => zoneAt(z);   // (where a scene puts this player is the host's call: see onTp)
      if (o.walk && o.walk[0] === mine) { const p = at(o.walk[1]); if (p) me.walkTo = [p.x, p.z]; }
      if (o.slowmo) { slowK = o.slowmo[0]; slowT = o.slowmo[1]; }
      if (o.smoke) { const who = o.smoke === mine ? me : [...st.players.values()].find((q) => (st.roster.get(q.id) || {}).char === o.smoke); if (who && parts) for (let k = 0; k < 6; k++) setTimeout(() => parts.smoke(who.x - Math.sin(who.yaw || 0) * 0.3, who.y + 1.75, who.z - Math.cos(who.yaw || 0) * 0.3, { n: 2, color: '#cfcfcf', size: 0.12, life: 2.2, rise: 0.35, alpha: 0.5 }), k * 450); }
    }
    const mineStory = () => (SC && SC.mine) || {};
    const CAMP_KEY = 'cs:story:camp', CLAIM_KEY = 'cs:story:claimed';
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
    const camp = { runId: story ? (story.runId || Math.random().toString(36).slice(2, 10)) : '', mission: story ? story.mission | 0 : -1, diff: story ? story.diff || 'normal' : 'normal', phase: story ? 'level' : '', party: new Map(), ready: new Set(), info: new Map(), ended: -1, hubChapter: 0 };
    let campHold = false;   // a card or the hub is up: no game input
    const storyHold = () => campHold || !!(SC && SC.cutscene);
    const myChar = () => ((match && match.players.get(myId)) || st.roster.get(myId) || {}).char || (story && story.host) || 'ricky';
    const saveCamp = (mi, obj) => { if (isHost && story) lsSet(CAMP_KEY, { runId: camp.runId, mission: mi, obj: obj | 0, diff: camp.diff, char: myChar(), t: Date.now() }); };
    // each player banks their own reward for a level exactly once per run (a duplicate event or a replayed run can't pay twice)
    async function bankLevel(d) {
      const key = `${d.runId || camp.runId}:${d.mission}`, claimed = lsGet(CLAIM_KEY, []);
      if (claimed.includes(key)) return 'rewards already collected';
      claimed.push(key); lsSet(CLAIM_KEY, claimed.slice(-300));
      const sp = storyProgress(), ch = myChar();
      if (isHost) sp.unlocked = Math.max(sp.unlocked, d.mission + 1);   // the host keeps the campaign progress
      sp.best[d.mission] = Math.max(sp.best[d.mission] || 0, ({ easy: 1, normal: 2, hard: 3 })[d.diff] || 1);
      sp.chars[ch] = (sp.chars[ch] || 0) + 1; saveStory(sp);   // everyone keeps their own character's history
      let res = null; try { res = await profile.matchDone({ ...stats, win: 1, draw: false, rounds: 1, botsOnly: true }); } catch (e) { /* offline: saved locally */ }
      gunXPSaved = false; await saveGunXp(); for (const k of Object.keys(gunXP)) delete gunXP[k]; gunXPSaved = false;
      for (const k of Object.keys(stats)) stats[k] = 0;
      return res ? `+${res.coins} coins · +${res.xp} XP` : 'rewards saved';
    }
    async function levelEnd(d) {
      if (camp.ended === d.mission) return; camp.ended = d.mission;
      campHold = true; try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* not locked */ }
      const m = MISSIONS[d.mission] || {}, nxt = MISSIONS[d.mission + 1];
      if (!d.chapterEnd && nxt) storyUI().transition(d.mission + 1, 'saving…'); else if (nxt) storyUI().chapterCard(m.chapterIndex); else storyUI().finalCard('', m.chapter);
      if (!m.somber) audio.play('win');   // a level that ends on a loss keeps its silence: no fanfare, and the reward is banked without a line on screen
      const rw = await bankLevel(d); SC.reward(m.somber ? '' : rw);
      if (!isHost) return;   // the host moves everyone on
      saveCamp(nxt ? d.mission + 1 : d.mission, 0);
      if (!d.chapterEnd && nxt) setTimeout(() => goLevel(d.mission + 1), 1600);
      else setTimeout(() => openHub(nxt ? nxt.chapterIndex : CHAPTERS.length), nxt ? 5500 : 9000);
    }
    function resetLevel() {   // the last level's leftovers: other players' bodies, smoke, drops, decals, grenades in the air
      for (const [id, r] of rigs) { if (id === myId) continue; dropRig(r); rigs.delete(id); }
      st.players.clear(); st.bomb = null; onFx([]); onDrops([]);
      for (const d of decals) fx.remove(d); decals.length = 0; if (cfx) cfx.clear(); gunFx.clear();
      for (const [id, f] of flying) { fx.remove(f.m); flying.delete(id); }
      if (SC) SC.reset();
    }
    const hostInfo = () => { loadout.T = profile.loadoutFor('T'); loadout.CT = profile.loadoutFor('CT'); return { ...hello, loadout: sanitizeLoadout(loadout), agent: sanitizeAgent({ T: loadout.T.agent, CT: loadout.CT.agent }), knife: sanitizeKnife({ T: loadout.T.knife, CT: loadout.CT.knife }) }; };
    function goLevel(mi) {   // host: the next level, same session, same squad
      const m = MISSIONS[mi]; if (!m || !isHost) return;
      camp.mission = mi; camp.phase = 'loading'; campHold = true; camp.ended = -1;
      send('camp', { phase: 'transition', mission: mi, runId: camp.runId });
      storyUI().transition(mi, 'loading…'); SC.hub(null);
      setTimeout(() => {
        const people = [...match.players.values()].filter((p) => !p.bot).map((p) => { const own = p.homeChar || p.char; return { id: p.id, char: (camp.party.get(p.id) || {}).char || (own === 'recruit' ? null : own) }; });   // homeChar: who they picked, when a level had them play its featured character (they used to stay that character for good)
        try { if (mapId !== m.map) buildMap(m.map); } catch (e) { toast('Could not build ' + m.name + ': ' + (e.message || e)); }
        resetLevel();
        const old = match, mine = people.find((p) => p.id === myId) || {};
        match = new StoryMatch({ W, mode, mapId, botLevel, send: (t, d, to) => { if (session) session.send(t, d, to); }, onLocal: local }, { mission: mi, diff: camp.diff, host: mine.char || myChar(), runId: camp.runId, obj: camp.resumeObj || 0, seen: storyProgress().unlocked > mi });   // seen: this level has been finished before on this save (its no-skip scene may then be skipped)
        camp.resumeObj = 0; match.hostId = myId; match.killFx = old.killFx; bots = new Bots(match); brkSync();   // (this mission's own glass, props and cover: whole)
        const mp = match.add(myId, hostInfo()); mp.local = true; me.team = mp.team;
        for (const p of people) if (p.id !== myId) match.add(p.id, { ...(camp.info.get(p.id) || { name: 'Player' }), char: p.char || undefined });
        camp.party.clear();
        send('camp', { phase: 'load', mission: mi, map: m.map, runId: camp.runId });
        camp.ready = new Set([myId]);
        const t0 = performance.now(), need = () => [...match.players.values()].filter((p) => !p.bot).map((p) => p.id);
        const wait = setInterval(() => {
          const ids = need(), n = ids.filter((id) => camp.ready.has(id)).length;
          SC.status(n < ids.length ? `waiting for the squad to load (${n}/${ids.length})…` : 'everyone is here');
          if (n >= ids.length || performance.now() - t0 > 25000) { clearInterval(wait); startLevel(); }
        }, 250);
      }, 900);
    }
    function startLevel() {
      camp.phase = 'level'; campHold = false; started = true;
      saveCamp(camp.mission, match.startObj || 0);
      match.start(); send('lobby', { mode, map: mapId, bot: botLevel, started: true, ranked, weather, cmap: cmapOf(mapId) });
      send('camp', { phase: 'go', mission: camp.mission }); SC.hideCard(); SC.hub(null); if (!smoke) lock();
    }
    // ---- the chapter hub (between chapters, same party) ----
    function openHub(ci) {
      camp.phase = 'hub'; camp.hubChapter = ci; campHold = true;
      const taken = new Set();
      camp.party = new Map([...match.players.values()].filter((p) => !p.bot).map((p) => {
        let c = p.char && p.char !== 'recruit' && !taken.has(p.char) ? p.char : SQUAD.find((k) => !taken.has(k)); taken.add(c);
        return [p.id, { id: p.id, name: ((camp.info.get(p.id) || {}).name || (p.id === myId ? myName : 'Player')), char: c, ready: false }];
      }));
      broadcastHub();
    }
    function broadcastHub() { const d = { phase: 'hub', chapter: camp.hubChapter, party: [...camp.party.values()] }; send('camp', d); renderHub(d); }
    function renderHub(d) {
      campHold = true; try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* not locked */ }
      storyUI().hideCard();
      SC.hub({ ...d, on: { char: (c) => campAct({ char: c }), ready: (r) => campAct({ ready: r }), loadout: openLoadout, start: hubStart, leave: () => quit() } });
    }
    const campAct = (a) => { if (isHost) hubAct(myId, a); else toHost('campHub', a); };
    function hubAct(id, a) {
      const p = camp.party.get(id); if (!p || !a || typeof a !== 'object') return;
      if (a.char && SQUAD.includes(a.char) && ![...camp.party.values()].some((q) => q !== p && q.char === a.char)) { p.char = a.char; p.ready = false; }
      if ('ready' in a) p.ready = !!a.ready;
      broadcastHub();
    }
    function hubStart() { if (!isHost || camp.phase !== 'hub') return; const mi = MISSIONS.findIndex((m) => m.chapterIndex === camp.hubChapter); if (mi >= 0) goLevel(mi); }
    // change your loadout without leaving the party: the inventory over the hub, then back
    let loadMenu = null;
    function openLoadout() {
      if (loadMenu) return; SC.hub(null);
      loadMenu = new Menu(cfg, profile, { play: () => {}, lobbies: () => ({ close() {}, announce() {}, update() {} }), toast, sound: (n) => audio.play(n), mapPreview, settings: () => S, saveSettings: (v) => { S = v; saveSet(v); }, announce: () => {},
        back: () => { loadMenu.hide(); loadMenu = null; const info = hostInfo(); if (isHost) camp.info.set(myId, info); else toHost('loadout', { loadout: info.loadout, agent: info.agent, knife: info.knife }); if (camp.phase === 'hub') renderHub({ phase: 'hub', chapter: camp.hubChapter, party: [...camp.party.values()] }); } });
      loadMenu.tab = 'inv'; loadMenu.show();
    }
    // a client: what the host says the campaign is doing
    function onCamp(d) {
      if (!d || typeof d !== 'object') return;
      storyUI();
      if (d.runId) camp.runId = d.runId;
      if (d.phase === 'transition') { camp.phase = 'loading'; campHold = true; SC.transition(d.mission, 'loading…'); SC.hub(null); try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* not locked */ } }
      if (d.phase === 'load') {
        camp.phase = 'loading'; campHold = true; camp.mission = d.mission | 0; camp.ended = -1; SC.transition(d.mission, 'loading…'); SC.hub(null);
        try { if (!MAPS[d.map]) throw new Error('unknown map'); if (mapId !== d.map) buildMap(d.map); resetLevel(); toHost('campReady', d.mission); SC.status('loaded · waiting for the squad…'); }
        catch (e) { d.tries = (d.tries || 0) + 1; if (d.tries < 3) { SC.status('loading failed, retrying…'); setTimeout(() => onCamp(d), 1500); } else { toast('Could not load the level'); quit(); } }
      }
      if (d.mission != null && d.phase !== 'hub') camp.mission = d.mission | 0;
      if (d.phase === 'go') { camp.phase = 'level'; campHold = false; SC.hideCard(); SC.hub(null); lock(); }
      if (d.phase === 'hub') { camp.phase = 'hub'; camp.hubChapter = d.chapter; camp.party = new Map((d.party || []).map((p) => [p.id, p])); renderHub(d); }
    }
    // someone joins (or comes back) mid-campaign: catch them up on where the squad is
    function campWelcome(peer) {
      if (camp.phase === 'hub') { if (!camp.party.has(peer)) { const taken = new Set([...camp.party.values()].map((p) => p.char)); camp.party.set(peer, { id: peer, name: (camp.info.get(peer) || {}).name || 'Player', char: SQUAD.find((k) => !taken.has(k)) || 'ricky', ready: false }); } broadcastHub(); }
      else if (camp.phase === 'loading') send('camp', { phase: 'load', mission: camp.mission, map: mapId, runId: camp.runId }, peer);
      else if (match && match.push) { send('camp', { phase: 'go', mission: camp.mission, runId: camp.runId }, peer); match.push(true); }
    }
    const st = { phase: 'warmup', timer: 0, round: 0, score: { T: 0, CT: 0 }, bomb: null, effects: [], drops: [], history: [], roster: new Map(), players: new Map() };
    const stats = { k: 0, d: 0, a: 0, hs: 0, mvp: 0, plant: 0, defuse: 0, pistol: 0, smg: 0, knife: 0, nade: 0, roundWin: 0, dmg: 0 };

    // ---- the local player ----
    const me = { id: myId, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, crouch: 0, onGround: true, alive: false, team: 'T', hp: 100, armor: 0, helmet: false, money: 0,
      inv: {}, nades: [], cur: 2, last: 1, nadeSel: 0, cd: 0, reload: 0, deploy: 0, spray: 0, sprayT: 0, punch: 0, scoped: 0, ads: 0, burst: false, burstLeft: 0, flash: 0, defuser: false, inspect: 0, knifeSwing: 0, stepT: 0, wasGround: true, lean: 0, leanWant: 0, prone: 0, proneWant: false };

    // ---- world ----
    // what shiny things reflect (Medium and up): this map's own sky, horizon haze, sunlit ground and the sun, blurred
    // into a tiny environment map once per map. Gun metal, knives, scopes and brass pick it up like real metal.
    let envRT = null, envHdrOf = null;
    // the real thing (Medium and up): a photographed HDR sky for this map (env_<sky>.rgbe, from Poly Haven, CC0; see
    // browserdev/hdribuild.py), turned so its sun sits where the map's sun is, the sun disc clamped (the baked lightmap and
    // the sun light already carry direct sunlight) and its brightness matched to the map's own sky colour. Prefiltered
    // into a PMREM once per map; until it arrives (or if it can't load) the painted environment below is used.
    const envCache = new Map();
    function envSky(B) { if (B.photo) return B.photo; const c = new THREE.Color(B.sky || 0x88aadd); return c.r + c.g + c.b < 0.15 ? 'night' : 'sunrise'; }
    function setEnvHDR(B) {
      const name = envSky(B);
      const got = envCache.get(name) || fetch(`env_${name}.rgbe`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      envCache.set(name, got); if (lc && lc.open) lc.track('Light', got);
      got.then((buf) => {
        if (!buf || buf.byteLength !== 512 * 256 * 4 || !W || W.B !== B || !P.env) return;
        const w = 512, h = 256, src = new Uint8Array(buf), out = new Uint16Array(w * h * 4), sd = B.sunDir || [0.6, 0.7, 0.4];
        const shift = Math.round((Math.atan2(sd[2], sd[0]) / (Math.PI * 2)) * w);   // three.js equirect: u = atan(z, x) / 2pi + 0.5
        const sc = new THREE.Color(B.sky || 0x88aadd), target = Math.max(0.03, (0.2126 * sc.r + 0.7152 * sc.g + 0.0722 * sc.b) * 1.4);
        let sum = 0, n = 0;
        for (let y = h / 2; y < h; y++) for (let x = 0; x < w; x += 4) { const i = (y * w + x) * 4, e = src[i + 3]; if (e) { const f = Math.pow(2, e - 136); sum += Math.min(40, 0.2126 * src[i] * f + 0.7152 * src[i + 1] * f + 0.0722 * src[i + 2] * f); n++; } }
        const k = n && sum > 0 ? target / (sum / n) : 1, toH = THREE.DataUtils.toHalfFloat;
        // below the horizon the photo shows where it was taken (a meadow, a car park): steel and the undersides of everything
        // reflected green grass in a fort yard. From 6 degrees under the horizon down it is this map's own ground: the
        // hemisphere light's ground colour, as bright against the sky as that light has it
        const gc = new THREE.Color((B.amb || [])[1] || 0x555555), ac = new THREE.Color((B.amb || [])[0] || 0xffffff), gk = target / Math.max(0.05, 0.2126 * ac.r + 0.7152 * ac.g + 0.0722 * ac.b);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4, o = (y * w + ((x + shift) % w + w) % w) * 4, e = src[i + 3], f = e ? Math.pow(2, e - 136) * k : 0;
          let r = src[i] * f, g = src[i + 1] * f, b = src[i + 2] * f; const m = Math.max(r, g, b), cap = 60 * k;
          if (m > cap) { const s = cap / m; r *= s; g *= s; b *= s; }
          if (y < h / 2) { const t = Math.min(1, (h / 2 - y) / (h / 30)); r += (gc.r * gk - r) * t; g += (gc.g * gk - g) * t; b += (gc.b * gk - b) * t; }
          out[o] = toH(r); out[o + 1] = toH(g); out[o + 2] = toH(b); out[o + 3] = toH(1);
        }
        const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
        tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
        const pm = new THREE.PMREMGenerator(renderer);
        const rt = pm.fromEquirectangular(tex); pm.dispose(); tex.dispose();
        if (envRT) envRT.dispose();
        envRT = rt; envHdrOf = B; scene.environment = envRT.texture; vmScene.environment = envRT.texture;
      });
    }
    function setEnv(B) {
      if (envHdrOf === B) return;   // the photographed sky is already in
      const es =new THREE.Scene(), sd = new THREE.Vector3(...(B.sunDir || [0.6, 0.7, 0.4])).normalize();
      es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
        uniforms: { sky: { value: new THREE.Color(B.sky || 0x88aadd) }, fog: { value: new THREE.Color(B.fog || 0xccccbb) }, gnd: { value: new THREE.Color((B.amb || [])[1] || 0x776655) },
          sun: { value: new THREE.Color(B.sunColor || 0xffffff).multiplyScalar(B.sunI || 2.4) }, sd: { value: sd },
          photo: { value: (sky && sky.userData.photo) || null }, photoOn: { value: sky && sky.userData.photo ? 1 : 0 }, tint: { value: new THREE.Color(...(B.photoTint || [1, 1, 1])) } },
        vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 sky; uniform vec3 fog; uniform vec3 gnd; uniform vec3 sun; uniform vec3 sd; uniform sampler2D photo; uniform float photoOn; uniform vec3 tint; varying vec3 vD;
          void main() { float y = vD.y; vec3 c = y > 0.0 ? mix(fog * 1.1, sky, pow(y, 0.6)) : mix(fog * 0.8, gnd * 1.3, min(1.0, -y * 3.0));
            if (photoOn > 0.5 && y > 0.0) c = mix(fog, texture2D(photo, vec2(fract((atan(vD.z, vD.x) - atan(sd.z, sd.x)) / 6.2831853 + 0.5), asin(y) / 1.5707963)).rgb * tint, smoothstep(0.0, 0.15, y));
            c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.4);   // reflections in rough metal read greyer than the sky itself
            c += sun * (pow(max(dot(vD, sd), 0.0), 600.0) * 20.0 + pow(max(dot(vD, sd), 0.0), 8.0) * 0.25); gl_FragColor = vec4(c, 1.0); }` })));
      const pm = new THREE.PMREMGenerator(renderer);
      if (envRT) envRT.dispose();
      envRT = pm.fromScene(es, 0.02); pm.dispose();
      scene.environment = envRT.texture; vmScene.environment = envRT.texture;
      es.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    // a player model leaving the scene: its name tag picture and bone texture leave the GPU with it
    function dropRig(r) { scene.remove(r.g); if (r.blob) scene.remove(r.blob); if (r.tag) { r.tag.material.map.dispose(); r.tag.material.dispose(); r.tag = null; } r.g.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); }); }
    // shaders for something new in the scene are built when it is made (a joining player, a rebuilt soldier), with the
    // scene's own lights and reflections, instead of on the first frame that shows it
    const warm = (obj) => { try { renderer.compile(obj, cam, scene); } catch (e) { /* built on first draw instead */ } };
    let loadMs = 0, memT = -1, lastMem = null;
    function buildMap(id) {
      const tLoad = performance.now();
      gfx.bootMark(true); bootT = 0; playT = 0;   // a phone that dies (memory) between here and 20 s of play reopens a tier lower
      if (W) { scene.remove(W.group); if (W.dispose) W.dispose(); W.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh && o.material) for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) o.material[k].dispose(); }); dropPeople(); }   // the last map's people too: the next map's are loaded as they appear. The placed models' textures too (a tier step down may not use those files again; a rebuild that does re-uploads them)
      mapId = id; const wx = weather && WEATHER[weather] && weather !== 'day' ? weather : null;
      W = buildWorld(E, wx ? { ...MAPS[id], build: () => applyWeather(MAPS[id].build(), wx) } : MAPS[id], scene, Q, { ...gfx.worldOpts(), dynShadows: dsh ? P.shadows.cascades.length : 0, prebaked: BAKE[id] });
      if (W.txUsed) pruneTx(W.txUsed);   // photos only the previous map or tier used leave the GPU
      if (precip) { precip.dispose(); precip = null; }
      audio.occlude((x, y, z, L) => W.los({ x: L.x, y: L.y, z: L.z }, { x, y: y + 1.0, z }));
      audio.indoor(() => { const c = cam.position, r = W.roofAt ? W.roofAt(c.x, c.z) : -99; return r > c.y ? 1 : 0; });   // under a roof: shots ring in the room
      if (W.B.precip && P.precip) precip = new Precip(scene, W.B.precip, P.precip);
      const B = W.B;
      if (sky) { scene.remove(sky); if (sky.userData.dispose) sky.userData.dispose(); sky = null; }
      if (!P.env && envRT) { envRT.dispose(); envRT = null; envHdrOf = null; scene.environment = null; vmScene.environment = null; }   // a tier without reflections gives the old sky map back
      const lit = dressScene(scene, B, false, P.clouds, Q >= 1 ? 2048 : 1024); sunLight = lit.sun; sky = lit.sky; sunDir = lit.dir;
      sky.userData.onPhoto = () => { if (envRT) setEnv(B); };   // reflections pick up the real sky once it's in
      vmHemi.color.set(B.amb[0]); vmHemi.groundColor.set(B.amb[1]); vmSun.color.set(B.sunColor);
      if (P.env) { setEnv(B); setEnvHDR(B); }
      // occlusion culling: the map's precompiled visibility set, if it was compiled from this exact map (pvs.js)
      culler = null;
      const pd = PVS_DATA[id];
      if (pd && pd.hash === mapHash(B)) {
        culler = new PVSCuller(decodePVS(pd), B);
        for (const c of W.chunks) { const bb = c.geometry.boundingBox; culler.addBox(c, bb.min.x, bb.min.z, bb.max.x, bb.max.z); }
      }
      W.spinners = []; W.breakables = []; for (const p of B.props) { const m = makeProp({ ...p, y: W.H(Math.floor(p.x), Math.floor(p.z)), fit: roomAbove(W, p) }); W.group.add(m); if (culler) culler.add(m, p.x, p.z); if (m.userData.spin) W.spinners.push(m.userData.spin); if (m.userData.breakable) W.breakables.push(m); }
      if (W.placements && W.placements.length) { W.models = placeModels(W.placements, { hq: P.hqModels && P.props.hq && !gfx.mobile, far: P.props.near, max: P.props.max }); W.group.add(W.models); }   // real crates, barrels, windows, shutters and litter (glb.js), instanced
      if (!parts) parts = new Particles(scene, (x, z, y) => (W ? W.groundAt(x, z, (y ?? 60) - 0.3, 0.05) : 0));   // the floor under the particle itself (it used to be the highest thing within 40 cm: dust from a wall hit jumped onto the wall's top)
      if (!cfx) cfx = createCombatFx({ scene, W, parts, audio, cam, hq: !P.lite, ultra: gfx.tier === 'ultra' }); else cfx.setWorld(W);
      cfx.setGore(S.gore ?? 2);   // holes, blood, sparks, smoke that fills rooms, fire, ripples
      if (!dfx) dfx = createDestructFx({ scene, cfx, parts, audio, cam }); brkSync(); if (!mfx) mfx = createMovablesFx({ scene, audio, cam, parts, model: P.dress === false ? null : propModel }); movSync(); if (!prints) prints = createPrints({ scene, W }); else prints.setWorld(W);   // glass, props and cover as they stand now
      cfx.setFx({ density: S.fxDensity ?? 1, decalLife: S.decalLife ?? 30 }); parts.light = cfx.lightAt; parts.view = cam;   // how much is thrown and how long marks stay (settings); debris takes the light of where it is
      setRagdolls(W, P.ragdolls ?? 3);   // bodies go limp on this map's floors and walls; how many fall at once is the tier's
      hud.radarBase(W);
      if (SC) SC.setWorld(W);
      // shaders for the new map built now (behind the loading card), not on the first frames of play: phones hitched there
      try { renderer.compile(scene, cam); } catch (e) { /* warmed on first draw instead */ }
      // the composite and bloom passes too (their first use was the first frame of play)
      try { if (postOn()) { postTarget(); renderer.compile(post.scene, post.cam); if (post.bt) renderer.compile(post.bscene, post.cam); } } catch (e) { /* on first draw instead */ }
      loadMs = performance.now() - tLoad; memT = 12;
      if (lc && lc.open) lc.built();   // the card now counts what is still arriving (and goes when it is in)   // memory is added up once the map's pictures and models have had time to arrive
    }
    // texture and mesh memory against the profile's budget (an estimate from sizes: graphics.js memEstimate). Over it,
    // Auto on the console builds the next map with smaller textures; nothing is rebuilt mid-round.
    const memCheck = () => { try { lastMem = memEstimate(scene, vmScene); if (gfx.overBudget(lastMem) && gfx.trimTextures()) toast('Graphics: smaller textures from the next map on (memory)'); } catch (e) { lastMem = null; } };

    // ---- being shot, and shooting someone (hurt.js): the story leans on the player, an online match gets the short mild
    // table; the club level is left as it was
    const hurtFx = makeHurt(), HT = () => (mode === 'story' ? HURT.story : HURT.online), hurtOn = () => mapId !== 'club', hShake = () => (hurtOn() ? shakeOf(S) : 1);
    const plainBody = (id) => hurtOn() && !(st.roster.get(id) || {}).boss;   // whose body shows a hit as a person's would: everyone but a boss, everywhere but the club
    let hurtO = hurtFx.out, tunEl = null, tunV = 0, voiceAt = 0;   // tunEl: the narrowed view on tiers with no composite pass (a dark edge only: no colour change there)
    // ---- remote players (rigs) ----
    const rigs = new Map();
    // a soft dark patch under each player (contact shadow), cheap on every setting
    const blobGeo = new THREE.PlaneGeometry(1, 1), blobMat = new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    // gore on a kill. Max: a headshot takes the head off (a neck that pumps, skull and meat flying), a close shotgun blast
    // takes an arm, explosives blow the body apart. Heavy: explosions only. Low: blood only.
    const EXPLOSIVE = /^(he|c4|molotov|incgrenade|rocket|rocket_ball|triple_ball|dunk|explosion|bomb|vest)$/, FIRE = /^(molotov|incendiary|incgrenade|lava)$/;
    // a body takes a round: the spine gives for a moment, and the push rocks him so his legs step to catch him
    function hitReact(rg, dx, dz, group, k = 1, pellets = false) {
      rg.flinch = { x: dx, z: dz, t: group === 'legs' ? 0.3 : 0.22, d: group === 'legs' ? 0.3 : 0.22, k: (group === 'head' ? 1.3 : 1) * k, zone: group };
      soldierShove(rg, dx, dz, k * (pellets ? 0.45 : 1), group);
    }
    // and then, as a person would: the free hand goes to where it landed (hurt.js), and he is heard. The voice waits a
    // moment, so the round that kills him is not answered with a grunt
    function hitHuman(rg, id, dx, dz, group, k = 1) { if (!plainBody(id)) return; woundStart(rg, group, dx, dz, k); if (!(rg.gruntCd > 0)) rg.gruntT = 0.12; }
    // someone hit, heard where they stand: one voice at a time across the map, none under reduced violence or with Hit effects off
    function victimVoice(name, x, y, z, range) { const now = performance.now(); if (!painVoice(S) || now - voiceAt < 140) return; voiceAt = now; audio.at(name, x, y, z, cam, range, HT().voice * voiceOf(S)); }
    // a round's wounds on a body (ballistics.js decides how big and whether it went through): the bone under the hit,
    // the entry on the side facing the shooter, the exit out the back. A shotgun leaves a spread of pellet holes
    const WBONE = { head: ['Head'], chest: ['Spine2', 'Spine1'], stomach: ['Spine', 'Spine1'], legs: ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'] };
    function bodyWound(r, group, dir, wid, dist) {
      if (r.child) return;   // the story's children (figure.js) take no wounds
      if (!cfx || !cfx.wound || !r.bones) return; const G = goreOf(wid, dist); if (G.cls === 'none') return;
      const names = WBONE[group] || WBONE.chest, bone = r.bones[names[(Math.random() * names.length) | 0]] || r.bones.Spine2 || r.bones.Spine1; if (!bone) return;   // (the T file has no Spine2)
      const c = new THREE.Vector3(); bone.getWorldPosition(c); if (group === 'head') c.y += 0.06;
      const R = group === 'head' ? 0.1 : group === 'legs' ? 0.075 : 0.14, side = new THREE.Vector3(-dir.z, 0, dir.x);
      const n = G.cls === 'shotgun' ? (G.k >= 1 ? 3 : 5) : 1, size = { pistol: 0.035, magnum: 0.05, rifle: 0.045, sniper: 0.06, shotgun: G.k >= 1 ? 0.04 : 0.018 }[G.cls] || 0.04;
      for (let k = 0; k < n; k++) {
        const o = side.clone().multiplyScalar((Math.random() - 0.5) * (n > 1 ? 0.22 : 0.08)); o.y += (Math.random() - 0.5) * (n > 1 ? 0.2 : 0.08);
        cfx.wound(bone, { x: c.x - dir.x * R + o.x, y: c.y - (dir.y || 0) * R + o.y, z: c.z - dir.z * R + o.z }, dir, size * (0.8 + Math.random() * 0.4), false, k ? 0 : G.cls === 'pistol' ? 6 : 4);
      }
      if (G.cls === 'rifle' || G.cls === 'sniper' || G.cls === 'magnum') cfx.wound(bone, { x: c.x + dir.x * R, y: c.y, z: c.z + dir.z * R }, dir, size * (G.cls === 'sniper' ? 2.6 : 1.9), true, 3);
    }
    function goreKill(r, vp, data, W2, dir, dist) {
      const g = S.gore ?? 2, at = (bone, fy) => { const b = r.bones && r.bones[bone]; if (b) { const v = new THREE.Vector3(); b.getWorldPosition(v); return v; } return new THREE.Vector3(vp.x, vp.y + fy, vp.z); };
      const cap = (parent, child, rad) => { const c = r.bones && cfx.stumpCap(r.bones[parent], r.bones[child], rad); if (c) (r.caps || (r.caps = [])).push(c); };
      if (r.child) return;   // a child's body (figure.js) falls whole, with no blood, at every Gore setting
      if (g <= 0) return;
      const wid = String(data.weapon || ''), bd = r.rag && r.rag.blastD;
      if (FIRE.test(wid)) return;   // burned: the body falls whole (a fire bottle used to blow people to pieces)
      // only a blast right on top of someone takes the body apart (a frag within 3 m, the bomb within 6); further out it throws him and he bleeds
      if (EXPLOSIVE.test(wid) && bd != null && bd > (wid === 'he' ? 3 : 6)) { cfx.blood(vp.x, vp.y + 1.1, vp.z, { x: dir.x, y: 0.3, z: dir.z }, false); cfx.pool(vp.x + dir.x * 0.8, vp.y, vp.z + dir.z * 0.8); return; }
      if (EXPLOSIVE.test(wid)) {
        cfx.gibs(vp.x, vp.y + 1.0, vp.z, 30, dir, 1.5); cfx.pool(vp.x, vp.y, vp.z); cfx.pool(vp.x + dir.x * 1.2, vp.y, vp.z + dir.z * 1.2);
        cfx.blood(vp.x, vp.y + 1.1, vp.z, { x: dir.x, y: 0.3, z: dir.z }, true); r.gibbed = true;
        if (g > 1 && r.soldier) {   // max: the head and an arm come away whole and fly with the blast
          cfx.limb('head', vp.x, vp.y + 1.6, vp.z, dir, r.headCol, 1.4, cutPiece(r, 'head')); cfx.limb('arm', vp.x + dir.z * 0.3, vp.y + 1.3, vp.z - dir.x * 0.3, { x: dir.x + dir.z * 0.6, y: 0, z: dir.z - dir.x * 0.6 }, r.armCol, 1.3, cutPiece(r, 'armRight'));
        }
        return;
      }
      const knife = W2.cat === 'knife' || data.weapon === 'knife', G = goreOf(data.weapon, dist);
      // every kill leaves its wounds on the body: an entry hole facing the shooter, and for rifles, magnums and big
      // rounds a larger torn exit on the far side; they keep bleeding onto the floor for a few seconds
      if (!knife && G.cls !== 'none') bodyWound(r, data.head ? 'head' : 'chest', dir, data.weapon, dist);
      if (g < 2) return;
      // max gore, by what the round can really do (ballistics.js): a pistol round makes holes; a rifle up close can take
      // a hand or an arm; a shotgun close blows pieces off (less with distance: wounds, then pellet marks); a .338/.308
      // takes heads and limbs
      if (!knife && !data.head && (G.cls === 'rifle' && G.k >= 2 || G.cls === 'sniper')) {
        const side = Math.random() < 0.5 ? 'Left' : 'Right', roll = Math.random();
        if (G.cls === 'sniper' ? roll < 0.55 : roll < 0.12) {   // the arm, at the shoulder
          const sh = at(side + 'Arm', 1.4); r.lost = [side + 'Arm']; cap(side + 'Shoulder', side + 'Arm', 5.5); cfx.gibs(sh.x, sh.y, sh.z, 6, dir, 1.0);
          if (r.soldier) cfx.limb('arm', sh.x, sh.y, sh.z, dir, r.armCol, 1.1, cutPiece(r, 'arm' + side));
          cfx.fountain(() => (r.g.visible ? at(side + 'Shoulder', 1.4) : null), 1.8, { x: dir.x, y: 0.6, z: dir.z });
        } else if (G.cls === 'rifle' ? roll < 0.4 : roll < 0.8) {   // the hand, at the wrist (it was up holding the gun)
          const hd = at(side + 'Hand', 1.2); r.lost = [side + 'Hand']; cap(side + 'ForeArm', side + 'Hand', 3.2); cfx.gibs(hd.x, hd.y, hd.z, 3, dir, 0.8);
          if (r.soldier) cfx.limb('arm', hd.x, hd.y, hd.z, dir, r.armCol, 0.9, cutPiece(r, 'hand' + side));
          cfx.fountain(() => (r.g.visible ? at(side + 'ForeArm', 1.2) : null), 1.4, { x: dir.x * 0.5, y: 0.3, z: dir.z * 0.5 });
        }
      }
      if (data.head && !knife && (G.cls === 'pistol' || (G.cls === 'shotgun' && G.k < 1))) {   // a pistol round or a far pellet: a hole and a burst of blood, the head stays on
        const h = at('Head', 1.7); cfx.gibs(h.x, h.y, h.z, G.cls === 'pistol' ? 3 : 1, dir, 0.6); cfx.blood(h.x, h.y, h.z, { x: dir.x, y: 0.2, z: dir.z }, true);
        return;
      }
      if (G.cls === 'shotgun' && G.k < 2 && !data.head) { const c = at('Spine2', 1.3); cfx.blood(c.x, c.y, c.z, dir, G.k > 0); if (G.k > 0) cfx.gibs(c.x, c.y, c.z, 3, dir, 0.6); return; }   // past 4 m the pellets wound; past 10 m they only mark
      if (data.head && !knife) {
        const h = at('Head', 1.7); r.lost = ['Head']; cap('Neck', 'Head', 6.5);
        cfx.gibs(h.x, h.y, h.z, 12, dir, 0.9); cfx.blood(h.x, h.y, h.z, { x: dir.x, y: 0.2, z: dir.z }, true);
        if (r.soldier && (G.cls === 'sniper' || (G.cls === 'shotgun' && G.k >= 2) || (G.cls === 'rifle' && G.k >= 2 && Math.random() < 0.35) || (G.cls === 'magnum' && dist < 3))) cfx.limb('head', h.x, h.y, h.z, dir, r.headCol, 0.8, cutPiece(r, 'head'));   // a big round or close range: the head goes with it, otherwise it bursts
        cfx.fountain(() => (r.g.visible ? at('Neck', 1.55) : null), 2.8, { x: -dir.x * 0.3, y: 1, z: -dir.z * 0.3 });
      } else if (W2.pellets > 1 && dist < 4) {
        const side = Math.random() < 0.5 ? 'Left' : 'Right', sh = at(side + 'Arm', 1.4); r.lost = [side + 'Arm']; cap(side + 'Shoulder', side + 'Arm', 5.5);
        cfx.gibs(sh.x, sh.y, sh.z, 8, dir, 1.1); if (r.soldier) cfx.limb('arm', sh.x, sh.y, sh.z, dir, r.armCol, 1.1, cutPiece(r, 'arm' + side));
        cfx.fountain(() => (r.g.visible ? at(side + 'Shoulder', 1.4) : null), 1.8, { x: dir.x, y: 0.6, z: dir.z });
        const c = at('Spine1', 1.15); cfx.gibs(c.x, c.y, c.z, 6, dir, 0.8); if (cfx.heart && dist < 4) cfx.heart(c.x, c.y + 0.1, c.z, dir, 0.9);   // and the torso opens up (point blank: the heart with it)
      } else if (knife) {   // the blade: the throat or the gut, pumping out sideways
        const c = at(data.head ? 'Neck' : 'Spine2', 1.3); cfx.fountain(() => (r.g.visible ? at(data.head ? 'Neck' : 'Spine2', 1.3) : null), 2.2, { x: dir.z * 0.8, y: 0.5, z: -dir.x * 0.8 }); cfx.blood(c.x, c.y, c.z, dir, true);
        if (!data.head) cfx.gibs(c.x, c.y - 0.2, c.z, 4, dir, 0.4);
      } else if ((W2.dmg || 0) >= 80) {   // a rifle round that size: an exit wound, out the back, with what it took along
        const c = at('Spine2', 1.3); cfx.gibs(c.x + dir.x * 0.2, c.y, c.z + dir.z * 0.2, 7, dir, 1.0); cfx.blood(c.x, c.y, c.z, dir, true);
        if (cfx.heart && Math.random() < ((W2.dmg || 0) >= 100 || dist < 4 ? 1 : 0.4)) cfx.heart(c.x + dir.x * 0.25, c.y, c.z + dir.z * 0.25, dir, 1.1);   // max gore: the chest blown open throws the heart out with the rest
      }
    }
    // the look a player wears: a story character or story person, the boss, or the agent they picked for their team
    function lookFor(info, team, useS) {
      const role = info.look && STORY_LOOKS[info.look] ? 'look:' + info.look : info.boss === 'ballin' || info.boss === true ? 'boss' : info.char && CHARACTERS[info.char] ? info.char : '';
      const agentId = (info.agent || {})[team] || (team === 'T' ? 'a_t_default' : 'a_ct_default'), a = AGENT_BY_ID[agentId] || AGENT_BY_ID[team === 'T' ? 'a_t_default' : 'a_ct_default'];
      const cl = role && CHARACTERS[role] && CHARACTERS[role].look;
      const real = cl && useS && P.hqModels && !civLook(cl) && !suitLook(cl) ? { ...cl, real: true, head: cl.skin || cl.head, hat: cl.realHat || cl.hat } : cl;   // a squad character that is neither a person nor a mascot suit: the realistic body on Medium and up
      return role.startsWith('look:') ? STORY_LOOKS[info.look] : role === 'boss' ? BOSS_LOOK : role ? real : a.look;
    }
    // your own arms in first person wear what you wear (they were the team's sleeve and glove whatever your costume)
    const armsOf = (id, team) => armColours(lookFor(st.roster.get(id) || {}, team, charsReady()), team);
    const NOINFO = {}, keep = (r) => { const info = st.roster.get(r.id0) || NOINFO, team = info.team || 'T', useS = charsReady(); r.kA = (info.agent && info.agent[team]) || (team === 'T' ? 'a_t_default' : 'a_ct_default'); r.kT = team; r.kU = useS; r.kL = info.look; r.kB = info.boss; r.kC = info.char; r.kZ = info.scale; r.kV = useS ? soldierModelsV() : -1; r.kH = P.hqModels; r.kG = useS && peo() ? pGen : -1; };   // what rigFor's quick check compares
    function rigFor(id) {
      const r0 = rigs.get(id), info = st.roster.get(id) || NOINFO, team = info.team || 'T';
      const agentId = (info.agent && info.agent[team]) || (team === 'T' ? 'a_t_default' : 'a_ct_default');
      const useS = charsReady();
      // asked for every player every frame: nothing is built unless one of the things the body depends on changed (the key string below was made each time)
      if (r0 && r0.kA === agentId && r0.kT === team && r0.kU === useS && r0.kL === info.look && r0.kB === info.boss && r0.kC === info.char && r0.kZ === info.scale && r0.kV === (useS ? soldierModelsV() : -1) && r0.kH === P.hqModels && r0.kG === (useS && peo() ? pGen : -1) && (r0.dieT != null || r0.pk === (r0.pn && personReady(r0.pn) ? 'p' : ''))) return r0;   // the realistic animated soldier on every quality (11k triangles); the simple rig only while it loads
      const role = info.look && STORY_LOOKS[info.look] ? 'look:' + info.look : info.boss === 'ballin' || info.boss === true ? 'boss' : info.char && CHARACTERS[info.char] ? info.char : '';   // story mode: squad characters, story people, the boss
      const rs = info.scale || (role === 'boss' ? BOSS.model.scale : 1);
      const pp = useS ? peo() : null, key0 = agentId + team + (useS ? 'S' + soldierModelsV() + (P.hqModels ? 'h' : '') + (pp ? 'P' + pGen : '') : '') + role + rs, pkey = (n) => (n && personReady(n) ? 'p' : '');   // rebuilt once the real soldier model arrives, and once the look's person has
      if (r0 && r0.key === key0 + (r0.dieT != null ? r0.pk : pkey(r0.pn))) { keep(r0); return r0; }   // (a body lying dead is not built again because its person arrived: it would stand up and fall a second time)
      if (r0) dropRig(r0);
      let look = lookFor(info, team, useS);
      const pn = pp && look.person ? look.person.n || look.person : null;
      if (look.person && !pn) look = { ...look, person: undefined };   // no people on this tier: the built body, whatever else has loaded one
      else if (pn) { if (personReady(pn)) look = { ...look, lod: r0 && r0.pFar === false ? pp.near : pp.far }; else needPerson(pn, pp.far); }   // the far level first (the smallest file); the frame loop asks for the near one when they are near
      const r = useS ? makeSoldier(look, team, P.hqModels) : makePlayer(look, team); r.pn = pn; if (r0 && r0.pn === pn) r.pFar = r0.pFar;
      if (rs !== 1) r.g.scale.setScalar(rs);
      markCaster(r.g);   // drawn into the dynamic player-shadow map (Medium and up)
      r.blob = new THREE.Mesh(blobGeo, blobMat); r.blob.rotation.x = -Math.PI / 2; r.blob.renderOrder = 1; scene.add(r.blob); r.pk = pkey(pn); r.key = key0 + r.pk; r.id0 = id; keep(r); r.x = 0; r.y = 0; r.z = 0; r.t = Math.random() * 10; scene.add(r.g); rigs.set(id, r); warm(r.g);
      if (id !== myId) {  // teammates' names float over their heads
        const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d');
        g.font = 'bold 28px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.fillStyle = team === 'CT' ? '#9cc4ff' : '#ffd27a';
        const nm = String(info.name || '').slice(0, 18); g.strokeText(nm, 128, 34); g.fillText(nm, 128, 34);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
        sp.scale.set(1.3, 0.25, 1); sp.position.y = 2.15; sp.renderOrder = 5; r.g.add(sp); r.tag = sp;
      }
      return r;
    }

    // ---- first-person view model ----
    let lastMelee = false;
    const vmKeyOf = (it, wid, team, knife, att) => `${wid}|${SC && SC.melee ? 'saber' : ''}|${it && it.skin ? it.skin.uid : ''}|${team}|${knife ? knife.uid : ''}|${att ? (att.optic || '') + (att.muzzle || '') : ''}|${armsOf(myId, team).join('')}`;
    const vmPre = new Map();   // first-person guns built ahead of their first draw (warmLoadout)
    let vmOld = null, vmOldKind = 'rifle';   // the weapon being put away while the next comes up
    const vmRec = new VmRecoil();   // the view model's recoil springs (vmanim.js)
    let vmNext = null;   // phones: the full-file copy of the gun in your hands, fitted off screen until it can be swapped in (vmUpgrade)
    let vm = null, vmKey = '', vmSunK = 1, vmProbeK = 1, vmArms = null, vmKind = 'rifle', armsLate = false, fpTrig = 0; const vmProbe = [1, 1, 1], armsBy = new Map();
    function setViewModel() {
      const it = me.cur === 4 ? { wid: me.nades[me.nadeSel] } : me.inv[me.cur];
      const wid = it ? it.wid : null;
      const team = me.team, info = st.roster.get(myId) || {};
      const lo = loadout[team] || {}; const knife = mode === 'story' ? null : lo.knife;   // the story is played in issue kit: no skins, no costumes
      const att = wid ? myAtt(wid) : null;
      const key = vmKeyOf(it, wid, team, knife, att);
      if (key === vmKey) return; vmKey = key;
      if (vmOld) { vmScene.remove(vmOld); vmOld = null; }
      // the weapon in your hands goes away (holster) before the next one comes up: it stays in view for the first part
      // of the new weapon's draw time (no extra time: the draw is as long as it always was)
      if (vm && wid && me.alive && vm.visible && vm.userData.cls && !vm.userData.flop) { vmOld = vm; vmOldKind = vmKind; } else if (vm) vmScene.remove(vm);
      const [sleeve, glove, bareArm] = armsOf(myId, team);
      if (!wid) { vm = null; return; }
      if (wid === 'knife' && SC && SC.melee) vm = makeKnife('k_dildo', null, sleeve, glove);   // all anyone was allowed to keep
      else if (wid === 'knife') { const ki = knife ? itemInfo({ ...knife }) : null; vm = makeKnife(ki ? ki.weapon : null, knife && ki && !/:Vanilla$/.test(knife.def) ? skinTexture(knife, ki) : null, sleeve, glove); }   // Vanilla keeps the knife's own colours
      else if (G_BY_ID[wid]) { vm = makeGrenade(wid, sleeve, glove, true); vm.scale.setScalar(1.25); }
      else if (wid === 'c4') { vm = makeBomb(sleeve, glove, true); vm.scale.setScalar(0.9); }
      else if (it.skin && /:Finger Gun$/.test(it.skin.def)) vm = makeFingerGun(sleeve);   // the Finger Gun is literally a finger gun
      else { const pre = vmPre.get(key); vmPre.delete(key); const sk = it.skin, si = sk ? itemInfo(sk) : null, mk = () => makeGun(wid, sk && si ? skinTexture(sk, si) : null, sleeve, glove, true, att); vm = pre || mk(); vm.userData.remake = mk; }   // (remake: the same gun again, for vmUpgrade)
      const small = (W_BY_ID[wid] || {}).cat === 'pistol' || wid === 'zeus';
      vm.userData.base = small ? new THREE.Vector3(0.17 * S.hand, -0.16, -0.44) : new THREE.Vector3(0.19 * S.hand, -0.2, -0.46); vm.userData.ry = (small ? 0.28 : 0.16) * S.hand; vm.scale.multiplyScalar(small ? 0.62 : 0.85);
      vm.position.copy(vm.userData.base); vmScene.add(vm);
      // the real rigged arms hold it (fparms.js): one pair per team's sleeve, the built arms hidden; not for the joke
      // guns, left-handed play (the rig is right-handed) or Performance
      vmKind = wid === 'knife' ? 'knife' : G_BY_ID[wid] || wid === 'c4' ? 'ball' : (W_BY_ID[wid] || {}).cat === 'pistol' || wid === 'zeus' ? 'pistol' : vm.userData.pump ? 'shotgun' : 'rifle';
      const fingerGun = it && it.skin && /:Finger Gun$/.test(it.skin.def), joke = (wid === 'knife' && SC && SC.melee) || fingerGun || !!vm.userData.flop;
      if (vmArms) vmArms.root.visible = false;
      vmArms = null;
      if (P.hqModels && S.hand >= 0 && !joke && armsReady()) {
        vmArms = armsBy.get(sleeve + !!bareArm) || makeArms(sleeve, !!bareArm); if (vmArms) { armsBy.set(sleeve + !!bareArm, vmArms); if (!vmArms.root.parent) vmScene.add(vmArms.root); hideBuiltArms(vm, true); }
      }
      me.deploy = wid === 'knife' ? 0.25 : G_BY_ID[wid] ? 0.35 : (W_BY_ID[wid] || {}).cat === 'pistol' ? 0.35 : (W_BY_ID[wid] || {}).cat === 'sniper' ? 0.7 : 0.5; me.scoped = 0; audio.play('deploy');   // quick draws: fast-paced, R6-like
      vm.userData.feel = handlingOf(W_BY_ID[wid]); vmRec.reset();   // weight and recoil of this gun (looks only). phone6: its own key: the real model's fitting writes the manifest's hand places to userData.hand, which wiped these once the model landed
      me.deployD = me.deploy; vm.userData.cls = vmClass(W_BY_ID[wid] || (wid === 'knife' ? { cat: 'knife' } : null), vm.userData);
      me.inspect = 0;
      // the first time a weapon is drawn after you spawn (or buy / pick it up) the action is worked once (vmanim.js)
      const fk = me.cur + '|' + wid; me.flourishT = 0;
      if (!me.drawn) me.drawn = new Set();
      if (!me.drawn.has(fk) && FLOURISH[vm.userData.cls] && !vm.userData.flop) { me.drawn.add(fk); me.flourishD = FLOURISH[vm.userData.cls]; me.flourishT = me.flourishD; }
      me.holsterD = vmOld ? Math.min(0.2, me.deploy * 0.35) : 0;
    }

    // phones (models.js setFpLightFirst): your own gun comes up built from its light file (the M4: 1.5 MB, not 7.1) and the full file follows. A copy
    // of the same gun is then built from the full file off screen, and once it is fitted (its magazine, bolt, slide and hand places found) it takes
    // the light one's place at an idle moment only: not drawing, holstering, reloading, inspecting, throwing or swinging, not aimed in or scoped, the
    // trigger up and 0.5 s after the last shot. It keeps the light gun's place, scale and handling, so nothing moves; the arms take its hand places.
    function vmUpgrade() {
      if (vmNext && (!vm || vmNext.userData.forKey !== vmKey)) vmNext = null;   // the weapon changed: that copy is not wanted any more
      if (!vm || !vm.userData.fpLight || !vm.userData.fpFull || !vm.userData.remake) return;
      if (!vmNext) { vmNext = vm.userData.remake(); vmNext.userData.forKey = vmKey; return; }
      if (!vmNext.userData.real) return;   // still fitting: the built stand-in must never show
      if (vmNext.userData.fpLight) { vm.userData.fpLight = null; vmNext = null; return; }   // (no full file after all: keep the light gun)
      const idle = me.deploy <= 0 && !vmOld && me.reload <= 0 && !(me.inspect > 0) && !(me.flourishT > 0) && !(me.ads > 0.005) && !(me.scoped > 0) && !(me.throwK > 0) && !(me.knifeSwing > 0)
        && performance.now() - (me.lastShotAt || 0) > 500 && !mouseBtn[0] && !E.input.touch.buttons.has('fire');
      if (!idle) return;
      const o = vm, n = vmNext; vmNext = null;
      for (const k of ['base', 'ry', 'feel', 'cls', 'sc', 'remake']) if (o.userData[k] !== undefined) n.userData[k] = o.userData[k];
      n.scale.copy(o.scale); n.position.copy(o.position); n.quaternion.copy(o.quaternion); n.visible = o.visible;
      vmScene.remove(o); vmScene.add(n); vm = n; if (vmArms) hideBuiltArms(vm, true);
      vmUpgrade.n = (vmUpgrade.n || 0) + 1;   // (how many swaps: the checks read it)
    }

    // ---- reload animations: tilt the gun, drop the mag, bring a fresh one up, seat it, rack it -----------------------
    const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const bell01 = (a, b, x) => Math.sin(Math.PI * Math.max(0, Math.min(1, (x - a) / (b - a))));
    const _rv = new THREE.Vector3(), _rv2 = new THREE.Vector3();
    const EYE_RELIEF = { reddot: 0.17, holo: 0.18, acog: 0.13, iron: 0.4 };   // how far the sight sits in front of your eye when aimed in (metres)
    // every gun reloads its own way: how far it tilts, where the old mag goes, and how (and whether) it is charged.
    // charge: 'pull' (AR charging handle), 'side' (AK bolt on the right), 'slap' (the HK slap), 'bolt' (bolt-action),
    // 'slide' (pistol slide release), 'none'. Rounds left in the gun (a tactical reload) means no charge at all.
    const RSTYLE = {
      ak47: { tilt: 0.3, rock: 0.35, charge: 'side' }, galil: { tilt: 0.32, rock: 0.3, charge: 'side' },
      m4a4: { tilt: 0.42, charge: 'pull' }, m4a1s: { tilt: 0.42, charge: 'pull' }, scar20: { tilt: 0.4, charge: 'pull' }, sg553: { tilt: 0.4, charge: 'side' },
      famas: { tilt: 0.22, pitch: -0.25, charge: 'pull' }, aug: { tilt: 0.24, pitch: -0.3, charge: 'side' },
      mp5: { tilt: 0.36, charge: 'slap' }, ump: { tilt: 0.36, charge: 'slap' }, g3sg1: { tilt: 0.38, charge: 'slap' },
      mp7: { tilt: 0.3, charge: 'pull' }, mp9: { tilt: 0.3, charge: 'pull' }, mac10: { tilt: 0.45, flick: true, charge: 'pull' }, tec9: { tilt: 0.4, flick: true, charge: 'slide' },
      bizon: { tilt: 0.3, charge: 'side' }, p90: { tilt: 0.2, pitch: 0.25, top: true, charge: 'side' },
      ssg08: { tilt: 0.35, charge: 'bolt' }, awp: { tilt: 0.38, charge: 'bolt' },
      m249: { tilt: 0.55, cover: true, charge: 'none' }, negev: { tilt: 0.55, cover: true, charge: 'none' },
      deagle: { tilt: 0.38, charge: 'slide', heavy: true }, r8: { tilt: 0.7, cyl: true, charge: 'none' }, dualies: { tilt: 0.3, charge: 'slide', dual: true },
      mag7: { tilt: 0.4, charge: 'none' },
    };
    const reloadStyle = (id) => RSTYLE[id] || ((W_BY_ID[id] || {}).cat === 'pistol' ? { tilt: 0.25, charge: 'slide' } : { tilt: 0.42, charge: 'pull' });
    function reloadPose(vm, w, k) {
      const ud = vm.userData, arm = ud.leftArm, mg = ud.magGroup;
      if (ud.cyl) ud.cyl.rotation.z = 0;
      if (k < 0 || !w) { arm.position.set(0, 0, 0); arm.rotation.set(0, 0, 0); if (mg) { mg.position.set(0, 0, 0); mg.rotation.set(0, 0, 0); mg.visible = !ud.magGhost; } if (arm.userData.shell) arm.userData.shell.visible = false; return; }
      const hand = ud.leftHand;
      if (w.shellReload) {   // one shell per cycle: the hand dips for a shell and thumbs it into the loading port
        const c = Math.sin(k * Math.PI), dip = Math.sin(k * Math.PI * 2);
        vm.rotation.z += 0.35 * c; vm.rotation.x += 0.1 * c;
        arm.position.set(0.02 * c, -0.08 * Math.max(0, dip) + 0.03 * c, 0.03 * c); if (arm.userData.shell) arm.userData.shell.visible = k > 0.15 && k < 0.6;
        return;
      }
      const S = reloadStyle(w.id), pistol = w.cat === 'pistol', tilt = sm(0, 0.14, k) * (1 - sm(0.82, 1, k)), rack = me.reloadEmpty && S.charge !== 'none';
      vm.rotation.z += S.tilt * tilt; vm.rotation.x += (0.12 + (S.pitch || 0)) * tilt; vm.position.y += (pistol ? 0.06 : 0.045) * tilt; vm.position.x -= (pistol ? 0.06 : 0.07) * tilt; vm.position.z += 0.04 * tilt;   // brought up and in, so the magazine well is in view
      if (S.rock) vm.rotation.x += S.rock * Math.sin(Math.PI * sm(0.36, 0.62, k)) * 0.35;   // an AK mag rocks in front-first
      if (S.flick) vm.rotation.z += 0.35 * Math.exp(-Math.pow((k - 0.2) / 0.05, 2));       // flick the empty out
      if (S.cover) { vm.rotation.z += 0.18 * Math.sin(Math.PI * sm(0.05, 0.9, k)); vm.position.x -= 0.02 * tilt; }
      if (S.cyl) { vm.rotation.z += 0.3 * tilt; vm.rotation.x -= 0.25 * Math.exp(-Math.pow((k - 0.3) / 0.06, 2)); }   // swing out, tip up to drop the empties
      if (S.cyl && ud.cyl) ud.cyl.rotation.z = 1.15 * sm(0.08, 0.2, k) * (1 - sm(0.66, 0.78, k));   // the cylinder itself swings out on its crane and snaps shut
      if (S.dual) vm.position.y -= 0.03 * tilt;
      const atMag = _rv.copy(ud.magPos).add(_rv2.set(0, -0.03, 0.02)), below = ud.magPos.clone().add(S.top ? _rv2.set(0.06, 0.3, 0.05) : S.cover ? _rv2.set(0.12, -0.3, 0.1) : _rv2.set(0.05, -0.38, 0.12));
      // an empty gun: the thumb drops the magazine and it falls free while the hand is already on its way to the pouch;
      // rounds left (a tactical reload): the hand takes the magazine out and keeps it (it goes in the pouch), so nothing
      // falls. Then the fresh one comes up, rocks or pushes in and seats (0.6, the click), and an empty gun is made ready.
      const empty = me.reloadEmpty && !S.top && !S.cover;
      const boltRel = rack && S.charge === 'pull' && !!ud.bolt;   // an AR locked open: the bolt catch is slapped (the bolt slams home) instead of the charging handle
      let tgt;
      if (empty && k < 0.3) tgt = hand.clone().lerp(below, sm(0.06, 0.3, k));
      else if (k < 0.12) tgt = hand.clone().lerp(atMag, sm(0, 0.12, k));
      else if (k < 0.3) tgt = atMag.clone().lerp(below, sm(0.12, 0.3, k));
      else if (k < 0.36) tgt = below.clone();
      else if (k < 0.6) tgt = below.clone().lerp(atMag, sm(0.36, 0.6, k));
      else if (k < 0.7 || !rack || S.charge === 'slide') tgt = atMag.clone().lerp(hand, sm(0.6, 0.78, k));
      else if (boltRel) {   // the heel of the hand on the bolt catch, left side above the magazine well
        const cat = ud.magPos.clone().add(_rv2.set(-0.04, 0.045, -0.015)), hit = cat.clone().add(_rv2.set(0.012, 0, 0));
        tgt = k < 0.78 ? atMag.clone().lerp(cat, sm(0.7, 0.78, k)) : k < 0.86 ? cat.clone().lerp(hit, bell01(0.8, 0.86, k)) : cat.clone().lerp(hand, sm(0.86, 0.97, k));
        ud.lhHold = 'mag';
      }
      else {   // charging it: each kind of gun has its own handle in its own place and its own motion
        const ch = S.charge === 'pull' && ud.charge ? ud.charge.clone() : S.charge === 'side' ? ud.magPos.clone().add(_rv2.set(0.07, 0.08, 0.02)) : S.charge === 'slap' ? ud.magPos.clone().add(_rv2.set(-0.02, 0.09, -0.13)) : S.charge === 'bolt' ? ud.magPos.clone().add(_rv2.set(0.07, 0.06, 0.13)) : (ud.charge ? ud.charge.clone() : ud.magPos.clone().add(_rv2.set(0, 0.08, 0.1)));
        const p1 = S.charge === 'slap' ? ch.clone().add(_rv2.set(0, 0, 0.05)) : S.charge === 'bolt' ? ch.clone().add(_rv2.set(0, 0.04, 0)) : ch.clone().add(_rv2.set(0, 0, 0.07));
        const p2 = S.charge === 'slap' ? ch.clone().add(_rv2.set(0, -0.05, 0.05)) : S.charge === 'bolt' ? p1.clone().add(_rv2.set(0, 0, 0.1)) : p1;
        tgt = k < 0.76 ? atMag.clone().lerp(ch, sm(0.7, 0.76, k)) : k < 0.82 ? ch.clone().lerp(p1, sm(0.76, 0.81, k)) : k < 0.88 ? p1.clone().lerp(p2, sm(0.82, 0.86, k)) : (S.charge === 'bolt' ? p2.clone().lerp(ch, sm(0.88, 0.93, k)).lerp(hand, sm(0.93, 0.99, k)) : p2.clone().lerp(hand, sm(0.88, 0.98, k)));
        if (S.charge === 'bolt') vm.rotation.z -= 0.25 * Math.sin(Math.PI * sm(0.72, 0.98, k));   // the rifle rolls in toward the bolt hand
        if (k > 0.72 && k < 0.95) ud.lhHold = 'over';
      }
      if (k > (empty ? 0.2 : 0.06) && k < 0.64) ud.lhHold = 'mag';   // the hand round the magazine
      arm.position.copy(tgt).sub(hand);
      if (mg) {
        if (empty && k >= 0.06 && k < 0.36) {   // falling free: gravity from the moment it lets go, tumbling a little, gone below the view
          const t = (k - 0.06) * w.reload, y = -4.9 * t * t - 0.4 * t; mg.position.set(0.02 * t, y, 0.06 * t); mg.rotation.set(1.6 * t, 0, 0.9 * t); mg.visible = y > -0.8 && k < 0.3;
        } else if (k < (empty ? 0.06 : 0.12)) { mg.position.set(0, 0, 0); mg.rotation.set(0, 0, 0); mg.visible = true; }
        else if (k < 0.6) { mg.visible = true; mg.position.copy(tgt).sub(atMag); mg.rotation.set(0.2 * (1 - sm(0.36, 0.6, k)) * (k > 0.36 ? 1 : 0.6), 0, 0); }   // in the hand: out (tactical), the fresh one up, rocked in
        else { mg.position.set(0, 0, 0); mg.rotation.set(0, 0, 0); mg.visible = true; }
      }
      if (mg && ud.magGhost) mg.visible = mg.visible && k > 0.05 && k < 0.61;   // a stand-in magazine (models.js): only seen out of the gun
      const jolt = Math.exp(-Math.pow((k - 0.61) / 0.02, 2)) * (S.heavy ? 0.02 : 0.012) + (!rack ? 0 : S.charge === 'slide' ? Math.exp(-Math.pow((k - 0.72) / 0.02, 2)) * 0.025 : S.charge === 'slap' ? Math.exp(-Math.pow((k - 0.84) / 0.015, 2)) * 0.03 : Math.exp(-Math.pow((k - (S.charge === 'pull' && ud.bolt ? 0.835 : 0.85)) / 0.025, 2)) * 0.02);   // the mag seats, then the action slams home
      vm.position.z += jolt;
    }

    // ---- effects: tracers, impacts, smokes, fires, grenades in flight, drops, bomb ----
    const fx = new THREE.Group(); scene.add(fx);
    // tracers, spent cases and muzzle smoke live in gunfx.js: fixed pools, four draw calls in all, scaled by S.fxDensity.
    // A tracer is the round in flight: a short bright streak that travels from the muzzle to where it hit at the
    // cartridge's real speed (ballistics.js: an AWP crosses Dust's longest street, 123 m, in 0.14 s; a Glock in 0.34 s).
    // The hit itself is decided at the trigger pull (see KYSGO.md, Stage 10: travel time)
    const fxD = () => S.fxDensity ?? 1;
    const gunFx = createGunFx({ scene: fx, hq: !!P.hqModels, density: fxD, casings: () => P.casings, ground: (x, z, y) => (W ? W.groundAt(x, z, y) : 0), top: (x, z) => (W && W.topAt ? W.topAt(x, z) : -1e9),
      onBounce: (x, y, z, hull, wall) => audio.at('case', x, y, z, cam, wall ? 12 : 14, wall ? 'metal' : hull ? 'shell' : W ? W.matName(W.mat[W.idx(Math.floor(x), Math.floor(z))]) : 'concrete') });
    const tracer = (a, b, wid) => { const cal = calOf(wid); gunFx.tracer(a[0], a[1], a[2], b[0], b[1], b[2], cal ? cal.v : 700); };
    // a point on the first-person gun (gun space) as a place in the world. The gun is drawn by its own camera with its own
    // field of view, so the point is carried across to the same place on the screen
    const _fpv = new THREE.Vector3(), _ej = new THREE.Vector3(), _ed = new THREE.Vector3();
    const fpWorld = (v, out = _fpv) => { vm.updateWorldMatrix(true, false); out.copy(v).applyMatrix4(vm.matrixWorld); const r = Math.tan(vmCam.fov * Math.PI / 360) / Math.tan(cam.fov * Math.PI / 360); out.x *= r; out.y *= r; return out.applyMatrix4(cam.matrixWorld); };
    // spent brass: out of the gun's own ejection port, the way that gun throws it (gunfx.js portOf), sized by its
    // cartridge (ballistics.js); it tumbles, bounces and tinkles, then lies there a while
    function ejectFP(w, cal) {   // your own gun
      if (!vm || !vm.userData.grip || !cal) return; const Q = portOf(w), g = vm.userData.grip;
      fpWorld(_ej.set(g.x + Q[0], g.y + Q[1], g.z + Q[2]), _ej); _ed.set(Q[3], Q[4], Q[5]).transformDirection(vm.matrixWorld).transformDirection(cam.matrixWorld);
      gunFx.eject(_ej.x, _ej.y, _ej.z, _ed.x, _ed.y, _ed.z, Q[6], cal, me.vx || 0, me.vz || 0);
    }
    function ejectTP(rg, w, cal, o, ax, az) {   // someone else's: from the gun in their hands (or beside the shot's origin if they are not drawn)
      const gm = rg && rg.tpGun && rg.tpGun.visible && rg.tpGun.children[0], Q = portOf(w);
      if (gm && gm.userData.grip) { const g = gm.userData.grip; gm.updateWorldMatrix(true, false); _ej.set(g.x + Q[0], g.y + Q[1], g.z + Q[2]).applyMatrix4(gm.matrixWorld); _ed.set(Q[3], Q[4], Q[5]).transformDirection(gm.matrixWorld); gunFx.eject(_ej.x, _ej.y, _ej.z, _ed.x, _ed.y, _ed.z, Q[6], cal); }
      else gunFx.eject(o[0] - az * 0.16 + ax * 0.32, o[1] - 0.08, o[2] + ax * 0.16 + az * 0.32, -az * 0.8, 0.6, ax * 0.8, 2.4, cal);
    }
    function stepCasings(dt) { stepDrops(dt); gunFx.tick(dt); }
    // what a bullet throws up depends on what it hit
    const IMPACT = { metal: { colors: ['#fff3c0', '#ffd27a', '#ffffff'], n: 8, speed: 3.2, up: 0.3, size: 0.012, life: 0.22 }, cred: 'metal', cblue: 'metal', cgreen: 'metal', corange: 'metal', bus: 'metal', potty: 'metal',
      wood: { colors: ['#8a5a2a', '#c89a5a', '#5a3a1a'], n: 6, speed: 1.8, up: 0.6, size: 0.018, life: 0.6 }, crate: 'wood', darkwood: 'wood', fence: 'wood',
      sand: { colors: ['#d8c49a', '#c8b07a', '#e8d8b0'], n: 5, speed: 1.0, up: 0.9, size: 0.016, life: 0.7 }, dirt: 'sand', grass: 'sand',
      concrete: { colors: ['#9a9a96', '#c8c8c0', '#6a6a66'], n: 6, speed: 1.6, up: 0.7, size: 0.018, life: 0.6 },
      water: { colors: ['#e8f4ff', '#b8d8f0', '#ffffff'], n: 12, speed: 1.4, up: 2.4, size: 0.02, life: 0.7 }, lava: 'sand' };
    const EXIT_HOLE = { exit: true }, HIT_Y = { head: 1.7, chest: 1.25, stomach: 1.0, legs: 0.55 };   // where on the body each hit group bleeds from (fx2.js blood() shapes the spray by group)
    const RICO = new Set(['metal', 'cred', 'cblue', 'cgreen', 'corange', 'bus', 'potty', 'concrete', 'asphalt', 'rock', 'brick', 'dustwall', 'sandwall', 'trim', 'tile', 'sill']);   // what a grazing round skips off
    const impactFx = (m) => { let e = IMPACT[m] || IMPACT.concrete; if (typeof e === 'string') e = IMPACT[e]; return e; };
    const decalGeo = new THREE.PlaneGeometry(0.12, 0.12), decalMat = new THREE.MeshBasicMaterial({ color: 0x1a1612, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const decals = [];
    const decal = (p, d) => {   // bullet holes: a ring of 60 meshes, the oldest reused (no allocation once it's full)
      const m = decals.length >= 60 ? decals.shift() : new THREE.Mesh(decalGeo, decalMat);
      m.position.set(p.x - d.x * 0.01, p.y - d.y * 0.01, p.z - d.z * 0.01); m.lookAt(p.x - d.x, p.y - d.y, p.z - d.z);
      if (!m.parent) fx.add(m); decals.push(m);
    };
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xaa1111, transparent: true, opacity: 0.9 }); const puffGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18), puffs = [];
    // Reduced violence (Gore set to -1): nothing red anywhere; a hit is a pale puff of dust, the dead leave no pool
    const noBlood = () => (S.gore ?? 2) < 0;
    const puff = (x, y, z, col) => { if (parts) parts.smoke(x, y, z, { color: col || (noBlood() ? '#bdb7ab' : '#6a0606'), size: col ? 0.3 : 0.18, grow: 2.2, life: col ? 0.9 : 0.5, rise: col ? 0.4 : 0.05, drift: 0.1, alpha: col ? 0.7 : 0.55 }); };
    const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(210,210,210,1)'); gr.addColorStop(0.6, 'rgba(190,190,190,.85)'); gr.addColorStop(1, 'rgba(180,180,180,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const fireTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 40, 2, 32, 40, 30); gr.addColorStop(0, 'rgba(255,240,140,1)'); gr.addColorStop(0.5, 'rgba(255,120,20,.8)'); gr.addColorStop(1, 'rgba(200,40,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    // a decoy grenade: fake gunfire from where it lies, in bursts of its thrower's gun (it used to do nothing at all)
    const decoys = new Map();
    let decoyF = 0; const dropDecoy = (d, k) => { if (d.f !== decoyF) decoys.delete(k); };
    function tickDecoys(dt) {   // (every frame: no set, no copied key list, no key strings: a decoy is known by its rounded spot as a number and the frame it was last seen)
      if (!decoys.size) { let any = false; for (const e of st.effects) if (e.type === 'decoy') { any = true; break; } if (!any) return; }
      decoyF++;
      for (const e of st.effects) { if (e.type !== 'decoy') continue; const k = Math.round(e.x * 100) * 1e6 + Math.round(e.z * 100);
        let d = decoys.get(k); if (!d) decoys.set(k, d = { wait: 0.4 + Math.random() * 0.6, left: 0, f: 0 }); d.f = decoyF;
        d.wait -= dt; if (d.wait > 0) continue;
        const w = W_BY_ID[e.wid] && GUN_SND[e.wid] ? W_BY_ID[e.wid] : W_BY_ID.ak47;
        if (d.left <= 0) d.left = w.auto ? 3 + Math.floor(Math.random() * 5) : 1 + Math.floor(Math.random() * 2);
        audio.at(w.id, e.x, e.y + 0.2, e.z, cam, 90); if (cfx) cfx.muzzle(e.x, e.y + 0.15, e.z, 0.6);
        d.left--; d.wait = d.left > 0 ? Math.max(0.07, 60 / Math.max(60, w.rpm || 600)) : 1.1 + Math.random() * 1.9;
      }
      decoys.forEach(dropDecoy);   // (deleting while a Map is walked is safe)
    }
    const effectObjs = new Map();
    function syncEffects() {
      const keep = new Set();
      for (const e of st.effects) {
        const k = `${e.type}:${e.x.toFixed(2)}:${e.z.toFixed(2)}`; keep.add(k);   // to the centimetre: two smokes 10 cm apart used to share a key and one was never drawn
        if (effectObjs.has(k)) continue;
        if (cfx && (e.type === 'smoke' || e.type === 'fire')) { cfx[e.type].add(k, e.x, e.y, e.z, e.r); effectObjs.set(k, { cfx: e.type }); continue; }   // smoke fills the room, fire runs over the ground
        const g = new THREE.Group();
        if (e.type === 'smoke') { const mat = new THREE.SpriteMaterial({ map: smokeTex, color: 0xc8c8c8, depthWrite: false }); for (let i = 0; i < 14; i++) { const s = new THREE.Sprite(mat); const a = i * 2.4, r = (i % 4) / 4 * e.r * 0.75; s.position.set(Math.cos(a) * r, 0.9 + (i % 3) * 0.9, Math.sin(a) * r); s.scale.setScalar(e.r * 1.25); g.add(s); } }
        if (e.type === 'poison') { const mat = new THREE.SpriteMaterial({ map: smokeTex, color: e.hurtsSquad ? 0x9a8a3a : 0x6aff5a, transparent: true, opacity: 0.55, depthWrite: false }); for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(mat); const a = i * 2.4, r = (i % 4) / 4 * e.r * 0.8; s.position.set(Math.cos(a) * r, 0.5 + (i % 3) * 0.6, Math.sin(a) * r); s.scale.setScalar(e.r * 0.9); g.add(s); } }
        if (e.type === 'fire') { const mat = new THREE.SpriteMaterial({ map: fireTex, depthWrite: false, blending: THREE.AdditiveBlending }); for (let i = 0; i < 9; i++) { const s = new THREE.Sprite(mat); const a = i * 2.1, r = (i % 3) / 3 * e.r; s.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r); s.scale.setScalar(1.1); g.add(s); } }
        g.position.set(e.x, e.y, e.z); fx.add(g); effectObjs.set(k, g);
      }
      for (const [k, g] of effectObjs) if (!keep.has(k)) { if (g.cfx) { if (cfx) cfx[g.cfx].remove(k); } else fx.remove(g); effectObjs.delete(k); }
    }
    const flying = new Map();  // grenades in flight (visual)
    const dropObjs = new Map();
    // a gun that is dropped (or falls from a body) is thrown: it leaves at hand height, tumbles through the air, bounces
    // off walls and the floor and slides to rest flat on its side where the host says it lies (so pick-ups still match).
    // Looks only: every player sees their own throw land on the same spot. Guns already on the floor when you join just lie there.
    const flyDrops = [];
    let dropsSeen = false;
    function syncDrops() {
      const keep = new Set();
      for (const d of st.drops) { keep.add(d.id); if (dropObjs.has(d.id)) continue; const sk = d.skin, si = sk ? itemInfo(sk) : null; const m = makeGun(d.wid, sk && si ? skinTexture(sk, si) : null, undefined, undefined, false); const yaw = Math.random() * 6.28; m.rotation.set(0, yaw, Math.PI / 2); m.position.set(d.x, d.y + 0.04, d.z); fx.add(m); dropObjs.set(d.id, m);
        if (dropsSeen && flyDrops.length < P.drops && Math.hypot(d.x - cam.position.x, d.z - cam.position.z) < 60) {
          const a = Math.random() * 6.28, T = 0.55 + Math.random() * 0.2; let sx = d.x + Math.cos(a) * 0.5, sz = d.z + Math.sin(a) * 0.5, sy = d.y + 1.15;
          m.position.set(sx, sy, sz); m.rotation.set(Math.random() * 3, yaw, Math.random() * 3);
          for (const r of rigs.values()) { const gm = r.tpGun && r.tpGun.children[0]; if (r.dieT != null && r.dieT < 1.5 && gm && Math.hypot(r.x - d.x, r.z - d.z) < 3) {   // a body's gun falls out of its hand, from where the hand held it
            gm.getWorldPosition(m.position); gm.getWorldQuaternion(m.quaternion); sx = m.position.x; sy = m.position.y; sz = m.position.z; break; } }
          flyDrops.push({ m, d, t: 0, v: new THREE.Vector3((d.x - sx) / T, (d.y + 0.04 - sy + 4.9 * T * T) / T, (d.z - sz) / T), w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 14), b: 0, yaw });
        } }
      dropsSeen = true;
      for (const [k, m] of dropObjs) if (!keep.has(k)) { fx.remove(m); dropObjs.delete(k); }
    }
    function stepDrops(dt) {
      for (let i = flyDrops.length - 1; i >= 0; i--) {
        const f = flyDrops[i], m = f.m, p = m.position; f.t += dt;
        if (!m.parent || f.t > 3) { if (m.parent) { p.set(f.d.x, f.d.y + 0.04, f.d.z); m.rotation.set(0, f.yaw, Math.PI / 2); } flyDrops.splice(i, 1); continue; }
        f.v.y -= 9.8 * dt; p.addScaledVector(f.v, dt); m.rotation.x += f.w.x * dt; m.rotation.y += f.w.y * dt; m.rotation.z += f.w.z * dt;
        if (W && W.ray && f.b === 0) { const L = Math.hypot(f.v.x, f.v.z); if (L > 0.5) { const h = W.ray({ x: p.x, y: p.y, z: p.z }, { x: f.v.x / L, y: 0, z: f.v.z / L }, L * dt + 0.1); if (h) { f.v.x *= -0.3; f.v.z *= -0.3; } } }
        const g = W ? W.groundAt(p.x, p.z, p.y + 0.3) : 0;
        if (p.y < g + 0.04) {
          p.y = g + 0.04; f.b++;
          if (f.b === 1) audio.at('case', p.x, p.y, p.z, cam, 14, W ? W.matName(W.mat[W.idx(Math.floor(p.x), Math.floor(p.z))]) : null);
          f.v.y = f.b < 3 ? -f.v.y * 0.28 : 0; f.v.x *= 0.45; f.v.z *= 0.45; f.w.multiplyScalar(0.35);
          if (f.b >= 3) {   // settle: slide to the host's spot and lie flat on its side
            const k = Math.min(1, dt * 8); p.x += (f.d.x - p.x) * k; p.z += (f.d.z - p.z) * k;
            m.rotation.x += (0 - m.rotation.x) * k; m.rotation.z += (Math.PI / 2 - m.rotation.z) * k; f.w.set(0, 0, 0);
            if (Math.hypot(f.d.x - p.x, f.d.z - p.z) < 0.02) { m.rotation.set(0, m.rotation.y, Math.PI / 2); flyDrops.splice(i, 1); }
          }
        }
      }
    }
    const bombObj = makeBomb(); bombObj.visible = false; scene.add(bombObj);
    {   // the C4's screen shows the real countdown, green digits on a dark LCD
      const c = document.createElement('canvas'); c.width = 128; c.height = 44; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.022), new THREE.MeshBasicMaterial({ map: tex })); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.0892, -0.025); bombObj.add(m);
      bombObj.userData.lcd = { c, tex, last: '' };
    }
    const bombLcd = (t) => { const L = bombObj.userData.lcd, txt = t == null ? '--:--' : `00:${String(Math.max(0, Math.ceil(t))).padStart(2, '0')}`; if (!L || txt === L.last) return; L.last = txt;
      const g = L.c.getContext('2d'); g.fillStyle = '#0d1a10'; g.fillRect(0, 0, 128, 44); g.fillStyle = '#7dff8a'; g.shadowColor = '#7dff8a'; g.shadowBlur = 6; g.font = 'bold 34px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 24); L.tex.needsUpdate = true; };
    let bombBeep = 0;

    // ---- inputs ----
    const keys = new Set(), pressed = new Set();
    let mouseBtn = [false, false, false], mdx = 0, mdy = 0, locked = false, uiOpen = null, showSb = false;
    const onKey = (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (e.code === 'Tab' || e.code === 'Space' || (e.ctrlKey && /Key[WSDAEQRTFGB]/.test(e.code))) e.preventDefault();
      if (e.repeat) return; keys.add(e.code); pressed.add(e.code);
    };
    // V online: hold it to talk, tap it for the first radio menu (it used to do both at once)
    let vDownAt = 0, vTapAt = -1e9, vTimer = 0; const V_HOLD = 220;
    const onKeyUp = (e) => { keys.delete(e.code); if (e.code === 'KeyV') { clearTimeout(vTimer); if (session && vDownAt && performance.now() - vDownAt < V_HOLD) vTapAt = performance.now(); vDownAt = 0; talk(false); } };
    addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp);
    // ---- voice chat: hold V to talk; you hear your own team only (peer-to-peer, no server) ----
    let mic = null, micAsk = false; const voiceEls = new Map();
    const talkTag = document.createElement('div'); talkTag.className = 'cs'; talkTag.textContent = '🎙 talking (team)';
    talkTag.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);z-index:60;background:#1b5e2a;padding:4px 10px;border-radius:6px;font:700 12px system-ui;display:none';
    document.body.appendChild(talkTag);
    async function talk(on) {
      if (!session) return;
      if (on && !mic && !micAsk) { micAsk = true; try { mic = await session.mic(); } catch (e) { toast('Microphone blocked: allow it in the browser to use voice chat'); } micAsk = false; }
      if (mic) mic(!!on && keys.has('KeyV'));
      talkTag.style.display = mic && on && keys.has('KeyV') ? 'block' : 'none';
    }
    on(window, 'keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && !(e.target && e.target.tagName === 'INPUT')) { vDownAt = performance.now(); clearTimeout(vTimer); vTimer = setTimeout(() => { if (!ended && keys.has('KeyV')) talk(true); }, V_HOLD); } });
    offs.push(() => clearTimeout(vTimer));
    const voiceMute = () => { for (const [peer, a] of voiceEls) { const r = st.roster.get(peer); a.muted = !!S.noVoice || !r || r.team !== me.team; a.volume = Math.min(1, (S.voiceVol == null ? 1 : S.voiceVol)); } };
    // ---- ping: the host times every player, players time the host ----
    const pingTag = document.createElement('div'); pingTag.className = 'cs'; pingTag.style.cssText = 'position:fixed;right:8px;top:4px;z-index:60;font:600 11px system-ui;color:#9aa6b4;pointer-events:none';
    document.body.appendChild(pingTag);
    on(window, 'blur', () => { keys.clear(); mouseBtn = [false, false, false]; });
    const onMove = (e) => { if (locked) { mdx += e.movementX; mdy += e.movementY; } };
    const onDown = (e) => { if (!locked && !uiOpen && !E.input.touch.active) { lock(); return; } mouseBtn[e.button] = true; pressed.add('M' + e.button); };
    const onUp = (e) => { mouseBtn[e.button] = false; };
    addEventListener('mousemove', onMove); renderer.domElement.addEventListener('mousedown', onDown); addEventListener('mouseup', onUp);
    on(window, 'contextmenu', (e) => e.preventDefault());
    on(window, 'wheel', (e) => { if (locked) pressed.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); }, { passive: true });
    const onLock = () => { locked = document.pointerLockElement === renderer.domElement; if (!locked && !uiOpen && !ended && !smoke && !campHold && !loadMenu) openPause(); };   // the story hub / cards free the mouse on purpose
    document.addEventListener('pointerlockchange', onLock);
    // raw mouse where the browser supports it (no OS acceleration, lower latency), else the plain lock
    const lock = () => { try { let r = null; try { r = renderer.domElement.requestPointerLock({ unadjustedMovement: true }); } catch (e1) { r = null; } if (r && r.catch) r = r.catch(() => renderer.domElement.requestPointerLock()); else if (!r && !document.pointerLockElement) r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not allowed yet */ } if (navigator.keyboard && navigator.keyboard.lock && document.fullscreenElement) navigator.keyboard.lock(['ControlLeft', 'KeyW', 'Tab']).catch(() => {}); };
    let mob = null; try { if (matchMedia('(pointer: coarse)').matches) mob = mobileControls(E.input, { lefty: () => S.tLefty, haptics: () => S.haptics, layout: () => S.tPos }); } catch (e) { /* no touch */ }
    if (mob) mob.style(S.tSize, S.tAlpha, S.tLefty);
    // gyro aiming (phones): turning the phone turns the view, 1:1 at gyro speed 1; always, or only while aiming
    const onMotion = (e) => {
      const r = e.rotationRate; if (!r || !S.gyro || !mob || !started || uiOpen || ended || !me.alive) return;
      if (S.gyro === 2 && me.ads < 0.5 && !me.scoped) return;
      const iv = e.interval > 1 ? e.interval / 1000 : e.interval || 0.016, ang = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) % 360;
      let dx, dy;   // degrees turned this sample, in screen terms (right, down)
      if (ang === 90) { dx = -(r.beta || 0); dy = (r.gamma || 0); } else if (ang === 270 || ang === -90) { dx = (r.beta || 0); dy = -(r.gamma || 0); } else { dx = -(r.gamma || 0); dy = -(r.beta || 0); }
      const k = iv * (S.gyroSens || 1) / Math.max(0.05, S.sens * 0.022) * (S.gyroInv ? -1 : 1);
      if (Math.abs(dx) > 0.6) E.input.touch.look.dx += dx * k; if (Math.abs(dy) > 0.6) E.input.touch.look.dy += dy * k;   // a still hand doesn't drift
    };
    if (mob) addEventListener('devicemotion', onMotion);
    if (mob && story) document.querySelectorAll('.kc-t b').forEach((b) => { if (b.textContent === 'BUY') b.textContent = 'SKILL'; });   // nothing to buy in a mission: that button is the ability
    // controllers (consoles, TVs, PCs with a pad): drive the match while playing, the menus otherwise. Every controller
    // number comes out of storage, so each is read through its range.
    const padNum = (k, d, lo, hi) => { const v = +S[k]; return Number.isFinite(v) && S[k] !== null && S[k] !== '' ? Math.max(lo, Math.min(hi, v)) : d; };
    // vibration (Settings: off / light / full), only for whoever is playing on the pad right now
    function padBuzz(kind, amount) { try { const k = padNum('padVibe', 1, 0, 1); if (k > 0) pad.rumble(kind, amount, k); } catch (e) { /* before the controller exists */ } }
    const pad = gamepadControls(E.input, { tv: () => S, onActive: () => audio.wake(), playing: () => started && !uiOpen && !ended && !hud.chatIn && !campHold && !loadMenu,
      // a full push of the stick turns 220 degrees a second at sensitivity 1, whatever the mouse sensitivity is (it was tied
      // to the mouse setting and came to about 37 degrees a second at the defaults: five seconds to turn round)
      sens: () => (S.touchSens || 1) * 220 / 1050 / Math.max(0.002, S.sens * 0.022),
      layout: () => S.padLayout || 'default', invert: () => !!S.padInvert, dead: () => padNum('padDead', 0.16, 0.02, 0.5), deadOut: () => padNum('padDeadOut', 0.02, 0, 0.3),
      sensX: () => padNum('padSensX', 1, 0.2, 4), sensY: () => padNum('padSensY', 1, 0.2, 4), curve: () => padNum('padCurve', 1.7, 1, 3), trigFire: () => padNum('padTrigFire', 0.15, 0.03, 0.95), trigAim: () => padNum('padTrigAim', 0.15, 0.03, 0.95),
      onDisconnect: () => { if (started && !uiOpen && !ended && !smoke) openPause(); } });
    if (mob) { hud.el.classList.add('touch'); mob.setSens(S.touchSens || 1); }
    let mobShown = true;
    const kd = (c) => keys.has(c), kp = (c) => pressed.has(c);

    // ---- networking ----
    const send = (t, d, to) => { if (session) session.send(t, d, to); };
    const refusedVer = new Set();   // peers already refused for their version (their hello repeats)
    const toHost = (t, d) => { if (isHost) hostRecv(t, d, myId); else if (session) session.toHost(t, d); };
    // host: messages from peers
    function hostRecv(t, d, peer) {
      if (!match) return;
      const p = match.players.get(peer);
      if (t === 'hello') {
        if (p) return;
        const info = d && typeof d === 'object' ? d : {};
        if (!compat(info)) {   // another version (netver.js): refused before it gets the map; the live build shows toasts only, newer builds read 'ver'
          if (!(info.proto > PROTO)) send('toast', TOO_NEW_FOR_OLD, peer);
          send('ver', mine(), peer); if (!refusedVer.has(peer)) { refusedVer.add(peer); toast('A player on another version of KYS:GO could not join'); }
          return;
        }
        const clean = { kit: KIT_BY_ID[info.kit] ? info.kit : null, char: SQUAD.includes(info.char) ? info.char : undefined, name: String(info.name || 'Player').slice(0, 20), loadout: sanitizeLoadout(info.loadout), agent: sanitizeAgent(info.agent), knife: sanitizeKnife(info.knife) };
        if (ranked && !started) { const n = MODES[mode].size, onT = [...match.players.values()].filter((q) => !q.bot && q.team === 'T').length; clean.team = onT < n ? 'T' : 'CT'; }
        if (started && mode !== 'story') {  // replace a bot on the team that needs a human most
          const humans = (tm) => [...match.players.values()].filter((q) => q.team === tm && !q.bot).length;
          const team = humans('T') <= humans('CT') ? 'T' : 'CT';
          const bot = [...match.players.values()].find((q) => q.bot && q.team === team) || [...match.players.values()].find((q) => q.bot);
          if (bot) { match.remove(bot.id); clean.team = bot.team; }
        }
        if (mode === 'story') { camp.info.set(peer, clean); const hp = camp.party.get(peer); if (hp) clean.char = hp.char; }
        match.add(peer, clean);
        send('lobby', { mode, map: mapId, bot: botLevel, started, ranked, weather, cmap: cmapOf(mapId), ...mine() }, peer);
        { const s = match.destruct ? match.destruct.snapshot() : []; if (s.length) send('ev', { type: 'brks', data: { m: mapId, s } }, peer); }
        { const s = match.movables ? match.movables.snapshot() : []; if (s.length) send('ev', { type: 'movs', data: { m: mapId, s } }, peer); }   // and where every loose thing that was moved lies now   // joining late: what is already cracked or broken
        if (mode === 'story' && started) campWelcome(peer);
        if (lobby) lobby.update({ players: [...match.players.values()].filter((q) => !q.bot).length });
        return;
      }
      if (!p && !(t === 'campReady' || t === 'campHub' || t === 'loadout')) return;
      if (t === 'ability') { if (match.ability) match.ability(p); return; }
      if (t === 'skipVote') { if (match.skipVote) match.skipVote(p); return; }
      if (t === 'storyPress') { if (match.pressOne) match.pressOne(p); return; }   // "press one" in a scene that waits for it
      if (t === 'storyPause') { if (match.hold) match.hold(p, !!d); return; }   // the pause menu opened or closed (a scene stands still while everyone has it open)
      if (t === 'campReady') { if (d === camp.mission) camp.ready.add(peer); return; }
      if (t === 'campHub') { if (camp.phase === 'hub') hubAct(peer, d); return; }
      if (t === 'loadout' && d && typeof d === 'object') { const o = camp.info.get(peer) || {}; camp.info.set(peer, { ...o, loadout: sanitizeLoadout(d.loadout), agent: sanitizeAgent(d.agent), knife: sanitizeKnife(d.knife) }); return; }
      if (t === 'pose' && Array.isArray(d) && d.length >= 8) {
        const [x, y, z, yaw, pitch, cr, fl, cur] = d.map(Number);
        if (![x, y, z, yaw, pitch, cr].every(Number.isFinite)) return;
        if (p.tpAt && (Math.hypot(x - p.tpAt[0], z - p.tpAt[1]) < 4 || (match.clock || 0) - p.tpAt[2] > 5)) p.tpAt = null;   // a scene moved them: wait for a report from the new spot
        if (p.alive && !p.tpAt) {
          const jump = Math.hypot(x - p.x, z - p.z), now = performance.now() / 1000;
          // anti-cheat (host-side): ground speed over a rolling window; faster than bhop allows = rubber-band back
          const ac = p.ac || (p.ac = { t: now, d: 0, strikes: 0, warned: 0 });
          if (jump < 4) ac.d += jump; const span = now - ac.t;   // a jump over 4 m is a respawn / scene move: never counted
          if (span >= 1) { if (ac.d / span > 16 && p.seen) { ac.strikes++; send('tp', { x: p.x, y: p.y, z: p.z }, peer); acStrike(p, peer, 'moving faster than possible'); ac.t = now; ac.d = 0; return; } ac.t = now; ac.d = 0; }
          if (jump < 4 || !p.seen) { p.x = x; p.y = y; p.z = z; } p.seen = true;
        }
        p.yaw = yaw; p.pitch = Math.max(-1.6, Math.min(1.6, pitch)); p.crouch = Math.max(0, Math.min(1, cr)); p.plant = !!(fl & 1); p.defusing = !!(fl & 2);
        p.lean = Number.isFinite(+d[8]) ? Math.max(-1, Math.min(1, +d[8])) : 0; p.prone = Number.isFinite(+d[9]) ? Math.max(0, Math.min(1, +d[9])) : 0;
        if ([1, 2, 3, 4, 5, 6].includes(cur) && (p.inv[cur] || cur === 4)) p.cur = cur; p.onGround = !!(fl & 4); p.reloading = !!(fl & 8); p.vx = 0; p.vz = 0;
        return;
      }
      if (t === 'shot' && d && typeof d === 'object') {
        const w = W_BY_ID[d.w]; if (!w || !p.alive) return;
        const owned = Object.values(p.inv).some((i) => i && i.wid === d.w); if (!owned) return;
        const o = Array.isArray(d.o) ? { x: +d.o[0], y: +d.o[1], z: +d.o[2] } : { x: p.x, y: p.y + 1.6, z: p.z };
        if (Math.hypot(o.x - p.x, o.z - p.z) > 2) return;
        let hits = (Array.isArray(d.h) ? d.h : []).filter((h) => h && typeof h.id === 'string' && ['head', 'chest', 'stomach', 'legs'].includes(h.group)).map((h) => ({ id: h.id, group: h.group, pen: Math.max(0.1, Math.min(1, +h.pen || 1)), heavy: !!h.heavy }));
        hits = hits.filter((h) => {   // anti-cheat: a hit must be roughly where the shooter is looking (shotgun spread + lag allowed)
          const v = match.players.get(h.id); if (!v) return false;
          const dx = v.x - o.x, dz = v.z - o.z, dist = Math.hypot(dx, dz); if (dist < 2.5) return true;
          let off = Math.abs(((Math.atan2(-dx, -dz) - p.yaw) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
          if (off < 0.6 + 1.2 / dist) return true;
          acStrike(p, peer, 'hits outside the aim'); return false;
        });
        if (hits.length) { p.acShots = (p.acShots || 0) + 1; if (hits.some((h) => h.group === 'head')) p.acHs = (p.acHs || 0) + 1; }
        match.shot(p, d.w, hits, o);
        const held = d.w === 'knife' ? ((p.knife || {})[p.team]) : (Object.values(p.inv).find((i) => i && i.wid === d.w) || {}).skin;
        const sup = !!d.sup && (rosterAtt(peer, d.w) || {}).muzzle === 'suppressor';
        const fireMsg = { id: peer, wid: d.w, o: [o.x, o.y, o.z], e: Array.isArray(d.e) ? d.e.slice(0, 3).map(Number) : null, s: sup ? supSound(w) : d.w === 'knife' && match.mission && match.mission.melee ? (hits.length ? 'wetslap' : 'doing') : shotSound(d.w, held, hits.length > 0 || !!d.wh), sup: sup ? 1 : 0 };
        send('fire', fireMsg); onFire(fireMsg); if (bots) bots.heard(o.x, o.z, p, sup ? 12 : 30);
        return;
      }
      if (t === 'buy' && typeof d === 'string') { const r = match.buy(p, d); if (r && peer === myId) toast(r); else if (r) send('toast', r, peer); return; }
      if (t === 'nade' && d && typeof d === 'object' && G_BY_ID[d.type]) { const pos = d.pos || {}, vel = d.vel || {}; if ([pos.x, pos.y, pos.z, vel.x, vel.y, vel.z].every((v) => Number.isFinite(+v)) && Math.hypot(+vel.x, +vel.y, +vel.z) < 30 && Math.hypot(+pos.x - p.x, +pos.z - p.z) < 3 && Math.abs(+pos.y - p.y) < 4) match.throwNade(p, d.type, { x: +pos.x, y: +pos.y, z: +pos.z }, { x: +vel.x, y: +vel.y, z: +vel.z }); return; }
      if (t === 'pickup') { pickupFor(p, +d); return; }
      if (t === 'drop' && [1, 2].includes(+d) && p.inv[+d] && p.alive) { const it = p.inv[+d]; delete p.inv[+d]; if (Number.isFinite(+it.ammo)) match.dropItem(p, it, 1.2); match.sendInv(p); return; }
      if (t === 'dropc4' && p.inv[5] && p.alive) { delete p.inv[5]; match.bomb = { state: 'dropped', x: p.x - Math.sin(p.yaw) * 1.2, y: p.y, z: p.z - Math.cos(p.yaw) * 1.2 }; match.bomb.y = W.groundAt(match.bomb.x, match.bomb.z, p.y + 1); send('bomb', match.bomb); onBomb(match.bomb); match.sendInv(p); return; }
      if (t === 'ammo' && d && typeof d === 'object') { for (const s of [1, 2]) if (p.inv[s] && d[s] && p.inv[s].wid === d[s][0]) { p.inv[s].ammo = Math.max(0, Math.min(+d[s][1] || 0, 999)); p.inv[s].reserve = Math.max(0, Math.min(+d[s][2] || 0, 999)); } return; }
      if (t === 'chat' && d && typeof d.text === 'string') { const m = { name: p.name, team: p.team, text: d.text.slice(0, 120), teamOnly: !!d.team, id: peer }; for (const q of match.players.values()) if (!q.bot && (!m.teamOnly || q.team === p.team)) { if (q.local) onChat(m); else send('chat', m, q.id); } return; }
      if (t === 'spray' && d && typeof d === 'object' && SPRAY_BY_ID[d.id] && p.alive && [d.x, d.y, d.z, d.nx, d.nz].every(Number.isFinite)) {
        if (Math.hypot(d.x - p.x, d.z - p.z) > 4.5 || (p.sprayRound === match.round && !MODES[mode].kind) || (p.sprayT && performance.now() - p.sprayT < 15000)) return;   // one per round (respawn modes: every 15 s), within reach
        p.sprayRound = match.round; p.sprayT = performance.now();
        const ev = { type: 'spray', data: { id: d.id, x: d.x, y: d.y, z: d.z, nx: Math.sign(d.nx), nz: Math.sign(d.nz), by: peer } }; send('ev', ev); onEvent(ev); return;
      }
      if (t === 'emote' && typeof d === 'string' && EMOTE_BY_ID[d] && p.alive) { const ev = { type: 'emote', data: { id: peer, e: d } }; send('ev', ev); onEvent(ev); return; }
    }
    const sanitizeSkin = (s) => (s && typeof s === 'object' && ITEM_BY_ID[s.def] ? { def: s.def, float: Math.max(0, Math.min(1, +s.float || 0)), seed: (+s.seed | 0) % 1000, st: !!s.st, uid: String(s.uid || '').slice(0, 40),
      stk: (Array.isArray(s.stk) ? s.stk : []).slice(0, 4).filter((k) => k && (ITEM_BY_ID[k.d] || {}).kind === 'sticker').map((k) => ({ d: k.d, w: Math.max(0, Math.min(1, +k.w || 0)) })) } : null);
    function sanitizeLoadout(l) { const out = {}; for (const t of ['T', 'CT']) { const x = (l && l[t]) || {}; const skins = {}; for (const [k, v] of Object.entries(x.skins || {}).slice(0, 50)) if (W_BY_ID[k]) { const s = sanitizeSkin(v); if (s && ITEM_BY_ID[s.def].weapon === k) skins[k] = s; } const att = {}; for (const [k, v] of Object.entries(x.att || {}).slice(0, 50)) if (W_BY_ID[k] && v && typeof v === 'object') { const a = {}; for (const slot of ['optic', 'muzzle', 'reticle']) if (ATTACH[v[slot]] && ATTACH[v[slot]].slot === slot) a[slot] = v[slot]; if (Object.keys(a).length) att[k] = a; }
      out[t] = { skins, att, ctPistol: x.ctPistol === 'p2000' ? 'p2000' : 'usp' }; } return out; }
    const agentOk = (id, team) => AGENT_BY_ID[id] && (AGENT_BY_ID[id].team === team || AGENT_BY_ID[id].team === 'any');
    const sanitizeAgent = (a) => ({ T: a && agentOk(a.T, 'T') ? a.T : null, CT: a && agentOk(a.CT, 'CT') ? a.CT : null });
    const sanitizeKnife = (k) => ({ T: sanitizeSkin(k && k.T), CT: sanitizeSkin(k && k.CT) });
    function pickupFor(p, id) {
      if (!p.alive) return;
      const k = match.drops.findIndex((d) => d.id === id); if (k < 0) return;
      const d = match.drops[k]; if (Math.hypot(d.x - p.x, d.z - p.z) > 1.8) return;
      const s = slotOf(d.wid); const had = p.inv[s];
      match.drops.splice(k, 1);
      if (had) match.dropItem(p, had, 0.4);
      p.inv[s] = { wid: d.wid, ammo: d.ammo, reserve: d.reserve, skin: d.skin, fresh: false, picked: true }; p.cur = s;
      send('drops', match.drops); onDrops(match.drops); match.sendInv(p);
    }

    // ---- receiving (everyone; the host calls these directly) ----
    function onInv(m) {
      const was = me.inv;
      me.inv = {}; for (const s of [1, 2, 3, 5, 6]) if (m.inv[s]) {
        const it = m.inv[s], old = was[s];
        me.inv[s] = { ...it }; if (me.drawn && (it.fresh || it.picked || !old || old.wid !== it.wid)) me.drawn.delete(s + '|' + it.wid);
        if (s <= 2 && old && old.wid === it.wid && !it.fresh && !it.picked) { me.inv[s].ammo = old.ammo; me.inv[s].reserve = old.reserve; }
      }
      me.nades = m.nades || []; me.money = m.money; me.armor = m.armor; me.helmet = m.helmet; me.defuser = m.defuser;
      if (m.cur && me.inv[m.cur]) { me.cur = m.cur; me.respawned = false; }
      else if (me.respawned || (!me.inv[me.cur] && !(me.cur === 4 && me.nades.length))) { me.cur = me.inv[1] ? 1 : me.inv[2] ? 2 : 3; if (me.inv[me.cur]) me.respawned = false; }
      if (me.nadeSel >= me.nades.length) me.nadeSel = 0;
      if (hud.panelRender && hud.panel && hud.panel.dataset.k === 'buy') hud.panelRender();
      warmLoadout();
      setViewModel();
    }
    // the guns you carry are fetched and parsed as soon as you have them (round start, a buy, a pickup), not on the first
    // draw: a real model used to take seconds to replace the built gun the first time it was drawn. Medium and up only
    // (Performance never downloads the full files).
    function warmLoadout() {
      if (!P.hqModels) return;
      for (const s2 of [1, 2]) { const it = me.inv[s2], mid = it && REAL_GUN[it.wid]; if (mid) realGunFile(mid, 'hi'); }
      realGunFile('kabar', 'hi');
      // and the first-person gun itself is built once its file is in, its shaders compiled off screen, so the first draw
      // is the real gun at once
      clearTimeout(warmLoadout.t); warmLoadout.t = setTimeout(() => {
        const team = me.team, lo = loadout[team] || {}, knife = mode === 'story' ? null : lo.knife, [sleeve, glove] = armsOf(myId, team);
        for (const s2 of [1, 2]) {
          const it = me.inv[s2]; if (!it || !it.wid || !W_BY_ID[it.wid] || (SC && SC.melee) || (it.skin && /:Finger Gun$/.test(it.skin.def))) continue;
          const att = myAtt(it.wid), key = vmKeyOf(it, it.wid, team, knife, att); if (key === vmKey || vmPre.has(key)) continue;
          if (vmPre.size > 3) vmPre.delete(vmPre.keys().next().value);
          const sk = it.skin, si = sk ? itemInfo(sk) : null, g = makeGun(it.wid, sk && si ? skinTexture(sk, si) : null, sleeve, glove, true, att); vmPre.set(key, g);
          const mid = REAL_GUN[it.wid];
          (mid ? realGunFile(mid, 'hi') : Promise.resolve()).then(() => setTimeout(() => { if (vmPre.get(key) !== g || g.parent) return;   // (the fit runs in the same promise chain: one tick later it is on)
            g.position.set(0, 0, 50); vmScene.add(g); try { renderer.compile(vmScene, vmCam); } catch (e) { /* compiled on first draw instead */ } vmScene.remove(g); g.position.set(0, 0, 0); }, 0));
        }
      }, 400);
    }
    // host anti-cheat: strikes for impossible movement / hits; 12 strikes = removed from the match
    function acStrike(p, peer, why) {
      if (!match || p.bot || peer === myId) return;
      p.acN = (p.acN || 0) + 1;
      if (p.acN === 4) send('toast', 'Anti-cheat: ' + why + '. Keep it up and you are out.', peer);
      if (p.acN >= 12 && !p.kicked) { p.kicked = true; send('toast', 'Removed by anti-cheat: ' + why, peer); toast(`${p.name} was removed by anti-cheat (${why})`); match.remove(p.id); }
    }
    function onTp(m) { if (!m || ![m.x, m.y, m.z].every(Number.isFinite)) return; me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vy = me.vz = 0; me.walkTo = null; if (Number.isFinite(m.yaw)) { me.yaw = m.yaw; me.pitch = 0; } }   // a story scene puts this player somewhere
    function onSpawn(m) { kc = null; dmgFrom.clear(); dmgTo.clear(); me.x = m.x; me.y = m.y; me.z = m.z; me.yaw = m.yaw; me.pitch = 0; me.vx = me.vy = me.vz = 0; me.alive = true; me.hp = 100; me.flash = 0; me.spray = 0; me.scoped = 0; specTarget = null; me.respawned = true; me.drawn = null; hurtReset(hurtFx); }
    function onHurt(m) {
      me.hp = m.hp; me.armor = m.armor; audio.play('hurt'); if ((S.gore ?? 2) >= 0) hud.bloodScreen(m.dmg, S.gore ?? 2); if (mob) mob.buzz(Math.min(60, 12 + (m.dmg | 0))); if (m.by) dmgFrom.set(m.by, (dmgFrom.get(m.by) || 0) + (m.dmg | 0));
      const ang = m.from ? angDiff(me.yaw, Math.atan2(-(m.from[0] - me.x), -(m.from[1] - me.z))) : null;
      hud.hurt(ang != null ? -ang : null, m.from ? Math.atan2(-(m.from[0] - me.x), -(m.from[1] - me.z)) : null, me.yaw, m.dmg | 0); me.punch += Math.min(0.12, 0.015 + (m.dmg | 0) * 0.0012) * hShake(); camShake = Math.max(camShake, Math.min(0.45, (m.dmg | 0) / 130)); padBuzz('hit', (m.dmg | 0) / 60 * (m.group === 'head' ? 1.3 : 1));
      if (hurtOn()) hurtHit(hurtFx, HT(), m.dmg | 0, m.group, ang);   // the jolt away from the shot, unsteady hands, dulled hearing: by how hard and where (hurt.js)
      // a round checks your stride: the harder the hit the more, a leg hit most (the view used to nod the same 2 degrees for a pistol or a sniper round, and you ran on untouched)
      if (!/^(molotov|incendiary|lava|fall)$/.test(String(m.w || '')) && m.dmg > 0) { const slow = Math.min(0.55, (m.dmg | 0) / 90 * (m.group === 'legs' ? 1.5 : 1)); me.vx *= 1 - slow; me.vz *= 1 - slow; }
      if (m.hp <= 0) me.alive = false;
    }
    const dmgFrom = new Map(), dmgTo = new Map();
    function onHitConfirm(m) { { const r = rigs.get(m.id); if (r && r.soldier) soldierEvent(r, 'hit'); } if (me.lastGun && performance.now() - (me.lastShotAt || 0) < 600) addXp(me.lastGun, (m.dmg | 0) * XP_RULES.dmg); audio.play(m.group === 'head' ? 'head' : 'hit', 1.25); if (hud.hitmark) hud.hitmark(m.group === 'head' ? 'head' : ''); stats.dmg += m.dmg | 0; dmgTo.set(m.id, (dmgTo.get(m.id) || 0) + (m.dmg | 0)); }
    function onFire(m) {
      if (isHost && match && match.shotPath && m.e) match.shotPath(m.o, m.e, m.wid);   // the host: what this shot's path cracks or breaks (one 'brk' event each; destruct.js)
      if (m.id === myId) return;
      const w = W_BY_ID[m.wid] || {}; const snd = typeof m.s === 'string' ? m.s : shotSound(m.wid, null, false);
      audio.at(snd, m.o[0], m.o[1], m.o[2], cam, w.silenced || m.sup ? 25 : w.cat === 'knife' ? 12 : 110);
      if (cfx && w.cat !== 'knife' && w.cat !== 'zeus') { const L = m.e ? Math.hypot(m.e[0] - m.o[0], m.e[1] - m.o[1], m.e[2] - m.o[2]) || 1 : 1, dx = m.e ? (m.e[0] - m.o[0]) / L : 0, dz = m.e ? (m.e[2] - m.o[2]) / L : 0; cfx.muzzle(m.o[0] + dx * 0.8, m.o[1] - 0.1, m.o[2] + dz * 0.8, w.silenced || m.sup ? 0.25 : 0.8); if (m.e) cfx.tracer({ x: m.o[0], y: m.o[1], z: m.o[2] }, { x: m.e[0], y: m.e[1], z: m.e[2] }); }
      if (w.cat && w.cat !== 'knife' && w.cat !== 'zeus' && m.e && Math.hypot(m.o[0] - cam.position.x, m.o[2] - cam.position.z) < 15) { const L = Math.hypot(m.e[0] - m.o[0], m.e[2] - m.o[2]) || 1, ax = (m.e[0] - m.o[0]) / L, az = (m.e[2] - m.o[2]) / L; ejectTP(rigs.get(m.id), w, calOf(m.wid), m.o, ax, az); gunFx.shot(m.id, m.o[0] + ax * 0.8, m.o[1] - 0.1, m.o[2] + az * 0.8, w.cat === 'pistol' ? 0.6 : 1, !!m.sup); }   // other players' brass and barrel smoke, near you
      if (m.e && w.cat !== 'knife') { tracer(m.o, m.e, m.wid); if (cfx && w.cat !== 'zeus') cfx.impactAlong(m.o, m.e); else if (parts) parts.emit(m.e[0], m.e[1], m.e[2], { n: 3, colors: ['#8a8070', '#ffd27a'], speed: 1.2, up: 0.5, size: 0.03, life: 0.35 }); }   // their round's hole and debris, by what it landed on
      if (m.id === specId && W_BY_ID[m.wid] && W_BY_ID[m.wid].cat !== 'knife') { specKick = Math.min(specKick + (W_BY_ID[m.wid].kick || 0.02) * 0.9, 0.09); specFlashT = 0.045; }
      const r = rigs.get(m.id); if (r) { r.flashT = 0.05; { const gf = r.tpGun && r.tpGun.children[0]; if (gf && gf.userData.flash) fireFlash(gf.userData.flash, W_BY_ID[m.wid], !!m.sup); } if (r.soldier && W_BY_ID[m.wid] && W_BY_ID[m.wid].cat !== 'knife') { soldierEvent(r, 'fire'); tpKick(r, W_BY_ID[m.wid]); } }
    }
    function onBomb(b) { st.bomb = b ? { s: b.state, x: b.x, y: b.y, z: b.z, t: b.timer, site: b.site } : null; }
    function onDrops(d) { st.drops = d || []; syncDrops(); }
    function onFx(list) { st.effects = list || []; syncEffects(); }
    function onNade(n) { { const r = rigs.get(n.owner); if (r && r.soldier) soldierEvent(r, 'throw'); } const m = makeGrenade(n.type); m.position.set(n.x, n.y, n.z); fx.add(m); flying.set(n.id, { n: { ...n }, m }); audio.at('bounce', n.x, n.y, n.z, cam, 20); }
    function onChat(m) { hud.chat(m.name, m.team, m.text, m.teamOnly); audio.play('radio'); if (m.text.startsWith('📻 ') && S.voice) audio.say(m.text.slice(3), 1.0, 1.05, { who: 'radio' + m.name }); }
    function announce(key) { if (!S.voice || mode === 'story') return;   // the match announcer stays out of the story: its "Go go go!", kill call-outs and air horns played over the campaign's scenes
 const l = line(S.voicePack, key); if (l.text) audio.say(l.text, l.pitch, l.rate, { who: 'announcer:' + S.voicePack, noQueue: true }); sfxFor(S.voicePack, key).forEach((n, i) => setTimeout(() => audio.play(n, 0.8), i * 160)); }
    // kill / death / flash call-outs (packs that have them, e.g. MLG 420): soundboard effects first, then the line
    let mkN = 0, mkT = 0, mkR = -1, flashSaid = 0, firstDone = -1;
    function announceEv(key) { if (!S.voice || !hasLine(S.voicePack, key)) return; announce(key); }
    let specTarget = null, specNext = false;
    // killcam: the last few seconds are kept (everyone's position, aim and gun, 20 times a second) and, a moment after
    // you die, played back through your killer's eyes, slowing down for the shot. Rendering only: the match runs on.
    const KC_F = ['x', 'y', 'z', 'yaw', 'pitch', 'crouch', 'alive', 'wid', 'lean', 'prone'], kcBuf = [];
    let kc = null, kcSaved = null, kcRecT = 0;
    function kcRecord(t) {
      if (t - kcRecT < 0.05) return; kcRecT = t; const ps = {};
      for (const p of st.players.values()) ps[p.id] = KC_F.map((k) => p[k]);
      kcBuf.push({ t, ps, me: [me.x, me.y, me.z, me.yaw, me.pitch, me.crouch || 0, me.alive, (curWeapon() || {}).id || 'knife', me.lean || 0, me.prone || 0] });
      while (kcBuf.length && t - kcBuf[0].t > 6) kcBuf.shift();
    }
    function kcLerp(a, b, k) {
      return a.map((v, j) => typeof v !== 'number' || typeof b[j] !== 'number' ? (k < 0.5 ? v : b[j]) : j === 3 ? v + Math.atan2(Math.sin(b[j] - v), Math.cos(b[j] - v)) * k : v + (b[j] - v) * k);
    }
    function poseAt(buf, tp, die) {   // everyone (and you) where they were at time tp; undone by kcRestore after the frame
      let lo = 0, hi = buf.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (buf[m].t < tp) lo = m; else hi = m; }
      const a = buf[lo], b = buf[hi]; if (!a || !b) return null;
      const k = Math.max(0, Math.min(1, (tp - a.t) / Math.max(1e-3, b.t - a.t))), fr = { me: kcLerp(a.me, b.me, k), tp };
      kcSaved = [];
      for (const p of st.players.values()) {
        const fa = a.ps[p.id], fb = b.ps[p.id] || fa; if (!fa) continue;
        const r = rigs.get(p.id); kcSaved.push([p, KC_F.map((x) => p[x]), r, r ? r.dieT : null, die]);
        if (r && die) r.dieT = die.has(p.id) ? die.get(p.id) : (fa[6] ? null : 9);   // replays keep their own fall timers
        kcLerp(fa, fb, k).forEach((v, j) => { p[KC_F[j]] = v; });
      }
      return fr;
    }
    function kcApply(t) {
      if (!kc || t < kc.start) return null;
      const el = t - kc.start, tp = el < 2.2 ? kc.t0 + el : kc.t0 + 2.2 + (el - 2.2) * 0.4;   // real time, then slow motion into the kill
      if (tp > kc.tEnd || (specNext && el > 0.3) || me.alive) { kc = null; specNext = false; return null; }
      const fr = poseAt(kcBuf, tp, null); if (!fr) { kc = null; return null; }
      if (tp >= kc.tDeath && !kc.shot) { kc.shot = true; specFlashT = 0.07; specKick = 0.03; }
      return fr;
    }
    // match replay: the whole match at 10 frames a second plus the kill feed, watched from the end screen on the same map
    const mRec = [], mKills = []; let mRecT = 0, rp = null;
    const myFrame = () => [me.x, me.y, me.z, me.yaw, me.pitch, me.crouch || 0, me.alive, (curWeapon() || {}).id || 'knife', me.lean || 0, me.prone || 0];
    function mRecord(t) {
      if (t - mRecT < 0.1 || mRec.length > 30000 || ended) return; mRecT = t; const ps = {};
      for (const p of st.players.values()) ps[p.id] = KC_F.map((k) => p[k]);
      mRec.push({ t, ps, me: myFrame() });
    }
    function startReplay(back) {
      if (mRec.length < 20) return back();
      const names = [{ id: myId, name: myName + ' (you)' }, ...[...st.players.values()].filter((p) => !String(p.id).startsWith('actor_')).map((p) => ({ id: p.id, name: (st.roster.get(p.id) || {}).name || p.id }))];
      rp = { t: mRec[0].t, t0: mRec[0].t, t1: mRec[mRec.length - 1].t, play: true, speed: 1, follow: myId, die: new Map(), ki: 0, uiT: 0,
             cam: { x: me.x, y: me.y + 4, z: me.z, yaw: me.yaw, pitch: -0.4 }, back, ui0: uiOpen };
      uiOpen = 'replay';   // clicks drive the replay controls, not the game
      rp.ui = hud.replayBar(true, { players: names, toggle: () => { rp.play = !rp.play; if (rp.t >= rp.t1) rp.t = rp.t0; }, speed: (v) => { rp.speed = v; },
        follow: (id) => { rp.follow = id || null; if (!id) { rp.cam.x = cam.position.x; rp.cam.y = cam.position.y; rp.cam.z = cam.position.z; rp.cam.yaw = cam.rotation.y; rp.cam.pitch = cam.rotation.x; } },
        seek: (f) => { rp.t = rp.t0 + (rp.t1 - rp.t0) * f; rp.die.clear(); rp.ki = mKills.findIndex((k) => k.t > rp.t); if (rp.ki < 0) rp.ki = mKills.length; }, exit: stopReplay });
    }
    function stopReplay() { if (!rp) return; const b = rp.back; uiOpen = rp.ui0; rp = null; hud.replayBar(false); kcRestore(); b && b(); }
    let rpDrag = null;
    on(window, 'mousemove', (e) => { if (!rp || rp.follow || !(e.buttons & 1) || e.target.closest('.cs-rpbar')) return; rp.cam.yaw -= e.movementX * 0.004; rp.cam.pitch = Math.max(-1.5, Math.min(1.5, rp.cam.pitch - e.movementY * 0.004)); });
    void rpDrag;
    function kcStart(kid, name) {
      if (!st.players.has(kid) || kcBuf.length < 20) return false;
      const t = performance.now() / 1000; kc = { kid, name: name || '', start: t + 1.3, t0: Math.max(kcBuf[0].t, t - 3.4), tDeath: t, tEnd: t + 0.5 }; return true;
    }
    function kcRestore() {   // the live match's values go back after the frame is drawn (and dying players keep their fall)
      if (!kcSaved) return;
      for (const [p, v, r, dieT, die] of kcSaved) { if (r && die) die.set(p.id, r.dieT); KC_F.forEach((x, j) => { p[x] = v[j]; }); if (r) { r.dieT = dieT; r.x = p.x; r.z = p.z; r.y = p.y; } }
      kcSaved = null;
    }
    // clips: instant replay (opt-in: video encoding costs power). Two recorders take turns so one always holds 20-40 s.
    let recs = [];
    function replayOn(on) {
      for (const r of recs) { try { r.m.onstop = null; r.m.stop(); } catch (e) { /* already stopped */ } clearTimeout(r.to); }
      recs = [];
      if (!on || typeof MediaRecorder === 'undefined' || !renderer.domElement.captureStream) return;
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) return;
      const mk = (slot, delay) => {
        const r = recs[slot] = recs[slot] || { slot };
        r.to = setTimeout(() => {
          try {
            const stream = renderer.domElement.captureStream(30); r.m = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5e6 }); r.parts = []; r.t0 = performance.now();
            r.m.ondataavailable = (e) => { if (e.data.size) r.parts.push(e.data); };
            r.m.onstop = () => { if (r.save) r.save(new Blob(r.parts, { type: mime })); r.save = null; mk(slot, 0); };
            r.m.start(1000); r.to = setTimeout(() => { try { r.m.stop(); } catch (e) { /* gone */ } }, 40000);
          } catch (e) { recs = []; }
        }, delay);
      };
      mk(0, 0); mk(1, 20000);
    }
    function saveClip() {
      const r = recs.filter((x) => x.m && x.m.state === 'recording').sort((a, b) => a.t0 - b.t0)[0];
      if (!r) return toast(S.replay ? 'Replay is warming up: try again in a few seconds' : 'Turn on Instant replay in Settings to save clips');
      const secs = Math.round((performance.now() - r.t0) / 1000);
      r.save = (blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kysgo-${mapId}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
        document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); };
      clearTimeout(r.to); try { r.m.stop(); } catch (e) { /* gone */ }
      toast(`🎬 Clip saved: the last ${secs} seconds`);
    }
    if (S.replay) { const rpTo = setTimeout(() => { if (!ended) replayOn(true); }, 3000); offs.push(() => clearTimeout(rpTo)); }
    // spectating: you see through their eyes like a player would, their gun in their hands (attachments too), their
    // aim smoothed the way a person's view moves, flashes and kick when they fire
    let svm = null, svmKey = '', specYaw = 0, specPitch = 0, specKick = 0, specFlashT = 0, specBob = 0, specId = null, svmArms = null, svmKind = 'rifle'; const specArmsBy = new Map();
    function specViewModel(p) {
      const [sleeve, glove, bareArm] = armsOf(p.id, p.team), wid = p.wid || 'knife', key = p.id + '|' + wid + '|' + p.team + '|' + sleeve + glove;
      if (key === svmKey) return; svmKey = key;
      if (svm) vmScene.remove(svm);
      if (wid === 'knife') svm = makeKnife(null, null, sleeve, glove);
      else if (G_BY_ID[wid]) { svm = makeGrenade(wid, sleeve, glove, true); svm.scale.setScalar(1.25); }
      else if (wid === 'c4') { svm = makeBomb(sleeve, glove, true); svm.scale.setScalar(0.9); }
      else svm = makeGun(wid, null, sleeve, glove, true, rosterAtt(p.id, wid));
      const small = (W_BY_ID[wid] || {}).cat === 'pistol' || wid === 'zeus';
      svm.userData.base = small ? new THREE.Vector3(0.17, -0.16, -0.44) : new THREE.Vector3(0.19, -0.2, -0.46); svm.userData.ry = small ? 0.28 : 0.16; svm.scale.multiplyScalar(small ? 0.62 : 0.85);
      vmScene.add(svm);
      // the spectated player's hands are the same real rigged arms as your own (their own pair: yours stay posed on your gun)
      svmKind = wid === 'knife' ? 'knife' : G_BY_ID[wid] || wid === 'c4' ? 'ball' : small ? 'pistol' : svm.userData.pump ? 'shotgun' : 'rifle';
      if (svmArms) svmArms.root.visible = false; svmArms = null;
      if (P.hqModels && armsReady()) { svmArms = specArmsBy.get(sleeve + !!bareArm) || makeArms(sleeve, !!bareArm); if (svmArms) { specArmsBy.set(sleeve + !!bareArm, svmArms); if (!svmArms.root.parent) vmScene.add(svmArms.root); hideBuiltArms(svm, true); } }
    }
    function onEvent({ type, data }) {
      if (type === 'brk') { if (W && dfx) { brkOf().apply(data); dfx.play(data); } return; }   // something cracked or broke: mirror the state (and cover's collision), play the pieces here
      if (type === 'mov') { if (W && mfx) { movOf().apply(data); mfx.play(data); } return; }   // a loose thing was set moving, or came to rest: mirror it
      if (type === 'movs') { if (data && Array.isArray(data.s)) { pendMov = { m: data.m, s: data.s }; movSync(); } return; }
      if (type === 'brks') { if (data && Array.isArray(data.s)) { pendBrk = { m: data.m, s: data.s }; brkSync(); } return; }
      if (type === 'round') {
        st.round = data.n; st.score = data.score;
        if (data.phase === 'freeze' && cfx && cfx.clearWounds) cfx.clearWounds();   // a new round: nobody carries wounds over
        if (data.phase === 'freeze' && !MODES[mode].kind) { for (const o of sprays.splice(0)) { scene.remove(o); o.material.map.dispose(); o.material.dispose(); o.geometry.dispose(); } }   // walls are cleaned between rounds
        if (data.phase === 'freeze' && W && dfx) { if (!(match && match.destruct)) brkOf().reset(); dfx.sync(); if (mfx) { if (!(match && match.movables)) movOf().reset(); mfx.sync(); } }   // fresh glass, props and cover every round (the host's match has already reset its own)
        const K = MODES[mode].kind;
        if (data.phase === 'freeze' && mode !== 'story' && !K) { hud.banner(`Round ${data.n}`, MODES[mode].bomb ? (me.team === 'T' ? 'Plant the bomb or eliminate the enemy' : 'Defend the bomb sites') : 'Eliminate the enemy', 2500); audio.play('round'); }
        else if (data.phase === 'freeze' && (K === 'dm' || K === 'arms' || K === 'kz') && data.n === 1) { hud.banner(MODES[mode].name, MODES[mode].about || '', 4000); audio.play('round'); }
        if (data.phase === 'live') { hud.banner('', ''); audio.play('radio'); announce('go'); if (uiOpen === 'buy' && !canBuy()) closeBuy(); }
      }
      if (type === 'roundEnd') {
        st.score = data.score; st.history = data.history || st.history;
        if (data.winner === me.team && me.alive && (stats.roundK || 0) >= 2 && ![...st.players.values()].some((q) => q.id !== myId && q.alive && q.team === me.team)) stats.clutch = (stats.clutch || 0) + 1;
        stats.roundK = 0;
        hud.banner(data.text, data.mvp ? `MVP: ${data.mvp}${data.kit && KIT_BY_ID[data.kit] ? ' · ♫ ' + KIT_BY_ID[data.kit].name : ''}` : '', 4500);
        if (data.kit && KIT_BY_ID[data.kit]) setTimeout(() => playKit(audio, data.kit, 0.45), 900);
        audio.play(data.winner && data.winner === me.team ? 'win' : 'lose'); setTimeout(() => announce(!data.winner ? 'draw' : data.winner === 'T' ? 'twin' : 'ctwin'), 400);
        if (data.winner === me.team) { stats.roundWin++; if (me.lastGun) addXp(me.lastGun, XP_RULES.win); }
        if (data.mvp && data.mvp === myName) stats.mvp++;
      }
      if (type === 'banner') hud.banner(data.text, data.sub || '', 3000);
      if (type === 'spray' && scene && W) {
        const tex = new THREE.CanvasTexture(sprayCanvas(data.id)); tex.colorSpace = THREE.SRGBColorSpace;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
        m.position.set(data.x + data.nx * 0.02, data.y, data.z + data.nz * 0.02); m.rotation.y = Math.atan2(data.nx, data.nz);
        scene.add(m); sprays.push(m); if (sprays.length > 30) { const o = sprays.shift(); scene.remove(o); o.material.map.dispose(); o.material.dispose(); o.geometry.dispose(); }
        audio.at('smoke', data.x, data.y, data.z, cam, 20);
      }
      if (type === 'kz' && data.id === myId) { stats.kz = (stats.kz || 0) + 1; }
      if (type === 'kz' && data.id === myId) { try { const k = 'kysgo_kz_' + mapId, old = +localStorage.getItem(k) || 0; if (!old || data.t < old) { localStorage.setItem(k, String(data.t)); toast(`🏁 Personal best on ${MAPS[mapId].short}: ${data.t.toFixed(2)} s`); } } catch (e) { /* private mode */ } }
      if (type === 'kill') {
        hud.feed(data, myId); if (mode !== 'story' && !ended) mKills.push({ t: performance.now() / 1000, d: data });
        if (cfx && data.weapon !== 'bomb') { const v = data.vid === myId ? me : st.players.get(data.vid); if (v) setTimeout(() => cfx && cfx.pool(v.x, v.y, v.z), 700); }
        if (data.kid === myId && data.vteam !== me.team) {
          const now = performance.now(); mkN = now - mkT < 4500 && mkR === st.round ? mkN + 1 : 1; mkT = now; mkR = st.round;
          const w2 = W_BY_ID[data.weapon] || {}, foes = [...st.players.values()].filter((q) => q.team && q.team !== me.team).length;
          const ev = mkN >= 5 || (foes >= 3 && mkN >= foes) ? 'ace' : mkN === 4 ? 'quad' : mkN === 3 ? 'triple' : mkN === 2 ? 'double'
            : w2.cat === 'sniper' && w2.zoom && !me.lastScoped ? 'noscope' : data.wallbang ? 'wallbang' : data.weapon === 'knife' ? 'knife' : data.head ? 'headshot' : firstDone !== st.round ? 'first' : null;
          firstDone = st.round; if (ev) announceEv(ev); if (ev === 'ace' && MODES[mode].bomb !== undefined && !MODES[mode].kind) stats.ace = (stats.ace || 0) + 1;
          stats.roundK = (stats.roundK || 0) + 1;
          if (hurtOn()) { const v = st.players.get(data.vid), dK = v ? Math.hypot(v.x - me.x, v.z - me.z) : 99; let left = 0; for (const q of st.players.values()) if (q.alive && q.team && q.team !== me.team && q.id !== data.vid) left++;
            hurtKill(hurtFx, HT(), dK, mode === 'story' && left === 0); }   // up close the music drops and the world thins for a moment, and you hear yourself breathe out (hurt.js); the story goes quiet after the last one falls
        }
        if (data.kid === myId && data.vteam !== me.team) { if (hud.hitmark) hud.hitmark('kill'); if (mob) mob.buzz([18, 40, 18]); addXp(data.weapon, XP_RULES.kill + (data.head ? XP_RULES.head : 0)); stats.k++; if (data.head) stats.hs++; const w = W_BY_ID[data.weapon]; if (w && w.cat === 'pistol') stats.pistol++; if (w && w.cat === 'smg') stats.smg++; if (data.weapon === 'knife') stats.knife++; if (G_BY_ID[data.weapon]) stats.nade++; bumpTally(data.weapon); }
        if (data.vid === myId) {
          stats.d++; me.alive = false; firstDone = st.round; setTimeout(() => announceEv('died'), 300);
          if (S.killcam && data.kid && data.kid !== myId && mode !== 'story') kcStart(data.kid, data.killer);
          const k = data.kid ? st.players.get(data.kid) : null, took = data.kid ? (dmgFrom.get(data.kid) || 0) : 0, gave = data.kid ? (dmgTo.get(data.kid) || 0) : 0;
          hud.banner('You died', data.killer ? `${data.killer} · ${itemName(data.weapon)}${data.head ? ' · headshot' : ''}${k ? ` · they had ${Math.max(0, k.hp | 0)} HP` : ''} · you dealt ${gave}, took ${took}` : '', 4000);
        }
        if (data.assist === myName) stats.a++;
        const r = rigs.get(data.vid); if (r) { r.dieT = 0.001; r.noRag = !r.model && (mapId === 'club' || !!(st.roster.get(data.vid) || {}).boss);   // a boss and the club keep the death they had (nothing new there)
          const kp2 = data.kid === myId ? me : st.players.get(data.kid), vp = st.players.get(data.vid); const src = kp2 || (data.at ? { x: data.at[0], z: data.at[2] } : null); if (src && vp) { const dx = vp.x - src.x, dz = vp.z - src.z, L = Math.hypot(dx, dz) || 1;   // the bomb has no killer: the blast itself throws the body r.fall = { x: dx / L, z: dz / L, side: Math.random() < 0.5 ? -1 : 1, close: L < 6 };
          const W2 = W_BY_ID[data.weapon] || {}, fire = FIRE.test(String(data.weapon || '')), boom = !fire && EXPLOSIVE.test(String(data.weapon || ''));
          // a blast throws the body away from the blast (it used to be away from whoever threw it), up as well as out, harder the nearer it was
          let bd = null, dir = { x: dx / L, y: 0, z: dz / L };
          if (data.at) { const bx = vp.x - data.at[0], by = vp.y + 1 - data.at[1], bz = vp.z - data.at[2]; bd = Math.hypot(bx, by, bz) || 0.01; const up = Math.max(0.35, by / bd), il = 1 / Math.hypot(bx / bd, up, bz / bd); dir = { x: bx / bd * il, y: up * il, z: bz / bd * il }; r.fall.x = dir.x; r.fall.z = dir.z; }
          const part = { head: 'HeadC', chest: 'Chest', stomach: 'Hips', legs: Math.random() < 0.5 ? 'LUp' : 'RUp' }[data.group] || (data.head ? 'HeadC' : 'Chest');
          const v0 = data.vel || [r.vx || 0, 0, r.vz || 0], vc = (v, m) => (Math.abs(v) < m ? v : 0);
          r.rag = { t: 0, head: !!data.head, force: Math.min(1.6, 0.7 + (W2.dmg || 30) / 60 + (W2.pellets > 1 && L < 8 ? 0.5 : 0) + (data.weapon === 'he' ? 0.6 : 0)), blastD: bd,
            zone: data.head ? 'head' : (W2.cat === 'knife' || data.weapon === 'knife') ? 'knife' : (W2.pellets > 1 && L < 8) || (W2.dmg || 0) >= 80 ? 'heavy' : 'body',
            // the ragdoll's push: the round's momentum along the shot, at the part hit; a blast's by how close it was; fire
            // pushes nobody. How they were moving carries on, a jump or a fall included
            imp: fire ? 0 : boom ? (bd != null ? 12 + 34 * Math.max(0, 1 - bd / 9) : 30) : momentum(data.weapon, L), dir, at: boom ? 'Hips' : part, blast: boom && data.at ? data.at : null, vel: { x: vc(v0[0], 9), y: vc(v0[1], 22), z: vc(v0[2], 9) } };
          // a body or leg hit that kills: the air leaves him, and in the story his knees give and he folds for under half a second
          // before the body goes limp from that pose (hurt.js). A head hit, a blast and fire stay instant; so does a body past the ragdoll cap
          r.collapse = 0; r.gruntT = 0;
          if (plainBody(data.vid) && data.vid !== myId && !data.head && !boom && !fire) {
            victimVoice('groan', vp.x, vp.y + 1.4, vp.z, 28);
            const RS = ragdollStats(), dur = HT().collapse;
            if (dur > 0 && r.soldier && (r.model || (r.bones && !r.noRag)) && !r.dead && RS.active < RS.cap) { if (!r.wound || r.wound.t > 0.5) woundStart(r, data.group || 'chest', dir.x, dir.z, 1); if (collapseStart(r, dur)) { r.collapse = dur; r.rag.imp *= 0.7; } }   // part of the round's push has been seen by the time he is let go
          }
          if (cfx) goreKill(r, vp, data, W2, { x: dir.x, y: 0, z: dir.z }, L); if (r.rd && r.lost) ragdollLose(r, r.lost); } }
        const fxd = data.fx && KILL_FX[data.fx], vp2 = data.vid === myId ? me : st.players.get(data.vid);
        if (fxd && vp2) { if (parts) parts.emit(vp2.x, vp2.y + 1.2, vp2.z, { n: fxd.n, colors: fxd.colors, speed: fxd.speed, up: 1, size: 0.06, life: 1.4, g: fxd.g ?? 1 }); if (fxd.text) textPop(scene, vp2.x, vp2.y + 2.2, vp2.z, fxd.text, fxd.textColor); audio.at(fxd.sound, vp2.x, vp2.y, vp2.z, cam, 40); }
      }
      if (type === 'planted') { hud.banner('The bomb has been planted', `Site ${data.site}`, 3000); audio.play('planted'); announce('planted'); if (data.by === myName) stats.plant++; }
      if (type === 'glitter' && parts) { for (let k = 0; k < 3; k++) parts.emit(data.x, data.y, data.z, { n: 40, colors: ['#ff4ad2', '#ffd23a', '#5af0ff', '#ffffff', '#b040ff'], speed: 4.5, up: 2.5, size: 0.05, life: 1.6 }); audio.at('doing', data.x, data.y, data.z, cam, 30); }   // a vest goes off: confetti
      if (type === 'sound' && data.s !== 'defused' && data.s) audio.at(data.s, data.x || me.x, me.y + 1, data.z || me.z, cam, 45);
      if (type === 'sound' && data.s === 'defused') { audio.play('defused'); announce('defused'); hud.banner('The bomb has been defused', '', 3000); const b = match ? match.bomb : null; if (b && b.defuser === myId) stats.defuse++; if (!match && st.bomb && Math.hypot(st.bomb.x - me.x, st.bomb.z - me.z) < 2) stats.defuse++; }
      if (type === 'explode') {   // the bomb: a fireball you can see, and flash and shake that fall off with distance (everyone on the map used to get both)
        audio.at('explode', data.x, data.y, data.z, cam, 200);
        const d = Math.hypot(data.x - me.x, data.z - me.z), R = data.r || 12;
        me.flash = Math.max(me.flash, d < R * 1.5 ? 1.2 : d < R * 4 ? 0.4 * (1 - (d - R * 1.5) / (R * 2.5)) : 0); camShake = Math.max(camShake, 1.2 * Math.max(0.12, 1 - d / (R * 5))); if (d < R * 5) padBuzz('blast', 1 - d / (R * 5));
        for (const r of rigs.values()) if (r.rd) ragdollPush(r, data.x, data.y, data.z, R, 14);
        for (const [pid, rg2] of rigs) { const q = st.players.get(pid); if (!q || !q.alive || !rg2.soldier) continue; const bx = q.x - data.x, bz = q.z - data.z, bd = Math.hypot(bx, bz); if (bd < R * 1.6) soldierShove(rg2, bx || 0.01, bz, 2.4 * (1 - bd / (R * 1.6))); }
        if (me.alive && d < R * 1.6) { const open = W.los({ x: data.x, y: data.y + 0.5, z: data.z }, { x: me.x, y: me.y + 1, z: me.z }); blastPush(me, data, d, R * 1.6, open ? 1.4 : 0.5); if (hurtOn()) hurtBlast(hurtFx, HT(), (1 - d / (R * 1.6)) * (open ? 1 : 0.4)); }
        if (cfx) { cfx.he(data.x, data.y, data.z); for (let k = 0; k < 5; k++) setTimeout(() => { if (!ended && cfx) cfx.he(data.x + Math.cos(k * 1.26) * R * 0.3, data.y, data.z + Math.sin(k * 1.26) * R * 0.3); }, 70 + k * 60); }
      }
      if (type === 'hit' && data.by !== myId && data.id !== myId) {   // someone else's round landing on someone else: the same stagger you see from your own
        const rg = rigs.get(data.id), q = st.players.get(data.id);
        if (rg && q && q.alive) { const dx = q.x - data.x, dz = q.z - data.z, L = Math.hypot(dx, dz) || 1; hitReact(rg, dx / L, dz / L, data.g, Math.min(1.6, Math.max(0.5, (data.k || 20) / 30))); hitHuman(rg, data.id, dx / L, dz / L, data.g);
          if (cfx && Math.hypot(q.x - me.x, q.z - me.z) < 45) cfx.blood(q.x, q.y + (HIT_Y[data.g] || 1.2), q.z, { x: dx / L, y: 0, z: dz / L }, data.g === 'head', data.g); }
      }
      if (type === 'nadefx') {
        const f = flying.get([...flying.keys()].find((k) => flying.get(k).n.owner === data.owner && flying.get(k).n.type === data.type)); if (f) { fx.remove(f.m); flying.delete(f.n.id); }
        audio.at(data.type === 'he' ? 'he' : data.type === 'flash' ? 'flash' : data.type === 'smoke' ? 'smoke' : data.type === 'decoy' ? 'bounce' : 'fire', data.x, data.y, data.z, cam, 120);
        if (data.type === 'he') { puff(data.x, data.y + 0.3, data.z, '#ffaa33'); if (cfx) cfx.he(data.x, data.y, data.z);
          { const G = G_BY_ID.he, dm = Math.hypot(me.x - data.x, me.y + 1 - data.y, me.z - data.z); camShake = Math.max(camShake, 0.9 * Math.max(0, 1 - dm / 22) ** 2); if (dm < 22) padBuzz('blast', 1 - dm / 22);   // the ground shakes less the further off it went (it was the same everywhere)
            if (me.alive) { const seen = blastSeen(W, data, me); if (seen.dist < G.radius && seen.k > 0) { blastPush(me, data, seen.dist, G.radius, seen.k); me.punch += 0.1 * (1 - seen.dist / G.radius) * seen.k * hShake(); if (hurtOn()) hurtBlast(hurtFx, HT(), (1 - seen.dist / G.radius) * seen.k); } } }
          for (const [pid, rg2] of rigs) { const q = st.players.get(pid); if (!q || !q.alive || !rg2.soldier) continue; const bx = q.x - data.x, bz = q.z - data.z, bd = Math.hypot(bx, bz); if (bd < 8 && Math.abs(q.y - data.y) < 4) soldierShove(rg2, bx || 0.01, bz, 1.9 * (1 - bd / 8)); }   // the blast wave: everyone standing within 8 m is rocked away from it
          // the blast moves what lies loose: bodies already down (their ragdoll wakes) and spent cases on the floor
          for (const r of rigs.values()) if (r.rd) ragdollPush(r, data.x, data.y, data.z, 5, 6);
          gunFx.blast(data.x, data.z, 4); }
        if (data.type === 'flash') flashBy(data);
      }
      if (type === 'emote' && data && EMOTE_BY_ID[data.e]) {
        const em = EMOTE_BY_ID[data.e], dur = em.anim === 'worm' || em.anim === 'dance' || em.anim === 'floss' ? 4 : 3;
        if (data.id === myId) { if (me.alive) me.emote = { anim: em.anim, t: 0, dur }; }
        else { const r = rigs.get(data.id); if (r) r.emote = { anim: em.anim, t: 0, dur }; }
        const p = data.id === myId ? me : st.players.get(data.id);
        if (em.anim === 'fart' && p) { setTimeout(() => { puff(p.x, p.y + 0.9, p.z, '#9ac84a'); puff(p.x + 0.3, p.y + 0.8, p.z + 0.2, '#8ab83a'); audio.at('smoke', p.x, p.y, p.z, cam, 30); }, 600); }
      }
      if (type === 'matchEnd') finish(data);
      if (['cut', 'cutSkip', 'skipVotes', 'talk', 'story', 'obj', 'bark', 'focus', 'hold', 'hush', 'pressWait', 'pressed', 'sceneHold', 'skipNo'].includes(type)) storyUI().onEvent(type, data);
      if (type === 'hush' && hurtOn()) { hurtFx.duckK = Math.max(hurtFx.duckK, HT().kill.quiet); hurtFx.duckT = Math.max(hurtFx.duckT, Math.min(8, +data.t || 0)); }   // the story's held silence after a firefight: the score stays down for it on every screen (the same quiet hurtKill starts for whoever dropped the last one: joined, not added)
      if (type === 'hideout') storyUI().onEvent(type, data);   // the arena's hidden hole (story_sim.js holeTick)
      if (type === 'storyEnd') levelEnd(data);
      if (type === 'checkpoint' && isHost) saveCamp(data.mission, data.obj);
      if (['heal', 'unlock'].includes(type)) storyUI().onEvent(type, data);
      if (type === 'toast' && data && data.text) toast(String(data.text).slice(0, 120));
      if (type === 'done') {}
    }
    function flashBy(d) {
      // local player
      if (me.alive) {
        const eye = { x: me.x, y: me.y + eyeHeight(me), z: me.z }, p = { x: d.x, y: d.y + 0.2, z: d.z }, dist = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
        if (dist < 40 && W.los(eye, p) && !smokeBetween(eye, p)) {
          const facing = Math.abs(angDiff(me.yaw, Math.atan2(-(p.x - eye.x), -(p.z - eye.z))));
          const k = facing < 0.9 ? 1 : facing < 1.8 ? 0.55 : 0.2;
          me.flash = Math.max(me.flash, (4.8 * k) * Math.max(0.25, 1 - dist / 40));
          if (me.flash > 2.2 && performance.now() - flashSaid > 4000) { flashSaid = performance.now(); announceEv('flashed'); }
        }
      }
      if (match && bots) for (const q of match.players.values()) if (q.bot && q.alive) { const e = { x: q.x, y: q.y + 1.6, z: q.z }, p = { x: d.x, y: d.y + 0.2, z: d.z }, dist = Math.hypot(p.x - e.x, p.z - e.z); if (dist < 30 && W.los(e, p)) { const facing = Math.abs(angDiff(q.yaw, Math.atan2(-(p.x - e.x), -(p.z - e.z)))); bots.flashed(q.id, (facing < 1 ? 3.5 : 1.2) * (1 - dist / 30)); } }
    }
    const smokeBetween = (a, t) => st.effects.some((e) => { if (e.type !== 'smoke') return false; const dx = t.x - a.x, dz = t.z - a.z, L2 = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.z - a.z) * dz) / (L2 || 1))); return Math.hypot(a.x + dx * u - e.x, a.z + dz * u - e.z) < e.r * 0.85; });
    function bumpTally(wid) {
      const it = wid === 'knife' ? (loadout[me.team] || {}).knife : (me.inv[1] && me.inv[1].wid === wid ? me.inv[1].skin : me.inv[2] && me.inv[2].wid === wid ? me.inv[2].skin : null);
      if (!it || !it.st || !it.uid) return;
      const inv = profile.d.inventory.find((x) => x.uid === it.uid); if (inv) { inv.kills = (inv.kills | 0) + 1; if (!profile.signedIn) profile.changed(); }
    }

    // host-local dispatch (the Match calls this for the host's own player and for broadcast-to-self)
    function local(type, d) {
      if (type === 'inv') onInv(d); else if (type === 'spawn') onSpawn(d); else if (type === 'tp') onTp(d); else if (type === 'hurt') onHurt(d); else if (type === 'hitconfirm') onHitConfirm(d);
      else if (type === 'ev') onEvent(d); else if (type === 'fire') onFire(d); else if (type === 'bomb') onBomb(d); else if (type === 'drops') onDrops(d); else if (type === 'fx') onFx(d); else if (type === 'nade') onNade(d);
    }

    // ---- set up as host or client ----
    if (isHost) {
      buildMap(mapId);
      const margs = { W, mode, mapId, botLevel, send: (t, d, to) => { if (session) session.send(t, d, to); }, onLocal: local };
      match = story ? new StoryMatch(margs, { ...story, runId: camp.runId, seen: storyProgress().unlocked > (story.mission | 0) }) : new Match(margs); match.hostId = myId; brkSync();
      try { match.skill = +(localStorage.getItem('kysgo_skill') || 0.4); } catch (e) { match.skill = 0.4; }   // adaptive bots start where you left them
      bots = new Bots(match);
      match.killFx = (by, weapon) => funnyKey(weapon === 'knife' ? (by.knife || {})[by.team] : (Object.values(by.inv).find((i) => i && i.wid === weapon) || {}).skin);
      const mp = match.add(myId, { ...hello, ...(ranked ? { team: 'T' } : {}), loadout: sanitizeLoadout(loadout), agent: sanitizeAgent(hello.agent), knife: sanitizeKnife(hello.knife) });
      mp.local = true; me.team = mp.team; match.spawn(mp); match.sendInv(mp);
      if (session) {
        session.on('_join', () => {});
        for (const t of ['hello', 'pose', 'shot', 'buy', 'nade', 'pickup', 'drop', 'dropc4', 'ammo', 'chat', 'emote', 'ability', 'skipVote', 'storyPress', 'storyPause', 'campReady', 'campHub', 'loadout']) session.on(t, (d, peer) => hostRecv(t, d, peer));
        session.on('_leave', (_, peer) => { if (camp.party.delete(peer) && camp.phase === 'hub') broadcastHub(); camp.ready.delete(peer); if (match) { match.remove(peer); const r = rigs.get(peer); if (r) { dropRig(r); rigs.delete(peer); } if (lobby) lobby.update({ players: [...match.players.values()].filter((q) => !q.bot).length }); } });
      }
      if (solo) startMatch(); else showLobbyPanel();
    } else {
      hud.banner('Joining…', 'connecting to the host', 0);
      let verSeen = false;
      const verStop = (d) => { if (ended) return; toast(refusal(d)); quit(); };   // the host runs a build this one cannot play with: say so and go back to the menu
      session.on('ver', (d, peer) => { if (peer === session.hostId && !compat(d)) verStop(d); });
      session.on('lobby', (d, peer) => {
        if (peer === session.hostId && d && !compat(d)) { verStop(d); return; }
        if (peer === session.hostId && d && !verSeen) { verSeen = true; const b = mine().build; if (d.build && b !== 'dev' && d.build !== 'dev' && d.build !== b) { toast('You and the host run different updates of KYS:GO: it works, but update when you can'); if (app.behind) app.behind(); } }
        if (d && peer === session.hostId && d.cmap && !MAPS[d.map] && /^c_[a-z0-9]+$/.test(String(d.map))) { try { if (registerCustom(d.cmap) !== d.map) delete MAPS[d.map]; } catch (e) { /* a broken map: not joined */ } }   // the host's own map travels in the lobby message
        if (peer !== session.hostId || !d || !MODES[d.mode] || !MAPS[d.map]) return;
        mode = d.mode; botLevel = d.bot; ranked = !!d.ranked; const wx = WEATHER[d.weather] ? d.weather : 'day';
        if (!W || mapId !== d.map || wx !== weather) { weather = wx; buildMap(d.map); }
        started = !!d.started; hud.banner(started ? '' : 'Waiting for the host to start', `${MODES[mode].name} · ${MAPS[mapId].name}`, started ? 1 : 0);
      });
      const msgTypes = { inv: onInv, spawn: onSpawn, tp: onTp, hurt: onHurt, hitconfirm: onHitConfirm, ev: onEvent, fire: onFire, bomb: onBomb, drops: onDrops, fx: onFx, nade: onNade, chat: onChat, toast: (t) => toast(String(t).slice(0, 80)), camp: onCamp };
      for (const [k, fn] of Object.entries(msgTypes)) session.on(k, (d, peer) => { if (peer === session.hostId) fn(d); });
      session.on('roster', (list, peer) => { if (peer === session.hostId && Array.isArray(list)) setRoster(list); });
      session.on('snap', (s, peer) => { if (peer === session.hostId) { hostWatch.snap(performance.now() / 1000); applySnap(s); } });
      session.on('away', (d, peer) => { if (peer === session.hostId) hostWatch.away(performance.now() / 1000, d && +d.t); });
      session.on('back', (d, peer) => { if (peer === session.hostId) hostWatch.back(performance.now() / 1000); });
      session.on('_host', () => { if (!ended) { toast(hostWatch.hostAway ? 'The host switched apps and did not come back: match over' : 'The host left: match over'); quit(); } });
      session.on('_roster', () => {});
      const sayHello = () => { if (session.hostId) session.toHost('hello', hello); };
      session.on('_join', (_, peer) => { if (peer === session.hostId) sayHello(); });
      setTimeout(sayHello, 1500); setTimeout(sayHello, 4000);
      setTimeout(() => { if (!W) { toast('Could not reach that lobby'); quit(); } }, 20000);
    }

    function setRoster(list) { st.roster = new Map(list.map((r) => [r.id, r])); const mine = st.roster.get(myId); if (mine) { if (mine.team !== me.team) { me.team = mine.team; vmKey = ''; setViewModel(); } } for (const [id, r] of rigs) if (!st.roster.has(id) && id !== myId) { dropRig(r); rigs.delete(id); } }
    function applySnap(s) {
      st.phase = s.ph; st.timer = s.tm; st.round = s.r; st.score = s.sc;
      for (const a of s.p) {
        const [id, x, y, z, yaw, pitch, crouch, hp, alive, wid, c4, plant, armor, helmet, money, lean, prone, rl] = a;
        if (id === myId) { me.hp = hp; if (me.alive && !alive) me.alive = false; me.armor = armor; me.helmet = !!helmet; me.money = money; me.planting = plant; continue; }
        let p = st.players.get(id); if (!p) st.players.set(id, (p = { id, x, y, z, tx: x, ty: y, tz: z }));
        if (Math.hypot(x - p.x, z - p.z) > 4) { p.x = x; p.y = y; p.z = z; }
        p.tx = x; p.ty = y; p.tz = z; p.tyaw = yaw; p.tpitch = pitch; p.tcrouch = crouch; if (p.yaw == null) { p.yaw = yaw; p.pitch = pitch; p.crouch = crouch; } p.lean = +lean || 0; p.prone = +prone || 0; p.rl = !!rl; p.hp = hp; p.alive = !!alive; p.wid = wid; p.c4 = c4; p.planting = plant; p.armor = armor; p.helmet = !!helmet; p.money = money; p.team = (st.roster.get(id) || {}).team; p.scale = (st.roster.get(id) || {}).scale || 1;
      }
      for (const id of [...st.players.keys()]) if (!s.p.some((a) => a[0] === id)) st.players.delete(id);
      if (s.b) st.bomb = { s: s.b.s, x: s.b.x, y: s.b.y, z: s.b.z, t: s.b.t, d: s.b.d, site: s.b.site }; else if (st.bomb && st.bomb.s !== 'exploded' && st.bomb.s !== 'defused') st.bomb = null;
    }

    function showLobbyPanel() {
      lobbyPanel = document.createElement('div'); lobbyPanel.className = 'cs cs-panel'; lobbyPanel.style.top = '30%';
      const draw = () => {
        if (!lobbyPanel) return;
        const list = [...match.players.values()].filter((p) => !p.bot);
        lobbyPanel.innerHTML = `<div style="min-width:min(440px,90vw)"><b style="font-size:18px">${esc(MODES[mode].name)} · ${esc(MAPS[mapId].name)}</b>
          <div class="cs-mut cs-small" style="margin:4px 0 10px">${ranked ? '<b style="color:#ffd84a">RANKED</b> · ' : ''}Invite code <b style="color:var(--o);font-size:16px">${esc(session.code)}</b> · bots (${esc((BOT_LEVELS[botLevel] || {}).name || botLevel)}) fill empty slots</div>
          ${ranked && !rankedReady() ? `<div class="cs-small" style="color:#ffb04a;margin-bottom:8px">Ranked starts when one team is all real players: ${[...match.players.values()].filter((q) => !q.bot && q.team === 'T').length}/${MODES[mode].size} on T. Share the invite code.</div>` : ''}
          ${list.map((p) => `<div class="cs-row"><span style="color:${p.team === 'CT' ? 'var(--ct)' : 'var(--tt)'}">●</span> ${esc(p.name)} <span class="cs-mut cs-small">${p.team}</span></div>`).join('')}
          <div class="cs-row" style="margin-top:12px"><button class="cs-btn" data-s>START MATCH</button><button class="cs-btn alt" data-c>COPY INVITE LINK</button><button class="cs-btn alt" data-q>LEAVE</button></div></div>`;
        const sb = lobbyPanel.querySelector('[data-s]'); if (ranked && !rankedReady()) { sb.disabled = true; sb.style.opacity = 0.45; }
        sb.onclick = () => { if (ranked && !rankedReady()) return; lobbyPanel.remove(); lobbyPanel = null; startMatch(); };
        lobbyPanel.querySelector('[data-c]').onclick = (e) => { const t = document.createElement('textarea'); t.value = location.origin + location.pathname + '#' + session.code; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (er) { /* old browser */ } t.remove(); e.target.textContent = 'COPIED'; };
        lobbyPanel.querySelector('[data-q]').onclick = quit;
      };
      document.body.appendChild(lobbyPanel); draw(); lobbyPanel.iv = setInterval(draw, 1000); uiOpen = 'lobby';
      const obs = setInterval(() => { if (!lobbyPanel) { clearInterval(obs); uiOpen = null; } }, 300);
    }
    function startMatch() {
      if (lobbyPanel) { clearInterval(lobbyPanel.iv); lobbyPanel.remove(); lobbyPanel = null; }
      uiOpen = null; started = true;
      if (mode !== 'story' && MODES[mode].kind !== 'kz') match.fillBots(botNames(Math.floor(Math.random() * 18)));
      else { storyUI().transition(camp.mission, ''); setTimeout(() => SC.hideCard(), 2600); saveCamp(camp.mission, match.startObj || 0); }
      match.start(); send('lobby', { mode, map: mapId, bot: botLevel, started: true, ranked, weather, cmap: cmapOf(mapId) });
      if (lobby) lobby.update({ players: [...match.players.values()].filter((q) => !q.bot).length });
    }

    // ---- local actions ----
    const curWeapon = () => { if (me.cur === 4) return null; const it = me.inv[me.cur]; return it ? (it.sw ? GLOCK_SW : W_BY_ID[it.wid]) : null; };
    const canBuy = () => { if (mode === 'story') return false; const b = W && W.B.buy[me.team]; const M = MODES[mode]; return me.alive && b && W.inRect(b, me.x, me.z) && (st.phase === 'freeze' || (st.phase === 'live' && M.round - st.timer < M.buyTime) || (match && match.canBuy(match.players.get(myId)))); };
    function openBuy() {
      if (!canBuy()) { toast(me.alive ? 'You can only buy in your spawn during buy time' : 'Dead players can\'t buy'); return; }
      uiOpen = 'buy'; document.exitPointerLock && document.exitPointerLock();
      hud.buyMenu(true, () => ({ team: me.team, money: me.money, ctRifle: (loadout.CT || {}).ctRifle || profile.d.settings.ctRifle, ctPistol: profile.d.settings.ctPistol,
        owned: new Set([...Object.values(me.inv).map((i) => i && i.wid), ...me.nades, ...(me.armor >= 100 && me.helmet ? ['vesthelm', 'vest'] : me.armor >= 100 ? ['vest'] : []), ...(me.defuser ? ['defuser'] : [])]),
        buy: (it) => { toHost('buy', it); audio.play('buy'); }, close: closeBuy }));
    }
    function closeBuy() { hud.buyMenu(false); uiOpen = null; if (!smoke) lock(); }
    // ---- the controller's quick menu (View / Back, tapped): what otherwise only has a key on a keyboard ----
    // Chat (typed with the on-screen keyboard), the radio lines, emotes, drop, spray and fire mode, as plain buttons the
    // focus ring walks. It is built with textContent only; a chat line goes to the host like one typed with Y.
    let quickEl = null;
    function openQuick() {
      if (uiOpen || ended || quickEl) return; uiOpen = 'quick';
      const wrap = document.createElement('div'), card = document.createElement('div'); wrap.className = 'cs cs-modal'; card.className = 'cs-card'; card.style.cssText = 'width:min(760px,92vw);max-height:86vh;overflow:auto';
      wrap.appendChild(card); document.body.appendChild(wrap); offs.push(() => wrap.remove());
      const close = (keep) => { wrap.remove(); quickEl = null; if (uiOpen === 'quick') { uiOpen = null; if (keep !== true) lock(); } };   // keep: another menu takes over, the pointer stays free
      quickEl = { close };
      const head = (t) => { const h = document.createElement('div'); h.className = 'cs-h'; h.textContent = t; card.appendChild(h); };
      const row = () => { const r = document.createElement('div'); r.className = 'cs-row'; r.style.cssText = 'gap:8px;flex-wrap:wrap;margin-bottom:6px'; card.appendChild(r); return r; };
      const btn = (r, label, fn, x, stay) => { const b = document.createElement('button'); b.className = 'cs-btn sm' + (x ? ' alt' : ''); b.textContent = label; if (x) b.setAttribute('data-x', ''); b.onclick = () => { if (!stay) close(); if (fn) fn(); }; r.appendChild(b); return b; };
      const key = (code) => () => pressed.add(code);   // handled on the next step exactly like the key
      const say = (team) => {
        card.textContent = ''; head(team ? 'Say to team' : 'Say to all');
        const i = document.createElement('input'); i.maxLength = 120; i.placeholder = 'Press A here to type'; i.style.cssText = 'width:100%;background:#0d1117;border:1px solid #2c3442;color:#fff;border-radius:6px;padding:10px;font-size:18px;margin-bottom:10px'; card.appendChild(i);
        i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') send.click(); };
        const r = row(), send = btn(r, 'Send', () => { const t = i.value.trim(); if (t) toHost('chat', { text: t, team }); }); btn(r, 'Back', main, false, true); btn(r, 'Cancel', null, true);
      };
      const main = () => {
        card.textContent = ''; head('Quick menu');
        let r = row(); btn(r, 'Resume', null, true); btn(r, 'Pause menu', openPause, false, true); btn(r, 'Say to all', () => say(false), false, true); btn(r, 'Say to team', () => say(true), false, true);
        head('Radio (your team hears it)'); for (const k of ['v', 'x', 'c']) { r = row(); for (const line of RADIO[k]) btn(r, line, () => toHost('chat', { text: '📻 ' + line, team: true })); }
        if (me.alive) {
          head('Actions'); r = row(); if (mode !== 'story') btn(r, 'Drop weapon', key('KeyG')); btn(r, 'Spray', key('KeyN')); if ((curWeapon() || {}).burst) btn(r, 'Burst / automatic', key('KeyX'));
          const em = profile.wheel().map((id) => EMOTE_BY_ID[id]).filter(Boolean); if (em.length) { head('Emotes'); r = row(); for (const e of em) btn(r, e.name, () => toHost('emote', e.id)); }
        }
      };
      main();
    }
    function openPause() {
      if (ended) return; if (quickEl) quickEl.close(true); uiOpen = 'pause';
      hud.pauseMenu(true, { info: `${MODES[mode].name} · ${MAPS[mapId].name}${session ? ' · code ' + session.code : ''}`, S, invite: session ? location.origin + location.pathname + '#' + session.code : '', code: session ? session.code : '',
        resume: () => { hud.pauseMenu(false); uiOpen = null; lock(); }, quit, setSens: (v) => { S.sens = v; saveSet(S); }, admin: !!profile.admin && !touchPlayer, setRecoilHelp: (on) => { S.recoilHelp = on ? 1 : 0; saveSet(S); }, clip: S.replay ? saveClip : null });
    }
    // who a shot can hit: the live players, gathered into one reused array (no per-shot allocation)
    const SHOT_LIST = [], SHOT_DIR = { x: 0, y: 0, z: 0 }, REC_A = { up: 0, side: 0 }, REC_B = { up: 0, side: 0 };
    const shotTargets = () => { SHOT_LIST.length = 0; for (const p of st.players.values()) if (p.alive) SHOT_LIST.push(p); return SHOT_LIST; };
    function fire(alt) {
      const it = me.inv[me.cur], w = curWeapon();
      if (me.cur === 4) return throwNade(alt);
      if (me.cur === 5) return;
      if (!w || !it || me.cd > 0 || me.deploy > 0 || me.reload > 0) return;
      if (!me.inspectStyle) me.inspect = 0; me.flourishT = 0;   // a shot cuts an inspect and the first-draw flourish
      if (w.cat === 'knife') return knife(alt);
      if (it.ammo <= 0) { audio.play('empty'); me.cd = 0.2; if (it.reserve > 0) startReload(); return; }
      it.ammo--; me.cd = 60 / w.rpm; if (w.prime) me.cd += w.prime * 0.5;
      const eye = eyePos(me);
      const adsOn = me.ads > 0.6, n0 = me.spray;
      const adsSpread = () => { const [st0, mv, jp] = w.inacc || [0.005, 0.03, 0.1]; return st0 * 0.25 + (me.onGround ? 0 : jp) + Math.max(0, speedOf(me) / (w.speed * U) - 0.34) * mv * 0.5; };
      const RH = rhK(), rc = { up: 0, side: 0 },   // recoil moves your view (below), so bullets always go where the crosshair is
        sp = (adsOn ? adsSpread() : spreadOf(w, me, me.scoped > 0, me.spray)) * (me.flash > 1 ? 1.3 : 1);
      me.shotK = 1; me.shotRoll = Math.random() - 0.5; vmRec.kick(handlingOf(w), me.ads);
      if (w.cat !== 'knife' && w.cat !== 'zeus') { const fx2 = -Math.sin(me.yaw), fz2 = -Math.cos(me.yaw), cal = calOf(w.id), pumped = w.shellReload && !w.auto; const ej = () => ejectFP(w, cal); if (pumped || w.cat === 'sniper' && w.rpm < 60) setTimeout(ej, pumped ? 300 : 520); else ej(); }   // a pump gun throws its hull when it is racked, a bolt-action when the bolt comes back
      if (parts && w.cat !== 'knife' && w.cat !== 'zeus' && Math.random() < 0.5 * Math.min(1, fxD())) { const fx2 = -Math.sin(me.yaw) * Math.cos(me.pitch), fy2 = Math.sin(me.pitch), fz2 = -Math.cos(me.yaw) * Math.cos(me.pitch); parts.smoke(eye.x + fx2 * 1.0 + Math.cos(me.yaw) * 0.12 * S.hand, eye.y + fy2 * 1.0 - 0.08, eye.z + fz2 * 1.0 - Math.sin(me.yaw) * 0.12 * S.hand, { size: 0.12, life: 0.8, alpha: 0.3 }); }   // a wisp of muzzle smoke
      me.spray++; hurtShot(hurtFx); me.sprayT = 0.4 + 60 / w.rpm; me.lastGun = w.id; me.lastShotAt = performance.now(); me.lastScoped = me.scoped > 0;
      if (w.zoom && me.scoped && w.cat === 'sniper') me.unscopeAfterShot = true;
      const players = shotTargets();
      const hits = []; let end = null;
      for (let k = 0; k < (w.pellets || 1); k++) {
        const r1 = (Math.random() - 0.5) * 2, r2 = (Math.random() - 0.5) * 2, spr = sp + (w.spread || 0) * (w.pellets > 1 ? 1 : 0);
        const d = aimDir(me.yaw + hurtO.swayX + rc.side + r1 * (spr + hurtO.spread), me.pitch + hurtO.swayY + rc.up + r2 * (spr + hurtO.spread), SHOT_DIR);   // just hit: the hands are not steady (hurt.js; the view sways with it, so rounds still go where the crosshair is)
        const tr = traceShot(W, players, myId, eye, d, w);   // pooled result: keep copies of what outlives this pellet
        for (const h of tr.hits) hits.push({ id: h.id, group: h.group, dist: h.dist, pen: h.pen });
        if (!end && tr.end) end = { x: tr.end.x, y: tr.end.y, z: tr.end.z };
        // what the round does where it lands happens when it gets there (the tracer's speed: distance / muzzle velocity)
        const TH = tr.hits.map((h) => ({ ...h })), TW = tr.wallHits.map((h) => ({ ...h })), D = { x: d.x, y: d.y, z: d.z }, calF = calOf(w.id);
        const flyT = calF && w.cat !== 'zeus' ? ((TH[0] ? TH[0].dist : TW[0] ? Math.hypot(TW[0].x - eye.x, TW[0].y - eye.y, TW[0].z - eye.z) : 0) / calF.v) : 0;
        const landFx = () => { if (!W) return;
          for (const h of TH) { const p = st.players.get(h.id); if (p) { if (cfx) cfx.blood(p.x, p.y + (HIT_Y[h.group] || 1.2), p.z, D, h.group === 'head', h.group); else puff(p.x, p.y + (h.group === 'head' ? 1.7 : 1.2), p.z); const rg = rigs.get(h.id); if (rg) { hitReact(rg, D.x, D.z, h.group, calF ? Math.min(1.8, Math.max(0.7, Math.sqrt(calF.g * calF.v / 2880))) : 1, w.pellets > 1); hitHuman(rg, h.id, D.x, D.z, h.group);   // the round's push: he rocks, and his legs step to catch him
            if ((S.gore ?? 2) > 0 && (!(w.pellets > 1) || k < 3)) bodyWound(rg, h.group, D, w.id, h.dist); } } }
          if (cfx && TW.length > 1) for (let wi = 0; wi < TW.length - 1; wi++) {   // wallbang: the exit hole on the far side, debris blown out of it
            const wh = TW[wi], o2 = { x: wh.x - D.x * 0.02, y: wh.y - D.y * 0.02, z: wh.z - D.z * 0.02 }, th = W.thickness(o2, D, 0, 1.2);
            if (th < 1.2) { const ex = { x: wh.x + D.x * th, y: wh.y + D.y * th, z: wh.z + D.z * th, side: true }; cfx.impact(ex, { x: -D.x, y: -D.y, z: -D.z }, W.matName(wh.m), EXIT_HOLE); }   // (the hole, the pieces blown out along the round and the dust are all fx2's, by material)
          }
          if (TW[0]) { if (cfx) cfx.impact(TW[0], D, W.matName(TW[0].m)); else decal(TW[0], D); const hp = TW[0], mn = W.matName(hp.m), e = impactFx(mn); if (parts && !cfx) { parts.emit(hp.x - D.x * 0.05, hp.y - D.y * 0.05, hp.z - D.z * 0.05, e); if (e !== IMPACT.metal) parts.smoke(hp.x - D.x * 0.1, hp.y - D.y * 0.1, hp.z - D.z * 0.1, { n: 2, color: e.colors[0], size: e === IMPACT.sand ? 0.22 : 0.14, life: 1.1, rise: 0.15, alpha: 0.55 }); } if (e === IMPACT.metal && Math.random() < 0.35) audio.at('ricochet', hp.x, hp.y, hp.z, cam, 30);
            // a shallow hit on metal or concrete: the round skips off (mirrored about the face), a spray of sparks along its
            // new line, a whine and a short streak; the face's normal from which grid cell side the ray crossed
            const N = { x: 0, y: 0, z: 0 }; { const ax = ['x', 'y', 'z'].map((k) => Math.floor(hp[k] - D[k] * 0.03) !== Math.floor(hp[k] + D[k] * 0.03) ? Math.abs(D[k]) : 0), i = ax.indexOf(Math.max(...ax)); N['xyz'[i]] = D['xyz'[i]] > 0 ? -1 : 1; }
            const cosI = Math.abs(D.x * N.x + D.y * N.y + D.z * N.z);
            if (k === 0 && RICO.has(mn) && cosI < 0.3 && (N.x || N.y || N.z)) {   // (hard faces only, one per shot)
              const dn = D.x * N.x + D.y * N.y + D.z * N.z, R = { x: D.x - 2 * dn * N.x, y: D.y - 2 * dn * N.y + 0.05, z: D.z - 2 * dn * N.z };
              if (parts) parts.emit(hp.x + N.x * 0.03, hp.y + N.y * 0.03, hp.z + N.z * 0.03, { ...IMPACT.metal, n: 10, dir: R, spread: 0.25, speed: 6 });
              audio.at('ricochet', hp.x, hp.y, hp.z, cam, 34); audio.at('whizz', hp.x + R.x * 3, hp.y + R.y * 3, hp.z + R.z * 3, cam, 20);
              tracer([hp.x, hp.y, hp.z], [hp.x + R.x * 6, hp.y + R.y * 6, hp.z + R.z * 6], w.id);
            } }
          for (const h of TH) { const p = st.players.get(h.id); if (p && parts) parts.emit(p.x, p.y + (h.group === 'head' ? 1.7 : 1.2), p.z, { n: 6, colors: noBlood() ? ['#cfc8bc', '#a8a296'] : ['#8a0a0a', '#c01a1a'], speed: 1.5, up: 0.4, size: 0.04, life: 0.5 }); }
        };
        if (flyT > 0.008) setTimeout(landFx, flyT * 1000); else landFx();
      }
      { // the crosshair follows recoil, always: each shot climbs your actual view along the gun's pattern (pull down to
        // control it). Hip fire kicks a little harder than aimed in.
        const a = recoilAt(w, n0 + 1, REC_A), b = recoilAt(w, n0, REC_B), kv = adsOn ? 0.62 : 0.78, ks = adsOn ? 0.55 : 0.7;
        const FK = SC && SC.focus ? 0 : 1; me.pitch = Math.min(1.55, me.pitch + (a.up - b.up) * kv * RH * FK); me.yaw += (a.side - b.side) * ks * RH * FK; camKick = Math.min(camKick + w.kick * (adsOn ? 0.3 : 0.45), adsOn ? 0.05 : 0.08);
      }
      const sup = (myAtt(w.id) || {}).muzzle === 'suppressor';
      if (w.cat === 'zeus') for (const h of hits) h.group = 'chest';
      if (w.cat === 'zeus') { const zr = w.range || 4.5; for (let i = hits.length - 1; i >= 0; i--) if (hits[i].dist > zr) hits.splice(i, 1); }
      toHost('shot', { w: w.id, h: hits.map((h) => ({ id: h.id, group: h.group, pen: +h.pen.toFixed(2) })), o: [eye.x, eye.y, eye.z], e: end ? [end.x, end.y, end.z] : null, sup: sup ? 1 : 0 });
      if (end && w.cat !== 'zeus') tracer([eye.x + Math.cos(me.yaw) * 0.15 * S.hand, eye.y - 0.1, eye.z - Math.sin(me.yaw) * 0.15 * S.hand], [end.x, end.y, end.z], w.id);
      if (cfx && w.cat !== 'zeus') { const fx3 = -Math.sin(me.yaw), fz3 = -Math.cos(me.yaw); cfx.muzzle(eye.x + fx3 * 0.7, eye.y - 0.1, eye.z + fz3 * 0.7, sup ? 0.25 : 1); if (end) cfx.tracer(eye, end);
        if (me.spray >= 4 && !sup && fxD() > 0) { const sx = eye.x + fx3 * 0.6 + Math.cos(me.yaw) * 0.12 * S.hand, sy = eye.y - 0.1, sz = eye.z + fz3 * 0.6 - Math.sin(me.yaw) * 0.12 * S.hand; setTimeout(() => cfx && cfx.barrelSmoke(sx, sy, sz), 160); } }
      audio.play(sup ? supSound(w) : shotSound(w.id, it.skin, false), sup ? 0.45 : 0.8); padBuzz('fire', 1);
      if (parts && w.cat !== 'zeus') { const rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw), fx2 = -Math.sin(me.yaw), fz2 = -Math.cos(me.yaw); parts.emit(eye.x + rx * 0.18 * S.hand + fx2 * 0.35, eye.y - 0.12, eye.z + rz * 0.18 * S.hand + fz2 * 0.35, { n: 1, colors: [w.pellets > 1 ? '#c8321e' : '#d4a640'], speed: 2.2, up: 0.9, size: w.cat === 'sniper' ? 0.05 : 0.035, life: 1.2, dir: { x: rx * S.hand, y: 0.3, z: rz * S.hand } }); }
      if (vm && vm.userData.flash) { fireFlash(vm.userData.flash, w, sup); flashT = 0.04;   // a different flash every shot (models.js); the barrel heats (gunfx.js: smoke after a long burst)
        if (w.cat !== 'zeus') { fpWorld(vm.userData.flash.position); gunFx.shot(myId, _fpv.x, _fpv.y, _fpv.z, w.cat === 'pistol' ? 0.6 : w.cat === 'heavy' && !w.pellets ? 1.3 : 1, sup); } }
      if (it.ammo === 0 && it.reserve > 0) setTimeout(() => { if (me.inv[me.cur] === it && it.ammo === 0) startReload(); }, 250);
    }
    function knife(heavy) {
      me.cd = heavy ? 1.0 : 0.42; me.knifeSwing = heavy ? 0.36 : 0.25; me.knifeHeavy = !!heavy; me.knifeDir = heavy ? 0 : -(me.knifeDir || 1);   // slashes alternate sides; the heavy one is a straight stab
      if (slashFx) slashFx(heavy ? 0 : me.knifeDir);
      const eye = { x: me.x, y: me.y + eyeHeight(me), z: me.z };
      // the blade sweeps an arc in front of you (a stab is a narrow lunge): the closest body anywhere on that arc is hit
      const fan = heavy ? [-0.08, 0, 0.08] : [-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42], reach = heavy ? 2.0 : 2.3;
      let h = null, hd = Infinity, wallAny = false;
      for (const a of fan) {
        const yw = me.yaw + a * (heavy ? 1 : me.knifeDir), d = { x: -Math.sin(yw) * Math.cos(me.pitch), y: Math.sin(me.pitch), z: -Math.cos(yw) * Math.cos(me.pitch) };
        const tr = traceShot(W, shotTargets(), myId, eye, d, W_BY_ID.knife, reach), t = tr.hits[0];
        if (t) { const p = st.players.get(t.id), dd = p ? Math.hypot(p.x - me.x, p.z - me.z) + Math.abs(a) : 9; if (dd < hd) { hd = dd; h = t; } } else if (tr.wallHits.length) { if (!wallAny && cfx) cfx.gouge(tr.wallHits[0], d, heavy ? 0 : me.knifeDir); wallAny = true; }
      }
      if (h) { const p = st.players.get(h.id); if (p) { puff(p.x, p.y + 1.2, p.z); if (parts) parts.emit(p.x, p.y + 1.2, p.z, { n: 10, colors: noBlood() ? ['#cfc8bc', '#a8a296'] : ['#8a0d0d', '#5a0505'], speed: 2.2, up: 0.8, size: 0.035, life: 0.5 }); } }
      const wall = !h && wallAny;
      audio.play(SC && SC.melee ? (h ? 'wetslap' : 'doing') : shotSound('knife', (loadout[me.team] || {}).knife, !!h || wall), 0.7);
      toHost('shot', { w: 'knife', h: h ? [{ id: h.id, group: 'chest', pen: 1, heavy: !!heavy }] : [], o: [eye.x, eye.y, eye.z], e: null, wh: wall });
    }
    function throwNade(lob) {
      const type = me.nades[me.nadeSel]; if (!type || me.cd > 0 || me.deploy > 0) return;
      const eye = { x: me.x, y: me.y + eyeHeight(me), z: me.z }, pitch = me.pitch + 0.08;
      const d = { x: -Math.sin(me.yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(me.yaw) * Math.cos(pitch) };
      const sp = lob ? 8 : 17.5;
      const vel = { x: d.x * sp + me.vx, y: d.y * sp + (lob ? 3 : 1.5) + Math.max(0, me.vy) * 0.8, z: d.z * sp + me.vz };
      const pos = { x: eye.x + d.x * 0.3, y: eye.y - 0.05, z: eye.z + d.z * 0.3 };
      toHost('nade', { type, pos, vel }); me.cd = 0.8; audio.play('pin', 0.8);
      // the arm follows through before the hand comes back empty: each kind is thrown its own way
      me.throwK = 0.42; me.throwStyle = lob ? 'under' : ({ he: 'over', flash: 'flick', smoke: 'lob', molotov: 'hurl', incendiary: 'hurl', decoy: 'under' })[type] || 'over';
      me.nades.splice(me.nadeSel, 1); me.nadeSel = 0;
      setTimeout(() => { me.throwK = 0; if (me.cur !== 4 || !me.nades.length) { if (!me.nades.length && me.cur === 4) me.cur = me.last && me.inv[me.last] ? me.last : me.inv[1] ? 1 : me.inv[2] ? 2 : 3; } setViewModel(); }, 420);
    }
    function startReload() {
      const it = me.inv[me.cur], w = curWeapon(); if (!it || !w || w.cat === 'knife' || w.cat === 'zeus' || me.reload > 0 || it.ammo >= w.mag || it.reserve <= 0) return;
      me.reload = w.reload; me.scoped = 0; me.reloadEmpty = it.ammo === 0;
      if (cfx && !w.shellReload && w.cat !== 'knife') setTimeout(() => cfx && me.alive && cfx.dropMag(me.x - Math.sin(me.yaw) * 0.25, me.y + eyeHeight(me) - 0.55, me.z - Math.cos(me.yaw) * 0.25, me.yaw), 280);   // a tactical reload (rounds left) skips the rack
      if (w.shellReload) audio.play('shell', 0.6);
      else {
        const it0 = it, st = reloadStyle(w.id), at = (f, n, v = 0.6) => setTimeout(() => { if (me.inv[me.cur] === it0 && me.reload > 0) audio.play(n, v); }, w.reload * f * 1000);
        if (st.cover) { at(0.08, 'bolt', 0.4); at(0.22, 'magout'); at(0.55, 'magin'); at(0.72, 'bolt', 0.5); }   // belt-fed: cover up, box off, box on, belt, cover shut
        else if (st.cyl) { at(0.1, 'bolt', 0.35); at(0.3, 'shell', 0.5); at(0.6, 'magin', 0.5); at(0.8, 'bolt', 0.4); }   // a revolver: swing out, punch the empties, speed-loader, snap it shut
        else { const pis = w.cat === 'pistol'; audio.play(pis ? 'magout_p' : 'magout', 0.6); at(0.6, pis ? 'magin_p' : 'magin'); if (me.reloadEmpty && st.charge !== 'none') at(st.charge === 'bolt' ? 0.8 : 0.85, pis ? 'slide_p' : 'bolt'); }
      }
    }
    function switchTo(slot) {
      me.adsToggle = false;
      if (slot === 4) { if (!me.nades.length) return; if (me.cur === 4) me.nadeSel = (me.nadeSel + 1) % me.nades.length; else { me.last = me.cur; me.cur = 4; } me.reload = 0; setViewModel(); return; }
      if (slot === 3 && (me.cur === 3 || me.cur === 6) && me.inv[6]) slot = me.cur === 3 ? 6 : 3;  // 3 again: knife <-> taser
      if (!me.inv[slot] || slot === me.cur) return;
      me.last = me.cur; me.cur = slot; me.reload = 0; me.spray = 0; setViewModel();
    }
    function sendAmmo() { const a = {}; for (const s of [1, 2]) if (me.inv[s] && me.inv[s].wid) a[s] = [me.inv[s].wid, me.inv[s].ammo, me.inv[s].reserve]; toHost('ammo', a); }
    function nearestDrop() { let best = null, bd = 1.8; for (const d of st.drops) { const dist = Math.hypot(d.x - me.x, d.z - me.z); if (dist < bd) { bd = dist; best = d; } } return best; }

    // the host's simulation step: the local player's state into the Match, bots, rules, the render mirror, snapshots
    let lastSim = performance.now();
    let hostRosterVer = -1;
    function simHost(dt) {
        lastSim = performance.now();
        const mp = match.players.get(myId);
        if (mp) { mp.x = me.x; mp.y = me.y; mp.z = me.z; mp.yaw = me.yaw; mp.pitch = me.pitch; mp.crouch = me.crouch; mp.lean = me.lean; mp.prone = me.prone || 0; mp.reloading = me.reload > 0; mp.onGround = me.onGround; mp.vx = me.vx; mp.vz = me.vz;
          mp.cur = me.cur === 4 ? 4 : me.cur; mp.plant = me.cur === 5 && me.alive && (mouseBtn[0] || kd('KeyE') || E.input.touch.buttons.has('use') || E.input.touch.buttons.has('fire')); mp.defusing = me.alive && ((kd('KeyE') && me.ads < 0.5) || E.input.touch.buttons.has('use')) && ((st.bomb && st.bomb.s === 'planted') || mode === 'story') && me.team === 'CT';
          for (const s of [1, 2]) if (mp.inv[s] && me.inv[s] && mp.inv[s].wid === me.inv[s].wid) { mp.inv[s].ammo = me.inv[s].ammo; mp.inv[s].reserve = me.inv[s].reserve; } }
        if (bots) bots.tick(dt);
        match.tick(dt);
        // mirror for rendering
        st.phase = match.phase; st.timer = match.timer; st.round = match.round; st.score = match.score;
        if (match.bomb) { const b = match.bomb; st.bomb = { s: b.state, x: b.x, y: b.y, z: b.z, t: b.timer, d: b.dprog ? b.dprog / (b.kit ? BOMB.defuseKit : BOMB.defuse) : 0, site: b.site }; } else if (st.bomb && st.bomb.s !== 'exploded' && st.bomb.s !== 'defused') st.bomb = null;
        st.history = match.history;
        for (const p of match.players.values()) {
          if (p.id === myId) { me.hp = p.hp; me.alive = p.alive; me.money = p.money; me.armor = p.armor; me.helmet = p.helmet; me.planting = p.planting ? p.planting / BOMB.plant : 0; if (p.team !== me.team) { me.team = p.team; vmKey = ''; setViewModel(); } continue; }
          let q = st.players.get(p.id); if (!q) st.players.set(p.id, (q = { id: p.id }));
          Object.assign(q, { x: p.x, y: p.y, z: p.z, tx: p.x, ty: p.y, tz: p.z, yaw: p.yaw, pitch: p.pitch, crouch: p.crouch, hp: p.hp, alive: p.alive, wid: (p.cur === 4 ? p.holdNade || p.nades[p.nadeSel || 0] : (p.inv[p.cur] || {}).wid) || 'knife', c4: !!p.inv[5], planting: p.planting ? p.planting / BOMB.plant : 0, team: p.team, money: p.money, scale: p.scale || 1, armor: p.armor, helmet: !!p.helmet, lean: p.lean || 0, prone: p.prone || 0, rl: !!p.reloading });   // lean, prone and reload were only filled in on joiners' screens: the host (and every solo game) never saw them
        }
        for (const id of [...st.players.keys()]) if (!match.players.has(id)) st.players.delete(id);
        if (st.roster.size !== match.players.size || (match.rosterVer || 0) !== hostRosterVer || [...match.players.values()].some((p) => (st.roster.get(p.id) || {}).team !== p.team)) { hostRosterVer = match.rosterVer || 0; setRoster([...match.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, bot: p.bot, agent: p.agent, knife: p.knife, att: ((p.loadout || {})[p.team] || {}).att || null, skins: ((p.loadout || {})[p.team] || {}).skins || null, char: p.squad ? p.char : null, boss: p.boss ? p.bossKey || 'ballin' : null, look: p.lookAs || null, scale: p.scale || 1 }))); }
        netT += dt;
        if (session && netT >= 0.05) { netT = 0; session.send('snap', match.snap()); }
    }
    // hidden or minimised tabs pause animation frames; a worker's timer keeps the host's match running for everyone
    let hiddenTick = null;
    if (isHost && !solo && typeof Worker !== 'undefined') {
      try {
        const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16)'], { type: 'text/javascript' }));
        hiddenTick = new Worker(url); let last = performance.now();
        hiddenTick.onmessage = () => { const now = performance.now(); let dt = Math.min(0.25, (now - last) / 1000); last = now; if (now - lastSim < 120 || !match || ended) return;  // frames stalled (hidden / minimised tab)
          dt = Math.min(0.25, (now - lastSim) / 1000); while (dt > 0) { const step = Math.min(dt, 1 / 60); simHost(step); dt -= step; } };
      } catch (e) { hiddenTick = null; }
    }
    // a phone host that switches apps stops its page, worker and all: it tells the clients as it goes and when it is back (away.js), so they hold a clean pause
    const awayH = isHost && !solo && session ? hostAway((t, d) => { if (session && !ended) session.send(t, d); }) : null;
    // ---- loop ----
    let lookDX = 0, lookDY = 0, netT = 0, hudT = 0, radarT = 0, flashT = 0, camKick = 0, camShake = 0, viewY = 0, bob = 0, ammoT = 0, sbT = 0, timeAlive = 0;
    let radioOpen = null;
    const loopH = E.loop((dt) => {
      if (slowT > 0) { slowT -= dt; dt *= slowK; }   // the story's slow-motion beats
      if (!W) return;
      timeAlive += dt;
      // ---- host simulation (a background timer takes over while the host's tab is hidden) ----
      if (match) simHost(dt);
      if (SC) {
        SC.tick(dt, (x, z) => W.groundAt(x, z, 60), performance.now() / 1000);
        const aBtn = E.input.touch.buttons.has('jump') || (SC.waiting && E.input.touch.tapped.has('nade')); if (SC.cutscene && aBtn && !SC.aWas) SC.skip(); SC.aWas = aBtn;   // controller A skips a line, or is the "press one" a scene waits for (A is the grenade tap on the bumper-jumper layout)
        if (SC.cutscene && !uiOpen && !ended && E.input.touch.tapped.has('menu')) openPause();   // Start / the pause button work during a scene too (game input is off while one plays)
        if (mode === 'story') { const pz = uiOpen === 'pause'; if (pz !== !!SC.pzWas) { SC.pzWas = pz; toHost('storyPause', pz ? 1 : 0); } }
      }
      if (!match) {
        for (const p of st.players.values()) {   // between network updates everything glides: position, facing, aim and crouch
          const k = Math.min(1, dt * 14); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.z += (p.tz - p.z) * k;
          if (p.tyaw != null) { let dy = p.tyaw - p.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2; const ka = Math.min(1, dt * 18); p.yaw += dy * ka; p.pitch += (p.tpitch - p.pitch) * ka; p.crouch += (p.tcrouch - p.crouch) * Math.min(1, dt * 12); }
        }
        netT += dt; ammoT += dt;
        if (session && started && !ended) { const a = hostWatch.tick(performance.now() / 1000), on = a.state === 'paused' || a.state === 'waiting';   // the host went quiet (away.js): say so instead of a frozen match
          if (a.state === 'gone') { toast('The host switched apps and did not come back: match over'); quit(); return; }
          if (on) { const s2 = Math.ceil(a.left); if (s2 !== awayOn) { awayOn = s2; hud.banner(a.state === 'paused' ? 'Paused: the host switched apps' : 'Waiting for the host…', a.state === 'paused' ? `The match goes on when they are back (${s2} s)` : 'Their game has stopped sending', 0); } }
          else if (awayOn) { awayOn = 0; hud.banner(''); } }
        if (session && netT >= 1 / 30) { netT = 0; const fl = (me.cur === 5 && (mouseBtn[0] || kd('KeyE') || E.input.touch.buttons.has('use') || E.input.touch.buttons.has('fire')) ? 1 : 0) |   /* touch and pad clients could not plant: the flag only read the mouse and E */ (((kd('KeyE') && me.ads < 0.5) || E.input.touch.buttons.has('use')) && me.team === 'CT' ? 2 : 0) | (me.onGround ? 4 : 0) | (me.reload > 0 ? 8 : 0);
          session.toHost('pose', [+me.x.toFixed(2), +me.y.toFixed(2), +me.z.toFixed(2), +me.yaw.toFixed(3), +me.pitch.toFixed(3), +me.crouch.toFixed(2), fl, me.cur, +me.lean.toFixed(2), +(me.prone || 0).toFixed(2)]); }
        if (ammoT > 1) { ammoT = 0; sendAmmo(); }
      }

      if (rp) { pressed.clear(); E.input.touch.tapped.clear(); mdx = mdy = 0; return; }   // watching a replay: no playing
      // ---- local input ----
      const typing = !!hud.chatIn;
      const frozen = st.phase === 'freeze' || storyHold();
      let lk = { dx: mdx, dy: mdy }; mdx = mdy = 0;
      lk.dx += E.input.touch.look.dx; lk.dy += E.input.touch.look.dy; E.input.touch.look.dx = E.input.touch.look.dy = 0;
      { // a thumb on glass: ~0.15° per pixel (a mouse's counts-per-degree made phones turn 5x too slowly), a little faster on quick flicks
        const L = E.input.touch.look, px = L.px || 0, py = L.py || 0; L.px = L.py = 0;
        if (px || py) { const k = TOUCH_DEG / (S.sens * 0.022), acc = (v) => v * (1 + Math.min(0.7, Math.abs(v) / 50)); lk.dx += acc(px) * k; lk.dy += acc(py) * k * 0.85; }
      }
      const adsOptic = vm && vm.userData && curWeapon() && !curWeapon().zoom ? (vm.userData.optic && vm.userData.sight ? vm.userData.optic : vm.userData.iron ? 'iron' : null) : null;   // every gun aims down sights: its optic, or its iron sights
      const adsZoom = 1 + ((ATTACH[adsOptic] || {}).zoom - 1 || 0) * me.ads;
      const zoomK = (me.scoped ? (curWeapon() && curWeapon().zoom ? curWeapon().zoom[me.scoped - 1] / S.fov : 1) : 1) / adsZoom;
      const sens = S.sens * 0.022 * Math.PI / 180 * zoomK;
      // phones: light aim assist (thumbs vs a mouse): the view slows over an enemy and, while you shoot or aim, eases onto them
      let assist = null;
      if ((touchPlayer || pad.active) && me.alive && !uiOpen && W) {   // aim assist: phones and controllers
        const eye = eyePos(me); let best = 0.13;
        for (const p of st.players.values()) {
          if (!p.alive || p.team === me.team || p.id === myId) continue;
          const ty = p.y + (p.prone > 0.6 ? 0.3 : 1.25 - (p.crouch || 0) * 0.35), dx = p.x - eye.x, dz = p.z - eye.z, dist = Math.hypot(dx, dz); if (dist > 40) continue;
          const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(ty - eye.y, dist);
          let dy = yaw - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const off = Math.hypot(dy, pitch - me.pitch);
          if (off < best && W.los(eye, { x: p.x, y: ty, z: p.z })) { best = off; assist = { dy, dp: pitch - me.pitch }; }
        }
      }
      const slow = assist ? 0.55 : 1;
      if (!uiOpen && me.alive && !storyHold()) { me.yaw -= lk.dx * sens * slow; me.pitch = Math.max(-1.55, Math.min(1.55, me.pitch - lk.dy * sens * slow)); }
      if (assist && (E.input.touch.buttons.has('fire') || me.ads > 0.5)) { const k = Math.min(1, dt * 2.2); me.yaw += assist.dy * k; me.pitch += assist.dp * k * 0.6; }
      lookDX = Math.max(-40, Math.min(40, lk.dx * sens * 60)); lookDY = Math.max(-40, Math.min(40, lk.dy * sens * 60));
      if (radioOpen) { for (let k = 1; k <= 6; k++) if (kp('Digit' + k)) { hud.radioPick(k - 1); radioOpen = null; } if (kp('Digit0') || kp('Escape')) { hud.radio(null); hud.emoteWheel(null); radioOpen = null; } }
      if (!typing && !uiOpen && !radioOpen && !storyHold()) {
        if (me.alive) {
          for (let k = 1; k <= 5; k++) if (kp('Digit' + k)) switchTo(k);
          const leaning = me.ads > 0.5;   // aimed in with an optic (never snipers): Q / E lean left / right, toggled like R6
          if (leaning && kp('KeyQ')) me.leanWant = me.leanWant === -1 ? 0 : -1;
          else if (leaning && kp('KeyE')) me.leanWant = me.leanWant === 1 ? 0 : 1;
          else if (kp('KeyQ')) switchTo(me.last || 1);
          if (kp('WheelDown') || kp('WheelUp')) { const order = [1, 2, 3, 4, 5].filter((s) => s === 4 ? me.nades.length : me.inv[s]); const i = order.indexOf(me.cur); switchTo(order[(i + (kp('WheelDown') ? 1 : order.length - 1)) % order.length]); }
          if (kp('KeyR') || E.input.touch.tapped.has('reload')) startReload();
          if (kp('KeyZ') || E.input.touch.tapped.has('prone')) me.proneWant = !me.proneWant;   // Z: go prone / get up
          const tt = E.input.touch.tapped;
          if (tt.has('swap')) { const order = [1, 2, 3, 5].filter((k) => me.inv[k]); const i = order.indexOf(me.cur); switchTo(order[(i + 1) % order.length]); }   // the bomb is in the cycle: touch and pad players had no way to take it out
          if ((tt.has('use') || E.input.touch.buttons.has('use')) && me.inv[5] && me.cur !== 5 && !(st.bomb && st.bomb.s === 'planted') && W.siteAt(me.x, me.z)) switchTo(5);   // USE on a bomb site with the bomb in the pack: out it comes, keep holding to plant
          if (tt.has('nade')) switchTo(4);
          if (tt.has('menu')) openPause();
          if (tt.has('quick')) openQuick();
          if (leaning && tt.has('leanL')) me.leanWant = me.leanWant === -1 ? 0 : -1;
          if (leaning && tt.has('leanR')) me.leanWant = me.leanWant === 1 ? 0 : 1;
          if (tt.has('alt') && adsOptic) me.adsToggle = !me.adsToggle;
          if ((kp('KeyF') || E.input.touch.tapped.has('inspect')) && me.reload <= 0 && me.deploy <= 0) { const held = me.cur === 3 ? (loadout[me.team] || {}).knife : (me.inv[me.cur] || {}).skin; me.inspectStyle = inspectStyle(funnyKey(held)) || (isMythic(held) ? 'mythic' : null);
            me.inspectD = me.inspectStyle ? 2.2 : (INSPECT[(vm && vm.userData.cls) || 'rifle'] || 3); me.inspect = me.inspectD; me.flourishT = 0; if (me.inspectStyle === 'mythic') { flareGlow(1); me.inspectGlow = ((itemInfo(held) || {}).paint || {}).glow || '#ff2e4c'; } if (me.inspectStyle) audio.play(INSPECT_SOUND[me.inspectStyle] || 'boing', 0.7); }
          if (mode === 'story' && (kp('KeyG') || E.input.touch.tapped.has('ability') || E.input.touch.tapped.has('buy'))) toHost('ability', 1);
          else if (kp('KeyG')) { if (me.cur === 5 && me.inv[5]) { toHost('dropc4', 1); } else if (me.cur === 1 || me.cur === 2) { sendAmmo(); toHost('drop', me.cur); } }
          if (!leaning && (kp('KeyE') || E.input.touch.tapped.has('use')) && !(mode === 'story' && SC && SC.useAt(me.x, me.z))) { const d = nearestDrop(); if (d && !(st.bomb && st.bomb.s === 'planted' && me.team === 'CT' && Math.hypot(st.bomb.x - me.x, st.bomb.z - me.z) < 2)) { sendAmmo(); toHost('pickup', d.id); } }
          const w = curWeapon();
          if (kp('M2') || E.input.touch.tapped.has('alt')) {
            if (w && w.zoom) { me.scoped = (me.scoped + 1) % (w.zoom.length + 1); audio.play('tick'); }
            else if (w && w.cat === 'knife') fire(true);
            else if (me.cur === 4) fire(true);
            else if (w && w.burst && !adsOptic) { me.burst = !me.burst; toast(me.burst ? 'Burst fire' : 'Automatic / semi'); }
          }
          if (kp('KeyX') && w && w.burst) { me.burst = !me.burst; toast(me.burst ? 'Burst fire' : 'Automatic / semi'); }
          const firing = mouseBtn[0] || E.input.touch.buttons.has('fire');
          if (firing && !frozen) {
            if (me.cur === 4) { if (kp('M0') || E.input.touch.tapped.has('fire')) fire(false); }
            else if (w && (w.auto && !me.burst || kp('M0') || E.input.touch.tapped.has('fire'))) { if (me.burst && kp('M0')) me.burstLeft = 3; fire(false); }
          }
          if (me.burstLeft > 0 && me.cd <= 0) { me.burstLeft--; fire(false); }
        }
        if (mode !== 'story' && (kp('KeyB') || E.input.touch.tapped.has('buy'))) openBuy();
        if (kp('KeyY')) hud.chatInput(false, (t) => toHost('chat', { text: t, team: false }));
        if (kp('KeyU')) hud.chatInput(true, (t) => toHost('chat', { text: t, team: true }));
        if (kp('KeyN') && me.alive && W) {   // spray: the wall you're looking at, within 3.5 m
          const eye = { x: me.x, y: me.y + (me.crouch ? 1.2 : 1.6), z: me.z }, dr = { x: -Math.sin(me.yaw) * Math.cos(me.pitch), y: Math.sin(me.pitch), z: -Math.cos(me.yaw) * Math.cos(me.pitch) };
          const h = W.ray(eye, dr, 3.5);
          if (h && h.side) { const px = eye.x + dr.x * h.t, pz = eye.z + dr.z * h.t, py = eye.y + dr.y * h.t;
            const fx = px - h.x, fz = pz - h.z, n = Math.min(fx, 1 - fx) < Math.min(fz, 1 - fz) ? [fx < 0.5 ? -1 : 1, 0] : [0, fz < 0.5 ? -1 : 1];
            toHost('spray', { id: SPRAY_BY_ID[S.spray] ? S.spray : 'gg', x: px, y: Math.max(W.groundAt(px, pz, py) + 0.7, py), z: pz, nx: n[0], nz: n[1] }); }
          else toast('Get closer to a wall to spray');
        }
        if (kp('KeyT') && me.alive) { radioOpen = 'emote'; hud.emoteWheel(profile.wheel().map((id) => EMOTE_BY_ID[id]).filter(Boolean), (e) => toHost('emote', e.id)); }
        const vTap = session && performance.now() - vTapAt < 300; if (vTap) vTapAt = -1e9;   // online, V opens its menu on a tap (holding it talks)
        for (const k of S.crouchKey === 'c' ? ['v', 'x'] : ['v', 'x', 'c']) if ((k === 'v' && session ? vTap : kp('Key' + k.toUpperCase())) && !(k === 'x' && me.alive && (curWeapon() || {}).burst) && !kd('ControlLeft')) { radioOpen = k; hud.radio(k, me.team, (t) => toHost('chat', { text: '📻 ' + t, team: true })); }
      } else if (uiOpen === 'pause' && pad.active && kp('Escape')) {   // a controller's B leaves the pause menu (a mouse player clicks Resume to lock the pointer again)
        hud.pauseMenu(false); uiOpen = null; lock();
      } else if (uiOpen === 'quick') { if (kp('Escape') && quickEl) quickEl.close();
      } else if (uiOpen === 'buy') {
        if (kp('KeyB') || kp('Escape')) closeBuy();
        if (!canBuy()) closeBuy();
      }
      showSb = kd('Tab') || E.input.touch.buttons.has('score');
      if (kp('F9')) saveClip();   // F9: save the instant replay
      if (mob) { const sh = !uiOpen && !ended && !storyHold(); if (sh !== mobShown) { mobShown = sh; mob.show(sh); } mob.setAiming(me.ads > 0.5); }
      // movement (frozen in freeze time)
      { const wantAds = !!adsOptic && me.alive && !uiOpen && me.reload <= 0 && me.deploy <= 0 && !me.emote && (mouseBtn[2] || me.adsToggle); if (!wantAds && !mouseBtn[2] && (me.reload > 0 || !adsOptic || !me.alive)) me.adsToggle = false; me.ads += ((wantAds ? 1 : 0) - me.ads) * Math.min(1, dt * 12); if (!adsOptic) me.ads = 0;
        // lean: only while aimed in; never through a wall (the eye stops short of whatever is beside you)
        if (me.ads < 0.3 || !me.alive) me.leanWant = 0;
        let want = me.leanWant;
        if (want && W) { const sgn = Math.sign(want), o = { x: me.x, y: me.y + eyeHeight(me), z: me.z }, dr = { x: Math.cos(me.yaw) * sgn, y: 0, z: -Math.sin(me.yaw) * sgn }, hit = W.ray(o, dr, LEAN + 0.2, 0); if (hit) want = sgn * Math.max(0, Math.min(1, (hit.t - 0.2) / LEAN)); }
        me.lean += (want - me.lean) * Math.min(1, dt * 9); if (Math.abs(me.lean) < 0.002) me.lean = 0; }
      const w0 = curWeapon(), wspeed = (w0 ? (me.scoped && w0.scopedSpeed ? w0.scopedSpeed : w0.speed) : 245) * U * (1 - 0.2 * me.ads) * (mineStory().speed || 1);
      const mv = typing || uiOpen === 'pause' ? { x: 0, y: 0 } : (() => { let x = (kd('KeyD') ? 1 : 0) - (kd('KeyA') ? 1 : 0), y = (kd('KeyW') ? 1 : 0) - (kd('KeyS') ? 1 : 0); if (E.input.touch.active && (E.input.touch.move.x || E.input.touch.move.y)) { x = E.input.touch.move.x; y = E.input.touch.move.y; } return { x, y }; })();
      if (me.emote) { me.emote.t += dt; if (me.emote.t > me.emote.dur || !me.alive || mv.x || mv.y || mouseBtn[0] || kd('Space')) me.emote = null; }
      if (me.alive) {
        const inp = { f: frozen ? 0 : mv.y, s: frozen ? 0 : mv.x, jump: !frozen && !typing && (kd('Space') || E.input.touch.buttons.has('jump')), crouch: !typing && !me.proneWant && (S.crouchKey === 'c' ? kd('KeyC') : (kd('ControlLeft') || kd('ControlRight'))) || E.input.touch.buttons.has('crouch'), prone: !!me.proneWant, sprint: !typing && (kd('ShiftLeft') || kd('ShiftRight') || E.input.touch.buttons.has('sprint')) && me.ads < 0.3 };
        if (inp.jump && me.proneWant) { me.proneWant = false; inp.jump = false; }   // jump gets you up
        if (me.walkTo) { const dx = me.walkTo[0] - me.x, dz = me.walkTo[1] - me.z; if (Math.hypot(dx, dz) < 0.4 || !(SC && SC.cutscene)) me.walkTo = null; else { me.yaw = Math.atan2(-dx, -dz); inp.f = 1; inp.s = 0; inp.walk = true; } }   // a scene walking you somewhere
        const wasG = me.onGround;
        moveStep(W, me, inp, dt, wspeed);
        if (!wasG && me.onGround && me.wasAir > 0.25) { audio.play('land', 0.5); me.landK = Math.min(1.2, me.wasAir * 1.6); }
        me.wasAir = me.onGround ? 0 : (me.wasAir || 0) + dt;
        const spd = speedOf(me);
        if (me.onGround && spd > 3 && !inp.crouch && !me.prone) { me.stepT -= dt * spd / 3.3; if (me.stepT <= 0) { me.stepT = 1; audio.play('step', me.sprinting ? 0.75 : 0.5, 0, W.matName(W.mat[W.idx(Math.floor(me.x), Math.floor(me.z))])); } }
        bob += spd * dt * 1.9;
        if (W.lavaAt(me.x, me.z) && me.y < 0.2 && !match) { /* host applies lava damage */ }
      }
      me.cd -= dt; me.deploy = Math.max(0, me.deploy - dt); me.punch = Math.max(0, me.punch - dt * 0.35 - me.punch * dt * 4); camKick = Math.max(0, camKick - dt * (0.5 + camKick * 8));
      me.sprayT -= dt; if (me.sprayT <= 0 && me.spray > 0) { me.spray = Math.max(0, me.spray - dt * 18); }
      if (me.reload > 0) {
        me.reload -= dt; const it = me.inv[me.cur], w = curWeapon();
        if (me.reload <= 0 && it && w) {
          if (w.shellReload) { if (it.reserve > 0 && it.ammo < w.mag) { it.ammo++; it.reserve--; if (it.ammo < w.mag && it.reserve > 0) { me.reload = w.reload; audio.play('shell', 0.6); } } }
          else { const take = Math.min(w.mag - it.ammo, it.reserve); it.ammo += take; it.reserve -= take; }
        }
        if (w && w.shellReload && mouseBtn[0] && it && it.ammo > 0) me.reload = 0;
      }
      if (me.unscopeAfterShot && me.cd > 0) { me.scoped = 0; me.unscopeAfterShot = false; me.rescope = true; }
      if (me.rescope && me.cd <= 0) { me.rescope = false; }
      me.flash = Math.max(0, me.flash - dt);
      me.inspect = Math.max(0, me.inspect - dt); me.knifeSwing = Math.max(0, me.knifeSwing - dt); me.throwK = Math.max(0, (me.throwK || 0) - dt); slashT = Math.max(0, slashT - dt); slashMesh.material.opacity = slashT > 0 ? Math.sin(slashT / 0.16 * Math.PI) * 0.55 : 0; slashMesh.visible = slashT > 0;
      if (flashT > 0) { flashT -= dt; if (flashT <= 0 && vm && vm.userData.flash) vm.userData.flash.visible = false; }
      if (!me.alive && (pressed.has('M0') || E.input.touch.tapped.has('fire'))) specNext = true;
      pressed.clear(); E.input.touch.tapped.clear();   // a tap counts once, however many logic steps this frame runs

      // grenades in flight (visual)
      for (const [id, f] of flying) { nadeStep(W, f.n, dt); f.m.position.set(f.n.x, f.n.y + 0.06, f.n.z); if (!f.n.rest) { const sp = Math.hypot(f.n.vx, f.n.vy, f.n.vz); f.m.rotation.x += dt * (f.n.roll ? sp / 0.06 * 0.5 : Math.min(14, 3 + sp * 0.7)); if (f.n.roll && sp > 0.2) f.m.rotation.y = Math.atan2(f.n.vx, f.n.vz); } f.n.age += dt; if (f.n.age > 8) { fx.remove(f.m); flying.delete(id); } }
      for (let i = puffs.length - 1; i >= 0; i--) { puffs[i].t -= dt; puffs[i].m.scale.setScalar(1 + (0.25 - puffs[i].t) * 6); if (puffs[i].t <= 0) { fx.remove(puffs[i].m); puffs.splice(i, 1); } }
      // bomb beeps
      if (st.bomb && st.bomb.s === 'planted' && st.bomb.t != null) { bombBeep -= dt; const rate = Math.max(0.12, Math.min(1, st.bomb.t / 30)); if (bombBeep <= 0) { bombBeep = rate; audio.at('beep', st.bomb.x, st.bomb.y, st.bomb.z, cam, 50); } }
    }, (alpha, dt) => {
      if (!W) return;
      gov(dt); autoCheck(dt);
      // frame cap (Battery Saver): the game still steps and reads input on every screen frame, only the drawing is
      // skipped, so the last picture stays up and the GPU rests
      if (memT > 0 && (memT -= dt) <= 0) memCheck();
      let draw = true; if (P.fpsCap > 0) { const r = capStep(capAcc, dt, P.fpsCap); capAcc = r.acc; draw = r.draw; }
      fpsM(dt, draw);
      const kcNow = performance.now() / 1000; if (!rp && (!kc || kcNow < kc.start)) kcRecord(kcNow);
      if (!rp && mode !== 'story') mRecord(kcNow);
      const kcFr = rp ? null : kcApply(kcNow);
      let rpFr = null;
      if (rp) {   // replay: advance, pose everyone, play the kill feed as it happened
        if (rp.play) { rp.t = Math.min(rp.t1, rp.t + dt * rp.speed); if (rp.t >= rp.t1) rp.play = false; }
        while (rp.ki < mKills.length && mKills[rp.ki].t <= rp.t) hud.feed(mKills[rp.ki++].d, myId);
        rpFr = poseAt(mRec, rp.t, rp.die);
        if ((rp.uiT -= dt) <= 0 && rp.ui) { rp.uiT = 0.2; rp.ui(rp.t - rp.t0, rp.t1 - rp.t0, rp.play, rp.follow); }
      }
      // ---- hit and kill, felt (hurt.js): one tick, then the sounds it says are due. Nothing plays over a cutscene's lines
      hurtO = hurtTick(hurtFx, HT(), dt, me.hp, me.alive, comfortOf(S)); audio.hurt(hurtO.muffle, hurtO.ring, hurtO.thin); if (storyMusic) storyMusic.duck(hurtO.duck);
      if (hurtFx.ev) { const e = hurtFx.ev, ok = !(SC && SC.cutscene); hurtFx.ev = 0;
        if (ok && e & HEV.BEAT && hurtO.beatV > 0.01) audio.play('heartbeat', hurtO.beatV); if (ok && e & HEV.IN && hurtO.breathV > 0.01) audio.play('breathin', hurtO.breathV); if (ok && e & HEV.OUT && hurtO.breathV > 0.01) audio.play('breathout', hurtO.breathV);
        if (ok && e & HEV.PAIN && painVoice(S) && hurtO.voiceV > 0.01) audio.play('pain', hurtO.voiceV); if (ok && e & HEV.SIGH && hurtO.sighV > 0.01) audio.play('sigh', hurtO.sighV); }
      // ---- camera: own eyes, or spectate a teammate ----
      const lo = leanOff(me); let viewYaw = me.yaw + hurtO.yaw + hurtO.swayX, viewPitch = me.pitch + me.punch * 0.35 + camKick + hurtO.pitch + hurtO.swayY, ex = me.x + lo.x, ey = me.y + eyeHeight(me) * (mineStory().scale || 1) - Math.abs(me.lean) * 0.05, ez = me.z + lo.z, viewRoll = -me.lean * 0.2 + hurtO.roll;
      let spectating = null;
      if (!me.alive && (st.phase !== 'warmup')) {
        const mates = [...st.players.values()].filter((p) => p.alive && p.team === me.team && !String(p.id).startsWith('actor_'));   // not the story's bystanders
        if (mates.length) { if (!specTarget || !mates.find((p) => p.id === specTarget)) specTarget = mates[0].id; if (specNext) { specNext = false; const i = mates.findIndex((p) => p.id === specTarget); specTarget = mates[(i + 1) % mates.length].id; } const p = st.players.get(specTarget); spectating = p;
          if (specId !== p.id) { specId = p.id; specYaw = p.yaw || 0; specPitch = p.pitch || 0; svmKey = ''; }
          let dy = (p.yaw || 0) - specYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const k = Math.min(1, dt * 14);
          specYaw += dy * k; specPitch += ((p.pitch || 0) - specPitch) * k; specKick = Math.max(0, specKick - dt * 0.35);
          const lo2 = leanOff({ yaw: specYaw, lean: p.lean || 0 }); ex = p.x + lo2.x; ey = p.y + eyeHeight({ crouch: p.crouch || 0, prone: p.prone || 0 }); ez = p.z + lo2.z;
          viewYaw = specYaw; viewPitch = specPitch + specKick; viewRoll = -(p.lean || 0) * 0.2; }
        else { viewPitch = -0.5; ey = me.y + 3.5; }
      }
      const kcP = kcFr ? st.players.get(kc.kid) : rpFr && rp.follow && rp.follow !== myId ? st.players.get(rp.follow) : null;
      if (rpFr && rp.follow === myId) { const f = rpFr.me; ex = f[0]; ey = f[1] + eyeHeight({ crouch: f[5] || 0, prone: f[9] || 0 }); ez = f[2]; viewYaw = f[3]; viewPitch = f[4]; viewRoll = 0; spectating = null; }
      else if (rpFr && !rp.follow) {   // free camera
        const c = rp.cam, sp2 = (kd('ShiftLeft') ? 22 : 8) * dt, fx2 = -Math.sin(c.yaw), fz2 = -Math.cos(c.yaw);
        const f2 = (kd('KeyW') ? 1 : 0) - (kd('KeyS') ? 1 : 0), s2 = (kd('KeyD') ? 1 : 0) - (kd('KeyA') ? 1 : 0), u2 = (kd('KeyE') || kd('Space') ? 1 : 0) - (kd('KeyQ') ? 1 : 0);
        c.x += (fx2 * f2 * Math.cos(c.pitch) - fz2 * s2) * sp2; c.z += (fz2 * f2 * Math.cos(c.pitch) + fx2 * s2) * sp2; c.y += (Math.sin(c.pitch) * f2 + u2) * sp2;
        ex = c.x; ey = c.y; ez = c.z; viewYaw = c.yaw; viewPitch = c.pitch; viewRoll = 0; spectating = null; viewY = c.y;
      }
      if (kcP) {   // killcam: your killer's eyes, exactly where they were looking
        spectating = kcP; if (specId !== kcP.id) { specId = kcP.id; svmKey = ''; }
        specYaw = kcP.yaw || 0; specPitch = kcP.pitch || 0; specKick = Math.max(0, specKick - dt * 0.35);
        const lo3 = leanOff({ yaw: specYaw, lean: kcP.lean || 0 }); ex = kcP.x + lo3.x; ey = kcP.y + eyeHeight({ crouch: kcP.crouch || 0, prone: kcP.prone || 0 }); ez = kcP.z + lo3.z;
        viewYaw = specYaw; viewPitch = specPitch + specKick; viewRoll = -(kcP.lean || 0) * 0.2;
      }
      viewY += (ey - viewY) * Math.min(1, dt * 18); if (Math.abs(ey - viewY) > 1.5) viewY = ey;
      const shake = camShake > 0 ? (Math.random() - 0.5) * camShake * 0.05 * hShake() : 0; camShake = Math.max(0, camShake - dt * 2);   // hits and blasts shake the view as far as the Hit effects setting allows
      cam.position.set(ex, viewY + (spectating ? 0 : Math.sin(bob * 2) * 0.012 - hurtO.dip), ez); cam.rotation.set(viewPitch + shake, viewYaw + shake, viewRoll);
      if (!spectating) { specId = null; if (svm) svm.visible = false; }
      else {   // the spectated player's viewmodel
        specViewModel(spectating);
        const r = rigs.get(spectating.id), sp = r ? Math.hypot(r.vx || 0, r.vz || 0) : 0; specBob += sp * dt * 1.9;
        const b = svm.userData.base; svm.visible = !!spectating.alive;
        svm.position.set(b.x + Math.sin(specBob) * 0.008 * Math.min(1, sp / 4), b.y + Math.abs(Math.cos(specBob)) * 0.006 * Math.min(1, sp / 4) - (spectating.crouch || 0) * 0.01, b.z + specKick * 1.4);
        svm.rotation.set(specKick * 2, svm.userData.ry || 0, 0);
        specFlashT -= dt; if (svm.userData.flash) { svm.userData.flash.visible = specFlashT > 0; if (specFlashT > 0) svm.userData.flash.rotation.z = Math.random() * 6.3; }
      }
      const w = curWeapon();
      const zoomFov = me.scoped && w && w.zoom ? w.zoom[me.scoped - 1] : S.fov / (1 + (((ATTACH[vm && vm.userData && vm.userData.optic] || {}).zoom || 1) - 1) * me.ads);
      const vfov = 2 * Math.atan(Math.tan(zoomFov * Math.PI / 360) * 0.75) * 180 / Math.PI;  // horizontal 4:3 -> vertical
      if (Math.abs(cam.fov - vfov) > 0.01) { cam.fov = vfov; cam.updateProjectionMatrix(); }
      // ---- players ----
      const now = performance.now() / 1000;
      const ppl = peo(), ppm = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)); if (ppl) peopleRank(rigs.values(), cam.position.x, cam.position.z, ppl.full || 0);   // (chars.js: the nearest people.full bodies may take the near level; pixels a metre at one metre, for the level by size on screen)
      let newRigs = 0;   // at most 3 new character models a frame: a 20-man wave used to build all at once and hitch the frame a fight started on
      for (const p of st.players.values()) {
        if (!rigs.has(p.id) && p.id !== myId && ++newRigs > 3) continue;
        const r = rigFor(p.id); r.g.visible = (p.alive || r.dieT != null) && !(r.gibbed && !p.alive);   // the dead stay where they fell until they respawn (was: gone after 6 s)
        if (!p.alive) r.wasDead = true; else if (r.wasDead) { r.wasDead = false; if (cfx && cfx.clearWounds) cfx.clearWounds(r.g); }   // a new life starts without the last one's bullet wounds
        if (p.alive && (r.lost || r.gibbed || r.caps)) { if (r.lost && r.bones) for (const b of r.lost) if (r.bones[b]) r.bones[b].scale.setScalar(1); r.lost = null; r.gibbed = false; if (r.caps) { for (const c of r.caps) if (c.parent) c.parent.remove(c); r.caps = null; } }   // back in one piece on respawn
        if (!p.alive && r.dieT == null) r.dieT = 0.001;
        if (p.alive) { r.dieT = null; if (r.collapse) { r.collapse = 0; if (r.wound) { r.wound.fd = 0; r.wound.t = 9; } } } else r.dieT += dt;   // alive again before the collapse ended: it is called off
        if (r.gruntCd > 0) r.gruntCd -= dt; if (r.gruntT > 0 && (r.gruntT -= dt) <= 0 && p.alive) { r.gruntCd = 0.8; victimVoice('grunt', p.x, p.y + 1.4, p.z, 24); }
        const sp = Math.hypot(p.x - r.x, p.z - r.z) / Math.max(dt, 1e-3), kv = Math.min(1, dt * 10);
        r.vx = (r.vx || 0) + ((p.x - r.x) / Math.max(dt, 1e-3) - (r.vx || 0)) * kv; r.vz = (r.vz || 0) + ((p.z - r.z) / Math.max(dt, 1e-3) - (r.vz || 0)) * kv; r.vy = (r.vy || 0) + ((p.y - (r.y || p.y)) / Math.max(dt, 1e-3) - (r.vy || 0)) * kv;
        r.x = p.x; r.z = p.z; r.y = p.y;
        { const pr = p.prone || 0; r.g.position.set(p.x + Math.sin(p.yaw) * 0.85 * pr, p.y + pr * 0.14, p.z + Math.cos(p.yaw) * 0.85 * pr); }   // feet behind the hitbox centre when lying
        if (prints && p.alive && !r.dieT && p.id !== myId) prints.step(p.id, p.x, p.y, p.z, r.vx || 0, r.vz || 0, !(Math.abs(r.vy || 0) > 2.2));
        r.g.rotation.order = 'YXZ'; r.g.rotation.y = p.yaw; r.g.rotation.x = r.dieT ? 0 : -(p.prone || 0) * Math.PI / 2 * 0.94;   // facing where they look (this sat inside the comment above: every soldier faced north); prone: lie forward
        setTpGun(r, SC && SC.melee && (p.wid || 'knife') === 'knife' ? (p.team === 'T' ? 'fists' : 'knife:dildo') : p.wid || 'knife', rosterAtt(p.id, p.wid), ...rosterSkin(p.id, p.wid));   // the club: sabers versus slaps
        if (r.tag) { const dT = Math.hypot(p.x - cam.position.x, p.z - cam.position.z); r.tag.visible = p.alive && p.team === me.team && !(spectating && p.id === spectating.id) && !(SC && SC.cutscene) && dT > 3.5; if (r.tag.visible) { const k = Math.min(1.6, Math.max(0.55, dT / 12)); r.tag.scale.set(1.3 * k, 0.25 * k, 1); } }   // tags stay readable far off and out of your face up close   // no name tags in a cutscene's shots
        r.t += dt;
        if (p.alive && sp > 3.6 && !(spectating && p.id === spectating.id)) { r.stepT = (r.stepT || 0) - dt * sp / 3.3; if (r.stepT <= 0) { r.stepT = 1; audio.at('step', p.x, p.y, p.z, cam, 28, W.matName(W.mat[W.idx(Math.floor(p.x), Math.floor(p.z))])); } }
        if (r.emote) { r.emote.t += dt; if (r.emote.t > r.emote.dur || sp > 0.5 || !p.alive) r.emote = null; }
        if (r.soldier && p.rl && !r.wasRl) { r.reloadS = tpReloadOf(W_BY_ID[p.wid]); soldierEvent(r, 'reload'); if (cfx) setTimeout(() => cfx && cfx.dropMag(p.x, p.y + 1.0, p.z, p.yaw || 0), 300); } if (r.soldier && p.rl && r.wasRl && r.reloadS && r.reloadS.cls === 'shell' && !(r.reloadT > 0)) soldierEvent(r, 'reload');   // shell by shell: the hand feeds the port again for each one
        r.wasRl = !!p.rl;
        if (r.soldier) setGear(r, p.armor || 0, p.helmet);
        if (r.soldier) { const bb = st.bomb, dfz = bb && bb.s === 'planted' && bb.d > 0 && p.team === 'CT' && p.alive && Math.hypot(bb.x - p.x, bb.z - p.z) < 1.8 ? bb.d : 0, dCam = Math.hypot(p.x - cam.position.x, p.z - cam.position.z);
          r.plantK = p.planting || 0; r.defuseK = dfz;
          const po = { dt, vx: Math.abs(r.vx) < 12 ? r.vx : 0, vz: Math.abs(r.vz) < 12 ? r.vz : 0, vy: r.vy, yaw: p.yaw, crouch: p.crouch || 0, pitch: p.pitch || 0, dead: r.dieT && r.dieT >= (r.collapse || 0) ? 1 : 0, emote: r.emote, lean: p.lean || 0, prone: p.prone || 0, plant: p.planting || 0, defuse: dfz, near: dCam < 14, air: p.alive ? p.y > W.groundAt(p.x, p.z, p.y) + 0.15 : false };
          if (window.__rigPin && window.__rigPin[p.id]) Object.assign(po, window.__rigPin[p.id]);   // (test films: a move held on one soldier)
          if (SC) { const pn = SC.pin(p.id); if (pn) Object.assign(po, pn); }   // a pose a story scene asks for (story_client.js pin)
          if (r.wound) woundUndo(r, po.dead);   // a hit body's extra turns come off before it is posed again (hurt.js), unless it is being let go this frame
          poseSoldier(r, po); }
        if (r.model) soldierLOD(r, Math.hypot(p.x - cam.position.x, p.z - cam.position.z), P.charLod, P.charFar, ppm);   // far away: the light mesh, further the far one (by the size drawn: a scope's zoom counted)
        { const want = personPick(r, Math.hypot(p.x - cam.position.x, p.z - cam.position.z), ppm, r.pn ? ppl : null);   // the level for the size this body is drawn at (chars.js personPick; it also moves the body's cull sphere to its hips)
          if (r.pn && ppl && r.person && r.personLod !== want) { if (!personReady(r.pn, want)) needPerson(r.pn, want); else if (personLevel(r, want)) markCaster(r.g); } }   // (the other level's materials are the same ones: nothing to compile)
        if (r.lost && r.bones) for (const b of r.lost) if (r.bones[b]) r.bones[b].scale.setScalar(0.001);   // gore: what came off stays off
        if (!r.soldier) posePlayer(r, { speed: Math.min(sp, 7), t: r.t, crouch: ((SC && SC.pin(p.id)) || {}).crouch ?? (p.crouch || 0), pitch: p.pitch || 0, dead: r.dieT ? Math.min(1, r.dieT * 3) : 0, emote: r.emote });
        if (!r.soldier && r.torso && p.lean) r.torso.rotation.z -= p.lean * 0.35;
        if (SC) SC.after(p.id, r);   // the story's carried props go to this body's hand, and a scared recruit's hands shake (story_client.js after)
        if (r.blob) { r.blob.visible = r.g.visible; const gy = W.groundAt(p.x, p.z, p.y + 0.1); r.blob.position.set(p.x, gy + 0.02, p.z); const k = Math.max(0.2, 1 - (p.y - gy) * 0.8); r.blob.scale.setScalar(0.95 * k * (dsh ? 1 - 0.42 * W.sunAt(p.x, gy + 0.3, p.z) : 1)); }   // where the sun throws the player's real shadow, the round patch shrinks to the dark under the feet (it sat beside the real shadow as a second one)
        { const gf = r.tpGun.children[0]; if (gf && gf.userData.flash) { r.flashT = (r.flashT || 0) - dt; gf.userData.flash.visible = r.flashT > 0; if (r.flashT > 0) gf.userData.flash.rotation.z = Math.random() * 6.3; } }
        if (r.dieT && r.fall && r.soldier && W && !r.rd && r.dieT >= (r.collapse || 0)) {   // knocked away from the shot: turn to face the shooter (the fall is backwards) and slide a little
          const k = 1 - Math.exp(-r.dieT * 4), push = Math.min(0.5, (r.rag && r.rag.imp || 0) * 0.04) * ({ head: 0.3, knife: 0.2, heavy: 1 }[r.rag && r.rag.zone] || 0.6);   // the death clip (no ragdoll free): they drop where they stood; only a shotgun or a .338 up close moves them, a few cm per kg m/s of the round's momentum
          const nx = p.x + r.fall.x * push * k, nz = p.z + r.fall.z * push * k;
          if (W.H(Math.floor(nx), Math.floor(nz)) <= p.y + 0.35) { r.g.position.x = nx; r.g.position.z = nz; }
          r.g.rotation.y = Math.atan2(-r.fall.z, r.fall.x);   // the death clip falls to its right: point that away from the shooter
        }
        if (r.dieT && r.fall && !r.soldier) { const k = Math.min(1, r.dieT * 3); r.g.position.x += r.fall.x * 0.5 * k; r.g.position.z += r.fall.z * 0.5 * k; r.g.rotation.z = r.fall.side * 0.35 * k; r.g.rotation.y = Math.atan2(-r.fall.x, -r.fall.z) + Math.PI; }
        if (spectating && p.id === spectating.id) { r.g.visible = false; if (r.blob) r.blob.visible = false; }
        if (culler && r.g.visible && !culler.visibleAt(p.x, p.z)) { r.g.visible = false; if (r.blob) r.blob.visible = false; }   // behind solid walls: not drawn
      }
      // own body while emoting: camera swings out in front, you see yourself
      // story cutscenes: the director's camera, and your own body in the shot like everyone else's
      const scaleOf = (id, p) => { const info = st.roster.get(id) || {}; return (p && p.scale) || info.scale || (info.boss === 'ballin' || info.boss === true ? BOSS.model.scale : 1); };   // the same size the model is drawn at (a giant boss, a child)
      const cine = SC && SC.cutscene && W ? SC.shot(now, (id) => { if (id === myId) return me.alive ? { x: me.x, y: me.y, z: me.z, yaw: me.yaw, scale: scaleOf(id) } : null; const p = st.players.get(id); return p && p.alive ? { x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale: scaleOf(id, p) } : null; }) : null;
      const povShot = cine && cine.pov;
      const selfRig = me.emote || (cine && !povShot) || rigs.has(myId) ? rigFor(myId) : null;
      if (selfRig) {
        selfRig.g.visible = (!!me.emote || (!!cine && !povShot)) && me.alive; if (selfRig.blob) selfRig.blob.visible = selfRig.g.visible;
        if (cine && !povShot && !me.emote && me.alive) { selfRig.t += dt; selfRig.g.position.set(me.x, me.y, me.z); selfRig.g.rotation.y = me.yaw; setTpGun(selfRig, (curWeapon() || {}).id || 'knife', null); if (selfRig.soldier) setGear(selfRig, me.armor || 0, me.helmet); if (selfRig.soldier) poseSoldier(selfRig, { dt, vx: 0, vz: 0, vy: 0, yaw: me.yaw, crouch: 0, pitch: 0, rest: 1 }); else posePlayer(selfRig, { speed: 0, t: selfRig.t, crouch: 0, pitch: 0 }); }
        if (me.emote) {
          selfRig.t += dt; selfRig.g.position.set(me.x, me.y, me.z); selfRig.g.rotation.y = me.yaw;
          if (selfRig.soldier) setGear(selfRig, me.armor || 0, me.helmet); if (selfRig.soldier) poseSoldier(selfRig, { dt, yaw: me.yaw, emote: me.emote }); else posePlayer(selfRig, { t: selfRig.t, emote: me.emote });
          const k = Math.min(1, me.emote.t * 2.5, (me.emote.dur - me.emote.t) * 2.5), ang = me.yaw + 0.5;   // out in front, slightly to the side: you see your own face
          let dist = 3.2 * k;
          const o = { x: me.x, y: me.y + 1.5, z: me.z }, d = { x: -Math.sin(ang), y: 0.18, z: -Math.cos(ang) }, L = Math.hypot(d.x, d.y, d.z); d.x /= L; d.y /= L; d.z /= L;
          const hit = W.ray(o, d, dist); if (hit) dist = Math.max(0.3, hit.t - 0.3);
          cam.position.set(o.x + d.x * dist, o.y + d.y * dist, o.z + d.z * dist); cam.lookAt(me.x, me.y + 1.2, me.z);
        }
      }
      if (kcP || (rpFr && rp.follow !== myId)) {   // you, as they saw you
        const fr0 = kcFr || rpFr, sr = rigFor(myId), f = fr0.me; sr.t += dt * 0.6; sr.g.visible = kcFr ? true : !!f[6]; if (sr.blob) sr.blob.visible = false;
        sr.g.position.set(f[0], f[1], f[2]); sr.g.rotation.y = f[3]; setTpGun(sr, f[7] || 'knife', null);
        const dead = kcFr ? (kcFr.tp >= kc.tDeath ? 1 : 0) : 0;
        if (sr.soldier) { setGear(sr, me.armor || 0, me.helmet); poseSoldier(sr, { dt: dt * 0.6, vx: 0, vz: 0, vy: 0, yaw: f[3], crouch: f[5] || 0, pitch: f[4] || 0, dead, lean: f[8] || 0, prone: f[9] || 0 }); }
        else posePlayer(sr, { speed: 0, t: sr.t, crouch: f[5] || 0, pitch: f[4] || 0, dead });
      }
      if (povShot) {   // through your own eyes: a child in a hallway, a man on the ground
        const sc2 = mineStory().scale || 1, h = cine.down ? 0.28 : eyeHeight(me) * sc2, sh = cine.shake || 0;
        const pv = cine.at || me;   // (a scene may be seen through a squadmate's eyes: the one it belongs to)
        cam.position.set(pv.x + (Math.random() - 0.5) * sh, pv.y + h + (Math.random() - 0.5) * sh, pv.z + (Math.random() - 0.5) * sh); cam.up.set(cine.down ? 0.25 : 0, 1, 0); cam.lookAt(cine.look); cam.up.set(0, 1, 0);
        if (Math.abs(cam.fov - 62) > 0.01) { cam.fov = 62; cam.updateProjectionMatrix(); }
      } else if (cine) {   // keep the camera out of walls: pull it in towards whoever it's looking at
        const lk2 = cine.look; let dx = cine.pos.x - lk2.x, dy = cine.pos.y - lk2.y, dz = cine.pos.z - lk2.z, L = Math.hypot(dx, dy, dz) || 1;
        // close shots use a long lens: the camera backs off so the framing stays, and the background compresses and goes soft
        const tele = L < 3.4, fov2 = tele ? 31 : 44, back = tele ? Math.tan(25 * Math.PI / 180) / Math.tan(fov2 / 2 * Math.PI / 180) : Math.tan(25 * Math.PI / 180) / Math.tan(22 * Math.PI / 180);
        dx *= back; dy *= back; dz *= back; L *= back;
        const hit = W.ray({ x: lk2.x, y: lk2.y, z: lk2.z }, { x: dx / L, y: dy / L, z: dz / L }, L), k = hit ? Math.max(0.15, (hit.t - 0.25) / L) : 1;
        const hand = 0.012 * Math.min(L, 6);   // a slow handheld drift, never a wobble
        cam.position.set(lk2.x + dx * k + Math.sin(now * 0.53) * hand, lk2.y + dy * k + Math.sin(now * 0.71 + 1.3) * hand * 0.6, lk2.z + dz * k + Math.cos(now * 0.47) * hand); cam.up.set(0, 1, 0); cam.lookAt(lk2.x, lk2.y, lk2.z);
        if (Math.abs(cam.fov - fov2) > 0.01) { cam.fov = fov2; cam.updateProjectionMatrix(); }
        post.focus = L * k; post.aperture = tele ? 1.5 : 0.35;
      }
      // bomb
      const b = st.bomb; bombObj.visible = !!b && (b.s === 'planted' || b.s === 'dropped');
      if (bombObj.visible) { bombLcd(b.s === 'planted' ? b.t : null); bombObj.position.set(b.x, b.y + 0.02, b.z); bombObj.userData.led.visible = b.s !== 'planted' || (now * (1 + (40 - (b.t || 40)) / 8)) % 1 < 0.5; }
      // ---- view model ----
      vmUpgrade();
      if (vm) {
        vm.visible = me.alive && !rp && !(me.scoped && w && w.zoom) && !spectating && !me.emote && !cine && !(me.ads > 0.9 && ['acog', 'reddot', 'holo'].includes(vm.userData.optic));   // aimed through an optic: you look through the glass, not at the gun
        const base = vm.userData.base, sp = speedOf(me);
        const animReload = !!(vm.userData.leftArm && (vm.userData.magGroup || (w && w.shellReload)));
        const dep = 0, rel = me.reload > 0 && !animReload ? 0.12 : 0;   // (the draw is drawPose below)
        const ud0 = vm.userData; ud0.lhHold = null; ud0.holdSpin = 0;
        if (me.ads > 0.05 || me.reload > 0) { if (!me.inspectStyle) me.inspect = 0; me.flourishT = 0; }   // aiming or reloading cuts an inspect and the flourish
        const bobK = Math.min(1, sp / 4) * ((vm.userData.feel || {}).bob || 1);   // a heavier gun bounces more with each step
        vm.position.set(base.x + Math.sin(bob) * 0.008 * bobK, base.y + Math.abs(Math.cos(bob)) * 0.006 * bobK - dep - rel - me.crouch * 0.01, base.z + camKick * 1.4);
        { const k = 1 - Math.min(1, me.ads); vm.position.x += (S.vmX || 0) * k; vm.position.y += (S.vmY || 0) * k; vm.position.z += (S.vmZ || 0) * k; }   // the player's viewmodel offsets (not while aiming: sights stay centred)
        // the gun's own camera keeps a 16:9 screen's sideways framing on wider screens (phones in landscape are ~2.2:1):
        // the same vertical angle there showed the arms and gun small and thin next to the PC picture
        { const f0 = S.vmFov || 60, a = vmCam.aspect, vf = a > 1.78 ? 2 * Math.atan(Math.tan(f0 * Math.PI / 360) * 1.778 / a) * 180 / Math.PI : f0;
          if (Math.abs(vmCam.fov - vf) > 0.01) { vmCam.fov = vf; vmCam.updateProjectionMatrix(); } }
        // phones: the gun is drawn higher and further in from the right edge, so all of it shows above the bottom edge and left
        // of the fire / aim cluster (lefty: the cluster is on the left, so only higher). A shift of the gun camera's picture
        // (its lens moved off centre), eased out as you aim in so the sights stay on the crosshair. PC and pads unchanged.
        { const k = mob ? 1 - Math.min(1, me.ads) : 0, e = vmCam.projectionMatrix.elements, sx = mob && !S.tLefty ? -0.24 * k : 0, sy = 0.22 * k;
          if (e[8] !== -sx || e[9] !== -sy) { e[8] = -sx; e[9] = -sy; vmCam.projectionMatrixInverse.copy(vmCam.projectionMatrix).invert(); } }
        const breath = Math.sin(now * 1.7) * 0.0018 * (1 - 0.7 * me.ads) * (me.crouch > 0.5 ? 0.6 : 1); vm.position.y += breath; vm.position.x += Math.sin(now * 0.85) * 0.0012 * (1 - 0.7 * me.ads);   // breathing: the gun rises and settles
        const funny = me.inspect > 0 && me.inspectStyle;
        vm.rotation.set(breath * 3 + rel * 2 + camKick * 2, (vm.userData.ry || 0) + (funny ? Math.sin((2.2 - me.inspect) / 2.2 * Math.PI) * 1.2 : 0), funny ? Math.sin((2.2 - me.inspect) / 2.2 * Math.PI) * 0.5 : 0);
        if (me.throwK > 0) {   // a throw: wind up, then release; the grenade leaves the hand at the snap
          const tk = 1 - me.throwK / 0.42, wind = Math.sin(Math.min(1, tk / 0.35) * Math.PI / 2) * (1 - sm(0.35, 0.55, tk)), go = sm(0.35, 0.6, tk) * (1 - sm(0.75, 1, tk));
          const S = me.throwStyle;
          if (S === 'over') { vm.position.y += wind * 0.12 - go * 0.1; vm.position.z += wind * 0.12 - go * 0.25; vm.rotation.x += wind * 0.9 - go * 1.2; }
          else if (S === 'hurl') { vm.position.y += wind * 0.15 - go * 0.08; vm.position.x += wind * 0.06; vm.position.z += wind * 0.16 - go * 0.3; vm.rotation.x += wind * 1.1 - go * 1.4; vm.rotation.z += go * 0.6; }   // a bottle: a big overhand heave
          else if (S === 'flick') { vm.position.x += wind * 0.1 - go * 0.12; vm.position.z -= go * 0.2; vm.rotation.y += wind * 0.8 - go * 0.9; vm.rotation.z -= go * 0.5; }   // a quick sidearm pop around the corner
          else if (S === 'lob') { vm.position.y -= wind * 0.08 - go * 0.14; vm.position.z += wind * 0.06 - go * 0.22; vm.rotation.x -= wind * 0.5 - go * 0.9; }   // a smoke goes up in a high arc
          else { vm.position.y -= wind * 0.14 - go * 0.06; vm.position.z += wind * 0.05 - go * 0.2; vm.rotation.x -= wind * 0.7 - go * 0.6; }   // underhand
          vm.visible = vm.visible && tk < 0.55;
        }
        if (me.knifeSwing > 0) {   // the blade: a slash sweeps across from one side to the other, a stab lunges straight in
          const kd = me.knifeHeavy ? 0.36 : 0.25, kp = 1 - me.knifeSwing / kd, ka = Math.sin(kp * Math.PI), dir = me.knifeDir || 1;
          if (me.knifeHeavy) { vm.position.z -= ka * 0.15; vm.position.y += ka * 0.03; vm.rotation.x -= ka * 0.22; }
          else { const sw = kp * 2 - 1; vm.position.x += dir * sw * 0.17 * ka; vm.position.z -= ka * 0.09; vm.rotation.y += dir * sw * 0.9 * ka; vm.rotation.z += dir * 0.75 * ka; vm.rotation.x -= ka * 0.2; }
        }
        me.sprintK = (me.sprintK || 0) + ((me.sprinting ? 1 : 0) - (me.sprintK || 0)) * Math.min(1, dt * 10);
        { // the feel of holding a real gun: it lags behind your aim, breathes, tilts as you strafe, dips when you land,
          // and each shot kicks it back and up with a little roll before it settles
          const F = me.vmF || (me.vmF = { x: 0, y: 0, vx: 0, vy: 0, t: 0 }), aim = 1 - 0.75 * me.ads, HD = vm.userData.feel || handlingOf(null);
          for (const [a, k] of [['x', -lookDX], ['y', lookDY]]) { F['v' + a] += (k * 0.6 * HD.sway - 90 * HD.swayK * F[a] - 14 * F['v' + a]) * dt; F[a] += F['v' + a] * dt; F[a] = Math.max(-1.2, Math.min(1.2, F[a])); }
          F.t += dt; const br = Math.sin(F.t * 1.7), still = 1 - Math.min(1, sp / 2);
          const side = (me.vx * Math.cos(me.yaw) - me.vz * Math.sin(me.yaw)) / 6;
          me.landK = Math.max(0, (me.landK || 0) - dt * 3); me.shotK = Math.max(0, (me.shotK || 0) - dt * 14);
          vm.position.x += F.x * 0.012 * aim; vm.position.y += (F.y * 0.01 + br * 0.0016 * still) * aim - me.landK * 0.035 * Math.sin(Math.min(1, me.landK) * Math.PI);
          vmRec.step(dt); vmRec.apply(vm, 1, S.hand);   // each shot: thrown back, the muzzle up, a roll, then home on its springs (per gun: vmanim.js handlingOf)
          vm.rotation.y += F.x * 0.05 * aim; vm.rotation.x += (F.y * 0.035 + br * 0.004 * still) * aim;
          vm.rotation.z += (F.x * 0.06 - Math.max(-1, Math.min(1, side)) * 0.07) * aim;
        }
        movePose(vm, vm.userData.cls || 'rifle', { sprintK: me.sprintK, bob, vy: me.vy || 0, air: !me.onGround, crouch: me.crouch || 0, hand: S.hand, heft: (vm.userData.feel || {}).heft || 0 });   // sprint carry, jump, crouch (vmanim.js)
        if (vm.userData.sc == null) vm.userData.sc = vm.scale.x;
        vm.scale.setScalar(vm.userData.sc);
        if (me.inspect > 0 && me.inspectStyle) applyInspect(vm, me.inspectStyle, (2.2 - me.inspect) / 2.2);
        if (me.inspect > 0 && me.inspectStyle === 'mythic' && parts && Math.random() < dt * 22) {   // Mythic: sparks fly off the gun
          const f = 0.55 + Math.random() * 0.3, sx = (Math.random() - 0.3) * 0.3, cy = Math.cos(me.yaw), sy = Math.sin(me.yaw);
          parts.emit(cam.position.x - sy * f + cy * sx, cam.position.y - 0.18 + Math.random() * 0.1, cam.position.z - cy * f - sy * sx, { n: 3, colors: [me.inspectGlow, '#ffffff'], speed: 0.6, up: 0.5, size: 0.012, life: 0.5 });
        }
        const ud = vm.userData;
        if (animReload) reloadPose(vm, w, me.reload > 0 && w ? 1 - me.reload / w.reload : -1);
        if (ud.pump && w) {   // pump-action: after each shot the forend (and the hand on it) racks back and slams forward
          const t = me.lastGun === w.id ? (performance.now() - (me.lastShotAt || 0)) / 1000 : 9, k = t > 0.14 && t < 0.56 ? Math.sin(Math.PI * (t - 0.14) / 0.42) : 0;
          ud.pump.position.z = 0.075 * k; if (ud.leftArm && animReload && me.reload <= 0) ud.leftArm.position.z += 0.075 * k;
          if (k > 0 && ud.pumpAt !== me.lastShotAt) { ud.pumpAt = me.lastShotAt; audio.play('pump', 0.7); }
        }
        if (ud.slide && w) {   // a pistol's slide: slams back and forward on every shot (90 ms), and stays locked open on an empty magazine
          const it2 = me.inv[me.cur], t = me.lastGun === w.id ? (performance.now() - (me.lastShotAt || 0)) / 1000 : 9, back = t < 0.09 ? Math.sin(Math.PI * Math.min(1, t / 0.09)) : 0;
          const locked = it2 && it2.ammo === 0 && (t > 0.045 || t > 8) && !(me.reload > 0 && 1 - me.reload / w.reload > 0.72) ? 1 : 0;   // the slide release drops it home in the reload
          ud.slide.position.z = 0.032 * Math.max(back, locked);
        }
        if (ud.bolt && w) {   // a real rifle's bolt carrier: cycles back and home on every shot, held back on an empty magazine
          const it3 = me.inv[me.cur], t = me.lastGun === w.id ? (performance.now() - (me.lastShotAt || 0)) / 1000 : 9, cyc = Math.min(0.09, (w.rof || 0.1) * 0.8);
          const back = t < cyc ? Math.sin(Math.PI * Math.min(1, t / cyc)) : 0, held = it3 && it3.ammo === 0 && w.cat !== 'sniper' && t > cyc * 0.5 && !(me.reload > 0 && 1 - me.reload / w.reload > 0.83) ? 1 : 0;   // (released by the reload's bolt catch / charging handle)
          ud.bolt.position.z = (ud.boltTravel || 0.07) * Math.max(back, held);
          if (w.cat === 'sniper' && w.rpm < 60) {   // a bolt-action: after the shot the hand lifts the bolt handle, runs it back (the case flies), pushes it home and turns it down; the gun cants while it is worked
            const p = (t - 0.25) / 0.6, on = p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0, lift = p > 0 && p < 1 ? Math.min(1, Math.min(p, 1 - p) * 6) : 0;
            ud.bolt.position.z = (ud.boltTravel || 0.09) * on; ud.bolt.rotation.z = -1.0 * lift; vm.rotation.z += 0.14 * on * S.hand; vm.position.y -= 0.012 * on;
            if (on > 0.95 && ud.boltAt !== me.lastShotAt) { ud.boltAt = me.lastShotAt; audio.play('bolt', 0.8); }
          }
        }
        { // draw, the first draw's flourish, inspect (vmanim.js): after the reload and action parts above, which they move too
          const cls = ud.cls || 'rifle';
          if (me.deploy > 0 && me.deployD) { const hD = vmOld ? (me.holsterD || 0) : 0, k = 1 - me.deploy / me.deployD, kh = hD > 0 ? Math.min(1, (me.deployD - me.deploy) / hD) : 1;
            if (vmOld && kh < 1) { vm.visible = false; vmOld.visible = me.alive && !rp && !spectating && !cine; vmOld.position.copy(vmOld.userData.base); vmOld.rotation.set(0, vmOld.userData.ry || 0, 0); holsterPose(vmOld, vmOld.userData.cls || 'rifle', kh, (vmOld.userData.feel || {}).heft || 0); }
            else { if (vmOld) { vmScene.remove(vmOld); vmOld = null; } drawPose(vm, cls, hD > 0 ? Math.max(0, (k * me.deployD - hD) / Math.max(1e-3, me.deployD - hD)) : k, (ud.feel || {}).heft || 0); } }
          else if (vmOld) { vmScene.remove(vmOld); vmOld = null; }
          if (me.deploy <= 0 && me.flourishT > 0 && me.flourishD) { me.flourishT = Math.max(0, me.flourishT - dt); flourishPose(vm, cls, 1 - me.flourishT / me.flourishD, ud); }
          if (me.inspect > 0 && !me.inspectStyle && me.inspectD) inspectPose(vm, cls, 1 - me.inspect / me.inspectD, ud);
        }
        if (ud.flop) {   // floppy: each joint is a damped spring kicked by turning, walking, swinging and stroking
          const F = ud.flopS || (ud.flopS = { x: 0, y: 0, vx: 0, vy: 0 }), stroking = me.inspect > 0 && me.inspectStyle === 'stroke';
          const kick = { x: -lookDY * 0.9 + Math.cos(bob * 2) * 0.6 * Math.min(1, sp / 4) + (me.knifeSwing > 0 ? 9 : 0) + (stroking ? Math.sin(me.inspect * 22) * 7 : 0), y: lookDX * 0.9 };
          for (const a of ['x', 'y']) { F['v' + a] += (kick[a] - 55 * F[a] - 3.2 * F['v' + a]) * dt; F[a] += F['v' + a] * dt; F[a] = Math.max(-0.7, Math.min(0.7, F[a])); }
          ud.flop.forEach((j, i) => { j.rotation.x = F.x * (0.25 + i * 0.12) - 0.04 * i; j.rotation.y = F.y * (0.25 + i * 0.12); });
          if (ud.strokeHand) {
            ud.strokeHand.visible = stroking;
            if (stroking) { const k = Math.sin(me.inspect * 11); ud.strokeHand.position.z = -0.11 + k * 0.09; ud.strokeHand.rotation.z = k * 0.15; if ((ud.lastK || 0) * k < 0 && k > 0) audio.play('squelch', 0.6); ud.lastK = k; }
          }
        }
        if (me.ads > 0.001 && (vm.userData.sight || vm.userData.iron)) {   // aim down sights: bring the sight line onto the view line
          const sc = vm.userData.sc, sg = vm.userData.sight || vm.userData.iron, k = lateK(me.ads, (vm.userData.feel || {}).late || 0), pistolV = (W_BY_ID[(curWeapon() || {}).id] || {}).cat === 'pistol';
          const realS = !vm.userData.optic && vm.userData.sightSrc;   // a real model's own measured sights (models.js realSights)
          const relief = vm.userData.optic ? (EYE_RELIEF[vm.userData.optic] || 0.2) : realS ? (vm.userData.sightRelief || (pistolV ? 0.5 : EYE_RELIEF.iron)) : pistolV ? 0.5 : EYE_RELIEF.iron;
          const drop = realS ? 0 : pistolV ? 0.055 : 0.004;   // real sights sit on the crosshair; the built ones keep the eye a hair above the line so the hands stay under it
          // real iron sights: the gun is pitched so the rear notch and the front post line up level (a shotgun's receiver
          // stands higher than its bead), and the post is put on the crosshair
          const rr = realS && vm.userData.ironRear, pa = (rr ? Math.max(-0.12, Math.min(0.12, Math.atan2(rr.y - sg.y, Math.max(0.05, rr.z - sg.z)))) : 0) + (realS && pistolV ? 0.15 : 0), ca = Math.cos(pa), sa = Math.sin(pa);   // a pistol held a little muzzle-high, so the gloves sit under the sights
          const sy = sg.y * ca - sg.z * sa, sz = sg.y * sa + sg.z * ca;
          vm.position.lerp(new THREE.Vector3(-sg.x * sc, -sy * sc - drop, -relief - sz * sc + camKick * 0.6), k);
          vm.rotation.set(vm.rotation.x * (1 - k) + (camKick * 0.8 + pa) * k, vm.rotation.y * (1 - k), vm.rotation.z * (1 - k));
          vmRec.apply(vm, 0.5 * k, S.hand);   // aimed in the sights still jump with each shot (half as far: the eye stays on them)
          const arc = Math.sin(k * Math.PI);   // R6-style: the gun rolls in and dips slightly on its way up to the eye, then settles dead level
          vm.rotation.z += arc * 0.16 * S.hand; vm.position.y -= arc * 0.014; vm.position.x += arc * 0.01 * S.hand;
        }
        { const hk = 1 - 0.6 * me.ads; vm.rotation.x += hurtO.handY * hk; vm.rotation.y += hurtO.handX * hk; vm.rotation.z += hurtO.handR * hk; }   // after a fight or a hit the hands shake (hurt.js): the gun's picture only, the aim is not touched here; less in the sights, which must not lie about where the rounds go
        if (vm.userData.flash && vm.visible && gunFx.heatOf(myId) > 0.25) { fpWorld(vm.userData.flash.position); gunFx.muzzleAt(myId, _fpv.x, _fpv.y, _fpv.z); }   // a hot barrel smokes from where the muzzle is now
        if (vmArms) { const hold = vmOld && vmOld.visible ? vmOld : vm; vmArms.root.visible = hold.visible; if (hold.visible) { const on = me.alive && me.reload <= 0 && hold === vm && (me.ads > 0.3 || mouseBtn[0] || E.input.touch.buttons.has('fire') || performance.now() - (me.lastShotAt || 0) < 400) ? 1 : 0; fpTrig += (on - fpTrig) * Math.min(1, dt / 0.06); hold.userData.trigK = fpTrig; poseArms(vmArms, hold, hold === vm ? vmKind : vmOldKind); } }   // (the trigger finger: on the trigger while aiming down the sights or firing, along the frame otherwise)   // the hands onto the gun as it now sits (or the one being put away)
        else if (!armsLate && P.hqModels && armsReady()) { armsLate = true; vmKey = ''; setViewModel(); }   // the arms file arrived after the gun was made: once, again with them
      } else if (vmArms) vmArms.root.visible = false;
      if (svmArms) { svmArms.root.visible = !!(spectating && svm && svm.visible); if (svmArms.root.visible) { svm.updateMatrixWorld(true); poseArms(svmArms, svm, svmKind); } }
      if (parts) parts.tick(dt);
      stepCasings(dt); if (dfx) dfx.tick(dt); if (mfx && W) { const mv = movOf(); if (!(match && match.movables === mv)) mv.step(dt, false); mfx.tick(); }   // (the host's match has stepped its own)
      if (cfx) { cfx.tick(dt); if (me.alive) cfx.wade(me.x, me.y, me.z, speedOf(me)); } if (prints && me.alive) prints.step(myId, me.x, me.y, me.z, me.vx || 0, me.vz || 0, me.onGround !== false);
      if (W) {   // first-person arms catch the sun only when you stand in it (from the same baked shadows as the map)
        const sv = W.sunAt(cam.position.x, cam.position.y - 0.25, cam.position.z); vmSunK += (sv - vmSunK) * Math.min(1, dt * 8);
        W.probeAt(cam.position.x, cam.position.z, vmProbe); vmProbeK += ((vmProbe[0] + vmProbe[1] + vmProbe[2]) / 3 - vmProbeK) * Math.min(1, dt * 6);   // the light probes: arms darken deep indoors
        vmSun.intensity = (W.B.sunI || 2.4) * vmSunK; vmRim.intensity = (W.B.sunI || 2.4) * 0.55 * (0.35 + 0.65 * vmSunK); vmHemi.intensity = (W.B.ambI || 1.1) * 1.4 * vmProbeK; vmFill.intensity = (W.B.ambI || 1.1) * (0.35 + 0.3 * (1 - vmSunK)) + (W.B.sunI || 2.4) * 0.12 * vmSunK;
        const yw = cam.rotation.y, lx = sunDir[0], lz = sunDir[2], c = Math.cos(-yw), s2 = Math.sin(-yw); vmSun.position.set(lx * c + lz * s2, sunDir[1], -lx * s2 + lz * c);
      }
      if (W) W.sortChunks(cam);
      if (!fullAsked && W && (!lc || !lc.open) && ++fullWait > 90) { fullAsked = true; if (P.chars && P.hqModels && gfx.mobile) loadSoldierFull(); }   // a phone: the full soldiers (8-9 MB) start 1.5 s after the card has gone, behind everything the first frames need
      if (culler) culler.update(cam.position, (x, z) => W.groundAt(x, z, cam.position.y));
      if (W.models && (pmT -= dt) <= 0) { pmT = 0.25; W.models.userData.update(cam.position.x, cam.position.z); }   // real props: full detail near, light far
      if (dsh && W && draw) {   // the player shadow map: on High and below every soldier casts with his light mesh
        if (P.shadowLo) for (const r of rigs.values()) if (r.model && r.body && r.geoLo) { r.shG = r.body.geometry; r.body.geometry = r.geoSh || r.geoLo; }   // (the far level casts with itself: chars.js soldierLOD)
        dsh.update(renderer, scene, cam, LIGHT.sunDir.value);
        if (P.shadowLo) for (const r of rigs.values()) if (r.shG) { r.body.geometry = r.shG; r.shG = null; }
      }
      if (sky) { sky.position.set(cam.position.x, 0, cam.position.z); if (sky.userData.drift) sky.userData.drift.x += dt * 0.0015; }
      // ---- draw ----
      for (const sp of W.spinners || []) sp.rotation.y += dt * 0.5;   // mirror balls
      animateGlow(now, dt);   // Mythic finishes and outfits: pulsing, crawling veins
      if (precip) precip.update(cam, dt);   // rain / snow around the camera
      envFx.update(W, cam, dt, gfx.tier, scene, LIGHT);   // wind on the plants, dust in the light (weather.js)
      tickDecoys(dt);
      if (!draw) { /* capped: the picture already on screen stays */ }
      else if (postOn()) {
        const rt = postTarget(); renderer.setRenderTarget(rt);
        renderer.clear(); renderer.render(scene, cam);
        post.mat.uniforms.camNF.value.set(cam.near, cam.far, Math.tan(cam.fov * Math.PI / 360));
        post.mat.uniforms.exposure.value = 1.08 * (S.bright || 1);   // the player's brightness setting
        post.mat.uniforms.upV.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); post.mat.uniforms.ssrK.value = W && W.B && W.B.wet != null ? W.B.wet : 2.2;   // how wet this map is (rain, polish)
        renderer.setRenderTarget(post.vt); const cc = renderer.getClearColor(_cc), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.clear();
        if ((vm && vm.visible) || (svm && svm.visible) || (vmOld && vmOld.visible)) drawVm();
        renderer.setClearColor(cc, ca);
        if (post.bt) { post.bmat.uniforms.tex.value = rt.texture; post.bmat.uniforms.vmTex.value = post.vt.texture; renderer.setRenderTarget(post.bt); renderer.render(post.bscene, post.cam); }
        renderer.setRenderTarget(null); post.mat.uniforms.tex.value = rt.texture; post.mat.uniforms.vmTex.value = post.vt.texture; post.mat.uniforms.ads.value = vm && vm.visible ? me.ads : 0; post.cineK = (post.cineK || 0) + ((SC && SC.cutscene ? 1 : 0) - (post.cineK || 0)) * Math.min(1, dt * 2.5); post.mat.uniforms.cine.value = post.cineK; { const hk = spectating || (SC && SC.cutscene) ? 0 : 1; post.mat.uniforms.hurtV.value = hurtO.tunnel * hk; post.mat.uniforms.hurtS.value = hurtO.desat * hk; } post.mat.uniforms.focusZ.value = post.focus || 3; post.mat.uniforms.aperture.value = post.aperture || 1; post.mat.uniforms.time.value = (post.mat.uniforms.time.value + dt) % 100; renderer.render(post.scene, post.cam);
      } else { renderer.toneMappingExposure = 1.08 * (S.bright || 1); renderer.clear(); renderer.render(scene, cam); renderer.clearDepth(); if ((vm && vm.visible) || (svm && svm.visible) || (vmOld && vmOld.visible)) drawVm(); }
      { const tv = postOn() || spectating || (SC && SC.cutscene) ? 0 : hurtO.tunnel;   // no composite pass on this tier: the narrowed view is a dark edge laid over the picture
        if (Math.abs(tv - tunV) > 0.01 || (tv === 0 && tunV !== 0)) { tunV = tv; if (!tunEl) { tunEl = document.createElement('div'); tunEl.style.cssText = 'position:fixed;inset:0;z-index:17;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,transparent 38%,#000 125%)'; document.body.appendChild(tunEl); } tunEl.style.opacity = tv.toFixed(2); } }
      // ---- HUD (throttled) ----
      hudT += dt; radarT += dt; hud.dmgTick(me.yaw, dt);
      if (lc && lc.open && (E.input.touch.tapped.size || E.input.touch.buttons.size)) lc.padSkip();   // a pad button (or a touch button) waves the loading card away, as a key does   // the damage arcs turn with the view every frame (cheap: only lit arcs are touched)
      hud.flashAmt(me.flash > 1.5 ? 1 : me.flash / 1.5);
      hud.setScope(me.alive && me.scoped > 0 && w && w.zoom, (w && myAtt(w.id) && myAtt(w.id).reticle) || 'duplex');
      hud.setAds(me.alive && me.ads > 0.85 && vm && vm.userData && ['acog', 'reddot', 'holo'].includes(vm.userData.optic) ? vm.userData.optic : null);   // every optic: the sight picture fills the view
      const spreadPx = (w ? spreadOf(w, me, me.scoped > 0, me.spray) : 0) * 600;
      hud.xh(spreadPx, me.alive && !(me.scoped && w && w.zoom) && !uiOpen && me.ads < 0.3);
      if (hudT > 0.066) {
        hudT = 0;
        const hpShown = spectating ? spectating.hp : me.hp;
        hud.vitals(hpShown, spectating ? (spectating.armor || 0) : me.armor, me.helmet);
        hud.money(me.money, canBuy(), pad.active ? 'D-pad ↑' : mob ? 'BUY' : 'B');
        const it = me.inv[me.cur];
        const ammoTxt = spectating ? `${esc(itemName(spectating.wid || 'knife'))}` : me.cur === 4 ? `${esc(itemName(me.nades[me.nadeSel] || ''))}` : w && w.cat !== 'knife' && it ? `${it.ammo}<small> / ${it.reserve}</small>` : '';
        if (SC && SC.melee !== lastMelee) { lastMelee = SC.melee; setViewModel(); }   // the club's sabers swap in as soon as the level says so
        const slotHtml = [1, 2, 3, 6, 4, 5].map((s) => s === 4 ? (me.nades.length ? `<div class="slot ${me.cur === 4 ? 'on' : ''}"><b>4</b>${me.nades.map((n) => `<img src="${weaponIcon(n)}">`).join('')}</div>` : '') : me.inv[s] ? `<div class="slot ${me.cur === s ? 'on' : ''}"><b>${s === 6 ? 3 : s}</b><img src="${weaponIcon(s === 5 ? 'c4' : me.inv[s].wid)}">${esc(s === 5 ? 'C4 Bomb' : s === 6 ? 'Zap-27' : s === 3 && SC && SC.melee ? 'Dildo Saber' : s === 3 && mode !== 'story' && (loadout[me.team] || {}).knife ? (itemInfo((loadout[me.team] || {}).knife) || {}).wpn || 'Knife' : itemName(me.inv[s].wid))}</div>` : '').join('');
        const magW = !spectating && me.cur !== 4 && w && w.cat !== 'knife' && it && w.mag ? w.mag : 0;
        hud.ammo(ammoTxt, me.alive ? slotHtml : '', magW ? it.ammo / magW : null);
        hud.loc(W.zoneAt(me.x, me.z));
        const teams = { T: [], CT: [] };
        teams[me.team].push(me.alive);
        for (const p of st.players.values()) if (teams[p.team]) teams[p.team].push(p.alive);
        hud.timer(st.timer, st.bomb && st.bomb.s === 'planted', st.score, teams, me.team);
        // progress bars + hints
        const planting = me.planting || 0;
        if (planting > 0) hud.progress('Planting the bomb…', planting);
        else if (st.bomb && st.bomb.s === 'planted' && st.bomb.d > 0) hud.progress(me.team === 'CT' ? 'Defusing…' : 'The bomb is being defused!', st.bomb.d);
        else hud.progress(null);
        const useM = mode === 'story' && SC && me.alive && SC.useAt(me.x, me.z), useWord = pad.active ? 'RB' : mob ? 'USE' : 'E';
        if (useM && useM.prog > 0) hud.progress(useM.kind === 'revive' ? 'Freeing…' : useM.kind === 'bomb' ? 'Defusing…' : 'Working…', useM.prog);
        let hint = '';
        // the words name the button of whatever is in the player's hands: a pad's, the phone's on-screen ones, or the keys
        const pk = pad.active, useK = pk ? 'RB' : mob ? 'USE' : 'E';
        if (st.phase === 'freeze' && mode !== 'story') hint = `Buy time · ${Math.ceil(st.timer)}s · ${pk ? 'D-pad ↑' : mob ? 'tap BUY' : 'press B'}`;
        else if (me.alive && me.inv[5] && W.siteAt(me.x, me.z) && (!MODES[mode].bombSite || MODES[mode].bombSite === W.siteAt(me.x, me.z))) hint = me.cur === 5 ? (pk ? 'Hold RT or RB to plant' : 'Hold fire or E to plant') : pk ? 'Hold RB to take out the bomb and plant' : mob ? 'Hold USE to take out the bomb and plant' : 'Press 5 to take out the bomb';
        else if (me.alive && me.team === 'CT' && st.bomb && st.bomb.s === 'planted' && Math.hypot(st.bomb.x - me.x, st.bomb.z - me.z) < 1.8) hint = `Hold ${useK} to defuse${me.defuser ? ' (kit: 5s)' : ' (10s)'}`;
        else if (useM) hint = `Hold ${useWord}: ${useM.kind === 'revive' ? useM.label === 'Hold USE' ? 'revive' : 'free ' + useM.label : useM.kind === 'bomb' ? 'defuse' : /^\d+$/.test(useM.label) ? 'terminal #' + useM.label : useM.label === 'USE' ? 'use the terminal' : useM.label}`;
        else { const d = me.alive && nearestDrop(); if (d) hint = `${useK}: pick up ${itemName(d.wid)}`; else if (magW && it.ammo <= 0 && it.reserve > 0 && me.reload <= 0) hint = `${pk ? 'X' : mob ? 'Tap RELOAD' : 'R'}: reload`; }
        if (match && !started && session) hint = 'Lobby: start the match from the panel';
        hud.hint(hint);
        hud.spec(spectating ? `Spectating ${(st.roster.get(spectating.id) || {}).name || ''} · ${itemName(spectating.wid) || ''} · ${pad.active ? 'RT' : mob ? 'tap' : 'click'} for next` : !me.alive && st.phase !== 'warmup' ? 'You are dead' : '');
        if (rp) hud.spec('');
        else if (kcP) hud.spec(`▶ KILLCAM · ${kc.name} · ${itemName(kcP.wid) || ''} · ${pad.active ? 'RT' : mob ? 'tap' : 'click'} to skip`);
      }
      if (radarT > 0.1) {
        radarT = 0;
        const list = [{ x: me.x, z: me.z, team: me.team, alive: me.alive }];
        for (const p of st.players.values()) { if (p.team === me.team) list.push(p); else if (p.alive && W.los({ x: me.x, y: me.y + 1.6, z: me.z }, { x: p.x, y: p.y + 1.3, z: p.z }) && !smokeBetween({ x: me.x, z: me.z }, p)) list.push({ ...p, spotted: true }); }
        hud.drawRadar(spectating ? { x: spectating.x, z: spectating.z, yaw: spectating.yaw } : me, list, st.bomb ? { s: st.bomb.s, x: st.bomb.x, z: st.bomb.z } : null);
      }
      sbT += dt;
      if (showSb && sbT > 0.25) {
        sbT = 0;
        const rows = match ? match.scoreboard() : [...st.roster.values()].map((r) => { const p = st.players.get(r.id) || {}; return { id: r.id, name: r.name, team: r.team, bot: r.bot, k: r.k || 0, a: 0, d: 0, mvp: 0, score: 0, money: p.money || 0, alive: r.id === myId ? me.alive : p.alive }; });
        hud.scoreboard(true, { players: rows, me: myId, myTeam: me.team, score: st.score, round: st.round, history: st.history, title: `${MODES[mode].name} · ${MAPS[mapId].name}` });
      } else if (!showSb) hud.scoreboard(false);
      kcRestore();
    }, 60, { holdInput: true });   // pad, gyro and touch input waits for a logic step (it was dropped on 90/120 Hz screens)

    // ---- the end ----
    async function finish(d) {
      if (ended) return; ended = true;
      document.exitPointerLock && document.exitPointerLock();
      const won = d.winner === me.team, draw = !d.winner;
      const mine = (d.players || []).find((p) => p.id === myId) || { k: stats.k, d: stats.d, a: stats.a, mvp: stats.mvp, hs: stats.hs };
      const set = hud.endScreen({ title: draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT', score: d.score, me: mine, replay: mRec.length > 50 ? startReplay : null }, () => { stopReplay(); quit(); });
      audio.play(won ? 'win' : 'lose');
      const humans = match ? [...match.players.values()].filter((p) => !p.bot).length : st.roster.size ? [...st.roster.values()].filter((r) => !r.bot).length : 1;
      if (match && humans <= 1 && botLevel === 'auto' && !smoke) try {   // adaptive bots: a win or a good K/D makes the next match a bit harder
        const kd = (mine.k || 0) / Math.max(1, mine.d || 0), k0 = +(localStorage.getItem('kysgo_skill') || 0.4);
        const k1 = Math.max(0, Math.min(1, k0 + (won ? 0.07 : draw ? 0 : -0.07) + (kd > 1.3 ? 0.04 : kd < 0.7 ? -0.04 : 0)));
        localStorage.setItem('kysgo_skill', k1.toFixed(3)); toast(`Adaptive bots: ${Math.round(k1 * 100)}/100 next match`);
      } catch (e) { /* private mode */ }
      const err0 = profile.err; profile.err = '';   // a reward call that fails leaves its reason here (backend.js) and pays 0: the end screen must not call that the daily limit
      const res = await profile.matchDone({ ...stats, k: mine.k, d: mine.d, hs: mine.hs, mvp: mine.mvp, win: won ? 1 : 0, draw, rounds: st.round, botsOnly: humans <= 1 });
      const lost = profile.signedIn && res.coins === 0 && profile.err ? String(profile.err).slice(0, 60) : ''; if (!profile.err) profile.err = err0;
      const K = MODES[mode].kind || '';
      const ach = await profile.achievements({ knife: stats.knife | 0, ace: stats.ace | 0, clutch: stats.clutch | 0, kz: stats.kz | 0, armsWin: K === 'arms' && won ? 1 : 0, dmWin: K === 'dm' && won ? 1 : 0,
        retakeWins: K === 'retake' && won ? 1 : 0, ranked: ranked ? 1 : 0, zedWave: K === 'zombies' && match ? match.wave | 0 : 0 }).catch(() => []);
      if (!(humans <= 1)) profile.tourAdd({ win: won, draw, k: mine.k });   // weekly tournament: matches with other people count
      for (const a of ach) toast(`🏅 Achievement: ${a.name}${a.paid ? ' · +' + a.paid + ' coins' : ''}`);
      const ups = await saveGunXp();
      const lv = ups.filter((u) => u.to > u.from).map((u) => `${W_BY_ID[u.wid].name} → Lv ${u.to}${u.to >= 10 ? ' ★ PRESTIGE (suppressor)' : ''}${unlocksAt(u.wid, u.to).length ? ' (new: ' + unlocksAt(u.wid, u.to).join(', ') + ')' : ''}`);
      let rk = '';
      if (ranked && !smoke) {   // the Rank Rating result (worked out on the server for accounts)
        const enemy = won ? null : null, vsBots = match ? [...match.players.values()].some((q) => q.bot && q.team !== me.team) : true; void enemy;
        const r = await profile.rankedDone({ win: !!won, draw, k: mine.k, d: mine.d, vsBots });
        if (r && !r.error) { const R = RANKS[r.tier] || RANKS[0], pl = r.n <= PLACEMENTS;
          rk = ` · RANKED ${r.delta >= 0 ? '+' : ''}${r.delta} RR → ${pl ? `placement ${r.n}/${PLACEMENTS}` : R.name + ' (' + r.rr + ' RR)'}${r.up && !pl ? ' · RANK UP!' : ''}${r.pay ? ' · +' + r.pay + ' coins' : ''}`;
          if (r.up && !pl) toast('🏆 RANK UP: ' + R.name); }
        else if (r && r.error) rk = ' · ranked result not saved: ' + r.error;
      }
      set(`+${res.coins} coins · +${res.xp} XP${lost ? ` (not saved: ${lost})` : res.coins === 0 && profile.signedIn ? ' (daily coin limit reached)' : ''}${lv.length ? ' · ' + lv.join(' · ') : ''}${rk}`);
    }
    function quit(next) {
      if (lc) lc.close(); ended = true; saveGunXp(); audio.background(false);
      try { if (session) session.micOff(); talkTag.remove(); pingTag.remove(); for (const a of voiceEls.values()) a.srcObject = null; } catch (e) { /* already gone */ }
      try { loopH.stop(); } catch (e) { /* already stopped */ }
      if (hiddenTick) hiddenTick.terminate(); if (awayH) awayH.dispose(); if (awayOn) hud.banner('');
      try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* not locked */ }
      if (mob) mob.destroy(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKeyUp); removeEventListener('mousemove', onMove); removeEventListener('mouseup', onUp); removeEventListener('resize', resize);
      document.removeEventListener('pointerlockchange', onLock);
      if (session) session.leave(); if (lobby) lobby.close();
      if (lobbyPanel) { clearInterval(lobbyPanel.iv); lobbyPanel.remove(); lobbyPanel = null; }
      if (SC) { SC.dispose(); SC = null; } storyMusic = null; if (tunEl) { tunEl.remove(); tunEl = null; tunV = 0; } audio.hurt(0, 0, 0);
      for (const off of offs.splice(0)) { try { off(); } catch (e) { /* already gone */ } }   // page listeners, timers, the FPS box (the context-lost listener goes first, so freeing the context below is not read as a crash)
      replayOn(false); hud.replayBar(false); removeEventListener('devicemotion', onMotion); hud.destroy(); renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* no such extension */ }   // hand the GPU memory back now, not when the browser gets round to it
      renderer.domElement.remove(); if (!smoke && window.__cs && window.__cs.renderer === renderer) window.__cs = null;
      document.querySelectorAll('.bd-stick,.bd-btns,.bd-look').forEach((e) => e.remove());
      history.replaceState(null, '', location.pathname);
      if (next && (next.story || next.code)) runMatch(next); else if (!smoke) showMenu();
    }
    window.__cs = { audio, me, st, scene, cam, renderer, mouseBtn, gfx, get SC() { return SC; }, camp, get mapId() { return mapId; }, get culler() { return culler; }, get dsh() { return dsh; }, set dsh(v) { dsh = v; }, get W() { return W; }, get match() { return match; }, get cfx() { return cfx; }, get parts() { return parts; }, hud, vmScene, rigs, switchTo, fire: (alt) => fire(!!alt), post, vmCam, get ui() { return uiOpen; }, get locked() { return locked; }, get kc() { return kc; }, kcStart, saveClip, startReplay, get rp() { return rp; }, ragdollStats, get vmArms() { return vmArms; }, curW: () => curWeapon(), warmLoadout, get vmPre() { return vmPre; }, get vmOld() { return vmOld; }, get vmKey() { return vmKey; }, get vm() { return vm; } }; if (smoke) { me.alive = true; window.__csSmoke = window.__cs; }
  }
}
