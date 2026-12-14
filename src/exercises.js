// Exercises made from a deck's own cards, with no extra writing:
//   blank   the example sentence with the word left out; pick the word
//   listen  hear the example sentence; pick the word you heard
//   tones   pick the right pinyin from ones with the tones changed
//   order   put the example sentence's words back in order
// Each maker returns null when a card can't make that exercise.

export const TYPES = ['blank', 'listen', 'tones', 'order'];
export const NAMES = { blank: 'Fill in the blank', listen: 'Listening', tones: 'Tones', order: 'Build the sentence' };

const len = (s) => [...s].length;

export function shuffle(a, rng = Math.random) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Does the example sentence hold the word itself, so it can be blanked out? */
const inSentence = (c) => !!(c.ex?.zh && c.zh && c.ex.zh.includes(c.zh) && c.ex.zh !== c.zh);

/**
 * Three other words of the deck to choose from: same topic first, then of a
 * similar length, never a word that would also fit because it is in the sentence.
 */
export function distractors(card, cards, n = 3, rng = Math.random) {
  const sentence = card.ex?.zh || '';
  const pool = cards.filter((c) => c.zh !== card.zh && len(c.zh) <= 8 && !sentence.includes(c.zh));
  const score = (c) => (c.topic === card.topic ? 0 : 2) + Math.min(2, Math.abs(len(c.zh) - len(card.zh)));
  const ranked = shuffle(pool, rng).sort((a, b) => score(a) - score(b));
  const out = [];
  for (const c of ranked) if (!out.includes(c.zh)) { out.push(c.zh); if (out.length === n) break; }
  return out;
}

function choiceExercise(type, card, cards, rng) {
  if (!inSentence(card)) return null;
  const others = distractors(card, cards, 3, rng);
  if (others.length < 2) return null;
  const at = card.ex.zh.indexOf(card.zh);
  return {
    type,
    answer: card.zh,
    choices: shuffle([card.zh, ...others], rng),
    before: card.ex.zh.slice(0, at),
    after: card.ex.zh.slice(at + card.zh.length),
  };
}

// ——— Tones ———
const MARKED = { ā: 'a1', á: 'a2', ǎ: 'a3', à: 'a4', ē: 'e1', é: 'e2', ě: 'e3', è: 'e4', ī: 'i1', í: 'i2', ǐ: 'i3', ì: 'i4', ō: 'o1', ó: 'o2', ǒ: 'o3', ò: 'o4', ū: 'u1', ú: 'u2', ǔ: 'u3', ù: 'u4', ǖ: 'ü1', ǘ: 'ü2', ǚ: 'ü3', ǜ: 'ü4' };
const MARK = {};
for (const [ch, vt] of Object.entries(MARKED)) MARK[vt] = ch;

/** The same pinyin with other tones: one or two syllables changed at a time. */
export function toneVariants(py, n = 3, rng = Math.random) {
  const chars = [...py.normalize('NFC')];
  const spots = chars.map((ch, k) => (MARKED[ch.toLowerCase()] ? k : -1)).filter((k) => k >= 0);
  if (!spots.length) return [];
  const retone = (arr, k, t) => {
    const ch = arr[k];
    const [v] = MARKED[ch.toLowerCase()];
    const m = MARK[v + t];
    arr[k] = ch === ch.toLowerCase() ? m : m.toUpperCase();
  };
  const out = new Set();
  for (let tries = 0; tries < 60 && out.size < n; tries++) {
    const arr = [...chars];
    const change = shuffle(spots, rng).slice(0, spots.length > 1 && rng() < 0.4 ? 2 : 1);
    for (const k of change) {
      const now = +MARKED[arr[k].toLowerCase()][1];
      const t = shuffle([1, 2, 3, 4].filter((x) => x !== now), rng)[0];
      retone(arr, k, t);
    }
    const s = arr.join('');
    if (s !== py) out.add(s);
  }
  return [...out];
}

function tonesExercise(card, rng) {
  if (!card.py || len(card.zh) > 4) return null;
  const others = toneVariants(card.py, 3, rng);
  if (others.length < 3) return null;
  return { type: 'tones', answer: card.py, choices: shuffle([card.py, ...others], rng) };
}

// ——— Build the sentence ———
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
const PUNCT = /^[\p{P}\s]+$/u;
const END = /[。！？!?…]+$/u;

/** Split text into words, with punctuation kept on the word before it. */
const PARTICLE = /^[的了着过吗呢吧啊]$/u;
function words(text) {
  if (!text) return [];
  const parts = segmenter ? [...segmenter.segment(text)].map((s) => s.segment) : [...text];
  const out = [];
  for (const p of parts) {
    if (!p.trim()) continue;
    // Punctuation and little particles (的, 了, 吗…) belong to the word before them.
    if ((PUNCT.test(p) || PARTICLE.test(p)) && out.length) out[out.length - 1] += p;
    else out.push(p);
  }
  return out;
}

/** The sentence as 3 to 8 tiles, the card's word always one tile; null if it can't be done. */
export function tilesOf(card) {
  if (!inSentence(card)) return null;
  const s = card.ex.zh.trim();
  const end = s.match(END)?.[0] || '';
  const body = s.slice(0, s.length - end.length);
  const at = body.indexOf(card.zh);
  if (at < 0) return null;
  const before = words(body.slice(0, at));
  const after = words(body.slice(at + card.zh.length));
  // Punctuation or a particle right after the word stays with it.
  let word = card.zh;
  if (after.length && (PUNCT.test([...after[0]][0]) || PARTICLE.test(after[0]))) {
    const lead = PARTICLE.test(after[0]) ? after[0] : after[0].match(/^[\p{P}\s]+/u)[0];
    word += lead;
    after[0] = after[0].slice(lead.length);
    if (!after[0]) after.shift();
  }
  const tiles = [...before, word, ...after];
  // Too many tiles: join the shortest neighbours, never into the word's tile.
  while (tiles.length > 8) {
    let best = -1;
    let size = Infinity;
    for (let k = 0; k < tiles.length - 1; k++) {
      if (tiles[k] === word || tiles[k + 1] === word) continue;
      const n = len(tiles[k]) + len(tiles[k + 1]);
      if (n < size) { size = n; best = k; }
    }
    if (best < 0) break;
    tiles.splice(best, 2, tiles[best] + tiles[best + 1]);
  }
  if (tiles.length < 3) return null;
  return { tiles, end };
}

function orderExercise(card, rng) {
  const t = tilesOf(card);
  if (!t) return null;
  let mixed = shuffle(t.tiles, rng);
  for (let k = 0; k < 5 && mixed.join('') === t.tiles.join(''); k++) mixed = shuffle(t.tiles, rng);
  if (mixed.join('') === t.tiles.join('')) mixed = [...t.tiles.slice(1), t.tiles[0]];
  return { type: 'order', answer: t.tiles.join(''), tiles: mixed, end: t.end };
}

/** One exercise of a type for a card, or null. */
export function makeExercise(type, card, cards, rng = Math.random) {
  if (type === 'blank' || type === 'listen') return choiceExercise(type, card, cards, rng);
  if (type === 'tones') return tonesExercise(card, rng);
  if (type === 'order') return orderExercise(card, rng);
  return null;
}

/** The exercise types a card can make. */
export function typesFor(card, cards, allowed = TYPES) {
  let s = 11;
  const steady = () => (s = (s * 16807) % 2147483647) / 2147483647; // the same answer every time it's asked
  return allowed.filter((t) => makeExercise(t, card, cards, steady));
}
