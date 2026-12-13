import { collectionGames, collections } from '../lib/collections';
import { href } from '../lib/router';
import { GameCard } from './GameCard';

/** How many cards a row shows before "See all" takes over. */
const PER_ROW = 5;

export function CollectionRows() {
  return (
    <div className="collections">
      {collections.map((collection) => {
        const all = collectionGames(collection);
        const shown = all.slice(0, PER_ROW);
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
            <div className="collection-grid">
              {shown.map((game) => (
                <GameCard key={game.slug} game={game} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
