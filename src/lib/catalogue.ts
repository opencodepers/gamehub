import rawGames from '../../data/games.json';
import type { Game } from '../types';

export const games: Game[] = rawGames as Game[];

export const gameBySlug = new Map(games.map((game) => [game.slug, game]));

export const FEATURED_SLUG = 'mindustry';
const SIDEKICK_SLUGS = ['openttd', 'shatteredpd', 'xonotic'];

export function shotUrl(game: Game): string {
  return `${import.meta.env.BASE_URL}${game.thumbnail}`;
}

export function featuredGame(): Game {
  return gameBySlug.get(FEATURED_SLUG) ?? games[0];
}

export function sidekickGames(): Game[] {
  return SIDEKICK_SLUGS.map((slug) => gameBySlug.get(slug)).filter((game): game is Game => Boolean(game));
}

/** Newest releases first; used by the "New this week" tab. */
export function newestGames(): Game[] {
  return [...games].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}

export function newThisWeek(limit = 24): Game[] {
  return newestGames().slice(0, limit);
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
