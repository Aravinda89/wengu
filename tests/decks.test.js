// Every deck file in decks/ must be valid, so a bad commit fails the build instead of the site.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeDeck } from '../src/format.js';

const dir = new URL('../decks/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

describe.each(files)('decks/%s', (file) => {
  const deck = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));

  it('has an id that matches its file name, a title and cards', () => {
    expect(deck.id).toBe(file.replace(/\.json$/, ''));
    expect(deck.title).toBeTruthy();
    expect(normalizeDeck(deck).topics.flatMap((t) => t.cards).length).toBeGreaterThan(0);
  });

  // Pinyin and meanings may be missing (the editor allows it), so only Chinese is required here.
  it('gives every card some Chinese', () => {
    for (const card of deck.topics.flatMap((t) => t.cards)) {
      expect(card.zh, JSON.stringify(card)).toMatch(/\p{Script=Han}/u);
    }
  });
});
