import { useEffect, useMemo, useRef, useState } from 'react';
import { FilterBar } from '../components/FilterBar';
import { GameGrid } from '../components/GameGrid';
import meta from '../../data/meta.json';
import { useCollection } from '../collection';
import { catalogueLoaded, games, newThisWeek } from '../lib/catalogue';
import { useCatalogue } from '../hooks/useCatalogue';
import { matchesFilters, sortGames } from '../lib/filters';
import { setHash } from '../lib/router';
import { searchGames } from '../lib/search';
import {
  describeListState,
  emptyListState,
  readListState,
  toFilters,
  writeListState,
  type ListState,
} from '../lib/urlState';

export type GamesList = 'all' | 'new';

const COPY: Record<GamesList, { title: string; sub: string; empty: string }> = {
  all: {
    title: 'All games',
    sub: 'The whole catalogue. Filter it, search it, sort it — the link keeps all three.',
    empty: 'No game matches those words and filters. Clear one of them and try again.',
  },
  new: {
    title: 'New this week',
    sub: 'Games added to the catalogue in the last seven days.',
    empty: 'No new games match those words and filters. Clear one of them and try again.',
  },
};

/** Typing a search word should not leave a history entry per keystroke. */
const TYPING_DELAY = 350;

export function GamesPage({ list = 'all', params }: { list?: GamesList; params: URLSearchParams }) {
  const state = useMemo(() => readListState(params), [params]);
  const filters = useMemo(() => toFilters(state), [state]);
  const { plays } = useCollection();
  const version = useCatalogue();
  const [text, setText] = useState(state.q);
  const latest = useRef<ListState>(state);
  const timer = useRef(0);

  latest.current = state;

  useEffect(() => {
    setText(state.q);
  }, [state.q]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const base = list === 'new' ? '/new' : '/games';

  const commit = (next: ListState, replace = false) => {
    latest.current = next;
    setHash(`${base}${writeListState(next)}`, { replace });
  };

  const onSearch = (value: string) => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit({ ...latest.current, q: value }, true), TYPING_DELAY);
  };

  const source = useMemo(() => (list === 'new' ? newThisWeek() : games), [list, version]);

  // Search words rank the list when they are there; the sort menu then decides
  // the order of whatever they found.
  const matched = useMemo(
    () => (state.q ? searchGames(source, state.q).map((hit) => hit.game) : source),
    [source, state.q, version],
  );

  const filtered = useMemo(() => {
    const kept = matched.filter((game) => matchesFilters(game, filters));
    return state.q && filters.sort === 'newest' ? kept : sortGames(kept, filters.sort, plays);
  }, [matched, filters, plays, state.q, version]);

  const copy = COPY[list];
  const hasState = describeListState(state) !== '';
  const query = state.q.trim();
  const headTitle = query ? 'Search results' : copy.title;
  const headSub = query
    ? `${matched.length} of ${source.length.toLocaleString('en-GB')} games match “${query}”.`
    : copy.sub;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{headTitle}</h1>
          <p className="page-sub">{headSub}</p>
        </div>
        {hasState && (
          <button type="button" className="btn btn-ghost" onClick={() => commit(emptyListState)}>
            Clear filters and search
          </button>
        )}
      </div>

      <div className="list-search">
        <label className="list-search-field">
          <span className="sr-only">Search this list</span>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input
            type="search"
            value={text}
            placeholder="Search these games — a title, a tag or a genre"
            onChange={(event) => onSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setText('');
                commit({ ...latest.current, q: '' });
              }
            }}
          />
        </label>
      </div>

      <FilterBar
        filters={filters}
        onChange={(next) =>
          commit({ ...latest.current, genres: next.genres, worksInTab: next.worksInTab, sort: next.sort })
        }
        count={filtered.length}
      />
      {!catalogueLoaded() && (
        <p className="end-note" aria-live="polite">
          Loading the catalogue — {meta.total.toLocaleString('en-GB')} games in all.
        </p>
      )}
      <GameGrid games={filtered} emptyText={copy.empty} />
    </>
  );
}
