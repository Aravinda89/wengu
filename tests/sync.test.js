// "Save to GitHub" with pictures, against a fake GitHub: each picture kept on the
// device is uploaded to public/pics/<deck>/ first, then the deck file points at it.
import { beforeAll, describe, expect, it, vi } from 'vitest';

const mem = new Map();
const calls = [];
let sync, pics;

beforeAll(async () => {
  vi.stubGlobal('localStorage', {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  });
  mem.set('wengu.github', JSON.stringify({ owner: 'me', repo: 'wengu', branch: 'main', token: `github_pat_${'a'.repeat(30)}` }));
  vi.stubGlobal('fetch', async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body && JSON.parse(opts.body), auth: opts.headers?.Authorization });
    if (!opts.method) return new Response('{}', { status: 404 }); // no file yet, so no sha
    return new Response('{"content":{}}', { status: 201 });
  });
  sync = await import('../src/sync.js');
  pics = await import('../src/pics.js');
});

describe('pushDeck with a picture on this device', () => {
  it('uploads the picture, then the deck that points at it, and frees the device copy', async () => {
    const pic = pics.keepLocal('data:image/jpeg;base64,QUJD');
    const deck = { id: 'test-deck', title: '测试', topics: [{ name: 'Food', cards: [{ zh: '火锅', en: 'hot pot', pic, credit: 'Me · CC0 · https://commons.wikimedia.org/wiki/File:X.jpg' }] }] };

    const saved = await sync.pushDeck(deck);

    const puts = calls.filter((c) => c.method === 'PUT');
    expect(puts).toHaveLength(2);
    expect(puts[0].url).toMatch(/\/repos\/me\/wengu\/contents\/public\/pics\/test-deck\/hot-pot-[a-z0-9]{6}\.jpg$/);
    expect(puts[0].body.content).toBe('QUJD');
    expect(puts[1].url).toMatch(/\/contents\/decks\/test-deck\.json$/);
    const file = JSON.parse(Buffer.from(puts[1].body.content, 'base64').toString('utf8'));
    const card = file.topics[0].cards[0];
    expect(card.pic).toBe(puts[0].url.split('/contents/public/')[1]);
    expect(card.credit).toMatch(/^Me · CC0/);
    expect(saved.topics[0].cards[0].pic).toBe(card.pic);
    expect(pics.localPic(pic)).toBe('');
    expect(calls.every((c) => c.url.startsWith('https://api.github.com/'))).toBe(true);
  });
});
