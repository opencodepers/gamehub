// bulk.mjs — the repeatable machine that grows the catalogue.
//
// Usage:
//   node tools/ingest/bulk.mjs harvest [--pages=3]      # GitHub search -> out/bulk-candidates.json
//   node tools/ingest/bulk.mjs gate [--limit=N]         # licence, demo URL, is it a game -> cache
//   node tools/ingest/bulk.mjs capture [--limit=N]      # browser: plays? picture? -> cache + shots
//   node tools/ingest/bulk.mjs add [--target=400] [--dry]
//   node tools/ingest/bulk.mjs report
//   node tools/ingest/bulk.mjs all --target=400
//
// Every result is cached in tools/ingest/out/bulk-cache.json, keyed by
// repository, so a second run only checks what is new. Nothing here trusts a
// candidate until it has passed all three gates:
//   gate     no browser: licence file present, demo URL answers 200, a game
//   capture  a browser: the page draws, reacts to input, and the picture shows
//            the game — not a menu, not a blank canvas, not a logo
//   add      writes games.json, screens.json, frames.json and the WebP
//
// The token is read from the environment as `github`. It is never printed and
// never written to a file.
//
// The browser needs the shared libraries that the cloud VM does not install.
// `docs/REPO-MAP.md` and `tools/ingest/README.md` say how to get them.

import fs from 'node:fs';
import path from 'node:path';
import {
  metrics as frameMetrics,
  pick as pickFrame,
  centreDifference,
  wholeDifference,
  FRAME_SHAPE,
} from './frame-score.mjs';
import { clickCanvas, SCHEDULE } from './click.mjs';
import { blockWhy } from './blocklist.mjs';
import { wordWhy, wordBucket } from './wordguard.mjs';
import { featuresOf } from './frame-features.mjs';
import { modelScore } from './frame-model.mjs';

/**
 * The words a start button uses. A page that still shows one eighteen seconds
 * after the click has not started the game, whatever its picture looks like.
 */
const START_TEXT = /^(start|start game|new game|new|play|play now|click to play|tap to start|tap to play|press start|begin|enter|continue|play!)$/i;

/**
 * Read the page, not the picture: a visible start control, and a panel or
 * dialog covering most of the play field. Runs in the page already open.
 */
async function startControls(page, box) {
  const empty = { controls: [], overlay: false };
  const read = async (target) => {
    try {
      return await target.evaluate(
      ({ source, box }) => {
        const re = new RegExp(source, 'i');
        const shown = (el) => {
          const r = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            r.width > 8 &&
            r.height > 8 &&
            style.visibility !== 'hidden' &&
            style.display !== 'none' &&
            Number(style.opacity) > 0.1 &&
            r.bottom > 0 &&
            r.top < innerHeight
          );
        };
        const controls = [];
        for (const el of document.querySelectorAll(
          'button, a, [role="button"], input[type="button"], input[type="submit"]',
        )) {
          const label = (el.innerText || el.value || el.getAttribute('aria-label') || '')
            .trim()
            .replace(/\s+/g, ' ');
          if (!label || label.length > 40) continue;
          if (!re.test(label)) continue;
          if (!shown(el)) continue;
          controls.push(label);
        }
        // A painted panel or dialog over most of the play field is a menu too.
        let overlay = false;
        for (const el of document.querySelectorAll('div, section, dialog, [role="dialog"]')) {
          const style = getComputedStyle(el);
          if (style.position !== 'fixed' && style.position !== 'absolute' && el.tagName !== 'DIALOG') {
            continue;
          }
          if (!shown(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.width * r.height < box.width * box.height * 0.6) continue;
          if (!(el.innerText || '').trim()) continue;
          const background = style.backgroundColor || '';
          if (!background || background === 'rgba(0, 0, 0, 0)' || background === 'transparent') continue;
          if (Number(style.opacity) <= 0.5) continue;
          overlay = true;
          break;
        }
        return { controls: [...new Set(controls)].slice(0, 6), overlay };
      },
      { source: START_TEXT.source, box },
    );
    } catch {
      return empty;
    }
  };
  // The game usually runs in an iframe: read every frame, because that is
  // where its own buttons live.
  const seen = { controls: [], overlay: false };
  for (const frame of page.frames()) {
    const result = await read(frame);
    seen.controls.push(...result.controls);
    seen.overlay = seen.overlay || result.overlay;
  }
  return { controls: [...new Set(seen.controls)].slice(0, 6), overlay: seen.overlay };
}

// A picture below this score is a logo, a menu or a loading screen.
const FRAME_MIN_SCORE = Number(process.env.FRAME_MIN_SCORE ?? 0.5);
// The click rule. 0 is the old rule: the middle of the picture must change
// after a click. A value above 0 is the wider rule: this fraction of a 64 by 64
// grey thumbnail of the whole picture must change after the click.
const CLICK_ANY = Number(process.env.CLICK_ANY ?? 0);
// A fresh browser on purpose after this many pages, before it falls over.
const FRESH_AFTER = 20;
// On a hang: 'page' closes only the hung page and keeps the browser; 'browser'
// replaces the whole browser, as it did before 1.20.0.
const HANG_RULE = process.env.HANG_RULE ?? 'page';

const API = 'https://api.github.com';
const OUT = 'tools/ingest/out';
const SHOTS = 'public/shots';
const CACHE_FILE = path.join(OUT, 'bulk-cache.json');
const CANDIDATE_FILE = path.join(OUT, 'bulk-candidates.json');
const SHOT_WIDTH = 880;
const SHOT_HEIGHT = 495;
const UA = 'gamehub-ingest/1.5 (+https://github.com/opencodepers/gamehub)';
const DAY = process.env.ADDED_DATE ?? new Date().toISOString().slice(0, 10);

const arg = (name, fallback) => {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const step = (process.argv[2] ?? 'report').toLowerCase();

const TOKEN = process.env.github;
if (!TOKEN) {
  console.error('bulk: set the GitHub token in the environment as `github`.');
  process.exit(1);
}

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const normUrl = (value) => clean(value).replace(/\/+$/, '').toLowerCase();
const titleKey = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** SPDX ids the catalogue records. Same list as the tests. */
const LICENCES = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'Zlib', 'Unlicense',
  'CC0-1.0', 'CC-BY-SA-3.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-PDM-1.0', 'NGPL',
  'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only', 'AGPL-3.0-only',
  'GPL-2.0-or-later', 'GPL-3.0-or-later', 'LGPL-2.1-or-later', 'LGPL-3.0-or-later', 'AGPL-3.0-or-later',
]);

/** Short ids GitHub still returns for older repositories. */
const LICENCE_ALIAS = {
  'GPL-2.0': 'GPL-2.0-only',
  'GPL-3.0': 'GPL-3.0-only',
  'LGPL-2.1': 'LGPL-2.1-only',
  'LGPL-3.0': 'LGPL-3.0-only',
  'AGPL-3.0': 'AGPL-3.0-only',
  'BSD-2-Clause-FreeBSD': 'BSD-2-Clause',
  'CC-BY-3.0': 'CC-BY-4.0',
};

const GENRES = ['Action', 'Platformer', 'Puzzle', 'Strategy', 'RPG', 'Simulation', 'Idle', 'Board & Cards'];

// ---------------------------------------------------------------------------
// GitHub API, paged and rate-limit aware.
// ---------------------------------------------------------------------------

let searchRemaining = 30;
let searchReset = 0;
let coreRemaining = 5000;

/** One API call. Waits for a window when the limit is spent, then retries twice. */
async function api(url, { search = false } = {}) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (search && searchRemaining < 2) await waitForReset(searchReset);
    // A spent core window is waited out, not a reason to answer null: a null
    // is indistinguishable from "no such repository" to the caller.
    if (!search && coreRemaining < 5) {
      console.log('core rate limit reached, waiting 60s');
      await sleep(60000);
      continue;
    }
    const res = await fetch(`${API}${url}`, {
      headers: {
        authorization: `Bearer ${TOKEN}`,
        accept: 'application/vnd.github+json',
        'user-agent': UA,
        'x-github-api-version': '2022-11-28',
      },
      signal: AbortSignal.timeout(30000),
    });
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000;
    if (search) {
      if (remaining !== null) searchRemaining = Number(remaining);
      if (reset) searchReset = reset;
    } else if (remaining !== null) {
      coreRemaining = Number(remaining);
    }
    if (res.status === 200) return res.json();
    if (res.status === 404) return null;
    if (res.status === 403 || res.status === 429 || res.status === 422) {
      if (res.status === 422) return null;
      await waitForReset(reset || Date.now() + 60000);
      continue;
    }
    if (res.status >= 500) {
      await sleep(4000);
      continue;
    }
    return null;
  }
  return null;
}

async function waitForReset(reset) {
  const wait = Math.max(5, Math.min(900, Math.ceil((reset - Date.now()) / 1000) + 2));
  console.log(`rate limit reached, waiting ${wait}s`);
  await sleep(wait * 1000);
}

async function mapLimit(items, limit, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length) {
        const item = queue.shift();
        await worker(item);
      }
    }),
  );
}

// ---------------------------------------------------------------------------
// The cache.
// ---------------------------------------------------------------------------

function loadCache() {
  if (!fs.existsSync(CACHE_FILE)) return { version: 1, updated: '', repos: {} };
  // Another process may be swapping the file in; a short parse failure is retried.
  let cache;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      break;
    } catch (error) {
      if (attempt === 5) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
    }
  }
  cache.repos ??= {};
  return cache;
}

function saveCache(cache) {
  cache.updated = new Date().toISOString();
  fs.mkdirSync(OUT, { recursive: true });
  // Write beside the cache and rename, so a reader never sees half a file.
  const temp = `${CACHE_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(temp, `${JSON.stringify(cache, null, 1)}\n`);
  fs.renameSync(temp, CACHE_FILE);
}

/**
 * An itch.io or Internet Archive row has a game page, not a repository. It is
 * keyed by that page, so the progress files, the duplicate checks and the
 * credit line all work on the one URL a reader can open.
 */
const isItch = (row) => row.source === 'itch';
const isArchive = (row) => row.source === 'archive';
const isExternal = (row) => isItch(row) || isArchive(row);

/** The source a reader can check: a repository, an itch.io page or an item. */
const sourceUrl = (row) =>
  isItch(row)
    ? row.playUrl ?? row.page
    : isArchive(row)
      ? row.page
      : /^https?:\/\//.test(row.repo)
        ? row.repo
        : `https://github.com/${row.repo}`;

function loadCandidates() {
  return fs.existsSync(CANDIDATE_FILE) ? JSON.parse(fs.readFileSync(CANDIDATE_FILE, 'utf8')) : [];
}

/** A slug the catalogue and the pruned list do not use. */
function taken() {
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const pruned = ['pruned-all.json', 'pruned.json']
    .filter((file) => fs.existsSync(path.join(OUT, file)))
    .flatMap((file) => JSON.parse(fs.readFileSync(path.join(OUT, file), 'utf8')).map((row) => row.slug));
  return {
    games,
    slug: new Set([...games.map((row) => row.slug), ...pruned]),
    title: new Set(games.map((row) => titleKey(row.title))),
    url: new Set(games.map((row) => normUrl(row.playUrl))),
    repo: new Set(games.map((row) => normUrl(row.repo))),
  };
}

// ---------------------------------------------------------------------------
// Step 1: harvest. Search topics and words, page through the results.
// ---------------------------------------------------------------------------

const TOPICS = [
  'html5-game', 'html5-games', 'html5', 'canvas-game', 'canvas', 'browser-game',
  'javascript-game', 'web-game', 'webgl-game', 'phaser', 'phaser-game', 'phaserjs',
  'pixi', 'pixijs', 'pixi-game', 'kaboom', 'kaboomjs', 'threejs', 'three-js',
  'babylonjs', 'babylon-js', 'godot', 'godot-html5', 'godot-web', 'love2d',
  'love2d-game', 'gdevelop', 'construct', 'construct3', 'game-jam', 'js13kgames',
  'gamedev', 'roguelike', 'platformer', 'tower-defense', 'idle-game', 'puzzle-game',
  'shooter-game', 'webgl', 'game', 'games',
  // Engines and genres the first pass did not reach.
  'playcanvas', 'melonjs', 'excaliburjs', 'impactjs', 'cocos2d', 'defold', 'unity-webgl',
  'godot-game', 'love2d-game', 'javascript-games', 'html5-games', 'js-game', 'canvas-games',
  'game-development', 'indie-game', 'browser-games', 'multiplayer-game', 'arcade-game',
  'endless-runner', 'match3', 'metroidvania', 'roguelite', 'deckbuilder', 'text-adventure',
  'visual-novel', 'tower-defence', 'twin-stick-shooter', 'shoot-em-up', 'city-builder',
  'farm-game', 'idle-games', 'incremental-game', 'typing-game', 'word-game', 'quiz-game',
  'memory-game', 'snake-game', 'breakout-game', 'pinball-game', 'racing-game', 'rhythm-game',
  'space-shooter', 'zombie-game', 'dungeon-crawler', 'platformer-game', 'puzzle-game',
  'game-jam-game', 'js13k-games', 'ldjam', 'gmtk-jam', 'game-off',
  // Jam archives and the engines small games ship with.
  'gamejam', 'game-jam-entry', 'ludum-dare', 'kiwijam', 'gameoff', '7drl', 'procjam',
  'phaser3', 'threejs-game', 'babylon-game', 'pixi-games', 'kaboom-games',
  'gdevelop-games', 'construct-games', 'godot-games', 'webgl-games', 'minigames',
  'small-games', 'sdl2-game', 'raylib-game', 'wasm-game', 'emscripten-game',
];

const KEYWORDS = [
  // Engines and libraries named in the description of a real game.
  'html5 game', 'canvas game', 'browser game', 'javascript game', 'web game',
  'phaser game', 'pixi game', 'kaboom game', 'three.js game', 'babylon.js game',
  'godot web export', 'love2d web', 'gdevelop game', 'construct 3 game',
  // Genre words, so the thin genres get pushed as well as the crowded one.
  'tower defense game', 'roguelike browser', 'platformer browser game', 'puzzle game browser',
  'idle game browser', 'incremental game', 'shooter browser game', 'bullet hell game',
  'metroidvania browser', 'match 3 game', 'word game browser', 'card game browser',
  'board game browser', 'racing game browser', 'rhythm game browser', 'space shooter game',
  'dungeon crawler browser', 'sandbox game browser', 'visual novel browser', 'sokoban game',
  '2048 game', 'breakout game', 'snake game browser', 'text adventure browser',
  'tycoon game browser', 'farming game browser', 'strategy game browser', 'arcade game browser',
  'retro game browser', 'physics game browser',
  'built with phaser', 'made with phaser', 'made with godot', 'godot web export game',
  'playable in the browser', 'play in your browser game', 'no install game browser',
  'single player browser game', 'local multiplayer browser', 'endless runner game',
  'match 3 browser game', 'tower defence browser game', 'deck builder game browser',
  'city builder browser', 'escape room game browser', 'typing game browser',
  'memory game browser', 'quiz game browser', 'pixel art game browser',
  'minimalist game browser', 'game jam browser build', 'js13k game', 'ludum dare game',
  'game jam entry playable', 'playable game demo', 'game with source code browser',
  'tilemap game javascript', 'sprite game javascript', 'voxel game browser',
  'raycaster game javascript', 'emscripten game', 'wasm game browser',
  'raylib web game', 'pygame web game', 'love2d html5 game',
];

/**
 * Description phrases, asked with `in:description`. A phrase is a stronger
 * sign than a topic: a repository that says it is a browser game usually is
 * one, whatever else it carries.
 */
const PHRASES = [
  '"html5 game"',
  '"browser game"',
  '"playable in your browser"',
  '"canvas game"',
  '"made in 48 hours"',
  '"game jam entry"',
];

/** The star bands of a sliced query. */
const STAR_BANDS = ['0', '1..2', '3..9', '10..49', '50..499', '>=500'];

/** Every page of one search, up to the 1,000-result cap. */
async function searchPages(q, label, source, cache, seen) {
  let added = 0;
  let total = 0;
  for (let page = 1; page <= 10; page += 1) {
    const url = `/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=${page}`;
    const body = await api(url, { search: true });
    if (!body?.items?.length) break;
    total = body.total_count ?? total;
    for (const item of body.items) {
      if (record(cache, seen, item, { label, source })) added += 1;
    }
    if (body.items.length < 100) break;
  }
  return { added, total };
}

/**
 * One query, sliced until every slice fits under the 1,000-result cap. A query
 * that is capped is asked again per star band, and a band that is still capped
 * is asked again per year of the last push. Each slice is its own search, so a
 * popular topic no longer stops at a thousand rows.
 */
async function searchSliced(q, label, source, cache, seen) {
  const base = await searchPages(q, label, source, cache, seen);
  let added = base.added;
  let slices = 1;
  let total = base.total;
  if (base.total >= 1000) {
    const now = new Date().getFullYear();
    for (const band of STAR_BANDS) {
      const bandQuery = `${q} stars:${band}`;
      const bandResult = await searchPages(bandQuery, `${label} stars:${band}`, source, cache, seen);
      added += bandResult.added;
      slices += 1;
      total += bandResult.total;
      if (bandResult.total < 1000) continue;
      for (let year = 2013; year <= now; year += 1) {
        const yearQuery = `${bandQuery} pushed:${year}-01-01..${year}-12-31`;
        const yearResult = await searchPages(yearQuery, `${label} stars:${band} ${year}`, source, cache, seen);
        added += yearResult.added;
        slices += 1;
        total += yearResult.total;
      }
    }
  }
  return { added, total, slices };
}

async function harvestSearch() {
  const cache = loadCache();
  const seen = new Set(Object.keys(cache.repos));
  const queries = [
    ...TOPICS.map((topic) => ({ q: `topic:${topic} fork:false`, label: `topic:${topic}` })),
    ...KEYWORDS.map((words) => ({ q: `${words} in:name,description,readme fork:false`, label: words })),
    ...PHRASES.map((words) => ({ q: `${words} in:description fork:false`, label: `phrase:${words}` })),
  ];
  const only = arg('query', '');
  // --new skips a query every earlier run already asked, which saves the whole
  // search window when only a few queries were added to the lists above.
  const asked = new Set(Object.values(cache.repos).flatMap((row) => row.queries ?? []));
  const list = (only ? queries.filter((row) => row.label.includes(only)) : queries).filter(
    (row) => !flag('new') || !asked.has(row.label),
  );
  console.log(`harvest: ${list.length} queries to ask`);
  let added = 0;

  for (const { q, label } of list) {
    const result = await searchSliced(q, label, 'search', cache, seen);
    added += result.added;
    console.log(`${label}: ${result.total} results in ${result.slices} slices, ${result.added} new repositories`);
    saveCache(cache);
  }

  const rows = Object.values(cache.repos).sort((a, b) => b.stars - a.stars);
  fs.writeFileSync(CANDIDATE_FILE, `${JSON.stringify(rows, null, 1)}\n`);
  console.log(`harvest: ${rows.length} repositories in the pool, ${added} new this run`);
}

/**
 * One row in the cache, from a GitHub repository object. Every source uses the
 * same shape, so the gate and the capture do not care where a game came from.
 * The source is kept, because the report counts games by where they were found.
 */
function record(cache, seen, item, { label, source, playUrl = '' }) {
  const repo = item.full_name;
  if (!repo) return false;
  if (seen.has(repo)) {
    const row = cache.repos[repo];
    row.queries ??= [];
    if (!row.queries.includes(label)) row.queries.push(label);
    if (playUrl && !row.playHint) row.playHint = playUrl;
    return false;
  }
  seen.add(repo);
  cache.repos[repo] = {
    repo,
    name: item.name,
    owner: item.owner?.login ?? repo.split('/')[0],
    title: clean(item.name),
    description: clean(item.description ?? ''),
    stars: item.stargazers_count ?? 0,
    pushedAt: item.pushed_at ?? '',
    createdAt: item.created_at ?? '',
    licence: LICENCE_ALIAS[item.license?.spdx_id] ?? item.license?.spdx_id ?? '',
    licenceName: item.license?.name ?? '',
    licenceFile: Boolean(item.license),
    homepage: clean(item.homepage ?? ''),
    archived: Boolean(item.archived),
    fork: Boolean(item.fork),
    size: item.size ?? 0,
    topics: item.topics ?? [],
    links: [],
    demo: '',
    playHint: playUrl,
    source,
    queries: [label],
    gate: null,
    capture: null,
  };
  return true;
}

/**
 * Source 2a: the js13kGames organisation. Every repository under it is a jam
 * entry, and the jam hosts the play page for each one.
 */
async function harvestOrg(cache, seen) {
  let added = 0;
  for (let page = 1; page <= 30; page += 1) {
    const body = await api(`/orgs/js13kGames/repos?per_page=100&page=${page}&type=public`);
    if (!body?.length) break;
    for (const item of body) {
      const slug = String(item.name).toLowerCase();
      if (record(cache, seen, item, { label: 'js13k-org', source: 'js13k', playUrl: `https://play.js13kgames.com/${slug}/` })) {
        added += 1;
      }
    }
    console.log(`js13kGames org page ${page}: ${body.length} repositories, ${added} new`);
    saveCache(cache);
    if (body.length < 100) break;
  }
  return added;
}

/** Source 2b: jam topics, where a repository is an entry to a game jam. */
const JAM_TOPICS = ['js13k', 'js13kgames', 'ludum-dare', 'ggj', 'game-jam', 'gamedevjs', 'game-jam-entry', 'ludumdare'];

async function harvestJam(cache, seen, pages) {
  let added = 0;
  for (const topic of JAM_TOPICS) {
    for (let page = 1; page <= pages; page += 1) {
      const body = await api(`/search/repositories?q=${encodeURIComponent(`topic:${topic} fork:false`)}&sort=stars&order=desc&per_page=100&page=${page}`, { search: true });
      if (!body?.items?.length) break;
      for (const item of body.items) {
        if (record(cache, seen, item, { label: `jam:${topic}`, source: 'jam' })) added += 1;
      }
      console.log(`jam topic ${topic} page ${page}: ${body.items.length} rows, ${added} new`);
      if (body.items.length < 100) break;
    }
    saveCache(cache);
  }
  return added;
}

/**
 * Source 2c: GitHub code search for a playable build. A repository with a
 * `dist/`, `build/` or `docs/` index.html that holds a canvas is very likely a
 * game with a published web build.
 */
const BUILD_QUERIES = [
  'canvas path:dist',
  'getContext path:dist',
  'requestAnimationFrame path:dist',
  'canvas path:"dist/index.html"',
  'canvas path:"docs/index.html"',
];

async function harvestBuilds(cache, seen) {
  let added = 0;
  for (const query of BUILD_QUERIES) {
    for (let page = 1; page <= 3; page += 1) {
      const body = await api(
        `/search/code?q=${encodeURIComponent(query)}&per_page=100&page=${page}`,
        { search: true },
      );
      if (!body?.items?.length) {
        console.log(`code search ${query} page ${page}: 0`);
        break;
      }
      for (const hit of body.items) {
        const item = hit.repository;
        if (!item) continue;
        if (record(cache, seen, item, { label: `code:${query.split(' ')[0]}`, source: 'build' })) added += 1;
      }
      console.log(`code search ${query} page ${page}: ${body.items.length} files, ${added} new repositories`);
      if (body.items.length < 100) break;
      await sleep(7000);
    }
    saveCache(cache);
    await sleep(7000);
  }
  return added;
}

/** Ask every source, or only the one named by --source. */
async function harvest() {
  const mode = arg('source', 'search');
  const pages = Number(arg('pages', '3'));
  const cache = loadCache();
  const seen = new Set(Object.keys(cache.repos));
  const before = seen.size;
  let added = 0;

  if (mode === 'search' || mode === 'all') added += await harvestSearch();
  if (mode === 'org' || mode === 'jam' || mode === 'all') added += await harvestOrg(cache, seen);
  if (mode === 'jam' || mode === 'all') added += await harvestJam(cache, seen, pages);
  if (mode === 'build' || mode === 'all') added += await harvestBuilds(cache, seen);

  // A source saves the cache itself, so the summary reads the file, not the
  // copy this call started with.
  const latest = loadCache();
  const rows = Object.values(latest.repos).sort((a, b) => b.stars - a.stars);
  fs.writeFileSync(CANDIDATE_FILE, `${JSON.stringify(rows, null, 1)}\n`);
  console.log(`harvest (${mode}): ${rows.length} repositories in the pool, ${rows.length - before} new in this call`);
  void added;
}

// ---------------------------------------------------------------------------
// Step 2: gate. No browser. Licence, demo URL, and is it a game.
// ---------------------------------------------------------------------------

/**
 * Things that are not games. A description is refused when it names one of
 * these as the thing itself ("a game engine", "a framework for"), not when it
 * only mentions the engine the game was written in.
 */
const NOT_A_GAME = new RegExp(
  [
    '\\bgame engine\\b', '\\bphysics engine\\b', '\\brendering engine\\b',
    '\\bengine (for|to) (make|build|create)', '\\bfor making (games?|game)\\b',
    '\\bto (make|build|create) (your|a|an) (own )?(games?|game)\\b',
    '\\blearn (to|how to) (make|build|code)', '\\btutorial\\b', '\\bcourse\\b',
    '\\basset pack\\b', '\\bsprite ?sheet\\b', '\\btileset\\b',
    '\\bcurated list\\b', '\\bawesome (-| )?list\\b', '\\blist of (open|free|browser)',
    '\\bdocumentation\\b', '\\bapi wrapper\\b', '\\buniversal (game )?launcher\\b',
    '\\bplugin for\\b', '\\bboilerplate\\b', '\\bstarter (kit|template|project)\\b',
    // A game often says which engine or library it was written in, so those
    // words only count when they name the thing itself (see the patterns above).
    '\\brenderer library\\b', '\\bengine framework\\b',
    '\\bskill\\b', '\\bcollection of\\b',
    '^(an?\\s+)?(game\\s+)?(engine|framework|library|toolkit|sdk|plugin|template|boilerplate|starter kit|editor|tool)\\b',
  ].join('|'),
  'i',
);

/** Kinds of software that use a canvas without being a game. */
const NOT_GAME_CATEGORY = new RegExp(
  [
    '\\bchart(s)?\\b', '\\bdashboard\\b', '\\beditor\\b', '\\bgui\\b', '\\buser interface\\b',
    '\\banimation library\\b', '\\bvisuali[sz](er|ation)\\b', '\\bsignature\\b', '\\bmusic player\\b',
    '\\bvideo player\\b', '\\bviewer\\b', '\\bebook\\b', '\\breader\\b', '\\bmanager\\b',
    '\\bautomation\\b', '\\btracker\\b', '\\bplanner\\b', '\\bmind ?map\\b', '\\bassistant\\b',
    '\\bdatabase\\b', '\\bapi\\b', '\\bcompiler\\b', '\\binterpreter\\b', '\\bterminal\\b',
    '\\bserver\\b', '\\bcli\\b', '\\bmodifier\\b', '\\bemulator\\b', '\\blibrary\\b',
    '\\bplatform\\b', '\\bwrapper\\b', '\\bextension\\b', '\\bresearch\\b', '\\bdeploy(ment)?\\b',
    '\\bportfolio\\b', '\\bresume\\b', '\\bpersonal (site|website)\\b', '\\bwallpaper\\b',
  ].join('|'),
  'i',
);

/** Hosts that never hold a playable build. */
const NOT_PLAY = /(^|\.)(github\.com|gitlab\.com|bitbucket\.org|youtube\.com|youtu\.be|twitter\.com|x\.com|discord\.(gg|com)|patreon\.com|ko-fi\.com|buymeacoffee\.com|npmjs\.com|unpkg\.com|jsdelivr\.net|wikipedia\.org|reddit\.com|linkedin\.com|medium\.com|dev\.to|itch\.io\/profile|steampowered\.com|store\.steampowered|\.itch\.io\/devlog|docs\.google\.com|trello\.com|sentry\.io|opencollective\.com|paypal\.com|forms\.gle|google\.com|mastodon|bsky\.app|threads\.net|instagram\.com|facebook\.com|tiktok\.com|vimeo\.com|soundcloud\.com|spotify\.com)$/i;

const GAME_WORD =
  /\b(game|games|gameplay|play|player|arcade|puzzle|shoot|shooter|jump|platformer|platform game|level|score|race|racing|fight|card|board|dungeon|maze|rogue|tower|defend|idle|clicker|quest|enemy|adventure|survive|strategy|sim|tycoon|farm|explore|boss|match|word|chess|dice|tetris|breakout|snake|invaders|space|runner|kart|golf|soccer|pinball|pong|battle|world|hero|craft|mining|city|zombie|slime|robot|ninja|dragon|knight|wizard|island|racer)\b/i;

/** Commercial titles a repository must not be a copy of. */
const COMMERCIAL =
  /\b(mario|zelda|pokemon|metroid|tetris|pac-?man|sonic the hedgehog|minecraft|among us|fortnite|angry birds|candy crush|call of duty|grand theft auto|half-life|portal 2|stardew valley|terraria|vampire survivors|slay the spire|balatro|roblox|skyrim|witcher|hollow knight|celeste|undertale|doom|wolfenstein|street fighter|mortal kombat|crash bandicoot|tomb raider)\b/i;

const PLAY_HOST =
  /^https?:\/\/([a-z0-9-]+\.)*(github\.io|itch\.io|netlify\.app|vercel\.app|pages\.dev|surge\.sh|glitch\.me|repl\.co|neocities\.org|nekoweb\.org|gamejolt\.com|newgrounds\.com|js13kgames\.com|play\.js13kgames\.com|gitlab\.io|bitbucket\.io|herokuapp\.com|onrender\.com|fly\.dev|deno\.dev|workers\.dev|w3spaces\.com|simmer\.io|killedbyapixel\.github\.io)\b/i;

const SKIP_EXT = /\.(png|jpe?g|gif|webp|svg|zip|mp3|ogg|wav|mp4|webm|json|txt|md|yml|yaml|lock)$/i;

/** A repository named after a tool is a tool. */
const TOOL_NAME = /(engine|plugin|template|boilerplate|awesome|starter|sdk|library|framework|docs|documentation|toolkit|skill|asset-?pack|resources)/i;

/** Links in a README that could hold the game itself. */
function demoLinks(readme, candidate) {
  // Any host can serve a game, so a link only has to be off the block list. A
  // game host and a link the README marks as the demo come first; the page
  // itself has to prove it draws a game before it is kept.
  const links = [...String(readme ?? '').matchAll(/https?:\/\/[^\s)>"'`\]]+/gi)]
    .map((match) => match[0].replace(/[.,;:)]+$/, ''))
    .filter((url) => !SKIP_EXT.test(url))
    .filter((url) => {
      try {
        const host = new URL(url).hostname;
        return !NOT_PLAY.test(host) && !/(^|\.)github\.com$/i.test(host);
      } catch {
        return false;
      }
    })
    .sort((a, b) => score(b) - score(a));
  const out = [];
  if (candidate.homepage && !/^https?:\/\/(www\.)?github\.com\//i.test(candidate.homepage)) {
    try {
      if (!NOT_PLAY.test(new URL(candidate.homepage).hostname)) out.push(candidate.homepage);
    } catch {
      /* a broken homepage is no demo */
    }
  }
  // A GitHub Pages site is the usual demo for a small game repository.
  const owner = candidate.owner;
  const name = candidate.name;
  if (/\.github\.io$/i.test(name)) out.push(`https://${owner.toLowerCase()}.github.io/`);
  out.push(`https://${owner.toLowerCase()}.github.io/${name}/`.toLowerCase());
  out.push(...links);
  const seen = new Set();
  return out
    .map((url) => url.replace(/\/+$/, '') + '/')
    .filter((url) => /^https:\/\//i.test(url) && !seen.has(normUrl(url)) && seen.add(normUrl(url)))
    .slice(0, 6);
}

/** How likely a README link is the game itself. */
function score(url) {
  let value = 0;
  if (PLAY_HOST.test(url)) value += 4;
  if (/play|game|demo|build|web/i.test(url)) value += 2;
  if (/html\.itch\.zone/i.test(url)) value += 3;
  if (/github\.io/i.test(url)) value += 2;
  return value;
}

/** Plain text from the raw host, or an empty string. */
async function fetchText(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
    return res.ok ? (await res.text()).slice(0, 200000) : '';
  } catch {
    return '';
  }
}

/**
 * The README as plain text. raw.githubusercontent.com has no API limit, so the
 * token is kept for the calls that need it; the API is the last resort.
 */
async function fetchReadme(repo) {
  for (const name of ['README.md', 'README.markdown', 'readme.md', 'Readme.md', 'README.rst', 'README', '.github/README.md']) {
    const text = await fetchText(`https://raw.githubusercontent.com/${repo}/HEAD/${name}`);
    if (text) return text;
  }
  return '';
}

async function probe(url, depth = 0) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000),
      });
      // itch.io answers 429 to a fast client and then 200 a moment later.
      if (res.status === 429 && attempt < 2) {
        await sleep(6000 + attempt * 6000);
        continue;
      }
      if (!res.ok) return { ok: false, why: `http ${res.status}` };
      const type = res.headers.get('content-type') ?? '';
      if (!/html|xml|text\/plain/i.test(type)) return { ok: false, why: `type ${type.slice(0, 20)}` };
      const html = (await res.text()).slice(0, 500000);
      const frame = `${res.headers.get('x-frame-options') ?? ''} ${res.headers.get('content-security-policy') ?? ''}`;
      const embed = !/deny|sameorigin|frame-ancestors\s+'none'/i.test(frame);
      // The play page must draw on a canvas. A script tag that loads an engine
      // is not enough: store pages and portfolios load those too.
      const hasCanvas = /<canvas[\s>]/i.test(html);
      if (!hasCanvas && depth === 0) {
        // A store page or a wrapper page often frames the real build.
        const src = (/<iframe[^>]+src=["']([^"']+)["']/i.exec(html) ?? [])[1];
        if (src && !/^about:|^javascript:/i.test(src)) {
          const inner = new URL(src, res.url || url);
          const samePage = inner.host === new URL(res.url || url).host;
          if (samePage || PLAY_HOST.test(inner.href)) {
            const found = await probe(inner.href, 1);
            if (found.ok) return { ...found, embed };
          }
        }
      }
      return {
        ok: true,
        finalUrl: clean(res.url || url),
        embed,
        title: decode((/<title[^>]*>([^<]{2,160})<\/title>/i.exec(html) ?? [])[1] ?? ''),
        hasCanvas,
      };
    } catch (error) {
      if (attempt === 1) return { ok: false, why: String(error?.message ?? error).slice(0, 40) };
      await sleep(1500);
    }
  }
  return { ok: false, why: 'no answer' };
}

function decode(text) {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Where a web build usually sits in a game repository. js13k entries put the
 * whole game in the root index.html; most other games build into dist/.
 */
const BUILD_PATHS = [
  'index.html',
  'dist/index.html',
  'build/index.html',
  'docs/index.html',
  'public/index.html',
  'game/index.html',
  'src/index.html',
  'www/index.html',
];

/** A script that is a game engine, or a loop that draws a frame. */
const ENGINE_MARK =
  /(phaser|pixi(js)?|babylon|three(\.min)?\.js|kaboom|melonjs|excalibur|kontra|impact\.js|crafty|enchant|createjs|coffee\.js|p5(\.min)?\.js|godot|unity|gdevelop|construct3|cocos|defold|turbulenz|whammy|chiptune|howler|zdog|oimo|ammo\.js|main\.js|littlejs|bitsy)/i;
const LOOP_MARK =
  /(requestAnimationFrame|getContext\s*\(\s*["']?(2d|webgl)|new\s+(Phaser|THREE|PIXI|kaboom)|kaboom\s*\(|createGame\s*\(|game ?loop|gameLoop|requestAnimFrame|setInterval\s*\()/i;

/** A repository owned by a game engine project is its example, not a game. */
const ENGINE_OWNER =
  /^(phaserjs|pixijs|babylonjs|godotengine|pmndrs|melonjs|excaliburjs|kaboomjs|gdevelopapp|craftyjs|jakesgordon|kittykatattack|pixi-js|three-js|createjs|processing|kitware)$/i;

/** A repository named like an example, sample or template is not a game. */
const EXAMPLE_NAME =
  /(^|[-_/.])(examples?|samples?|demos?|templates?|starter|boilerplate|tutorials?|quickstart|skeleton)([-_/.]|$)/i;

const buildCache = new Map();

/** A licence file in the repository, named by its own text. */
async function licenceFromFiles(row) {
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'COPYING', 'COPYING.md', 'LICENSE-MIT', 'LICENCE']) {
    const text = await fetchText(`https://raw.githubusercontent.com/${row.repo}/HEAD/${file}`);
    if (!text || text.length < 20) continue;
    if (/MIT License|Permission is hereby granted, free of charge/i.test(text)) return 'MIT';
    if (/Apache License/i.test(text)) return 'Apache-2.0';
    if (/GNU AFFERO/i.test(text)) return 'AGPL-3.0-only';
    if (/GNU GENERAL PUBLIC LICENSE/i.test(text)) return /Version 3/i.test(text) ? 'GPL-3.0-only' : 'GPL-2.0-only';
    if (/Mozilla Public License/i.test(text)) return 'MPL-2.0';
    if (/BSD 3-Clause/i.test(text)) return 'BSD-3-Clause';
    if (/BSD 2-Clause/i.test(text)) return 'BSD-2-Clause';
    if (/ISC License|Permission to use, copy, modify, and\/or distribute/i.test(text)) return 'ISC';
    if (/This is free and unencumbered software/i.test(text)) return 'Unlicense';
    if (/CC0 1\.0/i.test(text)) return 'CC0-1.0';
    return 'NOASSERTION';
  }
  return 'NOASSERTION';
}

/**
 * The repository must hold a build the browser can open: an index.html with a
 * canvas and a game engine or a game loop in it. The engine's own example and
 * any template is refused before the fetch, so this only asks about games.
 */
const SCRIPT_SRC = /<script[^>]+src=["']([^"']+)["']/gi;

/**
 * A game built from buttons and the DOM rather than a canvas: a clicker, a
 * card game, a board game. 1.21.0: the gate accepts it when the page has a
 * script, controls a player can press, and the words of a game with numbers
 * in them (score, coins, cards, gold). Its card shows the designed tile until
 * a browser pass gives it a real picture.
 */
const DOM_WORDS =
  /\b(score|coins?|gold|money|cash|gems?|energy|click|clicks|upgrade|upgrades|level|levels|play|start|pause|card|cards|deck|draw|shuffle|board|tile|tiles|turn|turns|buy|prestige|idle|wave|waves|enemy|enemies|health|mana|attack|defend|points?|win|lose|game over|resource|resources|build|mine|farm|crop|sell|shop|craft|inventory|quest|xp|exp|boss|damage|hit|hp|mp|dice|roll|move|pawn|check|checkmate|king|queen|knight|bishop|rook|suit|spade|heart|club|diamond)\b/i;

function domPageOk(html) {
  const text = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const interactive = /<button|onclick=|addEventListener|role=["']button|class=["'][^"']*(btn|button|card|tile|cell)/i.test(html);
  const scripted = /<script/i.test(html);
  const words = new Set((text.match(DOM_WORDS) ?? []).map((word) => word.toLowerCase()));
  return { ok: scripted && interactive && words.size >= 3, words: words.size };
}

async function domBuild(repo) {
  for (const file of QUICK_PATHS) {
    const html = await fetchText(`https://raw.githubusercontent.com/${repo}/HEAD/${file}`);
    if (!html || html.length < 400) continue;
    if (!domPageOk(html).ok) continue;
    return { path: file, engine: false, scripts: (html.match(/<script/gi) ?? []).length, bytes: html.length, dom: true };
  }
  return null;
}

/** One index.html, read with the scripts it names. */
async function inspectBuild(repo, file) {
  const html = await fetchText(`https://raw.githubusercontent.com/${repo}/HEAD/${file}`);
  if (!html) return null;
  // The loop is usually in a minified script the page loads by name, so the
  // scripts the page names are read too.
  const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
  const srcs = [...html.matchAll(SCRIPT_SRC)]
    .map((match) => match[1])
    .filter((src) => !/^https?:|^\/\//i.test(src))
    .slice(0, 3);
  let code = html;
  for (const src of srcs) {
    const path = src.startsWith('/') ? src.slice(1) : `${dir}${src.replace(/^\.\//, '')}`;
    const text = await fetchText(`https://raw.githubusercontent.com/${repo}/HEAD/${path}`);
    if (text) code += text;
  }
  // A canvas in the markup, or one the game creates before it draws.
  const draws =
    /<canvas[\s>]/i.test(code) ||
    /createElement\s*\(\s*["']canvas|getContext\s*\(\s*["']?(2d|webgl)/i.test(code);
  if (!draws) return null;
  return { path: file, code, scripts: srcs.length, marked: ENGINE_MARK.test(code) || LOOP_MARK.test(code) };
}

/** How likely an index.html path is the built game. */
function buildRank(file) {
  if (/^(dist|build|out|public)\//i.test(file)) return 0;
  if (/^docs?\//i.test(file)) return 1;
  if (!file.includes('/')) return 2;
  return 3;
}

const treeCache = new Map();

/** The files of a repository, for a build that is not at a usual path. */
async function treeOf(repo) {
  if (treeCache.has(repo)) return treeCache.get(repo);
  const tree = await api(`/repos/${repo}/git/trees/HEAD?recursive=1`);
  const entries = (tree?.tree ?? []).filter((entry) => entry.type === 'blob');
  treeCache.set(repo, entries);
  return entries;
}

/**
 * A jam repository hides its build in a subfolder, and a bundled build can
 * name only a loader. The tree finds the page, and a script later in the
 * repository proves the loop when the page itself names a stub.
 */
/** The three paths that hold a build most often. A cheap pass tries these. */
const QUICK_PATHS = ['index.html', 'dist/index.html', 'docs/index.html'];

async function repoBuild(row, deep = true) {
  if (buildCache.has(row.repo)) return buildCache.get(row.repo);
  const tried = new Set();
  let best = null;

  const look = async (file) => {
    if (tried.has(file)) return null;
    tried.add(file);
    const build = await inspectBuild(row.repo, file);
    if (!build) return null;
    if (build.marked) best = build;
    else best ??= build;
    return build;
  };

  // The usual paths cost nothing but a raw fetch, so they go first.
  for (const file of deep ? BUILD_PATHS : QUICK_PATHS) {
    const build = await look(file);
    if (build?.marked) break;
  }

  // A jam repository hides its build in a subfolder, and a bundled build can
  // name only a loader. The tree finds the page and the script that loops. It
  // costs an API call, so a repository with no game in its own words skips it.
  if (deep && (!best || !best.marked)) {
    const entries = await treeOf(row.repo);
    const pages = entries
      .filter((entry) => /(^|\/)index\.html$/i.test(entry.path))
      .map((entry) => entry.path)
      .sort((a, b) => buildRank(a) - buildRank(b) || a.length - b.length)
      .slice(0, 5);
    for (const page of pages) {
      const build = await look(page);
      if (build?.marked) break;
    }
    if (best && !best.marked) {
      const scripts = entries
        .filter((entry) => /\.(js|mjs|jsx|ts|tsx)$/i.test(entry.path) && (entry.size ?? 0) > 400)
        .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
        .slice(0, 3);
      for (const script of scripts) {
        const text = await fetchText(`https://raw.githubusercontent.com/${row.repo}/HEAD/${script.path}`);
        if (text && (LOOP_MARK.test(text) || ENGINE_MARK.test(text))) {
          best = { ...best, marked: true };
          break;
        }
      }
    }
  }

  const found = best?.marked
    ? { path: best.path, engine: ENGINE_MARK.test(best.code), scripts: best.scripts, bytes: best.code.length }
    : null;
  if (process.env.BULK_DEBUG) {
    console.log(`build ${row.repo}: ${found ? found.path : 'none'} (tried ${[...tried].join(' ')}; best ${best ? best.path : '-'} ${best?.marked ? 'marked' : 'unmarked'})`);
  }
  buildCache.set(row.repo, found);
  return found;
}

/** The core rate limit, or null when the call fails. */
async function coreRate() {
  try {
    const res = await fetch(`${API}/rate_limit`, {
      headers: { authorization: `Bearer ${TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': UA },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body.resources?.core ?? null;
  } catch {
    return null;
  }
}

async function gate() {
  const limit = Number(arg('limit', '0'));
  const concurrency = Number(arg('concurrency', '6'));
  // One batch writes its answers before the next one starts, so a stop costs
  // one batch of work at most.
  const batchSize = Number(arg('batch', '200'));
  // --minutes stops the run cleanly between batches.
  const minutes = Number(arg('minutes', '0'));
  const deadline = minutes ? Date.now() + minutes * 60000 : 0;
  // --retry rechecks every refusal; --retry="no game described" only one kind.
  const retryValue = arg('retry', '');
  const retry = process.argv.some((value) => value === '--retry' || value.startsWith('--retry='));
  const retryWhy = retryValue || '';
  const source = arg('source', '');
  // --pick=REGEX keeps a batch to rows whose own words match it (for example
  // the Idle and Board & Cards words, so the thin shelves fill first).
  const pick = arg('pick', '');
  const pickRe = pick ? new RegExp(pick, 'i') : null;
  const cache = loadCache();
  const known = taken();

  // Every answer is written here at once, so a later run skips it even when
  // the cache write did not happen yet.
  const PROGRESS_FILE = path.join(OUT, 'gate-progress.json');
  const progress = { updated: null, batches: 0, waits: 0, rows: {} };
  try {
    Object.assign(progress, JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')));
  } catch {
    /* the first run has no progress file */
  }
  if (!progress.rows) progress.rows = {};
  const writeProgress = () => {
    progress.updated = new Date().toISOString();
    fs.writeFileSync(PROGRESS_FILE, `${JSON.stringify(progress, null, 1)}\n`);
  };
  // A spent window is waited out, never a reason to drop a row.
  const waitForRate = async () => {
    const core = await coreRate();
    if (!core) return;
    coreRemaining = core.remaining;
    if (core.remaining >= 100) return;
    const waitMs = Math.max(5000, core.reset * 1000 - Date.now() + 2000);
    console.log(`rate limit low (${core.remaining} calls left): waiting ${Math.round(waitMs / 1000)}s`);
    progress.waits += 1;
    writeProgress();
    await sleep(waitMs);
    const after = await coreRate();
    if (after) coreRemaining = after.remaining;
  };
  if (flag('reset')) {
    // A rule change makes every old answer worth a second look, except for the
    // repositories the catalogue already holds.
    for (const row of Object.values(cache.repos)) {
      if (known.repo.has(normUrl(sourceUrl(row)))) continue;
      row.gate = null;
      row.capture = null;
    }
    saveCache(cache);
    console.log('reset: gate and capture cleared for repositories not in the catalogue');
  }
  const todo = Object.values(cache.repos)
    // --retry runs the new rules over what an older rule set refused.
    .filter(
      (row) =>
        !row.gate ||
        (retry && row.gate.status === 'reject' && (!retryWhy || row.gate.why === retryWhy)),
    )
    .filter((row) => !known.repo.has(normUrl(sourceUrl(row))))
    // A row the progress file already holds is done, whatever the cache says.
    .filter((row) => retry || !progress.rows[row.repo])
    // --source keeps a batch to the pools it was harvested from.
    .filter((row) => !source || row.source === source)
    .filter((row) => !pickRe || pickRe.test(`${row.title} ${row.description} ${(row.topics ?? []).join(' ')}`))
    // --repo keeps a batch to one repository; a debugging aid.
    .filter((row) => !arg('repo', '') || row.repo.includes(arg('repo', '')))
    // A page that hung twice in earlier runs is not worth a third try.
    .filter((row) => (row.hangs ?? 0) < 2)
    // The most-starred repositories first: they are the ones people play.
    .sort((a, b) => b.stars - a.stars)
    .slice(0, limit || undefined);
  console.log(`gate: ${todo.length} repositories to check`);

  let done = 0;
  let passed = 0;
  const reasons = new Map();

  const worker = async (row) => {
    const reject = (why) => {
      row.gate = { status: 'reject', why, at: new Date().toISOString() };
      reasons.set(why, (reasons.get(why) ?? 0) + 1);
      progress.rows[row.repo] = { repo: row.repo, status: 'reject', why, at: row.gate.at };
    };
    try {
      // itch.io refuses a fast client: one page at a time with a gap.
      if (row.source === 'itch') await sleep(7000);
      // The word guard runs first: a row that reads like an engine demo, an
      // editor, a template, a tutorial, a portfolio, a blank canvas or a port
      // of a commercial game is refused here, before any browser or build
      // check, and the reason stays with the row. A jam entry is a game by
      // definition, so it skips only the test that asks for a game word.
      const guard = wordWhy(
        { title: row.title, description: row.description, topics: row.topics ?? [] },
        { requireGame: row.source !== 'jam' && row.source !== 'js13k' && row.source !== 'ldjam' && String(row.description ?? '').length >= 25 },
      );
      if (guard) return reject(guard);
      // An itch.io or Archive row has no repository. The page states the 
      // author and the licence; the frame is the game itself, so the canvas
      // check runs on the frame and the entry keeps the page as its play URL.
      if (isExternal(row)) {
        if (!row.licence) return reject('no licence stated');
        if (!row.author) return reject('no named author');
        if (String(row.description ?? '').length < 25) return reject('no description to write from');
        // A title that names a commercial game is a copy of it, and a page that
        // links a store is a shop front, not a free game. Both are refused here
        // so the eye review never sees them.
        let pageHtml = '';
        try {
          pageHtml = await fetchText(row.playUrl);
        } catch {
          /* the probe below reports a page that does not answer */
        }
        const copy = blockWhy({ title: row.title, description: row.description }, pageHtml);
        if (copy) return reject(copy);
        const frame = await probe(row.embedUrl ?? row.playUrl);
        if (!frame.ok) return reject(`no demo url answers (${row.playUrl} ${frame.why})`);
        // An itch build often adds its canvas from script, so the frame only
        // has to answer; the browser proves the play field in the capture.
        row.demo = row.playUrl;
        row.gate = {
          status: 'pass',
          why: 'free HTML5 page, play field, named author',
          embed: frame.embed,
          style: String(row.title).slice(0, 80),
          at: new Date().toISOString(),
        };
        progress.rows[row.repo] = {
          repo: row.repo,
          status: 'pass',
          why: row.gate.why,
          demo: row.demo,
          at: row.gate.at,
        };
        passed += 1;
        return;
      }
      // A repository outside GitHub (Codeberg, SourceHut) has no build check
      // here: it needs a licence the catalogue records, a play link that
      // answers with a canvas, and a description. The page is the test.
      if (!/^https:\/\/github\.com\//i.test(row.repo)) {
        if (!row.licence || !LICENCES.has(row.licence)) return reject('no licence stated');
        if (String(row.description ?? '').length < 25) return reject('no description to write from');
        if (!row.playHint && !row.homepage) return reject('no play link');
        const page = await probe(row.playHint || row.homepage);
        if (!page.ok) return reject(`no demo url answers (${row.playHint || row.homepage} ${page.why})`);
        if (!page.hasCanvas) return reject('demo page has no canvas');
        if (NOT_GAME_CATEGORY.test(page.title ?? '') || NOT_A_GAME.test(page.title ?? '')) return reject('play page is not a game');
        row.demo = page.finalUrl;
        row.gate = { status: 'pass', why: 'licence, demo 200, canvas', embed: page.embed, style: page.title.slice(0, 80), at: new Date().toISOString() };
        progress.rows[row.repo] = { repo: row.repo, status: 'pass', why: row.gate.why, demo: row.demo, at: row.gate.at };
        passed += 1;
        return;
      }
      if (row.archived) return reject('archived repository');
      // A code-search hit does not carry a size; only a known small size counts.
      if (row.size > 0 && row.size < 20) return reject('repository is nearly empty');
      const text = `${row.title} ${row.description} ${row.topics.join(' ')}`;
      // A tool name alone is weak evidence: "game-engine" may be a real game.
      // It only counts when the description says nothing about a game either.
      if (TOOL_NAME.test(row.name) && !GAME_WORD.test(text)) return reject('named like a tool');
      const gameTopic = row.topics.some((topic) =>
        /^(game|games|gamedev|game-development|html5-game|canvas-game|phaser|pixi|pixijs|kaboom|kaboomjs|love2d|gdevelop|construct3|roguelike|platformer|shooter|puzzle)$/i.test(
          topic,
        ),
      );
      if (NOT_A_GAME.test(row.description) || NOT_GAME_CATEGORY.test(row.description)) {
        return reject('engine, tool, tutorial or asset pack');
      }
      // A repository with a dull description is still worth a look: the play
      // page's own title can name the game. The browser decides after that.
      const weak = !GAME_WORD.test(text) && !gameTopic;
      if (COMMERCIAL.test(text)) return reject('remake of a commercial title');
      if (/\bremaster(ed)?\b/i.test(text)) return reject('remaster of a commercial title');
      if (ENGINE_OWNER.test(row.owner)) return reject('engine organisation example');
      if (EXAMPLE_NAME.test(row.name) && row.source !== 'jam' && row.source !== 'js13k' && row.source !== 'ldjam') {
        return reject('example, sample or template repository');
      }
      // The build is the strongest sign that this repository is a game. It is
      // checked before the licence, because it costs the same and refuses more.
      let build = await repoBuild(row, !weak);
      // A DOM game (clicker, card, board) has no canvas; the page's words and
      // controls decide instead.
      if (!build) build = await domBuild(row.repo);
      if (!build) return reject(weak ? 'no game in the repository\'s own words, no build' : 'no playable build in the repository');
      row.build = build;

      // A licence file has to be there, and it has to be one the catalogue
      // records. GitHub names it in the search result; when it does not, the
      // repository's own package.json is read (raw host, no API limit).
      let licence = row.licence;
      if (!licence && !row.licenceFile) {
        const pkg = await fetchText(`https://raw.githubusercontent.com/${row.repo}/HEAD/package.json`);
        const stated = clean((/"license"\s*:\s*"([^"]+)"/i.exec(pkg) ?? [])[1]);
        licence = LICENCE_ALIAS[stated] ?? stated;
        if (/^(see|unlicensed|none|private)$/i.test(stated)) licence = '';
      }
      if (!licence || licence === 'NOASSERTION') licence = await licenceFromFiles(row);
      if (!licence || licence === 'NOASSERTION') return reject('no licence file');
      if (!LICENCES.has(licence)) return reject(`licence ${licence}`);
      row.licence = licence;

      // The README is where a small game keeps its play link. A jam archive
      // knows the play page itself, so that link comes first.
      const raw = await fetchReadme(row.repo);
      row.links = [...new Set([row.playHint, ...demoLinks(raw, row)].filter(Boolean))].slice(0, 6);
      if (!row.description) {
        const first = String(raw)
          .split('\n')
          .map((line) => clean(line.replace(/^[#>*\-\s]+/, '')))
          .find((line) => line.length > 40 && !/^(!?\[|http)/.test(line));
        if (first) row.description = first.slice(0, 300);
      }
      // A jam entry often has one short line and a README; both are enough to
      // write a description from.
      const minDescription = row.source === 'jam' || row.source === 'js13k' || row.source === 'ldjam' ? 8 : 25;
      if (row.description.length < minDescription) return reject('no description to write from');

      // The demo has to answer 200 before a browser is spent on it.
      let demo = null;
      const tried = [];
      for (const url of row.links.slice(0, 6)) {
        const result = await probe(url);
        if (result.ok) {
          demo = { url: result.finalUrl, embed: result.embed, title: result.title, hasCanvas: result.hasCanvas };
          break;
        }
        tried.push(`${url} ${result.why}`);
      }
      if (!demo) return reject(`no demo url answers${tried.length ? ` (${tried[0]})` : ''}`);
      let domDemo = false;
      if (!demo.hasCanvas && build.dom) {
        const pageHtml = await fetchText(demo.url);
        domDemo = pageHtml ? domPageOk(pageHtml).ok : false;
      }
      if (!demo.hasCanvas && !domDemo) return reject('demo page has no canvas');
      if (NOT_GAME_CATEGORY.test(demo.title ?? '') || NOT_A_GAME.test(demo.title ?? '')) {
        return reject('play page is not a game');
      }
      if (weak && !GAME_WORD.test(demo.title ?? '')) return reject('no game described');
      try {
        if (NOT_PLAY.test(new URL(demo.url).hostname)) return reject('demo is not a play page');
      } catch {
        return reject('demo url is malformed');
      }
      row.demo = demo.url;
      row.gate = { status: 'pass', why: domDemo ? 'licence, demo 200, DOM game' : 'licence, demo 200, game', embed: demo.embed, style: demo.title.slice(0, 80), at: new Date().toISOString() };
      progress.rows[row.repo] = {
        repo: row.repo,
        status: 'pass',
        why: row.gate.why,
        demo: row.demo,
        at: row.gate.at,
      };
      passed += 1;
    } catch (error) {
      reject(`gate error ${String(error?.message ?? error).slice(0, 40)}`);
    } finally {
      // Every row counts as done, however it ended, so the progress line is true.
      done += 1;
      if (done % 25 === 0) {
        saveCache(cache);
        console.log(`gate ${done}/${todo.length}, passed ${passed}`);
      }
    }
  };

  for (let start = 0; start < todo.length; start += batchSize) {
    if (deadline && Date.now() > deadline) {
      console.log(`gate: wall clock reached after ${done} rows; the next turn continues`);
      break;
    }
    await waitForRate();
    await mapLimit(todo.slice(start, start + batchSize), concurrency, worker);
    progress.batches += 1;
    writeProgress();
    saveCache(cache);
    console.log(
      `gate batch ${progress.batches}: ${done}/${todo.length} checked, ${passed} passed, ${progress.waits} waits`,
    );
  }

  saveCache(cache);
  writeProgress();
  fs.writeFileSync(CANDIDATE_FILE, `${JSON.stringify(Object.values(cache.repos).sort((a, b) => b.stars - a.stars), null, 1)}\n`);
  console.log(`gate: ${todo.length} checked, ${passed} passed, ${progress.waits} rate-limit waits`);
  for (const [why, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${why}`);
}

// ---------------------------------------------------------------------------
// Step 3: capture. One browser, two pages, one page per game, closed at once.
// ---------------------------------------------------------------------------

// A page that has not drawn in forty seconds will not draw for a picture.
const PAGE_CAP_MS = 40000;

const CLICK_TEXT = [/play now/i, /start game/i, /^start$/i, /^play$/i, /^play now/i, /new game/i, /continue/i, /^begin$/i, /^enter$/i, /click to (play|start)/i, /^tap to (play|start)/i];
const CONSENT_TEXT = [/accept/i, /agree/i, /got it/i, /allow all/i, /^ok$/i, /consent/i];

/** How much a gated row reads like a game rather than a library or a demo. */
function gameScore(row) {
  const text = `${row.title} ${row.description} ${row.topics.join(' ')}`;
  let score = 0;
  const gameWords = (text.match(/\b(game|games|gameplay|arcade|puzzle|platformer|shooter|roguelike|jump|score|enemy|player|level|dungeon|tower|card|board|racing|kart|space|zombie)\b/gi) ?? []).length;
  score += Math.min(6, gameWords);
  if (row.topics.some((topic) => /game|gamedev|arcade|phaser|pixi|kaboom|love2d|gdevelop|construct/i.test(topic))) score += 3;
  if (PLAY_HOST.test(row.demo ?? '')) score += 2;
  if (TOOL_NAME.test(row.name)) score -= 6;
  if (NOT_GAME_CATEGORY.test(row.description) || NOT_A_GAME.test(row.description)) score -= 6;
  return score;
}

async function capture() {
  const limit = Number(arg('limit', '0'));
  // --target stops the run once that many games are kept, so a batch does not
  // spend the whole day on the long tail of the pool.
  const target = Number(arg('target', '0'));
  const workers = Math.min(2, Number(arg('workers', '2')));
  // --source keeps a batch to the pools it was harvested from.
  const source = arg('source', '');
  // --upgrade: spend the browser on cards that still show the designed tile.
  const upgrade = flag('upgrade');
  // --fresh keeps the upgrade pass to rows that never had a browser pass
  // (the original catalogue rows, not the second-pass rows). The rules are
  // the same; this only chooses which cards are tried first.
  const fresh = flag('fresh');
    // A clean stop after 35 minutes unless the run asks for another limit, so a
  // turn always ends with its work saved. --minutes=0 runs with no limit.
  const minutes = Number(arg('minutes', '35'));
  const deadline = minutes ? Date.now() + minutes * 60000 : 0;
  const sharp = (await import('sharp')).default;
  const { chromium } = await import('playwright');

  const cache = loadCache();
  const known = taken();

  // Every page that is done is written here at once, so a later run skips it
  // even when the cache write did not happen yet.
  const PROGRESS_FILE = path.join(OUT, 'capture-progress.json');
  const progress = { updated: null, restarts: 0, rows: {} };
  try {
    Object.assign(progress, JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')));
  } catch {
    /* the first run has no progress file */
  }
  if (!progress.rows) progress.rows = {};
  const writeProgress = () => {
    progress.updated = new Date().toISOString();
    fs.writeFileSync(PROGRESS_FILE, `${JSON.stringify(progress, null, 1)}\n`);
  };
  let restarts = 0;
  let stopped = false;
  if (flag('retry')) {
    // A browser that dies takes the page with it. That is not a verdict on the
    // game, so those rows are cleared and tried again.
    let cleared = 0;
    for (const row of Object.values(cache.repos)) {
      if (
        row.capture?.status === 'reject' &&
        /browser has been closed|Target page, context or browser|browser\.newPage|Target crashed/i.test(row.capture.why)
      ) {
        row.capture = null;
        cleared += 1;
      }
    }
    console.log(`retry: ${cleared} pages whose browser died`);
    saveCache(cache);
  }
  const gameBySlug = new Map(
    JSON.parse(fs.readFileSync('data/games.json', 'utf8')).map((game) => [game.slug, game]),
  );
  const screenBySlug = new Map(
    JSON.parse(fs.readFileSync('data/screens.json', 'utf8')).map((screen) => [screen.slug, screen]),
  );
  // --upgrade takes the existing cards that show the designed tile, oldest
  // first, and nothing else. A new row waits until the upgrade list is empty.
  const upgradeTodo = upgrade
    ? Object.values(cache.repos)
        .filter((row) => row.gate?.status === 'pass' && row.capture?.status !== 'keep')
        .filter((row) => !progress.rows[row.repo])
        .filter((row) => !fresh || !row.upgradeOnly)
        .filter((row) => {
          const slug = row.capture?.slug ?? slugOf(row);
          const screen = screenBySlug.get(slug);
          return gameBySlug.has(slug) && screen && (screen.status === 'placeholder' || screen.status === 'menu');
        })
        .sort((a, b) => {
          const sa = a.capture?.slug ?? slugOf(a);
          const sb = b.capture?.slug ?? slugOf(b);
          const order =
            String(gameBySlug.get(sa).added ?? '').localeCompare(String(gameBySlug.get(sb).added ?? '')) ||
            sa.localeCompare(sb);
          // --reverse walks the queue from the newest designed card, so a second
          // browser pass can work the other end at the same time.
          return flag('reverse') ? -order : order;
        })
        .slice(0, limit || undefined)
    : null;
  // --shard=i/n keeps only the upgrade rows whose key hashes to slice i of n.
  // The split is fixed per row, so several browser passes can work the same
  // queue at once without repeating a page. The capture rules are unchanged.
  const shardArg = arg('shard', '');
  if (upgradeTodo && shardArg) {
    const [index, count] = shardArg.split('/').map(Number);
    if (Number.isInteger(index) && Number.isInteger(count) && count > 0 && index >= 0 && index < count) {
      const hashOf = (text) => {
        let hash = 2166136261;
        for (let i = 0; i < text.length; i += 1) {
          hash ^= text.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
      };
      upgradeTodo.splice(0, upgradeTodo.length, ...upgradeTodo.filter((row) => hashOf(row.repo) % count === index));
    }
  }
  const todo =
    upgradeTodo ??
    Object.values(cache.repos)
      .filter((row) => row.gate?.status === 'pass' && !row.capture)
      // A row the progress file already holds is done, whatever the cache says.
      .filter((row) => !progress.rows[row.repo])
      .filter((row) => !source || row.source === source)
      .filter((row) => !known.repo.has(normUrl(sourceUrl(row))))
      .filter((row) => !known.url.has(normUrl(row.demo)))
      // Stars are a poor guide: the most-starred repository under a game topic
      // is usually the engine. A game-shaped row is captured first.
      .sort((a, b) => gameScore(b) - gameScore(a) || b.stars - a.stars)
      .slice(0, limit || undefined);
  console.log(`capture: ${todo.length} pages${upgrade ? ' to upgrade' : ''}`);

  const LAUNCH = {
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
    // A launch that hangs must fail, not wait for ever.
    timeout: 25000,
  };
  fs.mkdirSync(SHOTS, { recursive: true });
  const queue = [...todo];
  const usedSlugs = new Set([
    ...known.slug,
    ...Object.values(cache.repos)
      .filter((row) => row.capture?.status === 'keep')
      .map((row) => row.capture.slug),
  ]);
  let kept = 0;
  let done = 0;
  let hangsKept = 0;
  let hangReplacements = 0;
  const reasons = new Map();
  const upgradedList = [];

  // A card that had no real picture now has one: its screen status becomes
  // real, and the log says which cards changed.
  const markUpgraded = (slug, best) => {
    const screensFile = 'data/screens.json';
    const screensNow = JSON.parse(fs.readFileSync(screensFile, 'utf8'));
    const hit = screensNow.find((screen) => screen.slug === slug);
    const genre = (gameBySlug.get(slug)?.genre ?? 'game').toLowerCase();
    if (hit) {
      hit.status = 'recaptured';
      hit.reason = `photo pass, ${genre}`;
    }
    fs.writeFileSync(screensFile, `${JSON.stringify(screensNow, null, 2)}\n`);
    const upgradedFile = path.join(OUT, 'upgraded.json');
    const allUpgraded = fs.existsSync(upgradedFile) ? JSON.parse(fs.readFileSync(upgradedFile, 'utf8')) : [];
    if (!allUpgraded.some((item) => item.slug === slug)) {
      allUpgraded.push({ slug, at: new Date().toISOString(), score: best.score, why: 'photo pass' });
    }
    upgradedList.push({ slug, at: new Date().toISOString(), score: best.score, why: 'photo pass' });
    fs.writeFileSync(upgradedFile, `${JSON.stringify(allUpgraded, null, 1)}\n`);
    console.log(`upgrade: ${slug} now has a real picture`);
  };

  const remember = (row, status, why, extra = {}) => {
    row.capture = { status, why, at: new Date().toISOString(), ...extra };
    reasons.set(why, (reasons.get(why) ?? 0) + 1);
    progress.rows[row.repo] = {
      repo: row.repo,
      status,
      why,
      slug: extra.slug ?? null,
      shot: extra.slug ? `shots/${extra.slug}.webp` : null,
      at: row.capture.at,
    };
    writeProgress();
  };

  // Save only what the capture changed, on a freshly read cache, so a gate or
  // a merge running at the same time is not overwritten.
  const saveRows = () => {
    const disk = loadCache();
    for (const [key, row] of Object.entries(cache.repos)) {
      if (!row.capture && row.hangs == null) continue;
      if (!disk.repos[key]) continue;
      if (row.capture) disk.repos[key].capture = row.capture;
      if (row.hangs != null) disk.repos[key].hangs = row.hangs;
    }
    saveCache(disk);
  };
  const tries = new Map();

  await Promise.all(
    Array.from({ length: workers }, async () => {
      // One browser per worker: a page that brings its browser down leaves the
      // other worker alone, and the row is put back in the queue.
      const startBrowser = async () => {
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          try {
            return await chromium.launch(LAUNCH);
          } catch (error) {
            console.log(`chromium launch failed: ${String(error?.message ?? error).slice(0, 60)}`);
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        }
        return null;
      };
      let browser = await startBrowser();
      let timeouts = 0;
      let deaths = 0;
      // A page gets forty seconds. Past that the page is closed and the browser
      // is replaced, and the run carries on: a hang is one page's fault, not a
      // verdict on the run. Only three hangs in a row end it.
      let hangStreak = 0;
      let pagesOnBrowser = 0;
      let fresh = 0;
      while (queue.length && (!target || kept < target) && !stopped) {
        if (deadline && Date.now() > deadline) {
          stopped = true;
          console.log(`capture: wall clock reached after ${done} pages, ${kept} kept`);
          break;
        }
        const row = queue.shift();
        if (!browser) {
          browser = await startBrowser();
          if (!browser) {
            queue.unshift(row);
            await new Promise((resolve) => setTimeout(resolve, 5000));
            continue;
          }
        }
        let page;
        let capped = false;
        let watchdog;
        try {
          const slug = upgrade ? (row.capture?.slug ?? slugOf(row)) : slugOf(row);
          if (!upgrade && usedSlugs.has(slug)) {
            remember(row, 'reject', 'duplicate slug');
            continue;
          }
          page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
          page.setDefaultTimeout(4000);
          // The hard cap. Closing the page makes every pending call fail at once.
          watchdog = setTimeout(() => {
            capped = true;
            void page?.close().catch(() => {});
          }, PAGE_CAP_MS);
          // `commit` returns as soon as the response arrives; the game gets its
          // time to draw below, which is what matters for the picture.
          // The itch frame holds the game; the page around it holds the pitch.
          const playTarget = isExternal(row) ? row.embedUrl ?? row.demo : row.demo;
          await page.goto(playTarget, { waitUntil: 'commit', timeout: 9000 });
          // An emulator or a framed build needs longer before it draws.
          await page.waitForTimeout(isExternal(row) ? 5200 : 2200);
          // A page that says chart, editor or documentation in its title is not
          // a game, whatever its canvas does.
          const pageTitle = clean(await page.title().catch(() => ''));
          if (NOT_GAME_CATEGORY.test(pageTitle) || NOT_A_GAME.test(pageTitle)) {
            remember(row, 'reject', 'page title is not a game', { style: pageTitle.slice(0, 80) });
            continue;
          }
          await start(page);
          await page.waitForTimeout(1300);
          let canvasBox = await biggestCanvas(page);
          if (!canvasBox && isExternal(row)) {
            canvasBox =
              (await biggestFrame(page)) ??
              (await playArea(page)) ??
              // An emulator whose canvas is rescaled draws across the page.
              { x: 0, y: 80, width: 1280, height: 640 };
          }
          if (!canvasBox) {
            remember(row, 'reject', 'no canvas on the page');
            continue;
          }
          // Up to six frames over the first twenty-five seconds of play, scored
          // by frame-score.mjs. The game has time to leave its logo behind.
          const frames = [];
          let previous = null;
          let first = null;
          const sampleStart = Date.now();
          const startUrl = page.url();
          let navigated = false;
          let clicks = 0;
          for (const step of SCHEDULE) {
            if (step.click) {
              const took = await clickCanvas(page);
              if (took && !step.resume) clicks += 1;
              // A click that took the page somewhere else means this row is not
              // a playable frame we can trust.
              if (page.url() !== startUrl) {
                navigated = true;
                break;
              }
            }
            const wait = step.at - (Date.now() - sampleStart);
            if (wait > 0) await page.waitForTimeout(wait);
            const png = await page.screenshot({ type: 'png', timeout: 12000 });
            const { data } = await sharp(png)
              .resize(FRAME_SHAPE.W, FRAME_SHAPE.H, { fit: 'cover' })
              .removeAlpha()
              .raw()
              .toBuffer({ resolveWithObject: true });
            const metrics = frameMetrics(data, previous, first);
            // The trained model's opinion of this frame, recorded but not used
            // to pick: its measured accuracy does not beat the old rule.
            try {
              metrics.modelScore = modelScore(await featuresOf(png));
            } catch {
              metrics.modelScore = null;
            }
            // From twelve seconds on, the page is asked whether a start
            // control is still there. One browser, one page, no reload.
            if (step.ui) {
              const ui = await startControls(page, canvasBox);
              metrics.startUi = ui.controls.length > 0 || ui.overlay;
              frames.push({ at: step.at, png, raw: data, metrics, startControls: ui.controls, overlay: ui.overlay });
            } else {
              frames.push({ at: step.at, png, raw: data, metrics });
            }
            if (!first) first = data;
            previous = data;
            if (capped) break;
          }
          if (navigated) {
            remember(row, 'reject', 'a click left the game page');
            continue;
          }
          // The click test needs three frames: before, after one click, and
          // after the second. Its two numbers go on every later frame, so the
          // score and the reasons carry them.
          if (clicks >= 2 && frames.length >= 3) {
            const clickStart = centreDifference(frames[0].raw, frames[1].raw);
            const clickKeep = centreDifference(frames[1].raw, frames[2].raw);
            // The wider numbers: the share of a 64 by 64 grey thumbnail of the
            // whole picture that changed after each click. Both are recorded
            // on every frame, whichever rule decides.
            const changeStart = wholeDifference(frames[0].raw, frames[1].raw);
            const changeKeep = wholeDifference(frames[1].raw, frames[2].raw);
            for (const frame of frames.slice(2)) {
              frame.metrics.clickStart = clickStart;
              frame.metrics.clickKeep = clickKeep;
              frame.metrics.changeStart = changeStart;
              frame.metrics.changeKeep = changeKeep;
            }
            const quiet =
              CLICK_ANY > 0
                ? changeStart < CLICK_ANY && changeKeep < CLICK_ANY
                : clickStart < 0.002 && clickKeep < 0.002;
            if (quiet) {
              remember(
                row,
                'reject',
                CLICK_ANY > 0 ? 'nothing on the canvas changed after a click' : 'the middle did not change after a click',
                {
                  clickStart: Number(clickStart.toFixed(4)),
                  clickKeep: Number(clickKeep.toFixed(4)),
                  changeStart: Number(changeStart.toFixed(4)),
                  changeKeep: Number(changeKeep.toFixed(4)),
                },
              );
              continue;
            }
          }
          if (!frames.length) {
            remember(row, 'reject', 'no frame taken');
            continue;
          }
          const best = pickFrame(frames);
          const brief = frames.map((frame) => ({
            at: frame.at,
            score: frame.score,
            colours: frame.metrics.colours,
            motion: Number(frame.metrics.motion.toFixed(4)),
            centreStep: Number((frame.metrics.centreStep ?? 0).toFixed(4)),
            edgeStep: Number((frame.metrics.edgeStep ?? 0).toFixed(4)),
            clickStart: frame.metrics.clickStart == null ? null : Number(frame.metrics.clickStart.toFixed(4)),
            clickKeep: frame.metrics.clickKeep == null ? null : Number(frame.metrics.clickKeep.toFixed(4)),
            changeStart: frame.metrics.changeStart == null ? undefined : Number(frame.metrics.changeStart.toFixed(4)),
            changeKeep: frame.metrics.changeKeep == null ? undefined : Number(frame.metrics.changeKeep.toFixed(4)),
            startUi: frame.metrics.startUi ?? null,
            modelScore: frame.metrics.modelScore ?? null,
            controls: frame.startControls ?? undefined,
            why: frame.why,
          }));
          if (best.metrics.centreMean < 8 || best.metrics.centreMean > 248) {
            remember(row, 'reject', 'every frame is blank', { frames: brief });
            continue;
          }
          // A start button at both twelve and eighteen seconds means the game
          // never began, even if its title screen has moving parts.
          const late = frames.filter((frame) => frame.at >= 12000);
          if (late.length >= 2 && late.every((frame) => frame.metrics.startUi === true)) {
            remember(row, 'reject', 'a start control was still on screen at 18s', { frames: brief });
            continue;
          }
          if (best.metrics.motion < 0.0025) {
            remember(row, 'reject', 'the picture never moved (title or menu only)', { frames: brief });
            continue;
          }
          if (best.score < FRAME_MIN_SCORE) {
            remember(row, 'reject', `no frame worth keeping (best ${best.score})`, {
              frames: brief,
              why: best.why,
            });
            continue;
          }
          // Crop to the play field when the canvas fills the viewport, else the page.
          const shot =
            canvasBox.width >= 480 && canvasBox.height >= 320 ? await clip(page, canvasBox) : best.png;
          const webp = await sharp(shot)
            .resize(SHOT_WIDTH, SHOT_HEIGHT, { fit: 'cover', position: 'centre' })
            .webp({ quality: 84 })
            .toBuffer();
          fs.writeFileSync(path.join(SHOTS, `${slug}.webp`), webp);
          usedSlugs.add(slug);
          remember(row, 'keep', `best of ${frames.length} frames (score ${best.score})`, {
            slug,
            demo: row.demo,
            embed: row.gate.embed,
            canvas: `${Math.round(canvasBox.width)}x${Math.round(canvasBox.height)}`,
            chosen: { at: best.at, score: best.score, colours: best.metrics.colours },
            frames: brief,
          });
          if (upgrade) markUpgraded(slug, best);
          kept += 1;
        } catch (error) {
          const message = String(error?.message ?? error);
          if (capped) {
            // A hung page is one page's fault. Under the page rule the hung
            // page is closed and the browser is kept; a new browser starts
            // only when the close failed or the old browser rule is asked for.
            hangStreak += 1;
            console.log(
              `capture: page cap ${PAGE_CAP_MS / 1000}s reached (hang ${hangStreak} in a row) at ${new Date().toISOString()}`,
            );
            let closed = !page;
            if (page) {
              closed = await Promise.race([
                page
                  .close()
                  .then(() => true)
                  .catch(() => false),
                new Promise((resolve) => setTimeout(() => resolve(false), 6000)),
              ]);
            }
            if (HANG_RULE === 'browser' || !closed) {
              await Promise.race([
                browser?.close().catch(() => {}),
                new Promise((resolve) => setTimeout(resolve, 8000)),
              ]);
              browser = await startBrowser();
              progress.restarts += 1;
              restarts += 1;
              hangReplacements += 1;
              writeProgress();
            } else {
              hangsKept += 1;
            }
            // The count lives on the row, not in memory, so a page that hangs
            // in one run is not tried again in the next one.
            row.hangs = (row.hangs ?? 0) + 1;
            tries.set(row.repo, row.hangs);
            if (row.hangs <= 2) queue.push(row);
            else remember(row, 'reject', 'page hung twice');
            saveRows();
            // Three hung pages in a row can mean the browser itself is stuck.
            // The run does not stop: it starts a fresh browser and goes on.
            if (hangStreak >= 3) {
              await Promise.race([
                browser?.close().catch(() => {}),
                new Promise((resolve) => setTimeout(resolve, 8000)),
              ]);
              browser = await startBrowser();
              progress.restarts += 1;
              restarts += 1;
              hangStreak = 0;
              pagesOnBrowser = 0;
              console.log(`capture: three hangs in a row; fresh browser and on (${restarts} restarts)`);
            }
            continue;
          }
          const died = /browser has been closed|Target page, context or browser|browser\.newPage|Target crashed|Protocol error/i.test(message);
          const timedOut = /Timeout|timed out/i.test(message);
          if (died || timedOut) {
            timeouts = timedOut ? timeouts + 1 : 0;
            deaths = died ? deaths + 1 : 0;
            // Three failures in a row mean the browser is spent, not the rows:
            // replace it once and carry on. One crash costs a page, not the
            // whole browser, so a launch is not paid for every heavy game.
            if (timeouts >= 3 || deaths >= 3) {
              // A browser that stopped answering can also stop closing; the
              // close gets a short window and the new one starts anyway.
              await Promise.race([
                browser?.close().catch(() => {}),
                new Promise((resolve) => setTimeout(resolve, 8000)),
              ]);
              browser = await startBrowser();
              progress.restarts += 1;
              restarts += 1;
              const why = died ? 'three pages killed it' : 'three timeouts in a row';
              console.log(`chromium restart ${restarts} (${why}) at ${new Date().toISOString()}`);
              writeProgress();
              timeouts = 0;
              deaths = 0;
            }
            const count = (tries.get(row.repo) ?? 0) + 1;
            tries.set(row.repo, count);
            if (count <= 2) {
              queue.push(row);
            } else {
              remember(row, 'reject', timedOut ? 'page timed out three times' : 'browser died three times');
            }
          } else {
            remember(row, 'reject', `page error ${message.slice(0, 40)}`);
          }
        } finally {
          clearTimeout(watchdog);
          // A page that finished, however it ended, breaks the streak.
          if (!capped) hangStreak = 0;
          done += 1;
          // The page is closed as soon as the game is done with it.
          if (page) {
            await Promise.race([
              page.close().catch(() => {}),
              new Promise((resolve) => setTimeout(resolve, 6000)),
            ]);
          }
          pagesOnBrowser += 1;
          // A fresh browser on purpose after twenty pages: the old one is
          // closed with all its pages, before it falls over on its own.
          if (pagesOnBrowser >= FRESH_AFTER && queue.length && (!target || kept < target) && !stopped) {
            await Promise.race([
              browser?.close().catch(() => {}),
              new Promise((resolve) => setTimeout(resolve, 8000)),
            ]);
            browser = await startBrowser();
            pagesOnBrowser = 0;
            fresh += 1;
            console.log(`capture: fresh browser after ${FRESH_AFTER} pages (${fresh}) at ${new Date().toISOString()}`);
          }
          if (done % 10 === 0) {
            saveRows();
            console.log(`capture ${done}/${todo.length}, kept ${kept}`);
          }
        }
      }
      await Promise.race([
        browser?.close().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
    }),
  );
  saveRows();
  writeProgress();
  console.log(
    `capture: ${todo.length} pages${upgrade ? ' to upgrade' : ''}, ${kept} kept, ${restarts} restarts; hang rule ${HANG_RULE}: ${hangsKept} pages closed with the browser kept, ${hangReplacements} browser replacements`,
  );
  if (upgrade) console.log(`upgrade: ${upgradedList.length} cards now have a real picture`);
  for (const [why, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${why}`);
}

/**
 * A click in the middle, then a start control and a key press. The buttons are
 * found in the page, not through a locator per pattern: ten locator lookups
 * cost more than the whole screenshot on a slow page.
 */
async function start(page) {
  const box = await biggestCanvas(page);
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
  await page
    .evaluate(() => {
      const label = (element) => `${element.textContent ?? ''} ${element.value ?? ''}`.trim();
      const pick = (words) =>
        [...document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')].find(
          (element) => words.test(label(element)) && label(element).length <= 40,
        );
      pick(/^(accept|agree|got it|allow all|consent|ok)$/i)?.click();
      pick(/^(play|start|start game|play now|new game|begin|continue|enter|click to play|tap to start|tap to play)/i)?.click();
    })
    .catch(() => {});
  await page.waitForTimeout(800);
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key).catch(() => {});
    await page.waitForTimeout(200);
  }
}

/**
 * The largest visible frame, with its page position. An Archive item and an
 * itch.io build draw inside a frame, so the page has no canvas of its own.
 */
async function biggestFrame(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('iframe')].map((frame) => {
      const rect = frame.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    const visible = boxes.filter((box) => box.width >= 320 && box.height >= 240 && box.y < 900);
    visible.sort((a, b) => b.width * b.height - a.width * a.height);
    return visible[0] ?? null;
  });
}

/** The largest visible canvas, with its page position. */
/**
 * The play area of an emulator page: the Archive draws the game in a container
 * whose canvas is hidden or scaled, so the container is what a picture needs.
 */
async function playArea(page) {
  return page.evaluate(() => {
    const found = [
      ...document.querySelectorAll('#emulator, .emulator, [id*="emulator" i], [class*="emulator" i], canvas'),
    ]
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      })
      .filter((box) => box.width >= 320 && box.height >= 240 && box.y < 900);
    found.sort((a, b) => b.width * b.height - a.width * a.height);
    return found[0] ?? null;
  });
}

async function biggestCanvas(page) {
  return page.evaluate(() => {
    const canvases = [...document.querySelectorAll('canvas')].map((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    const visible = canvases.filter((box) => box.width >= 320 && box.height >= 240 && box.y < 900);
    visible.sort((a, b) => b.width * b.height - a.width * a.height);
    return visible[0] ?? null;
  });
}

async function clip(page, box) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const x = Math.max(0, Math.min(box.x, viewport.width - 100));
  const y = Math.max(0, Math.min(box.y, viewport.height - 100));
  return page.screenshot({
    type: 'png',
    timeout: 12000,
    clip: {
      x,
      y,
      width: Math.max(320, Math.min(box.width, viewport.width - x)),
      height: Math.max(240, Math.min(box.height, viewport.height - y)),
    },
  });
}

/** How much of the frame changed between the two shots, 0 to 1. */
async function difference(sharp, before, after) {
  const size = { width: 120, height: 68, fit: 'fill' };
  const a = await sharp(before).resize(size).greyscale().raw().toBuffer();
  const b = await sharp(after).resize(size).greyscale().raw().toBuffer();
  let changed = 0;
  for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 12) changed += 1;
  return changed / a.length;
}

// ---------------------------------------------------------------------------
// Step 4: add. Write the entries, the picture row, the frame row.
// ---------------------------------------------------------------------------

const GENRE_WORDS = [
  ['Board & Cards', /\b(board ?games?|card ?games?|cards|card battler|chess|checkers|dice|solitaire|poker|mahjong|domino(?:es)?|deck.?build\w*|deck-building|tabletop)\b/i],
  ['Platformer', /\b(platformer|platform game|platform|side.?scroll)\b/i],
  ['Puzzle', /\b(puzzle|maze|match.?3|2048|logic game|sokoban|jigsaw|word game|trivia quiz|tetris|breakout|snake)\b/i],
  ['Idle', /\b(idle|incremental|clicker|tycoon|auto.?battler)\b/i],
  ['Strategy', /\b(strategy|tower ?defen[cs]e|turn.?based|rts|tactics|auto.?battler|defen[cs]e)\b/i],
  ['Simulation', /\b(simulat\w*|sandbox|building game|city.?build|farm|management|racing|driving|flight)\b/i],
  ['RPG', /\b(rpg|role.?playing|roguelike|roguelite|dungeon crawler|adventure game|metroidvania)\b/i],
  ['Action', /\b(action|shooter|shmup|bullet.?hell|arcade|beat.?em.?up|fighting game|survival|fps)\b/i],
];

const GENRE_PHRASE = {
  Action: 'action',
  Platformer: 'platform',
  Puzzle: 'puzzle',
  Strategy: 'strategy',
  RPG: 'role-playing',
  Simulation: 'simulation',
  Idle: 'idle',
  'Board & Cards': 'card and board',
};

const TAG_WORDS = [
  ['space', /\bspace|orbit|station|galaxy|asteroid|starship|alien\b/i],
  ['roguelike', /\broguelike|roguelite|permadeath\b/i],
  ['dungeon', /\bdungeon|crypt|catacomb\b/i],
  ['tower-defence', /\btower ?defen[cs]e\b/i],
  ['pixel-art', /\bpixel|8.?bit|16.?bit\b/i],
  ['retro', /\bretro|arcade|classic|atari|nes\b/i],
  ['puzzle', /\bpuzzle|maze|jigsaw|match.?3|logic\b/i],
  ['platformer', /\bplatformer|jump|jumping\b/i],
  ['shooter', /\bshoot|shmup|bullet|gun|laser\b/i],
  ['arcade', /\barcade|score attack|high score\b/i],
  ['racing', /\brace|racing|driving|kart|speed\b/i],
  ['cards', /\bcard|deck|solitaire|poker\b/i],
  ['board', /\bboard ?game|chess|dice|checkers\b/i],
  ['strategy', /\bstrategy|tactics|turn.?based|defen[cs]e\b/i],
  ['simulation', /\bsimulat|sandbox|tycoon|management|farm|city\b/i],
  ['idle', /\bidle|incremental|clicker\b/i],
  ['one-button', /\bone.?button|single button|one key\b/i],
  ['multiplayer', /\bmultiplayer|pvp|online play|co.?op\b/i],
  ['two-player', /\btwo.?player|2.?player|local co.?op|same keyboard\b/i],
  ['horror', /\bhorror|scary|ghost|zombie\b/i],
  ['physics', /\bphysics|gravity|bounce\b/i],
  ['music', /\bmusic|rhythm|beat|soundtrack\b/i],
  ['procedural', /\bprocedural|generated|infinite\b/i],
  ['survival', /\bsurvive|survival|waves\b/i],
  ['3d', /\b3d|three.?dimensional|webgl|webgpu\b/i],
];

const GENRE_TAG = {
  Action: 'action',
  Platformer: 'platformer',
  Puzzle: 'puzzle',
  Strategy: 'strategy',
  RPG: 'rpg',
  Simulation: 'simulation',
  Idle: 'idle',
  'Board & Cards': 'cards',
};

const STOP_TITLE = /^(a|an|the|my|our|this|that|simple|small|browser|html5|canvas|javascript|js|web|open.?source|open|free)\b/i;

/** A title that names nothing: a bare tool word, a list, or a repository page. */
const GENERIC_TITLE = /^(games?|tools?|assets?|editor|creator|maker|website|site|portal|template|app|project|demo|test|playground|examples?|untitled|index|home|main)$/i;
const LIST_TITLE = /(\bawesome lists?\b|\ba list of\b|\blist of\b|\bcollection of\b|\bcurated\b|\bshowcase\b|\bportal of\b|\bdirectory of\b|\basset pack\b|\bstarter (project|template|kit)\b|\blevel editor\b|\bmap editor\b|\bpuzzle maker\b|\bgame engine\b|\brenderer\b|\bgithub\.io\b|\bsample project\b|\bsample game\b|\bpersonal site\b|\bhome page\b|\bplay .* online\b|\bfree download\b)/i;

/** A readable title from the repository name or the demo page title. */
function titleOf(row) {
  const page = clean(row.capture?.style ?? '')
    .split(/\s*[-–|·:]\s*/)[0]
    .replace(/\b(play|free|online|download)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const fromRepo = clean(row.name).replace(/[-_]+/g, ' ').replace(/\b(game|games|html5|html|js|javascript|web|browser|canvas|threejs|three-js|phaser|phaser3|phaserjs|pixi|pixijs|kaboom|babylonjs|godot|love2d|gdevelop|construct)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const title = page.length >= 2 && page.length <= 44 && !/\.(io|com|org|net|app|dev)$/i.test(page) ? page : fromRepo;
  const words = (title || fromRepo || row.name)
    .replace(/[^\w\s'&+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  // Drop a leading article or engine word, which says nothing about the game.
  while (words.length > 1 && STOP_TITLE.test(words[0])) words.shift();
  const out = words.slice(0, 6).join(' ');
  return out.replace(/\b\w/g, (char) => char.toUpperCase()).slice(0, 72) || clean(row.name).slice(0, 40);
}

function slugOf(row) {
  const base = clean(row.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const title = titleOf(row);
  const slug = (base || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).slice(0, 48).replace(/-$/, '');
  return slug;
}

// An explicit shelf tag on the page (itch.io tags and genres, GitHub topics)
// decides the thin shelves first: a game the page marks `idle` is an idle
// game even when it is also tagged puzzle or platform.
const SHELF_TOPIC = [
  ['Idle', /^(idle.*|clicker.*|incremental.*|auto-battler)$/i],
  ['Board & Cards', /^(board-game|boardgame|boardgames|card-game|cardgame|card-games|cards?|deckbuilding|deck-building|deckbuilder|deck-builders|roguelike-deckbuilder|solitaire|mahjong|dice|chess|tabletop|poker|domino)$/i],
];

function pickGenre(text, topics) {
  for (const [genre, re] of SHELF_TOPIC) if ((topics ?? []).some((topic) => re.test(topic))) return genre;
  const topicText = topics.join(' ');
  for (const [genre, re] of GENRE_WORDS) if (re.test(topicText)) return genre;
  for (const [genre, re] of GENRE_WORDS) if (re.test(text)) return genre;
  return 'Action';
}

function pickTags(text, genre) {
  const tags = [];
  for (const [tag, re] of TAG_WORDS) {
    if (re.test(text) && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 4) break;
  }
  const genreTag = GENRE_TAG[genre] ?? 'action';
  if (!tags.includes(genreTag)) tags.push(genreTag);
  for (const filler of ['browser', 'open source']) {
    if (tags.length >= 3) break;
    if (!tags.includes(filler)) tags.push(filler);
  }
  return tags.slice(0, 6);
}

/** The repository blurb as one clean sentence, without links or badges. */
function blurbOf(row) {
  return clean(row.description)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*[|·]\s*/g, ', ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    .replace(/^[\s\-–—*#>:]+/, '')
    .replace(/^(a|an|the)\s+/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/, '')
    .trim();
}

const words = (text) => clean(text).split(/\s+/).filter(Boolean);
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Trim a sentence to a word budget without cutting a word in half. */
function cut(text, budget) {
  const list = words(text);
  if (list.length <= budget) return list.join(' ');
  return `${list.slice(0, budget).join(' ').replace(/[,;:.\-–]+$/, '')}`;
}

async function add() {
  const target = Number(arg('target', '400'));
  const dry = flag('dry');
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
  const frames = JSON.parse(fs.readFileSync('data/frames.json', 'utf8'));
  const known = taken();
  const cache = loadCache();

  const onlyFile = arg('only', '');
  const only = onlyFile ? new Set(JSON.parse(fs.readFileSync(onlyFile, 'utf8'))) : null;
  // A game that passed the gate goes in now, with the designed tile; the
  // browser pass adds a real picture later, whenever it reaches the card. A
  // row that was looked at and refused stays out, and so does a copy of a
  // commercial game or a shop front.
  const PREFERRED_GENRE = /^(Idle|Board & Cards|Simulation|Strategy)$/;
  // The stricter content gate for a row that goes in without a browser pass:
  // the old gate said yes, and now the words must also say game and must not
  // say tool, bot, shop or template. A row that only passed the browser is
  // judged by the browser, as before.
  // The same word guard the gate uses (tools/ingest/wordguard.mjs).
  const gateWordsOk = (row) => {
    if (row.capture?.status === 'keep') return true;
    // A jam entry is a game by definition, so its short blurb is not asked
    // to name a game word.
    if (row.source === 'jam' || row.source === 'js13k' || row.source === 'ldjam') return true;
    return wordWhy({ title: row.title, description: row.description, topics: row.topics ?? [] }, { requireGame: true }) === '';
  };
  const gameUrl = new Set(games.map((game) => normUrl(game.playUrl)));
  const capturedAt = new Map();
  const linkOk = async (url, gateSawDemo = false) => {
    // itch.io answers 429 to a fast client and then 200 a moment later, so a
    // 429 is waited out instead of counted as a dead link. When the gate just
    // loaded this same demo (its why says `demo 200`), one try is enough: a
    // 429 here is the rate limit, not a dead link.
    const tries = gateSawDemo ? 1 : 4;
    for (let attempt = 0; attempt < tries; attempt += 1) {
      if (attempt > 0 || (!gateSawDemo && /itch\.io/.test(String(url)))) await sleep(3000 + attempt * 4000);
      try {
        const res = await fetch(url, {
          redirect: 'follow',
          signal: AbortSignal.timeout(12000),
          headers: { 'user-agent': UA },
        });
        await res.arrayBuffer().catch(() => {});
        if (res.status >= 200 && res.status < 400) return true;
        if (gateSawDemo && (res.status === 429 || res.status === 403)) return true;
        if (res.status !== 429) return false;
      } catch {
        if (attempt === tries - 1) return false;
      }
    }
    return false;
  };
  const pool = Object.values(cache.repos)
    // Rows made only to give an existing catalogue card a second browser pass
    // never become new entries.
    .filter((row) => !row.upgradeOnly)
    .filter((row) => row.capture?.status === 'keep' || (row.gate?.status === 'pass' && !row.capture))
    .filter((row) => !only || only.has(row.capture?.slug ?? slugOf(row)))
    .filter((row) => !known.repo.has(normUrl(sourceUrl(row))))
    .filter((row) => !known.url.has(normUrl(row.capture?.demo ?? row.demo)))
    .filter((row) => !gameUrl.has(normUrl(row.capture?.demo ?? row.demo)))
    .filter((row) => blockWhy({ title: row.title, description: row.description }) === '')
    .filter((row) => gateWordsOk(row))
    .filter((row) =>
      row.capture?.status === 'keep' ? fs.existsSync(path.join(SHOTS, `${row.capture.slug}.webp`)) : true,
    )
    // --source keeps a batch to the pools it was harvested from (comma list).
    .filter((row) => !arg('source', '') || arg('source', '').split(',').includes(row.source ?? 'none'))
    // --genre fills one shelf to its own target (for example the Idle and
    // Board & Cards shelves of 1.21.0).
    .filter((row) => !arg('genre', '') || pickGenre(`${row.title} ${row.description}`, row.topics ?? []) === arg('genre', ''))
    // The four thin shelves first, then the best starred of the rest.
    .sort((a, b) => {
      const ga = pickGenre(`${a.title} ${a.description}`, a.topics);
      const gb = pickGenre(`${b.title} ${b.description}`, b.topics);
      return Number(PREFERRED_GENRE.test(gb)) - Number(PREFERRED_GENRE.test(ga)) || b.stars - a.stars;
    });

  const entries = [];
  const skipped = [];
  for (const row of pool) {
    if (entries.length >= target) break;
    const captured = row.capture?.status === 'keep';
    // A game without a browser pass is added only when its play link answers
    // now: the catalogue never lists a link that is dead on the day it lands.
    // The gate saw the itch.io play field already (`free HTML5 page, play
    // field`), so one try is enough there too: a 429 on the embed host is the
    // rate limit, not a dead link.
    const gateSawDemo =
      /demo 200/.test(row.gate?.why ?? '') || (row.source === 'itch' && /play field/.test(row.gate?.why ?? ''));
    if (!captured && !(await linkOk(row.demo, gateSawDemo))) {
      skipped.push({ repo: row.repo, why: 'play link did not answer' });
      continue;
    }
    const slug = captured ? row.capture.slug : slugOf(row);
    if (!slug || known.slug.has(slug)) {
      skipped.push({ repo: row.repo, why: 'duplicate slug' });
      continue;
    }
    // A jam archive or Internet Archive item knows its own title; the repository name may be a code name.
    const jamNamed = row.source === 'ldjam' || row.source === 'jam' || row.source === 'js13k' || row.source === 'archive';
    const title = isItch(row) || jamNamed ? clean(row.title) : titleOf(row);
    if (known.title.has(titleKey(title))) {
      skipped.push({ repo: row.repo, why: `duplicate title ${title}` });
      continue;
    }
    if (title.length < 2) {
      skipped.push({ repo: row.repo, why: 'no title' });
      continue;
    }
    if (GENERIC_TITLE.test(title) || LIST_TITLE.test(title) || title.length > 52) {
      skipped.push({ repo: row.repo, why: `title does not name a game: ${title}` });
      continue;
    }
    const genre = pickGenre(`${title} ${row.description}`, row.topics);
    const text = `${title} ${row.description} ${row.topics.join(' ')}`;
    // Itch.io games are free but not open source, and the card says so.
    const tags = isItch(row)
      ? [...new Set(['itch.io', 'free', 'browser', genre.toLowerCase().replace(/[^a-z]+/g, '-')])].slice(0, 5)
      : isArchive(row)
        ? [...new Set(['internet archive', 'browser', genre.toLowerCase().replace(/[^a-z]+/g, '-')])].slice(0, 5)
        : pickTags(text, genre);
    const licence = row.licence;
    const repoUrl = sourceUrl(row);

    // Ten to twenty words, all of them true and taken from the source. An
    // itch.io entry names its author and the site, because it has no repository.
    // An itch.io description carries kaomoji and emoji; a card does not.
    const blurb = isExternal(row)
      ? clean(row.description)
          .replace(/[^\x20-\x7E]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : blurbOf(row);
    const phrase = GENRE_PHRASE[genre] ?? 'browser';
    const tail = isItch(row)
      ? `game by ${row.author} on itch.io, free to play.`
      : isArchive(row)
        ? `browser game by ${row.author} from the Internet Archive, ${licence}.`
        : `${sentence(phrase)} game for the browser, ${licence} source at ${row.repo}.`;
    const budget = 20 - words(tail).length;
    const body = cut(sentence(blurb), Math.max(6, budget));
    if (!body) {
      skipped.push({ repo: row.repo, why: 'no description' });
      continue;
    }
    const description = `${body}. ${tail}`;
    const count = words(description).length;
    if (count < 10 || count > 20) {
      skipped.push({ repo: row.repo, why: `description is ${count} words` });
      continue;
    }
    const pitch = isItch(row)
      ? `${body}. ${title} is free to play in the browser on itch.io, by ${row.author}.`.slice(0, 220)
      : isArchive(row)
        ? `${body}. ${title} runs in the browser from the Internet Archive, by ${row.author}.`.slice(0, 220)
        : `${body}. ${title} plays in the browser, and the source is on GitHub.`.slice(0, 220);
    const year = isExternal(row)
      ? Number(row.year) || 2024
      : Number(String(row.createdAt).slice(0, 4)) || Number(String(row.pushedAt).slice(0, 4)) || 2024;
    const players = /\b(two.?player|2.?player|multiplayer|co.?op|pvp|versus)\b/i.test(text) ? 'both' : 'single';

    capturedAt.set(slug, captured);
    entries.push({
      slug,
      title,
      pitch,
      description,
      genre,
      tags,
      repo: repoUrl,
      licence,
      playUrl: captured ? row.capture.demo : row.demo,
      embed: Boolean(captured ? row.capture.embed : row.gate?.embed),
      thumbnail: `shots/${slug}.webp`,
      year,
      players,
      added: DAY,
      // true when a real play-field picture came with this entry; false means
      // the card shows the designed tile until the browser pass upgrades it.
      // The catalogue credits an itch.io game by the name the page gives, and
      // an Archive item by its creator and its identifier.
      ...(isExternal(row) ? { author: row.author } : {}),
      // A page that refuses framing opens on its own site, and the card says so.
      ...(isItch(row) ? { outsite: true } : {}),
    });
    known.slug.add(slug);
    known.title.add(titleKey(title));
  }

  console.log(`add: ${entries.length} entries ready, ${skipped.length} skipped, target ${target}`);
  for (const item of skipped.slice(0, 15)) console.log(`  skip ${item.repo}: ${item.why}`);
  if (dry) {
    for (const entry of entries.slice(0, 10)) console.log(`  ${entry.slug} | ${entry.genre} | ${entry.description}`);
    console.log('dry run: nothing written');
    return;
  }

  const merged = [...games, ...entries].sort((a, b) => a.slug.localeCompare(b.slug));
  for (const entry of entries) {
    // A card with a real picture says so; a card that waits for the browser
    // pass shows the designed tile, and the reason maps to the "no usable
    // frame" bucket on the About page.
    screens.push(
      capturedAt.get(entry.slug)
        ? { slug: entry.slug, status: 'ok', reason: `play field capture, ${entry.genre.toLowerCase()}` }
        : { slug: entry.slug, status: 'placeholder', reason: 'placeholder, waiting for the browser pass' },
    );
    // An itch.io game page never allows a frame, whatever its frame build does:
    // the play page opens it on itch.io instead of showing a refusal.
    frames[entry.slug] = !entry.outsite && entry.embed ? 'allowed' : 'blocked';
  }
  fs.writeFileSync('data/games.json', `${JSON.stringify(merged, null, 2)}\n`);
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
  fs.writeFileSync('data/frames.json', `${JSON.stringify(frames, null, 1)}\n`);
  fs.writeFileSync(path.join(OUT, 'bulk-added.json'), `${JSON.stringify(entries, null, 1)}\n`);
  console.log(`catalogue now ${merged.length}`);
}

/**
 * Step 0b: put the itch.io walk into the same pipeline. The walk writes
 * candidates-itch.json; this step turns each one into a cache row that the
 * gate, the capture and the add step treat like any other, with the game page
 * as its source and its play URL.
 */
async function importExternal() {
  const files = [
    { file: path.join(OUT, 'candidates-itch.json'), source: 'itch' },
    { file: path.join(OUT, 'candidates-archive.json'), source: 'archive' },
  ];
  const cache = loadCache();
  const known = taken();
  for (const { file, source } of files) {
    if (!fs.existsSync(file)) {
      console.log(`import: ${file} is missing; run its harvester first`);
      continue;
    }
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    const seen = new Set(
      Object.values(cache.repos)
        .filter((row) => row.source === source)
        .map((row) => normUrl(sourceUrl(row))),
    );
    let added = 0;
    let skipped = 0;
    for (const candidate of list) {
      const key = `${source}:${String(candidate.page).replace(/^https?:\/\//, '')}`;
      if (cache.repos[key] || seen.has(normUrl(candidate.playUrl)) || known.url.has(normUrl(candidate.playUrl))) {
        skipped += 1;
        continue;
      }
      const year = Number(candidate.year) || 2024;
      cache.repos[key] = {
        repo: key,
        source,
        page: candidate.page,
        playUrl: candidate.playUrl,
        embedUrl: candidate.embedUrl ?? candidate.playUrl,
        name: candidate.slug,
        title: candidate.title,
        author: candidate.author,
        description: candidate.description,
        topics: [...(candidate.genres ?? []), ...(candidate.tags ?? [])],
        licence: candidate.licence,
        year,
        stars: 0,
        size: 0,
        createdAt: `${year}-01-01T00:00:00Z`,
        pushedAt: `${year}-01-01T00:00:00Z`,
      };
      seen.add(normUrl(candidate.playUrl));
      added += 1;
    }
    saveCache(cache);
    console.log(`import ${source}: ${added} added, ${skipped} already here, ${list.length} in the file`);
  }
}

/**
 * Rebuild the `keep` rows from the pictures on disk. A stopped run can leave a
 * WebP behind without its cache row; nothing is lost if the picture is there.
 */
async function recover() {
  const cache = loadCache();
  let found = 0;
  for (const row of Object.values(cache.repos)) {
    if (row.gate?.status !== 'pass' || row.capture) continue;
    const slug = slugOf(row);
    if (!fs.existsSync(path.join(SHOTS, `${slug}.webp`))) continue;
    row.capture = {
      status: 'keep',
      why: 'rebuild from the picture on disk',
      at: new Date().toISOString(),
      slug,
      demo: row.demo,
      embed: row.gate.embed,
    };
    found += 1;
  }
  saveCache(cache);
  console.log(`recover: ${found} picture rows put back`);
}

// ---------------------------------------------------------------------------
// Report and the whole run.
// ---------------------------------------------------------------------------

async function report() {
  const cache = loadCache();
  const rows = Object.values(cache.repos);
  const count = (test) => rows.filter(test).length;
  const size = fs.existsSync(CACHE_FILE) ? fs.statSync(CACHE_FILE).size : 0;
  console.log(`cache ${(size / 1024 / 1024).toFixed(2)} MB, ${rows.length} repositories`);
  console.log(`  gate pass ${count((row) => row.gate?.status === 'pass')}`);
  console.log(`  gate reject ${count((row) => row.gate?.status === 'reject')}`);
  console.log(`  gate waiting ${count((row) => !row.gate)}`);
  console.log(`  capture keep ${count((row) => row.capture?.status === 'keep')}`);
  console.log(`  capture reject ${count((row) => row.capture?.status === 'reject')}`);
  console.log(`  capture waiting ${count((row) => row.gate?.status === 'pass' && !row.capture)}`);
  const inGames = new Set(JSON.parse(fs.readFileSync('data/games.json', 'utf8')).map((row) => normUrl(row.repo)));
  console.log(`  already in the catalogue ${count((row) => inGames.has(normUrl(sourceUrl(row))))}`);
}

/**
 * The guard sweep: applies the word guard to rows that already sit in the pool
 * (gate pass, no capture) and to rows not gated yet, and writes the refusal
 * reason on each. The gate runs the same guard for every new row, so the pool
 * holds only rows whose own words say game.
 */
async function guardSweep() {
  const cache = loadCache();
  const buckets = {};
  const bucketsUntouched = {};
  let refused = 0;
  let clean = 0;
  for (const row of Object.values(cache.repos)) {
    if (row.gate?.status === 'reject') continue;
    if (row.capture?.status === 'keep') continue;
    const why = wordWhy(
      { title: row.title, description: row.description, topics: row.topics ?? [] },
      { requireGame: row.source !== 'jam' && row.source !== 'js13k' && String(row.description ?? '').length >= 25 },
    );
    if (!why) {
      clean += 1;
      continue;
    }
    if (row.gate?.status === 'pass') {
      row.gate = { status: 'reject', why, at: new Date().toISOString() };
      const b = wordBucket(why);
      buckets[b] = (buckets[b] ?? 0) + 1;
      refused += 1;
      row.guardAt = new Date().toISOString();
    } else {
      const b = wordBucket(why);
      bucketsUntouched[b] = (bucketsUntouched[b] ?? 0) + 1;
    }
  }
  saveCache(cache);
  const out = { at: new Date().toISOString(), refusedFromPool: refused, buckets, clean, waiting: bucketsUntouched };
  fs.writeFileSync(path.join(OUT, 'guard-sweep.json'), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`guard: refused ${refused} rows from the pool`, JSON.stringify(buckets), `| ${clean} clean kept`);
  console.log(`guard: waiting rows with a guard hit (refused at gate time)`, JSON.stringify(bucketsUntouched));
}

/** Put the rows from out/extra-rows.json into the cache. Known repositories are skipped. */
async function mergeExtra() {
  const cache = loadCache();
  const rows = ['extra-rows.json', 'list-rows.json', 'forge-rows.json'].flatMap((name) => {
    const file = path.join(OUT, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  });
  let added = 0;
  for (const row of rows) {
    if (cache.repos[row.repo]) continue;
    cache.repos[row.repo] = row;
    added += 1;
  }
  saveCache(cache);
  console.log(`merge-extra: ${added} rows added, ${rows.length} in the file`);
}

async function all() {
  await harvest();
  await gate();
  await capture();
  await add();
}

const STEPS = { harvest, gate, capture, add, report, recover, import: importExternal, guard: guardSweep, 'merge-extra': mergeExtra, all };
if (!STEPS[step]) {
  console.error(`bulk: unknown step ${step}. Try harvest, import, gate, capture, add, report, recover or all.`);
  process.exit(1);
}
await STEPS[step]();
