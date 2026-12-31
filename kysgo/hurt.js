// Being shot and shooting someone: what it does to the one hit and to the one who fired. Weight and consequence, never
// blood: nothing in this file draws a wound. The first half is state and maths only (no page, no sound nodes), so
// tests/kysgo/hurt.test.mjs runs it in node: game.js feeds events in and reads h.out every frame, and nothing here
// allocates after makeHurt(). The second half poses a body that was hit (chars.js calls woundPose once, after its own posing).
// Two tables. The story may lean on the player; an online match has to stay fair, so everything there is shorter and
// smaller. The one part that changes where rounds go (aim loss) is the SAME at every comfort level: the Hit effects
// setting only decides whether you see it as the view swaying or get the same angle as spread, so turning effects off
// is never an advantage. The jolt, roll and dip move the picture only: rounds still leave along the real aim.
import * as THREE from '../sdk/three.module.min.js';

export const RING_CAP = 0.045;   // the ringing tone's gain before the volume setting, whatever asks: a tone that is there, never one that hurts
// angles in radians, lengths in metres, times in seconds, gains 0..1 before the volume setting
export const HURT = {
  story: { jolt: 0.035, roll: 0.07, dip: 0.07,       // the most one hit turns (2.0 deg), rolls (4.0 deg) and drops the view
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
export function hurtShot(h) { h.stress = Math.min(1, h.stress + 0.025); }   // firing: a magazine in anger leaves the hands unsteady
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
  h.aim = ease(h.aim, alive ? dt : dt * 4, T.aimT); const a = T.aim * h.aim, vs = C_VIEW[c], t = h.t;
  o.swayX = a * vs * (Math.sin(t * 8.2 + 0.7) * 0.6 + Math.sin(t * 19.5 + 1.9) * 0.4); o.swayY = a * vs * (Math.sin(t * 10.7 + 2.1) * 0.6 + Math.sin(t * 16.3 + 4) * 0.4); o.spread = a * (1 - vs);
  // hearing: dull at once (0.1 s, no click), clear again within earT
  h.ear = ease(h.ear, alive ? dt : dt * 4, T.earT); h.earA = h.ear < h.earA ? h.ear : h.earA + (h.ear - h.earA) * Math.min(1, dt * 10);
  o.muffle = T.muffle * Math.sqrt(h.earA) * C_EAR[c]; o.ring = Math.min(RING_CAP, T.ring * h.earA) * C_RING[c];
  // distress: how low the health is, times how lately he was hit. Left alone he calms even while still hurt
  const low = alive ? clamp((T.lowHp - hp) / T.lowHp, 0, 1) : 0, rec = Math.max(0, 1 - h.since / T.calmT), d = low * rec;
  h.stress = ease(h.stress, dt, T.stressT);
  h.dis += clamp(d - h.dis, -dt * 2, dt * 2); const w = alive ? Math.max(d, T.wind * h.stress) : 0; h.wind += clamp(w - h.wind, -dt * 2, dt * 2);
  o.beatV = T.heart * h.dis * C_VOICE[c]; o.breathV = T.breath * h.wind * C_VOICE[c]; o.voiceV = T.voice * (0.5 + 0.5 * h.painK) * C_VOICE[c]; o.sighV = T.kill.breath * C_VOICE[c];
  if (h.dis > 0.06) { h.beatT -= dt * (62 + 68 * h.dis) / 60; if (h.beatT <= 0) { h.beatT += 1; h.ev |= EV.BEAT; } } else h.beatT = 0;
  if (h.wind > 0.08) { h.brT -= dt * (14 + 30 * h.wind) / 30; if (h.brT <= 0) { h.brT += 0.8 + 0.4 * rnd(h); h.brIn = !h.brIn; h.ev |= h.brIn ? EV.IN : EV.OUT; } } else { h.brT = 0; h.brIn = false; }   // ragged: no two breaths the same length
  if (h.sighT > 0) { h.sighT -= dt; if (h.sighT <= 0) { h.sighT = 0; h.ev |= EV.SIGH; } }
  // sight: the edges close in and the colour drains as health goes; a hit darkens the edges a little more. Rate-limited
  // both ways (full in a third of a second at the fastest, back over seconds), so a burst holds it instead of flickering
  h.pulse = Math.max(0, h.pulse - dt * 2.2); const hold = 0.45 + 0.55 * rec, down = alive ? 0.6 : 3;
  h.tun += clamp((alive ? Math.min(1, T.tunnel * low * hold + T.pulse * h.pulse) : 0) - h.tun, -dt * down, dt * 3); h.des += clamp((alive ? T.desat * low * hold : 0) - h.des, -dt * down, dt * 3);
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
    grunt: (v, pan) => { const p = r(); K.vox(0, 0.13, 168 * p, 118 * p, [[640, 480], [1100, 940], [2600, 2400]], v * 0.7, pan); air(K, 0.16, 1500, 900, v * 0.3, pan, 0.1); },
    groan: (v, pan) => { const p = r(); K.vox(0, 0.42, 132 * p, 82 * p, [[600, 380], [1000, 800], [2500, 2300]], v * 0.5, pan); air(K, 0.6, 1300, 500, v * 0.45, pan, 0.15); },
  };
}
