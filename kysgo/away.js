// A host that leaves the page in an online match (a phone switching apps or locking its screen, a tab closed). On a
// phone the whole page stops: its worker timer too (game.js keeps a hidden desktop tab's match running that way, a
// phone's it cannot), so every client's match froze where it was, with no word, until the connection timed out (about
// 30 s) and the match ended. Now the host says so as it goes (visibilitychange / pagehide come before the page stops)
// and again when it is back: clients hold a clean pause with a countdown, and a host that went silent without a word
// is shown as "waiting" after a moment. There is no host migration: the match lives in the host's page.
export const AWAY = { silent: 1.5, limit: 30 };   // s without a snapshot before a client says it is waiting; s a paused match waits for its host
// the host side: tell the clients when this page is hidden and when it is back (send: (type, data) => void)
export function hostAway(send, doc = globalThis.document, win = globalThis) {
  if (!doc || !doc.addEventListener) return { dispose() {} };
  let away = false;
  const go = () => { if (away) return; away = true; send('away', { t: AWAY.limit }); };
  const back = () => { if (!away) return; away = false; send('back', 1); };
  const vis = () => (doc.hidden || doc.visibilityState === 'hidden' ? go() : back());
  const show = (e) => { if (e && e.persisted) back(); };   // back from the back-forward cache
  doc.addEventListener('visibilitychange', vis); if (win.addEventListener) { win.addEventListener('pagehide', go); win.addEventListener('pageshow', show); }
  return { get away() { return away; }, dispose() { doc.removeEventListener('visibilitychange', vis); if (win.removeEventListener) { win.removeEventListener('pagehide', go); win.removeEventListener('pageshow', show); } } };
}
// the client side: what the match looks like from here. snap() on every snapshot from the host, away() / back() on its
// messages; tick(now) each frame -> { state: 'live' | 'waiting' | 'paused' | 'gone', left: seconds a paused match still waits }
export class AwayWatch {
  constructor(o = {}) { this.silent = o.silent ?? AWAY.silent; this.limit = o.limit ?? AWAY.limit; this.last = null; this.since = null; this.hostAway = false; }
  snap(now) { this.last = now; this.hostAway = false; this.since = null; }
  away(now, t) { this.hostAway = true; this.since = now; if (t > 0) this.lim = Math.min(this.limit, t); }
  back(now) { this.hostAway = false; this.since = null; this.last = now; this.lim = null; }
  tick(now) {
    const lim = this.lim || this.limit;
    if (this.hostAway) { const left = lim - (now - this.since); return { state: left > 0 ? 'paused' : 'gone', left: Math.max(0, left) }; }
    if (this.last == null) return { state: 'live', left: lim };   // nothing from the host yet (still loading): not counted
    const q = now - this.last; if (q < this.silent) return { state: 'live', left: lim };
    return { state: 'waiting', left: lim };   // quiet without a word (loading the next level, a bad connection): shown, never ended from here (the connection's own timeout still ends a match whose host is gone)
  }
}
