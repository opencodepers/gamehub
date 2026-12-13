import { useEffect, useRef, useState } from 'react';
import { HeartButton } from '../components/HeartButton';
import { GameTile } from '../components/GameTile';
import { ShareRow } from '../components/ShareRow';
import { catalogueLoaded, gameBySlug, loadCatalogue, shotUrl } from '../lib/catalogue';
import { useCatalogue } from '../hooks/useCatalogue';
import { collectionGames, collectionsForGame } from '../lib/collections';
import { controlsFor, sessionLength, similarByTags } from '../lib/discover';
import { genreSlug } from '../lib/filters';
import { href } from '../lib/router';
import { screenStatus } from '../lib/screens';
import { useCollection } from '../collection';

/**
 * One game, one URL. The stage shows the best screenshot we took; Play swaps
 * it for the game itself when the page allows framing, and Full screen hands
 * the stage to the browser.
 */
export function PlayPage({ slug }: { slug: string }) {
  // A deep link may point at a game that is not in the first slice.
  const version = useCatalogue();
  const game = gameBySlug.get(slug);
  const { rememberPlayed } = useCollection();
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (game) rememberPlayed(game.slug);
    setPlaying(false);
    setLoaded(false);
  }, [game, rememberPlayed, version]);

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
  const screenshot = screenStatus(game.slug) !== 'menu';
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
          {game.embed ? (
            <button type="button" className="btn btn-primary" onClick={() => setPlaying(true)}>
              Play
            </button>
          ) : (
            <a className="btn btn-primary" href={game.playUrl} target="_blank" rel="noreferrer noopener">
              Play in a new tab
            </a>
          )}
          <HeartButton slug={game.slug} title={game.title} />
        </div>
      </header>

      <div className="game-stage" ref={stage}>
        {playing && game.embed ? (
          <iframe
            src={game.playUrl}
            title={`${game.title} — play in the browser`}
            allow="fullscreen; gamepad; autoplay; clipboard-write"
            onLoad={() => setLoaded(true)}
          />
        ) : screenshot ? (
          <img src={shotUrl(game)} alt={`Screenshot of ${game.title}`} width={880} height={495} />
        ) : (
          <div className="stage-fallback">
            <span className="stage-fallback-title">{game.title}</span>
            <span className="stage-fallback-note">The first screen of this game is its menu.</span>
          </div>
        )}

        {!game.embed && <span className="stage-note">Opens in its own tab</span>}

        <div className="game-stage-actions">
          {game.embed ? (
            <button type="button" className="stage-btn stage-btn-primary" onClick={() => setPlaying(true)}>
              {playing ? (loaded ? 'Restart' : 'Loading…') : 'Play'}
            </button>
          ) : (
            <a className="stage-btn stage-btn-primary" href={game.playUrl} target="_blank" rel="noreferrer noopener">
              Play
            </a>
          )}
          <button type="button" className="stage-btn" onClick={enterFullscreen}>
            Full screen
          </button>
        </div>
      </div>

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
          <p className="game-text" style={{ marginTop: 'var(--s-4)', fontSize: 13 }}>
            {game.embed
              ? 'This game allows its page inside another site, so Play keeps you here.'
              : 'This game does not allow framing, so Play opens it in its own tab.'}
          </p>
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
