// Jam sources other than js13kGames: Gamedev.js Jam, Godot Wild Jam, GMTK and
// Ludum Dare. GitHub search finds repos that say the jam name in their README;
// a repo is kept only when the API reports an open licence and either the
// homepage field or the README gives an https play URL on a build host.
// Writes out/candidates-jam.json (merged with the js13k candidates).
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LICENCES = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'Zlib', 'Unlicense',
  'CC0-1.0', 'CC-BY-SA-3.0', 'NGPL', 'GPL-2.0', 'GPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'AGPL-3.0',
]);
const BUILD_HOST = /(\.github\.io|\.netlify\.app|\.vercel\.app|\.itch\.io|\.glitch\.me|\.surge\.sh|\.pages\.dev|\.web\.app|\.firebaseapp\.com)/i;
const NOT_A_BUILD = /(github\.com|gitlab\.com|twitter\.com|x\.com|youtube\.com|discord\.gg|reddit\.com|ko-fi\.com|patreon\.com)/i;

const QUERIES = [
  ['gamedevjs jam in:readme', 'Gamedev.js Jam'],
  ['gamedev.js jam in:readme', 'Gamedev.js Jam'],
  ['godot wild jam in:readme', 'Godot Wild Jam'],
  ['gmtk game jam in:readme', 'GMTK Jam'],
  ['gmtk jam in:readme license:mit', 'GMTK Jam'],
  ['ludum dare in:readme license:mit', 'Ludum Dare'],
  ['ludum dare in:readme license:apache-2.0', 'Ludum Dare'],
  ['ludum dare in:readme license:gpl-3.0', 'Ludum Dare'],
  ['ludum dare in:readme license:isc', 'Ludum Dare'],
  ['ludum dare in:readme license:unlicense', 'Ludum Dare'],
];

async function search(query) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100`;
  const res = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': UA } });
  if (res.status === 403 || res.status === 429) {
    await sleep(60000);
    return search(query);
  }
  if (!res.ok) {
    console.error('search failed', query, res.status);
    return [];
  }
  return (await res.json()).items ?? [];
}

async function readmeUrl(fullName) {
  for (const name of ['README.md', 'readme.md', 'README.markdown', 'README']) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${fullName}/HEAD/${name}`, {
        headers: { 'user-agent': UA },
      });
      if (!res.ok) continue;
      const text = await res.text();
      const urls = text.match(/https?:\/\/[^\s)>"']+/g) ?? [];
      const build = urls.find((u) => BUILD_HOST.test(u) && !NOT_A_BUILD.test(u));
      return build ? build.replace(/[.,)]+$/, '') : '';
    } catch {
      // try the next README name
    }
  }
  return '';
}

const slugify = (name) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

const perSource = {};
const found = new Map();

for (const [query, source] of QUERIES) {
  const items = await search(query);
  let kept = 0;
  for (const item of items) {
    const licence = item.license?.spdx_id ?? '';
    if (!LICENCES.has(licence)) continue;
    if (item.fork || item.archived) continue;
    if (item.size < 40) continue;
    if (found.has(item.full_name)) continue;
    found.set(item.full_name, {
      slug: slugify(item.name),
      title: item.name.replace(/[-_]/g, ' '),
      repo: item.html_url,
      licence,
      homepage: item.homepage && /^https:\/\//.test(item.homepage) && !NOT_A_BUILD.test(item.homepage) ? item.homepage : '',
      description: (item.description ?? '').replace(/\s+/g, ' ').trim(),
      source,
      fullName: item.full_name,
    });
    kept += 1;
  }
  perSource[source] = (perSource[source] ?? 0) + kept;
  console.log(`${query}: ${items.length} hits, ${kept} kept`);
  await sleep(6500);
}

const needUrl = [...found.values()].filter((c) => !c.homepage).slice(0, 130);
console.log('reading READMEs for', needUrl.length, 'repos without a homepage');
let cursor = 0;
async function worker() {
  while (cursor < needUrl.length) {
    const item = needUrl[cursor];
    cursor += 1;
    const url = await readmeUrl(item.fullName);
    if (url) item.homepage = url;
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

const clean = [...found.values()].filter((c) => c.homepage);
fs.writeFileSync(`${OUT}/jam-repos.json`, `${JSON.stringify(clean, null, 1)}\n`);
console.log('jam repos with a licence and a play URL', clean.length, perSource);

// Merge with the js13k candidates the parent file already holds.
const jamFile = `${OUT}/candidates-jam.json`;
const existing = JSON.parse(fs.readFileSync(jamFile, 'utf8'));
const bySlug = new Map(existing.map((c) => [c.slug, c]));
let added = 0;
for (const item of clean) {
  if (bySlug.has(item.slug)) continue;
  bySlug.set(item.slug, { ...item });
  added += 1;
}
const list = [...bySlug.values()].map(({ fullName, ...rest }) => rest);
fs.writeFileSync(jamFile, `${JSON.stringify(list, null, 1)}\n`);
console.log('candidates-jam.json', list.length, '(+', added, 'from the other jams)');
fs.writeFileSync(`${OUT}/jam-source-counts.json`, `${JSON.stringify(perSource, null, 1)}\n`);
