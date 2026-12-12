// Harvest candidate games from GitHub search topics.
// Usage: node tools/ingest/harvest.mjs
// Writes tools/ingest/out/candidates.json. No token needed; the search API
// allows 10 requests a minute, so the script waits between calls.

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';

/** OSI-approved and free licences we accept, as SPDX ids. */
export const LICENCES = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'MPL-2.0',
  'Zlib',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-SA-3.0',
  'NGPL',
  'GPL-2.0-only',
  'GPL-3.0-only',
  'LGPL-2.1-only',
  'LGPL-3.0-only',
  'AGPL-3.0-only',
]);

/** GitHub returns "GPL-3.0"; the catalogue uses the -only SPDX ids. */
export function normaliseLicence(id) {
  if (!id) return '';
  const map = {
    'GPL-3.0': 'GPL-3.0-only',
    'GPL-2.0': 'GPL-2.0-only',
    'AGPL-3.0': 'AGPL-3.0-only',
    'LGPL-2.1': 'LGPL-2.1-only',
    'LGPL-3.0': 'LGPL-3.0-only',
    'GPL-3.0+': 'GPL-3.0-only',
  };
  return map[id] ?? id;
}

/** Source list, in the order we look for games. INGEST_QUERIES overrides it. */
export const QUERIES = [
  'topic:browser-game',
  'topic:html5-game',
  'topic:javascript-game',
  'topic:phaser-game',
  'topic:godot-html5',
  'topic:webgl-game',
  'topic:roguelike',
  'topic:js13kgames',
  'topic:js13k',
  'topic:gamedev',
  'topic:game homepage:*.github.io',
  'topic:game in:name,description pages',
];

const SOURCES = process.env.INGEST_QUERIES
  ? process.env.INGEST_QUERIES.split(',').map((q) => q.trim()).filter(Boolean)
  : QUERIES;
const SUFFIX = process.env.INGEST_SUFFIX ?? '';
const PAGES = Number(process.env.INGEST_PAGES ?? 3); // up to 300 hits per query
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(query, page) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100&page=${page}`;
  const res = await fetch(url, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': UA },
  });
  if (res.status === 403 || res.status === 429) {
    await sleep(60000);
    return search(query, page);
  }
  if (!res.ok) throw new Error(`${res.status} for ${query} page ${page}`);
  const body = await res.json();
  return body.items ?? [];
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const found = new Map();

  for (const query of SOURCES) {
    for (let page = 1; page <= PAGES; page += 1) {
      let items = [];
      try {
        items = await search(query, page);
      } catch (error) {
        console.error(`${query} page ${page}: ${error.message}`);
        break;
      }
      for (const item of items) {
        if (found.has(item.full_name)) continue;
        found.set(item.full_name, {
          repo: `https://github.com/${item.full_name}`,
          name: item.name,
          slug: slugify(item.name),
          homepage: item.homepage ?? '',
          desc: (item.description ?? '').replace(/\s+/g, ' ').trim(),
          licence: item.license?.spdx_id ?? '',
          stars: item.stargazers_count ?? 0,
          created: (item.created_at ?? '').slice(0, 4),
          topics: item.topics ?? [],
          sources: [query],
        });
      }
      if (items.length < 100) break;
      await sleep(6500);
    }
    console.error(`${query}: ${found.size} candidates so far`);
    await sleep(6500);
  }

  const all = [...found.values()];
  fs.writeFileSync(path.join(OUT, `candidates${SUFFIX}.json`), `${JSON.stringify(all, null, 1)}\n`);
  console.log(`candidates: ${all.length}`);
  console.log(`with a licence: ${all.filter((c) => LICENCES.has(c.licence)).length}`);
  console.log(`with a homepage: ${all.filter((c) => c.homepage).length}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
