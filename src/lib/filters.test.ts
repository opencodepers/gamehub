import { describe, expect, it } from 'vitest';
import rawGames from '../../data/games.json';
import type { Game } from '../types';
import { emptyFilters, filterGames, listGenres, matchesFilters, toggleGenre } from './filters';

const games = rawGames as Game[];
const sample = games.find((game) => game.slug === 'mindustry')!;
const noEmbed = games.find((game) => !game.embed)!;

describe('filters', () => {
  it('keeps every game when nothing is selected', () => {
    expect(filterGames(games, emptyFilters)).toHaveLength(games.length);
  });

  it('filters by one genre', () => {
    const result = filterGames(games, { genres: ['RPG'], worksInTab: false });
    expect(result.length).toBeGreaterThan(3);
    expect(result.every((game) => game.genre === 'RPG')).toBe(true);
  });

  it('filters by several genres at once', () => {
    const result = filterGames(games, { genres: ['RPG', 'Action'], worksInTab: false });
    expect(result.every((game) => game.genre === 'RPG' || game.genre === 'Action')).toBe(true);
    expect(result.length).toBeGreaterThan(filterGames(games, { genres: ['RPG'], worksInTab: false }).length);
  });

  it('keeps only games that load in this tab', () => {
    const result = filterGames(games, { genres: [], worksInTab: true });
    expect(result.every((game) => game.embed)).toBe(true);
    expect(result).not.toContain(noEmbed);
  });

  it('combines the genre and tab filters', () => {
    const result = filterGames(games, { genres: ['Action'], worksInTab: true });
    expect(result.every((game) => game.genre === 'Action' && game.embed)).toBe(true);
  });

  it('matches a single game', () => {
    expect(matchesFilters(sample, emptyFilters)).toBe(true);
    expect(matchesFilters(sample, { genres: ['Puzzle'], worksInTab: false })).toBe(false);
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
});
