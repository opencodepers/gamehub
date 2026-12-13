import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves 404.html for unknown paths. A copy of index.html keeps
// deep links like /gamehub/game/mindustry working after a hard reload.
function pagesFallback(): Plugin {
  return {
    name: 'gamehub-pages-fallback',
    apply: 'build',
    closeBundle() {
      if (existsSync('dist/index.html')) {
        copyFileSync('dist/index.html', 'dist/404.html');
      }
    },
  };
}

// sitemap.xml and robots.txt come from data/games.json, so a new game is in the
// sitemap on the next build without anyone editing a list.
function seoFiles(): Plugin {
  return {
    name: 'gamehub-seo-files',
    apply: 'build',
    closeBundle() {
      const out = execFileSync(process.execPath, ['tools/site/build-seo.mjs'], { encoding: 'utf8' });
      this.warn(out.trim());
    },
  };
}

export default defineConfig({
  base: '/gamehub/',
  plugins: [react(), pagesFallback(), seoFiles()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
