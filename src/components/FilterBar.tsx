import { games, randomGame } from '../lib/catalogue';
import { listGenres, toggleGenre, type FilterState } from '../lib/filters';
import { navigate } from '../lib/router';

interface Props {
  filters: FilterState;
  onChange: (next: FilterState) => void;
}

export function FilterBar({ filters, onChange }: Props) {
  const genres = listGenres(games);

  return (
    <div className="filters" role="group" aria-label="Filters">
      <button
        type="button"
        className="chip"
        aria-pressed={filters.genres.length === 0}
        onClick={() => onChange({ ...filters, genres: [] })}
      >
        All genres
        <span className="count">{games.length}</span>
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
          <span className="count">{genre.count}</span>
        </button>
      ))}

      <span className="filters-spacer" />

      <button
        type="button"
        className="toggle"
        aria-pressed={filters.worksInTab}
        onClick={() => onChange({ ...filters, worksInTab: !filters.worksInTab })}
      >
        <span className="toggle-track" aria-hidden="true" />
        Works in this tab
      </button>

      <button type="button" className="chip" onClick={() => navigate(`/play/${randomGame().slug}`)}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M2 2h4v2H4v2H2V2zm8 0h4v4h-2V4h-2V2zM2 10h2v2h2v2H2v-4zm10 0h2v4h-4v-2h2v-2z" />
        </svg>
        Surprise me
      </button>
    </div>
  );
}
