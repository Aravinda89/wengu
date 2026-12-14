import { defineConfig } from 'vite';

export default defineConfig({
  base: '/wengu/',
  server: { host: true },
  test: {
    include: ['tests/**/*.test.js'],
  },
});
