import { useEffect, useRef, useState } from 'react';
import { HeartButton } from '../components/HeartButton';
import { gameBySlug, neighbours, shotUrl } from '../lib/catalogue';
import { href } from '../lib/router';
import { useCollection } from '../collection';

export function PlayPage({ slug }: { slug: string }) {
  const game = gameBySlug.get(slug);
  const { rememberPlayed } = useCollection();
  const frame = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (game) rememberPlayed(game.slug);
    setLoaded(false);
  }, [game, rememberPlayed]);

  if (!game) {
    return (
      <div className="empty">
        <h2>Game not found</h2>
        <p>That link does not match a game in the catalogue.</p>
        <a className="btn btn-primary" href={href('/games')}>
          Browse all games
        </a>
      </div>
    );
  }

  const { prev, next } = neighbours(game.slug);
  const players =
    game.players === 'both' ? 'Single or multiplayer' : game.players === 'multi' ? 'Multiplayer' : 'Single player';

  const enterFullscreen = () => {
    const node = frame.current;
    if (!node) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void node.requestFullscreen?.();
  };

  return (
    <>
      <a className="back-link" href={href('/games')}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M7 3 2 8l5 5V9h7V7H7V3z" />
        </svg>
        All games
      </a>

      <header className="play-head">
        <div>
          <h1 className="play-title">{game.title}</h1>
          <p className="play-pitch">{game.pitch}</p>
          <div className="badges">
            <span className="badge">{game.genre}</span>
            <span className="badge">{players}</span>
            <span className="badge">{game.year}</span>
            <span className="badge">{game.licence}</span>
            <a className="badge" href={game.repo} target="_blank" rel="noreferrer noopener">
              Source on GitHub
            </a>
            <a className="badge" href={game.playUrl} target="_blank" rel="noreferrer noopener">
              Original page
            </a>
          </div>
        </div>
        <div className="hero-actions">
          {game.embed ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => frame.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
            >
              Play now
            </button>
          ) : (
            <a className="btn btn-primary" href={game.playUrl} target="_blank" rel="noreferrer noopener">
              Open in a new tab
            </a>
          )}
          <HeartButton slug={game.slug} title={game.title} />
        </div>
      </header>

      <div className="frame" id="play-frame" ref={frame}>
        {game.embed ? (
          <>
            <iframe
              src={game.playUrl}
              title={`${game.title} — play in the browser`}
              allow="fullscreen; gamepad; autoplay; clipboard-write"
              onLoad={() => setLoaded(true)}
            />
            {!loaded && (
              <div className="frame-overlay">
                <div>
                  <div className="spinner" />
                  <p>Loading {game.title}…</p>
                </div>
              </div>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={enterFullscreen}
              aria-label="Toggle fullscreen"
              style={{ position: 'absolute', right: 12, bottom: 12 }}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M2 2h5v2H4v3H2V2zm12 0v5h-2V4h-3V2h5zM2 9h2v3h3v2H2V9zm12 0v5H9v-2h3V9h2z" />
              </svg>
            </button>
          </>
        ) : (
          <>
            <img className="frame-shot" src={shotUrl(game)} alt={`Screenshot of ${game.title}`} width={880} height={495} />
            <div className="frame-overlay">
              <div>
                <p style={{ marginBottom: 12 }}>
                  {game.title} does not allow its page inside another site, so it opens in its own tab.
                </p>
                <a className="btn btn-primary" href={game.playUrl} target="_blank" rel="noreferrer noopener">
                  Open in a new tab
                </a>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="play-cols">
        <section className="panel">
          <h2>About</h2>
          <p>{game.description}</p>
          <div className="tag-row">
            {game.tags.map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>Details</h2>
          <p>
            Licence: {game.licence}
            <br />
            First release: {game.year}
            <br />
            Players: {players}
            <br />
            Runs in this tab: {game.embed ? 'yes' : 'no, opens a new tab'}
          </p>
        </section>
      </div>

      <nav className="prev-next" aria-label="More games">
        {prev && (
          <a href={href(`/play/${prev.slug}`)}>
            <span className="dir">Previous</span>
            <span className="name">{prev.title}</span>
          </a>
        )}
        {next && (
          <a href={href(`/play/${next.slug}`)}>
            <span className="dir">Next</span>
            <span className="name">{next.title}</span>
          </a>
        )}
      </nav>
    </>
  );
}
