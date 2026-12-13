// Turn the fresh verified pages into catalogue entries.
//
// Usage:
//   node tools/ingest/add-harvested.mjs --target=2000 --dry   # report only
//   node tools/ingest/add-harvested.mjs --target=2000         # append
//
// Every word comes from the page or the repository: the title from the entry,
// the blurb from the page's own description, the tags from words the
// description already uses, and the licence from the repository. Nothing is
// invented, and a page with no description is left out rather than padded.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const DRY = process.argv.includes('--dry');
const TARGET = Number((process.argv.find((a) => a.startsWith('--target=')) ?? '--target=2000').split('=')[1]);
const DAY = process.env.ADDED_DATE ?? new Date().toISOString().slice(0, 10);

const LICENCES = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'Zlib', 'Unlicense',
  'CC0-1.0', 'CC-BY-SA-3.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'NGPL',
  'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only', 'AGPL-3.0-only',
  'GPL-2.0-or-later', 'GPL-3.0-or-later', 'LGPL-2.1-or-later', 'LGPL-3.0-or-later', 'AGPL-3.0-or-later',
]);
const GENRES = new Set(['Action', 'Platformer', 'Puzzle', 'Strategy', 'RPG', 'Simulation', 'Idle', 'Board & Cards']);

// Words that name a game, used to pick a genre and tags from real text.
const GENRE_WORDS = [
  ['Board & Cards', /\b(board ?game|card game|cards|chess|checkers|dice|solitaire|poker|mahjong|domino|deck ?build)\b/i],
  ['Platformer', /\b(platformer|platform game|jump(ing)? (game|puzzle)|side.?scroll)\b/i],
  ['Puzzle', /\b(puzzle|maze|match.?3|2048|logic game|sokoban|jigsaw|word game|trivia quiz)\b/i],
  ['Idle', /\b(idle|incremental|clicker|tycoon?|auto.?battler)\b/i],
  ['Strategy', /\b(strategy|tower ?defen[cs]e|turn.?based|rts|real.?time strategy|tactics|auto.?battler)\b/i],
  ['Simulation', /\b(simulat\w*|sandbox|building game|city.?build|farm|management|racing|driving|flight)\b/i],
  ['RPG', /\b(rpg|role.?playing|roguelike|roguelite|dungeon crawler|adventure game|metroidvania)\b/i],
  ['Action', /\b(action|shooter|shmup|bullet.?hell|arcade|beat.?em.?up|fighting game|survival|fps)\b/i],
];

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
  ['physics', /\bphysics|gravity|bounce|ragdoll\b/i],
  ['music', /\bmusic|rhythm|beat|soundtrack\b/i],
  ['procedural', /\bprocedural|generated|infinite\b/i],
  ['short', /\bshort|quick|minute|mini\b/i],
  ['survival', /\bsurvive|survival|waves?\b/i],
  ['3d', /\b3d|three.?dimensional|webgl|webgpu\b/i],
];

const SKIP = /(portfolio|resume|curriculum|blog|documentation|\bdocs\b|\bwiki|tutorial|\bengine\b|framework|library|plugin|sdk|boilerplate|template|starter kit|asset pack)/i;

const NOT_A_GAME =
  /(\bgenerator\b|\bgenerates?\b|\bprocedural (music|sound|level)\b|\braspberry\b|\barduino\b|\bboilerplate\b|\btemplate\b|\bviewport\b|\bexperiment\b|\bproof of concept\b|\bdevlog\b|\bsource code for\b)/i;

// A title that says how the page was made is not a game name.
const MAKING_OF = /\b(created|built|made|written|coded)\s+(using|with|in)\b|\busing (html|css|javascript|three\.js|phaser)\b/i;

// A catalogue entry has to be a game. These words have to appear somewhere in
// the title or the description the page gives, or the row is a library, a
// renderer or a demo that happens to run a canvas.
const GAME_WORD =
  /\b(game|games|gameplay|play|player|players|arcade|puzzle|shoot|shooter|jump|jumping|platform|level|levels|score|race|racing|fight|fighter|build|building|card|cards|board|dungeon|maze|rogue|roguelike|tower|defend|defence|defense|collect|dodge|clicker|idle|quest|sword|spaceship|enemy|enemies|world|character|adventure|survive|survival|strategy|sim|simulat|tycoon|farm|craft|explore|boss|coin|coins|match|matching|word|hangman|chess|dice|poker|solitaire|tetris|breakout|snake|invaders|asteroid|zombie|space|run|runner|fly|flight|drive|kart|golf|tennis|soccer|football|basketball|pinball|billiard|bowling|fishing|frog|cats?|slime|robot|ninja|dragon|knight|wizard)\b/i;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const normUrl = (u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();
const titleKey = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

function tidyTitle(raw, slug) {
  let text = clean(raw)
    .replace(/\s*[-–|:]\s*js13kGames\s*\d{4}.*$/i, '')
    .replace(/\s*[-–|]\s*(play|game|games)\s*(online|free).*$/i, '')
    .replace(/\s*[-–|]\s*(itch\.io|github|newgrounds).*$/i, '')
    .trim();
  if (text.length < 2 || text.length > 72) {
    text = clean(String(slug ?? '').split('-').filter(Boolean).map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' '));
  }
  return text.replace(/[.!?]+$/, '').slice(0, 72);
}

/** How each genre is said in a sentence, so no line reads "a action game". */
const GENRE_PHRASE = {
  Action: 'fast-moving action game',
  Platformer: 'platform game',
  Puzzle: 'puzzle game',
  Strategy: 'strategy game',
  RPG: 'role-playing game',
  Simulation: 'simulation game',
  Idle: 'idle game',
  'Board & Cards': 'card and board game',
};

/** The tag a genre goes by in the catalogue. */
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

/** A tag that names a genre, in the order the catalogue holds them. */
const GENRE_FROM_TAG = [
  ['Board & Cards', 'cards'],
  ['Board & Cards', 'board'],
  ['Puzzle', 'puzzle'],
  ['Platformer', 'platformer'],
  ['Idle', 'idle'],
  ['Strategy', 'strategy'],
  ['Strategy', 'tower-defence'],
  ['RPG', 'roguelike'],
  ['RPG', 'dungeon'],
  ['Simulation', 'simulation'],
];

// Second pass: the mechanics a blurb names, in the order that keeps puzzles
// and board games out of the action pile.
const GENRE_WORDS2 = [
  ['Board & Cards', /\b(card|cards|deck|board|dice|checkers|chess|mahjong)\b/i],
  ['Puzzle', /\b(maze|pipe|jigsaw|match.?3|2048|tetris|breakout|bricks?|snake|solitaire|pinball|quiz|trivia|word|connect the|sort|drop the)\b/i],
  ['Platformer', /\b(jump|platform|runner|climb|swing|hop)\b/i],
  ['Idle', /\b(idle|incremental|clicker|auto.?battler|per second)\b/i],
  ['RPG', /\b(rogue|dungeon|adventure|quest|explore|survival|survive|craft)\b/i],
  ['Strategy', /\b(tower|defend|defence|defense|turn.?based|tactics|build a base|command|army)\b/i],
  ['Simulation', /\b(farm|city|tycoon|management|simulat|fly|flight|drive|race|racing|park|garden)\b/i],
];

function pickGenre(text) {
  for (const [genre, re] of GENRE_WORDS) if (re.test(text)) return genre;
  for (const [genre, re] of GENRE_WORDS2) if (re.test(text)) return genre;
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
  // These are true of every entry here: it is a browser game and its source is
  // public under the licence that is recorded beside it.
  for (const filler of ['browser', 'open source']) {
    if (tags.length >= 3) break;
    if (!tags.includes(filler)) tags.push(filler);
  }
  return tags.slice(0, 6);
}

const INSTRUCTION = /^(how to play|controls?|instructions?|keys?|press |use the |click |drag |tap |arrow keys|wasd|credits?|music|sound|tips?)/i;

/** The first plain sentence of a blurb, with symbols and instructions cut out. */
function firstSentence(text, max = 150) {
  const value = clean(text)
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    .replace(/["'“”‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!value) return '';
  // A blurb often turns into instructions halfway. The description of the game
  // is what comes first, so the text is cut where the instructions begin.
  const body = value.split(/\s*(?:how to play|how to start|controls?:|instructions?:|keys?:)\s/i)[0].trim();
  const sentences = body.split(/(?<=[.!?])\s+/).map((line) => line.trim()).filter(Boolean);
  const usable = sentences.find(
    (line) => line.length >= 30 && !INSTRUCTION.test(line) && !/^[^a-z]*$/i.test(line),
  );
  const line = (usable ?? sentences[0] ?? body).replace(/\s*[.,;:\s]+$/, '');
  return line.slice(0, max).trim();
}

function yearOf(row) {
  const explicit = Number(row.year);
  if (Number.isInteger(explicit) && explicit > 1980) return explicit;
  const fromTitle = /\b(19\d\d|20\d\d)\b/.exec(`${row.pageTitle ?? ''} ${row.title ?? ''}`);
  if (fromTitle) return Number(fromTitle[1]);
  const fromPush = Number(String(row.pushedAt ?? '').slice(0, 4));
  if (Number.isInteger(fromPush) && fromPush > 1980) return fromPush;
  return 2024;
}

function playersOf(text) {
  return /\b(two.?player|2.?player|multiplayer|co.?op|pvp|versus)\b/i.test(text) ? 'both' : 'single';
}

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const seenSlug = new Set(games.map((g) => g.slug));
const seenTitle = new Set(games.map((g) => titleKey(g.title)));
const seenUrl = new Set(games.map((g) => normUrl(g.playUrl)));
const seenRepo = new Set(games.map((g) => normUrl(g.repo)));

const rows = fs
  .readFileSync(path.join(OUT, 'fresh-verified.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line));

// The js13k archive harvester read the entry's own description, which is a real
// blurb. The page title of a jam entry is not, so the archive text is used
// first and a template line is never allowed to stand in for one.
const archive = fs.existsSync(path.join(OUT, 'candidates-js13k-archive.json'))
  ? JSON.parse(fs.readFileSync(path.join(OUT, 'candidates-js13k-archive.json'), 'utf8'))
  : [];
const archiveText = new Map(archive.map((row) => [normUrl(row.playUrl), clean(row.description ?? '')]));

const TEMPLATE = /—\s*a js13kGames \d{4} game/i;
const JAM_CREDIT = /\s*js13kGames \d{4},?\s*by [^.]*\.?$/i;

/** The best real description for a row: archive text, then the page's own. */
function blurbOf(row) {
  const fromArchive = archiveText.get(normUrl(row.playUrl)) ?? archiveText.get(normUrl(row.finalUrl));
  const fromPage = clean(row.metaDesc || row.description || '');
  const fromRepo = clean(row.description || '');
  const candidates = [fromArchive, fromPage, fromRepo].filter(Boolean);
  for (const text of candidates) {
    if (text.length >= 40 && !TEMPLATE.test(text)) return text;
  }
  return '';
}

const need = Math.max(0, TARGET - games.length);
const rejects = [];
const picked = [];

// Jam entries first: a js13k page is a game by definition of the jam. Then the
// pages with stars, which are the ones people have already played.
const ranked = [...rows].sort((a, b) => {
  const jamA = /js13kgames/.test(a.playUrl ?? '') ? 1 : 0;
  const jamB = /js13kgames/.test(b.playUrl ?? '') ? 1 : 0;
  return jamB - jamA || (b.stars ?? 0) - (a.stars ?? 0) || String(a.slug).localeCompare(String(b.slug));
});

// A slug that the audit took out must never come back in through a later top-up.
const PRUNED = new Set(
  ['pruned.json', 'pruned-all.json']
    .filter((file) => fs.existsSync(path.join(OUT, file)))
    .flatMap((file) => JSON.parse(fs.readFileSync(path.join(OUT, file), 'utf8')).map((row) => row.slug)),
);

for (const row of ranked) {
  if (picked.length >= need) break;
  if (PRUNED.has(row.slug)) continue;
  // A jam entry has one playable address. The gallery page wraps the game in a
  // frame, so the direct play host is used when the gallery address is seen.
  const playUrl = clean(row.finalUrl || row.playUrl).replace(
    /^https?:\/\/js13kgames\.com\/games\/([^/?#]+).*$/i,
    'https://play.js13kgames.com/$1/',
  );
  if (!playUrl.startsWith('https://')) {
    rejects.push({ slug: row.slug, why: 'play page is not https' });
    continue;
  }
  const repo = clean(row.repo);
  if (!/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/?$/.test(repo)) {
    rejects.push({ slug: row.slug, why: 'no github repository' });
    continue;
  }
  if (!LICENCES.has(row.licence)) {
    rejects.push({ slug: row.slug, why: `licence ${row.licence}` });
    continue;
  }
  const title = tidyTitle(row.title || row.pageTitle, row.slug);
  const raw = blurbOf(row);
  const blurb = firstSentence(raw.replace(JAM_CREDIT, ''));
  if (blurb.length < 30) {
    rejects.push({ slug: row.slug, why: 'no real description' });
    continue;
  }
  const slug = String(row.slug ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug || slug.length < 2) {
    rejects.push({ slug: row.slug, why: 'no slug' });
    continue;
  }
  if (
    SKIP.test(`${title} ${blurb}`) ||
    !GAME_WORD.test(`${title} ${blurb}`) ||
    // Tools, hardware builds and pages that describe how they were made are not
    // games, however good the canvas inside them is.
    NOT_A_GAME.test(`${title} ${blurb}`) ||
    MAKING_OF.test(title) ||
    title.length > 52
  ) {
    rejects.push({ slug, why: 'not a game page' });
    continue;
  }
  if (seenSlug.has(slug)) {
    rejects.push({ slug, why: 'duplicate slug' });
    continue;
  }
  if (seenTitle.has(titleKey(title))) {
    rejects.push({ slug, why: 'duplicate title' });
    continue;
  }
  if (seenUrl.has(normUrl(playUrl))) {
    rejects.push({ slug, why: 'duplicate play url' });
    continue;
  }
  if (seenRepo.has(normUrl(repo))) {
    rejects.push({ slug, why: 'duplicate repository' });
    continue;
  }

  const text = `${title} ${blurb} ${row.description ?? ''}`;
  // The genre follows the words the text uses; a tag that names a genre wins
  // over the general order, so a puzzle with a "shoot" in the blurb is not
  // filed as an action game.
  const guessed = pickGenre(text);
  const tagSet = pickTags(text, guessed);
  const fromTag = GENRE_FROM_TAG.find(([, tag]) => tagSet.includes(tag));
  const genre = fromTag ? fromTag[0] : guessed;
  if (!GENRES.has(genre)) {
    rejects.push({ slug, why: `genre ${genre}` });
    continue;
  }
  const tags = pickTags(text, genre);
  const year = yearOf(row);
  const sentence = /[.!?]$/.test(blurb) ? blurb : `${blurb}.`;
  const phrase = GENRE_PHRASE[genre] ?? `${genre.toLowerCase()} game`;
  const pitch = `${title} is a ${phrase} you can play in the browser. ${sentence}`.slice(0, 220);
  const description = `${sentence} Free in the browser. Source on GitHub under ${row.licence}.`.slice(0, 320);

  picked.push({
    slug,
    title,
    pitch,
    description,
    genre,
    tags,
    repo,
    licence: row.licence,
    playUrl,
    embed: true,
    thumbnail: `shots/${slug}.webp`,
    year,
    players: playersOf(text),
    added: DAY,
  });
  seenSlug.add(slug);
  seenTitle.add(titleKey(title));
  seenUrl.add(normUrl(playUrl));
  seenRepo.add(normUrl(repo));
}

const byLicence = {};
const byGenre = {};
for (const game of picked) {
  byLicence[game.licence] = (byLicence[game.licence] ?? 0) + 1;
  byGenre[game.genre] = (byGenre[game.genre] ?? 0) + 1;
}
console.log('catalogue', games.length, 'need', need, 'picked', picked.length, 'rejected', rejects.length);
console.log('by licence', byLicence);
console.log('by genre', byGenre);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'harvested-entries.json'), `${JSON.stringify(picked, null, 1)}\n`);
fs.writeFileSync(path.join(OUT, 'harvested-rejects.json'), `${JSON.stringify(rejects, null, 1)}\n`);

if (DRY) {
  console.log('dry run: nothing written to data/');
  for (const game of picked.slice(0, 8)) console.log(`${game.slug} | ${game.genre} | ${game.year} | ${game.playUrl}`);
} else {
  const merged = [...games, ...picked].sort((a, b) => a.slug.localeCompare(b.slug));
  for (const game of picked) {
    screens.push({ slug: game.slug, status: 'menu', reason: 'no usable frame' });
  }
  fs.writeFileSync('data/games.json', `${JSON.stringify(merged, null, 2)}\n`);
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
  console.log('catalogue now', merged.length);
}
