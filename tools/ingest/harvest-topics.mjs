// Harvest candidate games from GitHub topics, keeping only repos with a
// working live web build.
//
// Usage:
//   node tools/ingest/harvest-topics.mjs --dry
//   node tools/ingest/harvest-topics.mjs [--max-queries 25] [--readme 20]
//
// Writes tools/ingest/out/candidates-topics.json in the pool shape and keeps a
// progress file so a stopped run continues where it left off.
//
// The search API allows 10 requests a minute without a token (6.5 s pause) and
// the core API allows 60 an hour, so README lookups are capped and only made
// for repos that have no homepage field.

import fs from 'node:fs';
import path from 'node:path';
import { LICENCES, normaliseLicence } from './harvest.mjs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const SEARCH = 'https://api.github.com/search/repositories';
const PAUSE = 6500;

const TOPICS = ['html5-game', 'browser-game', 'phaser', 'babylonjs', 'threejs', 'godot'];

// Second wave: game genres and jam words rather than engines. These topics are
// sorted by stars and paged, because a licence-filtered query only reaches the
// first page of the big ones.
const TOPICS2 = [
  'javascript-game',
  'canvas-game',
  'webgl-game',
  'gamedev',
  'gamejam',
  'roguelike',
  'platformer',
  'arcade-game',
  'puzzle-game',
  'incremental-game',
  'idle-game',
  'tower-defense',
  'space-game',
  'shooter-game',
];
const LICENCE_QUERIES = [
  'mit',
  'apache-2.0',
  'gpl-3.0',
  'gpl-2.0',
  'lgpl-3.0',
  'mpl-2.0',
  'cc0-1.0',
  'bsd-3-clause',
  'unlicense',
  'agpl-3.0',
];

const DRY = process.argv.includes('--dry');
const numArg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const MAX_QUERIES = numArg('--max-queries', 60);
const MAX_README = numArg('--readme', 20);

const SKIP_WORDS =
  /(docker|multiplayer server|dedicated server|login required|sign ?in required|requires download|download the|asset pack|template|boilerplate|starter kit|engine|framework|library|plugin|sdk|api client|editor only|example|tutorial|sample project)/i;

const REPO_HOSTS = /^(https?:\/\/)?(www\.)?(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|npmjs\.com)\//;
const STATIC_HOSTS = /(github\.io|netlify\.app|vercel\.app|pages\.dev|itch\.io|surge\.sh|firebaseapp\.com)/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const candidatesFile = path.join(OUT, 'candidates-topics.json');
const progressFile = path.join(OUT, 'topics-progress.json');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function cleanUrl(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

function slugOf(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function titleOf(name) {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

async function gh(url, accept = 'application/vnd.github+json') {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept, 'x-github-api-version': '2022-11-28' },
  });
  const remaining = res.headers.get('x-ratelimit-remaining');
  const body = accept.includes('raw') ? await res.text() : await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body, remaining };
}

/** First playable URL named in a README body. */
function urlFromReadme(text) {
  if (!text) return '';
  const links = [...text.matchAll(/https?:\/\/[^\s)\]<>"']+/g)].map((m) => cleanUrl(m[0]));
  const live = links.filter((u) => STATIC_HOSTS.test(u) && !REPO_HOSTS.test(u));
  // Prefer a link that looks like the playable build, then any static host.
  const play = live.find((u) => /(play|demo|game|index\.html|dist|build)/i.test(u));
  return play ?? live[0] ?? '';
}

/** Wave 2: the genre and jam topics, top of each list by stars. */
async function mainWave2() {
  const outFile = path.join(OUT, 'candidates-topics2.json');
  const progFile = path.join(OUT, 'topics2-progress.json');

  const games = readJson('data/games.json', []);
  const pool = readJson(path.join(OUT, 'pool.json'), []);
  const wave1 = readJson(candidatesFile, []);
  const previous = readJson(outFile, []);
  const progress = readJson(progFile, { done: [] });

  // A repo already taken by wave 1, by the catalogue or by the pool is a
  // duplicate here too: one entry per repo and per play URL, across all waves.
  const knownRepo = new Set();
  const knownPlay = new Set();
  for (const g of [...games, ...pool, ...wave1, ...previous]) {
    if (g.repo) knownRepo.add(cleanUrl(g.repo).toLowerCase());
    if (g.playUrl) knownPlay.add(cleanUrl(g.playUrl).toLowerCase());
  }

  const fresh = [];
  const rejected = { licence: 0, noBuild: 0, skipWord: 0, duplicate: 0 };
  const perTopic = {};
  let queries = 0;
  let rateLimited = 0;
  const PAGES = numArg('--pages', 2);
  const PER_PAGE = 50;

  for (const topic of TOPICS2) {
    perTopic[topic] = perTopic[topic] ?? { seen: 0, kept: 0 };
    for (let page = 1; page <= PAGES; page += 1) {
      const key = `${topic}|${page}`;
      if (progress.done.includes(key)) continue;
      if (queries >= MAX_QUERIES) break;
      queries += 1;
      const url = `${SEARCH}?q=${encodeURIComponent(`topic:${topic}`)}&sort=stars&order=desc&per_page=${PER_PAGE}&page=${page}`;
      const res = await gh(url);
      if (res.status === 403 || res.status === 429) {
        rateLimited += 1;
        console.log(`rate limited on ${key}, stopping this run`);
        fs.writeFileSync(progFile, `${JSON.stringify(progress, null, 1)}\n`);
        queries = MAX_QUERIES;
        break;
      }
      const items = res.body?.items ?? [];
      perTopic[topic].seen += items.length;
      for (const repo of items) {
        const licenceId = normaliseLicence(repo.license?.spdx_id);
        if (!LICENCES.has(licenceId)) {
          rejected.licence += 1;
          continue;
        }
        const homepage = cleanUrl(repo.homepage);
        const text = `${repo.description ?? ''} ${repo.name}`;
        if (/nuget\.org|readthedocs\.io|\/docs?\//i.test(homepage) || SKIP_WORDS.test(text)) {
          rejected.skipWord += 1;
          continue;
        }
        if (!homepage || REPO_HOSTS.test(homepage) || !/^https:\/\//.test(homepage) || /store\.steampowered|play\.google|apps\.apple/i.test(homepage)) {
          rejected.noBuild += 1;
          continue;
        }
        const repoUrl = cleanUrl(repo.html_url).toLowerCase();
        if (knownRepo.has(repoUrl) || knownPlay.has(homepage.toLowerCase())) {
          rejected.duplicate += 1;
          continue;
        }
        knownRepo.add(repoUrl);
        knownPlay.add(homepage.toLowerCase());
        perTopic[topic].kept += 1;
        fresh.push({
          slug: slugOf(repo.name),
          title: titleOf(repo.name),
          repo: cleanUrl(repo.html_url),
          licence: licenceId,
          homepage,
          playUrl: homepage,
          description: (repo.description ?? '').trim(),
          stars: repo.stargazers_count ?? 0,
          pushedAt: repo.pushed_at ?? '',
          source: 'topics2',
          topic,
        });
      }
      progress.done.push(key);
      fs.writeFileSync(progFile, `${JSON.stringify(progress, null, 1)}\n`);
      await sleep(PAUSE);
    }
  }

  const all = [...previous, ...fresh];
  if (DRY) {
    console.log('--- dry run (wave 2) ---');
    for (const [topic, counts] of Object.entries(perTopic)) {
      console.log(`${topic}: seen ${counts.seen}, kept ${counts.kept}`);
    }
    console.log('rejected:', rejected);
    console.log(`would write ${fresh.length} new candidates (total with previous: ${all.length})`);
    for (const c of fresh.slice(0, 10)) console.log(`  ${c.slug} | ${c.licence} | ${c.playUrl}`);
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(all, null, 1)}\n`);
  console.log('--- wrote candidates-topics2.json ---');
  for (const [topic, counts] of Object.entries(perTopic)) {
    console.log(`${topic}: seen ${counts.seen}, kept ${counts.kept}`);
  }
  console.log('rejected:', rejected, 'rate limited calls:', rateLimited);
  console.log(`new candidates this run: ${fresh.length}, total in file: ${all.length}`);
}

async function main() {
  const games = readJson('data/games.json', []);
  const pool = readJson(path.join(OUT, 'pool.json'), []);
  const known = new Map([...games, ...pool].map((g) => [cleanUrl(g.repo).toLowerCase(), cleanUrl(g.playUrl).toLowerCase()]));
  const knownPlay = new Set([...games, ...pool].map((g) => cleanUrl(g.playUrl).toLowerCase()));
  const knownRepo = new Set([...games, ...pool].map((g) => cleanUrl(g.repo).toLowerCase()));

  const previous = readJson(candidatesFile, []);
  const progress = readJson(progressFile, { done: [], readmeChecked: [] });

  const seen = new Set(previous.map((c) => c.repo.toLowerCase()));
  const seenPlay = new Set(previous.map((c) => cleanUrl(c.playUrl).toLowerCase()));
  const fresh = [];
  const rejected = { licence: 0, noBuild: 0, skipWord: 0, duplicate: 0 };
  const perTopic = {};
  let queries = 0;
  let rateLimited = 0;

  for (const topic of TOPICS) {
    perTopic[topic] = { seen: 0, kept: 0 };
    for (const licence of LICENCE_QUERIES) {
      const key = `${topic}|${licence}`;
      if (progress.done.includes(key)) continue;
      if (queries >= MAX_QUERIES) break;
      queries += 1;
      const q = `topic:${topic} license:${licence}`;
      const url = `${SEARCH}?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=50`;
      const res = await gh(url);
      if (res.status === 403 || res.status === 429) {
        rateLimited += 1;
        console.log(`rate limited on ${key}, stopping this run`);
        fs.writeFileSync(progressFile, `${JSON.stringify(progress, null, 1)}\n`);
        queries = MAX_QUERIES;
        break;
      }
      const items = res.body?.items ?? [];
      perTopic[topic].seen += items.length;
      for (const repo of items) {
        const licenceId = normaliseLicence(repo.license?.spdx_id);
        const homepage = cleanUrl(repo.homepage);
        const text = `${repo.description ?? ''} ${homepage}`;
        if (!LICENCES.has(licenceId)) {
          rejected.licence += 1;
          continue;
        }
        if (/nuget\.org|readthedocs\.io|\/docs?\//i.test(homepage) || SKIP_WORDS.test(`${text} ${repo.name}`)) {
          rejected.skipWord += 1;
          continue;
        }
        if (!homepage || REPO_HOSTS.test(homepage) || !/^https:\/\//.test(homepage)) {
          rejected.noBuild += 1;
          continue;
        }
        const repoUrl = cleanUrl(repo.html_url).toLowerCase();
        if (knownRepo.has(repoUrl) || seen.has(repoUrl) || knownPlay.has(homepage.toLowerCase()) || seenPlay.has(homepage.toLowerCase())) {
          rejected.duplicate += 1;
          continue;
        }
        seen.add(repoUrl);
        seenPlay.add(homepage.toLowerCase());
        perTopic[topic].kept += 1;
        fresh.push({
          slug: slugOf(repo.name),
          title: titleOf(repo.name),
          repo: cleanUrl(repo.html_url),
          licence: licenceId,
          homepage,
          playUrl: homepage,
          description: (repo.description ?? '').trim(),
          stars: repo.stars ?? repo.stargazers_count ?? 0,
          pushedAt: repo.pushed_at ?? '',
          source: 'topics',
          topic,
        });
      }
      progress.done.push(key);
      fs.writeFileSync(progressFile, `${JSON.stringify(progress, null, 1)}\n`);
      await sleep(PAUSE);
    }
  }

  // Repos with no homepage are dropped above; a README pass is left to the
  // next source rather than burning the small core-API budget here.

  const all = [...previous, ...fresh];
  if (DRY) {
    console.log('--- dry run ---');
    for (const [topic, counts] of Object.entries(perTopic)) {
      console.log(`${topic}: seen ${counts.seen}, kept ${counts.kept}`);
    }
    console.log('rejected:', rejected);
    console.log(`would write ${fresh.length} new candidates (total with previous: ${all.length})`);
    console.log('first 10:');
    for (const c of fresh.slice(0, 10)) console.log(`  ${c.slug} | ${c.licence} | ${c.playUrl}`);
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(candidatesFile, `${JSON.stringify(all, null, 1)}\n`);
  console.log('--- wrote candidates-topics.json ---');
  for (const [topic, counts] of Object.entries(perTopic)) {
    console.log(`${topic}: seen ${counts.seen}, kept ${counts.kept}`);
  }
  console.log('rejected:', rejected, 'rate limited calls:', rateLimited);
  console.log(`new candidates this run: ${fresh.length}, total in file: ${all.length}`);
}

if (process.argv.includes('--wave2')) mainWave2();
else main();
