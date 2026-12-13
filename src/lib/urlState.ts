import type { FilterState, SortKey } from './filters';

/**
 * The state a catalogue link carries: which genres are on, whether the tab
 * filter is on, the sort, and the search words. It lives in the query part of
 * the hash, so `#/games?genre=Puzzle&q=tower&sort=az` opens the same list for
 * everyone, and Back and Forward walk through the states.
 */
export interface ListState {
  genres: string[];
  worksInTab: boolean;
  sort: SortKey;
  q: string;
}

export const emptyListState: ListState = { genres: [], worksInTab: false, sort: 'newest', q: '' };

const SORTS: SortKey[] = ['newest', 'az', 'played'];

export function readListState(query: URLSearchParams): ListState {
  const genres = query
    .getAll('genre')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  const sortParam = query.get('sort');
  const sort = SORTS.includes(sortParam as SortKey) ? (sortParam as SortKey) : 'newest';
  return {
    genres: [...new Set(genres)],
    worksInTab: query.get('tab') === '1',
    sort,
    q: (query.get('q') ?? '').trim(),
  };
}

/** The query part of a link for this state, with "?" in front, or "". */
export function writeListState(state: ListState): string {
  const query = new URLSearchParams();
  for (const genre of state.genres) query.append('genre', genre);
  if (state.worksInTab) query.set('tab', '1');
  if (state.sort !== 'newest') query.set('sort', state.sort);
  const words = state.q.trim();
  if (words) query.set('q', words);
  const text = query.toString();
  return text ? `?${text}` : '';
}

export function isDefaultListState(state: ListState): boolean {
  return state.genres.length === 0 && !state.worksInTab && state.sort === 'newest' && !state.q.trim();
}

/** The grid filters that the URL state stands for. */
export function toFilters(state: ListState): FilterState {
  return { genres: state.genres, worksInTab: state.worksInTab, sort: state.sort };
}

/** A readable sentence about what the link holds, for the page header. */
export function describeListState(state: ListState): string {
  const parts: string[] = [];
  if (state.genres.length === 1) parts.push(state.genres[0]);
  else if (state.genres.length > 1) parts.push(`${state.genres.length} genres`);
  if (state.worksInTab) parts.push('plays in this tab');
  if (state.q.trim()) parts.push(`“${state.q.trim()}”`);
  return parts.join(' · ');
}
