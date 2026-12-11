import { copyFileSync, existsSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves 404.html for unknown paths. A copy of index.html keeps
// deep links like /gamehub/play/mindustry working after a hard reload.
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

export default defineConfig({
  base: '/gamehub/',
  plugins: [react(), pagesFallback()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
