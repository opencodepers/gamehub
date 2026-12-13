import { collectionGames, collections } from '../lib/collections';
import { href } from '../lib/router';
import { useCatalogue } from '../hooks/useCatalogue';
import { GameCard } from './GameCard';

/** A rule needs at least this many games to earn its own row. */
const MIN_GAMES = 3;

export function CollectionRows() {
  // The first slice is all that is here at first paint. Re-render when the
  // full catalogue lands, so a row shows its real count and a full run of cards.
  useCatalogue();

  const rows = collections
    .map((collection) => ({ collection, all: collectionGames(collection) }))
    .filter((row) => row.all.length >= MIN_GAMES);

  return (
    <div className="collections">
      {rows.map(({ collection, all }) => {
        const id = `collection-${collection.slug}`;
        return (
          <section className="collection-row" key={collection.slug} aria-labelledby={id}>
            <div className="row-head">
              <div>
                <h2 className="row-title" id={id}>
                  {collection.title}
                </h2>
                <p className="row-why">{collection.why}</p>
              </div>
              <a className="row-more" href={href(`/collection/${collection.slug}`)}>
                See all {all.length}
              </a>
            </div>
            <div className="row-scroller">
              {all.slice(0, 10).map((game) => (
                <GameCard key={game.slug} game={game} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
