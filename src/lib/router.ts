import { useEffect, useState } from 'react';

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

/** Parse "#/genre/strategy" or "/play/mindustry" into a route. */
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
    case 'play':
      if (second) return { name: 'play', slug: decodeURIComponent(second), path };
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

  useEffect(() => {
    const onHashChange = () => setRoute(parsePath(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [route.path]);

  return route;
}
