// Where everything lives.
//  - Decks in the repo (decks/*.json) are bundled into the site when it is built.
//  - Decks made or edited in the app are kept in this browser until they reach the
//    repo and the site has rebuilt; then the local copy is dropped.
//  - Progress, preferences and the GitHub token stay in this browser, unless
//    progress sync is on: then progress also goes to the "progress" branch (cloud.js).

import { normalizeDeck, sameDeck } from './format.js';
import { cleanState, isDue } from './srs.js';
import { cleanDoc } from './merge.js';

const files = import.meta.glob('/decks/*.json', { eager: true, import: 'default' });
// Ids come from the address bar too, so look them up only as own keys:
// "toString" or "__proto__" must not find Object.prototype.
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);
/** A deck id is a file name in decks/: lowercase letters, digits and dashes. */
export const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
const BUILTIN = {};
for (const [path, deck] of Object.entries(files)) {
  const id = path.split('/').pop().replace(/\.json$/, '');
  BUILTIN[id] = normalizeDeck({ ...deck, id });
}

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode or full */ }
};

// id → { deck, pushed, deleted }
const stored = read('wengu.local', {});
const local = {};
for (const [id, entry] of Object.entries(stored && typeof stored === 'object' ? stored : {})) {
  if (!validId(id) || !entry || typeof entry !== 'object') continue;
  const built = own(BUILTIN, id);
  if (entry.deleted ? !built : built && entry.deck && sameDeck(built, entry.deck)) continue;
  local[id] = entry.deleted ? entry : { ...entry, deck: normalizeDeck({ ...entry.deck, id }) };
}
write('wengu.local', local);
const saveLocal = () => write('wengu.local', local);

// Told whenever progress changes, so it can be synced.
const listeners = new Set();
export const onProgress = (f) => listeners.add(f);
const changed = () => listeners.forEach((f) => f());

export function allDecks() {
  const ids = new Set([...Object.keys(BUILTIN), ...Object.keys(local)]);
  return [...ids]
    .filter((id) => !local[id]?.deleted)
    .map(getDeck)
    .sort((a, b) => (b.added || '').localeCompare(a.added || '') || a.title.localeCompare(b.title));
}

export function getDeck(id) {
  if (!validId(id)) return null;
  const entry = own(local, id);
  if (entry?.deleted) return null;
  return entry?.deck ?? own(BUILTIN, id) ?? null;
}

export const inRepo = (id) => validId(id) && Object.hasOwn(BUILTIN, id);

/** 'repo' (in the built site), 'device' (only in this browser) or 'pending' (sent to GitHub, waiting for the rebuild). */
export function deckStatus(id) {
  const entry = own(local, id);
  if (!entry) return 'repo';
  return entry.pushed ? 'pending' : 'device';
}

export function putDeck(deck, { pushed = false } = {}) {
  const d = normalizeDeck(deck);
  if (!validId(d.id)) throw new Error(`“${d.id}” can't be used as a file name.`);
  if (own(BUILTIN, d.id) && sameDeck(BUILTIN[d.id], d)) delete local[d.id];
  else local[d.id] = { deck: d, pushed };
  saveLocal();
  return d;
}

export function removeDeck(id, { pushed = false } = {}) {
  if (!validId(id)) return;
  if (inRepo(id)) local[id] = { deleted: true, pushed };
  else delete local[id];
  saveLocal();
  const p = progress();
  delete p[id];
  write('wengu.progress', p);
  const r = srsAll();
  delete r[id];
  write('wengu.srs', r);
  const mk = marksAll();
  delete mk[id];
  write('wengu.marks', mk);
}

/** Cards of a deck as one flat list, each with its topic index. */
export const cardsOf = (deck) => deck.topics.flatMap((t, ti) => t.cards.map((c) => ({ ...c, topic: ti })));

// Learned words, by deck id → list of the Chinese of each learned card.
const progress = () => {
  const p = read('wengu.progress', {});
  return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
};
export const learned = (id) => {
  const list = own(progress(), id);
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
};
export function setLearned(id, zh, on) {
  if (!validId(id)) return;
  const p = progress();
  const list = new Set(learned(id));
  if (on) list.add(zh); else list.delete(zh);
  p[id] = [...list];
  write('wengu.progress', p);
  // When each word was last marked or unmarked, so the latest change wins between devices.
  const mk = marksAll();
  const m = own(mk, id);
  mk[id] = { ...(m && typeof m === 'object' ? m : {}), [zh]: Date.now() };
  write('wengu.marks', mk);
  changed();
}
const marksAll = () => {
  const m = read('wengu.marks', {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
};

// Spaced repetition, by deck id → { Chinese of a card → its state (see srs.js) }.
const srsAll = () => {
  const r = read('wengu.srs', {});
  return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
};
/** The review state of each card of a deck that has been graded at least once. */
export function srsOf(id) {
  const m = own(srsAll(), id);
  const out = new Map();
  if (m && typeof m === 'object') for (const [zh, st] of Object.entries(m)) { const c = cleanState(st); if (c) out.set(zh, c); }
  return out;
}
export function setSrs(id, zh, state) {
  if (!validId(id)) return;
  const all = srsAll();
  const m = own(all, id);
  all[id] = { ...(m && typeof m === 'object' ? m : {}), [zh]: { ...state, at: Date.now() } };
  write('wengu.srs', all);
  changed();
}

// New cards started today, by deck, so each deck brings in only so many a day.
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export function newToday(id) {
  const d = read('wengu.newday', {});
  const n = d && d.day === dayKey() && d.n && typeof d.n === 'object' ? own(d.n, id) : 0;
  return Number.isFinite(n) ? n : 0;
}
export function countNew(id) {
  if (!validId(id)) return;
  const d = read('wengu.newday', {});
  const n = d && d.day === dayKey() && d.n && typeof d.n === 'object' ? d.n : {};
  write('wengu.newday', { day: dayKey(), n: { ...n, [id]: (Number.isFinite(own(n, id)) ? own(n, id) : 0) + 1 } });
  changed();
}

/** All progress on this device as one document (the format is in merge.js). */
export function exportProgress() {
  const p = progress(), r = srsAll(), mk = marksAll();
  const decks = {};
  for (const id of new Set([...Object.keys(p), ...Object.keys(r), ...Object.keys(mk)])) {
    const on = new Set(learned(id));
    const marks = own(mk, id) && typeof own(mk, id) === 'object' ? own(mk, id) : {};
    const l = {};
    for (const zh of new Set([...on, ...Object.keys(marks)])) l[zh] = [on.has(zh) ? 1 : 0, Number.isFinite(marks[zh]) ? marks[zh] : 0];
    decks[id] = { learned: l, srs: own(r, id) };
  }
  return cleanDoc({ decks, newday: read('wengu.newday', {}) });
}

/** Replace this device's progress with a document (already merged with it). */
export function importProgress(raw) {
  const doc = cleanDoc(raw);
  const p = {}, r = {}, mk = {};
  for (const [id, d] of Object.entries(doc.decks)) {
    const on = Object.keys(d.learned).filter((zh) => d.learned[zh][0]);
    if (on.length) p[id] = on;
    const marks = Object.fromEntries(Object.entries(d.learned).filter(([, e]) => e[1]).map(([zh, e]) => [zh, e[1]]));
    if (Object.keys(marks).length) mk[id] = marks;
    if (Object.keys(d.srs).length) r[id] = d.srs;
  }
  write('wengu.progress', p);
  write('wengu.srs', r);
  write('wengu.marks', mk);
  if (doc.newday.day) write('wengu.newday', doc.newday);
}

/** What a review of this deck holds now: cards due, and new cards still allowed today. */
export function reviewCounts(deck, now = Date.now()) {
  const st = srsOf(deck.id);
  const cards = cardsOf(deck);
  const due = cards.filter((c) => isDue(st.get(c.zh), now)).length;
  const unseen = cards.filter((c) => !st.has(c.zh)).length;
  return { due, fresh: Math.min(unseen, Math.max(0, prefs.newPerDay - newToday(deck.id))), unseen };
}

// mixOff: the decks left out of the mixed page (so a new deck joins it by itself).
const PREF_DEFAULTS = { slow: false, py: true, en: true, pics: true, front: 'zh', skip: false, auto: true, study: 'review', newPerDay: 10, drill: 'mixed', mixOff: [] };
const savedPrefs = read('wengu.prefs', {});
export const prefs = { ...PREF_DEFAULTS };
for (const k of Object.keys(PREF_DEFAULTS)) {
  if (savedPrefs && typeof savedPrefs[k] === typeof PREF_DEFAULTS[k]) prefs[k] = savedPrefs[k];
}
if (!['zh', 'en', 'ear', 'pic'].includes(prefs.front)) prefs.front = 'zh';
if (!['review', 'practise', 'drill'].includes(prefs.study)) prefs.study = 'review';
if (!['mixed', 'blank', 'listen', 'tones', 'order'].includes(prefs.drill)) prefs.drill = 'mixed';
if (!Number.isInteger(prefs.newPerDay) || prefs.newPerDay < 0 || prefs.newPerDay > 100) prefs.newPerDay = PREF_DEFAULTS.newPerDay;
prefs.mixOff = Array.isArray(prefs.mixOff) ? [...new Set(prefs.mixOff.filter(validId))] : [];
export const savePrefs = () => write('wengu.prefs', prefs);

export const github = () => read('wengu.github', {});
export const saveGithub = (cfg) => write('wengu.github', cfg);

// Progress sync on this device: { on, last (time of the last sync), error }.
export const cloud = () => { const c = read('wengu.cloud', {}); return c && typeof c === 'object' ? c : {}; };
export const saveCloud = (c) => write('wengu.cloud', { ...cloud(), ...c });
