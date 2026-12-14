import { useEffect, useRef, useState } from 'react';
import { HeartButton } from '../components/HeartButton';
import { GameTile } from '../components/GameTile';
import { ShareRow } from '../components/ShareRow';
import { catalogueLoaded, gameBySlug, loadCatalogue, shotUrl } from '../lib/catalogue';
import { useCatalogue } from '../hooks/useCatalogue';
import { collectionGames, collectionsForGame } from '../lib/collections';
import { controlsFor, sessionLength, similarByTags } from '../lib/discover';
import { loadFrames, siteName, statusOf, type FrameStatus } from '../lib/frames';
import { genreSlug } from '../lib/filters';
import { href } from '../lib/router';
import { screenStatus } from '../lib/screens';
import { useCollection } from '../collection';

/**
 * One game, one URL. The stage shows the best screenshot we took. Play swaps
 * it for the game itself only when the page allows framing; a page that blocks
 * framing opens on its own site instead, so the stage never shows a refusal.
 */
export function PlayPage({ slug }: { slug: string }) {
  // A deep link may point at a game that is not in the first slice.
  const version = useCatalogue();
  const game = gameBySlug.get(slug);
  const { rememberPlayed } = useCollection();
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [framing, setFraming] = useState<FrameStatus>('unknown');
  const [shotBroken, setShotBroken] = useState(false);

  useEffect(() => {
    if (game) rememberPlayed(game.slug);
    setPlaying(false);
    setShotBroken(false);
  }, [game, rememberPlayed, version]);

  useEffect(() => {
    if (!game) return;
    let live = true;
    void loadFrames().then((table) => {
      if (live) setFraming(statusOf(table, game.slug));
    });
    return () => {
      live = false;
    };
  }, [game]);

  if (!game) {
    if (!catalogueLoaded()) {
      void loadCatalogue();
      return (
        <div className="empty">
          <h2>Loading the game…</h2>
          <p>Fetching the catalogue entry for {slug}.</p>
        </div>
      );
    }
    return (
      <div className="empty">
        <h2>Game not found</h2>
        <p>That link does not match a game in the catalogue.</p>
        <a className="btn btn-primary" href={href('/')}>
          Back to the front page
        </a>
      </div>
    );
  }

  const players =
    game.players === 'both' ? 'Single or multiplayer' : game.players === 'multi' ? 'Two or more' : 'Single player';
  // Only a real play-field shot goes on the stage. A menu, a designed
  // placeholder or a file that will not decode gets the designed cover.
  const status = screenStatus(game.slug);
  const screenshot = (status === 'ok' || status === 'recaptured') && !shotBroken;
  const canFrame = framing === 'allowed';
  const site = siteName(game.playUrl);
  const repoPath = game.repo.replace(/^https:\/\/github\.com\//, '');
  const similar = similarByTags(game, 4);
  const memberships = collectionsForGame(game);

  const enterFullscreen = () => {
    const node = stage.current;
    if (!node) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void node.requestFullscreen?.();
  };

  return (
    <article className="game">
      <a className="game-back" href={href('/games')}>
        ← All games
      </a>

      <header className="game-head">
        <div>
          <h1 className="game-title">{game.title}</h1>
          <p className="game-pitch">{game.pitch}</p>
          <div className="game-meta">
            <a className="pill" href={href(`/genre/${genreSlug(game.genre)}`)}>
              {game.genre}
            </a>
            <span className="pill">{game.year}</span>
            <span className="pill">{players}</span>
            <span className="pill">{game.licence}</span>
          </div>
        </div>
        <div className="game-actions">
          {canFrame ? (
            <button type="button" className="btn btn-primary" onClick={() => setPlaying(true)}>
              {playing ? 'Restart' : 'Play'}
            </button>
          ) : (
            <a className="btn btn-primary" href={game.playUrl} target="_blank" rel="noreferrer noopener">
              Play on {site}
            </a>
          )}
          <HeartButton slug={game.slug} title={game.title} />
        </div>
      </header>

      <div className={screenshot ? 'game-stage' : 'game-stage is-cover'} ref={stage}>
        {canFrame && playing ? (
          <iframe
            src={game.playUrl}
            title={`${game.title} — play in the browser`}
            allow="fullscreen; gamepad; autoplay; clipboard-write"
          />
        ) : screenshot ? (
          <img
            src={shotUrl(game)}
            alt={`Screenshot of ${game.title}`}
            width={880}
            height={495}
            onError={() => setShotBroken(true)}
          />
        ) : (
          <div className="stage-cover">
            <span className="label">{game.genre}</span>
            <span className="stage-cover-title">{game.title}</span>
          </div>
        )}

        {canFrame && (
          <div className="game-stage-actions">
            <button type="button" className="stage-btn" onClick={enterFullscreen}>
              Full screen
            </button>
          </div>
        )}
      </div>

      {!canFrame && (
        <p className="stage-line">
          {site} does not allow another site to show its games in a frame, so Play opens the game there in a new tab.
        </p>
      )}

      <ShareRow game={game} />

      <div className="game-cols">
        <section>
          <h2 className="game-section-title">About</h2>
          <p className="game-text">{game.description}</p>
          <dl className="facts">
            <dt>Session</dt>
            <dd>{sessionLength(game)}</dd>
            <dt>Controls</dt>
            <dd>{controlsFor(game)}</dd>
            <dt>Players</dt>
            <dd>{players}</dd>
            <dt>Genre</dt>
            <dd>
              <a href={href(`/genre/${genreSlug(game.genre)}`)}>{game.genre}</a>
            </dd>
            <dt>Released</dt>
            <dd>{game.year}</dd>
            <dt>Licence</dt>
            <dd>{game.licence}</dd>
            <dt>Source</dt>
            <dd>
              <a href={game.repo} target="_blank" rel="noreferrer noopener">
                {repoPath}
              </a>
            </dd>
            <dt>Play page</dt>
            <dd>
              <a href={game.playUrl} target="_blank" rel="noreferrer noopener">
                {game.playUrl.replace(/^https?:\/\//, '')}
              </a>
            </dd>
          </dl>
        </section>

        <aside>
          <h2 className="game-section-title">Tags</h2>
          <div className="tag-cloud">
            {game.tags.map((tag) => (
              <span key={tag} className="tag-chip">
                {tag}
              </span>
            ))}
          </div>
        </aside>
      </div>

      {memberships.length > 0 && (
        <section className="game-collections" aria-labelledby="game-collections-title">
          <h2 className="game-section-title" id="game-collections-title">
            In these collections
          </h2>
          <div className="tag-cloud">
            {memberships.map((collection) => (
              <a key={collection.slug} className="chip" href={href(`/collection/${collection.slug}`)}>
                {collection.title}
                <span className="count">{collectionGames(collection).length}</span>
              </a>
            ))}
          </div>
        </section>
      )}

      {similar.length > 0 && (
        <section className="more-like" aria-labelledby="more-like-title">
          <div className="row-head">
            <div>
              <h2 className="row-title" id="more-like-title">
                Similar games
              </h2>
              <p className="row-why">Four games that share a tag with this one, most shared tags first.</p>
            </div>
          </div>
          <div className="row-scroller">
            {similar.map((other) => (
              <GameTile key={other.slug} game={other} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
