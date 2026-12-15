import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import rawGames from '../../data/games.json';
import rawScreens from '../../data/screens.json';
import type { Game } from '../types';

const screens = rawScreens as { slug: string; status: string }[];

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
  'added',
] as const;

/** OSI-approved or free-licence SPDX ids the catalogue accepts. */
const LICENCES = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'MPL-2.0',
  'Zlib',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-SA-3.0',
  // The Internet Archive states these three for its browser games.
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'CC-PDM-1.0',
  'NGPL',
  'GPL-2.0-only',
  'GPL-3.0-only',
  'LGPL-2.1-only',
  'LGPL-3.0-only',
  'AGPL-3.0-only',
  // "or later" is a different SPDX id, not a looser one: the code bases that
  // state it are open source under the same family of licences.
  'GPL-2.0-or-later',
  'GPL-3.0-or-later',
  'LGPL-2.1-or-later',
  'LGPL-3.0-or-later',
  'AGPL-3.0-or-later',
  // itch.io states a price, not a licence, for most of its free games. The
  // entry names the page and the author, and 'free' is what that page says.
  'free',
]);

/**
 * A source is a GitHub repository, an itch.io game page or an Internet Archive
 * item. Never a store or a bare play frame.
 */
const SOURCE_URL =
  /^(https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/?|https:\/\/[a-z0-9-]+\.itch\.io\/[a-z0-9-]+\/?|https:\/\/archive\.org\/details\/[A-Za-z0-9._-]+\/?)$/;

const GENRES = new Set([
  'Action',
  'Platformer',
  'Puzzle',
  'Strategy',
  'RPG',
  'Simulation',
  'Idle',
  'Board & Cards',
]);

type Rule = (game: Game) => string | undefined;

/** Each rule returns a message when the entry breaks a catalogue rule. */
const RULES: Rule[] = [
  (game) => {
    const missing = REQUIRED.filter((field) => game[field] === undefined || game[field] === '');
    return missing.length ? `${game.slug} is missing ${missing.join(', ')}` : undefined;
  },
  (game) => (game.playUrl.startsWith('https://') ? undefined : `${game.slug} has a non-https play URL`),
  (game) => (!game.licence ? `${game.slug} has no licence` : undefined),
  (game) => (LICENCES.has(game.licence) ? undefined : `${game.slug} has a bad licence id: ${game.licence}`),
];

/** Duplicate slugs are a property of the list, not of one entry. */
const duplicateSlugs = (list: Game[]) => {
  const seen = new Map<string, number>();
  for (const game of list) seen.set(game.slug, (seen.get(game.slug) ?? 0) + 1);
  return [...seen.entries()]
    .filter(([, count]) => count > 1)
    .map(([slug, count]) => `${slug} appears ${count} times`);
};

/**
 * Two games on one play page means one of them is a duplicate, however it got
 * in: a trailing slash or a letter case does not make it a different game.
 */
const duplicatePlayUrls = (list: Game[]) => {
  const seen = new Map<string, string[]>();
  for (const game of list) {
    const key = game.playUrl.trim().replace(/\/+$/, '').toLowerCase();
    seen.set(key, [...(seen.get(key) ?? []), game.slug]);
  }
  return [...seen.entries()]
    .filter(([, slugs]) => slugs.length > 1)
    .map(([url, slugs]) => `${url} is the play URL of ${slugs.join(', ')}`);
};

const violations = (list: Game[]) => [
  ...duplicateSlugs(list),
  ...duplicatePlayUrls(list),
  ...list.flatMap((game) => RULES.flatMap((rule) => rule(game) ?? [])),
];

describe('catalogue', () => {
  it('holds at least 440 games', () => {
    expect(games.length).toBeGreaterThanOrEqual(650);
  });

  it('has clean entries', () => {
    expect(violations(games)).toEqual([]);
  });

  it('fails on a duplicate slug', () => {
    const broken = [...games, { ...games[0] }];
    expect(violations(broken).some((message) => message.includes('appears 2 times'))).toBe(true);
  });

  it('fails when two games share a play URL', () => {
    const broken = [...games, { ...games[1], slug: 'copy-of-a-game', title: 'Copy of a game' }];
    expect(violations(broken).some((message) => message.includes('is the play URL of'))).toBe(true);
  });

  it('does not count a trailing slash or letter case as a second page', () => {
    const broken = [
      ...games,
      { ...games[2], slug: 'same-page', title: 'Same page', playUrl: `${games[2].playUrl.replace(/\/+$/, '')}/`.toUpperCase() },
    ];
    expect(violations(broken).some((message) => message.includes('is the play URL of'))).toBe(true);
  });

  it('has a licence on every game', () => {
    const missing = games.filter((game) => !game.licence.trim());
    expect(missing.map((game) => game.slug)).toEqual([]);
  });

  it('fails on a missing field', () => {
    const broken = [{ ...games[0], pitch: undefined as unknown as string }];
    expect(violations(broken).join(' ')).toContain('is missing pitch');
  });

  it('fails on a non-https play URL', () => {
    const broken = [{ ...games[0], playUrl: 'http://example.com/game' }];
    expect(violations(broken).join(' ')).toContain('non-https');
  });

  it('fails on a missing licence', () => {
    const broken = [{ ...games[0], licence: '' }];
    expect(violations(broken).join(' ')).toContain('has no licence');
  });

  it('fails on a bad licence id', () => {
    const broken = [{ ...games[0], licence: 'CC BY-NC-SA 4.0' }];
    expect(violations(broken).join(' ')).toContain('bad licence id');
  });

  it('has every required field with the right shape', () => {
    for (const game of games) {
      expect(typeof game.title).toBe('string');
      expect(game.title.length).toBeGreaterThanOrEqual(2);
      expect(game.pitch.length).toBeGreaterThan(10);
      expect(game.description.length).toBeGreaterThan(40);
      expect(game.tags.length).toBeGreaterThanOrEqual(3);
      expect(game.tags.length).toBeLessThanOrEqual(6);
      expect(typeof game.embed).toBe('boolean');
      expect(Number.isInteger(game.year)).toBe(true);
      expect(game.year).toBeGreaterThan(1980);
      expect(['single', 'multi', 'both']).toContain(game.players);
      expect(game.added, game.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(GENRES.has(game.genre), `${game.slug} genre ${game.genre}`).toBe(true);
    }
  });

  it('uses unique slugs', () => {
    const slugs = games.map((game) => game.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('links to secure, well-formed URLs', () => {
    for (const game of games) {
      expect(game.repo, game.slug).toMatch(SOURCE_URL);
      expect(game.playUrl, game.slug).toMatch(/^https:\/\/[^\s]+$/);
    }
  });

  it('takes an itch.io game page as a source and nothing else', () => {
    expect('https://veltes.itch.io/von-neumann').toMatch(SOURCE_URL);
    expect('https://github.com/opencodepers/gamehub').toMatch(SOURCE_URL);
    expect('https://archive.org/details/rubik_202308').toMatch(SOURCE_URL);
    expect('https://example.com/a-game').not.toMatch(SOURCE_URL);
    expect('https://itch.io/embed-upload/123').not.toMatch(SOURCE_URL);
    expect('https://archive.org/embed/rubik_202308').not.toMatch(SOURCE_URL);
  });

  it('has a local screenshot for every game with a real shot', () => {
    // Only a real play-field shot names a file on disk. A placeholder card
    // shows the designed tile and needs no picture (1.20.0).
    const shown = new Set(
      (screens as { slug: string; status: string }[])
        .filter((row) => row.status === 'ok' || row.status === 'recaptured')
        .map((row) => row.slug),
    );
    for (const game of games) {
      expect(game.thumbnail).toMatch(/^shots\/[a-z0-9-]+\.webp$/);
      // Games on the fallback tile have no picture on disk, and need none.
      if (!shown.has(game.slug)) continue;
      expect(existsSync(`public/${game.thumbnail}`), `${game.slug} has no screenshot`).toBe(true);
    }
  });

  it('keeps every card picture wide enough to read', async () => {
    const shown = (screens as { slug: string; status: string }[]).filter(
      (row) => row.status === 'ok' || row.status === 'recaptured',
    );
    for (const row of shown) {
      const meta = await sharp(`public/shots/${row.slug}.webp`).metadata();
      expect(meta.format, row.slug).toBe('webp');
      expect(meta.width ?? 0, `${row.slug} is narrower than 300 px`).toBeGreaterThanOrEqual(300);
    }
  });

  // The July catalogue clean-out took the list from 2,000 to 1,877: tools,
  // demos, store pages and placeholder jam titles went. Releases 1.1.0 and
  // 1.2.0 added 189 checked games, so the floor is 2,050. This floor only goes
  // down when entries are removed on purpose.
  it('holds at least 3500 games', () => {
    expect(games.length).toBeGreaterThanOrEqual(3500);
  });

  it('has no title that reads like a list or a repository handle', () => {
    const LIST_WORDS =
      /(\bawesome lists?\b|\ba list of\b|\blist of\b|\bcollection of\b|\bcurated\b|\bshowcase\b|\bportal of\b|\bdirectory of\b|\basset pack\b|\bstarter (project|template|kit)\b|\blevel editor\b|\bmap editor\b|\bparticle editor\b|\bpuzzle maker\b|\bgame engine\b|\brenderer\b|\bgithub\.io\b|\bsample project\b|\bsample game\b|\bpersonal site\b|\bhome page\b)/i;
    const AWESOME = /^awesome\s+.*(\blists?\b|\bgames?\b|\bgamedev\b|\bresources?\b|\busecase\b|\bprojects?\b|\bopen source\b)/i;
    const BARE_TOOL = /^(editor|creator|maker|website|site|portal|games?|tools?|assets?)$/i;
    const GENERIC_REPO = /^(website|site|game|games|app|project|portfolio|blog|homepage|home|page|web|demo|personal-website|my-site)$/i;
    const owner = (game: Game) => /github\.com\/([^/]+)\//.exec(game.repo)?.[1].toLowerCase() ?? '';
    const repoName = (game: Game) => /github\.com\/[^/]+\/([^/]+)/.exec(game.repo)?.[1].toLowerCase() ?? '';
    const loose = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
    const bad: string[] = [];
    for (const game of games) {
      const title = game.title;
      if (LIST_WORDS.test(title) || AWESOME.test(title) || BARE_TOOL.test(title.trim())) {
        bad.push(`${game.slug} looks like a list: ${title}`);
      }
      if (loose(title) === loose(owner(game)) && GENERIC_REPO.test(repoName(game))) {
        bad.push(`${game.slug} is named after a repository owner: ${title}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('marks embed games and browser pages consistently', () => {
    expect(games.some((game) => game.embed)).toBe(true);
    expect(games.some((game) => !game.embed)).toBe(true);
  });
});
