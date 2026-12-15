// Put the js13kGames archive candidates that never reached the cache into it,
// so the gate can judge them like any other row (1.22.0: years 2013 to 2025
// not yet walked by the gate).
//
// Usage: node tools/ingest/merge-js13k.mjs
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const candidates = JSON.parse(fs.readFileSync(`${OUT}/candidates-js13k-archive.json`, 'utf8'));
const cache = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const norm = (value) => String(value ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase();
const known = new Set([
  ...Object.keys(cache.repos).map(norm),
  ...games.map((game) => norm(game.repo)),
]);

let added = 0;
for (const entry of candidates) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(String(entry.repo ?? '').trim());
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
    source: 'js13k',
    queries: [`js13k-archive ${entry.year ?? ''}`.trim()],
    playHint: entry.playUrl ?? entry.homepage ?? '',
    year: entry.year ?? null,
    slugHint: entry.slug ?? '',
  };
  added += 1;
}
cache.updated = new Date().toISOString();
fs.writeFileSync(`${OUT}/bulk-cache.json`, `${JSON.stringify(cache, null, 1)}\n`);
console.log(`merge-js13k: ${added} rows added from the archive candidates (${candidates.length} in the file)`);
