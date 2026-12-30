import { check } from './env.mjs';
const { GraphicsSettingsManager, TIERS } = await import(new URL('../../kysgo/graphics.js', import.meta.url));

export default async function () {
  console.log('graphics: Auto remembers a step up it earned');
  const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', hardwareConcurrency: 6, maxTouchPoints: 5 };
  localStorage._d.clear();
  const a = new GraphicsSettingsManager(0, { navigator: iphone });
  check('an iPhone on iOS 17 starts Auto on High', a.tier === 'high', a.tier);
  a.rememberHeadroom();
  const b = new GraphicsSettingsManager(0, { navigator: iphone });
  check('after holding 60 fps there, the next match starts one tier up (was: dropped to Performance)', b.tier === 'ultra', b.tier);
  check('and it still steps down from there if it cannot hold it', b.stepDown() && b.tier === 'high' && new GraphicsSettingsManager(0, { navigator: iphone }).tier === 'high');
  localStorage._d.clear(); localStorage.setItem('cs:autoq', '2');
  const pc = new GraphicsSettingsManager(0, { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', hardwareConcurrency: 12, deviceMemory: 8 } });
  check('a desktop never starts Auto on Ultra by itself', pc.tier !== 'ultra', pc.tier);
  localStorage._d.clear();
  for (const [q, want] of [[0.5, 'potato'], [0.75, 'low'], [1, 'medium'], [1.5, 'high'], [2, 'ultra']]) { const g = new GraphicsSettingsManager(q, { navigator: { userAgent: 'x', hardwareConcurrency: 8 } }); if (g.tier !== want || g.auto) { check(`a fixed setting of ${q} is ${want}`, false, g.tier); return; } }
  check('all five tiers can be picked as a fixed setting, Compatibility included', TIERS.length === 5);
  localStorage._d.clear();
}
