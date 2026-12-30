import { check } from './env.mjs';
// net.js pulls in the peer-to-peer library, which wants a browser: the rule under test is a pure function, so it is read
// out of the source and run on its own (no connection is ever opened here)
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../sdk/net.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('export function hostAfterHello'), src.indexOf('// one match. host:')).replace('export ', '');
const hostAfterHello = new Function(body + '; return hostAfterHello;')();

export default async function () {
  console.log('net: a peer cannot take the host seat from the host (was: any hello naming a host replaced it)');
  check('a joiner learns the host from the host itself', hostAfterHello(null, 'me', 'H', 'H') === 'H');
  check('a later claim by another peer is ignored', hostAfterHello('H', 'me', 'X', 'X') === 'H');
  check('a peer cannot name someone else as host', hostAfterHello(null, 'me', 'X', 'Y') === null);
  check('the host ignores every claim', hostAfterHello('me', 'me', 'X', 'X') === 'me');
  check('a hello with no host changes nothing', hostAfterHello('H', 'me', 'X', null) === 'H' && hostAfterHello(null, 'me', 'X', undefined) === null);
  check('the hello handler survives a message with no body', /const d = m\.d && typeof m\.d === 'object' \? m\.d : \{\}/.test(src));
}
