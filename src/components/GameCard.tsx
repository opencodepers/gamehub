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
  // A menu shot and a designed placeholder both give the card its cover.
  const fallback = status === 'menu' || status === 'placeholder';
  // Long titles get smaller type on the cover, so three lines hold them.
  const longTitle = game.title.length > 26;

  return (
    <article className="card">
      <div className={fallback ? 'thumb thumb-fallback' : 'thumb'}>
        <a className="card-link" href={to} aria-label={`Open ${game.title}`}>
          {fallback ? (
            <span className="drawn-tile" data-long={longTitle ? 'true' : undefined}>
              <span className="drawn-name">{game.title}</span>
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
        {/* The cover already carries the name in large type, so it is
            not printed a second time under the picture. */}
        {!fallback && (
          <a className="card-title" href={to} title={game.title}>
            {game.title}
          </a>
        )}
        <div className="card-meta">
          <a className="card-genre" href={href(`/genre/${genreSlug(game.genre)}`)}>
            {game.genre}
          </a>
          <span className="card-year">{game.year}</span>
        </div>
      </div>
    </article>
  );
}
