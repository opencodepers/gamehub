import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Options {
  /** How many rows to render outside the viewport on each side. */
  overscan?: number;
}

interface Result<T> {
  visible: T[];
  containerRef: React.RefObject<HTMLDivElement>;
  /** Height in pixels of the rows above the window. */
  padTop: number;
  /** Height in pixels of the rows below the window. */
  padBottom: number;
  first: number;
  shown: number;
  total: number;
}

const GAP = 16;
const MIN_CARD = 64;

/**
 * Window renderer for a long grid. Only the rows near the viewport are in the
 * DOM; the two spacers above and below keep the page height and the scroll
 * position exactly as they were.
 */
export function useVirtualGrid<T>(items: T[], { overscan = 1 }: Options = {}): Result<T> {
  const containerRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(4);
  const [rowHeight, setRowHeight] = useState(0);
  const [range, setRange] = useState({ start: 0, end: 24 });

  const measure = useCallback(() => {
    const node = containerRef.current;
    if (!node) return;
    const width = node.clientWidth;
    // Read the real track count, so the window and the CSS grid break at
    // exactly the same widths.
    const grid = node.querySelector<HTMLElement>('.grid');
    const tracks = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    const cols = tracks > 0 ? tracks : width >= 1200 ? 4 : width >= 700 ? 2 : 1;
    setColumns(cols);

    const card = node.querySelector<HTMLElement>('.card');
    const cardHeight = card ? card.getBoundingClientRect().height : 0;
    setRowHeight(cardHeight > MIN_CARD ? cardHeight + GAP : 0);
  }, []);

  useLayoutEffect(() => {
    measure();
    const node = containerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure, items.length]);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      const node = containerRef.current;
      if (!node) return;
      const top = node.getBoundingClientRect().top + window.scrollY;
      const height = window.innerHeight;
      const row = rowHeight || 280;
      const rows = Math.ceil(items.length / columns);
      const first = Math.max(0, Math.floor((window.scrollY - top) / row));
      const last = Math.ceil((window.scrollY + height - top) / row);
      setRange({
        start: Math.min(rows, Math.max(0, first - overscan)),
        end: Math.min(rows, Math.max(0, last + overscan)),
      });
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [columns, rowHeight, items.length, overscan]);

  const rows = Math.ceil(items.length / columns);
  const start = Math.min(range.start, Math.max(0, rows - 1));
  const end = Math.min(range.end, rows);

  const pitch = rowHeight || 280;

  return {
    visible: items.slice(start * columns, end * columns),
    containerRef,
    padTop: start * pitch,
    padBottom: Math.max(0, (rows - end) * pitch),
    first: start * columns + 1,
    shown: Math.max(0, end - start) * columns,
    total: items.length,
  };
}
