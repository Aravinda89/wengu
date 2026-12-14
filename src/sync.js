// Saving and deleting decks on GitHub, keeping the local copy in step.

import { deckToJSON, normalizeDeck } from './format.js';
import { deleteFile, putFile, ready } from './github.js';
import { github, inRepo, putDeck, removeDeck, validId } from './store.js';

export const canSync = () => ready(github());

// The id becomes a path in the repo, so it must be a plain file name.
const pathOf = (id) => {
  if (!validId(id)) throw new Error(`“${id}” can't be used as a file name.`);
  return `decks/${id}.json`;
};

export async function pushDeck(deck) {
  const d = normalizeDeck(deck);
  const path = pathOf(d.id);
  const existed = inRepo(d.id);
  await putFile(github(), path, deckToJSON(d), `${existed ? 'Update' : 'Add'} deck: ${d.title.slice(0, 60)}`);
  return putDeck(d, { pushed: true });
}

export async function deleteDeck(deck) {
  if (inRepo(deck.id)) {
    await deleteFile(github(), pathOf(deck.id), `Remove deck: ${deck.title.slice(0, 60)}`);
    removeDeck(deck.id, { pushed: true });
  } else {
    removeDeck(deck.id);
  }
}
