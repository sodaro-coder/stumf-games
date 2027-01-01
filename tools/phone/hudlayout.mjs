// usage: node tools/phone/hudlayout.mjs <kysgo dir> <W> <H> <insets L,T,R,B> <out.json> [aiming]
// A SCHEMATIC of the in-match HUD and the touch controls at a phone's CSS size, worked out from the game's own style
// sheets (ui.js CSS + MENU_CSS, mobile.js), with media queries, specificity, !important, calc/min/max/clamp, vw/vh/% and
// env(safe-area-inset-*) resolved for that size. POSITIONS follow the cascade; SIZES of text boxes are ESTIMATED from the
// font size and the usual text (no browser lays anything out here). Not a screenshot: a check for overlap and reach.
import fs from 'node:fs';
const [, , ROOT, Ws, Hs, ins = '47,0,47,21', out = '/dev/stdout', aimArg] = process.argv;
const VW = +Ws, VH = +Hs, [IL, IT, IR, IB] = ins.split(',').map(Number), AIMING = aimArg === 'aiming';
const UI = fs.readFileSync(ROOT + '/ui.js', 'utf8'), MOB = fs.readFileSync(ROOT + '/mobile.js', 'utf8');
const between = (s, a, b = '`;') => { const i = s.indexOf(a); if (i < 0) return ''; const j = s.indexOf(b, i + a.length); return s.slice(i + a.length, j); };
const sheets = [between(UI, 'const CSS = `'), between(UI, 'const MENU_CSS = `'), between(MOB, "css.textContent = `", '`;')].map((t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\$\{[^}]*\}/g, ''));
// ---- media queries at this size (a phone: coarse pointer, no hover, motion allowed) ----
const feat = { 'max-width': (v) => VW <= v, 'min-width': (v) => VW >= v, 'max-height': (v) => VH <= v, 'min-height': (v) => VH >= v };
function media(q) { return q.split(',').some((one) => one.trim().split(/\s+and\s+/).every((c) => { c = c.trim().replace(/^\(|\)$/g, ''); if (!c || c === 'screen' || c === 'all') return true;
  const [k, v = ''] = c.split(':').map((x) => x.trim()); if (feat[k]) return feat[k](parseFloat(v)); if (k === 'orientation') return (v === 'landscape') === (VW > VH); if (k === 'pointer' || k === 'any-pointer') return v === 'coarse'; if (k === 'hover') return v === 'none'; return false; })); }
// ---- rules: [{ sel, spec, decls, order }] in source order ----
const rules = []; let order = 0;
function parse(css, active) { let i = 0; while (i < css.length) { const o = css.indexOf('{', i); if (o < 0) break; const head = css.slice(i, o).trim();
  let d = 1, j = o + 1; while (j < css.length && d) { if (css[j] === '{') d++; else if (css[j] === '}') d--; j++; } const body = css.slice(o + 1, j - 1); i = j;
  if (head.startsWith('@media')) { parse(body, active && media(head.slice(6))); continue; } if (head.startsWith('@')) continue;
  const decls = body.split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const k = x.indexOf(':'); const v = x.slice(k + 1).trim(); return [x.slice(0, k).trim(), v.replace(/\s*!important$/, ''), /!important$/.test(v)]; });
  for (const sel of head.split(',').map((x) => x.trim()).filter(Boolean)) rules.push({ sel, decls, order: order++, on: active }); } }
sheets.forEach((s) => parse(s, true));
// ---- selector matching on a path of { tag, cls[] } from the outside in ----
const spec = (sel) => { const s = sel.replace(/::?[a-z-]+\([^)]*\)/g, (m) => (m.startsWith('::') ? ' ' : '.x')); return [(s.match(/#[\w-]+/g) || []).length, (s.match(/\.[\w-]+|\[[^\]]+\]|:[\w-]+/g) || []).length, (s.match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length]; };
function compound(c, node) { if (/:(hover|focus|active|focus-visible|checked|disabled|before|after|nth|not|first|last)/.test(c)) return false;
  const tag = (c.match(/^[a-z][\w-]*/i) || [])[0], cls = c.match(/\.[\w-]+/g) || [], id = (c.match(/#([\w-]+)/) || [])[1];
  if (c === '*') return true; if (tag && tag !== node.tag) return false; if (id && id !== node.id) return false; return cls.every((k) => node.cls.includes(k.slice(1))); }
function matches(sel, path) { const parts = sel.replace(/\s*>\s*/g, ' > ').split(/\s+/); let pi = path.length - 1, k = parts.length - 1;
  if (!compound(parts[k], path[pi])) return false; k--; pi--;
  while (k >= 0) { if (parts[k] === '>') { k--; if (pi < 0 || !compound(parts[k], path[pi])) return false; k--; pi--; continue; }
    while (pi >= 0 && !compound(parts[k], path[pi])) pi--; if (pi < 0) return false; k--; pi--; }
  return true; }
function computed(path) { const win = {}; for (const r of rules) { if (!r.on || !matches(r.sel, path)) continue; const sp = spec(r.sel);
  for (const [p, v, imp] of r.decls) { const cur = win[p], rank = [imp ? 1 : 0, ...sp, r.order]; if (!cur || cmp(rank, cur.rank) >= 0) win[p] = { v, rank, sel: r.sel }; } }
  const o = {}; for (const k in win) o[k] = win[k].v; o._from = Object.fromEntries(Object.entries(win).map(([k, w]) => [k, w.sel])); return o; }
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
// ---- values: px from calc/min/max/clamp/env/vw/vh/% (pct: what 100% means here) ----
function px(v, pct = VW) { if (v == null || v === 'auto' || v === 'none' || v === '') return null; let s = String(v).replace(/var\(--[\w-]+\s*,\s*([^)]*)\)/g, '$1');
  s = s.replace(/env\(safe-area-inset-(left|top|right|bottom)\s*,[^)]*\)/g, (m, k) => ({ left: IL, top: IT, right: IR, bottom: IB }[k]) + 'px').replace(/env\([^)]*\)/g, '0px');
  s = s.replace(/(-?[\d.]+)(px|vw|vh|dvh|svh|lvh|%|em|rem)?/g, (m, n, u) => { const x = +n; return String(u === 'vw' ? x * VW / 100 : /vh$/.test(u || '') ? x * VH / 100 : u === '%' ? x * pct / 100 : u === 'em' || u === 'rem' ? x * 16 : x); });
  s = s.replace(/calc\(/g, '(').replace(/clamp\(/g, 'CL(').replace(/min\(/g, 'Math.min(').replace(/max\(/g, 'Math.max(');
  if (!/^[\d\s.+\-*/(),A-Za-z]*$/.test(s) || /[A-Za-z]/.test(s.replace(/Math\.(min|max)|CL/g, ''))) return null;
  try { return Function('CL', 'return (' + s + ')')((a, b, c) => Math.max(a, Math.min(b, c))); } catch (e) { return null; } }
function transform(t, w, h) { let x = 0, y = 0, sc = 1; if (!t || t === 'none') return { x, y, sc }; t = t.replace(/var\(--[\w-]+\s*,\s*([^)]*)\)/g, '$1');
  for (const [, fn, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) { const a = args.split(',').map((z) => z.trim());
    if (fn === 'translateX') x += px(a[0], w); else if (fn === 'translateY') y += px(a[0], h); else if (fn === 'translate') { x += px(a[0], w); y += px(a[1] || '0', h); } else if (fn === 'scale') sc *= +a[0]; else if (fn === 'scaleX' && +a[0] === -1) x = x; }
  return { x, y, sc }; }
// ---- the boxes. text widths: ~0.58 em a character for bold UI type (estimated) ----
const tw = (txt, f) => txt.length * f * 0.58;
const hud = [{ tag: 'div', cls: ['cs', 'cs-hud', 'touch'] }], kc = [{ tag: 'div', cls: ['kc-t', ...(AIMING ? ['aiming'] : [])] }];
const boxes = [];
function place(name, path, w, h, kind) { const c = computed(path); if (c.display === 'none') { boxes.push({ name, hidden: true }); return c; }
  const L = px(c.left), R = px(c.right), T = px(c.top, VH), B = px(c.bottom, VH); let x = L != null ? L : R != null ? VW - R - w : 0, y = T != null ? T : B != null ? VH - B - h : 0;
  if (c['margin-left']) x += px(c['margin-left']); if (c['margin-top'] || c.margin) { const m = (c.margin || '').split(/\s+/); x += px(m[3] || m[1] || m[0] || c['margin-left'] || 0) || 0; y += px(c['margin-top'] || m[0] || 0) || 0; }
  const tr = transform(c.transform, w, h), org = c['transform-origin'] || 'center';
  const ox = /left/.test(org) ? 0 : /right/.test(org) ? w : w / 2, oy = /top/.test(org) ? 0 : /bottom/.test(org) ? h : h / 2;
  const x0 = x + tr.x + ox * (1 - tr.sc), y0 = y + tr.y + oy * (1 - tr.sc);
  boxes.push({ name, kind, x: Math.round(x0), y: Math.round(y0), w: Math.round(w * tr.sc), h: Math.round(h * tr.sc), from: c._from.left || c._from.right || c._from.top || c._from.bottom || '' }); return c; }
// HUD
{ const cr = computed([...hud, { tag: 'div', cls: ['tl'] }, { tag: 'canvas', cls: ['radar'] }]), r = px(cr.width) || 100;
  const fl = px(computed([...hud, { tag: 'div', cls: ['tl'] }, { tag: 'div', cls: ['loc'] }])['font-size']) || 13, fm = px(computed([...hud, { tag: 'div', cls: ['tl'] }, { tag: 'div', cls: ['money'] }])['font-size']) || 20;
  place('radar + place + money', [...hud, { tag: 'div', cls: ['tl'] }], r, r + 4 + fl * 1.25 + 2 + fm * 1.25, 'hud'); }
{ const st = computed([...hud, { tag: 'div', cls: ['bl'] }, { tag: 'div', cls: ['stat'] }]), f = px(st['font-size']) || 17, fi = px(computed([...hud, { tag: 'div', cls: ['bl'] }, { tag: 'div', cls: ['stat'] }, { tag: 'span', cls: ['ic'] }])['font-size']) || 13;
  const pad = (st.padding || '2px 8px 2px 6px').split(/\s+/).map((v) => px(v) || 0), one = Math.max(px(st['min-width']) || 0, (pad[1] ?? pad[0]) + (pad[3] ?? pad[1] ?? pad[0]) + fi + 8 + tw('100', f)), gap = px(computed([...hud, { tag: 'div', cls: ['bl'] }]).gap) || 6;
  place('health + armour', [...hud, { tag: 'div', cls: ['bl'] }], one * 2 + gap, f * 1.2 + (pad[0] || 0) * 2, 'hud'); }
{ const am = computed([...hud, { tag: 'div', cls: ['br'] }, { tag: 'div', cls: ['ammo'] }]), f = px(am['font-size']) || 22, fs2 = px(computed([...hud, { tag: 'div', cls: ['br'] }, { tag: 'div', cls: ['ammo'] }, { tag: 'small', cls: [] }])['font-size']) || 12;
  const pad = (am.padding || '2px 12px').split(/\s+/).map((v) => px(v) || 0); place('ammo', [...hud, { tag: 'div', cls: ['br'] }], tw('30', f) + tw(' / 90', fs2) + 2 * (pad[1] ?? pad[0]), f * 1.2 + 2 * pad[0], 'hud'); }
{ const tm = computed([...hud, { tag: 'div', cls: ['top'] }, { tag: 'div', cls: ['timer'] }]), f = px(tm['font-size']) || 22, sb = px(computed([...hud, { tag: 'div', cls: ['top'] }, { tag: 'div', cls: ['scoreb'] }])['font-size']) || 22, gap = px(computed([...hud, { tag: 'div', cls: ['top'] }]).gap) || 10;
  const w = 2 * (5 * 16 + 4 * 3) + 2 * (tw('10', sb) + 16) + Math.max(px(tm['min-width']) || 74, tw('1:45', f) + 24) + 4 * gap; place('team bars + score + timer', [...hud, { tag: 'div', cls: ['top'] }], w, Math.max(22, f * 1.25 + 4), 'hud'); }
{ const kf = computed([...hud, { tag: 'div', cls: ['feed'] }, { tag: 'div', cls: ['kf'] }]), f = px(kf['font-size']) || 13, rows = 3, w = Math.min(px(computed([...hud, { tag: 'div', cls: ['feed'] }])['max-width']) || 1e9, tw('Bot Sergeant', f) * 2 + 60 + 16);
  place('kill feed (3 lines)', [...hud, { tag: 'div', cls: ['feed'] }], w, rows * (f * 1.3 + 6) + (rows - 1) * 4, 'hud'); }
{ const c = computed([...hud, { tag: 'div', cls: ['center'] }, { tag: 'div', cls: ['banner'] }]), f = px(c['font-size']) || 26, pad = (c.padding || '10px 24px').split(/\s+/).map((v) => px(v) || 0), w = tw('ROUND 3', f) + 2 * (pad[1] ?? pad[0]);
  const cc = computed([...hud, { tag: 'div', cls: ['center'] }]), top = px(cc.top, VH) || VH * 0.22; boxes.push({ name: 'round banner', kind: 'hud', x: Math.round(VW / 2 - w / 2), y: Math.round(top), w: Math.round(w), h: Math.round(f * 1.2 + 2 * pad[0]) }); }
{ const c = computed([...hud, { tag: 'div', cls: ['chat'] }]); const w = px(c.width) || 300; place('chat (3 lines)', [...hud, { tag: 'div', cls: ['chat'] }], w, 3 * 20, 'hud'); }
{ const c = computed([...hud, { tag: 'div', cls: ['hint'] }]), f = px(c['font-size']) || 14; place('use hint (when shown)', [...hud, { tag: 'div', cls: ['hint'] }], tw('Hold USE to defuse', f) + 20, f * 1.3 + 8, 'hud'); }
{ const c = computed([...hud, { tag: 'div', cls: ['prog'] }]), f = px(c['font-size']) || 13; place('plant / defuse bar (when shown)', [...hud, { tag: 'div', cls: ['prog'] }], px(c.width) || 260, f * 1.3 + 14, 'hud'); }
{ const c = computed([...hud, { tag: 'div', cls: ['spec'] }]), f = px(c['font-size']) || 16, pad = (c.padding || '6px 16px').split(/\s+/).map((v) => px(v) || 0); place('spectating label (when dead)', [...hud, { tag: 'div', cls: ['spec'] }], tw('Spectating Bot Sergeant', f) + 2 * (pad[1] ?? pad[0]), f * 1.3 + 2 * pad[0], 'hud'); }
// touch controls
const kb = (cls) => { const c = computed([...kc, { tag: 'b', cls }]); return c; };
for (const [cls, name] of [[['fire'], 'FIRE'], [['fire2'], 'fire (left)'], [['aim'], 'AIM'], [['jump'], 'JUMP'], [['crouch'], 'CROUCH'], [['reload'], 'RELOAD'], [['leanL'], 'lean L'], [['leanR'], 'lean R']]) {
  const c = kb(cls); const w = px(c.width) || 44, h = px(c.height) || 44; place(name, [...kc, { tag: 'b', cls }], w, h, 'touch'); }
{ const c = computed([...kc, { tag: 'div', cls: ['stick', 'ghost'] }]); const w = px(c.width) || 118, l = px(c.left), t = px(c.top, VH); boxes.push({ name: 'move stick (resting)', kind: 'touch', x: Math.round(l - w / 2), y: Math.round(t - w / 2), w, h: w }); }
{ const c = computed([...kc, { tag: 'div', cls: ['row'] }]), b = computed([...kc, { tag: 'div', cls: ['row'] }, { tag: 'b', cls: [] }]), bw = px(b.width) || 44, g = px(c.gap) || 6, w = 3 * bw + 2 * g; place('BUY TAB menu', [...kc, { tag: 'div', cls: ['row'] }], w, bw, 'touch'); }
{ const c = computed([...kc, { tag: 'div', cls: ['row2'] }]), b = computed([...kc, { tag: 'div', cls: ['row2'] }, { tag: 'b', cls: [] }]), bw = px(b.width) || 44, g = px(c.gap) || 6; const x = place('PRONE RUN SWAP / NADE USE LOOK', [...kc, { tag: 'div', cls: ['row2'] }], 3 * bw + 2 * g, 2 * bw + g, 'touch'); }
// overlaps, and anything under the notch / home bar / screen edge
const vis = boxes.filter((b) => !b.hidden), over = [];
for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { const a = vis[i], b = vis[j]; const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > 2 && oy > 2) over.push(`${a.name} x ${b.name}: ${Math.round(ox)}x${Math.round(oy)} px`); }
const unsafe = vis.filter((b) => b.x < IL - 1 || b.x + b.w > VW - IR + 1 || b.y < IT - 1 || b.y + b.h > VH - IB + 1).map((b) => `${b.name} (${b.x},${b.y} ${b.w}x${b.h})`);
const small = vis.filter((b) => b.kind === 'touch' && (b.w < 44 || b.h < 44)).map((b) => b.name);
fs.writeFileSync(out, JSON.stringify({ size: [VW, VH], insets: [IL, IT, IR, IB], aiming: AIMING, boxes, overlaps: over, outsideSafeArea: unsafe, touchUnder44: small }, null, 1));
console.log(`${VW}x${VH}${AIMING ? ' aiming' : ''}: ${vis.length} boxes, ${over.length} overlaps, ${unsafe.length} outside the safe area`); over.forEach((o) => console.log('  overlap', o)); unsafe.forEach((o) => console.log('  unsafe', o));
