import { describe, expect, it } from 'vitest';
import rawGames from '../../data/games.json';
import type { Game } from '../types';
import { acronym, normalise, scoreGame, searchGames } from './search';

const games = rawGames as Game[];
const first = (query: string): string | undefined => searchGames(games, query)[0]?.game.slug;

describe('normalise and acronym', () => {
  it('lowercases, strips punctuation and collapses spacing', () => {
    expect(normalise('Cataclysm:  Dark Days Ahead!')).toBe('cataclysm dark days ahead');
  });

  it('builds acronyms from camel case and separate words', () => {
    expect(acronym('OpenTTD')).toBe('ottd');
    expect(acronym('Cataclysm: Dark Days Ahead')).toBe('cdda');
  });
});

describe('searchGames', () => {
  it('finds a game when the words are split across the title', () => {
    expect(first('tux kart')).toBe('supertuxkart');
  });

  it('finds a game when the words are in a different order', () => {
    expect(first('kart tux')).toBe('supertuxkart');
  });

  it('finds OpenTTD from its acronym', () => {
    expect(first('ottd')).toBe('openttd');
  });

  it('finds Cataclysm from its acronym', () => {
    expect(first('cdda')).toBe('cdda');
  });

  it('tolerates a typo', () => {
    expect(scoreGame(games.find((game) => game.slug === 'mindustry')!, 'mindutry')).toBeGreaterThan(0);
    expect(first('mindutry')).toBe('mindustry');
  });

  it('searches genre, tags and pitch as well as the title', () => {
    expect(searchGames(games, 'roguelike').length).toBeGreaterThan(3);
    expect(searchGames(games, 'tower defense').length).toBeGreaterThan(0);
    expect(searchGames(games, 'transport empire').length).toBeGreaterThan(0);
  });

  it('returns nothing for an empty query or a clear miss', () => {
    expect(searchGames(games, '   ')).toEqual([]);
    expect(searchGames(games, 'zzzzqqq')).toEqual([]);
  });

  it('ranks the title match first', () => {
    const hits = searchGames(games, 'doom');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].game.title.toLowerCase()).toContain('doom');
  });
});
