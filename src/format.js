// The deck file format, and the plain-text format used to type or paste cards.
//
// Text format, one card per line:
//   # Topic name          starts a topic
//   > hint                a short note under the topic
//   主厨 | zhǔchú | head chef | 徐福是主厨。 | Xú Fú shì zhǔchú. | Xu Fu is the head chef. | note: from the trailer
//
// Fields may be split with | or a tab, or simply with commas. Each field is
// recognised by what it contains (Chinese, pinyin or English), so pinyin and
// the example sentence are optional and their order is forgiving.

import { isPinyin, toneMarks } from './pinyin.js';

const HAN = /\p{Script=Han}/u;
const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** A deck in its canonical shape, with keys in a fixed order and empty fields left out. */
export function normalizeDeck(d = {}) {
  const deck = { id: str(d.id), title: str(d.title) };
  for (const k of ['pinyin', 'english', 'source', 'about', 'added']) if (str(d[k])) deck[k] = str(d[k]);
  deck.topics = (Array.isArray(d.topics) ? d.topics : []).map((t) => {
    const topic = { name: str(t.name) || 'Words' };
    if (str(t.hint)) topic.hint = str(t.hint);
    topic.cards = (Array.isArray(t.cards) ? t.cards : []).filter((c) => str(c.zh)).map(normalizeCard);
    return topic;
  }).filter((t) => t.cards.length);
  return deck;
}

function normalizeCard(c) {
  const card = { zh: str(c.zh), py: str(c.py), en: str(c.en) };
  if (c.ex && str(c.ex.zh)) card.ex = { zh: str(c.ex.zh), py: str(c.ex.py), en: str(c.ex.en) };
  if (str(c.note)) card.note = str(c.note);
  return card;
}

/** Same content, ignoring key order and whitespace. */
export const sameDeck = (a, b) => JSON.stringify(normalizeDeck(a)) === JSON.stringify(normalizeDeck(b));

/** The deck as it is written to decks/<id>.json. */
export const deckToJSON = (d) => JSON.stringify(normalizeDeck(d), null, 2) + '\n';

/** Split a line on | or tab; otherwise on commas, except a comma inside Chinese text (主厨，每天). */
export function splitFields(line) {
  if (/[|\t]/.test(line)) return line.split(/[|\t]/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  let cur = '';
  const chars = [...line];
  const near = (i, step) => { for (let k = i + step; k >= 0 && k < chars.length; k += step) if (chars[k] !== ' ') return chars[k]; return ''; };
  chars.forEach((ch, i) => {
    if ((ch === ',' || ch === '，') && !(HAN.test(near(i, -1)) && HAN.test(near(i, 1)))) { out.push(cur); cur = ''; }
    else cur += ch;
  });
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** One line of text → one card, or null with a reason. */
export function parseCard(line) {
  const card = { zh: '', py: '', en: '' };
  const ex = { zh: '', py: '', en: '' };
  let target = card;
  for (const f of splitFields(line)) {
    if (/^note:/i.test(f)) { card.note = f.replace(/^note:\s*/i, ''); continue; }
    if (HAN.test(f)) {
      if (!card.zh) card.zh = f;
      else if (!ex.zh) { ex.zh = f; target = ex; }
      else ex.zh += f;
      continue;
    }
    const key = isPinyin(f) ? 'py' : 'en';
    const val = key === 'py' ? toneMarks(f) : f;
    target[key] = target[key] ? `${target[key]}, ${val}` : val;
  }
  if (!card.zh) return { error: 'No Chinese found on this line' };
  if (ex.zh) card.ex = ex;
  return { card };
}

/** Text → topics with cards, plus any lines that could not be read. */
export function parseText(text = '') {
  const topics = [];
  const errors = [];
  let topic = null;
  const current = () => topic ?? (topics.push((topic = { name: 'Words', cards: [] })), topic);
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (line.startsWith('#')) { topics.push((topic = { name: line.replace(/^#+\s*/, '') || 'Words', cards: [] })); return; }
    if (line.startsWith('>')) { const t = current(); t.hint = [t.hint, line.replace(/^>\s*/, '')].filter(Boolean).join(' '); return; }
    const { card, error } = parseCard(line);
    if (error) errors.push({ line: i + 1, text: line, error });
    else current().cards.push(card);
  });
  return { topics: topics.filter((t) => t.cards.length), errors };
}

/** Topics → text, in the | format, for editing. */
export function topicsToText(topics = []) {
  return topics.map((t) => {
    const lines = [`# ${t.name}`];
    if (t.hint) lines.push(`> ${t.hint}`);
    for (const c of t.cards) {
      const f = [c.zh, c.py, c.en];
      if (c.ex) f.push(c.ex.zh, c.ex.py, c.ex.en);
      if (c.note) f.push(`note: ${c.note}`);
      lines.push(f.filter(Boolean).join(' | '));
    }
    return lines.join('\n');
  }).join('\n\n');
}
