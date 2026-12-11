import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LIBRARY_KEY, WISHLIST_KEY, readList, toggleSlug, writeList } from './lib/storage';

interface CollectionValue {
  library: string[];
  wishlist: string[];
  toggleWish: (slug: string) => void;
  rememberPlayed: (slug: string) => void;
  isWished: (slug: string) => boolean;
  isPlayed: (slug: string) => boolean;
}

const CollectionContext = createContext<CollectionValue | null>(null);

export function CollectionProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<string[]>(() => readList(LIBRARY_KEY));
  const [wishlist, setWishlist] = useState<string[]>(() => readList(WISHLIST_KEY));

  useEffect(() => {
    writeList(LIBRARY_KEY, library);
  }, [library]);

  useEffect(() => {
    writeList(WISHLIST_KEY, wishlist);
  }, [wishlist]);

  const toggleWish = useCallback((slug: string) => {
    setWishlist((current) => toggleSlug(current, slug));
  }, []);

  const rememberPlayed = useCallback((slug: string) => {
    setLibrary((current) => (current.includes(slug) ? current : [slug, ...current]));
  }, []);

  const value = useMemo<CollectionValue>(
    () => ({
      library,
      wishlist,
      toggleWish,
      rememberPlayed,
      isWished: (slug: string) => wishlist.includes(slug),
      isPlayed: (slug: string) => library.includes(slug),
    }),
    [library, wishlist, toggleWish, rememberPlayed],
  );

  return <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>;
}

export function useCollection(): CollectionValue {
  const value = useContext(CollectionContext);
  if (!value) throw new Error('useCollection must be used inside CollectionProvider');
  return value;
}
