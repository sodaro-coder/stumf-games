// Story score, synthesised live (no audio files): a few moods the campaign switches between. Each mood is a loop of
// drums, bass and chords scheduled a little ahead of time on the Web Audio clock; switching crossfades. '' is silence,
// which the story uses on purpose for its worst moments.
//   heartbeat  a slow, muffled double thump (dying)
//   pulse      a low kick and a sub drone that waits (Wiener getting up)
//   action     driving kick, snare and a distorted bass ostinato (the killing spree, the ambush)
//   ricky      a lazy boom-bap beat with electric-piano chords (the walk)
//   tender     slow pad chords, no drums
//   dread      a low drone, a dissonant high whine, a far-off toll (the Reaper, the blizzard)
//   defiant    the tender chords over a steady kick: not triumph, just still standing
//   dad        an unsteady lurching bass, out of step (the father)
//   hold       the hold song: Brisket Family Brands' customer-care music, an original eight-bar tune (14 s) on a cheap
//              keyboard with a drum machine, heard through a phone speaker. It loops for ever, as hold music does.
//   holdlow    the same, quiet, under a whole level (The Wrong House)
//   hold2      the same out of two phones in one lap, one a breath behind the other (the long call)
//   tape       the whole song as it was recorded, once, not looped: the tune, the middle that was cut out of the hold
//              version (a small voice singing it, a little flat), the tune again. Tape hiss under it. Ends by itself.
//   credits    the cheerful one (the false ending)
const HOLD_TUNE = [76, 0, 79, 0, 76, 0, 72, 0, 69, 0, 72, 0, 76, 0, 0, 0, 77, 0, 76, 0, 74, 0, 72, 0, 74, 0, 0, 0, 67, 0, 71, 0,
  76, 0, 79, 0, 84, 0, 79, 0, 81, 0, 79, 0, 76, 0, 0, 0, 77, 0, 74, 0, 79, 0, 71, 0, 72, 0, 0, 0, 0, 0, 0, 0];
const HOLD_CHORDS = [[48, 55, 64], [45, 52, 60], [41, 53, 57], [43, 55, 59], [48, 55, 64], [45, 52, 60], [50, 57, 65, 43], [48, 55, 64]];   // one a bar (the seventh bar's last note is the G under its second half)
export const HOLD_SECONDS = 64 * (60 / 68.6 / 4);   // one time through: 14 s
const MOODS = {
  heartbeat: { bpm: 52, steps: 4, kick: [1, 0, 0.6, 0], sub: 41, subVol: 0.15 },
  pulse: { bpm: 70, steps: 8, kick: [1, 0, 0, 0, 0.7, 0, 0, 0], sub: 41, subVol: 0.22, bass: [41, 0, 0, 0, 41, 0, 0, 0] },
  action: { bpm: 138, steps: 16, kick: [1, 0, 0, 0, 1, 0, 0, 0.5, 1, 0, 0, 0, 1, 0, 0.6, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0.4], hat: 0.3, bass: [41, 41, 0, 41, 44, 0, 41, 0, 39, 39, 0, 39, 46, 0, 44, 0], dist: true },
  ricky: { bpm: 84, steps: 16, kick: [1, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: 0.18, swing: 0.12, chords: [[60, 63, 67, 70], [58, 62, 65, 68]], chordEvery: 16, keys: true },
  tender: { bpm: 60, steps: 8, chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 60]], chordEvery: 8, pad: true },
  dread: { bpm: 40, steps: 8, drone: [33, 34], whine: 0.04, toll: [1, 0, 0, 0, 0, 0, 0, 0] },
  defiant: { bpm: 72, steps: 8, kick: [1, 0, 0, 0, 1, 0, 0, 0], chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], chordEvery: 8, pad: true },
  // the tune, in eighth notes (0: rest). Eight bars: C, Am, F, G, C, Am, Dm-G, C. Written for this game.
  hold: { bpm: 68.6, steps: 64, phone: 1, vol: 0.5, lead: HOLD_TUNE, comp: HOLD_CHORDS, tick: 1 },
  holdlow: { bpm: 68.6, steps: 64, phone: 1, vol: 0.2, lead: HOLD_TUNE, comp: HOLD_CHORDS, tick: 1 },
  hold2: { bpm: 68.6, steps: 64, phone: 2, vol: 0.5, lead: HOLD_TUNE, comp: HOLD_CHORDS, tick: 1 },
  tape: { bpm: 68.6, steps: 64, vol: 0.6, lead: HOLD_TUNE, comp: HOLD_CHORDS, tick: 1, form: ['keys', 'sung', 'keys'], hiss: 0.012 },
  credits: { bpm: 116, steps: 16, kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.5, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: 0.22, bass: [48, 0, 48, 0, 53, 0, 53, 0, 55, 0, 55, 0, 48, 0, 55, 0], chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], chordEvery: 8, keys: true },
  dad: { bpm: 96, steps: 12, kick: [1, 0, 0, 0, 0.8, 0, 0, 0, 0, 1, 0, 0], bass: [36, 0, 0, 37, 0, 0, 36, 0, 0, 34, 0, 0], drunk: 0.05 },
};
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function makeMusic(audio) {
  let cur = '', bus = null, next = 0, step = 0, timer = 0, chord = 0, duckG = null, duckK = 0, hissN = null, endAt = 0;
  const ctx = () => audio.ctx && audio.ctx();
  function stopBus(b) { if (!b) return; const c = ctx(); try { b.gain.cancelScheduledValues(c.currentTime); b.gain.setTargetAtTime(0, c.currentTime, 0.6); setTimeout(() => { try { b.disconnect(); } catch (e) { /* gone */ } }, 3000); } catch (e) { /* closed */ } }
  function voice(c, out, type, f, t, dur, vol, attack = 0.005) {
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  function noise(c, out, t, dur, vol, freq, type) {
    const len = Math.ceil(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t);
  }
  // a small voice singing "la": a sawtooth through two vowel bands, a little vibrato, and a little flat (he was six)
  function sing(c, out, f, t, dur, vol) {
    const o = c.createOscillator(), g = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), l = c.createOscillator(), lg = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.982, t); l.frequency.value = 5.5; lg.gain.value = f * 0.012; l.connect(lg); lg.connect(o.frequency);
    f1.type = 'bandpass'; f1.frequency.value = 950; f1.Q.value = 4; f2.type = 'bandpass'; f2.frequency.value = 1650; f2.Q.value = 6;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.06); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(out); o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  }
  function tick() {
    const c = ctx(); if (!c || !cur || !bus) return;
    const M = MOODS[cur], spb = 60 / M.bpm / 4;   // seconds per 16th
    if (endAt) { if (c.currentTime > endAt) api.set(''); return; }   // played once: it has ended, and the silence after it is the story's
    [next, step] = catchUp(next, step, c.currentTime, spb);
    while (next < c.currentTime + 0.25) {
      if (M.form && step >= M.steps * M.form.length) { endAt = next + 2; return; }
      const i = step % M.steps, t = next + (M.swing && i % 2 ? spb * M.swing : 0) + (M.drunk ? (Math.random() - 0.5) * M.drunk : 0);
      if (M.lead) {   // the hold song: a thin keyboard lead, a chord a bar, a bass on one and three, a drum machine's tick and tock
        const part = M.form ? M.form[Math.floor(step / M.steps)] : 'keys', n = M.lead[i], ch = M.comp[i >> 3];
        if (n && part === 'sung') sing(c, bus, hz(n - 12), t, spb * 1.9, 0.16);
        else if (n) { voice(c, bus, 'square', hz(n), t, spb * 1.7, 0.05, 0.01); voice(c, bus, 'triangle', hz(n) * 1.004, t, spb * 1.7, 0.06, 0.01); }
        if (i % 8 === 0) for (const k of ch.slice(0, 3)) voice(c, bus, 'triangle', hz(k + 12), t, spb * 7.6, part === 'sung' ? 0.03 : 0.022, 0.02);
        if (i % 4 === 0) voice(c, bus, 'sine', hz((i % 8 === 4 && ch[3]) || ch[0]), t, spb * 3.2, 0.09, 0.01);
        if (M.tick && i % 2 === 0) noise(c, bus, t, 0.03, i % 4 === 2 ? 0.07 : 0.04, i % 4 === 2 ? 2600 : 6500, i % 4 === 2 ? 'bandpass' : 'highpass');
      }
      if (M.kick && M.kick[i]) { const o = voice(c, bus, 'sine', 120, t, 0.32, 0.55 * M.kick[i]); o.frequency.exponentialRampToValueAtTime(cur === 'heartbeat' ? 38 : 44, t + 0.18); }
      if (M.snare && M.snare[i]) { noise(c, bus, t, 0.16, 0.22 * M.snare[i], 1800, 'bandpass'); voice(c, bus, 'triangle', 190, t, 0.1, 0.1); }
      if (M.hat && i % 2 === 0) noise(c, bus, t, 0.04, M.hat * 0.3, 8000, 'highpass');
      if (M.bass && M.bass[i]) { const o = voice(c, bus, M.dist ? 'sawtooth' : 'triangle', hz(M.bass[i]), t, spb * 1.8, M.dist ? 0.1 : 0.16); void o; }
      if (M.sub && i === 0) voice(c, bus, 'sine', hz(M.sub), t, spb * M.steps * 0.95, M.subVol, 0.4);
      if (M.chords && i % M.chordEvery === 0) { const ch = M.chords[chord++ % M.chords.length], len = spb * M.chordEvery * 1.05; for (const n of ch) voice(c, bus, M.keys ? 'sine' : 'triangle', hz(n), t, len, M.keys ? 0.05 : 0.04, M.pad ? 0.8 : 0.01); }
      if (M.drone && i === 0) for (const n of M.drone) voice(c, bus, 'sawtooth', hz(n), t, spb * M.steps * 1.02, 0.035, 1.2);
      if (M.whine && i === 0) voice(c, bus, 'sine', hz(88) * (1 + Math.random() * 0.01), t, spb * M.steps, M.whine, 2);
      if (M.toll && M.toll[i]) { voice(c, bus, 'sine', hz(45), t, 4, 0.12, 0.01); voice(c, bus, 'sine', hz(57.3), t, 3, 0.05, 0.01); }
      next += spb; step++;
    }
  }
  const api = {
    get mood() { return cur; },
    set(mood) {
      mood = MOODS[mood] ? mood : '';
      if (mood === cur) return;
      const c = ctx(); stopBus(bus); bus = null; cur = mood; endAt = 0; if (hissN) { try { hissN.stop(); } catch (e) { /* ended */ } hissN = null; }
      if (!mood || !c) { if (timer) { clearInterval(timer); timer = 0; } return; }   // silence: no timer left ticking
      if (!duckG) { duckG = c.createGain(); duckG.gain.value = 1 - duckK; duckG.connect(audio.bus()); }
      const M = MOODS[mood], vol = M.vol || 0.55;
      bus = c.createGain(); bus.gain.value = 0.0001; bus.gain.setTargetAtTime(vol, c.currentTime, M.lead ? 0.15 : 0.8);
      if (M.phone) {   // through a phone's speaker: no bass, no air. Two phones: the second a breath late and a shade sharp, to the other side
        const ph = (delay, pan, f) => { const bp = c.createBiquadFilter(), hp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 0.8; hp.type = 'highpass'; hp.frequency.value = 420;
          let n = bus; if (delay) { const d = c.createDelay(0.2); d.delayTime.value = delay; bus.connect(d); n = d; } n.connect(hp); hp.connect(bp);
          if (c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = pan; bp.connect(sp); sp.connect(duckG); } else bp.connect(duckG); };
        if (M.phone > 1) { ph(0, -0.45, 1700); ph(0.07, 0.45, 2100); } else ph(0, 0, 1800);
      } else bus.connect(duckG);
      if (M.hiss) { const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let k = 0; k < len; k++) d[k] = Math.random() * 2 - 1; const g = c.createGain(); g.gain.value = M.hiss; hissN = c.createBufferSource(); hissN.buffer = b; hissN.loop = true; hissN.connect(g); g.connect(bus); hissN.start(); }   // tape hiss
      next = c.currentTime + 0.05; step = 0; chord = 0;
      if (!timer) timer = setInterval(tick, 90);
    },
    // the score drops for a moment (a kill up close, the quiet after the last one falls: hurt.js) and comes back by itself: k 0 full .. 1 silent
    duck(k) { k = Math.max(0, Math.min(0.9, +k || 0)); if (Math.abs(k - duckK) < 0.01 && !(k === 0 && duckK !== 0)) return; duckK = k; const c = ctx(); if (c && duckG) { try { duckG.gain.setTargetAtTime(1 - k, c.currentTime, 0.12); } catch (e) { /* closed */ } } },
    stop() { stopBus(bus); bus = null; cur = ''; if (hissN) { try { hissN.stop(); } catch (e) { /* ended */ } hissN = null; } if (timer) { clearInterval(timer); timer = 0; } },
  };
  return api;
}

// After the tab was in the background the browser slows timers to once a second or less, and the schedule falls behind
// the audio clock. The missed steps are skipped (the beat keeps its place) instead of all sounding at once.
export function catchUp(next, step, now, spb) {
  if (next >= now - 0.1) return [next, step];
  const missed = Math.ceil((now - next) / spb);
  return [next + missed * spb, step + missed];
}
