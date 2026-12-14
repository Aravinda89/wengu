import { defineConfig } from 'vite';

// GitHub Pages can't send security headers, so the policy goes in a <meta> tag.
// It is added to the build only: the dev server needs inline styles and a websocket.
//  - scripts only from this site, so injected text can never run
//  - network only to GitHub's API (Save to GitHub), so the token can't be sent anywhere else
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' https://api.github.com",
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
