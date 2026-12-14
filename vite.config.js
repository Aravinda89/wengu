import { defineConfig } from 'vite';

// GitHub Pages can't send security headers, so the policy goes in a <meta> tag.
// It is added to the build only: the dev server needs inline styles and a websocket.
//  - scripts only from this site, so injected text can never run
//  - network only to GitHub's API (Save to GitHub) and the two free picture
//    libraries (Find a picture); the token is only ever sent to api.github.com
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: https://upload.wikimedia.org https://thumb.wikimedia.org https://api.openverse.org",
  "media-src 'self' blob:",
  "connect-src 'self' https://api.github.com https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org https://api.openverse.org",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const securityMeta = {
  name: 'security-meta',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
};

export default defineConfig({
  base: '/wengu/',
  plugins: [securityMeta],
  server: { host: true },
  test: {
    include: ['tests/**/*.test.js'],
  },
});
