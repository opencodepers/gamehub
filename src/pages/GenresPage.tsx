import { useMemo, useState } from 'react';
import { GameCard } from '../components/GameCard';
import { games } from '../lib/catalogue';
import { listGenres } from '../lib/filters';
import { href } from '../lib/router';

export function GenresPage() {
  const genres = useMemo(() => listGenres(games), []);
  const [open, setOpen] = useState<string>(genres[0]?.name ?? '');
  const current = genres.find((genre) => genre.name === open) ?? genres[0];
  const list = games.filter((game) => game.genre === current?.name);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Genres</h1>
          <p className="page-sub">Pick a lane. Every genre is one click from a game.</p>
        </div>
        <span className="page-sub">{genres.length} genres</span>
      </div>

      <div className="filters" role="group" aria-label="Genres">
        {genres.map((genre) => (
          <button
            key={genre.name}
            type="button"
            className="chip"
            aria-pressed={genre.name === current?.name}
            onClick={() => setOpen(genre.name)}
          >
            {genre.name}
            <span className="count">{genre.count}</span>
          </button>
        ))}
      </div>

      <div className="page-head">
        <div>
          <h2 className="page-title">{current?.name}</h2>
          <p className="page-sub">
            {list.length} games · <a href={href('/games')}>browse all</a>
          </p>
        </div>
      </div>

      <div className="grid">
        {list.slice(0, 12).map((game) => (
          <GameCard key={game.slug} game={game} />
        ))}
      </div>
    </>
  );
}
