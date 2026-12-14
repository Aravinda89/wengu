// Progress from two devices, merged into one. Pure, so it can be tested.
//
// The document kept on GitHub (progress.json on the "progress" branch):
//   { v: 1, decks: { <deck id>: { learned: { <zh>: [1 or 0, at] }, srs: { <zh>: state } } },
//     newday: { day, n: { <deck id>: count } } }
//  - learned: whether the word is marked learned, and when that last changed.
//  - srs: the card's review state (see srs.js), with `at`, when it was last graded.
// Card by card, whichever device changed it last wins. Nothing is lost when two
// devices review different cards, or the same card, between syncs.

import { cleanState } from './srs.js';

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const okKey = (k) => typeof k === 'string' && k.length > 0 && k.length <= 200 && k !== '__proto__';
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const time = (t) => (Number.isFinite(t) && t >= 0 ? t : 0);

export const emptyDoc = () => ({ v: 1, decks: {}, newday: { day: '', n: {} } });

/** A document read from GitHub or built from this browser, made safe, with its keys in order. */
export function cleanDoc(raw) {
  const doc = emptyDoc();
  if (!isObj(raw)) return doc;
  const decks = isObj(raw.decks) ? raw.decks : {};
  for (const id of Object.keys(decks).sort()) {
    if (!ID.test(id) || !isObj(decks[id])) continue;
    const learned = {};
    const l = isObj(decks[id].learned) ? decks[id].learned : {};
    for (const zh of Object.keys(l).sort()) {
      const e = l[zh];
      if (okKey(zh) && Array.isArray(e)) learned[zh] = [e[0] ? 1 : 0, time(e[1])];
    }
    const srs = {};
    const s = isObj(decks[id].srs) ? decks[id].srs : {};
    for (const zh of Object.keys(s).sort()) {
      const st = okKey(zh) && cleanState(s[zh]);
      if (st) srs[zh] = st;
    }
    if (Object.keys(learned).length || Object.keys(srs).length) doc.decks[id] = { learned, srs };
  }
  const nd = isObj(raw.newday) ? raw.newday : {};
  if (typeof nd.day === 'string' && nd.day.length <= 20 && isObj(nd.n)) {
    doc.newday.day = nd.day;
    for (const id of Object.keys(nd.n).sort()) {
      const k = nd.n[id];
      if (ID.test(id) && Number.isInteger(k) && k > 0 && k < 1e5) doc.newday.n[id] = k;
    }
  }
  return doc;
}

/** The later of two review states: the one graded last, or with more reviews. */
const laterState = (a, b) => {
  if (!a || !b) return a || b;
  const ta = time(a.at), tb = time(b.at);
  if (ta !== tb) return ta > tb ? a : b;
  return b.reps > a.reps ? b : a;
};
/** The later of two learned marks; on a tie, learned wins. */
const laterMark = (a, b) => {
  if (!a || !b) return a || b;
  if (a[1] !== b[1]) return a[1] > b[1] ? a : b;
  return a[0] >= b[0] ? a : b;
};

function mergeMaps(a, b, pick) {
  const out = {};
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) out[k] = pick(a[k], b[k]);
  return out;
}

/** One document holding the latest of both. `today` is dayKey() of this device. */
export function mergeProgress(x, y, today) {
  const a = cleanDoc(x), b = cleanDoc(y);
  const doc = emptyDoc();
  for (const id of [...new Set([...Object.keys(a.decks), ...Object.keys(b.decks)])].sort()) {
    const da = a.decks[id] || { learned: {}, srs: {} };
    const db = b.decks[id] || { learned: {}, srs: {} };
    doc.decks[id] = { learned: mergeMaps(da.learned, db.learned, laterMark), srs: mergeMaps(da.srs, db.srs, laterState) };
  }
  // New cards started today: both devices count toward the day's limit.
  const days = [a.newday, b.newday].filter((d) => d.day === today);
  if (days.length) doc.newday = { day: today, n: mergeMaps(days[0].n, days[1]?.n || {}, (p, q) => Math.max(p || 0, q || 0)) };
  return doc;
}

/** Do two documents hold the same progress? */
export const sameProgress = (x, y) => JSON.stringify(cleanDoc(x)) === JSON.stringify(cleanDoc(y));
