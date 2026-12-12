// Harvest the js13kGames organisation: every entry keeps its source in a repo
// under github.com/js13kGames, and the jam site serves each one at
// https://js13kgames.com/games/<repo>/index.html.
// Output: tools/ingest/out/candidates-4.json, ready for filter.mjs --suffix -4.

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const ORG = 'js13kGames';

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function page(n) {
  const url = `https://api.github.com/orgs/${ORG}/repos?per_page=100&page=${n}`;
  const res = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': UA } });
  if (res.status === 403) {
    await new Promise((r) => setTimeout(r, 65000));
    return page(n);
  }
  if (!res.ok) throw new Error(`${res.status} page ${n}`);
  return res.json();
}

const found = [];
for (let n = 1; n <= 20; n += 1) {
  const items = await page(n);
  if (!items.length) break;
  for (const item of items) {
    if (item.archived && !item.homepage) continue;
    found.push({
      repo: item.html_url,
      name: item.name,
      slug: slugify(item.name),
      homepage: `https://js13kgames.com/games/${item.name}/index.html`,
      desc: (item.description ?? '').replace(/\s+/g, ' ').trim(),
      licence: item.license?.spdx_id ?? '',
      stars: item.stargazers_count ?? 0,
      created: (item.created_at ?? '').slice(0, 4),
      topics: item.topics ?? ['js13kgames'],
      sources: ['js13kGames org'],
    });
  }
  process.stderr.write(`page ${n}: ${found.length} repos\n`);
  if (items.length < 100) break;
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'candidates-4.json'), `${JSON.stringify(found, null, 1)}\n`);
console.log(`candidates: ${found.length}`);
console.log(`with a licence: ${found.filter((c) => c.licence && c.licence !== 'NOASSERTION').length}`);
