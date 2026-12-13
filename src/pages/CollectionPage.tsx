import { GameGrid } from '../components/GameGrid';
import { gamesBySlugs } from '../lib/catalogue';
import { href } from '../lib/router';
import { useCollection } from '../collection';

export function CollectionPage({ kind }: { kind: 'library' | 'wishlist' }) {
  const { library, wishlist } = useCollection();
  const slugs = kind === 'library' ? library : wishlist;
  const list = gamesBySlugs(slugs);
  const isLibrary = kind === 'library';
  const sub =
    list.length === 0
      ? isLibrary
        ? 'Games you have started. Saved in this browser only.'
        : 'Games you hearted. Saved in this browser only.'
      : `${list.length} ${list.length === 1 ? 'game' : 'games'}, saved in this browser only.`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{isLibrary ? 'Library' : 'Wishlist'}</h1>
          <p className="page-sub">{sub}</p>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="empty">
          <h2>{isLibrary ? 'Your library is empty' : 'No hearts yet'}</h2>
          <p>
            {isLibrary
              ? 'Open any game and it lands here, so you can find it again without a search.'
              : 'Press the heart on a card to keep a game here. No account needed.'}
          </p>
          <a className="btn btn-primary" href={href('/games')}>
            Browse the catalogue
          </a>
        </div>
      ) : (
        <GameGrid games={list} />
      )}
    </>
  );
}
