import { useCallback, useEffect, useRef, useState } from 'react';

const PAGE_SIZE = 24;

export interface InfiniteList<T> {
  visible: T[];
  hasMore: boolean;
  loading: boolean;
  sentinelRef: (node: HTMLDivElement | null) => void;
}

/**
 * Reveals items in batches of 24 as the sentinel scrolls into view.
 * The short delay keeps the loading row visible without blocking the page.
 */
export function useInfiniteList<T>(items: T[], pageSize = PAGE_SIZE): InfiniteList<T> {
  const [count, setCount] = useState(pageSize);
  const [loading, setLoading] = useState(false);
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setCount(pageSize);
    setLoading(false);
  }, [items, pageSize]);

  const hasMore = count < items.length;

  const loadMore = useCallback(() => {
    if (timer.current !== null) return;
    setLoading(true);
    timer.current = window.setTimeout(() => {
      setCount((current) => Math.min(current + pageSize, items.length));
      setLoading(false);
      timer.current = null;
    }, 320);
  }, [items.length, pageSize]);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
  }, []);

  useEffect(() => {
    if (!node || !hasMore) return;
    if (typeof IntersectionObserver === 'undefined') {
      setCount(items.length);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, hasMore, loadMore, items.length]);

  const sentinelRef = useCallback((next: HTMLDivElement | null) => setNode(next), []);

  return { visible: items.slice(0, count), hasMore, loading, sentinelRef };
}
