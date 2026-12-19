// One deck: the word list, and flashcards (Chinese → English, English → Chinese, listening, picture → Chinese),
// either as a spaced-repetition review (srs.js), as free practice rounds, or as exercises (exercises.js).
// The mixed page (#/mix) is the same flashcards with the cards of several decks at once.

import { $, $$, ICON, esc, plural, shuffle, toast } from '../util.js';
import { allDecks, cardsOf, countNew, deckStatus, getDeck, learned as learnedOf, newToday, prefs, putDeck, reviewCounts, savePrefs, setLearned, setSrs, srsOf } from '../store.js';
import { AGAIN, DAY, EASY, GOOD, HARD, SOON, dayStart, isDue, preview, schedule } from '../srs.js';
import { planReview } from '../plan.js';
import { NAMES, TYPES, makeExercise, typesFor } from '../exercises.js';
import { noVoice, onVoices, speak, stopSpeech } from '../speech.js';
import { playRecording, recSupported, recordingKey, saved, startRecording, stopRecording } from '../recorder.js';
import { canSync, pushDeck } from '../sync.js';
import { dropLocal, hasPic, keepLocal, picHTML } from '../pics.js';
import { pickPicture } from '../picker.js';

/** A card's first example sentence, or its second when asked for it (an exercise's sent 'ex2', a play key 's2'). */
const sentenceOf = (c, which) => ((which === 'ex2' || which === 's2') && c.ex2 ? c.ex2 : c.ex);
/** What a play button reads out: the word ('w') or one of its sentences ('s', 's2'). */
const sayText = (c, k) => (k === 'w' || !c.ex ? c.zh : sentenceOf(c, k).zh);

export function deckView(id, mode, review) {
  const deck = getDeck(id);
  return deck ? studyView({ id, deck, mode, review }) : missing();
}

/** The mixed page: flashcards, review and exercises with the cards of every deck picked. */
export const mixView = (review) => studyView({ mode: 'cards', review });

const MIX_TITLE = '全部';

function studyView({ id = null, deck = null, mode, review }) {
  const mix = !deck;
  if (review && prefs.study !== 'review') { prefs.study = 'review'; savePrefs(); }
  // The decks on this page: one, or on the mixed page all of them (the ones picked are studied).
  let decks = mix ? allDecks() : [deck];
  // Every card on the page, each with `did`, its deck's id; and each deck's own cards,
  // which its exercises draw their wrong answers from.
  let cards, pools;
  const load = () => {
    pools = new Map(decks.map((d) => [d.id, cardsOf(d).map((c) => ({ ...c, did: d.id }))]));
    cards = [...pools.values()].flat();
  };
  load();
  const deckOf = (c) => decks.find((d) => d.id === c.did);
  /** Is this deck's part of the mixed page? Always, on a deck's own page. */
  const picked = (did) => !mix || !prefs.mixOff.includes(did);
  const pickedDecks = () => decks.filter((d) => picked(d.id));
  let cat = 'all';
  let root;

  // Learned words and review states, by deck. A card is known by its deck and its Chinese,
  // so the same word in two decks keeps two records, as it does on each deck's own page.
  const loadLearned = () => new Map(decks.map((d) => [d.id, new Set(learnedOf(d.id))]));
  let learned = loadLearned();
  const isLearned = (c) => !!learned.get(c.did)?.has(c.zh);
  function markLearned(c, on) {
    const s = learned.get(c.did);
    if (on) s.add(c.zh); else s.delete(c.zh);
    setLearned(c.did, c.zh, on);
  }
  /** The cards counted in "12 of 94 learned": the deck's, or those of the decks picked. */
  const counted = () => cards.filter((c) => picked(c.did));

  // Play all
  let running = false;
  let queue = [];
  let qi = 0;

  // Flashcards
  let order = [];
  let pos = 0;
  let got = 0;
  let total = 0;
  let tricky = new Set();
  let rev = false;
  let built = false;

  // Review
  const loadSrs = () => new Map(decks.map((d) => [d.id, srsOf(d.id)]));
  let srs = loadSrs();
  const stateOf = (c) => srs.get(c.did)?.get(c.zh);
  let extraNew = 0;
  const reviewing = () => prefs.study === 'review';
  const drilling = () => prefs.study === 'drill';

  // Exercises: which cards of the session show as one, and the one on screen.
  let exKind = new Map(); // card index → exercise type
  let cur = null; // { pos, i, ex, picked, placed, done, ok }
  const exTypes = () => TYPES.filter((t) => t !== 'listen' || !noVoice());
  const pickType = (i, types) => { const t = typesFor(cards[i], pools.get(cards[i].did), types); return t.length ? t[Math.floor(Math.random() * t.length)] : null; };
  /** Is the card on screen an exercise rather than a flashcard? */
  const onExercise = () => pos < order.length && exKind.has(order[pos]);

  const recKey = (c) => `${c.did}/${c.zh}`;
  const visible = () => cards.map((c, i) => [c, i]).filter(([c]) => (mix ? picked(c.did) : cat === 'all' || c.topic === cat));
  const isLong = (c) => [...c.zh].length > 6;
  const picCards = () => visible().filter(([c]) => hasPic(c));
  // Where a card comes from, at the top of a flashcard: its topic, and on the mixed page its deck too.
  const fromHTML = (c) => {
    const topic = esc(deckOf(c).topics[c.topic]?.name || '');
    return mix ? `<span lang="zh-CN">${esc(deckOf(c).title)}</span>${topic ? ` · ${topic}` : ''}` : topic;
  };
  // What to tell someone whose filter leaves nothing.
  const here = mix ? 'these decks' : 'this topic';
  const elsewhere = mix ? 'other decks' : 'another topic';
  function reviewPlan(now = Date.now()) {
    return planReview(visible().map(([, i]) => i), cards, stateOf, (did) => prefs.newPerDay + extraNew - newToday(did), now);
  }
  /** "Next review tomorrow: 12 cards", from the cards put away for later. */
  function upcoming(now = Date.now()) {
    const times = visible().map(([c]) => stateOf(c)).filter((s) => s && !isDue(s, now)).map((s) => s.due);
    if (!times.length) return '';
    const first = Math.min(...times);
    const n = times.filter((t) => t === first).length;
    const d = Math.round((first - dayStart(now)) / DAY);
    return `Next review ${d <= 1 ? 'tomorrow' : `in ${d} days`}: ${plural(n, 'card')}.`;
  }

  const recHTML = (c) => {
    if (!recSupported) return '';
    const key = recKey(c);
    const live = recordingKey() === key;
    return `<span class="rec" data-key="${esc(key)}"><button class="mic${live ? ' live' : ''}" data-rec="${esc(key)}" aria-label="${live ? 'Stop recording' : 'Record yourself saying it'}" title="${live ? 'Stop' : 'Record yourself'}">${live ? ICON.stop : ICON.mic}</button>${saved.has(key) ? `<button class="mine" data-mine="${esc(key)}" aria-label="Play your recording" title="Your recording">${ICON.me}</button>` : ''}</span>`;
  };
  const refreshRec = () => $$('.rec', root).forEach((span) => {
    const c = cards.find((x) => recKey(x) === span.dataset.key);
    if (c) span.outerHTML = recHTML(c);
  });

  const wordHTML = (c, i, big) => `<div class="row"><div><p class="${isLong(c) ? 'lz' : 'w'}${big ? ' wbig' : ''}" lang="zh-CN">${esc(c.zh)}</p>${c.py ? `<p class="py">${esc(c.py)}</p>` : ''}${c.en ? `<p class="en">${esc(c.en)}</p>` : ''}</div><button class="play" data-say="${i}:w" aria-label="Play ${esc(c.zh)}">${ICON.play}</button></div>`;
  // An idiom's literal meaning (c.lit) and deeper meaning (c.deep), under the word.
  const meanHTML = (c) => c.lit || c.deep ? `<div class="mean">${c.lit ? `<p><b>Literally</b> ${esc(c.lit)}</p>` : ''}${c.deep ? `<p><b>Deeper meaning</b> ${esc(c.deep)}</p>` : ''}</div>` : '';
  // A card has one or two example sentences: c.ex, played as "s", and c.ex2, played as "s2".
  const oneEx = (s, i, k) => `<div class="row"><div><p class="zh" lang="zh-CN">${esc(s.zh)}</p>${s.py ? `<p class="py">${esc(s.py)}</p>` : ''}${s.en ? `<p class="en">${esc(s.en)}</p>` : ''}</div><button class="play sm" data-say="${i}:${k}" aria-label="Play the example sentence">${ICON.play}</button></div>`;
  const exHTML = (c, i) => c.ex ? `<div class="ex">${oneEx(c.ex, i, 's')}${c.ex2 ? oneEx(c.ex2, i, 's2') : ''}</div>` : '';

  function cardHTML(c, i) {
    const done = isLearned(c);
    return `<article class="card${done ? ' done' : ''}" id="c${i}">${prefs.pics ? picHTML(c) : ''}${c.note ? `<p class="src">${esc(c.note)}</p>` : ''}${wordHTML(c, i)}${meanHTML(c)}${exHTML(c, i)}<div class="foot"><button class="mark" data-mark="${i}" aria-pressed="${done}">${ICON.check}${done ? 'Learned' : 'Mark as learned'}</button><span class="tools"><button class="mic" data-pic="${i}" aria-label="${c.pic ? 'Change the picture' : 'Add a picture'}" title="${c.pic ? 'Change the picture' : 'Add a picture'}">${ICON.pic}</button>${recHTML(c)}</span></div></article>`;
  }

  /** The page's address: #/d/<id>, or #/mix. */
  const base = mix ? '#/mix' : `#/d/${encodeURIComponent(id)}`;
  /** Cards to review today in these decks: due, and new ones still allowed. */
  const toReview = (ds) => ds.reduce((n, d) => { const { due, fresh } = reviewCounts(d); return n + due + fresh; }, 0);

  function dueHTML() {
    const k = toReview(pickedDecks());
    return k ? `<span class="duew"> · <a class="due" href="${base}/review">${k} to review</a></span>` : '';
  }

  // The mixed page's deck chips: each one adds or leaves out a deck. In a review they count the
  // cards each deck has waiting; otherwise all its cards.
  const chipCount = (d) => (reviewing() ? toReview([d]) : pools.get(d.id).length);
  const deckChipsHTML = () => `<nav class="chips scroll" aria-label="Decks to mix">
    <button class="chip" data-mixd="all" aria-pressed="${decks.every((d) => picked(d.id))}">All</button>
    ${decks.map((d) => `<button class="chip" data-mixd="${esc(d.id)}" aria-pressed="${picked(d.id)}"><span lang="zh-CN">${esc(d.title)}</span> <span class="cn">${chipCount(d)}</span></button>`).join('')}
  </nav>`;

  function statusHTML() {
    const s = deckStatus(id);
    if (s === 'device') return ` · <span class="pill">Only on this device</span>${canSync() ? ' <button class="linkb" data-act="push">Save to GitHub</button>' : ''}`;
    if (s === 'pending') return ' · <span class="pill">Saved to GitHub, the site is rebuilding</span>';
    return '';
  }

  function render() {
    const cv = mode === 'cards';
    document.body.classList.toggle('nopy', !prefs.py);
    document.body.classList.toggle('noen', !prefs.en);
    document.body.classList.toggle('cards', cv);
    const all = counted();
    const n = all.filter(isLearned).length;
    const meter = `<span class="meter" aria-hidden="true"><i data-pct="${all.length ? Math.round((n / all.length) * 100) : 0}"></i></span><span class="n">${n} of ${all.length} learned</span>${dueHTML()}`;
    const top = `<nav class="top"><a class="back" href="#/">← All decks</a><a class="gear" href="#/settings" aria-label="Settings" title="Settings">${ICON.gear}</a></nav>`;
    if (mix) {
      root.innerHTML = `
<header class="hero">
  <div class="wrap">
    ${top}
    <p class="from">Every deck, mixed together</p>
    <div class="trow">
      <h1 lang="zh-CN">${MIX_TITLE}</h1>
      <button class="play" data-act="say-title" aria-label="Play the title">${ICON.play}</button>
    </div>
    <p class="sub">Quánbù · All decks</p>
  </div>
</header>
<div class="bar">
  ${deckChipsHTML()}
  <div class="count">${meter}</div>
</div>
${flashShell()}
<div class="note" ${noVoice() ? '' : 'hidden'} id="warn"><p><strong>No Chinese voice found here.</strong> Open this page in Chrome or Safari, or add a Chinese (Mandarin) voice in your phone's text-to-speech settings, then reload.</p></div>
<footer class="wrap"><p>Each card's progress is kept with its own deck, so studying here or on a deck's own page counts the same.</p></footer>`;
      root.querySelectorAll('[data-pct]').forEach((el) => { el.style.width = `${el.dataset.pct}%`; });
      renderFlash();
      return;
    }
    const topics = deck.topics.map((t, ti) => [t, ti]).filter(([, ti]) => cat === 'all' || cat === ti);
    root.innerHTML = `
<header class="hero">
  <div class="wrap">
    ${top}
    ${deck.source ? `<p class="from">${esc(deck.source)}</p>` : ''}
    <div class="trow">
      <h1 lang="zh-CN">${esc(deck.title)}</h1>
      <button class="play" data-act="say-title" aria-label="Play the title">${ICON.play}</button>
    </div>
    ${deck.pinyin || deck.english ? `<p class="sub">${[deck.pinyin, deck.english].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
    <div class="seg tabs" role="group" aria-label="View">
      <button data-act="list" aria-pressed="${!cv}">${ICON.list} Word list</button>
      <button data-act="cards" aria-pressed="${cv}">${ICON.cards} Flashcards</button>
    </div>
  </div>
</header>
<div class="bar">
  <nav class="chips scroll" aria-label="Topics">
    <button class="chip" data-cat="all" aria-pressed="${cat === 'all'}">All <span class="cn">${cards.length}</span></button>
    ${deck.topics.map((t, ti) => `<button class="chip" data-cat="${ti}" aria-pressed="${cat === ti}">${esc(t.name)} <span class="cn">${t.cards.length}</span></button>`).join('')}
  </nav>
  <div class="count">${meter}${statusHTML()}<a class="edit" href="#/edit/${encodeURIComponent(id)}">Edit deck</a></div>
</div>
${cv ? flashShell() : `<main class="wrap list">
  ${deck.about ? `<p class="about">${esc(deck.about)}</p>` : ''}
  <div class="vopts" role="group" aria-label="What to show">
    <button class="vt" data-act="py" aria-pressed="${prefs.py}">Pinyin</button>
    <button class="vt" data-act="en" aria-pressed="${prefs.en}">English</button>
    <button class="vt" data-act="pics" aria-pressed="${prefs.pics}">Pictures</button>
    <button class="vt" data-act="slow" aria-pressed="${prefs.slow}" title="Speak more slowly">Slow voice</button>
    <button class="all" data-act="play-all">${running ? `${ICON.stop} Stop` : `${ICON.play} Play all`}</button>
  </div>
  ${topics.map(([t, ti]) => `<section><h2>${esc(t.name)}</h2>${t.hint ? `<p class="hint">${esc(t.hint)}</p>` : ''}<div class="grid">${cards.map((c, i) => (c.topic === ti ? cardHTML(c, i) : '')).join('')}</div></section>`).join('')}</main>`}
<div class="note" ${noVoice() ? '' : 'hidden'} id="warn"><p><strong>No Chinese voice found here.</strong> Open this page in Chrome or Safari, or add a Chinese (Mandarin) voice in your phone's text-to-speech settings, then reload.</p></div>
<footer class="wrap"><p>Audio uses your phone or browser's built-in Chinese voice, so it can sound a little different on each device.${recSupported ? ' Your own recordings stay on this device.' : ''}</p></footer>`;
    root.querySelectorAll('[data-pct]').forEach((el) => { el.style.width = `${el.dataset.pct}%`; });
    if (cv) renderFlash();
  }

  // ——— Play all ———
  function step() {
    $$('.card.on', root).forEach((c) => c.classList.remove('on'));
    if (!running || qi >= queue.length) { running = false; setPlayAll(); return; }
    const [i, k] = queue[qi++];
    const c = cards[i];
    const el = $(`#c${i}`, root);
    if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    speak(sayText(c, k), el && $(`[data-say="${i}:${k}"]`, el), () => setTimeout(step, 450));
  }
  const setPlayAll = () => { const b = $('[data-act="play-all"]', root); if (b) b.innerHTML = running ? `${ICON.stop} Stop` : `${ICON.play} Play all`; };
  function stopAll() {
    running = false;
    stopSpeech();
    $$('.card.on', root).forEach((c) => c.classList.remove('on'));
    setPlayAll();
  }

  // ——— Flashcards ———
  function build(only) {
    if (!only && reviewing()) {
      srs = loadSrs();
      const { due, fresh } = reviewPlan();
      // Cards being learned come first, in the order they fell due; then the rest, mixed; then new cards
      // in deck order (on the mixed page, one from each deck in turn).
      const learning = due.filter((i) => stateOf(cards[i]).ivl < 1).sort((a, b) => stateOf(cards[a]).due - stateOf(cards[b]).due);
      order = [...learning, ...shuffle(due.filter((i) => !learning.includes(i))), ...fresh];
      // Cards known for a few days come back as an exercise about half the time.
      exKind = new Map();
      for (const i of due) {
        if (stateOf(cards[i]).ivl < 3 || Math.random() < 0.5) continue;
        const t = pickType(i, exTypes());
        if (t) exKind.set(i, t);
      }
      pos = 0; got = 0; total = order.length; tricky = new Set(); rev = false; built = true; cur = null;
      return;
    }
    if (!only && drilling()) {
      const types = prefs.drill === 'mixed' ? exTypes() : [prefs.drill];
      exKind = new Map();
      for (const [, i] of shuffle(visible())) {
        const t = pickType(i, types);
        if (t) exKind.set(i, t);
        if (exKind.size === 10) break;
      }
      order = [...exKind.keys()];
      pos = 0; got = 0; total = order.length; tricky = new Set(); rev = false; built = true; cur = null;
      return;
    }
    exKind = new Map(); cur = null;
    let idx = only ? [...only] : (prefs.front === 'pic' ? picCards() : visible()).map(([, i]) => i);
    if (!only && prefs.skip) idx = idx.filter((i) => !isLearned(cards[i]));
    order = shuffle(idx);
    pos = 0; got = 0; total = order.length; tricky = new Set(); rev = false; built = true;
  }

  const flashShell = () => {
    const { due, fresh } = reviewPlan();
    const k = due.length + fresh.length;
    return `
<section class="wrap fc" aria-label="Flashcards">
  <div class="seg2 study" role="group" aria-label="How to study">
    <button data-study="review" aria-pressed="${reviewing()}">Review${k ? ` <span class="cn">${k}</span>` : ''}</button>
    <button data-study="practise" aria-pressed="${prefs.study === 'practise'}">Practise</button>
    <button data-study="drill" aria-pressed="${drilling()}">Exercises</button>
  </div>
  <p class="smode">${reviewing() ? 'Cards come back just before you would forget them. A few minutes a day is enough.' : drilling() ? 'Sentences, listening and tones, made from your cards. They don\'t change your review schedule.' : 'Free rounds through every card. They don\'t change your review schedule.'}</p>
  <div class="fcbar">
    ${drilling() ? `<div class="dtypes scroll" role="group" aria-label="Exercise">${['mixed', ...TYPES].map((t) => `<button class="chip" data-drill="${t}" aria-pressed="${prefs.drill === t}">${t === 'mixed' ? 'Mixed' : NAMES[t]}</button>`).join('')}</div>` : `<div class="seg2" role="group" aria-label="Card front">
      <button data-front="zh" aria-pressed="${prefs.front === 'zh'}" aria-label="Chinese to English"><span class="long">Chinese → English</span><span class="short">中 → EN</span></button>
      <button data-front="en" aria-pressed="${prefs.front === 'en'}" aria-label="English to Chinese"><span class="long">English → Chinese</span><span class="short">EN → 中</span></button>
      <button data-front="ear" aria-pressed="${prefs.front === 'ear'}" aria-label="Listening"><span class="long">Listening</span><span class="short">听</span></button>
      <button data-front="pic" aria-pressed="${prefs.front === 'pic'}" aria-label="Picture to Chinese"><span class="long">Picture → Chinese</span><span class="short">图 → 中</span></button>
    </div>`}
    <div class="opts">
      ${prefs.study !== 'practise' ? '' : `<button class="vt" data-act="skip" aria-pressed="${prefs.skip}">Skip learned</button>`}
      <button class="vt" data-act="auto" aria-pressed="${prefs.auto}">Auto-play</button>
      <button class="vt" data-act="slow" aria-pressed="${prefs.slow}">Slow voice</button>
      ${reviewing() ? '' : `<button class="vt plain" data-act="reshuffle">${ICON.shuffle} ${drilling() ? 'New round' : 'Reshuffle'}</button>`}
    </div>
  </div>
  <p class="prog" id="prog"></p>
  <div class="pbar"><i id="pfill"></i></div>
  <div id="stage"></div>
  <p class="keys">${drilling() ? 'Keys: 1 to 4 to choose · Enter for the next one' : reviewing() ? 'Keys: Space to flip · 1 Again · 2 Hard · 3 Good · 4 Easy · ← Again · → Good · exercises: 1 to 4 to choose, Enter for the next one' : 'Keys: Space to flip · 1 or ← Again · 2 or → Got it'}</p>
  ${drilling() ? '' : '<p class="swipe">Tap the card to flip it · then swipe right if you got it, left to see it again</p>'}
</section>`;
  };

  function frontHTML(c, i) {
    if (prefs.front === 'pic' && hasPic(c)) return `${picHTML(c, { credit: false })}<p class="tap">What is this in Chinese? Say it, then check.</p>`;
    if (prefs.front === 'ear') return `<button class="play big" data-say="${i}:w" aria-label="Play again">${ICON.play}</button><p class="tap">Listen, then say what it means.</p>`;
    if (prefs.front === 'en' && c.en) return `<p class="fe">${esc(c.en)}</p><p class="tap">Say it in Chinese, then check.</p>`;
    return `<p class="${isLong(c) ? 'fl' : 'fw'}" lang="zh-CN">${esc(c.zh)}</p><p class="tap">What does it mean, and how do you say it?</p>`;
  }

  function renderFlash() {
    const stage = $('#stage', root);
    if (!stage) return;
    if (!built) build();
    if (mix && !pickedDecks().length) {
      $('#prog', root).textContent = '';
      $('#pfill', root).style.width = '0';
      stage.innerHTML = '<div class="endbox"><p class="et">No decks picked</p><p>Tap a deck above to bring its cards in.</p></div>';
      return;
    }
    if (reviewing()) return renderReview(stage);
    if (drilling()) return renderDrill(stage);
    const left = order.length - pos;
    $('#prog', root).textContent = !total ? '' : pos < order.length ? `${got} of ${total} got it · ${plural(left, 'card')} to go` : 'Round complete';
    $('#pfill', root).style.width = total ? `${(got / total) * 100}%` : '0';
    if (!total) {
      stage.innerHTML = prefs.front === 'pic' && !picCards().length
        ? `<div class="endbox"><p class="et">No pictures here yet</p><p>Add pictures to cards in the word list with the picture button, then come back.</p></div>`
        : `<div class="endbox"><p class="et">No cards here</p><p>Every word in ${here} is marked as learned. Turn off “Skip learned” or pick ${elsewhere}.</p></div>`;
      return;
    }
    if (pos >= order.length) {
      const t = tricky.size;
      stage.innerHTML = `<div class="endbox"><p class="ebig" aria-hidden="true">${tricky.size ? '💪' : '🎉'}</p><p class="et">Round complete</p><p>You went through all ${total} cards. ${t ? `${plural(t, 'card')} needed another try.` : 'You got every card on the first try.'}</p><div class="endb">${t ? `<button class="got" data-act="tricky">Review the ${t} tricky one${t === 1 ? '' : 's'}</button>` : ''}<button class="again" data-act="reshuffle">New round</button></div></div>`;
      return;
    }
    const i = order[pos];
    const c = cards[i];
    stage.innerHTML = `<div class="flash${rev ? ' rev' : ''}" id="flash"${rev ? '' : ' tabindex="0" role="button" aria-label="Show the answer"'}><p class="ftop">${fromHTML(c)}</p>${rev ? `<div class="ans">${prefs.front === 'pic' ? picHTML(c) : ''}${c.note ? `<p class="src">${esc(c.note)}</p>` : ''}${wordHTML(c, i, true)}${meanHTML(c)}${exHTML(c, i)}${prefs.pics && prefs.front !== 'pic' ? picHTML(c) : ''}${recSupported ? `<div class="foot">${recHTML(c)}<span class="tap">Record yourself and compare</span></div>` : ''}</div>` : `<div class="front">${frontHTML(c, i)}</div>`}</div>${rev ? `<div class="judge"><button class="again" data-act="again">Again</button><button class="got" data-act="got">Got it</button></div>` : '<div class="judge one"><button class="got" data-act="flip">Show answer</button></div>'}`;
  }

  const GRADES = [['Again', AGAIN, 'again'], ['Hard', HARD, 'hard'], ['Good', GOOD, 'got'], ['Easy', EASY, 'easy']];

  function renderReview(stage) {
    const left = order.length - pos;
    $('#prog', root).textContent = left ? `${plural(left, 'card')} to go${pos ? ` · ${pos} done` : ''}` : '';
    $('#pfill', root).style.width = order.length ? `${(pos / order.length) * 100}%` : '0';
    if (!left) {
      const { unseen } = reviewPlan();
      const next = upcoming();
      const more = unseen.length ? `<button class="got" data-act="more-new">Learn ${plural(Math.min(unseen.length, prefs.newPerDay || 10), 'new card')}</button>` : '';
      stage.innerHTML = pos
        ? `<div class="endbox"><p class="ebig" aria-hidden="true">🎉</p><p class="et">Done for now</p><p>You reviewed ${plural(pos, 'card')}${tricky.size ? `, and went over ${tricky.size} again until ${tricky.size === 1 ? 'it' : 'they'} stuck` : ''}. ${next}</p><div class="endb">${more}<button class="again" data-study="practise">Practise freely</button></div></div>`
        : `<div class="endbox"><p class="ebig" aria-hidden="true">🍵</p><p class="et">Nothing to review</p><p>${next || 'You have no cards waiting.'} ${unseen.length ? `${plural(unseen.length, 'card')} you haven't started yet.` : ''}</p><div class="endb">${more}<button class="again" data-study="practise">Practise freely</button></div></div>`;
      return;
    }
    const i = order[pos];
    const c = cards[i];
    if (onExercise() && showExercise(stage)) return;
    const st = stateOf(c);
    const tag = !st ? '<span class="stag new">New</span>' : st.ivl < 1 ? '<span class="stag">Learning</span>' : '';
    const waits = preview(st);
    stage.innerHTML = `<div class="flash${rev ? ' rev' : ''}" id="flash"${rev ? '' : ' tabindex="0" role="button" aria-label="Show the answer"'}><div class="fhead"><p class="ftop">${fromHTML(c)}</p>${tag}</div>${rev ? `<div class="ans">${prefs.front === 'pic' ? picHTML(c) : ''}${c.note ? `<p class="src">${esc(c.note)}</p>` : ''}${wordHTML(c, i, true)}${meanHTML(c)}${exHTML(c, i)}${prefs.pics && prefs.front !== 'pic' ? picHTML(c) : ''}${recSupported ? `<div class="foot">${recHTML(c)}<span class="tap">Record yourself and compare</span></div>` : ''}</div>` : `<div class="front">${frontHTML(c, i)}</div>`}</div>${rev
      ? `<div class="judge four">${GRADES.map(([name, g, cls], k) => `<button class="${cls}" data-grade="${g}" aria-label="${name}, see it again in ${waits[k]}"><b>${name}</b><small>${waits[k]}</small></button>`).join('')}</div>`
      : '<div class="judge one"><button class="got" data-act="flip">Show answer</button></div>'}`;
  }

  // ——— Exercises ———
  function renderDrill(stage) {
    const left = order.length - pos;
    $('#prog', root).textContent = !total ? '' : left ? `${got} of ${total} right · ${left} to go` : 'Round complete';
    $('#pfill', root).style.width = total ? `${(pos / order.length) * 100}%` : '0';
    if (!total) {
      stage.innerHTML = `<div class="endbox"><p class="et">No exercises here</p><p>Exercises are made from example sentences and pinyin. Add an example sentence to your cards, or pick ${elsewhere} or another exercise.</p></div>`;
      return;
    }
    if (!left) {
      const t = tricky.size;
      stage.innerHTML = `<div class="endbox"><p class="ebig" aria-hidden="true">${t ? '💪' : '🎉'}</p><p class="et">Round complete</p><p>${got} of ${total} right the first time.${t ? ` ${t === 1 ? 'One' : t} came back for another try.` : ''}</p><div class="endb"><button class="got" data-act="reshuffle">New round</button><button class="again" data-study="review">Back to review</button></div></div>`;
      return;
    }
    if (!showExercise(stage)) { exKind.delete(order[pos]); pos++; renderFlash(); }
  }

  /** Draw the exercise for the card on screen; false if the card can't make one. */
  function showExercise(stage) {
    const i = order[pos];
    if (!cur || cur.pos !== pos) {
      const ex = makeExercise(exKind.get(i), cards[i], pools.get(cards[i].did));
      cur = { pos, i, ex, picked: null, placed: [], done: false, ok: null };
    }
    if (!cur.ex) { exKind.delete(i); return false; }
    const c = cards[i];
    const { ex, done, ok, picked, placed } = cur;
    const sen = sentenceOf(c, ex.sent); // the example sentence this exercise was made from
    const choices = () => `<div class="choices">${ex.choices.map((ch, k) => `<button class="choice${done ? (ch === ex.answer ? ' ok' : k === picked ? ' no' : '') : ''}" data-pick="${k}"${done ? ' aria-disabled="true"' : ''}${ex.type === 'tones' ? '' : ' lang="zh-CN"'}><span class="kn" aria-hidden="true">${k + 1}</span>${esc(ch)}</button>`).join('')}</div>`;
    let body = '';
    if (ex.type === 'blank' || ex.type === 'listen') {
      // One blank per part: a pattern like 因为…所以… has two.
      const gap = (k) => (done ? `<b class="fillw${ok ? '' : ' no'}">${esc(ex.parts[k])}</b>` : '<span class="gapw">＿＿</span>');
      body = ex.type === 'listen' && !done
        ? `<div class="front"><button class="play big" data-say="${i}:${ex.sent === 'ex2' ? 's2' : 's'}" aria-label="Play the sentence">${ICON.play}</button><p class="tap">Listen, then pick the ${ex.parts.length > 1 ? 'pattern' : 'word'} you heard.</p></div>`
        : `<p class="exs" lang="zh-CN">${ex.segs.map((s, k) => esc(s) + (k < ex.parts.length ? gap(k) : '')).join('')}</p>${done ? '' : `<p class="tap">${sen.en ? esc(sen.en) : 'Pick the missing word.'}</p>`}`;
      body += choices();
    } else if (ex.type === 'tones') {
      body = `<div class="front"><div class="tword"><p class="fw" lang="zh-CN">${esc(c.zh)}</p>${noVoice() ? '' : `<button class="play" data-say="${i}:w" aria-label="Play ${esc(c.zh)}" title="Listen">${ICON.play}</button>`}</div>${c.en ? `<p class="en">${esc(c.en)}</p>` : ''}<p class="tap">${noVoice() ? 'Which pinyin is right?' : 'Listen, then pick the right pinyin.'}</p></div>${choices()}`;
    } else {
      body = `${sen.en ? `<p class="exen">${esc(sen.en)}</p>` : ''}<div class="wline${done ? (ok ? ' ok' : ' no') : ''}" lang="zh-CN" aria-label="Your sentence">${placed.map((t, k) => `<button class="wt" data-untile="${k}"${done ? ' aria-disabled="true"' : ''}>${esc(ex.tiles[t])}</button>`).join('')}${done ? esc(ex.end) : ''}</div><div class="wtiles" lang="zh-CN">${ex.tiles.map((t, k) => (placed.includes(k) ? '' : `<button class="wt" data-tile="${k}">${esc(t)}</button>`)).join('')}</div>${done ? '' : '<p class="tap">Tap the words in order. Tap a placed word to send it back.</p>'}`;
    }
    const verdict = done ? `<p class="verdict${ok ? '' : ' no'}">${ok ? `${ICON.check} Right` : picked === -1 ? 'Here it is' : 'Not quite'}</p>${wordHTML(c, i)}${ex.type === 'tones' ? '' : exHTML(c, i)}` : '';
    const tag = `<span class="stag">${NAMES[ex.type]}</span>`;
    stage.innerHTML = `<div class="flash exq"><div class="fhead"><p class="ftop">${fromHTML(c)}</p>${tag}</div>${body}${verdict ? `<div class="ans">${verdict}</div>` : ''}</div>${done
      ? '<div class="judge one"><button class="got" data-act="ex-next">Next</button></div>'
      : '<div class="judge one"><button class="again" data-act="ex-show">Show me</button></div>'}`;
    return true;
  }

  function exDone(ok, picked) {
    if (!cur || cur.done) return;
    cur.done = true; cur.ok = ok; cur.picked = picked;
    navigator.vibrate?.(ok ? 12 : [20, 40, 20]);
    renderFlash();
    const c = cards[cur.i];
    if (prefs.auto) speak(cur.ex.type === 'tones' || !c.ex ? c.zh : sentenceOf(c, cur.ex.sent).zh, null);
  }

  function exNext() {
    if (!cur?.done) return;
    const { i, ok } = cur;
    stopSpeech();
    if (reviewing()) {
      // An exercise grades itself: right is Good, wrong is Again (and it comes back as a flashcard).
      if (!ok) exKind.delete(i);
      rev = true; cur = null;
      grade(ok ? GOOD : AGAIN);
      return;
    }
    if (ok && !tricky.has(i)) got++;
    if (!ok && !tricky.has(i)) { tricky.add(i); order.splice(Math.min(pos + 4, order.length), 0, i); }
    pos++; cur = null;
    showCard();
  }

  /** Keep "12 to review" in the header and on the Review button current during a session. */
  function refreshDue() {
    const k = toReview(pickedDecks());
    const a = $('.count .due', root);
    if (a) { if (k) a.textContent = `${k} to review`; else a.closest('.duew').remove(); }
    if (mix && reviewing()) for (const d of decks) { const cn = $(`[data-mixd="${CSS.escape(d.id)}"] .cn`, root); if (cn) cn.textContent = toReview([d]); }
    const p = reviewPlan();
    const cn = $('[data-study="review"] .cn', root);
    if (cn) { const k = p.due.length + p.fresh.length; if (k) cn.textContent = k; else cn.remove(); }
  }

  function grade(g) {
    if (!rev || pos >= order.length) return;
    const i = order[pos];
    const c = cards[i];
    const before = stateOf(c);
    if (!before) countNew(c.did);
    const now = Date.now();
    const st = schedule(before, g, now);
    srs.get(c.did).set(c.zh, st);
    setSrs(c.did, c.zh, st);
    if (g >= GOOD) {
      if (!tricky.has(i) && !isLearned(c)) { markLearned(c, true); updateCount(); }
    } else tricky.add(i);
    // Still being learned: it comes back a few cards later in this session.
    refreshDue();
    if (st.due - now <= SOON) order.splice(Math.min(pos + (g === AGAIN ? 3 : 6), order.length), 0, i);
    pos++; rev = false;
    stopSpeech();
    stopRecording();
    showCard();
  }

  function showCard() {
    renderFlash();
    if (onExercise()) {
      if (prefs.auto && cur?.ex?.type === 'listen' && !cur.done) speak(sentenceOf(cards[order[pos]], cur.ex.sent).zh, $('.exq .big', root));
      if (prefs.auto && cur?.ex?.type === 'tones' && !cur.done) speak(cards[order[pos]].zh, $('.exq .tword .play', root));
      return;
    }
    if (prefs.auto && prefs.front === 'ear' && !rev && pos < order.length) speak(cards[order[pos]].zh, $('#flash .big', root));
  }

  function flip() {
    if (rev || pos >= order.length || onExercise()) return;
    rev = true;
    renderFlash();
    if (prefs.auto && prefs.front !== 'ear') speak(cards[order[pos]].zh, $('#flash [data-say$=":w"]', root));
  }

  function next(ok) {
    if (!rev || pos >= order.length) return;
    const i = order[pos];
    if (ok) {
      got++;
      if (!tricky.has(i) && !isLearned(cards[i])) { markLearned(cards[i], true); updateCount(); }
    } else {
      tricky.add(i);
      order.splice(Math.min(pos + 4, order.length), 0, i);
    }
    pos++; rev = false;
    stopSpeech();
    stopRecording();
    showCard();
  }

  function updateCount() {
    const el = $('.count .n', root);
    const all = counted();
    const n = all.filter(isLearned).length;
    if (el) el.textContent = `${n} of ${all.length} learned`;
    const m = $('.count .meter i', root);
    if (m) m.style.width = `${all.length ? (n / all.length) * 100 : 0}%`;
  }

  const keepScroll = (fn) => { const y = scrollY; fn(); scrollTo(0, y); };

  // Swipe a revealed card: right = Got it, left = Again. Vertical moves still scroll.
  let drag = null;
  let swipedAt = 0;
  const resetDrag = () => {
    if (!drag) return;
    drag.el.style.transform = '';
    drag.el.classList.remove('yes', 'no', 'dragging');
    drag = null;
  };
  function pointer(e) {
    if (mode !== 'cards') return;
    if (e.type === 'pointerdown') {
      const el = e.target.closest('#flash.rev');
      if (!el || e.target.closest('button') || e.button > 0) return;
      drag = { el, x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, moving: false };
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointercancel') { resetDrag(); return; }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (e.type === 'pointermove') {
      if (!drag.moving) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { resetDrag(); return; }
        if (Math.abs(dx) < 10) return;
        drag.moving = true;
        drag.el.classList.add('dragging');
        drag.el.setPointerCapture?.(e.pointerId);
      }
      drag.dx = dx;
      drag.el.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
      drag.el.classList.toggle('yes', dx > 70);
      drag.el.classList.toggle('no', dx < -70);
      return;
    }
    // pointerup
    const moved = drag.moving;
    const done = moved && Math.abs(dx) > 70;
    resetDrag();
    if (moved) swipedAt = Date.now(); // the click that follows a swipe must not flip the next card
    if (done) { navigator.vibrate?.(12); if (reviewing()) grade(dx > 0 ? GOOD : AGAIN); else next(dx > 0); }
  }

  async function choosePicture(i) {
    const c = cards[i];
    stopAll();
    const r = await pickPicture(c);
    if (!r) return;
    const d = structuredClone(deck);
    const target = d.topics[c.topic].cards.find((x) => x.zh === c.zh);
    if (!target) return;
    const old = target.pic;
    delete target.credit;
    try {
      if (r.remove) delete target.pic;
      else if (r.emoji) target.pic = r.emoji;
      else { target.pic = keepLocal(r.dataUrl); if (r.credit) target.credit = r.credit; }
      putDeck(d);
    } catch (e) { toast(e.message, 7000); return; }
    if (old !== target.pic) dropLocal(old);
    deck = getDeck(id);
    decks = [deck];
    load();
    keepScroll(render);
    toast(r.remove ? 'Picture removed.' : canSync() ? 'Picture added on this device. Tap “Save to GitHub” to keep it for good.' : 'Picture added on this device.');
  }

  async function toggleRecord(key) {
    if (recordingKey() === key) { stopRecording(); return; }
    stopSpeech();
    try { await startRecording(key, refreshRec); }
    catch { toast('The microphone is blocked. Allow it for this site in your browser settings, then try again.'); }
  }

  let offVoices = null;

  return {
    pointer,
    mount(el) {
      root = el;
      if (mode === 'cards') build();
      render();
      offVoices = onVoices(() => { const w = $('#warn', root); if (w) w.hidden = !noVoice(); });
      if (mode === 'cards') showCard();
    },
    leave() {
      stopAll();
      stopRecording();
      offVoices?.();
      drag = null;
      document.body.classList.remove('cards', 'nopy', 'noen');
    },
    async click(b) {
      if (b.dataset.say) {
        stopAll();
        const [i, k] = b.dataset.say.split(':');
        speak(sayText(cards[+i], k), b);
        return;
      }
      if (b.dataset.rec) return toggleRecord(b.dataset.rec);
      if (b.dataset.pic) return choosePicture(+b.dataset.pic);
      if (b.dataset.mine) { stopSpeech(); return playRecording(b.dataset.mine, b); }
      if (b.dataset.cat) {
        stopAll();
        cat = b.dataset.cat === 'all' ? 'all' : +b.dataset.cat;
        if (mode === 'cards') { build(); render(); showCard(); } else render();
        return;
      }
      if (b.dataset.mixd) {
        // Add a deck to the mix or leave it out; "All" brings every deck back.
        stopAll();
        const did = b.dataset.mixd;
        const off = did === 'all' ? [] : picked(did) ? [...prefs.mixOff, did] : prefs.mixOff.filter((x) => x !== did);
        prefs.mixOff = off.filter((x) => decks.some((d) => d.id === x));
        savePrefs(); build(); render(); showCard();
        return;
      }
      if (b.dataset.mark) {
        const c = cards[+b.dataset.mark];
        markLearned(c, !isLearned(c));
        keepScroll(render);
        return;
      }
      if (b.dataset.front) { prefs.front = b.dataset.front; savePrefs(); build(); render(); showCard(); return; }
      if (b.dataset.grade) { grade(+b.dataset.grade); return; }
      if (b.dataset.pick && cur && !cur.done) { const k = +b.dataset.pick; exDone(cur.ex.choices[k] === cur.ex.answer, k); return; }
      if (b.dataset.tile && cur && !cur.done) {
        cur.placed.push(+b.dataset.tile);
        if (cur.placed.length === cur.ex.tiles.length) exDone(cur.placed.map((k) => cur.ex.tiles[k]).join('') === cur.ex.answer, 0);
        else renderFlash();
        return;
      }
      if (b.dataset.untile && cur && !cur.done) { cur.placed.splice(+b.dataset.untile, 1); renderFlash(); return; }
      if (b.dataset.drill) { prefs.drill = b.dataset.drill; savePrefs(); build(); render(); showCard(); return; }
      if (b.dataset.study) {
        prefs.study = b.dataset.study; savePrefs();
        if (mode !== 'cards') { location.hash = `#/d/${encodeURIComponent(id)}/cards`; return; }
        build(); render(); showCard();
        return;
      }
      switch (b.dataset.act) {
        case 'say-title': stopAll(); speak(mix ? MIX_TITLE : deck.title, b); return;
        case 'list': case 'cards':
          location.hash = `#/d/${encodeURIComponent(id)}${b.dataset.act === 'cards' ? '/cards' : ''}`;
          return;
        case 'slow': prefs.slow = !prefs.slow; savePrefs(); b.setAttribute('aria-pressed', prefs.slow); return;
        case 'py': prefs.py = !prefs.py; savePrefs(); keepScroll(render); return;
        case 'en': prefs.en = !prefs.en; savePrefs(); keepScroll(render); return;
        case 'pics': prefs.pics = !prefs.pics; savePrefs(); keepScroll(render); return;
        case 'play-all':
          if (running) { stopAll(); return; }
          queue = visible().flatMap(([c, i]) => [[i, 'w'], ...(c.ex ? [[i, 's']] : []), ...(c.ex && c.ex2 ? [[i, 's2']] : [])]);
          qi = 0; running = true; setPlayAll(); step();
          return;
        case 'skip': prefs.skip = !prefs.skip; savePrefs(); build(); render(); showCard(); return;
        case 'auto': prefs.auto = !prefs.auto; savePrefs(); b.setAttribute('aria-pressed', prefs.auto); return;
        case 'reshuffle': build(); showCard(); return;
        case 'tricky': build(tricky); showCard(); return;
        case 'ex-show': exDone(false, -1); return;
        case 'ex-next': exNext(); return;
        case 'more-new': extraNew += prefs.newPerDay || 10; build(); render(); showCard(); return;
        case 'flip': flip(); return;
        case 'again': next(false); return;
        case 'got': next(true); return;
        case 'push':
          b.disabled = true; b.textContent = 'Saving…';
          try { await pushDeck(deck); toast('Saved to GitHub. The site rebuilds in about a minute.'); }
          catch (e) { toast(e.message, 7000); }
          keepScroll(render);
          return;
      }
    },
    tap(e) {
      if (Date.now() - swipedAt < 400) return;
      if (e.target.closest('#flash') && !e.target.closest('button')) flip();
    },
    key(e) {
      if (mode !== 'cards' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, dialog')) return;
      const k = e.key;
      const onBtn = e.target.tagName === 'BUTTON';
      if (onExercise() && cur) {
        if (!cur.done && /^[1-4]$/.test(k) && cur.ex.choices?.[+k - 1] !== undefined) { exDone(cur.ex.choices[+k - 1] === cur.ex.answer, +k - 1); return; }
        if (cur.done && k === 'Enter' && !onBtn) { e.preventDefault(); exNext(); }
        return;
      }
      if ((k === ' ' || k === 'Enter') && !onBtn && !rev && pos < order.length) { e.preventDefault(); flip(); return; }
      if (!rev) return;
      if (reviewing()) {
        const g = { 1: AGAIN, 2: HARD, 3: GOOD, 4: EASY, ArrowLeft: AGAIN, ArrowRight: GOOD }[k];
        if (g) grade(g);
        return;
      }
      if (k === '1' || k === 'ArrowLeft') next(false);
      else if (k === '2' || k === 'ArrowRight') next(true);
    },
  };
}

function missing() {
  return {
    mount(el) {
      el.innerHTML = `<header class="hero slim"><div class="wrap"><a class="back" href="#/">← All decks</a><h1 class="ht">Deck not found</h1></div></header><main class="wrap"><p class="lead">This deck isn't here. It may have been deleted, or the site is still rebuilding after it was saved.</p></main>`;
    },
  };
}
