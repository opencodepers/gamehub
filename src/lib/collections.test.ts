import { describe, expect, it } from 'vitest';
import rawGames from '../../data/games.json';
import { primeCatalogue } from './catalogue';
import type { Game } from '../types';
import {
  collections,
  collectionBySlug,
  collectionGames,
  collectionsForGame,
  describeRule,
  gamesIn,
  matchesCollection,
} from './collections';

const games = rawGames as Game[];

// The app boots with a 60-game slice and fetches the rest. A test has the full
// data already, so it primes the runtime with it.
primeCatalogue(rawGames as Game[]);

describe('collections', () => {
  it('has between eight and twelve collections', () => {
    expect(collections.length).toBeGreaterThanOrEqual(8);
    expect(collections.length).toBeLessThanOrEqual(12);
  });

  it('gives every collection a title, one line and a URL name of its own', () => {
    const slugs = new Set<string>();
    for (const collection of collections) {
      expect(collection.title.trim().length).toBeGreaterThan(0);
      expect(collection.why.trim().length).toBeGreaterThan(0);
      expect(collection.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(slugs.has(collection.slug)).toBe(false);
      slugs.add(collection.slug);
    }
  });

  it('leaves no collection empty', () => {
    for (const collection of collections) {
      expect(gamesIn(collection, games).length).toBeGreaterThan(7);
    }
  });

  it('picks only games that are in the catalogue', () => {
    const known = new Set(games.map((game) => game.slug));
    for (const collection of collections) {
      for (const game of collectionGames(collection)) expect(known.has(game.slug)).toBe(true);
    }
  });

  it('obeys the rule it prints', () => {
    for (const collection of collections) {
      expect(collectionGames(collection).every((game) => matchesCollection(game, collection.rule))).toBe(true);
    }
  });

  it('holds the games a rule says it should, and no others', () => {
    const old = collectionBySlug('before-2015');
    expect(old).toBeDefined();
    const picks = collectionGames(old!);
    expect(picks.length).toBeGreaterThan(20);
    expect(picks.every((game) => game.year < 2015)).toBe(true);
    expect(games.filter((game) => game.year < 2015)).toHaveLength(picks.length);

    const jam = collectionBySlug('thirteen-kilobyte-jam');
    expect(collectionGames(jam!).every((game) => game.tags.map((tag) => tag.toLowerCase()).includes('js13k'))).toBe(
      true,
    );

    const boards = collectionBySlug('board-and-card-tables');
    expect(collectionGames(boards!).every((game) => game.genre === 'Board & Cards')).toBe(true);
  });

  it('says which collections a game is in', () => {
    const mindustry = games.find((game) => game.slug === 'mindustry');
    expect(mindustry).toBeDefined();
    const memberships = collectionsForGame(mindustry!);
    for (const collection of memberships) {
      expect(collectionGames(collection).map((game) => game.slug)).toContain('mindustry');
    }
  });

  it('finds a collection by its URL name, and nothing for a wrong one', () => {
    expect(collectionBySlug('tower-defence')?.title).toBe('Tower defence');
    expect(collectionBySlug('nope')).toBeUndefined();
  });

  it('writes the rule as a sentence', () => {
    expect(describeRule({ yearBefore: 2015 })).toBe('Year is before 2015');
    expect(describeRule({ genres: ['Board & Cards'] })).toBe('Genre is Board & Cards');
    expect(describeRule({ anyTags: ['space'] })).toBe('Tag is space');
    expect(describeRule({ anyTags: ['tower-defence', 'towers'] })).toBe('Tag is tower-defence or towers');
  });
});
