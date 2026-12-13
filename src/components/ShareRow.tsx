import { useEffect, useState } from 'react';
import type { Game } from '../types';

/** The address of a game page, ready to paste into a message. */
export function gameLink(slug: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}#/play/${slug}`;
}

/** Older browsers have no clipboard promise, so the old selection trick is kept. */
function legacyCopy(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

type Copied = 'idle' | 'done' | 'failed';

export function ShareRow({ game }: { game: Game }) {
  const [copied, setCopied] = useState<Copied>('idle');

  useEffect(() => {
    if (copied === 'idle') return;
    const timer = window.setTimeout(() => setCopied('idle'), 2400);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    const link = gameLink(game.slug);
    try {
      await navigator.clipboard.writeText(link);
      setCopied('done');
      return;
    } catch {
      setCopied(legacyCopy(link) ? 'done' : 'failed');
    }
  };

  return (
    <div className="game-share">
      <button type="button" className="btn game-share-btn" onClick={copy}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M6.5 9.5a2.5 2.5 0 0 1 0-3.5l2-2a2.5 2.5 0 0 1 3.5 3.5l-1 1-1-1 1-1a1 1 0 0 0-1.5-1.5l-2 2a1 1 0 0 0 0 1.5l-1 1zm3 1a2.5 2.5 0 0 1-3.5 0 2.5 2.5 0 0 1 0-3.5l1-1 1 1-1 1a1 1 0 0 0 1.5 1.5l2-2a1 1 0 0 0 0-1.5l1-1a2.5 2.5 0 0 1 0 3.5l-2 2z" />
        </svg>
        {copied === 'done' ? 'Link copied' : 'Copy link'}
      </button>
      <span className="game-share-link">#/play/{game.slug}</span>
      <span className="game-share-note" aria-live="polite">
        {copied === 'failed'
          ? 'The browser would not copy. Select the link and copy it by hand.'
          : 'A game page link opens this game, its tags and four games like it.'}
      </span>
    </div>
  );
}
