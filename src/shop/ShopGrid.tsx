import { useState, useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { gemFill } from '../utils/gems';
import { categoryGem } from '../data/categoryGem';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { catalogueVersion, categories, products, subscribeCatalogue } from '../data/catalog';
import { useShowroom } from '../state/ShowroomContext';
import { ProductCard } from '../components/ProductCard';
import { useSiteSettings } from '../state/siteSettings';
import type { Product } from '../types';

type Sort = 'featured' | 'new' | 'low' | 'high';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'new', label: 'Newest first' },
  { id: 'low', label: 'Price: low to high' },
  { id: 'high', label: 'Price: high to low' },
];

/** Shoppers see what is in stock first, then made to order, then sold out. */
const stockRank: Record<Product['stock'], number> = { in_stock: 0, low_stock: 0, made_to_order: 1, out_of_stock: 2 };

/**
 * The shop's first screen: every piece as a card (photo, name, price, savings), filtered by
 * category and sorted. The category chosen anywhere else on the page (for example a collection
 * further down) is shown here too.
 */
export function ShopGrid() {
  useSyncExternalStore(subscribeCatalogue, catalogueVersion);
  const site = useSiteSettings();
  const { category, selectCategory } = useShowroom();
  const [sort, setSort] = useState<Sort>('featured');

  // only categories that have pieces, in the shop's own order
  const cats = categories.filter((c) => products.some((p) => p.category === c.id));
  const order = new Map(products.map((p, i) => [p.id, i]));
  const by: Record<Sort, (a: Product, b: Product) => number> = {
    featured: (a, b) => stockRank[a.stock] - stockRank[b.stock] || Number(b.featured) - Number(a.featured) || order.get(a.id)! - order.get(b.id)!,
    new: (a, b) => Number(b.newArrival) - Number(a.newArrival) || order.get(b.id)! - order.get(a.id)!,
    low: (a, b) => a.price - b.price,
    high: (a, b) => b.price - a.price,
  };
  const shown = products.filter((p) => !category || p.category === category).sort(by[sort]);

  const reduced = usePrefersReducedMotion();
  /** a category button in its own gem colour; the chosen one is filled, with a highlight that slides between them */
  const chip = (id: string | null, label: string) => {
    const on = (category ?? null) === id;
    const g = id ? categoryGem(id) : { c: '#3b2230', deep: '#3b2230' };
    return (
      <button key={id ?? 'all'} type="button" aria-pressed={on} onClick={() => selectCategory(id)}
        className="gem-chip relative isolate min-h-10 shrink-0 rounded-full border px-4 text-[13.5px] font-semibold"
        style={{ borderColor: on ? 'transparent' : `${g.c}55`, color: on ? '#fff' : g.deep, background: on ? 'transparent' : `${g.c}12` }}>
        {on && <motion.span layoutId="shop-chip" className="absolute inset-0 -z-10 rounded-full" style={{ background: gemFill(g), boxShadow: `0 10px 22px -12px ${g.c}` }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }} />}
        {label}
      </button>
    );
  };

  return (
    <section id="showroom" className="relative overflow-hidden pt-24 pb-16 md:pt-32 md:pb-24" data-testid="shop-grid" aria-labelledby="shop-title">
      <div className="jewel-blobs" aria-hidden="true"><span /><span /><span /></div>
      <div className="relative z-[1] mx-auto max-w-[1400px] px-4 md:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow-dark">{site.name}</p>
            <h1 id="shop-title" className="mt-1 font-serif text-[clamp(34px,4.4vw,60px)] leading-[1.02] text-ink">Shop the <span className="text-jewel">collection</span></h1>
          </div>
          {products.length > 0 && (
            <label className="flex items-center gap-2 text-[13px] text-ink/75">
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="min-h-10 rounded-full border border-ink/20 bg-day px-3 text-[13.5px] text-ink" data-testid="shop-sort">
                {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          )}
        </div>

        {cats.length > 1 && (
          <div className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Categories" data-testid="shop-categories">
            {chip(null, 'All')}
            {cats.map((c) => chip(c.id, c.name))}
          </div>
        )}

        {products.length === 0 ? (
          <p className="mt-16 text-center text-[15px] text-ink/70" data-testid="shop-empty">The collection appears here as soon as pieces are added.</p>
        ) : (
          <>
            <p className="mt-5 text-[13px] text-ink/70" aria-live="polite">{shown.length} {shown.length === 1 ? 'piece' : 'pieces'}</p>
            <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4" data-testid="shop-list">
              {shown.map((p, i) => (
                <motion.li key={`${category ?? 'all'}-${sort}-${p.id}`} initial={reduced ? false : { opacity: 0, y: 22, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 11) * 0.045 }}>
                  <ProductCard product={p} priority={i < 4} compact />
                </motion.li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
