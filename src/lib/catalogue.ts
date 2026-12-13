import slice from '../../data/first-slice.json';
import type { Game } from '../types';

/**
 * The catalogue arrives in two parts.
 *
 * The first 60 games are bundled, so the first row of cards paints with the
 * page. The rest is a plain JSON file fetched once, when the reader scrolls or
 * opens any other page. Both parts end up in `games`, in place, so every view
 * that already holds the array sees the full list after the fetch.
 */
const initial = slice as Game[];

export const games: Game[] = [...initial];

export const gameBySlug = new Map<string, Game>(initial.map((game) => [game.slug, game]));

let version = 0;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** Zero until the full catalogue has landed. */
export function catalogueVersion(): number {
  return version;
}

export function catalogueLoaded(): boolean {
  return version > 0;
}

export function subscribeCatalogue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test only: put a list straight into `games`, with no fetch. */
export function primeCatalogue(rows: Game[]): void {
  games.length = 0;
  games.push(...rows);
  gameBySlug.clear();
  for (const game of rows) gameBySlug.set(game.slug, game);
  version += 1;
  for (const listener of listeners) listener();
}

/** Fetch the rest of the catalogue once. Safe to call from anywhere. */
export function loadCatalogue(): Promise<void> {
  if (version > 0) return Promise.resolve();
  if (pending) return pending;

  pending = fetch(`${import.meta.env.BASE_URL}catalogue.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`catalogue.json ${res.status}`);
      return res.json() as Promise<Game[]>;
    })
    .then((rows) => {
      games.length = 0;
      games.push(...rows);
      gameBySlug.clear();
      for (const game of rows) gameBySlug.set(game.slug, game);
      version += 1;
      for (const listener of listeners) listener();
    })
    .catch(() => {
      // The first slice still works, so the page stays usable.
      pending = null;
    });

  return pending;
}

export const FEATURED_SLUG = 'mindustry';
const SIDEKICK_SLUGS = ['openttd', 'dcss', 'xonotic'];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function shotUrl(game: Game): string {
  return `${import.meta.env.BASE_URL}${game.thumbnail}`;
}

export function featuredGame(): Game {
  return gameBySlug.get(FEATURED_SLUG) ?? games[0];
}

export function sidekickGames(): Game[] {
  return SIDEKICK_SLUGS.map((slug) => gameBySlug.get(slug)).filter((game): game is Game => Boolean(game));
}

/** Newest first-release year first; used inside a genre view. */
export function newestGames(list: Game[] = games): Game[] {
  return [...list].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}

export function gamesByGenre(genre: string): Game[] {
  return newestGames(games.filter((game) => game.genre === genre));
}

/**
 * Games added to the catalogue in the last seven days, measured from the most
 * recent date in the data so the list stays honest without a build clock.
 */
export function newThisWeek(): Game[] {
  const latest = games.reduce((max, game) => (game.added > max ? game.added : max), '');
  if (!latest) return [];
  const cutoff = new Date(Date.parse(latest) - WEEK_MS).toISOString().slice(0, 10);
  return games
    .filter((game) => game.added >= cutoff)
    .sort((a, b) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title));
}

export function neighbours(slug: string): { prev?: Game; next?: Game } {
  const index = games.findIndex((game) => game.slug === slug);
  if (index < 0) return {};
  return {
    prev: index > 0 ? games[index - 1] : games[games.length - 1],
    next: index < games.length - 1 ? games[index + 1] : games[0],
  };
}

export function randomGame(exclude?: string): Game {
  const pool = exclude ? games.filter((game) => game.slug !== exclude) : games;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function gamesBySlugs(slugs: string[]): Game[] {
  return slugs.map((slug) => gameBySlug.get(slug)).filter((game): game is Game => Boolean(game));
}
