import { gameBySlug } from './catalogue';
import { collectionBySlug } from './collections';
import type { Route } from './router';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from './site';
import type { Game } from '../types';

export interface PageMeta {
  title: string;
  description: string;
  /** Absolute image address, because a shared link is read away from the site. */
  image: string;
  /** Absolute page address, used for og:url and the canonical tag. */
  url: string;
}

const DEFAULT_IMAGE = `${SITE_URL}/favicon.svg`;

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.append(tag);
  }
  tag.setAttribute('content', content);
}

function setLink(rel: string, value: string): void {
  let tag = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!tag) {
    tag = document.createElement('link');
    tag.rel = rel;
    document.head.append(tag);
  }
  tag.href = value;
}

/** Write one page's tags into the document head. */
export function applyMeta(meta: PageMeta): void {
  document.title = meta.title;
  setMeta('name', 'description', meta.description);
  setMeta('property', 'og:title', meta.title);
  setMeta('property', 'og:description', meta.description);
  setMeta('property', 'og:type', 'website');
  setMeta('property', 'og:url', meta.url);
  setMeta('property', 'og:image', meta.image);
  setMeta('property', 'og:image:alt', `Card for ${meta.title}`);
  setMeta('property', 'og:site_name', SITE_NAME);
  setMeta('name', 'twitter:card', 'summary_large_image');
  setMeta('name', 'twitter:title', meta.title);
  setMeta('name', 'twitter:description', meta.description);
  setMeta('name', 'twitter:image', meta.image);
  setLink('canonical', meta.url);
}

/** Meta for one game: its title, its pitch and its own card image. */
export function gameMeta(game: Game): PageMeta {
  return {
    title: `${game.title} — ${game.genre} game on ${SITE_NAME}`,
    description: game.pitch,
    image: `${SITE_URL}/${game.thumbnail.replace(/^\/+/, '')}`,
    url: `${SITE_URL}/game/${game.slug}`,
  };
}

/** Meta for every other page, so a shared link always says something. */
export function pageMeta(route: Route): PageMeta {
  const plain = (title: string, description: string, path: string): PageMeta => ({
    title,
    description,
    image: DEFAULT_IMAGE,
    url: `${SITE_URL}${path}`,
  });

  switch (route.name) {
    case 'play': {
      const game = route.slug ? gameBySlug.get(route.slug) : undefined;
      return game ? gameMeta(game) : plain(`Game not found — ${SITE_NAME}`, SITE_DESCRIPTION, '/game');
    }
    case 'games':
      return plain(
        `All ${SITE_NAME} games`,
        'Every free, open-source game in the catalogue. Filter by genre, search it, sort it, and share the link.',
        '/games',
      );
    case 'new':
      return plain(
        `New this week — ${SITE_NAME}`,
        'The open-source games that joined the catalogue in the last seven days.',
        '/new',
      );
    case 'genres':
      return plain(`Genres — ${SITE_NAME}`, 'Browse the catalogue by genre.', '/genres');
    case 'collection': {
      const collection = route.slug ? collectionBySlug(route.slug) : undefined;
      if (!collection) return plain(`Collection not found — ${SITE_NAME}`, SITE_DESCRIPTION, '/');
      return {
        title: `${collection.title} — ${SITE_NAME} collection`,
        description: collection.why,
        image: DEFAULT_IMAGE,
        url: `${SITE_URL}/collection/${collection.slug}`,
      };
    }
    case 'genre':
      return plain(
        `${route.slug ?? 'genres'} games — ${SITE_NAME}`,
        `Open-source ${route.slug ?? ''} games that run in a browser tab.`,
        `/genre/${route.slug ?? ''}`,
      );
    case 'about':
      return plain(`About — ${SITE_NAME}`, 'How the catalogue is built, where the screenshots come from and who made each game.', '/about');
    case 'suggest':
      return plain(`Suggest a game — ${SITE_NAME}`, 'Send in an open-source game that should be in the catalogue.', '/suggest');
    case 'library':
      return plain(`Your library — ${SITE_NAME}`, 'The games you keep in this browser.', '/library');
    case 'wishlist':
      return plain(`Your wishlist — ${SITE_NAME}`, 'The games you saved for later in this browser.', '/wishlist');
    case 'notfound':
      return plain(`Page not found — ${SITE_NAME}`, 'That address does not match a page in the catalogue.', '/');
    default:
      return plain(
        `${SITE_NAME} — play free open-source games in your browser`,
        SITE_DESCRIPTION,
        '/',
      );
  }
}
