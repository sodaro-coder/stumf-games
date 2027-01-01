// Icons and iPhone launch screens for the installed app, drawn here (no outside artwork): the orange crosshair and the
// KYS:GO word on the game's dark background. Run from a folder whose node_modules has @napi-rs/canvas (the harness):
//   cd /home/claude/harness && node /home/claude/wt-NAME/tools/app/art.mjs /home/claude/wt-NAME/kysgo
// Writes kysgo/icon_192.png, icon_512.png (any), icon_maskable_512.png (safe zone), app/touch_180|167|152.png (iPhone /
// iPad Home Screen: opaque, square, iOS rounds the corners) and app/launch_<w>x<h>.png for every iPhone in LAUNCH
// (portrait and landscape). LAUNCH is also read by appshell.js to write the matching <link> tags.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { LAUNCH } from '../../kysgo/applaunch.js';
const { createCanvas, GlobalFonts } = createRequire(join(process.cwd(), 'x.js'))('@napi-rs/canvas');
const out = process.argv[2]; if (!out) { console.log('usage: node art.mjs <kysgo folder>'); process.exit(1); }
const BG = '#11151a', OR = '#ff9a3a', FONT = '"Inter Display", "Inter", "DejaVu Sans", sans-serif';
// the mark: a crosshair ring with four ticks, centred at (cx, cy) with radius r
function mark(g, cx, cy, r) {
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6); glow.addColorStop(0, 'rgba(255,140,40,.30)'); glow.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = glow; g.fillRect(cx - r * 1.7, cy - r * 1.7, r * 3.4, r * 3.4);
  g.strokeStyle = OR; g.lineCap = 'butt'; g.lineWidth = r * 0.13; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.lineWidth = r * 0.12; g.beginPath();
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { g.moveTo(cx + dx * r * 0.42, cy + dy * r * 0.42); g.lineTo(cx + dx * r * 1.32, cy + dy * r * 1.32); }
  g.stroke(); g.fillStyle = OR; g.beginPath(); g.arc(cx, cy, r * 0.075, 0, Math.PI * 2); g.fill();
}
function word(g, cx, y, px) {
  g.font = `900 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText('KYS:GO', cx, y + px * 0.05);
  g.fillStyle = '#f4f6f8'; g.fillText('KYS:GO', cx, y);
}
function bg(g, w, h) {
  g.fillStyle = BG; g.fillRect(0, 0, w, h);
  const v = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2); v.addColorStop(0, 'rgba(40,48,60,.55)'); v.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = v; g.fillRect(0, 0, w, h);
}
// an icon: the mark over the word, both inside `safe` (a fraction of the side: 0.6 keeps a maskable icon's word inside its 80% circle)
function icon(n, safe = 0.86) {
  const c = createCanvas(n, n), g = c.getContext('2d'); bg(g, n, n);
  const s = n * safe, top = (n - s) / 2, r = s * 0.25; mark(g, n / 2, top + s * 0.36, r); word(g, n / 2, top + s * 0.93, s * 0.205);
  return c.toBuffer('image/png');
}
function launch(w, h) {
  const c = createCanvas(w, h), g = c.getContext('2d'); bg(g, w, h);
  const m = Math.min(w, h), r = m * 0.11, land = w > h; mark(g, w / 2, h / 2 - m * (land ? 0.1 : 0.06), r); word(g, w / 2, h / 2 + m * (land ? 0.19 : 0.2), m * 0.085);
  return c.toBuffer('image/png');
}
mkdirSync(join(out, 'app'), { recursive: true });
writeFileSync(join(out, 'icon_192.png'), icon(192)); writeFileSync(join(out, 'icon_512.png'), icon(512)); writeFileSync(join(out, 'icon_maskable_512.png'), icon(512, 0.6));
for (const n of [180, 167, 152]) writeFileSync(join(out, `app/touch_${n}.png`), icon(n));
// the icons are drawn on an opaque background; their alpha channel is dropped too (iOS turns any transparency black)
for (const f of ['icon_192.png', 'icon_512.png', 'icon_maskable_512.png', 'app/touch_180.png', 'app/touch_167.png', 'app/touch_152.png']) try { execFileSync('convert', [join(out, f), '-background', BG, '-alpha', 'remove', '-alpha', 'off', 'PNG24:' + join(out, f)]); } catch (e) { /* kept with alpha */ }
let k = 0; const done = new Set();
for (const d of LAUNCH) for (const [w, h] of [[d.w * d.r, d.h * d.r], [d.h * d.r, d.w * d.r]]) { const f = `app/launch_${w}x${h}.png`; if (done.has(f)) continue; done.add(f); writeFileSync(join(out, f), launch(w, h)); k++;
  // 128 colours, no dither: 0.6-0.8 MB -> ~75 KB each; the only steps are one level apart in the dark glow (ImageMagick, when present)
  try { execFileSync('convert', [join(out, f), '+dither', '-colors', '128', 'PNG8:' + join(out, f)]); } catch (e) { /* kept full colour */ } }
console.log(`icons: 3 + 3 touch; launch screens: ${k}`);
