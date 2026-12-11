import type { Game } from '../types';
import type { PlayCounts } from './storage';

export type SortKey = 'newest' | 'az' | 'played';

export interface FilterState {
  genres: string[];
  worksInTab: boolean;
  sort: SortKey;
}

export const emptyFilters: FilterState = { genres: [], worksInTab: false, sort: 'newest' };

export const SORT_LABELS: Record<SortKey, string> = {
  newest: 'Newest first',
  az: 'A to Z',
  played: 'Most played here',
};

export function matchesFilters(game: Game, filters: FilterState): boolean {
  if (filters.genres.length > 0 && !filters.genres.includes(game.genre)) return false;
  if (filters.worksInTab && !game.embed) return false;
  return true;
}

export function sortGames(games: Game[], sort: SortKey, plays: PlayCounts = {}): Game[] {
  const list = [...games];
  if (sort === 'az') return list.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'played') {
    return list.sort(
      (a, b) => (plays[b.slug] ?? 0) - (plays[a.slug] ?? 0) || a.title.localeCompare(b.title),
    );
  }
  return list.sort((a, b) => b.added.localeCompare(a.added) || b.year - a.year || a.title.localeCompare(b.title));
}

export function filterGames(games: Game[], filters: FilterState, plays: PlayCounts = {}): Game[] {
  return sortGames(games.filter((game) => matchesFilters(game, filters)), filters.sort, plays);
}

export function toggleGenre(genres: string[], genre: string): string[] {
  return genres.includes(genre) ? genres.filter((item) => item !== genre) : [...genres, genre];
}

/** "Board & Cards" -> "board-cards", the part of the URL that names the genre. */
export function genreSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface GenreCount {
  name: string;
  slug: string;
  count: number;
}

/** Genres ordered by how many games they hold. */
export function listGenres(games: Game[]): GenreCount[] {
  const counts = new Map<string, number>();
  for (const game of games) counts.set(game.genre, (counts.get(game.genre) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, slug: genreSlug(name), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function genreNameFromSlug(slug: string, games: Game[]): string | undefined {
  return listGenres(games).find((genre) => genre.slug === slug)?.name;
}
