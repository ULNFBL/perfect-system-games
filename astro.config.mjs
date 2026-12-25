import { defineConfig } from 'astro/config';

export default defineConfig({
  site: process.env.SITE_URL || 'https://perfect-system-games.pages.dev',
  devToolbar: { enabled: false },
});
