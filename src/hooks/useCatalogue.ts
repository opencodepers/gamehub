import { useSyncExternalStore } from 'react';
import { catalogueVersion, subscribeCatalogue } from '../lib/catalogue';

/**
 * Re-renders the caller when the rest of the catalogue lands. Returned value is
 * a version number, so a page can put it in a `useMemo` dependency list.
 */
export function useCatalogue(): number {
  return useSyncExternalStore(subscribeCatalogue, catalogueVersion, catalogueVersion);
}
