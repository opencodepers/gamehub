// Merge harvester output into the capture pool.
// Usage: node tools/ingest/merge.mjs out/candidates-lists.json out/candidates-topics2.json
// Keeps a candidate only when it has a repo, an allowed SPDX licence and an
// https play URL, and it is not already in data/games.json or the pool.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const POOL = path.join(OUT, 'pool.json');

export const ALLOWED = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'Zlib',
  'Unlicense', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-PDM-1.0',
  'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-only', 'GPL-3.0-or-later',
  'LGPL-2.1-only', 'LGPL-2.1-or-later', 'LGPL-3.0-only', 'LGPL-3.0-or-later',
  'AGPL-3.0-only', 'AGPL-3.0-or-later',
]);

const norm = (u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();
const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node tools/ingest/merge.mjs <candidates.json> [more.json]');
  process.exit(1);
}

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const pool = fs.existsSync(POOL) ? JSON.parse(fs.readFileSync(POOL, 'utf8')) : [];
const seenRepos = new Set(games.map((g) => norm(g.repo)));
const seenUrls = new Set(games.map((g) => norm(g.playUrl)));
const seenSlugs = new Set(games.map((g) => g.slug));
for (const p of pool) {
  if (p.repo) seenRepos.add(norm(p.repo));
  seenUrls.add(norm(p.playUrl ?? p.homepage));
  seenSlugs.add(p.slug);
}

const kept = [];
const drops = { duplicate: 0, licence: 0, url: 0, shape: 0 };
for (const file of files) {
  const items = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const c of items) {
    const playUrl = c.playUrl ?? c.homepage;
    if (!c.slug || !c.title || !c.repo) { drops.shape += 1; continue; }
    if (!ALLOWED.has(c.licence)) { drops.licence += 1; continue; }
    if (!/^https:\/\//i.test(String(playUrl ?? ''))) { drops.url += 1; continue; }
    const repo = norm(c.repo);
    const url = norm(playUrl);
    if (seenRepos.has(repo) || seenUrls.has(url) || seenSlugs.has(c.slug)) { drops.duplicate += 1; continue; }
    seenRepos.add(repo);
    seenUrls.add(url);
    seenSlugs.add(c.slug);
    kept.push({ ...c, playUrl, homepage: playUrl });
  }
}

const merged = [...pool, ...kept];
fs.writeFileSync(POOL, `${JSON.stringify(merged, null, 1)}\n`);
const bySource = {};
for (const c of kept) bySource[c.source] = (bySource[c.source] ?? 0) + 1;
console.log(`kept ${kept.length}, pool ${merged.length}`);
console.log(bySource);
console.log(drops);
