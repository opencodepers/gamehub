import { Sidebar } from './components/Sidebar';
import { Tabs } from './components/Tabs';
import { TopBar } from './components/TopBar';
import { AboutPage } from './pages/AboutPage';
import { CollectionPage } from './pages/CollectionPage';
import { DiscoverPage } from './pages/DiscoverPage';
import { GamesPage } from './pages/GamesPage';
import { GenrePage } from './pages/GenrePage';
import { GenresPage } from './pages/GenresPage';
import { PlayPage } from './pages/PlayPage';
import { SuggestPage } from './pages/SuggestPage';
import { href, useRoute, type Route } from './lib/router';
import { CollectionProvider } from './collection';

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'discover':
      return <DiscoverPage />;
    case 'games':
      return <GamesPage list="all" />;
    case 'new':
      return <GamesPage list="new" />;
    case 'genres':
      return <GenresPage />;
    case 'genre':
      return <GenrePage slug={route.slug ?? ''} />;
    case 'about':
      return <AboutPage />;
    case 'suggest':
      return <SuggestPage />;
    case 'library':
      return <CollectionPage kind="library" />;
    case 'wishlist':
      return <CollectionPage kind="wishlist" />;
    case 'play':
      return <PlayPage slug={route.slug ?? ''} />;
    default:
      return (
        <div className="empty">
          <h2>Page not found</h2>
          <p>The link you followed does not point at a page in GameHub.</p>
          <a className="btn btn-primary" href={href('/')}>
            Back to Discover
          </a>
        </div>
      );
  }
}

export default function App() {
  const route = useRoute();

  return (
    <CollectionProvider>
      <div className="app">
        <button
          type="button"
          className="skip-link"
          onClick={() => {
            const main = document.getElementById('main');
            main?.focus();
            main?.scrollIntoView({ block: 'start' });
          }}
        >
          Skip to content
        </button>
        <Sidebar route={route} />
        <div className="main">
          <TopBar />
          <Tabs route={route} />
          <main className="content" id="main" tabIndex={-1}>
            <Page route={route} />
          </main>
        </div>
      </div>
    </CollectionProvider>
  );
}
