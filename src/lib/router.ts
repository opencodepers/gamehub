import { useEffect, useRef, useState } from 'react';
import { rememberScroll, savedScroll } from './scroll';

export type RouteName =
  | 'discover'
  | 'games'
  | 'new'
  | 'genres'
  | 'genre'
  | 'collection'
  | 'about'
  | 'suggest'
  | 'library'
  | 'wishlist'
  | 'play'
  | 'notfound';

export interface Route {
  name: RouteName;
  slug?: string;
  /** The path without its query, e.g. "games". Used as the scroll key. */
  path: string;
  /** Everything after the "?" in the address bar, so a link can keep it. */
  query: URLSearchParams;
}

type Match = Omit<Route, 'query'>;

function matchPath(path: string): Match {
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
    case 'collection':
      if (second) return { name: 'collection', slug: decodeURIComponent(second), path };
      return { name: 'notfound', path };
    // Collections live under /collection, so an old /collections link still works.
    case 'collections':
      return { name: 'discover', path: '/' };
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

/**
 * Parse "#/genre/strategy?sort=az", "#/games?q=kart&genre=Racing" or
 * "/play/mindustry" into a route.
 */
export function parsePath(input: string): Route {
  const raw = input.replace(/^#/, '').replace(/^\/+/, '');
  const cut = raw.indexOf('?');
  const query = new URLSearchParams(cut < 0 ? '' : raw.slice(cut + 1));
  const path = (cut < 0 ? raw : raw.slice(0, cut)).replace(/\/+$/, '');
  return { ...matchPath(path), query };
}

export function href(path: string): string {
  return `#${path.startsWith('/') ? path : `/${path}`}`;
}

export function navigate(path: string): void {
  const target = href(path);
  if (window.location.hash !== target) window.location.hash = target;
}

/**
 * Write a path, query included, to the address bar. A normal write adds a
 * history entry, so Back and Forward step through the filter states the reader
 * visited. `replace` swaps the current entry, which is what a half-typed
 * search word should do.
 */
export function setHash(path: string, options: { replace?: boolean } = {}): void {
  const target = href(path);
  if (window.location.hash === target) return;
  if (options.replace) window.history.replaceState(null, '', target);
  else window.history.pushState(null, '', target);
  // Neither pushState nor replaceState fires hashchange, so the router is told
  // about the new address by hand.
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parsePath(window.location.hash));
  const path = useRef(route.path);

  useEffect(() => {
    const onHashChange = () => setRoute(parsePath(window.location.hash));
    const onPopState = () => setRoute(parsePath(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    path.current = route.path;
    // The browser can move the page before this effect runs, so the position
    // is kept up to date while the reader scrolls, not read at the last moment.
    let frame = 0;
    let restoring = false;
    // A page can take a moment to reach its full height, because the grid is
    // windowed. Ignore the scrolls it makes while it settles, or the stored
    // mark becomes that short height instead of where the reader was.
    const settleUntil = performance.now() + 1600;
    const onScroll = () => {
      if (restoring || frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!restoring && performance.now() > settleUntil) rememberScroll(path.current, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const mark = savedScroll(route.path);
    if (mark === null || mark < 120) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } else {
      // The grid is windowed, so the page grows as rows come back. Try a few
      // frames until the browser can actually reach the stored position.
      restoring = true;
      const started = performance.now();
      let timer = 0;
      const step = () => {
        window.scrollTo({ top: mark, left: 0, behavior: 'instant' as ScrollBehavior });
        const reached = Math.abs(window.scrollY - mark) <= 2;
        if (reached) {
          restoring = false;
          return;
        }
        // The windowed grid grows after the first paint, so keep asking for
        // the same place until the page is tall enough to hold it.
        if (performance.now() - started > 2400) {
          restoring = false;
          rememberScroll(route.path, mark);
          return;
        }
        timer = window.setTimeout(step, 80);
      };
      timer = window.setTimeout(step, 60);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('scroll', onScroll);
      };
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [route.path]);

  return route;
}
