// Settings: the GitHub repo and token used by "Save to GitHub" and by progress sync.

import { $, esc, toast } from '../util.js';
import { cloud, github, prefs, saveCloud, saveGithub, savePrefs } from '../store.js';
import { checkAccess, checkSettings, detectRepo, isClassicToken, ready } from '../github.js';
import { syncNow, syncOn } from '../cloud.js';
import { noVoice, ttsSupported } from '../speech.js';
import { recSupported } from '../recorder.js';

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** Where sync stands on this device, in a few words. */
function syncStatus() {
  const c = cloud();
  if (!c.on) return 'Off on this device.';
  if (c.error) return `Couldn't sync: ${c.error}`;
  return c.last ? `On. Last synced ${ago(c.last)}.` : 'On. Not synced yet.';
}

async function sync(b) {
  if (b) { b.disabled = true; b.textContent = 'Syncing…'; }
  const changed = await syncNow();
  if (b?.isConnected) { b.disabled = false; b.textContent = 'Sync now'; }
  const c = cloud();
  if (c.error) toast(`Couldn't sync: ${c.error}`, 8000);
  else toast(changed ? 'Synced. Progress from your other devices is here.' : 'Synced. Everything is up to date.');
}

export function settingsView() {
  let root;
  const showStatus = () => { const p = $('#syncst', root); if (p) { p.textContent = syncStatus(); p.classList.toggle('err', !!cloud().error && !!cloud().on); } };
  const form = () => $('#gh', root);

  // The saved token is never put back into the page; an empty field keeps it.
  function readForm() {
    const f = form().elements;
    return {
      owner: f.owner.value.trim(),
      repo: f.repo.value.trim(),
      branch: f.branch.value.trim() || 'main',
      token: f.token.value.trim() || github().token || '',
    };
  }

  return {
    mount(el) {
      root = el;
      const cfg = { branch: 'main', ...detectRepo(), ...github() };
      const voice = !ttsSupported ? 'This browser cannot speak.' : noVoice() ? 'No Chinese voice found. Add a Chinese (Mandarin) voice in your device\'s text-to-speech settings.' : 'A Chinese voice is ready.';
      root.innerHTML = `
<header class="hero slim">
  <div class="wrap">
    <a class="back" href="#/">← All decks</a>
    <h1 class="ht">Settings</h1>
  </div>
</header>
<main class="wrap set">
  <section>
    <h2>Save to GitHub</h2>
    <p>Decks you save go into the <code>decks</code> folder of your repo as one commit each, and the site rebuilds by itself in about a minute. This needs a GitHub token, made once on each device you use.</p>
    <ol class="steps">
      <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">new fine-grained token</a> on GitHub.</li>
      <li>Name it <b>wengu</b> and choose when it expires.</li>
      <li><b>Repository access:</b> Only select repositories → your <b>${esc(cfg.repo || 'wengu')}</b> repo.</li>
      <li><b>Permissions:</b> Repository permissions → <b>Contents</b> → Read and write. Nothing else.</li>
      <li>Generate the token, copy it, and paste it below.</li>
    </ol>
    <form id="gh" class="fields" autocomplete="off">
      <label>GitHub user<input name="owner" value="${esc(cfg.owner || '')}" placeholder="your-username" autocapitalize="off" spellcheck="false"></label>
      <label>Repository<input name="repo" value="${esc(cfg.repo || '')}" placeholder="wengu" autocapitalize="off" spellcheck="false"></label>
      <label>Branch<input name="branch" value="${esc(cfg.branch || 'main')}" autocapitalize="off" spellcheck="false"></label>
      <label>Token<input name="token" type="password" placeholder="${cfg.token ? 'Saved. Paste a new one to replace it' : 'github_pat_…'}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    </form>
    <div class="savebar">
      <button type="button" class="got" data-act="save">Save and test</button>
      <button type="button" class="again" data-act="forget">Forget the token</button>
    </div>
    <p class="fine">The token is kept only in this browser and is sent only to GitHub. Because it can change only this one repo, a leaked token could not touch anything else, and you can revoke it on GitHub at any time.</p>
  </section>
  <section>
    <h2>Sync progress</h2>
    <p>Keep learned words and review times the same on your phone and computer. Each device sends its progress to <code>progress.json</code> on a separate <b>progress</b> branch of your repo, and picks up what the others sent. The site doesn't rebuild.</p>
    ${ready(cfg) ? `<div class="savebar">
      <button type="button" class="vt" data-act="sync-on" aria-pressed="${!!cloud().on}">Sync this device</button>
      ${cloud().on ? '<button type="button" class="again" data-act="sync-now">Sync now</button>' : ''}
    </div>
    <p class="syncst" id="syncst" role="status"></p>` : '<p class="fine"><b>First add your GitHub token above.</b> Do this on each device, with the same repository.</p>'}
    <p class="fine">It syncs when you open the app or come back to it, shortly after you review, and when you leave. If two devices changed the same card, the latest change wins. If your repo is public, which GitHub Pages on a free account needs, anyone can open this file and see which words you have learned and when you reviewed them.</p>
  </section>
  <section>
    <h2>Review</h2>
    <p>Each review brings in a few cards you haven't started yet, on top of the ones that are due. Fewer new cards a day keeps reviews short later on.</p>
    <div class="fields">
      <label>New cards a day, per deck<input id="newPerDay" type="number" inputmode="numeric" min="0" max="100" step="1" value="${prefs.newPerDay}"></label>
    </div>
  </section>
  <section>
    <h2>This device</h2>
    <ul class="plain">
      <li><b>Voice:</b> ${voice}</li>
      <li><b>Recording yourself:</b> ${recSupported ? 'Works here. Recordings stay on this device.' : 'Not supported in this browser.'}</li>
      <li><b>Progress</b> (learned words and when each card is due for review) is saved in this browser${syncOn() ? ', and synced through GitHub' : ''}.</li>
    </ul>
  </section>
</main>`;
      showStatus();
      removeEventListener('wengu-sync', showStatus);
      addEventListener('wengu-sync', showStatus);
    },
    leave() { removeEventListener('wengu-sync', showStatus); },
    input(e) {
      if (e.target.id !== 'newPerDay') return;
      const n = Math.round(Number(e.target.value));
      if (Number.isFinite(n) && n >= 0 && n <= 100) { prefs.newPerDay = n; savePrefs(); }
    },
    async click(b) {
      if (b.dataset.act === 'sync-on') {
        const on = !cloud().on;
        saveCloud({ on, error: '' });
        this.mount(root);
        if (on) await sync($('[data-act="sync-now"]', root));
        return;
      }
      if (b.dataset.act === 'sync-now') { await sync(b); return; }
      if (b.dataset.act === 'forget') {
        saveGithub({ ...readForm(), token: '' });
        this.mount(root);
        toast('Token removed from this browser.');
        return;
      }
      if (b.dataset.act === 'save') {
        const cfg = readForm();
        const problem = checkSettings(cfg);
        if (problem) { toast(problem, 6000); return; }
        if (!cfg.owner || !cfg.repo || !cfg.token) { saveGithub(cfg); toast('Saved. Fill in the user, repository and token to save decks to GitHub.'); return; }
        b.disabled = true;
        b.textContent = 'Testing…';
        try {
          const name = await checkAccess(cfg);
          saveGithub(cfg);
          this.mount(root);
          toast(isClassicToken(cfg.token)
            ? `Connected to ${name}. This is a classic token, which can change every repo you own. A fine-grained token for only this repo is safer.`
            : `Connected to ${name}. “Save to GitHub” is ready.`, 8000);
        } catch (e) {
          toast(`${e.message} The token was not saved.`, 8000);
          b.disabled = false;
          b.textContent = 'Save and test';
        }
      }
    },
  };
}
