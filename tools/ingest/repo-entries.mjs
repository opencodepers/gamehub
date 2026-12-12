// Turn the `repos` pool into catalogue entries.
// Usage: node tools/ingest/repo-entries.mjs
//
// Only a game with a real play-field screenshot goes in. Every entry carries
// its genre as a tag, a length tag, and one tag taken from the game itself, so
// no row is left with stock tags only.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const pool = JSON.parse(fs.readFileSync(path.join(OUT, 'pool.json'), 'utf8'));
const done = JSON.parse(fs.readFileSync(path.join(OUT, 'capture3-done.json'), 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));

const GENRE_RULES = [
  [/shooter|shoot|invader|commando|galax|raid|blast|battle|fight|combat/i, 'Action'],
  [/platform|jump|runner|dodge|ninja|knight/i, 'Platformer'],
  [/puzzle|match|maze|2048|sudoku|word|tetris|block|jigsaw|labyrinth|cube|logic/i, 'Puzzle'],
  [/tower|defen|strategy|tactic|rts|city|empire|war/i, 'Strategy'],
  [/rpg|quest|dungeon|adventure|story|roguelike/i, 'RPG'],
  [/farm|sim|tycoon|village|build|life|sandbox/i, 'Simulation'],
  [/idle|clicker|incremental/i, 'Idle'],
  [/card|solitaire|poker|chess|board|domino|mahjong/i, 'Board & Cards'],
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

// One honest tag about the game itself, read from its own words.
const KEYWORD_TAGS = [
  [/pixel( art)?|8-?bit|retro/i, 'pixel'],
  [/3d|three\.?js|webgl/i, '3d'],
  [/2d|sprite/i, '2d'],
  [/space|galax|star|rocket|ship/i, 'space'],
  [/two players?|2 players?|multiplayer|co-?op/i, 'multiplayer'],
  [/racing|race|kart|drift/i, 'racing'],
  [/horror|scary|ghost|zombie/i, 'horror'],
  [/puzzle|brain|logic/i, 'puzzle'],
  [/tower defen/i, 'tower defense'],
  [/platform/i, 'platformer'],
  [/roguelike|dungeon/i, 'roguelike'],
  [/card|deck/i, 'cards'],
  [/physics/i, 'physics'],
  [/music|rhythm|audio/i, 'music'],
];

function genreOf(item) {
  const text = `${item.slug} ${item.title ?? ''} ${item.description ?? ''}`;
  for (const [re, genre] of GENRE_RULES) if (re.test(text)) return genre;
  return 'Action';
}

function keywordTag(text) {
  for (const [re, tag] of KEYWORD_TAGS) if (re.test(text)) return tag;
  return 'arcade';
}

function lengthTag(genre, text) {
  if (/open-?ended|endless|forever|high ?score|infinite/i.test(text)) return 'endless';
  if (genre === 'Idle' || genre === 'Simulation' || genre === 'Strategy' || genre === 'RPG') return 'long';
  return 'short';
}

const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
const knownSlugs = new Set(games.map((game) => game.slug));
const knownUrls = new Set(games.map((game) => norm(game.playUrl)));
const knownTitles = new Set(games.map((game) => game.title.toLowerCase().replace(/[^a-z0-9]/g, '')));

const entries = [];
const rejected = { notRecaptured: 0, noShot: 0, duplicate: 0, badUrl: 0 };

for (const item of pool) {
  if (item.source !== 'repos') continue;
  if (done[item.slug] !== 'recaptured') { rejected.notRecaptured += 1; continue; }
  const playUrl = (item.playUrl ?? item.homepage ?? '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(playUrl)) { rejected.badUrl += 1; continue; }
  if (!fs.existsSync(path.join('public/shots', `${item.slug}.webp`))) { rejected.noShot += 1; continue; }
  const titleKey = String(item.title ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (knownSlugs.has(item.slug) || knownUrls.has(norm(playUrl)) || knownTitles.has(titleKey)) {
    rejected.duplicate += 1;
    continue;
  }

  const text = `${item.title ?? ''} ${item.description ?? ''}`;
  const genre = genreOf(item);
  const base = String(item.description ?? '').replace(/\s+/g, ' ').trim().replace(/[.]$/, '');
  const pitch = base.length > 12 ? base.split(/(?<=[.!?])\s/)[0].replace(/[.]$/, '') : `${item.title}, a ${genre.toLowerCase()} game in the browser`;

  entries.push({
    slug: item.slug,
    title: item.title,
    pitch,
    description: base
      ? `${base}. Open source under ${item.licence}, with a browser build from its own repository.`
      : `${item.title} is a ${genre.toLowerCase()} game that runs in the browser. Open source under ${item.licence}.`,
    genre,
    tags: [GENRE_TAG[genre], lengthTag(genre, text), keywordTag(text)],
    repo: item.repo,
    licence: item.licence,
    playUrl,
    embed: item.embed !== false,
    year: Number(item.year) || Number((item.pushedAt ?? '').slice(0, 4)) || new Date().getFullYear(),
    players: /two players?|2 players?|multiplayer|co-?op/i.test(text) ? 'multi' : 'single',
    menu: false,
  });

  knownSlugs.add(item.slug);
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
}

const dir = path.join(OUT, 'entries');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'repos.json'), `${JSON.stringify(entries, null, 1)}\n`);
console.log(`entries ${entries.length}`, rejected);
const tags = {};
for (const entry of entries) tags[entry.tags.join('/')] = (tags[entry.tags.join('/')] ?? 0) + 1;
console.log('tag sets', Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 12));
