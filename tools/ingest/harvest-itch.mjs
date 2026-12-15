// Harvest free HTML5 games from itch.io.
//
//   node tools/ingest/harvest-itch.mjs --minutes=25 --max=120
//   node tools/ingest/harvest-itch.mjs --list      (print the browse pages)
//
// Walk: itch.io's own HTML5 browse pages, in its own genres and tags, page by
// page. A game is kept only when the listing says free and the game page says
// it plays in a browser. The play URL is the game page; the frame URL is kept
// as `embedUrl` so the picture comes from the game itself.
//
// Rejected and logged: a fan remake of a commercial game, a paid page, a demo,
// an adult page, a page with no play field.
//
// Politeness: one request at a time, a fixed gap between them, our own user
// agent. A 429 or a login wall stops the walk at once, and the count is written
// to out/itch-stats.json. The walk resumes where it stopped.
//
// 2026-12-14: itch.io answered 429 (openresty, 166 bytes) after about five
// requests in forty seconds. With a twelve-second gap the same pages answered
// 200. Treat a 429 as a block, not as a retry loop: it costs the whole source.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA = 'GameHub-crawl/1.0 (+https://github.com/opencodepers/gamehub; a catalogue of free browser games)';
const GAP = Number((process.argv.find((a) => a.startsWith('--gap=')) ?? '--gap=12000').split('=')[1]);
const MAX = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '--max=120').split('=')[1]);
const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) ?? '--minutes=20').split('=')[1]);
const PAGES = Number((process.argv.find((a) => a.startsWith('--pages=')) ?? '--pages=4').split('=')[1]);
const STOP_AT = Date.now() + MINUTES * 60000;

/** itch.io's own browse pages: the HTML5 filter, then genres and tags under it. */
const BROWSE = [
  // Free first: the plain HTML5 listing is mostly "pay what you want" pages.
  'https://itch.io/games/free/html5',
  'https://itch.io/games/html5',
  'https://itch.io/games/genre-action/html5',
  'https://itch.io/games/genre-platformer/html5',
  'https://itch.io/games/genre-puzzle/html5',
  'https://itch.io/games/genre-strategy/html5',
  'https://itch.io/games/genre-rpg/html5',
  'https://itch.io/games/genre-simulation/html5',
  'https://itch.io/games/genre-card/html5',
  'https://itch.io/games/tag-roguelike/html5',
  'https://itch.io/games/tag-tower-defense/html5',
  'https://itch.io/games/tag-idle/html5',
  'https://itch.io/games/tag-clicker/html5',
  'https://itch.io/games/tag-shooter/html5',
  'https://itch.io/games/tag-arcade/html5',
  'https://itch.io/games/tag-retro/html5',
  'https://itch.io/games/tag-pixel-art/html5',
  // The lists the queue is thinnest on: what is new and what is popular now.
  'https://itch.io/games/newest/html5',
  'https://itch.io/games/top-rated/html5',
  // 1.21.0: the two thin shelves get their own tags first, then more tag
  // pages, then the free-web genre shelves.
  'https://itch.io/games/tag-idle-game/html5',
  'https://itch.io/games/tag-idle-games/html5',
  'https://itch.io/games/tag-incremental/html5',
  'https://itch.io/games/tag-incremental-game/html5',
  'https://itch.io/games/tag-clicker-game/html5',
  'https://itch.io/games/tag-idle-clicker/html5',
  'https://itch.io/games/tag-board-game/html5',
  'https://itch.io/games/tag-boardgame/html5',
  'https://itch.io/games/tag-card-game/html5',
  'https://itch.io/games/tag-cards/html5',
  'https://itch.io/games/tag-deckbuilding/html5',
  'https://itch.io/games/tag-deck-building/html5',
  'https://itch.io/games/tag-roguelike-deckbuilder/html5',
  'https://itch.io/games/tag-solitaire/html5',
  'https://itch.io/games/tag-mahjong/html5',
  'https://itch.io/games/tag-chess/html5',
  'https://itch.io/games/tag-dice/html5',
  'https://itch.io/games/tag-tabletop/html5',
  'https://itch.io/games/tag-simulation/html5',
  'https://itch.io/games/tag-management/html5',
  'https://itch.io/games/tag-tycoon/html5',
  'https://itch.io/games/tag-city-builder/html5',
  'https://itch.io/games/tag-farming/html5',
  'https://itch.io/games/tag-colony-sim/html5',
  'https://itch.io/games/tag-automation/html5',
  'https://itch.io/games/tag-factory/html5',
  'https://itch.io/games/tag-resource-management/html5',
  'https://itch.io/games/tag-text-based/html5',
  'https://itch.io/games/tag-turn-based/html5',
  // 1.23.0: deeper shelves for the four thin genres and the newest/top lists.
  'https://itch.io/games/tag-poker/html5',
  'https://itch.io/games/tag-idle-rpg/html5',
  'https://itch.io/games/tag-idleclicker/html5',
  'https://itch.io/games/tag-deckbuilder/html5',
  'https://itch.io/games/tag-turn-based-strategy/html5',
  'https://itch.io/games/tag-card-games/html5',
  'https://itch.io/games/tag-board-games/html5',
  'https://itch.io/games/tag-deck-building-game/html5',
  'https://itch.io/games/tag-idle-games/html5',
  'https://itch.io/games/tag-incremental-games/html5',
  'https://itch.io/games/tag-clicker-games/html5',
  'https://itch.io/games/tag-management-game/html5',
  'https://itch.io/games/tag-tycoon-game/html5',
  'https://itch.io/games/tag-colony-builder/html5',
  'https://itch.io/games/tag-factory-game/html5',
  'https://itch.io/games/tag-auto-battler/html5',
  'https://itch.io/games/tag-turn-based-game/html5',
  'https://itch.io/games/tag-strategy-game/html5',
];

const PART_OF_SITE = /\b(awesome|list of|collection of|curated|showcase|asset pack|starter (kit|template)|game engine|level editor|map editor|tutorial|documentation)\b/i;
const COMMERCIAL = /\b(mario|luigi|pokemon|zelda|sonic|pac-?man|tetris|doom|minecraft|grand theft auto|gta|halo|metroid|kirby|dig ?dug|space invaders|asteroids|frogger|breakout|pong|snake|flappy bird|angry birds|among us|fall guys|roblox|skyrim|witcher|dark souls|street fighter|mortal kombat|crash bandicoot|spyro|rayman|mega ?man|final fantasy|dragon quest|fire emblem|animal crossing|stardew valley|undertale|hollow knight|celeste|portal|counter-?strike|fortnite|overwatch|league of legends|dota|world of warcraft|warcraft|starcraft|diablo|sims|tamagotchi|wordle|sudoku)\b/i;
const DEMO = /(\bdemo\b|\bplaytest\b|\bprototype\b|\bwip\b)/i;

const GENRE_WORDS = [
  [/platform|metroidvania|jump/i, 'Platformer'],
  [/puzzle|match|maze|logic|word|sudoku|card|board/i, 'Puzzle'],
  [/strategy|tower|defen[cs]e|rts|turn[- ]based|roguelike|deck/i, 'Strategy'],
  [/rpg|role.?play|adventure|dungeon/i, 'RPG'],
  [/sim|management|tycoon|farm|city|build|life/i, 'Simulation'],
  [/idle|clicker|incremental/i, 'Idle'],
  [/card|board|chess|poker|solitaire/i, 'Board & Cards'],
  [/action|shoot|arcade|beat|fight|runner|survival/i, 'Action'],
];

/**
 * The two thin shelves: Idle (about 47 games) and Board & Cards (84). When the
 * walk can choose, it walks these lists first and one page deeper.
 */
const PREFERRED = /(tag-idle|tag-clicker|tag-incremental|tag-idle-game|tag-deck|tag-cards|tag-card|tag-board|tag-boardgame|tag-tabletop|tag-solitaire|tag-mahjong|tag-chess|tag-dice|genre-card|tag-simulation|tag-management|tag-tycoon|tag-city-builder|tag-farming|tag-colony|tag-automation|tag-factory|tag-resource|tag-text-based|tag-turn-based|genre-simulation|genre-strategy|tag-strategy)/i;
// 1.21.0: the Idle and Board & Cards tags go before every other shelf.
const THIN = /(?:tag|genre)-(idle|idle-game|idle-games|idle-rpg|idleclicker|clicker|clicker-game|clicker-games|incremental|incremental-game|incremental-games|idle-clicker|card|cards|card-game|card-games|board|board-game|board-games|boardgame|deck|deckbuilder|deckbuilding|deck-building|deck-building-game|roguelike-deckbuilder|solitaire|mahjong|dice|chess|poker|tabletop|turn-based-strategy|turn-based-game|strategy-game|auto-battler)\b/i;
const ordered = [...BROWSE].sort(
  (a, b) => Number(THIN.test(b)) - Number(THIN.test(a)) || Number(PREFERRED.test(b)) - Number(PREFERRED.test(a)),
);
const pagesFor = (url) => (PREFERRED.test(url) || THIN.test(url) ? PAGES + 24 : PAGES);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
const unescape = (text) =>
  String(text)
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '-')
    .replace(/&ndash;/g, '-');
const strip = (html) => unescape(String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();

const PROGRESS_FILE = path.join(OUT, 'itch-progress.json');
const progress = fs.existsSync(PROGRESS_FILE)
  ? JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'))
  : { pages: {}, games: {}, blocked: 0, requests: 0 };
progress.pages ??= {};
progress.games ??= {};
const save = () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(PROGRESS_FILE, `${JSON.stringify(progress, null, 1)}\n`);
};

let lastCall = 0;
let blocked = null;
const stats = { requests: 0, listing: 0, games: 0, kept: 0, blocked: 0, unreadable: {} };
const unreadable = (why) => {
  stats.unreadable[why] = (stats.unreadable[why] ?? 0) + 1;
};

/** One polite request. A block ends the source for this run. */
async function fetchPage(url) {
  if (blocked) return null;
  const wait = Math.max(0, lastCall + GAP - Date.now());
  if (wait) await sleep(wait);
  lastCall = Date.now();
  stats.requests += 1;
  progress.requests += 1;
  let res;
  try {
    res = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'en', accept: 'text/html' },
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    unreadable(`network: ${String(error?.message ?? error).slice(0, 40)}`);
    return null;
  }
  if (res.status === 429 || res.status === 403) {
    blocked = `${res.status} from itch.io`;
    stats.blocked += 1;
    progress.blocked += 1;
    console.error(`block: ${res.status} from itch.io at ${url}; the source stops here`);
    return null;
  }
  if (res.status >= 300 && res.status < 400) {
    unreadable('login wall or redirect');
    return null;
  }
  if (!res.ok) {
    unreadable(`http ${res.status}`);
    return null;
  }
  const html = await res.text();
  if (html.length < 500) {
    unreadable('short page');
    return null;
  }
  return html;
}

/** One game per `.game_cell`, with the price the listing states. */
function cellsOf(html) {
  const cells = [];
  const parts = html.split('<div class="game_cell');
  for (const part of parts.slice(1)) {
    const page = part.match(/href="(https:\/\/([a-z0-9-]+)\.itch\.io\/([a-z0-9-]+))"/);
    if (!page) continue;
    const title = part.match(/class="title game_link"[^>]*>([\s\S]*?)<\/a>/)?.[1];
    const author = part.match(/class="game_author"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/)?.[1];
    const price = part.match(/class="price_tag[^"]*"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? '';
    cells.push({
      page: page[1],
      author: strip(author ?? '') || page[2],
      title: strip(title ?? ''),
      price: strip(price),
    });
  }
  return cells;
}

function genreOf(text) {
  for (const [pattern, genre] of GENRE_WORDS) if (pattern.test(text)) return genre;
  return 'Action';
}

/** Read one game page. Returns a candidate, or a reason it is not one. */
function readGame(html, cell) {
  const page = cell.page;
  const full = strip(html);
  // The frame tag lives in an escaped attribute, so the check reads the page
  // with its entities undone.
  const plain = unescape(html);
  if (/This game contains adult content|tag-nsfw|class="[^"]*\bnsfw\b/i.test(html)) return { why: 'adult page' };
  // The frame is either itch.io's upload host or an itch.zone build folder.
  const frame = plain.match(/src="(https:\/\/[^"]*itch\.(?:zone|io)\/(?:html|embed-upload)\/(\d+)[^"]*)"/);
  const upload = frame?.[2] ?? '';
  const playLine = /Play in browser|load_iframe_btn|data-iframe=/.test(plain);
  if (!upload || !playLine) return { why: 'no play field (download only)' };
  const title = strip(html.match(/<h1[^>]*class="game_title"[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? cell.title);
  if (!title) return { why: 'no title' };
  if (DEMO.test(title)) return { why: 'demo or prototype' };
  if (COMMERCIAL.test(`${title} ${full.slice(0, 6000)}`)) return { why: 'fan remake of a commercial game' };
  if (PART_OF_SITE.test(title)) return { why: 'not a game' };
  // A free HTML5 page also says "Download Now", so only a named price counts.
  // A page found on the free listing is free by that listing, whatever else
  // the page carries.
  const paid =
    !cell.freeListing &&
    (/class="buy_message"|class="[^"]*price_value/i.test(html) ||
      /\$\s?\d/.test(strip(html.match(/class="game_info[^"]*"[\s\S]{0,800}/)?.[0] ?? '')));
  if (paid) return { why: 'paid page' };
  const author =
    cell.author ||
    strip(html.match(/class="game_author"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '') ||
    page.match(/\/\/([a-z0-9-]+)\.itch\.io\//)?.[1] ||
    '';
  if (!author) return { why: 'no named author' };
  const stated = full.match(/(?:released|licen[cs]ed|distributed) under (?:the )?([A-Za-z0-9.\- ]{2,40}?)(?:\s+licen[cs]e|\.|,)/i)?.[1] ?? '';
  const licence = /CC0|public domain/i.test(stated)
    ? 'CC0-1.0'
    : /CC[- ]BY[- ]SA[- ]4/i.test(stated)
      ? 'CC-BY-SA-4.0'
      : /CC[- ]BY[- ]4/i.test(stated)
        ? 'CC-BY-4.0'
        : /MIT/i.test(stated)
          ? 'MIT'
          : /Apache/i.test(stated)
            ? 'Apache-2.0'
            : /GPL[- ]3/i.test(stated)
              ? 'GPL-3.0-only'
              : 'free';
  const description = strip(html.match(/<div[^>]*class="[^"]*formatted_description[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '').slice(0, 400);
  if (description.length < 20) return { why: 'no description' };
  // Links are absolute on some page layouts and root-relative on others.
  const genres = [...html.matchAll(/href="[^"]*\/games\/genre-([a-z0-9-]+)/g)].map((m) => m[1].replace(/-/g, ' '));
  const pageTags = [...new Set([...html.matchAll(/href="[^"]*\/games\/tag-([a-z0-9-]+)/g)].map((m) => m[1]))];
  // The shelf a game was found on is a real tag too, and it is kept first when
  // the page itself gives no tags (1.23.0).
  const tags = [...new Set([cell.shelf, ...pageTags].filter(Boolean))].slice(0, 12);
  const year =
    Number(html.match(/Release date[\s\S]{0,200}?(\d{4})/)?.[1]) ||
    Number(html.match(/itemprop="datePublished" content="(\d{4})/)?.[1]) ||
    Number(html.match(/class="date_format"[^>]*>([\s\S]*?)<\/span>/)?.[1]?.match(/\d{4}/)?.[0]) ||
    new Date().getFullYear();
  return {
    page,
    slug: page.split('.itch.io/')[1].toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    title,
    author,
    authorUrl: `https://${page.split('//')[1].split('.itch.io')[0]}.itch.io`,
    embedUrl: frame[1],
    genre: genreOf(`${genres.join(' ')} ${tags.join(' ')}`),
    genres,
    tags,
    description,
    licence,
    year: year > 1990 && year <= new Date().getFullYear() ? year : new Date().getFullYear(),
    playUrl: page,
  };
}

async function main() {
  if (process.argv.includes('--list')) {
    for (const url of BROWSE) console.log(url);
    return;
  }
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const known = new Set([...games.map((row) => norm(row.playUrl)), ...Object.keys(progress.games).map(norm)]);

  /** Read one game page. Every answer is recorded, so a stop costs one page. */
  const consider = async (cell) => {
    if (blocked || Date.now() > STOP_AT || stats.kept >= MAX) return;
    if (progress.games[cell.page] || known.has(norm(cell.page))) return;
    // A price in the listing is enough to skip the page and save a request.
    if (cell.price && !/^free$/i.test(cell.price)) {
      progress.games[cell.page] = { status: 'reject', why: 'paid listing', at: new Date().toISOString() };
      unreadable('paid listing');
      save();
      return;
    }
    const html = await fetchPage(cell.page);
    if (!html) {
      progress.games[cell.page] = { status: 'unreadable', at: new Date().toISOString() };
      unreadable('game page not read');
      save();
      return;
    }
    stats.games += 1;
    const found = readGame(html, cell);
    if (found.why) {
      progress.games[cell.page] = { status: 'reject', why: found.why, at: new Date().toISOString() };
      unreadable(found.why);
      save();
      return;
    }
    if (known.has(norm(found.playUrl))) return;
    progress.games[cell.page] = {
      status: 'keep',
      slug: found.slug,
      licence: found.licence,
      at: new Date().toISOString(),
      record: found,
    };
    known.add(norm(found.playUrl));
    stats.kept += 1;
    save();
    console.log(`kept ${stats.kept}: ${found.title} by ${found.author} (${found.licence})`);
  };

  // itch.io game pages carry no "more like this" list in their HTML, so the
  // walk takes the tags of the games we already hold on the two thin shelves
  // and walks those tag shelves first: the same idea, one step removed.
  const thinTags = new Map();
  for (const row of Object.values(progress.games)) {
    if (row.status !== 'keep' || !row.record) continue;
    const text = `${row.record.genres?.join(' ') ?? ''} ${row.record.tags?.join(' ') ?? ''}`;
    if (!/idle|incremental|clicker|card|board|deck|dice|solitaire|mahjong|chess/i.test(text)) continue;
    for (const tag of row.record.tags ?? []) {
      if (!/^[a-z0-9-]{3,24}$/.test(tag)) continue;
      thinTags.set(tag, (thinTags.get(tag) ?? 0) + 1);
    }
  }
  const have = new Set(ordered.map((url) => (url.match(/tag-([a-z0-9-]+)/) ?? [])[1]).filter(Boolean));
  const fromKept = [...thinTags.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag)
    .filter((tag) => !have.has(tag))
    .slice(0, 12)
    .map((tag) => `https://itch.io/games/tag-${tag}/html5`);
  if (fromKept.length) console.log(`from the tags of games we hold: ${fromKept.map((u) => u.match(/tag-([a-z0-9-]+)/)[1]).join(', ')}`);
  // --only=REGEX walks only the lists that match it (for example the idle and
  // clicker tags), so a short run spends its time on one shelf.
  const onlyArg = (process.argv.find((a) => a.startsWith('--only=')) ?? '').split('=')[1] ?? '';
  const onlyRe = onlyArg ? new RegExp(onlyArg, 'i') : null;
  const walk = [...fromKept, ...ordered].filter((url) => !onlyRe || onlyRe.test(url));

  // 1.23.0: the walk is depth-interleaved inside priority groups, so the
  // board/card, idle, then simulation/strategy tag lists are all walked a page
  // at a time before the rest of the site, and no one list is left deep-only.
  const PRIORITY = [
    // Idle first: the shelf still needs the most new games in 1.23.0.
    /(?:^|\/)(?:tag-(?:idle|idle-game|idle-games|idle-rpg|idleclicker|idle-clicker|clicker|clicker-game|clicker-games|incremental|incremental-game|incremental-games))\/html5$/i,
    /(?:^|\/)(?:tag-(?:board-game|boardgame|board-games|card-game|card-games|cards?|deck-building|deck-building-game|deckbuilding|deckbuilder|roguelike-deckbuilder|solitaire|mahjong|chess|poker|dice|tabletop|turn-based-strategy|auto-battler)|genre-card)\/html5$/i,
    /(?:^|\/)(?:tag-(?:simulation|management|management-game|tycoon|tycoon-game|city-builder|colony-sim|colony-builder|farming|automation|factory|factory-game|resource-management|turn-based|turn-based-game|strategy-game)|genre-(?:simulation|strategy))\/html5$/i,
  ];
  const rankOf = (url) => {
    const i = PRIORITY.findIndex((re) => re.test(url));
    return i === -1 ? PRIORITY.length : i;
  };
  const doneCount = (base) => {
    let d = 0;
    for (let p = 1; p <= pagesFor(base); p += 1) {
      const u = p === 1 ? base : `${base}?page=${p}`;
      if (progress.pages[u]?.done) d += 1;
    }
    return d;
  };
  const queue = [];
  for (let rank = 0; rank <= PRIORITY.length; rank += 1) {
    const group = walk.filter((url) => rankOf(url) === rank).sort((a, b) => doneCount(a) - doneCount(b));
    if (!group.length) continue;
    const maxPage = Math.max(...group.map(pagesFor));
    for (let page = 1; page <= maxPage; page += 1) {
      for (const base of group) {
        if (page <= pagesFor(base)) queue.push(page === 1 ? base : `${base}?page=${page}`);
      }
    }
  }

  // A listing page is walked game by game before the next one is opened, so a
  // short run spends its time on games and not on a long queue of indexes.
  for (const url of queue) {
    if (blocked || Date.now() > STOP_AT) break;
    if (progress.pages[url]?.done) continue;
    const html = !progress.pages[url] ? await fetchPage(url) : null;
    const cells = html ? cellsOf(html) : (progress.pages[url]?.cells ?? 0);
    if (html) {
      stats.listing += 1;
      progress.pages[url] = { cells: cells.length, at: new Date().toISOString() };
      save();
      console.log(`${url}: ${cells.length} games`);
      if (!cells.length) {
        unreadable('listing page with no games');
        continue;
      }
      // The cell list is stored, so a resumed run has the games to walk.
      progress.pages[url].list = cells;
      save();
    }
    // A blocked or unread first page has no stored list yet: skip it.
    if (!progress.pages[url]) continue;
    const list = progress.pages[url].list ?? [];
    const freeListing = /\/free\//.test(url);
    let left = 0;
    for (const cell of list) {
      if (blocked || Date.now() > STOP_AT || stats.kept >= MAX) {
        left += 1;
        continue;
      }
      const shelf = (url.match(/\/(?:tag|genre)-([a-z0-9-]+)\/html5/) ?? [])[1] ?? '';
      await consider({ ...cell, freeListing, shelf });
    }
    // A page is done only when every game on it was looked at. A stop in
    // the middle leaves the rest of the list for the next run.
    if (left) continue;
    progress.pages[url].done = true;
    save();
  }

  // Every kept game carries its record in the progress file, so a stopped run
  // loses nothing and the next one starts where this one ended.
  const candidates = Object.values(progress.games)
    .filter((row) => row.status === 'keep' && row.record)
    .map((row) => row.record)
    .sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync(path.join(OUT, 'candidates-itch.json'), `${JSON.stringify(candidates, null, 1)}\n`);
  save();
  const summary = {
    at: new Date().toISOString(),
    requests: stats.requests,
    listingPages: stats.listing,
    gamePages: stats.games,
    kept: stats.kept,
    blocked: stats.blocked,
    blockReason: blocked,
    unreadable: stats.unreadable,
    minutes: MINUTES,
  };
  fs.writeFileSync(path.join(OUT, 'itch-stats.json'), `${JSON.stringify(summary, null, 1)}\n`);
  console.log(`requests ${stats.requests}, listing pages ${stats.listing}, game pages ${stats.games}, kept ${stats.kept}`);
  console.log(`wrote ${path.join(OUT, 'candidates-itch.json')} with ${candidates.length}`);
  for (const [why, count] of Object.entries(stats.unreadable).sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${why}`);
  if (blocked) console.log(`stopped: ${blocked}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
