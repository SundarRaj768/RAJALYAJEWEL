import { useDeferredValue, useState, useSyncExternalStore } from 'react';
import { Search, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { gemFill } from '../utils/gems';
import { categoryGem } from '../data/categoryGem';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { catalogueVersion, categories, categoryName, products, subscribeCatalogue } from '../data/catalog';
import { useShowroom } from '../state/ShowroomContext';
import { ProductCard } from '../components/ProductCard';
import { useSiteSettings } from '../state/siteSettings';
import { HeroBanner } from './HeroBanner';
import { ShopByCategory } from './ShopByCategory';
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
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());

  // only categories that have pieces, in the shop's own order
  const cats = categories.filter((c) => products.some((p) => p.category === c.id));
  const order = new Map(products.map((p, i) => [p.id, i]));
  const by: Record<Sort, (a: Product, b: Product) => number> = {
    featured: (a, b) => stockRank[a.stock] - stockRank[b.stock] || Number(b.featured) - Number(a.featured) || order.get(a.id)! - order.get(b.id)!,
    new: (a, b) => Number(b.newArrival) - Number(a.newArrival) || order.get(b.id)! - order.get(a.id)!,
    low: (a, b) => a.price - b.price,
    high: (a, b) => b.price - a.price,
  };
  const words = q.split(/\s+/).filter(Boolean);
  const matches = (p: Product) => {
    if (!words.length) return true;
    const hay = `${p.name} ${categoryName(p.category)}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const shown = products.filter((p) => (!category || p.category === category) && matches(p)).sort(by[sort]);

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
    <section id="showroom" className="relative pt-20 pb-10 md:pt-24 md:pb-16" data-testid="shop-grid" aria-labelledby="shop-title">
      <HeroBanner />
      <ShopByCategory />
      <div className="mx-auto mt-6 max-w-[1400px] px-3 md:mt-8 md:px-8">
        <motion.div initial={reduced ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="px-1">
          <p className="eyebrow-dark">{site.name}</p>
          <h1 id="shop-title" className="mt-1 font-serif text-[clamp(30px,4vw,52px)] leading-[1.04] text-ink">Shop the <span className="text-jewel">collection</span></h1>
        </motion.div>

        {products.length > 0 && (
          <motion.div initial={reduced ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="glass-panel sticky top-[60px] z-20 mt-4 scroll-mt-[64px] rounded-[22px] p-2.5 md:top-[70px] md:mt-6 md:scroll-mt-[74px] md:p-3" id="shop-toolbar" data-testid="shop-toolbar">
            <div className="flex items-center gap-2">
              <label className="glass-input flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full pr-1 pl-3.5">
                <Search size={17} className="shrink-0 text-ink/55" aria-hidden="true" />
                <span className="sr-only">Search the collection</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search jewellery" enterKeyHint="search"
                  className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink/45 [&::-webkit-search-cancel-button]:hidden" data-testid="shop-search" />
                {query && (
                  <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink/60 hover:bg-ink/5"><X size={16} /></button>
                )}
              </label>
              <label className="glass-input relative flex min-h-11 shrink-0 items-center rounded-full">
                <span className="sr-only">Sort by</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="min-h-11 max-w-[42vw] cursor-pointer appearance-none rounded-full bg-transparent pr-3 pl-3.5 text-[13.5px] font-medium text-ink outline-none sm:max-w-none" data-testid="shop-sort">
                  {SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
            </div>
            {cats.length > 1 && (
              <div className="no-scrollbar -mx-2.5 mt-2.5 flex gap-2 overflow-x-auto px-2.5 md:-mx-3 md:px-3" role="group" aria-label="Categories" data-testid="shop-categories">
                {chip(null, 'All')}
                {cats.map((c) => chip(c.id, c.name))}
              </div>
            )}
          </motion.div>
        )}

        {products.length === 0 ? (
          <p className="glass-panel mt-10 rounded-[22px] p-10 text-center text-[15px] text-ink/70" data-testid="shop-empty">The collection appears here as soon as pieces are added.</p>
        ) : (
          <>
            <p className="mt-4 px-1 text-[13px] text-ink/70" aria-live="polite" data-testid="shop-count">
              {shown.length} {shown.length === 1 ? 'piece' : 'pieces'}{q ? ` for “${query.trim()}”` : ''}
            </p>
            {shown.length === 0 ? (
              <div className="glass-panel mt-3 rounded-[22px] p-8 text-center" data-testid="shop-no-match">
                <p className="text-[15px] text-ink/75">Nothing matches that search.</p>
                <button type="button" onClick={() => { setQuery(''); selectCategory(null); }} className="btn-gold mt-4 min-h-11 rounded-full px-6 text-[13.5px]">Show all pieces</button>
              </div>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-5" data-testid="shop-list">
                {shown.map((p, i) => (
                  <motion.li key={`${category ?? 'all'}-${sort}-${q}-${p.id}`} className="h-full"
                    initial={reduced ? false : { opacity: 0, y: 26, scale: 0.97 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: '0px 0px -8% 0px' }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: (i % 4) * 0.06 }}>
                    <ProductCard product={p} priority={i < 4} compact />
                  </motion.li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
