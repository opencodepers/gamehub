import { describe, expect, it } from 'vitest';
import games from '../../data/games.json';
import screens from '../../data/screens.json';

/**
 * Every card must have a reviewed screenshot. `data/screens.json` records the
 * decision for each game: `ok` for a shot that shows the play field,
 * `recaptured` when a second shot after a start-button click did, and `menu`
 * when the best shot is still a menu, so the card shows the fallback tile.
 *
 * A game is never removed because of its picture. The test fails only when a
 * live game has no row at all.
 */
type Entry = { slug: string; status: string; reason: string };

const rows = screens as Entry[];
const byslug = new Map(rows.map((row) => [row.slug, row]));
const LIVE = new Set(['ok', 'recaptured', 'menu']);

describe('screenshot decisions', () => {
  it('covers every game in the catalogue', () => {
    const missing = games.map((game) => game.slug).filter((slug) => !byslug.has(slug));
    expect(missing).toEqual([]);
  });

  it('gives every listed game a live status', () => {
    const bad = games
      .map((game) => byslug.get(game.slug))
      .filter((row) => !row || !LIVE.has(row.status));
    expect(bad).toEqual([]);
  });

  it('gives every row a status and a reason', () => {
    for (const row of rows) {
      expect(LIVE.has(row.status)).toBe(true);
      expect(row.reason.length).toBeGreaterThan(3);
    }
  });

  it('has one row per slug and prints the totals', () => {
    const seen = new Set<string>();
    for (const row of rows) {
      expect(seen.has(row.slug)).toBe(false);
      seen.add(row.slug);
    }
    const count = (status: string) => rows.filter((row) => row.status === status).length;
    console.log(
      `screens: ok ${count('ok')}, recaptured ${count('recaptured')}, menu ${count('menu')}`,
    );
    expect(count('ok') + count('recaptured') + count('menu')).toBe(games.length);
  });
});
