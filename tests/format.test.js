import { describe, expect, it } from 'vitest';
import { cleanPic, normalizeDeck, parseCard, parseText, sameDeck, splitFields, topicsToText } from '../src/format.js';

describe('splitFields', () => {
  it('splits on | and tabs', () => {
    expect(splitFields('主厨 | zhǔchú | head chef')).toEqual(['主厨', 'zhǔchú', 'head chef']);
    expect(splitFields('主厨\tzhǔchú\thead chef')).toEqual(['主厨', 'zhǔchú', 'head chef']);
  });
  it('splits on commas, but not inside Chinese text', () => {
    expect(splitFields('还债，to pay off debts, 为了还债，他只好去国外打工。'))
      .toEqual(['还债', 'to pay off debts', '为了还债，他只好去国外打工。']);
    expect(splitFields('主厨,每天都很忙')).toEqual(['主厨,每天都很忙']);
  });
});

describe('parseCard', () => {
  it('reads Chinese and meaning', () => {
    expect(parseCard('火锅, hot pot').card).toEqual({ zh: '火锅', py: '', en: 'hot pot' });
  });
  it('spots pinyin and turns tone numbers into marks', () => {
    expect(parseCard('烤鸭, kao3ya1, roast duck').card).toEqual({ zh: '烤鸭', py: 'kǎoyā', en: 'roast duck' });
    expect(parseCard('主厨 | head chef | zhǔchú').card.py).toBe('zhǔchú');
  });
  it('keeps commas inside an English meaning', () => {
    expect(parseCard('外酥里嫩, crispy outside, tender inside').card.en).toBe('crispy outside, tender inside');
  });
  it('reads an example sentence with its pinyin and translation', () => {
    const { card } = parseCard('掌勺 | zhǎngsháo | to cook | 今天谁掌勺？ | Jīntiān shéi zhǎngsháo? | Who is cooking today?');
    expect(card.ex).toEqual({ zh: '今天谁掌勺？', py: 'Jīntiān shéi zhǎngsháo?', en: 'Who is cooking today?' });
  });
  it('reads a second example sentence after the first one', () => {
    const { card } = parseCard('会 | huì | can; will | 你会游泳吗？ | Nǐ huì yóuyǒng ma? | Can you swim? | 明天会下雨。 | Míngtiān huì xià yǔ. | It will rain tomorrow.');
    expect(card.ex).toEqual({ zh: '你会游泳吗？', py: 'Nǐ huì yóuyǒng ma?', en: 'Can you swim?' });
    expect(card.ex2).toEqual({ zh: '明天会下雨。', py: 'Míngtiān huì xià yǔ.', en: 'It will rain tomorrow.' });
    // Chinese that follows the first sentence straight away is still part of it.
    expect(parseCard('好, 很好，, 真的。').card.ex2).toBeUndefined();
  });
  it('reads notes', () => {
    expect(parseCard('你好 | hello | note: from chapter 2').card.note).toBe('from chapter 2');
  });
  // The Chinese in lit: and deep: must not be taken for an example sentence.
  it("reads an idiom's literal and deeper meanings, and writes them back", () => {
    const line = '对牛弹琴 | duì niú tán qín | talking to a brick wall | lit: 对 duì to · 牛 niú cow → “playing the zither to a cow” | deep: Said of someone who won\'t understand, often as 简直是对牛弹琴. | 跟他讲道理，简直是对牛弹琴。 | Reasoning with him is like talking to a wall.';
    const { card } = parseCard(line);
    expect(card.lit).toBe('对 duì to · 牛 niú cow → “playing the zither to a cow”');
    expect(card.deep).toBe("Said of someone who won't understand, often as 简直是对牛弹琴.");
    expect(card.ex.zh).toBe('跟他讲道理，简直是对牛弹琴。');
    const deck = normalizeDeck({ id: 'x', title: 'x', topics: [{ name: 'Idioms', cards: [card] }] });
    expect(deck.topics[0].cards[0]).toMatchObject({ lit: card.lit, deep: card.deep });
    expect(parseText(topicsToText(deck.topics)).topics[0].cards[0]).toEqual(deck.topics[0].cards[0]);
  });
  it('rejects a line without Chinese', () => {
    expect(parseCard('hello, world').error).toBeTruthy();
  });
});

describe('parseText and topicsToText', () => {
  const text = `# Food
> Things to eat.
火锅, hot pot
烤鸭 | kǎoyā | roast duck | 我爱吃烤鸭。 | Wǒ ài chī kǎoyā. | I love roast duck. | 北京烤鸭很有名。 | Běijīng kǎoyā hěn yǒumíng. | Peking duck is famous.

# Words
hello there`;

  it('groups cards under topics and reports bad lines', () => {
    const { topics, errors } = parseText(text);
    expect(topics.map((t) => t.name)).toEqual(['Food']);
    expect(topics[0].hint).toBe('Things to eat.');
    expect(topics[0].cards).toHaveLength(2);
    expect(errors).toEqual([{ line: 7, text: 'hello there', error: expect.any(String) }]);
  });

  it('puts cards before any topic into "Words"', () => {
    expect(parseText('你好, hello').topics[0].name).toBe('Words');
  });

  it('round-trips through text', () => {
    const { topics } = parseText(text);
    expect(parseText(topicsToText(topics)).topics).toEqual(topics);
  });
});

describe('normalizeDeck', () => {
  it('orders keys, drops empty fields and empty topics', () => {
    const d = normalizeDeck({ topics: [{ name: 'A', cards: [{ en: 'x' }] }, { cards: [{ zh: ' 你 ', en: 'you', py: '' }] }], about: '', title: 'T', id: 'x' });
    expect(d).toEqual({ id: 'x', title: 'T', topics: [{ name: 'Words', cards: [{ zh: '你', py: '', en: 'you' }] }] });
  });
  it('keeps a second example sentence, but only next to a first', () => {
    const two = { zh: '会', ex: { zh: '你会游泳吗？' }, ex2: { zh: '明天会下雨。', en: 'It will rain.' } };
    expect(normalizeDeck({ id: 'x', title: 'T', topics: [{ name: 'A', cards: [two] }] }).topics[0].cards[0].ex2).toEqual({ zh: '明天会下雨。', py: '', en: 'It will rain.' });
    const lone = { zh: '会', ex2: { zh: '明天会下雨。' } };
    expect(normalizeDeck({ id: 'x', title: 'T', topics: [{ name: 'A', cards: [lone] }] }).topics[0].cards[0].ex2).toBeUndefined();
  });
  it('compares decks by content', () => {
    expect(sameDeck({ title: 'T', id: 'a', topics: [] }, { id: 'a', title: 'T ', topics: [] })).toBe(true);
  });
});

describe('pictures', () => {
  const lamb = 'pics/loong-restaurant/roast-lamb.jpg';
  const credit = 'Suginami · CC0 · https://commons.wikimedia.org/wiki/File:X.jpg';

  it('accepts emoji, picture files and device pictures, and nothing else', () => {
    for (const ok of ['\u{1F372}', '\u{1F1E8}\u{1F1F3}', lamb, 'local:abc123def456']) expect(cleanPic(ok)).toBe(ok);
    for (const bad of ['https://evil.example/x.jpg', 'javascript:alert(1)', '../secret.jpg', 'pics/../x.jpg', 'pics/a/b.svg', 'data:image/png;base64,AAAA', 'hot pot', '\u4F60']) expect(cleanPic(bad)).toBe('');
  });

  it('reads pic: and credit: from a line, and writes them back', () => {
    const { card } = parseCard(`\u70E4\u5168\u7F8A | whole roast lamb | pic: ${lamb} | credit: ${credit}`);
    expect(card).toMatchObject({ zh: '\u70E4\u5168\u7F8A', en: 'whole roast lamb', pic: lamb, credit });
    const topics = [{ name: 'Food', cards: [card] }];
    expect(parseText(topicsToText(topics)).topics).toEqual(topics);
  });

  it('refuses a picture that is not an emoji or a picture file', () => {
    expect(parseCard('\u706B\u9505 | hot pot | pic: https://example.com/a.jpg').error).toBeTruthy();
  });

  it('keeps credit only for pictures, not for emoji or bad values', () => {
    const d = (c) => normalizeDeck({ id: 'x', title: 'T', topics: [{ cards: [{ zh: '\u4F60', ...c }] }] }).topics[0].cards[0];
    expect(d({ pic: lamb, credit })).toMatchObject({ pic: lamb, credit });
    expect(d({ pic: '\u{1F372}', credit })).not.toHaveProperty('credit');
    expect(d({ pic: 'https://x.example/a.jpg', credit })).not.toHaveProperty('pic');
  });
});
