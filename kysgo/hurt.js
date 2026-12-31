// Being shot and shooting someone: what it does to the one hit and to the one who fired. Weight and consequence, never
// blood: nothing in this file draws a wound. The first half is state and maths only (no page, no sound nodes), so
// tests/kysgo/hurt.test.mjs runs it in node: game.js feeds events in and reads h.out every frame, and nothing here
// allocates after makeHurt(). The second half poses a body that was hit (chars.js calls woundPose once, after its own posing).
// Two tables. The story may lean on the player; an online match has to stay fair, so everything there is shorter and
// smaller. The one part that changes where rounds go (aim loss) is, ONLINE, the same at every comfort level: there the Hit
// effects setting only decides whether you see it as the view swaying or get the same angle as spread, so turning effects
// off is never an advantage. In the story the setting softens the aim loss itself (half at Reduced, none at Off). The jolt, roll and dip move the picture only: rounds still leave along the real aim.
import * as THREE from '../sdk/three.module.min.js';

export const RING_CAP = 0.045;   // the ringing tone's gain before the volume setting, whatever asks: a tone that is there, never one that hurts
// angles in radians, lengths in metres, times in seconds, gains 0..1 before the volume setting
export const HURT = {
  story: { soft: true, jolt: 0.035, roll: 0.07, dip: 0.07,       // the most one hit turns (2.0 deg), rolls (4.0 deg) and drops the view
    aim: 0.016, aimT: 1.8,                           // unsteady hands: up to 0.92 deg of aim loss, gone 1.8 s after the worst hit
    heavy: 40, muffle: 0.6, ring: 0.045, earT: 2.6,   // a hit of 40+ or to the head dulls the hearing: gone within 2.6 s
    lowHp: 45, calmT: 14, heart: 0.35, breath: 0.22, voice: 0.5, wind: 0.6,   // under 45 health the heart and the breath are heard; 14 s without a hit and they have calmed
    tunnel: 0.75, desat: 0.7, pulse: 0.3,             // how far the view narrows and loses colour at the worst; the edge darkening one hit adds
    stressT: 7, hand: 0.012,                          // after a fight the hands on the gun shake for up to 7 s (the picture of the gun only)
    kill: { near: 8, duck: 0.65, duckT: 1.8, thin: 0.55, thinT: 1.4, breath: 0.3, quiet: 0.8, quietT: 3 }, collapse: 0.45 },
  online: { jolt: 0.01, roll: 0.03, dip: 0.03,       // 0.57 deg, 1.7 deg
    aim: 0.006, aimT: 1,                              // 0.34 deg, gone in 1 s
    heavy: 50, muffle: 0.3, ring: 0.02, earT: 1.3,
    lowHp: 30, calmT: 6, heart: 0.18, breath: 0.1, voice: 0.3, wind: 0,
    tunnel: 0.25, desat: 0.3, pulse: 0.12,
    stressT: 3, hand: 0.004,
    kill: { near: 5, duck: 0.3, duckT: 0.6, thin: 0.25, thinT: 0.5, breath: 0.12, quiet: 0, quietT: 0 }, collapse: 0 },
};
// the Hit effects setting: 0 Off, 1 Reduced, 2 Full. Reduced violence (Gore below 0) never gets more than Reduced and
// hears no voice in pain, its own or anyone's
const C_SHAKE = [0, 0.4, 1], C_VIEW = [0, 0.5, 1], C_EAR = [0, 0.5, 1], C_RING = [0, 0.4, 1], C_EYE = [0, 0.5, 1], C_VOICE = [0, 0.5, 1];
export const comfortOf = (S) => { const v = S && S.hitFx != null ? Math.max(0, Math.min(2, Math.round(+S.hitFx) || 0)) : 2; return ((S && S.gore) ?? 2) < 0 ? Math.min(1, v) : v; };
export const painVoice = (S) => ((S && S.gore) ?? 2) >= 0 && comfortOf(S) > 0;
export const shakeOf = (S) => C_SHAKE[comfortOf(S)];
export const voiceOf = (S) => C_VOICE[comfortOf(S)];
export const EV = { BEAT: 1, IN: 2, OUT: 4, PAIN: 8, SIGH: 16 };   // h.ev: sounds due this frame (the game plays them and clears it)

const JW = 20, JZ = 0.55, JG = JW / 0.5216;   // the jolt's spring: peak 0.06 s after the hit, settled in about 0.3 s; JG turns "this far at the peak" into the kick that gets there
const LOC = { head: 1.35, chest: 1, stomach: 0.9, legs: 0.6 };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (x, dt, T) => Math.max(0, x - dt * (0.35 + 1.3 * x) * 1.193 / T);   // from 1 to nothing in exactly T, quick first then a tail that ENDS (an exponential never quite does)
const rnd = (h) => { h.seed = (Math.imul(h.seed, 1664525) + 1013904223) >>> 0; return h.seed / 4294967296; };

export function makeHurt() {
  return { t: 0, seed: 12345, flip: 1, since: 99, painCd: 0, painK: 0, ev: 0,
    yaw: 0, pitch: 0, roll: 0, dip: 0, vyaw: 0, vpitch: 0, vroll: 0, vdip: 0,
    aim: 0, ear: 0, earA: 0, pulse: 0, tun: 0, des: 0, dis: 0, wind: 0, stress: 0, beatT: 0, brT: 0, brIn: false,
    duckK: 0, duckT: 0, thinK: 0, thinT: 0, sighT: 0,
    out: { yaw: 0, pitch: 0, roll: 0, dip: 0, swayX: 0, swayY: 0, spread: 0, muffle: 0, ring: 0, thin: 0, duck: 0, tunnel: 0, desat: 0,
      handX: 0, handY: 0, handR: 0, beatV: 0, breathV: 0, voiceV: 0, sighV: 0 } };
}
export function hurtReset(h) {   // a new life starts clear-headed
  h.since = 99; h.painCd = 0; h.ev = 0; h.yaw = h.pitch = h.roll = h.dip = h.vyaw = h.vpitch = h.vroll = h.vdip = 0;
  h.aim = h.ear = h.earA = h.pulse = h.tun = h.des = h.dis = h.wind = h.stress = h.beatT = h.brT = 0; h.duckK = h.duckT = h.thinK = h.thinT = h.sighT = 0;
}
// a round lands on the player. ang: where it came from against where he looks (0 ahead, + to his left), null when
// nothing fired it (a fall, fire)
export function hurtHit(h, T, dmg, group, ang = null) {
  if (!(dmg > 0)) return;
  const k = Math.min(1, Math.max(0.15, dmg / 60) * (LOC[group] || 1)), s = ang == null ? 0 : Math.sin(ang), c = ang == null ? 0 : Math.cos(ang); h.flip = -h.flip;
  h.vyaw -= s * T.jolt * k * JG;                                             // from the left: driven right
  h.vpitch += (group === 'stomach' ? -0.6 : c * 0.7) * T.jolt * k * JG;       // from the front: the head goes back; in the gut: he folds over it
  h.vroll += (-s * 0.85 + h.flip * 0.15) * T.roll * k * JG;
  h.vdip += (group === 'legs' ? 1 : 0.25) * T.dip * k * JG;                  // a leg gives under him
  h.aim = Math.min(1, h.aim + k * 0.8);
  if (dmg >= T.heavy || group === 'head') h.ear = Math.max(h.ear, Math.min(1, dmg / 90 + (group === 'head' ? 0.35 : 0)));
  h.pulse = Math.max(h.pulse, k); h.stress = Math.min(1, h.stress + 0.25 * k); h.since = 0;
  if (h.painCd <= 0 && dmg >= 8) { h.ev |= EV.PAIN; h.painCd = 0.5 + k * 0.3; h.painK = k; }   // one voice for a burst, not one a round
}
// a blast close by, k: 0 at the edge of its reach .. 1 on top of it (whether or not it took health: hurtHit says that)
export function hurtBlast(h, T, k) {
  k = clamp(+k || 0, 0, 1); if (k <= 0) return; h.flip = -h.flip;
  h.ear = Math.max(h.ear, k); h.aim = Math.min(1, h.aim + k * 0.6); h.pulse = Math.max(h.pulse, k * 0.6); h.stress = Math.min(1, h.stress + 0.3 * k);
  h.vroll += h.flip * T.roll * k * JG * 0.7; h.vpitch += T.jolt * k * JG * 0.5; h.vdip += T.dip * k * JG * 0.5;
}
export function hurtShot(h) { if (h.stress < 0.3) h.stress = Math.min(0.3, h.stress + 0.02); }   // firing alone unsettles the hands a little (a third of the way at most): it takes being hit, or killing, to go further
// the player killed someone, dist metres away. last: nobody is left to fight (the story's quiet after the last one falls)
export function hurtKill(h, T, dist, last = false) {
  const K = T.kill, near = dist < K.near; h.stress = Math.min(1, h.stress + (near ? 0.35 : 0.2));
  if (near) { h.duckK = Math.max(h.duckK, K.duck); h.duckT = Math.max(h.duckT, K.duckT); h.thinK = K.thin; h.thinT = K.thinT; h.sighT = 0.45; }
  else if (h.duckT <= 0) { h.duckK = K.duck * 0.4; h.duckT = K.duckT * 0.5; }
  if (last && K.quiet > 0) { h.duckK = Math.max(h.duckK, K.quiet); h.duckT = K.quietT; if (h.sighT <= 0) h.sighT = 0.7; }
}
// every frame. hp and alive are the player's; comfort from comfortOf(settings). Fills and returns h.out
export function hurtTick(h, T, dt, hp = 100, alive = true, comfort = 2) {
  const o = h.out, c = clamp(comfort | 0, 0, 2); dt = clamp(+dt || 0, 0, 0.1); h.t += dt; h.since += dt; h.painCd = Math.max(0, h.painCd - dt);
  for (let n = Math.max(1, Math.ceil(dt / 0.008)), s = dt / n; n > 0 && dt > 0; n--) {   // small steps: the spring stays stable at 10 frames a second
    h.vyaw += (-JW * JW * h.yaw - 2 * JZ * JW * h.vyaw) * s; h.yaw += h.vyaw * s; h.vpitch += (-JW * JW * h.pitch - 2 * JZ * JW * h.vpitch) * s; h.pitch += h.vpitch * s;
    h.vroll += (-JW * JW * h.roll - 2 * JZ * JW * h.vroll) * s; h.roll += h.vroll * s; h.vdip += (-JW * JW * h.dip - 2 * JZ * JW * h.vdip) * s; h.dip += h.vdip * s; }
  if (Math.abs(h.yaw) + Math.abs(h.pitch) + Math.abs(h.roll) + Math.abs(h.dip) < 2e-5 && Math.abs(h.vyaw) + Math.abs(h.vpitch) + Math.abs(h.vroll) + Math.abs(h.vdip) < 2e-4) h.yaw = h.pitch = h.roll = h.dip = h.vyaw = h.vpitch = h.vroll = h.vdip = 0;
  h.yaw = clamp(h.yaw, -T.jolt, T.jolt); h.pitch = clamp(h.pitch, -T.jolt, T.jolt); h.roll = clamp(h.roll, -T.roll, T.roll); h.dip = clamp(h.dip, -T.dip * 0.3, T.dip);   // a burst cannot stack past one hit's worst
  const sh = C_SHAKE[c]; o.yaw = h.yaw * sh; o.pitch = h.pitch * sh; o.roll = h.roll * sh; o.dip = h.dip * sh;
  // aim loss: seen as sway (two slow sines an axis, never a jitter) or, where the setting hides the sway, the same angle as spread
  // In the story (T.soft: you against the game's enemies) the Hit effects setting softens the aim loss itself: half at
  // Reduced, none at Off. Online it is the same angle for everyone whatever they set, so switching it off is never an edge.
  h.aim = ease(h.aim, alive ? dt : dt * 4, T.aimT); const a = T.aim * h.aim * (T.soft ? C_VIEW[c] : 1), vs = T.soft ? 1 : C_VIEW[c], t = h.t;
  o.swayX = a * vs * (Math.sin(t * 8.2 + 0.7) * 0.6 + Math.sin(t * 19.5 + 1.9) * 0.4); o.swayY = a * vs * (Math.sin(t * 10.7 + 2.1) * 0.6 + Math.sin(t * 16.3 + 4) * 0.4); o.spread = a * (1 - vs);
  // hearing: dull at once (0.1 s, no click), clear again within earT
  h.ear = ease(h.ear, alive ? dt : dt * 4, T.earT); h.earA = h.ear < h.earA ? h.ear : h.earA + (h.ear - h.earA) * Math.min(1, dt * 10);
  o.muffle = T.muffle * Math.sqrt(h.earA) * C_EAR[c]; o.ring = Math.min(RING_CAP, T.ring * h.earA) * C_RING[c];
  // distress: how low the health is, times how lately he was hit. Left alone he calms even while still hurt
  const low = alive ? clamp((T.lowHp - hp) / T.lowHp, 0, 1) : 0, rec = Math.max(0, 1 - h.since / T.calmT), d = low * rec;
  h.stress = ease(h.stress, dt, T.stressT);
  h.dis += clamp(d - h.dis, -dt * 2, dt * 2); const w = alive ? Math.max(d, T.wind * clamp((h.stress - 0.3) / 0.5, 0, 1)) : 0; h.wind += clamp(w - h.wind, alive ? -dt * 0.12 : -dt * 2, dt * 2);   // out of breath after a real fight (the story; not from shooting alone), and the breath is the last thing to settle
  o.beatV = T.heart * h.dis * C_VOICE[c]; o.breathV = T.breath * h.wind * C_VOICE[c]; o.voiceV = T.voice * (0.5 + 0.5 * h.painK) * C_VOICE[c]; o.sighV = T.kill.breath * C_VOICE[c];
  if (h.dis > 0.06) { h.beatT -= dt * (62 + 68 * h.dis) / 60; if (h.beatT <= 0) { h.beatT += 1; h.ev |= EV.BEAT; } } else h.beatT = 0;
  if (h.wind > 0.08) { h.brT -= dt * (14 + 30 * h.wind) / 30; if (h.brT <= 0) { h.brT += 0.8 + 0.4 * rnd(h); h.brIn = !h.brIn; h.ev |= h.brIn ? EV.IN : EV.OUT; } } else { h.brT = 0; h.brIn = false; }   // ragged: no two breaths the same length
  if (h.sighT > 0) { h.sighT -= dt; if (h.sighT <= 0) { h.sighT = 0; h.ev |= EV.SIGH; } }
  // sight: the edges close in and the colour drains as health goes; a hit darkens the edges a little more. Rate-limited
  // both ways (full in a third of a second at the fastest, back over seconds), so a burst holds it instead of flickering
  h.pulse = Math.max(0, h.pulse - dt * 2.2); const hold = 0.45 + 0.55 * rec, down = alive ? 0.6 : 3;
  h.tun += clamp((alive ? Math.min(0.9, T.tunnel * low * hold + T.pulse * h.pulse) : 0) - h.tun, -dt * down, dt * 3); h.des += clamp((alive ? T.desat * low * hold : 0) - h.des, -dt * down, dt * 3);
  o.tunnel = h.tun * C_EYE[c]; o.desat = h.des * C_EYE[c];
  // after a kill up close: the music drops and the world thins for a moment, then both come back over the last half second
  h.duckT = Math.max(0, h.duckT - dt); h.thinT = Math.max(0, h.thinT - dt); if (h.duckT <= 0) h.duckK = 0; if (h.thinT <= 0) h.thinK = 0;
  o.duck = h.duckK * Math.min(1, h.duckT / 0.5); o.thin = h.thinK * Math.min(1, h.thinT / 0.4) * C_EAR[c];
  // the hands on the gun: a fast small tremor from the fight just had and from the hit just taken (the gun's picture only)
  const ha = T.hand * (h.stress + 1.5 * h.aim) * sh;
  o.handX = ha * (Math.sin(t * 31) * 0.6 + Math.sin(t * 47 + 1.3) * 0.4); o.handY = ha * (Math.sin(t * 37 + 0.5) * 0.6 + Math.sin(t * 53 + 2.2) * 0.4); o.handR = ha * 0.8 * Math.sin(t * 29 + 3.1);
  return o;
}

// ---- the sounds, made from the sound engine's own pieces (game.js makeAudio hands them in as K): breath is noise through
// a moving band, a voice is the engine's buzz-and-formants "vox". Short one-shots, each a little different; no loops,
// nothing held, nobody screams
function air(K, dur, f0, f1, vol, pan, att = 0.3, delay = 0, q = 1.1) {
  const c = K.ctx(), s = K.noise(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + delay;
  f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * att); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(K.out(pan)); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.05);
}
export function hurtSounds(K) {
  const r = () => 0.9 + Math.random() * 0.22;
  return {
    breathin: (v) => air(K, 0.5, 900, 1900, v * 0.8, 0, 0.5), breathout: (v) => air(K, 0.65, 1500, 700, v, 0, 0.2),
    sigh: (v) => { air(K, 0.95, 1300, 480, v, 0, 0.25); air(K, 0.4, 800, 1500, v * 0.5, 0, 0.5, 1.15); },   // one long breath out, a short one back in
    // your own: the breath knocked out, a short closed-mouth sound under it
    pain: (v) => { const p = r(); K.vox(0, 0.17, 150 * p, 104 * p, [[520, 400], [1200, 950], [2500, 2350]], v * 0.75, 0); air(K, 0.22, 1600, 800, v * 0.45, 0, 0.1); },
    // someone else's, where they stand: a grunt for a hit he lives through; for one he does not, the air leaving him
    grunt: (v, pan, g) => { const p = r(); if (g > 0) v *= g; K.vox(0, 0.13, 168 * p, 118 * p, [[640, 480], [1100, 940], [2600, 2400]], v * 0.7, pan); air(K, 0.16, 1500, 900, v * 0.3, pan, 0.1); },
    groan: (v, pan, g) => { const p = r(); if (g > 0) v *= g; K.vox(0, 0.42, 132 * p, 82 * p, [[600, 380], [1000, 800], [2500, 2300]], v * 0.5, pan); air(K, 0.6, 1300, 500, v * 0.45, pan, 0.15); },
  };
}

// ---- the one who was hit, as everyone else sees him (third person). chars.js poseSoldier calls woundPose once, after
// its own posing, and lends its bone tools (ik2, turnWorld, rotateWorld). A round he lives through: the hand that is not
// on the trigger goes to where it landed and he curls over it for a second (chars.js has already rocked him and made
// his legs catch him). The round that kills him, in the story: his knees give and he folds for under half a second,
// feet where they stood, then the game lets the body go limp from that pose. Nothing here touches a head hit:
// that one is instant. Scratch objects below: no allocation per body per frame.
const _rt = new THREE.Vector3(), _fw = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3(), _tg = new THREE.Vector3(), _pole = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3(),
  _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _fl = new THREE.Vector3(), _fr = new THREE.Vector3(), _sc = new THREE.Vector3(), _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _ql = new THREE.Quaternion(), _qr = new THREE.Quaternion(),
  _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
export const WOUND_T = { head: 0.5, chest: 0.9, stomach: 1, legs: 1.1 };   // how long the hand stays (s); the reach takes 0.16 s, the letting go 0.3 s
export const FALL = { drop: 0.24, legDrop: 0.3, back: 0.07 };              // the collapse: how far the hips sink (m; a leg hit more) and go with the round
export function woundStart(r, group, dx, dz, k = 1) {
  if (!r || !r.soldier || r.dead) return;
  const w = r.wound || (r.wound = { t: 9, d: 0, zone: 'chest', x: 0, z: -1, k: 1, fall: 0, fd: 0, side: 1, dirty: false, bones: TOUCHED.map((n) => (r.bones && r.bones[n]) || null), q: TOUCHED.map(() => new THREE.Quaternion()) }), l = Math.hypot(dx, dz) || 1, z = WOUND_T[group] ? group : 'chest';
  w.t = w.t < w.d && w.zone === z ? Math.min(w.t, 0.16) : 0;   // a second round in the same place: the hand is already there and stays
  w.d = WOUND_T[z]; w.zone = z; w.x = dx / l; w.z = dz / l; w.k = clamp(k, 0.5, 1.5); w.side = -w.side; w.fd = 0; w.fall = 0;
}
// the round that kills: dur seconds of giving way before the body is let go. False when there is nothing to pose (a head hit, no body)
export function collapseStart(r, dur) { const w = r && r.wound; if (!w || !r.soldier || !(dur > 0) || w.zone === 'head') return false; w.fall = 0; w.fd = dur; return true; }
// Every bone woundPose turns is put back, before the game poses the body again, to what it was before the turn. A clip
// that holds a bone still (a crouched man not moving) is not written again by the mixer, so without this each frame's turn
// was added to the last one's: a crouched body hit in the stomach stayed folded, one going down rolled onto its side.
// dead: the body is being let go this frame: it keeps the pose it went down in, for the ragdoll to take
const TOUCHED = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Head', 'RightArm', 'RightForeArm', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
export function woundUndo(r, dead = false) {
  const w = r && r.wound; if (!w || !w.dirty) return; w.dirty = false; if (dead || r.rd) return;
  for (let i = 0; i < w.bones.length; i++) if (w.bones[i]) w.bones[i].quaternion.copy(w.q[i]);
}
function keepFoot(foot, q) { foot.parent.getWorldQuaternion(_q1).invert(); foot.quaternion.copy(_q1.multiply(q)); foot.updateMatrixWorld(true); }
export function woundPose(r, dt, ik2, turnWorld, rotateWorld) {
  const w = r.wound, B = r.bones; if (!w || !B || !B.Hips) return;
  if (r.dead || r.rd) { w.t = 9; w.fd = 0; w.dirty = false; return; }   // limp: the ragdoll (or the death clip) owns the bones now
  if (Math.abs(r.g.rotation.x) > 0.3 || (r.kneel || 0) > 0.5) { w.t += dt; if (w.fd > 0) w.fall = Math.min(w.fd, w.fall + dt); return; }   // lying prone, or both hands on the bomb: the clock runs, the pose is left alone
  w.t += dt; const falling = w.fd > 0; if (falling) w.fall = Math.min(w.fd, w.fall + dt);
  const u = falling ? w.fall / w.fd : 0, e = 1 - (1 - u) * (1 - u);   // quick at first, almost still at the end: he hangs there for an instant before he goes
  const hw = w.zone === 'head' ? 0 : sm(w.t / 0.16) * (falling ? 1 : sm((w.d - w.t) / 0.3)), z = w.zone;
  if (hw <= 0 && !falling) return;
  for (let i = 0; i < w.bones.length; i++) if (w.bones[i]) w.q[i].copy(w.bones[i].quaternion); w.dirty = true;   // as they are now: woundUndo puts them back
  r.g.getWorldQuaternion(_q0); _rt.set(1, 0, 0).applyQuaternion(_q0); _fw.set(0, 0, -1).applyQuaternion(_q0);
  const lat = clamp(-(w.x * _rt.x + w.z * _rt.z), -1, 1), side = z === 'legs' ? (lat > 0.15 ? 1 : lat < -0.15 ? -1 : w.side) : w.side;   // lat: which side of him the round came in on (+ his right)
  const hand = B.RightHand, tg = r.tpGun, carry = hand && tg && tg.visible && tg.children.length; if (carry) { tg.updateMatrixWorld(true); hand.updateWorldMatrix(true, false); _m0.copy(hand.matrixWorld).invert(); }
  if (falling && B.LeftUpLeg && B.LeftLeg && B.LeftFoot && B.RightUpLeg && B.RightLeg && B.RightFoot) {   // the knees give: the hips sink and go with the round, the feet stay where they stood
    B.LeftFoot.getWorldPosition(_fl); B.RightFoot.getWorldPosition(_fr); B.LeftFoot.getWorldQuaternion(_ql); B.RightFoot.getWorldQuaternion(_qr);
    B.Hips.getWorldPosition(_p); _p.y -= Math.min(z === 'legs' ? FALL.legDrop : FALL.drop, Math.max(0, _p.y - Math.min(_fl.y, _fr.y) - 0.3) * 0.6) * e;   // (already crouched: there is less way to go)
    _p.x += (w.x * FALL.back + _rt.x * side * 0.04) * e; _p.z += (w.z * FALL.back + _rt.z * side * 0.04) * e;
    B.Hips.parent.worldToLocal(_p); B.Hips.position.copy(_p); B.Hips.updateMatrixWorld(true); turnWorld(B.Hips, _fw, -side * 0.1 * e);   // the hip over the leg that went drops
    B.LeftLeg.getWorldPosition(_pole).addScaledVector(_fw, 0.6).addScaledVector(_rt, side < 0 ? 0.12 : -0.05); ik2(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, _fl, _pole); keepFoot(B.LeftFoot, _ql);
    B.RightLeg.getWorldPosition(_pole).addScaledVector(_fw, 0.6).addScaledVector(_rt, side > 0 ? -0.12 : 0.05); ik2(B.RightUpLeg, B.RightLeg, B.RightFoot, _fr, _pole); keepFoot(B.RightFoot, _qr);
  }
  // the trunk: curled over the wound while the hand is on it; folding when he is going down
  const k = falling ? e : hw * (z === 'legs' ? 0.75 : 0.4), sp1 = B.Spine1, sp2 = B.Spine2 || B.Spine1;
  if (z === 'stomach') { if (B.Spine) turnWorld(B.Spine, _rt, -0.5 * k); if (sp1) turnWorld(sp1, _rt, -0.3 * k); }
  else if (z === 'legs') { if (B.Spine) turnWorld(B.Spine, _rt, -0.45 * k); if (sp1) turnWorld(sp1, _rt, -0.25 * k); if (B.Spine) turnWorld(B.Spine, _fw, -side * 0.12 * k); }
  else { if (B.Spine) turnWorld(B.Spine, _rt, -0.22 * k); if (sp1) turnWorld(sp1, _rt, -0.25 * k); if (sp2 && sp2 !== sp1) turnWorld(sp2, _rt, -0.12 * k); if (sp1) turnWorld(sp1, _up, lat * 0.22 * k); }   // the shoulder on the side it came in goes back
  { const g = falling ? Math.max(e, hw * 0.3) : hw * 0.3; if (B.RightArm) turnWorld(B.RightArm, _rt, -0.5 * g); if (B.RightForeArm) turnWorld(B.RightForeArm, _rt, -0.3 * g); }   // the aim breaks: one hand cannot hold a gun on target (going down, the arm drops)
  if (hw > 0.001 && B.LeftArm && B.LeftForeArm && B.LeftHand) {   // the free hand goes to where the round landed
    if (z === 'legs') { const up = side > 0 ? B.RightUpLeg : B.LeftUpLeg, lo = side > 0 ? B.RightLeg : B.LeftLeg; if (up && lo) { up.getWorldPosition(_tg); lo.getWorldPosition(_a); _tg.lerp(_a, 0.4).addScaledVector(_fw, 0.085); } else B.Hips.getWorldPosition(_tg); _f.copy(_up).multiplyScalar(-0.9).addScaledVector(_rt, 0.35); }
    else if (z === 'stomach') { (B.Spine || B.Hips).getWorldPosition(_tg); _tg.addScaledVector(_fw, 0.115).addScaledVector(_rt, lat * 0.06); _tg.y += 0.03; _f.copy(_rt).addScaledVector(_up, 0.25); }
    else { sp2.getWorldPosition(_tg); _tg.addScaledVector(_fw, 0.125).addScaledVector(_rt, lat * 0.07); _tg.y -= 0.05; _f.copy(_rt).multiplyScalar(0.85).addScaledVector(_up, 0.5); }
    _f.normalize(); _n.copy(_fw).negate(); _tg.addScaledVector(_f, -0.085).addScaledVector(_fw, 0.02);   // the wrist: a palm's length short of the spot, just clear of the body
    _qa.copy(B.LeftArm.quaternion); _qb.copy(B.LeftForeArm.quaternion); _qc.copy(B.LeftHand.quaternion);
    B.LeftArm.getWorldPosition(_pole).addScaledVector(_rt, -0.45).addScaledVector(_up, -0.3).addScaledVector(_fw, -0.1); ik2(B.LeftArm, B.LeftForeArm, B.LeftHand, _tg, _pole);
    const m = B.LeftHandMiddle1, ix = B.LeftHandIndex1, pk = B.LeftHandPinky1;
    if (m && ix && pk && rotateWorld) {   // fingers along the body, palm onto it
      B.LeftHand.getWorldPosition(_a); m.getWorldPosition(_b).sub(_a).normalize(); rotateWorld(B.LeftHand, _b, _f);
      B.LeftHand.getWorldPosition(_a); m.getWorldPosition(_b).sub(_a).normalize(); ix.getWorldPosition(_c).sub(pk.getWorldPosition(_p)); _c.crossVectors(_b, _c).normalize();   // which way the left palm faces (chars.js PALM)
      _p.copy(_n).addScaledVector(_b, -_n.dot(_b)); if (_p.lengthSq() > 1e-6) rotateWorld(B.LeftHand, _c, _p.normalize());
    }
    if (hw < 0.999) { B.LeftArm.quaternion.copy(_qa.slerp(B.LeftArm.quaternion, hw)); B.LeftForeArm.quaternion.copy(_qb.slerp(B.LeftForeArm.quaternion, hw)); B.LeftHand.quaternion.copy(_qc.slerp(B.LeftHand.quaternion, hw)); B.LeftArm.updateMatrixWorld(true); }
  }
  if (B.Head) { turnWorld(B.Head, _rt, -(falling ? 0.45 * e : (z === 'chest' ? 0.15 : 0.28) * hw)); if (falling) turnWorld(B.Head, _fw, -side * 0.2 * e); }   // he looks down at it; going down, the head drops
  if (carry) {   // the gun goes where the hand that holds it went
    hand.updateWorldMatrix(true, false); _m1.copy(hand.matrixWorld).multiply(_m0).multiply(tg.matrixWorld); _m2.copy(r.g.matrixWorld).invert().multiply(_m1); _m2.decompose(tg.position, tg.quaternion, _sc); tg.updateMatrixWorld(true);
  }
}
