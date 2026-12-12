import { describe, expect, it } from 'vitest';
import games from '../../data/games.json';
import screens from '../../data/screens.json';

/**
 * Every card must have a reviewed screenshot. `data/screens.json` records the
 * decision for each game: `ok` for a shot that shows the play field,
 * `recaptured` when a second shot after a start-button click did, and
 * `dropped` only for games that are no longer in the catalogue.
 */
type Entry = { slug: string; status: string; reason: string };

const rows = screens as Entry[];
const byslug = new Map(rows.map((row) => [row.slug, row]));

describe('screenshot decisions', () => {
  it('covers every game in the catalogue', () => {
    const missing = games.map((game) => game.slug).filter((slug) => !byslug.has(slug));
    expect(missing).toEqual([]);
  });

  it('keeps every listed game with a play-field screenshot', () => {
    const bad = games
      .map((game) => byslug.get(game.slug))
      .filter((row) => !row || (row.status !== 'ok' && row.status !== 'recaptured'));
    expect(bad).toEqual([]);
  });

  it('drops nothing that is still listed', () => {
    const listed = new Set(games.map((game) => game.slug));
    const wrong = rows.filter((row) => row.status === 'dropped' && listed.has(row.slug));
    expect(wrong).toEqual([]);
  });

  it('gives every row a status and a reason', () => {
    const allowed = new Set(['ok', 'recaptured', 'dropped']);
    for (const row of rows) {
      expect(allowed.has(row.status)).toBe(true);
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
      `screens: ok ${count('ok')}, recaptured ${count('recaptured')}, dropped ${count('dropped')}`,
    );
    expect(count('ok') + count('recaptured')).toBe(games.length);
  });
});
