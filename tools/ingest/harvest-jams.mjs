// Harvest jam entries that ship a browser build on GitHub Pages.
// Usage: node tools/ingest/harvest-jams.mjs [--dry]
// Writes tools/ingest/out/candidates-jams.json in the same shape as the pool.
// Sources: GitHub search for jam words in the README, restricted to repos that
// link a *.github.io play page and carry an accepted licence.
import fs from 'node:fs';
import path from 'node:path';
import { LICENCES, normaliseLicence } from './harvest.mjs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const DRY = process.argv.includes('--dry');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Jam phrases we look for in a README, paired with the licences we accept. */
const PATTERNS = [
  'game-jam in:readme',
  'ludum dare in:readme',
  'gmtk jam in:readme',
  'js13k in:readme',
];
const LICENCE_TERMS = ['mit', 'apache-2.0', 'gpl-3.0', 'cc0-1.0', 'unlicense'];

/** A play page we can open in a browser without a build step. */
const PLAY_HOSTS = /^https?:\/\/([a-z0-9-]+\.)*github\.io\//i;
const STATIC_HOSTS = /^https?:\/\/([a-z0-9-]+\.)*(netlify\.app|vercel\.app|pages\.dev)\//i;
const NOT_A_GAME_HOST = /(github\.com|gitlab\.com|itch\.io|npmjs\.com|youtube\.com|discord\.gg|ldjam\.com|js13kgames\.com|godotengine\.org)/i;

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

const NOT_A_GAME_NAME = /(awesome|public-apis|public-api-lists|tutorial|course|template|boilerplate|starter|docs?(-|$)|resources?(-|$)|list-of|cheatsheet|interview|roadmap|portfolio|blog$|icons?$|sample|collection|startups?|\bfoss\b|tool-?collection|stuff|teaching|\bvfx\b|\blpp\b|audio-startups|viewports|communities|datastar|^tech$|tinyfont|learn3d|brakeza|magictools|sprite-sheet|engine$|^ld\d+$|^gmtk|^js13k(-|$))/i;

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
    // A build paints a canvas or ships an engine; a docs site usually does not.
    const engine = /(phaser|pixi|kaboom|melonjs|littlejs|excalibur|unity|godot|three\.min|js13k|webgl|game\.js|game-controller)/.test(body);
    return /<canvas/.test(body) || (engine && /<script/.test(body));
  } catch {
    return false;
  }
}

/** Pick the first play URL that answers and shows a build. */
async function playUrlOf(repo, readmeText) {
  if (NOT_A_GAME_NAME.test(`${repo.name} ${repo.description ?? ''}`)) return '';
  const hosted = /^https?:\/\/([a-z0-9-]+\.)?(itch\.io|js13kgames\.com)\//i;
  const home = clean(repo.homepage);
  const links = [...readmeText.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)].map((m) => clean(m[0]));
  const tries = [];
  if (home && isOwnPages(home, repo)) tries.push(home);
  if (home && (STATIC_HOSTS.test(home) || hosted.test(home)) && !NOT_A_GAME_HOST.test(home)) tries.push(home);
  for (const link of links) if (isOwnPages(link, repo)) tries.push(link);
  tries.push(predictedPagesUrl(repo));
  for (const link of links) if ((STATIC_HOSTS.test(link) || hosted.test(link)) && !NOT_A_GAME_HOST.test(link)) tries.push(link);
  for (const url of [...new Set(tries)]) {
    if (await isPlayablePage(url)) return url;
  }
  return '';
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
    return;
  }

  const file = path.join(OUT, 'candidates-jams.json');
  fs.writeFileSync(file, `${JSON.stringify(final, null, 1)}\n`);
  console.log(`wrote ${file}`);
}

main();
