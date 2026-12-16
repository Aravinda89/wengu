// The shelf of decks.

import { ICON, esc, plural } from '../util.js';
import { allDecks, cardsOf, deckStatus, learned, prefs, reviewCounts } from '../store.js';
import { picSrc } from '../pics.js';

// Up to three of a deck's pictures, as a small collage on its tile.
function coverHTML(d, cards) {
  const srcs = [...new Set(cards.map((c) => picSrc(c.pic)).filter(Boolean))].slice(0, 3);
  if (!srcs.length) return `<a class="cover none" href="#/d/${encodeURIComponent(d.id)}" tabindex="-1" aria-hidden="true"><span lang="zh-CN">${esc([...d.title][0] || '温')}</span></a>`;
  return `<a class="cover n${srcs.length}" href="#/d/${encodeURIComponent(d.id)}" tabindex="-1" aria-hidden="true">${srcs.map((s) => `<img src="${esc(s)}" alt="" loading="lazy" decoding="async">`).join('')}</a>`;
}

// The way into the mixed page, with how many cards wait there today.
function mixHTML(decks) {
  if (decks.length < 2) return '';
  const inMix = decks.filter((d) => !prefs.mixOff.includes(d.id));
  const k = inMix.reduce((n, d) => { const { due, fresh } = reviewCounts(d); return n + due + fresh; }, 0);
  const which = inMix.length === decks.length ? `all ${decks.length} decks` : `${inMix.length} of your ${decks.length} decks`;
  return `<a class="mixt" href="#/mix${k ? '/review' : ''}">
  <span class="mxi" aria-hidden="true">${ICON.shuffle}</span>
  <span class="mxb"><span class="mxt">Study all decks together</span><span class="mxs">Review, practise or do exercises with cards from ${which}, mixed. Pick which decks.</span></span>
  <span class="tbtn pri">${k ? `${ICON.cards} Review <span class="cn">${k}</span>` : `${ICON.cards} Start`}</span>
</a>`;
}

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
        const href = `#/d/${encodeURIComponent(d.id)}`;
        const { due, fresh } = reviewCounts(d);
        const k = due + fresh;
        return `<article class="tile">
  ${coverHTML(d, cards)}
  <div class="tbody">
    ${d.source ? `<p class="tsrc">${esc(d.source)}</p>` : ''}
    <h2 class="tt"><a href="${href}" lang="zh-CN">${esc(d.title)}</a></h2>
    ${d.english ? `<p class="ten">${esc(d.english)}</p>` : ''}
    <div class="tprog"><div class="pbar"><i data-pct="${cards.length ? Math.round((n / cards.length) * 100) : 0}"></i></div><span>${n} / ${plural(cards.length, 'card')} learned${due ? ` · <b class="duen">${due} due today</b>` : ''}</span>${badge}</div>
    <div class="tacts"><a class="tbtn" href="${href}">${ICON.list} Word list</a>${k ? `<a class="tbtn pri" href="${href}/review">${ICON.cards} Review <span class="cn">${k}</span></a>` : `<a class="tbtn pri" href="${href}/cards">${ICON.cards} Flashcards</a>`}</div>
  </div>
</article>`;
      });
      root.innerHTML = `
<header class="hero home">
  <div class="wrap">
    <nav class="top"><span></span><a class="gear" href="#/settings" aria-label="Settings" title="Settings">${ICON.gear}</a></nav>
    <h1 lang="zh-CN">温故</h1>
    <p class="tag">Wengu · review the old, learn the new</p>
    <p class="motto"><span lang="zh-CN">温故而知新</span>Review what you have learned, and you will understand something new.</p>
  </div>
</header>
<main class="wrap shelf">
  ${mixHTML(decks)}
  <h2 class="shead">Your decks</h2>
  <div class="tiles">
    ${tiles.join('')}
    <a class="tile add" href="#/new"><span class="plus" aria-hidden="true">＋</span><span class="addt">New deck</span><span class="tmeta">For a book, a class, a podcast, a film, an article or a song: paste the words you learned.</span></a>
  </div>
</main>
<footer class="wrap"><p>Your progress is kept in this browser. <a href="#/settings">Settings</a></p></footer>`;
      // Set through the style object, not a style="" attribute, which the security policy blocks.
      root.querySelectorAll('[data-pct]').forEach((el) => { el.style.width = `${el.dataset.pct}%`; });
    },
  };
}
