import { frame, fakeClock, check } from './env.mjs';
const E = await import('../../sdk/engine.js');

export default async function () {
  console.log('engine: input survives frames with no logic step (90/120 Hz screens)');
  for (const hold of [false, true]) {
    fakeClock(true);
    let seenTaps = 0, look = 0, steps = 0;
    const t = E.input.touch; if (!t.tapped) t.tapped = new Set();
    const h = E.loop(() => { steps++; if (t.tapped.has('fire')) seenTaps++; look += t.look.dx; t.look.dx = 0; t.tapped.clear(); }, () => {}, 60, { holdInput: hold });
    frame(0);
    // 120 Hz for 2 s: every frame a pad adds 1 unit of look, and on every 10th frame the player taps fire
    for (let i = 0; i < 240; i++) { t.look.dx += 1; if (i % 10 === 0) t.tapped.add('fire'); frame(1000 / 120); }
    h.stop(); fakeClock(false);
    if (hold) { check('held: all 24 taps reach the logic', seenTaps === 24, `${seenTaps}/24`); check('held: all 240 look units reach the logic', Math.abs(look - 240) < 1.5, `${look}/240`); }
    else check('old behaviour (other games): about half is dropped at 120 Hz', seenTaps < 20 && look < 200, `${seenTaps}/24 taps, ${look}/240 look`);
    check('logic still runs at 60 Hz', Math.abs(steps - 120) <= 2, `${steps} steps in 2 s`);
  }

  console.log('engine: render scale comes back up after a slow spell');
  {
    let scale = 0; const gov = E.qualityGovernor((s) => { scale = s; }, { start: 1, max: 1, min: 0.45, targetMs: 17.5 });
    const run = (sec, ms) => { for (let tt = 0; tt < sec; tt += ms / 1000) gov(ms / 1000); };
    run(12, 25);                         // 40 fps for 12 s
    const low = scale; check('drops when frames are slow', low < 1, `scale ${low.toFixed(2)}`);
    run(120, 16.7);                      // steady vsynced 60 fps for 2 min
    check('returns to full resolution at a steady 60 fps', Math.abs(scale - 1) < 1e-6, `scale ${scale.toFixed(2)}`);
  }
  {
    // a device that can only hold 60 fps up to scale 0.8: the governor must settle, not bounce up and down for ever
    let scale = 0, changes = 0; const gov = E.qualityGovernor((s) => { scale = s; changes++; }, { start: 1, max: 1, min: 0.45, targetMs: 17.5 });
    const cost = () => (scale > 0.8 + 1e-6 ? 33.3 : 16.7);
    for (let tt = 0; tt < 600; ) { const ms = cost(); gov(ms / 1000); tt += ms / 1000; }
    check('settles at what the device can hold', scale <= 0.8 + 1e-6 && scale >= 0.65, `scale ${scale.toFixed(2)}`);
    check('few resolution changes in 10 min (each one is a visible hitch)', changes <= 12, `${changes} changes`);
  }
}
