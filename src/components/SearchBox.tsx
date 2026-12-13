import { useEffect, useMemo, useRef, useState } from 'react';
import { games, loadCatalogue, shotUrl } from '../lib/catalogue';
import { navigate } from '../lib/router';
import { searchGames } from '../lib/search';
import { useCatalogue } from '../hooks/useCatalogue';

const MAX_RESULTS = 8;

export function SearchBox() {
  // A search has to look at every game, not just the first slice.
  const version = useCatalogue();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const listId = 'search-results';

  const hits = useMemo(() => searchGames(games, query), [query, version]);
  const results = hits.slice(0, MAX_RESULTS);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
        return;
      }
      // A bare slash is the quick way in, unless the reader is already typing.
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query]);

  const openGame = (slug: string) => {
    setOpen(false);
    setQuery('');
    input.current?.blur();
    navigate(`/play/${slug}`);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setQuery('');
      setOpen(false);
      return;
    }
    if (!open || results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => (current + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => (current - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      openGame(results[active].game.slug);
    }
  };

  const showPanel = open && query.trim().length > 0;

  return (
    <div className="search">
      <div className="search-box">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#8C9A93" strokeWidth="1.6" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14 14" />
        </svg>
        <input
          ref={input}
          type="search"
          value={query}
          placeholder="Search games, genres, tags…"
          aria-label="Search games"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && results[active] ? `hit-${results[active].game.slug}` : undefined}
          onChange={(event) => {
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
        <kbd className="kbd">/</kbd>
      </div>

      {showPanel && (
        <div className="search-panel" role="listbox" id={listId} aria-label="Search results">
          <div className="search-head">
            <span>
              {hits.length} {hits.length === 1 ? 'game' : 'games'}
            </span>
            <span>Enter opens</span>
          </div>
          {results.length === 0 && (
            <p className="search-empty">No game matches “{query}”. Try a genre like “shooter”, or clear the box.</p>
          )}
          {results.map((hit, index) => (
            <a
              key={hit.game.slug}
              id={`hit-${hit.game.slug}`}
              className="result"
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
              <img src={shotUrl(hit.game)} alt="" loading="lazy" width={58} height={33} />
              <span>
                <span className="result-title">{hit.game.title}</span>
                <span className="result-meta">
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
