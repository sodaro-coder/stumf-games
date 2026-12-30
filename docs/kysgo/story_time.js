// How long a story line stays up. One rule for the host (story_sim.js) and for every screen (story_client.js), so a
// cutscene shows the same line to everybody at the same moment.
// A line gets reading time by its length; a recorded line that runs longer than that keeps the screen until the voice
// has finished (it used to be cut off mid-word by the next line, or the next line was dropped).
import { VO_LONG } from './vo_long.js';

export const spoken = (text) => String(text).replace(/\([^)]*\)|\*[^*]*\*/g, '').trim();   // what the voice says: stage directions are not read out
export const VOICE_TAIL = 0.4;   // a breath after the voice before the next line
export function lineTime(l) {
  const text = String(l.text), read = 1.6 + text.length * 0.045, clip = VO_LONG[l.who + '|' + spoken(text)];
  return Math.max(read, clip ? clip + VOICE_TAIL : 0) + ((l.o && l.o.hold) || 0);
}
