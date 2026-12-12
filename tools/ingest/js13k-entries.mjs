// Turn the js13kGames pool into catalogue entries.
// Usage: node tools/ingest/js13k-entries.mjs
//
// Two rules from Cudic:
//   1. A game with no real play-field screenshot does not go in. Only the
//      capture status `recaptured` passes; a menu shot or a fallback tile does not.
//   2. No stock-only tags. Every entry gets its genre as a tag and one tag that
//      says how long it takes, so the curated rows and "More like this" work.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const pool = JSON.parse(fs.readFileSync(path.join(OUT, 'pool.json'), 'utf8'));
const done = JSON.parse(fs.readFileSync(path.join(OUT, 'capture3-done.json'), 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));

const GENRE_RULES = [
  [/shooter|shoot|invader|commando|space|galax|raid|blast|war|battle|fight/i, 'Action'],
  [/platform|jump|runner|dodge|bird|ninja|knight/i, 'Platformer'],
  [/puzzle|match|maze|2048|sudoku|word|tetris|block|flow|jigsaw|labyrinth|cube/i, 'Puzzle'],
  [/tower|defen|strategy|city|tactic|card battle/i, 'Strategy'],
  [/rpg|quest|dungeon|adventure|story/i, 'RPG'],
  [/farm|sim|tycoon|village|city|build|life/i, 'Simulation'],
  [/idle|clicker|incremental/i, 'Idle'],
  [/card|solitaire|poker|chess|board|domino/i, 'Board & Cards'],
];

const GENRE_TAG = {
  Action: 'action',
  Platformer: 'platformer',
  Puzzle: 'puzzle',
  Strategy: 'strategy',
  RPG: 'rpg',
  Simulation: 'simulation',
  Idle: 'idle',
  'Board & Cards': 'board',
};

function genreOf(item) {
  const text = `${item.slug} ${item.title ?? ''} ${item.description ?? ''}`;
  for (const [re, genre] of GENRE_RULES) if (re.test(text)) return genre;
  return 'Action';
}

/**
 * How long a session runs. These are 13 kB jam games, so the honest answer is
 * short unless the genre itself runs long.
 */
function lengthTag(genre, description) {
  if (/open-?ended|endless|forever|high ?score/i.test(description)) return 'endless';
  if (genre === 'Idle' || genre === 'Simulation' || genre === 'Strategy' || genre === 'RPG') return 'long';
  if (/minute|quick|short|bite-?size/i.test(description)) return 'short';
  return 'short';
}

const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
const knownSlugs = new Set(games.map((game) => game.slug));
const knownUrls = new Set(games.map((game) => norm(game.playUrl)));
const knownTitles = new Set(games.map((game) => game.title.toLowerCase().replace(/[^a-z0-9]/g, '')));

// Not a game: hubs, index pages, a repo that is only an engine.
const SKIP = new Set([
  'capylabsbabylonjs',
  'first-godot-game',
  'multiplayer-snake',
  'packer-app',
  'palace',
  'harmonist-dayoriah-clan-infiltration',
  'taisei-project',
  'kontra',
]);

/** One line about what you do. A short source line gets a plain sentence instead. */
function pitchOf(base, item, genre) {
  const first = (base.split(/(?<=[.!?])\s/)[0] ?? '').replace(/[.]$/, '').trim();
  if (first.length > 12) return first;
  return `A ${genre.toLowerCase()} game from js13kGames ${item.year}`;
}

const entries = [];
const rejected = { menu: 0, noShot: 0, duplicate: 0, notRecaptured: 0, badUrl: 0, skip: 0 };

for (const item of pool) {
  if (item.source !== 'js13k-archive') continue;
  if (SKIP.has(item.slug)) { rejected.skip += 1; continue; }
  const status = done[item.slug];
  if (status !== 'recaptured') { rejected.notRecaptured += 1; continue; }
  const playUrl = (item.playUrl ?? item.homepage ?? '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(playUrl)) { rejected.badUrl += 1; continue; }
  if (!fs.existsSync(path.join('public/shots', `${item.slug}.webp`))) { rejected.noShot += 1; continue; }
  const titleKey = String(item.title ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (knownSlugs.has(item.slug) || knownUrls.has(norm(playUrl)) || knownTitles.has(titleKey)) {
    rejected.duplicate += 1;
    continue;
  }

  const genre = genreOf(item);
  const base = String(item.description ?? '').replace(/\s+/g, ' ').trim().replace(/[.]$/, '');
  const description = base
    ? `${base}. Open source under ${item.licence}.`
    : `A ${genre.toLowerCase()} game from js13kGames ${item.year}. Open source under ${item.licence}.`;

  entries.push({
    slug: item.slug,
    title: item.title,
    pitch: pitchOf(base, item, genre),
    description,
    genre,
    tags: [GENRE_TAG[genre], lengthTag(genre, base), 'js13k'],
    repo: item.repo,
    licence: item.licence,
    playUrl,
    embed: item.embed !== false,
    year: Number(item.year) || new Date().getFullYear(),
    players: /2 players|two players|versus|multiplayer|multi-player|co-?op/i.test(base) ? 'multi' : 'single',
    menu: false,
  });

  knownSlugs.add(item.slug);
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
}

const dir = path.join(OUT, 'entries');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'js13k-archive.json'), `${JSON.stringify(entries, null, 1)}\n`);
console.log(`entries ${entries.length}`, rejected);
const tags = {};
for (const entry of entries) tags[entry.tags[0]] = (tags[entry.tags[0]] ?? 0) + 1;
console.log('by genre tag', tags);
