import { href, type Route } from '../lib/router';

const TABS = [
  { path: '/', label: 'Discover', names: ['discover', 'collection', 'library', 'wishlist'] },
  { path: '/genres', label: 'Genres', names: ['genres', 'genre'] },
  { path: '/new', label: 'New this week', names: ['new'] },
];

export function Tabs({ route }: { route: Route }) {
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((tab) => {
        const current = tab.names.includes(route.name);
        return (
          <a
            key={tab.path}
            className="tab"
            href={href(tab.path)}
            aria-current={current ? 'page' : undefined}
          >
            {tab.label}
          </a>
        );
      })}
    </nav>
  );
}
