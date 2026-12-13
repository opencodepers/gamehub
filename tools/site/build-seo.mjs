/**
 * Write dist/sitemap.xml and dist/robots.txt from the catalogue.
 *
 * Every URL is a real path, not a hash route, because a crawler ignores the
 * part after "#". GitHub Pages serves 404.html for these paths, and the app
 * turns the path into a route on load, so the addresses open correctly.
 *
 * Run by the Vite build (see vite.config.ts), and by hand with:
 *   node tools/site/build-seo.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export const SITE = 'https://opencodepers.github.io/gamehub';

/** Same rule as genreSlug in src/lib/filters.ts. */
export function genreSlug(name) {
  return name
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const escapeXml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildSeo({ gamesFile = 'data/games.json', collectionsFile = 'data/collections.json', outDir = 'dist' } = {}) {
  const games = JSON.parse(readFileSync(gamesFile, 'utf8'));
  // The same file the app reads, so a new collection is in the sitemap at once.
  const collections = JSON.parse(readFileSync(collectionsFile, 'utf8'));
  const latest = games.reduce((max, game) => (game.added > max ? game.added : max), '1970-01-01');
  const genres = [...new Set(games.map((game) => game.genre))];

  const urls = [
    { path: '', lastmod: latest, priority: '1.0' },
    { path: 'games', lastmod: latest, priority: '0.9' },
    { path: 'new', lastmod: latest, priority: '0.6' },
    { path: 'genres', lastmod: latest, priority: '0.6' },
    { path: 'about', lastmod: latest, priority: '0.3' },
    { path: 'suggest', lastmod: latest, priority: '0.3' },
    ...genres.map((genre) => ({ path: `genre/${genreSlug(genre)}`, lastmod: latest, priority: '0.7' })),
    ...collections.map((collection) => ({ path: `collection/${collection.slug}`, lastmod: latest, priority: '0.7' })),
    ...games.map((game) => ({ path: `game/${game.slug}`, lastmod: game.added, priority: '0.8' })),
  ];

  const body = urls
    .map(
      (url) =>
        `  <url>\n    <loc>${escapeXml(`${SITE}/${url.path}`)}</loc>\n    <lastmod>${url.lastmod}</lastmod>\n    <priority>${url.priority}</priority>\n  </url>`,
    )
    .join('\n');

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;

  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'sitemap.xml'), sitemap);
  writeFileSync(join(outDir, 'robots.txt'), robots);

  return { games: games.length, genres: genres.length, collections: collections.length, urls: urls.length };
}

if (process.argv[1] && basename(process.argv[1]) === 'build-seo.mjs') {
  const result = buildSeo();
  console.log(
    `sitemap: ${result.urls} urls (${result.games} games, ${result.genres} genres, ${result.collections} collections)`,
  );
}
