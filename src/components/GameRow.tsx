import { useRef } from 'react';
import type { GameRow as Row } from '../lib/discover';
import { href } from '../lib/router';
import { GameTile } from './GameTile';

/**
 * One curated row. It scrolls sideways with the wheel, a trackpad or a drag,
 * and the arrows move it a page at a time for a mouse alone.
 */
export function GameRow({ row }: { row: Row }) {
  const scroller = useRef<HTMLDivElement>(null);

  const nudge = (direction: 1 | -1) => {
    const node = scroller.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(240, node.clientWidth * 0.8), behavior: 'smooth' });
  };

  return (
    <section className="row" aria-labelledby={`row-${row.id}`}>
      <div className="row-head">
        <div>
          <h2 className="row-title" id={`row-${row.id}`}>
            {row.title}
          </h2>
          <p className="row-why">{row.why}</p>
        </div>
        <div className="row-tools">
          {row.id === 'new' && (
            <a className="row-more" href={href('/new')}>
              See all
            </a>
          )}
          <button type="button" className="row-arrow" onClick={() => nudge(-1)} aria-label={`Scroll ${row.title} left`}>
            ←
          </button>
          <button type="button" className="row-arrow" onClick={() => nudge(1)} aria-label={`Scroll ${row.title} right`}>
            →
          </button>
        </div>
      </div>
      <div className="row-scroller" ref={scroller}>
        {row.games.map((game) => (
          <GameTile key={game.slug} game={game} />
        ))}
      </div>
    </section>
  );
}
