import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import rawGames from '../../data/games.json';
import type { Game } from '../types';

const games = rawGames as Game[];
const REQUIRED = [
  'slug',
  'title',
  'pitch',
  'description',
  'genre',
  'tags',
  'repo',
  'licence',
  'playUrl',
  'embed',
  'thumbnail',
  'year',
  'players',
] as const;

describe('catalogue', () => {
  it('holds at least 60 games', () => {
    expect(games.length).toBeGreaterThanOrEqual(60);
  });

  it('has every required field on every game', () => {
    for (const game of games) {
      for (const field of REQUIRED) {
        expect(game[field], `${game.slug} is missing ${field}`).toBeDefined();
      }
      expect(typeof game.title).toBe('string');
      expect(game.title.length).toBeGreaterThanOrEqual(2);
      expect(game.pitch.length).toBeGreaterThan(10);
      expect(game.description.length).toBeGreaterThan(40);
      expect(game.tags.length).toBeGreaterThan(0);
      expect(typeof game.embed).toBe('boolean');
      expect(Number.isInteger(game.year)).toBe(true);
      expect(game.year).toBeGreaterThan(1980);
      expect(['single', 'multi', 'both']).toContain(game.players);
    }
  });

  it('uses unique slugs', () => {
    const slugs = games.map((game) => game.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('links to secure, well-formed URLs', () => {
    for (const game of games) {
      expect(game.repo, game.slug).toMatch(/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/?$/);
      expect(game.playUrl, game.slug).toMatch(/^https?:\/\/[^\s]+$/);
    }
  });

  it('has a local screenshot for every game', () => {
    for (const game of games) {
      expect(game.thumbnail).toMatch(/^shots\/[a-z0-9-]+\.webp$/);
      expect(existsSync(`public/${game.thumbnail}`), `${game.slug} has no screenshot`).toBe(true);
    }
  });

  it('marks embed games and browser pages consistently', () => {
    for (const game of games) {
      expect(game.playUrl.startsWith('https://') || game.playUrl.startsWith('http://')).toBe(true);
    }
    expect(games.some((game) => game.embed)).toBe(true);
    expect(games.some((game) => !game.embed)).toBe(true);
  });
});
