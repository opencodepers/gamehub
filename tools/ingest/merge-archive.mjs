// Put the Internet Archive pool items (out/archive-pool.json) that never
// reached the cache into it as rows the gate judges like any other (1.23.0).
//
// Usage: node tools/ingest/merge-archive.mjs
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const pool = JSON.parse(fs.readFileSync(`${OUT}/archive-pool.json`, 'utf8'));
const cache = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const norm = (value) => String(value ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase();
const known = new Set([...Object.keys(cache.repos).map(norm), ...games.map((game) => norm(game.repo))]);

let added = 0;
for (const item of pool) {
  const page = String(item.repo || item.page || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(page)) continue;
  const key = `archive:${page.replace(/^https?:\/\//, '')}`;
  if (cache.repos[key] || known.has(norm(page))) continue;
  known.add(norm(page));
  const year = Number(item.year) || 2020;
  cache.repos[key] = {
    repo: key,
    source: 'archive',
    page,
    playUrl: item.playUrl,
    embedUrl: item.playUrl,
    name: item.slug,
    title: item.title,
    author: item.author,
    description:
      item.description && /game/i.test(item.description)
        ? item.description
        : `${item.title}, a ${year} game from the Internet Archive software library, played in the browser.`,
    topics: ['internet archive', 'browser'],
    licence: item.licence,
    year,
    stars: 0,
    size: 0,
    createdAt: `${year}-01-01T00:00:00Z`,
    pushedAt: `${year}-01-01T00:00:00Z`,
  };
  added += 1;
}
cache.updated = new Date().toISOString();
fs.writeFileSync(`${OUT}/bulk-cache.json`, `${JSON.stringify(cache, null, 1)}\n`);
console.log(`merge-archive: ${added} rows added from the archive pool (${pool.length} items in the file)`);
