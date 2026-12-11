import { useMemo, useState } from 'react';
import { FilterBar } from '../components/FilterBar';
import { GameGrid } from '../components/GameGrid';
import { Hero } from '../components/Hero';
import { useCollection } from '../collection';
import { games } from '../lib/catalogue';
import { emptyFilters, filterGames, type FilterState } from '../lib/filters';

export function DiscoverPage() {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const { plays } = useCollection();

  const filtered = useMemo(() => filterGames(games, filters, plays), [filters, plays]);
  const filteredActive = filters.genres.length > 0 || filters.worksInTab;

  return (
    <>
      {!filteredActive && <Hero />}

      <div className="page-head">
        <div>
          <h2 className="page-title">{filteredActive ? 'Filtered games' : 'Browse the catalogue'}</h2>
          <p className="page-sub">{filtered.length} games · free, open source, no account</p>
        </div>
        <span className="page-sub">Scroll for more</span>
      </div>

      <FilterBar filters={filters} onChange={setFilters} count={filtered.length} />
      <GameGrid games={filtered} emptyText="Try another genre, or turn the tab filter off." />
    </>
  );
}
