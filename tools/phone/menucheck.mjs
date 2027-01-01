// usage: node tools/phone/menucheck.mjs <kysgo dir> <W> <H> <insets L,T,R,B> [out.json]
// The menus at a phone's CSS size, checked from the game's own style sheets (ui.js CSS + MENU_CSS; the cascade engine of
// hudlayout.mjs: media queries for a coarse pointer without hover, specificity, !important, calc/min/max/clamp, env(safe-area-inset-*)).
// For each representative element: its text size, how tall a finger target it is (height, else min-height, else the
// line plus padding: ESTIMATED, no browser lays anything out here) and, for bars fixed to an edge, whether they keep
// off the notch and the home bar. A check, not a screenshot. Thresholds: 44 px targets, 11 px text (10.5 for the
// upper-case tab labels under their icons; a tab button's own size is its icon's, its words are the label)
import fs from 'node:fs';
const [, , ROOT, Ws, Hs, ins = '0,47,0,34', out = ''] = process.argv;
const VW = +Ws, VH = +Hs, [IL, IT, IR, IB] = ins.split(',').map(Number);
const UI = fs.readFileSync(ROOT + '/ui.js', 'utf8'), SCJ = fs.readFileSync(ROOT + '/story_client.js', 'utf8');
const between = (s, a, b = '`;') => { const i = s.indexOf(a); if (i < 0) return ''; const j = s.indexOf(b, i + a.length); return s.slice(i + a.length, j); };
const sheets = [between(UI, 'const CSS = `'), between(UI, 'const MENU_CSS = `'), ...SCJ.split(/css\.textContent \+?= `/).slice(1).map((t) => t.slice(0, t.indexOf('`;')))].map((t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\$\{[^}]*\}/g, ''));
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

// ---- the elements (paths from the outside in, as ui.js builds them) ----
const M = { tag: 'div', cls: ['cs', 'cs-menu'] }, TOP = { tag: 'div', cls: ['cs-topnav'] }, PAGE = { tag: 'div', cls: ['cs-page'], id: 'mBody' };
const E = (tag, cls = [], id) => ({ tag, cls, id }), SC = { tag: 'div', cls: ['sc-ui'] };
const LIST = [
  ['top bar', [M, TOP], 'bar-top'], ['tab button', [M, TOP, E('nav', ['cs-nav']), E('button')], 'tap'], ['tab label', [M, TOP, E('nav', ['cs-nav']), E('button'), E('span')], 'text'],
  ['top up', [M, TOP, E('div', ['cs-acct']), E('button', ['cs-coinbox'], 'mTop')], 'tap'], ['fullscreen', [M, TOP, E('div', ['cs-acct']), E('button', ['cs-ibtn'], 'mFull')], 'tap'],
  ['page', [M, PAGE], 'page'], ['Play / GO', [M, PAGE, E('div', ['cs-home']), E('div', ['cs-hero']), E('button', ['cs-go'])], 'tap'], ['button', [M, PAGE, E('button', ['cs-btn'])], 'tap'],
  ['small button', [M, PAGE, E('button', ['cs-btn', 'sm'])], 'tap'], ['settings choice', [M, PAGE, E('div', ['cs-grid']), E('label', ['cs-card']), E('select')], 'tap'], ['settings note', [M, PAGE, E('div', ['cs-grid']), E('label', ['cs-card']), E('div', ['cs-small', 'cs-mut'])], 'text'],
  ['section jump', [M, PAGE, E('div', ['cs-jump']), E('button')], 'tap'], ['segment', [M, PAGE, E('div', ['cs-seg']), E('button')], 'tap'], ['chip', [M, PAGE, E('span', ['cs-chip'])], 'text'],
  ['tile label', [M, PAGE, E('div', ['cs-tiles']), E('div', ['cs-tile']), E('div', ['st'])], 'text'], ['tag', [M, PAGE, E('span', ['cs-tag'])], 'text'],
  ['pause / end button', [E('div', ['cs', 'cs-panel']), E('div'), E('button', ['cs-btn'])], 'tap'], ['pause / end note', [E('div', ['cs', 'cs-panel']), E('div'), E('div', ['cs-mut', 'cs-small'])], 'text'],
  ['story subtitle', [SC, E('div', ['sc-cut']), E('div', ['sc-line']), E('p')], 'text'], ['story speaker', [SC, E('div', ['sc-cut']), E('div', ['sc-line']), E('b')], 'text'], ['story objective', [SC, E('div', ['sc-obj']), E('span')], 'text'],
  ['story pause', [SC, E('div', ['sc-pause'])], 'tap'], ['story skip hint', [SC, E('div', ['sc-skip'])], 'text'], ['briefing text', [SC, E('div', ['sc-card']), E('div'), E('p')], 'text'], ['briefing small', [SC, E('div', ['sc-card']), E('div'), E('small')], 'text'],
  ['story hub button', [SC, E('div', ['sc-hub']), E('div'), E('button')], 'tap'],
  ['dialog', [E('div', ['cs', 'cs-modal']), E('div', ['cs-card'])], 'dialog'], ['dialog button', [E('div', ['cs', 'cs-modal']), E('div', ['cs-card']), E('button', ['cs-btn'])], 'tap'],
];
const num = (v, d = null) => { const x = px(v, VH); return x == null || Number.isNaN(x) ? d : x; };
const pads = (c) => { const p = (c.padding || '').split(/\s+/).filter(Boolean).map((v) => num(v, 0)); const t = num(c['padding-top'], p[0] ?? 0), b = num(c['padding-bottom'], p[2] ?? p[0] ?? 0); return [t, b]; };
const fontPx = (c, inherit) => { const f = c['font-size'] || ((c.font || '').match(/(\d+(?:\.\d+)?)px/) || [])[0]; return num(f, inherit); };
const rows = [];
for (const [name, path, kind] of LIST) {
  const c = computed(path), parentF = fontPx(computed(path.slice(0, -1)), 16), f = fontPx(c, parentF), [pt, pb] = pads(c);
  const shown = c.display !== 'none';
  let tap = null; if (kind === 'tap') { const h = num(c.height), mh = num(c['min-height']); const nav = name === 'tab button' ? computed(path.slice(0, -1)) : null, stretch = nav ? (nav.position === 'fixed' ? num(nav.height) : num(computed(path.slice(0, 2)).height)) : null; /* (a tab fills its bar: the top bar, or in portrait the bar fixed at the bottom) */ tap = Math.round(Math.max(h ?? stretch ?? 0, mh ?? 0, h == null && stretch == null ? f * 1.25 + pt + pb : 0)); }
  const r = { name, kind, shown, font: f && +f.toFixed(1), tap };
  if (kind === 'bar-top') { r.top = num(c.top, 0); r.safe = /safe-area-inset-top/.test((c.top || '') + (c['padding-top'] || '') + (c.padding || '')) || IT === 0; r.height = num(c.height); }
  if (kind === 'page') { r.bottom = c.bottom; r.pb = c['padding-bottom']; r.pbFrom = c._from['padding-bottom']; r.safe = /safe-area-inset-bottom/.test((c.bottom || '') + (c['padding-bottom'] || '') + (c.padding || '')) || IB === 0 || (num(c['padding-bottom'], 0) >= IB); /* (a bottom padding taller than the home bar clears it too) */ r.sides = /safe-area-inset-(left|right)/.test((c.left || '') + (c.right || '') + (c.padding || '') + (c['padding-left'] || '')) || (IL === 0 && IR === 0); }
  if (kind === 'dialog') { r.width = c.width; r.maxHeight = c['max-height']; }
  r.ok = !shown || ((kind !== 'tap' || tap >= 44) && (!f || name === 'tab button' || f >= (name === 'tab label' ? 10.5 : 11)) && (r.safe !== false) && (r.sides !== false));
  rows.push(r); }
const bad = rows.filter((r) => !r.ok);
if (out) fs.writeFileSync(out, JSON.stringify({ size: [VW, VH], insets: [IL, IT, IR, IB], rows }, null, 1));
console.log(`${VW}x${VH}: ${rows.length} elements, ${bad.length} below 44 px / 11 px or off the safe area`); for (const r of bad) console.log('  ', JSON.stringify(r));
