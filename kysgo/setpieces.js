// Set pieces: the things the story's script puts on screen that no map has. A film crew's camera, lamp and wind machine
// on the range, two pairs of shoes by a front door, a gift bag with a rubber giraffe, a staff door that talks, Death's
// clipboard, a paper bag of birthday cards, the rec hall's balloons and vent, forty-two folding chairs, a bus with an
// ad on it, and the children at a seventh birthday party.
// Looks only: nothing here has collision, so no bot, bullet, goal or path ever meets it, and it is drawn only by the story
// screen for the mission that names it (never in a match, never on a map's own multiplayer copy). Everything is built
// from a few merged primitives in vertex colour (one or two draw calls a piece; the 42 chairs are one instanced mesh).
// Children are not people bodies made small: they are simple stylised figures, a big head and short limbs, no face but
// two dark eyes, built here like the other props (a real child's body would need its own capture; the script lets them
// stand at the edge of the party).
// Worn pieces (the bag in Ricky's hand, his chocolate coins, Death's clipboard, Cancer's card bag) follow a bone of the
// wearer's body each frame (wear()), or the body's root on the old built bodies that have no bones.
import * as THREE from '../sdk/three.module.min.js';
import { litPatch } from './world.js';
import { markCaster } from './graphics.js';

const BACK = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);   // a body faces its own -z (as the camera does): a carried piece's front (+z) is turned to it
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
const place = (g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => g.applyMatrix4(_m.compose(_p.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2])));
const span = (g, a, b) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _q.setFromUnitVectors(_UP, d.normalize()); return g.applyMatrix4(_m.compose(_p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(1, 1, 1))); };
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d), CYL = (a, b, h, n = 16, hs = 1, openEnd = false) => new THREE.CylinderGeometry(a, b, h, n, hs, openEnd), SPH = (r, a = 16, b = 12, ...arc) => new THREE.SphereGeometry(r, a, b, ...arc), CAP = (r, l, n = 10) => new THREE.CapsuleGeometry(r, l, 4, n), TOR = (R, r, a = 8, b = 24, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, a, b, arc);
const leg = (r, a, b) => span(CYL(r, r, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 8), a, b);

// one geometry per surface kind (rough / metal / glow), colours in the vertices
function merge(list) {
  let n = 0; const gs = list.map(([g0, c]) => { const g = g0.index ? g0.toNonIndexed() : g0; if (g !== g0) g0.dispose(); if (!g.attributes.normal) g.computeVertexNormals(); n += g.attributes.position.count; return [g, new THREE.Color(c)]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const [g, c] of gs) { const k = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); for (let i = 0; i < k; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; } o += k; g.dispose(); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.computeBoundingSphere(); return out;
}
const MATS = new Map();
const mat = (kind) => { if (!MATS.has(kind)) { const [ro, me] = { matte: [0.85, 0], cloth: [0.95, 0], plastic: [0.45, 0], paper: [0.8, 0], metal: [0.42, 0.55], steel: [0.36, 0.6], gloss: [0.25, 0] }[kind] || [0.8, 0];
  MATS.set(kind, kind === 'glow' ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) : litPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ro, metalness: me }), 'dyn')); } return MATS.get(kind); };
// a piece in the making: add(kind, geometry, colour); done() gives the group
function kit() { const parts = new Map(); return { add(kind, g, c) { if (!parts.has(kind)) parts.set(kind, []); parts.get(kind).push([g, c]); return g; },
  done(g = new THREE.Group()) { for (const [k, l] of parts) { const m = new THREE.Mesh(merge(l), mat(k)); m.name = k; g.add(m); } return g; } }; }
// text on a panel (a sign, the bus's ad, the door's maker): a canvas where the page has one, a plain panel where it has not (tests)
const TEX = new Map();
function label(key, w, h, draw) {
  if (TEX.has(key)) return TEX.get(key); let t = null;
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext && c.getContext('2d'); if (g && g.fillRect) { draw(g, w, h); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; } }
  TEX.set(key, t); return t;
}
const panel = (tex, w, h, col = '#ffffff', ro = 0.7) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), litPatch(new THREE.MeshStandardMaterial({ color: tex ? '#ffffff' : col, map: tex || null, roughness: ro }), 'dyn')); m.name = 'label'; return m; };
const BRAND = (g, w, h) => { g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, w, h); g.fillStyle = '#b0302a'; g.beginPath(); g.arc(h * 0.5, h * 0.5, h * 0.36, 0, 7); g.fill(); g.fillStyle = '#e9e4d6'; g.font = `900 ${h * 0.42}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('B', h * 0.5, h * 0.53);
  g.fillStyle = '#2a2a2a'; g.textAlign = 'left'; g.font = `800 ${h * 0.3}px system-ui,sans-serif`; g.fillText('BRISKET', h * 1.02, h * 0.36); g.font = `600 ${h * 0.2}px system-ui,sans-serif`; g.fillText('FAMILY BRANDS', h * 1.02, h * 0.68); };

// ---- the pieces (+z is their front: placed facing what they face) ----------------------------------------------------------
const B = {
  // a film camera on a wooden-legged tripod: the body, a long lens with a matte box, two film reels on top, the eyepiece behind
  camera() { const k = kit();
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, f = [Math.sin(a) * 0.5, 0.02, Math.cos(a) * 0.5]; k.add('matte', leg(0.022, [0, 1.28, 0], f), '#6a4a2e'); k.add('metal', place(CYL(0.026, 0.03, 0.05, 8), f), '#2a2a2a'); k.add('metal', leg(0.008, [f[0] * 0.45, 0.62, f[2] * 0.45], [0, 0.66, 0]), '#3a3a3a'); }
    k.add('metal', place(CYL(0.09, 0.08, 0.09), [0, 1.32, 0]), '#262626'); k.add('metal', place(BOX(0.16, 0.06, 0.2), [0, 1.39, 0]), '#2e2e2e'); k.add('metal', leg(0.012, [0, 1.38, -0.08], [0.05, 1.2, -0.48]), '#1e1e1e');
    k.add('matte', place(BOX(0.2, 0.24, 0.42), [0, 1.54, 0]), '#2a2c2e'); k.add('matte', place(BOX(0.205, 0.04, 0.3), [0, 1.67, -0.02]), '#3a3c40');
    k.add('metal', place(CYL(0.075, 0.08, 0.22, 20), [0, 1.53, 0.31], [Math.PI / 2, 0, 0]), '#16171a'); k.add('metal', place(CYL(0.082, 0.082, 0.02, 20), [0, 1.53, 0.26], [Math.PI / 2, 0, 0]), '#8a8c90');
    k.add('matte', place(BOX(0.28, 0.2, 0.012), [0, 1.53, 0.47]), '#121212'); for (const s of [-1, 1]) k.add('matte', place(BOX(0.012, 0.2, 0.14), [s * 0.14, 1.53, 0.41]), '#121212'); k.add('matte', place(BOX(0.28, 0.012, 0.14), [0, 1.63, 0.41]), '#121212');
    k.add('gloss', place(CYL(0.07, 0.07, 0.02, 20), [0, 1.535, 0.425], [Math.PI / 2, 0, 0]), '#2a3e5a');
    for (const z of [-0.12, 0.1]) { k.add('matte', place(CYL(0.13, 0.13, 0.06, 24), [0, 1.82, z], [0, 0, Math.PI / 2]), '#1c1d20'); k.add('metal', place(CYL(0.03, 0.03, 0.065, 10), [0, 1.82, z], [0, 0, Math.PI / 2]), '#7a7c80'); }
    k.add('matte', place(BOX(0.06, 0.1, 0.06), [0, 1.71, -0.01]), '#1c1d20'); k.add('matte', place(CYL(0.025, 0.035, 0.14, 12), [-0.06, 1.6, -0.27], [Math.PI / 2, 0, 0]), '#111');
    k.add('glow', place(SPH(0.012, 8, 6), [0.08, 1.64, 0.2]), '#ff2a1a'); return k.done(); },
  // a film lamp on a stand: a fresnel head with four barn doors on a yoke, the stand's three legs and a cable to the floor
  lamp() { const k = kit();
    for (let i = 0; i < 3; i++) { const a = i * 2.094, f = [Math.sin(a) * 0.55, 0.02, Math.cos(a) * 0.55]; k.add('metal', leg(0.014, [0, 0.42, 0], f), '#3a3c40'); k.add('matte', place(SPH(0.03, 8, 6), f), '#1a1a1a'); }
    k.add('metal', place(CYL(0.022, 0.026, 1.5, 10), [0, 1.15, 0]), '#8a8e94'); k.add('metal', place(CYL(0.016, 0.016, 0.42, 10), [0, 2.05, 0]), '#a0a4aa');
    k.add('metal', place(BOX(0.42, 0.03, 0.04), [0, 2.24, 0]), '#2a2a2c'); for (const s of [-1, 1]) k.add('metal', place(BOX(0.03, 0.26, 0.04), [s * 0.2, 2.36, 0]), '#2a2a2c');
    k.add('matte', place(CYL(0.17, 0.15, 0.34, 24), [0, 2.42, 0], [Math.PI / 2, 0, 0]), '#2c2e32'); k.add('matte', place(BOX(0.22, 0.18, 0.12), [0, 2.42, -0.2]), '#26282c');
    for (const [x, y, rz, w] of [[0, 0.2, 0, 0.34], [0, -0.2, 0, 0.34], [0.2, 0, Math.PI / 2, 0.3], [-0.2, 0, Math.PI / 2, 0.3]]) k.add('matte', place(BOX(w, 0.006, 0.17), [x * 1.05, 2.42 + y * 1.05, 0.25], [x ? 0 : (y > 0 ? -0.45 : 0.45), 0, rz + (x > 0 ? 0.45 : x < 0 ? -0.45 : 0)]), '#1d1e22');
    k.add('glow', place(CYL(0.15, 0.15, 0.01, 24), [0, 2.42, 0.172], [Math.PI / 2, 0, 0]), '#fff1cc');
    k.add('matte', span(CYL(0.008, 0.008, 1, 6), [0, 2.3, -0.22], [0.05, 0.9, -0.12]), '#111'); k.add('matte', span(CYL(0.008, 0.008, 1, 6), [0.05, 0.9, -0.12], [0.3, 0.01, -0.7]), '#111'); k.add('matte', span(CYL(0.008, 0.008, 1, 6), [0.3, 0.01, -0.7], [1.6, 0.01, -1.4]), '#111');
    return k.done(); },
  // a big drum fan on a wheeled cart: the cage, its spokes, the motor, four blades that turn while the set plays
  windmachine() { const k = kit(), g = new THREE.Group();
    k.add('metal', place(BOX(0.9, 0.06, 0.5), [0, 0.22, 0]), '#3a5a7a'); for (const x of [-0.38, 0.38]) for (const z of [-0.2, 0.2]) { k.add('matte', place(CYL(0.08, 0.08, 0.05, 14), [x, 0.08, z], [0, 0, Math.PI / 2]), '#151515'); k.add('metal', place(BOX(0.04, 0.12, 0.04), [x, 0.16, z]), '#3a3a3a'); }
    for (const s of [-1, 1]) k.add('metal', leg(0.025, [s * 0.36, 0.24, 0], [s * 0.5, 0.82, 0]), '#3a5a7a');
    const c = [0, 0.82, 0];
    for (const z of [-0.16, 0.16]) k.add('metal', place(TOR(0.52, 0.016, 8, 40), [c[0], c[1], z]), '#2a2c30');
    k.add('metal', place(CYL(0.53, 0.53, 0.32, 40, 1, true), c, [Math.PI / 2, 0, 0]), '#3a5a7a');
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; k.add('metal', leg(0.005, [0, 0.82, 0.17], [Math.cos(a) * 0.52, 0.82 + Math.sin(a) * 0.52, 0.17]), '#2a2c30'); }
    for (const R of [0.17, 0.34]) k.add('metal', place(TOR(R, 0.005, 6, 32), [0, 0.82, 0.17]), '#2a2c30');
    k.add('metal', place(CYL(0.13, 0.15, 0.24, 20), [0, 0.82, -0.2], [Math.PI / 2, 0, 0]), '#2a2a2c'); k.done(g);
    const bk = kit(); for (let i = 0; i < 4; i++) bk.add('metal', place(BOX(0.12, 0.44, 0.012), [Math.cos(i * Math.PI / 2) * 0.24, Math.sin(i * Math.PI / 2) * 0.24, 0], [0, 0.35, i * Math.PI / 2 - Math.PI / 2]), '#b8bcc0'); bk.add('metal', place(CYL(0.06, 0.06, 0.06, 14), [0, 0, 0], [Math.PI / 2, 0, 0]), '#5a5c60');
    const blades = bk.done(); blades.position.set(0, 0.82, 0.04); g.add(blades); g.userData.spin = blades; g.userData.spinRate = 9; return g; },
  // a director's chair: crossed wooden legs, black canvas seat and back
  chair_dir() { const k = kit();
    for (const s of [-1, 1]) { k.add('matte', leg(0.018, [s * 0.25, 0.01, -0.22], [s * 0.25, 0.62, 0.2]), '#a07a4a'); k.add('matte', leg(0.018, [s * 0.25, 0.01, 0.2], [s * 0.25, 0.62, -0.22]), '#a07a4a'); k.add('matte', place(BOX(0.04, 0.04, 0.46), [s * 0.25, 0.64, 0]), '#a07a4a'); k.add('matte', place(BOX(0.035, 0.5, 0.035), [s * 0.25, 0.9, -0.21]), '#a07a4a'); k.add('matte', place(BOX(0.05, 0.04, 0.4), [s * 0.25, 0.86, 0]), '#a07a4a'); }
    k.add('cloth', place(BOX(0.5, 0.012, 0.4), [0, 0.63, 0]), '#16161a'); k.add('cloth', place(BOX(0.5, 0.2, 0.012), [0, 1.05, -0.21]), '#16161a'); const g = k.done();
    const t = label('dir', 256, 64, (c, w, h) => { c.fillStyle = '#16161a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f0e8d8'; c.font = `800 ${h * 0.5}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DIRECTOR', w / 2, h / 2); });
    if (t) { const p = panel(t, 0.44, 0.11); p.position.set(0, 1.05, -0.2); g.add(p); } return g; },
  // a pair of shoes, side by side: big = a man's work boots, else a child's trainers
  shoes(o = {}) { const k = kit(), big = !!o.big, L = big ? 0.3 : 0.19, W = big ? 0.105 : 0.07, H = big ? 0.15 : 0.085, up = big ? '#3a2a1c' : '#3a6ad0', sole = big ? '#1a1612' : '#f0f0ec';
    // a side outline (length along +z, toe forward), pushed out to the shoe's width
    const side = (pts, w, bev) => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const q = pts[i]; if (q.length === 4) sh.quadraticCurveTo(q[0], q[1], q[2], q[3]); else sh.lineTo(q[0], q[1]); } sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: w - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.9, bevelSegments: 3, curveSegments: 8 }); g.rotateY(-Math.PI / 2); g.translate(w / 2 - bev, 0, 0); return g; };
    const h = L / 2, upper = big ? [[-h + 0.012, 0.022], [h - 0.05, 0.022], [h - 0.004, 0.03, h - 0.012, 0.06], [h - 0.03, H * 0.48], [h - 0.1, H * 0.58, -0.02, H * 0.8], [-h + 0.07, H], [-h + 0.012, H], [-h, H * 0.5, -h + 0.012, 0.022]]
      : [[-h + 0.01, 0.016], [h - 0.03, 0.016], [h - 0.002, 0.022, h - 0.01, 0.042], [h - 0.03, H * 0.55], [h - 0.07, H * 0.68, -0.01, H * 0.82], [-h + 0.045, H], [-h + 0.008, H * 0.95], [-h, H * 0.4, -h + 0.01, 0.016]];
    const solePts = [[-h, 0], [h - 0.03, 0], [h + 0.002, 0.004, h - 0.002, 0.024], [-h + 0.004, 0.026]];
    for (const [s2, turn, dz] of [[-1, 0.06, 0], [1, -0.14, big ? 0.03 : 0.035]]) { const x = s2 * W * 0.72, r = [0, turn, 0];
      k.add('matte', place(side(solePts, W + 0.008, 0.004), [x, 0, dz], r), sole); k.add(big ? 'plastic' : 'cloth', place(side(upper, W, big ? 0.016 : 0.012), [x, 0.004, dz], r), up);
      k.add('matte', place(BOX(W * 0.55, 0.006, 0.012), [0, H * 0.99, -h + 0.04]).translate(0, 0, 0).applyMatrix4(_m.compose(_p.set(x, 0, dz), _q.setFromEuler(_e.set(...r)), _s.set(1, 1, 1))), '#0e0c0a');
      if (!big) for (let i = 0; i < 3; i++) k.add('matte', place(BOX(W * 0.5, 0.005, 0.008), [0, H * (0.6 + i * 0.09) + 0.004, h - 0.075 - i * 0.022], [0.55, 0, 0]).applyMatrix4(_m.compose(_p.set(x, 0, dz), _q.setFromEuler(_e.set(...r)), _s.set(1, 1, 1))), '#f4f4f0'); }
    return k.done(); },
  // three concrete steps up to a front door, with its number
  stoop(o = {}) { const k = kit();
    for (let i = 0; i < 3; i++) k.add('matte', place(BOX(1.8, 0.17, 0.95 - i * 0.3), [0, 0.085 + i * 0.17, -i * 0.15]), i % 2 ? '#a8a49a' : '#b2aea4');
    k.add('matte', place(BOX(2.4, 3.0, 0.2), [0, 1.5, -0.55]), '#c8b8a0'); k.add('matte', place(BOX(1.0, 2.1, 0.06), [0, 1.56, -0.43]), '#2e4a6a'); k.add('metal', place(SPH(0.03, 10, 8), [0.36, 1.5, -0.39]), '#c8a040');
    for (const x of [-0.56, 0.56]) k.add('matte', place(BOX(0.1, 2.25, 0.1), [x, 1.6, -0.42]), '#ece8e0'); k.add('matte', place(BOX(1.22, 0.12, 0.12), [0, 2.7, -0.42]), '#ece8e0');
    const g = k.done();
    const t = label('stoop' + (o.no || ''), 128, 64, (c, w, h) => { c.fillStyle = '#ece8e0'; c.fillRect(0, 0, w, h); c.fillStyle = '#222'; c.font = `700 ${h * 0.62}px Georgia,serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.no || '9', w / 2, h * 0.54); });
    if (t) { const p = panel(t, 0.22, 0.11); p.position.set(0.85, 2.0, -0.44); g.add(p); } return g; },
  // a child: a big round head, short limbs, plain clothes; standing, sitting on a step, or sitting on the grass with crossed legs
  kid(o = {}) { const k = kit(), h = o.h || 1.2, s = h / 1.2, skin = o.skin || '#c89a74', top = o.top || '#d84a3a', bot = o.legs || '#2a3a5a', hair = o.hair || '#2a1c14', shoe = o.shoe || '#e8e8e4', pose = o.pose || 'stand';
    const hip = pose === 'stand' ? 0.56 * s : pose === 'step' ? 0.36 * s : 0.12 * s, chest = hip + 0.36 * s, head = chest + 0.1 * s, hr = 0.115 * s;
    k.add('cloth', place(CAP(0.11 * s, 0.17 * s, 12), [0, hip + 0.19 * s, 0], [0, 0, 0], [1, 1, 0.72]), top); k.add('cloth', place(CYL(0.1 * s, 0.11 * s, 0.1 * s, 14), [0, hip + 0.04 * s, 0], [0, 0, 0], [1, 1, 0.75]), bot);
    k.add('matte', place(CYL(0.035 * s, 0.042 * s, 0.07 * s, 10), [0, chest + 0.02 * s, 0]), skin);
    k.add('matte', place(SPH(hr, 20, 16), [0, head + 0.05 * s, 0], [0, 0, 0], [1, 1.06, 1]), skin);
    k.add('cloth', place(SPH(hr * 1.07, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), [0, head + 0.06 * s, -0.008 * s], [-0.42, 0, 0]), hair); k.add('cloth', place(SPH(hr * 1.05, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), [0, head + 0.05 * s, -0.02 * s], [-1.3, 0, 0]), hair);
    for (const x of [-1, 1]) { k.add('glow', place(SPH(0.012 * s, 8, 6), [x * 0.038 * s, head + 0.06 * s, hr * 0.93]), '#141210'); k.add('matte', place(SPH(0.022 * s, 8, 6), [x * hr * 0.98, head + 0.04 * s, 0]), skin); }
    const sh = [0.125 * s, chest - 0.03 * s, 0];
    for (const x of [-1, 1]) { const a = [x * sh[0], sh[1], 0], hand = o.wave && x > 0 ? [x * 0.22 * s, chest + 0.24 * s, 0.04 * s] : pose === 'grass' ? [x * 0.12 * s, hip + 0.06 * s, 0.18 * s] : pose === 'step' ? [x * 0.15 * s, hip + 0.1 * s, 0.17 * s] : [x * 0.17 * s, hip - 0.02 * s, 0.03 * s];
      k.add('cloth', leg(0.04 * s, a, [(a[0] + hand[0]) / 2, (a[1] + hand[1]) / 2, (a[2] + hand[2]) / 2]), top); k.add('matte', leg(0.033 * s, [(a[0] + hand[0]) / 2, (a[1] + hand[1]) / 2, (a[2] + hand[2]) / 2], hand), skin); k.add('matte', place(SPH(0.04 * s, 10, 8), hand), skin); }
    for (const x of [-1, 1]) { const hp = [x * 0.06 * s, hip, 0];
      if (pose === 'stand') { const kn = [x * 0.065 * s, hip * 0.5, 0.01 * s], ft = [x * 0.07 * s, 0.05 * s, 0]; k.add('cloth', leg(0.05 * s, hp, kn), bot); k.add('cloth', leg(0.042 * s, kn, ft), bot); k.add('plastic', place(CAP(0.045 * s, 0.07 * s, 8), [ft[0], 0.035 * s, 0.04 * s], [Math.PI / 2, 0, 0], [1, 0.75, 1]), shoe); }
      else if (pose === 'step') { const kn = [x * 0.08 * s, hip + 0.02 * s, 0.3 * s], ft = [x * 0.085 * s, 0.05 * s, 0.33 * s]; k.add('cloth', leg(0.05 * s, hp, kn), bot); k.add('cloth', leg(0.042 * s, kn, ft), bot); k.add('plastic', place(CAP(0.045 * s, 0.07 * s, 8), [ft[0], 0.035 * s, ft[2] + 0.04 * s], [Math.PI / 2, 0, 0], [1, 0.75, 1]), shoe); }
      else { const kn = [x * 0.22 * s, 0.1 * s, 0.2 * s], ft = [-x * 0.07 * s, 0.05 * s, 0.26 * s]; k.add('cloth', leg(0.05 * s, hp, kn), bot); k.add('cloth', leg(0.042 * s, kn, ft), bot); k.add('plastic', place(CAP(0.045 * s, 0.07 * s, 8), ft, [0, 0, Math.PI / 2], [1, 0.75, 1]), shoe); } }
    if (o.crown) { const n = 7, R = hr * 0.98, y0 = head + hr * 0.62; for (let i = 0; i < n * 2; i++) { const a0 = i / (n * 2) * Math.PI * 2, a1 = (i + 1) / (n * 2) * Math.PI * 2, pt = (a) => [Math.sin(a) * R, Math.cos(a) * R];
      const [x0, z0] = pt(a0), [x1, z1] = pt(a1), tri = new THREE.BufferGeometry(), up = i % 2 ? 0.035 * s : 0.085 * s;
      tri.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, z0, x1, y0, z1, (x0 + x1) / 2, y0 + 0.04 * s + up * 0.5, (z0 + z1) / 2, x0, y0, z0, (x0 + x1) / 2, y0 + 0.04 * s + up * 0.5, (z0 + z1) / 2, x1, y0, z1].map(Number), 3)); tri.computeVertexNormals(); k.add('paper', tri, i % 2 ? '#f2c230' : '#e8b020'); }
      k.add('paper', place(CYL(R * 1.01, R * 1.01, 0.04 * s, 28, 1, true), [0, y0 + 0.02 * s, 0]), '#f2c230'); k.add('gloss', place(SPH(0.012 * s, 8, 6), [0, y0 + 0.03 * s, R * 1.02]), '#c8303a'); }
    const g = k.done(); g.userData.kid = true; return g; },
  // a paper gift bag, string handles, tissue paper, and a rubber giraffe sticking out of it
  giftbag() { const k = kit();
    k.add('paper', place(BOX(0.24, 0.3, 0.12), [0, 0.15, 0]), '#3aa0d8'); k.add('paper', place(BOX(0.245, 0.04, 0.125), [0, 0.06, 0]), '#2a80b8');
    for (const x of [-0.06, 0.06]) k.add('matte', place(TOR(0.045, 0.004, 6, 16, Math.PI), [0, 0.3, x], [0, Math.PI / 2, 0]), '#f0f0f0');
    for (let i = 0; i < 4; i++) k.add('paper', place(new THREE.ConeGeometry(0.05, 0.12, 4), [-0.07 + i * 0.045, 0.33, (i % 2 ? 0.02 : -0.02)], [(i % 2 ? 0.3 : -0.3), i, 0.2 * (i - 1.5)]), i % 2 ? '#f070b0' : '#ffffff');
    k.add('plastic', leg(0.022, [0.05, 0.25, 0], [0.09, 0.56, 0.02]), '#f2c840'); k.add('plastic', place(CAP(0.028, 0.05, 10), [0.1, 0.6, 0.045], [1.25, 0, 0]), '#f2c840'); k.add('plastic', place(SPH(0.022, 10, 8), [0.1, 0.585, 0.085]), '#e0b030');
    for (const x of [-0.012, 0.012]) k.add('plastic', leg(0.005, [0.1 + x, 0.61, 0.03], [0.1 + x, 0.65, 0.02]), '#7a4a1a');
    for (const [y, z] of [[0.33, 0.02], [0.41, 0.03], [0.48, 0.035], [0.37, -0.01], [0.45, -0.012]]) k.add('plastic', place(SPH(0.009, 6, 4), [0.06 + y * 0.09, y, z]), '#9a5a1e');
    for (const x of [-0.022, 0.022]) k.add('glow', place(SPH(0.005, 6, 4), [0.1 + x, 0.62, 0.06]), '#111'); return k.done(); },
  // chocolate coins in gold foil, a string of them, to hang round a neck
  coins() { const k = kit(), P = (a) => { const f = (1 + Math.cos(a)) / 2; return new THREE.Vector3(Math.sin(a) * (0.085 + 0.03 * f), -0.2 * f * f + 0.01, Math.cos(a) * 0.075 + 0.035 + 0.06 * f * f); };   // round the base of the neck (origin), down onto the chest at the front
    const pts = []; for (let i = 0; i < 32; i++) pts.push(P(i / 32 * Math.PI * 2)); k.add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 0.0016, 4, true), '#e8e0c0');
    for (let i = 0; i < 7; i++) { const a = -0.75 + i / 6 * 1.5, q = P(a); const tilt = Math.PI / 2 - 0.25;
      k.add('gloss', place(CYL(0.03, 0.03, 0.008, 20), [q.x, q.y - 0.03, q.z + 0.012], [tilt, 0, -a * 0.5]), i % 2 ? '#e8c040' : '#d8b032'); k.add('gloss', place(CYL(0.019, 0.019, 0.009, 16), [q.x, q.y - 0.03, q.z + 0.013], [tilt, 0, -a * 0.5]), '#b8902a'); }
    return k.done(); },
  // a hospital clipboard: hardboard, steel clip, a form
  clipboard() { const k = kit(); k.add('matte', place(BOX(0.23, 0.32, 0.008), [0, 0, 0]), '#8a6a42'); k.add('paper', place(BOX(0.21, 0.28, 0.003), [0, -0.012, 0.006]), '#f2f0ea');
    for (let i = 0; i < 6; i++) k.add('matte', place(BOX(0.15, 0.004, 0.002), [-0.02, 0.06 - i * 0.035, 0.0085]), '#6a6a70'); k.add('steel', place(BOX(0.1, 0.035, 0.02), [0, 0.15, 0.01]), '#b0b4b8'); return k.done(); },
  // a brown paper bag, its top rolled, birthday cards in their envelopes standing up out of it
  cardbag() { const k = kit(); k.add('paper', place(BOX(0.22, 0.28, 0.13), [0, 0.14, 0]), '#b08a5a'); k.add('paper', place(BOX(0.225, 0.03, 0.135), [0, 0.27, 0]), '#a07a4a');
    const cs = ['#f4f0e8', '#e8d0d8', '#d0e0f0', '#f2e4b0', '#f4f0e8', '#d8ecd0', '#f0d8c0'];
    cs.forEach((c, i) => k.add('paper', place(BOX(0.16, 0.12, 0.004), [-0.03 + (i % 3) * 0.025, 0.31 + (i % 2) * 0.02, -0.05 + i * 0.016], [0.05 * (i - 3), 0, 0.06 * (i % 3 - 1)]), c)); return k.done(); },
  // a steel staff door in its frame: push bar, a small grille it talks through, a light that is green or red, the maker's plate
  door(o = {}) { const k = kit(), g = new THREE.Group();
    k.add('steel', place(BOX(1.24, 2.32, 0.12), [0, 1.16, -0.02]), '#6a6e72'); k.add('steel', place(BOX(1.0, 2.14, 0.06), [0, 1.07, 0.03]), '#9aa0a6');
    for (const y of [0.5, 1.07, 1.7]) k.add('steel', place(BOX(0.98, 0.012, 0.004), [0, y, 0.062]), '#8a9096');
    k.add('steel', place(BOX(0.7, 0.05, 0.06), [0, 1.04, 0.09]), '#c8ccd0'); for (const x of [-0.36, 0.36]) k.add('steel', place(BOX(0.06, 0.09, 0.06), [x, 1.04, 0.07]), '#5a5e62');
    k.add('matte', place(BOX(0.16, 0.26, 0.03), [0.62, 1.42, 0.06]), '#26282c'); for (let i = 0; i < 5; i++) k.add('matte', place(BOX(0.1, 0.008, 0.004), [0.62, 1.36 - i * 0.022, 0.078]), '#0a0a0c');
    k.add('glow', place(BOX(0.1, 0.012, 0.004), [0.62, 1.48, 0.078]), '#202428'); k.done(g);
    const lm = new THREE.MeshBasicMaterial({ color: o.light === 'red' ? '#ff2a1a' : '#2aff6a', toneMapped: false }), led = new THREE.Mesh(SPH(0.022, 12, 8), lm); led.position.set(0.62, 1.5, 0.08); g.add(led); g.userData.led = lm;
    const t = label('brand', 512, 128, BRAND); if (t) { const p = panel(t, 0.34, 0.085, '#e9e4d6', 0.5); p.position.set(0.62, 1.66, 0.081); g.add(p); }
    if (o.sign) { const s2 = label('sign_' + o.sign, 512, 128, (c, w, h) => { c.fillStyle = '#e8e8e2'; c.fillRect(0, 0, w, h); c.fillStyle = '#1a3a6a'; c.font = `800 ${h * 0.5}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.sign, w / 2, h * 0.54); }); if (s2) { const p = panel(s2, 0.48, 0.12); p.position.set(0, 1.62, 0.064); g.add(p); } }
    return g; },
  // a painted board on two posts (or flat on a wall): the rec hall's sign
  sign(o = {}) { const k = kit(), wall = !!o.wall; if (!wall) for (const x of [-0.9, 0.9]) k.add('matte', place(BOX(0.08, 2.1, 0.08), [x, 1.05, -0.02]), '#5a4a3a'); k.add('matte', place(BOX(2.0, 0.6, 0.05), [0, wall ? 0 : 1.75, 0]), '#2a4a3a'); const g = k.done();
    const t = label('board_' + o.text, 512, 160, (c, w, h) => { c.fillStyle = '#2a4a3a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#e8dcc0'; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20); c.fillStyle = '#f0e6cc'; c.font = `800 ${h * 0.36}px Georgia,serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.text || '', w / 2, h * 0.42); if (o.sub) { c.font = `500 ${h * 0.16}px system-ui,sans-serif`; c.fillText(o.sub, w / 2, h * 0.76); } });
    if (t) { const p = panel(t, 1.92, 0.54); p.position.set(0, wall ? 0 : 1.75, 0.027); g.add(p); } return g; },
  // five balloons on strings, tied off low, bobbing a little
  balloons() { const cols = ['#e83a3a', '#f2c230', '#3a8ae8', '#e85ab0', '#5ac85a'], k = kit();
    cols.forEach((c, i) => { const a = i * 1.26, top = [Math.sin(a) * 0.18, 1.55 + (i % 3) * 0.14, Math.cos(a) * 0.12 + 0.06];
      k.add('matte', span(CYL(0.0025, 0.0025, 1, 4), [0, 0.9, 0.03], top), '#e8e8e8'); k.add('gloss', place(SPH(0.14, 18, 14), [top[0], top[1] + 0.19, top[2]], [0, 0, 0], [1, 1.18, 1]), c); k.add('gloss', place(new THREE.ConeGeometry(0.02, 0.03, 8), [top[0], top[1] + 0.02, top[2]], [Math.PI, 0, 0]), c); });
    k.add('matte', place(BOX(0.06, 0.04, 0.04), [0, 0.9, 0.02]), '#e8e8e8'); const g = k.done(); g.userData.sway = true; return g; },
  // a louvred vent grate, low on a wall or flat on a ceiling
  vent() { const k = kit(); k.add('steel', place(BOX(0.62, 0.36, 0.03), [0, 0, 0]), '#8a8e92'); k.add('matte', place(BOX(0.54, 0.28, 0.02), [0, 0, 0.006]), '#141618');
    for (let i = 0; i < 6; i++) k.add('steel', place(BOX(0.54, 0.035, 0.008), [0, -0.12 + i * 0.048, 0.02], [-0.6, 0, 0]), '#9aa0a4'); for (const x of [-0.27, 0.27]) for (const y of [-0.15, 0.15]) k.add('steel', place(SPH(0.008, 6, 4), [x, y, 0.017]), '#5a5e62'); return k.done(); },
  // a kettle grill on three legs, lid propped
  grill() { const k = kit(); for (let i = 0; i < 3; i++) { const a = i * 2.094, f = [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3]; k.add('steel', leg(0.012, [f[0] * 0.5, 0.62, f[2] * 0.5], f), '#2a2a2a'); }
    k.add('gloss', place(SPH(0.3, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), [0, 0.86, 0]), '#1c1c1e'); k.add('gloss', place(SPH(0.302, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), [0, 0.86, 0], [0, 0, 0], [1, 0.8, 1]), '#1c1c1e'); k.add('steel', place(TOR(0.3, 0.008, 6, 32), [0, 0.86, 0], [Math.PI / 2, 0, 0]), '#8a8a8a');
    k.add('steel', place(TOR(0.05, 0.01, 6, 12, Math.PI), [0, 1.1, 0]), '#8a8a8a'); k.add('steel', place(CYL(0.05, 0.05, 0.02, 12), [0, 1.11, 0]), '#a0a0a0'); k.add('steel', place(BOX(0.12, 0.02, 0.04), [0, 0.86, 0.32]), '#2a2a2a'); return k.done(); },
  // a folding chair (one; the chairs row instances it)
  fchair() { const k = kit(); for (const x of [-0.2, 0.2]) { k.add('steel', leg(0.011, [x, 0, 0.2], [x, 0.46, -0.05]), '#3a3c40'); k.add('steel', leg(0.011, [x, 0, -0.18], [x, 0.85, -0.2]), '#3a3c40'); }
    k.add('plastic', place(BOX(0.42, 0.025, 0.38), [0, 0.46, 0.0]), '#e8e4dc'); k.add('plastic', place(BOX(0.42, 0.2, 0.02), [0, 0.74, -0.2], [-0.08, 0, 0]), '#e8e4dc'); return k.done(); },
  // a folding table with a coffee urn, paper cups, and a heap of children's coats beside it
  urn() { const k = kit(); for (const x of [-0.7, 0.7]) for (const z of [-0.3, 0.3]) k.add('steel', leg(0.012, [x, 0, z], [x * 0.95, 0.72, z * 0.9]), '#3a3a3a'); k.add('plastic', place(BOX(1.6, 0.04, 0.7), [0, 0.74, 0]), '#f0eee8');
    k.add('steel', place(CYL(0.13, 0.13, 0.4, 24), [-0.4, 0.96, 0]), '#c0c4c8'); k.add('steel', place(CYL(0.14, 0.12, 0.04, 24), [-0.4, 1.17, 0]), '#2a2a2a'); k.add('matte', place(BOX(0.04, 0.04, 0.06), [-0.4, 0.82, 0.14]), '#1a1a1a');
    for (let i = 0; i < 6; i++) k.add('paper', place(CYL(0.035, 0.028, 0.09, 12), [0.0 + (i % 3) * 0.09, 0.81, -0.08 + Math.floor(i / 3) * 0.1]), '#f4f2ec');
    for (const [x, y, z, c, r] of [[0.5, 0.79, 0.02, '#d84a3a', 0.3], [0.56, 0.83, -0.05, '#3a6ad0', -0.4], [0.44, 0.87, 0.06, '#f2c230', 0.9], [0.6, 0.9, 0.05, '#5aa060', 0.2]]) k.add('cloth', place(BOX(0.34, 0.05, 0.26), [x, y, z], [0.1, r, 0.08]), c);
    return k.done(); },
  // a city bus: white with a blue stripe, dark windows, six wheels, and an ad down its side
  bus() { const k = kit(), g = new THREE.Group(), L = 11, H = 2.9, Wd = 2.5;
    k.add('plastic', place(BOX(Wd, H - 0.5, L), [0, 0.35 + (H - 0.5) / 2, 0]), '#eeeeea'); k.add('plastic', place(BOX(Wd + 0.01, 0.22, L + 0.01), [0, 0.78, 0]), '#2a4aa0');
    k.add('gloss', place(BOX(Wd + 0.02, 0.85, L - 1.4), [0, 2.05, -0.3]), '#1a2228'); k.add('gloss', place(BOX(Wd - 0.2, 1.3, 0.02), [0, 1.85, L / 2 + 0.005]), '#1a2228');
    for (const z of [-3.6, 3.6]) for (const s of [-1, 1]) k.add('matte', place(CYL(0.5, 0.5, 0.3, 20), [s * (Wd / 2 - 0.1), 0.5, z], [0, 0, Math.PI / 2]), '#141414');
    for (const s of [-1, 1]) k.add('glow', place(BOX(0.26, 0.12, 0.02), [s * 0.9, 0.62, L / 2 + 0.005]), '#fff4d8'); k.done(g);
    const t = label('bus_ad', 1024, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#b0302a'); gr.addColorStop(1, '#e8b030'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.fillStyle = '#f4ece0'; c.beginPath(); c.arc(w * 0.16, h * 0.34, h * 0.15, 0, 7); c.fill(); c.fillStyle = '#7a3cc8'; c.beginPath(); c.moveTo(w * 0.05, h); c.quadraticCurveTo(w * 0.16, h * 0.4, w * 0.27, h); c.fill();
      c.fillStyle = '#ffffff'; c.font = `900 ${h * 0.34}px system-ui,sans-serif`; c.textBaseline = 'middle'; c.fillText('BE A RICKY.', w * 0.33, h * 0.4); c.font = `600 ${h * 0.11}px system-ui,sans-serif`; c.fillText('A hero in every pack.  Brisket Family Brands', w * 0.33, h * 0.72); });
    if (t) for (const s of [-1, 1]) { const p = panel(t, 6.4, 1.6, '#c86a30', 0.5); p.position.set(s * (Wd / 2 + 0.012), 1.45, -0.2); p.rotation.y = s * Math.PI / 2; g.add(p); }
    return g; },
  // a reception desk with a parking stamp on it
  desk() { const k = kit(); k.add('matte', place(BOX(2.0, 1.05, 0.6), [0, 0.525, 0]), '#d8d4cc'); k.add('matte', place(BOX(2.1, 0.04, 0.7), [0, 1.07, 0]), '#8a7a6a'); k.add('plastic', place(BOX(0.4, 0.3, 0.05), [-0.5, 1.25, -0.1], [-0.2, 0.3, 0]), '#1a1c20');
    k.add('plastic', place(CYL(0.03, 0.04, 0.08, 12), [0.4, 1.13, 0.1]), '#c83a2a'); k.add('paper', place(BOX(0.21, 0.004, 0.28), [0.1, 1.095, 0.12], [0, 0.2, 0]), '#f2f0ea'); return k.done(); },
};
export const KINDS = Object.keys(B);
export function makePiece(k, o = {}) { const f = B[k]; if (!f) throw new Error('no set piece ' + k); const g = f(o); g.userData.kind = k; markCaster(g); return g; }

// ---- where they go, mission by mission ---------------------------------------------------------------------------------
// zone + u,v: a point in that zone (0..1 across it); sp: metres from where the squad starts (its spawn points' middle); face: a zone (or 'spawn') to turn towards (else yaw); wall: put it flat on the
// nearest wall (y = height on it); from/to: objectives it is there for; red: a door's light goes red when that scene starts;
// wear: { who: a squad character or 'boss', bone, at, rot }: carried (see wear()); drive: the bus crosses during that scene.
const KIDS = [['#c89a74', '#d84a3a', '#2a3a5a', '#2a1c14'], ['#6a4630', '#f2c230', '#3a3a3a', '#141010'], ['#e8c4a8', '#3a8ae8', '#5a4a3a', '#c8a060'], ['#8a5a3a', '#5ac85a', '#2a2a4a', '#1a1410'],
  ['#f0d0b4', '#e85ab0', '#4a3a6a', '#8a4a2a'], ['#5a3a26', '#ffffff', '#2a3a5a', '#141010'], ['#d8a882', '#7a5ad0', '#3a4a3a', '#3a2618'], ['#a87a5a', '#e87a3a', '#2a2a2a', '#141010']];
const kid = (i, o) => { const [skin, top, legs, hair] = KIDS[i % KIDS.length]; return { k: 'kid', o: { skin, top, legs, hair, h: 1.08 + (i * 37 % 5) * 0.05, ...o } }; };
export const SETS = {
  // Take Fourteen: the range is a film set
  m2: [{ k: 'camera', sp: [-4.6, -1.2], face: 'spawn' }, { k: 'lamp', sp: [-3.8, 3.4], face: 'spawn' }, { k: 'windmachine', sp: [-3.4, -4.2], face: 'spawn' }, { k: 'chair_dir', sp: [-6.2, 1.6], face: 'spawn' }],   // in front of where the squad starts (the scene films them there)
  // The House: two pairs of shoes by the front door, a big pair and a small pair
  w4: [{ k: 'shoes', o: { big: true }, at: [28.35, 19.2], yaw: Math.PI, on: true }, { k: 'shoes', at: [27.72, 19.17], yaw: Math.PI + 0.06, on: true }],   // inside the front door, against the hall's wall, toes to it
  // The Wrong House: the bag and the coins on Ricky; across the road at the end, the boy in the paper crown on his step
  r1: [{ k: 'giftbag', wear: { who: 'ricky', bone: 'LeftHand', at: [0, -0.36, 0], up: true }, to: 2 }, { k: 'coins', wear: { who: 'ricky', bone: 'Neck', at: [0, -0.02, 0], chest: true } },
    { k: 'stoop', zone: 'Street', u: 0.55, v: 0.85, yaw: Math.PI, o: { no: '9' } }, { k: 'kid', zone: 'Street', u: 0.55, v: 0.85, yaw: Math.PI, rel: [0, 0.34, 0.42], o: { pose: 'step', crown: true, skin: '#c89a74', top: '#3a8ae8', legs: '#2a3a5a', hair: '#3a2618', h: 1.2 } }],
  // Topping Off: the staff restroom's new door, its light already red
  m10: [{ k: 'door', zone: 'Shack', u: 0.5, v: 0.5, wall: true, slide: 2.2, o: { light: 'red', sign: 'STAFF ONLY' } }],
  // One Week: the clipboard Death checks between swings; Cancer's bag of cards; the desk the parking clerk sits at
  o1: [{ k: 'clipboard', wear: { who: 'boss', bone: 'LeftHand', at: [0.02, -0.12, 0.08], rot: [0.3, 0, 0] } }, { k: 'cardbag', wear: { who: 'cancer', bone: 'LeftHand', at: [0, -0.3, 0], up: true }, to: 5 }],
  // Tape Four: the paper bag of twenty-eight cards on the bunk
  m27: [{ k: 'cardbag', at: [15.55, 11.25], yaw: 0.5, on: true }],   // on a bunk (on: placed by hand, on furniture or against a wall)
  // Overpants Park: the rec hall over the canal steps, balloons on its door, the vent; the steel door at the bottom that shuts
  s5: [{ k: 'door', zone: 'Canal', u: 0.5, v: 0.08, wall: true, red: 'out' }, { k: 'sign', zone: 'Canal', u: 0.5, v: 0.08, wall: true, y: 3.1, o: { text: 'REC HALL', sub: 'Overpants Park · Parties & Events', wall: true } }, { k: 'balloons', zone: 'Canal', u: 0.5, v: 0.08, near: 0.4, side: -1.0 }, { k: 'vent', zone: 'Canal', u: 0.5, v: 0.08, wall: true, y: 2.7, slide: 1.3 }],
  // Two O'Clock: the bus, forty-two chairs, the grill, the vent, the party: nine children, Maya in her crown, the coats and the urn
  s6: [{ k: 'bus', drive: 'in', delay: 7, zone: 'Park', v: 1.0 }, { k: 'chairs', zone: 'Fountain', u: 0.5, v: 0.45, n: 42, face: 'Park' }, { k: 'grill', zone: 'Park Stairs', u: 0.5, v: 0.5, face: 'Park' },
    { k: 'vent', zone: 'CT Spawn', u: 0.5, v: 0.5, wall: true, y: 0.3, slide: 1.4 }, { k: 'sign', zone: 'CT Spawn', u: 0.5, v: 0.5, wall: true, y: 3.0, o: { text: 'REC HALL', sub: 'Happy Birthday Maya!', wall: true } },
    { k: 'balloons', zone: 'CT Spawn', u: 0.5, v: 0.5, near: 1.0, side: 1.85, y: -0.12 }, { k: 'urn', zone: 'CT Spawn', u: 0.5, v: 0.5, near: 1.1, side: 2.6 }, { ...kid(1, { crown: true, wave: true, top: '#f070b0' }), zone: 'CT Spawn', u: 0.5, v: 0.5, near: 2.6, maya: true },
    ...[2, 3, 4, 5, 6, 7, 0].map((i, j) => ({ ...kid(i, { pose: 'grass' }), zone: 'CT Spawn', u: 0.5, v: 0.5, near: 4.3 + (j % 2) * 0.7, ring: j })), { ...kid(5, { top: '#5a7a9a' }), zone: 'CT Spawn', u: 0.5, v: 0.5, near: 1.3, side: 4.0, coats: true }],
};
// the people a set adds (story.js actors read these names: the director, the clerk, two dads, the accountant)

// ---- placing them on a real map ----------------------------------------------------------------------------------------
const zoneOf = (W, n) => (W.B.zones || []).find((z) => z[0] === n);
// open floor: flat under the piece, and level with most of the ground round it (so a crate's or a pillar's top is not floor, a raised platform is)
const open = (W, x, z, r = 0.45) => { const g = W.topAt(x, z); for (let dx = -r; dx <= r + 1e-6; dx += r) for (let dz = -r; dz <= r + 1e-6; dz += r) if (Math.abs(W.topAt(x + dx, z + dz) - g) > 0.2) return false;
  let level = 0; for (let a = 0; a < 8; a++) if (Math.abs(W.topAt(x + Math.cos(a * 0.785) * 1.4, z + Math.sin(a * 0.785) * 1.4) - g) < 0.3) level++; return level >= 5; };
export const floorAt = (W, x, z) => W.topAt(x, z), isOpen = (W, x, z, r) => open(W, x, z, r);
// open floor near a point (a spiral out from it, inside the zone if it has one)
export function openNear(W, x, z, r = 0.45, zn = null, lvl = null) { for (let R = 0; R < 9; R += 0.5) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a * 0.3927) * R, pz = z + Math.sin(a * 0.3927) * R; if (zn && (px < zn[1] || pz < zn[2] || px > zn[3] || pz > zn[4])) continue; if (open(W, px, pz, r) && (lvl == null || Math.abs(floorAt(W, px, pz) - lvl) < 0.3)) return [px, pz]; if (!R) break; } return null; }   // lvl: only floor at that height
// the nearest wall face from a point: where it is and which way it faces (the open side)
export function wallNear(W, x, z, minH = 2.2) { let best = null; const g0 = W.groundAt(x, z, 50);
  for (let R = 0.5; R < 14 && !best; R += 0.5) for (let a = 0; a < 32; a++) { const dx = Math.cos(a * 0.19635), dz = Math.sin(a * 0.19635), px = x + dx * R, pz = z + dz * R;
    if (W.topAt(px, pz) > g0 + minH) { const ix = Math.floor(px), iz = Math.floor(pz), fx = Math.abs(dx) > Math.abs(dz), sx = fx ? -Math.sign(dx) : 0, sz = fx ? 0 : -Math.sign(dz);
      const wx = fx ? ix + (sx > 0 ? 1 : 0) : px, wz = fx ? pz : iz + (sz > 0 ? 1 : 0); if (Math.abs(W.topAt(wx + sx * 0.5, wz + sz * 0.5) - W.topAt(x, z)) > 0.5) continue;   // its open side is floor at the level we came from
      best = { x: wx, z: wz, nx: sx, nz: sz, d: R }; break; } }
  return best; }
// where the squad starts a level: the middle of the first four of its side's spawn points (story_sim.js: the squad is CT)
export const squadStart = (W) => { const l = ((W.B.spawns && W.B.spawns.CT) || []).slice(0, 4); return l.length ? [l.reduce((a, p) => a + p[0], 0) / l.length, l.reduce((a, p) => a + p[1], 0) / l.length] : [W.w / 2, W.d / 2]; };
// every piece of a mission: where it stands ({ x, z, y, yaw }), or how it is worn
export function resolve(W, id) {
  const out = [], list = SETS[id] || [], cache = {};
  for (const s of list) {
    if (s.wear) { out.push({ ...s }); continue; }
    if (s.at) { out.push({ ...s, x: s.at[0], z: s.at[1], y: floorAt(W, s.at[0], s.at[1]) + (s.y || 0), yaw: s.yaw || 0 }); continue; }
    const sp0 = squadStart(W), zn = s.sp ? null : zoneOf(W, s.zone); if (!zn && !s.sp) continue;
    let x = s.sp ? sp0[0] + s.sp[0] : zn[1] + (zn[3] - zn[1]) * (s.u ?? 0.5), z = s.sp ? sp0[1] + s.sp[1] : zn[2] + (zn[4] - zn[2]) * (s.v ?? 0.5), yaw = s.yaw || 0, y;
    if (s.drive) { out.push({ ...s, x, z, zn }); continue; }
    if (s.wall) { const key = s.zone + '|' + (s.u ?? 0.5) + '|' + (s.v ?? 0.5), wl = cache[key] || (cache[key] = wallNear(W, x, z)); if (!wl) continue;
      x = wl.x + wl.nx * 0.02 + wl.nz * (s.slide || 0); z = wl.z + wl.nz * 0.02 - wl.nx * (s.slide || 0); yaw = Math.atan2(wl.nx, wl.nz); y = floorAt(W, x + wl.nx * 0.4, z + wl.nz * 0.4) + (s.y ?? 0); out.push({ ...s, x, z, y, yaw, wall: wl }); continue; }
    let lvl = null;
    if (s.near) {   // the party, set out from one spot on the hall's wall: d metres out, side metres along it; the children on the grass in an arc facing Maya
      const key = s.zone + '|' + (s.u ?? 0.5) + '|' + (s.v ?? 0.5), wl = cache[key] || (cache[key] = wallNear(W, x, z)); if (!wl) continue;
      const d = s.near, a = s.ring != null ? (s.ring - 3) * 0.26 : 0, nx = wl.nx * Math.cos(a) - wl.nz * Math.sin(a), nz = wl.nz * Math.cos(a) + wl.nx * Math.sin(a), side = s.side || 0, mx = wl.x + wl.nx * 2.6, mz = wl.z + wl.nz * 2.6;
      x = mx + nx * (d - 2.6) + wl.nz * side; z = mz + nz * (d - 2.6) - wl.nx * side; lvl = floorAt(W, wl.x + wl.nx * 1.2, wl.z + wl.nz * 1.2);
      yaw = s.ring != null ? Math.atan2(mx - x, mz - z) : Math.atan2(wl.nx, wl.nz); }
    if (s.k === 'chairs') {   // the whole block of chairs must stand on open level ground, not just the first one
      const fy = (px, pz) => { if (!s.face) return yaw; const f = zoneOf(W, s.face); return f ? Math.atan2((f[1] + f[3]) / 2 - px, (f[2] + f[4]) / 2 - pz) : yaw; };
      let got = null; for (let R = 0; R < 14 && !got; R += 1) for (let a = 0; a < 16 && !got; a++) { const px = x + Math.cos(a * 0.3927) * R, pz = z + Math.sin(a * 0.3927) * R, yw = fy(px, pz), c = Math.cos(yw), sn = Math.sin(yw), l0 = floorAt(W, px, pz); let ok = true;
        for (let i = 0; i < (s.n || 42) && ok; i++) { const lx = ((i % 7) - 3) * 0.62, lz = -Math.floor(i / 7) * 0.95, qx = px + c * lx + sn * lz, qz = pz - sn * lx + c * lz; if (!open(W, qx, qz, 0.3) || Math.abs(floorAt(W, qx, qz) - l0) > 0.15) ok = false; }
        if (ok) got = [px, pz, yw]; if (!R) break; }
      if (!got) continue; out.push({ ...s, x: got[0], z: got[1], y: floorAt(W, got[0], got[1]), yaw: got[2] }); continue; }
    const p = openNear(W, x, z, s.k === 'chairs' ? 0.45 : s.k === 'kid' ? 0.25 : 0.4, s.near ? null : zn, lvl); if (!p) continue; [x, z] = p;
    if (s.face) { const f = s.face === 'spawn' ? [0, sp0[0], sp0[1], sp0[0], sp0[1]] : zoneOf(W, s.face); if (f) { const tx = (f[1] + f[3]) / 2, tz = (f[2] + f[4]) / 2; yaw = Math.atan2(tx - x, tz - z); } }
    y = floorAt(W, x, z) + (s.y || 0);
    if (s.rel) { const [a, b, c] = s.rel; x += Math.cos(yaw) * a + Math.sin(yaw) * c; z += -Math.sin(yaw) * a + Math.cos(yaw) * c; y += b; }
    out.push({ ...s, x, z, y, yaw });
  }
  return out;
}
// a row of folding chairs (instanced: one draw), n of them in rows of seven facing +z
function chairs(n) { const one = makePiece('fchair'), g = new THREE.Group(); for (const m of one.children) { const im = new THREE.InstancedMesh(m.geometry, m.material, n); for (let i = 0; i < n; i++) { const r = Math.floor(i / 7), c = i % 7; _m.compose(_p.set((c - 3) * 0.62 + (r % 2) * 0.05, 0, -r * 0.95), _q.setFromEuler(_e.set(0, (((i * 2654435761) >>> 0) % 100 - 50) * 0.0016, 0)), _s.set(1, 1, 1)); im.setMatrixAt(i, _m); } im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); g.add(im); } markCaster(g); g.userData.kind = 'chairs'; return g; }

// ---- the story screen's view of a mission's set ----------------------------------------------------------------------------
// setView(id, W): { group, tick(dt, now), obj(i), cut(which), wearOn(who, rig), pieces, dispose }
export function setView(id, W) {
  const group = new THREE.Group(); group.name = 'setpieces:' + id; const pieces = [];
  for (const s of resolve(W, id)) {
    const m = s.k === 'chairs' ? chairs(s.n || 42) : makePiece(s.k, s.o || {});
    if (!s.wear) { m.position.set(s.x, s.y, s.z); m.rotation.y = s.yaw || 0; }
    if (s.wall && s.k === 'door') m.position.y = s.y;
    if (s.drive) m.visible = false;
    group.add(m); pieces.push({ s, m, base: m.position.clone() });
  }
  let obj = 0, drive = null; const _v = new THREE.Vector3(), _qq = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
  const show = () => { for (const p of pieces) if (!p.s.drive && !p.s.wear) p.m.visible = obj >= (p.s.from || 0) && obj <= (p.s.to ?? 99); };
  return {
    group, pieces,
    obj(i) { if (i !== obj) { obj = i; show(); } },
    // a scene starts: a door's light goes red, the bus sets off
    cut(which) { for (const p of pieces) { if (p.s.red === which && p.m.userData.led) p.m.userData.led.color.set('#ff2a1a');
      if (p.s.drive === which) { const sp = squadStart(W), road = roadNear(W, sp[0], sp[1]); if (road) drive = { p, ...road, t: 0 }; } } },
    tick(dt, now) {
      for (const p of pieces) { const u = p.m.userData; if (p.s.wear) p.m.visible = false; if (u.spin) u.spin.rotation.z += dt * (u.spinRate || 6); if (u.sway) { p.m.rotation.z = Math.sin(now * 0.9 + p.base.x) * 0.025; p.m.rotation.x = Math.sin(now * 0.7 + p.base.z) * 0.02; } }
      if (drive) { drive.t += dt; const k = (drive.t - (drive.p.s.delay || 0)) * 5 + 5.5, m = drive.p.m; m.visible = drive.t >= (drive.p.s.delay || 0); if (!m.visible) return; m.position.set(drive.x + drive.dx * k, drive.y, drive.z + drive.dz * k); m.rotation.y = Math.atan2(drive.dx, drive.dz); if (k > drive.len - 5.5) { m.visible = false; drive = null; } }
    },
    // carried pieces follow a bone of the one who carries them (who: a squad character id, or 'boss'); r: that body, just posed.
    // tick() hides them every frame first, so a carrier who is gone (or not drawn) takes the piece with them
    wearOn(who, r) { for (const p of pieces) { const w = p.s.wear; if (!w || w.who !== who) continue; const on = !!r && r.g.visible && obj >= (p.s.from || 0) && obj <= (p.s.to ?? 99); p.m.visible = on; if (!on) continue;
      const b = r.bones && (r.bones[w.bone] || (w.bone === 'Neck' && r.bones.Spine2)), at = w.at || [0, 0, 0];
      if (b) { b.updateWorldMatrix(true, false); b.getWorldPosition(_v); r.g.getWorldQuaternion(_q2); if (w.chest && r.chestCorr) { b.getWorldQuaternion(_qq); _qq.multiply(r.chestCorr); } else _qq.copy(_q2);
        _qq.multiply(BACK); p.m.quaternion.copy(_qq); if (w.rot) p.m.quaternion.multiply(_q3.setFromEuler(_e.set(...w.rot))); _p.set(...at).applyQuaternion(w.up ? _q2.multiply(BACK) : _qq); p.m.position.copy(_v).add(_p); }
      else { r.g.getWorldPosition(_v); r.g.getWorldQuaternion(_qq).multiply(BACK); const fb = w.bone === 'Spine2' || w.bone === 'Neck' ? [0, 1.42, 0.0] : w.bone === 'LeftHand' ? [0.3, 0.85, 0.1] : [-0.3, 0.75, 0.05]; p.m.quaternion.copy(_qq); _p.set(...fb).applyQuaternion(_qq).multiplyScalar(r.g.scale.x || 1); p.m.position.copy(_v).add(_p); } } },
    worn: () => pieces.some((p) => p.s.wear),
    dispose() { group.traverse((o) => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); },
  };
}
// a straight run of open ground near a point for a bus to cross (3 m wide, 30 m long), or null
// a straight run of open ground for a bus to cross, 2.4 m wide, at the squad's own level (a wide flat wall top is not a road), as near
// the squad's start as there is one: the longest of 30, 26 or 22 m found within 40 m, or null
export function roadNear(W, x, z) { const fl = ((W.B.spawns && W.B.spawns.CT) || [[x, z]]).slice(0, 4).map((p) => floorAt(W, p[0], p[1])).sort((a, b) => a - b), ref = fl[fl.length >> 1];
  const clear = (ox, oz, dx, dz, h) => { for (let t = -h; t <= h; t += 1) for (const s of [-1.2, 0, 1.2]) { const px = ox + dx * t - dz * s, pz = oz + dz * t + dx * s; if (px < 1 || pz < 1 || px > W.w - 1 || pz > W.d - 1 || Math.abs(floorAt(W, px, pz) - ref) > 0.6 || !open(W, px, pz, 0.3)) return false; } return true; };
  for (const len of [30, 26, 22]) for (let R = 3; R < 40; R += 1) for (const sg of [1, -1]) for (let a = 0; a < 8; a++) for (const sh of [0, 4, -4, 8, -8]) { const dx = Math.cos(a * Math.PI / 4), dz = Math.sin(a * Math.PI / 4), ox = x - dz * R * sg + dx * sh, oz = z + dx * R * sg + dz * sh;
    if (clear(ox, oz, dx, dz, len / 2)) return { x: ox - dx * len / 2, z: oz - dz * len / 2, y: floorAt(W, ox, oz), dx, dz, len }; }
  return null; }
