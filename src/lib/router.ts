import { useEffect, useRef, useState } from 'react';
import { rememberScroll, savedScroll } from './scroll';

export type RouteName =
  | 'discover'
  | 'games'
  | 'new'
  | 'genres'
  | 'genre'
  | 'about'
  | 'suggest'
  | 'library'
  | 'wishlist'
  | 'play'
  | 'notfound';

export interface Route {
  name: RouteName;
  slug?: string;
  path: string;
}

/** Parse "#/genre/strategy", "#/game/hexgl" or "/play/mindustry" into a route. */
export function parsePath(input: string): Route {
  const path = input.replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!path) return { name: 'discover', path: '/' };
  const [head, second] = path.split('/');
  switch (head) {
    case 'games':
      return { name: 'games', path };
    case 'new':
      return { name: 'new', path };
    case 'genres':
      return { name: 'genres', path };
    case 'genre':
      if (second) return { name: 'genre', slug: decodeURIComponent(second), path };
      return { name: 'genres', path: 'genres' };
    case 'about':
      return { name: 'about', path };
    case 'suggest':
      return { name: 'suggest', path };
    case 'library':
      return { name: 'library', path };
    case 'wishlist':
      return { name: 'wishlist', path };
    // A game has one URL. /game/<slug> is the name the front door uses, and
    // /play/<slug> is the older link, so both open the same page.
    case 'game':
    case 'play':
      if (second) return { name: 'play', slug: decodeURIComponent(second), path: `play/${second}` };
      return { name: 'notfound', path };
    default:
      return { name: 'notfound', path };
  }
}

export function href(path: string): string {
  return `#${path.startsWith('/') ? path : `/${path}`}`;
}

export function navigate(path: string): void {
  const target = href(path);
  if (window.location.hash !== target) window.location.hash = target;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parsePath(window.location.hash));
  const last = useRef<Route>(route);

  useEffect(() => {
    const onHashChange = () => setRoute(parsePath(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const previous = last.current;
    if (previous.path !== route.path) {
      rememberScroll(previous.path, window.scrollY);
      last.current = route;
    }

    const mark = savedScroll(route.path);
    if (mark === null) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }

    // The grid is windowed, so the page grows as rows come back. Try a few
    // frames until the browser can actually reach the stored position.
    let frame = 0;
    let tries = 0;
    const step = () => {
      window.scrollTo({ top: mark, left: 0, behavior: 'instant' as ScrollBehavior });
      tries += 1;
      if (tries < 8 && Math.abs(window.scrollY - mark) > 2) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [route.path]);

  return route;
}
