import { describe, expect, it } from 'vitest';
import { distractors, makeExercise, tilesOf, toneVariants, typesFor } from '../src/exercises.js';
import { cardsOf } from '../src/store.js';
import deck from '../decks/loong-restaurant.json';
import grammar from '../decks/everyday-grammar.json';

const cards = deck.topics.flatMap((t, ti) => t.cards.map((c) => ({ ...c, topic: ti })));
const card = (zh) => cards.find((c) => c.zh === zh);
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('fill in the blank and listening', () => {
  it('blanks the word out of its own example sentence', () => {
    const e = makeExercise('blank', card('主厨'), cards, rng);
    expect(e.before + '＿' + e.after).toBe('徐福是龙餐馆的＿，每天都很忙。');
    expect(e.answer).toBe('主厨');
    expect(e.choices).toHaveLength(4);
    expect(e.choices).toContain('主厨');
    expect(new Set(e.choices).size).toBe(4);
  });

  it('picks wrong answers from the same topic first, never one that is in the sentence', () => {
    const c = card('主厨');
    const others = distractors(c, cards, 3, rng);
    expect(others.every((zh) => card(zh).topic === c.topic)).toBe(true);
    expect(others.some((zh) => c.ex.zh.includes(zh))).toBe(false);
    // 主厨 is inside 蒸蒸日上's sentence (新主厨), so it is never offered there.
    expect(distractors(card('蒸蒸日上'), cards, 3, rng)).not.toContain('主厨');
  });

  it('skips cards without an example sentence', () => {
    expect(makeExercise('blank', card('能够好好吃一顿饭，就是最大的幸福。'), cards, rng)).toBe(null);
    expect(makeExercise('listen', { zh: '火锅', en: 'hot pot' }, cards, rng)).toBe(null);
  });
});

describe('tones', () => {
  it('makes three different wrong versions with the tones changed', () => {
    for (const py of ['zhǔchú', 'kōngxí', 'shēngyi huǒbào', 'dàtáng jīnglǐ', 'Lǜ']) {
      const v = toneVariants(py, 3, rng);
      expect(v).toHaveLength(3);
      expect(v).not.toContain(py);
      // Same letters, only the tone marks differ.
      const bare = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
      for (const s of v) expect(bare(s)).toBe(bare(py));
    }
  });

  it('needs a short word with tone marks', () => {
    expect(makeExercise('tones', card('空袭'), cards, rng).choices).toContain('kōngxí');
    expect(makeExercise('tones', card('能够好好吃一顿饭，就是最大的幸福。'), cards, rng)).toBe(null);
    expect(makeExercise('tones', { zh: '吗', py: 'ma' }, cards, rng)).toBe(null);
  });
});

describe('build the sentence', () => {
  it('splits the sentence into 3 to 8 tiles that join back into it, the word whole', () => {
    for (const c of cards.filter((x) => x.ex)) {
      const t = tilesOf(c);
      expect(t, c.zh).not.toBe(null);
      expect(t.tiles.join('') + t.end).toBe(c.ex.zh.trim());
      expect(t.tiles.length).toBeGreaterThanOrEqual(3);
      expect(t.tiles.length).toBeLessThanOrEqual(8);
      expect(t.tiles.some((x) => x.startsWith(c.zh)), c.zh).toBe(true);
    }
  });

  it('never hands out the tiles already in order', () => {
    for (let k = 0; k < 20; k++) {
      const e = makeExercise('order', card('收留'), cards, rng);
      expect(e.tiles.join('')).not.toBe(e.answer);
      expect([...e.tiles].sort()).toEqual(tilesOf(card('收留')).tiles.sort());
    }
  });
});

describe('grammar patterns in two parts', () => {
  const g = [
    { zh: '因为…所以…', topic: 0, ex: { zh: '因为堵车，所以我迟到了。' } },
    { zh: '虽然…但是…', topic: 0, ex: { zh: '虽然很累，但是很开心。' } },
    { zh: '如果…就…', topic: 0, ex: { zh: '如果一下雨，我们就不去了。' } },
    { zh: '一…就…', topic: 0, ex: { zh: '他一喝酒就脸红。' } },
    { zh: '不但…而且…', topic: 0, ex: { zh: '这家店不但便宜，而且很好吃。' } },
    { zh: '了', topic: 0, ex: { zh: '我买了两张票。' } },
    { zh: '过', topic: 0, ex: { zh: '你去过北京吗？' } },
    { zh: '着', topic: 0, ex: { zh: '他穿着一件白衬衫。' } },
    { zh: '才', topic: 0, ex: { zh: '他十点才起床。' } },
  ];

  it('blanks every part of the pattern', () => {
    const e = makeExercise('blank', g[0], g, rng);
    expect(e.parts).toEqual(['因为', '所以']);
    expect(e.segs).toEqual(['', '堵车，', '我迟到了。']);
    expect(e.choices).toContain('因为…所以…');
  });

  it('offers patterns only against patterns, single words only against single words', () => {
    for (let k = 0; k < 10; k++) {
      expect(distractors(g[0], g, 3, rng).every((zh) => zh.includes('…'))).toBe(true);
      expect(distractors(g[5], g, 3, rng).some((zh) => zh.includes('…'))).toBe(false);
    }
  });

  it('never offers a pattern whose parts are all in the sentence', () => {
    // 如果一下雨，我们就… has 一 and then 就, so 一…就… would fit too.
    for (let k = 0; k < 10; k++) expect(distractors(g[2], g, 3, rng)).not.toContain('一…就…');
  });

  it('keeps each part whole when building the sentence', () => {
    const t = tilesOf(g[0]);
    expect(t.tiles.join('') + t.end).toBe(g[0].ex.zh);
    expect(t.tiles.some((x) => x.startsWith('因为'))).toBe(true);
    expect(t.tiles.some((x) => x.startsWith('所以'))).toBe(true);
  });

  it('skips a pattern whose parts are missing or out of order', () => {
    expect(makeExercise('blank', { zh: '因为…所以…', ex: { zh: '所以我迟到了，因为堵车。' } }, g, rng)).toBe(null);
    expect(tilesOf({ zh: '因为…所以…', ex: { zh: '因为堵车，我迟到了。' } })).toBe(null);
  });

  it('uses either example sentence, and says which', () => {
    const two = { zh: '了', topic: 0, ex: { zh: '我买了两张票。', en: 'I bought two tickets.' }, ex2: { zh: '天黑了，我们回家吧。', en: "It's got dark." } };
    const pool = [two, ...g.slice(6)];
    const seen = new Set();
    for (let k = 0; k < 30; k++) {
      const e = makeExercise('blank', two, pool, rng);
      seen.add(e.sent);
      expect(e.segs.join('了')).toBe(e.sent === 'ex2' ? two.ex2.zh : two.ex.zh);
    }
    expect([...seen].sort()).toEqual(['ex', 'ex2']);
    // When only the second sentence holds the word, that one is used.
    const second = { ...two, ex: { zh: '我买两张票。' } };
    for (let k = 0; k < 10; k++) expect(makeExercise('order', second, pool, rng).sent).toBe('ex2');
  });

  it('works for every card of the grammar deck, with each of its sentences', () => {
    const cs = grammar.topics.flatMap((t, ti) => t.cards.map((c) => ({ ...c, topic: ti })));
    for (const c of cs) {
      expect(c.ex2, c.zh).toBeTruthy();
      for (const one of [c, { ...c, ex: c.ex2, ex2: undefined }]) {
        const types = typesFor(one, cs);
        expect(types, one.ex.zh).toContain('blank');
        expect(types, one.ex.zh).toContain('listen');
      }
    }
  });
});

describe('the deck', () => {
  it('can make every exercise type for each card with an example', () => {
    const counts = { blank: 0, listen: 0, tones: 0, order: 0 };
    for (const c of cards) for (const t of typesFor(c, cards)) counts[t]++;
    expect(counts).toEqual({ blank: 24, listen: 24, tones: 24, order: 24 });
    expect(cardsOf(deck).length).toBe(26);
  });
});
