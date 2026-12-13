import { describe, expect, it } from 'vitest';
import games from '../../data/games.json';
import frames from '../../data/frames.json';
import { loadFrames, siteName, statusOf } from './frames';

const rows = frames as Record<string, string>;
const VALID = new Set(['allowed', 'blocked', 'unknown']);

describe('framing decisions', () => {
  it('has one answer for every game', () => {
    const missing = games.map((game) => game.slug).filter((slug) => !(slug in rows));
    expect(missing).toEqual([]);
  });

  it('uses only the three answers', () => {
    const bad = Object.entries(rows)
      .filter(([, value]) => !VALID.has(value))
      .map(([slug, value]) => `${slug}: ${value}`);
    expect(bad).toEqual([]);
  });

  it('has no answer for a game that is not in the catalogue', () => {
    const slugs = new Set(games.map((game) => game.slug));
    expect(Object.keys(rows).filter((slug) => !slugs.has(slug))).toEqual([]);
  });

  it('found real blocked pages, not a guess', () => {
    const blocked = Object.values(rows).filter((value) => value === 'blocked').length;
    expect(blocked).toBeGreaterThan(100);
  });

  it('loads the table and reads one game', async () => {
    const table = await loadFrames();
    expect(Object.keys(table).length).toBe(games.length);
    expect(statusOf(table, 'not-a-real-slug')).toBe('unknown');
  });

  it('reads the site name without www or a path', () => {
    expect(siteName('https://play.js13kgames.com/entries/foo/')).toBe('play.js13kgames.com');
    expect(siteName('https://www.example.com/game')).toBe('example.com');
  });
});
