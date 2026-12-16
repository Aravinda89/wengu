// What a review session holds: the cards that are due, and the new cards allowed today.
// On the mixed page the cards come from several decks. Each deck keeps its own limit of
// new cards a day, and their new cards take turns, so one deck doesn't fill the session.

import { isDue } from './srs.js';

/**
 * @param {number[]} idx  indexes into `cards` of the cards to consider, in deck order
 * @param {object[]} cards  every card on the page; each has `did` (its deck's id) and `zh`
 * @param {(card) => object|undefined} stateOf  a card's review state, none if never graded
 * @param {(did: string) => number} allowOf  how many new cards that deck may still bring in today
 * @returns {{ due: number[], fresh: number[], unseen: number[] }}
 */
export function planReview(idx, cards, stateOf, allowOf, now = Date.now()) {
  const due = idx.filter((i) => isDue(stateOf(cards[i]), now));
  const unseen = idx.filter((i) => !stateOf(cards[i]));
  // Each deck's first few unseen cards, in deck order.
  const byDeck = new Map();
  for (const i of unseen) {
    const did = cards[i].did;
    if (!byDeck.has(did)) byDeck.set(did, []);
    byDeck.get(did).push(i);
  }
  const lists = [...byDeck].map(([did, list]) => list.slice(0, Math.max(0, allowOf(did))));
  // Then one from each deck in turn.
  const fresh = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let k = 0; k < longest; k++) for (const l of lists) if (k < l.length) fresh.push(l[k]);
  return { due, fresh, unseen };
}
