// "Find a picture": search free-licence pictures on Wikimedia Commons and
// Openverse, or take your own photo, or type an emoji.
// Resolves with { dataUrl, credit }, { emoji }, { remove: true } or null.

import { isEmoji } from './format.js';
import { shrink } from './pics.js';
import { esc } from './util.js';

const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const OPENVERSE = 'https://api.openverse.org/v1/images/';
// Only these hosts may serve the pictures we show or download.
const SAFE_IMG = /^https:\/\/((upload|thumb)\.wikimedia\.org|api\.openverse\.org)\//;
const opts = { credentials: 'omit', referrerPolicy: 'no-referrer' };

const plain = (html = '') => {
  const text = new DOMParser().parseFromString(String(html), 'text/html').body.textContent || '';
  return text.replace(/\s+/g, ' ').trim().slice(0, 80);
};

async function searchCommons(q) {
  const url = `${COMMONS}?${new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: '12',
    gsrsearch: `${q} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '330',
    iiextmetadatafilter: 'Artist|LicenseShortName',
  })}`;
  const res = await fetch(url, opts);
  if (!res.ok) return [];
  const pages = Object.values((await res.json()).query?.pages || {}).sort((a, b) => a.index - b.index);
  return pages.flatMap((p) => {
    const i = p.imageinfo?.[0];
    if (!i || !/^image\/(jpeg|png|webp)$/.test(i.mime) || !SAFE_IMG.test(i.thumburl || '')) return [];
    const full = i.width > 960 && i.thumburl.includes('/330px-') ? i.thumburl.replace('/330px-', '/960px-') : i.url;
    if (!SAFE_IMG.test(full)) return [];
    const by = plain(i.extmetadata?.Artist?.value) || 'Unknown';
    const lic = plain(i.extmetadata?.LicenseShortName?.value) || 'see source';
    return [{ key: `c:${p.title}`, thumb: i.thumburl, full, by, lic, credit: `${by} · ${lic} · ${i.descriptionurl}` }];
  });
}

const OV_LICENSE = { cc0: 'CC0', pdm: 'Public domain' };
async function searchOpenverse(q) {
  // No "NoDerivatives" licences: the app crops and shrinks every picture.
  const url = `${OPENVERSE}?${new URLSearchParams({ q, page_size: '12', mature: 'false', license: 'by,by-sa,cc0,pdm,by-nc,by-nc-sa' })}`;
  const res = await fetch(url, opts);
  if (!res.ok) return [];
  return ((await res.json()).results || []).flatMap((r) => {
    if (!/^[0-9a-f-]{36}$/.test(r.id || '') || !/^https:\/\/[^\s"'<>]+$/.test(r.foreign_landing_url || '')) return [];
    const thumb = `${OPENVERSE}${r.id}/thumb/`;
    const by = plain(r.creator) || 'Unknown';
    const lic = OV_LICENSE[r.license] || `CC ${String(r.license || '').toUpperCase()} ${r.license_version || ''}`.trim();
    return [{ key: `o:${r.id}`, thumb, full: thumb, by, lic, credit: `${by} · ${lic} · ${r.foreign_landing_url}` }];
  });
}

let dialog = null;

export function pickPicture(card) {
  dialog?.close();
  dialog = document.createElement('dialog');
  dialog.className = 'picker';
  dialog.setAttribute('aria-label', `Picture for ${card.zh}`);
  dialog.innerHTML = `
<div class="phead"><p class="pt"><span lang="zh-CN">${esc(card.zh)}</span> <span class="en">${esc(card.en)}</span></p><button class="x" data-p="close" aria-label="Close">×</button></div>
<form class="psearch" role="search"><input type="search" name="q" value="${esc(card.en || card.zh)}" aria-label="Search for a picture" enterkeyhint="search"><button class="got">Search</button></form>
<p class="pnote">Free-licence pictures from Wikimedia Commons and Openverse. The photographer is credited on the card.</p>
<div class="pgrid" aria-live="polite"></div>
<div class="pfoot">
  <label class="pbtn"><input type="file" accept="image/*" hidden>Your own photo</label>
  <form class="pemo"><input name="e" placeholder="🍲" maxlength="16" aria-label="Or an emoji"><button class="pbtn">Use emoji</button></form>
  ${card.pic ? '<button class="pbtn" data-p="remove">Remove picture</button>' : ''}
</div>`;
  document.body.append(dialog);
  const grid = dialog.querySelector('.pgrid');
  let results = [];

  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); dialog.close(); };
    dialog.addEventListener('close', () => { if (!done) { done = true; resolve(null); } dialog.remove(); });

    async function search(q) {
      q = q.trim();
      if (!q) return;
      grid.innerHTML = '<p class="pmsg">Searching…</p>';
      const tries = [searchCommons(q), searchOpenverse(q)];
      // The Chinese word finds the exact dish or thing now and then, so it comes after the English results.
      if (card.zh && q !== card.zh && [...card.zh].length <= 6) tries.push(searchCommons(card.zh));
      const lists = await Promise.all(tries.map((p) => p.catch(() => [])));
      const seen = new Set();
      results = lists.flat().filter((r) => !seen.has(r.key) && seen.add(r.key)).slice(0, 30);
      grid.innerHTML = results.length
        ? results.map((r, i) => `<button class="pres" data-i="${i}" aria-label="Use this picture, by ${esc(r.by)}"><img src="${esc(r.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(r.by)} · ${esc(r.lic)}</span></button>`).join('')
        : '<p class="pmsg">Nothing found. Try other words, such as the name of the dish or thing in English.</p>';
    }

    async function use(r) {
      grid.innerHTML = '<p class="pmsg">Getting the picture…</p>';
      try {
        const res = await fetch(r.full, opts);
        if (!res.ok) throw new Error();
        finish({ dataUrl: await shrink(await res.blob()), credit: r.credit });
      } catch {
        grid.innerHTML = '<p class="pmsg">That picture could not be downloaded. Please pick another.</p>';
      }
    }

    dialog.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target === dialog) { finish(null); return; } // tap on the backdrop
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.p === 'close') finish(null);
      else if (b.dataset.p === 'remove') finish({ remove: true });
      else if (b.dataset.i) use(results[+b.dataset.i]);
    });
    dialog.addEventListener('submit', (e) => {
      e.preventDefault();
      if (e.target.classList.contains('psearch')) search(e.target.q.value);
      else {
        const v = e.target.e.value.trim();
        if (isEmoji(v)) finish({ emoji: v });
        else e.target.e.setCustomValidity('Type one emoji, such as 🍲'), e.target.e.reportValidity(), e.target.e.setCustomValidity('');
      }
    });
    dialog.addEventListener('keydown', (e) => e.stopPropagation());
    dialog.querySelector('input[type=file]').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      grid.innerHTML = '<p class="pmsg">Shrinking your photo…</p>';
      try { finish({ dataUrl: await shrink(f), credit: '' }); }
      catch (err) { grid.innerHTML = `<p class="pmsg">${esc(err.message)}</p>`; }
    });

    dialog.showModal();
    search(card.en || card.zh);
  });
}
