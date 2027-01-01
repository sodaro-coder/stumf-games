// Which builds may share an online match. The host runs the match (host-authoritative), so host and guest must agree on
// the messages AND on the world: the same map geometry, props, story missions, prices. PROTO goes up whenever either
// changes in a way an older build would get wrong; PROTO_MIN is the oldest one this build still plays with.
// The live build before this handshake sent nothing: it counts as 1. This build reworked the maps (walls, doorways,
// destructible crates), the economy and the story missions, so a 1 and a 2 in one match would disagree on what is solid
// and what things cost: they are told apart and refused cleanly (the live build is told in words it already shows).
export const PROTO = 2, PROTO_MIN = 2;
export const mine = () => ({ proto: PROTO, pmin: PROTO_MIN, build: app.build || 'dev' });
// the other side's range from what it sent (nothing = the live build before the handshake)
export const rangeOf = (d) => { const p = d && Number.isInteger(d.proto) && d.proto > 0 && d.proto < 1000 ? d.proto : 1, m = d && Number.isInteger(d.pmin) && d.pmin > 0 && d.pmin <= p ? d.pmin : p; return [m, p]; };
// both ranges overlap: each side understands the other's newest messages or the other stays inside its own
export function compat(d) { const [m, p] = rangeOf(d); return p >= PROTO_MIN && m <= PROTO; }
// what the player is told (kept under 80 characters: the live build cuts its toasts there)
export function refusal(d) { const [, p] = rangeOf(d); return p < PROTO ? 'The host runs an older KYS:GO: they need to reload the page to update' : 'The host has a newer KYS:GO: reload the page (or reopen the app) to update'; }
export const TOO_NEW_FOR_OLD = 'Host has a newer KYS:GO: reload the page to update, then join again';
// the installed app's release and its hooks (appshell.js fills these; a preview or a test leaves them empty)
export const app = { build: null, setSafe: null, behind: null };
