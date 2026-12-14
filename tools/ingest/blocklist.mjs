// Refuse a copy of a commercial game, and refuse a shop front, before the
// browser is started. The rules are here so the gate, the capture and the
// audit scripts all read the same list.

/** Titles that belong to somebody else. */
export const COMMERCIAL_TITLE =
  /\b(mario|luigi|zelda|pokemon|metroid|castlevania|contra|mega ?man|earthbound|chrono trigger|secret of mana|banjo|donkey kong|star fox|f-zero|prince of persia|tetris|pac-?man|sonic|minecraft|roblox|amnesia|balatro|cuphead|fnaf|five nights|freddy|undertale|deltarune|hollow knight|celeste|portal|doom|wolfenstein|halo|kirby|dig ?dug|space invaders|asteroids|frogger|breakout|pong|flappy bird|angry birds|among us|fall guys|skyrim|witcher|dark souls|street fighter|mortal kombat|crash bandicoot|spyro|rayman|mega ?man|final fantasy|dragon quest|fire emblem|animal crossing|stardew valley|vampire survivors|slay the spire|gta|grand theft auto|counter-?strike|fortnite|overwatch|league of legends|dota|world of warcraft|starcraft|diablo|sims|tamagotchi|wordle|sudoku|yu-?gi-?oh|jojo|ultrakill|frasier|john wick|team fortress|half-?life|resident evil|silent hill|metal gear|smash bros|bendy|poppy playtime|baldi|granny|slender|scp)\b/i;

/** Words that say the page is not the original game. */
export const FAN_QUALIFIER =
  /\b(fan ?(game|made|remake|project)|remake|remaster|demake|clone|vs\.?|edition|game ?boy|gb|gba|nes|snes|scratch|web ?port|port|tribute|parody)\b/i;

/** A page that links one of these is a shop front, not a free game. */
export const STORE_WIDGET =
  /(store\.steampowered\.com|steampowered\.com\/widget|epicgames\.com|store\.epicgames|gog\.com\/game|humblebundle\.com|gumroad\.com|\.itch\.io\/purchase)/i;

/**
 * Why a page is a copy or a shop front, in words, or an empty string.
 * `html` is optional: without it only the title and the description are used.
 */
export function blockWhy({ title = '', description = '' }, html = '') {
  if (COMMERCIAL_TITLE.test(String(title))) return 'fan game of a commercial title';
  if (FAN_QUALIFIER.test(String(title)) && COMMERCIAL_TITLE.test(String(description))) {
    return 'fan game of a commercial title';
  }
  if (html && STORE_WIDGET.test(String(html))) return 'page links a store listing';
  return '';
}
