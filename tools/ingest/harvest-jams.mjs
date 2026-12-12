// Harvest jam entries that ship a browser build.
// Usage: node tools/ingest/harvest-jams.mjs [--dry] [--families jams|jams2|all]
// Writes tools/ingest/out/candidates-jams.json (family "jams") and
// tools/ingest/out/candidates-jams2.json (families "js13k", "gamedevjs",
// "godot-wild-jam") in the same shape as the pool.
// Sources: GitHub search restricted to repos that carry an accepted licence and
// link a play page we can open in a browser without a build step.
import fs from 'node:fs';
import path from 'node:path';
import { LICENCES, normaliseLicence } from './harvest.mjs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const DRY = process.argv.includes('--dry');
const familiesArg = process.argv.indexOf('--families');
const FAMILIES = familiesArg > -1 ? process.argv[familiesArg + 1] : 'all';
const RUN_JAMS = FAMILIES === 'all' || FAMILIES === 'jams';
const RUN_JAMS2 = FAMILIES === 'all' || FAMILIES === 'jams2';
const PROGRESS = path.join(OUT, 'jams2-progress.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Jam phrases we look for in a README, paired with the licences we accept. */
const PATTERNS = [
  'game-jam in:readme',
  'ludum dare in:readme',
  'gmtk jam in:readme',
  'js13k in:readme',
];
const LICENCE_TERMS = ['mit', 'apache-2.0', 'gpl-3.0', 'cc0-1.0', 'unlicense'];

/** The three jam families this file adds: js13k by year, Gamedev.js, Godot Wild Jam. */
const JAM2 = [
  {
    family: 'js13k',
    queries: [
      'topic:js13k',
      'topic:js13kgames',
      'topic:js13k-games',
      'js13k in:name',
      'js13kgames in:name',
      'topic:js13k-2025',
      'topic:js13k-2024',
      'js13k2025 in:name',
      'js13k2024 in:name',
      'js13k2023 in:name',
      'js13k2022 in:name',
    ],
  },
  {
    family: 'gamedevjs',
    queries: [
      'topic:gamedevjs',
      'topic:gamedev-js',
      'gamedevjs in:name',
      'gamedevjs in:readme',
      'gamedev.js jam in:readme',
    ],
  },
  {
    family: 'godot-wild-jam',
    queries: [
      'topic:godot-wild-jam',
      'topic:godotwildjam',
      'godotwildjam in:name',
      'godot wild jam in:readme',
      '"godot wild jam" export web',
    ],
  },
];

/** A play page we can open in a browser without a build step. */
const PLAY_HOSTS = /^https?:\/\/([a-z0-9-]+\.)*github\.io\//i;
const STATIC_HOSTS = /^https?:\/\/([a-z0-9-]+\.)*(netlify\.app|vercel\.app|pages\.dev|itch\.io|js13kgames\.com|play\.js13kgames\.com)\//i;
const NOT_A_GAME_HOST = /(github\.com|gitlab\.com|itch\.io\/(?!.*\/(?!.*\/))|npmjs\.com|youtube\.com|discord\.gg|ldjam\.com|godotengine\.org|gamedevjs\.com\/jam|itch\.io\/jam)/i;

function clean(url) {
  return String(url ?? '').trim().replace(/[)'",.]+$/, '').replace(/\/+$/, '');
}

function slugOf(repo) {
  return repo.split('/').pop().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function titleOf(name) {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/\b(js13k|js13kgames|gmtk|ldjam|ld|game|jam|html5|web)\b/gi, (m) => (m.length <= 3 ? m.toUpperCase() : m[0].toUpperCase() + m.slice(1).toLowerCase()))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

async function search(query, page = 1) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100&page=${page}`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': UA } });
    if (res.status === 403 || res.status === 429) {
      console.error('  rate limited, waiting 60 s');
      await sleep(60000);
      continue;
    }
    if (!res.ok) {
      console.error(`  ${res.status} for ${query}`);
      return [];
    }
    const body = await res.json();
    return body.items ?? [];
  }
  return [];
}

async function readme(fullName) {
  for (const name of ['README.md', 'readme.md', 'README.markdown', 'Readme.md']) {
    const url = `https://raw.githubusercontent.com/${fullName}/HEAD/${name}`;
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } });
      if (res.ok) return await res.text();
    } catch {
      // try the next spelling
    }
  }
  return '';
}

const NOT_A_GAME_NAME = /(awesome|public-apis|public-api-lists|tutorial|course|template|boilerplate|starter|docs?(-|$)|resources?(-|$)|list-of|cheatsheet|interview|roadmap|portfolio|blog$|icons?$|sample|collection|startups?|\bfoss\b|tool-?collection|stuff|teaching|\bvfx\b|\blpp\b|audio-startups|viewports|communities|datastar|^tech$|tinyfont|learn3d|brakeza|magictools|sprite-sheet|engine$|librar|framework|toolkit|micro-?lib|\bsdk\b|^ld\d+$|^gmtk|^js13k(-|$)|^godot-wild-jam$|^gamedevjs$)/i;

/** The repo's own Pages site is owner.github.io/repo. Anything else is another
 * project's page that the README happens to link, and it is almost never the
 * game of this repo. */
function isOwnPages(link, repo) {
  try {
    const url = new URL(link);
    const owner = repo.owner.login.toLowerCase().replace(/\./g, '');
    const host = url.hostname.toLowerCase().replace(/\./g, '');
    if (host !== `${owner}.github.io`) return false;
    const firstPath = url.pathname.split('/').filter(Boolean)[0] ?? '';
    const name = repo.name.toLowerCase();
    if (!firstPath) return true;
    return firstPath.toLowerCase() === name || name.startsWith(firstPath.toLowerCase());
  } catch {
    return false;
  }
}

/** A jam repo almost always deploys to <owner>.github.io/<repo>. */
function predictedPagesUrl(repo) {
  const owner = repo.owner.login.toLowerCase().replace(/\./g, '-');
  return `https://${owner}.github.io/${repo.name.toLowerCase()}`;
}

/** True when the URL answers and the page looks like a browser build. */
async function isPlayablePage(url) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'text/html,*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return false;
    const type = res.headers.get('content-type') ?? '';
    if (!/html/i.test(type)) return false;
    const body = (await res.text()).slice(0, 200000).toLowerCase();
    // An itch game page carries its build in an embedded player, not a canvas.
    if (/^([a-z0-9-]+\.)?itch\.io$/.test(new URL(url).hostname.toLowerCase())) {
      return /id="game_drop"|game_frame|html-classic\.itch\.zone/.test(body);
    }
    // Everywhere else the build must paint a canvas. A listing or a docs page
    // only mentions an engine, so an engine name alone is not enough.
    return /<canvas/.test(body);
  } catch {
    return false;
  }
}

/** URLs a jam family almost always publishes to, tried before the README links. */
function seedUrls(repo, family) {
  const name = repo.name;
  const owner = repo.owner.login.toLowerCase();
  if (family === 'js13k') {
    // play.js13kgames.com is the page that paints the game; the entry pages on
    // js13kgames.com are a client-rendered listing with no canvas.
    return [`https://play.js13kgames.com/${name}`];
  }
  if (family === 'gamedevjs' || family === 'godot-wild-jam') {
    return [`https://${owner}.itch.io/${name.toLowerCase()}`, `https://${owner}.itch.io/${name.toLowerCase().replace(/[-_]+/g, '-')}`];
  }
  return [];
}

/** Pick the first play URL that answers and shows a build. */
async function playUrlOf(repo, readmeText, family = '') {
  if (NOT_A_GAME_NAME.test(`${repo.name} ${repo.description ?? ''}`)) return '';
  const hosted = /^https?:\/\/([a-z0-9-]+\.)?(itch\.io|js13kgames\.com|play\.js13kgames\.com)\//i;
  const home = clean(repo.homepage);
  const links = [...readmeText.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)].map((m) => clean(m[0]));
  const tries = [...seedUrls(repo, family)];
  if (home && isOwnPages(home, repo)) tries.push(home);
  if (home && (STATIC_HOSTS.test(home) || hosted.test(home)) && !NOT_A_GAME_HOST.test(home)) tries.push(home);
  for (const link of links) if (isOwnPages(link, repo)) tries.push(link);
  tries.push(predictedPagesUrl(repo));
  for (const link of links) if ((STATIC_HOSTS.test(link) || hosted.test(link)) && !NOT_A_GAME_HOST.test(link)) tries.push(link);
  for (const raw of [...new Set(tries)]) {
    if (isListingPage(raw)) continue;
    const url = raw.replace(/^http:\/\/(js13kgames\.com|play\.js13kgames\.com)/i, 'https://$1');
    if (await isPlayablePage(url)) return url;
  }
  return '';
}

/** Index pages and docs, not a game: /entries, /entries/2020, /docs, /jam, /games. */
function isListingPage(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === 'itch.io' || host === 'www.itch.io') return true;
    const pathSegments = parsed.pathname.split('/').filter(Boolean);
    const last = (pathSegments[pathSegments.length - 1] ?? '').toLowerCase();
    if (['entries', 'games', 'jam', 'jams', 'docs', 'butler'].includes(last)) return true;
    if (/^(19|20)\d{2}$/.test(last)) return true;
    if (pathSegments.some((s) => /^(docs|documentation|butler|wiki)$/i.test(s))) return true;
    return false;
  } catch {
    return true;
  }
}

/** Run a task over a list with a fixed number of parallel workers. */
async function mapLimit(items, limit, task) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await task(items[index]);
    }
  });
  await Promise.all(workers);
  return out;
}

function yearOf(repo) {
  const text = `${repo.description ?? ''} ${repo.name ?? ''}`;
  const m = text.match(/\b(20(1[2-9]|2[0-6]))\b/);
  if (m) return Number(m[1]);
  const stamp = repo.created_at ?? repo.pushed_at ?? '';
  const y = Number(String(stamp).slice(0, 4));
  return Number.isFinite(y) && y > 2000 ? y : undefined;
}

/** The js13kGames entries carry the jam year in the name, the description or a topic. */
function js13kYear(repo) {
  const text = `${repo.name ?? ''} ${repo.description ?? ''} ${(repo.topics ?? []).join(' ')}`;
  const matches = [...text.matchAll(/\b20(1[2-9]|2[0-6])\b/g)].map((m) => Number(m[0]));
  if (matches.length) return Math.max(...matches);
  if (!/js13k/i.test(`${repo.name} ${repo.description ?? ''}`)) return undefined;
  return yearOf(repo);
}

async function main() {
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  let pool = [];
  try {
    pool = JSON.parse(fs.readFileSync(path.join(OUT, 'pool.json'), 'utf8'));
  } catch {
    pool = [];
  }
  const knownRepos = new Set([...games, ...pool].map((g) => clean(g.repo).toLowerCase()));
  const knownUrls = new Set([...games, ...pool].map((g) => clean(g.playUrl ?? g.homepage).toLowerCase()));

  const seen = new Set();
  const candidates = [];
  const counts = {};
  let duplicates = 0;
  let rejectedLicence = 0;
  let rejectedNoBuild = 0;

  if (RUN_JAMS) {
    for (const pattern of PATTERNS) {
      counts[pattern] = 0;
      for (const licence of LICENCE_TERMS) {
        const query = `${pattern} license:${licence}`;
        const items = (await search(query)).slice(0, 60);
        console.error(`${query}: ${items.length}`);
        const checked = await mapLimit(items, 8, async (repo) => {
          const fullName = repo.full_name;
          if (seen.has(fullName)) return null;
          seen.add(fullName);
          const licenceId = normaliseLicence(repo.license?.spdx_id ?? '');
          if (!LICENCES.has(licenceId)) {
            rejectedLicence += 1;
            return null;
          }
          const text = await readme(fullName);
          const playUrl = await playUrlOf(repo, text);
          if (!playUrl) {
            rejectedNoBuild += 1;
            return null;
          }
          return { repo, licenceId, playUrl };
        });
        for (const hit of checked) {
          if (!hit) continue;
          const { repo, licenceId, playUrl } = hit;
          if (knownRepos.has(clean(repo.html_url).toLowerCase()) || knownUrls.has(playUrl.toLowerCase())) {
            duplicates += 1;
            continue;
          }
          knownUrls.add(playUrl.toLowerCase());
          counts[pattern] += 1;
          candidates.push({
            slug: slugOf(repo.full_name),
            title: titleOf(repo.name),
            repo: clean(repo.html_url),
            licence: licenceId,
            homepage: playUrl,
            playUrl,
            description: (repo.description ?? '').replace(/\s+/g, ' ').trim(),
            year: yearOf(repo),
            stars: repo.stargazers_count ?? 0,
            source: 'jams',
          });
        }
        await sleep(6500);
      }
    }

    // Same slug twice under different repos is fine, but the pool keys on slug.
    const bySlug = new Map();
    for (const candidate of candidates) {
      if (!bySlug.has(candidate.slug)) bySlug.set(candidate.slug, candidate);
    }
    const final = [...bySlug.values()];

    console.log(`patterns: ${JSON.stringify(counts)}`);
    console.log(`licence rejected: ${rejectedLicence}, no browser build: ${rejectedNoBuild}, duplicates: ${duplicates}`);
    console.log(`candidates: ${final.length}`);

    if (DRY) {
      for (const c of final.slice(0, 10)) console.log(`  ${c.slug} | ${c.licence} | ${c.playUrl}`);
      console.log('dry run: nothing written');
    } else {
      const file = path.join(OUT, 'candidates-jams.json');
      fs.writeFileSync(file, `${JSON.stringify(final, null, 1)}\n`);
      console.log(`wrote ${file}`);
    }
  }

  if (RUN_JAMS2) await main2({ knownRepos, knownUrls });
}

/** The three newer jam families: js13k by year, Gamedev.js, Godot Wild Jam. */
async function main2({ knownRepos, knownUrls }) {
  let progress = { done: {}, candidates: [] };
  try {
    progress = JSON.parse(fs.readFileSync(PROGRESS, 'utf8'));
  } catch {
    progress = { done: {}, candidates: [] };
  }
  const seen = new Set(progress.candidates.map((c) => c.repo.toLowerCase()));
  const localUrls = new Set(progress.candidates.map((c) => c.playUrl.toLowerCase()));
  const byFamily = {};
  const drops = { licence: 0, noBuild: 0, duplicates: 0, noYear: 0, notAGame: 0 };

  for (const { family, queries } of JAM2) {
    byFamily[family] = progress.byFamily?.[family] ?? 0;
    for (const query of queries) {
      if (Object.prototype.hasOwnProperty.call(progress.done, query)) {
        console.error(`skip (done) ${query}`);
        continue;
      }
      const items = (await search(query)).slice(0, 100);
      console.error(`${query}: ${items.length}`);
      const checked = await mapLimit(items, 8, async (repo) => {
        const fullName = repo.full_name;
        if (seen.has(fullName)) return null;
        seen.add(fullName);
        const licenceId = normaliseLicence(repo.license?.spdx_id ?? '');
        if (!LICENCES.has(licenceId)) {
          drops.licence += 1;
          return null;
        }
        if (NOT_A_GAME_NAME.test(`${repo.name} ${repo.description ?? ''}`)) {
          drops.notAGame += 1;
          return null;
        }
        const year = family === 'js13k' ? js13kYear(repo) : yearOf(repo);
        if (family === 'js13k' && !year) {
          drops.noYear += 1;
          return null;
        }
        const text = await readme(fullName);
        const playUrl = await playUrlOf(repo, text, family);
        if (!playUrl) {
          drops.noBuild += 1;
          return null;
        }
        return { repo, licenceId, playUrl, year };
      });
      let kept = 0;
      for (const hit of checked) {
        if (!hit) continue;
        const { repo, licenceId, playUrl, year } = hit;
        const repoUrl = clean(repo.html_url).toLowerCase();
        if (knownRepos.has(repoUrl) || knownUrls.has(playUrl.toLowerCase()) || localUrls.has(playUrl.toLowerCase())) {
          drops.duplicates += 1;
          continue;
        }
        knownUrls.add(playUrl.toLowerCase());
        knownRepos.add(repoUrl);
        localUrls.add(playUrl.toLowerCase());
        kept += 1;
        progress.candidates.push({
          slug: slugOf(repo.full_name),
          title: titleOf(repo.name),
          repo: clean(repo.html_url),
          licence: licenceId,
          homepage: playUrl,
          playUrl,
          description: (repo.description ?? '').replace(/\s+/g, ' ').trim(),
          year,
          stars: repo.stargazers_count ?? 0,
          family,
          source: 'jams2',
        });
      }
      byFamily[family] += kept;
      progress.done[query] = kept;
      progress.byFamily = byFamily;
      if (!DRY) fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);
      await sleep(6500);
    }
  }

  // One row per slug: the pool keys on it.
  const bySlug = new Map();
  for (const candidate of progress.candidates) {
    if (!bySlug.has(candidate.slug)) bySlug.set(candidate.slug, candidate);
  }
  const final = [...bySlug.values()];

  console.log(`jams2 by family: ${JSON.stringify(byFamily)}`);
  console.log(`drops: ${JSON.stringify(drops)}`);
  console.log(`candidates: ${final.length} (slug duplicates dropped: ${progress.candidates.length - final.length})`);

  if (DRY) {
    for (const c of final.slice(0, 12)) console.log(`  ${c.slug} | ${c.family} | ${c.licence} | ${c.playUrl}`);
    console.log('dry run: nothing written');
    return;
  }

  const file = path.join(OUT, 'candidates-jams2.json');
  fs.writeFileSync(file, `${JSON.stringify(final, null, 1)}\n`);
  console.log(`wrote ${file}`);
}

main();
