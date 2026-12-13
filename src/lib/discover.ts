import { catalogueVersion, games, newThisWeek } from './catalogue';

import { screenStatus } from './screens';
import type { Game } from '../types';

/**
 * The front door is built only from fields the catalogue already stores:
 * `tags`, `players`, `genre`, `added`, `year` and the screenshot review in
 * `data/screens.json`. No row is a hand-written list of games, and nothing
 * here invents a fact about a game.
 */

const hasAnyTag = (game: Game, names: string[]): boolean =>
  game.tags.some((tag) => names.includes(tag.toLowerCase()));

const SHORT_TAGS = ['short', 'quick', 'small', 'mini', 'one button', 'one-button', 'mini-games'];
const MULTI_TAGS = ['two player', 'two-player', 'two-players', 'local-multiplayer', 'multiplayer', 'co-op', '1v1', 'pvp'];
const COOP_TAGS = ['co-op', 'local-multiplayer', 'two player', 'two-player'];
const PIXEL_TAGS = ['pixel', 'pixel-art', '8-bit', 'monochrome', 'retro'];
const HARD_TAGS = ['hard', 'bullet hell', 'bullet-hell', 'permadeath', 'precision', 'roguelike'];

/** A stable number for a slug, so "hidden gems" is the same set on every visit. */
function seed(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i += 1) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export interface Chip {
  id: string;
  label: string;
  matches: (game: Game) => boolean;
}

export const CHIPS: Chip[] = [
  { id: 'embed', label: 'Play in this tab', matches: (game) => game.embed },
  { id: 'new', label: 'New this week', matches: (game) => newSlugs().has(game.slug) },
  { id: 'local', label: 'Local 2-player', matches: (game) => game.players !== 'single' || hasAnyTag(game, MULTI_TAGS) },
  { id: 'hard', label: 'Hard', matches: (game) => hasAnyTag(game, HARD_TAGS) },
  { id: 'pixel', label: 'Pixel art', matches: (game) => hasAnyTag(game, PIXEL_TAGS) },
];

let newSlugCache: Set<string> | null = null;
let newSlugVersion = -1;
function newSlugs(): Set<string> {
  const version = catalogueVersion();
  if (!newSlugCache || newSlugVersion !== version) {
    newSlugCache = new Set(newThisWeek().map((game) => game.slug));
    newSlugVersion = version;
  }
  return newSlugCache;
}

export function gamesForChip(id: string | null): Game[] | null {
  if (!id) return null;
  const chip = CHIPS.find((item) => item.id === id);
  if (!chip) return null;
  return games.filter(chip.matches);
}

export interface GameRow {
  id: string;
  title: string;
  why: string;
  games: Game[];
}

const LIMIT = 18;

/** Newest first, then a stable title order. */
function byAdded(list: Game[]): Game[] {
  return [...list].sort((a, b) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title));
}

export function curatedRows(): GameRow[] {
  const shortAndSharp = games.filter((game) => hasAnyTag(game, SHORT_TAGS) && !hasAnyTag(game, ['long']));
  const twoPlayers = games.filter(
    (game) => game.players !== 'single' || hasAnyTag(game, ['two player', 'two-player', 'local-multiplayer']),
  );
  const coOp = games.filter(
    (game) => hasAnyTag(game, COOP_TAGS) || (game.players === 'both' && hasAnyTag(game, MULTI_TAGS)),
  );

  // Hidden gems: a real screenshot, no row above, and a stable pseudo-random
  // order, so the row looks different from the sorted catalogue.
  const used = new Set([
    ...newThisWeek().map((game) => game.slug),
    ...shortAndSharp.map((game) => game.slug),
    ...twoPlayers.map((game) => game.slug),
    ...coOp.map((game) => game.slug),
  ]);
  const hidden = games
    .filter((game) => !used.has(game.slug) && screenStatus(game.slug) !== 'menu')
    .sort((a, b) => seed(a.slug) - seed(b.slug));

  return [
    {
      id: 'new',
      title: 'New this week',
      why: 'Everything that joined the catalogue in the last seven days.',
      games: newThisWeek().slice(0, LIMIT),
    },
    {
      id: 'short',
      title: 'Small and sharp',
      why: 'Tagged short, quick or small, so a session fits in a coffee break.',
      games: byAdded(shortAndSharp).slice(0, LIMIT),
    },
    {
      id: 'two',
      title: 'Two players, one keyboard',
      why: 'Couch games: shared keyboard, local versus or co-op.',
      games: byAdded(twoPlayers).slice(0, LIMIT),
    },
    {
      id: 'coop',
      title: 'Local co-op',
      why: 'Tagged co-op or built for two people on one machine.',
      games: byAdded(coOp).slice(0, LIMIT),
    },
    {
      id: 'hidden',
      title: 'Hidden gems',
      why: 'A real play-field screenshot, and a quiet corner of the catalogue.',
      games: hidden.slice(0, LIMIT),
    },
  ].filter((row) => row.games.length > 0);
}

/** How long a session usually runs. Derived from tags and genre, never guessed per game. */
export function sessionLength(game: Game): string {
  if (hasAnyTag(game, ['long', 'endless', 'incremental', 'idle', 'persistent', 'daily'])) return 'Open-ended';
  if (game.genre === 'Idle' || game.genre === 'Simulation') return 'Open-ended';
  if (hasAnyTag(game, SHORT_TAGS)) return 'A few minutes';
  if (game.genre === 'Strategy' || game.genre === 'RPG') return 'Long sessions';
  return 'One sitting';
}

/** What the player uses to play. From tags and player count. */
export function controlsFor(game: Game): string {
  if (hasAnyTag(game, ['one button', 'one-button', 'tapping', 'touch'])) return 'One button or a tap';
  if (game.players !== 'single' || hasAnyTag(game, ['two player', 'two-player', 'local-multiplayer'])) {
    return 'Two players on one keyboard';
  }
  if (hasAnyTag(game, ['mouse', 'pointer', 'click-to-play', 'drag', 'dragging'])) return 'Mouse and keyboard';
  if (hasAnyTag(game, ['controller', 'gamepad'])) return 'Keyboard, or a controller';
  if (hasAnyTag(game, ['arrow-keys', 'arrows', 'keyboard'])) return 'Arrow keys or WASD, plus Space';
  return 'Keyboard and mouse';
}

/**
 * Four games that share tags with this one, most shared tags first. Genre is
 * not used here, so the strip can hold a different kind of game that is still
 * built around the same idea.
 */
export function similarByTags(game: Game, count = 4): Game[] {
  const tagSet = new Set(game.tags.map((tag) => tag.toLowerCase()));
  return games
    .filter((other) => other.slug !== game.slug)
    .map((other) => {
      let shared = 0;
      for (const tag of other.tags) if (tagSet.has(tag.toLowerCase())) shared += 1;
      return { other, shared };
    })
    .filter((item) => item.shared > 0)
    .sort((a, b) => b.shared - a.shared || a.other.title.localeCompare(b.other.title))
    .slice(0, count)
    .map((item) => item.other);
}

/** Four games that share a genre or a tag, best match first, this game left out. */
export function moreLike(game: Game, count = 4): Game[] {
  const tagSet = new Set(game.tags.map((tag) => tag.toLowerCase()));
  return games
    .filter((other) => other.slug !== game.slug)
    .map((other) => {
      let score = 0;
      if (other.genre === game.genre) score += 3;
      for (const tag of other.tags) {
        const key = tag.toLowerCase();
        if (tagSet.has(key)) score += key === 'jam' || key === 'browser' || key === 'open source' ? 0.2 : 1;
      }
      if (other.players === game.players && game.players !== 'single') score += 0.5;
      if (other.year === game.year) score += 0.2;
      return { other, score };
    })
    .filter((item) => item.score >= 1)
    .sort((a, b) => b.score - a.score || a.other.title.localeCompare(b.other.title))
    .slice(0, count)
    .map((item) => item.other);
}

