import { useState } from 'react';
import { shotUrl } from '../lib/catalogue';
import { href } from '../lib/router';
import { screenStatus } from '../lib/screens';
import type { Game } from '../types';

/** The small card used by the curated rows and by "More like this". */
export function GameTile({ game, meta }: { game: Game; meta?: string }) {
  const status = screenStatus(game.slug);
  const real = status === 'ok' || status === 'recaptured';
  const [broken, setBroken] = useState(false);
  const picture = real && !broken;
  return (
    <a className="tile" href={href(`/play/${game.slug}`)}>
      <span className="tile-shot">
        {picture ? (
          <img
            src={shotUrl(game)}
            alt={`Screenshot of ${game.title}`}
            loading="lazy"
            decoding="async"
            width={440}
            height={248}
            onError={() => setBroken(true)}
          />
        ) : (
          <span
            className="drawn-tile"
            data-size={game.title.length > 42 ? 'longer' : game.title.length > 26 ? 'long' : 'short'}
          >
            <span className="drawn-genre">{game.genre}</span>
            <span className="drawn-name">{game.title}</span>
          </span>
        )}
      </span>
      <span className="tile-body">
        {picture && <span className="tile-title">{game.title}</span>}
        <span className="tile-meta">{meta ?? (picture ? `${game.genre} · ${game.year}` : game.year)}</span>
      </span>
    </a>
  );
}
