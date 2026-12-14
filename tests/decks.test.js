// Every deck file in decks/ must be valid, so a bad commit fails the build instead of the site.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PIC_LOCAL, cleanPic, normalizeDeck } from '../src/format.js';

// Same rule as validId in src/store.js (which needs the browser to import).
const validId = (id) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);

const dir = new URL('../decks/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

describe.each(files)('decks/%s', (file) => {
  const deck = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));

  it('has an id that matches its file name, a title and cards', () => {
    expect(deck.id).toBe(file.replace(/\.json$/, ''));
    expect(validId(deck.id), 'lowercase letters, digits and dashes only').toBe(true);
    expect(deck.title).toBeTruthy();
    expect(normalizeDeck(deck).topics.flatMap((t) => t.cards).length).toBeGreaterThan(0);
  });

  // Pinyin and meanings may be missing (the editor allows it), so only Chinese is required here.
  it('gives every card some Chinese', () => {
    for (const card of deck.topics.flatMap((t) => t.cards)) {
      expect(card.zh, JSON.stringify(card)).toMatch(/\p{Script=Han}/u);
    }
  });

  // A picture must be a file that is really in public/, never one left on a device.
  it('points every picture at a file in public/pics', () => {
    for (const card of deck.topics.flatMap((t) => t.cards)) {
      if (!card.pic) continue;
      expect(cleanPic(card.pic), card.zh).toBe(card.pic);
      expect(PIC_LOCAL.test(card.pic), `${card.zh}: ${card.pic} is only on a device`).toBe(false);
      if (card.pic.startsWith('pics/')) expect(existsSync(new URL(`../public/${card.pic}`, import.meta.url)), card.pic).toBe(true);
    }
  });
});
