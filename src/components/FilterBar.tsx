import { games, randomGame } from '../lib/catalogue';
import { SORT_LABELS, listGenres, toggleGenre, type FilterState, type SortKey } from '../lib/filters';
import { navigate } from '../lib/router';

interface Props {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  /** How many games the current filter leaves. */
  count?: number;
}

const SORTS: SortKey[] = ['newest', 'az', 'played'];

export function FilterBar({ filters, onChange, count }: Props) {
  const genres = listGenres(games);

  return (
    <div className="filters-wrap">
      <div className="filters" role="group" aria-label="Filters">
        <div className="filters-genres">
        <button
          type="button"
          className="chip"
          aria-pressed={filters.genres.length === 0}
          onClick={() => onChange({ ...filters, genres: [] })}
        >
          All genres
          <span className="count">{games.length.toLocaleString('en-GB')}</span>
        </button>

        {genres.map((genre) => (
          <button
            key={genre.name}
            type="button"
            className="chip"
            aria-pressed={filters.genres.includes(genre.name)}
            onClick={() => onChange({ ...filters, genres: toggleGenre(filters.genres, genre.name) })}
          >
            {genre.name}
            <span className="count">{genre.count.toLocaleString('en-GB')}</span>
          </button>
        ))}

        </div>

        <div className="filters-tools">

        <button
          type="button"
          className="toggle"
          aria-pressed={filters.worksInTab}
          onClick={() => onChange({ ...filters, worksInTab: !filters.worksInTab })}
        >
          <span className="toggle-track" aria-hidden="true" />
          Works in this tab
        </button>

        <label className="sort">
          <span className="sr-only">Sort games</span>
          <select
            value={filters.sort}
            onChange={(event) => onChange({ ...filters, sort: event.target.value as SortKey })}
          >
            {SORTS.map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>

        <button type="button" className="chip" onClick={() => navigate(`/play/${randomGame().slug}`)}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M2 2h4v2H4v2H2V2zm8 0h4v4h-2V4h-2V2zM2 10h2v2h2v2H2v-4zm10 0h2v4h-4v-2h2v-2z" />
          </svg>
          Surprise me
        </button>
        </div>
      </div>

      {typeof count === 'number' && (
        <p className="filter-count" aria-live="polite">
          Showing {count.toLocaleString('en-GB')} {count === 1 ? 'game' : 'games'}.
        </p>
      )}
    </div>
  );
}
