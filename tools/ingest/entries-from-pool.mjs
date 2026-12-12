// Turn captured candidates into catalogue entries.
// Usage: node tools/ingest/entries-from-pool.mjs [poolFile]
// Keeps only the games the capture pass proved load in a browser: a real play
// field, or a page that loaded and stayed on its menu. Games that never loaded
// are left out, because the gate is "the game loads".
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const poolFile = process.argv[2] ?? 'pool.json';
const pool = JSON.parse(fs.readFileSync(path.join(OUT, poolFile), 'utf8'));
const done = JSON.parse(fs.readFileSync(path.join(OUT, 'capture3-done.json'), 'utf8'));

// Repo descriptions that describe a tech demo, or are not in English, get a
// plain title and one-line pitch written by hand.
const OVERRIDES = {
  'pixi-game-match3': {
    title: 'Pixi Match Three',
    pitch: 'Swap tiles on a small board to line up three of a kind',
    description: 'A match-three puzzle on a compact grid: swap two tiles and clear every line of three or more.',
  },
  'little-last-light-web': {
    title: 'Little Last Light',
    pitch: 'Hold one small light against the dark for as long as you can',
    description: 'A tiny idle defence game: keep your last light burning while waves of enemies close in.',
  },
  'dragon-city': {
    title: 'Dragon Isle',
    pitch: 'Breed and raise dragons on a small floating island',
    description: 'An idle dragon-breeding game on an isometric island, with elemental battles once your dragons grow.',
  },
};

const SKIP = new Set([
  'javaskript',
  'continuum',
  'decho',
  'lelion',
  'flip-a-coin',
  'tinynedo',
  // Fan remakes of commercial games. A licence on the page does not make them free.
  'baldis-fun-new-school-remastered',
  'plants-vs-zombies-ds',
  'plants-vs-zombies-ds-port',
  // Not a single game: a demo hub, an index page, a sleeping app or a 404.
  'capylabsbabylonjs',
  'first-godot-game',
  'multiplayer-snake',
  'packer-app',
  'palace',
  // Repo is not on github.com, and the catalogue test requires a github repo.
  'harmonist-dayoriah-clan-infiltration',
  // Play host does not answer at all.
  'taisei-project',
]);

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

function genreOf(item) {
  const text = `${item.slug} ${item.description ?? ''}`;
  for (const [re, genre] of GENRE_RULES) if (re.test(text)) return genre;
  return 'Action';
}

function cleanTitle(item) {
  if (item.title && item.title.trim().length > 1) return item.title.trim();
  return item.slug
    .split('-')
    .map((word) => (word.length <= 2 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(' ');
}

function pitchOf(item, title) {
  const text = (item.description ?? '').replace(/^\[[^\]]*\]\s*/, '').replace(/\s+/g, ' ').trim();
  const first = text.split(/(?<=[.!?])\s/)[0] ?? '';
  if (first.length >= 20 && first.length <= 130) return first.replace(/\.$/, '');
  if (text.length >= 20) return `${text.slice(0, 118).trim()}…`;
  return `Play ${title} in your browser, straight from its open-source repository.`;
}

const entries = [];
for (const item of pool) {
  if (SKIP.has(item.slug)) continue;
  const status = done[item.slug];
  if (status !== 'recaptured' && status !== 'static menu') continue;
  const playUrl = (item.playUrl ?? item.homepage ?? '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(playUrl)) continue;
  const fix = OVERRIDES[item.slug];
  const title = fix?.title ?? cleanTitle(item);
  entries.push({
    slug: item.slug,
    title,
    pitch: fix?.pitch ?? pitchOf(item, title),
    description: `${fix?.description ?? pitchOf(item, title)}. Open source under ${item.licence}, with a browser build from its own repository.`,
    genre: genreOf(item),
    tags: [item.keyword ?? 'jam', 'open source', 'browser'].filter(Boolean),
    repo: item.repo,
    licence: item.licence,
    playUrl,
    embed: item.embed !== false,
    // Release year: the jam year, else the last push year, else this year.
    year: item.year ?? (Number((item.pushedAt ?? '').slice(0, 4)) || new Date().getFullYear()),
    players: 'single',
    menu: status === 'static menu',
  });
}

fs.mkdirSync(path.join(OUT, 'entries'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'entries', `pool-${path.basename(poolFile, '.json')}.json`), `${JSON.stringify(entries, null, 1)}\n`);
console.log(`entries: ${entries.length} (real shot ${entries.filter((e) => !e.menu).length}, fallback tile ${entries.filter((e) => e.menu).length})`);
