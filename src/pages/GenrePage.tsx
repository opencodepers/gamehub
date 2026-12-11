import { GameGrid } from '../components/GameGrid';
import { games, gamesByGenre } from '../lib/catalogue';
import { genreNameFromSlug, listGenres } from '../lib/filters';
import { href } from '../lib/router';

export function GenrePage({ slug }: { slug: string }) {
  const name = genreNameFromSlug(slug, games);
  const genres = listGenres(games);

  if (!name) {
    return (
      <div className="empty">
        <h2>Genre not found</h2>
        <p>That link does not match a genre in the catalogue.</p>
        <a className="btn btn-primary" href={href('/genres')}>
          See all genres
        </a>
      </div>
    );
  }

  const list = gamesByGenre(name);

  return (
    <>
      <a className="back-link" href={href('/genres')}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M7 3 2 8l5 5V9h7V7H7V3z" />
        </svg>
        All genres
      </a>

      <div className="page-head">
        <div>
          <h1 className="page-title">{name}</h1>
          <p className="page-sub">
            {list.length} open-source {name.toLowerCase()} games · link: <code>#/genre/{slug}</code>
          </p>
        </div>
        <span className="page-sub">
          {list.filter((game) => game.embed).length} play in this tab
        </span>
      </div>

      <GameGrid games={list} emptyText="No games in this genre yet." />

      <div className="filters" role="group" aria-label="Other genres">
        {genres
          .filter((genre) => genre.slug !== slug)
          .map((genre) => (
            <a key={genre.slug} className="chip" href={href(`/genre/${genre.slug}`)}>
              {genre.name}
              <span className="count">{genre.count}</span>
            </a>
          ))}
      </div>
    </>
  );
}
