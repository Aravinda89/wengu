// Make a new deck or edit one: paste the words, fill in pinyin, check, save.

import { $, esc, plural, slugify, toast } from '../util.js';
import { normalizeDeck, parseText, topicsToText } from '../format.js';
import { autoPinyin } from '../pinyin.js';
import { getDeck, inRepo, putDeck } from '../store.js';
import { canSync, deleteDeck, pushDeck } from '../sync.js';

const EXAMPLE = `# Food
火锅, hot pot
烤鸭 | kao3ya1 | roast duck
外酥里嫩 | crispy outside, tender inside | 这块鸡肉外酥里嫩，太好吃了！ | This chicken is crispy outside and tender inside.

# Phrases
> Lines worth learning by heart.
能够好好吃一顿饭，就是最大的幸福。 | Being able to eat a good meal is the greatest happiness. | note: from chapter 2`;

const FIELDS = ['title', 'pinyin', 'english', 'source', 'about'];
const today = () => new Date().toISOString().slice(0, 10);

export function editorView(id) {
  const existing = id ? getDeck(id) : null;
  if (id && !existing) return { mount(el) { el.innerHTML = `<header class="hero slim"><div class="wrap"><a class="back" href="#/">← All decks</a><h1 class="ht">Deck not found</h1></div></header>`; } };
  const draftKey = `wengu.draft.${id || 'new'}`;
  let root;
  let timer;
  let busy = false;

  const form = () => $('#ed', root);
  const val = (n) => form().elements[n].value.trim();

  function readDraft() {
    try { return JSON.parse(localStorage.getItem(draftKey)); } catch { return null; }
  }
  function writeDraft() {
    const f = form();
    const d = Object.fromEntries([...FIELDS, 'cards', 'id'].map((n) => [n, f.elements[n]?.value ?? '']));
    try { localStorage.setItem(draftKey, JSON.stringify(d)); } catch { /* full */ }
  }
  const clearDraft = () => localStorage.removeItem(draftKey);

  function fileId() {
    if (existing) return existing.id;
    return slugify(val('id')) || slugify(val('english')) || slugify(val('source')) || `deck-${today()}`;
  }

  function preview() {
    const { topics, errors } = parseText(form().elements.cards.value);
    const cards = topics.flatMap((t) => t.cards);
    const noPy = cards.filter((c) => !c.py || (c.ex && !c.ex.py) || (c.ex2 && !c.ex2.py)).length;
    const noEn = cards.filter((c) => !c.en).length;
    $('#sum', root).innerHTML = cards.length
      ? `${plural(topics.length, 'topic')} · ${plural(cards.length, 'card')}${noPy ? ` · <b>${noPy} without pinyin</b>` : ''}${noEn ? ` · <b>${noEn} without a meaning</b>` : ''}`
      : 'No cards yet';
    $('#pv', root).innerHTML = (errors.length ? `<ul class="errs">${errors.map((e) => `<li>Line ${e.line}: ${esc(e.error)} (“${esc(e.text)}”)</li>`).join('')}</ul>` : '')
      + topics.map((t) => `<section><h3>${esc(t.name)}</h3>${t.hint ? `<p class="hint">${esc(t.hint)}</p>` : ''}<ul class="pvl">${t.cards.map((c) => `<li><span class="pz" lang="zh-CN">${esc(c.zh)}</span><span class="pp">${c.py ? esc(c.py) : '<i>no pinyin</i>'}</span><span class="pe">${c.en ? esc(c.en) : '<i>no meaning</i>'}</span>${c.ex ? `<span class="px" lang="zh-CN">${esc(c.ex.zh)}${c.ex.py ? '' : ' <i>(no pinyin)</i>'}</span>` : ''}</li>`).join('')}</ul></section>`).join('');
    if (!existing) $('#fname', root).textContent = `decks/${fileId()}.json`;
    return { topics, errors, cards };
  }

  async function fill(btn) {
    const { topics } = parseText(form().elements.cards.value);
    btn.disabled = true;
    btn.textContent = 'Filling in…';
    let n = 0;
    try {
      for (const c of topics.flatMap((t) => t.cards)) {
        if (!c.py) { c.py = await autoPinyin(c.zh); n++; }
        if (c.ex && !c.ex.py) { c.ex.py = await autoPinyin(c.ex.zh); n++; }
        if (c.ex2 && !c.ex2.py) { c.ex2.py = await autoPinyin(c.ex2.zh); n++; }
      }
      const f = form();
      if (!val('pinyin') && val('title')) { f.elements.pinyin.value = await autoPinyin(val('title')); n++; }
      if (topics.length) f.elements.cards.value = topicsToText(topics);
      writeDraft();
      preview();
      toast(n ? `Filled in ${plural(n, 'line')} of pinyin. Check the tones of characters with two readings, like 还 (hái / huán) or 行 (xíng / háng).` : 'Every card already has pinyin.', 7000);
    } catch {
      toast('Could not load the pinyin dictionary. Check your connection and try again.');
    }
    btn.disabled = false;
    btn.textContent = 'Fill in pinyin';
  }

  function collect() {
    const { topics, errors, cards } = preview();
    if (!val('title')) { toast('Give the deck a Chinese title first.'); form().elements.title.focus(); return null; }
    if (!cards.length) { toast('Add at least one card.'); form().elements.cards.focus(); return null; }
    if (errors.length) { toast(`Fix ${plural(errors.length, 'line')} without Chinese first (listed under the cards).`); return null; }
    const seen = new Set();
    const twice = cards.find((c) => seen.has(c.zh) || !seen.add(c.zh));
    if (twice) { toast(`${twice.zh} is in the deck twice. Keep one of them.`); return null; }
    const did = fileId();
    if (!existing && getDeck(did)) { toast(`There is already a deck called ${did}. Change the file name.`); return null; }
    return normalizeDeck({
      id: did,
      ...Object.fromEntries(FIELDS.map((n) => [n, val(n)])),
      added: existing?.added || today(),
      topics,
    });
  }

  async function save(toGitHub, btn) {
    if (busy) return;
    const deck = collect();
    if (!deck) return;
    if (!toGitHub) {
      try { putDeck(deck); } catch (e) { toast(e.message); return; }
      clearDraft();
      location.hash = `#/d/${encodeURIComponent(deck.id)}`;
      toast('Saved on this device. Use “Save to GitHub” to have it on every device.');
      return;
    }
    busy = true;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await pushDeck(deck);
      clearDraft();
      location.hash = `#/d/${encodeURIComponent(deck.id)}`;
      toast('Saved to GitHub. The site rebuilds in about a minute; until then this device shows your copy.', 6500);
    } catch (e) {
      toast(e.message, 8000);
      btn.disabled = false;
      btn.textContent = 'Save to GitHub';
    }
    busy = false;
  }

  async function remove(btn) {
    const onGitHub = inRepo(existing.id);
    if (onGitHub && !canSync()) { toast('This deck is in the GitHub repo. Add your token in Settings to delete it there.'); return; }
    if (!confirm(`Delete “${existing.title}”${onGitHub ? ' from GitHub' : ''}? Your progress for it goes too.`)) return;
    btn.disabled = true;
    try {
      await deleteDeck(existing);
      clearDraft();
      location.hash = '#/';
      toast(onGitHub ? 'Deleted. It disappears from other devices after the site rebuilds.' : 'Deleted.');
    } catch (e) {
      toast(e.message, 8000);
      btn.disabled = false;
    }
  }

  return {
    mount(el) {
      root = el;
      const draft = readDraft();
      const start = draft || (existing ? { ...existing, cards: topicsToText(existing.topics) } : {});
      const sync = canSync();
      root.innerHTML = `
<header class="hero slim">
  <div class="wrap">
    <a class="back" href="${existing ? `#/d/${encodeURIComponent(existing.id)}` : '#/'}">← ${existing ? esc(existing.title) : 'All decks'}</a>
    <h1 class="ht">${existing ? 'Edit deck' : 'New deck'}</h1>
  </div>
</header>
<main class="wrap ed">
  <form id="ed" autocomplete="off">
    ${draft ? '<p class="draftnote">Restored your unsaved changes. <button type="button" class="linkb" data-act="discard">Discard them</button></p>' : ''}
    <div class="fields">
      <label>Chinese title<input name="title" lang="zh-CN" placeholder="在餐厅点菜" required></label>
      <label>English title<input name="english" placeholder="Ordering at a restaurant"></label>
    </div>
    <details class="more"${start.source || start.about ? ' open' : ''}>
      <summary>More details <span class="fine">optional</span></summary>
      <div class="fields">
        <label>Pinyin of the title<input name="pinyin" placeholder="Filled in for you"></label>
        <label>Where it's from<input name="source" placeholder="A book, class, podcast, film, article or song"></label>
        <label class="wide">About<input name="about" placeholder="One line on what this deck is"></label>
        ${existing ? '' : '<label class="wide">File name<input name="id" placeholder="made from the English title"><span class="fine">Saved as <code id="fname"></code></span></label>'}
      </div>
    </details>
    <label class="cl" for="cards">Cards <span class="fine">one per line</span></label>
    <textarea id="cards" name="cards" rows="14" spellcheck="false" placeholder="${esc(EXAMPLE)}"></textarea>
    <details class="help">
      <summary>How to write cards</summary>
      <ul>
        <li><b>One card per line:</b> Chinese, then the meaning. Pinyin and an example sentence are optional: <code>火锅, hot pot</code></li>
        <li><b>Pinyin:</b> leave it out and tap “Fill in pinyin”, or type tone numbers: <code>huo3guo1</code> becomes <code>huǒguō</code>.</li>
        <li><b>Example sentence:</b> add it after the meaning, with its translation: <code>火锅 | hot pot | 我们去吃火锅吧！ | Let's go for hot pot!</code></li>
        <li><b>Separators:</b> commas work for short cards. Use <code>|</code> when a meaning has a comma in it.</li>
        <li><b>Topics:</b> a line starting with <code>#</code> starts a topic (<code># Food</code>), and <code>&gt;</code> adds a note under it.</li>
        <li><b>Notes:</b> <code>note: from chapter 2</code> adds a small note to a card, such as where you met the word.</li>
        <li><b>Idioms:</b> <code>lit: 对 duì to · 牛 niú cow …</code> adds the literal meaning, and <code>deep: …</code> the deeper meaning.</li>
        <li><b>Pictures:</b> <code>pic: 🍲</code> gives a card an emoji. For a photo, save the deck, then tap the picture button on the card in the word list to search free pictures or take your own.</li>
      </ul>
    </details>
    <div class="edbar">
      <button type="button" class="opt" data-act="fill">Fill in pinyin</button>
      <span id="sum" class="sum"></span>
    </div>
    <div id="pv" class="pv"></div>
    <div class="savebar">
      <button type="button" class="got" data-act="save-gh"${sync ? '' : ' disabled'}>Save to GitHub</button>
      <button type="button" class="again" data-act="save-local">Save on this device only</button>
    </div>
    ${sync ? '' : '<p class="fine center">To save to GitHub, <a href="#/settings">add your GitHub token in Settings</a> first. Your typing is kept as a draft meanwhile.</p>'}
    ${existing ? '<p class="center"><button type="button" class="linkb danger" data-act="delete">Delete this deck</button></p>' : ''}
  </form>
</main>`;
      const f = form();
      for (const n of [...FIELDS, 'id']) if (f.elements[n] && start[n]) f.elements[n].value = start[n];
      f.elements.cards.value = start.cards || '';
      preview();
    },
    input() {
      clearTimeout(timer);
      timer = setTimeout(() => { writeDraft(); preview(); }, 250);
    },
    click(b) {
      switch (b.dataset.act) {
        case 'fill': return fill(b);
        case 'save-gh': return save(true, b);
        case 'save-local': return save(false, b);
        case 'delete': return remove(b);
        case 'discard': clearDraft(); this.mount(root); return;
      }
    },
  };
}
