// Pinyin helpers: tone numbers → tone marks, spotting pinyin in pasted text,
// and filling pinyin in from characters (pinyin-pro, loaded only when needed).

const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };

/** Which letter of a syllable carries the tone: a or e first, then the o of "ou", else the last vowel. */
function markIndex(syl) {
  const l = syl.toLowerCase();
  let i = l.indexOf('a');
  if (i < 0) i = l.indexOf('e');
  if (i < 0 && l.includes('ou')) i = l.indexOf('o');
  if (i < 0) for (let k = l.length - 1; k >= 0; k--) if ('iouü'.includes(l[k])) { i = k; break; }
  return i;
}

/** "zhu3chu2" → "zhǔchú", "lv4" → "lǜ", "ma5" → "ma". Text that already has marks is left alone. */
export function toneMarks(s = '') {
  return s.replace(/([a-zA-ZüÜ:]+)([0-5])(?![0-9])/g, (m, syl, t) => {
    syl = syl.replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
    const tone = +t;
    if (tone === 0 || tone === 5) return syl;
    const i = markIndex(syl);
    if (i < 0) return m;
    const ch = syl[i];
    const marked = MARKS[ch.toLowerCase()][tone - 1];
    return syl.slice(0, i) + (ch === ch.toLowerCase() ? marked : marked.toUpperCase()) + syl.slice(i + 1);
  });
}

const TONE_MARK = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/iu;
const PINYIN_CHARS = /^[a-zA-ZüÜÀ-ǜ'’\s\d,.!?;:\-—…"“”()]+$/u;

/** Does this field look like pinyin (tone marks, or syllables with tone numbers) rather than English? */
export function isPinyin(s = '') {
  s = s.trim();
  if (!s || !PINYIN_CHARS.test(s)) return false;
  if (/(^|[^a-zA-ZüÜ:])\d/.test(s)) return false; // a lone number such as "2 hours" is English
  return TONE_MARK.test(s) || /[a-zA-ZüÜ:][1-5](?![0-9])/.test(s);
}

const PUNCT = { '，': ',', '。': '.', '！': '!', '？': '?', '、': ',', '；': ';', '：': ':', '“': '"', '”': '"', '「': '"', '」': '"', '（': '(', '）': ')', '…': '…' };
const ERHUA = '哪这那点会玩块边事味空劲片';
const isPunct = (s) => /^[\p{P}\s]+$/u.test(s);

let lib;
const load = () => (lib ??= import('pinyin-pro'));

/**
 * Pinyin with tone marks for Chinese text. Short words come back joined ("zhǔchú",
 * four-character words as two pairs: "dàtáng jīnglǐ"); sentences come back one
 * syllable at a time with Western punctuation and a capital letter.
 */
export async function autoPinyin(zh = '') {
  const { pinyin } = await load();
  const syl = pinyin(zh, { type: 'array', nonZh: 'consecutive' }).filter((s) => s.trim());
  // Erhua: 哪儿 is "nǎr", not "nǎ ér". Only after the common words that take it.
  const chars = [...zh].filter((c) => c.trim());
  for (let i = chars.length - 1; i > 0; i--) {
    if (chars[i] === '儿' && ERHUA.includes(chars[i - 1]) && syl[i] === 'ér' && chars.length === syl.length) {
      syl.splice(i - 1, 2, syl[i - 1] + 'r');
      chars.splice(i, 1);
    }
  }
  const hanCount = (zh.match(/\p{Script=Han}/gu) || []).length;
  const sentence = syl.some(isPunct) || hanCount > 4;
  if (!sentence) {
    if (syl.length === 4) return syl[0] + syl[1] + ' ' + syl[2] + syl[3];
    return syl.join('');
  }
  let out = '';
  for (const s of syl) {
    if (isPunct(s)) out += [...s].map((c) => PUNCT[c] ?? c).join('');
    else out += (out && !/[\s"(]$/.test(out) ? ' ' : '') + s;
  }
  out = out.replace(/([,.!?;:])(?=[^\s"')])/g, '$1 ').trim();
  // A capital at the start and after the end of each sentence.
  return out.replace(/(^|[.!?…]\s+"?)(\p{L})/gu, (m, before, ch) => before + ch.toUpperCase());
}
