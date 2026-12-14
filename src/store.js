// Where everything lives.
//  - Decks in the repo (decks/*.json) are bundled into the site when it is built.
//  - Decks made or edited in the app are kept in this browser until they reach the
//    repo and the site has rebuilt; then the local copy is dropped.
//  - Progress, preferences and the GitHub token stay in this browser only.

import { normalizeDeck, sameDeck } from './format.js';

const files = import.meta.glob('/decks/*.json', { eager: true, import: 'default' });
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
const local = read('wengu.local', {});
for (const [id, entry] of Object.entries(local)) {
  const built = BUILTIN[id];
  if (entry.deleted ? !built : built && entry.deck && sameDeck(built, entry.deck)) delete local[id];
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
  const entry = local[id];
  if (entry?.deleted) return null;
  return entry?.deck ?? BUILTIN[id] ?? null;
}

export const inRepo = (id) => id in BUILTIN;

/** 'repo' (in the built site), 'device' (only in this browser) or 'pending' (sent to GitHub, waiting for the rebuild). */
export function deckStatus(id) {
  const entry = local[id];
  if (!entry) return 'repo';
  return entry.pushed ? 'pending' : 'device';
}

export function putDeck(deck, { pushed = false } = {}) {
  const d = normalizeDeck(deck);
  if (BUILTIN[d.id] && sameDeck(BUILTIN[d.id], d)) delete local[d.id];
  else local[d.id] = { deck: d, pushed };
  saveLocal();
  return d;
}

export function removeDeck(id, { pushed = false } = {}) {
  if (BUILTIN[id]) local[id] = { deleted: true, pushed };
  else delete local[id];
  saveLocal();
  const p = progress();
  delete p[id];
  write('wengu.progress', p);
}

/** Cards of a deck as one flat list, each with its topic index. */
export const cardsOf = (deck) => deck.topics.flatMap((t, ti) => t.cards.map((c) => ({ ...c, topic: ti })));

// Learned words, by deck id → list of the Chinese of each learned card.
const progress = () => read('wengu.progress', {});
export const learned = (id) => progress()[id] ?? [];
export function setLearned(id, zh, on) {
  const p = progress();
  const list = new Set(p[id] ?? []);
  if (on) list.add(zh); else list.delete(zh);
  p[id] = [...list];
  write('wengu.progress', p);
}

const PREF_DEFAULTS = { slow: false, py: true, en: true, front: 'zh', skip: false, auto: true };
export const prefs = { ...PREF_DEFAULTS, ...read('wengu.prefs', {}) };
export const savePrefs = () => write('wengu.prefs', prefs);

export const github = () => read('wengu.github', {});
export const saveGithub = (cfg) => write('wengu.github', cfg);
