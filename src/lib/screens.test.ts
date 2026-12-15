import { describe, expect, it } from 'vitest';
import games from '../../data/games.json';
import screens from '../../data/screens.json';
import { MENU_BUCKETS, menuBucket, screenStats } from './screens';

/**
 * Every card must have a reviewed screenshot. `data/screens.json` records the
 * decision for each game: `ok` for a shot that shows the play field,
 * `recaptured` when a second shot after a start-button click did, `placeholder`
 * for a game with no usable frame or page image, and `menu` when the best shot
 * is still a menu. Both of the last two show a designed cover.
 *
 * A game is never removed because of its picture. The test fails only when a
 * live game has no row at all.
 */
type Entry = { slug: string; status: string; reason: string };

const rows = screens as Entry[];
const byslug = new Map(rows.map((row) => [row.slug, row]));
const LIVE = new Set(['ok', 'recaptured', 'placeholder', 'menu']);

// 1,368 cards show a designed cover: a `placeholder` row or a `menu` row.
// 1.20.0 split adding from picturing: a game may go in with the designed tile
// and the browser upgrades it later, so the cover count rises with the
// catalogue. Real pictures never go back. 1,871 cards showed a real play field
// at 1.22.0, 2,038 at 1.23.0, 2,120 at 1.24.0 and 2,722 at 1.25.0; this floor
// only goes up.
const REAL_PICTURE_FLOOR = 2722;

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

  it('gives every menu row a reason that says why it stayed a menu', () => {
    // The capture pass records one short reason per card. Hand-written notes
    // from earlier passes must still fold into one of the five buckets.
    const allowed = new Set<string>(MENU_BUCKETS);
    const bad = rows
      .filter((row) => row.status === 'menu')
      .filter((row) => !allowed.has(menuBucket(row.reason)) || row.reason.trim().length === 0)
      .map((row) => `${row.slug}: ${row.reason}`);
    expect(bad).toEqual([]);
  });

  it('never lets the real-picture count fall', () => {
    const real = rows.filter((row) => row.status === 'ok' || row.status === 'recaptured').length;
    expect(real).toBeGreaterThanOrEqual(REAL_PICTURE_FLOOR);
  });

  it('gives a card that waits for the browser the designed tile, not an error', () => {
    const waiting = rows.filter(
      (row) => row.status === 'placeholder' && /waiting for the browser pass/.test(row.reason),
    );
    expect(waiting.length).toBeGreaterThan(0);
    expect(menuBucket(waiting[0].reason)).toBe('no usable frame');
    const menus = rows.filter((row) => row.status === 'menu');
    expect(menus.length).toBeLessThanOrEqual(417);
  });

  it('counts real shots and fallback tiles for the About page', () => {
    const stats = screenStats();
    expect(stats.total).toBe(games.length);
    expect(stats.real + stats.fallback).toBe(stats.total);
    expect(stats.buckets.reduce((sum, entry) => sum + entry.count, 0)).toBe(stats.fallback);
    // The whole point of the capture pass: most cards show a real play field.
    expect(stats.real).toBeGreaterThanOrEqual(500);
  });

  it('has one row per slug and prints the totals', () => {
    const seen = new Set<string>();
    for (const row of rows) {
      expect(seen.has(row.slug)).toBe(false);
      seen.add(row.slug);
    }
    const count = (status: string) => rows.filter((row) => row.status === status).length;
    console.log(
      `screens: ok ${count('ok')}, recaptured ${count('recaptured')}, placeholder ${count('placeholder')}, menu ${count('menu')}`,
    );
    expect(count('ok') + count('recaptured') + count('placeholder') + count('menu')).toBe(games.length);
  });
});
