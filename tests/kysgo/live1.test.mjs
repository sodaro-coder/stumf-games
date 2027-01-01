// live1: found on the live site (Jan 1 2027): a browser with no 3D (no WebGL) hit "Cannot access 'ended' before initialization"
// on Play, because runMatch's no-renderer exit set `ended` before its `let`. Every variable runMatch's early exits and timers use is
// declared before the first line that reads or writes it.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
export default function () {
  console.log('live1: runMatch declares what its early exits use');
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  const start = g.indexOf('function runMatch(opt) {'), body = g.slice(start);
  const decl = body.search(/let [^;]*\bended = false/), first = body.search(/[^.\w]ended\b(?! = false)/);
  check('`ended` is declared before it is first used in runMatch', start > 0 && decl > 0 && decl < first, `decl ${decl} first ${first}`);
  const noR = body.indexOf('if (!renderer)');
  check('the no-3D exit comes after that declaration', noR > decl);
}
