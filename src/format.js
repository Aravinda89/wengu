// The deck file format, and the plain-text format used to type or paste cards.
//
// Text format, one card per line:
//   # Topic name          starts a topic
//   > hint                a short note under the topic
//   主厨 | zhǔchú | head chef | 徐福是主厨。 | Xú Fú shì zhǔchú. | Xu Fu is the head chef. | note: from chapter 2
//   火锅 | hot pot | pic: 🍲
//
// pic: is an emoji, or a picture file (pics/<deck>/<name>.jpg) with its
// credit: author · licence · link, as the free licences ask.
//
// An idiom can also have lit: its literal meaning, character by character, and
// deep: its deeper meaning (the image or story behind it, and how it is used).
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
  for (const k of ['lit', 'deep']) if (str(c[k])) card[k] = str(c[k]);
  if (c.ex && str(c.ex.zh)) card.ex = { zh: str(c.ex.zh), py: str(c.ex.py), en: str(c.ex.en) };
  // A second example sentence, only alongside a first.
  if (card.ex && c.ex2 && str(c.ex2.zh)) card.ex2 = { zh: str(c.ex2.zh), py: str(c.ex2.py), en: str(c.ex2.en) };
  if (str(c.note)) card.note = str(c.note);
  const pic = cleanPic(c.pic);
  if (pic) {
    card.pic = pic;
    if (str(c.credit) && !isEmoji(pic)) card.credit = str(c.credit).slice(0, 300);
  }
  return card;
}

/** A picture file in the repo (public/pics/…), one kept on this device only (local:…), or an emoji. */
export const PIC_FILE = /^pics\/[a-z0-9-]+\/[a-z0-9._-]+\.(jpe?g|png|webp)$/;
export const PIC_LOCAL = /^local:[a-z0-9]{6,24}$/;
export const isEmoji = (v) => typeof v === 'string' && v.length > 0 && [...v].length <= 16 && !/[\x00-\x7f]/.test(v) && !HAN.test(v);
export function cleanPic(v) {
  const p = str(v);
  return PIC_FILE.test(p) || PIC_LOCAL.test(p) || isEmoji(p) ? p : '';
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
  const ex2 = { zh: '', py: '', en: '' };
  let target = card;
  for (const f of splitFields(line)) {
    if (/^note:/i.test(f)) { card.note = f.replace(/^note:\s*/i, ''); continue; }
    const label = /^(lit|deep):\s*/i.exec(f);
    if (label) { card[label[1].toLowerCase()] = f.slice(label[0].length); continue; }
    if (/^pic:/i.test(f)) {
      const p = f.replace(/^pic:\s*/i, '');
      if (!cleanPic(p)) return { error: 'A picture here must be an emoji, like pic: 🍲' };
      card.pic = p;
      continue;
    }
    if (/^credit:/i.test(f)) { card.credit = f.replace(/^credit:\s*/i, ''); continue; }
    if (HAN.test(f)) {
      if (!card.zh) card.zh = f;
      else if (!ex.zh) { ex.zh = f; target = ex; }
      // More Chinese after the first sentence's pinyin or translation starts a second sentence.
      else if (!ex.py && !ex.en) ex.zh += f;
      else if (!ex2.zh) { ex2.zh = f; target = ex2; }
      else ex2.zh += f;
      continue;
    }
    const key = isPinyin(f) ? 'py' : 'en';
    const val = key === 'py' ? toneMarks(f) : f;
    target[key] = target[key] ? `${target[key]}, ${val}` : val;
  }
  if (!card.zh) return { error: 'No Chinese found on this line' };
  if (ex.zh) card.ex = ex;
  if (ex.zh && ex2.zh) card.ex2 = ex2;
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
      if (c.lit) f.push(`lit: ${c.lit}`);
      if (c.deep) f.push(`deep: ${c.deep}`);
      if (c.ex) f.push(c.ex.zh, c.ex.py, c.ex.en);
      if (c.ex && c.ex2) f.push(c.ex2.zh, c.ex2.py, c.ex2.en);
      if (c.note) f.push(`note: ${c.note}`);
      if (c.pic) f.push(`pic: ${c.pic}`);
      if (c.pic && c.credit) f.push(`credit: ${c.credit}`);
      lines.push(f.filter(Boolean).join(' | '));
    }
    return lines.join('\n');
  }).join('\n\n');
}
