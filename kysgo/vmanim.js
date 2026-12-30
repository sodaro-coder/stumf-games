// First-person weapon handling, per class of weapon: draw (and the first draw's flourish), holster, inspect, sprint,
// jump / land and crouch. Each is a pure function of a 0..1 progress applied to the gun group (vm), its support-hand
// piece (userData.leftArm), its magazine, slide, bolt and pump, so the real rigged arms (fparms.js, by IK) and the
// built arms (Performance, left-handed, joke guns) both follow, and a film can pin any frame.
// Gun space: x right, y up, -z down the barrel. Nothing here changes gameplay timing: the draw lives inside the
// existing deploy time, inspects can be cut by anything, the flourish is cancelled by firing, aiming, reloading.
import { calOf } from './ballistics.js';
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = (a, b, x) => Math.sin(Math.PI * sm(a, b, x));
const env = (a, b, c, d, x) => sm(a, b, x) * (1 - sm(c, d, x));   // up over a..b, held, down over c..d

// what kind of handling a weapon gets
export function vmClass(w, ud) {
  if (!w) return 'ball';
  if (w.cat === 'knife') return 'knife';
  if (w.cat === 'pistol' || w.id === 'zeus') return 'pistol';
  if (w.cat === 'sniper' && w.rpm < 60) return 'bolt';
  if (ud && ud.pump) return 'pump';
  if (w.cat === 'shotgun') return 'pump';
  return 'rifle';
}

// ---- draw: the gun comes up from where it was carried. Rifles swing up from a low port across the body, rolled in;
// pistols come out of the holster at the right hip muzzle-down and punch up; the knife flips up into the hand; a bolt
// gun rises heavy; a shotgun comes up from the hip. k: 0 (out of sight) .. 1 (at the ready)
export function drawPose(vm, cls, k, heft = 0) {
  k = lateK(k, heft * 0.75);   // a heavy gun starts up slowly and arrives late, inside the same draw time
  if (heft > 0) { const st = Math.sin(Math.min(1, k) * Math.PI) * k * k; vm.position.y -= 0.022 * heft * st; vm.rotation.x -= 0.09 * heft * st; }   // and its muzzle sags as the arms catch the weight
  const u = 1 - sm(0, 1, k), o = Math.sin(Math.min(1, k) * Math.PI) * (1 - k);   // u: how far still to come; o: a small overshoot as it settles
  switch (cls) {
    case 'pistol': vm.position.y -= 0.24 * u; vm.position.x += 0.05 * u; vm.position.z += 0.06 * u; vm.rotation.x -= 1.1 * u * u - 0.06 * o; vm.rotation.z -= 0.35 * u; break;
    case 'knife': vm.position.y -= 0.22 * u; vm.position.x += 0.06 * u; vm.rotation.z += 1.6 * u; vm.rotation.x += 0.8 * u - 0.1 * o; vm.rotation.y -= 0.6 * u; break;
    case 'bolt': vm.position.y -= 0.3 * u; vm.position.x -= 0.04 * u; vm.rotation.x -= 0.5 * u; vm.rotation.z += 0.75 * u + 0.05 * o; break;
    case 'pump': vm.position.y -= 0.26 * u; vm.position.x += 0.03 * u; vm.rotation.x -= 0.45 * u; vm.rotation.z += 0.55 * u + 0.05 * o; vm.rotation.y -= 0.2 * u; break;
    case 'ball': vm.position.y -= 0.25 * u; vm.rotation.x -= 0.5 * u; break;
    default: vm.position.y -= 0.28 * u; vm.position.x -= 0.06 * u; vm.rotation.x -= 0.55 * u; vm.rotation.z += 0.7 * u + 0.06 * o; vm.rotation.y += 0.25 * u;
  }
}
// ---- holster: the old weapon goes away before the next comes up (the reverse path, faster). k: 0 (ready) .. 1 (gone)
export function holsterPose(vm, cls, k, heft = 0) { drawPose(vm, cls, 1 - sm(0, 1, k) * 0.999, heft * 0.5); }

// ---- the first draw of a weapon after you spawn or pick it up: the action is worked once, the way a soldier makes
// ready (rifles: the support hand pulls the charging handle; pistols: the slide racked over the top; the knife spun;
// a bolt gun's bolt run; a shotgun racked). k: 0..1 over FLOURISH[cls] seconds
export const FLOURISH = { rifle: 1.05, pistol: 0.85, knife: 0.9, bolt: 1.1, pump: 0.8 };
export function flourishPose(vm, cls, k, ud) {
  const arm = ud.leftArm, hand = ud.leftHand, a = bell(0.05, 0.95, k);
  if (cls === 'knife') { vm.rotation.z += Math.PI * 2 * sm(0.15, 0.7, k); vm.position.y += 0.03 * a; vm.rotation.x += 0.25 * a; ud.holdSpin = Math.PI * 2 * sm(0.15, 0.7, k); return; }
  vm.rotation.z += 0.32 * a; vm.rotation.y -= 0.12 * a; vm.position.y += 0.012 * a;
  if (!arm || !hand) return;
  let p = null; const pull = env(0.35, 0.5, 0.58, 0.72, k);
  if (cls === 'rifle' && ud.charge) { p = { x: ud.charge.x - hand.x, y: ud.charge.y - hand.y + 0.01, z: ud.charge.z - hand.z + 0.07 * pull }; ud.lhHold = 'over'; if (ud.bolt) ud.bolt.position.z = (ud.boltTravel || 0.07) * pull; }
  else if (cls === 'pistol') { p = { x: -0.005 - hand.x, y: (ud.grip ? ud.grip.y : 0) + 0.04 - hand.y, z: (ud.grip ? ud.grip.z : 0) + 0.005 - hand.z + 0.035 * pull }; ud.lhHold = 'over'; if (ud.slide) ud.slide.position.z = 0.032 * pull; }
  else if (cls === 'pump' && ud.pump) { ud.pump.position.z = 0.075 * bell(0.3, 0.75, k); arm.position.z += 0.075 * bell(0.3, 0.75, k); return; }
  else if (cls === 'bolt' && ud.bolt) { const lift = env(0.2, 0.32, 0.72, 0.84, k); ud.bolt.rotation.z = -1.0 * lift; ud.bolt.position.z = (ud.boltTravel || 0.09) * env(0.34, 0.48, 0.58, 0.7, k); vm.rotation.z += 0.12 * a; return; }
  if (!p) return;
  const reach = env(0.12, 0.32, 0.78, 0.95, k);
  arm.position.set(p.x * reach, p.y * reach, p.z * reach);
}

// ---- inspect: you look your weapon over. Rifles: rolled to show the right side, then the left, then the magazine is
// thumbed out a little and checked and slapped home. Pistols: turned to the side, then a press check (the slide eased
// back with the support hand over the top to see brass). The knife: turned, flipped in the hand, shown on both sides.
// A bolt gun: tipped up, the bolt lifted and drawn back an inch to see the chamber, closed. A shotgun: rolled, the
// pump eased back to check the chamber. k: 0..1 over INSPECT[cls] seconds
export const INSPECT = { rifle: 3.6, pistol: 3.0, knife: 2.8, bolt: 3.6, pump: 3.2, ball: 2.2 };
export function inspectPose(vm, cls, k, ud) {
  const arm = ud.leftArm, hand = ud.leftHand, inOut = env(0, 0.12, 0.88, 1, k);
  vm.position.z += 0.06 * inOut; vm.position.x -= 0.05 * inOut; vm.position.y += 0.02 * inOut;   // brought in closer to look at
  const side1 = env(0.04, 0.2, 0.3, 0.42, k), side2 = env(0.34, 0.46, 0.54, 0.66, k);
  if (cls === 'knife') {
    vm.rotation.y += 0.9 * side1 - 0.5 * side2; vm.rotation.z -= 0.7 * side1 + 0.9 * side2; vm.rotation.x += 0.3 * inOut;
    const flip = sm(0.42, 0.56, k) * Math.PI;   // a half turn about the blade: the other face shown
    vm.rotation.z += flip; ud.holdSpin = flip;
    vm.rotation.y -= 0.6 * env(0.6, 0.72, 0.8, 0.9, k);
    return;
  }
  if (cls === 'ball') { vm.rotation.y += 0.8 * side1; vm.rotation.x += 0.4 * side2; return; }
  // the turns: show the right side (roll left, yaw toward you), then the left (roll right); a pistol is held up and
  // turned flat to the eye instead
  if (cls === 'pistol') { vm.position.y += 0.05 * inOut; vm.position.x -= 0.03 * inOut; vm.rotation.y += 0.95 * side1 - 0.55 * side2; vm.rotation.z += 0.2 * side1 - 0.35 * side2; vm.rotation.x += 0.15 * inOut; }
  else { vm.rotation.y += 0.75 * side1 - 0.35 * side2; vm.rotation.z += 0.55 * side1 - 0.8 * side2; vm.rotation.x += 0.12 * side1 + 0.1 * side2; }
  if (!arm || !hand) return;
  const chk = env(0.62, 0.7, 0.84, 0.9, k);   // the check
  vm.rotation.z += 0.3 * chk; vm.rotation.x += 0.12 * chk;
  if (cls === 'rifle' && ud.magGroup && ud.magPos) {   // magazine: grabbed, eased down an inch, looked at, seated with the heel of the hand
    const grab = env(0.58, 0.66, 0.86, 0.94, k), drop = env(0.68, 0.73, 0.8, 0.84, k), m = ud.magPos;
    arm.position.set((m.x - hand.x) * grab, (m.y - 0.04 - hand.y - 0.035 * drop) * grab, (m.z + 0.01 - hand.z) * grab);
    ud.magGroup.position.y = -0.035 * drop; ud.magGroup.position.z = 0.004 * drop; ud.lhHold = grab > 0.3 ? 'mag' : null;
    vm.position.z += 0.012 * Math.exp(-Math.pow((k - 0.845) / 0.012, 2));   // the slap home
  } else if (cls === 'pistol') {   // press check: the hand over the top, the slide eased back a centimetre
    const g = ud.grip || hand, grab = env(0.56, 0.64, 0.86, 0.93, k), back = env(0.66, 0.72, 0.8, 0.85, k);
    arm.position.set((-0.004 - hand.x) * grab, (g.y + 0.04 - hand.y) * grab, (g.z + 0.005 - hand.z + 0.012 * back) * grab);   // fingers on the rear serrations
    if (ud.slide) ud.slide.position.z = 0.012 * back; ud.lhHold = grab > 0.3 ? 'over' : null;
  } else if (cls === 'bolt' && ud.bolt) {   // the bolt lifted and drawn back to see the chamber
    const lift = env(0.6, 0.66, 0.84, 0.9, k), back = env(0.66, 0.72, 0.8, 0.84, k);
    ud.bolt.rotation.z = -1.0 * lift; ud.bolt.position.z = 0.03 * back; vm.rotation.z += 0.15 * lift; vm.rotation.x += 0.15 * lift;
  } else if (cls === 'pump' && ud.pump) {   // the pump eased back to see a shell in the chamber
    const back = env(0.62, 0.7, 0.8, 0.86, k); ud.pump.position.z = 0.03 * back; arm.position.z += 0.03 * back;
  }
}

// ---- moving: sprint (rifles canted across the chest at a high port, pistols tucked in close, the knife pumping with
// the stride), the jump (the gun lags down as you rise, floats up as you fall) and crouching (lower, rolled in a touch)
export function movePose(vm, cls, { sprintK = 0, bob = 0, vy = 0, air = false, crouch = 0, hand = 1, heft = 0 }) {
  if (sprintK > 0.01) {
    const s = sprintK, st = Math.sin(bob), st2 = Math.abs(Math.cos(bob));
    if (cls === 'pistol') { vm.rotation.x -= 0.55 * s; vm.position.y -= 0.06 * s; vm.position.z += 0.05 * s; vm.position.x -= 0.03 * s * hand; }
    else if (cls === 'knife' || cls === 'ball') { vm.position.y -= 0.03 * s - st2 * 0.03 * s; vm.rotation.x -= 0.25 * s; vm.position.x += st * 0.03 * s; }
    else { vm.rotation.x -= 0.15 * s; vm.rotation.y += 0.62 * s * hand; vm.rotation.z += 0.42 * s * hand; vm.position.y -= 0.02 * s; vm.position.x -= 0.07 * s * hand; vm.position.z += 0.02 * s; }
    const hv = 0.8 + 0.7 * heft;   // a heavy gun swings wider with each step
    vm.position.x += st * 0.012 * s * hv; vm.position.y += (st2 - 0.5) * 0.016 * s * hv; vm.rotation.z += st * 0.05 * s * hv;   // the stride
  }
  if (air) { const k = Math.max(-1, Math.min(1, vy / 5)) * (0.8 + 0.6 * heft); vm.position.y -= 0.025 * k; vm.rotation.x -= 0.06 * k; }
  if (crouch > 0.01) { vm.position.y -= 0.012 * crouch; vm.rotation.z += 0.05 * crouch * hand; vm.position.x -= 0.006 * crouch * hand; }
}

// ---- weight and recoil ------------------------------------------------------------------------------------------------
// What each gun weighs loaded, in kg (the real firearm its model is of). With the cartridge's momentum (ballistics.js:
// bullet mass x muzzle velocity) this gives the gun's free recoil speed, p / m: a Glock comes back at 3.2 m/s, an AK at
// 1.3, the belt-fed at 0.5, the .50 pistol at 4.6. That one number drives how far the view model is thrown back; where
// the bore sits over the hand (a pistol flips, a stocked rifle pushes) drives the muzzle rise; the mass sets how fast it
// settles and how much the gun lags your aim, bobs, and how late it arrives when drawn or aimed in. Looks only: fire
// rate, spread, the view's own climb (weapons.js) and every timer are untouched.
export const MASS = { glock: 0.9, usp: 1.0, p2000: 0.9, dualies: 1.15, p250: 0.95, tec9: 1.6, fiveseven: 0.75, cz75: 1.25, deagle: 2.0, r8: 1.3,
  mac10: 3.2, mp9: 1.9, mp7: 2.1, mp5: 3.1, ump: 2.7, p90: 3.0, bizon: 2.6, nova: 3.3, xm1014: 3.9, sawedoff: 2.8, mag7: 3.8, m249: 8.2, negev: 8.0,
  galil: 4.1, famas: 3.9, ak47: 4.3, m4a4: 3.6, m4a1s: 3.5, sg553: 3.9, aug: 3.8, ssg08: 3.9, awp: 6.5, g3sg1: 5.4, scar20: 5.0, zeus: 0.4, knife: 0.25 };
const CAT_MASS = { pistol: 1, smg: 2.6, heavy: 3.6, rifle: 3.8, sniper: 5, knife: 0.25, zeus: 0.4 };
const HAND = new Map();
export function handlingOf(w) {
  if (!w) return HAND_NONE;
  let H = HAND.get(w.id); if (H) return H;
  const mass = MASS[w.id] || CAT_MASS[w.cat] || 3, cal = calOf(w.id), heft = Math.max(0, Math.min(1, (mass - 0.7) / 7.5));
  const p = cal ? cal.g * cal.v / 1000 * (w.silenced ? 0.85 : 1) : 0, v = Math.min(5, p / mass);   // free recoil speed, m/s (a suppressor's weight and gas take some off)
  const cls = vmClass(w), stocked = cls !== 'pistol' && w.id !== 'mac10' && w.id !== 'sawedoff';
  const om = 30 - 13 * heft;   // how fast it comes back (rad/s): a pistol snaps, a machine gun heaves
  H = { id: w.id, mass, heft, v, om, zeta: stocked ? 0.62 : 0.5,
    back: v * (stocked ? 0.45 : 0.36),                 // m/s into the view model, straight back
    rise: v * (stocked ? 0.8 : 0.95) + (cal ? 0.25 : 0),   // rad/s of muzzle flip
    roll: v * 0.3 + 0.12, yaw: v * 0.12,              // rad/s, to a random side each shot
    sway: 0.75 + 0.95 * heft, swayK: 1.25 - 0.6 * heft,   // how far the gun lags a turn, and how stiffly it follows
    bob: 0.8 + 0.7 * heft, late: 0.75 * heft,         // the walk's bounce; how late it arrives on a draw or an aim-in
    tpBack: Math.min(0.05, v * 0.011), tpRise: Math.min(0.2, v * (stocked ? 0.016 : 0.045)), tpSh: stocked ? Math.min(0.09, v * 0.03) : 0 };   // third person: metres back, radians up, the shoulder's turn
  HAND.set(w.id, H); return H;
}
const HAND_NONE = { id: '', mass: 0.3, heft: 0, v: 0, om: 30, zeta: 0.6, back: 0, rise: 0, roll: 0, yaw: 0, sway: 0.75, swayK: 1.25, bob: 0.8, late: 0, tpBack: 0, tpRise: 0, tpSh: 0 };
// a draw or an aim-in as a heavy gun does it: the same time, but it starts slowly and arrives late (k: 0..1 -> 0..1)
export const lateK = (k, late) => (late > 0 ? Math.pow(Math.max(0, Math.min(1, k)), 1 + late) : k);

// The view model's recoil: four damped springs (back along the bore, muzzle rise, roll, yaw). A shot is an impulse; the
// springs bring the gun home, and a spray stacks up until the pull-back balances it. No allocation after construction.
export class VmRecoil {
  constructor() { this.z = 0; this.rx = 0; this.rz = 0; this.ry = 0; this.vz = 0; this.vrx = 0; this.vrz = 0; this.vry = 0; this.om = 24; this.zeta = 0.6; }
  kick(H, ads = 0, r1 = Math.random() - 0.5, r2 = Math.random() - 0.5) {
    const k = 1 - 0.45 * Math.min(1, ads);   // shouldered and aimed in: the body takes more of it
    this.om = H.om; this.zeta = H.zeta;
    this.vz += H.back * k; this.vrx += H.rise * k; this.vrz += H.roll * r1 * 2 * k; this.vry += H.yaw * r2 * 2 * k;
  }
  step(dt) {
    let n = Math.max(1, Math.ceil(Math.min(dt, 0.1) / 0.004)); const h = Math.min(dt, 0.1) / n, k = this.om * this.om, c = 2 * this.zeta * this.om;
    for (; n > 0; n--) {
      this.vz += (-k * this.z - c * this.vz) * h; this.z += this.vz * h;
      this.vrx += (-k * this.rx - c * this.vrx) * h; this.rx += this.vrx * h;
      this.vrz += (-k * this.rz - c * this.vrz) * h; this.rz += this.vrz * h;
      this.vry += (-k * this.ry - c * this.vry) * h; this.ry += this.vry * h;
    }
    if (this.z > 0.07) { this.z = 0.07; if (this.vz > 0) this.vz = 0; }   // the stock is on the shoulder: it only comes back so far
    if (this.rx > 0.3) { this.rx = 0.3; if (this.vrx > 0) this.vrx = 0; }
  }
  apply(vm, k = 1, hand = 1) { vm.position.z += this.z * k; vm.position.y += this.rx * 0.02 * k; vm.rotation.x += this.rx * k; vm.rotation.z += this.rz * k * hand; vm.rotation.y += this.ry * k; }
  reset() { this.z = this.rx = this.rz = this.ry = this.vz = this.vrx = this.vrz = this.vry = 0; }
  get rest() { return Math.abs(this.z) < 1e-4 && Math.abs(this.rx) < 1e-4 && Math.abs(this.vz) < 1e-3 && Math.abs(this.vrx) < 1e-3; }
}
// third person: the same shot seen from outside. The rig carries one small spring (r.rk); chars.js reads back / rise / sh
// when it places the gun, so the butt drives the shoulder back, the muzzle lifts and the arms (solved onto the gun) give.
export function tpKick(r, w) {
  const H = handlingOf(w), K = r.rk || (r.rk = { back: 0, rise: 0, sh: 0, vb: 0, vr: 0, om: 22, kb: 0, kr: 0, ks: 0 });
  K.om = H.om * 0.8; K.kb = H.tpBack; K.kr = H.tpRise; K.ks = H.tpSh;
  K.vb += K.om * 1.6; K.vr += K.om * 1.6;   // unit impulses: back and rise peak near 1 for a single shot, a spray holds them part way
}
export function tpRecoilStep(r, dt) {
  const K = r.rk; if (!K) return null;
  let n = Math.max(1, Math.ceil(Math.min(dt, 0.1) / 0.008)); const h = Math.min(dt, 0.1) / n, k = K.om * K.om, c = 1.3 * K.om;
  let b = K._b || 0, ri = K._r || 0;
  for (; n > 0; n--) { K.vb += (-k * b - c * K.vb) * h; b += K.vb * h; K.vr += (-k * ri - c * K.vr) * h; ri += K.vr * h; }
  b = Math.max(-0.3, Math.min(1.6, b)); ri = Math.max(-0.3, Math.min(1.6, ri)); K._b = b; K._r = ri;
  K.back = b * K.kb; K.rise = ri * K.kr; K.sh = b * K.ks;
  return K;
}
// How a reload looks from outside, per class of weapon: how long the support hand is off the gun (seconds, inside the
// weapon's own reload time), where it goes and what it carries. chars.js plays it; the timings follow the first-person
// reload (the magazine seats at 60% of the reload).
export function tpReloadOf(w) {
  if (!w || !w.reload) return TPR.rifle;
  const cls = w.shellReload ? 'shell' : w.id === 'r8' ? 'wheel' : w.cat === 'pistol' ? 'pistol' : w.id === 'm249' || w.id === 'negev' ? 'belt' : vmClass(w) === 'bolt' ? 'bolt' : 'rifle';
  const T = TPR[cls]; return T.t === Math.min(T.max, w.reload * T.k) ? T : { ...T, t: Math.min(T.max, w.reload * T.k) };
}
// cls; k: the share of the reload the hand is away; max: seconds; dip: how far the muzzle drops (rad); cant: roll (rad);
// mag: a magazine shows in the hand; to: where the hand goes ('pouch' at the belt, 'port' under the receiver, 'top' the feed cover)
const TPR = { rifle: { cls: 'rifle', k: 0.62, max: 2.2, t: 1.6, dip: 0.28, cant: 0.3, mag: true, to: 'pouch' }, pistol: { cls: 'pistol', k: 0.6, max: 1.6, t: 1.3, dip: -0.35, cant: 0.45, mag: true, to: 'pouch' },
  shell: { cls: 'shell', k: 0.9, max: 0.6, t: 0.45, dip: 0.2, cant: 0.5, mag: false, to: 'port' }, belt: { cls: 'belt', k: 0.7, max: 4.2, t: 4.0, dip: 0.45, cant: 0.2, mag: true, to: 'top' },
  bolt: { cls: 'bolt', k: 0.62, max: 2.4, t: 2.3, dip: 0.32, cant: 0.35, mag: true, to: 'pouch' }, wheel: { cls: 'wheel', k: 0.7, max: 1.7, t: 1.6, dip: -0.5, cant: 0.6, mag: false, to: 'pouch' } };
