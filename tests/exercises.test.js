import { describe, expect, it } from 'vitest';
import { distractors, makeExercise, tilesOf, toneVariants, typesFor } from '../src/exercises.js';
import { cardsOf } from '../src/store.js';
import deck from '../decks/loong-restaurant.json';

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

describe('the deck', () => {
  it('can make every exercise type for each card with an example', () => {
    const counts = { blank: 0, listen: 0, tones: 0, order: 0 };
    for (const c of cards) for (const t of typesFor(c, cards)) counts[t]++;
    expect(counts).toEqual({ blank: 24, listen: 24, tones: 24, order: 24 });
    expect(cardsOf(deck).length).toBe(26);
  });
});
