// The shelf of decks.

import { esc, plural } from '../util.js';
import { allDecks, cardsOf, deckStatus, learned } from '../store.js';

export function homeView() {
  return {
    mount(root) {
      const decks = allDecks();
      const tiles = decks.map((d) => {
        const cards = cardsOf(d);
        const done = new Set(learned(d.id));
        const n = cards.filter((c) => done.has(c.zh)).length;
        const s = deckStatus(d.id);
        const badge = s === 'device' ? '<span class="pill">Only on this device</span>' : s === 'pending' ? '<span class="pill">Rebuilding…</span>' : '';
        return `<a class="tile" href="#/d/${encodeURIComponent(d.id)}">
  ${d.source ? `<p class="tsrc">${esc(d.source)}</p>` : ''}
  <p class="tt" lang="zh-CN">${esc(d.title)}</p>
  ${d.english ? `<p class="ten">${esc(d.english)}</p>` : ''}
  <p class="tmeta">${plural(cards.length, 'card')} · ${n} learned ${badge}</p>
  <div class="pbar"><i data-pct="${cards.length ? Math.round((n / cards.length) * 100) : 0}"></i></div>
</a>`;
      });
      root.innerHTML = `
<header class="hero home">
  <div class="wrap">
    <h1 lang="zh-CN">温故</h1>
    <p class="tag">Wengu · review the old, learn the new</p>
    <p class="sub">温故而知新: review what you have learned, and you will understand something new. Make a deck for anything you learn from in Chinese: a book, a class, a podcast, a film, an article or a song.</p>
  </div>
</header>
<main class="wrap shelf">
  <div class="tiles">
    ${tiles.join('')}
    <a class="tile add" href="#/new"><span class="plus" aria-hidden="true">＋</span><span>New deck</span><span class="tmeta">Paste the words you learned today</span></a>
  </div>
</main>
<footer class="wrap"><p><a href="#/settings">Settings: save to GitHub</a> · Progress is kept in this browser.</p></footer>`;
      // Set through the style object, not a style="" attribute, which the security policy blocks.
      root.querySelectorAll('[data-pct]').forEach((el) => { el.style.width = `${el.dataset.pct}%`; });
    },
  };
}
