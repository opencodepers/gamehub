import type { Game } from '../types';

export interface FilterState {
  genres: string[];
  worksInTab: boolean;
}

export const emptyFilters: FilterState = { genres: [], worksInTab: false };

export function matchesFilters(game: Game, filters: FilterState): boolean {
  if (filters.genres.length > 0 && !filters.genres.includes(game.genre)) return false;
  if (filters.worksInTab && !game.embed) return false;
  return true;
}

export function filterGames(games: Game[], filters: FilterState): Game[] {
  return games.filter((game) => matchesFilters(game, filters));
}

export function toggleGenre(genres: string[], genre: string): string[] {
  return genres.includes(genre) ? genres.filter((item) => item !== genre) : [...genres, genre];
}

export interface GenreCount {
  name: string;
  count: number;
}

/** Genres ordered by how many games they hold. */
export function listGenres(games: Game[]): GenreCount[] {
  const counts = new Map<string, number>();
  for (const game of games) counts.set(game.genre, (counts.get(game.genre) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
