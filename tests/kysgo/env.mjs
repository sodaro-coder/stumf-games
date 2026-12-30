// Minimal browser stand-ins so the game's logic modules can be imported and exercised in node (no rendering).
// Run all checks with:  node tests/kysgo/run.mjs
const noop = () => {};
const el = () => new Proxy(function () {}, { get: (t, k) => (k === 'style' || k === 'classList' || k === 'dataset') ? el() : (k === 'children' || k === 'childNodes') ? [] : (k === Symbol.toPrimitive) ? () => '' : el(), set: () => true, apply: () => el() });
export const raf = { cbs: [], now: 0 };
const g = globalThis;
g.window = g; g.self = g;
g.addEventListener = g.addEventListener || noop; g.removeEventListener = g.removeEventListener || noop; g.dispatchEvent = g.dispatchEvent || noop;
g.document = { addEventListener: noop, removeEventListener: noop, createElement: () => el(), createElementNS: () => el(),   // (three's image loader asks for an <img> this way: without it every photo texture was a rejected promise that only surfaced once a test waited on a timer)
  body: el(), head: el(), documentElement: el(), querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, hidden: false, visibilityState: 'visible' };
if (!g.navigator) Object.defineProperty(g, 'navigator', { value: {}, configurable: true });
try { g.navigator.getGamepads = () => []; } catch (e) { /* read-only navigator */ }
g.devicePixelRatio = 1; g.innerWidth = 1280; g.innerHeight = 720;
g.localStorage = { _d: new Map(), getItem(k) { return this._d.has(k) ? this._d.get(k) : null; }, setItem(k, v) { this._d.set(k, String(v)); }, removeItem(k) { this._d.delete(k); } };
let rafId = 0;
g.requestAnimationFrame = (cb) => { cb._id = ++rafId; raf.cbs.push(cb); return cb._id; };
g.cancelAnimationFrame = (id) => { raf.cbs = raf.cbs.filter((c) => c._id !== id); };
g.matchMedia = () => ({ matches: false, addEventListener: noop });
// one display frame: advance the clock and run what was queued
export function frame(ms) { raf.now += ms; const q = raf.cbs.splice(0); for (const cb of q) cb(raf.now); }
const _perfNow = performance.now.bind(performance);
export function fakeClock(on) { Object.defineProperty(globalThis.performance, 'now', { value: on ? () => raf.now : _perfNow, configurable: true, writable: true }); }
let failed = 0, passed = 0;
export function check(name, ok, detail = '') { if (ok) passed++; else failed++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (detail ? '  [' + detail + ']' : '')); }
export function summary() { console.log(`\n${passed} passed, ${failed} failed`); return failed; }
