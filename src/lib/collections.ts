import raw from '../../data/collections.json';
import { catalogueVersion, games } from './catalogue';
import type { Game } from '../types';

/**
 * Editorial collections. Each one is a rule over fields the catalogue already
 * stores, so a new game joins the right collections on the next build and no
 * list here is hand-picked. The rules live in data/collections.json so the
 * sitemap build reads the same file as the app.
 */
export interface CollectionRule {
  /** At least one of these tags must be on the game. */
  anyTags?: string[];
  /** A second group that must also match, at least one of these tags. */
  alsoAnyTags?: string[];
  /** The game's genre must be one of these. */
  genres?: string[];
  /** The game's first release year must be before this year. */
  yearBefore?: number;
}

export interface Collection {
  slug: string;
  title: string;
  why: string;
  rule: CollectionRule;
}

export const collections = raw as Collection[];

function tagSet(game: Game): Set<string> {
  return new Set(game.tags.map((tag) => tag.toLowerCase()));
}

export function matchesCollection(game: Game, rule: CollectionRule): boolean {
  if (rule.anyTags || rule.alsoAnyTags) {
    const tags = tagSet(game);
    if (rule.anyTags && !rule.anyTags.some((tag) => tags.has(tag.toLowerCase()))) return false;
    if (rule.alsoAnyTags && !rule.alsoAnyTags.some((tag) => tags.has(tag.toLowerCase()))) return false;
  }
  if (rule.genres && !rule.genres.includes(game.genre)) return false;
  if (typeof rule.yearBefore === 'number' && !(game.year < rule.yearBefore)) return false;
  return true;
}

const byAdded = (a: Game, b: Game) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title);

export function gamesIn(collection: Collection, source: Game[] = games): Game[] {
  return source.filter((game) => matchesCollection(game, collection.rule)).sort(byAdded);
}

/** Every collection's games, worked out once per catalogue version. */
let cachedVersion = -1;
let gamesByCollection = new Map<string, Game[]>();

function ensureCache(): void {
  const version = catalogueVersion();
  if (version === cachedVersion) return;
  gamesByCollection = new Map(collections.map((collection) => [collection.slug, gamesIn(collection)]));
  cachedVersion = version;
}

export function collectionGames(collection: Collection): Game[] {
  ensureCache();
  return gamesByCollection.get(collection.slug) ?? [];
}

export function collectionBySlug(slug: string): Collection | undefined {
  return collections.find((collection) => collection.slug === slug);
}

/** The collections a game belongs to, in the order the front door shows them. */
export function collectionsForGame(game: Game): Collection[] {
  return collections.filter((collection) => matchesCollection(game, collection.rule));
}

function listOr(values: string[]): string {
  if (values.length <= 1) return values.join('');
  return `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
}

/** A plain sentence of the rule, printed on the collection page. */
export function describeRule(rule: CollectionRule): string {
  const parts: string[] = [];
  if (rule.anyTags) parts.push(`Tag is ${listOr(rule.anyTags)}`);
  if (rule.alsoAnyTags) parts.push(`it also carries ${listOr(rule.alsoAnyTags)}`);
  if (rule.genres) parts.push(`Genre is ${listOr(rule.genres)}`);
  if (typeof rule.yearBefore === 'number') parts.push(`Year is before ${rule.yearBefore}`);
  return parts.length > 0 ? parts.join(' and ') : 'Every game in the catalogue';
}
