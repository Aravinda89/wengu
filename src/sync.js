// Saving and deleting decks on GitHub, keeping the local copy in step.

import { deckToJSON } from './format.js';
import { deleteFile, putFile, ready } from './github.js';
import { github, inRepo, putDeck, removeDeck } from './store.js';

export const canSync = () => ready(github());

export async function pushDeck(deck) {
  const existed = inRepo(deck.id);
  await putFile(github(), `decks/${deck.id}.json`, deckToJSON(deck), `${existed ? 'Update' : 'Add'} deck: ${deck.title}`);
  return putDeck(deck, { pushed: true });
}

export async function deleteDeck(deck) {
  if (inRepo(deck.id)) {
    await deleteFile(github(), `decks/${deck.id}.json`, `Remove deck: ${deck.title}`);
    removeDeck(deck.id, { pushed: true });
  } else {
    removeDeck(deck.id);
  }
}
