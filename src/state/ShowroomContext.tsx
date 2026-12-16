import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { CategoryId } from '../types';

interface ShowroomValue {
  /** null = overview of the whole showroom */
  category: CategoryId | null;
  productIndex: number;
  selectCategory: (c: CategoryId | null) => void;
  setProductIndex: (i: number) => void;
  /** Scroll back to the showroom and focus a collection (used by other sections). */
  visitCategory: (c: CategoryId) => void;
  /** Piece currently shown on the model photo (camera moves to the model). */
  wearId: string | null;
  setWearId: (id: string | null) => void;
  /** Product shown in the detail view (hash route #/product/:id). */
  detailId: string | null;
  openDetail: (id: string) => void;
  closeDetail: () => void;
}

const Ctx = createContext<ShowroomValue | null>(null);

const readHash = () => {
  const m = window.location.hash.match(/^#\/product\/([\w-]+)/);
  return m ? m[1] : null;
};

export function ShowroomProvider({ children }: { children: ReactNode }) {
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [productIndex, setProductIndex] = useState(0);
  const [wearId, setWearId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(readHash);

  useEffect(() => {
    const onHash = () => setDetailId(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const selectCategory = useCallback((c: CategoryId | null) => {
    setCategory(c);
    setProductIndex(0);
    setWearId(null);
  }, []);

  const visitCategory = useCallback(
    (c: CategoryId) => {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      document.getElementById('showroom')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      window.setTimeout(() => selectCategory(c), reduce ? 0 : 450);
    },
    [selectCategory],
  );

  const openDetail = useCallback((id: string) => {
    window.location.hash = `/product/${id}`;
  }, []);
  const closeDetail = useCallback(() => {
    if (readHash()) {
      history.pushState('', document.title, window.location.pathname + window.location.search);
    }
    setDetailId(null);
  }, []);

  const value = useMemo(
    () => ({ category, productIndex, selectCategory, setProductIndex, visitCategory, wearId, setWearId, detailId, openDetail, closeDetail }),
    [category, productIndex, selectCategory, visitCategory, wearId, detailId, openDetail, closeDetail],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useShowroom() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useShowroom must be used inside ShowroomProvider');
  return ctx;
}
