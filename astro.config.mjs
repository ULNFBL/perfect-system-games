import { defineConfig } from 'astro/config';

export default defineConfig({
  site: process.env.SITE_URL || 'https://perfect-system-games.pages.dev',
  devToolbar: { enabled: false },
  // The styles travel inside each page, so a page never shows without them while a new version is being published
  build: { inlineStylesheets: 'always' },
});
