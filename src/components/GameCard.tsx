import { useCollection } from '../collection';
import { shotUrl } from '../lib/catalogue';
import { genreSlug } from '../lib/filters';
import { href } from '../lib/router';
import { screenStatus } from '../lib/screens';
import type { Game } from '../types';
import { HeartButton } from './HeartButton';

export function GameCard({ game }: { game: Game }) {
  const to = href(`/play/${game.slug}`);
  const { isPlayed, playCount } = useCollection();
  const played = isPlayed(game.slug);
  const times = playCount(game.slug);
  const status = screenStatus(game.slug);
  const fallback = status === 'menu';

  return (
    <article className="card">
      <div className={fallback ? 'thumb thumb-fallback' : 'thumb'}>
        <a className="card-link" href={to} aria-label={`Open ${game.title}`}>
          {fallback ? (
            <span className="fallback-tile">
              <span className="fallback-genre">{game.genre}</span>
              <span className="fallback-title">{game.title}</span>
              <span className="fallback-note">
                <span className="fallback-dot" aria-hidden="true" />
                starts with a menu
              </span>
            </span>
          ) : (
            <img
              src={shotUrl(game)}
              alt={`Screenshot of ${game.title}`}
              loading="lazy"
              decoding="async"
              width={880}
              height={495}
            />
          )}
        </a>
        {played && (
          <span className="played-badge" title={times > 1 ? `Opened ${times} times` : 'Opened before'}>
            Played
          </span>
        )}
        <HeartButton slug={game.slug} title={game.title} className="icon-btn card-heart" />
      </div>
      <div className="card-body">
        <a className="card-title" href={to}>
          {game.title}
        </a>
        <div className="card-meta">
          <a className="card-genre" href={href(`/genre/${genreSlug(game.genre)}`)}>
            {game.genre}
          </a>
          <span className="marks">
            <span className="mark">open source</span>
            <span
              className={game.embed ? 'mark mark-embed' : 'mark'}
              title={game.embed ? 'Plays in this tab' : 'Opens in a new tab'}
            >
              browser
            </span>
          </span>
        </div>
      </div>
    </article>
  );
}
