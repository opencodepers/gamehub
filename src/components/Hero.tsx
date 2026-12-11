import { featuredGame, shotUrl, sidekickGames } from '../lib/catalogue';
import { href } from '../lib/router';
import { HeartButton } from './HeartButton';

export function Hero() {
  const game = featuredGame();
  const sidekicks = sidekickGames();
  const to = href(`/play/${game.slug}`);

  return (
    <section className="hero" aria-label="Featured game">
      <div className="hero-main">
        <img src={shotUrl(game)} alt={`Screenshot of ${game.title}`} width={880} height={495} />
        <div className="hero-wash" aria-hidden="true" />
        <div className="hero-body">
          <span className="hero-kicker">Featured · {game.genre}</span>
          <h1 className="hero-title">{game.title}</h1>
          <p className="hero-pitch">{game.pitch}</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href={to}>
              Play now
            </a>
            <HeartButton slug={game.slug} title={game.title} />
          </div>
        </div>
      </div>

      <div className="hero-side">
        {sidekicks.map((sidekick) => (
          <a key={sidekick.slug} className="mini-card" href={href(`/play/${sidekick.slug}`)}>
            <img
              src={shotUrl(sidekick)}
              alt={`Screenshot of ${sidekick.title}`}
              loading="lazy"
              width={92}
              height={52}
            />
            <span>
              <span className="mini-title">{sidekick.title}</span>
              <span className="mini-meta">
                {sidekick.genre} · {sidekick.year}
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
