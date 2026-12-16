import { describe, expect, it } from 'vitest';
import { planReview } from '../src/plan.js';
import { DAY, GOOD, schedule } from '../src/srs.js';
import { cardsOf } from '../src/store.js';
import grammar from '../decks/everyday-grammar.json';
import loong from '../decks/loong-restaurant.json';

const NOW = new Date(2026, 11, 16, 12).getTime();
const card = (did, zh) => ({ did, zh });

// States by deck, then by Chinese, as the mixed page keeps them.
function setup(cards, states = {}) {
  const stateOf = (c) => states[c.did]?.[c.zh];
  return { idx: cards.map((_, i) => i), stateOf };
}

describe('planReview', () => {
  it('brings in new cards one deck at a time, each in its own order', () => {
    const cards = [card('a', '一'), card('a', '二'), card('a', '三'), card('b', '甲'), card('b', '乙')];
    const { idx, stateOf } = setup(cards);
    const { fresh, due, unseen } = planReview(idx, cards, stateOf, () => 10, NOW);
    expect(fresh.map((i) => cards[i].zh)).toEqual(['一', '甲', '二', '乙', '三']);
    expect(due).toEqual([]);
    expect(unseen).toHaveLength(5);
  });

  it("keeps each deck's own limit of new cards a day", () => {
    const cards = [card('a', '一'), card('a', '二'), card('a', '三'), card('b', '甲'), card('b', '乙')];
    const { idx, stateOf } = setup(cards);
    const left = { a: 1, b: 0 };
    expect(planReview(idx, cards, stateOf, (did) => left[did], NOW).fresh.map((i) => cards[i].zh)).toEqual(['一']);
    // A deck over its limit (a negative allowance) brings in none.
    expect(planReview(idx, cards, stateOf, () => -3, NOW).fresh).toEqual([]);
  });

  it('keeps the same word in two decks apart', () => {
    const cards = [card('a', '会'), card('b', '会')];
    const seen = schedule(null, GOOD, NOW - 2 * DAY); // due again the next day, so due now
    const { idx, stateOf } = setup(cards, { a: { 会: seen } });
    const plan = planReview(idx, cards, stateOf, () => 10, NOW);
    expect(plan.due).toEqual([0]);
    expect(plan.fresh).toEqual([1]);
  });

  it('only plans the cards it is given', () => {
    const cards = [card('a', '一'), card('b', '甲'), card('b', '乙')];
    const { stateOf } = setup(cards);
    expect(planReview([1, 2], cards, stateOf, () => 10, NOW).fresh).toEqual([1, 2]);
  });

  it('on one deck, works as before: new cards in deck order up to the limit', () => {
    const cards = cardsOf(grammar).map((c) => ({ ...c, did: 'everyday-grammar' }));
    const { idx, stateOf } = setup(cards);
    expect(planReview(idx, cards, stateOf, () => 10, NOW).fresh).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('mixes two real decks', () => {
    const cards = [grammar, loong].flatMap((d) => cardsOf(d).map((c) => ({ ...c, did: d.id })));
    const { idx, stateOf } = setup(cards);
    const fresh = planReview(idx, cards, stateOf, () => 3, NOW).fresh.map((i) => cards[i].did);
    expect(fresh).toEqual(['everyday-grammar', 'loong-restaurant', 'everyday-grammar', 'loong-restaurant', 'everyday-grammar', 'loong-restaurant']);
  });
});
