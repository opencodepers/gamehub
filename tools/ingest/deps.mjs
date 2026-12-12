// Harvest candidate games by the dependency named in the README, not by topic.
// Usage: node tools/ingest/deps.mjs
// Writes tools/ingest/out/candidates-deps.json and out/deps-progress.json.
// No token: the search API allows 10 requests a minute, so every call waits
// 6.5 s. Only repos with an accepted licence and a live, non-repo homepage stay.

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const PAUSE = 6500;
const PAGES = Number(process.env.DEP_PAGES ?? 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Engine names to look for in a README, with the query phrase for each. */
const KEYWORDS = [
  { key: 'phaser', query: 'phaser in:readme' },
  { key: 'kaboom', query: 'kaboom in:readme' },
  { key: 'pixi.js', query: '"pixi.js" in:readme' },
  { key: 'three', query: '"three.js" in:readme' },
  { key: 'excalibur', query: 'excalibur in:readme' },
  { key: 'melonjs', query: 'melonjs in:readme' },
  { key: 'littlejsengine', query: '"littlejs" in:readme' },
  { key: 'godot-web-export', query: 'godot "web export" in:readme' },
];

/** Licence qualifiers the catalogue accepts. */
const LICENCES = [
  'mit',
  'apache-2.0',
  'gpl-3.0',
  'gpl-2.0',
  'agpl-3.0',
  'lgpl-3.0',
  'mpl-2.0',
  'cc0-1.0',
  'bsd-3-clause',
  'bsd-2-clause',
  'unlicense',
];

// Repo and store hosts never hold a playable build.
const REPO_HOSTS = /(^|\.)(github\.com|raw\.githubusercontent\.com|gitlab\.com|bitbucket\.org|codeberg\.org|npmjs\.com|itch\.io|sourceforge\.net)/i;
const BUILD_HOSTS = /(\.github\.io|\.netlify\.app|\.vercel\.app|\.pages\.dev|\.itch\.zone|\.surge\.sh|\.glitch\.me)$/i;

const progress = { started: new Date().toISOString(), queries: [], rateLimited: [], keywords: {} };

function flush() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'deps-progress.json'), `${JSON.stringify(progress, null, 1)}\n`);
}

async function search(query, page) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100&page=${page}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': UA } });
    if (res.status === 403 || res.status === 429) {
      progress.rateLimited.push(query);
      flush();
      await sleep(65000);
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} for ${query} page ${page}`);
    const body = await res.json();
    return { items: body.items ?? [], total: body.total_count ?? 0 };
  }
  return { items: [], total: 0 };
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function titleOf(name) {
  return name
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** A homepage that can hold a build, not a repo page or a store listing. */
function isBuildUrl(raw) {
  if (!raw) return false;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (REPO_HOSTS.test(host)) return false;
  if (!url.pathname || url.pathname === '/') {
    // A bare host is fine only when it is a known static host.
    return BUILD_HOSTS.test(host);
  }
  return true;
}

async function main() {
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const knownRepos = new Set(games.map((g) => g.repo.replace(/\/+$/, '').toLowerCase()));
  const knownUrls = new Set(games.map((g) => g.playUrl.replace(/\/+$/, '').toLowerCase()));

  const found = new Map();
  let first = true;

  for (const { key, query } of KEYWORDS) {
    progress.keywords[key] = { searched: 0, withHomepage: 0, kept: 0 };
    for (const licence of LICENCES) {
      const q = `${query} license:${licence}`;
      let page = 1;
      let items = [];
      do {
        if (!first) await sleep(PAUSE);
        first = false;
        try {
          const result = await search(q, page);
          items = result.items;
          progress.queries.push({ q, page, total: result.total, got: items.length });
          progress.keywords[key].searched += items.length;
        } catch (error) {
          progress.queries.push({ q, page, error: error.message });
          break;
        }
        flush();
        for (const item of items) {
          if (found.has(item.full_name)) continue;
          const repo = `https://github.com/${item.full_name}`;
          if (knownRepos.has(repo.toLowerCase())) continue;
          if (!isBuildUrl(item.homepage)) continue;
          progress.keywords[key].withHomepage += 1;
          const playUrl = item.homepage.replace(/\/+$/, '');
          if (knownUrls.has(playUrl.toLowerCase())) continue;
          found.set(item.full_name, {
            slug: slugify(item.name),
            title: titleOf(item.name),
            repo,
            licence: item.license?.spdx_id ?? '',
            homepage: playUrl,
            description: (item.description ?? '').replace(/\s+/g, ' ').trim(),
            stars: item.stargazers_count ?? 0,
            pushedAt: item.pushed_at ?? '',
            keyword: key,
          });
          progress.keywords[key].kept += 1;
        }
        page += 1;
      } while (items.length === 100 && page <= PAGES);
    }
    console.error(`${key}: kept ${progress.keywords[key].kept}`);
    flush();
  }

  const all = [...found.values()].sort((a, b) => b.stars - a.stars);
  fs.writeFileSync(path.join(OUT, 'candidates-deps.json'), `${JSON.stringify(all, null, 1)}\n`);
  progress.finished = new Date().toISOString();
  progress.candidates = all.length;
  flush();
  console.log(`candidates-deps: ${all.length}`);
  for (const [key, stats] of Object.entries(progress.keywords)) {
    console.log(`${key}: searched ${stats.searched}, homepage ok ${stats.withHomepage}, kept ${stats.kept}`);
  }
  console.log(`searches made: ${progress.queries.length}, rate limited: ${progress.rateLimited.length}`);
}

main();
