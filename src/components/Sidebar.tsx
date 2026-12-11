import { games } from '../lib/catalogue';
import { href, navigate, type Route } from '../lib/router';
import { randomGame } from '../lib/catalogue';
import { useCollection } from '../collection';

const SUGGEST_URL =
  'https://github.com/opencodepers/gamehub/issues/new?title=Suggest%20a%20game&labels=suggestion';

export function Sidebar({ route }: { route: Route }) {
  const { library, wishlist } = useCollection();

  const link = (path: string, label: string, current: boolean) => (
    <a className="nav-link" href={href(path)} aria-current={current ? 'page' : undefined}>
      <span className="dot" aria-hidden="true" />
      {label}
    </a>
  );

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <a className="brand" href={href('/')} aria-label="GameHub home">
        <span className="brand-mark" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
            <path d="M5 3.5v9l8-4.5-8-4.5z" />
          </svg>
        </span>
        GameHub
      </a>

      <nav className="nav-group" aria-label="Browse">
        <span className="nav-label">Browse</span>
        {link('/', 'Discover', route.name === 'discover')}
        {link(
          '/games',
          'All games',
          route.name === 'games' ||
            route.name === 'play' ||
            route.name === 'genres' ||
            route.name === 'genre' ||
            route.name === 'new',
        )}
        {link('/new', 'New', route.name === 'new')}
        <button
          type="button"
          className="nav-link"
          onClick={() => navigate(`/play/${randomGame().slug}`)}
        >
          <span className="dot" aria-hidden="true" />
          Random
        </button>
      </nav>

      <nav className="nav-group" aria-label="Collection">
        <span className="nav-label">Collection</span>
        <a
          className="nav-link"
          href={href('/library')}
          aria-current={route.name === 'library' ? 'page' : undefined}
        >
          <span className="dot" aria-hidden="true" />
          Library
          <span className="nav-count">{library.length}</span>
        </a>
        <a
          className="nav-link"
          href={href('/wishlist')}
          aria-current={route.name === 'wishlist' ? 'page' : undefined}
        >
          <span className="dot" aria-hidden="true" />
          Wishlist
          <span className="nav-count">{wishlist.length}</span>
        </a>
      </nav>

      <div className="sidebar-foot">
        <span className="sidebar-note">{games.length} open-source games. Free, forever.</span>
        <a
          className="nav-link"
          href={href('/about')}
          aria-current={route.name === 'about' ? 'page' : undefined}
        >
          <span className="dot" aria-hidden="true" />
          About &amp; credits
        </a>
        <a className="suggest" href={SUGGEST_URL} target="_blank" rel="noreferrer noopener">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm1 10H7V9h2v2zm0-3H7V4h2v4z" />
          </svg>
          Suggest a game
        </a>
      </div>
    </aside>
  );
}
