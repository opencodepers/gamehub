import { useMemo, useState } from 'react';
import { CollectionRows } from '../components/CollectionRows';
import { FilterBar } from '../components/FilterBar';
import { GameGrid } from '../components/GameGrid';
import { GameRow } from '../components/GameRow';
import { HomeSearch } from '../components/HomeSearch';
import meta from '../../data/meta.json';
import { useCollection } from '../collection';
import { catalogueLoaded, games, randomGame } from '../lib/catalogue';
import { useCatalogue } from '../hooks/useCatalogue';
import { collections } from '../lib/collections';
import { CHIPS, curatedRows, gamesForChip } from '../lib/discover';
import { emptyFilters, filterGames, type FilterState } from '../lib/filters';
import { navigate } from '../lib/router';
import { screenStats } from '../lib/screens';

/**
 * The front door: a short hero with the live count and one search box, the
 * chips, five curated rows, then the catalogue itself with the ending-less
 * scroll it always had.
 */
export function HomePage() {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [chip, setChip] = useState<string | null>(null);
  const { plays } = useCollection();
  const version = useCatalogue();

  const rows = useMemo(() => curatedRows(), [version]);
  const stats = useMemo(() => screenStats(), []);
  const chipGames = useMemo(() => gamesForChip(chip), [chip, version]);

  const source = chipGames ?? games;
  const filtered = useMemo(() => filterGames(source, filters, plays), [source, filters, plays, version]);
  const filteredActive = filters.genres.length > 0 || filters.worksInTab;
  const chipLabel = CHIPS.find((item) => item.id === chip)?.label;

  return (
    <>
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-top">
          <div className="home-intro">
            <p className="label">Free and open source, in the browser</p>
            <h1 className="home-title" id="home-title">
              {meta.total.toLocaleString('en-GB')} games, one tab.
            </h1>
            <p className="home-lead">
              Play in the browser. No account, no ads. Every entry credits its own repository, and{' '}
              {stats.real.toLocaleString('en-GB')} have a screenshot of the play field.
            </p>
          </div>
          <div className="home-tools">
            <div className="home-search-row">
              <HomeSearch />
              <button
                type="button"
                className="btn btn-surprise"
                onClick={() => navigate(`/play/${randomGame().slug}`)}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M2 2h4v2H4v2H2V2zm8 0h4v4h-2V4h-2V2zM2 10h2v2h2v2H2v-4zm10 0h2v4h-4v-2h2v-2z" />
                </svg>
                Surprise me
              </button>
            </div>
            <div className="chips" role="group" aria-label="Quick filters">
              {CHIPS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={chip === item.id}
                  onClick={() => {
                    setChip(chip === item.id ? null : item.id);
                    setFilters(emptyFilters);
                    document.getElementById('catalogue')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="collections-section home-block" aria-labelledby="collections-title">
        <div className="catalogue-head">
          <div>
            <h2 className="page-title" id="collections-title">
              Collections
            </h2>
            <p className="page-sub">
              {collections.length} collections. Each one is a rule over the data, so it fills itself.
            </p>
          </div>
        </div>
        <CollectionRows />
      </section>

      <div className="rows home-block">
        {rows.map((row) => (
          <GameRow key={row.id} row={row} />
        ))}
      </div>

      <section id="catalogue" className="home-block" aria-labelledby="catalogue-title">
        <div className="catalogue-head">
          <div>
            <h2 className="page-title" id="catalogue-title">
              {chipLabel ? `${chipLabel} — ${filtered.length} games` : filteredActive ? 'Filtered games' : 'The whole catalogue'}
            </h2>
            <p className="page-sub">
              {chipLabel
                ? 'A quick filter from the top of the page. Clear it to see all games.'
                : 'Free, open source, no account. Scroll and it keeps going.'}
            </p>
          </div>
          {chipLabel && (
            <button type="button" className="btn btn-ghost" onClick={() => setChip(null)}>
              Clear “{chipLabel}”
            </button>
          )}
        </div>

        <FilterBar filters={filters} onChange={setFilters} count={filtered.length} />
        {!catalogueLoaded() && (
          <p className="end-note" aria-live="polite">
            The first {games.length} games are here. Scroll and the rest of the catalogue follows.
          </p>
        )}
        <GameGrid games={filtered} emptyText="Try another genre, or turn the tab filter off." />
      </section>
    </>
  );
}
