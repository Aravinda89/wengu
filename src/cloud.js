// Progress sync between devices, through progress.json on the "progress" branch of
// the deck repo. That branch has nothing else on it, and the site is built only
// from main, so syncing never rebuilds the site.
//
//  - On opening the app, and on coming back to it, pull and merge (merge.js).
//  - After a review, push a little later; on leaving the app, push at once.
//  - Offline, everything works as before; the next sync catches up.

import { getText, newBranchWith, putText, ready } from './github.js';
import { emptyDoc, mergeProgress, sameProgress } from './merge.js';
import { cloud, dayKey, exportProgress, github, importProgress, onProgress, saveCloud } from './store.js';

const BRANCH = 'progress';
const FILE = 'progress.json';
const LATER = 15_000; // push this long after the last change
const STALE = 60_000; // on coming back, pull if the last sync is older than this

export const syncOn = () => !!cloud().on && ready(github());

let running = null;
let dirty = 0; // changes not yet pushed
let timer = 0;
let known = null; // { doc, sha } as last seen on GitHub
let onChanged = () => {};

const toText = (doc) => `${JSON.stringify({ ...doc, updated: new Date().toISOString() }, null, 1)}\n`;
const say = () => dispatchEvent(new CustomEvent('wengu-sync'));

/** Pull, merge and push. Resolves to true if this device's progress changed. */
export function syncNow() {
  if (!syncOn()) return Promise.resolve(false);
  running ??= run().finally(() => { running = null; });
  return running;
}

async function run() {
  const cfg = github();
  const seen = dirty;
  let localChanged = false;
  try {
    for (let attempt = 0; ; attempt++) {
      const remote = await getText(cfg, FILE, BRANCH);
      let rdoc = emptyDoc();
      if (remote) { try { rdoc = JSON.parse(remote.text); } catch { /* broken file: overwritten below */ } }
      // Merge with progress as it is now: a card graded during the download must not be lost.
      const local = exportProgress();
      const merged = mergeProgress(local, rdoc, dayKey());
      if (!sameProgress(merged, local)) { importProgress(merged); localChanged = true; }
      if (remote && sameProgress(merged, rdoc)) { known = { doc: merged, sha: remote.sha }; break; }
      try {
        const sha = remote
          ? await putText(cfg, FILE, toText(merged), 'Sync progress', BRANCH, remote.sha)
          : (await newBranchWith(cfg, BRANCH, FILE, toText(merged), 'Progress, synced from wengu'))
            ?? await putText(cfg, FILE, toText(merged), 'Sync progress', BRANCH, null);
        known = { doc: merged, sha };
        break;
      } catch (e) {
        // Another device wrote in between: read it again and merge once more.
        if ((e.status === 409 || e.status === 422) && attempt < 3) continue;
        throw e;
      }
    }
    if (dirty === seen) dirty = 0;
    saveCloud({ last: Date.now(), error: '' });
  } catch (e) {
    saveCloud({ error: e.message || 'Sync failed.' });
  }
  say();
  if (localChanged) onChanged();
  return localChanged;
}

/** Leaving the app: push what changed in one request, which the browser finishes even as the page goes. */
function flush() {
  if (!syncOn() || !dirty || running) return;
  clearTimeout(timer);
  if (!known) { syncNow(); return; }
  const merged = mergeProgress(exportProgress(), known.doc, dayKey());
  const text = toText(merged);
  const seen = dirty;
  putText(github(), FILE, text, 'Sync progress', BRANCH, known.sha, { keepalive: text.length < 40_000 })
    .then((sha) => { known = { doc: merged, sha }; if (dirty === seen) dirty = 0; saveCloud({ last: Date.now(), error: '' }); say(); })
    .catch(() => { known = null; }); // pulled and merged properly next time
}

/** Start syncing; `changed` is called when progress from another device arrives. */
export function startSync(changed) {
  onChanged = changed;
  onProgress(() => {
    dirty++;
    clearTimeout(timer);
    if (syncOn()) timer = setTimeout(syncNow, LATER);
  });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
    else if (Date.now() - (cloud().last || 0) > STALE || dirty) syncNow();
  });
  addEventListener('pagehide', flush);
  addEventListener('online', () => syncNow());
  syncNow();
}
