import { useMemo, useState } from 'react';
import { FilterBar } from '../components/FilterBar';
import { GameGrid } from '../components/GameGrid';
import { games, newThisWeek } from '../lib/catalogue';
import { emptyFilters, filterGames, type FilterState } from '../lib/filters';

export type GamesList = 'all' | 'new';

const COPY: Record<GamesList, { title: string; sub: string; empty: string }> = {
  all: {
    title: 'All games',
    sub: 'The whole catalogue, newest first when you filter nothing.',
    empty: 'Try another genre, or turn the tab filter off.',
  },
  new: {
    title: 'New this week',
    sub: 'The most recent open-source releases that run in a browser.',
    empty: 'No new games match those filters. Try another genre.',
  },
};

export function GamesPage({ list = 'all' }: { list?: GamesList }) {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const source = list === 'new' ? newThisWeek() : games;
  const filtered = useMemo(() => filterGames(source, filters), [source, filters]);
  const copy = COPY[list];

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{copy.title}</h1>
          <p className="page-sub">{copy.sub}</p>
        </div>
        <span className="page-sub">{filtered.length} games</span>
      </div>

      <FilterBar filters={filters} onChange={setFilters} />
      <GameGrid games={filtered} emptyText={copy.empty} />
    </>
  );
}
