import type { Game } from '../types';
import { useVirtualGrid } from '../hooks/useVirtualGrid';
import { GameCard } from './GameCard';

interface Props {
  games: Game[];
  emptyText?: string;
}

/**
 * Windowed grid. Only the cards near the viewport are mounted, so 500 games
 * cost about the same DOM as 20.
 */
export function GameGrid({ games, emptyText = 'No games match those filters.' }: Props) {
  const { visible, containerRef, padTop, padBottom, first, shown, total } = useVirtualGrid(games);
  // The grid can sit below the fold, so no row is in view yet. Say so plainly
  // instead of printing a range that runs backwards.
  const inView = shown > 0;
  const last = Math.max(first, Math.min(first + shown - 1, total));

  if (games.length === 0) {
    return (
      <div className="empty">
        <h2>Nothing here yet</h2>
        <p>{emptyText}</p>
      </div>
    );
  }

  return (
    <>
      <div className="grid-window" ref={containerRef}>
        <div className="grid-pad" style={{ height: padTop }} aria-hidden="true" />
        <div className="grid">
          {visible.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
        <div className="grid-pad" style={{ height: padBottom }} aria-hidden="true" />
      </div>
      <p className="end-note" aria-live="polite">
        {total} games · {inView ? `showing ${first}–${last}` : 'scroll to the first one'}
        {padBottom > 0 ? ' · scroll for more' : ' · that is all of them'}
      </p>
    </>
  );
}
