// Build jam candidates from the js13kGames leftovers.
// Reads out/pairs-js13k-rest.json and out/js13k-left.json, fills in the title,
// licence and description from the js13kGames org listing, then writes
// out/candidates-js13k.json. Nothing is dropped: the capture pass decides.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rest = JSON.parse(fs.readFileSync(`${OUT}/pairs-js13k-rest.json`, 'utf8'));
const left = JSON.parse(fs.readFileSync(`${OUT}/js13k-left.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const inCatalogue = new Set(games.map((g) => g.playUrl.replace(/\/+$/, '')));

// One pass over the org listing: the API gives licence and description per repo.
const org = new Map();
for (let page = 1; page <= 8; page += 1) {
  const res = await fetch(`https://api.github.com/orgs/js13kGames/repos?per_page=100&page=${page}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': UA },
  });
  if (!res.ok) {
    console.error('org page', page, res.status);
    break;
  }
  const items = await res.json();
  for (const item of items) {
    org.set(item.name.toLowerCase(), {
      licence: item.license?.spdx_id ?? '',
      desc: (item.description ?? '').replace(/\s+/g, ' ').trim(),
      created: (item.created_at ?? '').slice(0, 4),
    });
  }
  console.error('org page', page, org.size);
  if (items.length < 100) break;
  await sleep(1200);
}

const title = (slug) =>
  slug
    .split('-')
    .map((word) => (word.length <= 2 ? word : word[0].toUpperCase() + word.slice(1)))
    .join(' ')
    .replace(/\bjs13k\b/gi, 'js13k');

const out = new Map();
const add = (slug, playUrl, fallback) => {
  if (inCatalogue.has(playUrl)) return;
  const meta = org.get(slug.toLowerCase()) ?? {};
  const licence = meta.licence || fallback?.licence || '';
  const desc = meta.desc || fallback?.desc || `A js13kGames entry, ${title(slug)}.`;
  out.set(slug, {
    slug,
    title: title(slug),
    repo: `https://github.com/js13kGames/${fallback?.repoName ?? slug}`,
    licence,
    homepage: playUrl,
    description: desc,
    source: 'js13kGames leftovers',
  });
};

for (const item of left) add(item.slug, item.playUrl.replace(/\/+$/, ''), { licence: item.licence, desc: item.desc });
for (const item of rest) add(item.slug, item.url.replace(/\/+$/, ''), null);

const list = [...out.values()];
fs.writeFileSync(`${OUT}/candidates-js13k.json`, `${JSON.stringify(list, null, 1)}\n`);
console.log('js13k candidates', list.length);

// Fold the same list into the jam file the parent asked for.
const jamFile = `${OUT}/candidates-jam.json`;
const existing = fs.existsSync(jamFile) ? JSON.parse(fs.readFileSync(jamFile, 'utf8')) : [];
const byslug = new Map(existing.map((c) => [c.slug, c]));
for (const item of list) if (!byslug.has(item.slug)) byslug.set(item.slug, item);
fs.writeFileSync(jamFile, `${JSON.stringify([...byslug.values()], null, 1)}\n`);
console.log('candidates-jam.json now', byslug.size);
