// Card pictures: show them, keep new ones on this device until the deck is
// saved to GitHub, and shrink every picture before it is kept.
//
// card.pic is one of
//   pics/<deck>/<name>.jpg   a file in public/pics/, served with the site
//   local:<id>               a picture on this device only (localStorage)
//   🍲                       an emoji

import { PIC_FILE, PIC_LOCAL, isEmoji } from './format.js';
import { esc } from './util.js';

const KEY = 'wengu.pic.';

/** The data: URL of a picture kept on this device, or ''. */
export function localPic(pic) {
  if (!PIC_LOCAL.test(pic || '')) return '';
  try {
    const v = localStorage.getItem(KEY + pic.slice(6)) || '';
    return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '';
  } catch { return ''; }
}

/** Keep a data: URL on this device; returns the card's pic value. */
export function keepLocal(dataUrl) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
  try { localStorage.setItem(KEY + id, dataUrl); }
  catch { throw new Error('This device has no room for more pictures. Save the deck to GitHub first, then add more.'); }
  return `local:${id}`;
}

export function dropLocal(pic) {
  if (PIC_LOCAL.test(pic || '')) try { localStorage.removeItem(KEY + pic.slice(6)); } catch { /* ignore */ }
}

/** Where an <img> can load the picture from, or '' for emoji and missing pictures. */
export function picSrc(pic) {
  if (PIC_FILE.test(pic || '')) return pic;
  return localPic(pic);
}

/** Does this card have a picture that can be shown here? */
export const hasPic = (c) => !!c.pic && (isEmoji(c.pic) || !!picSrc(c.pic));

const SOURCES = { 'commons.wikimedia.org': 'Wikimedia Commons', 'www.flickr.com': 'Flickr', 'flickr.com': 'Flickr', 'openverse.org': 'Openverse' };

/** "Author · CC BY 3.0 · https://…" → small credit line, with the last part as a link. */
export function creditHTML(credit) {
  if (!credit) return '';
  const parts = credit.split(' · ').map((s) => s.trim()).filter(Boolean);
  let link = '';
  const last = parts[parts.length - 1] || '';
  if (/^https:\/\/[^\s"'<>]+$/.test(last)) {
    parts.pop();
    let host = '';
    try { host = new URL(last).hostname; } catch { /* not a URL */ }
    if (host) link = `<a href="${esc(last)}" target="_blank" rel="noopener noreferrer">${esc(SOURCES[host] || host.replace(/^www\./, ''))}</a>`;
  }
  const text = parts.map(esc).join(' · ');
  return `<p class="credit">Photo: ${text}${text && link ? ' · ' : ''}${link}</p>`;
}

/** The picture block at the top of a card. */
export function picHTML(c, { credit = true } = {}) {
  if (!c.pic) return '';
  if (isEmoji(c.pic)) return `<div class="pic emo" role="img" aria-label="${esc(c.en || c.zh)}">${esc(c.pic)}</div>`;
  const src = picSrc(c.pic);
  if (!src) return '';
  return `<figure class="pic"><img src="${esc(src)}" alt="${esc(c.en || c.zh)}" loading="lazy" decoding="async"></figure>${credit ? creditHTML(c.credit) : ''}`;
}

/**
 * Any image (a File or Blob) → a small JPEG data: URL, at most 720 px wide.
 * Drawing onto a canvas also drops the photo's hidden data, such as GPS.
 */
export async function shrink(blob, max = 720) {
  if (!/^image\//.test(blob.type || 'image/')) throw new Error('That file is not a picture.');
  const img = await createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(() => { throw new Error('That picture could not be opened.'); });
  const scale = Math.min(1, max / Math.max(img.width, img.height * 4 / 3));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  img.close?.();
  let q = 0.8;
  let url = canvas.toDataURL('image/jpeg', q);
  while (url.length > 110_000 && q > 0.45) { q -= 0.1; url = canvas.toDataURL('image/jpeg', q); }
  return url;
}
