import { useMemo, useState } from 'react';
import links from '../../data/links.json';
import { games } from '../lib/catalogue';
import { useCatalogue } from '../hooks/useCatalogue';
import { href } from '../lib/router';
import { screenStats } from '../lib/screens';

const REPO = 'https://github.com/opencodepers/gamehub';

const BUCKET_LABEL: Record<string, string> = {
  'stays on a menu': 'stay on a title or menu screen',
  'loads forever': 'load forever',
  'blocked by a consent wall': 'sit behind a consent wall',
  'no canvas': 'show no game canvas',
  'only a link out': 'only link out to the game',
  'no usable frame': 'show a drawn card, not a screenshot',
};

export function AboutPage() {
  const [query, setQuery] = useState('');
  const version = useCatalogue();
  const sorted = useMemo(() => [...games].sort((a, b) => a.title.localeCompare(b.title)), [version]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((game) => `${game.title} ${game.licence} ${game.repo}`.toLowerCase().includes(q));
  }, [query, sorted]);

  const stats = useMemo(() => screenStats(), []);

  const licences = useMemo(() => {
    const counts = new Map<string, number>();
    for (const game of games) counts.set(game.licence, (counts.get(game.licence) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [version]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">About &amp; credits</h1>
          <p className="page-sub">
            {games.length.toLocaleString('en-GB')} games, {licences.length} licences, one catalogue. Every game
            belongs to its own project.
          </p>
        </div>
        <a className="btn" href={REPO} target="_blank" rel="noreferrer noopener">
          Source on GitHub
        </a>
      </div>

      <div className="play-cols">
        <section className="panel">
          <h2>What this is</h2>
          <p>
            GameHub lists free games that are open source and run in a browser. Each entry links to the
            project&apos;s own web build and to its source repository. Nothing here is hosted by GameHub: the
            games load from the sites their makers publish.
          </p>
          <p>
            Links last checked on {new Date(links.checkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
            : {links.live.toLocaleString('en-GB')} of {links.total.toLocaleString('en-GB')} play pages answered. The
            check runs from <code>tools/check/links.mjs</code>.
          </p>
          <p>
            Pictures: {stats.real.toLocaleString('en-GB')} of {stats.total.toLocaleString('en-GB')} cards show a real
            play field. The other {stats.fallback.toLocaleString('en-GB')}{' '}
            show the designed fallback tile:{' '}
            {stats.buckets.map(({ bucket, count }, index) => (
              <span key={bucket}>
                {index > 0 ? ', ' : ''}
                {count} {BUCKET_LABEL[bucket]}
              </span>
            ))}
            . The capture pass records one reason per card in <code>data/screens.json</code>.
          </p>
          <p>Some cards are drawn, not photographed: the game&apos;s page has no screenshot we can use.</p>
          <p>
            The catalogue code is MIT licensed. The games are not: each one keeps its own licence, shown
            below and on its play page.
          </p>
        </section>
        <section className="panel">
          <h2>Licences in use</h2>
          <div className="tag-row">
            {licences.map(([name, count]) => (
              <span key={name} className="tag">
                {name} · {count}
              </span>
            ))}
          </div>
        </section>
      </div>

      <div className="page-head">
        <div>
          <h2 className="page-title">Every game</h2>
          <p className="page-sub">The same list as CREDITS.md in the repository.</p>
        </div>
        <span className="page-sub">{shown.length.toLocaleString('en-GB')} shown</span>
      </div>

      <input
        className="credits-filter"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Filter credits…"
        aria-label="Filter credits"
      />

      <div className="credits">
        <table>
          <thead>
            <tr>
              <th scope="col">Game</th>
              <th scope="col">Licence</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((game) => (
              <tr key={game.slug}>
                <td>
                  <a href={href(`/play/${game.slug}`)}>{game.title}</a>
                </td>
                <td>{game.licence}</td>
                <td>
                  <a href={game.repo} target="_blank" rel="noreferrer noopener">
                    {game.repo.replace('https://github.com/', '')}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
