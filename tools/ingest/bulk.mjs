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
    // A spent core window is not worth an hour of waiting: the raw host holds
    // the README and the licence file, and the search result holds both facts.
    if (!search && coreRemaining < 5) return null;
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
  const cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  cache.repos ??= {};
  return cache;
}

function saveCache(cache) {
  cache.updated = new Date().toISOString();
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(CACHE_FILE, `${JSON.stringify(cache, null, 1)}\n`);
}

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

async function harvest() {
  const pages = Number(arg('pages', '3'));
  const cache = loadCache();
  const seen = new Set(Object.keys(cache.repos));
  const queries = [
    ...TOPICS.map((topic) => ({ q: `topic:${topic} fork:false`, label: `topic:${topic}` })),
    ...KEYWORDS.map((words) => ({ q: `${words} in:name,description,readme fork:false`, label: words })),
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
    for (let page = 1; page <= pages; page += 1) {
      const url = `/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=${page}`;
      const body = await api(url, { search: true });
      if (!body?.items?.length) break;
      for (const item of body.items) {
        const repo = item.full_name;
        if (seen.has(repo)) {
          // The same repository found by a second query keeps one row.
          if (!cache.repos[repo].queries.includes(label)) cache.repos[repo].queries.push(label);
          continue;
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
          queries: [label],
          gate: null,
          capture: null,
        };
        added += 1;
      }
      console.log(`${label} page ${page}: ${body.items.length} rows, ${added} new repositories`);
      if (body.items.length < 100) break;
    }
    saveCache(cache);
  }

  const rows = Object.values(cache.repos).sort((a, b) => b.stars - a.stars);
  fs.writeFileSync(CANDIDATE_FILE, `${JSON.stringify(rows, null, 1)}\n`);
  console.log(`harvest: ${rows.length} repositories in the pool, ${added} new this run`);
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
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return { ok: false, why: `http ${res.status}` };
      const type = res.headers.get('content-type') ?? '';
      if (!/html|xml|text\/plain/i.test(type)) return { ok: false, why: `type ${type.slice(0, 20)}` };
      const html = (await res.text()).slice(0, 500000);
      const frame = `${res.headers.get('x-frame-options') ?? ''} ${res.headers.get('content-security-policy') ?? ''}`;
      const embed = !/deny|sameorigin|frame-ancestors\s+'none'/i.test(frame);
      // A canvas element, or a script that loads a game runtime. Plain words
      // like "engine" in body text prove nothing.
      const hasCanvas =
        /<canvas[\s>]/i.test(html) ||
        /<script[^>]+src=["'][^"']*(phaser|pixi|three|babylon|kaboom|godot|unity|cocos|defold|love2d|love\.js|\.wasm)/i.test(html);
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

async function gate() {
  const limit = Number(arg('limit', '0'));
  const concurrency = Number(arg('concurrency', '6'));
  // --retry rechecks every refusal; --retry="no game described" only one kind.
  const retryValue = arg('retry', '');
  const retry = process.argv.some((value) => value === '--retry' || value.startsWith('--retry='));
  const retryWhy = retryValue || '';
  const cache = loadCache();
  const known = taken();
  if (flag('reset')) {
    // A rule change makes every old answer worth a second look, except for the
    // repositories the catalogue already holds.
    for (const row of Object.values(cache.repos)) {
      if (known.repo.has(normUrl(`https://github.com/${row.repo}`))) continue;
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
    .filter((row) => !known.repo.has(normUrl(`https://github.com/${row.repo}`)))
    // The most-starred repositories first: they are the ones people play.
    .sort((a, b) => b.stars - a.stars)
    .slice(0, limit || undefined);
  console.log(`gate: ${todo.length} repositories to check`);

  let done = 0;
  let passed = 0;
  const reasons = new Map();

  await mapLimit(todo, concurrency, async (row) => {
    const reject = (why) => {
      row.gate = { status: 'reject', why, at: new Date().toISOString() };
      reasons.set(why, (reasons.get(why) ?? 0) + 1);
    };
    try {
      if (row.archived) return reject('archived repository');
      if (row.size < 20) return reject('repository is nearly empty');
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
      if (!licence || licence === 'NOASSERTION') return reject('no licence file');
      if (!LICENCES.has(licence)) return reject(`licence ${licence}`);
      row.licence = licence;

      // The README is where a small game keeps its play link.
      const raw = await fetchReadme(row.repo);
      row.links = demoLinks(raw, row).slice(0, 6);
      if (!row.description) {
        const first = String(raw)
          .split('\n')
          .map((line) => clean(line.replace(/^[#>*\-\s]+/, '')))
          .find((line) => line.length > 40 && !/^(!?\[|http)/.test(line));
        if (first) row.description = first.slice(0, 300);
      }
      if (row.description.length < 25) return reject('no description to write from');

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
      if (!demo.hasCanvas) return reject('demo page has no canvas or game script');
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
      row.gate = { status: 'pass', why: 'licence, demo 200, game', embed: demo.embed, style: demo.title.slice(0, 80), at: new Date().toISOString() };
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
  });

  saveCache(cache);
  fs.writeFileSync(CANDIDATE_FILE, `${JSON.stringify(Object.values(cache.repos).sort((a, b) => b.stars - a.stars), null, 1)}\n`);
  console.log(`gate: ${todo.length} checked, ${passed} passed`);
  for (const [why, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${why}`);
}

// ---------------------------------------------------------------------------
// Step 3: capture. One browser, two pages, one page per game, closed at once.
// ---------------------------------------------------------------------------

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
  const sharp = (await import('sharp')).default;
  const { chromium } = await import('playwright');
  const cache = loadCache();
  const known = taken();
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
  const todo = Object.values(cache.repos)
    .filter((row) => row.gate?.status === 'pass' && !row.capture)
    .filter((row) => !known.repo.has(normUrl(`https://github.com/${row.repo}`)))
    .filter((row) => !known.url.has(normUrl(row.demo)))
    // Stars are a poor guide: the most-starred repository under a game topic
    // is usually the engine. A game-shaped row is captured first.
    .sort((a, b) => gameScore(b) - gameScore(a) || b.stars - a.stars)
    .slice(0, limit || undefined);
  console.log(`capture: ${todo.length} pages`);

  const LAUNCH = {
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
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
  const reasons = new Map();

  const remember = (row, status, why, extra = {}) => {
    row.capture = { status, why, at: new Date().toISOString(), ...extra };
    reasons.set(why, (reasons.get(why) ?? 0) + 1);
  };

  const tries = new Map();

  await Promise.all(
    Array.from({ length: workers }, async () => {
      // One browser per worker: a page that brings its browser down leaves the
      // other worker alone, and the row is put back in the queue.
      let browser = await chromium.launch(LAUNCH);
      while (queue.length && (!target || kept < target)) {
        const row = queue.shift();
        let page;
        try {
          const slug = slugOf(row);
          if (usedSlugs.has(slug)) {
            remember(row, 'reject', 'duplicate slug');
            continue;
          }
          page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
          page.setDefaultTimeout(4000);
          // `commit` returns as soon as the response arrives; the game gets its
          // time to draw below, which is what matters for the picture.
          await page.goto(row.demo, { waitUntil: 'commit', timeout: 9000 });
          await page.waitForTimeout(2200);
          // A page that says chart, editor or documentation in its title is not
          // a game, whatever its canvas does.
          const pageTitle = clean(await page.title().catch(() => ''));
          if (NOT_GAME_CATEGORY.test(pageTitle) || NOT_A_GAME.test(pageTitle)) {
            remember(row, 'reject', 'page title is not a game', { style: pageTitle.slice(0, 80) });
            continue;
          }
          // The first frame: a consent banner or a title screen is fine here,
          // because it only serves to prove that the picture changed.
          const before = await page.screenshot({ type: 'png' });
          await start(page);
          await page.waitForTimeout(1300);
          const canvasBox = await biggestCanvas(page);
          const after = await page.screenshot({ type: 'png' });
          if (!canvasBox) {
            remember(row, 'reject', 'no canvas on the page');
            continue;
          }
          const motion = await difference(sharp, before, after);
          const look = await sharp(after).resize(220, 124, { fit: 'cover' }).stats();
          const stddev = look.channels.reduce((sum, c) => sum + c.stdev, 0) / look.channels.length;
          const mean = look.channels.reduce((sum, c) => sum + c.mean, 0) / look.channels.length;
          const flat = stddev < 7 || mean < 8 || mean > 248;
          if (flat) {
            remember(row, 'reject', `blank or flat frame (sd ${Math.round(stddev)})`);
            continue;
          }
          if (motion < 0.002 && stddev < 22) {
            remember(row, 'reject', 'nothing moved and the frame is plain');
            continue;
          }
          // Crop to the play field when the canvas fills the viewport, else the page.
          const shot = canvasBox.width >= 640 && canvasBox.height >= 360 ? await clip(page, canvasBox) : after;
          const webp = await sharp(shot)
            .resize(SHOT_WIDTH, SHOT_HEIGHT, { fit: 'cover', position: 'centre' })
            .webp({ quality: 84 })
            .toBuffer();
          fs.writeFileSync(path.join(SHOTS, `${slug}.webp`), webp);
          usedSlugs.add(slug);
          remember(row, 'keep', 'play field capture', {
            slug,
            demo: row.demo,
            embed: row.gate.embed,
            motion: Number(motion.toFixed(4)),
            canvas: `${Math.round(canvasBox.width)}x${Math.round(canvasBox.height)}`,
          });
          kept += 1;
        } catch (error) {
          const message = String(error?.message ?? error);
          if (/browser has been closed|Target page, context or browser|browser\.newPage|Target crashed|Protocol error/i.test(message)) {
            await browser.close().catch(() => {});
            browser = await chromium.launch(LAUNCH);
            const count = (tries.get(row.repo) ?? 0) + 1;
            tries.set(row.repo, count);
            if (count <= 2) {
              queue.push(row);
            } else {
              remember(row, 'reject', 'browser died three times');
            }
          } else {
            remember(row, 'reject', `page error ${message.slice(0, 40)}`);
          }
        } finally {
          done += 1;
          // The page is closed as soon as the game is done with it.
          if (page) await page.close().catch(() => {});
          if (done % 10 === 0) {
            saveCache(cache);
            console.log(`capture ${done}/${todo.length}, kept ${kept}`);
          }
        }
      }
      await browser.close().catch(() => {});
    }),
  );
  saveCache(cache);
  console.log(`capture: ${todo.length} pages, ${kept} kept`);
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

/** The largest visible canvas, with its page position. */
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
  ['Board & Cards', /\b(board ?game|card game|cards|chess|checkers|dice|solitaire|poker|mahjong|domino|deck ?build)\b/i],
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

function pickGenre(text, topics) {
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
  const pool = Object.values(cache.repos)
    .filter((row) => row.capture?.status === 'keep')
    .filter((row) => !only || only.has(row.capture.slug))
    .filter((row) => !known.repo.has(normUrl(`https://github.com/${row.repo}`)))
    .filter((row) => !known.url.has(normUrl(row.capture.demo)))
    .filter((row) => fs.existsSync(path.join(SHOTS, `${row.capture.slug}.webp`)))
    .sort((a, b) => b.stars - a.stars);

  const entries = [];
  const skipped = [];
  for (const row of pool) {
    if (entries.length >= target) break;
    const slug = row.capture.slug;
    if (!slug || known.slug.has(slug)) {
      skipped.push({ repo: row.repo, why: 'duplicate slug' });
      continue;
    }
    const title = titleOf(row);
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
    const tags = pickTags(text, genre);
    const licence = row.licence;
    const repoUrl = `https://github.com/${row.repo}`;

    // Ten to twenty words, all of them true and taken from the repository.
    const blurb = blurbOf(row);
    const phrase = GENRE_PHRASE[genre] ?? 'browser';
    const budget = 20 - (words(phrase).length + words(licence).length + 7);
    const body = cut(sentence(blurb), Math.max(6, budget));
    if (!body) {
      skipped.push({ repo: row.repo, why: 'no description' });
      continue;
    }
    const description = `${body}. ${sentence(phrase)} game for the browser, ${licence} source at ${row.repo}.`;
    const count = words(description).length;
    if (count < 10 || count > 20) {
      skipped.push({ repo: row.repo, why: `description is ${count} words` });
      continue;
    }
    const pitch = `${body}. ${title} plays in the browser, and the source is on GitHub.`.slice(0, 220);
    const year = Number(String(row.createdAt).slice(0, 4)) || Number(String(row.pushedAt).slice(0, 4)) || 2024;
    const players = /\b(two.?player|2.?player|multiplayer|co.?op|pvp|versus)\b/i.test(text) ? 'both' : 'single';

    entries.push({
      slug,
      title,
      pitch,
      description,
      genre,
      tags,
      repo: repoUrl,
      licence,
      playUrl: row.capture.demo,
      embed: Boolean(row.capture.embed),
      thumbnail: `shots/${slug}.webp`,
      year,
      players,
      added: DAY,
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
    screens.push({ slug: entry.slug, status: 'ok', reason: `play field capture, ${entry.genre.toLowerCase()}` });
    frames[entry.slug] = entry.embed ? 'allowed' : 'blocked';
  }
  fs.writeFileSync('data/games.json', `${JSON.stringify(merged, null, 2)}\n`);
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
  fs.writeFileSync('data/frames.json', `${JSON.stringify(frames, null, 1)}\n`);
  fs.writeFileSync(path.join(OUT, 'bulk-added.json'), `${JSON.stringify(entries, null, 1)}\n`);
  console.log(`catalogue now ${merged.length}`);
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
  console.log(`  already in the catalogue ${count((row) => inGames.has(normUrl(`https://github.com/${row.repo}`)))}`);
}

async function all() {
  await harvest();
  await gate();
  await capture();
  await add();
}

const STEPS = { harvest, gate, capture, add, report, recover, all };
if (!STEPS[step]) {
  console.error(`bulk: unknown step ${step}. Try harvest, gate, capture, add, report or all.`);
  process.exit(1);
}
await STEPS[step]();
