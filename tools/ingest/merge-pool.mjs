// Put the verified pool from out/pool-new.json (GitHub topics not searched
// before) into the cache, so the gate can judge every row the same way.
//
// Usage: node tools/ingest/merge-pool.mjs
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const pool = JSON.parse(fs.readFileSync(`${OUT}/pool-new.json`, 'utf8'));
const cache = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const known = new Set([
  ...Object.keys(cache.repos).map((k) => k.toLowerCase()),
  ...games.map((g) => String(g.repo ?? '').toLowerCase()),
]);

let added = 0;
for (const row of pool) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(row.repo ?? '');
  if (!m) continue;
  const repo = `https://github.com/${m[1]}/${m[2]}`;
  if (known.has(repo.toLowerCase())) continue;
  known.add(repo.toLowerCase());
  const description = (row.metaDesc || row.description || row.readme || '').toString().slice(0, 300);
  cache.repos[repo] = {
    repo,
    name: m[2],
    owner: m[1],
    title: m[2].replace(/[-_]+/g, ' ').trim(),
    description,
    stars: row.stars ?? 0,
    pushedAt: row.pushedAt ?? '',
    createdAt: '',
    licence: row.licence ?? '',
    licenceName: '',
    licenceFile: true,
    homepage: row.homepage ?? '',
    archived: false,
    fork: false,
    size: 0,
    topics: [row.topic, ...(row.homepage ? [] : [])].filter(Boolean),
    source: 'newpool',
    playHint: row.homepage ?? '',
    ogImage: row.ogImage ?? '',
  };
  added += 1;
}
cache.updated = new Date().toISOString();
fs.writeFileSync(`${OUT}/bulk-cache.json`, `${JSON.stringify(cache, null, 1)}\n`);
console.log(`merge-pool: ${added} rows added from pool-new (${pool.length} in the file)`);
