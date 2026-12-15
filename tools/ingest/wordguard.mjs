// The word guard. A row that reads like a non-game is refused before it joins
// the pool, so the gate, the add step and the sweep over old rows all read the
// same words and write the same reason.
//
// Refused: an engine demo, editor, template, tutorial, portfolio, a blank
// canvas, a tool, a bot, a shop front, and a port or copy of a commercial game.
// `wordWhy` returns an empty string when the words are clean.

/** Words that say the row is a tool, a demo, a list or a page about a game. */
export const NON_GAME_WORDS =
  /\b(publishing|word processor|spreadsheet|pdf|invoice|markdown|code editor|text editor|map editor|level editor|sprite editor|pixel editor|scene editor|animation tool|compiler|debugger|linter|chat ?bot|twitch|kick drops|scraper|crawler|monitor|dashboard|portfolio|resume|cv builder|calculator|todo|bookmark|rss|downloader|converter|vpn|proxy|font|icon set|wallpaper|template|boilerplate|starter kit|starter template|starter project|asset pack|tutorial|course|documentation|wiki|blog|forum|e-?commerce|shop front|shopify|woocommerce|gumroad|storefront|online store|merch|landing page|website builder|api client|automation|bot|docker|kubernetes|container|cli|build tools|perception|dataset|benchmark|hosting|deploy|engine demo|tech demo|demo engine|engine test|renderer|canvas demo|blank canvas|showcase|playground|experiments?|engine for|engine to (make|build|create)|for making (games?|game)|to (make|build|create) (your|a|an) (own )?(games?|game)|learn (to|how to) (make|build|code)|universal (game )?launcher|collection of|shader demo|student project|class project|university (exam|project|course)|coding (challenge|kata)|solution (for|to)|not a game)\b|\b(library|framework|sdk|toolkit|plugin|wrapper|engine)\s+(for|to)\b|\b(?:is|as)\s+(?:a|an)\s+(?:[\w.-]+\s+){0,2}(?:library|framework|sdk|toolkit|plugin)\b/i;

/** Words that say the row is a game, or part of one. */
export const GAME_WORDS =
  /\b(game|games|gameplay|play|player|level|score|arcade|puzzle|shoot|shooter|platformer|quest|dungeon|battle|fight|race|racing|strategy|simulat\w*|idle|incremental|clicker|card|board|tower defen[cs]e|rpg|roguelike|adventure|jump|maze|match|farm|tycoon|builder|sandbox|multiplayer|enemy|boss|coins?|points|world|defend|explore|survive|collect|solve|build|dice|deck|chess|checkers|solitaire|mahjong|pong|snake|breakout|invaders|platform|runner|pinball|golf|soccer|kart|rogue|wave|tower|hero|knight|ninja|zombie|slime|dragon|wizard|island|racer|craft|mine|mining|city|farm|space)\b/i;

/** A phrase that says the work belongs to somebody else. */
export const COMMERCIAL_PORT =
  /\b(port|remake|clone|copy|conversion|recreation|re-?creation|reimplementation|tribute)\s+of\b|\b(web|html5|javascript|js|browser|godot|unity|pixel)\s+(port|remake|clone)\b|\b(clone|remake)\s+in\s+(js|html5|javascript|canvas|browser|react|godot|unity|cs?s?)\b/i;

/** A plain-English title or description that names a commercial game plus a port word. */
export const COMMERCIAL_NAMES =
  /\b(mario|zelda|pokemon|tetris|pac-?man|sonic|minecraft|doom|wolfenstein|quake|duke nukem|oreg[eo]n trail|prince of persia|simcity|caesar|colonization|civilization|lemmings|commander keen|jazz jackrabbit|monkey island|day of the tentacle|maniac mansion|elite|populous|dune|warcraft|starcraft|diablo|sims|speedball|sensible soccer|canon fodder|turrican|bubble bobble|galaga|galaxian|centipede|missile command|tempest|defender|joust|dig dug|qbert|frogger|pitfall|karateka|boulder dash|choplifter|lode runner|bomberman|contra|castlevania|metroid|kid icarus|excitebike|punch.?out|duck hunt|super mario|mega ?man|street fighter|mortal kombat|tekken|final fantasy|dragon quest|fire emblem|chrono trigger|secret of mana|earthbound|star fox|f.?zero|donkey kong|banjo|crash bandicoot|spyro|rayman|tomb raider|resident evil|silent hill|metal gear|halo|call of duty|battlefield|counter-?strike|half-?life|portal|team fortress|gta|grand theft auto|red dead|skyrim|witcher|dark souls|elden ring|bloodborne|minecraft|terraria|stardew valley|hollow knight|celeste|undertale|balatro|slay the spire|vampire survivors|candy crush|angry birds|flappy bird|among us|fall guys|roblox|fortnite|overwatch|league of legends|dota|world of warcraft|hearthstone|clash of clans|clash royale|plants vs|bejeweled|zuma|peggle|wordle|sudoku)\b/i;

/**
 * Why a row's own words say it is not a game, or an empty string.
 * `requireGame` also refuses a row that never says game, play, level or any
 * other game word. Jam entries skip that test: a jam entry is a game by
 * definition, and its one-line description is often just the jam's name.
 */
export function wordWhy({ title = '', description = '', topics = [] }, { requireGame = false } = {}) {
  const text = `${title ?? ''} ${description ?? ''} ${(topics ?? []).join(' ')}`;
  if (COMMERCIAL_PORT.test(text)) return 'word guard: port or copy of a commercial game';
  if (COMMERCIAL_NAMES.test(text) && /\b(port|remake|clone|copy|recreation|re-?creation|reimplementation|tribute|fan|html5|web|javascript|js|browser|wasm|webassembly|dosbox|emulat\w*)\b/i.test(text) && !/\b(inspired by|like|style of)\b/i.test(text)) {
    return 'word guard: port or copy of a commercial game';
  }
  const hit = NON_GAME_WORDS.exec(text);
  if (hit) return `word guard: reads like a non-game (${hit[0].toLowerCase()})`;
  if (requireGame && !GAME_WORDS.test(text)) return 'word guard: no game in the words';
  return '';
}

/** The short bucket of a refusal reason, for the report. */
export function wordBucket(why) {
  if (/^word guard: port or copy/.test(why)) return 'port of a commercial game';
  if (/^word guard: no game/.test(why)) return 'no game in the words';
  if (/^word guard: reads like a non-game/.test(why)) return 'reads like a non-game';
  return '';
}
