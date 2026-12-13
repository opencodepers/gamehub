import { shotUrl } from '../lib/catalogue';
import { href } from '../lib/router';
import { screenStatus } from '../lib/screens';
import type { Game } from '../types';

/** The small card used by the curated rows and by "More like this". */
export function GameTile({ game, meta }: { game: Game; meta?: string }) {
  const status = screenStatus(game.slug);
  const real = status === 'ok' || status === 'recaptured';
  return (
    <a className="tile" href={href(`/play/${game.slug}`)}>
      <span className="tile-shot">
        {real ? (
          <img src={shotUrl(game)} alt={`Screenshot of ${game.title}`} loading="lazy" decoding="async" width={440} height={248} />
        ) : (
          <span className="drawn-tile tile-cover" aria-hidden="true" />
        )}
      </span>
      <span className="tile-body">
        <span className="tile-title">{game.title}</span>
        <span className="tile-meta">{meta ?? `${game.genre} · ${game.year}`}</span>
      </span>
    </a>
  );
}
