export const LIBRARY_KEY = 'gamehub.library';
export const WISHLIST_KEY = 'gamehub.wishlist';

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
