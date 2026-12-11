import { describe, expect, it } from 'vitest';
import rawGames from '../../data/games.json';
import type { Game } from '../types';
import {
  emptyFilters,
  filterGames,
  genreSlug,
  listGenres,
  matchesFilters,
  sortGames,
  toggleGenre,
  type FilterState,
} from './filters';

const games = rawGames as Game[];
const sample = games.find((game) => game.slug === 'mindustry')!;
const noEmbed = games.find((game) => !game.embed)!;

const f = (genres: string[], worksInTab = false): FilterState => ({ genres, worksInTab, sort: 'newest' });

describe('filters', () => {
  it('keeps every game when nothing is selected', () => {
    expect(filterGames(games, emptyFilters)).toHaveLength(games.length);
  });

  it('filters by one genre', () => {
    const result = filterGames(games, f(['RPG']));
    expect(result.length).toBeGreaterThan(3);
    expect(result.every((game) => game.genre === 'RPG')).toBe(true);
  });

  it('filters by several genres at once', () => {
    const result = filterGames(games, f(['RPG', 'Action']));
    expect(result.every((game) => game.genre === 'RPG' || game.genre === 'Action')).toBe(true);
    expect(result.length).toBeGreaterThan(filterGames(games, f(['RPG'])).length);
  });

  it('keeps only games that load in this tab', () => {
    const result = filterGames(games, f([], true));
    expect(result.every((game) => game.embed)).toBe(true);
    expect(result).not.toContain(noEmbed);
  });

  it('combines the genre and tab filters', () => {
    const result = filterGames(games, f(['Action'], true));
    expect(result.every((game) => game.genre === 'Action' && game.embed)).toBe(true);
  });

  it('matches a single game', () => {
    expect(matchesFilters(sample, emptyFilters)).toBe(true);
    expect(matchesFilters(sample, f(['Puzzle']))).toBe(false);
  });

  it('toggles genres on and off', () => {
    expect(toggleGenre([], 'Puzzle')).toEqual(['Puzzle']);
    expect(toggleGenre(['Puzzle'], 'Puzzle')).toEqual([]);
    expect(toggleGenre(['Puzzle'], 'Action')).toEqual(['Puzzle', 'Action']);
  });

  it('lists genres with counts that add up', () => {
    const genres = listGenres(games);
    expect(genres.length).toBeGreaterThanOrEqual(6);
    expect(genres.map((genre) => genre.slug)).toContain('board-cards');
    const total = genres.reduce((sum, genre) => sum + genre.count, 0);
    expect(total).toBe(games.length);
  });

  it('sorts A to Z, newest first and by play count', () => {
    const az = sortGames(games, 'az');
    expect(az[0].title.localeCompare(az[1].title)).toBeLessThanOrEqual(0);

    const newest = sortGames(games, 'newest');
    expect(newest[0].added >= newest[newest.length - 1].added).toBe(true);

    const played = sortGames(games, 'played', { [games[3].slug]: 9, [games[7].slug]: 2 });
    expect(played[0].slug).toBe(games[3].slug);
    expect(played[1].slug).toBe(games[7].slug);
  });

  it('makes a URL slug for every genre', () => {
    expect(genreSlug('Board & Cards')).toBe('board-cards');
    expect(genreSlug('RPG')).toBe('rpg');
  });
});
