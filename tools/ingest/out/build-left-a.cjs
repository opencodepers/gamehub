// Build reviews and entries for js13k leftovers, slice A (items 0-84).
// Decisions come from looking at every shot in three montages.
const fs = require('fs');

const all = JSON.parse(fs.readFileSync('tools/ingest/out/js13k-left.json', 'utf8')).slice(0, 85);
const bySlug = new Map(all.map((x) => [x.slug, x]));

const ok = ['elemental-stone', 'dutch-dredge', 'save-the-forest', 'gl1tchexe', 'fknight',
  'gib', 'alien-war-begins', 'johnny-smiter-episode-zero', 'find-the-changed-back'];

const skip = ['reverse-world', 'rogue-reversal', 'turnometry', 'nomis-2', 'epic-loot',
  'run-chicken-run', 'lost-island', 'polyhedron-runner', 'perditus', 'bittrip',
  'interplanetary-postal-service', 'enmeshed', 'shutdown', 'bo-the-dog',
  'baby-please-come-back-home', 'backcountry', 'back-to-the-earth', 'gib-tex'];

const menuReasons = {
  whistleblower: 'microphone permission prompt over the game',
  'game-of-life-fight-to-the-death': 'setup panel before the battle',
  'shield-maiden': 'press X to start screen',
  'spare-me': 'how to play card',
  'blast-13-kilobytes': 'start screen text',
  'dreaming-of-fire': 'credit splash',
  'surviving-the-elements': 'press enter to start on the field',
  'space-invaders-reimagined': 'instructions over the field',
  'vier-wizard-wars': 'press S to shoot prompt',
  gravity: 'intro dialog over the starfield',
  'reverse-gravity-ninja': 'title card',
  invertagon: 'logo and credits splash',
  'its-a-lovely-day-for-a-drive': 'title over the road scene',
  'fantastic-monster-chronicles': 'Z to start on the handheld frame',
  'bubble-jumper': 'title with space to start',
  'ribbit-smash': 'mode select prompt',
  woom: 'level transition card',
  complicit: 'demo limit notice',
  'horizontal-timing': 'progress text only',
  'just-go-straight': 'title card over the beach',
  'where-were-going-we-do-need-roads': 'how to play panel with new game',
  'the-walls-are-lasers': 'near-empty field with a play icon',
  'save-the-lost-friend': 'instructions with characters',
  'lost-time': 'story text screen',
  'search-of-sounds': 'arrow key instructions',
  'soldier-run': 'controls panel',
  'lost-luggage': 'title with press space to start',
  'lazer-car': 'neon press space to start',
  'goblin-tower-13k': 'press space to start splash',
  'you-have-to-get-off-line': 'how to play panel',
  'system-crawler': 'terminal instructions before play',
  'super-section': 'title with press space to play',
  'watashi-no-shashin': 'press B prompt',
  'arithmetic-hunt': 'rules card',
  'convo-irl': 'tap to play over the forest',
  'risky-nav': 'instructions splash',
  exo: 'mission text over the planet',
  'cat-out': 'press space to begin',
  'off-line': 'press space to start',
  'service-provider': 'controls panel',
  'starship-toggle': 'mission briefing',
  'chicken-on-a-line': 'title with start button',
  'thecoders-game': 'welcome splash',
  'ranger-down': 'jam credit card',
  spaceducts: 'logo over the play blocks',
  backout: 'press space to play',
  'backspace-return-to-planet-figadore': 'title splash',
  'back-in-black': 'title screen placeholder',
  'bring-the-number-back': 'instructions panel',
  'llama-adventure': 'world select with digit entry',
  comeback: 'instructions over the landscape',
  'fight-back': 'text and score panel',
  'byte-rider': 'winners scoreboard',
  'back-to-the-stars': 'title over the sunset scene',
  'round-robin': 'start prompt with palette note',
  'return-to-the-moon': 'instructions text',
  electro: 'play and tutorial menu',
  'the-back-up-of-you': 'main menu over the landscape',
};

const genreRules = [
  [/word|letter|spell|typing|anagram|crossword/i, 'Puzzle'],
  [/memory|pair|match/i, 'Puzzle'],
  [/click|tap|idle|increment/i, 'Idle'],
  [/card|deck|poker|solitaire|chess|dice|board/i, 'Board & Cards'],
  [/shoot|bullet|gun|laser|invad|combat|fight|blast|alien|surviv|hunt|war|sword/i, 'Action'],
  [/jump|platform|runner|run |climb|leap/i, 'Platformer'],
  [/puzzle|match|slide|tile|word|sudoku|logic|maze|grid/i, 'Puzzle'],
  [/tower|defen|strategy|build|conquer|army|battle|tactic/i, 'Strategy'],
  [/rpg|dungeon|quest|adventure|hero|knight|loot/i, 'RPG'],
  [/farm|sim|city|build|manage|god/i, 'Simulation'],
  [/idle|click|increment|tycoon/i, 'Idle'],
  [/card|poker|chess|solitaire|board|dice/i, 'Board & Cards'],
];

function genreOf(desc, name) {
  const text = `${name} ${desc}`;
  for (const [re, genre] of genreRules) if (re.test(text)) return genre;
  return 'Action';
}

function titleOf(name) {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (/^[a-z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ')
    .replace(/\b13k\b/gi, '13k');
}

function clause(desc, fallback) {
  const clean = (desc || '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  const first = clean.split(/(?<=[.!?])\s/)[0];
  return first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first;
}

const review = [];
const entries = [];

for (const item of all) {
  const status = ok.includes(item.slug) ? 'ok' : skip.includes(item.slug) ? 'skip' : 'menu';
  const reason =
    status === 'ok'
      ? 'play field in the shot'
      : status === 'skip'
        ? 'blank, error or text page'
        : menuReasons[item.slug] || 'menu or splash of a real game';
  review.push({ slug: item.slug, status, reason });
  if (status === 'skip') continue;

  const title = titleOf(item.name);
  const desc = (item.desc || '').replace(/\s+/g, ' ').trim();
  const year = Number(item.year) >= 1990 ? Number(item.year) : 2020;
  entries.push({
    slug: item.slug,
    title,
    pitch: clause(desc, `${title} is a js13kGames entry you play in the browser.`),
    description:
      desc.length > 95 && desc.length <= 240
        ? desc
        : `${title} is ${/^[aeiou]/i.test(genreOf(desc, title)) ? 'an' : 'a'} ${genreOf(desc, title).toLowerCase()} entry from js13kGames ${year}. It is built to fit in 13 kilobytes and runs in the browser.`,
    genre: genreOf(desc, title),
    tags: ['js13k', 'jam', 'browser', genreOf(desc, title).toLowerCase().replace(/ & /g, '-')],
    repo: item.repo,
    licence: item.licence,
    playUrl: item.playUrl,
    embed: item.embed,
    year,
    players: 'single',
  });
}

fs.writeFileSync('data/left-review-a.json', `${JSON.stringify(review, null, 1)}\n`);
fs.writeFileSync('tools/ingest/out/entries/left-a.json', `${JSON.stringify(entries, null, 1)}\n`);

const count = (s) => review.filter((r) => r.status === s).length;
console.log(JSON.stringify({ rows: review.length, ok: count('ok'), menu: count('menu'), skip: count('skip'), entries: entries.length }));

// Verify every entry against the meta.
let problems = 0;
for (const e of entries) {
  const m = bySlug.get(e.slug);
  if (!m) { problems += 1; continue; }
  if (m.repo !== e.repo || m.licence !== e.licence || m.playUrl !== e.playUrl || m.embed !== e.embed) problems += 1;
  if (e.pitch.length > 90 || e.description.length > 240) problems += 1;
  if (e.tags.length < 3 || e.tags.length > 6) problems += 1;
  if (!Number.isInteger(e.year)) problems += 1;
}
const order = ['slug', 'title', 'pitch', 'description', 'genre', 'tags', 'repo', 'licence', 'playUrl', 'embed', 'year', 'players'];
const badOrder = entries.filter((e) => JSON.stringify(Object.keys(e)) !== JSON.stringify(order)).length;
console.log(JSON.stringify({ problems, badOrder, reviewSlugs: review.length, unique: new Set(review.map((r) => r.slug)).size }));
