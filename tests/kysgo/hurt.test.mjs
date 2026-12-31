// Being shot and shooting someone (kysgo/hurt.js): every effect has a ceiling and an end, online is milder than the
// story, the comfort setting and reduced violence do what they say, and a frame allocates nothing. Numbers in the
// details are measured by the check itself (node; nothing here can be heard or seen).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
const H = await import(new URL('hurt.js', K));
const { HURT, EV, RING_CAP, makeHurt, hurtReset, hurtHit, hurtBlast, hurtShot, hurtKill, hurtTick, comfortOf, painVoice, shakeOf, voiceOf, hurtSounds, woundStart, collapseStart, woundPose, woundUndo, WOUND_T, FALL } = H;
const DT = 1 / 60, deg = (r) => (r * 180 / Math.PI).toFixed(2) + ' deg';
const OUT = ['yaw', 'pitch', 'roll', 'dip', 'swayX', 'swayY', 'spread', 'muffle', 'ring', 'thin', 'duck', 'tunnel', 'desat', 'handX', 'handY', 'handR'];
// run t seconds, keep the largest size each output reached and when it last was above `eps`
function run(h, T, t, { hp = 100, alive = true, comfort = 2, dt = DT, each = null } = {}) {
  const max = {}, last = {}; for (const k of OUT) { max[k] = 0; last[k] = 0; }
  let ev = 0; for (let s = 0, n = Math.round(t / dt); s < n; s++) { if (each) each(s * dt, s); const o = hurtTick(h, T, dt, hp, alive, comfort); ev |= h.ev; h.ev = 0;
    for (const k of OUT) { const v = Math.abs(o[k]); if (!(v <= max[k])) max[k] = v; if (v > 1e-6) last[k] = (s + 1) * dt; } }
  return { max, last, ev };
}
const worst = (T, o = {}) => { const h = makeHurt(); let n = 0; const r = run(h, T, 8, { hp: 1, ...o, each: (t) => { if (t < 2 && n++ % 3 === 0) { hurtHit(h, T, 200, 'head', (n * 2.4) % 6.28 - 3.14); hurtBlast(h, T, 1); hurtKill(h, T, 1, true); hurtShot(h); } } }); return { h, ...r }; };

export default async function () {
  console.log('hurt: being shot and shooting someone');
  for (const [name, T] of Object.entries(HURT)) {
    const w = worst(T), m = w.max;
    check(`${name}: under the worst that can happen (head shots, blasts and kills 20 times a second) nothing leaves its ceiling`,
      m.yaw <= T.jolt + 1e-9 && m.pitch <= T.jolt + 1e-9 && m.roll <= T.roll + 1e-9 && m.dip <= T.dip + 1e-9 && Math.hypot(m.swayX, m.swayY) <= T.aim * 1.42 && m.spread <= T.aim + 1e-9 && m.muffle <= T.muffle + 1e-9 && m.ring <= Math.min(RING_CAP, T.ring) + 1e-9
      && m.tunnel <= Math.min(0.9, T.tunnel + T.pulse) + 1e-9 && m.desat <= T.desat + 1e-9 && m.duck <= 0.9 && m.thin <= T.kill.thin + 1e-9 && Object.values(m).every(Number.isFinite),
      `turn ${deg(m.yaw)}, roll ${deg(m.roll)}, dip ${(m.dip * 100).toFixed(1)} cm, sway ${deg(Math.max(m.swayX, m.swayY))}, muffle ${m.muffle.toFixed(2)}, ring ${m.ring.toFixed(3)}, tunnel ${m.tunnel.toFixed(2)}`);
    // one hard hit at full health, then left alone: when is each thing gone
    const h = makeHurt(); hurtHit(h, T, 90, 'chest', 1.2); hurtBlast(h, T, 1); hurtKill(h, T, 1, true); const r = run(h, T, 40), L = r.last;
    const gone = Math.max(...OUT.map((k) => L[k]));
    check(`${name}: left alone, every effect ends at exactly nothing`, gone < 39 && OUT.every((k) => Math.abs(h.out[k]) === 0) && h.aim === 0 && h.ear === 0 && h.stress === 0, 'last one gone after ' + gone.toFixed(1) + ' s');
    const j = makeHurt(); hurtHit(j, T, 90, 'head', 1.2); let small = 0; for (let s = 0; s < 90; s++) { const o = hurtTick(j, T, DT); if (Math.abs(o.yaw) > T.jolt * 0.03 || Math.abs(o.roll) > T.roll * 0.03 || Math.abs(o.dip) > T.dip * 0.03) small = (s + 1) * DT; }
    check(`${name}: the jolt is under a thirtieth of its ceiling within 0.45 s and exactly nothing within a second`, small <= 0.45 && Math.max(L.yaw, L.pitch, L.roll, L.dip) < 1, `small after ${small.toFixed(2)} s, nothing after ${Math.max(L.yaw, L.pitch, L.roll, L.dip).toFixed(2)} s`);
    check(`${name}: unsteady aim is gone within its time (${T.aimT} s) and hearing is clear within its (${T.earT} s, under 3)`, L.swayX <= T.aimT + 0.05 && L.muffle <= T.earT + 0.05 && L.ring <= T.earT + 0.05 && T.earT < 3, `aim ${L.swayX.toFixed(2)} s, muffle ${L.muffle.toFixed(2)} s, ring ${L.ring.toFixed(2)} s`);
  }
  { // the jolt settles: a spring, measured
    const T = HURT.story, h = makeHurt(); hurtHit(h, T, 60, 'chest', Math.PI / 2); let peak = 0, at = 0, late = 0; for (let s = 0; s < 60; s++) { const o = hurtTick(h, T, DT, 100, true, 2); if (Math.abs(o.yaw) > peak) { peak = Math.abs(o.yaw); at = (s + 1) * DT; } if (s >= 24) late = Math.max(late, Math.abs(o.yaw)); }
    check('a 60-damage chest hit from the left turns the view right by the table\'s angle, peaks within a tenth of a second and is under a twentieth of that by 0.4 s', h.out.yaw <= 0 && peak <= T.jolt && peak > T.jolt * 0.85 && at <= 0.1 && late < peak * 0.05, `peak ${deg(peak)} at ${at.toFixed(3)} s, after 0.4 s ${deg(late)}`);
    const a = makeHurt(), b = makeHurt(); hurtHit(a, T, 20, 'legs', 0); hurtHit(b, T, 20, 'head', 0); hurtTick(a, T, DT); hurtTick(b, T, DT);
    check('where it lands matters: the same round to the head jolts the view more than to a leg, and a leg hit drops it more', b.vpitch > a.vpitch * 1.5 && a.vdip > b.vdip * 1.5);
    const f = makeHurt(), g = makeHurt(); hurtHit(f, T, 50, 'chest', 0); hurtHit(g, T, 50, 'chest', Math.PI); hurtTick(f, T, DT); hurtTick(g, T, DT);
    check('from the front the head goes back, from behind it is thrown forward', f.out.pitch > 0 && g.out.pitch < 0);
    const s1 = makeHurt(); hurtHit(s1, T, 10, 'chest', 0); const s2 = makeHurt(); hurtHit(s2, T, 60, 'chest', 0);
    check('harder hits shake the aim more', s2.aim > s1.aim * 3, `10 damage ${deg(T.aim * s1.aim)}, 60 damage ${deg(T.aim * s2.aim)}`);
  }
  { // online is the mild, short table
    const S = HURT.story, O = HURT.online, keys = ['jolt', 'roll', 'dip', 'aim', 'aimT', 'muffle', 'ring', 'earT', 'heart', 'breath', 'voice', 'tunnel', 'desat', 'pulse', 'stressT', 'hand', 'lowHp', 'calmT'];
    check('every online number is smaller or shorter than the story\'s', keys.every((k) => O[k] < S[k]) && O.heavy > S.heavy && O.collapse === 0 && ['duck', 'duckT', 'thin', 'thinT', 'breath', 'quiet'].every((k) => O.kill[k] < S.kill[k]),
      `aim loss ${deg(O.aim)} for ${O.aimT} s against ${deg(S.aim)} for ${S.aimT} s; view turn ${deg(O.jolt)} against ${deg(S.jolt)}`);
    const a = worst(S).max, b = worst(O).max;
    check('and so is everything measured under the worst case', OUT.every((k) => b[k] <= a[k] + 1e-12));
    check('online the aim loss is at most a third of a degree and a second long, and only the corners of the view darken', O.aim <= 0.0061 && O.aimT <= 1 && O.tunnel <= 0.25);
  }
  { // the comfort setting
    const T = HURT.story, full = worst(T, { comfort: 2 }).max, red = worst(T, { comfort: 1 }).max, off = worst(T, { comfort: 0 }).max;
    check('Hit effects Off: no jolt, roll, dip, sway, shaking hands, muffle, ringing or change to the picture', ['yaw', 'pitch', 'roll', 'dip', 'swayX', 'swayY', 'muffle', 'ring', 'thin', 'tunnel', 'desat', 'handX', 'handY', 'handR'].every((k) => off[k] === 0));
    check('Reduced: each of them at half or less', ['yaw', 'roll', 'dip', 'swayX', 'muffle', 'ring', 'tunnel', 'desat', 'handX'].every((k) => red[k] > 0 && red[k] <= full[k] * 0.5 + 1e-9), `roll ${deg(red.roll)} of ${deg(full.roll)}, ring ${red.ring.toFixed(3)} of ${full.ring.toFixed(3)}`);
    // the setting is never an advantage: what the view no longer shows as sway is added to the spread
    let ok = true, worstGap = 0; for (const T2 of [HURT.online]) { const hs = [0, 1, 2].map(() => makeHurt()); hs.forEach((h) => hurtHit(h, T2, 70, 'chest', 0.5));
      for (let s = 0; s < 150; s++) { const a = hs.map((h, c) => { const o = hurtTick(h, T2, DT, 100, true, c); return [o.spread, T2.aim * h.aim]; });
        for (let c = 0; c < 3; c++) { const view = [0, 0.5, 1][c], gap = Math.abs(a[c][0] + a[c][1] * view - a[2][1]); worstGap = Math.max(worstGap, gap); if (gap > 1e-12) ok = false; } } }
    { const hs = [0, 1, 2].map(() => makeHurt()); hs.forEach((h) => hurtHit(h, HURT.online, 70, 'chest', 0.5)); const o3 = hs.map((h, c) => ({ ...hurtTick(h, HURT.online, DT, 100, true, c) }));
      check('online the aim loss is the same angle at Off, Reduced and Full (seen as sway or added as spread): the setting is never an edge', ok && o3[0].spread > 0 && o3[0].spread <= HURT.online.aim && o3[1].spread > 0 && o3[1].spread < o3[0].spread && o3[2].spread === 0, 'largest difference ' + worstGap.toExponential(1) + ' rad'); }
    { const hs = [0, 1, 2].map(() => makeHurt()); hs.forEach((h) => hurtHit(h, HURT.story, 70, 'chest', 0.5)); let m = [0, 0, 0], sp = 0; for (let s = 0; s < 150; s++) hs.forEach((h, c) => { const o = hurtTick(h, HURT.story, DT, 100, true, c); m[c] = Math.max(m[c], Math.hypot(o.swayX, o.swayY)); sp = Math.max(sp, o.spread); });
      check('in the story the setting softens the aim loss itself: none at Off, half at Reduced, never hidden as spread', m[0] === 0 && m[1] > 0 && m[1] <= m[2] * 0.5 + 1e-9 && m[2] > 0 && sp === 0, `Reduced ${deg(m[1])} of ${deg(m[2])}`); }
    check('settings: Full unless told, a bad value is Full or Off, never more than Full', comfortOf({}) === 2 && comfortOf(null) === 2 && comfortOf({ hitFx: 1 }) === 1 && comfortOf({ hitFx: '0' }) === 0 && comfortOf({ hitFx: 9 }) === 2 && comfortOf({ hitFx: 'x' }) === 0);
    check('reduced violence gets Reduced at most and no voice in pain; the other gore levels change nothing', comfortOf({ gore: -1 }) === 1 && comfortOf({ gore: -1, hitFx: 2 }) === 1 && comfortOf({ gore: -1, hitFx: 0 }) === 0 && !painVoice({ gore: -1 }) && painVoice({ gore: 0 }) && painVoice({}) && !painVoice({ hitFx: 0 }) && comfortOf({ gore: 0 }) === 2);
    check('the game\'s own hit shake follows the setting', shakeOf({}) === 1 && shakeOf({ hitFx: 1 }) === 0.4 && shakeOf({ hitFx: 0 }) === 0 && voiceOf({ hitFx: 0 }) === 0 && voiceOf({ gore: -1 }) === 0.5);
    const src = readFileSync(new URL('game.js', K), 'utf8'), ui = readFileSync(new URL('ui.js', K), 'utf8');
    check('the setting is saved with the others, has its row in Settings (Full, Reduced, Off) and is read every frame; rumble on a hit still goes through the vibration setting', /hitFx: 2 \}/.test(src) && /<select data-k="hitFx"><option value="2">Full<\/option><option value="1">Reduced[^<]*<\/option><option value="0">Off<\/option>/.test(ui) && /hurtTick\(hurtFx, HT\(\), dt, me\.hp, me\.alive, comfortOf\(S\)\)/.test(src) && /padBuzz\('hit', \(m\.dmg \| 0\) \/ 60 \* \(m\.group === 'head' \? 1\.3 : 1\)\)/.test(src) && /function padBuzz\(kind, amount\) \{ try \{ const k = padNum\('padVibe', 1, 0, 1\); if \(k > 0\)/.test(src));
  }
  { // sight
    const T = HURT.story, h = makeHurt(); let lo = 9, hi = 0, jump = 0, prev = 0;
    run(h, T, 3, { hp: 12, each: (t, s) => { if (s % 5 === 0) hurtHit(h, T, 9, 'chest', 0); } });   // twelve hits a second for three seconds at low health
    for (let s = 0; s < 120; s++) { if (s % 5 === 0) hurtHit(h, T, 9, 'chest', 0); const o = hurtTick(h, T, DT, 12, true, 2); lo = Math.min(lo, o.tunnel); hi = Math.max(hi, o.tunnel); if (s) jump = Math.max(jump, Math.abs(o.tunnel - prev)); prev = o.tunnel; }
    check('a burst holds the narrowed view steady instead of flickering it', hi - lo < 0.06 && jump <= 3 * DT + 1e-9, `between ${lo.toFixed(3)} and ${hi.toFixed(3)}, at most ${jump.toFixed(3)} a frame`);
    const a = makeHurt(); let big = 0, p = 0, q = 0; hurtHit(a, T, 200, 'head', 0); for (let s = 0; s < 60; s++) { const o = hurtTick(a, T, DT, 1, true, 2); big = Math.max(big, o.tunnel - p, o.desat - q); p = o.tunnel; q = o.desat; }
    check('nothing snaps: the view takes at least a third of a second to close fully', big <= 3 * DT + 1e-9, 'fastest change ' + (big / DT).toFixed(2) + ' a second');
    const full = makeHurt(); run(full, T, 30, { hp: 100 }); check('at full health the picture is untouched', full.out.tunnel === 0 && full.out.desat === 0);
    const d = makeHurt(); run(d, T, 2, { hp: 5, each: (t, s) => { if (!s) hurtHit(d, T, 30, 'chest', 0); } }); const lowV = d.out.tunnel; run(d, T, 2, { hp: 0, alive: false });
    check('and it clears when the player is dead (the spectator sees a clean picture)', lowV > 0.3 && d.out.tunnel === 0 && d.out.desat === 0 && d.out.muffle === 0);
    const src = readFileSync(new URL('game.js', K), 'utf8');
    check('the picture effect only darkens the edge and drains colour (no red, no flash, nothing added to the middle)', /c \*= 1\.0 - hurtV \* smoothstep\(1\.0 - 0\.75 \* hurtV, 1\.15, hr\)/.test(src) && /mix\(c, vec3\(hl\), hurtS/.test(src));
  }
  { // heart and breath: heard when badly hurt, calming as time passes, silent when not hurt
    const T = HURT.story, h = makeHurt(); hurtHit(h, T, 60, 'chest', 0); let beats = 0, breaths = 0, pain = 0; const times = [];
    for (let s = 0; s < 60 * 30; s++) { hurtTick(h, T, DT, 15, true, 2); if (h.ev & EV.BEAT) { beats++; times.push(s * DT); } if (h.ev & (EV.IN | EV.OUT)) breaths++; if (h.ev & EV.PAIN) pain++; h.ev = 0; }
    const early = times.filter((t) => t < 5).length, lastBeat = times[times.length - 1];
    check('badly hurt: the heart is heard, fastest at first, and has stopped being heard once he has had time to calm', early >= 7 && lastBeat < T.calmT + 0.5 && h.out.beatV === 0 && h.out.breathV === 0, `${beats} beats, ${early} in the first 5 s, last at ${lastBeat.toFixed(1)} s; ${breaths} breaths`);
    check('one hit, one voice', pain === 1);
    const b = makeHurt(); let n = 0; for (let s = 0; s < 120; s++) { if (s % 4 === 0) hurtHit(b, T, 12, 'chest', 0); hurtTick(b, T, DT, 60, true, 2); if (b.ev & EV.PAIN) n++; b.ev = 0; }
    check('a burst is one or two voices, not one a round (30 hits in 2 s)', n >= 1 && n <= 4, n + ' voices');
    const c = makeHurt(); let any = 0; hurtHit(c, T, 30, 'chest', 0); for (let s = 0; s < 600; s++) { hurtTick(c, T, DT, 70, true, 2); if (c.ev & EV.BEAT) any++; c.ev = 0; }
    check('above the low-health line no heartbeat plays', any === 0);
    const q = makeHurt(); hurtHit(q, T, 60, 'chest', 0); hurtTick(q, T, DT, 10, true, 0); check('Off: the sounds of distress have no volume', q.out.beatV === 0 && q.out.breathV === 0 && q.out.voiceV === 0 && q.out.sighV === 0);
    const o = makeHurt(); hurtHit(o, HURT.online, 60, 'chest', 0); run(o, HURT.online, 1, { hp: 10 }); const s = makeHurt(); hurtHit(s, T, 60, 'chest', 0); run(s, T, 1, { hp: 10 });
    check('online the heart and the breath are quieter than in the story', o.out.beatV > 0 && o.out.beatV < s.out.beatV * 0.6 && o.out.breathV < s.out.breathV * 0.6, `${o.out.beatV.toFixed(2)} against ${s.out.beatV.toFixed(2)}`);
  }
  { // shooting someone
    const T = HURT.story, h = makeHurt(); hurtKill(h, T, 3); const r = run(h, T, 6);
    check('a kill up close: the music drops and the world thins for a moment, one slow breath, and all of it comes back', r.max.duck === T.kill.duck && r.max.thin === T.kill.thin && (r.ev & EV.SIGH) && r.last.duck <= T.kill.duckT + 0.02 && r.last.thin <= T.kill.thinT + 0.02 && h.out.duck === 0, `music back after ${r.last.duck.toFixed(2)} s, world after ${r.last.thin.toFixed(2)} s`);
    const f = makeHurt(); hurtKill(f, T, 40); const rf = run(f, T, 3); check('a kill far off: no thinning, no breath, the music dips less', rf.max.thin === 0 && !(rf.ev & EV.SIGH) && rf.max.duck < T.kill.duck * 0.5);
    const l = makeHurt(); hurtKill(l, T, 40, true); const rl = run(l, T, 6); check('the story: quiet after the last one falls, then the score returns', rl.max.duck === T.kill.quiet && rl.last.duck <= T.kill.quietT + 0.02 && (rl.ev & EV.SIGH), `quiet for ${rl.last.duck.toFixed(1)} s`);
    const o = makeHurt(); hurtKill(o, HURT.online, 40, true); check('online there is no such quiet', run(o, HURT.online, 3).max.duck < 0.2);
    const sh = makeHurt(); for (let k = 0; k < 200; k++) hurtShot(sh); const rsh = run(sh, T, 10);
    check('shooting alone: the hands are a little unsteady, nobody is out of breath', sh.stress === 0 && rsh.max.handX > 0 && rsh.max.handX <= T.hand * 0.31 && !(rsh.ev & (EV.IN | EV.OUT)), `largest ${deg(rsh.max.handX)}`);
    const fi = makeHurt(); hurtHit(fi, T, 30, 'chest', 0); hurtKill(fi, T, 3); hurtKill(fi, T, 3); let br = 0, lastBr = 0; for (let s2 = 0; s2 < 60 * 12; s2++) { hurtTick(fi, T, DT, 80, true, 2); if (fi.ev & (EV.IN | EV.OUT)) { br++; lastBr = s2 * DT; } fi.ev = 0; }
    const fo = makeHurt(); hurtHit(fo, HURT.online, 30, 'chest', 0); hurtKill(fo, HURT.online, 3); hurtKill(fo, HURT.online, 3); const ro = run(fo, HURT.online, 12, { hp: 80 });
    check('the story, after a real fight (hit once, two kills up close, health still fine): he is heard breathing for a few seconds and then is not; online never', br >= 4 && lastBr > 3 && lastBr < T.stressT + 3 && fi.out.breathV === 0 && !(ro.ev & (EV.IN | EV.OUT)), `${br} breaths, the last at ${lastBr.toFixed(1)} s`);
    const st = makeHurt(); for (let k = 0; k < 30; k++) hurtShot(st); hurtKill(st, T, 3); hurtKill(st, T, 3); const rs = run(st, T, 12);
    check('after a fight the hands on the gun shake, less each second, and are still again within the table\'s time', rs.max.handX > 0.004 && rs.max.handX <= T.hand * 2.5 && rs.last.handX <= T.stressT + 0.05 && rs.max.swayX === 0 && rs.max.spread === 0, `largest ${deg(rs.max.handX)}, still after ${rs.last.handX.toFixed(1)} s; the aim itself untouched`);
    const src = readFileSync(new URL('game.js', K), 'utf8');
    check('the game\'s own shake still dies away (the line that ends it is code, not part of a comment)', /\* hShake\(\) : 0; camShake = Math\.max\(0, camShake - dt \* 2\);/.test(src));
    check('the hit marker and the kill feed are as they were', /if \(hud\.hitmark\) hud\.hitmark\('kill'\)/.test(src) && /hud\.feed\(data, myId\)/.test(src) && /hud\.hitmark\(m\.group === 'head' \? 'head' : ''\)/.test(src));
  }
  { // a new life
    const T = HURT.story, h = makeHurt(); hurtHit(h, T, 90, 'head', 1); hurtBlast(h, T, 1); hurtKill(h, T, 1, true); hurtTick(h, T, DT, 5); hurtReset(h); const o = hurtTick(h, T, DT, 100);
    check('a respawn starts clear', OUT.every((k) => o[k] === 0) && h.ev === 0);
  }
  { // no garbage: a frame makes no objects. Measured as heap growth over 200,000 ticks with hits (a single small object a tick would be megabytes)
    const T = HURT.story, h = makeHurt(); for (let s = 0; s < 5000; s++) { if (s % 7 === 0) hurtHit(h, T, 30, 'chest', 1); hurtTick(h, T, DT, 20, true, 2); h.ev = 0; }   // warm: the engine compiles it first
    // heap growth over ten runs of 100,000 frames, the largest kept (a collection in the middle of a run makes that run read low, never high); the same
    // measure on a copy that makes one small object a frame must show it, or the measure proves nothing
    let sink = null; const go = (n, leak) => { for (let s = 0; s < n; s++) { if (s % 7 === 0) hurtHit(h, T, 30, 'chest', 1); if (s % 90 === 0) { hurtBlast(h, T, 0.7); hurtKill(h, T, 3, true); hurtShot(h); } const o = hurtTick(h, T, DT, 20, true, 2); if (leak) sink = { a: o.yaw, b: s }; h.ev = 0; } };
    const most = (leak) => { let m = -1e12; go(30000, leak); for (let r = 0; r < 10; r++) { const m0 = process.memoryUsage().heapUsed; go(100000, leak); m = Math.max(m, process.memoryUsage().heapUsed - m0); } return m / 100000; };
    const clean = most(false), dirty = most(true), body = String(hurtTick) + String(hurtHit) + String(hurtBlast) + String(hurtKill) + String(hurtShot); void sink;
    check('a frame allocates nothing: no object, array or closure in the per-frame code, and the heap does not grow (a copy that makes one object a frame does show)', !/\bnew \w|\[[^\]]*,[^\]]*\]\.|=> |\{ \w+: /.test(body) && clean < 4 && dirty > clean + 10, `${clean.toFixed(1)} bytes a frame; the copy with one object a frame: ${dirty.toFixed(1)}`);
  }
  { // the sounds, played into a stand-in sound engine that records what gain everything is given
    let peak = 0, nodes = 0, longest = 0, loops = 0; const now = 5;
    const param = (loud) => { const see = (v) => { if (loud) peak = Math.max(peak, Math.abs(v)); }; return { value: 0, setValueAtTime: see, linearRampToValueAtTime: see, exponentialRampToValueAtTime: see, setTargetAtTime: see }; };
    const node = () => { nodes++; return { frequency: param(false), Q: param(false), gain: param(true), connect() {}, start() {}, stop(t) { longest = Math.max(longest, t - now); }, set loop(v) { if (v) loops++; } }; };
    const kit = { ctx: () => ({ currentTime: now, createBiquadFilter: node, createGain: node }), noise: node, out: node, vox: (delay, dur, f0a, f0b, fm, vol) => { peak = Math.max(peak, vol); longest = Math.max(longest, delay + dur); nodes += 4; } };
    const S = hurtSounds(kit), names = Object.keys(S); let threw = ''; for (const n of names) { try { S[n](1, 0); } catch (e) { threw += n + ': ' + e.message + ' '; } }
    check('breath, sigh, a voice in pain, a grunt, a last breath: each plays without error, none louder than it is asked to be, none longer than 1.7 s, none looped', names.length === 6 && !threw && peak <= 1 && longest <= 1.7 && loops === 0, threw || `${names.join(', ')}; ${nodes} sound nodes for all six, longest ${longest.toFixed(2)} s`);
    const T = HURT.story; check('asked at their loudest they are quiet: the heart at 0.35, breath 0.22, a voice 0.5 of full (before the volume setting)', T.heart <= 0.35 && T.breath <= 0.22 && T.voice <= 0.5 && HURT.online.voice <= 0.3);
    const src = readFileSync(new URL('game.js', K), 'utf8');
    check('the ringing tone cannot be set above its cap whatever asks, and follows the volume setting', RING_CAP <= 0.05 && /ring = Math\.max\(0, Math\.min\(RING_CAP, ring \|\| 0\)\)/.test(src) && /ringG\.connect\(voOut\)/.test(src) && HURT.story.ring <= RING_CAP && HURT.online.ring < HURT.story.ring);
  }
  await bodies();
}

// the one who was hit, on the game's own soldier: built and posed here as the game does it (no picture: positions of bones)
async function bodies() {
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url)), C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K));
  const real = globalThis.fetch; globalThis.fetch = async (u) => { try { if (!/^chars\.(json|bin)$/.test(String(u))) return { ok: false }; const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); globalThis.fetch = real;
  if (!C.charsReady()) { check('the character file loads without a screen (hit reactions on a body)', false, 'not ready'); return; }
  const sc = new THREE.Scene(), po = { dt: DT, yaw: 0, aim: 1, air: false }, at = (p, b) => p.bones[b].getWorldPosition(new THREE.Vector3());
  const mk = () => { const p = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false); sc.add(p.g); for (let k = 0; k < 40; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p, po); } sc.updateMatrixWorld(true); return p; };
  const step = (p, n) => { for (let k = 0; k < n; k++) { sc.updateMatrixWorld(true); woundUndo(p, false); C.poseSoldier(p, po); } sc.updateMatrixWorld(true); };   // as the game does it: the last frame's extra turns come off, then the pose
  const low = (p) => Math.min(...Object.values(p.bones).filter((b) => b && b.isBone).map((b) => b.getWorldPosition(new THREE.Vector3()).y));
  const spot = { chest: (p) => at(p, p.bones.Spine2 ? 'Spine2' : 'Spine1'), stomach: (p) => at(p, 'Spine') };
  // a round he lives through
  let msg = [], ok = true, feet = 0;
  for (const z of ['chest', 'stomach', 'legs']) { const p = mk(), ref = mk(), f0 = [at(p, 'LeftFoot'), at(p, 'RightFoot')], h0 = at(p, 'LeftHand'), hd0 = at(p, 'Head').y;
    woundStart(p, z, 0.25, 1, 1); step(p, 27); step(ref, 27);   // 0.45 s: the hand is there
    const h = at(p, 'LeftHand'), moved = h.distanceTo(at(ref, 'LeftHand')), to = z === 'legs' ? h.distanceTo(at(p, 'LeftUpLeg').lerp(at(p, 'LeftLeg'), 0.4)) : h.distanceTo(spot[z](p));
    feet = Math.max(feet, at(p, 'LeftFoot').distanceTo(f0[0]), at(p, 'RightFoot').distanceTo(f0[1]));
    if (!(moved > 0.12) || !(to < (z === 'legs' ? 0.3 : 0.24)) || !(at(p, 'Head').y < at(ref, 'Head').y)) ok = false; msg.push(`${z}: hand moved ${(moved * 100).toFixed(0)} cm, wrist ${(to * 100).toFixed(0)} cm from the bone under the wound`);
    step(p, Math.ceil(WOUND_T[z] / DT)); step(ref, Math.ceil(WOUND_T[z] / DT)); const back = at(p, 'LeftHand').distanceTo(at(ref, 'LeftHand')), gun = at(p, 'RightHand').distanceTo(at(ref, 'RightHand'));
    if (!(back < 0.005) || !(gun < 0.005)) { ok = false; msg.push(`${z}: NOT back (${(back * 1000).toFixed(1)} mm, gun hand ${(gun * 1000).toFixed(1)} mm)`); } void h0; void hd0; }
  check('a round he lives through: the free hand goes to where it landed, the head comes down to it, and within the table\'s time both hands are back on the gun', ok, msg.join('; '));
  check('his feet stay where they stood while he does it', feet < 0.01, (feet * 1000).toFixed(1) + ' mm');
  { const p = mk(), ref = mk(); woundStart(p, 'head', 0, 1, 1); step(p, 12); step(ref, 12); check('a head hit he lives through gets no hand: the snap of the head is all', at(p, 'LeftHand').distanceTo(at(ref, 'LeftHand')) < 1e-6 && !collapseStart(p, 0.45)); }
  { const p = mk(), ref = mk(); woundStart(p, 'chest', 0, 1, 1); step(p, 8); woundStart(p, 'chest', 0, 1, 1); const t = p.wound.t; step(p, 1); step(ref, 9);
    check('a second round in the same place does not send the hand out and back again', t > 0.1 && at(p, 'LeftHand').distanceTo(at(ref, 'LeftHand')) > 0.08); }
  // the round that kills, in the story
  { const T = HURT.story; let out = [], good = true;
    for (const z of ['chest', 'stomach', 'legs']) { const p = mk(), f0 = [at(p, 'LeftFoot'), at(p, 'RightFoot')], hip0 = at(p, 'Hips'), head0 = at(p, 'Head').y; let prevY = hip0.y, up = 0, minLow = 9;
      woundStart(p, z, 0.25, 1, 1); const started = collapseStart(p, T.collapse);
      for (let k = 0; k < Math.round(T.collapse / DT); k++) { step(p, 1); const y = at(p, 'Hips').y; up = Math.max(up, y - prevY); prevY = y; minLow = Math.min(minLow, low(p)); }
      const drop = hip0.y - at(p, 'Hips').y, fm = Math.max(at(p, 'LeftFoot').distanceTo(f0[0]), at(p, 'RightFoot').distanceTo(f0[1])), want = z === 'legs' ? FALL.legDrop : FALL.drop;
      if (!started || Math.abs(drop - want) > 0.03 || fm > 0.015 || up > 0.004 || minLow < -0.02 || !(at(p, 'Head').y < head0 - want)) good = false;
      out.push(`${z}: hips down ${(drop * 100).toFixed(0)} cm, feet moved ${(fm * 1000).toFixed(0)} mm, lowest bone ${(minLow * 100).toFixed(0)} cm`); }
    check(`the round that kills (story): in ${T.collapse} s the hips sink, never rising on the way, the feet stay put, nothing goes under the floor`, good && T.collapse <= 0.6, out.join('; '));
    const p = mk(); woundStart(p, 'chest', 0, 1, 1); collapseStart(p, T.collapse); step(p, 40); const hipEnd = at(p, 'Hips').y; step(p, 30);
    check('at the end of it he holds still until the game lets the body go (no drift)', Math.abs(at(p, 'Hips').y - hipEnd) < 0.002);
    const q = mk(); woundStart(q, 'chest', 0, 1, 1); collapseStart(q, T.collapse); step(q, 10); const sq = q.bones.Spine.quaternion.clone(); woundUndo(q, true); const kept = q.bones.Spine.quaternion.equals(sq) && !q.wound.dirty;
    q.dead = true; const before = at(q, 'Hips'); woundPose(q, DT, () => { throw new Error('posed a dead body'); }, () => { throw new Error('posed a dead body'); });
    check('the frame the body is let go it keeps the pose it went down in, and a body gone limp is left alone', kept && q.wound.fd === 0 && at(q, 'Hips').distanceTo(before) === 0);
    check('online there is no collapse', HURT.online.collapse === 0 && !collapseStart(mk(), HURT.online.collapse));
    // the same on a body that is crouched, and on one walking: clips that hold a bone still are not written again by the
    // mixer, so a turn added every frame piles up (a crouched body rolled onto its side before this was held)
    let poses = [], fine = true;
    for (const [name, o] of [['crouched', { crouch: 1 }], ['walking', { vz: -1.3 }], ['walking back', { vz: 1.3 }], ['strafing', { vx: 1.3 }]]) { const P2 = { ...po, ...o }, st2 = (p2, n, P3 = P2) => { for (let k = 0; k < n; k++) { sc.updateMatrixWorld(true); woundUndo(p2, false); C.poseSoldier(p2, P3); } sc.updateMatrixWorld(true); };
      const a = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false), b = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false); sc.add(a.g); sc.add(b.g); st2(a, 40); st2(b, 40);
      woundStart(a, 'stomach', 0.25, 1, 1); st2(a, 27); st2(b, 27); const reach = at(a, 'LeftHand').distanceTo(at(b, 'LeftHand')); st2(a, 70); st2(b, 70);
      const back = Math.max(at(a, 'LeftHand').distanceTo(at(b, 'LeftHand')), at(a, 'Head').distanceTo(at(b, 'Head')), at(a, 'RightHand').distanceTo(at(b, 'RightHand')));
      const head0 = at(a, 'Head'), hip0 = at(a, 'Hips'); st2(a, 20, { ...po, crouch: o.crouch || 0 }); const head1 = at(a, 'Head'); woundStart(a, 'chest', 0.25, 1, 1); collapseStart(a, T.collapse); st2(a, 27, { ...po, crouch: o.crouch || 0 }); const h1 = at(a, 'Head'); st2(a, 30, { ...po, crouch: o.crouch || 0 }); const h2 = at(a, 'Head'), tilt = Math.atan2(Math.hypot(h2.x - at(a, 'Hips').x, 0), h2.y - at(a, 'Hips').y);
      if (!(reach > 0.1) || !(back < 0.01) || !(h2.distanceTo(h1) < 0.03) || !(tilt < 0.6) || !(h2.y > 0.45) || !(h2.y < head1.y - 0.04) || low(a) < -0.03) fine = false; void head0;
      poses.push(`${name}: back to ${(back * 1000).toFixed(1)} mm of an unhit twin; going down the head ends ${(h2.y * 100).toFixed(0)} cm up, leaning ${(tilt * 57.3).toFixed(0)} deg, moving ${(h2.distanceTo(h1) * 1000).toFixed(0)} mm in the half second after`); void hip0; }
    check('crouched, walking, backing off, strafing: the hand goes and comes back, and the collapse ends folded and upright over the feet, not rolled over', fine, poses.join('; '));
    { const a = mk(), b = mk(); woundStart(a, 'chest', 0, 1, 1); collapseStart(a, T.collapse); step(a, 12); a.wound.fd = 0; a.wound.t = 9; step(a, 1); step(b, 13);
      check('a collapse called off (he is alive again) leaves the body as it was', at(a, 'Hips').distanceTo(at(b, 'Hips')) < 0.005 && at(a, 'Head').distanceTo(at(b, 'Head')) < 0.01, `hips ${(at(a, 'Hips').distanceTo(at(b, 'Hips')) * 1000).toFixed(1)} mm, head ${(at(a, 'Head').distanceTo(at(b, 'Head')) * 1000).toFixed(1)} mm from an unhit twin`); }
  }
  const src = readFileSync(new URL('game.js', K), 'utf8'), ch = readFileSync(new URL('chars.js', K), 'utf8'), body = String(woundPose) + String(woundStart).replace(/r\.wound = \{[^}]*\}/, '') + String(collapseStart);
  check('prone and kneeling over the bomb are left alone', (() => { const a = mk(); woundStart(a, 'chest', 0, 1, 1); a.kneel = 1; const q = a.bones.LeftArm.quaternion.clone(); woundPose(a, DT, () => { throw new Error('posed'); }, () => { throw new Error('posed'); }); return a.bones.LeftArm.quaternion.equals(q) && a.wound.t > 0; })());
  check('posing a hit body makes no objects (scratch vectors only)', !/\bnew \w|=> |\{ \w+: /.test(body));
  check('chars.js calls it once, after its own posing; the game takes the extra turns off before it poses the body again', (ch.match(/woundPose\(/g) || []).length === 1 && ch.indexOf('woundPose(r, dt, ik2, turnWorld, rotateWorld)') > ch.indexOf('last word on the head') && /if \(r\.wound\) woundUndo\(r, po\.dead\);[^\n]*\n\s*poseSoldier\(r, po\); \}/.test(src));
  check('a boss and the club level get none of it; a head hit, a blast and fire kill at once as before', /const plainBody = \(id\) => hurtOn\(\) && !\(st\.roster\.get\(id\) \|\| \{\}\)\.boss/.test(src) && /hurtOn = \(\) => mapId !== 'club'/.test(src) && /plainBody\(data\.vid\) && data\.vid !== myId && !data\.head && !boom && !fire/.test(src));
  check('the body is let go only when the collapse is over, and only where a ragdoll is free to take it', /dead: r\.dieT && r\.dieT >= \(r\.collapse \|\| 0\) \? 1 : 0/.test(src) && /RS\.active < RS\.cap/.test(src));
  check('voices of the hit: one at a time, none under reduced violence or with Hit effects off', /if \(!painVoice\(S\) \|\| now - voiceAt < 140\) return/.test(src));
}
