import { useMemo, useRef, useState } from 'react';
import { games, loadCatalogue, shotUrl } from '../lib/catalogue';
import { navigate } from '../lib/router';
import { searchGames } from '../lib/search';
import { useCatalogue } from '../hooks/useCatalogue';

const MAX = 8;

/** The big search on the front door. Enter opens the top hit. */
export function HomeSearch() {
  const version = useCatalogue();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => searchGames(games, query).slice(0, MAX), [query, version]);
  const show = open && query.trim().length > 0;

  const openGame = (slug: string) => {
    setOpen(false);
    setQuery('');
    navigate(`/play/${slug}`);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setQuery('');
      setOpen(false);
      return;
    }
    if (!show || hits.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => (current + 1) % hits.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => (current - 1 + hits.length) % hits.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      openGame(hits[active].game.slug);
    }
  };

  return (
    <div className="home-search">
      <span className="home-search-icon" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14 14" />
        </svg>
      </span>
      <input
        ref={input}
        type="search"
        value={query}
        placeholder="Search the catalogue — try “tower” or “pixel”"
        aria-label="Search games"
        role="combobox"
        aria-expanded={show}
        aria-controls="home-hits"
        aria-autocomplete="list"
        aria-activedescendant={show && hits[active] ? `home-hit-${hits[active].game.slug}` : undefined}
        onChange={(event) => {
          setActive(0);
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          void loadCatalogue();
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {show && (
        <div className="home-hits" role="listbox" id="home-hits" aria-label="Search results">
          {hits.length === 0 && <p className="home-hits-empty">No game matches “{query}”. Try a genre, like “puzzle”.</p>}
          {hits.map((hit, index) => (
            <a
              key={hit.game.slug}
              id={`home-hit-${hit.game.slug}`}
              className="home-hit"
              role="option"
              aria-selected={index === active}
              data-active={index === active}
              href={`#/play/${hit.game.slug}`}
              onMouseEnter={() => setActive(index)}
              onClick={(event) => {
                event.preventDefault();
                openGame(hit.game.slug);
              }}
            >
              <img src={shotUrl(hit.game)} alt="" loading="lazy" width={56} height={32} />
              <span>
                <span className="home-hit-title">{hit.game.title}</span>
                <span className="home-hit-meta">
                  {hit.game.genre} · {hit.game.year}
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
