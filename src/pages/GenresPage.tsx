import { useMemo } from 'react';
import { games, gamesByGenre } from '../lib/catalogue';
import { useCatalogue } from '../hooks/useCatalogue';
import { listGenres } from '../lib/filters';
import { href } from '../lib/router';

export function GenresPage() {
  const version = useCatalogue();
  const genres = useMemo(() => listGenres(games), [version]);
  const covers = useMemo(
    () => new Map(genres.map((genre) => [genre.slug, gamesByGenre(genre.name)[0]])),
    [genres, version],
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Genres</h1>
          <p className="page-sub">Every genre has its own link. Share one and the grid opens on it.</p>
        </div>
        <span className="page-sub">{genres.length} genres</span>
      </div>

      <div className="grid">
        {genres.map((genre) => (
          <article className="card genre-card" key={genre.slug}>
            <div className="thumb">
              <a className="card-link" href={href(`/genre/${genre.slug}`)} aria-label={`Browse ${genre.name}`}>
                {covers.get(genre.slug) && (
                  <img
                    src={`${import.meta.env.BASE_URL}${covers.get(genre.slug)!.thumbnail}`}
                    alt={`Screenshot of ${covers.get(genre.slug)!.title}`}
                    loading="lazy"
                    decoding="async"
                    width={880}
                    height={495}
                  />
                )}
              </a>
            </div>
            <div className="card-body">
              <a className="card-title" href={href(`/genre/${genre.slug}`)}>
                {genre.name}
              </a>
              <div className="card-meta">
                <span className="card-genre">{genre.count} games</span>
                <span className="marks">
                  <span className="mark">#/genre/{genre.slug}</span>
                </span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
