import './style.css';
import { $ } from './util.js';
import { loadSaved } from './recorder.js';
import { homeView } from './views/home.js';
import { deckView, mixView } from './views/deck.js';
import { editorView } from './views/editor.js';
import { settingsView } from './views/settings.js';
import { startSync } from './cloud.js';

// Routes: #/ · #/d/<id> · #/d/<id>/cards · #/d/<id>/review · #/mix · #/mix/review · #/new · #/edit/<id> · #/settings
const app = $('#app');
let view = null;

const decode = (s) => { try { return decodeURIComponent(s); } catch { return ''; } };

function route() {
  view?.leave?.();
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/').map(decode);
  if (a === 'd' && b) view = deckView(b, c === 'cards' || c === 'review' ? 'cards' : 'list', c === 'review');
  else if (a === 'mix') view = mixView(b === 'review');
  else if (a === 'new') view = editorView(null);
  else if (a === 'edit' && b) view = editorView(b);
  else if (a === 'settings') view = settingsView();
  else view = homeView();
  view.mount(app);
  scrollTo(0, 0);
}

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { if (!b.disabled) view?.click?.(b, e); return; }
  view?.tap?.(e);
});
// Swipes on flashcards.
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  app.addEventListener(type, (e) => view?.pointer?.(e));
}
app.addEventListener('input', (e) => view?.input?.(e));
app.addEventListener('submit', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => view?.key?.(e));
// A picture that can't load (say, just saved and the site is still rebuilding) is hidden.
document.addEventListener('error', (e) => { if (e.target.matches?.('.pic img')) e.target.closest('.pic').classList.add('broken'); }, true);
addEventListener('hashchange', route);

// Don't run inside someone else's frame, where clicks could be hijacked.
if (window.top !== window.self) {
  app.innerHTML = '<main class="wrap"><p class="lead">温故 opens in its own window.</p></main>';
  const a = Object.assign(document.createElement('a'), { href: location.href, target: '_blank', rel: 'noopener', textContent: 'Open 温故' });
  app.querySelector('main').append(a);
} else {
  loadSaved().finally(() => {
    route();
    // Progress from another device: redraw the deck list or word list, keeping the scroll.
    // A flashcard round or an edit in progress is left alone; it reads the new progress when it next starts.
    startSync(() => {
      const [a, , c] = location.hash.replace(/^#\/?/, '').split('/');
      if (a && !(a === 'd' && !c)) return;
      const y = scrollY;
      route();
      scrollTo(0, y);
    });
  });
}
