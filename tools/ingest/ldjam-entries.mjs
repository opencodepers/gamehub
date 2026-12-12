// Turn the `ldjam` pool into catalogue entries.
// Usage: node tools/ingest/ldjam-entries.mjs
//
// Only a game with a real play-field screenshot goes in. 48-hour and 72-hour
// games are short, so every entry gets a `short` tag. No entry has stock tags.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const pool = JSON.parse(fs.readFileSync(path.join(OUT, 'pool.json'), 'utf8'));
const done = JSON.parse(fs.readFileSync(path.join(OUT, 'capture3-done.json'), 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));

const GENRE_RULES = [
  [/shooter|shoot|invader|galax|raid|blast|battle|fight|combat|defend/i, 'Action'],
  [/platform|jump|runner|dodge|ninja|knight/i, 'Platformer'],
  [/puzzle|match|maze|2048|sudoku|word|tetris|block|logic|sort/i, 'Puzzle'],
  [/tower|defen|strategy|tactic|rts|city|empire|war/i, 'Strategy'],
  [/rpg|quest|dungeon|adventure|story|roguelike/i, 'RPG'],
  [/farm|sim|tycoon|village|build|life|sandbox|garden/i, 'Simulation'],
  [/idle|clicker|incremental/i, 'Idle'],
  [/card|solitaire|poker|chess|board|domino/i, 'Board & Cards'],
];
const GENRE_TAG = { Action: 'action', Platformer: 'platformer', Puzzle: 'puzzle', Strategy: 'strategy', RPG: 'rpg', Simulation: 'simulation', Idle: 'idle', 'Board & Cards': 'board' };
const KEYWORD_TAGS = [
  [/pixel|8-?bit|retro/i, 'pixel'],
  [/3d|three\.?js|webgl/i, '3d'],
  [/space|galax|star|rocket|ship|signal/i, 'space'],
  [/two players?|2 players?|multiplayer|co-?op/i, 'multiplayer'],
  [/horror|scary|ghost|zombie|dark/i, 'horror'],
  [/farm|garden|plant|grow|seed/i, 'farming'],
  [/tower defen/i, 'tower defense'],
  [/platform|jump/i, 'platformer'],
  [/dungeon|roguelike/i, 'roguelike'],
  [/card|deck/i, 'cards'],
  [/physics/i, 'physics'],
  [/music|rhythm|sound|drum/i, 'music'],
];

const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
const knownSlugs = new Set(games.map((game) => game.slug));
const knownUrls = new Set(games.map((game) => norm(game.playUrl)));
const knownTitles = new Set(games.map((game) => game.title.toLowerCase().replace(/[^a-z0-9]/g, '')));

const entries = [];
const rejected = { notRecaptured: 0, noShot: 0, duplicate: 0, badUrl: 0 };

for (const item of pool) {
  if (item.source !== 'ldjam') continue;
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
  let genre = 'Action';
  for (const [re, value] of GENRE_RULES) if (re.test(text)) { genre = value; break; }
  let extra = 'arcade';
  for (const [re, value] of KEYWORD_TAGS) if (re.test(text)) { extra = value; break; }

  // The body is markdown: drop images, keep link text, drop bare URLs.
  const base = String(item.description ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_>`]/g, '')
    .replace(/\([^)]*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentences = base.split(/(?<=[.!?])\s/).filter(Boolean);
  const short = sentences.slice(0, 2).join(' ').replace(/[.]$/, '');
  entries.push({
    slug: item.slug,
    title: item.title,
    pitch: short.length > 12 ? short.slice(0, 110).replace(/[.,;:]$/, '') : `${item.title}, a ${genre.toLowerCase()} game in the browser`,
    description: short.length > 12
      ? `${short}. A Ludum Dare entry by ${item.author}, open source under ${item.licence}.`
      : `${item.title} is a ${genre.toLowerCase()} game made for Ludum Dare by ${item.author}. Open source under ${item.licence}.`,
    genre,
    tags: [GENRE_TAG[genre], 'short', extra],
    repo: item.repo,
    licence: item.licence,
    author: item.author,
    playUrl,
    embed: true,
    year: 2026,
    players: /two players?|2 players?|multiplayer|co-?op/i.test(text) ? 'multi' : 'single',
    menu: false,
  });

  knownSlugs.add(item.slug);
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
}

const dir = path.join(OUT, 'entries');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'ldjam.json'), `${JSON.stringify(entries, null, 1)}\n`);
console.log(`entries ${entries.length}`, rejected);
for (const entry of entries) console.log(`${entry.slug} | ${entry.tags.join('/')} | ${entry.playUrl}`);
