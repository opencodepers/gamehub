import { GameGrid } from '../components/GameGrid';
import { collectionBySlug, collectionGames, collections, describeRule } from '../lib/collections';
import { href } from '../lib/router';
import { NotFoundPage } from './NotFoundPage';

export function CollectionDetailPage({ slug }: { slug: string }) {
  const collection = collectionBySlug(slug);

  if (!collection) return <NotFoundPage />;

  const list = collectionGames(collection);
  const others = collections.filter((other) => other.slug !== collection.slug);

  return (
    <>
      <a className="back-link" href={href('/')}>
        ← Discover
      </a>

      <div className="page-head">
        <div>
          <p className="label">Collection</p>
          <h1 className="page-title">{collection.title}</h1>
          <p className="page-sub">{collection.why}</p>
        </div>
        <span className="page-sub">
          {list.length} {list.length === 1 ? 'game' : 'games'}
        </span>
      </div>

      <p className="collection-rule">
        <span className="label">How it is picked</span> {describeRule(collection.rule)}. It comes from the catalogue
        data, so a game joins on the next build if it fits.
      </p>

      <GameGrid games={list} emptyText="Nothing in the catalogue fits this rule yet." />

      <section className="game-collections" aria-labelledby="other-collections">
        <h2 className="game-section-title" id="other-collections">
          Other collections
        </h2>
        <div className="tag-cloud">
          {others.map((other) => (
            <a key={other.slug} className="chip" href={href(`/collection/${other.slug}`)}>
              {other.title}
              <span className="count">{collectionGames(other).length}</span>
            </a>
          ))}
        </div>
      </section>
    </>
  );
}
