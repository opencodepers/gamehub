import { useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { Tabs } from './components/Tabs';
import { TopBar } from './components/TopBar';
import { AboutPage } from './pages/AboutPage';
import { CollectionDetailPage } from './pages/CollectionDetailPage';
import { CollectionPage } from './pages/CollectionPage';
import { GamesPage } from './pages/GamesPage';
import { GenrePage } from './pages/GenrePage';
import { GenresPage } from './pages/GenresPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlayPage } from './pages/PlayPage';
import { SuggestPage } from './pages/SuggestPage';
import { useRoute, type Route } from './lib/router';
import { applyMeta, pageMeta } from './lib/meta';
import { CollectionProvider } from './collection';
import { loadCatalogue } from './lib/catalogue';
import { useCatalogue } from './hooks/useCatalogue';

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'discover':
      return <HomePage />;
    case 'games':
      return <GamesPage list="all" params={route.query} />;
    case 'new':
      return <GamesPage list="new" params={route.query} />;
    case 'genres':
      return <GenresPage />;
    case 'genre':
      return <GenrePage slug={route.slug ?? ''} />;
    case 'collection':
      return <CollectionDetailPage slug={route.slug ?? ''} />;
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
      return <NotFoundPage />;
  }
}

/** True when the key press belongs to a field, so a shortcut must not act. */
function isTyping(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
}

export default function App() {
  const route = useRoute();
  const [keysOpen, setKeysOpen] = useState(false);

  // The first screen is enough for the front page. The rest is fetched when the
  // reader scrolls past a screen and a half, or at once on any other page.
  useEffect(() => {
    if (route.name !== 'discover') {
      void loadCatalogue();
      return;
    }
    const onScroll = () => {
      if (window.scrollY < window.innerHeight * 1.5) return;
      void loadCatalogue();
      window.removeEventListener('scroll', onScroll);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    // The front page paints from the first slice. The collection counts and
    // every row read the whole catalogue, so the rest also arrives on idle.
    const idle = window.setTimeout(() => void loadCatalogue(), 1500);
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(idle);
    };
  }, [route.name]);

  // Every page carries its own title, description and card image. A game page
  // needs the full catalogue, so the tags are written again when it lands.
  const version = useCatalogue();
  useEffect(() => {
    applyMeta(pageMeta(route));
  }, [route, version]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) {
        if (event.key === 'Escape') setKeysOpen(false);
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setKeysOpen((open) => !open);
      } else if (event.key === 'Escape') {
        setKeysOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setKeysOpen(false);
  }, [route]);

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
        <ShortcutsDialog open={keysOpen} onClose={() => setKeysOpen(false)} />
      </div>
    </CollectionProvider>
  );
}
