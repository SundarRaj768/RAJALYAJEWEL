import { useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { catalogueVersion, categories, products, subscribeCatalogue } from '../data/catalog';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { useShowroom } from '../state/ShowroomContext';
import { asset } from '../utils/format';

/**
 * "Shop by category": a row of tall photo tiles, one per category that has pieces. The photo is the
 * category's own cover when the owner added one, otherwise its newest piece. A tap shows that category.
 */
export function ShopByCategory() {
  useSyncExternalStore(subscribeCatalogue, catalogueVersion);
  const reduce = usePrefersReducedMotion();
  const { category, selectCategory } = useShowroom();
  const tiles = categories
    .filter((c) => c.id !== 'new-arrivals')
    .map((c) => {
      const pieces = products.filter((p) => p.category === c.id);
      return { ...c, count: pieces.length, photo: c.image || pieces[0]?.images[0] };
    })
    .filter((c) => c.count > 0 && c.photo);
  if (tiles.length < 2) return null; // one category is already the whole shop

  const pick = (id: string) => {
    selectCategory(category === id ? null : id);
    document.getElementById('shop-toolbar')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <section className="mx-auto mt-6 max-w-[1400px] md:mt-8" aria-labelledby="by-category-title" data-testid="shop-by-category">
      <div className="flex items-end justify-between px-4 md:px-9">
        <h2 id="by-category-title" className="font-serif text-[clamp(24px,3vw,36px)] leading-none text-ink">Shop by <span className="text-jewel">category</span></h2>
      </div>
      <ul className="no-scrollbar mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:gap-4 md:px-9">
        {tiles.map((c, k) => (
          <motion.li
            key={c.id}
            className="w-[44vw] max-w-[240px] shrink-0 snap-start sm:w-[220px]"
            initial={reduce ? false : { opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '0px 0px -5% 0px' }}
            transition={{ duration: 0.55, delay: Math.min(k, 6) * 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              type="button"
              onClick={() => pick(c.id)}
              aria-pressed={category === c.id}
              className={`group relative block aspect-[3/4] w-full overflow-hidden rounded-[22px] text-left shadow-[0_16px_34px_-22px_rgba(70,20,60,0.6)] transition-transform duration-500 hover:-translate-y-1 ${category === c.id ? 'ring-2 ring-[color:var(--j-ruby)] ring-offset-2 ring-offset-white/70' : ''}`}
              data-testid="category-tile"
            >
              <img src={asset(c.photo!)} alt="" loading={k < 3 ? 'eager' : 'lazy'} decoding="async"
                className="absolute inset-0 h-full w-full bg-white object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-[1.07]" />
              <span className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-black/75 via-black/30 to-transparent" aria-hidden="true" />
              <span className="absolute inset-x-0 bottom-0 p-3.5 text-white">
                <span className="block font-serif text-[21px] leading-tight drop-shadow">{c.name}</span>
                <span className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold tracking-[0.12em] text-white/90 uppercase">
                  Explore all <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </span>
            </button>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}
