import rawGames from '../../data/games.json';
import type { Game } from '../types';

export const games: Game[] = rawGames as Game[];

export const gameBySlug = new Map(games.map((game) => [game.slug, game]));

export const FEATURED_SLUG = 'mindustry';
const SIDEKICK_SLUGS = ['openttd', 'dcss', 'xonotic'];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function shotUrl(game: Game): string {
  return `${import.meta.env.BASE_URL}${game.thumbnail}`;
}

export function featuredGame(): Game {
  return gameBySlug.get(FEATURED_SLUG) ?? games[0];
}

export function sidekickGames(): Game[] {
  return SIDEKICK_SLUGS.map((slug) => gameBySlug.get(slug)).filter((game): game is Game => Boolean(game));
}

/** Newest first-release year first; used inside a genre view. */
export function newestGames(list: Game[] = games): Game[] {
  return [...list].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}

export function gamesByGenre(genre: string): Game[] {
  return newestGames(games.filter((game) => game.genre === genre));
}

/**
 * Games added to the catalogue in the last seven days, measured from the most
 * recent date in the data so the list stays honest without a build clock.
 */
export function newThisWeek(): Game[] {
  const latest = games.reduce((max, game) => (game.added > max ? game.added : max), '');
  const cutoff = new Date(Date.parse(latest) - WEEK_MS).toISOString().slice(0, 10);
  return games
    .filter((game) => game.added >= cutoff)
    .sort((a, b) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title));
}

export function neighbours(slug: string): { prev?: Game; next?: Game } {
  const index = games.findIndex((game) => game.slug === slug);
  if (index < 0) return {};
  return {
    prev: index > 0 ? games[index - 1] : games[games.length - 1],
    next: index < games.length - 1 ? games[index + 1] : games[0],
  };
}

export function randomGame(exclude?: string): Game {
  const pool = exclude ? games.filter((game) => game.slug !== exclude) : games;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function gamesBySlugs(slugs: string[]): Game[] {
  return slugs.map((slug) => gameBySlug.get(slug)).filter((game): game is Game => Boolean(game));
}
