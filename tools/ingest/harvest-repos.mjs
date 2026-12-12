// Harvest open-source browser games from GitHub topics and two curated lists.
// Usage:
//   node tools/ingest/harvest-repos.mjs --dry     print what it would keep, write nothing
//   node tools/ingest/harvest-repos.mjs           write out/candidates-repos.json
//   node tools/ingest/harvest-repos.mjs --max=600 stop at 600 candidates
//
// A repo is kept only when it has an OSI licence from the allow-list, a live
// play page that answers in a plain browser tab, and is not already known by
// repo, title or play URL. Engines, templates, docs and asset packs are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { ALLOWED, get, licenceFromId, licenceFromText, repoLicence } from './licence.mjs';

const OUT = 'tools/ingest/out';
const DRY = process.argv.includes('--dry');
const MAX = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '--max=600').split('=')[1]);
const PROGRESS = path.join(OUT, 'repos-progress.json');

const TOPICS = ['game', 'browser-game', 'html5-game', 'phaser', 'kaboom', 'pixijs', 'threejs', 'canvas-game'];
const LISTS = [
  'https://raw.githubusercontent.com/Trilarion/opensourcegames/master/README.md',
  'https://raw.githubusercontent.com/Calinou/awesome-gamedev/master/README.md',
];
// Repos that are engines, templates, docs, asset packs or a portal, not a game.
// The first run of this harvester kept library demos and docs sites, because
// a moving canvas is not a game. The list now also names the words those
// repos put in their titles: benchmark, integration, particle, sketch, fx, mod.
const NOT_A_GAME = /(engine|framework|template|boilerplate|starter|awesome|curso|course|tutorial|docs?|documentation|examples?|samples?|sdk|toolkit|editor|assets?|(^|\W)cli(\W|$)|library|component|plugin|shader|book|demo|benchmark|integration|particle|sketch|puppet|(^|\W)fx(\W|$)|(^|\W)mod(\W|$)|modloader|loader|server|clones?|uikit|kit(\W|$)|system|archive|tavern|emulator|stream|studio|api|bot)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();

const progress = fs.existsSync(PROGRESS)
  ? JSON.parse(fs.readFileSync(PROGRESS, 'utf8'))
  : { search: {}, licences: {} };
const save = () => {
  if (DRY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);
};

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const poolFile = path.join(OUT, 'pool.json');
const pool = fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')) : [];
const knownRepos = new Set([...games, ...pool].map((g) => norm(g.repo)));
const knownUrls = new Set([...games, ...pool].map((g) => norm(g.playUrl ?? g.homepage)));
const knownTitles = new Set([...games, ...pool].map((g) => String(g.title).toLowerCase().replace(/[^a-z0-9]/g, '')));

const stats = { searched: 0, seen: 0, noLicence: 0, notAGame: 0, noUrl: 0, deadPage: 0, duplicate: 0 };
const kept = [];

/** A play page that answers 200 with HTML, in a plain browser tab. */
async function livePage(url) {
  try {
    const res = await get(url, 20000);
    if (!res.ok) return false;
    const type = res.headers.get('content-type') ?? '';
    if (type && !/text\/html/i.test(type)) return false;
    const body = (await res.text()).slice(0, 4000).toLowerCase();
    return body.includes('<html') || body.includes('<!doctype');
  } catch {
    return false;
  }
}

function titleOf(name) {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => (word.length <= 2 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(' ');
}

function plain(text, max = 120) {
  const clean = String(text ?? '').replace(/\[[^\]]*\]/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const first = clean.split(/(?<=[.!?])\s/)[0] ?? clean;
  return (first.length >= 20 ? first : clean).slice(0, max).replace(/[.,;:]$/, '');
}

/** Try the repo homepage, then the GitHub Pages address that most demos use. */
async function findPlayUrl(fullName, homepage) {
  const tries = [];
  if (homepage && /^https?:\/\//i.test(homepage)) tries.push(homepage);
  const [owner, name] = fullName.split('/');
  tries.push(`https://${owner.toLowerCase()}.github.io/${name}/`);
  for (const url of [...new Set(tries)]) {
    const host = new URL(url).host.toLowerCase();
    if (host === 'github.com' || host.endsWith('github.com')) continue;
    if (/(itch\.io|store\.steampowered|gumroad|patreon)/.test(host)) continue;
    if (await livePage(url)) return url.replace(/\/+$/, '');
  }
  return '';
}

async function consider({ fullName, title, description, licenceId, homepage }) {
  if (kept.length >= MAX) return;
  stats.seen += 1;
  // A repo with no description is a repo nobody wrote down: leave it.
  if (!String(description ?? '').trim()) {
    stats.notAGame += 1;
    return;
  }
  const repo = `https://github.com/${fullName}`;
  const titleKey = String(title).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (knownRepos.has(norm(repo)) || knownTitles.has(titleKey)) {
    stats.duplicate += 1;
    return;
  }
  if (NOT_A_GAME.test(title) || NOT_A_GAME.test(description ?? '')) {
    stats.notAGame += 1;
    return;
  }
  let licence = licenceFromId(licenceId);
  if (!licence) {
    if (!(fullName in progress.licences)) progress.licences[fullName] = await repoLicence(fullName);
    licence = progress.licences[fullName];
  }
  if (!licence || !ALLOWED.has(licence)) {
    stats.noLicence += 1;
    return;
  }
  const playUrl = await findPlayUrl(fullName, homepage);
  if (!playUrl) {
    stats.deadPage += 1;
    return;
  }
  if (knownUrls.has(norm(playUrl))) {
    stats.duplicate += 1;
    return;
  }
  const [owner, name] = fullName.split('/');
  kept.push({
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || owner.toLowerCase(),
    title,
    repo,
    licence,
    homepage: playUrl,
    playUrl,
    description: plain(description) || `${title}, a browser game from its own repository.`,
    author: owner,
    source: 'repos',
  });
  knownRepos.add(norm(repo));
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
}

async function searchTopic(topic, page) {
  const url = `https://api.github.com/search/repositories?q=topic:${topic}&sort=stars&order=desc&per_page=100&page=${page}`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await get(url, 25000);
      if (res.status === 403 || res.status === 429) {
        await sleep(65000);
        continue;
      }
      if (!res.ok) return [];
      const data = await res.json();
      return data.items ?? [];
    } catch {
      await sleep(8000);
    }
  }
  return [];
}

async function runTopics() {
  for (const topic of TOPICS) {
    for (const page of [1, 2]) {
      if (kept.length >= MAX) return;
      const items = await searchTopic(topic, page);
      stats.searched += 1;
      console.error(`${topic} page ${page}: ${items.length} repos, kept ${kept.length}`);
      for (const repo of items) {
        if (kept.length >= MAX) return;
        if (repo.archived || repo.fork) continue;
        await consider({
          fullName: repo.full_name,
          title: titleOf(repo.name),
          description: repo.description ?? '',
          licenceId: repo.license?.spdx_id ?? null,
          homepage: repo.homepage ?? '',
        });
      }
      await sleep(6500);
    }
  }
}

async function runLists() {
  const rows = [];
  for (const url of LISTS) {
    try {
      const res = await get(url, 25000);
      if (!res.ok) continue;
      let text = await res.text();
      // awesome-gamedev lists games under a "Games" heading; the rest is engines and tools.
      const gamesAt = text.search(/^#+\s*Games\s*$/im);
      if (gamesAt > -1) text = text.slice(gamesAt);
      for (const line of text.split('\n')) {
        if (!/\[[^\]]+\]\(https:\/\/github\.com\/[^)\s]+\)/.test(line)) continue;
        const m = line.match(/\[([^\]]+)\]\(https:\/\/github\.com\/([^)\/\s]+)\/([^)\/\s#?]+)/);
        if (!m) continue;
        const licenceCell = line.match(/\b(MIT|ISC|Apache-2\.0|MPL-2\.0|Zlib|Unlicense|CC0-1\.0|GPL-3\.0(?:-only)?|GPL-2\.0(?:-only)?|BSD-3-Clause|BSD-2-Clause|AGPL-3\.0(?:-only)?|LGPL-3\.0(?:-only)?)\b/);
        rows.push({
          fullName: `${m[2]}/${m[3]}`,
          title: m[1].replace(/[*`]/g, '').trim(),
          licenceId: licenceCell ? licenceCell[1].replace(/-only$/, '-only') : null,
          description: line.replace(/\|/g, ' ').replace(/\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim(),
        });
      }
    } catch {
      // list unreachable: carry on with the topics
    }
  }
  console.error(`lists: ${rows.length} rows`);
  for (const row of rows.slice(0, 120)) {
    if (kept.length >= MAX) return;
    if (knownRepos.has(norm(`https://github.com/${row.fullName}`))) {
      stats.duplicate += 1;
      continue;
    }
    await consider({ ...row, homepage: '' });
  }
}

async function main() {
  await runTopics();
  await runLists();
  save();

  console.log('searched', stats.searched, 'repos seen', stats.seen);
  console.log(`kept ${kept.length}`, stats);
  if (DRY) {
    for (const c of kept.slice(0, 25)) console.log(`${c.slug} | ${c.licence} | ${c.playUrl}`);
    console.log(`dry: would write ${kept.length}, wrote nothing`);
    return;
  }
  fs.writeFileSync(path.join(OUT, 'candidates-repos.json'), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(`wrote ${path.join(OUT, 'candidates-repos.json')}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
