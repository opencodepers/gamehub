// Put the Ludum Dare harvest rows from out/candidates-ldjam.json into the cache
// as rows the gate judges like any other (1.23.0: events walked by year).
//
// Usage: node tools/ingest/merge-ldjam.mjs
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const candidates = JSON.parse(fs.readFileSync(`${OUT}/candidates-ldjam.json`, 'utf8'));
const cache = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const norm = (value) => String(value ?? '').trim().replace(/^https?:\/\//, '').replace(/^github\.com\//, '').replace(/\/+$/, '').toLowerCase();
const known = new Set([...Object.keys(cache.repos).map(norm), ...games.map((game) => norm(game.repo))]);

let added = 0;
for (const entry of candidates) {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(String(entry.repo ?? '').trim());
  if (!m) continue;
  const key = `${m[1]}/${m[2]}`;
  if (known.has(norm(key)) || cache.repos[key]) continue;
  known.add(norm(key));
  cache.repos[key] = {
    repo: key,
    name: m[2],
    owner: m[1],
    title: entry.title ?? m[2].replace(/[-_]+/g, ' ').trim(),
    description: entry.description ?? '',
    stars: 0,
    pushedAt: '',
    createdAt: '',
    licence: entry.licence ?? '',
    licenceName: '',
    licenceFile: true,
    homepage: entry.playUrl ?? entry.homepage ?? '',
    archived: false,
    fork: false,
    size: 0,
    topics: [],
    source: 'ldjam',
    queries: [`ldjam ${entry.ldjamUrl ?? ''}`.trim()],
    playHint: entry.playUrl ?? entry.homepage ?? '',
    author: entry.author ?? '',
    ldjamUrl: entry.ldjamUrl ?? '',
    slugHint: entry.slug ?? '',
  };
  added += 1;
}
cache.updated = new Date().toISOString();
fs.writeFileSync(`${OUT}/bulk-cache.json`, `${JSON.stringify(cache, null, 1)}\n`);
console.log(`merge-ldjam: ${added} rows added from the Ludum Dare candidates (${candidates.length} in the file)`);
