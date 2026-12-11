import type { Game } from '../types';
import { useInfiniteList } from '../hooks/useInfiniteList';
import { GameCard } from './GameCard';

interface Props {
  games: Game[];
  pageSize?: number;
  emptyText?: string;
}

export function GameGrid({ games, pageSize, emptyText = 'No games match those filters.' }: Props) {
  const { visible, hasMore, loading, sentinelRef } = useInfiniteList(games, pageSize);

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
      <div className="grid">
        {visible.map((game) => (
          <GameCard key={game.slug} game={game} />
        ))}
      </div>

      {hasMore && (
        <>
          <div ref={sentinelRef} className="sentinel" aria-hidden="true" />
          <div className="loading-row" aria-hidden="true">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <p className="end-note" aria-live="polite">
            {loading ? 'Loading more games…' : `${games.length - visible.length} more games below`}
          </p>
        </>
      )}

      {!hasMore && (
        <p className="end-note">That is all {games.length} games for now. More arrive every week.</p>
      )}
    </>
  );
}
