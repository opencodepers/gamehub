// Harvest new candidate games from GitHub topics we have not used yet, then
// check each one: the play page must answer, look like a page with a script or
// a canvas, and give us a title, a meta description and, when it has one, a
// wide social image for the card.
//
// Usage: node tools/ingest/harvest-new-pools.mjs [--queries=12] [--limit=260]
//
// Writes tools/ingest/out/pool-new.json. Nothing is added to the catalogue here.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.1 (+https://github.com/opencodepers/gamehub)';
const SEARCH = 'https://api.github.com/search/repositories';
const PAUSE = 6500;
const QUERIES = Number((process.argv.find((a) => a.startsWith('--queries=')) ?? '--queries=12').split('=')[1]);
const FROM = Number((process.argv.find((a) => a.startsWith('--from=')) ?? '--from=0').split('=')[1]);
const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=260').split('=')[1]);

// Topics and topic pairs we did not search in the first passes.
const TOPICS = [
  ['phaserjs', 'game'],
  ['kaboomjs', 'game'],
  ['kaboom', 'game'],
  ['babylonjs', 'game'],
  ['godot', 'web'],
  ['godot4', 'browser'],
  ['pixijs', 'game'],
  ['threejs', 'game'],
  ['javascript', 'game'],
  ['webgl', 'game'],
  ['gamedev', 'browser'],
  ['gamejam', 'browser'],
  ['ldjam', 'game'],
  ['game-off', 'game'],
  ['gamedevjs', 'game'],
  ['roguelike', 'browser'],
  ['platformer', 'browser'],
  ['puzzle', 'browser'],
  ['arcade', 'browser'],
  ['idle', 'browser'],
  ['tower-defense', 'browser'],
  ['shooter', 'browser'],
  ['wrld', 'game'],
  ['cocos', 'game'],
];

const LICENCES = new Set([
  'MIT', 'Apache-2.0', 'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only',
  'MPL-2.0', 'CC0-1.0', 'Unlicense', 'BSD-2-Clause', 'BSD-3-Clause', 'AGPL-3.0-only',
  'CC-BY-4.0', 'CC-BY-SA-4.0', 'Zlib', 'ISC', 'EPL-2.0',
]);
const LICENCE_ALIASES = {
  'GPL-2.0': 'GPL-2.0-only',
  'GPL-3.0': 'GPL-3.0-only',
  'LGPL-2.1': 'LGPL-2.1-only',
  'LGPL-3.0': 'LGPL-3.0-only',
  'AGPL-3.0': 'AGPL-3.0-only',
  'BSD-2-Clause-FreeBSD': 'BSD-2-Clause',
};

const REPO_HOSTS = /^(https?:\/\/)?(www\.)?(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|npmjs\.com|youtube\.com|youtu\.be)\//i;
const BAD_HOSTS = /(steampowered|play\.google|apps\.apple|nuget\.org|readthedocs|discord\.|t\.me|patreon|ko-fi|docs\.|wikipedia)/i;
const SKIP_WORDS =
  /(asset pack|template|boilerplate|starter|engine|framework|library|plugin|sdk|api client|editor|example|tutorial|sample|server|bot|dashboard|portfolio|course|ebook|conference)/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');
const slugOf = (name) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

async function gh(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
  });
  if (!res.ok) return { ok: false, status: res.status, items: [] };
  const body = await res.json();
  return { ok: true, status: res.status, items: body.items ?? [] };
}

async function page(url, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0 (GameHub check)' } });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (!/html|xml/.test(type)) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readme(repo) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(repo);
  if (!m) return '';
  for (const file of ['README.md', 'readme.md', 'README.rst']) {
    const text = await page(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/${file}`, 9000);
    if (text) return prose(text.slice(0, 4096));
  }
  return '';
}

function prose(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`>|]/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, ' • ')
    .replace(/\n/g, ' ')
    .trim()
    .slice(0, 900);
}

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const knownRepo = new Set(games.map((g) => clean(g.repo).toLowerCase()));
const knownPlay = new Set(games.map((g) => clean(g.playUrl).toLowerCase()));
const knownSlug = new Set(games.map((g) => g.slug));

const previousPath = `${OUT}/pool-new.json`;
const previous = fs.existsSync(previousPath) ? JSON.parse(fs.readFileSync(previousPath, 'utf8')) : [];
for (const row of previous) {
  knownRepo.add(clean(row.repo).toLowerCase());
  knownPlay.add(clean(row.homepage).toLowerCase());
  knownSlug.add(row.slug);
}

const seenRepo = new Set(knownRepo);
const seenPlay = new Set(knownPlay);
const picked = [];
let queries = 0;

for (const [topic, word] of TOPICS.slice(FROM)) {
  if (queries >= QUERIES || picked.length >= LIMIT * 2) break;
  queries += 1;
  const q = `topic:${topic} ${word} in:name,description,topics archived:false`;
  const res = await gh(`${SEARCH}?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100`);
  if (!res.ok) {
    console.log(`stop: search ${res.status}`);
    break;
  }
  for (const repo of res.items) {
    if (picked.length >= LIMIT * 2) break;
    const licence = LICENCE_ALIASES[repo.license?.spdx_id] ?? repo.license?.spdx_id;
    if (!LICENCES.has(licence)) continue;
    const homepage = clean(repo.homepage);
    if (!homepage || !/^https:\/\//.test(homepage) || REPO_HOSTS.test(homepage) || BAD_HOSTS.test(homepage)) continue;
    const text = `${repo.name} ${repo.description ?? ''}`;
    if (SKIP_WORDS.test(text)) continue;
    const repoUrl = clean(repo.html_url);
    if (seenRepo.has(repoUrl.toLowerCase()) || seenPlay.has(homepage.toLowerCase())) continue;
    seenRepo.add(repoUrl.toLowerCase());
    seenPlay.add(homepage.toLowerCase());
    picked.push({
      slug: slugOf(repo.name),
      title: repo.name.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim(),
      repo: repoUrl,
      licence,
      homepage,
      description: (repo.description ?? '').trim(),
      stars: repo.stargazers_count ?? 0,
      pushedAt: repo.pushed_at ?? '',
      topic,
    });
  }
  console.log(`${topic}: kept so far ${picked.length}`);
  await sleep(PAUSE);
}

console.log('checking', picked.length, 'candidates');
const verified = [];
for (const [index, candidate] of picked.entries()) {
  if (verified.length >= LIMIT) break;
  const html = await page(candidate.homepage);
  if (!html) continue;
  const hasGame = /<canvas|<script[^>]+src=|new Phaser|kaboom\(|BABYLON|THREE\./i.test(html);
  if (!hasGame) continue;
  const pageTitle = (/<title[^>]*>([^<]{2,140})<\/title>/i.exec(html)?.[1] ?? '').trim();
  const metaDesc = (
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{10,300})["']/i.exec(html)?.[1] ??
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{10,300})["']/i.exec(html)?.[1] ??
    ''
  ).trim();
  const ogImage = (
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? ''
  ).trim();
  let slug = candidate.slug || slugOf(candidate.title);
  while (knownSlug.has(slug)) slug = `${slug}-2`;
  knownSlug.add(slug);
  const text = await readme(candidate.repo);
  let image = '';
  try {
    image = ogImage ? new URL(ogImage, candidate.homepage).href : '';
  } catch {
    image = '';
  }
  verified.push({
    ...candidate,
    slug,
    pageTitle,
    metaDesc,
    ogImage: image,
    readme: text,
  });
  if ((index + 1) % 20 === 0) console.log(`checked ${index + 1}, verified ${verified.length}`);
}

const all = [...previous, ...verified];
fs.writeFileSync(`${OUT}/pool-new.json`, `${JSON.stringify(all, null, 1)}\n`);
console.log('verified', verified.length, 'new,', all.length, 'in the pool, from', picked.length, 'candidates');
