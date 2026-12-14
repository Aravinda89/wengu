// Where everything lives.
//  - Decks in the repo (decks/*.json) are bundled into the site when it is built.
//  - Decks made or edited in the app are kept in this browser until they reach the
//    repo and the site has rebuilt; then the local copy is dropped.
//  - Progress, preferences and the GitHub token stay in this browser only.

import { normalizeDeck, sameDeck } from './format.js';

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
}

const PREF_DEFAULTS = { slow: false, py: true, en: true, pics: true, front: 'zh', skip: false, auto: true };
const savedPrefs = read('wengu.prefs', {});
export const prefs = { ...PREF_DEFAULTS };
for (const k of Object.keys(PREF_DEFAULTS)) {
  if (savedPrefs && typeof savedPrefs[k] === typeof PREF_DEFAULTS[k]) prefs[k] = savedPrefs[k];
}
if (!['zh', 'en', 'ear', 'pic'].includes(prefs.front)) prefs.front = 'zh';
export const savePrefs = () => write('wengu.prefs', prefs);

export const github = () => read('wengu.github', {});
export const saveGithub = (cfg) => write('wengu.github', cfg);
