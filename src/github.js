// Save deck files straight into the GitHub repo with the contents API.
// Each save is one commit; GitHub Actions then rebuilds the site.

const API = 'https://api.github.com';

/** On <owner>.github.io/<repo>/ the repo can be read from the address. */
export function detectRepo() {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (!m) return {};
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return { owner: m[1], repo: repo || `${m[1]}.github.io` };
}

export const ready = (cfg) => !!(cfg.owner && cfg.repo && cfg.token);

// GitHub user and repository names: letters, digits, - _ and . only.
const NAME = /^[A-Za-z0-9_.-]{1,100}$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,200}$/;

/** A problem with the settings, in words, or '' when they look right. */
export function checkSettings(cfg) {
  if (!NAME.test(cfg.owner || '')) return 'The GitHub user name can only have letters, digits, - and _.';
  if (!NAME.test(cfg.repo || '') || /^\.+$/.test(cfg.repo)) return 'The repository name can only have letters, digits, - _ and .';
  if (!BRANCH.test(cfg.branch || 'main') || (cfg.branch || '').includes('..')) return 'That branch name is not valid.';
  const t = cfg.token || '';
  if (t && !/^(github_pat_|ghp_|gho_|ghu_)[A-Za-z0-9_]{20,}$/.test(t)) return "That doesn't look like a GitHub token. It starts with github_pat_.";
  return '';
}

/** Classic tokens (ghp_) can reach every repo you own; fine-grained ones (github_pat_) only the repos you pick. */
export const isClassicToken = (t = '') => /^(ghp_|gho_|ghu_)/.test(t);

class GitHubError extends Error {
  constructor(message, status = 0) { super(message); this.status = status; }
}

async function call(cfg, path, { method = 'GET', body, keepalive = false } = {}) {
  const problem = checkSettings(cfg);
  if (problem) throw new GitHubError(problem);
  const res = await fetch(`${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body && JSON.stringify(body),
    keepalive,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  }).catch(() => { throw new GitHubError('Could not reach GitHub. Check your connection.'); });
  if (res.status === 404 && method === 'GET') return null;
  if (!res.ok) {
    const msg = (await res.json().catch(() => ({}))).message || res.statusText;
    if (res.status === 401) throw new GitHubError('GitHub did not accept the token. It may have expired: make a new one in Settings.', 401);
    if (res.status === 403 || res.status === 404) throw new GitHubError(`No permission to write to ${cfg.owner}/${cfg.repo}. The token needs this repository with "Contents: Read and write".`, res.status);
    if (res.status === 409) throw new GitHubError('The file changed on GitHub at the same moment. Please try again.', 409);
    throw new GitHubError(`GitHub said: ${msg}`, res.status);
  }
  return res.status === 204 ? {} : res.json();
}

const base64 = (text) => {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
};

const branch = (cfg) => cfg.branch || 'main';
const shaOf = async (cfg, path) => (await call(cfg, `/contents/${path}?ref=${encodeURIComponent(branch(cfg))}`))?.sha ?? null;

/** Create or update a file from base64 content; returns true. */
export async function putBase64(cfg, path, content, message) {
  const sha = await shaOf(cfg, path);
  await call(cfg, `/contents/${path}`, {
    method: 'PUT',
    body: { message, content, branch: branch(cfg), ...(sha ? { sha } : {}) },
  });
  return true;
}

/** Create or update a text file; returns true. */
export const putFile = (cfg, path, text, message) => putBase64(cfg, path, base64(text), message);

export async function deleteFile(cfg, path, message) {
  const sha = await shaOf(cfg, path);
  if (!sha) return false;
  await call(cfg, `/contents/${path}`, { method: 'DELETE', body: { message, sha, branch: branch(cfg) } });
  return true;
}

const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)));

/** A text file on a branch: { text, sha }, or null if the file or the branch isn't there. */
export async function getText(cfg, path, ref) {
  const f = await call(cfg, `/contents/${path}?ref=${encodeURIComponent(ref)}`);
  if (!f || typeof f.content !== 'string') return null;
  return { text: fromBase64(f.content), sha: f.sha };
}

/** Write a text file on a branch, replacing the version `sha` (none for a new file). Returns the new sha. */
export async function putText(cfg, path, text, message, ref, sha, { keepalive = false } = {}) {
  const res = await call(cfg, `/contents/${path}`, {
    method: 'PUT',
    body: { message, content: base64(text), branch: ref, ...(sha ? { sha } : {}) },
    keepalive,
  });
  return res.content?.sha ?? null;
}

/**
 * A new branch holding just this one file, with no history shared with main.
 * Returns the file's sha, or null if the branch is already there.
 */
export async function newBranchWith(cfg, ref, path, text, message) {
  const tree = await call(cfg, '/git/trees', { method: 'POST', body: { tree: [{ path, mode: '100644', type: 'blob', content: text }] } });
  const commit = await call(cfg, '/git/commits', { method: 'POST', body: { message, tree: tree.sha, parents: [] } });
  try {
    await call(cfg, '/git/refs', { method: 'POST', body: { ref: `refs/heads/${ref}`, sha: commit.sha } });
  } catch (e) {
    if (e.status === 422) return null;
    throw e;
  }
  return tree.tree?.find((t) => t.path === path)?.sha ?? null;
}

/** Check the token can see the repo and push to it. */
export async function checkAccess(cfg) {
  const repo = await call(cfg, '');
  if (!repo) throw new GitHubError(`Can't find ${cfg.owner}/${cfg.repo}, or the token isn't allowed to see it.`);
  if (repo.permissions && !repo.permissions.push) throw new GitHubError('The token can read this repo but not write to it. Give it "Contents: Read and write".');
  return repo.full_name;
}
