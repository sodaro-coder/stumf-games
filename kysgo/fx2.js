// Combat effects: what bullets, blades, grenades and fire leave behind. Everything is pooled (fixed-size rings of
// meshes and sprites, the oldest reused), textures are painted once on small canvases, and no light is ever added or
// removed at runtime (one muzzle light and one blast light live in the scene from the start, so no shader recompiles).
//
//   bullet holes per material (concrete crater + cracks, flaked plaster, brick, splintered wood, bright dented metal,
//   starred glass, chipped tile, a hole in cloth, a divot in soil or sand: SURFACE below) with the dust, the pieces and
//   the sound that match, all marks one draw call; sparks that ricochet off metal; blood that sprays in the shot's direction
//   and splats on whatever is behind the victim (drying darker over a minute); a pool spreading under the dead; HE
//   shrapnel sparks that bounce off the floor, a flash and a scorch mark; smoke that fills the room it lands in (it
//   floods the floor cells around it and stops at walls), that bullets punch holes through and blasts push away; fire
//   that runs over the ground and down slopes; ripples in water; barrel smoke after a burst; dropped magazines; knife
//   gouges on walls.
import * as THREE from '../sdk/three.module.min.js';
import { litPatch, LIGHT, MATS } from './world.js';
import { loadGLB, modelManifest } from './glb.js';

const rnd = (a, b) => a + Math.random() * (b - a);
function canvasTex(size, paint) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); paint(g, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// ---- painted textures ----
// What a round, a blade or a blast leaves on a surface. Each is painted into its own cell of ONE atlas (4 x 4 cells of
// 128 px, the scorch mark a 2 x 2 block), so every mark in the game is one instanced draw call whatever it landed on.
// All of them fade to nothing before the cell's edge: a far-off mip never shows the neighbour.
const radial = (g, s, r, stops) => { const c = s / 2, gr = g.createRadialGradient(c, c, 1, c, c, r); for (const [k, col] of stops) gr.addColorStop(k, col); g.fillStyle = gr; g.fillRect(0, 0, s, s); };
const cracksOut = (g, c, n, r0, steps, lo, hi, wob = 0.5) => { for (let k = 0; k < n; k++) { let a = Math.random() * 6.28, x = c + Math.cos(a) * r0, y = c + Math.sin(a) * r0; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < steps; j++) { a += rnd(-wob, wob); x += Math.cos(a) * rnd(lo, hi); y += Math.sin(a) * rnd(lo, hi); g.lineTo(x, y); } g.stroke(); } };
const paintMark = {
  concrete(g, s) {   // a crater: dark core, a paler ring of broken stone, hairline cracks running out
    radial(g, s, s / 2 * 0.95, [[0, 'rgba(10,9,8,1)'], [0.16, 'rgba(25,23,20,.95)'], [0.3, 'rgba(90,86,80,.75)'], [0.55, 'rgba(150,146,138,.35)'], [1, 'rgba(160,156,150,0)']]);
    g.strokeStyle = 'rgba(30,28,25,.7)'; g.lineWidth = 1.2; cracksOut(g, s / 2, 7, 0, 5, 5, 11);
  },
  plaster(g, s) {   // the skin knocked off in a flake: a ragged pale edge of fresh plaster round the darker wall under it, a small hole
    const c = s / 2; g.fillStyle = 'rgba(236,228,206,.9)'; blob(g, c, c, 33, 0.3, 7); g.fillStyle = 'rgba(120,112,98,.95)'; blob(g, c + 1, c + 1, 26, 0.34, 7);
    g.fillStyle = 'rgba(92,86,76,.9)'; blob(g, c, c, 15, 0.3, 6); g.fillStyle = 'rgba(14,12,10,1)'; blob(g, c, c, 6, 0.25, 5);
    g.strokeStyle = 'rgba(60,54,46,.55)'; g.lineWidth = 1; cracksOut(g, c, 4, 30, 3, 4, 8, 0.4);
  },
  brick(g, s) {   // fired clay: a red-brown crater with a dusting of brick powder round it
    radial(g, s, s / 2 * 0.9, [[0, 'rgba(14,8,6,1)'], [0.17, 'rgba(48,22,16,.95)'], [0.33, 'rgba(150,74,52,.8)'], [0.6, 'rgba(186,112,86,.35)'], [1, 'rgba(190,120,96,0)']]);
    g.strokeStyle = 'rgba(52,24,18,.65)'; g.lineWidth = 1.3; cracksOut(g, s / 2, 5, 3, 4, 4, 9);
    for (let k = 0; k < 26; k++) { const a = rnd(0, 6.28), d = rnd(18, 46); g.fillStyle = `rgba(${rnd(150, 200) | 0},${rnd(80, 120) | 0},${rnd(60, 90) | 0},${rnd(0.3, 0.7)})`; g.fillRect(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, rnd(1, 3), rnd(1, 3)); }
  },
  metal(g, s) {   // a dent: the paint gone in a bright ring round a dark dimple
    radial(g, s, s / 2 * 0.6, [[0, 'rgba(20,20,22,1)'], [0.25, 'rgba(40,40,44,.9)'], [0.32, 'rgba(235,235,230,.95)'], [0.55, 'rgba(200,200,195,.5)'], [1, 'rgba(180,180,175,0)']]);
  },
  wood(g, s) {   // a dark hole with the grain torn up round it: pale splinters and dark splits, longer along the grain
    const c = s / 2; g.fillStyle = 'rgba(18,10,4,1)'; g.beginPath(); g.ellipse(c, c, 9, 7, 0, 0, 6.28); g.fill();
    for (let k = 0; k < 14; k++) { const a = Math.random() * 6.28, L = rnd(12, 30); g.strokeStyle = k % 2 ? 'rgba(220,180,120,.85)' : 'rgba(60,35,15,.8)'; g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(c + Math.cos(a) * 6, c + Math.sin(a) * 6); g.lineTo(c + Math.cos(a) * L, c + Math.sin(a) * L * 0.6); g.stroke(); }
  },
  glass(g, s) {   // a bullet hole in a pane: a clean hole, a frosted crushed ring, straight cracks running out, a few rings joining them
    const c = s / 2; radial(g, s, 22, [[0, 'rgba(8,10,12,.95)'], [0.2, 'rgba(8,10,12,.9)'], [0.27, 'rgba(244,250,255,.95)'], [0.6, 'rgba(226,240,250,.5)'], [1, 'rgba(226,240,250,0)']]);
    // every crack is drawn twice, a dark line with a bright one beside it: a crack catches the light on one edge and
    // shades the other, so it shows against a bright room as well as a dark one (white alone vanished on a pale wall)
    const ang = []; for (let k = 0; k < 11; k++) ang.push(k / 11 * 6.28 + rnd(-0.2, 0.2));
    const ray = (a, L) => { const b = a + rnd(-0.06, 0.06); for (const [col, w, o] of [['rgba(18,26,32,.7)', 1.6, 0.9], ['rgba(244,250,255,.95)', 1.0, 0]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(c + Math.cos(a) * 6 + o, c + Math.sin(a) * 6 + o); g.lineTo(c + Math.cos(b) * L + o, c + Math.sin(b) * L + o); g.stroke(); } };
    for (const a of ang) ray(a, rnd(30, 58));
    for (const rr of [16, 27, 40]) for (let k = 0; k < ang.length; k++) { if (Math.random() < 0.45) continue; const a0 = ang[k], a1 = ang[(k + 1) % ang.length] + (k === ang.length - 1 ? 6.28 : 0), r1 = rr + rnd(-3, 3);
      for (const [col, w, o] of [['rgba(18,26,32,.55)', 1.3, 0.8], ['rgba(244,250,255,.75)', 0.8, 0]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(c + Math.cos(a0) * r1 + o, c + Math.sin(a0) * r1 + o); g.lineTo(c + Math.cos(a1) * r1 + o, c + Math.sin(a1) * r1 + o); g.stroke(); } }
  },
  crack(g, s) {   // a pane that has taken several rounds: long cracks from edge to edge, no hole of its own (laid over the whole pane)
    const c = s / 2, paths = [];
    for (let k = 0; k < 9; k++) { let a = k / 9 * 6.28 + rnd(-0.3, 0.3), x = c + rnd(-8, 8), y = c + rnd(-8, 8); const p = [[x, y]]; for (let j = 0; j < 6; j++) { a += rnd(-0.35, 0.35); x += Math.cos(a) * rnd(7, 11); y += Math.sin(a) * rnd(7, 11); p.push([x, y]); if (j === 2 && Math.random() < 0.6) { const b = a + rnd(0.5, 0.9) * (Math.random() < 0.5 ? -1 : 1); paths.push([[x, y], [x + Math.cos(b) * rnd(8, 16), y + Math.sin(b) * rnd(8, 16)]]); } } paths.push(p); }
    for (const [col, w, o] of [['rgba(18,26,32,.6)', 1.5, 0.9], ['rgba(244,250,255,.85)', 0.9, 0]]) { g.strokeStyle = col; g.lineWidth = w; for (const p of paths) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x + o, y + o) : g.moveTo(x + o, y + o))); g.stroke(); } }   // (dark beside bright, as the bullet hole's cracks)
    radial(g, s, s / 2, [[0, 'rgba(230,242,250,.16)'], [0.7, 'rgba(230,242,250,.08)'], [1, 'rgba(230,242,250,0)']]);
  },
  dirt(g, s) {   // a divot in soil: dark turned earth, clods thrown round it
    radial(g, s, s / 2 * 0.9, [[0, 'rgba(24,17,11,.9)'], [0.35, 'rgba(52,38,25,.6)'], [0.7, 'rgba(70,52,36,.25)'], [1, 'rgba(70,52,36,0)']]);
    for (let k = 0; k < 22; k++) { const a = rnd(0, 6.28), d = rnd(10, 44); g.fillStyle = `rgba(${rnd(30, 60) | 0},${rnd(22, 42) | 0},${rnd(14, 26) | 0},${rnd(0.4, 0.8)})`; g.beginPath(); g.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, rnd(1, 3.2), 0, 6.28); g.fill(); }
  },
  sand(g, s) { radial(g, s, s / 2, [[0, 'rgba(40,32,22,.8)'], [0.4, 'rgba(70,58,40,.45)'], [1, 'rgba(80,66,46,0)']]); },   // a soft pock that the grains have half filled again
  cloth(g, s) {   // a small hole punched through fabric: frayed threads, the pile pressed dark round it
    const c = s / 2; radial(g, s, 30, [[0, 'rgba(6,5,5,1)'], [0.3, 'rgba(10,8,8,.9)'], [0.5, 'rgba(26,20,20,.45)'], [1, 'rgba(26,20,20,0)']]);
    g.lineWidth = 0.9; for (let k = 0; k < 16; k++) { const a = rnd(0, 6.28); g.strokeStyle = k % 2 ? 'rgba(210,200,190,.55)' : 'rgba(20,16,16,.7)'; g.beginPath(); g.moveTo(c + Math.cos(a) * 8, c + Math.sin(a) * 8); g.quadraticCurveTo(c + Math.cos(a + 0.3) * 14, c + Math.sin(a + 0.3) * 14, c + Math.cos(a + rnd(-0.3, 0.3)) * rnd(15, 24), c + Math.sin(a + rnd(-0.3, 0.3)) * rnd(15, 24)); g.stroke(); }
  },
  tile(g, s) {   // glazed ceramic: the glaze spalled off in a pale chip, a dark hole, a few long straight cracks
    const c = s / 2; g.fillStyle = 'rgba(232,230,222,.85)'; blob(g, c, c, 24, 0.22, 6); g.fillStyle = 'rgba(150,140,128,.9)'; blob(g, c, c, 17, 0.3, 6); g.fillStyle = 'rgba(14,12,11,1)'; blob(g, c, c, 7, 0.25, 5);
    g.strokeStyle = 'rgba(32,30,28,.75)'; g.lineWidth = 1.1; for (let k = 0; k < 4; k++) { const a = rnd(0, 6.28), L = rnd(34, 58); g.beginPath(); g.moveTo(c + Math.cos(a) * 14, c + Math.sin(a) * 14); g.lineTo(c + Math.cos(a) * L, c + Math.sin(a) * L); g.stroke(); }
  },
  gouge(g, s) {   // a knife scrape: a long bright-edged groove
    g.fillStyle = 'rgba(25,22,20,.9)'; g.beginPath(); g.ellipse(s / 2, s / 2, s * 0.46, 3, 0, 0, 6.28); g.fill();
    g.fillStyle = 'rgba(210,205,195,.7)'; g.beginPath(); g.ellipse(s / 2, s / 2 - 3, s * 0.42, 1.2, 0, 0, 6.28); g.fill();
  },
  scorch(g, s) {   // where a grenade went off: soot, darkest in the middle, streaked outwards
    const c = s / 2; radial(g, s, c, [[0, 'rgba(8,7,6,.95)'], [0.35, 'rgba(20,18,15,.75)'], [0.7, 'rgba(30,26,22,.3)'], [1, 'rgba(30,26,22,0)']]);
    g.strokeStyle = 'rgba(10,9,8,.6)'; for (let k = 0; k < 24; k++) { const a = Math.random() * 6.28; g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(c + Math.cos(a) * 30, c + Math.sin(a) * 30); g.lineTo(c + Math.cos(a) * rnd(70, 120), c + Math.sin(a) * rnd(70, 120)); g.stroke(); }
  },
};
// [column, row, cells across]; MARK_UV: the same as [u0, v0, size] in texture space (canvas row 0 is the top of the texture)
const MARK_CELL = { concrete: [0, 0, 1], plaster: [1, 0, 1], brick: [2, 0, 1], metal: [3, 0, 1], wood: [0, 1, 1], glass: [1, 1, 1], dirt: [2, 1, 1], sand: [3, 1, 1], cloth: [0, 2, 1], tile: [1, 2, 1], gouge: [0, 3, 1], crack: [1, 3, 1], scorch: [2, 2, 2] };
export const MARK_UV = Object.fromEntries(Object.entries(MARK_CELL).map(([k, [cx, cy, n]]) => [k, [cx / 4, 1 - (cy + n) / 4, n / 4]]));
const markAtlas = () => canvasTex(512, (g) => { for (const [k, [cx, cy, n]] of Object.entries(MARK_CELL)) { g.save(); g.translate(cx * 128, cy * 128); g.beginPath(); g.rect(0, 0, n * 128, n * 128); g.clip(); paintMark[k](g, n * 128); g.restore(); } });
const splatTex = () => canvasTex(256, (g, s) => {   // a high-velocity spatter: a dense centre, droplets and streaks outwards
  const c = s / 2; g.fillStyle = 'rgba(255,255,255,1)';
  for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(c + rnd(-14, 14), c + rnd(-10, 10), rnd(10, 26), rnd(8, 18), rnd(0, 3), 0, 6.28); g.fill(); }
  for (let k = 0; k < 70; k++) { const a = rnd(-0.9, 0.9), d = rnd(20, 120), r = rnd(1, 5) * (1 - d / 140); g.globalAlpha = rnd(0.6, 1); g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d * 0.7, Math.max(0.6, r), 0, 6.28); g.fill(); }
  for (let k = 0; k < 10; k++) { const a = rnd(-0.6, 0.6), d0 = rnd(25, 40), d1 = d0 + rnd(20, 60); g.globalAlpha = 0.8; g.lineWidth = rnd(1.5, 3.5); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(c + Math.cos(a) * d0, c + Math.sin(a) * d0 * 0.7); g.lineTo(c + Math.cos(a) * d1, c + Math.sin(a) * d1 * 0.7); g.stroke(); }
});
const poolTex = () => canvasTex(256, (g, s) => {   // a pool: lobes that ran into each other, a soft feathered edge, a darker rim where it thickens
  const c = s / 2; g.filter = 'blur(3px)';
  g.fillStyle = 'rgb(150,150,150)'; for (let k = 0; k < 12; k++) { g.beginPath(); g.ellipse(c + rnd(-30, 30), c + rnd(-30, 30), rnd(44, 72), rnd(38, 62), rnd(0, 3), 0, 6.28); g.fill(); }
  g.fillStyle = 'rgb(255,255,255)'; for (let k = 0; k < 12; k++) { g.beginPath(); g.ellipse(c + rnd(-26, 26), c + rnd(-26, 26), rnd(36, 62), rnd(30, 52), rnd(0, 3), 0, 6.28); g.fill(); }
  g.filter = 'none'; for (let k = 0; k < 18; k++) { g.fillStyle = 'rgba(255,255,255,.9)'; const a = rnd(0, 6.28), d = rnd(70, 100); g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, rnd(2, 6), 0, 6.28); g.fill(); }   // satellite drops
});
// Blood that reads as liquid (Medium and up): the textures carry the shape in G (a crisp, irregular edge: blood has
// surface tension, it doesn't feather) and the thickness in R (deepest inside, a rounded meniscus at the edge), which
// bumps the lighting so the sun and the sky slide over a wet, raised film. Colour comes from the material.
function liquidTex(w, h, paint, soften = 7) {
  const a = document.createElement('canvas'); a.width = w; a.height = h; const g = a.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; paint(g, w, h);
  const b = document.createElement('canvas'); b.width = w; b.height = h; const gb = b.getContext('2d'); gb.filter = `blur(${soften}px)`; gb.drawImage(a, 0, 0);
  const ga = document.createElement('canvas'); ga.width = w; ga.height = h; const gg = ga.getContext('2d'); gg.filter = 'blur(0.7px)'; gg.drawImage(a, 0, 0);
  const M = gg.getImageData(0, 0, w, h), H = gb.getImageData(0, 0, w, h);
  for (let i = 0; i < M.data.length; i += 4) { const m = M.data[i], hh = H.data[i]; M.data[i] = Math.min(255, Math.round(Math.pow(hh / 255, 0.6) * m)); M.data[i + 1] = m; M.data[i + 2] = 0; M.data[i + 3] = 255; }
  gg.filter = 'none'; gg.putImageData(M, 0, 0);
  const t = new THREE.CanvasTexture(ga); t.colorSpace = THREE.NoColorSpace; return t;
}
const blob = (g, cx, cy, r, k = 0.22, n = 7) => {   // an irregular closed outline (a few harmonics on a circle)
  const ph = Array.from({ length: n }, () => Math.random() * 6.28), am = Array.from({ length: n }, (_, j) => k * rnd(0.3, 1) / (j + 1));
  g.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * 6.283; let rr = 1; for (let j = 0; j < n; j++) rr += am[j] * Math.sin((j + 2) * a + ph[j]); const x = cx + Math.cos(a) * r * rr, y = cy + Math.sin(a) * r * rr; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.fill();
};
const poolLiquid = () => liquidTex(256, 256, (g, s) => {
  const c = s / 2; blob(g, c, c, s * 0.3, 0.28, 8);
  for (let k = 0; k < 5; k++) { const a = rnd(0, 6.28), d = rnd(20, 50); blob(g, c + Math.cos(a) * d, c + Math.sin(a) * d, rnd(16, 34), 0.3, 5); }   // lobes where it ran
  for (let k = 0; k < 3; k++) { const a = rnd(0, 6.28); g.lineWidth = rnd(5, 9); g.lineCap = 'round'; g.beginPath(); g.moveTo(c + Math.cos(a) * 60, c + Math.sin(a) * 60); g.quadraticCurveTo(c + Math.cos(a + 0.2) * 90, c + Math.sin(a + 0.2) * 90, c + Math.cos(a + 0.1) * rnd(100, 118), c + Math.sin(a + 0.1) * rnd(100, 118)); g.stroke(); }   // runnels
  for (let k = 0; k < 14; k++) { const a = rnd(0, 6.28), d = rnd(92, 120); g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, rnd(1.5, 4.5), 0, 6.28); g.fill(); }
}, 9);
const sprayLiquid = () => liquidTex(256, 256, (g, s) => {   // a shot's spray: a dense patch, then droplets stretched along the shot (+x) with tails
  const c = s / 2; blob(g, c - 40, c, 22, 0.35, 6);
  for (let k = 0; k < 60; k++) { const d = rnd(-10, 120), sp = rnd(-1, 1) * (12 + d * 0.35), r = Math.max(0.8, rnd(1, 5) * (1 - d / 160)), L = r * rnd(1.5, 4) * (0.5 + d / 80);
    g.beginPath(); g.ellipse(c - 40 + d, c + sp, L, r, 0, 0, 6.28); g.fill(); g.lineWidth = Math.max(0.6, r * 0.45); g.beginPath(); g.moveTo(c - 40 + d - L, c + sp); g.lineTo(c - 40 + d - L - rnd(4, 14), c + sp); g.stroke(); }
}, 4);
const dripLiquid = () => liquidTex(64, 256, (g, w, h) => {   // runs down a wall: a bead at the top, trails of different lengths ending in a drop
  blob(g, w / 2, 14, 12, 0.3, 5);
  for (let k = 0; k < 3; k++) { const x = w / 2 + rnd(-12, 12), L = rnd(0.45, 0.97) * h, lw = rnd(2.5, 5); g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, 14); g.bezierCurveTo(x + rnd(-3, 3), L * 0.4, x + rnd(-3, 3), L * 0.7, x + rnd(-2, 2), L - 6); g.stroke(); g.beginPath(); g.ellipse(x, L - 5, lw * 0.9, lw * 1.4, 0, 0, 6.28); g.fill(); }
}, 3);
const woundTex = () => canvasTex(128, (g, s) => {   // an entry wound in cloth: torn fabric, raw red meat, a black hole, blood soaking out and down
  const c = s / 2;
  g.fillStyle = 'rgba(40,3,3,.85)'; blob(g, c, c + 14, 30, 0.35, 6); g.fillStyle = 'rgba(40,3,3,.6)'; g.beginPath(); g.ellipse(c + 3, c + 44, 9, 18, 0, 0, 6.28); g.fill();   // soaked fabric, running down
  g.fillStyle = 'rgba(70,6,6,1)'; blob(g, c, c, 16, 0.4, 7);
  g.fillStyle = 'rgba(140,22,18,1)'; blob(g, c, c, 11, 0.45, 7);   // raw meat
  for (let k = 0; k < 9; k++) { const a = rnd(0, 6.28); g.fillStyle = k % 2 ? 'rgba(190,60,50,1)' : 'rgba(90,10,10,1)'; g.beginPath(); g.ellipse(c + Math.cos(a) * 8, c + Math.sin(a) * 8, rnd(1.5, 3.5), rnd(1, 2), a, 0, 6.28); g.fill(); }
  g.fillStyle = 'rgba(8,1,1,1)'; blob(g, c, c, 5, 0.3, 5);   // the hole
  g.strokeStyle = 'rgba(30,26,22,.9)'; g.lineWidth = 1.2; for (let k = 0; k < 10; k++) { const a = rnd(0, 6.28); g.beginPath(); g.moveTo(c + Math.cos(a) * 13, c + Math.sin(a) * 13); g.lineTo(c + Math.cos(a) * rnd(16, 22), c + Math.sin(a) * rnd(16, 22)); g.stroke(); }   // torn threads
});
const softTex = () => canvasTex(64, (g, s) => { const c = s / 2, gr = g.createRadialGradient(c, c, 1, c, c, c); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
const ringTex = () => canvasTex(128, (g, s) => { const c = s / 2; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.beginPath(); g.arc(c, c, c - 6, 0, 6.28); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 10; g.beginPath(); g.arc(c, c, c - 14, 0, 6.28); g.stroke(); });

// ---- what a round does to each kind of surface --------------------------------------------------------------------
// Every map material belongs to one class (one nobody listed is concrete); the class decides the mark left behind, the
// dust knocked out, the pieces that fly (how many, how fast, what shape), the sparks, and the sound. Bodies are 'flesh'
// (blood(), below) and never get a hole of this kind.
const MAT_CLASS = { concrete: 'concrete', asphalt: 'concrete', rock: 'concrete', trim: 'concrete', sill: 'concrete',
  plaster: 'plaster', sandwall: 'plaster', yellow: 'plaster', green: 'plaster', brick: 'brick', roof: 'brick',
  metal: 'metal', cred: 'metal', cblue: 'metal', cgreen: 'metal', corange: 'metal', bus: 'metal', potty: 'metal', steel: 'metal',
  wood: 'wood', crate: 'wood', darkwood: 'wood', fence: 'wood', tile: 'tile', glass: 'glass', neon: 'glass',
  dirt: 'dirt', grass: 'dirt', sand: 'sand', snow: 'sand', carpet: 'cloth', velvet: 'cloth', cloth: 'cloth', water: 'water', lava: 'water', flesh: 'flesh' };
export const matClass = (m) => MAT_CLASS[m] || 'concrete';
export const softGround = (m) => { const c = matClass(m); return c === 'sand' || c === 'dirt' || c === 'cloth'; };   // blood soaks in instead of pooling
// size: the mark's width in metres; dust: the puff's colour (none: nothing powdery comes off) and size; chips: the
// pieces' colours, n how many, v their speed, chip their size, stretch their shape (5 a splinter, 0.3 a flake), glow:
// they are sparks; sparks: streaks thrown off the face; tint: take the wall's own colour for the dust and the first chip
export const SURFACE = {
  concrete: { size: [0.08, 0.12], dust: '#a9a69e', puff: 0.14, chips: ['#9a9a96', '#c8c8c0', '#6a6a66'], n: 6, v: 1.6, chip: 0.018, sparks: 1, tint: 1, snd: 'stone' },
  plaster: { size: [0.12, 0.17], dust: '#ddd3bd', puff: 0.2, chips: ['#e6dcc4', '#cbbf9f', '#8a8272'], n: 7, v: 1.4, chip: 0.022, stretch: 0.3, sparks: 0, tint: 1, snd: 'stone' },
  brick: { size: [0.09, 0.13], dust: '#b46a4c', puff: 0.17, chips: ['#9a4f38', '#c0745a', '#6e3626'], n: 6, v: 1.7, chip: 0.02, sparks: 0, tint: 1, snd: 'stone' },
  metal: { size: [0.05, 0.07], dust: null, chips: ['#fff3c0', '#ffd27a', '#ffffff'], n: 5, v: 3.2, chip: 0.011, glow: true, life: 0.22, sparks: 10, snd: 'metal' },
  wood: { size: [0.1, 0.14], dust: '#c9a878', puff: 0.09, chips: ['#d8b07a', '#8a5a2a', '#5a3a1a'], n: 7, v: 2.0, chip: 0.011, stretch: 5, sparks: 0, snd: 'wood' },
  glass: { size: [0.18, 0.26], dust: null, chips: ['#e6f6ff', '#a8c8d8', '#ffffff'], n: 8, v: 2.4, chip: 0.016, stretch: 0.25, sparks: 0, snd: 'glass' },
  tile: { size: [0.11, 0.15], dust: '#e2e2de', puff: 0.1, chips: ['#f0f0ec', '#c8c8c4', '#8c8c88'], n: 6, v: 2.2, chip: 0.016, stretch: 0.3, sparks: 1, tint: 1, snd: 'tile' },
  dirt: { size: [0.16, 0.22], dust: '#7a5e44', puff: 0.2, chips: ['#6e5238', '#8a6a4a', '#4a3828'], n: 6, v: 1.3, up: 1.2, chip: 0.022, sparks: 0, tint: 2, snd: 'dirt' },
  sand: { size: [0.16, 0.24], dust: '#d8c49a', puff: 0.26, chips: ['#d8c49a', '#c8b07a', '#e8d8b0'], n: 5, v: 1.0, up: 1.1, chip: 0.014, sparks: 0, tint: 1, snd: 'dirt' },
  cloth: { size: [0.045, 0.065], dust: '#8a7f78', puff: 0.08, chips: ['#6a5a58', '#9a8a86'], n: 3, v: 0.8, chip: 0.012, g: 0.25, stretch: 3, sparks: 0, tint: 1, snd: 'soft' },
};
// the wall's own colour in what comes off it (a yellow wall sheds yellow flakes, snow white powder, asphalt dark grit); made once per material
const tints = new Map(), hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
function tintOf(mat, cls) {
  const key = mat + '|' + cls; let t = tints.get(key); if (t) return t;
  const S0 = SURFACE[cls] || SURFACE.concrete, c = (MATS[mat] || {}).c;
  if (!S0.tint || !c) t = { dust: S0.dust, chips: S0.chips };
  else { const own = '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]), pale = '#' + hex2(c[0] * 0.6 + 96) + hex2(c[1] * 0.6 + 94) + hex2(c[2] * 0.6 + 88);
    t = { dust: S0.tint === 1 && S0.dust ? pale : S0.dust, chips: [own, ...S0.chips.slice(1)] }; }
  tints.set(key, t); return t;
}

export function createCombatFx({ scene, W: W0, parts, audio, cam, hq = true, ultra = false }) {
  let W = W0;
  const root = new THREE.Group(); root.name = 'combatfx'; scene.add(root);
  const T = { marks: markAtlas(), splat: liquidTex(256, 256, (g, sz) => { const t0 = splatTex(); g.drawImage(t0.image, 0, 0); t0.dispose(); }, 4), pool: poolLiquid(), spray: sprayLiquid(), drip: dripLiquid(), wound: woundTex(), soft2: softTex(), ring: ringTex() };
  const plane = new THREE.PlaneGeometry(1, 1);
  // blood (Medium and up): lit like everything else (dark in the shade, never glowing), wet and glossy while fresh so it
  // catches the sky and the sun, then duller and browner as it dries
  // the liquid textures: shape in G (alphaMap), thickness in R (bumpMap). Fresh blood is near-black red with a mirror
  // film on top (the sky and sun reflect in it); it dulls, browns and goes matte as it dries or soaks into sand.
  const bloodMat = (map, color, opacity = 1) => {
    if (!hq) return new THREE.MeshBasicMaterial({ color: 0x3a0303, alphaMap: map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const m = new THREE.MeshStandardMaterial({ color: FRESH, alphaMap: map, bumpMap: map, bumpScale: 1.6, transparent: true, opacity, roughness: 0.12, metalness: 0, envMapIntensity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    litPatch(m, 'dyn');
    // blood, not oil: where the film is thin (the spreading edge, the spray's droplets) the red shows through bright and
    // saturated; the deep middle is near-black red; a thin darker rim where it has started to dry (the coffee-ring edge);
    // the sky in its reflection is only a sheen, never a blue mirror
    const lp = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { lp.call(m, sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
	{ float th = texture2D(alphaMap, vAlphaMapUv).r; float rim = smoothstep(0.02, 0.09, th) * (1.0 - smoothstep(0.09, 0.22, th));
	  diffuseColor.rgb *= mix(3.2, 0.85, smoothstep(0.04, 0.5, th)) * (1.0 - 0.55 * rim); }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	{ float sl = dot(reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722)); reflectedLight.indirectSpecular = mix(vec3(sl), reflectedLight.indirectSpecular, 0.25); }`); };
    m.customProgramCacheKey = () => 'lit-dyn-blood';
    return m;
  };

  const FRESH = new THREE.Color().setRGB(0.05, 0.0025, 0.002, THREE.LinearSRGBColorSpace), DRY = new THREE.Color().setRGB(0.022, 0.007, 0.0045, THREE.LinearSRGBColorSpace), SOAK = new THREE.Color().setRGB(0.03, 0.006, 0.004, THREE.LinearSRGBColorSpace);
  const LOWF = new THREE.Color(0x3a0303), LOWD = new THREE.Color(0x24100a);
  // a ring of decals of one kind: placed on a surface (position + normal), the oldest reused
  // Every ring is ONE instanced draw (it used to be one mesh per decal: a long round's bullet holes and blood could add
  // 400 draw calls); each decal's colour, opacity and gloss are per-instance values, so blood still dries one by one.
  // Instances keep the order they were made in (the newest blood is drawn over the older).
  const _o = new THREE.Object3D();
  function ring(n, mat, life = Infinity) {
    const list = [], std = !!mat.isMeshStandardMaterial, base = mat.color ? mat.color.clone() : new THREE.Color(1, 1, 1), baseOp = mat.opacity ?? 1, baseR = mat.roughness ?? 1;
    if (mat.color) mat.color.set(0xffffff); mat.opacity = 1;
    const geo = plane.clone(), iOR = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); iOR.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iOR', iOR);
    const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    mat.onBeforeCompile = (sh, r) => { if (prev) prev.call(mat, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 iOR; varying vec2 vIOR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIOR = iOR;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vIOR;').replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.a *= vIOR.x;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vIOR.y;'); };
    mat.customProgramCacheKey = () => (key ? key.call(mat) : '') + '-iring';
    const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.renderOrder = 2; im.frustumCulled = false; im.visible = false; root.add(im);
    im.setColorAt(0, base); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const _c = new THREE.Color();
    let dirty = false, dryAcc = 0, lim = n;   // lim: how many are kept at once (the density setting, never more than the buffer holds)   // the instance buffers are only rebuilt and sent to the GPU on frames where a decal changed (they were rebuilt every frame, and once per added decal)
    function flush() {
      im.count = list.length; im.visible = list.length > 0; if (!list.length) return;
      for (let i = 0; i < list.length; i++) { const d = list[i]; d.m.updateMatrix(); im.setMatrixAt(i, d.m.matrix); im.setColorAt(i, d.own ? d.col : base); iOR.setXY(i, d.alpha, d.rough); }
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; iOR.needsUpdate = true;
    }
    return {
      add(p, nrm, size, spin = Math.random() * 6.28, stretch = 1, opts = {}) {
        let d = null; while (list.length >= lim) d = list.shift();
        if (!d) d = { m: new THREE.Object3D(), col: new THREE.Color() };
        const m = d.m; m.position.set(p.x + nrm.x * 0.012, p.y + nrm.y * 0.012, p.z + nrm.z * 0.012); m.quaternion.identity(); m.rotation.set(0, 0, 0);
        if (opts.along && nrm.y > 0.9) m.rotation.set(-Math.PI / 2, 0, Math.atan2(-opts.along.z, opts.along.x));   // on the floor: the streaks point the way the blood flew
        else { m.lookAt(p.x + nrm.x, p.y + nrm.y, p.z + nrm.z); m.rotateZ(opts.along ? Math.atan2(opts.along.y, opts.along.x * nrm.z - opts.along.z * nrm.x) : spin); }   // on a wall: along the shot's path across it
        m.scale.set(size * stretch, size, 1);
        d.t = 0; d.life = (opts.life ?? life) * lifeK(); d.grow = opts.grow || 0; d.size = size; d.max = opts.max || size; d.dry = opts.dry || 0; d.op = (opts.opacity ?? 1) * (opts.own ? 1 : baseOp); d.stretch = stretch;
        d.r0 = opts.soak ? 0.75 : 0.12; d.r1 = opts.soak ? 0.95 : 0.7; d.c0 = opts.soak ? SOAK : FRESH; d.drip = opts.drip || 0; d.len = 0.02; d.own = !!opts.own;
        if (d.drip) { d.top = d.top || new THREE.Vector3(); d.top.set(p.x + nrm.x * 0.013, p.y, p.z + nrm.z * 0.013); d.floor = opts.floor ?? -1e9; m.scale.set(size, d.len, 1); }
        d.alpha = d.op; d.rough = d.own && std ? d.r0 : baseR; d.lk = std ? 1 : lightAt(p.x + nrm.x * 0.05, p.y + nrm.y * 0.05, p.z + nrm.z * 0.05);   // (the plain low-tier blood has no lighting of its own: it takes the light of where it lies, once)
        if (d.own) { d.col.copy(std ? d.c0 : LOWF); if (!std) d.col.multiplyScalar(d.lk); }
        d.dried = false; list.push(d); dirty = true; return d;
      },
      tick(dt) {
        if (!list.length) { if (dirty) { dirty = false; flush(); } return; }
        dryAcc += dt; const dryStep = dryAcc >= 0.2; if (dryStep) dryAcc = 0;   // blood dries over a minute or more: its colour is stepped five times a second
        for (let i = list.length - 1; i >= 0; i--) {
          const d = list[i]; d.t += dt;
          if (d.grow && d.size < d.max) { d.size = Math.min(d.max, d.size + d.grow * dt * (1 - d.size / d.max * 0.8)); d.m.scale.set(d.size * d.stretch, d.size, 1); dirty = true; }   // creeps out, slower as it thins
          if (d.drip && d.len < d.drip) {   // a run down a wall: grows downward from where it landed, stops at the floor
            const l0 = d.len; d.len = Math.min(d.drip, d.len + dt * 0.35 * (1 - d.len / d.drip * 0.85), Math.max(0.02, d.top.y - d.floor)); if (d.len !== l0) { d.m.scale.y = d.len; d.m.position.set(d.top.x, d.top.y - d.len / 2, d.top.z); dirty = true; }
          }
          if (dryStep && d.dry && d.own && !d.dried) { const k = Math.min(1, d.t / d.dry); if (std) { d.col.copy(d.c0).lerp(DRY, k); d.rough = d.r0 + (d.r1 - d.r0) * k * k; } else d.col.copy(LOWF).lerp(LOWD, k).multiplyScalar(d.lk); if (k >= 1) d.dried = true; dirty = true; }
          if (d.t > d.life) { const f = Math.max(0, 1 - (d.t - d.life) / 3); d.alpha = d.op * f; if (f <= 0) list.splice(i, 1); dirty = true; }
        }
        if (dirty) { dirty = false; flush(); }
      },
      clear() { list.length = 0; dirty = false; flush(); },
      setCap(k) { lim = Math.max(4, Math.min(n, Math.round(n * k))); while (list.length > lim) { list.shift(); dirty = true; } },
      get count() { return list.length; }, get cap() { return lim; }, size: n, mesh: im,
    };
  }
  // ---- settings: how much of everything (effects density) and how long marks stay (decal persistence) ----
  // density scales what is thrown (chips, sparks, dust, drops) and how many marks are kept at once; markLife is how
  // long a bullet hole stays (seconds; blood and soot stay in proportion: at the default 30 they keep their old times)
  let density = 1, markLife = 30;
  const dn = (n) => (n <= 0 ? 0 : Math.max(1, Math.round(n * density))), lifeK = () => markLife / 30;
  // how bright the scene is at a point (about 0.12 in a dark room at night, 1 in the noon sun): the baked sun shadow and
  // the light probes the world already holds, read once when something is made, never per frame
  const _pr = [1, 1, 1], lum = (c) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  function lightAt(x, y, z) {
    if (!W || !W.sunAt || !LIGHT.sunCol) return 1;
    const a = W.probeAt ? W.probeAt(x, z, _pr) : _pr, amb = (a[0] + a[1] + a[2]) / 3;
    return Math.max(0.12, Math.min(1.15, 0.45 * amb * lum(LIGHT.skyCol.value) / 0.5 + 0.6 * W.sunAt(x, y + 0.05, z) * lum(LIGHT.sunCol.value) / 0.76));
  }
  // ---- every mark on a surface (a bullet hole in each material, knife gouges, scorch marks, cracks in glass): ONE
  // instanced draw call off one atlas. A fixed buffer of MARKS slots used as a ring (the oldest is written over), of
  // which the density setting opens 16..MARKS; each mark carries its atlas cell, its opacity and the light where it lies.
  const MARKS = 256;
  const marks = (() => {
    const geo = plane.clone(), iUV = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4), iA = new THREE.InstancedBufferAttribute(new Float32Array(MARKS), 1);
    iUV.setUsage(THREE.DynamicDrawUsage); iA.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iUV', iUV); geo.setAttribute('iA', iA);
    const mat = new THREE.MeshBasicMaterial({ map: T.marks, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });   // two-sided: a cracked pane is seen from both rooms
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iUV; attribute float iA; varying float vMA;').replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvMapUv = iUV.xy + vMapUv * iUV.zw; vMA = iA;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMA;').replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.a *= vMA;'); };
    mat.customProgramCacheKey = () => 'marks-atlas';
    const im = new THREE.InstancedMesh(geo, mat, MARKS); im.count = 0; im.renderOrder = 2; im.frustumCulled = false; im.visible = false; im.name = 'marks'; root.add(im);
    const _c = new THREE.Color(), zero = new THREE.Matrix4().makeScale(0, 0, 0), age = new Float32Array(MARKS), life = new Float32Array(MARKS), alive = new Uint8Array(MARKS), tag = new Int16Array(MARKS);
    im.setColorAt(0, _c.setScalar(1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    let head = -1, live = 0, cap = 120;
    const drop = (i) => { alive[i] = 0; live--; iA.setX(i, 0); iA.needsUpdate = true; im.setMatrixAt(i, zero); im.instanceMatrix.needsUpdate = true; if (!live) im.visible = false; };
    return {
      // p: the point; n: the surface normal; cell: MARK_UV entry; key: marks made with the same key can be taken away together (a pane's cracks when it falls)
      add(p, n, size, cell, spin = Math.random() * 6.28, stretch = 1, lifeS = markLife, key = 0) {
        const i = head = (head + 1) % cap; _o.position.set(p.x + n.x * 0.012, p.y + n.y * 0.012, p.z + n.z * 0.012); _o.quaternion.identity(); _o.rotation.set(0, 0, 0); _o.lookAt(p.x + n.x, p.y + n.y, p.z + n.z); _o.rotateZ(spin);
        _o.scale.set(size * stretch, size, 1); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); im.setColorAt(i, _c.setScalar(lightAt(p.x + n.x * 0.05, p.y + n.y * 0.05, p.z + n.z * 0.05)));
        iUV.setXYZW(i, cell[0], cell[1], cell[2], cell[2]); iA.setX(i, 1); age[i] = 0; life[i] = lifeS; tag[i] = key; if (!alive[i]) { alive[i] = 1; live++; }
        if (i >= im.count) im.count = i + 1; im.visible = true; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; iUV.needsUpdate = true; iA.needsUpdate = true; return i;
      },
      tick(dt) {
        if (!live) return;
        for (let i = 0; i < im.count; i++) { if (!alive[i]) continue; age[i] += dt; if (age[i] <= life[i]) continue; const f = 1 - (age[i] - life[i]) / 2; if (f <= 0) drop(i); else { iA.setX(i, f); iA.needsUpdate = true; } }   // two seconds to fade out, then the slot is free
      },
      removeKey(key) { for (let i = 0; i < im.count; i++) if (alive[i] && tag[i] === key) drop(i); },
      setCap(n) { n = Math.max(16, Math.min(MARKS, Math.round(n))); if (n === cap) return; if (n < cap) this.clear(); cap = n; },
      clear() { for (let i = 0; i < im.count; i++) if (alive[i]) { iA.setX(i, 0); im.setMatrixAt(i, zero); alive[i] = 0; } live = 0; head = -1; im.count = 0; im.visible = false; iA.needsUpdate = true; im.instanceMatrix.needsUpdate = true; },
      get count() { return live; }, get cap() { return cap; }, mesh: im,
    };
  })();
  const splats = ring(ultra ? 160 : hq ? 96 : 48, bloodMat(T.splat), 70), sprays = ring(ultra ? 64 : hq ? 40 : 16, bloodMat(T.spray), 90), drips = ring(ultra ? 48 : hq ? 28 : 10, bloodMat(T.drip), 120), pools = ring(ultra ? 32 : 24, bloodMat(T.pool, 0, 0.97), 90);
  splats.mesh.name = 'splats'; sprays.mesh.name = 'sprays'; drips.mesh.name = 'drips'; pools.mesh.name = 'pools';

  // ---- glowing sparks: additive, gravity, bounce off the floor, cool from white-yellow to orange and die ----
  const SPK = hq ? 260 : 120, spGeo = new THREE.BufferGeometry(), spPos = new Float32Array(SPK * 6), spCol = new Float32Array(SPK * 6);
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3)); spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const sparkLines = new THREE.LineSegments(spGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparkLines.frustumCulled = false; sparkLines.visible = false; root.add(sparkLines);   // (drawn only while a spark is alive)
  const sp = Array.from({ length: SPK }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0 })); let spi = 0, spBusy = false;   // spBusy: some spark is alive (with none, the pool is not walked or uploaded)
  function sparks(x, y, z, n, { dir = null, speed = 6, up = 2, life = 0.45, cone = 1 } = {}) {
    if (n > 0) { spBusy = true; sparkLines.visible = true; }
    for (let k = 0; k < n; k++) {
      const s = sp[spi = (spi + 1) % SPK], a = Math.random() * 6.28, el = rnd(-1, 1), sv = speed * rnd(0.4, 1.2);
      let vx = Math.cos(a) * Math.sqrt(1 - el * el), vy = el, vz = Math.sin(a) * Math.sqrt(1 - el * el);
      if (dir) { vx = dir.x + vx * cone; vy = dir.y + vy * cone; vz = dir.z + vz * cone; const L = Math.hypot(vx, vy, vz) || 1; vx /= L; vy /= L; vz /= L; }
      Object.assign(s, { x, y, z, vx: vx * sv, vy: vy * sv + up * Math.random(), vz: vz * sv, t: 0, life: life * rnd(0.5, 1.3) });
    }
  }
  function tickSparks(dt) {
    if (!spBusy) return;
    let alive = 0;
    for (let i = 0; i < SPK; i++) {
      const s = sp[i], o = i * 6;
      if (s.t >= s.life) { spPos.fill(0, o, o + 6); spCol.fill(0, o, o + 6); continue; }
      alive++;
      s.t += dt; s.vy -= 9.8 * dt; const px = s.x, py = s.y, pz = s.z; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const gy = W ? W.groundAt(s.x, s.z, py + 0.2) : 0; if (s.y < gy) { s.y = gy + 0.002; s.vy *= -0.35; s.vx *= 0.6; s.vz *= 0.6; }
      const k = 1 - s.t / s.life, tail = 0.018 / Math.max(0.004, dt);
      spPos[o] = s.x; spPos[o + 1] = s.y; spPos[o + 2] = s.z; spPos[o + 3] = s.x - (s.x - px) * tail * 0.5; spPos[o + 4] = s.y - (s.y - py) * tail * 0.5; spPos[o + 5] = s.z - (s.z - pz) * tail * 0.5;
      const r = 1.6 * k, gC = (0.5 + 0.6 * k) * k, b = 0.35 * k * k; spCol[o] = r; spCol[o + 1] = gC; spCol[o + 2] = b; spCol[o + 3] = r * 0.4; spCol[o + 4] = gC * 0.3; spCol[o + 5] = 0;
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.color.needsUpdate = true;
    if (!alive) { spBusy = false; sparkLines.visible = false; }   // this pass cleared the last one: nothing more to do (or draw) until the next spark
  }

  // ---- lights that already exist: the muzzle flash and the blast light only change intensity ----
  const muzzle = new THREE.PointLight(0xffc070, 0, 7, 2), blast = new THREE.PointLight(0xffa040, 0, 16, 2);
  root.add(muzzle); root.add(blast); let muzzleT = 0, blastT = 0;

  // ---- blood mist: soft red sprites that puff out along the shot and sink ----
  const mistMat = new THREE.SpriteMaterial({ map: T.soft2, color: 0x4a0404, transparent: true, depthWrite: false, opacity: 0 });
  const mist = Array.from({ length: hq ? 40 : 12 }, () => { const s = new THREE.Sprite(mistMat.clone()); s.visible = false; root.add(s); return { s, t: 1, life: 1, v: new THREE.Vector3() }; }); let mi = 0;
  const mistTint = (c) => { for (const m of mist) m.s.material.color.setHex(c == null ? 0x4a0404 : c); };   // dust-coloured under Reduced violence

  // ---- blood droplets: one instanced draw for every drop in the air. Each is a round, soft-edged bead with a wet
  // highlight, stretched along its own motion on screen (a fast drop reads as a streak, a slow one as a bead), dark red
  // and lit by the map's sun and sky. They fall, and the ones that land leave a small spot.
  const DN = ultra ? 900 : hq ? 600 : 260, dGeo = new THREE.InstancedBufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); dGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const dP = new Float32Array(DN * 3), dV = new Float32Array(DN * 3), dSA = new Float32Array(DN * 2), dT = new Float32Array(DN), dL = new Float32Array(DN).fill(1);   // dL: the scene's light where the drop was thrown (blood in a dark room is dark)
  dGeo.setAttribute('iP', new THREE.InstancedBufferAttribute(dP, 3)); dGeo.setAttribute('iV', new THREE.InstancedBufferAttribute(dV, 3)); dGeo.setAttribute('iSA', new THREE.InstancedBufferAttribute(dSA, 2)); dGeo.setAttribute('iL', new THREE.InstancedBufferAttribute(dL, 1));
  dGeo.instanceCount = DN;
  const dMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { sunCol: LIGHT.sunCol, skyCol: LIGHT.skyCol },
    vertexShader: `attribute vec3 iP; attribute vec3 iV; attribute vec2 iSA; attribute float iL; varying vec2 vC; varying float vA; varying float vL;
      void main() { vL = iL; vec4 c = viewMatrix * vec4(iP, 1.0); vec2 d = (viewMatrix * vec4(iV, 0.0)).xy; float sp = length(d);
        vec2 ax = sp > 1e-4 ? d / sp : vec2(0.0, 1.0), ay = vec2(-ax.y, ax.x); float L = iSA.x + sp * 0.012;
        c.xy += ax * position.y * L + ay * position.x * iSA.x; vC = position.xy; vA = iSA.y; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `uniform vec3 sunCol; uniform vec3 skyCol; varying vec2 vC; varying float vA; varying float vL;
      void main() { float r = length(vC); if (r > 1.0 || vA <= 0.0) discard;
        vec3 lit = (sunCol * 2.2 + skyCol * 1.2) * vL;
        vec3 col = mix(vec3(0.16, 0.008, 0.005), vec3(0.055, 0.002, 0.0015), r * r) * lit;                // thick in the middle, darker at the rim
        col += lit * 0.35 * smoothstep(0.42, 0.0, length(vC - vec2(-0.32, 0.38)));                        // the wet highlight
        gl_FragColor = vec4(col, vA * smoothstep(1.0, 0.72, r));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const drops = new THREE.Mesh(dGeo, dMat); drops.frustumCulled = false; drops.renderOrder = 3; root.add(drops); let dI = 0;
  function dropEmit(x, y, z, { n = 8, speed = 2.5, up = 0.4, size = 0.012, life = 1.2, dir = null, spread = 0.5 } = {}) {
    const lit = lightAt(x, y, z); if (n > 0) dGeo.attributes.iL.needsUpdate = true;
    for (let k = 0; k < n; k++) {
      const i = dI = (dI + 1) % DN, a = Math.random() * 6.28, sv = speed * rnd(0.35, 1.25);
      let vx = Math.cos(a) * spread, vz = Math.sin(a) * spread, vy = rnd(-0.3, 1) * up; if (dir) { vx += dir.x; vy += dir.y; vz += dir.z; }
      dP[i * 3] = x + rnd(-0.03, 0.03); dP[i * 3 + 1] = y + rnd(-0.03, 0.03); dP[i * 3 + 2] = z + rnd(-0.03, 0.03);
      dV[i * 3] = vx * sv; dV[i * 3 + 1] = vy * sv + up * rnd(0.2, 1.4); dV[i * 3 + 2] = vz * sv;
      dSA[i * 2] = size * rnd(0.45, 1.6); dSA[i * 2 + 1] = 1; dT[i] = life * rnd(0.6, 1.3); dL[i] = lit;
    }
  }
  function tickDrops(dt) {
    let any = false;
    for (let i = 0; i < DN; i++) {
      if (dSA[i * 2 + 1] <= 0) continue; any = true; dT[i] -= dt;
      const o = i * 3; dV[o + 1] -= 9.8 * dt; const dr = 1 - Math.min(0.5, dt * 0.6); dV[o] *= dr; dV[o + 2] *= dr;   // a little air drag on the small ones
      dP[o] += dV[o] * dt; dP[o + 1] += dV[o + 1] * dt; dP[o + 2] += dV[o + 2] * dt;
      const gy = W ? W.groundAt(dP[o], dP[o + 2], dP[o + 1] + 0.3) : -1e9;
      if (dP[o + 1] <= gy || dT[i] <= 0) {
        if (dP[o + 1] <= gy && gore > 0 && Math.random() < 0.18 && floorAt(dP[o], dP[o + 2], gy + 0.1, 0.05)) splats.add({ x: dP[o], y: gy, z: dP[o + 2] }, _up, rnd(0.03, 0.07) * (dSA[i * 2] / 0.012), Math.random() * 6.28, 1, { own: true, dry: 40, life: 70 });
        dSA[i * 2 + 1] = 0;
      }
    }
    if (any) { dGeo.attributes.iP.needsUpdate = true; dGeo.attributes.iV.needsUpdate = true; dGeo.attributes.iSA.needsUpdate = true; }
    drops.visible = any;
  }

  // ---- gore (settings: 0 low, 1 heavy, 2 max): flying chunks that bounce, roll and leave splats; fountains from wounds ----
  let gore = 2, noBlood = false;   // noBlood: the Reduced violence setting (-1): no blood, wounds, pools or pieces at all; a hit shows as a puff of dust
  const GK = () => [0.6, 1.6, 3][gore] || 1;   // how much more blood everything throws
  // the pieces: torn chunks of a body, built once as irregular solids (no two faces alike) and drawn instanced (one draw
  // per kind, whatever the burst size): a chunk of the body wall with the uniform still on it over a band of yellow fat,
  // ragged muscle torn along its fibres, a flap of skin and fat, a jagged bone splinter with red marrow at the break,
  // stringy bits, and a scrap of bloodied fabric. One painted atlas (meat fibres, fat, bone, cloth) and the vertex
  // colours carry the surfaces; everything is wet (glossy, darkened with blood) and lit by the map's baked light.
  const wet = (o) => litPatch(new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0, envMapIntensity: 0.55, ...o }), 'dyn');
  const gibTex = canvasTex(512, (g, sz) => {   // atlas: [0-.5, 0-.5] muscle, [.5-1, 0-.5] fat and skin, [0-.5, .5-1] bone, [.5-1, .5-1] cloth
    const h = sz / 2;
    g.fillStyle = '#4c0707'; g.fillRect(0, 0, h, h);
    for (let k = 0; k < 700; k++) { const y = rnd(0, h), x = rnd(-20, h), L = rnd(8, 46); g.strokeStyle = `rgba(${rnd(95, 160) | 0},${rnd(8, 24) | 0},${rnd(8, 20) | 0},${rnd(0.25, 0.65)})`; g.lineWidth = rnd(0.6, 2.4); g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + rnd(-4, 4)); g.stroke(); }   // muscle fibres
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${rnd(14, 34) | 0},2,2,${rnd(0.45, 0.85)})`; blob(g, rnd(0, h), rnd(0, h), rnd(4, 16), 0.45, 6); }   // clots
    for (let k = 0; k < 8; k++) { g.strokeStyle = `rgba(${rnd(200, 235) | 0},${rnd(170, 205) | 0},${rnd(120, 150) | 0},${rnd(0.3, 0.6)})`; g.lineWidth = rnd(1, 3); g.beginPath(); const x = rnd(0, h), y = rnd(0, h); g.moveTo(x, y); g.bezierCurveTo(x + rnd(-30, 30), y + rnd(-30, 30), x + rnd(-30, 30), y + rnd(-30, 30), x + rnd(-50, 50), y + rnd(-50, 50)); g.stroke(); }   // fascia
    g.fillStyle = '#d9b25e'; g.fillRect(h, 0, h, h);   // fat: lobules, blood in the gaps
    for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(${rnd(225, 245) | 0},${rnd(190, 215) | 0},${rnd(100, 140) | 0},${rnd(0.4, 0.9)})`; g.beginPath(); g.arc(h + rnd(0, h), rnd(0, h), rnd(3, 9), 0, 6.28); g.fill(); }
    for (let k = 0; k < 70; k++) { g.fillStyle = `rgba(${rnd(80, 140) | 0},8,6,${rnd(0.3, 0.75)})`; blob(g, h + rnd(0, h), rnd(0, h), rnd(2, 9), 0.4, 5); }
    g.fillStyle = '#cfc2a2'; g.fillRect(0, h, h, h);   // bone: dense pale shaft, pores, blood stains
    for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${rnd(150, 200) | 0},${rnd(135, 180) | 0},${rnd(110, 150) | 0},${rnd(0.2, 0.5)})`; g.fillRect(rnd(0, h), h + rnd(0, h), rnd(1, 3), rnd(1, 2)); }
    for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(${rnd(80, 130) | 0},8,6,${rnd(0.35, 0.85)})`; blob(g, rnd(0, h), h + rnd(0, h), rnd(3, 12), 0.4, 5); }
    g.fillStyle = '#5a5648'; g.fillRect(h, h, h, h);   // cloth: a woven fabric soaked through in places
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(30,28,22,${0.25 + 0.1 * Math.sin(y)})`; g.fillRect(h, h + y, h, 1); }
    for (let x = 0; x < h; x += 3) { g.fillStyle = 'rgba(140,135,115,.18)'; g.fillRect(h + x, h, 1, h); }
    for (let k = 0; k < 18; k++) { g.fillStyle = `rgba(${rnd(50, 90) | 0},4,4,${rnd(0.5, 0.9)})`; blob(g, h + rnd(0, h), h + rnd(0, h), rnd(8, 30), 0.5, 7); }
  });
  // a deterministic noise on the vertex position (shared corners move together: no cracks)
  const nz = (x, y, z, s) => Math.sin(x * 37.1 + s) * Math.cos(y * 41.7 - s * 1.3) + 0.6 * Math.sin(z * 53.3 + x * 17.9 + s * 2.1) + 0.35 * Math.sin((x + y + z) * 113 + s);
  // UV for a point from its region of the atlas: [u0, v0] corner, a spherical projection inside it
  const reg = { meat: [0, 0], fat: [0.5, 0], bone: [0, 0.5], cloth: [0.5, 0.5] };
  function chunk({ r = 0.05, sx = 1, sy = 1, sz = 1, rough = 0.35, seed = 1, cutTop = null, layers = null, detail = 2 }) {
    const g = new THREE.IcosahedronGeometry(r, ultra ? detail : Math.max(1, detail - 1)), p = g.attributes.position;   // 80 faces a chunk (320 on Ultra)
    const uv = new Float32Array(p.count * 2), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
      const n = 1 + rough * nz(x, y, z, seed) + 0.5 * rough * nz(x * 2.7, y * 2.3, z * 2.9, seed * 3.1);
      x *= n * sx; y *= n * sy; z *= n * sz;
      if (cutTop !== null && y > cutTop) y = cutTop + 0.04 * nz(x * 3, 0, z * 3, seed);   // the outside of the body: a flatter face
      p.setXYZ(i, x * r, y * r, z * r);
    }
    g.computeVertexNormals();
    const nr = g.attributes.normal;
    for (let t = 0; t < p.count; t += 3) {   // per triangle: which layer it is (by height in the chunk and facing)
      let cy = 0, ny = 0; for (let k = 0; k < 3; k++) { cy += p.getY(t + k) / r / 3; ny += nr.getY(t + k) / 3; }
      let L = 'meat'; if (layers) for (const [lim, name, face] of layers) if (cy > lim && (!face || ny > face)) L = name;
      const [u0, v0] = reg[L];
      for (let k = 0; k < 3; k++) { const i = t + k, x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x) / 6.2832 + 0.5, b = L === 'cloth' || L === 'fat' ? (x * 3 + z * 2) / r * 0.08 + 0.5 : y / r * 0.25 + 0.5;
        uv[i * 2] = u0 + 0.02 + 0.46 * ((L === 'cloth' ? (z / r * 0.2 + 0.5) : a) % 1); uv[i * 2 + 1] = 1 - (v0 + 0.02 + 0.46 * Math.min(1, Math.max(0, b)));
        const w = L === 'meat' ? 0.75 + 0.25 * nz(x * 80, y * 80, z * 80, seed) : 0.9 + 0.1 * nz(x * 60, y * 60, z * 60, seed); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.max(0.35, w); }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }
  function splinter(seed) {   // a broken bone: an irregular shaft, both ends snapped jagged, the marrow showing red at the break
    const g = new THREE.CylinderGeometry(0.011, 0.014, 0.12, 7, 4, false).toNonIndexed(), p = g.attributes.position, uv = new Float32Array(p.count * 2), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const k = 1 + 0.25 * Math.sin(a * 3 + seed) + 0.15 * Math.sin(y * 90 + seed), end = Math.abs(y) > 0.059 ? 0.035 * nz(x * 90, y, z * 90, seed) : 0;
      p.setXYZ(i, x * k + (y > 0 ? 0.004 : 0), y + end, z * k); }
    g.computeVertexNormals(); const nr = g.attributes.normal;
    for (let t = 0; t < p.count; t += 3) { let ny = 0; for (let k = 0; k < 3; k++) ny += Math.abs(nr.getY(t + k)) / 3; const cap = ny > 0.6, [u0, v0] = reg[cap ? 'meat' : 'bone'];
      for (let k = 0; k < 3; k++) { const i = t + k; uv[i * 2] = u0 + 0.02 + 0.46 * (Math.atan2(p.getZ(i), p.getX(i)) / 6.2832 + 0.5); uv[i * 2 + 1] = 1 - (v0 + 0.02 + 0.46 * (p.getY(i) / 0.14 + 0.5)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = cap ? 0.6 : 0.95; } }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  }
  const gibGeo = [
    chunk({ r: 0.05, sx: 1.4, sy: 0.75, sz: 1.0, rough: 0.32, seed: 1.3, cutTop: 0.45, layers: [[0.1, 'fat'], [0.36, 'cloth', 0.35]] }),   // body wall: uniform, fat, then muscle
    chunk({ r: 0.045, sx: 1.6, sy: 0.7, sz: 0.8, rough: 0.45, seed: 2.7 }),                                                                     // torn muscle
    chunk({ r: 0.055, sx: 1.3, sy: 0.32, sz: 1.1, rough: 0.4, seed: 4.1, cutTop: 0.18, layers: [[-0.05, 'fat'], [0.12, 'fat', 0.5]] }),          // skin and fat flap
    splinter(5.3),                                                                                                                               // bone
    chunk({ r: 0.028, sx: 2.2, sy: 0.55, sz: 0.6, rough: 0.55, seed: 6.6, detail: 1 }),                                                         // stringy bits
    chunk({ r: 0.05, sx: 1.3, sy: 0.18, sz: 1.0, rough: 0.5, seed: 7.9, layers: [[-0.2, 'cloth']] }),                                           // a scrap of fabric
  ];
  const gibMat = wet({ map: gibTex, bumpMap: gibTex, bumpScale: 1.6, vertexColors: true, roughness: 0.3 });
  const GN = ultra ? 96 : hq ? 60 : 32, GK_N = gibGeo.length, gibIM = gibGeo.map((geo) => { const m = new THREE.InstancedMesh(geo, gibMat, Math.ceil(GN / GK_N)); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.name = 'gibs'; root.add(m); return m; });
  const gibs = Array.from({ length: GN }, (_, i) => ({ m: new THREE.Object3D(), v: new THREE.Vector3(), w: new THREE.Vector3(), t: 99, life: 0, landed: 0, kind: i % GK_N, slot: Math.floor(i / GK_N) }));
  for (const q of gibs) q.m.visible = false;
  function flushGibs() {   // write the live pieces into their kind's instance buffer (dead ones packed out)
    for (const im of gibIM) im.count = 0;
    for (const q of gibs) { if (!q.m.visible) continue; const im = gibIM[q.kind]; q.m.updateMatrix(); im.setMatrixAt(im.count++, q.m.matrix); }
    for (const im of gibIM) { im.visible = im.count > 0; if (im.count) im.instanceMatrix.needsUpdate = true; }
  }
  let gi = 0;
  const fountains = [];
  // ---- what comes off (gore max): a head or an arm as a physical piece, and the stump cap left on the body ----
  // A severed piece is a simple stand-in shaped and coloured like the part (a head in its balaclava or skin, an arm in
  // its sleeve with a gloved hand), with a raw cut face; it flies with the shot, tumbles, bounces, rolls to a stop and
  // drips. The cap (meat with a ring of fat and the bone in the middle) covers the cut on the body.
  // The cap is a torn wound, not a disc: a ragged outline (every angle its own radius), the cloth and skin torn back
  // and curling outward round it, a thin uneven fat layer, wet lumpy muscle in several shades with dark clotted pockets,
  // and the snapped bone end standing proud off-centre (pale cortex, red marrow). Deterministic (no Math.random) so
  // every cap and every budget run is the same. Unit radius, +z out of the cut; ~260 triangles.
  const capGeo = (() => {
    const NA = 22, rings = [0, 0.09, 0.17, 0.26, 0.42, 0.6, 0.76, 0.86, 0.95, 1.08], NR = rings.length, pos = [], col = [], idx = [];
    const h = (i) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };   // a fixed hash: the same jag every time
    const edge = Array.from({ length: NA }, (_, a) => 0.86 + 0.32 * h(a) + 0.08 * Math.sin(a * 2.3));   // the torn outline: radius per angle
    const fatAt = Array.from({ length: NA }, (_, a) => 0.68 + 0.14 * h(a + 40)), bx = 0.2, by = -0.08;   // the fat line wanders; the bone sits off the middle
    for (let ri = 0; ri < NR; ri++) for (let a = 0; a < NA; a++) {
      const ang = a / NA * Math.PI * 2, t = rings[ri], last = ri === NR - 1, e = edge[a];
      // the bone end: the first three rings are drawn round the bone's own centre, raised and jagged at the break
      let x, y, z, c;
      if (ri <= 2) { const br = ri === 0 ? 0 : ri === 1 ? 0.1 : 0.17 * (0.9 + 0.2 * h(a + 7)); x = bx + Math.cos(ang) * br; y = by + Math.sin(ang) * br; z = ri === 2 ? 0.2 + 0.07 * h(a + 11) : 0.24 + 0.05 * h(a + 3);
        c = ri === 0 ? [0.16, 0.015, 0.012] : ri === 1 ? [0.24, 0.05, 0.035] : [0.4, 0.34, 0.25]; }   // marrow, the inner edge, the cortex
      else {
        const rr = last ? e : t * Math.min(1, e / 0.95), w = 1 - t; x = Math.cos(ang) * rr; y = Math.sin(ang) * rr;
        if (ri === 3) { x = bx + Math.cos(ang) * 0.24 + (x - bx) * 0.25; y = by + Math.sin(ang) * 0.24 + (y - by) * 0.25; }   // the meat closing round the bone
        const bump = 0.05 * (h(a * 3 + ri * 17) - 0.5) + 0.03 * Math.sin(ang * 3 + ri);
        z = last ? -0.12 - 0.1 * h(a + 23) : t > 0.9 ? 0.02 : 0.1 * w + bump;   // the torn skin and cloth curl back outward
        const fat = t > fatAt[a] - 0.04 && t < fatAt[a] + 0.1 && !last, clot = h(a * 5 + ri * 31) < 0.18, skin = t > 0.9;
        const m = 0.75 + 0.5 * h(a * 7 + ri * 13);
        c = last ? [0.05 + 0.05 * h(a + 5), 0.02, 0.016] : skin ? [0.2 * m, 0.07 * m, 0.05 * m] : fat ? [0.3 * m, 0.2 * m, 0.08 * m] : clot ? [0.05, 0.006, 0.005] : [0.17 * m, 0.012 * m, 0.01 * m];   // linear albedo: raw muscle is dark, fat is cream, not white
      }
      pos.push(x, y, z); col.push(...c);
    }
    for (let ri = 0; ri < NR - 1; ri++) for (let a = 0; a < NA; a++) { const a2 = (a + 1) % NA, i0 = ri * NA + a, i1 = ri * NA + a2, j0 = (ri + 1) * NA + a, j1 = (ri + 1) * NA + a2; if (ri === 0) { idx.push(i0, j0, j1); continue; } idx.push(i0, j0, j1, i0, j1, i1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const capMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, side: THREE.DoubleSide, envMapIntensity: 0.6 });   // wet, but not a mirror in the sun
  const caps = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(capGeo, capMat); m.visible = false; return m; }); let ci = 0;
  const limbGeo = { head: new THREE.SphereGeometry(0.1, hq ? 16 : 8, hq ? 12 : 6), arm: new THREE.CapsuleGeometry(0.045, 0.42, 3, hq ? 10 : 6), hand: new THREE.SphereGeometry(0.05, 8, 6) };
  const limbs = Array.from({ length: 4 }, () => {
    const g = new THREE.Group(), a = new THREE.Mesh(limbGeo.head, new THREE.MeshStandardMaterial({ roughness: 0.8 })), h = new THREE.Mesh(limbGeo.hand, new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 })), cap = new THREE.Mesh(capGeo, capMat);
    g.add(a); g.add(h); g.add(cap); g.visible = false; root.add(g); return { g, a, h, cap, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 99, landed: 0, kind: 'head' };
  }); let li = 0;
  function limb(kind, x, y, z, dir, color, force = 1, piece = null) {
    const L = limbs[li = (li + 1) % limbs.length]; L.kind = kind; L.t = 0; L.landed = 0; L.g.visible = true; L.g.position.set(x, y, z); L.g.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
    L.a0 = L.a0 || L.a.material;
    if (piece) { L.a.geometry = piece.geometry; L.a.material = piece.material; L.a.position.copy(piece.center).negate(); L.a.scale.set(1, 1, 1); }   // the soldier's own head / arm, cut from his mesh
    else { L.a.geometry = kind === 'head' ? limbGeo.head : limbGeo.arm; L.a.material = L.a0; L.a.material.color.set(color || '#22231f'); L.a.position.set(0, 0, 0); L.a.scale.set(1, kind === 'head' ? 1.15 : 1, 1); }
    L.h.visible = kind === 'arm' && !piece; L.h.position.set(0, -0.28, 0);
    if (piece && piece.cut) {   // the raw face where the piece came away (cutPiece measured it): on the cut, facing out of it
      L.cap.position.copy(piece.cut).sub(piece.center); L.cap.quaternion.setFromUnitVectors(_sd.set(0, 0, 1), piece.cutDir); L.cap.scale.setScalar(Math.max(0.02, Math.min(0.07, piece.rad)));
    } else { L.cap.position.set(0, kind === 'head' ? -0.1 : 0.27, 0); L.cap.rotation.set(kind === 'head' ? Math.PI / 2 : -Math.PI / 2, 0, 0); L.cap.scale.setScalar(kind === 'head' ? 0.06 : 0.048); }
    const sp = rnd(2.5, 4.5) * force; L.v.set(dir.x * sp + rnd(-0.6, 0.6), rnd(2.2, 3.6) * force, dir.z * sp + rnd(-0.6, 0.6)); L.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9));
    fountains.push({ pos: () => (L.g.visible && L.t < 3 ? _lp.copy(L.cap.position).applyMatrix4(L.g.matrixWorld) : null), dur: 1.4, dir: { x: 0, y: -0.2, z: 0 }, t: 0, acc: 0, drip: 2 });
  }
  const _lp = new THREE.Vector3(), _sd = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), pending = [];
  const NONE = Object.freeze({}), _ro = { x: 0, y: 0, z: 0 }, _hp = { x: 0, y: 0, z: 0, side: true }, _hp0 = new THREE.Vector3();
  // how a hit bleeds by where it landed: n drops, sp speed, up lift, fan spread, mist, reach of the spray behind him,
  // down: how far the spray is tipped at the floor, run: it runs down him
  const HIT = { head: { n: 1.4, sp: 1.2, up: 0.9, fan: 1.25, mist: 1.5, reach: 1.15, down: 0 }, chest: { n: 1, sp: 1, up: 0.6, fan: 1, mist: 1, reach: 1, down: 0 },
    stomach: { n: 0.9, sp: 0.75, up: 0.3, fan: 0.9, mist: 0.6, reach: 0.75, down: 0.12, run: true }, legs: { n: 0.7, sp: 0.6, up: 0.1, fan: 0.8, mist: 0.35, reach: 0.5, down: 0.4 } };
  const _bd = { x: 0, y: 0, z: 0 }, _bb = { x: 0, y: 0, z: 0 };
  // the sound of a round landing, by what it landed on: at most one every 50 ms (a shotgun's pellets are one thud, not nine)
  let clock = 0, thudAt = -1;
  function thud(kind, x, y, z) { if (!audio || !kind || clock - thudAt < 0.05) return; thudAt = clock; audio.at('impact', x, y, z, cam, 26, kind); }
  function tickLimbs(dt) {
    for (const L of limbs) {
      if (!L.g.visible) continue; L.t += dt; if (L.t > 40) { L.g.visible = false; continue; }
      if (L.landed > 4) continue;
      const px = L.g.position.x, pz = L.g.position.z; L.v.y -= 9.8 * dt; L.g.position.addScaledVector(L.v, dt); L.g.rotation.x += L.w.x * dt; L.g.rotation.y += L.w.y * dt; L.g.rotation.z += L.w.z * dt;
      if (!W) continue; const p = L.g.position, rad = L.kind === 'head' ? 0.11 : 0.06;
      if (W.ray && (L.v.x || L.v.z)) { const s = Math.hypot(L.v.x, L.v.z); if (s > 0.3) { const h = rayAt({ x: p.x, y: p.y, z: p.z }, { x: L.v.x / s, y: 0, z: L.v.z / s }, s * dt + rad); if (h) { splats.add({ x: h.x, y: h.y, z: h.z }, normalOf(h, { x: L.v.x / s, y: 0, z: L.v.z / s }).clone(), rnd(0.35, 0.55), Math.random() * 6.28, 1.2, { own: true, color: 0x5a0505, dry: 40, life: 90 }); L.v.x *= -0.25; L.v.z *= -0.25; } } }
      if (W.topAt && W.topAt(p.x, p.z) > p.y + rad) { p.x = px; p.z = pz; L.v.x *= -0.25; L.v.z *= -0.25; }   // flew into a wall between two frames (a slow frame): back out and bounce, never fall inside it
      const gy = W.groundAt(p.x, p.z, p.y + 0.3);
      if (p.y < gy + rad) {
        p.y = gy + rad; if (gore > 0) splats.add({ x: p.x, y: gy, z: p.z }, { x: 0, y: 1, z: 0 }, rnd(0.3, 0.5), Math.random() * 6.28, rnd(1, 1.6), { own: true, color: 0x5a0404, dry: 40, life: 90 });
        L.landed++; L.v.y *= -0.28; L.v.x *= 0.5; L.v.z *= 0.5; L.w.multiplyScalar(0.35);
        if (L.landed === 1 && audio) audio.at('shell', p.x, p.y, p.z, cam, 10);
        if (L.landed > 4) pools.add({ x: p.x, y: gy, z: p.z }, { x: 0, y: 1, z: 0 }, 0.08, Math.random() * 6.28, 1, { own: true, color: 0x4a0303, grow: 0.12, max: 0.45, dry: 60, life: 120, opacity: 0.95 });
      }
    }
  }
  // ---- wounds that stay on the body: an entry hole where the round went in, a torn exit where it came out (bigger), each
  // stuck to the bone under it so it moves with the body, alive or dead, until the round ends. Lit like the soldier.
  const exitTex = canvasTex(128, (g, sz) => { const c = sz / 2; g.fillStyle = 'rgba(45,3,3,.8)'; blob(g, c, c + 8, 40, 0.45, 7);
    g.fillStyle = 'rgba(95,8,8,1)'; blob(g, c, c, 26, 0.5, 8); g.fillStyle = 'rgba(150,30,24,1)'; blob(g, c, c, 17, 0.55, 8);
    for (let k = 0; k < 14; k++) { const a = rnd(0, 6.28); g.fillStyle = k % 3 ? 'rgba(120,14,12,1)' : 'rgba(220,200,170,1)'; g.beginPath(); g.ellipse(c + Math.cos(a) * rnd(8, 20), c + Math.sin(a) * rnd(8, 20), rnd(2, 5), rnd(1, 3), a, 0, 6.28); g.fill(); }   // torn tissue, a fleck of bone
    g.fillStyle = 'rgba(10,1,1,1)'; blob(g, c, c, 8, 0.4, 6); });
  const woundMat = (map) => litPatch(new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.06, roughness: 0.25, envMapIntensity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 'dyn');
  const WM = [woundMat(T.wound), woundMat(exitTex)];
  const wounds = Array.from({ length: ultra ? 80 : hq ? 48 : 12 }, () => { const m = new THREE.Mesh(plane, WM[0]); m.renderOrder = 2; return m; }); let wi = 0;
  const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _ws = new THREE.Vector3(), _wz = new THREE.Vector3(0, 0, 1);
  function wound(bone, p, dir, size, exit) {
    if (!bone) return null; const m = wounds[wi = (wi + 1) % wounds.length]; if (m.parent) m.parent.remove(m);
    m.material = WM[exit ? 1 : 0]; bone.updateMatrixWorld(true);
    _wp.set(p.x, p.y, p.z); bone.worldToLocal(_wp); m.position.copy(_wp);
    // face out of the body: against the shot for an entry, along it for an exit
    _ws.set(exit ? dir.x : -dir.x, exit ? dir.y : -dir.y, exit ? dir.z : -dir.z).normalize(); _wq.setFromUnitVectors(_wz, _ws);
    bone.getWorldQuaternion(m.quaternion).invert().multiply(_wq); m.rotateZ(Math.random() * 6.28);
    m.scale.setScalar(size / Math.max(1e-6, bone.getWorldScale(_ws).x)); m.visible = true; bone.add(m); return m;
  }
  // organs (gore max): a real scanned heart thrown out of a body that was blown open. Two in the pool, loaded on first use
  const organs = []; let organSrc = null, oi = 0;
  function organ(x, y, z, dir, force = 1) {
    if (!organSrc) loadOrgans();
    organSrc.then((ok) => { if (!ok || !organs.length) return; const o = organs[oi = (oi + 1) % organs.length]; o.m.position.set(x, y, z); o.m.visible = true; o.t = 0; o.landed = 0; o.m.name = 'heart';
      const sp = rnd(2.5, 4.5) * force; o.v.set((dir ? dir.x : 0) * sp + rnd(-0.8, 0.8), rnd(2, 4) * force, (dir ? dir.z : 0) * sp + rnd(-0.8, 0.8)); o.w.set(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)); });
  }
  function loadOrgans() {
    if (!organSrc) organSrc = modelManifest().then((m) => (m.heart ? loadGLB(m.heart.files[ultra ? 'hi' : 'lo']) : null)).then((h) => {   // the full scan is 50k triangles: Ultra only; the light one (9k) is drawn two-sided so its few gaps don't show through
      if (!h) return null; const b = new THREE.Box3().setFromObject(h.scene), sz = b.getSize(new THREE.Vector3()), k = 0.12 / Math.max(sz.x, sz.y, sz.z);   // an adult heart: about 12 cm
      if (!ultra) h.scene.traverse((o) => { if (o.isMesh) o.material.side = THREE.DoubleSide; });
      for (let i = 0; i < 2; i++) { const g = new THREE.Group(), m = h.scene.clone(true); m.scale.setScalar(k); m.position.copy(b.getCenter(new THREE.Vector3())).multiplyScalar(-k); g.add(m); g.visible = false; root.add(g); organs.push({ m: g, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 99, life: 30, landed: 0 }); }
      return true; }).catch(() => null);
    return organSrc;
  }
  if (hq) setTimeout(() => { if (gore > 1) loadOrgans(); }, 4000);   // ready before the first kill that throws one
  function gibBurst(x, y, z, n, dir = null, force = 1) {
    for (let k = 0; k < n; k++) {
      const g = gibs[gi = (gi + 1) % gibs.length], sc = rnd(0.6, 1.6);
      g.m.position.set(x + rnd(-0.15, 0.15), y + rnd(-0.2, 0.2), z + rnd(-0.15, 0.15)); g.m.scale.setScalar(sc); g.m.visible = true; g.t = 0; g.life = rnd(18, 30); g.landed = 0;
      const sp = rnd(2, 5.5) * force;
      g.v.set((dir ? dir.x * sp * 0.8 : 0) + rnd(-1, 1) * sp * 0.6, rnd(1.5, 4.5) * force, (dir ? dir.z * sp * 0.8 : 0) + rnd(-1, 1) * sp * 0.6);
      g.w.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12));
    }
  }
  function tickGibs(dt) { for (const g of gibs) tickGib(g, dt); for (const g of organs) tickGib(g, dt); flushGibs(); }   // no array built per frame
  function tickGib(g, dt) {
    {
      if (!g.m.visible) return; g.t += dt;
      if (g.t > g.life) { g.m.visible = false; return; }
      if (g.landed > 3) return;
      const px = g.m.position.x, pz = g.m.position.z; g.v.y -= 9.8 * dt; g.m.position.addScaledVector(g.v, dt); g.m.rotation.x += g.w.x * dt; g.m.rotation.y += g.w.y * dt; g.m.rotation.z += g.w.z * dt;
      if (W) {
        const p = g.m.position;
        if (W.ray && (g.v.x || g.v.z)) { /* walls: a chunk that hits one drops straight down */ const L = Math.hypot(g.v.x, g.v.z); if (L > 0.3) { const h = rayAt({ x: p.x, y: p.y, z: p.z }, { x: g.v.x / L, y: 0, z: g.v.z / L }, L * dt + 0.06); if (h) { if (gore > 0) splats.add({ x: h.x, y: h.y, z: h.z }, normalOf(h, { x: g.v.x / L, y: 0, z: g.v.z / L }).clone(), rnd(0.12, 0.25), Math.random() * 6.28, 1, { own: true, color: 0x6a0505, dry: 40, life: 70 }); g.v.x *= -0.2; g.v.z *= -0.2; } } }
        if (W.topAt && W.topAt(p.x, p.z) > p.y + 0.03) { p.x = px; p.z = pz; g.v.x *= -0.2; g.v.z *= -0.2; }   // inside a wall after a long frame: back out
        const gy = W.groundAt(p.x, p.z, p.y + 0.3);
        if (p.y < gy + 0.03) {
          p.y = gy + 0.03; if (!g.landed && gore > 0) splats.add({ x: p.x, y: gy, z: p.z }, { x: 0, y: 1, z: 0 }, rnd(0.18, 0.34), Math.random() * 6.28, rnd(1, 1.8), { own: true, color: 0x5a0404, dry: 40, life: 80 });
          g.landed++; g.v.y *= -0.3; g.v.x *= 0.45; g.v.z *= 0.45; g.w.multiplyScalar(0.4);
          if (g.landed === 1 && audio && Math.random() < 0.4) audio.at('shell', p.x, p.y, p.z, cam, 8);
        }
      }
    }
  }
  function tickFountains(dt) {
    for (let i = fountains.length - 1; i >= 0; i--) {
      const f = fountains[i]; f.t += dt; f.acc += dt;
      const dripT = f.drip ?? 3.5;   // after the pumping stops, the wound keeps dripping for a few seconds
      if (f.t > f.dur + dripT) { fountains.splice(i, 1); continue; }
      const p = f.pos(); if (!p) { fountains.splice(i, 1); continue; }
      if (f.t > f.dur) {
        if (f.acc > 0.22) { f.acc = 0; dropEmit(p.x, p.y - 0.02, p.z, { n: 1, speed: 0.1, up: -0.5, size: 0.01, life: 0.9, spread: 0.1 });
          if (W && Math.random() < 0.35) splats.add({ x: p.x + rnd(-0.05, 0.05), y: W.groundAt(p.x, p.z, p.y), z: p.z + rnd(-0.05, 0.05) }, { x: 0, y: 1, z: 0 }, rnd(0.05, 0.1), Math.random() * 6.28, 1, { own: true, color: 0x5a0505, dry: 40, life: 80 }); }
        continue;
      }
      const k = 1 - f.t / f.dur;   // pumps hard, then weakens (with a pulse, like a heartbeat)
      const pulse = 0.55 + 0.45 * Math.max(0, Math.sin(f.t * 9));
      while (f.acc > 0.04) {
        f.acc -= 0.04;
        dropEmit(p.x, p.y, p.z, { n: dn(6 * k * pulse * GK() + 1), speed: 2.8 * k * pulse + 0.4, up: 2.6 * k + 0.4, size: 0.011, life: 1.1, dir: f.dir, spread: 0.4 });
        if (Math.random() < 0.5 * k) { const m = mist[mi = (mi + 1) % mist.length]; m.s.position.set(p.x, p.y, p.z); m.s.visible = true; m.s.material.color.setHex(0x4a0404).multiplyScalar(lightAt(p.x, p.y, p.z)); m.t = 0; m.life = 0.5; m.v.set(f.dir.x * 1.2 + rnd(-0.4, 0.4), 1.6 * k + 0.3, f.dir.z * 1.2 + rnd(-0.4, 0.4)); m.s.scale.setScalar(rnd(0.12, 0.22)); }
        if (W && Math.random() < 0.25 * k) { const gx = p.x + f.dir.x * rnd(0.3, 1.2) + rnd(-0.3, 0.3), gz = p.z + f.dir.z * rnd(0.3, 1.2) + rnd(-0.3, 0.3); splats.add({ x: gx, y: W.groundAt(gx, gz, p.y), z: gz }, { x: 0, y: 1, z: 0 }, rnd(0.15, 0.3), Math.random() * 6.28, 1.3, { own: true, color: 0x6a0505, dry: 40, life: 80 }); }
      }
    }
  }

  // ---- dropped magazines and gun smoke ----
  const magGeo = new THREE.BoxGeometry(0.03, 0.12, 0.06), magMat = new THREE.MeshLambertMaterial({ color: 0x23252a }), mags = [];
  const _n = new THREE.Vector3(), _d = new THREE.Vector3();

  // W.ray answers with the CELL it hit (integer x, z) and the distance t, not the point: every blood and gib test used
  // the cell corner and no height (y undefined: the spray on a wall had no position and never showed). The point:
  function rayAt(o, d, L) { const h = W.ray(o, d, L); return h ? { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t, t: h.t, side: h.side, under: !!h.under, m: h.m } : null; }
  // a surface normal from a grid hit: walls face back along the shot (axis-aligned), floors face up
  function normalOf(hit, d) {
    if (hit.under) return _n.set(0, -1, 0);   // the underside of a wall over a doorway
    if (!hit.side) {   // a floor: flat, or the ramp's own slope (a mark lying level on a ramp half sank into it)
      const B = W && W.B, i = B && B.rid && W.idx ? W.idx(Math.floor(hit.x), Math.floor(hit.z)) : -1, R = i >= 0 && B.rid[i] >= 0 ? B.ramps[B.rid[i]] : null;
      if (!R) return _n.set(0, 1, 0);
      const s = (R.h1 - R.h0) / R.n; return (R.dir === 'x' ? _n.set(-s, 1, 0) : R.dir === '-x' ? _n.set(s, 1, 0) : R.dir === 'z' ? _n.set(0, 1, -s) : _n.set(0, 1, s)).normalize();
    }
    const fx = hit.x - Math.floor(hit.x), fz = hit.z - Math.floor(hit.z);
    const ex = Math.min(fx, 1 - fx), ez = Math.min(fz, 1 - fz);
    return ex < ez ? _n.set(d.x > 0 ? -1 : 1, 0, 0) : _n.set(0, 0, d.z > 0 ? -1 : 1);
  }

  // ---- where blood may lie: on a floor or a wall that is really there, never on water or lava, never hanging in the air ----
  // a flat mark of this size on the floor at (x, z) near height y: its height and how much of the size fits (it is
  // made smaller beside an edge it would hang over); null where nothing can take it (water, lava, a wall's footprint)
  const _fl = { y: 0, k: 1 };
  function floorAt(x, z, y, size) {
    if (!W) return null; const i = W.idx ? W.idx(Math.floor(x), Math.floor(z)) : 0; if (i < 0 || (W.flag && W.flag[i] === 3)) return null;
    const gy = W.groundAt(x, z, y, 0.05); if (gy < -40 || (W.topAt && W.topAt(x, z) > gy + 0.3)) return null;
    _fl.y = gy; _fl.k = 1; if (!W.topAt || (W.B && W.B.rid && W.B.rid[i] >= 0)) return _fl;   // (a ramp is all slope: left whole)
    const r = size * 0.4; if (Math.abs(W.topAt(x + r, z) - gy) > 0.12 || Math.abs(W.topAt(x - r, z) - gy) > 0.12 || Math.abs(W.topAt(x, z + r) - gy) > 0.12 || Math.abs(W.topAt(x, z - r) - gy) > 0.12) _fl.k = 0.4;
    return _fl;
  }
  // a mark of this size on a wall face at h (n points out of the wall): moved to sit between the floor in front and the
  // wall's top, made smaller if the face is lower than the mark; 0 when there is no face to take it. (A spray on a
  // crate's side used to stand half a metre above its lid.)
  function wallFit(h, n, size) {
    if (!W || !W.topAt) return size; const top = W.topAt(h.x - n.x * 0.05, h.z - n.z * 0.05), bot = W.topAt(h.x + n.x * 0.05, h.z + n.z * 0.05), room = top - bot; if (room < 0.12) return 0;
    let s = Math.min(size, room); const tx = n.z * s * 0.45, tz = -n.x * s * 0.45;   // along the face: not past its end
    if (W.topAt(h.x - n.x * 0.05 + tx, h.z - n.z * 0.05 + tz) < h.y || W.topAt(h.x - n.x * 0.05 - tx, h.z - n.z * 0.05 - tz) < h.y) s *= 0.5;
    h.y = Math.max(bot + s / 2, Math.min(top - s / 2, h.y)); return s;
  }
  // nothing soft and see-through may sit on the crosshair: a puff within 3.5 m of the eye and within a few degrees of
  // where it looks is thinned to 15% (1 further out). Read once per tick from the camera.
  const _fw = new THREE.Vector3(); let fwOk = false;
  function viewClear(p) {
    if (!fwOk) return 1; const cp = cam.position, vx = p.x - cp.x, vy = p.y - cp.y, vz = p.z - cp.z, dep = vx * _fw.x + vy * _fw.y + vz * _fw.z; if (dep > 3.5 || dep < -0.3) return 1;
    const off = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - dep * dep)); if (dep < 0.25) return off < 0.5 ? 0.15 : 1;   // (right at the eye: only what is in front of the face)
    return Math.max(0.15, Math.min(1, (off / dep - 0.04) / 0.14));
  }

  // ---- smoke that fills the space it's in: flood the open floor from the landing cell (walls stop it), stack billows ----
  const smokes = new Map(), smokeMat = new THREE.SpriteMaterial({ map: T.soft2, color: 0xc9c9c6, transparent: true, depthWrite: false });
  function smokeCells(x, z, r) {
    if (!W || !W.idx) return [[x, z]];
    const out = [], seen = new Set(), q = [[Math.floor(x), Math.floor(z)]], h0 = W.groundAt(x, z, 50);
    while (q.length && out.length < 140) {
      const [cx, cz] = q.shift(), key = cx + ',' + cz; if (seen.has(key)) continue; seen.add(key);
      if (Math.hypot(cx + 0.5 - x, cz + 0.5 - z) > r) continue;
      const i = W.idx(cx, cz); if (i < 0) continue; const hh = W.h[i]; if (hh - h0 > 1.4) continue;   // a wall or a high ledge: smoke goes round, not through
      out.push([cx + 0.5, cz + 0.5, hh]);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) q.push([cx + dx, cz + dz]);
    }
    return out;
  }
  function smokeAdd(key, x, y, z, r) {
    const g = new THREE.Group(), billows = [], cells = smokeCells(x, z, r);
    for (const [cx, cz, hh] of cells) for (let k = 0; k < (hq ? 2 : 1); k++) {
      const s = new THREE.Sprite(smokeMat.clone()); const sz = rnd(1.8, 2.8);
      s.position.set(cx + rnd(-0.4, 0.4), Math.max(hh, y - 0.2) + 0.4 + k * rnd(0.9, 1.5), cz + rnd(-0.4, 0.4)); s.scale.setScalar(0.2); s.material.opacity = 0;
      g.add(s); billows.push({ s, sz, base: s.position.clone(), ph: Math.random() * 6.28, hole: 0, d: Math.hypot(cx - x, cz - z) });
    }
    root.add(g); smokes.set(key, { g, billows, t: 0, x, z });
  }
  function smokeTick(dt) {
    for (const sm of smokes.values()) {
      sm.t += dt;
      for (const b of sm.billows) {
        const grow = Math.min(1, Math.max(0, (sm.t - b.d * 0.12) / 1.6));   // rolls outwards from where it landed
        b.hole = Math.max(0, b.hole - dt * 0.6);
        b.s.scale.setScalar(b.sz * (0.3 + 0.7 * grow) * (1 + Math.sin(sm.t * 0.4 + b.ph) * 0.06));
        b.s.position.set(b.base.x + Math.sin(sm.t * 0.23 + b.ph) * 0.25, b.base.y + Math.sin(sm.t * 0.17 + b.ph) * 0.12, b.base.z + Math.cos(sm.t * 0.21 + b.ph) * 0.25);
        b.s.material.opacity = 0.82 * grow * (1 - b.hole);
      }
    }
  }
  // a bullet through smoke leaves a short-lived tunnel; a blast blows a hole that slowly fills back in
  function smokeCut(a, e) {
    if (!smokes.size) return;
    const dx = e.x - a.x, dy = e.y - a.y, dz = e.z - a.z, L2 = dx * dx + dy * dy + dz * dz || 1;
    for (const sm of smokes.values()) for (const b of sm.billows) {
      const p = b.s.position, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / L2));
      const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y, a.z + dz * t - p.z); if (d < 0.7) b.hole = Math.max(b.hole, 0.55 * (1 - d / 0.7));
    }
  }
  function smokePush(x, y, z, r) { for (const sm of smokes.values()) for (const b of sm.billows) { const d = Math.hypot(b.s.position.x - x, b.s.position.z - z); if (d < r) b.hole = Math.max(b.hole, 1 - d / r); } }

  // ---- fire that carpets the ground: floods open cells around the flame, running further downhill ----
  const fires = new Map(), fireMat = new THREE.SpriteMaterial({ map: T.soft2, color: 0xff8a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  function fireAdd(key, x, y, z, r) {
    const g = new THREE.Group(), flames = [];
    let cells = smokeCells(x, z, r + 1.2);
    const h0 = W ? W.groundAt(x, z, y + 1) : y;
    cells = cells.filter(([cx, cz, hh]) => Math.hypot(cx - x, cz - z) <= r || hh < h0 - 0.05);   // past the edge only where it runs downhill (stairs, slopes)
    for (const [cx, cz, hh] of cells) for (let k = 0; k < 3; k++) {
      const s = new THREE.Sprite(fireMat.clone()); s.position.set(cx + rnd(-0.4, 0.4), hh + 0.25, cz + rnd(-0.4, 0.4)); s.scale.setScalar(0.1); g.add(s);
      flames.push({ s, ph: Math.random() * 6.28, d: Math.hypot(cx - x, cz - z) + (hh < h0 - 0.05 ? 1.2 : 0), base: s.position.y });
    }
    root.add(g); fires.set(key, { g, flames, t: 0, x, y, z });
  }
  function fireTick(dt) {
    for (const f of fires.values()) {
      f.t += dt;
      for (const fl of f.flames) {
        const on = Math.min(1, Math.max(0, (f.t - fl.d * 0.18) / 0.4)), fl1 = 0.75 + Math.sin(f.t * 13 + fl.ph) * 0.15 + Math.sin(f.t * 29 + fl.ph * 2) * 0.1;
        fl.s.scale.set(0.42 * on * fl1, 0.95 * on * fl1, 1); fl.s.position.y = fl.base + 0.3 * fl1; fl.s.material.opacity = 0.55 * on;
        fl.s.material.color.setRGB(1, 0.28 + 0.16 * fl1, 0.05);   // tongues of flame, not balls of light
      }
      if (Math.random() < dt * 6 && parts) parts.smoke(f.x + rnd(-1, 1), f.y + 1.4, f.z + rnd(-1, 1), { color: '#2a2622', size: 0.5, grow: 2.4, life: 2.2, rise: 0.8, alpha: 0.35 });
    }
  }

  // ---- water ripples ----
  const ripMat = new THREE.MeshBasicMaterial({ map: T.ring, transparent: true, depthWrite: false, color: 0xdfefff });
  const rips = Array.from({ length: 16 }, () => { const m = new THREE.Mesh(plane, ripMat.clone()); m.rotation.x = -Math.PI / 2; m.visible = false; root.add(m); return { m, t: 1, life: 1, max: 1 }; }); let ri = 0;
  function ripple(x, y, z, size = 1.2, life = 1.1) { const r = rips[ri = (ri + 1) % rips.length]; r.m.position.set(x, y + 0.02, z); r.t = 0; r.life = life; r.max = size; r.m.visible = true; }
  const isWater = (x, z) => W && W.idx && W.flag && W.flag[W.idx(Math.floor(x), Math.floor(z))] === 3 && W.matName && W.matName(W.mat[W.idx(Math.floor(x), Math.floor(z))]) === 'water';

  const api = {
    root,
    // a bullet hitting the world: a hole that matches the material, the debris, ricochet sparks off metal
    // Returns the class it was treated as. o.exit: the far side of a wall-bang (a bigger hole, the debris blown out the
    // way the round was going); o.far: mark only (someone else's round a long way off); o.normal: a face that is not the
    // grid's (a pane of glass, a prop); o.key: a tag to take the mark away with later; o.quiet: no sound
    impact(hit, d, mat, o = NONE) {
      const cls = matClass(mat), S0 = SURFACE[cls] || SURFACE.concrete, n = o.normal || normalOf(hit, d), x = hit.x, y = hit.y, z = hit.z;
      const cp = cam ? cam.position : null, near = !o.far && (!cp || (cp.x - x) * (cp.x - x) + (cp.z - z) * (cp.z - z) < 45 * 45);
      if (cls === 'water') { ripple(x, y, z, 0.8, 0.9); if (near && parts) parts.emit(x, y + 0.05, z, { n: 8, colors: ['#e8f4ff', '#cfe4f4'], speed: 1.2, up: 2.2, size: 0.03, life: 0.7 }); if (near && !o.quiet) thud('water', x, y, z); return cls; }
      if (cls === 'flesh') return cls;
      const big = o.exit ? 1.5 : 1;
      marks.add(hit, n, rnd(S0.size[0], S0.size[1]) * big, MARK_UV[cls] || MARK_UV.concrete, undefined, 1, markLife, o.key || 0);
      if (!near) return cls;
      const T0 = tintOf(mat, cls), ox = x + n.x * 0.04, oy = y + n.y * 0.04, oz = z + n.z * 0.04;
      // the pieces leave the face: off it for a hit, along the round where it came out the back
      if (o.exit) _d.set(n.x * 0.3 - d.x * 0.8, n.y * 0.3 - d.y * 0.8, n.z * 0.3 - d.z * 0.8); else _d.set(n.x * 0.7, n.y * 0.7, n.z * 0.7);   // (for an exit d points back into the wall: the caller's way of getting the outward face)
      if (parts) {
        parts.emit(ox, oy, oz, { n: Math.round(S0.n * big), colors: T0.chips, speed: S0.v, up: S0.up ?? 0.6, size: S0.chip, life: S0.life ?? 0.6, g: S0.g ?? 1, spread: 0.55, dir: _d, stretch: S0.stretch || 1, glow: !!S0.glow });
        if (T0.dust) parts.smoke(ox + n.x * 0.05, oy + n.y * 0.05, oz + n.z * 0.05, { n: dn(o.exit ? 3 : 2), color: T0.dust, size: S0.puff * big, life: 1.1, rise: 0.15, alpha: 0.5 });
      }
      if (S0.sparks) {   // metal throws a fan of sparks mirrored about the face; stone and tile only now and then
        const k = S0.sparks >= 4 ? dn(S0.sparks) : Math.random() < 0.3 * density ? S0.sparks + 1 : 0;
        if (k) { const dot = d.x * n.x + d.y * n.y + d.z * n.z; _d.set(d.x - 2 * dot * n.x, d.y - 2 * dot * n.y, d.z - 2 * dot * n.z); sparks(x + n.x * 0.03, y + n.y * 0.03, z + n.z * 0.03, k, { dir: _d, speed: 7, up: 0.5, life: 0.3, cone: 0.6 }); }
      }
      if (!o.quiet) thud(S0.snd, x, y, z);
      return cls;
    },
    // someone else's round: the mark and the debris where their shot ended on a wall or the floor (their end point is all
    // that is sent; the surface is found here, on this machine's copy of the map: nothing more goes over the network)
    impactAlong(a, e) {
      if (!W || !W.ray || !a || !e) return null;
      const dx = e[0] - a[0], dy = e[1] - a[1], dz = e[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 0.2) return null;
      _sd.set(dx / L, dy / L, dz / L); _ro.x = a[0]; _ro.y = a[1]; _ro.z = a[2];
      const h = W.ray(_ro, _sd, L + 0.25, Math.max(0, L - 0.6)); if (!h) return null;   // only a surface AT the end counts (a round that stopped in a body ends in mid-air)
      _hp.x = a[0] + _sd.x * h.t; _hp.y = a[1] + _sd.y * h.t; _hp.z = a[2] + _sd.z * h.t; _hp.side = h.side; _hp.under = !!h.under;
      return api.impact(_hp, _sd, W.matName ? W.matName(h.m) : 'concrete');
    },
    // a knife meeting a wall: a scraped groove along the swing
    gouge(hit, d, swing = 0) { const n = normalOf(hit, d); marks.add(hit, n, rnd(0.18, 0.26), MARK_UV.gouge, swing ? 0.1 * swing : Math.PI / 2, 1, markLife * 2); sparks(hit.x + n.x * 0.03, hit.y, hit.z + n.z * 0.03, dn(5), { dir: n, speed: 3, life: 0.2, cone: 1 }); },
    // a mark of any kind on any face (destruct.js: cracks in a pane, a split in a crate)
    mark(p, n, size, kind, key = 0, life = markLife, spin, stretch = 1) { return marks.add(p, n, size, MARK_UV[kind] || MARK_UV.concrete, spin, stretch, life, key); },
    unmark(key) { marks.removeKey(key); },
    sparks(x, y, z, n, o) { sparks(x, y, z, dn(n), o); },
    lightAt,
    // settings: effects density (0.25 sparse .. 2 dense, default 1) and how long marks stay (seconds, default 30; 0 = none are left)
    setFx({ density: k = density, decalLife: s = markLife } = {}) {
      density = Math.max(0.25, Math.min(2, +k || 1)); markLife = Math.max(0, Math.min(600, Number.isFinite(+s) ? +s : 30));
      marks.setCap(120 * density); for (const r of [splats, sprays, drips, pools]) r.setCap(Math.min(1, density)); if (parts) parts.density = density;
    },
    get density() { return density; }, get decalLife() { return markLife; },
    counts() { return { marks: marks.count, markCap: marks.cap, splats: splats.count, sprays: sprays.count, drips: drips.count, pools: pools.count, bloodCap: splats.cap + sprays.cap + drips.cap + pools.cap, sparks: SPK, drops: DN, gibs: GN }; },
    // a hit on a body: a burst of mist and droplets along the shot, and a splat on whatever is behind them. Where it
    // landed decides how it looks (group: the game's own hit groups; without one, heavy = a head hit as before):
    //   head: a fine wide mist and the furthest, highest spray; chest: the standard burst straight through;
    //   stomach: slower, darker, less mist, and it runs: drops falling at his feet; legs: a short low spray angled
    //   at the floor, marks on the ground just behind him, nothing at wall height
    blood(x, y, z, d, heavy = false, group = null) {
      const H = HIT[group] || (heavy ? HIT.head : HIT.chest), lit = lightAt(x, y, z);
      if (noBlood) { for (let k = 0; k < (heavy ? 3 : 2); k++) { const m = mist[mi = (mi + 1) % mist.length]; m.s.position.set(x, y, z); m.s.visible = true; m.t = 0; m.life = rnd(0.2, 0.35); m.v.set(d.x * rnd(0.5, 1.2) + rnd(-0.3, 0.3), rnd(0.1, 0.5), d.z * rnd(0.5, 1.2) + rnd(-0.3, 0.3)); m.s.scale.setScalar(rnd(0.12, 0.2)); m.s.material.color.setHex(0xcfc8bc); } return; }
      const G = GK();
      for (let k = 0, nm = dn((heavy ? 8 : 4) * G * H.mist); k < nm; k++) {
        const m = mist[mi = (mi + 1) % mist.length]; m.s.position.set(x, y, z); m.s.visible = true; m.t = 0; m.life = rnd(0.35, 0.6); m.s.material.color.setHex(0x4a0404).multiplyScalar(lit);   // the mist takes the light of the room it is in
        m.v.set((d.x * rnd(1.5, 3) + rnd(-0.6, 0.6)) * H.sp, d.y * 2 + rnd(-0.2, 0.6) - H.down * 2, (d.z * rnd(1.5, 3) + rnd(-0.6, 0.6)) * H.sp); m.s.scale.setScalar(rnd(0.15, 0.28) * (group === 'head' ? 1.2 : 1));
      }
      _bd.x = d.x; _bd.y = d.y - H.down; _bd.z = d.z;
      dropEmit(x, y, z, { n: dn((heavy ? 26 : 14) * G * H.n), speed: (2.6 + (gore > 1 ? 1.4 : 0)) * H.sp, up: H.up, size: 0.01, life: 1.0, dir: _bd, spread: (0.45 + (gore > 1 ? 0.2 : 0)) * H.fan });   // the spray: beads and streaks along the shot
      if (gore > 0) { _bb.x = -d.x * 0.6; _bb.y = 0.1; _bb.z = -d.z * 0.6; dropEmit(x, y, z, { n: dn(10 * G * H.n), speed: 0.8, up: 0.3, size: 0.006, life: 0.5, dir: _bb, spread: 0.8 }); }   // back spatter toward the shooter
      if (H.run && gore > 0) { _bb.x = 0; _bb.y = -0.4; _bb.z = 0; dropEmit(x, y - 0.05, z, { n: dn(8 * G), speed: 0.5, up: 0.05, size: 0.011, life: 1.2, dir: _bb, spread: 0.35 }); }   // a gut wound runs: heavy drops straight down
      if (!W) return;
      // the spray follows the shot: streaked droplets fanned out behind the victim, on the wall (running down it) or the floor
      const fan = Math.max(1, Math.round((gore > 1 ? (heavy ? 4 : 3) : gore > 0 ? 2 : 1) * Math.min(1.5, density)));
      for (let k = 0; k < fan; k++) {
        const a = k ? rnd(-0.35, 0.35) * H.fan : rnd(-0.08, 0.08), dd = _sd.set(d.x * Math.cos(a) - d.z * Math.sin(a), d.y - 0.12 - H.down + (k ? rnd(-0.2, 0.15) : 0), d.x * Math.sin(a) + d.z * Math.cos(a));
        const h2 = rayAt({ x, y, z }, dd, (k ? 4.5 : 3.2) * H.reach);
        if (h2 && h2.side) {   // a wall behind him: on its face, fitted to it, and what hits it runs down
          const n = normalOf(h2, dd).clone(), along = Math.abs(dd.x * n.x + dd.y * n.y + dd.z * n.z), big = (heavy ? 1.3 : 1) * (1 - Math.min(0.5, Math.hypot(h2.x - x, h2.z - z) / 9)), sz = wallFit(h2, n, rnd(0.45, 0.8) * big);
          if (sz <= 0) continue;
          sprays.add({ x: h2.x, y: h2.y, z: h2.z }, n, sz, 0, 1 + (1 - along) * 1.4 * Math.min(1, sz / 0.45), { own: true, dry: 45, life: 100, along: dd });
          if (gore > 0) for (let j = 0; j < (heavy ? 3 : 1 + (gore > 1 ? 1 : 0)); j++) {
            const sx = h2.x + n.z * rnd(-0.2, 0.2) * sz, sz2 = h2.z - n.x * rnd(-0.2, 0.2) * sz, sy = h2.y + rnd(-0.1, 0.12) * sz, fl = W.groundAt(sx + n.x * 0.1, sz2 + n.z * 0.1, sy) + 0.02;
            if (sy - fl > 0.1) drips.add({ x: sx, y: sy, z: sz2 }, n, rnd(0.08, 0.14), 0, 1, { own: true, drip: rnd(0.35, 1.2) * (heavy ? 1.3 : 1), floor: fl, dry: 50, life: 120 });
          }
        } else {   // open ground (or the floor itself): where the spray comes down, if there is a floor there to take it
          const gx = h2 ? h2.x : x + dd.x * rnd(0.8, 2.2) * H.reach, gz = h2 ? h2.z : z + dd.z * rnd(0.8, 2.2) * H.reach, sz = rnd(0.4, 0.7) * (heavy ? 1.3 : 1), F = floorAt(gx, gz, h2 ? h2.y + 0.1 : y, sz);
          if (F) sprays.add({ x: gx, y: F.y, z: gz }, _up, sz * F.k, 0, rnd(1.4, 2.2), { own: true, dry: 45, life: 100, along: dd });
        }
      }
      if (gore > 0) { const gx = x + d.x * 0.3, gz = z + d.z * 0.3, F = floorAt(gx, gz, y, 0.25); if (F) splats.add({ x: gx, y: F.y, z: gz }, _up, rnd(0.15, 0.3) * F.k, Math.random() * 6.28, 1, { own: true, dry: 40, life: 80 }); }   // drops straight down under the wound
    },
    // the dead: a pool that spreads out underneath and darkens
    // the dead: a pool that creeps out from under them (a lobe runs downhill after a few seconds); on sand, dirt and
    // grass it soaks in: a dull, wider wet stain round a smaller glossy middle that dries sooner
    pool(x, y, z) {
      if (noBlood) return;
      if (W && !floorAt(x, z, y + 1, 1)) return;   // (he died in water or lava, or on no floor at all: nothing to pool on)
      const gy = W ? W.groundAt(x, z, y + 1) : y, big = ([0.7, 1.3, 2][gore] || 1) * (W ? 0.5 + 0.5 * _fl.k : 1), px = x + rnd(-0.2, 0.2), pz = z + rnd(-0.2, 0.2);
      const soft = W && W.matName && softGround(W.matName(W.mat[W.idx(Math.floor(px), Math.floor(pz))]));
      if (soft) pools.add({ x: px, y: gy - 0.002, z: pz }, _up, 0.2, Math.random() * 6.28, 1, { own: true, soak: true, grow: 0.09 * big, max: rnd(1.4, 1.9) * big, dry: 90, life: 140, opacity: 0.8 });
      pools.add({ x: px, y: gy, z: pz }, _up, 0.15, Math.random() * 6.28, 1, { own: true, grow: 0.12 * big, max: rnd(1.0, 1.5) * big * (soft ? 0.8 : 1), dry: soft ? 35 : 70, life: 140, opacity: 0.97 });
      if (W && pending.length < 16) {   // the creep: the lowest way out, a few seconds later
        let bx = rnd(-1, 1), bz = rnd(-1, 1), lo = gy + 0.01;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const h = W.groundAt(px + dx * 0.9, pz + dz * 0.9, gy + 0.3); if (h < lo) { lo = h; bx = dx; bz = dz; } }
        const L = Math.hypot(bx, bz) || 1; pending.push({ t: rnd(3, 6), x: px + bx / L * 0.55 * big, z: pz + bz / L * 0.55 * big, big, soft });
      }
    },
    // gore: chunks flying from a body (explosions, a head that came off), and a wound that pumps (pos() follows the body)
    gibs(x, y, z, n, dir = null, force = 1) { if (noBlood) return; if (gore > 0) gibBurst(x, y, z, Math.round(n * (gore > 1 ? 1 : 0.5) * Math.min(1, density)), dir, force); if (gore > 1 && n >= 20) organ(x, y, z, dir, force); },
    // a hit that stays: entry (and exit) wound on the bone, and the wound keeps bleeding: drops run off it to the floor
    wound(bone, p, dir, size = 0.04, exit = false, bleed = 0) { if (noBlood || (gore < 1 && exit)) return null; const m = wound(bone, p, dir, size, exit);
      if (m && bleed > 0 && gore > 0) { const wp = new THREE.Vector3(); fountains.push({ pos: () => (m.parent && m.visible ? m.getWorldPosition(wp) : null), dur: 0.01, dir: { x: 0, y: -1, z: 0 }, t: 0, acc: 0, drip: bleed }); }
      return m; },
    // under: one player's model (their wounds only, on respawn); none: every wound (a new round)
    clearWounds(under = null) { for (const m of wounds) { if (!m.parent) continue; if (under) { let a = m.parent; while (a && a !== under) a = a.parent; if (!a) continue; } m.parent.remove(m); } },
    heart(x, y, z, dir, force = 1) { if (gore > 1 && !noBlood) organ(x, y, z, dir, force); },   // a torso blown open (max gore)
    fountain(pos, dur = 2.2, dir = { x: 0, y: 1, z: 0 }) { if (gore > 0 && !noBlood) fountains.push({ pos, dur: dur * (gore > 1 ? 1 : 0.5), dir, t: 0, acc: 0 }); },
    // a severed head or arm flying off with the shot (gore max), and the cap for the stump left behind (on a bone)
    limb(kind, x, y, z, dir, color, force = 1, piece = null) { if (gore > 1 && !noBlood) limb(kind, x, y, z, dir, color, force, piece); },
    stumpCap(bone, child, radius) {   // child: the bone that came off (the cap sits at its joint, facing along it)
      if (noBlood || gore < 2 || !bone || !child) return null; const c = caps[ci = (ci + 1) % caps.length]; if (c.parent) c.parent.remove(c);
      c.position.copy(child.position); c.quaternion.setFromUnitVectors(_n.set(0, 0, 1), _d.copy(child.position).normalize()); c.scale.setScalar(radius * 0.01 / Math.max(1e-6, bone.getWorldScale(_lp).x));   // radius in cm, whatever units the rig's bones use
      c.visible = true; bone.add(c); return c;
    },
    setGore(n) { noBlood = (n | 0) < 0; gore = Math.max(0, Math.min(2, n | 0)); if (noBlood) mistTint(0xcfc8bc); else mistTint(null); },
    get noBlood() { return noBlood; },
    get gore() { return gore; },
    // an HE grenade: shrapnel sparks bouncing everywhere, a flash that lights the room, a scorch mark, the smoke blown back
    he(x, y, z) {
      sparks(x, y + 0.2, z, dn(hq ? 160 : 80), { speed: 11, up: 3, life: 0.7 });
      blast.position.set(x, y + 0.8, z); blast.intensity = 60; blastT = 0.18;
      const gy = W ? W.groundAt(x, z, y + 1) : y; marks.add(_hp0.set(x, gy, z), _up, rnd(2.2, 2.8), MARK_UV.scorch, undefined, 1, markLife * 4);
      smokePush(x, y, z, 5);
      if (parts) for (let k = 0; k < 6; k++) parts.smoke(x + rnd(-0.8, 0.8), y + rnd(0.2, 1.2), z + rnd(-0.8, 0.8), { color: '#3a342c', size: 0.8, grow: 3, life: 2.4, rise: 0.6, alpha: 0.55 });
    },
    // every shot: the muzzle lights the shooter's hands, gun and the walls around them for a few milliseconds
    muzzle(x, y, z, k = 1) { muzzle.position.set(x, y, z); muzzle.intensity = 14 * k; muzzleT = 0.05; },
    // after a burst the barrel smokes for a moment
    barrelSmoke(x, y, z) { if (parts) parts.smoke(x, y, z, { color: '#d8d4cc', size: 0.05, grow: 2.2, life: 1.4, rise: 0.35, drift: 0.05, alpha: 0.22 }); },
    // a reload drops the empty magazine: it falls, bounces once and lies there for a while
    dropMag(x, y, z, yaw) {
      const m = mags.length >= 12 ? mags.shift() : { o: new THREE.Mesh(magGeo, magMat) };
      m.o.position.set(x, y, z); m.o.rotation.set(rnd(-0.3, 0.3), yaw, rnd(-0.3, 0.3)); m.v = new THREE.Vector3(rnd(-0.3, 0.3), -0.5, rnd(-0.3, 0.3)); m.t = 0; m.b = 0; m.spin = rnd(-6, 6);
      if (!m.o.parent) root.add(m.o); mags.push(m);
    },
    tracer(a, e) { smokeCut(a, e); },
    smoke: { add: smokeAdd, remove(key) { const s = smokes.get(key); if (s) { root.remove(s.g); smokes.delete(key); } }, has: (k) => smokes.has(k) },
    fire: { add: fireAdd, remove(key) { const f = fires.get(key); if (f) { root.remove(f.g); fires.delete(key); } }, has: (k) => fires.has(k) },
    // walking (or falling) through shallow water
    wade(x, y, z, speed) { if (speed > 1 && isWater(x, z) && Math.random() < 0.12 * speed) { ripple(x, W.groundAt(x, z, y + 1), z, 0.9 + speed * 0.1, 1.2); if (Math.random() < 0.3 && parts) parts.emit(x, y + 0.05, z, { n: 4, colors: ['#e8f4ff'], speed: 1, up: 1.6, size: 0.025, life: 0.5 }); } },
    tick(dt) {
      tickSparks(dt);
      if (muzzleT > 0) { muzzleT -= dt; if (muzzleT <= 0) muzzle.intensity = 0; }
      if (blastT > 0) { blastT -= dt; blast.intensity = Math.max(0, 60 * blastT / 0.18); }
      fwOk = !!(cam && cam.getWorldDirection); if (fwOk) cam.getWorldDirection(_fw);
      for (const m of mist) { if (!m.s.visible) continue; m.t += dt; const k = m.t / m.life; if (k >= 1) { m.s.visible = false; continue; } m.v.y -= 3 * dt; m.s.position.addScaledVector(m.v, dt); m.s.scale.multiplyScalar(1 + dt * 1.8); m.s.material.opacity = 0.75 * (1 - k) * viewClear(m.s.position); }
      for (const r of rips) { if (!r.m.visible) continue; r.t += dt; const k = r.t / r.life; if (k >= 1) { r.m.visible = false; continue; } r.m.scale.setScalar(0.1 + r.max * k); r.m.material.opacity = 0.6 * (1 - k); }
      for (const m of mags) {
        m.t += dt; if (m.t > 25) { m.o.visible = false; continue; } m.o.visible = true; if (m.b > 1) continue;
        m.v.y -= 9.8 * dt; m.o.position.addScaledVector(m.v, dt); m.o.rotation.x += m.spin * dt;
        const gy = W ? W.groundAt(m.o.position.x, m.o.position.z, m.o.position.y + 0.2) : 0;
        if (m.o.position.y < gy + 0.03) { m.o.position.y = gy + 0.03; m.v.y *= -0.25; m.v.x *= 0.4; m.v.z *= 0.4; m.spin *= 0.3; m.b++; m.o.rotation.x = Math.PI / 2 * (m.b > 1 ? 1 : 0.8); if (m.b === 1 && audio) audio.at('shell', m.o.position.x, m.o.position.y, m.o.position.z, cam, 10); }
      }
      clock += dt; marks.tick(dt); splats.tick(dt); sprays.tick(dt); drips.tick(dt); pools.tick(dt);
      for (let i = pending.length - 1; i >= 0; i--) { const q = pending[i]; q.t -= dt; if (q.t > 0) continue; pending.splice(i, 1); if (!W) continue; const gy = W.groundAt(q.x, q.z, 50); pools.add({ x: q.x, y: gy, z: q.z }, _up, 0.1, Math.random() * 6.28, 1.4, { own: true, grow: 0.06 * q.big, max: rnd(0.6, 0.9) * q.big, dry: q.soft ? 35 : 70, life: 130, opacity: 0.95 }); }
      smokeTick(dt); fireTick(dt); tickDrops(dt); tickGibs(dt); tickLimbs(dt); tickFountains(dt);
    },
    setWorld(w) { W = w; api.clear(); },
    clear() {
      marks.clear(); splats.clear(); sprays.clear(); drips.clear(); pools.clear();
      for (const k of [...smokes.keys()]) api.smoke.remove(k); for (const k of [...fires.keys()]) api.fire.remove(k);
      for (const m of mags) root.remove(m.o); mags.length = 0;
      for (const g of gibs) g.m.visible = false; flushGibs(); for (const o of organs) o.m.visible = false; dSA.fill(0); fountains.length = 0; pending.length = 0; for (const m of wounds) if (m.parent) m.parent.remove(m); for (const L of limbs) L.g.visible = false; for (const c of caps) { if (c.parent) c.parent.remove(c); c.visible = false; }
    },
  };
  return api;
}
