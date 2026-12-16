import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { BagLine } from '../types';
import { getProduct } from '../data/catalog';
import { safeStorage } from '../utils/format';
import { bagReducer, isLook, sanitizeBag } from './bagReducer';
import { FAV_EVENT, pushWishlist, startCustomerSync } from '../account/sync';

import { BAG_KEY } from '../checkout/bag';
const FAV_KEY = 'ai-favourites-v1';

function load<T>(key: string, fallback: T): T {
  const s = safeStorage('local');
  if (!s) return fallback;
  try {
    const v = s.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function loadBag(): BagLine[] {
  return sanitizeBag(load<unknown>(BAG_KEY, []), (id) => !!getProduct(id));
}

function loadFavourites(): string[] {
  const v = load<unknown>(FAV_KEY, []);
  return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && !!getProduct(id)) : [];
}

export interface FlyRequest {
  id: number;
  image: string;
  from: DOMRect;
  to: DOMRect;
}

interface StoreValue {
  lines: BagLine[];
  count: number;
  subtotal: number;
  add: (productId: string, sourceEl?: HTMLElement | null, quantity?: number) => void;
  /** adds several pieces as one "look" entry */
  addLook: (name: string, productIds: string[]) => void;
  /** key = product id for single pieces, look id for looks */
  setQty: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  moveToBag: (productId: string) => void;
  wishlistOpen: boolean;
  setWishlistOpen: (v: boolean) => void;
  bagOpen: boolean;
  openBag: () => void;
  closeBag: () => void;
  favourites: string[];
  toggleFavourite: (productId: string) => void;
  isFavourite: (productId: string) => boolean;
  flight: FlyRequest | null;
  finishFlight: () => void;
  bagIconRef: React.RefObject<HTMLButtonElement | null>;
  bump: number;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lines, dispatch] = useReducer(bagReducer, undefined, loadBag);
  const [favourites, setFavourites] = useState<string[]>(loadFavourites);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [flight, setFlight] = useState<FlyRequest | null>(null);
  const [bump, setBump] = useState(0);
  const bagIconRef = useRef<HTMLButtonElement | null>(null);
  const pending = useRef<{ id: string; qty: number } | null>(null);

  useEffect(() => {
    safeStorage('local')?.setItem(BAG_KEY, JSON.stringify(lines));
  }, [lines]);
  const fromAccount = useRef(false);
  useEffect(() => {
    safeStorage('local')?.setItem(FAV_KEY, JSON.stringify(favourites));
    // changes made here go to the customer's account; changes that came from it do not bounce back
    if (fromAccount.current) fromAccount.current = false;
    else pushWishlist(favourites);
  }, [favourites]);
  useEffect(() => {
    startCustomerSync();
    const on = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail.filter((id) => !!getProduct(id));
      fromAccount.current = true;
      setFavourites(ids);
    };
    window.addEventListener(FAV_EVENT, on);
    return () => window.removeEventListener(FAV_EVENT, on);
  }, []);

  const commitAdd = useCallback((productId: string, quantity = 1) => {
    dispatch({ type: 'add', productId, quantity });
    setBump((b) => b + 1);
    setBagOpen(true);
  }, []);

  const add = useCallback(
    (productId: string, sourceEl?: HTMLElement | null, quantity = 1) => {
      const product = getProduct(productId);
      if (!product || product.stock === 'out_of_stock') return;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (sourceEl && !reduce && bagIconRef.current) {
        pending.current = { id: productId, qty: quantity };
        setFlight({ id: Date.now(), image: product.cutout, from: sourceEl.getBoundingClientRect(), to: bagIconRef.current.getBoundingClientRect() });
      } else {
        commitAdd(productId, quantity);
      }
    },
    [commitAdd],
  );

  const finishFlight = useCallback(() => {
    setFlight(null);
    if (pending.current) {
      commitAdd(pending.current.id, pending.current.qty);
      pending.current = null;
    }
  }, [commitAdd]);

  const value = useMemo<StoreValue>(() => {
    const linePrice = (l: BagLine) =>
      isLook(l) ? l.productIds.reduce((t, id) => t + (getProduct(id)?.price ?? 0), 0) : getProduct(l.productId)?.price ?? 0;
    const count = lines.reduce((n, l) => n + l.quantity * (isLook(l) ? l.productIds.length : 1), 0);
    const subtotal = lines.reduce((n, l) => n + linePrice(l) * l.quantity, 0);
    return {
      lines,
      count,
      subtotal,
      add,
      addLook: (name, productIds) => {
        const ids = productIds.filter((id) => getProduct(id) && getProduct(id)!.stock !== 'out_of_stock');
        if (!ids.length) return;
        dispatch({ type: 'addLook', name, productIds: ids });
        setBump((b) => b + 1);
        setBagOpen(true);
      },
      setQty: (key, quantity) => dispatch({ type: 'setQty', key, quantity }),
      remove: (key) => dispatch({ type: 'remove', key }),
      moveToBag: (productId) => {
        commitAdd(productId);
        setFavourites((f) => f.filter((x) => x !== productId));
      },
      wishlistOpen,
      setWishlistOpen,
      bagOpen,
      openBag: () => setBagOpen(true),
      closeBag: () => setBagOpen(false),
      favourites,
      toggleFavourite: (id) => setFavourites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id])),
      isFavourite: (id) => favourites.includes(id),
      flight,
      finishFlight,
      bagIconRef,
      bump,
    };
  }, [lines, add, commitAdd, bagOpen, favourites, wishlistOpen, flight, finishFlight, bump]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
