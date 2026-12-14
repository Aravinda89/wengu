import './style.css';
import { $ } from './util.js';
import { loadSaved } from './recorder.js';
import { homeView } from './views/home.js';
import { deckView } from './views/deck.js';
import { editorView } from './views/editor.js';
import { settingsView } from './views/settings.js';

// Routes: #/ · #/d/<id> · #/d/<id>/cards · #/new · #/edit/<id> · #/settings
const app = $('#app');
let view = null;

function route() {
  view?.leave?.();
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (a === 'd' && b) view = deckView(b, c === 'cards' ? 'cards' : 'list');
  else if (a === 'new') view = editorView(null);
  else if (a === 'edit' && b) view = editorView(b);
  else if (a === 'settings') view = settingsView();
  else view = homeView();
  view.mount(app);
  scrollTo(0, 0);
}

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && view?.click) { if (b.type !== 'submit') e.preventDefault(); view.click(b, e); return; }
  view?.tap?.(e);
});
app.addEventListener('input', (e) => view?.input?.(e));
app.addEventListener('submit', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => view?.key?.(e));
addEventListener('hashchange', route);

loadSaved().finally(route);
