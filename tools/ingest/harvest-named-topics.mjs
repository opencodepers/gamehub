// The four topics named for this pass: html5-game, browser-game, phaser and
// love2d. A repo is kept only with an open licence and an https homepage that
// is not the repository itself; love2d is filtered to web builds, because a
// desktop Love build cannot run in a tab.
//
// Usage: node tools/ingest/harvest-named-topics.mjs [--pages=2]
//
// Writes tools/ingest/out/candidates-named-topics.json (appended, deduped).
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.3 (+https://github.com/opencodepers/gamehub)';
const SEARCH = 'https://api.github.com/search/repositories';
const PAUSE = 6500;
const PAGES = Number((process.argv.find((a) => a.startsWith('--pages=')) ?? '--pages=2').split('=')[1]);

const TOPICS = ['html5-game', 'browser-game', 'phaser', 'love2d'];

const LICENCES = new Set([
  'MIT', 'Apache-2.0', 'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only',
  'MPL-2.0', 'CC0-1.0', 'Unlicense', 'BSD-2-Clause', 'BSD-3-Clause', 'AGPL-3.0-only',
  'CC-BY-4.0', 'CC-BY-SA-4.0', 'Zlib', 'ISC', 'EPL-2.0',
]);
const ALIASES = {
  'GPL-2.0': 'GPL-2.0-only',
  'GPL-3.0': 'GPL-3.0-only',
  'LGPL-2.1': 'LGPL-2.1-only',
  'LGPL-3.0': 'LGPL-3.0-only',
  'AGPL-3.0': 'AGPL-3.0-only',
};

const REPO_HOSTS = /^(https?:\/\/)?(www\.)?(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|npmjs\.com|youtube\.com|youtu\.be)\//i;
const BAD_HOSTS = /(steampowered|play\.google|apps\.apple|nuget\.org|readthedocs|discord\.|patreon|ko-fi|docs\.|wikipedia)/i;
const SKIP_WORDS =
  /(asset pack|template|boilerplate|starter|engine$|framework|library|plugin|sdk|api client|editor only|example|tutorial|sample|server|bot|dashboard|portfolio|course|ebook)/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');
const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

const file = path.join(OUT, 'candidates-named-topics.json');
const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));

const knownRepo = new Set([...games, ...previous].map((g) => clean(g.repo).toLowerCase()));
const knownPlay = new Set([...games, ...previous].map((g) => clean(g.playUrl ?? g.homepage).toLowerCase()));

const fresh = [];
const stats = { seen: 0, licence: 0, noBuild: 0, skip: 0, duplicate: 0, desktop: 0 };

for (const topic of TOPICS) {
  for (let page = 1; page <= PAGES; page += 1) {
    const q = `topic:${topic} archived:false`;
    const url = `${SEARCH}?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    });
    if (!res.ok) {
      console.log(`${topic} page ${page}: search ${res.status}`);
      break;
    }
    const items = (await res.json()).items ?? [];
    stats.seen += items.length;
    for (const repo of items) {
      const licence = ALIASES[repo.license?.spdx_id] ?? repo.license?.spdx_id;
      if (!LICENCES.has(licence)) { stats.licence += 1; continue; }
      const homepage = clean(repo.homepage);
      const text = `${repo.name} ${repo.description ?? ''}`;
      if (SKIP_WORDS.test(text)) { stats.skip += 1; continue; }
      if (!homepage || !/^https:\/\//.test(homepage) || REPO_HOSTS.test(homepage) || BAD_HOSTS.test(homepage)) {
        stats.noBuild += 1;
        continue;
      }
      // A Love2D repo needs a web build in the description or the homepage.
      if (topic === 'love2d' && !/(web|browser|html5|wasm)/i.test(`${repo.description ?? ''} ${homepage}`)) {
        stats.desktop += 1;
        continue;
      }
      const repoUrl = clean(repo.html_url);
      if (knownRepo.has(repoUrl.toLowerCase()) || knownPlay.has(homepage.toLowerCase())) { stats.duplicate += 1; continue; }
      knownRepo.add(repoUrl.toLowerCase());
      knownPlay.add(homepage.toLowerCase());
      fresh.push({
        slug: slugOf(repo.name),
        title: repo.name.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim(),
        repo: repoUrl,
        licence,
        homepage,
        playUrl: homepage,
        description: (repo.description ?? '').trim(),
        stars: repo.stargazers_count ?? 0,
        pushedAt: repo.pushed_at ?? '',
        topic,
        source: 'named-topics',
      });
    }
    console.log(`${topic} page ${page}: ${items.length} seen, ${fresh.length} kept so far`);
    await sleep(PAUSE);
  }
}

const all = [...previous, ...fresh];
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(file, `${JSON.stringify(all, null, 1)}\n`);
console.log('stats', stats);
console.log(`new ${fresh.length}, total in file ${all.length}`);
