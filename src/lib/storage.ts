export const LIBRARY_KEY = 'gamehub.library';
export const WISHLIST_KEY = 'gamehub.wishlist';
export const PLAYS_KEY = 'gamehub.plays';

export function readList(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function writeList(key: string, slugs: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(slugs));
  } catch {
    // Private mode or a full quota: the app still works, it just does not persist.
  }
}

export function toggleSlug(slugs: string[], slug: string): string[] {
  return slugs.includes(slug) ? slugs.filter((item) => item !== slug) : [slug, ...slugs];
}

export type PlayCounts = Record<string, number>;

export function readPlays(): PlayCounts {
  try {
    const raw = window.localStorage.getItem(PLAYS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const counts: PlayCounts = {};
    for (const [slug, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) counts[slug] = value;
    }
    return counts;
  } catch {
    return {};
  }
}

export function writePlays(counts: PlayCounts): void {
  try {
    window.localStorage.setItem(PLAYS_KEY, JSON.stringify(counts));
  } catch {
    // Same as above: keep playing, just do not persist.
  }
}
