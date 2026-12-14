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

// 572 cards show a designed cover: a `placeholder` row or a `menu` row.
// The 1.3.0 picture pass took the count down from 714: 69 repo screenshots,
// 5 social images and 68 slow live frames replaced a drawn tile, and every
// remaining game has its reason in review/no-picture.md. This number only goes
// down. Raise it only when a capture is proven blank, and say why in the change.
const DESIGNED_COVER_CEILING = 572;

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

  it('never lets the designed-cover count go up between builds', () => {
    const covers = rows.filter((row) => row.status === 'placeholder' || row.status === 'menu').length;
    expect(covers).toBeLessThanOrEqual(DESIGNED_COVER_CEILING);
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
