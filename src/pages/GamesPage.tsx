import { useMemo, useState } from 'react';
import { FilterBar } from '../components/FilterBar';
import { GameGrid } from '../components/GameGrid';
import { useCollection } from '../collection';
import { games, newThisWeek } from '../lib/catalogue';
import { emptyFilters, filterGames, type FilterState } from '../lib/filters';

export type GamesList = 'all' | 'new';

const COPY: Record<GamesList, { title: string; sub: string; empty: string }> = {
  all: {
    title: 'All games',
    sub: 'The whole catalogue. Sort it, filter it, or press Surprise me.',
    empty: 'Try another genre, or turn the tab filter off.',
  },
  new: {
    title: 'New this week',
    sub: 'Games added to the catalogue in the last seven days.',
    empty: 'No new games match those filters. Try another genre.',
  },
};

export function GamesPage({ list = 'all' }: { list?: GamesList }) {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const { plays } = useCollection();
  const source = useMemo(() => (list === 'new' ? newThisWeek() : games), [list]);
  const filtered = useMemo(() => filterGames(source, filters, plays), [source, filters, plays]);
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

      <FilterBar filters={filters} onChange={setFilters} count={filtered.length} />
      <GameGrid games={filtered} emptyText={copy.empty} />
    </>
  );
}
