// Saving and deleting decks on GitHub, keeping the local copy in step.

import { PIC_LOCAL, deckToJSON, normalizeDeck } from './format.js';
import { deleteFile, putBase64, putFile, ready } from './github.js';
import { dropLocal, localPic } from './pics.js';
import { github, inRepo, putDeck, removeDeck, validId } from './store.js';
import { slugify } from './util.js';

export const canSync = () => ready(github());

// The id becomes a path in the repo, so it must be a plain file name.
const pathOf = (id) => {
  if (!validId(id)) throw new Error(`“${id}” can't be used as a file name.`);
  return `decks/${id}.json`;
};

/**
 * Pictures kept on this device go to public/pics/<deck>/ first, one commit
 * each, then the deck file, which points at them.
 */
export async function pushDeck(deck) {
  const d = normalizeDeck(deck);
  const path = pathOf(d.id);
  const cfg = github();
  const sent = [];
  for (const c of d.topics.flatMap((t) => t.cards)) {
    if (!PIC_LOCAL.test(c.pic || '')) continue;
    const data = localPic(c.pic);
    if (!data) { delete c.pic; delete c.credit; continue; }
    const file = `pics/${d.id}/${slugify(c.en).slice(0, 40) || 'card'}-${c.pic.slice(6, 12)}.jpg`;
    await putBase64(cfg, `public/${file}`, data.slice(data.indexOf(',') + 1), `Add picture: ${c.zh.slice(0, 40)}`);
    sent.push(c.pic);
    c.pic = file;
  }
  const existed = inRepo(d.id);
  await putFile(cfg, path, deckToJSON(d), `${existed ? 'Update' : 'Add'} deck: ${d.title.slice(0, 60)}`);
  sent.forEach(dropLocal);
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
