import { games } from '../lib/catalogue';
import { listGenres } from '../lib/filters';
import { href } from '../lib/router';

/**
 * An address that matches no page. It offers the two ways back that people
 * actually use: the front door and the whole catalogue, plus a genre.
 */
export function NotFoundPage() {
  const genres = listGenres(games).slice(0, 6);

  return (
    <article className="notfound">
      <p className="label">404 · page not found</p>
      <h1 className="notfound-title">This address is not in the catalogue.</h1>
      <p className="notfound-lead">
        The link may be old, or the game may have moved. Nothing is broken on your side.
      </p>

      <div className="notfound-actions">
        <a className="btn btn-primary" href={href('/')}>
          Back to Discover
        </a>
        <a className="btn" href={href('/games')}>
          All {games.length.toLocaleString('en-GB')} games
        </a>
      </div>

      <div className="notfound-genres">
        <span className="label">Try a genre</span>
        <div className="chips">
          {genres.map((genre) => (
            <a key={genre.slug} className="chip" href={href(`/genre/${genre.slug}`)}>
              {genre.name}
              <span className="count">{genre.count}</span>
            </a>
          ))}
        </div>
      </div>

      <p className="notfound-hint">
        Or press <kbd className="kbd">/</kbd> to search from here, and <kbd className="kbd">?</kbd> for the
        keyboard list.
      </p>
    </article>
  );
}
