import { useSyncExternalStore } from 'react';
import { catalogueVersion, subscribeCatalogue } from './catalog';

/** Re-renders the caller whenever the catalogue is replaced; returns its version. */
export function useCatalogueVersion() {
  return useSyncExternalStore(subscribeCatalogue, catalogueVersion, catalogueVersion);
}
